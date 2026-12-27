import DOMPurify from 'dompurify';
import { type Block, textToBlocks } from '../../utils/text';
import { readText } from './TxtExtractor';
import type { Extractor } from './types';

const BLOCK = new Set('ADDRESS ARTICLE ASIDE BLOCKQUOTE BODY CAPTION DD DIV DL DT FIGCAPTION FIGURE FOOTER H1 H2 H3 H4 H5 H6 HEADER HR LI MAIN NAV OL P PRE SECTION TABLE TR UL'.split(' '));
const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'HEAD', 'SVG', 'IFRAME']);

/** Walks a parsed (never rendered) document and returns its text blocks. */
export function htmlToBlocks(html: string): Block[] {
  const clean = DOMPurify.sanitize(html, { WHOLE_DOCUMENT: true, FORBID_TAGS: ['style', 'img', 'video', 'audio', 'form'] });
  const doc = new DOMParser().parseFromString(clean, 'text/html');
  const blocks: Block[] = [];
  let buffer = '';
  let heading = false;
  const flush = () => {
    const text = buffer.replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').trim();
    if (text) blocks.push({ text, heading });
    buffer = '';
    heading = false;
  };
  const walk = (node: Node, pre: boolean) => {
    if (node.nodeType === 3) {
      buffer += pre ? node.textContent : (node.textContent ?? '').replace(/\s+/g, ' ');
      return;
    }
    if (node.nodeType !== 1) return;
    const tag = (node as Element).tagName.toUpperCase();
    if (SKIP.has(tag)) return;
    if (tag === 'BR') {
      buffer += '\n';
      return;
    }
    const isBlock = BLOCK.has(tag);
    if (isBlock) flush();
    if (/^H[1-3]$/.test(tag)) heading = true;
    node.childNodes.forEach((c) => walk(c, pre || tag === 'PRE'));
    if (isBlock) flush();
    else if (tag === 'TD' || tag === 'TH') buffer += ' ';
  };
  walk(doc.body, false);
  flush();
  return blocks;
}

export const HtmlExtractor: Extractor = {
  format: 'html',
  async extract(file, ctx) {
    const source = await readText(file, ctx);
    const title = new DOMParser().parseFromString(source, 'text/html').title.trim();
    const blocks = htmlToBlocks(source);
    return { blocks: blocks.length ? blocks : textToBlocks(''), title: title || undefined };
  },
};
