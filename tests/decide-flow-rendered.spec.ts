import { test, expect, type Page } from './helpers/test';
import fs from 'fs';
import path from 'path';
import { initializeApp, getApps } from 'firebase/app';
import { getAuth, signInWithEmailAndPassword } from 'firebase/auth';
import firebaseConfig from '../firebase-config.json';
import { connectAuthToEmulator } from './helpers/emulator-guard';
import { adminGetDoc, adminMergeDoc, adminSetDoc } from './helpers/admin-seed';
import { seedStageProject, signInThroughForm, type SeededProject } from './helpers/seed-project';
import { decisionBasisOf } from '../lib/decide';
import { ECONOMICS_START_INPUTS, serializeEconomics } from '../lib/economics-record';
import { initialCostAssumptions } from '../components/tco/OptionComparison';

/**
 * QA review of 374ee7134c8e, the test gaps of the Decide page (ADR-145), executed against the running app and the
 * emulators on a real signed run:
 *
 *   - the `decide` command itself: a basis that moved between the page's read and the commit (figures saved in
 *     Economics, a withdrawn record) is refused with 409 and writes nothing; a non-owner and a caller without a token
 *     are refused;
 *   - "Record and write the design (sends answers to …)" really starts the design's model call, once, and only on the
 *     click; a failed call leaves the decision recorded and says so;
 *   - Design, Management after a recorded Rebuild without a design offers "Write the design";
 *   - "Generate draft (sends code to …)" on the result starts the generation, once, and only on the click: one lease
 *     granted, exactly one model call under it (QA 2df446911113); an outdated Rebuild keeps its recorded route.
 *
 * The model proxy and the generation lease are intercepted: nothing reaches a provider.
 */

const EXAMPLE = 'Z_SALES_ORDER_CREATOR.txt';
const SOURCE = fs.readFileSync(path.resolve(__dirname, '..', 'public', 'starter-examples', EXAMPLE), 'utf8');
const REASON = 'The plant that ran it closed in Q3; nobody has needed the program since.';

const DESIGN_JSON = JSON.stringify({
  projectName: 'Sales order creation',
  architectureOverview: {
    approachDescription: 'In-app RAP object that creates sales orders through the released API.',
    nodeFramework: 'SAP RAP (RESTful Application Programming)',
    runtimePlatform: 'SAP S/4HANA Core (Developer Extensibility)',
  },
  nodeAppBlueprint: { projectStructure: [{ path: 'zr_sales_order.bdef', purpose: 'Behavior definition' }], apiEndpoints: [] },
  cloudServices: [],
  dataSync: { patternName: 'Transactional DB Access', description: 'One LUW.' },
  securityHardening: [],
  roadmap: [{ phase: 'Phase 1', title: 'RAP', deliverables: ['BO'] }],
});

async function tokenOf(seeded: SeededProject): Promise<string> {
  const app = getApps().find((a) => a.name === '[DEFAULT]') ?? initializeApp(firebaseConfig);
  const auth = connectAuthToEmulator(getAuth(app));
  const cred = await signInWithEmailAndPassword(auth, seeded.email, seeded.password);
  return cred.user.getIdToken(true);
}

async function analysed(request: import('@playwright/test').APIRequestContext, prefix: string) {
  const seeded = await seedStageProject({ prefix, acceptTerms: true });
  await adminSetDoc('projects', seeded.projectId, {
    name: 'Z_SALES_ORDER_CREATOR', userId: seeded.uid, createdAt: new Date(), status: 'uploaded', legacyCode: SOURCE, s4Deployment: 'private',
  });
  const token = await tokenOf(seeded);
  const res = await request.post('/api/runs/create', {
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    data: { projectId: seeded.projectId, legacyCode: SOURCE, s4Deployment: 'private', analysis: '{}', uploadedFileName: EXAMPLE },
    timeout: 180_000,
  });
  expect(res.status(), await res.text()).toBe(200);
  return { seeded, token };
}

