import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { buildAbapEvidence, type EvidenceFinding } from '../lib/abap/evidence-model';
import { routeExtensibility } from '../lib/abap/extensibility-router';
import {
  codeLevel,
  expectedAtcMessage,
  gradeFromSapStates,
  gradeFromSapStatesForUse,
} from '../lib/abap/abcd-classification';
import {
  functionModuleCatalogAnswer,
  getLevelRuleVersion,
  gradeSapObject,
  gradeSapObjectUse,
  levelRuleFor,
  sapSuccessorNames,
} from '../lib/abap/catalog-service';
import { ENGINE_READS_358_FROM, engineReads358Apply } from '../lib/abap/engine-reads-358-gate';
import { buildLevelOverlay, LEVEL_OVERLAY_NOTE, LEVEL_OVERLAY_NOTE_358, type ObjectSite } from '../lib/process-overlays';
import type { ProcessNavigation } from '../lib/process-navigation';
import { SAP_REFERENCE_CITATIONS } from '../lib/sap-reference-citations';

/**
 * Release 3.5.8 — the owner's decisions of 13.12.2026 ("follow SAP" on the four (c) rows of
 * `docs/design/abcd-vs-atc.md` §8, and the partner classifications in the engine), behind one engine version gate
 * (`lib/abap/engine-reads-358-gate.ts`). Per decision a fixture ABAP snippet: the expected grade or finding under
 * engine 3.5.8, and the unchanged answer under 3.5.5. Server-free; every catalog fact a case rests on is asserted
 * first, so a catalog sync that moves it fails here with the reason and not with a puzzling diff.
 */
const BEFORE = '3.5.5';
const FROM = '3.5.8';
const ROOT = path.join(__dirname, '..');
const evidence = (code: string, engine: string, deployment: 'private' | 'public' = 'private') =>
  buildAbapEvidence(code, 'zcc_358.abap', deployment, undefined, engine);
const byObject = (findings: EvidenceFinding[], name: string) => findings.filter((f) => f.objectName === name);

test('the gate is 3.5.8, and only a version at or above it carries the readings', () => {
  expect(ENGINE_READS_358_FROM).toBe('3.5.8');
  expect(engineReads358Apply('3.5.8')).toBe(true);
  expect(engineReads358Apply('v3.6.0')).toBe(true);
  expect(engineReads358Apply('3.5.7')).toBe(false);
  expect(engineReads358Apply(null)).toBe(false);
  expect(levelRuleFor('3.5.8')).toEqual({ rule358: true });
  expect(levelRuleFor('3.5.5')).toEqual({});
});

/* ------------------------------------------------------------------ decision 1: level A only by language version */

