import { test, expect, type Page } from './helpers/test';
import { seedStageProject, signInThroughForm, type SeededProject } from './helpers/seed-project';
import { adminGetDoc, adminSetDoc } from './helpers/admin-seed';
import { IN_APP_ROUTE } from '../lib/sap-naming';

/**
 * Owner decision 13.12.2026: the decided target wins over the engine's route everywhere (`lib/build-route.ts`). The
 * case the 3.5.6 build found: a project decided as CAP whose engine reads ABAP Cloud was treated as an ABAP Unit route
 * on the Testing page — "Nothing is compiled or executed in SAP ADT here", no run offered, "Record the result from your
 * system" — for a Node package the Transformation had generated for CAP.
 *
 * Rendered: needs the emulators and the dev server (`playwright.config.ts`). The server-free half of the rule is
 * `tests/build-route.spec.ts`.
 */

const RUNNABLE_SUITE = [
  "import { test } from 'node:test';",
  "import assert from 'node:assert';",
  "test('t1: runs', () => { assert.ok(true); });",
].join('\n');

/** A second project of the same account, the base project's fields changed by `over` (written with the Admin SDK). */
async function cloneProject(account: SeededProject, suffix: string, over: Record<string, unknown>): Promise<string> {
  const base = await adminGetDoc('projects', account.projectId);
  const id = `${account.projectId}-${suffix}`;
  await adminSetDoc('projects', id, { ...base, ...over, activeRunId: account.runId, createdAt: new Date() });
  const run = await adminGetDoc(`projects/${account.projectId}/runs`, account.runId);
  await adminSetDoc(`projects/${id}/runs`, account.runId, { ...run, projectId: id });
  return id;
}

/** The stage must believe it may call a model; whether this machine has a key is not the subject. */
async function testingModelAvailable(page: Page) {
  await page.route('**/api/model-stages*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        stages: { analyze: true, design: true, transformation: true, documentation: true, testing: true },
        keyAvailable: true,
        keySource: 'community',
      }),
    }),
  );
}

async function openTesting(page: Page, projectId: string) {
  await page.goto(`/project/${projectId}/testing`, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('[data-testing-flow]')).toBeVisible({ timeout: 90000 });
}

test.describe('the decided target wins on the Testing page', () => {
  test.describe.configure({ mode: 'serial' });
  let account: SeededProject;
  let decidedCapId = '';
  let engineOnlyId = '';

  test.beforeAll(async () => {
    // Seeding goes through the shared emulators; the default 30 s is not always enough.
    test.setTimeout(180 * 1000);
    account = await seedStageProject({ prefix: 'decided-cap', acceptTerms: true, rich: true });
    const runnable = {
      // The engine reads ABAP Cloud — on both projects.
      extensibilityRoute: IN_APP_ROUTE,
      generatedCode: 'export const ok = true;\n',
      testSuite: { code: RUNNABLE_SUITE },
      testCases: [{ id: 't1', name: 'Runs', category: 'Unit', status: 'Pending' }],
    };
    // Decided as CAP: the server-only sign-off fields, as `decide` / `approve-architecture` write them.
    decidedCapId = await cloneProject(account, 'cap', {
      ...runnable,
      targetArchitecture: 'cap',
      approvedByArchitect: true,
      architectJustifiedOverride: 'The team runs this on BTP.',
      approvedBy: account.email,
    });
    // The control: no decision on record, so the engine's ABAP Cloud route stands.
    engineOnlyId = await cloneProject(account, 'engine', { ...runnable, targetArchitecture: null, approvedByArchitect: false });
  });

  test('decided CAP, engine ABAP Cloud: Testing treats it as Node/CAP — the run is offered here, no ADT import', async ({ page }) => {
    test.setTimeout(240 * 1000);
    await testingModelAvailable(page);
    await signInThroughForm(page, account);
    await openTesting(page, decidedCapId);

    const ran = page.locator('[data-testing-ran]');
    await expect(ran.locator('[data-test-place="here"][data-test-place-active]')).toBeVisible({ timeout: 30000 });
    await expect(ran.locator('[data-test-place="your-system"][data-test-place-active]')).toHaveCount(0);
    await expect(ran).not.toContainText('Nothing is compiled or executed in SAP ADT here');
    await expect(ran.locator('[data-test-place="here"]')).not.toContainText('Not for this route');
    // The run against SAP mocks is offered; recording an ABAP Unit result from the own system is not.
    await expect(page.locator('[data-testing-results]').getByRole('button', { name: /against SAP mocks$/ })).toBeEnabled();
    await expect(page.locator('[data-answer-card]').getByRole('link', { name: 'Record the result from your system' })).toHaveCount(0);
  });

  test('the control, no decision: the engine route stands and the page reads ABAP Unit', async ({ page }) => {
    test.setTimeout(240 * 1000);
    await testingModelAvailable(page);
    await signInThroughForm(page, account);
    await openTesting(page, engineOnlyId);

    const ran = page.locator('[data-testing-ran]');
    await expect(ran.locator('[data-test-place="your-system"][data-test-place-active]')).toBeVisible({ timeout: 30000 });
    await expect(ran.locator('[data-test-place="here"]')).toContainText('Not for this route');
    await expect(page.getByRole('button', { name: /against SAP mocks$/ })).toHaveCount(0);
  });
});
