import { test, expect, type Page } from './helpers/test';
import fs from 'fs';
import path from 'path';
import { seedStageProject, signInThroughForm } from './helpers/seed-project';

/**
 * The head of a tool stays in view while the page scrolls (release 3.6.1, ADR-148, owner request 16.12.2026: "the rows with
 * the views, the tools and the tool sections should scroll along").
 *
 * One mechanism for every tool, in `components/StageHeader.tsx`: the head row (way back, view switch or one-page note,
 * *Invite to view*) and the tool row stick under the shell bar; on a phone only the tool row does. Their height goes to
 * `--cc-stage-pin`, and the "On this page" bar sticks right under them. Checked here, signed in, on every tool:
 *
 *   - at rest nothing is marked stuck;
 *   - scrolled down, the pinned rows stand right under the shell bar (top 56 px), the tool row is in view and marked
 *     stuck, and the view switch is in view where the tool has one (not on a phone);
 *   - the "On this page" bar stands right under the pinned rows, not under them;
 *   - on a phone the pinned tool row starts with the view's name on the tools with views, never beside the pinned switch;
 *   - the tool row starts on a whole tool or group, not in the middle of one beside "2 of 7";
 *   - a click on a section of the bar lands the section below the bar, not beneath it.
 */
const ROOT = path.resolve(__dirname, '..');
const read = (rel: string) => fs.readFileSync(path.resolve(ROOT, rel), 'utf8');
const TOOLS = ['analyze?view=business', 'analyze?view=it', 'analyze?view=management', 'tco', 'design', 'transformation', 'documentation', 'testing', 'delivery'];
const SHELL = 56;

