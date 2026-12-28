// @ts-expect-error no types
import { ConvertToUnicode } from 'bijoy-unicode-converter';
import type { Block } from '../../utils/text';
import { type Extractor, ImportError, throwIfCancelled } from './types';

export const PdfExtractor: Extractor = {
  format: 'pdf',
  async extract(file, ctx) {
    const { loadPdfjs } = await import('../../platform/web/pdfWorker');
    const pdfjs = await loadPdfjs();
    const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false });
    try {
      const doc = await task.promise;
      const blocks: Block[] = [];
      let characters = 0;
      let paragraph = '';
      for (let n = 1; n <= doc.numPages; n++) {
        throwIfCancelled(ctx.signal);
        const page = await doc.getPage(n);
        const content = await page.getTextContent();
        await page.getOperatorList(); // loads the real font names
        const isBijoy = (id: string) => page.commonObjs.has(id) && /sutonny|bijoy|MJ($|[,-])/i.test(page.commonObjs.get(id)?.name ?? '');
        const lines: { y: number; h: number; runs: { bijoy: boolean; text: string }[] }[] = [];
        for (const item of content.items) {
          if (!('str' in item)) continue;
          const y = item.transform[5];
          const last = lines[lines.length - 1];
          const run = { bijoy: isBijoy(item.fontName), text: item.str };
          if (last && Math.abs(last.y - y) < 2) {
            const prev = last.runs[last.runs.length - 1];
            if (prev.bijoy === run.bijoy || !item.str.trim()) prev.text += item.str;
            else last.runs.push(run);
          } else if (item.str.trim()) lines.push({ y, h: item.height || 10, runs: [run] });
        }
        for (let i = 0; i < lines.length; i++) {
          const gap = i ? Math.abs(lines[i - 1].y - lines[i].y) : 0;
          if (gap > lines[i].h * 1.7 && paragraph) {
            blocks.push({ text: paragraph });
            paragraph = '';
          }
          const text = lines[i].runs.map((r) => (r.bijoy ? ConvertToUnicode('bijoy', r.text) : r.text)).join('').trim();
          characters += text.length;
          paragraph += (paragraph ? ' ' : '') + text;
          if (/[।.?!]["'”’]?$/.test(text) && paragraph.length > 500) {
            blocks.push({ text: paragraph });
            paragraph = '';
          }
        }
        page.cleanup();
        ctx.progress(n / doc.numPages);
      }
      if (paragraph) blocks.push({ text: paragraph });
      // Scanned pages yield (almost) no text layer.
      if (characters < Math.max(20, doc.numPages * 15)) throw new ImportError('ocr-required');
      const info = (await doc.getMetadata().catch(() => null))?.info as { Title?: string; Author?: string } | undefined;
      return { blocks, title: info?.Title?.trim() || undefined, author: info?.Author?.trim() || undefined };
    } catch (error: any) {
      if (error instanceof ImportError) throw error;
      throw new ImportError(error?.name === 'PasswordException' ? 'encrypted' : 'corrupted-pdf');
    } finally {
      await task.destroy();
    }
  },
};
