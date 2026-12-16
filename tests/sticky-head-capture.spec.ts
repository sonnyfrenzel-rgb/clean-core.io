import { test, expect } from './helpers/test';
import fs from 'fs';
import path from 'path';
import { seedStageProject, signInThroughForm } from './helpers/seed-project';

/**
 * Not a test — a capture run for the pinned head of a tool (release 3.6.1, ADR-148).
 *
 * Photographs Analyze (Business, IT), Economics and Documentation at 390, 768, 1024 and 1440 px: at rest, scrolled
 * down, and after a click on a section of "On this page". Viewport pictures, not full-page ones: what is pinned only
 * shows in the window.
 *
 * Skipped by default: it writes files. Run it with
 *   STICKY_CAPTURE=1 STICKY_OUT=<dir> npx playwright test tests/sticky-head-capture.spec.ts
 */
const ENABLED = process.env.STICKY_CAPTURE === '1';
const OUT = path.resolve(process.env.STICKY_OUT || path.resolve(__dirname, '..', 'design-capture', 'sticky'));
const PAGES: { name: string; path: string }[] = [
  { name: 'analyze-business', path: 'analyze?view=business' },
  { name: 'analyze-it', path: 'analyze?view=it' },
  { name: 'economics', path: 'tco' },
  { name: 'documentation', path: 'documentation' },
];
const WIDTHS = (process.env.STICKY_WIDTHS || '390,768,1024,1440').split(',').map(Number);

test.describe('pinned head capture', () => {
  test.skip(!ENABLED, 'capture run; set STICKY_CAPTURE=1');

  test('capture', async ({ page }) => {
    test.setTimeout(30 * 60 * 1000);
    fs.mkdirSync(OUT, { recursive: true });
    // The console's errors beside the pictures: a red "Issue" mark in a picture says something broke, not what.
    const errors: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`${page.url()}: ${m.text().slice(0, 400)}`);
    });
    page.on('pageerror', (e) => errors.push(`${page.url()}: ${String(e).slice(0, 400)}`));
    const acct = await seedStageProject({ prefix: 'stickycap', acceptTerms: true, rich: true });
    await page.setViewportSize({ width: 1440, height: 900 });
    await signInThroughForm(page, acct);
    for (const width of WIDTHS) {
      const height = width < 600 ? 844 : width < 1100 ? 1024 : 900;
      await page.setViewportSize({ width, height });
      for (const p of PAGES) {
        // A dev server compiling the page on first visit can abort the navigation once.
        await page.goto(`/project/${acct.projectId}/${p.path}`, { waitUntil: 'domcontentloaded' }).catch(() =>
          page.goto(`/project/${acct.projectId}/${p.path}`, { waitUntil: 'domcontentloaded' }),
        );
        await expect(page.locator('[data-stage-title]').first()).toBeVisible({ timeout: 90_000 });
        await page.waitForTimeout(2500);
        await page.screenshot({ path: path.join(OUT, `${p.name}-${width}-1rest.png`) });
        await page.evaluate(() => window.scrollTo(0, 1200));
        await page.waitForTimeout(700);
        await page.screenshot({ path: path.join(OUT, `${p.name}-${width}-2scrolled.png`) });
        // The pinned rows close up, on the narrow widths where they are tightest.
        if (width < 1000) {
          await page.screenshot({ path: path.join(OUT, `${p.name}-${width}-2scrolled-head.png`), clip: { x: 0, y: 40, width, height: 200 } });
          const geometry = await page.evaluate(() =>
            ['[data-stage-toolbar]', '[data-stage-tools="open"]', '[data-stage-tools-position]', '[data-stage-tools-row]', '[data-stage-tools-group]', '[data-stage-tools-group-open]', 'a[aria-current="page"]', '[data-stage-head-view]'].map((sel) => {
              const el = document.querySelector(sel) as HTMLElement | null;
              const r = el?.getBoundingClientRect();
              return { sel, rect: r ? [r.left, r.top, r.right, r.bottom].map(Math.round) : null, scrollLeft: el?.scrollLeft };
            }),
          );
          fs.writeFileSync(path.join(OUT, `${p.name}-${width}-geometry.json`), JSON.stringify(geometry, null, 1));
        }
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.waitForTimeout(400);
        const links = page.locator('[data-page-anchors] a[href^="#"]');
        const n = await links.count();
        if (n >= 2) {
          await links.nth(Math.min(2, n - 1)).click();
          await page.waitForTimeout(1500);
          await page.screenshot({ path: path.join(OUT, `${p.name}-${width}-3anchor.png`) });
        }
      }
    }
    fs.writeFileSync(path.join(OUT, 'console-errors.txt'), errors.join('\n'));
  });
});
