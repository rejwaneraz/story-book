/**
 * No OCR engine is bundled, so scanned PDFs are rejected with `ocr-required`.
 * To add OCR, implement this contract (e.g. ML Kit on Android) and offer it
 * from the import screen only when `isAvailable()` resolves true.
 */
export interface OcrExtractor {
  isAvailable(): Promise<boolean>;
  recognise(page: ImageData, languages: ('ben' | 'eng')[]): Promise<string>;
}