test.describe('decision 1 — level A only through the ABAP language version (Note 3761018, FAQ QC1/QC3)', () => {
  test('codeLevel: classic code whose objects are all released is B from 3.5.8, A before; ABAP Cloud keeps A', () => {
    expect(codeLevel(['A', 'A'])).toEqual({ grade: 'A', capped: false });
    expect(codeLevel(['A', 'A'], { rule358: true })).toEqual({ grade: 'B', capped: true });
    expect(codeLevel(['A'], { rule358: true, languageVersion: 'unknown' })).toEqual({ grade: 'B', capped: true });
    expect(codeLevel(['A'], { rule358: true, languageVersion: 'cloud' })).toEqual({ grade: 'A', capped: false });
    expect(codeLevel(['A'], { rule358: true, languageVersion: 'key-user' })).toEqual({ grade: 'A', capped: false });
    // A worse grade is never lifted, and the per-object grade stays: a released object is A.
    expect(codeLevel(['A', 'C'], { rule358: true })).toEqual({ grade: 'C', capped: false });
    expect(gradeFromSapStates({ releaseState: 'released', isSapObject: true }, { rule358: true }).grade).toBe('A');
  });

  test('the overlay: a step on released objects reads B under 3.5.8 with the object named, A under 3.5.5', () => {
    const nav = { order: ['e1'] } as unknown as ProcessNavigation;
    const placed = new Map<string, ObjectSite[]>([['e1', [
      { name: 'I_SALESORDER', kind: 'table', use: 'read', line: 10 },
      { name: 'I_CUSTOMER', kind: 'table', use: 'read', line: 11 },
    ]]]);
    const grades = {
      'I_SALESORDER@read': { grade: 'A' as const, provenance: 'catalog' as const },
      'I_CUSTOMER@read': { grade: 'A' as const, provenance: 'catalog' as const },
    };
    const before = buildLevelOverlay(placed, grades, nav, { engineVersion: BEFORE });
    expect(before?.marks.get('e1')).toBe('A · I_SALESORDER (read) +1');
    expect(before?.note).toBe(LEVEL_OVERLAY_NOTE);

    const from = buildLevelOverlay(placed, grades, nav, { engineVersion: FROM });
    expect(from?.marks.get('e1')).toBe('B · I_SALESORDER (read) +1 · classic ABAP, at most B');
    // The note says what the letter grades and that SAP counts classic ABAP at most B.
    expect(from?.note).toBe(LEVEL_OVERLAY_NOTE_358);
    expect(LEVEL_OVERLAY_NOTE_358).toContain('The letter grades the SAP objects a step uses');
    expect(LEVEL_OVERLAY_NOTE_358).toContain('classic ABAP at most level B');
    expect(LEVEL_OVERLAY_NOTE_358).toContain('SAP Note 3761018');
    // Code stated to be ABAP for Cloud Development keeps A.
    expect(buildLevelOverlay(placed, grades, nav, { engineVersion: FROM, languageVersion: 'cloud' })?.marks.get('e1'))
      .toBe('A · I_SALESORDER (read) +1');
    // A worse object decides as before.
    const mixed = { ...grades, 'I_CUSTOMER@read': { grade: 'C' as const, provenance: 'catalog' as const } };
    expect(buildLevelOverlay(placed, mixed, nav, { engineVersion: FROM })?.marks.get('e1')).toBe('C · I_CUSTOMER (read) +1');
  });
});

/* ------------------------------------------------------------------ decision 2: deprecated keeps its classification */

