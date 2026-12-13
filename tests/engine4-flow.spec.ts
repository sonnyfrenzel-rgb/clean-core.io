import { test, expect } from '@playwright/test';
import { readSource } from '../lib/engine4/index';
import { dialogFlow } from '../lib/engine4/flow';
import { runFlowShadow } from '../scripts/engine4/shadow-flow';
import { shadowCorpus } from '../scripts/engine4/shadow';

/**
 * Engine 4.0, L5 dialog and control flow (`lib/engine4/flow.ts`): screens and modules, user exits, exception
 * routing, handler registration, class constructors, EML. Inert. Server-free.
 */
const flow = (src: string) => {
  const r = readSource(src);
  return dialogFlow(r.statements, r.tree);
};

test('screens: calls, modules by name, status, next screen; a screen number in a variable', () => {
  const f = flow(`REPORT z.
DATA gv_dynnr TYPE sy-dynnr VALUE '0200'.
START-OF-SELECTION.
  CALL SCREEN 100.
  CALL SCREEN gv_dynnr STARTING AT 10 10.
MODULE status_0100 OUTPUT.
  SET PF-STATUS 'MAIN'.
  SET TITLEBAR 'T100'.
ENDMODULE.
MODULE user_command_0100 INPUT.
  CASE sy-ucomm.
    WHEN 'NEXT'. SET SCREEN 200. LEAVE SCREEN.
    WHEN 'BACK'. LEAVE TO SCREEN 0.
  ENDCASE.
ENDMODULE.
MODULE exit_command INPUT.
ENDMODULE.`);
  expect(f.screens.get('0100')).toMatchObject({ pbo: ['STATUS_0100'], pai: ['USER_COMMAND_0100'], status: ['MAIN'], titles: ['T100'], next: ['0200', '0000'] });
  expect(f.screens.get('0100')!.calls.map((c) => `${c.kind} ${c.row}`)).toEqual(['callScreen 4']);
  expect(f.screens.get('0200')!.calls.map((c) => `${c.kind} ${c.modal ?? false}`)).toEqual(['callScreen true', 'setScreen false']);
  expect(f.modules.map((x) => `${x.name} ${x.role} ${x.how} ${x.screens.join()}`)).toEqual([
    'STATUS_0100 output name 0100', 'USER_COMMAND_0100 input name 0100', 'EXIT_COMMAND input none ',
  ]);
  expect(f.screenCalls.filter((c) => c.kind === 'leaveScreen')).toHaveLength(1);
});

test('user exits: USEREXIT_ forms, exit function modules, exit includes, customer functions', () => {
  const f = flow(`REPORT zsapmv45a.
INCLUDE mv45afzz.
INCLUDE zxvvau01.
START-OF-SELECTION.
  CALL CUSTOMER-FUNCTION '001'.
FORM userexit_save_document.
ENDFORM.
FUNCTION exit_sapmv45a_002.
ENDFUNCTION.`);
  expect(f.userExits.map((u) => `${u.kind} ${u.name}`).sort()).toEqual([
    'customerFunction EXIT_ZSAPMV45A_001', 'exitFunction EXIT_SAPMV45A_002', 'exitInclude MV45AFZZ', 'exitInclude ZXVVAU01', 'userExitForm USEREXIT_SAVE_DOCUMENT',
  ]);
});

const EXC = `REPORT z.
CLASS lcx_base DEFINITION INHERITING FROM cx_static_check. ENDCLASS.
CLASS lcx_a DEFINITION INHERITING FROM lcx_base. ENDCLASS.
CLASS lcx_other DEFINITION INHERITING FROM cx_static_check. ENDCLASS.
CLASS lcl DEFINITION.
  PUBLIC SECTION.
    METHODS inner RAISING lcx_base.
    METHODS outer.
    METHODS sap RAISING cx_sy_conversion_error.
ENDCLASS.
CLASS lcl IMPLEMENTATION.
  METHOD inner.
    TRY.
        RAISE EXCEPTION TYPE lcx_a.
      CATCH lcx_other.
    ENDTRY.
  ENDMETHOD.
  METHOD outer.
    TRY.
        inner( ).
      CATCH lcx_base INTO DATA(lx).
    ENDTRY.
  ENDMETHOD.
  METHOD sap.
    TRY.
        RAISE EXCEPTION TYPE cx_sy_conversion_overflow.
      CATCH cx_sy_conversion_error.
      CATCH cx_root.
    ENDTRY.
  ENDMETHOD.
ENDCLASS.
FUNCTION z_fm.
  RAISE not_found.
ENDFUNCTION.
FORM call_it.
  CALL FUNCTION 'Z_FM' EXCEPTIONS not_found = 1.
ENDFORM.
START-OF-SELECTION.
  DATA lo TYPE REF TO lcl.
  CREATE OBJECT lo.
  lo->outer( ).
  RAISE EXCEPTION TYPE lcx_other.`;

