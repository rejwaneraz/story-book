import { textToBlocks } from '../../utils/text';
import { readText } from './TxtExtractor';
import { type Extractor, ImportError } from './types';

const IGNORED = new Set(['fonttbl', 'colortbl', 'stylesheet', 'info', 'pict', 'object', 'header', 'footer', 'headerl', 'headerr', 'footerl', 'footerr', 'footnote', 'listtable', 'listoverridetable', 'generator', 'themedata', 'datastore']);
const SYMBOLS: Record<string, string> = { par: '\n\n', sect: '\n\n', page: '\n\n', line: '\n', tab: ' ', emdash: '—', endash: '–', lquote: '‘', rquote: '’', ldblquote: '“', rdblquote: '”', bullet: '•', cell: ' ', row: '\n' };

/** Small RTF reader: handles groups, \uN Unicode (incl. Bengali) and \'hh bytes. */
export function rtfToText(rtf: string): string {
  if (!rtf.startsWith('{\\rtf')) throw new ImportError('invalid-rtf');
  const ansi = new TextDecoder('windows-1252');
  const token = /\\([a-zA-Z]+)(-?\d+)? ?|\\'([0-9a-fA-F]{2})|\\([^a-zA-Z])|([{}])|([\r\n]+)|([^\\{}\r\n]+)/g;
  const stack: { skip: boolean; uc: number }[] = [];
  let state = { skip: false, uc: 1 };
  let pending = 0; // fallback characters to drop after \uN
  let out = '';
  let m: RegExpExecArray | null;
  while ((m = token.exec(rtf))) {
    const [, word, arg, hex, symbol, brace, , text] = m;
    if (brace === '{') {
      stack.push(state);
      state = { ...state };
      pending = 0;
    } else if (brace === '}') {
      state = stack.pop() ?? state;
      pending = 0;
    } else if (word) {
      if (IGNORED.has(word)) state.skip = true;
      else if (word === 'uc') state.uc = Number(arg ?? 1);
      else if (word === 'u') {
        if (!state.skip) out += String.fromCharCode((Number(arg) + 65536) % 65536);
        pending = state.uc;
      } else if (!state.skip && SYMBOLS[word]) out += SYMBOLS[word];
    } else if (hex) {
      if (pending) pending--;
      else if (!state.skip) out += ansi.decode(new Uint8Array([parseInt(hex, 16)]));
    } else if (symbol) {
      if (symbol === '*') state.skip = true;
      else if (pending) pending--;
      else if (!state.skip && '\\{}'.includes(symbol)) out += symbol;
      else if (!state.skip && symbol === '~') out += ' ';
    } else if (text) {
      const rest = text.slice(pending);
      pending = Math.max(0, pending - text.length);
      if (!state.skip) out += rest;
    }
  }
  return out;
}

export const RtfExtractor: Extractor = {
  format: 'rtf',
  async extract(file, ctx) {
    return { blocks: textToBlocks(rtfToText(await readText(file, ctx))) };
  },
};
