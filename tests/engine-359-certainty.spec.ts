import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { buildAbapEvidence } from '../lib/abap/evidence-model';
import { routeExtensibility } from '../lib/abap/extensibility-router';
import { extractDataCoupling } from '../lib/abap/code-assessment';
import { MATERIAL_COVERAGE_GAPS } from '../lib/abap/coverage';
import { gradeSapObjectUse, hasNoReleasedApiPath, primarySuccessor, getSapObjectStates } from '../lib/abap/catalog-service';
import { resolvePublicCloudFit } from '../lib/abap/public-cloud-fit-resolver';
import { ENGINE_READS_359_FROM, engineReads359Apply } from '../lib/abap/engine-reads-359-gate';
import { generateDecisionRecord } from '../lib/audit-pack';
import type { Project } from '../lib/types';

/**
 * Release 3.5.9 — "false certainty out of the chain". The engine readings behind one gate
 * (`lib/abap/engine-reads-359-gate.ts`): per reading a fixture ABAP snippet, the expected answer under engine 3.5.9
 * and the unchanged answer under 3.5.8. The display-side corrections that need no gate (the catalog's no-path verdict,
 * the decision record's engine version, the signature sentence on Analyze, the failed classification lookup) are
 * pinned here as well, by value where library code answers and by source where only a page does. Server-free.
 */
const BEFORE = '3.5.8';
const FROM = '3.5.9';
const ROOT = path.join(__dirname, '..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');

test('the gate is 3.5.9, and only a version at or above it carries the readings', () => {
  expect(ENGINE_READS_359_FROM).toBe('3.5.9');
  expect(engineReads359Apply('3.5.9')).toBe(true);
  expect(engineReads359Apply('3.6.0')).toBe(true);
  expect(engineReads359Apply('3.5.8')).toBe(false);
  expect(engineReads359Apply(null)).toBe(false);
  expect(engineReads359Apply(undefined)).toBe(false);
});

// 1. A possible write stays possible.
const POSSIBLE_WRITE = [
  'REPORT zcc_359_coupling.',
  "PARAMETERS p_tab TYPE tabname DEFAULT 'ZORDERS'.",
  'DATA lt TYPE STANDARD TABLE OF zorders.',
  'SELECT * FROM zorders INTO TABLE lt.',
  'MODIFY (p_tab) FROM TABLE lt.',
  '',
].join('\n');

test('a possible write beside an established read is no write from 3.5.9; 3.5.8 keeps "Read/Write"', () => {
  const before = extractDataCoupling(POSSIBLE_WRITE, BEFORE).find((e) => e.tableName === 'ZORDERS')!;
  expect(before.accessType).toBe('Read/Write');
  expect(before.riskLevel).toBe('High');
  expect(before.writeCount).toBe(1);
  expect(before.possibleWriteOf).toBeUndefined();

  const after = extractDataCoupling(POSSIBLE_WRITE, FROM).find((e) => e.tableName === 'ZORDERS')!;
  expect(after.accessType).toBe('Read');
  expect(after.readCount).toBe(1);
  expect(after.writeCount).toBe(0);
  expect(after.possibleWriteOf).toEqual(['P_TAB']);
  expect(after.possibleTargetOf).toBeUndefined();
  // Not Low either: a write is possible until it is settled.
  expect(after.riskLevel).toBe('Medium');
  expect(after.recommendation.startsWith('Possible, not established: a write through P_TAB')).toBe(true);
  expect(after.replacementConfidence).toBe('Needs Validation');
});

test('an established write keeps its reading under 3.5.9', () => {
  const code = POSSIBLE_WRITE.replace('MODIFY (p_tab) FROM TABLE lt.', 'MODIFY zorders FROM TABLE lt.');
  const after = extractDataCoupling(code, FROM).find((e) => e.tableName === 'ZORDERS')!;
  expect(after.accessType).toBe('Read/Write');
  expect(after.riskLevel).toBe('High');
  expect(after.possibleWriteOf).toBeUndefined();
  expect(after).toEqual(extractDataCoupling(code, BEFORE).find((e) => e.tableName === 'ZORDERS'));
});

