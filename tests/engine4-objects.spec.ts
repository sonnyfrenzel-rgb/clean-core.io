import { test, expect } from '@playwright/test';
import { callGraph } from '../lib/engine4/calls';
import { effectSummary } from '../lib/engine4/effects';
import { dialogFlow } from '../lib/engine4/flow';
import { readSource } from '../lib/engine4/index';
import { readObjects, originOf } from '../lib/engine4/objects';
import { functionParameters, lookup, typeOfPath } from '../lib/engine4/symbols';
import { runObjectsShadow } from '../scripts/engine4/shadow-objects';
import { shadowCorpus } from '../scripts/engine4/shadow';

/**
 * Engine 4.0, L5 upload-wide (`lib/engine4/objects.ts`): every L3 object read as one compilation unit, so one
 * symbol table, call graph, effect summary and flow cover all its parts; function module parameters from the
 * `*"` interface; structure component types. Inert. Server-free.
 */
const upload = [
  { name: 'zrep.abap', source: `REPORT zrep.
INCLUDE zrep_top.
INCLUDE zrep_f01.
START-OF-SELECTION.
  PERFORM lesen.
  CREATE OBJECT go_h.
  SET HANDLER go_h->on_done FOR ALL INSTANCES.
  TRY.
      PERFORM pruefen.
    CATCH lcx_fehler.
  ENDTRY.
` },
  { name: 'zrep_top.abap', source: `DATA gt_rueck TYPE STANDARD TABLE OF vbak.
DATA go_h TYPE REF TO lcl_handler.
CLASS lcx_fehler DEFINITION INHERITING FROM cx_static_check.
ENDCLASS.
CLASS lcl_handler DEFINITION.
  PUBLIC SECTION.
    METHODS on_done FOR EVENT done OF lcl_run.
ENDCLASS.
CLASS lcl_run DEFINITION.
  PUBLIC SECTION.
    EVENTS done.
    METHODS go.
ENDCLASS.
` },
  { name: 'zrep_f01.abap', source: `FORM lesen.
  SELECT * FROM vbak INTO TABLE gt_rueck.
  LOOP AT gt_rueck TRANSPORTING NO FIELDS WHERE vbeln = space.
    DELETE gt_rueck.
  ENDLOOP.
ENDFORM.
FORM pruefen.
  RAISE EXCEPTION TYPE lcx_fehler.
ENDFORM.
CLASS lcl_handler IMPLEMENTATION.
  METHOD on_done.
  ENDMETHOD.
ENDCLASS.
CLASS lcl_run IMPLEMENTATION.
  METHOD go.
    RAISE EVENT done.
  ENDMETHOD.
ENDCLASS.
` },
];

test('an object is one compilation unit: includes spliced in place, every row traced to its file', () => {
  const { objects } = readObjects(upload);
  expect(objects).toHaveLength(1);
  const o = objects[0];
  expect(o.parts).toEqual(['ZREP', 'ZREP_TOP', 'ZREP_F01']);
  // The TOP stands right behind `INCLUDE zrep_top.` (row 2), before the F01.
  expect(originOf(o, 3)).toMatchObject({ part: 'ZREP_TOP', file: 'zrep_top.abap', row: 1 });
  const perform = o.statements.find((s) => s.kind === 'Perform')!;
  expect(originOf(o, perform.start.row)).toMatchObject({ file: 'zrep.abap', row: 5 });
  expect(o.openEnds).toEqual([]);
});

test('upload-wide: FORMs of another include, handlers and globals of another file, routes across parts', () => {
  const o = readObjects(upload).objects[0];
  const g = callGraph(o.statements, o.tree);
  expect(g.edges.filter((e) => e.kind === 'perform').map((e) => `${e.how} ${e.to}`)).toEqual(['static FORM LESEN', 'static FORM PRUEFEN']);
  expect(g.unreachable).not.toContain('FORM LESEN');
  const f = dialogFlow(o.statements, o.tree, { graph: g });
  expect(f.registrations.map((r) => r.key)).toEqual(['METHOD LCL_HANDLER=>ON_DONE']);
  expect([...f.eventTargets.values()].flat()).toEqual(['METHOD LCL_HANDLER=>ON_DONE']);
  const raise = f.raises.find((x) => x.kind === 'class')!;
  expect(raise.handlers.map((h) => `${h.how} ${h.routine}`)).toEqual([expect.stringMatching(/^catch EVENT START-OF-SELECTION/)]);
  // `DELETE gt_rueck` changes the internal table of the TOP: no database write.
  const e = effectSummary(o.statements, o.tree, { graph: g });
  expect(e.program.writes).toEqual([]);
  expect(e.program.reads).toEqual(['VBAK']);
  // Per file, the same F01 reads `DELETE gt_rueck` as the obsolete short form on a table GT_RUECK.
  const alone = readSource(upload[2].source);
  expect(effectSummary(alone.statements, alone.tree).program.writes).toEqual(['GT_RUECK']);
});

