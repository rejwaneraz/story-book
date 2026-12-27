import { textToBlocks } from '../../utils/text';
import { type ExtractContext, type Extractor, throwIfCancelled, yieldToUi } from './types';

/** Decodes a file in chunks; honours BOMs and falls back to Windows-1252. */
export async function readText(file: Blob, ctx: ExtractContext): Promise<string> {
  const head = new Uint8Array(await file.slice(0, 3).arrayBuffer());
  const utf16 = head[0] === 0xff && head[1] === 0xfe ? 'utf-16le' : head[0] === 0xfe && head[1] === 0xff ? 'utf-16be' : null;
  const decode = async (encoding: string, fatal: boolean) => {
    const decoder = new TextDecoder(encoding, { fatal });
    const step = 512 * 1024;
    const parts: string[] = [];
    for (let at = 0; at < file.size; at += step) {
      throwIfCancelled(ctx.signal);
      const bytes = await file.slice(at, at + step).arrayBuffer();
      // `stream: true` keeps multi-byte characters intact across chunk edges.
      parts.push(decoder.decode(bytes, { stream: true }));
      ctx.progress(Math.min(1, (at + step) / file.size));
      await yieldToUi();
    }
    parts.push(decoder.decode());
    return parts.join('');
  };
  if (utf16) return decode(utf16, false);
  try {
    return await decode('utf-8', true);
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    return decode('windows-1252', false);
  }
}

export const TxtExtractor: Extractor = {
  format: 'txt',
  async extract(file, ctx) {
    return { blocks: textToBlocks(await readText(file, ctx)) };
  },
};
