import { test, expect } from '@playwright/test';
import '../lib/abap/catalog-snapshots';
import { classifyObjectEntries, engineVersionOfClassifyBody } from '../lib/abap/classify-batch';
import { gradeFromSapStates, gradeKey } from '../lib/abap/abcd-classification';
import { getSapObjectStates } from '../lib/abap/catalog-service';
import { joinUsageWithEvidence, usageJoinObjectNames } from '../lib/abap/usage-join';
import type { UsageReport } from '../lib/abap/usage-model';
import type { EvidenceFinding } from '../lib/abap/evidence-model';

/**
 * QA test gap a094c5628ce1: the Usage Risk Matrix (`UsageRiskMatrixFor`, prop `engineVersion`) grades by the run's
 * engine. Server-free: the matrix's own object names (`usageJoinObjectNames`), encoded as the hook encodes them
 * (`useAbcdCatalogLookup`), sent with the run's engine and answered by the route's object half
 * (`lib/abap/classify-batch.ts`) under the route's own lookup options. CL_BCS is the case: `classicAPI` beside
 * `notToBeReleased` — D under the 3.5.5 rule, B under the 3.5.8 rule (Note 3578329, decision 3 of 13.12.2026).
 * The rendered half (the request the page actually sends) is tests/usage-matrix-engine-levels-rendered.spec.ts.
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

/** The body the hook sends for the matrix: objects encoded through `gradeKey`, the engine beside them when known. */
function matrixRequestBody(engine: string | null) {
  const objects = usageJoinObjectNames(usage, { findings }).map((name) => ({ name, use: null }));
  const objectsKey = objects.map((o) => gradeKey(o.name, o.use)).sort().join('|');
  const payload = objectsKey.split('|').map((key) => {
    const [name, use] = key.split('@');
    return use ? { name, use } : name;
  });
  return JSON.parse(JSON.stringify({ objects: payload, ...(engine ? { engineVersion: engine } : {}) })) as {
    objects: unknown[];
    engineVersion?: string;
  };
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
  // Without an engine the release's own rule answers; this release carries the 3.5.8 rule.
  const none = routeAnswer(matrixRequestBody(null));
  expect(none.engineVersion).toBeUndefined();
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
