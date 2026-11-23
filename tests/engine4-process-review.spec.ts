import { test, expect } from '@playwright/test';
import { readSource } from '../lib/engine4/index';
import { processSkeleton, type L6Skeleton } from '../lib/engine4/process';
import { processFacets } from '../lib/engine4/process-facets';
import { references } from '../lib/engine4/references';

/**
 * Engine 4.0, L6: regression probes for the findings of the external review (docs/design/engine4-external-review.md,
 * 23.11.2026). Each probe is the reviewer's failing snippet (or a smaller one written from the same ABAP semantics),
 * none taken from the benchmark. Inert. Server-free.
 */
const read = (src: string) => {
  const r = readSource(src);
  const sk = processSkeleton(r.statements, r.tree);
  return { sk, f: processFacets(r.statements, r.tree, sk), r };
};
const at = (s: L6Skeleton, row: number) => s.nodes.filter((n) => n.anchor?.lineStart === row);
const kinds = (s: L6Skeleton, row: number) => at(s, row).map((n) => n.kind);
const ids = (s: L6Skeleton, row: number) => at(s, row).map((n) => n.id);
const edges = (s: L6Skeleton, from: number, to: number) => s.edges.filter((e) => ids(s, from).includes(e.from) && ids(s, to).includes(e.to));
const outOf = (s: L6Skeleton, row: number) => s.edges.filter((e) => ids(s, row).includes(e.from));

test('F01: a call whose routine never returns (LEAVE PROGRAM) has no way on behind it', () => {
  const { sk } = read(`REPORT zrev.
START-OF-SELECTION.
  PERFORM quit.
  WRITE / 'Completed'.
FORM quit.
  LEAVE PROGRAM.
ENDFORM.`);
  expect(kinds(sk, 4)).toEqual([]);
  // The caller's plane ends behind the call (no implicit end in BPMN).
  expect(kinds(sk, 3)).toEqual(['sub-process', 'end']);
  expect(sk.notes.map((n) => `${n.reason}@${n.row}`)).toContain('unreachable-after-abort@4');
});

test('F02: CALL FUNCTION … IN UPDATE TASK registers the module; its body is a process of its own, not run in place', () => {
  const { sk, f } = read(`FUNCTION-POOL zrev.
FUNCTION zrev_queue.
  CALL FUNCTION 'ZREV_UPDATE' IN UPDATE TASK.
  ROLLBACK WORK.
ENDFUNCTION.
FUNCTION zrev_update.
  SELECT SINGLE mandt FROM t000 INTO @DATA(client).
ENDFUNCTION.`);
  expect(at(sk, 3).map((n) => [n.kind, n.detail?.deferred])).toEqual([['service-task', 'update-task']]);
  expect(edges(sk, 3, 6)).toEqual([]);
  expect(sk.regions.find((r) => r.routine === 'FUNCTION ZREV_UPDATE')?.kind).toBe('entry');
  expect(f.luw.registrations.map((r) => r.outcomes.map((o) => o.state))).toEqual([['discarded']]);
});

test('F03: a return into another call site\'s continuation does not lend its rollback to a registration', () => {
  const { f } = read(`REPORT zrev.
PARAMETERS p_queue AS CHECKBOX.
START-OF-SELECTION.
  IF p_queue = abap_true.
    CALL FUNCTION 'ZREV_UPDATE' IN UPDATE TASK.
    PERFORM inspect_client.
    COMMIT WORK.
  ELSE.
    PERFORM inspect_client.
    ROLLBACK WORK.
  ENDIF.
  WRITE / 'Done'.
FORM inspect_client.
  SELECT SINGLE mandt FROM t000 INTO @DATA(client).
ENDFORM.`);
  expect(f.luw.registrations.map((r) => r.outcomes.map((o) => `${o.state}@${o.row}`))).toEqual([['dispatched@7']]);
});

