/**
 * Key hierarchy:
 *   random 256-bit data key  -> encrypts every record (AES-256-GCM)
 *   wrapped by Argon2id(PIN) mixed with a non-extractable device key
 *   wrapped by Argon2id(recovery password)
 *   optionally wrapped by a WebAuthn PRF secret (biometrics)
 * The PIN and password are never stored; a successful GCM unwrap is the proof.
 */
import type { BiometricAdapter, DatabaseAdapter, SecureStorageAdapter } from '../../platform/adapters/types';
import { VaultRepository } from './vaultRepository';
import { type Bytes, type KdfParams, type Sealed, deriveBits, importAesKey, newKdf, open, randomBytes, seal } from './crypto';

export type VaultErrorCode = 'bad-pin' | 'bad-recovery' | 'locked-out' | 'weak-pin' | 'weak-password' | 'no-vault' | 'biometric-failed' | 'device-key-missing' | 'exists';

export class VaultError extends Error {
  constructor(readonly code: VaultErrorCode, readonly waitSeconds = 0) {
    super(code);
  }
}

export interface Wrap {
  kdf: KdfParams;
  sealed: Sealed;
}

interface Header {
  id: 'header';
  version: 1;
  pin: Wrap;
  recovery: Wrap;
  bio?: { credentialId: Bytes; salt: Bytes; sealed: Sealed };
  failures: number;
  blockedUntil: number;
}

const DEVICE_KEY = 'primary';
const STORE = 'vaultSettingsEncrypted';
export const isValidPin = (pin: string) => /^\d{6}$/.test(pin);
export const isStrongPassword = (p: string) => p.length >= 10;

export interface VaultDeps {
  db: DatabaseAdapter;
  secure: SecureStorageAdapter;
  biometric?: BiometricAdapter;
  kdf?: () => KdfParams;
}

export class VaultService {
  private repo: VaultRepository | null = null;
  constructor(private deps: VaultDeps) {}

  private header() {
    return this.deps.db.get<Header>(STORE, 'header');
  }
  async exists() {
    return !!(await this.header());
  }
  get session() {
    return this.repo;
  }

  private async pinKey(pin: string, kdf: KdfParams): Promise<CryptoKey> {
    const device = await this.deps.secure.getDeviceKey(DEVICE_KEY);
    if (!device) throw new VaultError('device-key-missing');
    const { bits } = await deriveBits(pin, kdf);
    const mixed = new Uint8Array(await crypto.subtle.sign('HMAC', device, bits));
    bits.fill(0);
    const key = await importAesKey(mixed);
    mixed.fill(0);
    return key;
  }

  private async passwordKey(password: string, kdf: KdfParams) {
    const { bits } = await deriveBits(password, kdf);
    const key = await importAesKey(bits);
    bits.fill(0);
    return key;
  }

  private async wrapPin(dataKey: Bytes, pin: string): Promise<Wrap> {
    if (!isValidPin(pin)) throw new VaultError('weak-pin');
    const kdf = await newKdf(this.deps.kdf?.());
    return { kdf, sealed: await seal(await this.pinKey(pin, kdf), dataKey, 'storynest|v1|wrap|pin') };
  }

  async wrapRecovery(dataKey: Bytes, password: string): Promise<Wrap> {
    if (!isStrongPassword(password)) throw new VaultError('weak-password');
    const kdf = await newKdf(this.deps.kdf?.());
    return { kdf, sealed: await seal(await this.passwordKey(password, kdf), dataKey, 'storynest|v1|wrap|recovery') };
  }

  async unwrapRecovery(wrap: Wrap, password: string): Promise<Bytes> {
    try {
      return await open(await this.passwordKey(password, wrap.kdf), wrap.sealed, 'storynest|v1|wrap|recovery');
    } catch {
      throw new VaultError('bad-recovery');
    }
  }

  private async startSession(dataKey: Bytes) {
    const key = await importAesKey(dataKey);
    dataKey.fill(0);
    const header = (await this.header())!;
    this.repo?.dispose();
    this.repo = new VaultRepository(this.deps.db, key, header.recovery);
    return this.repo;
  }

  async create(pin: string, recoveryPassword: string) {
    if (await this.exists()) throw new VaultError('exists');
    if (!isValidPin(pin)) throw new VaultError('weak-pin');
    if (!isStrongPassword(recoveryPassword)) throw new VaultError('weak-password');
    await this.deps.secure.createDeviceKey(DEVICE_KEY);
    const dataKey = randomBytes(32);
    const header: Header = {
      id: 'header',
      version: 1,
      pin: await this.wrapPin(dataKey, pin),
      recovery: await this.wrapRecovery(dataKey, recoveryPassword),
      failures: 0,
      blockedUntil: 0,
    };
    await this.deps.db.put(STORE, header);
    return this.startSession(dataKey);
  }

