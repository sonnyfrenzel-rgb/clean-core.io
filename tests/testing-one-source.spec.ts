import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { receiptFor } from './helpers/test-receipt';
import { workflowSteps } from '../lib/workflow-steps';
import { testingAnswer, type TestingAnswerState } from '../lib/testing-answer';
import { lastRun } from '../components/testing/testing-summary';
import { outsideReading } from '../lib/sap-test-results';
import { testingClosureReading } from '../lib/testing-closure';
import { isAbapUnitRoute } from '../lib/test-runnability';
import type { Project, TestCase } from '../lib/types';

/**
 * Owner decision 03.12.2026: the Testing page and the tool row say the same test state. The phase contract
 * (`workflowSteps()`) is the one source: the tool row reads it, the Testing page hands it to its answer
 * (`testingAnswer`): a run the contract counts as proven is a pass on the page whatever route the project reads, and
 * verdicts set by hand read "Marked as passed" on both. Server-free.
 */
const ROOT = path.resolve(__dirname, '..');
const draft: TestCase[] = [
  { id: 't1', name: 'Totals', category: 'Unit', description: 'd', priority: 'High' },
  { id: 't2', name: 'Rounding', category: 'Unit', description: 'd', priority: 'Medium' },
];
const SUITE = { code: "import { test } from 'node:test';\ntest('t1', () => {});\n" };

function project(over: Partial<Project> & { receipt?: boolean } = {}): Project {
  const { receipt, ...rest } = over;
  const base: Project = {
    name: 'Testing one source',
    legacyCode: 'REPORT z_done.\n',
    activeRunId: 'run-1',
    solutionDesign: '# Target architecture\n',
    approvedByArchitect: true,
    generatedCode: 'export const ok = true;\n',
    documentation: '# Blueprint\n',
    testCases: draft,
    testSuite: SUITE,
    ...rest,
  } as Project;
  return receipt ? { ...base, testRunReceipt: receiptFor(base) } : base;
}

/** The row's testing phase and the page's answer for one project, as the page computes them. */
function bothOf(p: Project): { phase: { state: string; badge: string }; answer: TestingAnswerState } {
  const phase = workflowSteps(p).find((s) => s.key === 'testing')!;
  const answer = testingAnswer({
    program: 'Z_DONE',
    abap: isAbapUnitRoute(p),
    cases: Array.isArray(p.testCases) ? p.testCases.length : 0,
    engineCases: 0,
    coverage: null,
    run: lastRun(p, null),
    outside: outsideReading(p),
    closed: testingClosureReading(p).state === 'current',
    generating: false,
    notProven: 0,
    phase,
  }).state;
  return { phase: { state: phase.state, badge: phase.badge }, answer };
}

const passedCases = draft.map((t) => ({ ...t, status: 'Passed' as const }));
const RAP = 'In-App (ABAP Cloud)';
const CAP = 'Side-by-Side (SAP BTP)';

test.describe('the tool row and the Testing page read one testing state', () => {
  const cases: Array<[string, Project, { state: string; badge?: string }, TestingAnswerState]> = [
    ['Node route, a recorded passing run', project({ extensibilityRoute: CAP, testCases: passedCases, receipt: true }), { state: 'done' }, 'passed'],
    ['Node route, written and never run', project({ extensibilityRoute: CAP }), { state: 'partial', badge: 'Test draft' }, 'written'],
    ['Node route, every case marked passed by hand, no run', project({ extensibilityRoute: CAP, testCases: passedCases }), { state: 'done', badge: 'Self-reported' }, 'self-reported'],
    // The case the walk-through showed: a runner receipt on a project whose route reads ABAP Cloud while the package on
    // record is a Node one read done on the row and "Not tested yet" on the page. The receipt is a run of that package;
    // both now say so.
    ['ABAP Cloud route read, a runner receipt for the package on record', project({ extensibilityRoute: RAP, testCases: passedCases, receipt: true }), { state: 'done' }, 'passed'],
    ['ABAP Cloud route, cases marked passed by hand', project({ extensibilityRoute: RAP, testCases: passedCases }), { state: 'done', badge: 'Self-reported' }, 'self-reported'],
    ['ABAP Cloud route, written', project({ extensibilityRoute: RAP }), { state: 'partial', badge: 'Test draft' }, 'written'],
  ];
  for (const [name, p, phase, answer] of cases) {
    test(name, () => {
      const both = bothOf(p);
      expect(both.phase).toMatchObject(phase);
      expect(both.answer).toBe(answer);
    });
  }

  test('one rule over all of them: the row reads done exactly when the page answers passed, closed or self-reported', () => {
    for (const [name, p] of cases) {
      const { phase, answer } = bothOf(p);
      expect(phase.state === 'done', name).toBe(answer === 'passed' || answer === 'closed' || answer === 'self-reported');
    }
  });

  test('the page hands the phase contract to its answer', () => {
    const page = fs.readFileSync(path.join(ROOT, 'app/(app)/project/[projectId]/testing/page.tsx'), 'utf8');
    expect(page).toContain("phase: phases.find((p) => p.key === 'testing') ?? null,");
  });
});
