import { test, expect, type Page } from './helpers/test';
import { seedLayoutProject } from './helpers/analyze-layout';
import { signInThroughForm, type SeededProject } from './helpers/seed-project';

/**
 * Analyze's start mode, rendered (ADR-146; mockup `docs/roadmap/analyze-start-mode-mockup.html`; owner decisions
 * 13.12.2026): the opening screen on the first open of a signed project, at 1440 and at 390, with the guide through
 * the three views after it; Esc; reduced motion; a deep link and a later open that never play it. Needs the
 * emulators and a server. The logic is held server-free by tests/analyze-start-mode.spec.ts.
 *
 * The suite's other specs see every project as opened and the guide as given (`settleStartMode` in
 * tests/helpers/test.ts); this one switches that off with `cc.test.start-mode = on`.
 */

test.describe.configure({ mode: 'serial' });

let seeded: SeededProject & { po: string };

test.beforeAll(async () => {
  test.setTimeout(300_000);
  seeded = await seedLayoutProject('start-mode');
});

async function startModeOn(page: Page): Promise<void> {
  await page.addInitScript(() => {
    try {
      window.localStorage.setItem('cc.test.start-mode', 'on');
    } catch {
      /* no storage: the spec fails on the missing opening instead */
    }
  });
}

/** The findings counter never shows a number its breakdown contradicts (the mockup's nit, fixed). */
async function findingsConsistent(page: Page): Promise<void> {
  const tile = page.locator('[data-analyze-opening-counter="findings"]');
  if (!(await tile.count())) return;
  // One read of both: the counter rises between two separate reads.
  const { value, text } = await tile.evaluate((el) => ({ value: Number(el.getAttribute('data-value')), text: (el as HTMLElement).innerText.toLowerCase() }));
  if (value === 0) expect(text, 'a 0 beside a severity breakdown').not.toMatch(/\d+ (critical|high|medium|low|info)/);
}

/**
 * The detail says the moment of the step that is now (QA 00e9fff8e55f): both read in one go, so a stale detail beside
 * a newer step fails. After the replay no engine step is now; the page step, when it runs, names its work and count.
 */
const DETAIL_OF: Readonly<Record<string, readonly RegExp[]>> = {
  read: [/Reading the code/, /lines read/],
  process: [/Placed on the map|Rebuilding the process/],
  rules: [/rule/i],
  sign: [/Signing the run|Run signed/],
  page: [/ready|last pieces/],
};
async function detailMatchesNow(page: Page): Promise<string | null> {
  const seen = await page.locator('[data-analyze-opening]').evaluate((el) => ({
    phase: el.getAttribute('data-analyze-opening'),
    now: el.querySelector('[data-analyze-opening-phase="now"]')?.getAttribute('data-analyze-opening-rail') ?? null,
    detail: el.querySelector('[data-analyze-opening-detail]')?.textContent ?? '',
  })).catch(() => null);
  if (!seen) return null;
  // While it plays, one engine step is always now — read in the same snapshot, so the check is not racing the clock
  // (QA fc0fc3402081). Only the ready frame may have none (all done) or the page step.
  if (seen.phase !== 'ready') expect(seen.now, `a step is now in phase "${seen.phase}"`).not.toBeNull();
  if (seen.now === null) return null;
  for (const re of DETAIL_OF[seen.now] ?? [/$^/]) expect(seen.detail, `detail beside the step "${seen.now}"`).toMatch(re);
  return seen.now;
}

