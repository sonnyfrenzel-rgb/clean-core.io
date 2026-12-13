/**
 * The rendered half of the AB-0 harness (plan
 * `docs/design/analyze-business-first-plan.md` §4.1): one seeded project and
 * the pages the layout guard measures, shared by the guard's files, one per
 * viewport group, so the shard plan can put them on different shards.
 *
 * Every state is measured and attached to the test (overlaps, clipping,
 * focus-out, sideways scroll, first-screen counts). A state fails on a finding
 * once it is in `ENFORCED`, which the package that rebuilds it fills: 3, 7 and
 * 17 with AB-2 (here), 1, 2 and 18 with AB-3.
 */
import fs from 'fs';
import { expect, type Page } from './test';
import { adminMergeDoc, adminSetDoc } from './admin-seed';
import { AUTO_STEPS_NOTICE_FIELD, AUTO_STEPS_NOTICE_WORDING, AUTO_STEPS_NOTICE_WORDING_FIELD } from '../../lib/auto-steps-notice';
import { seedStageProject, signInThroughForm, type SeededProject } from './seed-project';
import { examplePath } from './starter-example-files';
import { layoutClean, layoutLine, measureLayout, type LayoutReport } from './overlap';
import { countFirstScreen, type FirstScreenCount } from './first-screen-count';
import { pageSettled } from './design-rendered';

export const VIEWPORT_GROUPS = {
  wide: [
    ['1920x1080', 1920, 1080],
    ['1440x900', 1440, 900],
    ['1280x800', 1280, 800],
  ],
  narrow: [
    ['1024x768', 1024, 768],
    ['768x1024', 768, 1024],
    ['phone', 390, 844],
  ],
} as const;

/**
 * The pages, named after the mockup state they stand for. Since AB-2 the
 * project opens in Analyze, Business (ADR-109): state 3 is its map page with
 * the names ready, state 7 the same page with a step's code open beside the
 * map (`#L42` opens the panel as a click on the step does), state 17 a return
 * visit (no `?first=1`, no banner, no hub). `analyze` is today's score page,
 * Analyze's IT view until AB-9 (state 12).
 */
export const LAYOUT_STATES = [
  { key: 'business', mockup: '03', path: (id: string) => `/project/${id}/analyze?view=business`, ready: '[data-analyze-business="ready"] [data-workspace-process="ready"]' },
  { key: 'code', mockup: '07', path: (id: string) => `/project/${id}/analyze?view=business#L42`, ready: '[data-analyze-code-panel]' },
  // A return visit: no `?first=1`. The workspace address `/project/<id>` lands here through a client redirect
  // (tests/workspace-redirect.spec.ts holds the mapping), which this guard does not measure.
  { key: 'return', mockup: '17', path: (id: string) => `/project/${id}/analyze`, ready: '[data-analyze-business="ready"] [data-workspace-process="ready"]' },
  { key: 'analyze', mockup: '12', path: (id: string) => `/project/${id}/analyze?view=it`, ready: '[data-stage-title]' },
] as const;

/**
 * States whose findings fail the guard, by mockup number: 3, 7 and 17 since
 * AB-2 (plan §4.1); AB-3 adds 1, 2 and 18. State 12 (IT) stays report-only
 * until AB-9 rebuilds it. AB-9 shipped with 3.5.0; state 12 is still measured
 * and attached (its line in `analyze-layout-*.txt`) so the step to enforce it
 * is one entry here once a run shows that line clean (Playwright review,
 * 13.12.2026: measured, not yet enforced, on purpose).
 */
export const ENFORCED: readonly string[] = ['03', '07', '17'];

const BASE = process.env.TEST_BASE_URL || 'http://localhost:3000';

async function idToken(email: string, password: string): Promise<string> {
  const res = await fetch(
    'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake-api-key',
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) },
  );
  return ((await res.json()) as { idToken: string }).idToken;
}