// 2. Incomplete coverage caps the verdict.
const PARTLY_READ = ['REPORT zcc_359_partly.', 'INCLUDE zcc_359_missing.', 'DATA lv TYPE i.', 'lv = 1.', ''].join('\n');

test('a reading with an unread include is never "Highly Compatible" from 3.5.9; 3.5.8 keeps its verdict', () => {
  for (const deployment of ['private', 'public'] as const) {
    const evBefore = buildAbapEvidence(PARTLY_READ, 'zcc_359_partly.abap', deployment, undefined, BEFORE);
    expect(evBefore.findings).toEqual([]);
    expect(evBefore.coverage?.complete).toBe(false);
    const before = routeExtensibility(evBefore, deployment, BEFORE);
    expect(before.comparativeAnalysis.inAppABAPCloud.technicalFeasibility).toBe('Highly Compatible');
    expect(before.comparativeAnalysis.inAppABAPCloud.fitDetails).toMatch(/^Excellent fit\./);

    const evAfter = buildAbapEvidence(PARTLY_READ, 'zcc_359_partly.abap', deployment, undefined, FROM);
    const after = routeExtensibility(evAfter, deployment, FROM);
    const { inAppABAPCloud, sideBySideBTP } = after.comparativeAnalysis;
    expect(inAppABAPCloud.technicalFeasibility).toBe('Partially Compatible');
    expect(sideBySideBTP.technicalFeasibility).toBe('Partially Compatible');
    expect(inAppABAPCloud.fitDetails).toContain('Not established for the whole program');
    expect(inAppABAPCloud.fitDetails).toContain('include whose source was not uploaded');
    expect(inAppABAPCloud.fitDetails).not.toContain('Excellent fit');
    expect(sideBySideBTP.fitDetails).toContain('Not established for the whole program');
    const abapCloud = after.checkpoints.find((c) => c.question.includes('strict ABAP Cloud'))!;
    expect(abapCloud.evaluation).toMatch(/^Partial compatibility\. Not established for the whole program/);
    // The route and the score are not what this reading moves.
    expect(after.recommendedRoute).toBe(before.recommendedRoute);
    expect(after.cleanCoreScore).toBe(before.cleanCoreScore);
  }
});

test('classic list output is named on the ABAP Cloud track beside a BTP trigger, a standard write and on-stack rework, under 3.5.9 only', () => {
  // QA review of ecb34036be57 (f0dace940b55): the notice stood only in the "nothing found" branch.
  const nl = String.fromCharCode(10);
  const shapes: Record<string, string[]> = {
    'BTP trigger': ['REPORT zcc_359_q.', "CALL FUNCTION 'Z_REMOTE' DESTINATION 'EXT_SYS'.", 'WRITE 1.', ''],
    'standard write': ['REPORT zcc_359_q.', 'DATA lv TYPE i.', "UPDATE mara SET brgew = 1 WHERE matnr = 'X'.", 'WRITE lv.', ''],
    'on-stack rework': ['REPORT zcc_359_q.', 'DATA lv TYPE string.', 'OPEN DATASET lv FOR OUTPUT IN TEXT MODE ENCODING DEFAULT.', 'CLOSE DATASET lv.', 'WRITE lv.', ''],
  };
  for (const [shape, lines] of Object.entries(shapes)) {
    const code = lines.join(nl);
    const gate = (version: string) => {
      const ev = buildAbapEvidence(code, 'zcc_359_q.abap', 'private', undefined, version);
      expect(ev.coverage?.gaps.map((g) => g.gap), shape).toEqual(['classic-list-output']);
      const r = routeExtensibility(ev, 'private', version);
      const checkpoint = r.checkpoints.find((c) => c.question.includes('strict ABAP Cloud'))!.evaluation;
      return { fit: r.comparativeAnalysis.inAppABAPCloud.fitDetails, checkpoint, feasibility: r.comparativeAnalysis.inAppABAPCloud.technicalFeasibility };
    };
    const after = gate(FROM);
    expect(after.feasibility, shape).toBe('Partially Compatible');
    expect(after.fit, shape).not.toContain('Excellent fit');
    for (const said of [after.fit, after.checkpoint]) {
      expect(said, shape).toContain('Not assessed: 1 × classic list output');
      expect(said, shape).toContain('ABAP Cloud has no list processing');
    }
    // 3.5.8 keeps its words.
    const before = gate(BEFORE);
    expect(before.fit, shape).not.toContain('classic list output');
    expect(before.checkpoint, shape).not.toContain('classic list output');
  }
});

