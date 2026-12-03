/**
 * Roadmap 3.0.6 — the engine answers what its catalog already knows.
 *
 * A local `CALL FUNCTION 'X'` was "not assessed" even where SAP's own files
 * list X as a function module with a state the level rule maps. The engine now
 * takes that answer: the call leaves the coverage gaps, the answer says what
 * SAP's file states (a classification, not a runtime check), and a module SAP
 * says is no API for customer code becomes a finding. The A–D letter appears in
 * none of it — findings go into the signed run, and the level stays out.
 *
 * What stays not determined: customer function modules, and SAP-looking names
 * listed nowhere (the residual C is a reading of a missing entry, not an
 * answer). `assessCoverage` without a catalog behaves as before, because it is
 * called in the browser and carries no catalog.
 *
 * Serverless: pure functions over text.
 */
import { test, expect } from '@playwright/test';
import { buildAbapEvidence } from '../lib/abap/evidence-model';
import { assessCoverage } from '../lib/abap/coverage';
import { functionModuleCatalogAnswer } from '../lib/abap/catalog-service';
import { routeExtensibility } from '../lib/abap/extensibility-router';
import { deriveReviewTasks } from '../lib/abap/review-tasks';
import { APP_VERSION } from '../lib/version';

const program = (call: string) => `REPORT zcc_cat.\nCALL FUNCTION '${call}'.`;
const gapsOf = (code: string) => buildAbapEvidence(code, 'zcc_cat.abap').coverage.unassessed.map((u) => u.gap);
const LETTER = /\b(?:level|grade)\s*[A-D]\b|\b[A-D]\s*\(level\)/i;

test('a classicAPI function module is answered by the catalog, not left not determined', () => {
  // Engine 3.0.17: the answer is the coverage line alone, no finding.
  const before = buildAbapEvidence(program('BAPI_SALESORDER_CREATEFROMDAT2'), 'zcc_cat.abap', undefined, undefined, 'v3.0.17');
  expect(before.findings, 'a run of an earlier engine keeps what it signed').toEqual([]);

  const evidence = buildAbapEvidence(program('BAPI_SALESORDER_CREATEFROMDAT2'), 'zcc_cat.abap');
  expect(evidence.coverage.unassessed.map((u) => u.gap)).not.toContain('local-function-call');
  expect(evidence.coverage.complete).toBe(true);
  const [answered] = evidence.coverage.answered ?? [];
  expect(answered).toMatchObject({ name: 'BAPI_SALESORDER_CREATEFROMDAT2', state: 'classicAPI', file: 'classification', line: 2 });
  expect(answered.answer, 'the provenance is said').toMatch(/not a check of what this call does at runtime/);
  expect(answered.answer).not.toMatch(LETTER);
  expect(Object.keys(answered)).not.toContain('grade');
  // From engine 3.0.18 (03f0ffe6, E6): classic ABAP may call it, ABAP Cloud may
  // not — one classic-api finding, which cites SAP's state and never the letter.
  expect(evidence.findings.map((f) => f.kind)).toEqual(['classic-api']);
  const [finding] = evidence.findings;
  for (const text of [finding.title, finding.technicalDetail, finding.cleanCoreImpact, finding.recommendation]) {
    expect(text, 'the level stays out of the signed findings').not.toMatch(LETTER);
  }
  // and it costs no score points, nor a "not assessed" deduction
  expect(routeExtensibility(evidence, 'private', APP_VERSION).cleanCoreScore).toBe(100);
});

test('a function module SAP lists as noAPI becomes a finding that cites the state, not a letter', () => {
  const evidence = buildAbapEvidence(program('BAPI_KANBAN_CHANGESTATUS'), 'zcc_cat.abap');
  const finding = evidence.findings.find((f) => f.kind === 'unreleased-api');
  expect(finding, 'the catalog said what the module is').toBeTruthy();
  expect(finding).toMatchObject({ objectName: 'BAPI_KANBAN_CHANGESTATUS', objectType: 'Function Module', source: 'catalog-match' });
  expect(finding!.title).toContain('noAPI');
  for (const text of [finding!.title, finding!.technicalDetail, finding!.cleanCoreImpact, finding!.recommendation]) {
    expect(text, 'the level stays out of the signed findings').not.toMatch(LETTER);
  }
  expect(evidence.coverage.unassessed.map((u) => u.gap)).not.toContain('local-function-call');
});

test('what the catalog does not know stays not determined', () => {
  expect(gapsOf(program('Z_LOCAL_FM')), 'a customer function module').toContain('local-function-call');
  expect(gapsOf(program('BAPI_TRANSACTION_COMMIT')), 'an SAP name listed nowhere').toContain('local-function-call');
  expect(functionModuleCatalogAnswer('BAPI_TRANSACTION_COMMIT')).toBeNull();
  expect(functionModuleCatalogAnswer('VBAK'), 'a table is no answer about a call').toBeNull();
});

test('without a catalog, coverage is what it was — the browser callers carry none', () => {
  const report = assessCoverage(program('BAPI_SALESORDER_CREATEFROMDAT2'));
  expect(report.unassessed.map((u) => u.gap)).toContain('local-function-call');
  expect(report.answered).toBeUndefined();
});

test('an unread include is not answered with an upload this project does not offer', () => {
  const code = 'REPORT zcc_inc.\nINCLUDE zcc_inc_rules.';
  const why = assessCoverage(code).unassessed.find((u) => u.gap === 'include-not-read')!.why;
  expect(why).not.toMatch(/upload the include/i);
  expect(why).toMatch(/cannot take further includes/);
  const task = deriveReviewTasks(code).tasks.find((t) => t.kind === 'include-not-read')!;
  expect(task.task).not.toMatch(/Add the source of/);
  expect(task.task).toContain('ZCC_INC_RULES');
  expect(task.task).toContain('Add the includes');
  const route = routeExtensibility(buildAbapEvidence(code, 'zcc_inc.abap'), 'private', APP_VERSION);
  expect(route.rationale).not.toMatch(/Upload the include/);
});

test('from engine 3.5.5 the local call\'s gap names what is assessed; an earlier run keeps its sentence', () => {
  const whyOf = (engine: string) =>
    buildAbapEvidence(program('Z_LOCAL_FM'), 'zcc_cat.abap', undefined, undefined, engine).coverage.unassessed.find((u) => u.gap === 'local-function-call')?.why;
  const before = whyOf('v3.5.4');
  expect(before, 'a run signed by 3.5.4 keeps the sentence it signed').toMatch(/^Only CALL FUNCTION with DESTINATION is assessed/);
  const after = whyOf('v3.5.5');
  expect(after).not.toContain('is not looked at');
  expect(after).toContain('answered with SAP\'s state for it');
  expect(after).toContain('This call is in neither group');
});