/**
 * Counts the requests matching `pattern` that start model work and answers them with a refusal, so nothing reaches a
 * provider. A GET of the lease route is the plan's read of this hour's generations, not a start: it passes through.
 */
async function intercept(page: Page, pattern: string): Promise<{ count: () => number }> {
  let n = 0;
  await page.route(pattern, async (route) => {
    if (route.request().method() === 'GET') {
      await route.continue();
      return;
    }
    n += 1;
    await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Intercepted by the test.' }) });
  });
  return { count: () => n };
}

test('the decide command: a basis that moved since the read is refused whole; non-owners and callers without a token too', async ({ request }) => {
  test.setTimeout(300_000);
  const { seeded, token } = await analysed(request, 'decide-route');
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  const commands = `/api/projects/${seeded.projectId}/commands`;

  // The page's read, and the basis it binds.
  const readNow = async () => {
    const res = await request.get(`/api/projects/${seeded.projectId}/decision`, { headers, timeout: 120_000 });
    expect(res.status()).toBe(200);
    const r = await res.json();
    return { read: r, basis: decisionBasisOf({ runId: r.runId, evidenceDigest: r.evidenceDigest, draft: r.draft, stored: r.stored, costRevision: r.costNow?.revision ?? null }) };
  };
  const { read, basis: firstBasis } = await readNow();
  const body = (targetArchitecture: string, basis: string) => ({
    command: 'decide', targetArchitecture, justification: REASON, expectedRunId: read.runId, expectedEvidenceDigest: read.evidenceDigest, expectedDecisionBasis: basis,
  });

  // Figures saved in Economics after the read: the decision on the old read is refused whole, nothing is signed.
  const saved = await request.post(`/api/projects/${seeded.projectId}/cost-assumptions`, {
    headers,
    data: JSON.parse(serializeEconomics({
      assumptions: { ...initialCostAssumptions(), currency: 'EUR', devDayRate: 820, testDayRate: 640, horizonYears: 5 },
      inputs: { ...ECONOMICS_START_INPUTS, oneTimeBudget: 40000 },
    })),
  });
  expect(saved.status(), await saved.text()).toBe(200);
  const costMoved = await request.post(commands, { headers, data: body('retire', firstBasis), timeout: 120_000 });
  expect(costMoved.status()).toBe(409);
  expect((await costMoved.json()).code).toBe('decision-moved');
  const untouched = await adminGetDoc('projects', seeded.projectId);
  expect(untouched?.approvedByArchitect ?? false).toBe(false);
  expect(untouched?.decision ?? null).toBeNull();

  // A fresh read, with the new figures in its basis.
  const { basis: basisAtRead } = await readNow();

  // No token, and a signed-in account that is not the owner: refused, nothing written.
  expect((await request.post(commands, { headers: { 'Content-Type': 'application/json' }, data: body('retire', basisAtRead) })).status()).toBe(401);
  const stranger = await seedStageProject({ prefix: 'decide-route-stranger', acceptTerms: true });
  const strangerToken = await tokenOf(stranger);
  const refused = await request.post(commands, { headers: { Authorization: `Bearer ${strangerToken}`, 'Content-Type': 'application/json' }, data: body('retire', basisAtRead) });
  expect(refused.status()).toBe(404);
  expect((await adminGetDoc('projects', seeded.projectId))?.approvedByArchitect ?? false).toBe(false);

  // The owner records Retire on that read: sign-off and confirmed record, together.
  const ok = await request.post(commands, { headers, data: body('retire', basisAtRead), timeout: 120_000 });
  expect(ok.status(), await ok.text()).toBe(200);
  let stored = await adminGetDoc('projects', seeded.projectId);
  expect(stored?.targetArchitecture).toBe('retire');
  expect((stored?.decision as { status?: string }).status).toBe('confirmed');

  // Withdrawn in between: the record the first read saw is not the record any more.
  expect((await request.post(commands, { headers, data: { command: 'withdraw-decision' } })).status()).toBe(200);

  // A second decision on the stale read: 409, and neither the sign-off nor the record moves.
  const stale = await request.post(commands, { headers, data: body('keep', basisAtRead), timeout: 120_000 });
  expect(stale.status()).toBe(409);
  expect((await stale.json()).code).toBe('decision-moved');
  stored = await adminGetDoc('projects', seeded.projectId);
  expect(stored?.targetArchitecture).toBe('retire');
  expect((stored?.decision as { status?: string }).status).toBe('withdrawn');
});

