import JSZip from 'jszip';
import type { Book, BookContent, Mark } from '../../models';
import { newId } from '../../utils/text';
import type { LibraryRepository } from '../database/repository';
import { type KdfParams, type Sealed, fromBase64, importAesKey, openJson, sealJson, toBase64 } from '../security/crypto';
import type { VaultRepository } from '../security/vaultRepository';
import type { VaultService, Wrap } from '../security/vaultService';

export class BackupError extends Error {
  constructor(readonly code: 'invalid-backup' | 'bad-recovery') {
    super(code);
  }
}

interface Entry {
  book: Book;
  content: BookContent;
  marks: Mark[];
}

async function collect(repo: LibraryRepository): Promise<Entry[]> {
  const entries: Entry[] = [];
  for (const book of await repo.listBooks()) {
    const content = await repo.getContent(book.id);
    if (content) entries.push({ book, content, marks: await repo.getMarks(book.id) });
  }
  return entries;
}

function isEntry(e: any): e is Entry {
  return typeof e?.book?.id === 'string' && typeof e.book.title === 'string' && Array.isArray(e.content?.paragraphs) && e.content.paragraphs.every((p: unknown) => typeof p === 'string') && Array.isArray(e.content.chapters);
}

/** Adds entries that are not already present. Returns the number restored. */
async function restore(repo: LibraryRepository, entries: unknown): Promise<number> {
  if (!Array.isArray(entries) || !entries.every(isEntry)) throw new BackupError('invalid-backup');
  const existing = new Set((await repo.listBooks()).map((b) => b.id));
  let count = 0;
  for (const { book, content, marks } of entries) {
    if (existing.has(book.id)) continue;
    await repo.addBook({ ...book, libraryType: repo.kind }, { ...content, bookId: book.id });
    for (const m of marks ?? []) await repo.addMark({ ...m, id: newId(), bookId: book.id });
    count++;
  }
  return count;
}

export const bookToText = (content: BookContent) => content.paragraphs.join('\n\n') + '\n';
export const safeName = (s: string) => s.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').slice(0, 80) || 'book';

export async function exportPublicBackup(repo: LibraryRepository): Promise<Blob> {
  if (repo.kind !== 'public') throw new Error('refusing-plaintext-export');
  const data = { format: 'storynest-library', version: 1, exportedAt: Date.now(), books: await collect(repo) };
  return new Blob([JSON.stringify(data)], { type: 'application/json' });
}

export async function exportTextZip(repo: LibraryRepository): Promise<Blob> {
  if (repo.kind !== 'public') throw new Error('refusing-plaintext-export');
  const zip = new JSZip();
  const used = new Set<string>();
  for (const { book, content } of await collect(repo)) {
    let name = safeName(book.title);
    for (let i = 2; used.has(name); i++) name = `${safeName(book.title)} (${i})`;
    used.add(name);
    zip.file(`${name}.txt`, bookToText(content));
  }
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}

function parse(source: string): any {
  try {
    return JSON.parse(source);
  } catch {
    throw new BackupError('invalid-backup');
  }
}

export async function importPublicBackup(repo: LibraryRepository, source: string): Promise<number> {
  const data = parse(source);
  if (data?.format !== 'storynest-library' || data.version !== 1) throw new BackupError('invalid-backup');
  return restore(repo, data.books);
}

const AAD = 'storynest|v1|backup';
const packKdf = (k: KdfParams) => ({ ...k, salt: toBase64(k.salt) });
const packSealed = (s: Sealed) => ({ iv: toBase64(s.iv), data: toBase64(s.data) });

/** Encrypted with a key only the recovery password can unwrap. */
export async function exportSealedBackup(repo: VaultRepository, dataKeyProvider: { vault: VaultService; password: string }): Promise<Blob> {
  const { vault, password } = dataKeyProvider;
  // Verifies the password, then encrypts the payload under the wrapped key.
  const raw = await vault.unwrapRecovery(repo.recoveryWrap, password).catch(() => {
    throw new BackupError('bad-recovery');
  });
  const key = await importAesKey(raw);
  raw.fill(0);
  const payload = await sealJson(key, await collect(repo), AAD);
  const { kdf, sealed } = repo.recoveryWrap;
  const file = { format: 'storynest-sealed', version: 1, kdf: packKdf(kdf), wrappedKey: packSealed(sealed), payload: packSealed(payload) };
  return new Blob([JSON.stringify(file)], { type: 'application/json' });
}

export async function importSealedBackup(repo: VaultRepository, vault: VaultService, source: string, password: string): Promise<number> {
  const data = parse(source);
  if (data?.format !== 'storynest-sealed' || data.version !== 1) throw new BackupError('invalid-backup');
  let wrap: Wrap;
  let payload: Sealed;
  try {
    // Bound the cost parameters so a crafted file cannot exhaust memory.
    if (!(data.kdf.iterations <= 2_000_000 && (data.kdf.memoryKiB ?? 0) <= 262_144)) throw new Error();
    wrap = { kdf: { ...data.kdf, salt: fromBase64(data.kdf.salt) }, sealed: { iv: fromBase64(data.wrappedKey.iv), data: fromBase64(data.wrappedKey.data).buffer } };
    payload = { iv: fromBase64(data.payload.iv), data: fromBase64(data.payload.data).buffer };
  } catch {
    throw new BackupError('invalid-backup');
  }
  const raw = await vault.unwrapRecovery(wrap, password).catch(() => {
    throw new BackupError('bad-recovery');
  });
  const key = await importAesKey(raw);
  raw.fill(0);
  const entries = await openJson<unknown>(key, payload, AAD).catch(() => {
    throw new BackupError('invalid-backup');
  });
  return restore(repo, entries);
}