test('F04: the checks of the selection screen run between INITIALIZATION and START-OF-SELECTION, field checks first; OUTPUT and value help do not', () => {
  const { sk } = read(`REPORT zrev.
PARAMETERS p_id TYPE i.
INITIALIZATION.
  p_id = 1.
AT SELECTION-SCREEN ON p_id.
  IF p_id < 1.
    MESSAGE 'Enter a positive ID' TYPE 'E'.
  ENDIF.
AT SELECTION-SCREEN.
  IF p_id > 100.
    MESSAGE 'ID too large' TYPE 'E'.
  ENDIF.
AT SELECTION-SCREEN ON VALUE-REQUEST FOR p_id.
  WRITE / 'help'.
START-OF-SELECTION.
  WRITE / p_id.`);
  expect(edges(sk, 4, 5).map((e) => e.reason)).toEqual(['runtime-order']);
  expect(edges(sk, 8, 9).map((e) => e.reason)).toEqual(['runtime-order']);
  expect(edges(sk, 12, 15).map((e) => e.reason)).toEqual(['runtime-order']);
  expect(sk.edges.filter((e) => ids(sk, 13).includes(e.to) && e.reason === 'runtime-order')).toEqual([]);
});

test('F06: a routine called in an IF condition runs before the decision', () => {
  const { sk } = read(`REPORT zrev.
CLASS lcl_gate DEFINITION.
  PUBLIC SECTION. CLASS-METHODS allowed RETURNING VALUE(ok) TYPE abap_bool.
ENDCLASS.
CLASS lcl_gate IMPLEMENTATION.
  METHOD allowed.
    SELECT SINGLE mandt FROM t000 INTO @DATA(client).
    ok = xsdbool( sy-subrc = 0 ).
  ENDMETHOD.
ENDCLASS.
START-OF-SELECTION.
  IF lcl_gate=>allowed( ) = abap_true.
    WRITE / 'Allowed'.
  ENDIF.`);
  const row = at(sk, 12);
  expect(row.map((n) => n.kind)).toEqual(['read', 'gateway']);
  expect(row[0].expandsTo).toBe('sub:METHOD LCL_GATE=>ALLOWED');
  expect(sk.edges.some((e) => e.to === row[1].id && e.reason === 'return')).toBe(true);
});

test('F07: RAISE EVENT runs the handlers of the source, and the raiser goes on after them', () => {
  const { sk } = read(`REPORT zrev.
CLASS lcl_bus DEFINITION.
  PUBLIC SECTION.
    CLASS-EVENTS ready.
    CLASS-METHODS fire.
    CLASS-METHODS on_ready FOR EVENT ready OF lcl_bus.
ENDCLASS.
CLASS lcl_bus IMPLEMENTATION.
  METHOD fire.
    RAISE EVENT ready.
  ENDMETHOD.
  METHOD on_ready.
    WRITE / 'Handled'.
  ENDMETHOD.
ENDCLASS.
START-OF-SELECTION.
  SET HANDLER lcl_bus=>on_ready.
  lcl_bus=>fire( ).
  WRITE / 'After'.`);
  const raise = at(sk, 10);
  expect(raise.map((n) => n.expandsTo)).toEqual(['sub:METHOD LCL_BUS=>ON_READY']);
  expect(edges(sk, 10, 12).length).toBe(1);
  expect(edges(sk, 14, 11).map((e) => e.reason)).toEqual(['return']);
});

test('F08: PERFORM … ON COMMIT registers the FORM; it does not run in place', () => {
  const { sk } = read(`REPORT zrev.
START-OF-SELECTION.
  PERFORM on_save ON COMMIT.
  ROLLBACK WORK.
  WRITE / 'Cancelled'.
FORM on_save.
  SELECT SINGLE mandt FROM t000 INTO @DATA(client).
ENDFORM.`);
  expect(at(sk, 3).map((n) => [n.kind, n.detail?.deferred])).toEqual([['service-task', 'on-commit']]);
  expect(edges(sk, 3, 6)).toEqual([]);
  expect(edges(sk, 3, 5).length).toBe(1);
});

