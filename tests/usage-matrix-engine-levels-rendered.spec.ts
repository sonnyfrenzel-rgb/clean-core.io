import { test, expect } from './helpers/test';
import type { Page, Request } from '@playwright/test';
import { seedStageProject, signInThroughForm, type SeededProject } from './helpers/seed-project';
import { adminMergeDoc } from './helpers/admin-seed';

/**
 * QA test gap a094c5628ce1, the rendered half: the Usage Risk Matrix on Analyze asks the level lookup with the engine
 * of the project's signed run, and the answer follows that engine's rule. CL_BCS (`classicAPI` beside
 * `notToBeReleased`) is D under engine 3.5.5 and B under 3.5.8. The server-free half, over the same route logic, is
 * tests/usage-matrix-engine-levels.spec.ts. Needs the app server and the emulators (playwright.config.ts).
 */

let seeded: SeededProject;

test.describe.configure({ mode: 'serial' });

const USAGE_REPORT = {
  records: [
    { objectName: 'CL_BCS', callCount: 120, source: 'scmon', lastUsed: '2026-11-30' },
    { objectName: 'ZCREDIT_CHECK', callCount: 8, source: 'scmon', lastUsed: '2026-11-30' },
  ],
  source: 'scmon',
  importedAt: '2026-12-01T00:00:00.000Z',
  warnings: [],
};

test.beforeAll(async () => {
  test.setTimeout(120_000);
  seeded = await seedStageProject({ prefix: 'matrix-engine', acceptTerms: true, rich: true });
  await adminMergeDoc('projects', seeded.projectId, { usageReport: USAGE_REPORT });
});

async function setEngine(version: string) {
  await adminMergeDoc('projects', seeded.projectId, { analyzerVersion: version });
  await adminMergeDoc(`projects/${seeded.projectId}/runs`, seeded.runId, { analyzerVersion: version });
}

const isMatrixLookup = (req: Request) => {
  if (!req.url().includes('/api/abcd-classify') || req.method() !== 'POST') return false;
  const objects = (req.postDataJSON() as { objects?: unknown[] } | null)?.objects ?? [];
  return objects.includes('CL_BCS');
};

/** Opens Analyze's IT view and returns the matrix's lookup request, opening the folded technical detail if needed. */
async function matrixLookup(page: Page): Promise<Request> {
  const waiting = page.waitForRequest(isMatrixLookup, { timeout: 60_000 });
  await page.goto(`/project/${seeded.projectId}/analyze?view=it`);
  const fold = page.getByRole('button', { name: /technical detail/i }).first();
  if (await fold.isVisible({ timeout: 15_000 }).catch(() => false)) {
    if ((await fold.getAttribute('aria-expanded')) === 'false') await fold.click();
  }
  return waiting;
}

test('engine 3.5.5: the matrix lookup carries 3.5.5 and CL_BCS comes back D', async ({ page }) => {
  test.setTimeout(180_000);
  await setEngine('3.5.5');
  await signInThroughForm(page, seeded);
  const req = await matrixLookup(page);
  expect((req.postDataJSON() as { engineVersion?: string }).engineVersion).toBe('3.5.5');
  const res = await req.response();
  expect(res?.status()).toBe(200);
  const body = (await res!.json()) as { grades: Record<string, { grade: string }> };
  expect(body.grades['CL_BCS'].grade).toBe('D');
  await expect(page.locator('[data-usage-risk-matrix="loading"]')).toHaveCount(0, { timeout: 30_000 });
  await expect(page.locator('[data-usage-risk-matrix="error"]')).toHaveCount(0);
});

test('engine 3.5.8: the matrix lookup carries 3.5.8 and CL_BCS comes back B', async ({ page }) => {
  test.setTimeout(180_000);
  await setEngine('3.5.8');
  await signInThroughForm(page, seeded);
  const req = await matrixLookup(page);
  expect((req.postDataJSON() as { engineVersion?: string }).engineVersion).toBe('3.5.8');
  const res = await req.response();
  expect(res?.status()).toBe(200);
  const body = (await res!.json()) as { grades: Record<string, { grade: string }> };
  expect(body.grades['CL_BCS'].grade).toBe('B');
});
