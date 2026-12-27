import { type BrowserContext, type Page, chromium, expect, test } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const URL = 'http://localhost:4173';
const story = Array.from({ length: 60 }, (_, i) => `অনুচ্ছেদ ${i + 1}: বৃষ্টিভেজা সন্ধ্যায় চাঁদের আলোয় গল্প শুরু হলো। ক্ষুদ্র স্বপ্নেরা জেগে উঠল।`).join('\n\n');

function minimalPdf(text: string) {
  const stream = `BT /F1 14 Tf 72 720 Td (${text}) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let body = '%PDF-1.4\n';
  const offsets = objects.map((o, i) => {
    const at = body.length;
    body += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return at;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(body);
}

async function chooseFile(page: Page, name: string, buffer: Buffer) {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Choose file' }).click();
  await (await chooser).setFiles({ name, mimeType: 'application/octet-stream', buffer });
}

async function holdLogo(page: Page) {
  const box = (await page.getByTestId('logo').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(3300);
  await page.mouse.up();
}

const enterPin = async (page: Page, pin: string) => {
  for (const d of pin) await page.getByRole('button', { name: d, exact: true }).click();
};
const noHint = async (page: Page) => expect(await page.locator('body').innerText()).not.toMatch(/vault|private|ভল্ট|প্রাইভেট/i);

test('library persistence and private isolation', async () => {
  const profile = mkdtempSync(join(tmpdir(), 'storynest-'));
  const errors: string[] = [];
  const open = async (): Promise<[BrowserContext, Page]> => {
    const context = await chromium.launchPersistentContext(profile, { viewport: { width: 390, height: 844 } });
    const page = context.pages()[0] ?? (await context.newPage());
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(URL);
    await expect(page.getByTestId('logo')).toBeVisible();
    await expect(page.getByText('Your Stories. Your World. Your Privacy.')).toHaveCount(0);
    return [context, page];
  };
  const nav = (page: Page, name: string) => page.getByRole('navigation').getByRole('button', { name, exact: true }).click();

  let [context, page] = await open();
  await noHint(page);
  await page.getByRole('button', { name: 'Import Book' }).click();
  await noHint(page);
  await chooseFile(page, 'বৃষ্টির গল্প.txt', Buffer.from(story));
  await expect(page.getByText('Imported.', { exact: false })).toBeVisible();
  await chooseFile(page, 'sample.pdf', minimalPdf('A real PDF sentence extracted by the worker.'));
  await expect(page.getByRole('button', { name: 'Open book' })).toBeVisible();

  await nav(page, 'Library');
  await page.getByRole('button', { name: /বৃষ্টির গল্প/ }).click();
  await page.getByRole('button', { name: 'Read', exact: true }).click();
  await expect(page.getByTestId('reader-text')).toContainText('অনুচ্ছেদ 1:');
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'test-results/reader.png' });
  await page.getByTestId('reader-text').locator('xpath=..').evaluate((el) => (el.scrollTop = el.scrollHeight / 2));
  await page.waitForTimeout(1500);
  await context.close();

  [context, page] = await open();
  await expect(page.getByText('Continue Reading')).toBeVisible();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'test-results/home.png' });
  await page.getByRole('button', { name: /বৃষ্টির গল্প.*%/ }).first().click();
  await page.waitForTimeout(800);
  const top = await page.getByTestId('reader-text').locator('xpath=..').evaluate((el) => el.scrollTop);
  expect(top).toBeGreaterThan(1000);
  if (!(await page.getByRole('button', { name: 'Back' }).isVisible())) await page.mouse.click(20, 420);
  await page.getByRole('button', { name: 'Back' }).click();

  // Hidden entry, set-up, private import.
  await holdLogo(page);
  await expect(page.getByText('Create a 6-digit PIN')).toBeVisible();
  await enterPin(page, '482913');
  await enterPin(page, '482913');
  await page.getByLabel('Recovery password', { exact: true }).fill('a long recovery phrase');
  await page.getByLabel('Repeat password').fill('a long recovery phrase');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('No books yet')).toBeVisible();
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await chooseFile(page, 'গোপন ডায়েরি.txt', Buffer.from('এই লেখা শুধু আমার জন্য।'));
  await expect(page.getByText('Imported.', { exact: false })).toBeVisible();
  await nav(page, 'Library');
  await expect(page.getByText('গোপন ডায়েরি').first()).toBeVisible();
  await expect(page.getByText('বৃষ্টির গল্প')).toHaveCount(0);
  await page.screenshot({ path: 'test-results/vault.png' });
  await page.getByRole('button', { name: 'Lock', exact: true }).click();

  await noHint(page);
  await expect(page.getByText('গোপন ডায়েরি')).toHaveCount(0);
  for (const tab of ['Library', 'History', 'Settings']) {
    await nav(page, tab);
    await expect(page.getByText('গোপন ডায়েরি')).toHaveCount(0);
    await noHint(page);
  }
  await context.close();

  [context, page] = await open();
  await expect(page.getByText('গোপন ডায়েরি')).toHaveCount(0);
  await holdLogo(page);
  await expect(page.getByText('Enter PIN')).toBeVisible();
  await expect(page.getByText('গোপন ডায়েরি')).toHaveCount(0);
  await enterPin(page, '000000');
  await expect(page.getByRole('alert')).toContainText('Incorrect PIN');
  await enterPin(page, '482913');
  await expect(page.getByText('গোপন ডায়েরি').first()).toBeVisible();
  const stored = await page.evaluate(
    () =>
      new Promise<string>((resolve) => {
        const req = indexedDB.open('storynest');
        req.onsuccess = async () => {
          const db = req.result;
          let all = '';
          for (const name of Array.from(db.objectStoreNames))
            all += await new Promise<string>((r) => {
              const q = db.transaction(name).objectStore(name).getAll();
              q.onsuccess = () => r(JSON.stringify(q.result));
            });
          resolve(all);
        };
      }),
  );
  expect(stored).not.toContain('গোপন');
  await context.close();
  expect(errors).toEqual([]);
});
