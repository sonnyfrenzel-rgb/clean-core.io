import { test, expect, type Page } from './helpers/test';
import fs from 'fs';
import path from 'path';
import { initializeApp, getApps } from 'firebase/app';
import { getAuth, signInWithEmailAndPassword, createUserWithEmailAndPassword } from 'firebase/auth';
import firebaseConfig from '../firebase-config.json';
import { connectAuthToEmulator } from './helpers/emulator-guard';
import { adminGetDoc, adminMergeDoc, adminSetDoc, adminSetEmailVerified } from './helpers/admin-seed';
import { seedStageProject, signInThroughForm, type SeededProject } from './helpers/seed-project';
import { receiptFor } from './helpers/test-receipt';
import { invitationCollectionPath, invitationLinkPath } from '../lib/invitations';
import { signInViaLanding } from './helpers/sign-in';
import { decisionBasisOf } from '../lib/decide';
import { TERMS_VERSION } from '../lib/constants';

/**
 * Release 3.5.6, "one next step, the same everywhere", rendered against the running app and the emulators on real
 * signed runs and real decisions (the `decide` command): the bar at the foot of every tool in the states of the one
 * rule table (`lib/next-step-rule.ts`) — the decision next with the "Decide ›" group tagged, a Rebuild walking from
 * "Write the design" to "Hand over the package", the page never pointing to itself, the quiet done line of a Retire,
 * an invited reader waiting for the owner's decision, and a Keep chosen before 3.5.4 with a design built that is
 * recorded, never sent to Design. At 390 and 1440 px.
 *
 * `NEXT_STEP_SHOTS` (a directory) keeps a screenshot of the bar in six of the states, at both widths.
 */
const SHOTS = process.env.NEXT_STEP_SHOTS ?? null;
const EXAMPLE = 'Z_SALES_ORDER_CREATOR.txt';
const SOURCE = fs.readFileSync(path.resolve(__dirname, '..', 'public', 'starter-examples', EXAMPLE), 'utf8');
const REASON = 'The plant that ran it closed in Q3; nobody has needed the program since.';
const WIDTHS = [1440, 390] as const;
/** A design as Design stores it (the shape `checkDesignResponse` accepts), so the recorded decision stays current. */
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
const READER_PASSWORD = 'NextStepReader123!';

const bar = (page: Page) => page.locator('[data-next-step-bar]');

async function tokenOf(seeded: SeededProject): Promise<string> {
  const app = getApps().find((a) => a.name === '[DEFAULT]') ?? initializeApp(firebaseConfig);
  const auth = connectAuthToEmulator(getAuth(app));
  const cred = await signInWithEmailAndPassword(auth, seeded.email, seeded.password);
  return cred.user.getIdToken(true);
}

/** An owner, a project of the example and a real signed run on it. */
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

/** The `decide` command as the Decide page sends it, on the record the route reads now. */
async function decide(request: import('@playwright/test').APIRequestContext, projectId: string, token: string, option: 'rebuild' | 'retire') {
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  const res = await request.get(`/api/projects/${projectId}/decision`, { headers, timeout: 120_000 });
  expect(res.status()).toBe(200);
  const r = await res.json();
  const basis = decisionBasisOf({ runId: r.runId, evidenceDigest: r.evidenceDigest, draft: r.draft, stored: r.stored, costRevision: r.costNow?.revision ?? null });
  const target = option === 'retire' ? 'retire' : (r.engineRoute ?? r.contractRoute ?? 'rap');
  const ok = await request.post(`/api/projects/${projectId}/commands`, {
    headers,
    data: { command: 'decide', targetArchitecture: target, justification: REASON, expectedRunId: r.runId, expectedEvidenceDigest: r.evidenceDigest, expectedDecisionBasis: basis },
    timeout: 120_000,
  });
  expect(ok.status(), await ok.text()).toBe(200);
}

/** Opens a tool and waits for the bar to stand in the state the table names. */
async function openBar(page: Page, projectId: string, tool: string, kind: string) {
  await page.goto(`/project/${projectId}/${tool}`, { waitUntil: 'domcontentloaded' });
  await expect(bar(page)).toHaveAttribute('data-next-step-kind', kind, { timeout: 120_000 });
}

async function shoot(page: Page, name: string) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
}