test('classic list output is named on the ABAP Cloud track beside a core modification too, under 3.5.9 only', () => {
  // QA review of 16c7eb0ad90b (0d381922da47): the modification branch was the one branch without the notice.
  const code = [
    'REPORT zcc_359_mod.',
    'DATA lv_total TYPE i.',
    '*{   INSERT         ABCK900001                                         1',
    'lv_total = lv_total + 1.',
    '*}   INSERT',
    'WRITE lv_total.',
    '',
  ].join(String.fromCharCode(10));
  const fit = (version: string) => {
    const ev = buildAbapEvidence(code, 'zcc_359_mod.abap', 'private', undefined, version);
    expect(ev.coverage?.gaps.map((g) => g.gap)).toEqual(['classic-list-output']);
    const track = routeExtensibility(ev, 'private', version).comparativeAnalysis.inAppABAPCloud;
    expect(track.technicalFeasibility).toBe('Incompatible');
    return track.fitDetails;
  };
  const after = fit(FROM);
  expect(after).toMatch(/^Not reachable as it stands\./);
  expect(after).toContain('Not assessed: 1 × classic list output');
  expect(fit(BEFORE)).not.toContain('classic list output');
});

test('a fully read program with nothing found stays "Highly Compatible" under 3.5.9', () => {
  const code = ['REPORT zcc_359_clean.', 'DATA lv TYPE i.', 'lv = 1.', ''].join('\n');
  const ev = buildAbapEvidence(code, 'zcc_359_clean.abap', 'private', undefined, FROM);
  expect(ev.coverage?.complete).toBe(true);
  expect(routeExtensibility(ev, 'private', FROM).comparativeAnalysis.inAppABAPCloud.technicalFeasibility).toBe('Highly Compatible');
});

test('classic list output alone caps nothing under 3.5.9 and is named on the ABAP Cloud track; with an unread include, only the include is named', () => {
  const listOnly = ['REPORT zcc_359_list.', 'DATA lv TYPE i.', 'lv = 1.', 'WRITE lv.', ''].join('\n');
  const ev = buildAbapEvidence(listOnly, 'zcc_359_list.abap', 'private', undefined, FROM);
  expect(ev.findings).toEqual([]);
  expect(ev.coverage?.gaps.map((g) => g.gap)).toEqual(['classic-list-output']);
  const after = routeExtensibility(ev, 'private', FROM);
  expect(after.comparativeAnalysis.inAppABAPCloud.technicalFeasibility).toBe('Highly Compatible');
  expect(after.comparativeAnalysis.sideBySideBTP.technicalFeasibility).toBe('Highly Compatible');
  expect(after.comparativeAnalysis.inAppABAPCloud.fitDetails).toContain('Not assessed: 1 × classic list output (from line 4)');
  expect(after.comparativeAnalysis.inAppABAPCloud.fitDetails).toContain('ABAP Cloud has no list processing');
  // 3.5.8 keeps its words.
  const before = routeExtensibility(buildAbapEvidence(listOnly, 'zcc_359_list.abap', 'private', undefined, BEFORE), 'private', BEFORE);
  expect(before.comparativeAnalysis.inAppABAPCloud.fitDetails).toBe(
    'Excellent fit. On-stack RAP execution provides high performance and direct access to standard released views.',
  );

  const withInclude = PARTLY_READ.replace('lv = 1.', 'lv = 1.\nWRITE lv.');
  const capped = routeExtensibility(buildAbapEvidence(withInclude, 'zcc_359_partly.abap', 'private', undefined, FROM), 'private', FROM);
  expect(capped.comparativeAnalysis.inAppABAPCloud.technicalFeasibility).toBe('Partially Compatible');
  expect(capped.comparativeAnalysis.inAppABAPCloud.fitDetails).toContain('include whose source was not uploaded');
  expect(capped.comparativeAnalysis.inAppABAPCloud.fitDetails).not.toContain('classic list output');
});