test.describe('decision 2 — a deprecated object keeps its classification, with an information finding (FAQ QG3)', () => {
  test('the catalog facts the case rests on', () => {
    expect(gradeSapObject('CL_AUNIT_ASSERT', undefined, { rule: {} }).cloudView).toBe('deprecated');
    expect(sapSuccessorNames('CL_AUNIT_ASSERT')).toEqual(['CL_ABAP_UNIT_ASSERT']);
    expect(gradeSapObject('C_BILLGDOCITMPRCGELMNTBSCDEX', undefined, { rule: {} }).cloudView).toBe('deprecated');
  });

  test('grade: A from 3.5.8 with or without a successor; C or D before; the ATC line says information either way', () => {
    const withSuccessor = { releaseState: 'deprecated', hasSuccessor: true, isSapObject: true };
    const without = { releaseState: 'deprecated', hasSuccessor: false, isSapObject: true };
    expect(gradeFromSapStates(withSuccessor).grade).toBe('C');
    expect(gradeFromSapStates(without).grade).toBe('D');
    expect(gradeFromSapStates(withSuccessor, { rule358: true }).grade).toBe('A');
    expect(gradeFromSapStates(without, { rule358: true }).grade).toBe('A');
    expect(expectedAtcMessage(gradeFromSapStates(without, { rule358: true })).priority).toBe(3);
    expect(gradeSapObject('CL_AUNIT_ASSERT', undefined, { engineVersion: FROM }).grade).toBe('A');
    expect(gradeSapObject('CL_AUNIT_ASSERT', undefined, { engineVersion: BEFORE }).grade).toBe('C');
    // A direct write still bypasses the application: D whatever the object is on its own.
    expect(gradeFromSapStatesForUse(withSuccessor, 'write', { rule358: true }).grade).toBe('D');
  });

  const code = [
    'REPORT zcc_358_deprecated.',
    'DATA lo_assert TYPE REF TO cl_aunit_assert.',
    'SELECT * FROM c_billgdocitmprcgelmntbscdex INTO TABLE @DATA(lt_items).',
  ].join('\n');

  test('engine 3.5.8: one deprecated-api finding per object, Info, naming the successor; no unreleased-class, no table read', () => {
    const findings = evidence(code, FROM).findings;
    const cls = byObject(findings, 'CL_AUNIT_ASSERT');
    expect(cls.map((f) => f.kind)).toEqual(['deprecated-api']);
    expect(cls[0].severity).toBe('Info');
    expect(cls[0].title).toBe('Use of class or interface CL_AUNIT_ASSERT, which SAP lists as deprecated, successor CL_ABAP_UNIT_ASSERT');
    expect(cls[0].cleanCoreImpact).toContain('keeps the classification it had');
    expect(cls[0].cleanCoreImpact).toContain('information (priority 3)');
    const view = byObject(findings, 'C_BILLGDOCITMPRCGELMNTBSCDEX');
    expect(view.map((f) => f.kind)).toEqual(['deprecated-api']);
    expect(view[0].title).toContain('successor C_BILLGDOCITMPRCGELMNTBSCDEX_1');
    // No grade letter in the signed finding.
    for (const f of [...cls, ...view]) expect(`${f.title} ${f.technicalDetail} ${f.cleanCoreImpact}`).not.toMatch(/\blevel [A-D]\b/);
    // Information blocks nothing: no rework is claimed for it — the route names it among what was found, and keeps
    // the program on the stack without "partial compatibility".
    const route = routeExtensibility(evidence(code, FROM), 'private', FROM);
    expect(route.rationale).toContain('No construct that forces a side-by-side split was detected');
    expect(route.rationale).not.toContain('Partial compatibility');
  });

  test('engine 3.5.5: unchanged — the deprecated class is an unreleased-class finding, the view a standard-table read', () => {
    const findings = evidence(code, BEFORE).findings;
    expect(byObject(findings, 'CL_AUNIT_ASSERT').map((f) => [f.kind, f.severity])).toEqual([['unreleased-class', 'Medium']]);
    expect(byObject(findings, 'C_BILLGDOCITMPRCGELMNTBSCDEX').map((f) => f.kind)).toEqual(['standard-table-read']);
    expect(findings.some((f) => (f.kind as string) === 'deprecated-api')).toBe(false);
  });
});

/* ------------------------------------------------------------------ decision 3: internal objects */

