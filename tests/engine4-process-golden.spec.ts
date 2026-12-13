import { test, expect } from '@playwright/test';
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { buildProcessSkeleton } from '../lib/abap/process-skeleton';
import { attachTo, buildBusinessStatements } from '../lib/abap/business-statement';
import { buildBpmnExport } from '../lib/bpmn/export';
import { l6AsSkeleton } from '../scripts/engine4/l6-golden';

/**
 * Engine 4.0, L6 (c): the golden half of the switch rule on the starter examples (`scripts/engine4/l6-golden.ts` runs
 * it on the whole frozen corpus). L6 in today's shape (`scripts/engine4/l6-to-skeleton.ts`) renders through the
 * product's BPMN export, reads back without a single `bpmn-moddle` warning, keeps every region a plane of its own (no
 * flow between two regions), and carries at least as many business statements on its steps. bpmnlint runs in the
 * script (its rule modules load under tsx, not under the test runner's module loader). Inert. Server-free.
 */
const STARTERS = join(__dirname, '..', 'public', 'starter-examples');
const starters = readdirSync(STARTERS).filter((n) => /\.(abap|txt)$/.test(n)).sort();

interface Moddle { fromXML(xml: string): Promise<{ rootElement: unknown; warnings: Array<{ message: string }> }> }
async function moddle(): Promise<Moddle> {
  const loaded = (await import('bpmn-moddle')) as unknown as { BpmnModdle: new () => Moddle };
  return new loaded.BpmnModdle();
}

test('L6 in today\'s shape renders through the BPMN export: no moddle warning, no new kind of bpmnlint report, one plane per region', async () => {
  test.setTimeout(120_000);
  const parser = await moddle();
  for (const name of starters) {
    const source = readFileSync(join(STARTERS, name), 'utf8');
    const today = buildProcessSkeleton(source);
    const l6 = l6AsSkeleton(source);
    const regionOf = new Map(l6.nodes.map((n) => [n.id, n.region]));
    expect(l6.edges.filter((e) => regionOf.get(e.from) !== regionOf.get(e.to) && e.reason !== 'runtime-order'), name).toEqual([]);
    const options = { processName: name, sourceFileName: name };
    for (const sk of [today, l6]) {
      const exported = buildBpmnExport(sk, options);
      expect((await parser.fromXML(exported.xml)).warnings.map((w) => w.message), name).toEqual([]);
      expect(exported.stats.flowNodes, name).toBeGreaterThan(0);
    }
  }
});

test('L6 carries at least as many business statements on its steps as today, and the same sentence where both draw the same node', () => {
  let withToday = 0;
  let withL6 = 0;
  for (const name of starters) {
    const source = readFileSync(join(STARTERS, name), 'utf8');
    const sentences = buildBusinessStatements(source);
    const steps = (nodes: ReturnType<typeof buildProcessSkeleton>['nodes']) => nodes.filter((n) => n.anchor && !['start', 'end', 'end-error', 'error-boundary', 'parallel-gateway'].includes(n.kind));
    const today = steps(buildProcessSkeleton(source).nodes);
    const l6 = steps(l6AsSkeleton(source).nodes);
    const onToday = attachTo(today, sentences);
    const onL6 = attachTo(l6, sentences);
    withToday += onToday.size;
    withL6 += onL6.size;
    const l6At = new Map(l6.map((n) => [`${n.anchor!.lineStart}|${n.kind}`, n.id]));
    for (const n of today) {
      const other = l6At.get(`${n.anchor!.lineStart}|${n.kind}`);
      if (other) expect(onL6.get(other)?.id, `${name}:${n.anchor!.lineStart}`).toBe(onToday.get(n.id)?.id);
    }
  }
  expect(withL6).toBeGreaterThanOrEqual(withToday);
});

test('the adapter turns a marked LOOP AT into today\'s multi-instance plane and drops the flat reading\'s flows between routines', () => {
  const sk = l6AsSkeleton(`REPORT zmi.
DATA gt TYPE STANDARD TABLE OF vbak.
DATA gs TYPE vbak.
START-OF-SELECTION.
  LOOP AT gt INTO gs.
    PERFORM post USING gs.
  ENDLOOP.
FORM post USING is TYPE vbak.
  UPDATE vbak FROM is.
  CALL FUNCTION 'Z_NOTIFY'.
  CALL FUNCTION 'Z_LOG'.
  CALL FUNCTION 'Z_MAIL'.
ENDFORM.`);
  const loop = sk.nodes.find((n) => n.kind === 'loop')!;
  expect(loop.expandsTo).toBe('loop:GT@5');
  const plane = sk.regions.find((r) => r.key === 'loop:GT@5')!;
  expect(plane.multiInstance).toBe(true);
  expect(sk.nodes.filter((n) => n.region === 'loop:GT@5').map((n) => n.kind)).toEqual(['start', 'end', 'sub-process']);
  expect(sk.nodes.find((n) => n.kind === 'sub-process')!.expandsTo).toBe('form:POST');
  expect(sk.nodes.find((n) => n.region === 'form:POST' && n.kind === 'start')?.detail?.subProcess).toBe(true);
});