test('every coverage gap is classified material or not, and only list output is not', () => {
  expect(Object.entries(MATERIAL_COVERAGE_GAPS).filter(([, material]) => !material).map(([gap]) => gap)).toEqual(['classic-list-output']);
  expect(Object.keys(MATERIAL_COVERAGE_GAPS).sort()).toEqual(
    ['classic-list-output', 'dynamic-invocation', 'dynamic-target', 'file-io', 'generated-code', 'include-not-read', 'local-function-call', 'macro'],
  );
});

// 3. Wrapper advice follows the edition.
const CLASSIC_API = [
  'REPORT zcc_359_bapi.',
  'DATA lt TYPE STANDARD TABLE OF bapiret2.',
  "CALL FUNCTION 'BAPI_SALESORDER_CREATEFROMDAT2'",
  '  TABLES return = lt.',
  '',
].join('\n');

test('the catalog fact the wrapper case rests on: BAPI_SALESORDER_CREATEFROMDAT2 is a classic API', () => {
  expect(getSapObjectStates('BAPI_SALESORDER_CREATEFROMDAT2').classificationState?.toLowerCase()).toBe('classicapi');
});

test('a Public Edition target is offered no wrapper from 3.5.9; SAP Cloud ERP Private keeps it; 3.5.8 is unchanged', () => {
  const run = (deployment: 'public' | 'private', engine: string) => {
    const ev = buildAbapEvidence(CLASSIC_API, 'zcc_359_bapi.abap', deployment, undefined, engine);
    return { finding: ev.findings.find((f) => f.kind === 'classic-api')!, route: routeExtensibility(ev, deployment, engine) };
  };
  const publicBefore = run('public', BEFORE);
  expect(publicBefore.finding.recommendation).toContain('or keep it in classic ABAP behind a wrapper the ABAP Cloud code calls');
  expect(publicBefore.route.rationale).toContain('or kept in classic ABAP behind a wrapper.');

  const publicAfter = run('public', FROM);
  expect(publicAfter.finding.recommendation).not.toContain('behind a wrapper the ABAP Cloud code calls');
  expect(publicAfter.finding.recommendation).toContain('SAP S/4HANA Cloud Public Edition has no classic ABAP a wrapper could live in');
  expect(publicAfter.finding.recommendation).toContain('influence request to SAP');
  expect(publicAfter.route.rationale).not.toContain('or kept in classic ABAP behind a wrapper');
  expect(publicAfter.route.rationale).toContain('SAP S/4HANA Cloud Public Edition has no classic ABAP to keep it in behind a wrapper');

  const privateAfter = run('private', FROM);
  expect(privateAfter.finding.recommendation).toBe(run('private', BEFORE).finding.recommendation);
  expect(privateAfter.route.rationale).toContain('or kept in classic ABAP behind a wrapper.');
});

test('a build without a target names the wrapper as SAP Cloud ERP Private\'s from 3.5.9', () => {
  const ev = buildAbapEvidence(CLASSIC_API, 'zcc_359_bapi.abap', undefined, undefined, FROM);
  expect(ev.findings.find((f) => f.kind === 'classic-api')!.recommendation).toContain(
    'or — in SAP Cloud ERP Private only — keep it in classic ABAP behind a wrapper',
  );
});

