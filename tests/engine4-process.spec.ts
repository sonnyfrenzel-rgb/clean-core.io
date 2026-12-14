import { test, expect } from '@playwright/test';
import { readSource } from '../lib/engine4/index';
import { readObjects } from '../lib/engine4/objects';
import { processSkeleton, processUpload, type L6Skeleton } from '../lib/engine4/process';
import { perFile, runL6Bench, score, summarise } from '../scripts/engine4/l6-bench';
import { holdoutGate } from '../scripts/engine4/l6-holdout';
import { readFileSync } from 'fs';

/**
 * Engine 4.0, L6 first pass set (`lib/engine4/process.ts`): entries, regions, the walk over the L5 graph, helper
 * folding by the effect summary, exception boundaries from the flow reading; the same node/edge model as today's
 * skeleton. Inert. Server-free. The benchmark floors read the learn halves only (`split.json` learn + w3_learn).
 */
const sk = (src: string) => {
  const r = readSource(src);
  return processSkeleton(r.statements, r.tree);
};
const at = (s: L6Skeleton, row: number) => s.nodes.filter((n) => n.anchor?.lineStart === row).map((n) => n.kind);
const edge = (s: L6Skeleton, fromRow: number, toRow: number) => {
  const ids = (row: number) => s.nodes.filter((n) => n.anchor?.lineStart === row).map((n) => n.id);
  return s.edges.filter((e) => ids(fromRow).includes(e.from) && ids(toRow).includes(e.to)).map((e) => e.kind);
};

test('the walk: start, read, loop with a gateway and CONTINUE, list output, end at the last statement', () => {
  const s = sk(`REPORT z.
DATA gt TYPE STANDARD TABLE OF vbak.
DATA gs TYPE vbak.
START-OF-SELECTION.
  SELECT * FROM vbak INTO TABLE gt.
  LOOP AT gt INTO gs.
    IF gs-vbeln IS INITIAL.
      CONTINUE.
    ENDIF.
    WRITE: / gs-vbeln, gs-netwr.
  ENDLOOP.`);
  expect(at(s, 4)).toEqual(['start']);
  expect(at(s, 5)).toEqual(['read']);
  expect(at(s, 6)).toEqual(['loop']);
  expect(at(s, 7)).toEqual(['gateway']);
  expect(at(s, 10)).toEqual(['output']);
  expect(at(s, 11)).toEqual(['end']);
  expect(edge(s, 4, 5)).toEqual(['sequence']);
  expect(edge(s, 6, 7)).toEqual(['conditional']);
  expect(edge(s, 7, 6)).toEqual(['conditional']);
  expect(edge(s, 7, 10)).toEqual(['default']);
  expect(edge(s, 10, 6)).toEqual(['loop-back']);
  expect(edge(s, 6, 11)).toEqual(['default']);
});

test('helper folding by the effect summary: a COMMIT-only routine and a caller-table change are drawn, pure computation folds', () => {
  const s = sk(`REPORT z.
DATA gt_log TYPE STANDARD TABLE OF string.
START-OF-SELECTION.
  PERFORM rechnen.
  PERFORM abschliessen.
  PERFORM loggen.
FORM rechnen.
  DATA lv TYPE i.
  lv = lv + 1.
ENDFORM.
FORM abschliessen.
  COMMIT WORK.
ENDFORM.
FORM loggen.
  APPEND 'x' TO gt_log.
ENDFORM.`);
  expect(at(s, 4)).toEqual([]);
  expect(at(s, 5)).toEqual(['sub-process']);
  // The last statement of the event block carries its end too.
  expect(at(s, 6)).toEqual(['sub-process', 'end']);
  expect(s.folded).toEqual(['FORM RECHNEN']);
  // The call flows into the routine's start, and the routine's end returns to the next call.
  expect(edge(s, 5, 11)).toEqual(['sequence']);
  expect(edge(s, 13, 6)).toEqual(['sequence']);
});

test('exception boundaries from the flow reading, entries the source does not call, an error message', () => {
  const s = sk(`REPORT z.
CLASS lcx DEFINITION INHERITING FROM cx_static_check.
ENDCLASS.
START-OF-SELECTION.
  TRY.
      PERFORM pruefen.
    CATCH lcx.
      MESSAGE e001(zz).
  ENDTRY.
FORM pruefen RAISING lcx.
  RAISE EXCEPTION TYPE lcx.
ENDFORM.
FORM userexit_save_document.
  WRITE / 'x'.
ENDFORM.`);
  expect(at(s, 6)).toEqual(['sub-process', 'error-boundary']);
  expect(at(s, 11)).toEqual(['end-error']);
  expect(edge(s, 11, 8)).toEqual(['boundary']);
  expect(at(s, 8)).toEqual(['output', 'end-error']);
  expect(at(s, 13)).toEqual(['start']);
  expect(s.entries.some((k) => k.includes('USEREXIT_SAVE_DOCUMENT'))).toBe(true);
});