test.describe('the pinned head, by its source', () => {
  test('one mechanism in StageHeader: the header is contents, the rows stick, the height is on the root', () => {
    const header = read('components/StageHeader.tsx');
    expect(header).toMatch(/<header data-stage-header=[^>]*className=\{`contents/);
    expect(header).toMatch(/data-stage-head-pin=""\s+className="[^"]*\bmax-sm:contents\b[^"]*\bsm:sticky\b[^"]*\bsm:top-14\b/);
    expect(header).toMatch(/data-stage-toolbar=""[\s\S]{0,200}className="[^"]*\bmax-sm:sticky\b[^"]*\bmax-sm:top-14\b/);
    expect(header).toContain("setProperty('--cc-stage-pin'");
    // The slim line of 3.5.4 is gone with it: one head, not two.
    expect(header).not.toContain('data-stage-head-slim');
    const css = read('app/globals.css');
    expect(css).toMatch(/\[data-page-anchors\][^{]*\{\s*top: calc\(3\.5rem \+ var\(--cc-stage-pin, 0px\)\);/);
    expect(css).toContain('scroll-padding-top: calc(7.5rem + var(--cc-stage-pin, 0px));');
    // No page draws a pinned head of its own.
    for (const stage of ['analyze', 'design', 'transformation', 'documentation', 'testing', 'tco', 'delivery']) {
      expect(read(`app/(app)/project/[projectId]/${stage}/page.tsx`), stage).not.toContain('data-stage-head-pin');
    }
  });
});

async function state(page: Page) {
  return page.evaluate(() => {
    const rect = (el: Element | null) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return r.width === 0 && r.height === 0 ? null : { top: r.top, bottom: r.bottom };
    };
    const pin = document.querySelector('[data-stage-head-pin]') as HTMLElement | null;
    const row = document.querySelector('[data-stage-toolbar]') as HTMLElement | null;
    const pinned = pin && getComputedStyle(pin).position === 'sticky' ? pin : row;
    return {
      pinned: rect(pinned),
      row: rect(row),
      stuck: row?.getAttribute('data-stuck') ?? null,
      viewSwitch: rect(document.querySelector('[data-stage-view-switch]')),
      viewLabel: rect(document.querySelector('[data-stage-head-view]')),
      viewLabelText: (document.querySelector('[data-stage-head-view]')?.textContent ?? '').trim(),
      // The tool row's left edge: what stands first in the scrolled row is whole, not a word cut by the counter.
      // The current tool stands clear of the end fade (48 px) while more tools follow it.
      currentFaded: (() => {
        const row = document.querySelector('[data-stage-tools-row]') as HTMLElement | null;
        const here = row?.querySelector('a[aria-current="page"]');
        if (!row || !here || row.scrollLeft + row.clientWidth >= row.scrollWidth - 1) return false;
        return here.getBoundingClientRect().right > row.getBoundingClientRect().right - 48 + 1;
      })(),
      rowCut: (() => {
        const row = document.querySelector('[data-stage-tools-row]') as HTMLElement | null;
        if (!row) return null;
        const r = row.getBoundingClientRect();
        const cut = Array.from(row.querySelectorAll('a, [data-stage-tools-group]'))
          .map((el) => el.getBoundingClientRect())
          .filter((b) => b.left < r.left - 0.5 && b.right > r.left + 0.5 && b.right - b.left < 300);
        return cut.length;
      })(),
      anchors: rect(document.querySelector('[data-page-anchors]')),
      pinVar: getComputedStyle(document.documentElement).getPropertyValue('--cc-stage-pin').trim(),
      scrollY: window.scrollY,
      room: document.documentElement.scrollHeight - window.innerHeight,
    };
  });
}

test.describe('the pinned head, rendered', () => {
  test.describe.configure({ mode: 'serial' });

  for (const width of [1440, 768, 640, 639, 390]) {
    test(`stays in view on every tool at ${width}`, async ({ page }) => {
      test.setTimeout(480 * 1000);
      const acct = await seedStageProject({ prefix: `headpin${width}`, acceptTerms: true, rich: true });
      await page.setViewportSize({ width: 1440, height: 900 });
      await signInThroughForm(page, acct);
      await page.setViewportSize({ width, height: width < 600 ? 844 : 900 });
      const off: string[] = [];
      for (const tool of TOOLS) {
        const url = `/project/${acct.projectId}/${tool}`;
        await page.goto(url, { waitUntil: 'domcontentloaded' }).catch(() => page.goto(url, { waitUntil: 'domcontentloaded' }));
        await expect(page.locator('[data-stage-title]').first()).toBeVisible({ timeout: 90_000 });
        await expect(page.locator('[data-stage-toolbar]')).toBeVisible({ timeout: 60_000 });
        await page.waitForTimeout(1500);
        const at = `${tool} @${width}`;

        const rest = await state(page);
        if (rest.stuck !== 'false') off.push(`${at}: the tool row is marked stuck at rest`);
        if (!/^\d+px$/.test(rest.pinVar) || parseInt(rest.pinVar, 10) < 30) off.push(`${at}: --cc-stage-pin is "${rest.pinVar}"`);
        // A page too short to scroll the head away has nothing to pin.
        if (rest.room < 600) continue;

        await page.evaluate(() => window.scrollTo(0, Math.min(1200, document.documentElement.scrollHeight)));
        await expect(page.locator('[data-stage-toolbar]')).toHaveAttribute('data-stuck', 'true', { timeout: 10_000 });
        const s = await state(page);
        if (!s.pinned || Math.abs(s.pinned.top - SHELL) > 1) off.push(`${at}: scrolled, the pinned head is at y=${s.pinned?.top}, not under the shell bar`);
        if (!s.row || s.row.top < SHELL - 1 || s.row.bottom > (width < 600 ? 140 : 200)) off.push(`${at}: scrolled, the tool row is at ${JSON.stringify(s.row)}`);
        if (s.pinned && Math.abs(s.pinned.bottom - SHELL - parseInt(s.pinVar, 10)) > 1) off.push(`${at}: --cc-stage-pin ${s.pinVar} is not the pinned height ${s.pinned.bottom - s.pinned.top}`);
        if (width >= 640 && tool.startsWith('analyze') && (!s.viewSwitch || s.viewSwitch.top < SHELL - 1)) off.push(`${at}: scrolled, the view switch is out of view`);
        // On a phone the pinned tool row names the view on the tools that have views; above 640 px the switch does, and
        // the label is not drawn (never twice).
        const view = /view=(\w+)/.exec(tool)?.[1];
        if (width < 640 && tool.startsWith('analyze')) {
          const want = { business: 'Business', it: 'IT', management: 'Management' }[view ?? 'business'];
          if (!s.viewLabel || s.viewLabelText !== want) off.push(`${at}: scrolled, the tool row says "${s.viewLabelText}", wants "${want}"`);
          else if (s.row && (s.viewLabel.top < s.row.top || s.viewLabel.bottom > s.row.bottom)) off.push(`${at}: the view label stands outside the tool row`);
        }
        if (width >= 640 && s.viewLabel) off.push(`${at}: the phone's view label is drawn beside the pinned switch`);
        if (s.currentFaded) off.push(`${at}: the current tool sits under the end fade of the tool row`);
        if (s.rowCut) off.push(`${at}: the tool row starts in the middle of ${s.rowCut} tool(s)`);
        // Never beneath the pinned rows; once stuck, right under them (a bar that starts further down the page on a phone
        // may not have reached its sticky place yet at this scroll).
        if (s.anchors && s.pinned && s.anchors.top < s.pinned.bottom - 1.5) off.push(`${at}: scrolled, "On this page" is at y=${s.anchors.top}, under the pinned head ending at ${s.pinned.bottom}`);
        if (s.anchors && s.pinned) {
          await page.evaluate(() => {
            const bar = document.querySelector('[data-page-anchors]') as HTMLElement;
            window.scrollBy(0, bar.getBoundingClientRect().top + 400);
          });
          await page.waitForTimeout(300);
          const t = await state(page);
          if (t.anchors && t.pinned && Math.abs(t.anchors.top - t.pinned.bottom) > 1.5) off.push(`${at}: scrolled past it, "On this page" is at y=${t.anchors.top}, the pinned head ends at ${t.pinned.bottom}`);
        }

        // A section of "On this page" lands below the bar.
        const links = page.locator('[data-page-anchors] a[href^="#"]');
        if ((await links.count()) >= 2 && tool !== 'documentation') {
          await page.evaluate(() => window.scrollTo(0, 0));
          const link = links.nth(1);
          const target = ((await link.getAttribute('href')) || '').slice(1);
          await link.click();
          await page.waitForTimeout(1200);
          const landed = await page.evaluate((id) => {
            const el = document.getElementById(id);
            const bar = document.querySelector('[data-page-anchors]');
            const room = document.documentElement.scrollHeight - window.innerHeight - window.scrollY;
            return el && bar ? { top: el.getBoundingClientRect().top, bar: bar.getBoundingClientRect().bottom, room } : null;
          }, target);
          // At the foot of the page a section may stop lower; it may never stop under the bar.
          if (!landed || landed.top < landed.bar - 1) off.push(`${at}: #${target} landed at y=${landed?.top}, under the bar ending at ${landed?.bar}`);
        }
      }
      expect(off, off.join('\n')).toEqual([]);
    });
  }
});