test('F09: UPDATE, INSERT INTO and DELETE FROM name a database table even when a data object of that name exists', () => {
  const src = `REPORT zrev.
DATA mara TYPE mara.
START-OF-SELECTION.
  DELETE FROM mara WHERE matnr = '3'.
  UPDATE mara SET mtart = 'X' WHERE matnr = '4'.
  INSERT INTO mara VALUES mara.
FORM scratch.
  DATA scarr TYPE i.
  DELETE FROM scarr WHERE carrid = 'ZZZ'.
ENDFORM.`;
  const r = readSource(src);
  const w = references(r.statements, r.tree).references.filter((x) => x.kind === 'table' && x.use === 'write').map((x) => `${x.name}@${x.row}`);
  expect(w).toEqual(['MARA@4', 'MARA@5', 'MARA@6', 'SCARR@9']);
  expect(kinds(read(src).sk, 4)).toEqual(['write']);
});

test('F10: a run switch keeps its condition on the arrow and gets the default flow past the routine', () => {
  const { sk } = read(`REPORT zrev.
PARAMETERS p_save AS CHECKBOX.
START-OF-SELECTION.
  WRITE / 'Prepared'.
  PERFORM save_log.
  WRITE / 'Summary'.
FORM save_log.
  CHECK p_save = abap_true.
  WRITE / 'Saved'.
ENDFORM.`);
  expect(edges(sk, 4, 5).map((e) => `${e.kind}:${e.condition}`)).toEqual(['conditional:p_save = abap_true']);
  expect(edges(sk, 4, 6).map((e) => `${e.kind}:${e.reason}`)).toEqual(['default:guard-skip']);
});

test('F12: PERFORM (f) IN PROGRAM (p) calls the other program, not a FORM of that name here', () => {
  const { sk } = read(`REPORT zrev.
CONSTANTS subr TYPE c LENGTH 10 VALUE 'POST'.
CONSTANTS prog TYPE syrepid VALUE 'ZREV_OTHER'.
START-OF-SELECTION.
  PERFORM (subr) IN PROGRAM (prog) IF FOUND.
  WRITE / 'After'.
FORM post.
  WRITE / 'Local posting'.
ENDFORM.`);
  expect(kinds(sk, 5)).toEqual(['call-opaque']);
  expect(at(sk, 5)[0].expandsTo).toBeUndefined();
});

test('F13: a classic RAISE returns to the caller, which goes on with sy-subrc', () => {
  const { sk } = read(`REPORT zrev.
CLASS lcl_step DEFINITION.
  PUBLIC SECTION. CLASS-METHODS run EXCEPTIONS refused.
ENDCLASS.
CLASS lcl_step IMPLEMENTATION.
  METHOD run.
    RAISE refused.
  ENDMETHOD.
ENDCLASS.
START-OF-SELECTION.
  CALL METHOD lcl_step=>run EXCEPTIONS refused = 7.
  IF sy-subrc = 7.
    WRITE / 'Refused'.
  ENDIF.`);
  expect(kinds(sk, 7)).toEqual(['end-error']);
  expect(edges(sk, 7, 12).map((e) => e.reason)).toEqual(['return']);
});

test('F15: a CATCH no raise of the source reaches never hangs a boundary event on a gateway', () => {
  const { sk } = read(`REPORT zrev.
START-OF-SELECTION.
  TRY.
      IF sy-batch IS INITIAL.
        WRITE / 'Dialog'.
      ENDIF.
    CATCH cx_sy_zerodivide.
      WRITE / 'Division failed'.
  ENDTRY.`);
  const hosts = sk.nodes.filter((n) => n.kind === 'error-boundary').map((n) => sk.nodes.find((x) => x.id === n.detail?.attachedTo)?.kind);
  expect(hosts.filter((k) => k === 'gateway' || k === 'loop')).toEqual([]);
  expect(kinds(sk, 8)).toEqual(['output']);
});

test('F17: a bare DO has no way past it but EXIT; DO n TIMES and WHILE do', () => {
  const bare = read(`REPORT zrev.
START-OF-SELECTION.
  DO.
    RETURN.
  ENDDO.
  WRITE / 'Never'.`).sk;
  expect(kinds(bare, 6)).toEqual([]);
  const counted = read(`REPORT zrev.
START-OF-SELECTION.
  DO 3 TIMES.
    WRITE / 'x'.
  ENDDO.
  WRITE / 'After'.`).sk;
  expect(edges(counted, 3, 6).map((e) => e.kind)).toEqual(['default']);
});