/** The bar's own promises in every state: one line, no "Step n of 7", never its own page. */
async function barHolds(page: Page, tool: string) {
  await expect(bar(page)).not.toContainText(/Step \d of 7/);
  const target = bar(page).locator('[data-next-step-target]');
  if ((await target.count()) > 0) {
    const to = (await target.getAttribute('data-next-step-target')) ?? '';
    expect(to.split(/[?#]/)[0], `the bar on ${tool} points to its own page`).not.toBe(tool);
    expect(to, 'Economics is never the next step').not.toMatch(/^tco/);
  }
  // Fits a phone: the bar never scrolls the page sideways.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
}

test.describe('the next-step bar, rendered, along a Rebuild', () => {
  test.describe.configure({ mode: 'serial' });

  test('decision next, then Write the design, Generate the code, and Hand over the package, at 390 and 1440 px', async ({ page, request }) => {
    test.setTimeout(900_000);
    const { seeded, token } = await analysed(request, 'nextbar-rebuild');
    const id = seeded.projectId;
    await page.setViewportSize({ width: 1440, height: 900 });
    await signInThroughForm(page, seeded);

    // 1. Analysed, no decision: the decision, and the tool row tags the "Decide ›" group, not a tool.
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await openBar(page, id, 'design', 'decide');
      await expect(bar(page).locator('[data-next-step-target]')).toHaveText('Decide: keep, rebuild, move or retire');
      await expect(bar(page).locator('[data-next-step-target]')).toHaveAttribute('href', `/project/${id}/redesign#decide`);
      await expect(page.locator('[data-stage-tools-group-open][data-stage-tools-group-next]')).toHaveCount(1);
      await expect(page.locator('a[data-workspace-tool-next]')).toHaveCount(0);
      await barHolds(page, 'design');
      await shoot(page, `1-decide-on-design-${width}`);
    }

    // 2. Rebuild recorded, no design: Write the design, where Design asks its questions; on Design, what follows it.
    await decide(request, id, token, 'rebuild');
    await page.setViewportSize({ width: 1440, height: 900 });
    await openBar(page, id, 'tco', 'write-design');
    await expect(bar(page).locator('[data-next-step-target]')).toHaveText('Write the design');
    await expect(bar(page).locator('[data-next-step-target]')).toHaveAttribute('href', `/project/${id}/design?view=business#design-questions`);
    await expect(page.locator('a[data-workspace-tool="design"][data-workspace-tool-next]')).toHaveCount(1);
    await barHolds(page, 'tco');
    await openBar(page, id, 'design', 'generate');
    await expect(bar(page)).toContainText('After this page');
    await expect(bar(page).locator('[data-next-step-target]')).toHaveText('Generate the code');
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await openBar(page, id, 'tco', 'write-design');
      await barHolds(page, 'tco');
      await shoot(page, `2-write-design-on-economics-${width}`);
    }

    // 3. A design on record: Generate the code, from Economics; on Transformation, what follows the code.
    await adminMergeDoc('projects', id, { solutionDesign: DESIGN_JSON, status: 'designed' });
    // Opening Design and Documentation reconstructs the process without a model; a decision recorded before that,
    // with its need "not determined", stays current (owner decision 03.12.2026): no "Decide again" here.
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await openBar(page, id, 'documentation', 'generate');
      await expect(bar(page).locator('[data-next-step-target]')).toHaveText('Generate the code');
      await expect(bar(page).locator('[data-next-step-target]')).toHaveAttribute('href', `/project/${id}/transformation`);
      await barHolds(page, 'documentation');
      await shoot(page, `3-generate-on-documentation-${width}`);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    // On Transformation, the next step is this page: the bar names what follows it. Opening Documentation above may
    // have written its process description already (it runs without a model on open), so what follows is the
    // documentation or, with it on record, the tests.
    await page.goto(`/project/${id}/transformation`, { waitUntil: 'domcontentloaded' });
    await expect(bar(page)).toHaveAttribute('data-next-step-kind', /^(write-docs|prepare-tests)$/, { timeout: 120_000 });
    await expect(bar(page)).toContainText('After this page');
    await expect(bar(page).locator('[data-next-step-target]')).toHaveText(/^(Write the documentation|Prepare the tests)$/);
    await barHolds(page, 'transformation');

    // 4. Code, documentation and a passed run on record: the hand-over, instead of no bar at all.
    const stored = await adminGetDoc('projects', id);
    const executed = {
      activeRunId: String(stored?.activeRunId ?? ''),
      generatedCode: 'export const ok = true;\n',
      testSuite: { code: "import { test } from 'node:test';\ntest('t1', () => {});\n" },
      testCases: [{ id: 't1', name: 'Totals', category: 'Unit', description: 'd', priority: 'High', status: 'Passed' }],
    };
    await adminMergeDoc('projects', id, {
      ...executed,
      documentation: '# Blueprint\n',
      status: 'completed',
      testRunReceipt: receiptFor(executed as never),
    });
    await openBar(page, id, 'design', 'hand-over');
    await expect(bar(page).locator('[data-next-step-target]')).toHaveText('Hand over the package');
    await expect(bar(page).locator('[data-next-step-target]')).toHaveAttribute('href', `/project/${id}/delivery`);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await openBar(page, id, 'testing', 'hand-over');
      await barHolds(page, 'testing');
      await shoot(page, `4-hand-over-on-testing-${width}`);
    }
    // On Delivery itself the bar does not point to Delivery: nothing follows the hand-over.
    await openBar(page, id, 'delivery', 'nothing-after');
    await expect(bar(page).locator('[data-next-step-line]')).toHaveText('Nothing else is open after this page.');
    await expect(bar(page).locator('[data-next-step-target]')).toHaveCount(0);
  });
});

