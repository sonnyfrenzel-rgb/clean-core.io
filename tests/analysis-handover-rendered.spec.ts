import { test, expect, type Page } from './helpers/test';
import fs from 'fs';
import path from 'path';
import JSZip from 'jszip';
import { seedLayoutProject } from './helpers/analyze-layout';
import { signInThroughForm } from './helpers/seed-project';

/**
 * Rendered: the analysis handover of release 3.5.5 (mockup `docs/roadmap/analysis-handover-mockup.html`, screens 1–4;
 * the pure half is `tests/analysis-handover.spec.ts`). Needs the emulators and a server.
 *
 *   - screen 1: the third ending in Analyze, Business, and the entry in the Export menu (IT) — both lead to the sub-page;
 *   - screen 2: the sub-page at 1440 and 390 px — all chapters on, excerpts and AI off, one primary, no sideways scroll;
 *   - screens 3–4: the preview, and the download — one ZIP of Word, BPMN and the workbook by default, a single file
 *     when one format is chosen, the PDF from the print dialog; no request to a model and no write while it happens;
 *   - an invited reader (P8) gets it too, without the signed audit pack.
 *
 * `HANDOVER_SHOTS=<dir>` also saves the screenshots of the built page there (the mockup comparison).
 */

const SHOTS = process.env.HANDOVER_SHOTS || '';

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
}

/** Every request a model call or a write would make. */
function watchRequests(page: Page): string[] {
  const seen: string[] = [];
  page.on('request', (req) => {
    const url = req.url();
    if (/\/api\/gemini|\/api\/projects\/[^/]+\/(?:process-naming|statement-proposal)$|Write\/channel|:commit\b|\/api\/projects\/[^/]+\/commands/.test(url)) seen.push(`${req.method()} ${url}`);
  });
  return seen;
}

async function openHandover(page: Page, projectId: string) {
  await page.goto(`/project/${projectId}/analyze/handover`, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('[data-handover-chapters]')).toBeVisible({ timeout: 120_000 });
  // The process, the rules and the levels arrive after the first paint; the page says so while they are read.
  await expect(page.locator('[data-handover-pending]')).toHaveCount(0, { timeout: 120_000 });
}

/** The preview's sheets one by one — the cover, the contents and the chapters — for the mockup comparison. */
async function sheetShots(page: Page, width: number) {
  if (!SHOTS) return;
  for (const n of [1, 2, 3, 4, 5, 6, 7]) {
    const sheet = page.locator(`[data-handover-viewer] [data-handover-page-sheet="${n}"]`).first();
    if (await sheet.count()) await sheet.screenshot({ path: path.join(SHOTS, `screen3-sheet${n}-${width}.png`) });
  }
}