/** The PO approval example with a signed run: the project every state of the mockup shows. */
export async function seedLayoutProject(prefix: string): Promise<SeededProject & { po: string }> {
  const account = await seedStageProject({ prefix, acceptTerms: true });
  const token = await idToken(account.email, account.password);
  // The mockup states are those of an account that has answered the one-time notice on automatic AI steps (C14):
  // since 3.1.0 an unanswered notice stands above the map on a server with a model key, as it should, and the
  // states measured here are the ones after it. The notice itself is measured in tests/auto-steps-notice-rendered.spec.ts.
  await adminMergeDoc('users', account.uid, {
    [AUTO_STEPS_NOTICE_FIELD]: new Date().toISOString(),
    [AUTO_STEPS_NOTICE_WORDING_FIELD]: AUTO_STEPS_NOTICE_WORDING,
  });
  const po = `${account.projectId}-po`;
  const source = fs.readFileSync(examplePath('Z_MM_PO_APPROVAL.abap'), 'utf8').replace(/\r\n/g, '\n');
  await adminSetDoc('projects', po, { name: 'Z_MM_PO_APPROVAL', userId: account.uid, createdAt: new Date(), status: 'created', legacyCode: source });
  const res = await fetch(`${BASE}/api/runs/create`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ projectId: po, s4Deployment: 'private', analysis: '', uploadedFileName: 'Z_MM_PO_APPROVAL.abap' }),
  });
  expect(res.ok, `the run of ${po} was not signed: ${res.status}`).toBe(true);
  return { ...account, po };
}

export interface LayoutMeasurement {
  name: string;
  report: LayoutReport;
  count: FirstScreenCount;
  errors: string[];
}

/** Signs in, opens each state at each viewport, measures it. The tips are dismissed: a tip is measured by its own spec. */
export async function measureStates(
  page: Page,
  seeded: SeededProject & { po: string },
  viewports: readonly (readonly [string, number, number])[],
): Promise<LayoutMeasurement[]> {
  // The coach marks retired with the workspace page (3.5.0, AB-11): nothing to keep out of the way.
  void page;
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await signInThroughForm(page, seeded);
  const out: LayoutMeasurement[] = [];
  for (const state of LAYOUT_STATES) {
    for (const [vn, width, height] of viewports) {
      await page.setViewportSize({ width, height });
      errors.length = 0;
      await page.goto(state.path(seeded.po), { waitUntil: 'domcontentloaded' });
      await expect(page.locator(state.ready).first()).toBeVisible({ timeout: 90_000 });
      // Laid out, not network-idle: a signed-in page holds Firestore's Listen channel open, so `networkidle` never
      // came and every measurement waited out its 30 s timeout (12 per file, about 6 of its 6.4 minutes on run
      // 47145090449). `pageSettled`: no skeleton, nothing busy, no finite animation running, and neither the text
      // nor the element count changed for 750 ms — a condition, so a slow server still gets the time it needs.
      await page.waitForFunction(pageSettled, 750, { polling: 150, timeout: 60_000 }).catch(() => undefined);
      await page.evaluate(() => window.scrollTo(0, 0));
      const report = await measureLayout(page);
      const count = await countFirstScreen(page);
      out.push({ name: `${state.mockup}-${state.key}@${vn}`, report, count, errors: [...errors] });
    }
  }
  return out;
}

/** One line per state for the attachment, and the findings of the enforced states. */
export function summarise(measured: LayoutMeasurement[]): { text: string; failing: string[] } {
  const lines = measured.map(
    (m) => `${layoutLine(m.name, m.report)} actions=${m.count.actions} shell=${m.count.shellActions} primary=${m.count.primary} words=${m.count.words} errs=${m.errors.length}`,
  );
  const details = measured.flatMap((m) => [...m.report.overlaps, ...m.report.clipped, ...m.report.focusOut.map((f) => `focus out: ${f}`)].map((f) => `${m.name}: ${f}`));
  const failing = measured
    .filter((m) => ENFORCED.some((mockup) => m.name.startsWith(`${mockup}-`)))
    .filter((m) => !layoutClean(m.report) || m.errors.length > 0)
    .map((m) => layoutLine(m.name, m.report));
  return { text: [...lines, '', ...details].join('\n'), failing };
}
