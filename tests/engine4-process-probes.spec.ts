import { test, expect } from '@playwright/test';
import { readSource } from '../lib/engine4/index';
import { processSkeleton, type L6Skeleton } from '../lib/engine4/process';

/**
 * Engine 4.0, L6 (d): one probe per pass rule of the first pass set (`lib/engine4/process.ts`, passes 1–5), each written
 * from the ABAP semantics the rule implements (docs/design/engine4.md, "L6 (d)"), none taken from the benchmark. The
 * probes of passes 6–10 and the facets are in `engine4-process.spec.ts` and `engine4-process-facets.spec.ts`. Inert.
 * Server-free.
 */
const sk = (src: string) => {
  const r = readSource(src);
  return processSkeleton(r.statements, r.tree);
};
const kinds = (s: L6Skeleton, row: number) => s.nodes.filter((n) => n.anchor?.lineStart === row).map((n) => n.kind);
const ids = (s: L6Skeleton, row: number) => s.nodes.filter((n) => n.anchor?.lineStart === row).map((n) => n.id);
const edges = (s: L6Skeleton, from: number, to: number) => s.edges.filter((e) => ids(s, from).includes(e.from) && ids(s, to).includes(e.to));

test.describe('pass 1, entries', () => {
  test('reporting events run in ABAP\'s order, not the order they are written, and hand over in that order', () => {
    const s = sk(`REPORT z.
START-OF-SELECTION.
  WRITE / 'run'.
INITIALIZATION.
  WRITE / 'init'.
END-OF-SELECTION.
  WRITE / 'done'.`);
    expect(s.entries.map((k) => s.regions.find((r) => r.key === k)!.label)).toEqual(['INITIALIZATION', 'START-OF-SELECTION', 'END-OF-SELECTION']);
    expect(edges(s, 5, 2).map((e) => e.reason)).toEqual(['runtime-order']);
    expect(edges(s, 3, 6).map((e) => e.reason)).toEqual(['runtime-order']);
  });

  test('statements at program level are the implicit START-OF-SELECTION', () => {
    const s = sk(`REPORT z.
DATA lv TYPE i.
SELECT SINGLE * FROM t001 INTO @DATA(ls).
WRITE / ls-bukrs.`);
    expect(s.regions.filter((r) => r.kind === 'entry').map((r) => r.label)).toEqual(['START-OF-SELECTION']);
    expect(kinds(s, 3)).toEqual(['start', 'read']);
  });

  test('an uncalled public method is an entry (something outside can call it); an uncalled private method is not', () => {
    const s = sk(`CLASS zcl_x DEFINITION PUBLIC.
  PUBLIC SECTION.
    METHODS run.
  PRIVATE SECTION.
    METHODS unused.
ENDCLASS.
CLASS zcl_x IMPLEMENTATION.
  METHOD run.
    SELECT * FROM vbak INTO TABLE @DATA(lt).
  ENDMETHOD.
  METHOD unused.
    SELECT * FROM vbap INTO TABLE @DATA(lt).
  ENDMETHOD.
ENDCLASS.`);
    expect(s.regions.filter((r) => r.kind === 'entry').map((r) => r.routine)).toEqual(['METHOD ZCL_X=>RUN']);
  });

  test('a user exit FORM is SAP\'s entry into the customer code', () => {
    const s = sk(`FORM userexit_save_document.
  UPDATE zorders SET status = 'S' WHERE vbeln = '1'.
ENDFORM.`);
    expect(s.regions.map((r) => `${r.kind}:${r.routine}`)).toEqual(['entry:FORM USEREXIT_SAVE_DOCUMENT']);
    expect(kinds(s, 2)).toEqual(['write']);
  });
});

