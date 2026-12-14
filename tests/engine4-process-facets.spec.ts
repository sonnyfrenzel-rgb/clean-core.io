import { test, expect } from '@playwright/test';
import { readSource } from '../lib/engine4/index';
import { processSkeleton, type L6Skeleton } from '../lib/engine4/process';
import { processFacets } from '../lib/engine4/process-facets';

/**
 * Engine 4.0, L6 (b): what today's skeleton carries beside its graph, restated (`lib/engine4/process-facets.ts`, and
 * the walk's guard, multi-instance marker and parallel gateways in `lib/engine4/process.ts`). Each test is a probe
 * written for the ABAP semantics of one facet, not taken from the benchmark. Inert. Server-free.
 */
const read = (src: string) => {
  const r = readSource(src);
  const sk = processSkeleton(r.statements, r.tree);
  return { sk, f: processFacets(r.statements, r.tree, sk) };
};
const at = (s: L6Skeleton, row: number) => s.nodes.filter((n) => n.anchor?.lineStart === row);

test('lanes: one run lane named by the first person or system evidence, one lane per distinct authorisation object, a destination is no lane', () => {
  const { f } = read(`REPORT zlanes.
START-OF-SELECTION.
  AUTHORITY-CHECK OBJECT 'V_VBAK_VKO' ID 'ACTVT' FIELD '03'.
  AUTHORITY-CHECK OBJECT 'V_VBAK_VKO' ID 'ACTVT' FIELD '02'.
  CALL FUNCTION 'Z_REMOTE' DESTINATION 'ERP'.
  CALL FUNCTION 'POPUP_TO_CONFIRM'.
  CALL FUNCTION 'Z_POST' IN UPDATE TASK.
  COMMIT WORK.`);
  expect(f.lanes.map((l) => `${l.kind}:${l.name}`)).toEqual(['human:User', 'authority:V_VBAK_VKO']);
  expect(f.lanes[1].nodeIds).toEqual([]);
  expect(f.laneEvidence.map((e) => `${e.kind}:${e.token}@${e.row}`)).toEqual([
    'authority:V_VBAK_VKO@3', 'authority:V_VBAK_VKO@4', 'foreign-system:ERP@5', 'human:POPUP_TO_CONFIRM@6', 'system:UPDATE TASK@7',
  ]);
});

test('lanes: without evidence the run lane takes the program name', () => {
  const { f } = read(`REPORT zplain.
START-OF-SELECTION.
  SELECT * FROM vbak INTO TABLE @DATA(lt).`);
  expect(f.lanes.map((l) => `${l.kind}:${l.name}`)).toEqual(['program:ZPLAIN']);
});

test('LUW: a registration is dispatched by the COMMIT its flow reaches, orphaned where a run ends without one, discarded by ROLLBACK', () => {
  const { sk, f } = read(`REPORT zluw.
PARAMETERS p_ok TYPE abap_bool.
START-OF-SELECTION.
  CALL FUNCTION 'Z_POST' IN UPDATE TASK.
  IF p_ok = abap_true.
    COMMIT WORK AND WAIT.
  ENDIF.`);
  const r = f.luw.registrations[0];
  expect(r.row).toBe(4);
  expect(r.outcomes.map((o) => `${o.state}@${o.row}`)).toEqual(['dispatched@6']);
  expect(r.unresolved).toBe('orphaned');
  expect(f.luw.events.map((e) => `${e.token}:${e.registrations.length}`)).toEqual(['COMMIT WORK AND WAIT:1']);
  expect(at(sk, 4)[0].detail?.effectState).toBe('registered');

  const rb = read(`REPORT zluw2.
START-OF-SELECTION.
  CALL FUNCTION 'Z_POST' IN UPDATE TASK.
  PERFORM undo.
FORM undo.
  ROLLBACK WORK.
ENDFORM.`).f;
  expect(rb.luw.registrations[0].outcomes.map((o) => o.state)).toEqual(['discarded']);
  expect(rb.luw.registrations[0].unresolved).toBeNull();
});