test.describe('the next-step bar, rendered: a reader waits, a Retire is done, a Keep from before 3.5.4 is recorded', () => {
  test.describe.configure({ mode: 'serial' });

  test('an invited reader waits for the owner, then the owner records Retire and every tool says it is done', async ({ page: readerPage, request, browser }) => {
    let page = readerPage;
    test.setTimeout(900_000);
    const { seeded, token } = await analysed(request, 'nextbar-retire');
    const id = seeded.projectId;
    // An invited reader, with an invitation as the owner sends it.
    const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const readerEmail = `nextbar-reader-${stamp}@cleancore-test.io`;
    const app = getApps().find((a) => a.name === '[DEFAULT]') ?? initializeApp(firebaseConfig);
    const auth = connectAuthToEmulator(getAuth(app));
    const reader = await createUserWithEmailAndPassword(auth, readerEmail, READER_PASSWORD);
    await adminSetEmailVerified(reader.user.uid, true);
    await adminSetDoc('users', reader.user.uid, {
      firstName: 'Rita', lastName: 'Reader', email: readerEmail, tier: 'pilot', status: 'approved', activatedAt: new Date(),
      termsVersionAccepted: TERMS_VERSION, mfaEnabled: false, transformationsUsed: 0, transformationsLimit: 5, createdAt: new Date(),
    });
    const invitationId = `Inv-${stamp}`;
    await adminSetDoc(invitationCollectionPath(id), invitationId, {
      id: invitationId, projectId: id, email: readerEmail.toLowerCase(),
      invitedBy: { uid: seeded.uid, name: 'Ada Owner' }, invitedAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      status: 'pending', acceptedBy: null, acceptedAt: null, revokedAt: null,
    });

    // 5. The reader, before any decision: never the owner's action — waiting, and the way to read the decision.
    await page.setViewportSize({ width: 1440, height: 900 });
    await signInViaLanding(page, readerEmail, READER_PASSWORD);
    await page.goto(invitationLinkPath(id, invitationId), { waitUntil: 'domcontentloaded' });
    await page.click('[data-invitation-accept]', { timeout: 60_000 });
    await page.waitForURL(`**/project/${id}**`, { timeout: 60_000 });
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await openBar(page, id, 'design', 'decide');
      await expect(bar(page)).toHaveAttribute('data-next-step-reader', '');
      await expect(bar(page).locator('[data-next-step-line]')).toHaveText('Waiting for the owner’s decision');
      await expect(bar(page).locator('[data-next-step-target]')).toHaveText('Read the decision');
      await expect(bar(page)).not.toContainText('Decide: keep, rebuild, move or retire');
      // A quiet step tags nothing in the tool row.
      await expect(page.locator('[data-stage-tools-group-next]')).toHaveCount(0);
      await barHolds(page, 'design');
      await shoot(page, `5-reader-waits-on-design-${width}`);
    }

    // 6. The owner records Retire: a quiet done line on every tool, with the way to the decision, and no button.
    await decide(request, id, token, 'retire');
    // The owner, in a browser of their own: the reader's sign-in stays where it was.
    const ownerContext = await browser.newContext();
    page = await ownerContext.newPage();
    await signInThroughForm(page, seeded);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await openBar(page, id, 'design', 'done-nothing');
      await expect(bar(page).locator('[data-next-step-line]')).toHaveText('Done: Retire builds nothing');
      await expect(bar(page).locator('[data-next-step-target]')).toHaveText('Open the decision');
      await expect(bar(page).locator('[data-next-step-target]')).toHaveAttribute('href', `/project/${id}/redesign#decide`);
      await expect(bar(page).locator('[data-next-step-target]')).toHaveAttribute('data-cc-button', 'ghost');
      await barHolds(page, 'design');
      // Design asks for no price either: Economics is a quiet link beside the decision, not a button.
      await expect(page.locator('[data-economics-guard-rail-quiet]')).toHaveText('Economics');
      await expect(page.getByRole('link', { name: 'Price it in Economics' })).toHaveCount(0);
      await shoot(page, `6-retire-done-on-design-${width}`);
    }
    for (const tool of ['tco', 'transformation', 'testing', 'delivery']) {
      await openBar(page, id, tool, 'done-nothing');
    }
  });

  test('an account switch in the same tab: the owner is offered the decision, the invited reader signed in after waits for it', async ({ page, request }) => {
    test.setTimeout(600_000);
    const { seeded } = await analysed(request, 'nextbar-switch');
    const id = seeded.projectId;
    const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const readerEmail = `nextbar-switch-${stamp}@cleancore-test.io`;
    const app = getApps().find((a) => a.name === '[DEFAULT]') ?? initializeApp(firebaseConfig);
    const auth = connectAuthToEmulator(getAuth(app));
    const reader = await createUserWithEmailAndPassword(auth, readerEmail, READER_PASSWORD);
    await adminSetEmailVerified(reader.user.uid, true);
    await adminSetDoc('users', reader.user.uid, {
      firstName: 'Sam', lastName: 'Switch', email: readerEmail, tier: 'pilot', status: 'approved', activatedAt: new Date(),
      termsVersionAccepted: TERMS_VERSION, mfaEnabled: false, transformationsUsed: 0, transformationsLimit: 5, createdAt: new Date(),
    });
    const invitationId = `Inv-${stamp}`;
    await adminSetDoc(invitationCollectionPath(id), invitationId, {
      id: invitationId, projectId: id, email: readerEmail.toLowerCase(),
      invitedBy: { uid: seeded.uid, name: 'Ada Owner' }, invitedAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      status: 'pending', acceptedBy: null, acceptedAt: null, revokedAt: null,
    });

    // The owner, signed in: the decision is the owner's action.
    await page.setViewportSize({ width: 1440, height: 900 });
    await signInThroughForm(page, seeded);
    await openBar(page, id, 'design', 'decide');
    await expect(bar(page)).not.toHaveAttribute('data-next-step-reader', '');
    await expect(bar(page).locator('[data-next-step-target]')).toHaveText('Decide: keep, rebuild, move or retire');

    // In the same tab, the invitation link and "Use another account": the owner signs out, the reader signs in.
    await page.goto(invitationLinkPath(id, invitationId), { waitUntil: 'domcontentloaded' });
    await page.click('[data-invitation-switch]', { timeout: 60_000 });
    await page.waitForSelector('input[type="email"]', { timeout: 60_000 });
    await page.fill('input[type="email"]', readerEmail);
    await page.fill('input[type="password"]', READER_PASSWORD);
    await page.click('button[type="submit"]:has-text("Sign In")');
    await page.click('[data-invitation-accept]', { timeout: 90_000 });
    await page.waitForURL(`**/project/${id}**`, { timeout: 60_000 });

    // The reader's own read names the step: waiting for the owner, never the owner's action held from before.
    await openBar(page, id, 'design', 'decide');
    await expect(bar(page)).toHaveAttribute('data-next-step-reader', '');
    await expect(bar(page).locator('[data-next-step-line]')).toHaveText('Waiting for the owner’s decision');
    await expect(bar(page).locator('[data-next-step-target]')).toHaveText('Read the decision');
    await expect(bar(page)).not.toContainText('Decide: keep, rebuild, move or retire');
  });

  test('a Keep chosen before 3.5.4 with a design built is recorded on every tool, Design included — never sent to Design', async ({ page }) => {
    test.setTimeout(300_000);
    const seeded = await seedStageProject({ prefix: 'nextbar-legacy-keep', acceptTerms: true });
    // The stage fixture's project and run, with a Keep signed in Design before 3.5.4 and never confirmed as a record.
    await adminMergeDoc('projects', seeded.projectId, { targetArchitecture: 'keep', approvedByArchitect: true, solutionDesign: '# Keep as is\n' });
    await page.setViewportSize({ width: 1440, height: 900 });
    await signInThroughForm(page, seeded);
    for (const tool of ['design', 'transformation', 'tco']) {
      await openBar(page, seeded.projectId, tool, 'record');
      await expect(bar(page).locator('[data-next-step-target]')).toHaveText('Record the decision');
      await expect(bar(page).locator('[data-next-step-target]')).toHaveAttribute('href', `/project/${seeded.projectId}/redesign#decide`);
    }
  });
});