test('Record and write the design starts the design once, on the click; a failure keeps the decision; Management offers to write it', async ({ page, request }) => {
  test.setTimeout(420_000);
  const { seeded } = await analysed(request, 'decide-write');
  const gemini = await intercept(page, '**/api/gemini**');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await signInThroughForm(page, seeded);
  await page.goto(`/project/${seeded.projectId}/redesign`, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('[data-decide-state="choosing"]')).toBeVisible({ timeout: 120_000 });
  await page.locator('[data-decide-option="rebuild"]').click();
  const record = page.locator('[data-decide-record]');
  await expect(record).toBeEnabled({ timeout: 120_000 });
  await record.click();
  const box = page.getByRole('dialog');
  await expect(box.locator('[data-decide-model-hint]')).toContainText('two model calls to');
  expect(gemini.count(), 'a model call before the click').toBe(0);
  await box.getByRole('button', { name: /^Record and write the design \(sends answers to / }).click();

  // On Design, the design's first model call goes out once; refused here, so the second never follows.
  await page.waitForURL(/\/design\?view=business/, { timeout: 120_000 });
  await expect.poll(() => gemini.count(), { timeout: 120_000 }).toBe(1);
  await expect(page.getByText('Your decision is recorded. The design could not be written; open Design to try again.')).toBeVisible({ timeout: 120_000 });
  await page.waitForTimeout(3000);
  expect(gemini.count()).toBe(1);
  const stored = await adminGetDoc('projects', seeded.projectId);
  expect((stored?.decision as { status?: string }).status).toBe('confirmed');
  expect(stored?.solutionDesign ?? '').toBe('');

  // A reload starts nothing: the request was taken.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('#design-answer')).toBeVisible({ timeout: 120_000 });
  await page.waitForTimeout(5000);
  expect(gemini.count()).toBe(1);

  // Design, Management: the recorded Rebuild without a design offers to write it, in the Business view.
  await page.goto(`/project/${seeded.projectId}/design?view=management`, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#design-answer [data-answer]')).toContainText('Decided: Rebuild as', { timeout: 120_000 });
  await expect(page.locator('[data-design-write-link]')).toHaveText('Write the design');
  await expect(page.locator('[data-design-write-link]')).toHaveAttribute('href', `/project/${seeded.projectId}/design?view=business#design-questions`);
});

/**
 * QA review of 1a7d3bf25cfe (908405df8b1e): the success path of "Record and write the design". Both model calls are
 * answered — the design (a usable one, `checkDesignResponse`) and its non-functional proposals — so the test sees the
 * whole write: exactly two calls, both stored in one write, and nothing more after it settles or on a reload.
 */
test('Record and write the design, answered: exactly two model calls, the design and its proposals stored, none on reload', async ({ page, request }) => {
  test.setTimeout(420_000);
  const { seeded } = await analysed(request, 'decide-write-ok');
  const NFR = 'Migrate open sales orders once, at cutover, from the legacy tables.';
  let calls = 0;
  await page.route('**/api/gemini**', async (route) => {
    if (route.request().method() === 'GET') {
      await route.continue();
      return;
    }
    calls += 1;
    const text = calls === 1 ? DESIGN_JSON : JSON.stringify({ dataMigration: NFR });
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ text, receipt: null }) });
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await signInThroughForm(page, seeded);
  await page.goto(`/project/${seeded.projectId}/redesign`, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('[data-decide-state="choosing"]')).toBeVisible({ timeout: 120_000 });
  await page.locator('[data-decide-option="rebuild"]').click();
  await expect(page.locator('[data-decide-record]')).toBeEnabled({ timeout: 120_000 });
  await page.locator('[data-decide-record]').click();
  expect(calls, 'a model call before the click').toBe(0);
  await page.getByRole('dialog').getByRole('button', { name: /^Record and write the design \(sends answers to / }).click();

  await page.waitForURL(/\/design\?view=business/, { timeout: 120_000 });
  await expect.poll(async () => String((await adminGetDoc('projects', seeded.projectId))?.solutionDesign ?? ''), { timeout: 180_000 }).toContain('approachDescription');
  const stored = await adminGetDoc('projects', seeded.projectId);
  expect((stored?.nonFunctionalRequirements as { dataMigration?: string } | undefined)?.dataMigration, 'the proposals stored with the design').toBe(NFR);
  expect((stored?.decision as { status?: string }).status).toBe('confirmed');
  await page.waitForTimeout(5000);
  expect(calls, 'the design and its proposals: two calls').toBe(2);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('#design-answer')).toBeVisible({ timeout: 120_000 });
  await page.waitForTimeout(5000);
  expect(calls, 'a reload writes nothing again').toBe(2);
});

