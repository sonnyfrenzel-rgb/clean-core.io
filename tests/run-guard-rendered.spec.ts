import { test, expect } from './helpers/test';
import { seedStageProject, signInThroughForm } from './helpers/seed-project';
import { adminSetDoc } from './helpers/admin-seed';
import { pageSettled } from './helpers/design-rendered';
import { PHASES } from '../lib/workflow-steps';

/**
 * The trust chain's run guard, rendered (Playwright review, 13.12.2026). Every tool after Analyze calls
 * `enforceActiveRun` (`lib/run-guard.ts`) on the project it loaded: without a signed run (`activeRunId`) the page
 * replaces itself with `/project/<id>/analyze?reason=no-run`, so nothing downstream renders stale or unsigned
 * fields as if a run stood behind them. `tests/trust-chain-e2e.spec.ts` checks the call in each page's source; this
 * spec opens each page.
 *
 * The project is populated — analysis, design, code, tests, documentation — so every tool would have something to
 * show; only the run is missing. The control: the same account's project with a signed run stays on the tool.
 * Needs the app and the emulators, like every rendered spec.
 */
const DOWNSTREAM = PHASES.filter((p) => p.key !== 'analyze').map((p) => p.key);

test('each tool after Analyze sends a project without a signed run to Analyze with reason=no-run', async ({ page }) => {
  test.setTimeout(240_000);
  expect(DOWNSTREAM).toEqual(['tco', 'design', 'transformation', 'documentation', 'testing', 'delivery']);

  const acct = await seedStageProject({ prefix: 'run-guard', acceptTerms: true });
  const noRun = `${acct.projectId}-norun`;
  await adminSetDoc('projects', noRun, {
    name: 'Run guard fixture, no signed run',
    userId: acct.uid,
    createdAt: new Date(),
    status: 'documented',
    legacyCode: 'REPORT z_guard.\nSELECT * FROM vbak INTO TABLE @DATA(lt).\n',
    analysis: JSON.stringify({ cleanCoreScore: 62, standardFit: { potential: 'Medium' } }),
    cleanCoreScore: 62,
    solutionDesign: '# Target architecture\n\nSide-by-side on SAP BTP.\n',
    generatedCode: 'export const ok = true;\n',
    testCases: [{ id: 't1', name: 'Case', category: 'Unit', status: 'Passed' }],
    documentation: '# Blueprint\n\nLevel 1.\n',
  });

  await signInThroughForm(page, acct);

  for (const stage of DOWNSTREAM) {
    await test.step(`${stage}: no run, so Analyze with reason=no-run`, async () => {
      await page.goto(`/project/${noRun}/${stage}`, { waitUntil: 'commit' });
      await page.waitForURL(
        (url) => url.pathname === `/project/${noRun}/analyze` && url.searchParams.get('reason') === 'no-run',
        { timeout: 60_000, waitUntil: 'commit' },
      );
    });
  }

  // The control: with a signed run the tool is the page — the guard sends nobody away who has a run.
  await test.step('control: the project with a signed run stays on Design', async () => {
    await page.goto(`/project/${acct.projectId}/design`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('[data-design-view] #design-answer')).toBeVisible({ timeout: 90_000 });
    // Settled (no skeleton, nothing busy, nothing changing for 1.5 s): the project read, and the guard after it, has
    // had its turn. A redirect would have replaced the page by now.
    await page.waitForFunction(pageSettled, 1500, { polling: 150, timeout: 60_000 });
    expect(new URL(page.url()).pathname).toBe(`/project/${acct.projectId}/design`);
    expect(new URL(page.url()).searchParams.get('reason')).toBeNull();
  });
});
