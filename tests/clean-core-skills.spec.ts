/**
 * SAP's clean core skills (SAP/ai-skills-library, plugins/clean-core-skills) —
 * owner decision 13.12.2026, "implement immediately if it raises quality".
 *
 * What was adopted (docs/design/abcd-vs-atc.md §8, rows `ccs-*` in
 * lib/sap-reference-citations.ts) is display only: the line "ATC expected: …"
 * beside a grade (`expectedAtcMessage`). The grade, the level rule and its
 * fingerprint do not move, and nothing here is signed — so no engine version
 * gate applies (tests/engine-reads-3018.spec.ts states the same for this
 * function). Each case starts from an ABAP fixture, reads the data coupling the
 * analysis panel reads, grades the use from SAP's synced catalog and asks the
 * expected ATC message:
 *
 *   - a direct read of an internal SAP table → SELECT, priority 2 (was "not determined");
 *   - a direct write → UPDATE, priority 1 (was "not determined");
 *   - a classic API call → CLSSIC, priority 3; an object no file lists → INTRNL, priority 2 (codes added);
 *   - a deprecated object → priority 3 (was "not determined"); its grade stays C / D;
 *   - a type reference, a released or classic table use, the customer's own table → still "not determined".
 *
 * Server-free.
 */
import { test, expect } from '@playwright/test';
import { extractDataCoupling } from '../lib/abap/code-assessment';
import { gradeSapObject, gradeSapObjectUse } from '../lib/abap/catalog-service';
import { couplingUse, expectedAtcMessage, gradeFromSapStates, gradeFromSapStatesForUse } from '../lib/abap/abcd-classification';

/** Every table use of a fixture, graded as the analysis panel grades it, with its expected ATC line. */
function atcOf(source: string): Record<string, { grade: string; text: string; priority: number | null }> {
  const out: Record<string, { grade: string; text: string; priority: number | null }> = {};
  for (const c of extractDataCoupling(source)) {
    const use = couplingUse(c);
    const graded = gradeSapObjectUse(c.tableName, use);
    const atc = expectedAtcMessage(graded);
    out[`${c.tableName.toUpperCase()}@${use ?? '-'}`] = { grade: graded.grade, text: atc.text, priority: atc.priority };
  }
  return out;
}

test.describe('table uses: SAP\'s ATC dashboard gives a read priority 2 and a write priority 1', () => {
  test('reading KNA1 directly: level C, ATC SELECT (or INTRNL for a view) at priority 2', () => {
    const r = atcOf(`REPORT zccs_read.\nSELECT SINGLE name1 FROM kna1 INTO @DATA(lv_name) WHERE kunnr = @p_kunnr.`);
    expect(r['KNA1@read']).toEqual({
      grade: 'C',
      priority: 2,
      text: 'ATC expected: database read (SELECT) or internal API (INTRNL) · priority 2 (warning)',
    });
  });

  test('writing VBAK directly: level D, ATC UPDATE at priority 1 — the grade and the check now agree visibly', () => {
    const r = atcOf(`REPORT zccs_write.\nUPDATE vbak SET zzflag = 'X' WHERE vbeln = @lv_vbeln.`);
    expect(r['VBAK@write']).toEqual({ grade: 'D', priority: 1, text: 'ATC expected: database write (UPDATE) · priority 1 (error)' });
  });

  test('a table only named as a type stays "not determined" — no source gives that message', () => {
    const r = atcOf(`REPORT zccs_type.\nDATA ls_row TYPE dd04t.\nls_row-ddtext = 'x'.`);
    expect(r['DD04T@reference']?.text).toBe('ATC: not determined');
  });

  test('the customer\'s own table stays "not determined" — SAP\'s files say nothing about it', () => {
    const r = atcOf(`REPORT zccs_own.\nSELECT * FROM zccs_log INTO TABLE @DATA(lt_log).`);
    expect(r['ZCCS_LOG@read']?.text).toBe('ATC: not determined');
  });

  test('a released or a classic table, read or written: still "not determined"', () => {
    const released = gradeFromSapStatesForUse({ releaseState: 'released', isSapObject: true }, 'read');
    expect(expectedAtcMessage(released).text).toBe('ATC: not determined');
    const releasedWrite = gradeFromSapStatesForUse({ releaseState: 'released', isSapObject: true }, 'write');
    expect(releasedWrite.grade).toBe('D');
    expect(expectedAtcMessage(releasedWrite).text).toBe('ATC: not determined');
    const classic = gradeFromSapStatesForUse({ classificationState: 'classicAPI', isSapObject: true }, 'read');
    expect(expectedAtcMessage(classic).text).toBe('ATC: not determined');
  });
});

test.describe('calls: the message codes of "Usage of APIs" beside the priority', () => {
  test('POPUP_TO_CONFIRM, a classic API: level B, ATC CLSSIC at priority 3', () => {
    const g = gradeSapObject('POPUP_TO_CONFIRM');
    expect(g.grade).toBe('B');
    expect(expectedAtcMessage(g).text).toBe('ATC expected: classic API (CLSSIC) · priority 3 (information)');
  });

  test('REUSE_ALV_GRID_DISPLAY, listed in neither file: level C, ATC INTRNL at priority 2', () => {
    const g = gradeSapObject('REUSE_ALV_GRID_DISPLAY');
    expect(g.grade).toBe('C');
    expect(expectedAtcMessage(g).text).toBe('ATC expected: internal API (INTRNL) · priority 2 (warning)');
  });

  test('RFC_READ_TABLE, noAPI: level D, priority 1 — no code, the dashboard names none for noAPI', () => {
    const g = gradeSapObject('RFC_READ_TABLE');
    expect(g.grade).toBe('D');
    expect(expectedAtcMessage(g).text).toBe('ATC expected: noAPI · priority 1 (error)');
  });
});

test.describe('deprecated objects: information by Note 3638292; the grade keeps its classification from engine 3.5.8', () => {
  test('CL_AUNIT_ASSERT (deprecated, successor) and CL_APJ_SCP_TOOLS (no successor): priority 3; grades C and D before 3.5.8, A from it', () => {
    const before = { engineVersion: '3.5.5' };
    const withSuccessor = gradeSapObject('CL_AUNIT_ASSERT', undefined, before);
    const without = gradeSapObject('CL_APJ_SCP_TOOLS', undefined, before);
    expect([withSuccessor.cloudView, without.cloudView]).toEqual(['deprecated', 'deprecated']);
    expect([withSuccessor.grade, without.grade]).toEqual(['C', 'D']);
    for (const g of [withSuccessor, without]) expect(expectedAtcMessage(g).text).toBe('ATC expected: deprecated API · priority 3 (information)');
    // Owner decision 13.12.2026 (decision 3 of docs/design/abcd-vs-atc.md §6, "follow SAP", FAQ QG3): A from 3.5.8,
    // and the ATC line stays the same.
    const from = { engineVersion: '3.5.8' };
    for (const name of ['CL_AUNIT_ASSERT', 'CL_APJ_SCP_TOOLS']) {
      const g = gradeSapObject(name, undefined, from);
      expect(g.grade).toBe('A');
      expect(expectedAtcMessage(g).text).toBe('ATC expected: deprecated API · priority 3 (information)');
    }
  });

  test('deprecated and classic API at once: the classification answers first, as before', () => {
    const g = gradeFromSapStates({ releaseState: 'deprecated', classificationState: 'classicAPI', isSapObject: true });
    expect(expectedAtcMessage(g).text).toBe('ATC expected: classic API (CLSSIC) · priority 3 (information)');
  });
});