test('LUW: a registration in a method nothing here calls is not determined (its caller may commit); the call stack keeps returns apart', () => {
  const { f } = read(`CLASS zcl_post DEFINITION PUBLIC.
  PUBLIC SECTION.
    METHODS post.
ENDCLASS.
CLASS zcl_post IMPLEMENTATION.
  METHOD post.
    CALL FUNCTION 'Z_POST' IN UPDATE TASK.
  ENDMETHOD.
ENDCLASS.`);
  expect(f.luw.registrations[0].unresolved).toBe('not-determined');

  // \`log\` is performed before and after the commit; read flat, its end would flow back to the first call too.
  const two = read(`REPORT ztwo.
START-OF-SELECTION.
  PERFORM log.
  PERFORM post.
  COMMIT WORK.
  PERFORM log.
FORM post.
  CALL FUNCTION 'Z_POST' IN UPDATE TASK.
  PERFORM log.
ENDFORM.
FORM log.
  WRITE / 'x'.
ENDFORM.`).f;
  expect(two.luw.registrations[0].outcomes.map((o) => `${o.state}@${o.row}`)).toEqual(['dispatched@5']);
  expect(two.luw.registrations[0].unresolved).toBeNull();
});

test('guard: a leading CHECK on selection-screen switches is the condition of the flow into the routine, not a gateway', () => {
  const { sk } = read(`REPORT zguard.
PARAMETERS p_mail TYPE abap_bool.
DATA gv TYPE i.
START-OF-SELECTION.
  PERFORM send_mail.
  PERFORM count.
FORM send_mail.
  CHECK p_mail = abap_true.
  CALL FUNCTION 'SO_NEW_DOCUMENT_SEND_API1'.
ENDFORM.
FORM count.
  CHECK gv > 0.
  WRITE / gv.
ENDFORM.`);
  expect(at(sk, 8)).toEqual([]);
  const region = sk.regions.find((r) => r.routine === 'FORM SEND_MAIL')!;
  expect(region.guard?.condition).toBe('p_mail = abap_true');
  const call = at(sk, 5)[0];
  expect(call.detail?.guard).toBe('p_mail = abap_true');
  expect(sk.edges.filter((e) => e.to === call.id).map((e) => `${e.kind}:${e.condition}`)).toEqual(['conditional:p_mail = abap_true']);
  // A CHECK on program data is a decision of the routine: a gateway, as before.
  expect(at(sk, 12).map((n) => n.kind)).toEqual(['gateway']);
});

test('multi-instance: a LOOP AT whose body stays inside is marked; one with EXIT, CHECK or RETURN of its own is a plain loop', () => {
  const { sk } = read(`REPORT zmi.
DATA gt TYPE STANDARD TABLE OF vbak.
DATA gs TYPE vbak.
START-OF-SELECTION.
  LOOP AT gt INTO gs.
    UPDATE vbak FROM gs.
    DO 3 TIMES.
      EXIT.
    ENDDO.
  ENDLOOP.
  LOOP AT gt INTO gs.
    CHECK gs-vbeln IS NOT INITIAL.
    UPDATE vbak FROM gs.
  ENDLOOP.`);
  expect(at(sk, 5)[0].detail).toMatchObject({ multiInstance: true, isSequential: true, over: 'GT' });
  expect(at(sk, 11)[0].detail?.multiInstance).toBeUndefined();
});

test('parallel: two STARTING NEW TASK calls the source waits for are a fork and a join; without a wait or a callback they stay tasks in a row', () => {
  const { sk, f } = read(`REPORT zpar.
START-OF-SELECTION.
  CALL FUNCTION 'Z_A' STARTING NEW TASK 'A'.
  CALL FUNCTION 'Z_B' STARTING NEW TASK 'B'.
  WAIT UNTIL gv_done = 2.
  WRITE / 'done'.
  CALL FUNCTION 'Z_C' STARTING NEW TASK 'C'.
  CALL FUNCTION 'Z_D' STARTING NEW TASK 'D'.`);
  expect(at(sk, 3).map((n) => `${n.kind}:${n.detail?.direction ?? ''}`)).toEqual(['parallel-gateway:diverging', 'service-task:']);
  expect(at(sk, 5).map((n) => `${n.kind}:${n.detail?.direction ?? ''}`)).toEqual(['parallel-gateway:converging']);
  expect(at(sk, 7).map((n) => n.kind)).toEqual(['service-task']);
  expect(f.notes.filter((n) => n.reason === 'fork-without-join')).toEqual([]);

  const cb = read(`REPORT zcb.
START-OF-SELECTION.
  CALL FUNCTION 'Z_A' STARTING NEW TASK 'A' PERFORMING done ON END OF TASK.
  CALL FUNCTION 'Z_B' STARTING NEW TASK 'B' PERFORMING done ON END OF TASK.
  WRITE / 'go on'.
FORM done USING p_task TYPE clike.
  RECEIVE RESULTS FROM FUNCTION 'Z_A'.
ENDFORM.`);
  expect(at(cb.sk, 3).map((n) => n.kind)).toEqual(['parallel-gateway', 'service-task']);
  expect(cb.f.notes.map((n) => `${n.reason}@${n.row}`)).toContain('fork-without-join@3');
});

