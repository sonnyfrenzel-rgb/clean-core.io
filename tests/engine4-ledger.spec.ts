import { test, expect } from '@playwright/test';
import { readSource } from '../lib/engine4/index';
import { references } from '../lib/engine4/references';
import { allKinds, kindInfo } from '../lib/engine4/statement-kinds';
import { EFFECT_CLASSES, effectOf, ENGINE4_CONSUMERS, ledger, referencesByStatement, type Consumer } from '../lib/engine4/ledger';
import { runLedgerShadow } from '../scripts/engine4/shadow-ledger';
import { engine4Claims, l6Claims } from '../lib/engine4/claims';
import { shadowCorpus } from '../scripts/engine4/shadow';

/**
 * Engine 4.0: the statement ledger by effect class (`lib/engine4/ledger.ts`; engine review of 22.11.2026, §3 L1;
 * ER-05). Inert (ADR-125). Every kind has an effect class in the kind table; a statement is accounted for when a
 * consumer claims its class or the class has no effect of its own; complete = nothing unclaimed, no Unknown, no
 * fallback. Server-free.
 */
const read = (src: string) => {
  const r = readSource(src);
  const table = references(r.statements, r.tree);
  return { ...r, table };
};
const ALL_BUT_UNKNOWN: Consumer = { id: 'everything', claims: EFFECT_CLASSES.filter((k) => k !== 'unknown') };

test('every statement kind the classifier can produce has an effect class', () => {
  for (const kind of allKinds()) expect(EFFECT_CLASSES, kind).toContain(kindInfo(kind).effect);
});

test('the effect is refined per statement: internal table or database, a name that stays open', () => {
  const src = [
    'REPORT z.', 'DATA lt TYPE STANDARD TABLE OF mara.', 'DATA ls TYPE mara.', 'DATA lv TYPE funcname.',
    'MODIFY lt FROM ls INDEX 1.', 'MODIFY mara FROM ls.', 'DELETE lt WHERE matnr = 1.', 'DELETE FROM mara WHERE matnr = 1.',
    "CALL FUNCTION 'Z_X'.", 'CALL FUNCTION lv.', 'COMMIT WORK.', "AUTHORITY-CHECK OBJECT 'M_MATE_STA' ID 'ACTVT' FIELD '03'.",
    'DEFINE m.', '  WRITE &1.', 'END-OF-DEFINITION.',
  ].join('\n');
  const { statements, table } = read(src);
  const refs = referencesByStatement(table);
  expect(statements.map((s) => effectOf(s, refs))).toEqual([
    'structure', 'declaration', 'declaration', 'declaration', 'compute', 'dbWrite', 'compute', 'dbWrite',
    'callOut', 'dynamic', 'transaction', 'authorization', 'structure', 'structure', 'structure',
  ]);
});

test('without a reference table a write statement is unknown, never a guessed database write (QA 1fa0b4ed2e9e)', () => {
  const { statements } = read(['REPORT z.', 'DATA lt TYPE STANDARD TABLE OF mara.', 'INSERT INITIAL LINE INTO TABLE lt.', 'DELETE lt INDEX 1.'].join('\n'));
  expect(statements.map((s) => effectOf(s))).toEqual(['structure', 'declaration', 'unknown', 'unknown']);
  const l = ledger(statements, [ALL_BUT_UNKNOWN]);
  expect([l.complete, l.byClass.dbWrite.total, l.byClass.unknown.unclaimed]).toEqual([false, 0, 2]);
});

