import { test, expect } from '@playwright/test';
import { readSource } from '../lib/engine4/index';
import { effectSummary } from '../lib/engine4/effects';
import { runEffectShadow } from '../scripts/engine4/shadow-effects';
import { shadowCorpus } from '../scripts/engine4/shadow';

/**
 * Engine 4.0, L5 effects (`lib/engine4/effects.ts`): what every routine reads, writes, checks, commits, posts and
 * locks, directly and through its callees; the program's effects from its entries. Inert. Server-free.
 */
const summary = (src: string) => {
  const r = readSource(src);
  return effectSummary(r.statements, r.tree);
};

const PROGRAM = `REPORT z.
DATA gt_out TYPE STANDARD TABLE OF vbak.
DATA lv_tab TYPE tabname VALUE 'KNA1'.
DEFINE _lock.
  CALL FUNCTION 'ENQUEUE_EVVBAKE' EXPORTING vbeln = &1.
END-OF-DEFINITION.
CLASS lcl DEFINITION.
  PUBLIC SECTION.
    METHODS save.
ENDCLASS.
CLASS lcl IMPLEMENTATION.
  METHOD save.
    UPDATE vbak SET lifsk = 'X' WHERE vbeln = '1'.
    CALL FUNCTION 'Z_POST' IN UPDATE TASK.
    COMMIT WORK.
  ENDMETHOD.
ENDCLASS.
START-OF-SELECTION.
  AUTHORITY-CHECK OBJECT 'V_VBAK_VKO' ID 'ACTVT' FIELD '02'.
  PERFORM read_data.
  PERFORM process.
FORM read_data.
  SELECT * FROM vbak INTO TABLE gt_out.
  SELECT * FROM (lv_tab) INTO TABLE @DATA(lt_any).
ENDFORM.
FORM process.
  DATA lo TYPE REF TO lcl.
  _lock '1'.
  MODIFY gt_out FROM VALUE #( ).
  CREATE OBJECT lo.
  lo->save( ).
  CALL FUNCTION 'BAPI_SALESORDER_CHANGE'.
  CALL FUNCTION 'BAPI_TRANSACTION_ROLLBACK'.
  MODIFY ENTITY IN LOCAL MODE zi_order UPDATE FIELDS ( status ) WITH VALUE #( ).
ENDFORM.
FORM never_called.
  DELETE FROM ztab_dead.
ENDFORM.`;

test.describe('engine4 effects: per routine and per program', () => {
  const s = summary(PROGRAM);
  const kinds = (key: string) => s.routines.get(key)!.direct.map((e) => `${e.kind} ${e.object ?? '?'}`);

  test('direct effects: tables, a dynamic name through the value reading, authority, LUW, posting, lock, EML', () => {
    expect(kinds('FORM READ_DATA')).toEqual(['dbRead VBAK', 'dbRead KNA1']);
    expect(kinds('METHOD LCL=>SAVE')).toEqual(['dbWrite VBAK', 'updateTask Z_POST', 'posting Z_POST', 'commit ?']);
    // The macro body's lock stands on its call site; an internal table changed is no database write.
    expect(kinds('FORM PROCESS')).toEqual(['lock ENQUEUE_EVVBAKE', 'posting BAPI_SALESORDER_CHANGE', 'rollback BAPI_TRANSACTION_ROLLBACK', 'entityModify ZI_ORDER']);
    expect(s.routines.get('FORM PROCESS')!.direct[0].row).toBe(28);
  });

  test('reached effects travel along PERFORM and method calls, each with the callee it came through', () => {
    const p = s.routines.get('FORM PROCESS')!;
    expect(p.writes).toEqual(['VBAK']);
    expect(p.reached.find((e) => e.kind === 'commit')).toMatchObject({ via: 'METHOD LCL=>SAVE', routine: 'METHOD LCL=>SAVE' });
  });

  test('program effects come from the entries: a FORM nothing calls adds nothing', () => {
    expect(s.program.reads).toEqual(['KNA1', 'VBAK']);
    expect(s.program.writes).toEqual(['VBAK']);
    expect(s.program.authorityChecks).toEqual(['V_VBAK_VKO']);
    expect(s.program).toMatchObject({ commits: 1, rollbacks: 1, open: false });
  });

  test('a source without an entry of its own takes every routine as an entry', () => {
    const inc = summary(`FORM a.\n  DELETE FROM ztab.\nENDFORM.`);
    expect(inc.program.writes).toEqual(['ZTAB']);
  });

  test('a dynamic name with no single value stays open, with its candidates', () => {
    const d = summary(`REPORT z.\nPARAMETERS p TYPE c.\nDATA lv TYPE tabname.\nSTART-OF-SELECTION.\n  IF p = 'X'. lv = 'MARA'. ELSE. lv = 'MARC'. ENDIF.\n  DELETE FROM (lv).`);
    expect(d.program.open).toBe(true);
    expect(d.program.writes).toEqual(['MARA', 'MARC']);
  });
});

test('engine4 effects: shadow floors on the learn corpus', () => {
  const r = runEffectShadow(shadowCorpus());
  expect(r.files).toBe(394);
  expect(r.failures).toEqual([]);
  expect(r.tables.agree).toBe(602);
  expect(r.reachable.agree).toBe(166);
  expect(Object.keys(r.categories).filter((k) => k.includes('unexplained'))).toEqual([]);
});

test('QA 3.6.0 (845647dbca55): two open dynamic names on one statement both reach the callers', () => {
  const s = summary(`REPORT z.
DATA: lv_a TYPE tabname, lv_b TYPE tabname.
DEFINE two.
  DELETE FROM (lv_a).
  DELETE FROM (lv_b).
END-OF-DEFINITION.
START-OF-SELECTION.
  IF sy-uname = 1.
    lv_a = 'ZA1'. lv_b = 'ZB1'.
  ELSE.
    lv_a = 'ZA2'. lv_b = 'ZB2'.
  ENDIF.
  PERFORM work.
FORM work.
  two.
ENDFORM.`);
  expect(s.routines.get('FORM WORK')!.writes).toEqual(['ZA1', 'ZA2', 'ZB1', 'ZB2']);
  expect(s.routines.get('EVENT START-OF-SELECTION@7')!.writes).toEqual(['ZA1', 'ZA2', 'ZB1', 'ZB2']);
  expect(s.program.writes).toEqual(['ZA1', 'ZA2', 'ZB1', 'ZB2']);
});