test('notes: an include the upload lacks, native SQL once per block, a commit boundary, a dynamic call, a macro call, an unclosed container, unreachable code', () => {
  const { f } = read(`REPORT znotes.
INCLUDE zmissing_top.
DEFINE log_it.
  WRITE / &1.
END-OF-DEFINITION.
START-OF-SELECTION.
  EXEC SQL.
    SELECT 1 FROM dual
  ENDEXEC.
  log_it 'x'.
  PERFORM (gv_name) IN PROGRAM zother.
  COMMIT WORK.
  LEAVE PROGRAM.
  WRITE / 'never'.
FORM open_one.
  IF 1 = 1.
ENDFORM.`);
  const reasons = f.notes.map((n) => `${n.reason}@${n.row}`);
  expect(reasons).toEqual(expect.arrayContaining([
    'include-not-read@2', 'native-sql@8', 'macro-call@10', 'dynamic-call@11', 'commit-boundary@12', 'unreachable-after-abort@14',
  ]));
  expect(reasons.filter((r) => r.startsWith('native-sql'))).toHaveLength(1);
  expect(reasons.some((r) => r.startsWith('unterminated-container'))).toBe(true);
});

test('notes: a source that only declares is not applicable; a method nothing calls is an entry whose trigger is not determined', () => {
  const iface = read(`INTERFACE zif_x PUBLIC.
  METHODS run.
ENDINTERFACE.`).f;
  expect(iface.notes.map((n) => n.reason)).toEqual(['entry-not-applicable']);
  const cls = read(`CLASS zcl_x DEFINITION PUBLIC.
  PUBLIC SECTION.
    METHODS run.
ENDCLASS.
CLASS zcl_x IMPLEMENTATION.
  METHOD run.
    SELECT * FROM vbak INTO TABLE @DATA(lt).
  ENDMETHOD.
ENDCLASS.`).f;
  expect(cls.notes.map((n) => `${n.reason}@${n.row}`)).toEqual(['entry-trigger-not-determined@6']);
});

test('not drawn: routines identical but for numbers and their own name are one clone group', () => {
  const { f } = read(`REPORT zclones.
START-OF-SELECTION.
  PERFORM rule_01.
  PERFORM rule_02.
FORM rule_01.
  IF gs-kunnr = '0001'.
    MESSAGE e001(zz).
  ENDIF.
ENDFORM.
FORM rule_02.
  IF gs-kunnr = '0002'.
    MESSAGE e002(zz).
  ENDIF.
ENDFORM.
FORM rule_other.
  WRITE / 'x'.
ENDFORM.`);
  expect(f.notDrawn.clones.map((c) => c.names)).toEqual([['RULE_01', 'RULE_02']]);
});

test('QA 3.6.0 (10447e0e7566): SET UPDATE TASK LOCAL in a routine no run reaches leaves the update mode open', () => {
  const src = (called: boolean) => `REPORT zlocal.
START-OF-SELECTION.
${called ? '  PERFORM set_local.' : ''}
  CALL FUNCTION 'Z_POST' IN UPDATE TASK.
  COMMIT WORK.
FORM set_local.
  SET UPDATE TASK LOCAL.
ENDFORM.`;
  expect(read(src(false)).f.luw.registrations.map((r) => r.updateMode)).toEqual(['not-determined']);
  expect(read(src(true)).f.luw.registrations.map((r) => r.updateMode)).toEqual(['local']);
});
