import { describe, expect, it } from 'vitest';
import { createPublicDb } from '../src/core/database/dexie';
import { PublicRepository } from '../src/core/database/publicRepository';
import { exportPublicBackup, exportSealedBackup, importPublicBackup, importSealedBackup } from '../src/core/backup/backupService';
import { importBook } from '../src/core/extraction/importService';
import { importAesKey, open, randomBytes, seal } from '../src/core/security/crypto';
import { VaultService } from '../src/core/security/vaultService';
import { PASSWORD, PIN, setup, txt } from './helpers';

const SECRET = 'গোপন গল্পের লেখা';
const dump = async (db: ReturnType<typeof setup>['vaultDb']) => {
  const rows: any[] = [];
  for (const s of ['vaultEncryptedRecords', 'vaultEncryptedMetadata', 'vaultSettingsEncrypted']) rows.push(...(await db.all(s)));
  return rows;
};

describe('encryption', () => {
  it('round-trips, uses fresh IVs and authenticates associated data', async () => {
    const key = await importAesKey(randomBytes(32));
    const data = new TextEncoder().encode(SECRET);
    const a = await seal(key, data, 'x');
    const b = await seal(key, data, 'x');
    expect(a.iv).not.toEqual(b.iv);
    expect(await open(key, a, 'x')).toEqual(data);
    await expect(open(key, a, 'y')).rejects.toThrow();
  });
});

describe('vault', () => {
  it('stores only ciphertext and stays separate from the public library', async () => {
    const { vault, vaultDb, publicRepo, publicDb } = setup();
    const repo = await vault.create(PIN, PASSWORD);
    const book = await importBook(txt('গোপন বই.txt', SECRET), repo);
    await repo.addMark({ id: 'm', bookId: book.id, type: 'bookmark', paragraph: 0, start: 0, end: 0, text: SECRET, createdAt: 1 });
    await repo.addHistory({ bookId: book.id, title: book.title, action: 'read', progress: 0, at: Date.now() });

    expect(await publicRepo.listBooks()).toEqual([]);
    expect(await publicRepo.getHistory()).toEqual([]);
    for (const s of ['publicBooks', 'publicContents', 'publicBookmarks', 'publicHistory']) expect(await publicDb.all(s)).toEqual([]);

    const stored = await dump(vaultDb);
    const raw = JSON.stringify(stored, (_k, v) => (v instanceof ArrayBuffer || ArrayBuffer.isView(v) ? Buffer.from(v as ArrayBuffer).toString('utf8') : v));
    for (const secret of ['গোপন', PIN, PASSWORD]) expect(raw).not.toContain(secret);
  });

  it('is inaccessible after lock and opens only with the right PIN', async () => {
    const { vault, vaultDb, secure, kdf } = setup();
    const repo = await vault.create(PIN, PASSWORD);
    const book = await importBook(txt('a.txt', SECRET), repo);
    vault.lock();
    await expect(repo.listBooks()).rejects.toThrow('vault-locked');
    await expect(repo.getContent(book.id)).rejects.toThrow('vault-locked');

    const restarted = new VaultService({ db: vaultDb, secure, kdf });
    expect(restarted.session).toBeNull();
    await expect(restarted.unlock('000000')).rejects.toMatchObject({ code: 'bad-pin' });
    const again = await restarted.unlock(PIN);
    expect((await again.getContent(book.id))!.paragraphs).toEqual([SECRET.normalize('NFC')]);
  });

  it('throttles repeated wrong PINs', async () => {
    const { vault } = setup();
    await vault.create(PIN, PASSWORD);
    for (let i = 0; i < 5; i++) await expect(vault.unlock('000000')).rejects.toMatchObject({ code: 'bad-pin' });
    await expect(vault.unlock(PIN)).rejects.toMatchObject({ code: 'locked-out' });
  });

  it('recovers with the recovery password and changes the PIN', async () => {
    const { vault } = setup();
    const repo = await vault.create(PIN, PASSWORD);
    await importBook(txt('a.txt', SECRET), repo);
    vault.lock();
    await expect(vault.recover('wrong password!!', '111111')).rejects.toMatchObject({ code: 'bad-recovery' });
    expect(await (await vault.recover(PASSWORD, '111111')).listBooks()).toHaveLength(1);
    await expect(vault.unlock(PIN)).rejects.toMatchObject({ code: 'bad-pin' });
    await vault.changePin('111111', '222222');
    expect(await (await vault.unlock('222222')).listBooks()).toHaveLength(1);
  });

  it('keeps every concurrent update', async () => {
    const { vault } = setup();
    const repo = await vault.create(PIN, PASSWORD);
    const book = await importBook(txt('a.txt', SECRET), repo);
    await Promise.all([repo.updateBook(book.id, { favourite: true }), repo.updateBook(book.id, { readingProgress: 0.5 })]);
    expect(await repo.getBook(book.id)).toMatchObject({ favourite: true, readingProgress: 0.5 });
  });
});

describe('persistence and backup', () => {
  it('persists books, bookmarks and position across a reopen', async () => {
    const { publicRepo, publicName } = setup();
    const book = await importBook(txt('গল্প.txt', 'এক\n\nদুই\n\nতিন'), publicRepo);
    await publicRepo.updateBook(book.id, { lastReadPosition: { paragraph: 2, char: 1 }, readingProgress: 0.6 });
    await publicRepo.addMark({ id: 'm', bookId: book.id, type: 'bookmark', paragraph: 1, start: 0, end: 0, text: 'দুই', createdAt: 1 });
    const reopened = new PublicRepository(createPublicDb(publicName));
    expect((await reopened.getBook(book.id))!.lastReadPosition).toEqual({ paragraph: 2, char: 1 });
    expect(await reopened.getMarks(book.id)).toHaveLength(1);
  });

  it('restores a public backup', async () => {
    const a = setup();
    await importBook(txt('a.txt', SECRET), a.publicRepo);
    const source = await (await exportPublicBackup(a.publicRepo)).text();
    const b = setup();
    expect(await importPublicBackup(b.publicRepo, source)).toBe(1);
    expect(await importPublicBackup(b.publicRepo, source)).toBe(0);
    await expect(importPublicBackup(b.publicRepo, '{}')).rejects.toMatchObject({ code: 'invalid-backup' });
  });

  it('refuses a plaintext export of the vault and restores a sealed one', async () => {
    const a = setup();
    const repo = await a.vault.create(PIN, PASSWORD);
    await importBook(txt('a.txt', SECRET), repo);
    await expect(exportPublicBackup(repo)).rejects.toThrow();
    const source = await (await exportSealedBackup(repo, { vault: a.vault, password: PASSWORD })).text();
    expect(source).not.toContain('গোপন');
    const b = setup();
    const target = await b.vault.create('999999', 'another password');
    await expect(importSealedBackup(target, b.vault, source, 'wrong password!!')).rejects.toMatchObject({ code: 'bad-recovery' });
    expect(await importSealedBackup(target, b.vault, source, PASSWORD)).toBe(1);
  });
});