test.describe('decision 3 — internal objects (Note 3578329): classicAPI beside notToBeReleased B, alone C, D for noAPI', () => {
  test('the catalog facts the case rests on', () => {
    const bcs = gradeSapObject('CL_BCS', undefined, { rule: {} });
    expect([bcs.cloudView, bcs.classicView]).toEqual(['not-usable', 'classic-api']);
    const util = gradeSapObject('CL_SD_DOCFLOW_UTIL', undefined, { rule: {} });
    expect([util.cloudView, util.classicView]).toEqual(['not-usable', 'unlisted']);
  });

  test('grade: B / C / D from 3.5.8; D / D / D before', () => {
    const ntbr = { releaseState: 'notToBeReleased', isSapObject: true };
    expect(gradeFromSapStates({ ...ntbr, classificationState: 'classicAPI' }).grade).toBe('D');
    expect(gradeFromSapStates(ntbr).grade).toBe('D');
    expect(gradeFromSapStates({ ...ntbr, classificationState: 'classicAPI' }, { rule358: true })).toMatchObject({ grade: 'B', state: 'classicAPI' });
    expect(gradeFromSapStates(ntbr, { rule358: true })).toMatchObject({ grade: 'C', state: 'notToBeReleased' });
    expect(gradeFromSapStates({ ...ntbr, classificationState: 'noAPI' }, { rule358: true })).toMatchObject({ grade: 'D', state: 'noAPI' });
    // The ATC line agrees with the grade now: classic API information (B), internal API warning (C).
    expect(expectedAtcMessage(gradeFromSapStates({ ...ntbr, classificationState: 'classicAPI' }, { rule358: true })).priority).toBe(3);
    expect(expectedAtcMessage(gradeFromSapStates(ntbr, { rule358: true })).priority).toBe(2);
    expect(gradeSapObjectUse('CL_BCS', null, undefined, { engineVersion: FROM }).grade).toBe('B');
    expect(gradeSapObjectUse('CL_BCS', null, undefined, { engineVersion: BEFORE }).grade).toBe('D');
  });

  const code = [
    'REPORT zcc_358_internal.',
    'DATA lo_send TYPE REF TO cl_bcs.',
    'DATA lo_flow TYPE REF TO cl_sd_docflow_util.',
  ].join('\n');

  test('engine 3.5.8: CL_BCS is a classic-api finding naming its successor; the internal class is Medium', () => {
    const findings = evidence(code, FROM).findings;
    const bcs = byObject(findings, 'CL_BCS');
    expect(bcs.map((f) => [f.kind, f.severity])).toEqual([['classic-api', 'Medium']]);
    expect(bcs[0].title).toBe('Use of class or interface CL_BCS, a classic API not released for ABAP Cloud');
    expect(bcs[0].technicalDetail).toContain('naming CL_BCS_MAIL_MESSAGE as its successor');
    expect(byObject(findings, 'CL_SD_DOCFLOW_UTIL').map((f) => [f.kind, f.severity])).toEqual([['unreleased-class', 'Medium']]);
    // On the ABAP Cloud route the classic API is rework, as a classic function module's call is.
    expect(routeExtensibility(evidence(code, FROM), 'private', FROM).rationale).toContain('CL_BCS is a classic API');
  });

  test('engine 3.5.5: unchanged — both are unreleased-class findings, CL_BCS High (D)', () => {
    const findings = evidence(code, BEFORE).findings;
    expect(byObject(findings, 'CL_BCS').map((f) => [f.kind, f.severity])).toEqual([['unreleased-class', 'High']]);
    expect(byObject(findings, 'CL_SD_DOCFLOW_UTIL').map((f) => [f.kind, f.severity])).toEqual([['unreleased-class', 'High']]);
  });
});

/* ------------------------------------------------------------------ decision 4: finding wording by Note 3578329 */