test('complete means: every effect class claimed, no Unknown statement, no fallback', () => {
  const src = ['REPORT z.', 'DATA lv TYPE i.', 'lv = 1.', 'IF lv = 1.', '  WRITE lv.', 'ENDIF.'].join('\n');
  const { statements, table } = read(src);
  expect(ledger(statements, [ALL_BUT_UNKNOWN], { references: table }).complete).toBe(true);
  const partial = ledger(statements, [{ id: 'flow', claims: ['control', 'compute'] }], { references: table });
  expect(partial.complete).toBe(false);
  expect(partial.unclaimedKinds).toEqual([{ kind: 'Write', effect: 'ui', count: 1, firstRow: 5 }]);
  expect(ledger(statements, [ALL_BUT_UNKNOWN], { references: table, fallback: 'template-across-lines' }).complete).toBe(false);
  const unknown = read('REPORT z.\nFROBNICATE lv.');
  const l = ledger(unknown.statements, [ALL_BUT_UNKNOWN, { id: 'cheat', claims: ['unknown'] }], { references: unknown.table });
  expect([l.complete, l.unknown, l.byClass.unknown.unclaimed]).toEqual([false, 1, 1]);
});

test('engine 4 claims only what L4 reads today, so its ledger is honest about the rest', () => {
  expect(ENGINE4_CONSUMERS.flatMap((c) => c.claims).sort()).toEqual(['authorization', 'dbRead', 'dbWrite']);
});

test('shadow against today\'s engine: silent statements counted, the kinds today never judges pinned', () => {
  test.setTimeout(600_000);
  const r = runLedgerShadow(shadowCorpus());
  expect(r.files).toBeGreaterThanOrEqual(390);
  expect(r.failures).toEqual([]);
  // 22.11.2026: of 190 files today calls complete, 154 hold statements of an effect class no reading judged.
  expect(r.completeToday).toBeGreaterThanOrEqual(150);
  expect(r.silentGapFiles).toBeGreaterThanOrEqual(100);
  expect(r.byClass.dbWrite.silent).toBe(0);
  expect(r.byClass.authorization.silent).toBe(0);
  const never = Object.entries(r.byKind).filter(([, v]) => v.judged === 0 && !['declaration', 'structure'].includes(v.effect)).map(([k]) => k).sort();
  // A kind leaves this list when a reading of today's engine starts judging it; a new kind entering it fails here.
  expect(never.filter((k) => !NEVER_JUDGED_2211.includes(k))).toEqual([]);
  // Phase 2 (22.11.2026): the readings of symbols, calls, effects and flow claim their statements. Unclaimed
  // statements fall from 9,255 to 7,566 and complete files rise from 29 to 39; no LUW statement stays unclaimed.
  expect(r.engine4Unclaimed).toBe(9255);
  expect(r.engine4AfterUnclaimed).toBeLessThanOrEqual(7566);
  expect(r.engine4AfterComplete).toBeGreaterThanOrEqual(39);
  expect(r.unclaimedByClass.transaction.after).toBe(0);
  // L6 (23.11.2026): the process passes claim the statements they draw. Unclaimed 7,566 -> 3,937, complete 39 -> 56;
  // control 2,754 -> 105, ui 967 -> 129. Computation stays unclaimed (3,296 -> 3,258): no pass draws it.
  // Owner 25.11.2026: a decision of flag assignments no later decision reads is not drawn, so it claims nothing:
  // 3,937 -> 3,974, control 105 -> 181 (the IF/ELSE/ENDIF of those decisions).
  expect(r.engine4L6Unclaimed).toBeLessThanOrEqual(3974);
  expect(r.engine4L6Complete).toBeGreaterThanOrEqual(56);
  expect(r.unclaimedByClass.control.l6).toBeLessThanOrEqual(181);
  expect(r.unclaimedByClass.compute.l6).toBeGreaterThanOrEqual(3200);
});

test('a consumer with statements claims only those statements of its classes', () => {
  const { statements, table } = read(['REPORT z.', "CALL FUNCTION 'Z_A'.", "CALL FUNCTION 'Z_B'."].join('\n'));
  const l = ledger(statements, [{ id: 'one', claims: ['callOut'], statements: new Set([1]) }], { references: table });
  expect(l.entries.map((e) => e.state)).toEqual(['neutral', 'claimed', 'unclaimed']);
});

