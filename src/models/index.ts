export type LibraryKind = 'public' | 'vault';
export type BookFormat = 'txt' | 'pdf' | 'docx' | 'epub' | 'rtf' | 'html';
export type Language = 'bn' | 'en' | 'mixed';

export interface ReadPosition {
  paragraph: number;
  char: number;
}

export interface Book {
  id: string;
  title: string;
  author: string;
  category: string;
  language: Language;
  format: BookFormat;
  wordCount: number;
  chapterCount: number;
  createdAt: number;
  updatedAt: number;
  lastOpenedAt: number;
  lastPlayedAt: number;
  readingProgress: number;
  lastReadPosition: ReadPosition;
  coverReference: string | null;
  favourite: boolean;
  libraryType: LibraryKind;
}

export interface Chapter {
  title: string;
  paragraph: number;
}

export interface BookContent {
  bookId: string;
  paragraphs: string[];
  chapters: Chapter[];
}

export interface Mark {
  id: string;
  bookId: string;
  type: 'bookmark' | 'highlight';
  paragraph: number;
  start: number;
  end: number;
  text: string;
  createdAt: number;
}

export interface HistoryEntry {
  id: string;
  bookId: string;
  title: string;
  action: 'read' | 'listen';
  progress: number;
  at: number;
}

export interface ReaderPrefs {
  mode: 'scroll' | 'paged';
  fontSize: number;
  fontFamily: 'serif' | 'sans' | 'system';
  lineHeight: number;
  paragraphSpacing: number;
  align: 'left' | 'justify';
  theme: 'midnight' | 'graphite' | 'warm' | 'white' | 'sepia';
  width: number;
}

export interface AudioPrefs {
  rate: number;
  pitch: number;
  voiceBn: string;
  voiceEn: string;
  /** Online voices may send the spoken text to a server. */
  allowOnlineVoices: boolean;
}

export interface LibraryPrefs {
  reader: ReaderPrefs;
  audio: AudioPrefs;
  autoLockMinutes: number;
  lockOnHide: boolean;
}

export type AccessGesture = 'logo-hold' | 'logo-taps' | 'version-taps';

export interface AppPrefs {
  appearance: 'dark' | 'light';
  uiLang: 'en' | 'bn';
  gesture: AccessGesture;
  maxImportMB: number;
  detectChapters: boolean;
  libraryView: 'grid' | 'list';
}

export const defaultLibraryPrefs = (kind: LibraryKind): LibraryPrefs => ({
  reader: {
    mode: 'scroll',
    fontSize: 19,
    fontFamily: 'serif',
    lineHeight: 1.9,
    paragraphSpacing: 1.1,
    align: 'left',
    theme: 'graphite',
    width: 680,
  },
  audio: { rate: 1, pitch: 1, voiceBn: '', voiceEn: '', allowOnlineVoices: kind === 'public' },
  autoLockMinutes: 3,
  lockOnHide: false,
});

export const defaultAppPrefs: AppPrefs = {
  appearance: 'dark',
  uiLang: 'en',
  gesture: 'logo-hold',
  maxImportMB: 50,
  detectChapters: true,
  libraryView: 'grid',
};