test.describe('rendered: the analysis handover (needs the emulators and a server)', () => {
  test('screen 1: the third ending and the Export entry lead to the sub-page', async ({ page }) => {
    test.setTimeout(300_000);
    const seeded = await seedLayoutProject('ho-entry');
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.addInitScript((id) => window.localStorage.setItem(`cc.analyze.walked.${id}`, '1'), seeded.po);
    await signInThroughForm(page, seeded);
    await page.goto(`/project/${seeded.po}/analyze`, { waitUntil: 'domcontentloaded' });
    const full = page.locator('[data-analyze-endings="full"]');
    await expect(full).toBeVisible({ timeout: 120_000 });
    const handover = full.locator('[data-analyze-ending="handover"]');
    await expect(handover).toContainText('Take the analysis to your own tools');
    await expect(handover.locator('[data-analyze-ending-open="handover"]')).toHaveAttribute('data-cc-button', 'secondary');
    await expect(full.locator('[data-analyze-ending-open]')).toHaveCount(3);
    await expect(full.locator('[data-cc-button="primary"]')).toHaveCount(0);
    await handover.scrollIntoViewIfNeeded();
    await shot(page, 'screen1-endings-1440');
    await handover.locator('[data-analyze-ending-open="handover"]').click();
    await page.waitForURL(new RegExp(`/project/${seeded.po}/analyze/handover$`), { timeout: 60_000 });
    await expect(page.locator('[data-handover-chapters]')).toBeVisible({ timeout: 120_000 });

    // The Export menu of the IT view, beside Confluence where a narrative is stored (this run has none).
    await page.goto(`/project/${seeded.po}/analyze?view=it`, { waitUntil: 'domcontentloaded' });
    const menu = page.locator('[data-analyze-export-menu]').first();
    await expect(menu).toBeVisible({ timeout: 120_000 });
    await menu.click();
    const entry = page.locator('[data-analyze-export-handover]').first();
    await expect(entry).toBeVisible();
    await expect(entry).toContainText('Analysis handover');
    await shot(page, 'screen1-export-menu-1440');
    await entry.click();
    await page.waitForURL(new RegExp(`/project/${seeded.po}/analyze/handover$`), { timeout: 60_000 });
  });

  test('screen 2 at 1440 and 390: every chapter on, excerpts and AI off, one primary, no sideways scroll; the way back is Analyze', async ({ page }) => {
    test.setTimeout(300_000);
    const seeded = await seedLayoutProject('ho-choose');
    await page.setViewportSize({ width: 1440, height: 900 });
    await signInThroughForm(page, seeded);
    const requests = watchRequests(page);
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: width > 600 ? 900 : 844 });
      await openHandover(page, seeded.po);
      await expect(page.locator('[data-stage-title]')).toHaveText('Take the analysis to your own tools');
      await expect(page.locator('[data-stage-back="analyze"]')).toHaveAttribute('href', `/project/${seeded.po}/analyze`);
      const chapters = page.locator('[data-handover-chapter-toggle]');
      expect(await chapters.count()).toBe(9);
      for (let i = 0; i < 9; i += 1) await expect(chapters.nth(i)).toBeChecked();
      await expect(page.locator('input[data-handover-excerpts]')).not.toBeChecked();
      await expect(page.locator('input[data-handover-ai]')).not.toBeChecked();
      await expect(page.locator('input[data-handover-ai]')).toBeDisabled();
      for (const f of ['docx', 'pdf', 'bpmn', 'xlsx']) await expect(page.locator(`input[data-handover-format-toggle="${f}"]`)).toBeChecked();
      for (const f of ['md', 'html', 'csv', 'auditpack']) await expect(page.locator(`input[data-handover-format-toggle="${f}"]`)).not.toBeChecked();
      await expect(page.locator('[data-handover-page] [data-cc-button="primary"]')).toHaveCount(1);
      await expect(page.locator('[data-handover-download]')).toHaveText('Download 4 files');
      const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(sideways, `no sideways scroll at ${width}px`).toBeLessThanOrEqual(0);
      await shot(page, `screen2-choose-${width}`);
      await page.locator('[data-handover-preview]').click();
      await expect(page.locator('[data-handover-viewer]').first()).toBeVisible();
      await expect(page.locator('[data-handover-cover-statement]').first()).toContainText('this document itself is not signed');
      const previewSideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(previewSideways, `no sideways scroll in the preview at ${width}px`).toBeLessThanOrEqual(0);
      await shot(page, `screen3-preview-${width}`);
      await sheetShots(page, width);
    }
    expect(requests, 'opening the handover calls no model and writes nothing').toEqual([]);
  });

  test('screens 3–4: the download — one ZIP by default, a single file for one format, the PDF from the print dialog, nothing sent', async ({ page }) => {
    test.setTimeout(300_000);
    const seeded = await seedLayoutProject('ho-download');
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.addInitScript(() => {
      (window as unknown as { __printed: number }).__printed = 0;
      window.print = () => {
        (window as unknown as { __printed: number }).__printed += 1;
      };
    });
    await signInThroughForm(page, seeded);
    await openHandover(page, seeded.po);
    const requests = watchRequests(page);

    const [zipDownload] = await Promise.all([page.waitForEvent('download', { timeout: 120_000 }), page.locator('[data-handover-download]').click()]);
    expect(zipDownload.suggestedFilename()).toBe('Z_MM_PO_APPROVAL-analysis-handover.zip');
    const zipPath = await zipDownload.path();
    const zip = await JSZip.loadAsync(fs.readFileSync(zipPath!));
    const names = Object.keys(zip.files).sort();
    expect(names).toEqual(['Z_MM_PO_APPROVAL-analysis-handover.docx', 'Z_MM_PO_APPROVAL-analysis-tables.xlsx', 'Z_MM_PO_APPROVAL_Process.bpmn']);
    const docx = await JSZip.loadAsync(await zip.file('Z_MM_PO_APPROVAL-analysis-handover.docx')!.async('nodebuffer'));
    const xml = await docx.file('word/document.xml')!.async('string');
    expect(xml).toContain('this document itself is not signed');
    expect(xml).toContain('1 · At a glance');
    const bpmn = await zip.file('Z_MM_PO_APPROVAL_Process.bpmn')!.async('string');
    expect(bpmn).toContain('<bpmn:definitions');
    await expect(page.locator('[data-handover-files]')).toBeVisible();
    await expect(page.locator('[data-handover-file]')).toHaveCount(4);
    expect(await page.evaluate(() => (window as unknown as { __printed: number }).__printed)).toBe(1);
    await shot(page, 'screen4-files-1440');

    // One format: its own file, no ZIP.
    await page.locator('[data-handover-choose-again]').click();
    for (const f of ['docx', 'pdf', 'bpmn', 'xlsx']) await page.locator(`input[data-handover-format-toggle="${f}"]`).uncheck();
    await page.locator('input[data-handover-format-toggle="md"]').check();
    await expect(page.locator('[data-handover-download]')).toHaveText('Download 1 file');
    const [mdDownload] = await Promise.all([page.waitForEvent('download', { timeout: 60_000 }), page.locator('[data-handover-download]').click()]);
    expect(mdDownload.suggestedFilename()).toBe('Z_MM_PO_APPROVAL-analysis-handover.md');
    const md = fs.readFileSync((await mdDownload.path())!, 'utf8');
    expect(md).toContain('## 8 · Route proposal — not a decision');
    expect(md).toContain('No AI-written text in this document.');
    expect(md).not.toContain('<!-- cc:origin');
    expect(await page.evaluate(() => (window as unknown as { __printed: number }).__printed)).toBe(1);

    expect(requests, 'the download calls no model and writes nothing').toEqual([]);
  });

  test('a source edited after the signed run is refused, with the reason — no chapter is built from it (QA 2dc879a2c170)', async ({ page }) => {
    test.setTimeout(300_000);
    const seeded = await seedLayoutProject('ho-edited');
    const { adminMergeDoc } = await import('./helpers/admin-seed');
    const source = fs.readFileSync(path.join(__dirname, '..', 'public', 'starter-examples', 'Z_MM_PO_APPROVAL.abap'), 'utf8').replace(/\r\n/g, '\n');
    await adminMergeDoc('projects', seeded.po, { legacyCode: `${source}\n* edited after the run` });
    await page.setViewportSize({ width: 1440, height: 900 });
    await signInThroughForm(page, seeded);
    await page.goto(`/project/${seeded.po}/analyze/handover`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-handover-refused]')).toHaveAttribute('data-handover-refused', 'source-changed', { timeout: 120_000 });
    await expect(page.locator('[data-handover-chapters]')).toHaveCount(0);
    await expect(page.locator('[data-handover-download]')).toHaveCount(0);
  });

  test('an invited reader gets the handover too — without the signed audit pack (P8)', async ({ browser }) => {
    test.setTimeout(300_000);
    const seeded = await seedLayoutProject('ho-reader-owner');
    const reader = await seedLayoutProject('ho-reader');
    const { adminMergeDoc } = await import('./helpers/admin-seed');
    await adminMergeDoc('projects', seeded.po, { readers: [reader.uid] });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.addInitScript((id) => window.localStorage.setItem(`cc.analyze.walked.${id}`, '1'), seeded.po);
    await signInThroughForm(page, reader);
    await page.goto(`/project/${seeded.po}/analyze`, { waitUntil: 'domcontentloaded' });
    const full = page.locator('[data-analyze-endings="full"]');
    await expect(full).toBeVisible({ timeout: 120_000 });
    await expect(full.locator('[data-analyze-ending-open="handover"]')).toHaveAttribute('href', `/project/${seeded.po}/analyze/handover`);
    await openHandover(page, seeded.po);
    await expect(page.locator('input[data-handover-format-toggle="auditpack"]')).toBeDisabled();
    await expect(page.locator('[data-handover-format="auditpack"]')).toContainText('Only the owner can have the server sign the audit pack');
    await page.close();
  });
});
