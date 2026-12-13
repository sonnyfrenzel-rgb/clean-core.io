import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { outsideSubjectOf, type OutsideTestSummary } from '../lib/sap-test-results';
import { workflowSteps, type RailStep } from '../lib/workflow-steps';
import type { Project } from '../lib/types';

/**
 * Release 3.5.9 — external review A4-4 and A4-7.
 *
 * A4-4: Delivery read "Ready" when generated code was on record and the tests passed, although Transformation itself
 * could read `partial` — functions left as stubs, or a package that is not activatable. `workflowSteps`
 * (`lib/workflow-steps.ts`, the one source the tool bar, the rail, the dashboard and Delivery read) now lists an
 * incomplete transformation among Delivery's gaps.
 *
 * A4-7: a test suite stored without the package it was written for (`testSuiteBasis: null`) could never read stale.
 * `storeTestSuite` (`lib/project-artefact-writes.ts`) refuses a body without `generatedCodeSha256` since 3.5.9; the
 * write itself is exercised against the emulator in `tests/testing-package-staleness.spec.ts`.
 */

const SOURCE = 'REPORT z_expense.\nDATA lv_amount TYPE p.\n';

function project(extra: Record<string, unknown> = {}): Project {
  const base = {
    id: 'p-abap',
    name: 'Expense validation',
    userId: 'u',
    legacyCode: SOURCE,
    activeRunId: 'run-1',
    cleanCoreScore: 60,
    extensibilityRoute: 'ABAP Cloud (RAP)',
    solutionDesign: '# Target\n',
    approvedByArchitect: true,
    approvedBy: 'owner@example.com',
    generatedCode: 'CLASS zcl_expense DEFINITION. ENDCLASS.',
    documentation: '# Process\n',
    testSuite: { code: 'CLASS ltcl_expense DEFINITION FOR TESTING. ENDCLASS.' },
    testCases: [
      { id: 'TC_01', name: 'Accept a valid claim' },
      { id: 'TC_02', name: 'Reject over the limit' },
    ],
    ...extra,
  } as unknown as Project;
  const confirmed: OutsideTestSummary = {
    v: 1,
    kind: 'confirmed',
    subject: outsideSubjectOf(base),
    recordedAt: '2026-10-03T10:00:00.000Z',
    recordedBy: 'owner@example.com',
    scenarioCount: 2,
    passed: 12,
    failed: 0,
    skipped: 0,
    coverage: null,
    file: null,
    system: 'S4D / 100',
    ranOn: '2026-10-02',
  };
  return { ...base, outsideTestResult: confirmed } as Project;
}

const step = (steps: RailStep[], key: RailStep['key']) => steps.find((s) => s.key === key)!;

const PARTIAL = { generationBinding: { path: 'engine-led', engine: { status: 'partial', units: 3, notWritten: ['TC_FN_2'] } } };

test.describe('A4-4: Delivery is ready only over a complete transformation', () => {
  test('a complete package with confirmed tests: Transformation done, Delivery ready', () => {
    const steps = workflowSteps(project());
    expect(step(steps, 'transformation').state).toBe('done');
    expect(step(steps, 'testing')).toMatchObject({ state: 'done', verifiedOutside: 'confirmed' });
    expect(step(steps, 'delivery')).toMatchObject({ state: 'done', badge: 'Ready · confirmed tests' });
  });

  test('functions left as stubs: Transformation partial, and Delivery says so instead of "Ready"', () => {
    const steps = workflowSteps(project(PARTIAL));
    expect(step(steps, 'transformation')).toMatchObject({ state: 'partial', badge: 'Generated · partial' });
    // The tests on record still pass — that is exactly the case the review named.
    expect(step(steps, 'testing').state).toBe('done');
    const delivery = step(steps, 'delivery');
    expect(delivery.state).toBe('partial');
    expect(delivery.done).toBe(false);
    expect(delivery.badge).toBe('Review only');
    expect(delivery.detail).toBe('Review material only: generated code partial.');
  });
});

test.describe('A4-7: a new test suite always names the package it was written for', () => {
  test('the store refuses a body without the basis, before any read or write', () => {
    const writes = fs.readFileSync(path.join(__dirname, '..', 'lib', 'project-artefact-writes.ts'), 'utf8');
    const store = writes.slice(writes.indexOf('export async function storeTestSuite('));
    const body = store.slice(0, store.indexOf('\n}\n'));
    const refusal = body.indexOf("code: 'basis-required'");
    expect(refusal, 'storeTestSuite refuses a body without generatedCodeSha256').toBeGreaterThan(0);
    expect(refusal, 'before the transaction').toBeLessThan(body.indexOf('inTransaction('));
    expect(body, 'no path writes a suite with a null basis').not.toContain('[TEST_SUITE_BASIS_FIELD]: null');
  });

  test('the page sends the basis on every store', () => {
    const hook = fs.readFileSync(path.join(__dirname, '..', 'hooks', 'useTestGeneration.ts'), 'utf8');
    expect(hook).toContain('generatedCodeSha256: testedPackage,');
  });
});
