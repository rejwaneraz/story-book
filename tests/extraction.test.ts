import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { importBook } from '../src/core/extraction/importService';
import { setup, txt } from './helpers';

const BN = 'আষাঢ়ের বৃষ্টিতে চাঁদ ঢাকা পড়ল।'.normalize('NFC');
const zipFile = async (name: string, files: Record<string, string>) => {
  const zip = new JSZip();
  for (const [path, body] of Object.entries(files)) zip.file(path, body);
  return new File([await zip.generateAsync({ type: 'arraybuffer' })], name);
};
const read = async (file: File) => {
  const { publicRepo } = setup();
  const book = await importBook(file, publicRepo);
  return { book, content: (await publicRepo.getContent(book.id))!, publicRepo };
};

describe('extraction', () => {
  it('TXT in UTF-8 and UTF-16', async () => {
    expect((await read(txt('গল্প.txt', BN))).content.paragraphs).toEqual([BN]);
    const utf16 = new Uint8Array(2 + BN.length * 2);
    new DataView(utf16.buffer).setUint16(0, 0xfeff, true);
    [...BN].forEach((c, i) => new DataView(utf16.buffer).setUint16(2 + i * 2, c.charCodeAt(0), true));
    expect((await read(new File([utf16], 'a.txt'))).content.paragraphs).toEqual([BN]);
  });
  it('TXT keeps characters split across read chunks', async () => {
    const text = 'ক'.repeat(400_000);
    const { content } = await read(txt('big.txt', text));
    expect(content.paragraphs.join('')).toBe(text);
  });
  it('HTML is sanitised', async () => {
    const { content, book } = await read(txt('a.html', `<title>শিরোনাম</title><h1>পর্ব ১</h1><p>${BN}</p><script>alert(1)</script><img src=x onerror=alert(2)>`));
    expect(content.paragraphs).toEqual(['পর্ব ১'.normalize('NFC'), BN]);
    expect(book.title).toBe('শিরোনাম'.normalize('NFC'));
  });
  it('RTF unicode escapes', async () => {
    const escaped = [...BN].map((c) => (c.charCodeAt(0) > 127 ? `\\u${c.charCodeAt(0)}?` : c)).join('');
    const { content } = await read(txt('a.rtf', `{\\rtf1\\ansi{\\fonttbl{\\f0 Vrinda;}}\\f0 ${escaped}\\par caf\\'e9}`));
    expect(content.paragraphs).toEqual([BN, 'café']);
  });
  it('DOCX', async () => {
    const file = await zipFile('a.docx', {
      '[Content_Types].xml': '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
      '_rels/.rels': '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
      'word/document.xml': `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>${BN}</w:t></w:r></w:p></w:body></w:document>`,
    });
    expect((await read(file)).content.paragraphs).toEqual([BN]);
  });
  it('EPUB follows the spine', async () => {
    const file = await zipFile('a.epub', {
      'META-INF/container.xml': '<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OPS/book.opf"/></rootfiles></container>',
      'OPS/book.opf': '<package xmlns="http://www.idpf.org/2007/opf" xmlns:dc="http://purl.org/dc/elements/1.1/"><metadata><dc:title>বই</dc:title><dc:creator>লেখক</dc:creator></metadata><manifest><item id="b" href="b.xhtml"/><item id="a" href="a.xhtml"/></manifest><spine><itemref idref="a"/><itemref idref="b"/></spine></package>',
      'OPS/a.xhtml': '<html><body><p>প্রথম</p></body></html>',
      'OPS/b.xhtml': '<html><body><p>দ্বিতীয়</p></body></html>',
    });
    const { content, book } = await read(file);
    expect(content.paragraphs).toEqual(['প্রথম', 'দ্বিতীয়'.normalize('NFC')]);
    expect(book.author).toBe('লেখক');
  });
});

describe('import failures leave no partial book', () => {
  const cases: [string, File, string][] = [
    ['unsupported', txt('a.xyz', 'x'), 'unsupported'],
    ['legacy doc', txt('a.doc', 'x'), 'legacy-doc'],
    ['empty', txt('a.txt', '   \n '), 'empty'],
    ['bad docx', txt('a.docx', 'not a zip'), 'invalid-docx'],
    ['bad epub', txt('a.epub', 'not a zip'), 'invalid-epub'],
    ['bad rtf', txt('a.rtf', 'plain'), 'invalid-rtf'],
  ];
  it.each(cases)('%s', async (_name, file, code) => {
    const { publicRepo } = setup();
    await expect(importBook(file, publicRepo)).rejects.toMatchObject({ code });
    expect(await publicRepo.listBooks()).toEqual([]);
  });
  it('size limit and cancellation', async () => {
    const { publicRepo } = setup();
    await expect(importBook(txt('a.txt', 'x'.repeat(2_000_000)), publicRepo, { maxMB: 1 })).rejects.toMatchObject({ code: 'too-large' });
    const controller = new AbortController();
    const job = importBook(txt('a.txt', 'word '.repeat(500_000)), publicRepo, { signal: controller.signal });
    controller.abort();
    await expect(job).rejects.toMatchObject({ code: 'cancelled' });
    expect(await publicRepo.listBooks()).toEqual([]);
  });
});
