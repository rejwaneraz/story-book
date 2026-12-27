import { createPublicDb, createVaultDb } from '../src/core/database/dexie';
import { PublicRepository } from '../src/core/database/publicRepository';
import { VaultService } from '../src/core/security/vaultService';
import { randomBytes } from '../src/core/security/crypto';
import type { SecureStorageAdapter } from '../src/platform/adapters/types';

export function memorySecureStorage(): SecureStorageAdapter {
  const keys = new Map<string, CryptoKey>();
  return {
    hardwareBacked: false,
    async createDeviceKey(id) {
      const key = await crypto.subtle.generateKey({ name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
      keys.set(id, key);
      return key;
    },
    async getDeviceKey(id) {
      return keys.get(id) ?? null;
    },
    async removeDeviceKey(id) {
      keys.delete(id);
    },
  };
}

let n = 0;
export function setup() {
  const id = `${Date.now()}-${n++}`;
  const publicDb = createPublicDb(`public-${id}`);
  const vaultDb = createVaultDb(`vault-${id}`);
  const secure = memorySecureStorage();
  // Real Argon2id with a small cost so the suite stays fast.
  const kdf = () => ({ name: 'argon2id' as const, salt: randomBytes(16), iterations: 1, memoryKiB: 1024 });
  const vault = new VaultService({ db: vaultDb, secure, kdf });
  return { publicDb, vaultDb, secure, vault, publicRepo: new PublicRepository(publicDb), publicName: `public-${id}`, kdf };
}

export const txt = (name: string, text: string) => new File([text], name, { type: 'text/plain' });
export const PIN = '482913';
export const PASSWORD = 'নদীর ধারে recovery 42';
