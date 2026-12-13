import { test, expect } from './helpers/test';
import type { Page, Request } from '@playwright/test';
import { adminGetDoc, adminMergeDoc } from './helpers/admin-seed';
import { signInThroughForm } from './helpers/seed-project';
import { seedLayoutProject } from './helpers/analyze-layout';
import { APP_VERSION } from '../lib/version';

/**
 * QA test gaps 57473f12a8c9, 0a3d34404aa7, a3037bb0dd72, 4bd83fc91d25 (review of 16c7eb0ad90b), the rendered half:
 * the Usage Risk Matrix on Analyze's IT view asks the level lookup with the engine of the project's signed run, as
 * the production page wires it (`engineVersionOfProject(project)` → `UsageRiskMatrixFor` → `useAbcdCatalogLookup`),
 * observed on the request the browser actually sends. The run is a real signed run of the PO example
 * (`/api/runs/create`), so its route and score add up and the matrix mounts; an earlier withdrawn version seeded a
 * run whose route did not add up, and the page rightly showed no matrix. CL_BCS is the graded case: `classicAPI`
 * beside `notToBeReleased`, D under the 3.5.5 rule and B from 3.5.8 (Note 3578329). The server-free half, over the
 * same route logic, is tests/usage-matrix-engine-levels.spec.ts. Needs the app server and the emulators.
 */

test.describe.configure({ mode: 'serial' });

let seeded: Awaited<ReturnType<typeof seedLayoutProject>>;
let runId = '';

const USAGE_REPORT = {
  records: [
    { objectName: 'CL_BCS', callCount: 120, source: 'scmon', lastUsed: '2026-11-30' },
    { objectName: 'Z_MM_PO_APPROVAL', callCount: 8, source: 'scmon', lastUsed: '2026-11-30' },
  ],
  source: 'scmon',
  importedAt: '2026-12-01T00:00:00.000Z',
  warnings: [],
};

test.beforeAll(async () => {
  test.setTimeout(180_000);
  seeded = await seedLayoutProject('matrix-engine');
  const project = await adminGetDoc('projects', seeded.po);
  runId = String(project?.activeRunId ?? '');
  expect(runId, 'the PO example has a signed run').not.toBe('');
  await adminMergeDoc('projects', seeded.po, { usageReport: USAGE_REPORT });
});

/** Stamps the project and its run with `version`, as a run of that engine carries it. */
async function stampEngine(version: string) {
  await adminMergeDoc('projects', seeded.po, { analyzerVersion: version });
  await adminMergeDoc(`projects/${seeded.po}/runs`, runId, { analyzerVersion: version });
}

const isMatrixLookup = (req: Request) => {
  if (!req.url().includes('/api/abcd-classify') || req.method() !== 'POST') return false;
  const objects = (req.postDataJSON() as { objects?: unknown[] } | null)?.objects ?? [];
  return objects.includes('CL_BCS');
};

/** Opens Analyze's IT view with the technical detail unfolded and returns the matrix's own lookup request. */
async function matrixLookup(page: Page): Promise<Request> {
  const waiting = page.waitForRequest(isMatrixLookup, { timeout: 90_000 });
  await page.goto(`/project/${seeded.po}/analyze?view=it`);
  const fold = page.getByRole('button', { name: /technical detail/i }).first();
  await expect(fold).toBeVisible({ timeout: 60_000 });
  if ((await fold.getAttribute('aria-expanded')) !== 'true') await fold.click();
  return waiting;
}

async function gradeOf(req: Request): Promise<string> {
  const res = await req.response();
  expect(res?.status()).toBe(200);
  const body = (await res!.json()) as { grades: Record<string, { grade: string }> };
  return body.grades['CL_BCS'].grade;
}

test(`a run of this release (${APP_VERSION}): the matrix mounts, and its lookup carries the run's engine`, async ({ page }) => {
  test.setTimeout(240_000);
  await signInThroughForm(page, seeded);
  const req = await matrixLookup(page);
  expect((req.postDataJSON() as { engineVersion?: string }).engineVersion).toBe(APP_VERSION);
  expect(await gradeOf(req)).toBe('B');
  await expect(page.locator('[data-usage-risk-matrix="loading"]')).toHaveCount(0, { timeout: 30_000 });
  await expect(page.locator('[data-usage-risk-matrix="error"]')).toHaveCount(0);
});

test('a run stamped 3.5.5: the lookup carries 3.5.5, not the release, and CL_BCS comes back D', async ({ page }) => {
  test.setTimeout(240_000);
  await stampEngine('3.5.5');
  await signInThroughForm(page, seeded);
  const req = await matrixLookup(page);
  expect((req.postDataJSON() as { engineVersion?: string }).engineVersion).toBe('3.5.5');
  expect(await gradeOf(req)).toBe('D');
});
