import type { Book, BookContent, HistoryEntry, LibraryKind, LibraryPrefs, Mark } from '../../models';

/**
 * One library. Public and Vault are two independent instances with separate
 * storage; screens only ever receive one of them.
 */
export abstract class LibraryRepository {
  abstract readonly kind: LibraryKind;
  private listeners = new Set<() => void>();

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  protected emit() {
    this.listeners.forEach((l) => l());
  }

  abstract listBooks(): Promise<Book[]>;
  abstract getBook(id: string): Promise<Book | undefined>;
  abstract getContent(id: string): Promise<BookContent | undefined>;
  abstract addBook(book: Book, content: BookContent): Promise<void>;
  abstract updateBook(id: string, patch: Partial<Book>): Promise<void>;
  abstract deleteBook(id: string): Promise<void>;
  abstract getMarks(bookId: string): Promise<Mark[]>;
  abstract addMark(mark: Mark): Promise<void>;
  abstract removeMark(bookId: string, markId: string): Promise<void>;
  abstract getHistory(): Promise<HistoryEntry[]>;
  abstract addHistory(entry: Omit<HistoryEntry, 'id'>): Promise<void>;
  abstract clearHistory(): Promise<void>;
  abstract getPrefs(): Promise<LibraryPrefs>;
  abstract savePrefs(prefs: LibraryPrefs): Promise<void>;
}

/** One history row per book, action and calendar day. */
export const historyId = (e: Omit<HistoryEntry, 'id'>) => `${e.bookId}:${e.action}:${new Date(e.at).toDateString()}`;