test('upload: a user-exit include calling the global class of the same upload is linked across objects', () => {
  const { objects } = readObjects([
    { name: 'zxvvau01.abap', source: `DATA lo TYPE REF TO zcl_check.
CREATE OBJECT lo.
lo->run( ).
WRITE / 'done'.
` },
    { name: 'zcl_check.clas.abap', source: `CLASS zcl_check DEFINITION PUBLIC.
  PUBLIC SECTION.
    METHODS run.
ENDCLASS.
CLASS zcl_check IMPLEMENTATION.
  METHOD run.
    SELECT SINGLE * FROM kna1 INTO @DATA(ls).
  ENDMETHOD.
ENDCLASS.
` },
  ]);
  const up = processUpload(objects);
  const nodes = up.skeletons.flatMap((x) => x.skeleton.nodes);
  const call = nodes.find((n) => n.kind === 'call-activity' && n.label === 'ZCL_CHECK=>RUN')!;
  const start = nodes.find((n) => n.kind === 'start' && n.label === 'RUN')!;
  const end = nodes.find((n) => n.kind === 'end' && n.region === start.region)!;
  const write = nodes.find((n) => n.kind === 'output')!;
  expect(up.edges).toEqual(expect.arrayContaining([
    expect.objectContaining({ from: call.id, to: start.id, reason: 'call' }),
    expect.objectContaining({ from: end.id, to: write.id, reason: 'return' }),
  ]));
});

test('pass 6, the business rule: a decision over a business object against a literal is a business-rule task; a flat parameter against a literal folds', () => {
  const s = sk(`REPORT z.
DATA gs_customer TYPE kna1.
DATA gv_warnings TYPE i.
START-OF-SELECTION.
  PERFORM derive_risk CHANGING gs_customer.
  PERFORM add_log USING 'WARN'.
FORM derive_risk CHANGING cs_customer TYPE kna1.
  IF cs_customer-sperr = 'X'.
    cs_customer-kukla = 'R'.
  ENDIF.
ENDFORM.
FORM add_log USING iv_level TYPE string.
  DATA lv_n TYPE i.
  IF iv_level = 'WARN'.
    lv_n = lv_n + 1.
  ENDIF.
ENDFORM.`);
  expect(at(s, 5)).toEqual(['business-rule-task']);
  expect(s.nodes.find((n) => n.anchor?.lineStart === 5)?.collapsed).toBe(true);
  expect(at(s, 6)).toEqual(['end']);
  expect(s.folded).toEqual(['FORM ADD_LOG']);
});

test('pass 6: a routine that also changes a table of its caller is a step, not a rule; a caller of a rule only is a rule', () => {
  const s = sk(`REPORT z.
DATA gt_out TYPE STANDARD TABLE OF vbak.
DATA gs TYPE vbak.
START-OF-SELECTION.
  PERFORM classify_and_keep.
  PERFORM outer.
FORM classify_and_keep.
  IF gs-auart = 'TA'.
    APPEND gs TO gt_out.
  ENDIF.
ENDFORM.
FORM outer.
  PERFORM inner.
ENDFORM.
FORM inner.
  IF gs-vkorg = '1000'.
    gs-vtweg = '10'.
  ENDIF.
ENDFORM.`);
  expect(at(s, 5)).toEqual(['sub-process']);
  expect(at(s, 6)).toEqual(['business-rule-task', 'end']);
  expect(at(s, 13)).toEqual(['business-rule-task']);
});

test('pass 7, the small-region collapse: one step takes its kind, more than three elements or a phase inside stay a sub-process', () => {
  const s = sk(`REPORT z.
START-OF-SELECTION.
  PERFORM notify.
  PERFORM big.
  PERFORM phase.
FORM notify.
  CALL FUNCTION 'SO_NEW_DOCUMENT_SEND_API1'.
ENDFORM.
FORM big.
  CALL FUNCTION 'Z_A'.
  CALL FUNCTION 'Z_B'.
  CALL FUNCTION 'Z_C'.
  CALL FUNCTION 'Z_D'.
ENDFORM.
FORM phase.
  PERFORM big.
ENDFORM.`);
  const node = (row: number) => s.nodes.find((n) => n.anchor?.lineStart === row && n.kind !== 'end')!;
  expect(node(3).kind).toBe('send-task');
  expect(node(3).collapsed).toBe(true);
  expect(node(3).detail?.collapsedFrom).toBe('SO_NEW_DOCUMENT_SEND_API1');
  // The region stays underneath: the call still opens it and flows into its start.
  expect(node(3).expandsTo).toBe('sub:FORM NOTIFY');
  expect(node(4).kind).toBe('sub-process');
  expect(node(4).collapsed).toBe(false);
  expect(node(5).kind).toBe('sub-process');
  expect(node(16).kind).toBe('sub-process');
});

