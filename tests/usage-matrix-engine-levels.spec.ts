import { test, expect } from '@playwright/test';
import '../lib/abap/catalog-snapshots';
import { classifyObjectEntries, engineVersionOfClassifyBody } from '../lib/abap/classify-batch';
import { gradeFromSapStates } from '../lib/abap/abcd-classification';
import { abcdClassifyObjectsKey, abcdClassifyRequestBody } from '../lib/abcd-classify-request';
import { engineVersionOfProject } from '../lib/run-engine-version';
import { APP_VERSION } from '../lib/version';
import { getSapObjectStates } from '../lib/abap/catalog-service';
import { joinUsageWithEvidence, usageJoinObjectNames } from '../lib/abap/usage-join';
import type { UsageReport } from '../lib/abap/usage-model';
import type { EvidenceFinding } from '../lib/abap/evidence-model';

/**
 * QA test gap a094c5628ce1: the Usage Risk Matrix (`UsageRiskMatrixFor`, prop `engineVersion`) grades by the run's
 * engine. Server-free: the matrix's own object names (`usageJoinObjectNames`), the engine the page hands it
 * (`engineVersionOfProject(project)`, analyze/page.tsx) for a project document of an older run, the body the hook
 * sends built by the hook's own builder (`lib/abcd-classify-request.ts`, QA review of ecb34036be57, 4bd83fc91d25),
 * answered by the route's object half (`lib/abap/classify-batch.ts`) under the route's own lookup options. CL_BCS is
 * the case: `classicAPI` beside `notToBeReleased` — D under the 3.5.5 rule, B under the 3.5.8 rule (Note 3578329,
 * decision 3 of 13.12.2026). That every caller of the hook passes the run's engine is the source scan in
 * tests/engine-358-sap-levels.spec.ts; a rendered half waits for a seed whose IT view mounts the matrix.
 */

const usage = {
  records: [
    { objectName: 'CL_BCS', callCount: 120, source: 'scmon' },
    { objectName: 'ZCC_MATRIX_REPORT', callCount: 4, source: 'scmon' },
  ],
  source: 'scmon',
  importedAt: '',
  warnings: [],
} as unknown as UsageReport;
const findings = [{ objectName: 'MARA', severity: 'medium' }] as unknown as EvidenceFinding[];

/** A project document whose signed run was made by `engine` (`null`: no stamp on the run, `undefined`: no run). */
const projectOfRun = (engine: string | null | undefined) =>
  engine === undefined ? {} : { activeRunId: 'run-1', ...(engine ? { analyzerVersion: engine } : {}) };

/**
 * The body the hook sends for the matrix of that project: the matrix's lookup objects (`UsageRiskMatrixFor`), the
 * engine the page passes it, keyed and built by the hook's own functions, through JSON as `fetch` sends it.
 */
function matrixRequestBody(engine: string | null | undefined) {
  const lookupObjects = usageJoinObjectNames(usage, { findings }).map((name) => ({ name }));
  const engineVersion = engineVersionOfProject(projectOfRun(engine));
  const body = abcdClassifyRequestBody(abcdClassifyObjectsKey(lookupObjects), null, '', engineVersion);
  return JSON.parse(JSON.stringify(body)) as { objects: unknown[]; engineVersion?: string };
}

/** What the route answers for that body: the same lookup options it builds (`{ partner: true, engineVersion }`). */
function routeAnswer(body: { objects: unknown[] }) {
  const engineVersion = engineVersionOfClassifyBody(body);
  return { engineVersion, ...classifyObjectEntries(body.objects, undefined, { partner: true, engineVersion }) };
}

test('the case rests on CL_BCS being classicAPI beside notToBeReleased', () => {
  const states = getSapObjectStates('CL_BCS');
  expect(states.releaseState).toBe('notToBeReleased');
  expect(states.classificationState).toBe('classicAPI');
  expect(gradeFromSapStates(states).grade).toBe('D');
  expect(gradeFromSapStates(states, { rule358: true }).grade).toBe('B');
});

test('a run of engine 3.5.5: the matrix lookup carries 3.5.5 and CL_BCS is graded by the 3.5.5 rule (D)', () => {
  const body = matrixRequestBody('3.5.5');
  expect(body.engineVersion).toBe('3.5.5');
  expect(body.objects).toContain('CL_BCS');
  const answer = routeAnswer(body);
  expect(answer.engineVersion).toBe('3.5.5');
  expect(answer.grades['CL_BCS']).toMatchObject({ grade: 'D', provenance: 'catalog' });
});

test('a run of engine 3.5.8: the matrix lookup carries 3.5.8 and CL_BCS is graded by the 3.5.8 rule (B)', () => {
  const body = matrixRequestBody('3.5.8');
  expect(body.engineVersion).toBe('3.5.8');
  const answer = routeAnswer(body);
  expect(answer.engineVersion).toBe('3.5.8');
  expect(answer.grades['CL_BCS']).toMatchObject({ grade: 'B', provenance: 'catalog', state: 'classicAPI' });
});

test('a value that is not a version is ignored, and no engine answers with the release rule', () => {
  expect(engineVersionOfClassifyBody({ engineVersion: 'latest' })).toBeUndefined();
  expect(engineVersionOfClassifyBody({ engineVersion: 358 })).toBeUndefined();
  expect(engineVersionOfClassifyBody({ engineVersion: ' v3.5.5 ' })).toBe('v3.5.5');
  expect(engineVersionOfClassifyBody(null)).toBeUndefined();
  // A run without a stamp sends no engine and the release's own rule answers; this release carries the 3.5.8 rule.
  const none = routeAnswer(matrixRequestBody(null));
  expect(none.engineVersion).toBeUndefined();
  // A project without a run is shown as a run made now would sign it: the release's engine is sent.
  expect(matrixRequestBody(undefined).engineVersion).toBe(APP_VERSION);
  expect(none.grades['CL_BCS'].grade).toBe(routeAnswer(matrixRequestBody('3.5.8')).grades['CL_BCS'].grade);
});

test('the no-path fact the matrix sorts by does not depend on the engine, so the matrix rows agree across engines', () => {
  const before = routeAnswer(matrixRequestBody('3.5.5'));
  const from = routeAnswer(matrixRequestBody('3.5.8'));
  expect(before.noPath).toEqual(from.noPath);
  const rowsOf = (noPath: Record<string, boolean>) =>
    joinUsageWithEvidence(usage, { findings }, {} as never, (name) => noPath[name] ?? false);
  expect(rowsOf(before.noPath)).toEqual(rowsOf(from.noPath));
});