// 4. SAP's no-path verdict and the curated mapping, apart (display; no gate).
test('a curated mapping no longer erases SAP\'s no-path verdict, and the fit never calls it SAP\'s path', () => {
  // The catalog facts: SAP lists KONV as notToBeReleased with no successor; our curated layer maps it.
  expect(getSapObjectStates('KONV').releaseState?.toLowerCase()).toBe('nottobereleased');
  expect(primarySuccessor('KONV')?.source).toBe('curated');
  expect(hasNoReleasedApiPath('KONV')).toBe(true);

  const { assignments } = resolvePublicCloudFit(
    { findings: [{ objectName: 'KONV', kind: 'standard-table-read' }], usageReport: null, targetPlatform: 'public' },
    { gradeObjectUse: (n, u) => gradeSapObjectUse(n, u), hasNoPath: (n) => hasNoReleasedApiPath(n) },
  );
  expect(assignments[0].rule).toBe('no-catalogued-path-none-named');
  expect(assignments[0].evidence).not.toContain('names a released path');

  const service = read('lib/abap/catalog-service.ts');
  expect(service).not.toContain('noPath.delete(name)');
  // The catalog page says both, apart.
  expect(read('app/catalog/[object]/page.tsx')).toContain(
    "SAP's data names no released successor path for ${name}. Clean-Core.io's curated mapping points to ${successor}; that is our mapping, not SAP's.",
  );
});

// 5. The decision record names the run's engine (display; no gate).
test('the decision record carries the engine that made the run, not the exporting one', () => {
  const project = { id: 'p', activeRunId: 'r', analyzerVersion: '3.4.0' } as unknown as Project;
  expect((generateDecisionRecord(project) as { engineVersion: unknown }).engineVersion).toBe('3.4.0');
  const unrecorded = { id: 'p', activeRunId: 'r' } as unknown as Project;
  expect((generateDecisionRecord(unrecorded) as { engineVersion: unknown }).engineVersion).toBeNull();
});

test('the run-evidence digest no longer says the narrative is signed', () => {
  const digest = read('lib/run-evidence-digest.ts');
  expect(digest).not.toContain('including the narrative and the worklist');
  expect(read('lib/run-signature.ts')).toContain("const UNSIGNED_FIELDS = ['runHash', 'signature', 'analysis'] as const;");
});

// 6. Analyze IT names what the signature covers (display; no gate).
test('the evidence-only Analyze page names what is signed and says the levels are not', () => {
  const page = read('app/(app)/project/[projectId]/analyze/page.tsx');
  expect(page).not.toContain('Everything on this page was computed by the evidence engine and is covered by this run');
  expect(page).toContain(
    "The findings, the route and the score on this page come from the evidence engine and are covered by this run's signature. The Level A–D grades are orientation from SAP's published classification and are not signed.",
  );
});

// 7. A failed classification lookup says it failed (display; no gate).
test('the classification panel says a failed lookup failed, and only an answered lookup says SAP has not classified', () => {
  const panel = read('components/analyze/AbcdClassificationPanel.tsx');
  expect(panel).not.toMatch(/if \(!res\.ok\) return;/);
  expect(panel).toContain('setLookupFailed(`The catalog lookup failed (HTTP ${res.status}).`)');
  expect(panel).toContain('data-abcd-lookup="failed"');
  // A failed request may have reached the server and the catalog: the page knows only that no answer came back
  // (QA review of ecb34036be57, 12b2b1d5db3a), so it never says that no object was looked up.
  expect(panel).toContain("No grade from SAP&apos;s data reached this page, so the grades below are estimates only.");
  expect(panel).toContain("lookupFailed ? 'have no looked-up grade, because the lookup failed'");
  expect(panel).not.toMatch(/No object was looked up|were not looked up, because the lookup failed/);
  // "SAP has not classified them" stands in the branch of an answered lookup only.
  const said = panel.indexOf('SAP has not\n            classified them');
  const branch = panel.lastIndexOf('!lookupAnswered ?', said);
  expect(said).toBeGreaterThan(-1);
  expect(branch).toBeGreaterThan(-1);
  expect(panel.slice(branch, said)).toContain(') : (');
});
