import Dexie from 'dexie';
import type { DatabaseAdapter } from '../../platform/adapters/types';

export class DexieAdapter implements DatabaseAdapter {
  constructor(readonly db: Dexie) {}
  get<T>(store: string, id: string) {
    return this.db.table(store).get(id) as Promise<T | undefined>;
  }
  async put(store: string, value: object) {
    await this.db.table(store).put(value);
  }
  async delete(store: string, id: string) {
    await this.db.table(store).delete(id);
  }
  all<T>(store: string) {
    return this.db.table(store).toArray() as Promise<T[]>;
  }
  where<T>(store: string, field: string, value: string) {
    return this.db.table(store).where(field).equals(value).toArray() as Promise<T[]>;
  }
  async clear(store: string) {
    await this.db.table(store).clear();
  }
  async transaction(stores: string[], fn: () => Promise<void>) {
    await this.db.transaction('rw', stores.map((s) => this.db.table(s)), fn);
  }
}

/** Public data only. Schema changes must add a new `version()` block. */
export function createPublicDb(name = 'storynest') {
  const db = new Dexie(name);
  db.version(1).stores({
    publicBooks: 'id',
    publicContents: 'id',
    publicBookmarks: 'id, bookId',
    publicHistory: 'id, bookId',
    publicSettings: 'id',
  });
  return new DexieAdapter(db);
}

/** Physically separate database. Every value stored here is ciphertext or a wrapped key. */
export function createVaultDb(name = 'storynest-sealed') {
  const db = new Dexie(name);
  db.version(1).stores({
    vaultEncryptedRecords: 'id',
    vaultEncryptedMetadata: 'id',
    vaultSettingsEncrypted: 'id',
  });
  return new DexieAdapter(db);
}