test('F18: CASE has one arm per WHEN and no arm for the selector', () => {
  const { sk } = read(`REPORT zrev.
PARAMETERS p_kind TYPE c.
START-OF-SELECTION.
  CASE p_kind.
    WHEN 'A'. WRITE / 'A'.
    WHEN OTHERS. WRITE / 'Other'.
  ENDCASE.
  WRITE / 'Done'.`);
  expect(outOf(sk, 4).map((e) => e.kind).sort()).toEqual(['conditional', 'default']);
});

test('F19: a message type read from a variable does not end the path; a literal E does', () => {
  const dynamic = read(`REPORT zrev.
DATA err_type TYPE symsgty VALUE 'S'.
START-OF-SELECTION.
  MESSAGE 'Ready' TYPE err_type.
  WRITE / 'Still running'.`).sk;
  expect(kinds(dynamic, 4)).toEqual(['output']);
  expect(kinds(dynamic, 5)).toEqual(['output', 'end']);
  const literal = read(`REPORT zrev.
START-OF-SELECTION.
  MESSAGE 'Stop' TYPE 'E'.`).sk;
  expect(kinds(literal, 3)).toEqual(['output', 'end-error']);
});

test('F22: a routine that decides and replaces its caller\'s table at once is a step, not a rule (decision (iii))', () => {
  const { sk } = read(`REPORT zrev.
TYPES: BEGIN OF ty_item, status TYPE c, END OF ty_item.
TYPES tt_codes TYPE STANDARD TABLE OF i WITH EMPTY KEY.
DATA item TYPE ty_item.
DATA codes TYPE tt_codes.
START-OF-SELECTION.
  PERFORM rate USING item CHANGING codes.
  WRITE / lines( codes ).
FORM rate USING row TYPE ty_item CHANGING result TYPE tt_codes.
  IF row-status = 'B'.
    result = VALUE #( ( 1 ) ).
  ENDIF.
ENDFORM.`);
  expect(kinds(sk, 7)).toEqual(['sub-process']);
});

test('F23: a recursive call is drawn and points to the routine being read', () => {
  const { sk } = read(`REPORT zrev.
START-OF-SELECTION.
  PERFORM visit USING 2.
FORM visit USING n TYPE i.
  WRITE / n.
  IF n > 1.
    DATA remaining TYPE i.
    remaining = n - 1.
    PERFORM visit USING remaining.
  ENDIF.
ENDFORM.`);
  const inner = at(sk, 9);
  expect(inner.length).toBe(1);
  expect(inner[0].expandsTo).toBe('sub:FORM VISIT');
  expect(inner[0].detail?.recursive).toBe(true);
});

test('F24: LEAVE TO LIST-PROCESSING does not end the module; the list it builds is drawn', () => {
  const { sk } = read(`PROGRAM sapmzrev.
MODULE show_list OUTPUT.
  LEAVE TO LIST-PROCESSING AND RETURN TO SCREEN 0.
  WRITE / 'Order summary'.
  SUPPRESS DIALOG.
ENDMODULE.`);
  expect(kinds(sk, 4)).toEqual(['output']);
  expect(sk.notes.filter((n) => n.reason === 'unreachable-after-abort')).toEqual([]);
});

test('F25: STOP hands over to END-OF-SELECTION', () => {
  const { sk } = read(`REPORT zrev.
START-OF-SELECTION.
  WRITE / 'Starting'.
  STOP.
END-OF-SELECTION.
  WRITE / 'Final totals'.`);
  expect(edges(sk, 4, 5).map((e) => e.reason)).toEqual(['stop']);
});

test('F26: CREATE OBJECT of a class named at run time is drawn, and its CATCH hangs on it', () => {
  const { sk } = read(`REPORT zrev.
PARAMETERS p_class TYPE seoclsname.
DATA obj TYPE REF TO object.
START-OF-SELECTION.
  TRY.
      CREATE OBJECT obj TYPE (p_class).
    CATCH cx_sy_create_object_error.
      WRITE / 'Could not create'.
  ENDTRY.`);
  expect(kinds(sk, 6)).toEqual(['call-opaque', 'error-boundary']);
});