/**
 * QA review of 2df446911113 (4eb7d17aade4, ddcb688d569b): the generation path past a granted lease. The lease is
 * granted here — one lease, one call in flight — and the first model call is answered with a code that refuses the
 * lease itself (`lease-closed`, `LEASE_STOP_CODES` in lib/transformation/orchestrator.ts), so a single generation
 * sends exactly one model call and stops. A second start on one click — a second lease, or a second run under the
 * one lease — sends a second call. Nothing reaches a provider.
 */
async function grantOneLease(page: Page): Promise<{ count: () => number; planned: () => number | null }> {
  let n = 0;
  let planned: number | null = null;
  await page.route('**/api/transformation/lease**', async (route) => {
    const method = route.request().method();
    if (method === 'GET') {
      await route.continue();
      return;
    }
    if (method === 'DELETE') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
      return;
    }
    n += 1;
    const body = (route.request().postDataJSON() ?? {}) as { projectId?: string; plannedCalls?: number };
    planned = typeof body.plannedCalls === 'number' ? body.plannedCalls : null;
    const lease = {
      projectId: body.projectId, leaseId: 'lease-by-the-test', budget: Math.max(1, planned ?? 1), used: 0,
      gateRepairBudget: 0, gateRepairUsed: 0, expiresAt: Date.now() + 600_000, maxInFlight: 1,
    };
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ lease, reused: false }) });
  });
  return { count: () => n, planned: () => planned };
}

async function refuseUnderLease(page: Page): Promise<{ count: () => number; leases: () => Array<string | null> }> {
  let n = 0;
  const leases: Array<string | null> = [];
  await page.route('**/api/gemini**', async (route) => {
    if (route.request().method() === 'GET') {
      await route.continue();
      return;
    }
    n += 1;
    const body = (route.request().postDataJSON() ?? {}) as { lease?: { leaseId?: string } };
    leases.push(body.lease?.leaseId ?? null);
    await route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: 'Lease closed by the test.', code: 'lease-closed' }) });
  });
  return { count: () => n, leases: () => leases };
}