test('the phase-2 readings claim what they read and leave the rest unclaimed', () => {
  const { statements, tree, table } = read([
    'REPORT z.', 'START-OF-SELECTION.', '  PERFORM known.', '  PERFORM elsewhere.', '  CALL SCREEN 100.', '  COMMIT WORK.',
    "  IF sy-subrc = 0. WRITE 'x'. ENDIF.", 'FORM known.', 'ENDFORM.', 'MODULE status_0100 OUTPUT.', "  SET PF-STATUS 'S'.", 'ENDMODULE.',
  ].join('\n'));
  const l = ledger(statements, engine4Claims(statements, tree).consumers, { references: table });
  const at = (row: number) => l.entries.find((e) => e.row === row)!;
  expect(at(3)).toMatchObject({ state: 'claimed', by: ['L5 calls'] });
  expect(at(4).state).toBe('unclaimed'); // a FORM this source does not define: unresolved
  expect(at(5)).toMatchObject({ state: 'claimed', by: ['L5 flow'] });
  expect(at(6)).toMatchObject({ state: 'claimed', by: ['L5 effects'] });
  expect(at(7).state).toBe('unclaimed'); // control flow is L6's
  expect(at(11)).toMatchObject({ state: 'claimed', by: ['L5 flow'] });
});

test('the L6 passes claim what they draw, and only that', () => {
  const { statements, tree, table } = read([
    'REPORT z.', 'PARAMETERS p_test AS CHECKBOX.', 'DATA gt TYPE STANDARD TABLE OF i.', 'DATA lv TYPE i.', 'DATA lt TYPE STANDARD TABLE OF i.',
    'START-OF-SELECTION.', '  PERFORM run.',
    'FORM run.', '  CHECK p_test = abap_true.', '  LOOP AT gt INTO lv.', '    IF lv = 1.', '      EXIT.', '    ENDIF.', '    IF lv = 2.', '      CONTINUE.', '    ENDIF.',
    "    WRITE: / lv, 'x'.", '  ENDLOOP.', '  IF lv = 3.', "    MESSAGE 'bad' TYPE 'E'.", '  ELSE.', "    WRITE 'ok'.", '  ENDIF.',
    '  IF lv = 4.', '  ENDIF.', '  APPEND lv TO lt.', "  MESSAGE 'x' TYPE 'S' INTO DATA(lv_msg).", '  PERFORM elsewhere.',
    '  TRY.', "      CALL FUNCTION 'Z_REMOTE'.", '    CATCH cx_root.', "      WRITE 'failed'.", '  ENDTRY.', 'ENDFORM.',
  ].join('\n'));
  const l = ledger(statements, [...engine4Claims(statements, tree).consumers, l6Claims(statements, tree)], { references: table });
  const at = (row: number) => l.entries.filter((e) => e.row === row);
  const l6 = (row: number) => at(row).every((e) => e.by.includes('L6 process'));
  // Drawn: the run switch (a condition on the flow), the loop, both decisions inside it, EXIT and CONTINUE (edges),
  // both parts of the chained WRITE, the error message, the ELSE arm, the CATCH a flow enters and its TRY.
  for (const row of [9, 10, 11, 12, 14, 15, 17, 19, 20, 21, 22, 29, 31, 32]) expect(l6(row), `row ${row}`).toBe(true);
  expect(at(17)).toHaveLength(2);
  // Not drawn: a decision over nothing, an internal-table change, a message into a field, a FORM no source defines.
  for (const row of [24, 26, 27, 28]) expect(at(row)[0].state, `row ${row}`).toBe('unclaimed');
});

const NEVER_JUDGED_2211 = [
  'Add', 'Assign', 'CallTransformation', 'CatchSystemExceptions', 'CloseCursor', 'Collect', 'Condense', 'Describe', 'EndExec', 'Fetch',
  'GetCursor', 'GetTime', 'Hide', 'MoveCorresponding', 'Parameters', 'ReadEntities', 'Refresh', 'Reject', 'Retry', 'RollbackWork',
  'SelectOptions', 'SelectionScreen', 'SetParameter', 'SetPfStatus', 'SetTitlebar', 'Sort', 'Split', 'Sum', 'Translate', 'Unknown', 'Wait',
];