  /** Runs an unlock attempt behind an escalating delay after repeated failures. */
  private async throttled<T>(attempt: (header: Header) => Promise<T>): Promise<T> {
    const header = await this.header();
    if (!header) throw new VaultError('no-vault');
    const wait = Math.ceil((header.blockedUntil - Date.now()) / 1000);
    if (wait > 0) throw new VaultError('locked-out', wait);
    // Count first, so closing the tab mid-attempt cannot skip the penalty.
    const failures = header.failures + 1;
    const delay = failures >= 5 ? Math.min(3600, 30 * 2 ** (failures - 5)) : 0;
    await this.deps.db.put(STORE, { ...header, failures, blockedUntil: Date.now() + delay * 1000 });
    const result = await attempt(header);
    const fresh = (await this.header())!;
    await this.deps.db.put(STORE, { ...fresh, failures: 0, blockedUntil: 0 });
    return result;
  }

  private async rawFromPin(pin: string): Promise<Bytes> {
    return this.throttled(async (h) => {
      const key = await this.pinKey(pin, h.pin.kdf);
      try {
        return await open(key, h.pin.sealed, 'storynest|v1|wrap|pin');
      } catch {
        throw new VaultError('bad-pin');
      }
    });
  }

  async unlock(pin: string) {
    return this.startSession(await this.rawFromPin(pin));
  }

  /** Recovery password sets a new PIN and a fresh device key. */
  async recover(recoveryPassword: string, newPin: string) {
    if (!isValidPin(newPin)) throw new VaultError('weak-pin');
    const dataKey = await this.throttled((h) => this.unwrapRecovery(h.recovery, recoveryPassword));
    await this.deps.secure.createDeviceKey(DEVICE_KEY);
    const pin = await this.wrapPin(dataKey, newPin);
    const header = (await this.header())!;
    await this.deps.db.put(STORE, { ...header, pin, bio: undefined });
    return this.startSession(dataKey);
  }

  async changePin(currentPin: string, newPin: string) {
    if (!isValidPin(newPin)) throw new VaultError('weak-pin');
    const dataKey = await this.rawFromPin(currentPin);
    const pin = await this.wrapPin(dataKey, newPin);
    dataKey.fill(0);
    await this.deps.db.put(STORE, { ...(await this.header())!, pin });
  }

  async biometricEnabled() {
    return !!(await this.header())?.bio;
  }

  private async bioKey(secret: Bytes) {
    const base = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']);
    secret.fill(0);
    return crypto.subtle.deriveKey(
      { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: new TextEncoder().encode('storynest-bio') },
      base,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    );
  }

  async enableBiometric(pin: string) {
    const dataKey = await this.rawFromPin(pin);
    try {
      const salt = randomBytes(32);
      const { credentialId, secret } = await this.deps.biometric!.enroll(salt);
      const sealed = await seal(await this.bioKey(new Uint8Array(secret)), dataKey, 'storynest|v1|wrap|bio');
      await this.deps.db.put(STORE, { ...(await this.header())!, bio: { credentialId: new Uint8Array(credentialId), salt, sealed } });
    } catch {
      throw new VaultError('biometric-failed');
    } finally {
      dataKey.fill(0);
    }
  }

  async disableBiometric() {
    await this.deps.db.put(STORE, { ...(await this.header())!, bio: undefined });
  }

  async unlockBiometric() {
    const bio = (await this.header())?.bio;
    if (!bio) throw new VaultError('biometric-failed');
    let dataKey: Bytes;
    try {
      const secret = await this.deps.biometric!.authenticate(bio.credentialId, bio.salt);
      dataKey = await open(await this.bioKey(new Uint8Array(secret)), bio.sealed, 'storynest|v1|wrap|bio');
    } catch {
      throw new VaultError('biometric-failed');
    }
    return this.startSession(dataKey);
  }

  lock() {
    this.repo?.dispose();
    this.repo = null;
  }

  async destroy() {
    this.lock();
    for (const s of ['vaultEncryptedRecords', 'vaultEncryptedMetadata', STORE]) await this.deps.db.clear(s);
    await this.deps.secure.removeDeviceKey(DEVICE_KEY);
  }
}
