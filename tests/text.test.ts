import { describe, expect, it } from 'vitest';
import { buildContent, chunkText, detectLanguage, graphemes, normalizeText, splitByScript, textToBlocks } from '../src/utils/text';

const bangla = 'ক্ষ জ্ঞ ঙ্ক র্ক ক্র হ্ম চাঁদ হসন্‌ত র‍্যাব উৎস দুঃখ ০১২৩৪৫৬৭৮৯। “কেমন আছ?”';

describe('Bengali Unicode integrity', () => {
  it('keeps conjuncts, ZWJ/ZWNJ, chandrabindu, digits and punctuation', () => {
    expect(normalizeText(bangla)).toBe(bangla.normalize('NFC'));
    expect(normalizeText(bangla)).toContain('\u200D');
    expect(normalizeText(bangla)).toContain('\u200C');
  });
  it('composes split vowel signs and removes only invisible noise', () => {
    expect(normalizeText('\uFEFFক\u09C7\u09BE\u200B')).toBe('কো');
  });
  it('never splits a conjunct', () => {
    expect(graphemes('ক্ষ')).toEqual(['ক্ষ']);
    const word = 'স্ত্রী'.repeat(100);
    const chunks = chunkText(word, 20);
    expect(chunks.join('')).toBe(word);
    for (const c of chunks) {
      expect(c.length).toBeLessThanOrEqual(20);
      expect(c.endsWith('\u09CD')).toBe(false);
      expect(/^\p{M}/u.test(c)).toBe(false);
    }
  });
});

describe('TTS chunking', () => {
  it('is lossless, bounded and does not cut words', () => {
    const text = 'আমি বাংলায় গান গাই। This is English. আমি আমার আমিকে চিরদিন খুঁজে পাই! '.repeat(20);
    const chunks = chunkText(text, 80);
    expect(chunks.join('')).toBe(text);
    expect(chunks.every((c) => c.length <= 80)).toBe(true);
    expect(chunks.slice(0, -1).every((c) => /\s$/.test(c))).toBe(true);
  });
  it('separates mixed-language runs', () => {
    expect(splitByScript('আমি StoryNest অ্যাপ পড়ি').map((r) => r.lang)).toEqual(['bn', 'en', 'bn']);
    expect(detectLanguage('আমি বাংলায় গান গাই')).toBe('bn');
    expect(detectLanguage('hello আমি world বাংলা')).toBe('mixed');
  });
});

describe('structure detection', () => {
  it('finds Bengali and English chapters and keeps verse lines', () => {
    const { chapters, paragraphs } = buildContent(textToBlocks('অধ্যায় ১\n\nএক লাইন\nদুই লাইন\n\nChapter 2\n\nText.'));
    expect(chapters.map((c) => c.title)).toEqual(['অধ্যায় ১'.normalize('NFC'), 'Chapter 2']);
    expect(paragraphs[1]).toBe('এক লাইন\nদুই লাইন');
  });
  it('does not truncate very long paragraphs', () => {
    const long = 'দীর্ঘ বাক্য। '.repeat(2000).trim();
    const { paragraphs } = buildContent([{ text: long }]);
    expect(paragraphs.join(' ')).toBe(long.normalize('NFC'));
  });
});
