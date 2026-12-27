/** All cryptographic primitives used by the app live in this module. */
import { argon2id } from 'hash-wasm';

export type Bytes = Uint8Array<ArrayBuffer>;
const enc = new TextEncoder();
const dec = new TextDecoder();

export const randomBytes = (n: number): Bytes => crypto.getRandomValues(new Uint8Array(n));

export interface KdfParams {
  name: 'argon2id' | 'pbkdf2';
  salt: Bytes;
  iterations: number;
  memoryKiB?: number;
}

export const defaultKdf = (): KdfParams => ({ name: 'argon2id', salt: randomBytes(16), iterations: 3, memoryKiB: 65536 });

/** Returns 32 derived bytes. Falls back to PBKDF2 when WebAssembly is unavailable. */
export async function deriveBits(secret: string, params: KdfParams): Promise<{ bits: Bytes; params: KdfParams }> {
  const password = secret.normalize('NFC');
  if (params.name === 'argon2id') {
    try {
      const out = await argon2id({
        password,
        salt: params.salt,
        parallelism: 1,
        iterations: params.iterations,
        memorySize: params.memoryKiB!,
        hashLength: 32,
        outputType: 'binary',
      });
      return { bits: new Uint8Array(out), params };
    } catch (error) {
      // Only a brand-new key may switch algorithm; an existing one must not.
      if (typeof WebAssembly !== 'undefined') throw error;
      throw new Error('argon2-unavailable');
    }
  }
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const out = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: params.salt, iterations: params.iterations }, base, 256);
  return { bits: new Uint8Array(out), params };
}

export async function newKdf(preferred = defaultKdf()): Promise<KdfParams> {
  if (preferred.name === 'argon2id' && typeof WebAssembly !== 'undefined') return preferred;
  return { name: 'pbkdf2', salt: preferred.salt, iterations: 600_000 };
}

export const importAesKey = (raw: Bytes) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);

export interface Sealed {
  iv: Bytes;
  data: ArrayBuffer;
}

/** AES-256-GCM with a fresh 96-bit IV per call; `aad` binds ciphertext to its location. */
export async function seal(key: CryptoKey, plain: Bytes, aad: string): Promise<Sealed> {
  const iv = randomBytes(12);
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(aad) }, key, plain);
  return { iv, data };
}

export async function open(key: CryptoKey, sealed: Sealed, aad: string): Promise<Bytes> {
  return new Uint8Array(
    await crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(sealed.iv), additionalData: enc.encode(aad) }, key, sealed.data),
  );
}

export async function sealJson(key: CryptoKey, value: unknown, aad: string): Promise<Sealed> {
  const bytes = enc.encode(JSON.stringify(value));
  try {
    return await seal(key, bytes, aad);
  } finally {
    bytes.fill(0);
  }
}

export async function openJson<T>(key: CryptoKey, sealed: Sealed, aad: string): Promise<T> {
  const bytes = await open(key, sealed, aad);
  try {
    return JSON.parse(dec.decode(bytes)) as T;
  } finally {
    bytes.fill(0);
  }
}

export function toBase64(data: ArrayBuffer | Uint8Array): string {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export const fromBase64 = (s: string): Bytes => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
