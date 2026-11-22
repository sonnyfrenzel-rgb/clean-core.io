import { test, expect } from '@playwright/test';
import { readSource } from '../lib/engine4/index';
import { readObjects } from '../lib/engine4/objects';
import { processSkeleton, processUpload, type L6Skeleton } from '../lib/engine4/process';
import { runL6Bench, summarise } from '../scripts/engine4/l6-bench';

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

test('engine4 L6: at least as good as today on every learn wave (nodes and edges), floors', () => {
  const waves = summarise(runL6Bench());
  for (const k of ['W1', 'W2', 'W3']) {
    const w = waves.get(k)!;
    expect(w.hitNew, `${k} nodes`).toBeGreaterThanOrEqual(w.hitOld);
    expect(w.edgesNew, `${k} edges`).toBeGreaterThanOrEqual(w.edgesOld);
    expect(w.agreeNew, `${k} agreeing cases`).toBeGreaterThanOrEqual(w.agreeOld);
  }
  const all = waves.get('all')!;
  expect(all.hitNew).toBeGreaterThanOrEqual(5460);
  expect(all.edgesNew).toBeGreaterThanOrEqual(5640);
  expect(all.agreeNew).toBeGreaterThanOrEqual(59);
});