test('function module parameters from the *" interface comment and from a written signature', () => {
  const src = `FUNCTION z_check.
*"----------------------------------------------------------------------
*"*"Local Interface:
*"  IMPORTING
*"     VALUE(IV_KUNNR) TYPE  KUNNR
*"     REFERENCE(IV_MODE) TYPE  CHAR1 DEFAULT 'A'
*"  EXPORTING
*"     VALUE(EV_OK) TYPE  ABAP_BOOL
*"  TABLES
*"      T_ITEMS STRUCTURE  VBAP OPTIONAL
*"  EXCEPTIONS
*"      NOT_FOUND
*"----------------------------------------------------------------------
  DATA lo TYPE REF TO zcl_x.
ENDFUNCTION.
FUNCTION z_new IMPORTING VALUE(iv_a) TYPE i EXPORTING ev_b TYPE string.
ENDFUNCTION.`;
  const r = readSource(src);
  const fms = r.statements.filter((s) => s.kind === 'Function');
  expect(functionParameters(fms[0]).map((p) => `${p.section} ${p.name} ${p.type.name} ${p.optional}${p.default ? ` ${p.default}` : ''}`)).toEqual([
    'IMPORTING IV_KUNNR KUNNR false', "IMPORTING IV_MODE CHAR1 true 'A'", 'EXPORTING EV_OK ABAP_BOOL false', 'TABLES T_ITEMS VBAP true',
  ]);
  expect(functionParameters(fms[1]).map((p) => `${p.section} ${p.name} ${p.passing}`)).toEqual(['IMPORTING IV_A value', 'EXPORTING EV_B reference']);
  const g = callGraph(r.statements, r.tree);
  const at = r.statements.find((s) => s.kind === 'Data')!.index;
  expect(lookup(g.symbols, 'IV_KUNNR', at)).toMatchObject({ kind: 'functionParameter', scope: expect.stringMatching(/^routine:function Z_CHECK/) });
  expect(lookup(g.symbols, 'T_ITEMS', at)?.type).toMatchObject({ name: 'VBAP', table: true });
});

test('structure component types: a method call on a component of a structure the source declares', () => {
  const r = readSource(`REPORT z.
CLASS lcl_a DEFINITION.
  PUBLIC SECTION.
    METHODS run.
ENDCLASS.
CLASS lcl_a IMPLEMENTATION.
  METHOD run.
  ENDMETHOD.
ENDCLASS.
TYPES: BEGIN OF ty_ctx,
         worker TYPE REF TO lcl_a,
         BEGIN OF sub,
           inner TYPE REF TO lcl_a,
         END OF sub,
       END OF ty_ctx.
DATA ls_ctx TYPE ty_ctx.
DATA: BEGIN OF gs_direct,
        obj TYPE REF TO lcl_a,
      END OF gs_direct.
START-OF-SELECTION.
  ls_ctx-worker->run( ).
  ls_ctx-sub-inner->run( ).
  gs_direct-obj->run( ).
  ls_ctx-unknown->run( ).`);
  const g = callGraph(r.statements, r.tree);
  expect(g.edges.filter((e) => e.kind === 'method').map((e) => `${e.row} ${e.how} ${e.to ?? e.external}`)).toEqual([
    '21 static METHOD LCL_A=>RUN', '22 static METHOD LCL_A=>RUN', '23 static METHOD LCL_A=>RUN', '24 unresolved LS_CTX-UNKNOWN->RUN',
  ]);
  const at = r.statements.length - 1;
  expect(typeOfPath(g.symbols, 'LS_CTX-SUB-INNER', at)).toEqual({ kind: 'ref', name: 'LCL_A' });
});

test('dispatch: an inherited method of a foreign superclass is external; ALIASES name the interface method', () => {
  const r = readSource(`REPORT z.
INTERFACE lif_a.
  METHODS go.
ENDINTERFACE.
CLASS lcx_x DEFINITION INHERITING FROM cx_static_check.
ENDCLASS.
CLASS lcl_a DEFINITION.
  PUBLIC SECTION.
    INTERFACES lif_a.
    ALIASES go FOR lif_a~go.
ENDCLASS.
CLASS lcl_a IMPLEMENTATION.
  METHOD lif_a~go.
  ENDMETHOD.
ENDCLASS.
DATA lx TYPE REF TO lcx_x.
DATA lo TYPE REF TO lcl_a.
START-OF-SELECTION.
  lx->get_text( ).
  lo->go( ).`);
  const g = callGraph(r.statements, r.tree);
  expect(g.edges.filter((e) => e.kind === 'method').map((e) => `${e.how} ${e.to ?? e.external}`)).toEqual([
    'external CX_STATIC_CHECK=>GET_TEXT', 'static METHOD LCL_A=>LIF_A~GO',
  ]);
});

test('engine4 objects: shadow floors on the learn corpus (per file → upload-wide)', () => {
  const r = runObjectsShadow(shadowCorpus());
  expect(r.perObject.statements).toBe(r.perFile.statements);
  expect(r.perFile.performUnresolved).toBe(264);
  expect(r.perObject.performUnresolved).toBe(0);
  expect(r.perObject.unreachableForms).toBeLessThanOrEqual(42);
  expect(r.perObject.registrationsUnresolved).toBeLessThanOrEqual(3);
  expect(r.perObject.eventEdgesRegistered).toBeGreaterThanOrEqual(13);
  expect(r.perObject.raisesCaughtInCaller).toBeGreaterThanOrEqual(36);
  expect(r.perObject.unclaimed).toBeLessThanOrEqual(7168);
  expect(Object.keys(r.categories).filter((k) => k.includes('unexplained'))).toEqual([]);
});