test.describe('pass 2, regions', () => {
  test('a call through an interface reference flows into every implementation of the source', () => {
    const s = sk(`INTERFACE lif_step.
  METHODS run.
ENDINTERFACE.
CLASS lcl_a DEFINITION.
  PUBLIC SECTION.
    INTERFACES lif_step.
ENDCLASS.
CLASS lcl_a IMPLEMENTATION.
  METHOD lif_step~run.
    UPDATE ztab_a SET f = 'A' WHERE k = '1'.
  ENDMETHOD.
ENDCLASS.
CLASS lcl_b DEFINITION.
  PUBLIC SECTION.
    INTERFACES lif_step.
ENDCLASS.
CLASS lcl_b IMPLEMENTATION.
  METHOD lif_step~run.
    UPDATE ztab_b SET f = 'B' WHERE k = '1'.
  ENDMETHOD.
ENDCLASS.
START-OF-SELECTION.
  DATA lo TYPE REF TO lif_step.
  lo->run( ).`);
    // Which implementation runs is decided at run time: the call stays a sub-process (no collapse into one of them),
    // flows into both, and both return.
    const call = s.nodes.find((n) => n.anchor?.lineStart === 24 && n.kind === 'sub-process')!;
    expect(call.detail?.dispatch).toBe(2);
    const into = s.edges.filter((e) => e.from === call.id).map((e) => s.nodes.find((n) => n.id === e.to)?.region);
    expect(new Set(into)).toEqual(new Set(['sub:METHOD LCL_A=>LIF_STEP~RUN', 'sub:METHOD LCL_B=>LIF_STEP~RUN', 'entry:EVENT START-OF-SELECTION@22@22']));
    expect(s.edges.filter((e) => e.reason === 'return').map((e) => s.nodes.find((n) => n.id === e.from)?.region).sort()).toEqual(['sub:METHOD LCL_A=>LIF_STEP~RUN', 'sub:METHOD LCL_B=>LIF_STEP~RUN']);
  });
});

test.describe('pass 3, the walk', () => {
  test('CASE: an arm per WHEN with its values, WHEN OTHERS the default; IF without ELSE has a default way past', () => {
    const s = sk(`REPORT z.
PARAMETERS p_mode TYPE c.
START-OF-SELECTION.
  CASE p_mode.
    WHEN 'A'.
      UPDATE ztab SET f = 'A' WHERE k = '1'.
    WHEN OTHERS.
      UPDATE ztab SET f = 'O' WHERE k = '1'.
  ENDCASE.
  IF p_mode = 'X'.
    UPDATE ztab SET f = 'X' WHERE k = '1'.
  ENDIF.`);
    expect(edges(s, 4, 6).map((e) => `${e.kind}:${e.condition}`)).toEqual(["conditional:'A'"]);
    expect(edges(s, 4, 8).map((e) => e.kind)).toEqual(['default']);
    expect(edges(s, 10, 12).map((e) => e.kind)).toEqual(['default']);
  });

  test('a decision or loop over nothing that runs is not drawn', () => {
    const s = sk(`REPORT z.
START-OF-SELECTION.
  IF 1 = 2.
  ENDIF.
  DO 3 TIMES.
  ENDDO.
  WRITE / 'x'.`);
    expect(kinds(s, 3)).toEqual([]);
    expect(kinds(s, 5)).toEqual([]);
  });

  test('CHECK leaves the FORM where it stands outside a loop, and ends only the iteration inside one', () => {
    const s = sk(`REPORT z.
DATA gt TYPE STANDARD TABLE OF i.
DATA gv TYPE i.
START-OF-SELECTION.
  PERFORM work.
FORM work.
  CHECK gv > 0.
  LOOP AT gt INTO DATA(lv).
    CHECK lv > 0.
    WRITE / lv.
  ENDLOOP.
ENDFORM.`);
    expect(s.edges.filter((e) => ids(s, 7).includes(e.from) && e.reason === 'check-leaves-form')).toHaveLength(1);
    expect(s.edges.filter((e) => ids(s, 9).includes(e.from) && ids(s, 8).includes(e.to)).map((e) => e.reason)).toEqual(['check-leaves-loop']);
  });

  test('EXIT leaves the loop, not the routine; SUBMIT without AND RETURN ends the path, with AND RETURN it goes on', () => {
    const s = sk(`REPORT z.
START-OF-SELECTION.
  DO.
    IF sy-index > 3.
      EXIT.
    ENDIF.
    WRITE / sy-index.
  ENDDO.
  SUBMIT zother AND RETURN.
  SUBMIT zlast.
  WRITE / 'never'.`);
    expect(s.edges.filter((e) => ids(s, 4).includes(e.from) && ids(s, 9).includes(e.to)).map((e) => e.reason)).toEqual(['exit-loop']);
    expect(kinds(s, 9)).toEqual(['call-activity']);
    expect(edges(s, 9, 10)).toHaveLength(1);
    expect(s.edges.filter((e) => ids(s, 10).includes(e.from))).toEqual([]);
    expect(kinds(s, 11)).toEqual([]);
  });

  test('MESSAGE … INTO shows nothing; an error message is output and an error end; a chained WRITE is one list line', () => {
    const s = sk(`REPORT z.
START-OF-SELECTION.
  MESSAGE e001(zz) INTO DATA(lv_text).
  WRITE: / 'a', / 'b'.
  MESSAGE e002(zz).`);
    expect(kinds(s, 3)).toEqual([]);
    expect(kinds(s, 4)).toEqual(['output']);
    expect(kinds(s, 5)).toEqual(['output', 'end-error']);
  });

  test('a write is drawn only on a database table: DELETE of an internal table is no data store', () => {
    const s = sk(`REPORT z.
DATA gt TYPE STANDARD TABLE OF vbak.
START-OF-SELECTION.
  DELETE gt WHERE vbeln IS INITIAL.
  DELETE FROM zlog WHERE datum < sy-datum.`);
    expect(kinds(s, 4)).toEqual([]);
    expect(kinds(s, 5)).toEqual(['write', 'end']);
  });

  test('CALL TRANSACTION is a transaction, AUTHORITY-CHECK a task, CALL SCREEN a user task, LEAVE PROGRAM an end', () => {
    const s = sk(`REPORT z.
START-OF-SELECTION.
  AUTHORITY-CHECK OBJECT 'V_VBAK_VKO' ID 'ACTVT' FIELD '02'.
  CALL TRANSACTION 'VA02' AND SKIP FIRST SCREEN.
  CALL SCREEN 100.
  LEAVE PROGRAM.`);
    expect(kinds(s, 3)).toEqual(['task']);
    expect(kinds(s, 4)).toEqual(['transaction']);
    expect(kinds(s, 5)).toEqual(['user-task']);
    expect(kinds(s, 6)).toEqual(['end']);
  });
});