test.describe('decision 4 — finding wording by Note 3578329: kernel-based BAdI A, batch input B/C, SD/LE exits and VOFM B/D', () => {
  const badi = ['REPORT zcc_358_badi.', 'DATA lo_badi TYPE REF TO zbadi_cc_check.', 'GET BADI lo_badi.'].join('\n');
  const bdc = ['REPORT zcc_358_bdc.', 'DATA lt_bdc TYPE TABLE OF bdcdata.', "CALL TRANSACTION 'VA02' USING lt_bdc MODE 'N'."].join('\n');
  const exits = [
    'FORM userexit_save_document.',
    '  vbak-zzflag = abap_true.',
    'ENDFORM.',
  ].join('\n');
  // QA review of dc103d19e0d3: a session batch input and a VOFM routine had no fixture of their own.
  const session = [
    'REPORT zcc_358_session.',
    'DATA lt_bdc TYPE TABLE OF bdcdata.',
    "CALL FUNCTION 'BDC_OPEN_GROUP' EXPORTING group = 'ZCC'.",
    "CALL FUNCTION 'BDC_INSERT' EXPORTING tcode = 'VA02' TABLES dynprotab = lt_bdc.",
    "CALL FUNCTION 'BDC_CLOSE_GROUP'.",
  ].join('\n');
  const vofm = ['FORM kobed_901.', '  sy-subrc = 4.', 'ENDFORM.'].join('\n');

  test('engine 3.5.8: the kernel-based BAdI is level A by the note; 3.5.5 still says it does not reach A', () => {
    const from = evidence(badi, FROM).findings.find((f) => f.objectType === 'BAdI')!;
    expect(from.cleanCoreImpact).toContain('SAP Note 3578329 counts the kernel-based BAdI as level A');
    expect(from.cleanCoreImpact).not.toContain('do not reach level A');
    const before = evidence(badi, BEFORE).findings.find((f) => f.objectType === 'BAdI')!;
    expect(before.cleanCoreImpact).toContain('they do not reach level A');
  });

  test('engine 3.5.8: batch input names B through the BDC framework and C as a session; 3.5.5 names no level', () => {
    const from = evidence(bdc, FROM).findings.find((f) => f.kind === 'bdc')!;
    expect(from.cleanCoreImpact).toContain('SAP Note 3578329 counts batch input as level B where it runs through SAP\'s BDC framework');
    expect(from.cleanCoreImpact).toContain('level C for a batch input session on an individual SAP transaction');
    const before = evidence(bdc, BEFORE).findings.find((f) => f.kind === 'bdc')!;
    expect(before.cleanCoreImpact).not.toContain('Note 3578329');
  });

  test('a session batch input is read through its BDC function modules, not as a CALL TRANSACTION, under both engines', () => {
    for (const engine of [BEFORE, FROM]) {
      const findings = evidence(session, engine).findings;
      // No screen-driving finding: the session's calls are the BDC framework's classic APIs, one finding each.
      expect(findings.filter((f) => f.kind === 'bdc'), engine).toEqual([]);
      for (const fm of ['BDC_OPEN_GROUP', 'BDC_INSERT', 'BDC_CLOSE_GROUP']) {
        expect(byObject(findings, fm).map((f) => f.kind), `${engine} ${fm}`).toEqual(['classic-api']);
      }
    }
    // The CALL TRANSACTION path is the one that carries the Note 3578329 batch-input sentence from 3.5.8.
    expect(evidence(session, FROM).findings.some((f) => f.cleanCoreImpact.includes('counts batch input'))).toBe(false);
    expect(evidence(bdc, FROM).findings.some((f) => f.cleanCoreImpact.includes('counts batch input'))).toBe(true);
  });

  test('engine 3.5.8: a VOFM routine is B or D by Note 3589866, worded apart from the user exit; 3.5.5 keeps its sentence', () => {
    const from = evidence(vofm, FROM).findings.find((f) => f.kind === 'hook-implementation')!;
    expect(from.title).toBe('VOFM routine KOBED_901: 1 statement of logic in the hook');
    expect(from.cleanCoreImpact).toContain('SAP Note 3578329 counts a VOFM routine as level B or D, depending on the routine — SAP Note 3589866 says which');
    expect(from.cleanCoreImpact).not.toContain('SD/LE user exit');
    const before = evidence(vofm, BEFORE).findings.find((f) => f.kind === 'hook-implementation')!;
    expect(before.cleanCoreImpact).toContain('a user exit or a VOFM routine is customer code in an SAP include');
    expect(before.cleanCoreImpact).not.toContain('Note 3578329');
  });

  test('engine 3.5.8: an SD/LE user exit is B or D by Note 3589866; 3.5.5 keeps its sentence', () => {
    const from = evidence(exits, FROM).findings.find((f) => f.kind === 'hook-implementation')!;
    expect(from.cleanCoreImpact).toContain('SAP Note 3578329 counts an SD/LE user exit as level B or D');
    expect(from.cleanCoreImpact).toContain('SAP Note 3589866');
    const before = evidence(exits, BEFORE).findings.find((f) => f.kind === 'hook-implementation')!;
    expect(before.cleanCoreImpact).toContain('a user exit or a VOFM routine is customer code in an SAP include');
  });
});

/* ------------------------------------------------------------------ decision 5: partner classifications in the engine */