for (const [name, width, height] of [
  ['1440', 1440, 900],
  ['phone', 390, 844],
] as const) {
  test(`${name}: the opening plays the signed run, then Analyze opens with the guide through the three views`, async ({ page }) => {
    test.setTimeout(300_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewportSize({ width, height });
    await startModeOn(page);
    await signInThroughForm(page, seeded);
    await page.goto(`/project/${seeded.po}/analyze`, { waitUntil: 'domcontentloaded' });

    const opening = page.locator('[data-analyze-opening]');
    await expect(opening).toBeVisible({ timeout: 120_000 });
    // No Skip (ADR-149): the title takes focus, and one progress rail says what happens this moment.
    await expect(page.locator('[data-analyze-opening-skip]')).toHaveCount(0);
    await expect(page.locator('[data-analyze-opening-title]')).toBeFocused();
    await expect(opening.locator('[data-analyze-opening-progress]')).toBeVisible({ timeout: 30_000 });
    await expect(opening.locator('[data-analyze-opening-detail]')).toBeVisible();
    // QA c45a95c3628b: the rail names the four engine phases in order, one of them is the step now, and the detail
    // says what happens this moment — not merely that the containers are there.
    const rail = opening.locator('[data-analyze-opening-rail]');
    await expect(rail.nth(0)).toHaveAttribute('data-analyze-opening-rail', 'read');
    expect(await rail.evaluateAll((els) => els.slice(0, 4).map((e) => e.getAttribute('data-analyze-opening-rail')))).toEqual(['read', 'process', 'rules', 'sign']);
    await expect(opening.locator('[data-analyze-opening-phase="now"]')).toHaveCount(1);
    expect(await detailMatchesNow(page), 'one engine step is now while it plays').not.toBeNull();
    // No time on the screen while it plays.
    expect(await opening.innerText()).not.toMatch(/\bminutes?\b|\bin \d+ ?s\b|at most \d/i);
    await page.screenshot({ path: test.info().outputPath(`opening-playing-${name}.png`), fullPage: true });
    // The page behind stays mounted, inert and out of the way.
    await expect(page.locator('[data-analyze-behind-opening="covered"]')).toHaveAttribute('inert', '');
    // "From the engine": a chip the tool pages hide is kept here.
    await expect(opening.locator('[data-family-chip="engine"]')).toBeVisible();
    // One live line.
    await expect(opening.locator('[aria-live]')).toHaveCount(1);

    // While it plays: counters rise with what was placed, and the findings never say 0 beside a breakdown.
    for (let i = 0; i < 12; i += 1) {
      const phase = await opening.getAttribute('data-analyze-opening').catch(() => null);
      if (phase === null || phase === 'ready') break;
      await findingsConsistent(page);
      await detailMatchesNow(page);
      await page.waitForTimeout(250);
    }

    // Ready: the three views, the signed line, "Open the analysis".
    await expect(opening).toHaveAttribute('data-analyze-opening', 'ready', { timeout: 30_000 });
    await expect(page.locator('[data-analyze-opening-view]')).toHaveCount(3);
    await expect(page.locator('[data-analyze-opening-signed]')).toContainText('Signed');
    await expect(page.locator('[data-analyze-opening-open]')).toBeVisible();
    await page.screenshot({ path: test.info().outputPath(`opening-ready-${name}.png`), fullPage: true });
    const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(sideways, 'no sideways scroll').toBeLessThanOrEqual(0);

    // Analyze opens by itself, at most about six and a half seconds after the start of the replay.
    await expect(opening).toHaveCount(0, { timeout: 15_000 });
    await expect(page.locator('[data-analyze-business="ready"]')).toBeVisible();
    // Analyze opens complete (owner, 14.12.2026): the map stands the moment the opening is gone — nothing loads after.
    await expect(page.locator('[data-workspace-process="ready"]')).toBeVisible({ timeout: 1_000 });

    // The guide: one card between the title and the answer, markers on the page's own elements, hints in the switch.
    const guide = page.locator('[data-analyze-guide="business"]');
    await expect(guide).toBeVisible();
    await expect(page.locator('[data-analyze-guide-title]')).toBeFocused();
    await expect(page.locator('[data-guide-mark="1"]')).toHaveCount(1);
    await expect(page.locator('[data-guide-mark="2"]')).toHaveCount(1, { timeout: 60_000 });
    await expect(page.locator('[data-cc-segment-hint]')).toHaveCount(3);
    const order = await page.evaluate(() => {
      const g = document.querySelector('[data-analyze-guide]')!.getBoundingClientRect();
      const title = document.querySelector('[data-stage-title]')!.getBoundingClientRect();
      const answer = document.querySelector('[data-analyze-summary]')?.getBoundingClientRect();
      return { afterTitle: g.top >= title.bottom, beforeAnswer: answer ? g.bottom <= answer.top : true };
    });
    expect(order).toEqual({ afterTitle: true, beforeAnswer: true });
    await page.screenshot({ path: test.info().outputPath(`guide-business-${name}.png`), fullPage: false });

    await page.locator('[data-analyze-guide-next="it"]').click();
    await expect(page.locator('[data-analyze-guide="it"]')).toBeVisible({ timeout: 120_000 });
    expect(new URL(page.url()).searchParams.get('view')).toBe('it');
    await page.locator('[data-analyze-guide-next="management"]').click();
    await expect(page.locator('[data-analyze-guide="management"]')).toBeVisible({ timeout: 120_000 });
    await page.locator('[data-analyze-guide-next="finish"]').click();
    await expect(page.locator('[data-analyze-business="ready"]')).toBeVisible({ timeout: 120_000 });
    await expect(page.locator('[data-analyze-guide]')).toHaveCount(0);
    await expect(page.locator('[data-analyze-guide-after]')).toBeVisible();
    await expect(page.locator('[data-guide-mark]')).toHaveCount(0);
    await expect(page.locator('[data-cc-segment-hint]')).toHaveCount(0);

    // Remembered in this browser only.
    const stored = await page.evaluate((po) => ({
      opened: window.localStorage.getItem(`cc.analyze.opened.${po}`),
      guide: window.localStorage.getItem('cc.analyze.guide.done'),
    }), seeded.po);
    expect(stored).toEqual({ opened: '1', guide: '1' });

    // A later open: straight to Analyze, no opening, no guide.
    await page.goto(`/project/${seeded.po}/analyze`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-analyze-business="ready"]')).toBeVisible({ timeout: 120_000 });
    await expect(page.locator('[data-analyze-opening]')).toHaveCount(0);
    await expect(page.locator('[data-analyze-guide]')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test('Esc does not cut the opening short (ADR-149); it ends by itself on exactly the page Analyze opens on', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await startModeOn(page);
  await signInThroughForm(page, seeded);
  await page.goto(`/project/${seeded.po}/analyze`, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('[data-analyze-opening]')).toBeVisible({ timeout: 120_000 });
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-analyze-opening]')).toHaveCount(1);
  await expect(page.locator('[data-analyze-opening]')).toHaveCount(0, { timeout: 30_000 });
  await expect(page.locator('[data-analyze-business="ready"]')).toBeVisible();
  await expect(page.locator('[data-analyze-behind-opening]')).toHaveCount(1);
  await expect(page.locator('[data-analyze-behind-opening="covered"]')).toHaveCount(0);
});

test('reduced motion: the ready frame stands still, "Open the analysis" focused, and opens after three seconds', async ({ page }) => {
  test.setTimeout(240_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await startModeOn(page);
  await signInThroughForm(page, seeded);
  await page.goto(`/project/${seeded.po}/analyze`, { waitUntil: 'domcontentloaded' });
  const opening = page.locator('[data-analyze-opening]');
  await expect(opening).toHaveAttribute('data-analyze-opening', 'ready', { timeout: 120_000 });
  await expect(opening).toHaveAttribute('data-analyze-opening-motion', 'reduced');
  await expect(page.locator('[data-analyze-opening-open]')).toBeFocused();
  // No time on the screen (ADR-149; QA e85bba429195).
  await expect(opening).toContainText('Opens by itself in a moment.');
  await expect(opening).not.toContainText('3 s');
  await expect(opening).toHaveCount(0, { timeout: 10_000 });
});

test('a deep link never plays the opening', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await startModeOn(page);
  await signInThroughForm(page, seeded);
  for (const address of [`/project/${seeded.po}/analyze#L42`, `/project/${seeded.po}/analyze?view=it`]) {
    await page.goto(address, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-stage-title]')).toBeVisible({ timeout: 120_000 });
    await expect(page.locator('[data-analyze-opening]'), address).toHaveCount(0);
  }
  // Nothing was recorded either: the first open from a tile still has it to come.
  const opened = await page.evaluate((po) => window.localStorage.getItem(`cc.analyze.opened.${po}`), seeded.po);
  expect(opened).toBeNull();
});

test('Help plays the opening again and brings the guide back, on Analyze only', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await startModeOn(page);
  await signInThroughForm(page, seeded);
  // Opened before in this browser: no opening on arrival.
  await page.addInitScript((po) => {
    window.localStorage.setItem(`cc.analyze.opened.${po}`, '1');
    window.localStorage.setItem('cc.analyze.guide.done', '1');
  }, seeded.po);
  await page.goto(`/project/${seeded.po}/analyze`, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('[data-analyze-business="ready"]')).toBeVisible({ timeout: 120_000 });
  await expect(page.locator('[data-analyze-opening]')).toHaveCount(0);

  await page.locator('[data-help-menu-trigger]').click();
  await page.locator('[data-help-analyze-guide]').click();
  await expect(page.locator('[data-analyze-guide="business"]')).toBeVisible();
  await page.locator('[data-analyze-guide-end]').click();
  await expect(page.locator('[data-analyze-guide]')).toHaveCount(0);
  await expect(page.locator('[data-analyze-guide-after]')).toBeVisible();

  await page.locator('[data-help-menu-trigger]').click();
  await page.locator('[data-help-analyze-opening]').click();
  await expect(page.locator('[data-analyze-opening]')).toBeVisible();
  // No Skip (ADR-149): it plays through and closes by itself.
  await expect(page.locator('[data-analyze-opening]')).toHaveCount(0, { timeout: 30_000 });

  // Not on another tool.
  await page.goto(`/project/${seeded.po}/tco`, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('[data-stage-title]')).toBeVisible({ timeout: 120_000 });
  await page.locator('[data-help-menu-trigger]').click();
  await expect(page.locator('[data-help-analyze-guide]')).toHaveCount(0);
});
