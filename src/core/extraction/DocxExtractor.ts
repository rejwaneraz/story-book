import mammoth from 'mammoth';
import { htmlToBlocks } from './HtmlExtractor';
import { type Extractor, ImportError, throwIfCancelled } from './types';

export const DocxExtractor: Extractor = {
  format: 'docx',
  async extract(file, ctx) {
    const arrayBuffer = await file.arrayBuffer();
    throwIfCancelled(ctx.signal);
    ctx.progress(0.4);
    // Node (tests) expects `buffer`; the browser build expects `arrayBuffer`.
    const NodeBuffer = (globalThis as any).Buffer;
    const input = NodeBuffer ? { buffer: NodeBuffer.from(arrayBuffer) } : { arrayBuffer };
    try {
      const result = await mammoth.convertToHtml(input as { arrayBuffer: ArrayBuffer }, {
        convertImage: mammoth.images.imgElement(async () => ({ src: '' })),
      });
      return { blocks: htmlToBlocks(result.value) };
    } catch {
      throw new ImportError('invalid-docx');
    }
  },
};