test.describe('decision 5 — the partner classifications in the signed engine, always the partner\'s statement', () => {
  const partner = JSON.parse(fs.readFileSync(path.join(ROOT, 'lib/abap/generated/cloudification-repo.classifications-partner.json'), 'utf8')) as {
    meta: { commit: string };
    entries: Record<string, { state: string; tadir: string; partner: string }>;
  };
  const pick = (state: string, tadir: string) => Object.entries(partner.entries).find(([, e]) => e.state === state && e.tadir === tadir)!;
  const [noApiFm, noApiFmEntry] = pick('noAPI', 'FUNC');
  const [classicFm] = pick('classicAPI', 'FUNC');
  const [noApiClass] = pick('noAPI', 'CLAS');
  const code = [
    'REPORT zcc_358_partner.',
    `CALL FUNCTION '${noApiFm}'.`,
    `CALL FUNCTION '${classicFm}'.`,
    `DATA lo_partner TYPE REF TO ${noApiClass.toLowerCase()}.`,
  ].join('\n');

  test('engine 3.5.8: noAPI → an unreleased-api / unreleased-class finding, classicAPI → classic-api, each the partner\'s', () => {
    const report = evidence(code, FROM);
    const fm = byObject(report.findings, noApiFm);
    expect(fm.map((f) => [f.kind, f.severity])).toEqual([['unreleased-api', 'High']]);
    expect(fm[0].title).toBe(`Call of function module ${noApiFm}, which the partner that owns /${noApiFmEntry.partner}/ classifies as noAPI`);
    const classic = byObject(report.findings, classicFm);
    expect(classic.map((f) => f.kind)).toEqual(['classic-api']);
    const cls = byObject(report.findings, noApiClass);
    expect(cls.map((f) => [f.kind, f.severity])).toEqual([['unreleased-class', 'High']]);
    for (const f of [...fm, ...classic, ...cls]) {
      const said = `${f.title} ${f.technicalDetail} ${f.cleanCoreImpact}`;
      expect(said).toContain('partner');
      expect(said).not.toMatch(/SAP's (release|classification) file lists/);
      expect(said).not.toMatch(/\blevel [A-D]\b/);
    }
    // The partner's file and its commit travel with the statement.
    expect(cls[0].technicalDetail).toContain(`(at ${partner.meta.commit.slice(0, 8)})`);
    // The coverage answers the call as the partner's, never as SAP's.
    const answered = report.coverage.answered ?? [];
    expect(answered.find((a) => a.name === noApiFm)?.file).toBe('partner');
    expect(answered.find((a) => a.name === noApiFm)?.partnerClassification?.namespace).toBe(noApiFmEntry.partner);
  });

  test('engine 3.5.5: unchanged — the partner\'s objects are no findings and the calls stay not assessed', () => {
    const report = evidence(code, BEFORE);
    for (const name of [noApiFm, classicFm, noApiClass]) expect(byObject(report.findings, name)).toEqual([]);
    expect((report.coverage.answered ?? []).some((a) => (a.file as string) === 'partner')).toBe(false);
  });

  test('engine 3.5.8: a partner\'s classic-API class is graded B but is no finding, and the CHANGELOG says so', () => {
    // QA review of dc103d19e0d3: the release note promised findings for every partner classic-API object.
    const [classicClass] = pick('classicAPI', 'CLAS');
    const src = ['REPORT zcc_358_partner_classic.', `DATA lo_classic TYPE REF TO ${classicClass.toLowerCase()}.`].join('\n');
    expect(gradeSapObject(classicClass, undefined, { partner: true, engineVersion: FROM }).grade).toBe('B');
    expect(byObject(evidence(src, FROM).findings, classicClass)).toEqual([]);
    const changelog = fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8');
    expect(changelog).not.toContain("a partner's noAPI or classic-API objects become findings");
    expect(changelog).toContain("A partner's classic-API class or interface is graded B in the levels, not a finding.");
  });

  test('SAP\'s files win any overlap, and nothing the census or /method/levels counts is a partner\'s', () => {
    // A partner object is never an SAP object: neither the residual C nor the direct-write row applies.
    expect(gradeSapObjectUse(noApiFm, 'write', undefined, { partner: true, engineVersion: FROM }).grade).toBe('D');
    expect(gradeSapObject(noApiFm, undefined, { partner: true, engineVersion: FROM }).partnerClassification?.namespace).toBe(noApiFmEntry.partner);
    // An SAP object is answered from SAP's files whether or not the partner layer is asked.
    expect(gradeSapObject('CL_BCS', undefined, { partner: true, engineVersion: FROM })).toEqual(gradeSapObject('CL_BCS', undefined, { engineVersion: FROM }));
    expect(functionModuleCatalogAnswer(noApiFm, undefined, { rule: { rule358: true } })).toBeNull();
  });
});

/* ------------------------------------------------------------------ what stays true for all five */

test.describe('Level A–D stays orientation, outside every signed field', () => {
  test('no 3.5.8 finding carries the grade the level rule derives, and the audit pack reads neither rule nor overlay', () => {
    const code = [
      'REPORT zcc_358_all.',
      'DATA lo_assert TYPE REF TO cl_aunit_assert.',
      'DATA lo_send TYPE REF TO cl_bcs.',
      'DATA lo_flow TYPE REF TO cl_sd_docflow_util.',
    ].join('\n');
    for (const f of evidence(code, FROM).findings) {
      expect(JSON.stringify(f)).not.toMatch(/"grade"|"level"\s*:/);
    }
    const pack = fs.readFileSync(path.join(ROOT, 'lib/audit-pack-build.ts'), 'utf8');
    expect(pack).not.toMatch(/abcd-classification|process-overlays|level-rule-version/);
  });

  test('the level rule has a version per edition, and the run reads the one of its engine', () => {
    expect(getLevelRuleVersion(BEFORE).fingerprint).not.toBe(getLevelRuleVersion(FROM).fingerprint);
  });

  test('every display that looks up levels for a project names the engine of the run, so an older run keeps its levels', () => {
    // Every caller of the lookup, found by scanning the source — a display added later cannot be forgotten here.
    const walk = (dir: string): string[] =>
      fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? walk(path.join(dir, e.name)) : /\.(ts|tsx)$/.test(e.name) ? [path.join(dir, e.name)] : [],
      );
    const callers = ['app', 'components', 'hooks', 'lib']
      .flatMap(walk)
      .filter((f) => !f.endsWith(path.join('hooks', 'useAbcdCatalogLookup.ts')))
      .filter((f) => /useAbcdCatalogLookup\(/.test(fs.readFileSync(path.join(ROOT, f), 'utf8')));
    expect(callers.length).toBeGreaterThanOrEqual(6);
    for (const file of callers) {
      const calls = fs.readFileSync(path.join(ROOT, file), 'utf8').match(/useAbcdCatalogLookup\([^;]*\);/g) ?? [];
      expect(calls.length, file).toBeGreaterThan(0);
      for (const call of calls) expect(call, file).toMatch(/,\s*(engineVersion|engineVersionOfProject\(project\))\)\s*;$/);
    }
    // The hook sends it and the route reads it into every lookup it makes.
    // The body is built in lib/abcd-classify-request.ts since the QA review of ecb34036be57; the hook sends exactly it.
    const hook = fs.readFileSync(path.join(ROOT, 'hooks/useAbcdCatalogLookup.ts'), 'utf8');
    expect(hook).toContain('const body = abcdClassifyRequestBody(objectsKey, edition, release, engine);');
    expect(hook).toContain('body: JSON.stringify(body),');
    expect(fs.readFileSync(path.join(ROOT, 'lib/abcd-classify-request.ts'), 'utf8')).toContain('...(engine ? { engineVersion: engine } : {})');
    expect(fs.readFileSync(path.join(ROOT, 'app/api/abcd-classify/route.ts'), 'utf8')).toContain('const lookup = { partner: true, engineVersion };');
  });

  test('the (c) rows are adopted in the SAP reference citations, with the sources they follow', () => {
    const row = (id: string) => SAP_REFERENCE_CITATIONS.find((c) => c.id === id)!;
    expect(row('ccs-deprecated-priority').status).toBe('adopted');
    expect(row('ccs-framework-levels').status).toBe('adopted');
    expect(row('ccs-deprecated-priority').adopted).toContain('3.5.8');
    expect(row('ccs-framework-levels').adopted).toContain('3.5.8');
    expect(row('ccs-atc-priority-levels').adopted).toContain('3.5.8');
  });
});
