import type { Chapter, Language } from '../models';

const BENGALI = /[\u0980-\u09FF]/g;
const LATIN = /[A-Za-z]/g;

/**
 * Conservative normalisation. NFC keeps canonical Bengali sequences intact, and
 * ZWJ / ZWNJ (U+200D / U+200C) are kept because they change conjunct shapes (র‍্য).
 */
export function normalizeText(input: string): string {
  return input
    .replace(/\r\n?|\u2028|\u2029/g, '\n')
    .replace(/[\uFEFF\u200B\u00AD]/g, '')
    .replace(/[\u0000-\u0008\u000B\u000E-\u001F\u007F]/g, '')
    .replace(/\f/g, '\n\n')
    .replace(/[\t\u00A0 ]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .normalize('NFC');
}

export function detectLanguage(text: string): Language {
  const sample = text.slice(0, 20000);
  const bn = sample.match(BENGALI)?.length ?? 0;
  const en = sample.match(LATIN)?.length ?? 0;
  const total = bn + en || 1;
  if (bn / total > 0.8) return 'bn';
  if (en / total > 0.8) return 'en';
  return 'mixed';
}

export function countWords(text: string): number {
  let n = 0;
  const re = /[\p{L}\p{N}][\p{L}\p{M}\p{N}\u200C\u200D'’-]*/gu;
  while (re.exec(text)) n++;
  return n;
}

/**
 * Grapheme clusters, never separating virama-joined Bengali conjuncts. A regex is
 * used because Intl.Segmenter slows down quadratically on very long strings.
 */
export function graphemes(text: string): string[] {
  const out: string[] = [];
  for (const g of text.match(/\P{M}[\p{M}\u200C\u200D]*|\p{M}+/gu) ?? []) {
    const last = out.length - 1;
    if (last >= 0 && /(\u09CD|\u200D)$/.test(out[last])) out[last] += g;
    else out.push(g);
  }
  return out;
}

/**
 * Splits text into chunks of at most `max` characters: sentence boundaries first,
 * then spaces, and only for a giant unbroken word, grapheme boundaries.
 * Joining the chunks gives back the original text exactly.
 */
export function chunkText(text: string, max = 180): string[] {
  const chunks: string[] = [];
  let current = '';
  const flush = () => {
    if (current) chunks.push(current);
    current = '';
  };
  const add = (piece: string) => {
    if (current.length + piece.length > max) flush();
    current += piece;
  };
  const sentences = text.match(/[\s\S]*?(?:[।॥?!…\n]+["'”’)]*\s*|\.+["'”’)]*(?:\s+|$)|$)/g) ?? [text];
  for (const sentence of sentences) {
    if (!sentence) continue;
    if (sentence.length <= max) {
      add(sentence);
      continue;
    }
    for (const word of sentence.match(/\s*\S+\s*|\s+/g) ?? []) {
      if (word.length <= max) add(word);
      else for (const g of graphemes(word)) add(g);
    }
  }
  flush();
  return chunks;
}

/** Splits a chunk into Bengali and Latin runs so each can use a matching voice. */
export function splitByScript(text: string): { lang: 'bn' | 'en'; text: string }[] {
  const runs: { lang: 'bn' | 'en'; text: string }[] = [];
  for (const token of text.match(/\s*\S+\s*/g) ?? []) {
    const lang = /[\u0980-\u09FF]/.test(token) ? 'bn' : /[A-Za-z]/.test(token) ? 'en' : null;
    const last = runs[runs.length - 1];
    if (last && (lang === null || last.lang === lang)) last.text += token;
    else runs.push({ lang: lang ?? 'bn', text: token });
  }
  return runs;
}

export interface Block {
  text: string;
  heading?: boolean;
}

/** Turns plain text into paragraphs, preserving poetry line breaks. */
export function textToBlocks(text: string): Block[] {
  const clean = normalizeText(text).trim();
  if (!clean) return [];
  if (!/\n\s*\n/.test(clean)) return clean.split('\n').filter((l) => l.trim()).map((l) => ({ text: l.trim() }));
  return clean.split(/\n(?:\s*\n)+/).map((block) => {
    const lines = block.trim().split('\n');
    // Hard-wrapped prose has long lines; verse and dialogue have short ones.
    const wrapped = lines.length > 2 && lines.slice(0, -1).filter((l) => l.length >= 55 && l.length <= 90).length >= (lines.length - 1) * 0.8;
    return { text: lines.join(wrapped ? ' ' : '\n') };
  });
}

const HEADING = /^(?:#{1,3}\s+\S|(?:অধ্যায়|অধ্যায়|পরিচ্ছেদ|পর্ব|ভূমিকা|উপসংহার|chapter|part|prologue|epilogue)(?=$|[\s:ঃ।.—–-]))/i;

export function buildContent(blocks: Block[], detectChapters = true): { paragraphs: string[]; chapters: Chapter[] } {
  const paragraphs: string[] = [];
  const chapters: Chapter[] = [];
  for (const block of blocks) {
    let text = normalizeText(block.text).trim();
    if (!text) continue;
    const short = text.length <= 90 && !text.includes('\n');
    if (detectChapters && short && (block.heading || HEADING.test(text.normalize('NFC')))) {
      text = text.replace(/^#{1,3}\s+/, '');
      chapters.push({ title: text, paragraph: paragraphs.length });
    }
    if (text.length > 1800) paragraphs.push(...chunkText(text, 1200).map((c) => c.trim()).filter(Boolean));
    else paragraphs.push(text);
  }
  if (!chapters.length || chapters[0].paragraph > 0) chapters.unshift({ title: chapters.length ? 'Opening' : 'Full text', paragraph: 0 });
  return { paragraphs, chapters };
}

export function progressOf(paragraphs: string[], paragraph: number, char = 0): number {
  let before = 0;
  let total = 0;
  for (let i = 0; i < paragraphs.length; i++) {
    if (i < paragraph) before += paragraphs[i].length;
    total += paragraphs[i].length;
  }
  return total ? Math.min(1, (before + char) / total) : 0;
}

export function chapterAt(chapters: Chapter[], paragraph: number): number {
  let index = 0;
  for (let i = 0; i < chapters.length; i++) if (chapters[i].paragraph <= paragraph) index = i;
  return index;
}

export const newId = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