test.describe('pass 4, helper folding', () => {
  test('a routine that only computes into its own data folds; one that changes its CHANGING table is drawn', () => {
    const s = sk(`REPORT z.
DATA gt TYPE STANDARD TABLE OF i.
START-OF-SELECTION.
  PERFORM calc.
  PERFORM fill CHANGING gt.
FORM calc.
  DATA lv TYPE i.
  lv = 2 * 21.
ENDFORM.
FORM fill CHANGING ct TYPE STANDARD TABLE.
  APPEND 1 TO ct.
ENDFORM.`);
    expect(s.folded).toEqual(['FORM CALC']);
    expect(kinds(s, 5)).toContain('sub-process');
  });

  test('a routine that only calls a routine with an effect is drawn (visibility travels up the call graph)', () => {
    const s = sk(`REPORT z.
START-OF-SELECTION.
  PERFORM outer.
FORM outer.
  PERFORM inner.
ENDFORM.
FORM inner.
  COMMIT WORK.
ENDFORM.`);
    expect(s.folded).toEqual([]);
    expect(kinds(s, 3)).toContain('sub-process');
  });
});

test.describe('pass 5, exception boundaries', () => {
  test('a RAISE in a callee caught by the caller\'s CATCH: the call gets a boundary, the raise flows into the CATCH', () => {
    const s = sk(`CLASS lcl DEFINITION.
  PUBLIC SECTION.
    METHODS run.
    METHODS post RAISING zcx_fail.
ENDCLASS.
CLASS lcl IMPLEMENTATION.
  METHOD run.
    TRY.
        post( ).
      CATCH zcx_fail.
        MESSAGE e001(zz).
    ENDTRY.
  ENDMETHOD.
  METHOD post.
    UPDATE ztab SET f = 'x' WHERE k = '1'.
    RAISE EXCEPTION TYPE zcx_fail.
  ENDMETHOD.
ENDCLASS.`);
    expect(kinds(s, 9)).toEqual(['sub-process', 'error-boundary']);
    expect(edges(s, 9, 11).map((e) => e.kind)).toEqual(['boundary']);
    expect(edges(s, 16, 11).map((e) => e.kind)).toEqual(['boundary']);
  });

  test('a CATCH no raise of the source reaches hangs on the last call of the TRY body', () => {
    const s = sk(`REPORT z.
START-OF-SELECTION.
  TRY.
      CALL FUNCTION 'Z_A'.
      CALL FUNCTION 'Z_B'.
    CATCH cx_root.
      WRITE / 'failed'.
  ENDTRY.`);
    const boundary = s.nodes.find((n) => n.kind === 'error-boundary')!;
    expect(boundary.detail?.attachedTo).toBe(ids(s, 5)[0]);
    expect(edges(s, 5, 7).map((e) => e.kind)).toEqual(['boundary']);
  });
});