test('engine4 L6: at least as good as today on every learn wave (nodes and edges), floors', () => {
  const waves = summarise(runL6Bench());
  for (const k of ['W1', 'W2', 'W3']) {
    const w = waves.get(k)!;
    expect(w.hitNew, `${k} nodes`).toBeGreaterThanOrEqual(w.hitOld);
    expect(w.edgesNew, `${k} edges`).toBeGreaterThanOrEqual(w.edgesOld);
    expect(w.agreeNew, `${k} agreeing cases`).toBeGreaterThanOrEqual(w.agreeOld);
  }
  const all = waves.get('all')!;
  // Pass 7 costs 19 expected `call` nodes: a collapsed call takes its step's kind (output, send-task, call-opaque),
  // which the case book's `call` bridge does not take (representation, docs/design/engine4.md, "L6 (a)").
  // Owner 25.11.2026 (after the wave-3 holdout): a decision whose arms only set flags no later decision reads is not
  // drawn. The v1 case book of waves 1-3 draws it: 5,470 -> 5,441 steps, 5,704 -> 5,627 arrows, 63 -> 57 whole maps
  // (the flag step alone: 8 arrows, 1 map; F29: none). docs/prozess-benchmark/holdout-log.md records the change.
  expect(all.hitNew).toBeGreaterThanOrEqual(5441);
  expect(all.edgesNew).toBeGreaterThanOrEqual(5627);
  expect(all.agreeNew).toBeGreaterThanOrEqual(57);
});

test('QA 3.6.0 (2d5c8cf67e32): the bench scores an expected edge only against edges of its own file', () => {
  const code = 'REPORT a.\nSTART-OF-SELECTION.\n  RETURN.';
  const node = (id: string, kind: string, row: number) => ({ id, kind, label: '', anchor: { statementIndex: 0, tokenOffset: 0, lineStart: row, lineEnd: row }, region: 'r', container: null });
  const nodes = [node('nd-1-0', 'start', 2), node('nd-2-0', 'end', 3)];
  const files = new Map();
  const edges: Array<{ from: string; to: string; kind: string }> = [];
  // Both files draw the same local ids; only b.abap joins them.
  perFile({ name: 'a.abap', code }, { nodes, edges: [] } as never, files, edges);
  perFile({ name: 'b.abap', code }, { nodes, edges: [{ from: 'nd-1-0', to: 'nd-2-0', kind: 'sequence', condition: '' }] } as never, files, edges);
  const expected = (file: string) => ({ skeleton: {
    nodes: [{ id: 's', type: 'start', anchor: { file, line: 2 } }, { id: 'e', type: 'end', anchor: { file, line: 3 } }],
    edges: [{ from: 's', to: 'e', condition: 'always' }],
  } });
  const sources = [{ name: 'a.abap' }, { name: 'b.abap' }];
  expect(score(expected('a.abap'), sources, { files, edges })).toMatchObject({ comparable: 1, hit: 0 });
  expect(score(expected('b.abap'), sources, { files, edges })).toMatchObject({ comparable: 1, hit: 1 });
});

test('QA 3.6.0 (b8042fe13437): the L6 holdout run is gated — never again once recorded, never without the owner', () => {
  const log = readFileSync('docs/prozess-benchmark/holdout-log.md', 'utf8');
  // The waves 1–3 run of 24.11.2026 is recorded: refused, with or without an approval.
  expect(holdoutGate(['--holdout', '--owner-approved', 'Sonny, 14.12.2026'], log)).toMatch(/already ran once/);
  const fresh = '# Holdout log\n';
  expect(holdoutGate(['--holdout'], fresh)).toMatch(/owner's approval/);
  expect(holdoutGate(['--holdout', '--owner-approved'], fresh)).toMatch(/owner's approval/);
  expect(holdoutGate(['--holdout', '--owner-approved', 'owner, 01.01.2027'], fresh)).toBeNull();
});