test('F30: BAPI_TRANSACTION_COMMIT with wait = abap_true is a commit that waits', () => {
  const { f } = read(`REPORT zrev.
START-OF-SELECTION.
  CALL FUNCTION 'BAPI_TRANSACTION_COMMIT'
    EXPORTING wait = abap_true.
  CALL FUNCTION 'BAPI_TRANSACTION_COMMIT'.`);
  expect(f.luw.events.map((e) => `${e.kind}@${e.row}:${e.andWait}`)).toEqual(['commit@3:true', 'commit@5:false']);
});

test.describe('second round: the reviewer\'s checks of the fixes', () => {
  test('F01 x F10: a guarded routine that ends the program is still skipped when its switch is off', () => {
    const { sk } = read(`REPORT zrev.
PARAMETERS p_quit AS CHECKBOX.
START-OF-SELECTION.
  PERFORM quit.
  WRITE / 'Goes on'.
FORM quit.
  CHECK p_quit = abap_true.
  LEAVE PROGRAM.
ENDFORM.`);
    expect(kinds(sk, 5)).toEqual(['output', 'end']);
    expect(sk.edges.filter((e) => ids(sk, 5).includes(e.to)).map((e) => e.reason)).toEqual(['guard-skip']);
  });

  test('F13: a classic exception the caller here does not map does not return to it', () => {
    const { sk } = read(`REPORT zrev.
CLASS lcl_step DEFINITION.
  PUBLIC SECTION. CLASS-METHODS run EXCEPTIONS refused.
ENDCLASS.
CLASS lcl_step IMPLEMENTATION.
  METHOD run.
    RAISE refused.
  ENDMETHOD.
ENDCLASS.
START-OF-SELECTION.
  CALL METHOD lcl_step=>run.
  WRITE / 'After'.`);
    expect(sk.edges.filter((e) => ids(sk, 7).includes(e.from))).toEqual([]);
  });

  test('F25: a STOP in a FORM END-OF-SELECTION calls does not restart END-OF-SELECTION', () => {
    const { sk } = read(`REPORT zrev.
START-OF-SELECTION.
  WRITE / 'Run'.
END-OF-SELECTION.
  PERFORM finish.
FORM finish.
  WRITE / 'Totals'.
  STOP.
ENDFORM.`);
    expect(sk.edges.filter((e) => e.reason === 'stop')).toEqual([]);
  });

  test('F12: a parameter named PROGRAM is not the IN PROGRAM addition', () => {
    const { sk } = read(`REPORT zrev.
CONSTANTS subr TYPE c LENGTH 10 VALUE 'POST'.
DATA program TYPE syrepid.
START-OF-SELECTION.
  PERFORM (subr) USING program.
FORM post USING p TYPE syrepid.
  WRITE / p.
ENDFORM.`);
    expect(at(sk, 5)[0]?.expandsTo).toBe('sub:FORM POST');
  });

  test('F09: INSERT dbtab FROM wa is a database write even with a data object of the table\'s name', () => {
    const r = readSource(`REPORT zrev.
DATA mara TYPE mara.
START-OF-SELECTION.
  INSERT mara FROM mara.`);
    expect(references(r.statements, r.tree).references.filter((x) => x.kind === 'table' && x.use === 'write').map((x) => x.name)).toEqual(['MARA']);
  });

  test('F30: WAIT is read in the EXPORTING list; a commit through a destination is no local LUW event', () => {
    const { f } = read(`REPORT zrev.
DATA wait TYPE rfcdest.
START-OF-SELECTION.
  CALL FUNCTION 'BAPI_TRANSACTION_COMMIT' DESTINATION wait
    EXPORTING wait = abap_true.
  CALL FUNCTION 'BAPI_TRANSACTION_COMMIT'
    IMPORTING return = DATA(ls_return)
    EXPORTING wait = 'X'.`);
    expect(f.luw.events.map((e) => `${e.row}:${e.andWait}`)).toEqual(['6:true']);
  });

  test('F19: the short form decides before a WITH operand named TYPE', () => {
    const { sk } = read(`REPORT zrev.
DATA type TYPE c.
START-OF-SELECTION.
  MESSAGE s001(zz) WITH type.
  WRITE / 'Goes on'.`);
    expect(kinds(sk, 4)).toEqual(['output']);
  });
});
