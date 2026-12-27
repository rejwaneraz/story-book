import type { BookFormat } from '../../models';
import type { Block } from '../../utils/text';

export type ImportErrorCode =
  | 'unsupported'
  | 'legacy-doc'
  | 'too-large'
  | 'empty'
  | 'corrupted-pdf'
  | 'encrypted'
  | 'ocr-required'
  | 'invalid-docx'
  | 'invalid-epub'
  | 'invalid-rtf'
  | 'quota'
  | 'database'
  | 'cancelled';

export class ImportError extends Error {
  constructor(readonly code: ImportErrorCode) {
    super(code);
  }
}

export interface Extracted {
  blocks: Block[];
  title?: string;
  author?: string;
  cover?: string | null;
}

export interface ExtractContext {
  signal?: AbortSignal;
  progress(fraction: number): void;
}

export interface Extractor {
  format: BookFormat;
  extract(file: File, ctx: ExtractContext): Promise<Extracted>;
}

export const throwIfCancelled = (signal?: AbortSignal) => {
  if (signal?.aborted) throw new ImportError('cancelled');
};

/** Lets the UI repaint and lets a Cancel tap register between chunks. */
export const yieldToUi = () => new Promise<void>((r) => setTimeout(r));
