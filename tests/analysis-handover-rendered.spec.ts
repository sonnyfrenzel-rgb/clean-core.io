import { test, expect, type Page } from './helpers/test';
import fs from 'fs';
import path from 'path';
import JSZip from 'jszip';
import { seedLayoutProject } from './helpers/analyze-layout';
import { signInThroughForm } from './helpers/seed-project';

/**
 * Rendered: the analysis report v2 (mockup `docs/roadmap/analysis-handover-v2-mockup.html`, owner 13.12.2026; the pure
 * halves are `tests/analysis-handover.spec.ts` and `tests/analysis-report.spec.ts`). Needs the emulators and a server.
 *
 *   - the entries: the third ending in Analyze, Business, and the Export menu (IT) — both lead to the sub-page, naming
 *     the view they come from;
 *   - the page at 1440 and 390 px — one choice of reader preselected from the view, the A4 pages beside it with
 *     thumbnails and page numbers, Word + PDF by default, one primary, no sideways scroll;
 *   - the download — Word and the PDF's print dialog by default, a ZIP from three saved formats on, a toast instead
 *     of a files step; no request to a model and no write while it happens;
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
    await page.waitForURL(new RegExp(`/project/${seeded.po}/analyze/handover\\?view=business$`), { timeout: 60_000 });
    await expect(page.locator('[data-handover-chapters]')).toBeVisible({ timeout: 120_000 });
    await expect(page.locator('input[data-handover-preset="process"]')).toBeChecked();

    // The Export menu of the IT view, beside Confluence where a narrative is stored (this run has none).
    await page.goto(`/project/${seeded.po}/analyze?view=it`, { waitUntil: 'domcontentloaded' });
    const menu = page.locator('[data-analyze-export-menu]').first();
    await expect(menu).toBeVisible({ timeout: 120_000 });
    await menu.click();
    const entry = page.locator('[data-analyze-export-handover]').first();
    await expect(entry).toBeVisible();
    await expect(entry).toContainText('Analysis report');
    await shot(page, 'screen1-export-menu-1440');
    await entry.click();
    await page.waitForURL(new RegExp(`/project/${seeded.po}/analyze/handover\\?view=it$`), { timeout: 60_000 });
    await expect(page.locator('input[data-handover-preset="technical"]')).toBeChecked({ timeout: 120_000 });
  });

  test('the page at 1440 and 390: one choice of reader, the A4 pages beside it, Word + PDF by default, one primary, no sideways scroll', async ({ page }) => {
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
      // One choice: four presets, Business's preselected when the address names no view.
      await expect(page.locator('input[data-handover-preset]')).toHaveCount(4);
      await expect(page.locator('input[data-handover-preset="process"]')).toBeChecked();
      await expect(page.locator('[data-handover-view-note]')).toContainText('never written into the file');
      // No stored narrative: no dead AI control (mockup v2, finding 10).
      await expect(page.locator('[data-handover-ai]')).toHaveCount(0);
      for (const f of ['docx', 'pdf']) await expect(page.locator(`input[data-handover-format-toggle="${f}"]`)).toBeChecked();
      for (const f of ['bpmn', 'xlsx', 'md', 'html', 'csv', 'auditpack']) await expect(page.locator(`input[data-handover-format-toggle="${f}"]`)).not.toBeChecked();
      await expect(page.locator('[data-handover-page] [data-cc-button="primary"]')).toHaveCount(1);
      await expect(page.locator('[data-handover-download]')).toHaveText('Download Word + PDF');
      // The real pages: the cover first, a thumbnail per page, "Page n of N".
      const sheets = page.locator('[data-handover-viewer] [data-handover-page-sheet]');
      const n = await sheets.count();
      expect(n).toBeGreaterThan(3);
      await expect(page.locator('[data-handover-thumb]')).toHaveCount(n);
      await expect(page.locator('[data-handover-viewer] [data-handover-sheet-chapter="cover"]')).toHaveCount(1);
      // The executive summary is one sheet, its decision box on it (3.5.9: it spilled onto a third sheet alone).
      await expect(page.locator('[data-handover-viewer] [data-handover-sheet-chapter="summary"]')).toHaveCount(1);
      await expect(page.locator('[data-handover-viewer] [data-handover-sheet-chapter="summary"] [data-report-decision]')).toHaveCount(1);
      await expect(page.locator('[data-handover-cover-statement]').first()).toContainText('is not signed itself');
      await expect(page.locator('[data-handover-viewer] [data-handover-page-sheet="1"]')).toContainText(`Page 1 of ${n}`);
      await expect(page.locator('[data-handover-preview-meta]')).toContainText(`Process handover · ${n} pages · A4`);
      const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(sideways, `no sideways scroll at ${width}px`).toBeLessThanOrEqual(0);
      await shot(page, `report-page-${width}`);
      await sheetShots(page, width);
      // Another reader: the pages change as the reader chooses.
      await page.locator('input[data-handover-preset="complete"]').check();
      await expect(page.locator('[data-handover-preview-meta]')).toContainText('Complete report');
      expect(await sheets.count()).toBeGreaterThan(n);
      await expect(page.locator('[data-handover-viewer] [data-handover-sheet-chapter="appendix"]').first()).toBeVisible();
    }
    // The view in the address preselects, and stays on the page.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/project/${seeded.po}/analyze/handover?view=management`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('input[data-handover-preset="brief"]')).toBeChecked({ timeout: 120_000 });
    expect(requests, 'opening the report calls no model and writes nothing').toEqual([]);
  });

  test('the download: Word and the PDF by default, a ZIP from three saved formats on, a toast — nothing sent', async ({ page }) => {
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

    // Word + PDF: one Word file saved, the PDF through the print dialog.
    const [docxDownload] = await Promise.all([page.waitForEvent('download', { timeout: 120_000 }), page.locator('[data-handover-download]').click()]);
    expect(docxDownload.suggestedFilename()).toBe('Z_MM_PO_APPROVAL-analysis-report.docx');
    const docx = await JSZip.loadAsync(fs.readFileSync((await docxDownload.path())!));
    const xml = await docx.file('word/document.xml')!.async('string');
    expect(xml).toContain('is not signed itself');
    expect(xml).toContain('1 · Executive summary');
    expect(xml).not.toMatch(/Process handover|Business view/);
    await expect(page.locator('[role="status"]').filter({ hasText: 'Your browser was asked to save' })).toBeVisible();
    // No files step: the pages stay.
    await expect(page.locator('[data-handover-viewer]')).toBeVisible();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __printed: number }).__printed)).toBe(1);

    // Three saved formats: one ZIP.
    for (const f of ['bpmn', 'xlsx']) await page.locator(`input[data-handover-format-toggle="${f}"]`).check();
    await expect(page.locator('[data-handover-download]')).toHaveText('Download 4 files as ZIP');
    const [zipDownload] = await Promise.all([page.waitForEvent('download', { timeout: 120_000 }), page.locator('[data-handover-download]').click()]);
    const zip = await JSZip.loadAsync(fs.readFileSync((await zipDownload.path())!));
    expect(zipDownload.suggestedFilename()).toBe('Z_MM_PO_APPROVAL-analysis-report.zip');
    const names = Object.keys(zip.files).sort();
    expect(names).toEqual(['Z_MM_PO_APPROVAL-analysis-report.docx', 'Z_MM_PO_APPROVAL-analysis-tables.xlsx', 'Z_MM_PO_APPROVAL_Process.bpmn']);
    const bpmn = await zip.file('Z_MM_PO_APPROVAL_Process.bpmn')!.async('string');
    expect(bpmn).toContain('<bpmn:definitions');
    // Read back by a real BPMN parser (QA review of dc103d19e0d3): well-formed BPMN 2.0, no warning, one process
    // with its elements and a diagram — not only the root tag's text.
    const moddle = (await import('bpmn-moddle')) as unknown as {
      BpmnModdle: new () => {
        fromXML(xml: string): Promise<{ rootElement: { $type: string; rootElements?: Array<{ $type: string; flowElements?: unknown[] }>; diagrams?: unknown[] }; warnings: Array<{ message: string }> }>;
      };
    };
    const parsedBpmn = await new moddle.BpmnModdle().fromXML(bpmn);
    expect(parsedBpmn.warnings.map((w) => w.message)).toEqual([]);
    expect(parsedBpmn.rootElement.$type).toBe('bpmn:Definitions');
    const processes = (parsedBpmn.rootElement.rootElements ?? []).filter((r) => r.$type === 'bpmn:Process');
    expect(processes.length).toBeGreaterThan(0);
    expect(processes.reduce((n, p) => n + (p.flowElements?.length ?? 0), 0)).toBeGreaterThan(0);
    expect((parsedBpmn.rootElement.diagrams ?? []).length).toBeGreaterThan(0);
    await shot(page, 'report-downloaded-1440');

    // One format: its own file, no ZIP.
    for (const f of ['docx', 'pdf', 'bpmn', 'xlsx']) await page.locator(`input[data-handover-format-toggle="${f}"]`).uncheck();
    await page.locator('input[data-handover-format-toggle="md"]').check();
    await expect(page.locator('[data-handover-download]')).toHaveText('Download Markdown');
    const [mdDownload] = await Promise.all([page.waitForEvent('download', { timeout: 60_000 }), page.locator('[data-handover-download]').click()]);
    expect(mdDownload.suggestedFilename()).toBe('Z_MM_PO_APPROVAL-analysis-report.md');
    const md = fs.readFileSync((await mdDownload.path())!, 'utf8');
    expect(md).toContain('## 7 · Ready to decide? The next step');
    expect(md).toContain('No AI-written text.');
    expect(md).not.toContain('<!-- cc:origin');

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
    await expect(full.locator('[data-analyze-ending-open="handover"]')).toHaveAttribute('href', `/project/${seeded.po}/analyze/handover?view=business`);
    await openHandover(page, seeded.po);
    await expect(page.locator('input[data-handover-format-toggle="auditpack"]')).toBeDisabled();
    await expect(page.locator('[data-handover-format="auditpack"]')).toContainText('Only the owner can have the server sign the audit pack');
    await page.close();
  });
});
