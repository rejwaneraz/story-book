import type { DatabaseAdapter } from '../../platform/adapters/types';
import { type AppPrefs, type Book, type BookContent, type HistoryEntry, type LibraryPrefs, type Mark, defaultAppPrefs, defaultLibraryPrefs } from '../../models';
import { LibraryRepository, historyId } from './repository';

export class PublicRepository extends LibraryRepository {
  readonly kind = 'public' as const;
  constructor(private db: DatabaseAdapter) {
    super();
  }

  listBooks() {
    return this.db.all<Book>('publicBooks');
  }
  getBook(id: string) {
    return this.db.get<Book>('publicBooks', id);
  }
  async getContent(id: string) {
    return (await this.db.get<BookContent & { id: string }>('publicContents', id)) ?? undefined;
  }
  async addBook(book: Book, content: BookContent) {
    await this.db.transaction(['publicBooks', 'publicContents'], async () => {
      await this.db.put('publicBooks', { ...book, libraryType: 'public' });
      await this.db.put('publicContents', { ...content, id: book.id });
    });
    this.emit();
  }
  async updateBook(id: string, patch: Partial<Book>) {
    await this.db.transaction(['publicBooks'], async () => {
      const book = await this.getBook(id);
      if (book) await this.db.put('publicBooks', { ...book, ...patch, id, libraryType: 'public' });
    });
    this.emit();
  }
  async deleteBook(id: string) {
    const marks = await this.getMarks(id);
    const history = await this.db.where<HistoryEntry>('publicHistory', 'bookId', id);
    await this.db.transaction(['publicBooks', 'publicContents', 'publicBookmarks', 'publicHistory'], async () => {
      await this.db.delete('publicBooks', id);
      await this.db.delete('publicContents', id);
      for (const m of marks) await this.db.delete('publicBookmarks', m.id);
      for (const h of history) await this.db.delete('publicHistory', h.id);
    });
    this.emit();
  }
  getMarks(bookId: string) {
    return this.db.where<Mark>('publicBookmarks', 'bookId', bookId);
  }
  async addMark(mark: Mark) {
    await this.db.put('publicBookmarks', mark);
    this.emit();
  }
  async removeMark(_bookId: string, markId: string) {
    await this.db.delete('publicBookmarks', markId);
    this.emit();
  }
  async getHistory() {
    return (await this.db.all<HistoryEntry>('publicHistory')).sort((a, b) => b.at - a.at);
  }
  async addHistory(entry: Omit<HistoryEntry, 'id'>) {
    await this.db.put('publicHistory', { ...entry, id: historyId(entry) });
    this.emit();
  }
  async clearHistory() {
    await this.db.clear('publicHistory');
    this.emit();
  }
  async getPrefs(): Promise<LibraryPrefs> {
    const row = await this.db.get<{ value: LibraryPrefs }>('publicSettings', 'library');
    const d = defaultLibraryPrefs('public');
    return { ...d, ...row?.value, reader: { ...d.reader, ...row?.value.reader }, audio: { ...d.audio, ...row?.value.audio } };
  }
  async savePrefs(value: LibraryPrefs) {
    await this.db.put('publicSettings', { id: 'library', value });
  }

  async getAppPrefs(): Promise<AppPrefs> {
    const row = await this.db.get<{ value: AppPrefs }>('publicSettings', 'app');
    return { ...defaultAppPrefs, ...row?.value };
  }
  async saveAppPrefs(value: AppPrefs) {
    await this.db.put('publicSettings', { id: 'app', value });
  }
  /** Removes public books and their data. Settings are kept. */
  async wipeLibrary() {
    const stores = ['publicBooks', 'publicContents', 'publicBookmarks', 'publicHistory'];
    await this.db.transaction(stores, async () => {
      for (const s of stores) await this.db.clear(s);
    });
    this.emit();
  }
}
