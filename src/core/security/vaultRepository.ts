import type { DatabaseAdapter } from '../../platform/adapters/types';
import { type Book, type BookContent, type HistoryEntry, type LibraryPrefs, type Mark, defaultLibraryPrefs } from '../../models';
import { LibraryRepository, historyId } from '../database/repository';
import { type Sealed, openJson, sealJson } from './crypto';
import type { Wrap } from './vaultService';

const META = 'vaultEncryptedMetadata';
const REC = 'vaultEncryptedRecords';
const SET = 'vaultSettingsEncrypted';
const aad = (store: string, id: string) => `storynest|v1|${store}|${id}`;
type Stored = Sealed & { id: string };

/** Encrypted library. Exists only while unlocked; `dispose()` drops the key. */
export class VaultRepository extends LibraryRepository {
  readonly kind = 'vault' as const;
  private key: CryptoKey | null;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private db: DatabaseAdapter, key: CryptoKey, readonly recoveryWrap: Wrap) {
    super();
    this.key = key;
  }

  dispose() {
    this.key = null;
  }
  get disposed() {
    return !this.key;
  }
  private requireKey() {
    if (!this.key) throw new Error('vault-locked');
    return this.key;
  }
  private async write(store: string, id: string, value: unknown): Promise<Stored> {
    return { id, ...(await sealJson(this.requireKey(), value, aad(store, id))) };
  }
  private async read<T>(store: string, id: string): Promise<T | undefined> {
    const key = this.requireKey();
    const row = await this.db.get<Stored>(store, id);
    return row ? openJson<T>(key, row, aad(store, id)) : undefined;
  }
  /** Read-modify-write operations run one at a time so updates are not lost. */
  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.queue.then(fn);
    this.queue = next.catch(() => {});
    return next;
  }
  private async set(store: string, id: string, value: unknown) {
    await this.db.put(store, await this.write(store, id, value));
  }

  async listBooks() {
    const key = this.requireKey();
    const rows = await this.db.all<Stored>(META);
    return Promise.all(rows.map((r) => openJson<Book>(key, r, aad(META, r.id))));
  }
  getBook(id: string) {
    return this.read<Book>(META, id);
  }
  getContent(id: string) {
    return this.read<BookContent>(REC, `content:${id}`);
  }
  async addBook(book: Book, content: BookContent) {
    // Encrypt first: nothing is written unless both records are ready.
    const meta = await this.write(META, book.id, { ...book, libraryType: 'vault' });
    const body = await this.write(REC, `content:${book.id}`, content);
    await this.db.transaction([META, REC], async () => {
      await this.db.put(META, meta);
      await this.db.put(REC, body);
    });
    this.emit();
  }
  updateBook(id: string, patch: Partial<Book>) {
    return this.serial(async () => {
      const book = await this.getBook(id);
      if (!book) return;
      await this.set(META, id, { ...book, ...patch, id, libraryType: 'vault' });
      this.emit();
    });
  }
  deleteBook(id: string) {
    return this.serial(async () => {
      this.requireKey();
      const history = (await this.getHistory()).filter((h) => h.bookId !== id);
      const sealedHistory = await this.write(REC, 'history', history);
      await this.db.transaction([META, REC], async () => {
        await this.db.delete(META, id);
        await this.db.delete(REC, `content:${id}`);
        await this.db.delete(REC, `marks:${id}`);
        await this.db.put(REC, sealedHistory);
      });
      this.emit();
    });
  }
  async getMarks(bookId: string) {
    return (await this.read<Mark[]>(REC, `marks:${bookId}`)) ?? [];
  }
  addMark(mark: Mark) {
    return this.serial(async () => {
      await this.set(REC, `marks:${mark.bookId}`, [...(await this.getMarks(mark.bookId)), mark]);
      this.emit();
    });
  }
  removeMark(bookId: string, markId: string) {
    return this.serial(async () => {
      await this.set(REC, `marks:${bookId}`, (await this.getMarks(bookId)).filter((m) => m.id !== markId));
      this.emit();
    });
  }
  async getHistory() {
    return ((await this.read<HistoryEntry[]>(REC, 'history')) ?? []).sort((a, b) => b.at - a.at);
  }
  addHistory(entry: Omit<HistoryEntry, 'id'>) {
    return this.serial(async () => {
      const id = historyId(entry);
      const rest = (await this.getHistory()).filter((h) => h.id !== id);
      await this.set(REC, 'history', [{ ...entry, id }, ...rest].slice(0, 500));
      this.emit();
    });
  }
  clearHistory() {
    return this.serial(async () => {
      await this.set(REC, 'history', []);
      this.emit();
    });
  }
  async getPrefs(): Promise<LibraryPrefs> {
    const d = defaultLibraryPrefs('vault');
    const v = await this.read<LibraryPrefs>(SET, 'prefs');
    return { ...d, ...v, reader: { ...d.reader, ...v?.reader }, audio: { ...d.audio, ...v?.audio } };
  }
  savePrefs(prefs: LibraryPrefs) {
    return this.serial(() => this.set(SET, 'prefs', prefs));
  }
}
