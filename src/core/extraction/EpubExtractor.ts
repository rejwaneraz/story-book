import JSZip from 'jszip';
import type { Block } from '../../utils/text';
import { htmlToBlocks } from './HtmlExtractor';
import { type Extractor, ImportError, throwIfCancelled, yieldToUi } from './types';

const MAX_UNPACKED = 80 * 1024 * 1024;

const xml = (source: string) => new DOMParser().parseFromString(source, 'application/xml');
const all = (node: Document, name: string) => Array.from(node.getElementsByTagNameNS('*', name));

function resolve(base: string, href: string) {
  const parts = base.split('/').slice(0, -1);
  for (const p of decodeURIComponent(href.split('#')[0]).split('/')) {
    if (p === '..') parts.pop();
    else if (p && p !== '.') parts.push(p);
  }
  return parts.join('/');
}

/** Small thumbnail so covers do not bloat book metadata. */
async function thumbnail(blob: Blob): Promise<string | null> {
  if (typeof createImageBitmap !== 'function') return null;
  try {
    const image = await createImageBitmap(blob);
    const canvas = document.createElement('canvas');
    canvas.width = 240;
    canvas.height = Math.round((240 * image.height) / image.width);
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    image.close();
    return canvas.toDataURL('image/jpeg', 0.78);
  } catch {
    return null;
  }
}

/** Reads the OPF package and follows the spine in reading order. */
export const EpubExtractor: Extractor = {
  format: 'epub',
  async extract(file, ctx) {
    try {
      const zip = await JSZip.loadAsync(await file.arrayBuffer());
      const read = async (path: string) => {
        const entry = zip.file(path);
        if (!entry) throw new ImportError('invalid-epub');
        return entry.async('string');
      };
      const container = xml(await read('META-INF/container.xml'));
      const opfPath = all(container, 'rootfile')[0]?.getAttribute('full-path');
      if (!opfPath) throw new ImportError('invalid-epub');
      const opf = xml(await read(opfPath));
      const items = new Map(all(opf, 'item').map((i) => [i.getAttribute('id')!, i]));
      const spine = all(opf, 'itemref').map((r) => items.get(r.getAttribute('idref')!)).filter(Boolean) as Element[];
      if (zip.file('META-INF/rights.xml')) throw new ImportError('encrypted');

      const blocks: Block[] = [];
      let size = 0;
      for (let i = 0; i < spine.length; i++) {
        throwIfCancelled(ctx.signal);
        if (spine[i].getAttribute('properties')?.includes('nav')) continue;
        const html = await read(resolve(opfPath, spine[i].getAttribute('href')!));
        size += html.length;
        if (size > MAX_UNPACKED) throw new ImportError('too-large');
        blocks.push(...htmlToBlocks(html));
        ctx.progress((i + 1) / spine.length);
        await yieldToUi();
      }

      const coverId = all(opf, 'meta').find((m) => m.getAttribute('name') === 'cover')?.getAttribute('content');
      const coverItem = all(opf, 'item').find((i) => i.getAttribute('properties')?.includes('cover-image')) ?? (coverId ? items.get(coverId) : undefined);
      let cover: string | null = null;
      const coverEntry = coverItem && zip.file(resolve(opfPath, coverItem.getAttribute('href')!));
      if (coverEntry) cover = await thumbnail(new Blob([await coverEntry.async('arraybuffer')], { type: coverItem!.getAttribute('media-type') ?? 'image/jpeg' }));

      return { blocks, cover, title: all(opf, 'title')[0]?.textContent?.trim(), author: all(opf, 'creator')[0]?.textContent?.trim() };
    } catch (error) {
      if (error instanceof ImportError) throw error;
      throw new ImportError('invalid-epub');
    }
  },
};