test('exception routing: past a CATCH that does not take it, out of the routine, to the caller\'s CATCH', () => {
  const f = flow(EXC);
  const at = (row: number) => f.raises.find((r) => r.row === row)!;
  expect(at(14)).toMatchObject({ kind: 'class', exception: 'LCX_A', escapes: false });
  expect(at(14).handlers.map((h) => `${h.how} ${h.row} ${h.routine}`)).toEqual(['catch 21 METHOD LCL=>OUTER']);
  // A SAP exception: the CATCH of an SAP class may take it (the chain leaves the source), CX_ROOT takes it.
  expect(at(26).handlers.map((h) => `${h.how} ${h.row}`)).toEqual(['catchMaybe 27', 'catch 28']);
  // At program level nothing catches it: it escapes.
  expect(at(42)).toMatchObject({ exception: 'LCX_OTHER', escapes: true, handlers: [] });
});

test('classic exceptions go to the EXCEPTIONS of the call sites; a function module is also called from outside', () => {
  const f = flow(EXC);
  const r = f.raises.find((x) => x.kind === 'classic')!;
  expect(r.handlers.map((h) => `${h.how} ${h.routine}`)).toEqual(['exceptions FORM CALL_IT']);
  expect(r.escapes).toBe(true);
});

test('SET HANDLER registers; RAISE EVENT runs only registered handlers; ACTIVATION space switches off', () => {
  const f = flow(`REPORT z.
CLASS lcl DEFINITION.
  PUBLIC SECTION.
    EVENTS done.
    METHODS run.
    METHODS on_done FOR EVENT done OF lcl.
    METHODS on_other FOR EVENT done OF lcl.
ENDCLASS.
CLASS lcl IMPLEMENTATION.
  METHOD run.
    SET HANDLER on_done FOR me.
    SET HANDLER me->on_other FOR ALL INSTANCES ACTIVATION space.
    RAISE EVENT done.
  ENDMETHOD.
  METHOD on_done. ENDMETHOD.
  METHOD on_other. ENDMETHOD.
ENDCLASS.`);
  expect(f.registrations.map((r) => `${r.key} ${r.event?.event} ${r.forAll} ${r.deactivates}`)).toEqual([
    'METHOD LCL=>ON_DONE DONE false false', 'METHOD LCL=>ON_OTHER DONE true true',
  ]);
  expect([...f.eventTargets.values()]).toEqual([['METHOD LCL=>ON_DONE']]);
  // The call graph keeps both (its over-approximation).
  expect(f.graph.edges.filter((e) => e.kind === 'event').map((e) => e.to).sort()).toEqual(['METHOD LCL=>ON_DONE', 'METHOD LCL=>ON_OTHER']);
});

test('class constructors: every statement that touches the class or a subclass', () => {
  const f = flow(`REPORT z.
CLASS lcl_base DEFINITION.
  PUBLIC SECTION.
    CLASS-METHODS class_constructor.
    CLASS-DATA gv TYPE i.
ENDCLASS.
CLASS lcl_sub DEFINITION INHERITING FROM lcl_base.
  PUBLIC SECTION.
    CLASS-METHODS make.
ENDCLASS.
CLASS lcl_base IMPLEMENTATION.
  METHOD class_constructor. lcl_base=>gv = 1. ENDMETHOD.
ENDCLASS.
CLASS lcl_sub IMPLEMENTATION.
  METHOD make. ENDMETHOD.
ENDCLASS.
START-OF-SELECTION.
  lcl_sub=>make( ).
  DATA(lo) = NEW lcl_base( ).`);
  expect(f.classConstructorTriggers.map((t) => `${t.cls} ${t.row}`)).toEqual(['LCL_BASE 18', 'LCL_BASE 19']);
});

test('EML: behaviour definition, entities, operations, local mode; RAP handler methods', () => {
  const f = flow(`CLASS lhc_order DEFINITION INHERITING FROM cl_abap_behavior_handler.
  PRIVATE SECTION.
    METHODS approve FOR MODIFY IMPORTING keys FOR ACTION order~approve.
ENDCLASS.
CLASS lhc_order IMPLEMENTATION.
  METHOD approve.
    READ ENTITIES OF zi_order IN LOCAL MODE ENTITY order FIELDS ( status ) WITH CORRESPONDING #( keys ) RESULT DATA(lt).
    MODIFY ENTITY IN LOCAL MODE zi_order UPDATE FIELDS ( status ) WITH VALUE #( ).
    MODIFY ENTITIES OF zi_order ENTITY order EXECUTE release FROM VALUE #( ).
    COMMIT ENTITIES.
  ENDMETHOD.
ENDCLASS.`);
  expect(f.eml.map((e) => `${e.op} ${e.bdef} [${e.entities}] [${e.operations}] ${e.localMode}`)).toEqual([
    'read ZI_ORDER [ORDER] [] true', 'modify null [ZI_ORDER] [UPDATE] true', 'modify ZI_ORDER [ORDER] [EXECUTE RELEASE] false', 'commit null [] [] false',
  ]);
  expect(f.rapMethods).toEqual(['METHOD LHC_ORDER=>APPROVE']);
});

test('engine4 flow: shadow floors on the learn corpus', () => {
  const r = runFlowShadow(shadowCorpus());
  expect(r.files).toBe(394);
  expect(Object.keys(r.categories).filter((k) => k.includes('unexplained'))).toEqual([]);
});