test('Generate draft on the result starts the generation once, on the click, and opening Transformation alone does not', async ({ page, request }) => {
  test.setTimeout(420_000);
  const { seeded } = await analysed(request, 'decide-generate');
  const lease = await grantOneLease(page);
  const gemini = await refuseUnderLease(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await signInThroughForm(page, seeded);
  await page.goto(`/project/${seeded.projectId}/redesign`, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('[data-decide-state="choosing"]')).toBeVisible({ timeout: 120_000 });
  await page.locator('[data-decide-option="rebuild"]').click();
  await expect(page.locator('[data-decide-record]')).toBeEnabled({ timeout: 120_000 });
  await page.locator('[data-decide-record]').click();
  await page.getByRole('dialog').getByRole('button', { name: /^(Record only|Record the decision)$/ }).first().click();
  await expect(page.locator('[data-decide-state="decided"][data-decide-result-option="rebuild"]')).toBeVisible({ timeout: 120_000 });

  // A design on record, as Design writes it; then the result offers the approved button.
  await adminMergeDoc('projects', seeded.projectId, { solutionDesign: DESIGN_JSON, status: 'designed' });
  await page.reload({ waitUntil: 'domcontentloaded' });
  const generate = page.locator('[data-decide-next="generate"]');
  await expect(generate).toHaveText(/^Generate draft \(sends code to /, { timeout: 120_000 });

  // Opening Transformation by itself sends nothing.
  await page.goto(`/project/${seeded.projectId}/transformation`, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('[data-generate-code]')).toBeVisible({ timeout: 120_000 });
  await page.waitForTimeout(5000);
  expect(lease.count() + gemini.count(), 'model work on opening').toBe(0);

  // The click on the Decide page starts it, once.
  await page.goto(`/project/${seeded.projectId}/redesign`, { waitUntil: 'domcontentloaded' });
  await expect(generate).toBeVisible({ timeout: 120_000 });
  await generate.click();
  await page.waitForURL(/\/transformation$/, { timeout: 120_000 });
  await expect.poll(() => gemini.count(), { timeout: 180_000 }).toBeGreaterThan(0);
  // Settled: one lease granted, and under it exactly one model call — the one the test refuses, which ends the run.
  await page.waitForTimeout(10_000);
  expect(lease.count(), 'one generation lease asked for').toBe(1);
  expect(lease.planned() ?? 0, 'the lease plans the model calls of one generation').toBeGreaterThan(0);
  expect(gemini.count(), 'exactly one model call after one lease').toBe(1);
  expect(gemini.leases(), 'the call is counted against the granted lease').toEqual(['lease-by-the-test']);

  // A reload of Transformation starts nothing again: the start request was taken.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('[data-generate-code]')).toBeVisible({ timeout: 120_000 });
  await page.waitForTimeout(5000);
  expect(lease.count()).toBe(1);
  expect(gemini.count()).toBe(1);

  // QA 1c5318e1519a: the route moves after the decision (as "Change the route in Design" would move it). The result
  // still answers with the route the record binds, not the project's current one.
  const record = await adminGetDoc('projects', seeded.projectId);
  const bound = ((record?.decision as { bindings?: Array<{ key: string; revision: string | null }> }).bindings ?? []).find((b) => b.key === 'option')?.revision ?? '';
  const recordedCode = bound.split(' · ')[0];
  expect(['rap', 'cap'], `the recorded option binding, ${bound}`).toContain(recordedCode);
  const other = recordedCode === 'rap' ? 'cap' : 'rap';
  await adminMergeDoc('projects', seeded.projectId, { targetArchitecture: other });
  await page.goto(`/project/${seeded.projectId}/redesign`, { waitUntil: 'domcontentloaded' });
  const result = page.locator('[data-decide-state="decided"] [data-decide-result]');
  await expect(result).toContainText(`Decided: Rebuild, ${recordedCode === 'rap' ? 'On-stack, RAP' : 'Side-by-side, CAP'}`, { timeout: 120_000 });
  await expect(result).not.toContainText(`Decided: Rebuild, ${other === 'rap' ? 'On-stack, RAP' : 'Side-by-side, CAP'}`);
});

/**
 * A Rebuild for which neither the signed run nor the analysis names a route: the Decide page never records one by
 * default. The project and its run carry no route (`originalRecommendation`, `extensibilityRoute`); the server still
 * derives the architecture contract's route from the source whenever it can, so the answer of the decision route is
 * read without its two route fields — the state of a project whose contract cannot be derived. Rendered: select
 * Rebuild, the route choice stands open and recording is unavailable; choose a route, record, and the recorded route
 * is the one chosen.
 */
test('a Rebuild whose run and analysis name no route: the choice is shown, recording waits for it, and the chosen route is recorded', async ({ page, request }) => {
  test.setTimeout(420_000);
  const { seeded } = await analysed(request, 'decide-no-route');
  const run = await adminGetDoc('projects', seeded.projectId);
  const runId = String(run?.activeRunId ?? '');
  await adminMergeDoc(`projects/${seeded.projectId}/runs`, runId, { originalRecommendation: null, extensibilityRoute: null });
  await adminMergeDoc('projects', seeded.projectId, { originalRecommendation: null, extensibilityRoute: null, targetArchitecture: null });
  await page.route('**/api/projects/*/decision', async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue();
      return;
    }
    const answer = await route.fetch();
    const json = await answer.json();
    await route.fulfill({ response: answer, json: { ...json, engineRoute: null, contractRoute: null } });
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await signInThroughForm(page, seeded);
  await page.goto(`/project/${seeded.projectId}/redesign`, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('[data-decide-state="choosing"]')).toBeVisible({ timeout: 120_000 });
  await page.locator('[data-decide-option="rebuild"]').click();

  // No route: none shown as chosen, the choice open, and the one button records nothing.
  const routeLine = page.locator('[data-decide-needs="rebuild"] [data-decide-route]');
  await expect(routeLine).toHaveAttribute('data-decide-route', '', { timeout: 120_000 });
  await expect(routeLine).toContainText('Not determined');
  const picks = page.locator('[data-decide-route-pick]');
  await expect(picks.first()).toBeVisible({ timeout: 60_000 });
  expect(await picks.count()).toBeGreaterThan(1);
  await expect(page.locator('[data-decide-route-pick][aria-checked="true"]')).toHaveCount(0);
  const record = page.locator('[data-decide-record]');
  await expect(record).toBeDisabled();
  await expect(page.locator('[data-decide-bar]')).toContainText('Choose the route for the Rebuild: the analysis names none.', { timeout: 60_000 });

  // A route chosen: recordable once the business questions are read.
  await page.locator('[data-decide-route-pick="rap"]').click();
  // The choice closes on the chosen route, marked as the reader's own.
  await expect(routeLine).toHaveAttribute('data-decide-route', 'rap');
  await expect(routeLine).toContainText('On-stack, RAP');
  await expect(record).toBeEnabled({ timeout: 120_000 });
  await record.click();
  await page.getByRole('dialog').getByRole('button', { name: /^(Record only|Record the decision)$/ }).first().click();

  // The result answers with the chosen route, and the record binds it.
  await expect(page.locator('[data-decide-state="decided"][data-decide-result-option="rebuild"]')).toBeVisible({ timeout: 120_000 });
  await expect(page.locator('[data-decide-result]')).toContainText('Decided: Rebuild, On-stack, RAP');
  const stored = await adminGetDoc('projects', seeded.projectId);
  expect(stored?.targetArchitecture).toBe('rap');
  const record_ = (stored?.decision ?? {}) as { status?: string; bindings?: Array<{ key: string; revision: string | null }> };
  expect(record_.status).toBe('confirmed');
  expect((record_.bindings ?? []).find((b) => b.key === 'option')?.revision ?? '').toMatch(/^rap( · |$)/);
  // The way on is the one rule table's: the design is written next.
  await expect(page.locator('[data-decide-next="design"]')).toHaveText(/Write the design/);
});

