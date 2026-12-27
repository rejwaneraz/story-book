/**
 * Import pipeline. The destination is the repository passed in by the caller:
 * there is no destination flag, so a screen can only import into its own library.
 */
import type { Book, BookContent, BookFormat } from '../../models';
import { buildContent, countWords, detectLanguage, newId, normalizeText } from '../../utils/text';
import type { LibraryRepository } from '../database/repository';
import { DocxExtractor } from './DocxExtractor';
import { EpubExtractor } from './EpubExtractor';
import { HtmlExtractor } from './HtmlExtractor';
import { PdfExtractor } from './PdfExtractor';
import { RtfExtractor } from './RtfExtractor';
import { TxtExtractor } from './TxtExtractor';
import { type Extractor, ImportError, throwIfCancelled, yieldToUi } from './types';

const extractors: Record<string, Extractor> = {
  txt: TxtExtractor,
  pdf: PdfExtractor,
  docx: DocxExtractor,
  epub: EpubExtractor,
  rtf: RtfExtractor,
  html: HtmlExtractor,
  htm: HtmlExtractor,
};

export const ACCEPT = '.txt,.pdf,.docx,.doc,.epub,.rtf,.html,.htm';
export const extensionOf = (name: string) => name.split('.').pop()?.toLowerCase() ?? '';

export function validateFile(file: File, maxMB: number): Extractor {
  const ext = extensionOf(file.name);
  if (ext === 'doc') throw new ImportError('legacy-doc');
  const extractor = extractors[ext];
  if (!extractor) throw new ImportError('unsupported');
  if (file.size === 0) throw new ImportError('empty');
  if (file.size > maxMB * 1024 * 1024) throw new ImportError('too-large');
  return extractor;
}

export interface ImportOptions {
  maxMB?: number;
  detectChapters?: boolean;
  signal?: AbortSignal;
  onProgress?: (fraction: number, stage: 'read' | 'process' | 'save') => void;
}

export async function importBook(file: File, repo: LibraryRepository, options: ImportOptions = {}): Promise<Book> {
  const { maxMB = 50, detectChapters = true, signal, onProgress } = options;
  const extractor = validateFile(file, maxMB);
  throwIfCancelled(signal);
  onProgress?.(0.02, 'read');
  const result = await extractor.extract(file, { signal, progress: (f) => onProgress?.(0.02 + f * 0.73, 'read') });
  throwIfCancelled(signal);
  onProgress?.(0.8, 'process');
  await yieldToUi();

  const { paragraphs, chapters } = buildContent(result.blocks, detectChapters);
  const all = paragraphs.join('\n');
  const wordCount = countWords(all);
  if (!wordCount) throw new ImportError(extractor.format === 'pdf' ? 'ocr-required' : 'empty');

  const format: BookFormat = extractor.format;
  const now = Date.now();
  const book: Book = {
    id: newId(),
    title: normalizeText(result.title || file.name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ')).trim(),
    author: normalizeText(result.author || '').trim(),
    category: '',
    language: detectLanguage(all),
    format,
    wordCount,
    chapterCount: chapters.length,
    createdAt: now,
    updatedAt: now,
    lastOpenedAt: 0,
    lastPlayedAt: 0,
    readingProgress: 0,
    lastReadPosition: { paragraph: 0, char: 0 },
    coverReference: result.cover ?? null,
    favourite: false,
    libraryType: repo.kind,
  };
  const content: BookContent = { bookId: book.id, paragraphs, chapters };
  throwIfCancelled(signal);
  onProgress?.(0.9, 'save');
  try {
    await repo.addBook(book, content);
  } catch (error: any) {
    const name = `${error?.name} ${error?.inner?.name}`;
    throw new ImportError(name.includes('Quota') ? 'quota' : 'database');
  }
  onProgress?.(1, 'save');
  return book;
}
