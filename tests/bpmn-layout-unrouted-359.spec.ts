import { test, expect } from '@playwright/test';
import { buildBpmnExportFromSource } from '../lib/bpmn/export';
import { readExample } from './helpers/starter-example-files';

/**
 * Release 3.5.9 — external review A4-5: the layout keeps its best attempt even when the router found no way for a
 * connection (`layoutContainer`, `lib/bpmn/layout.ts`). Until then the flow stood in the file's process with no edge
 * in its diagram: a modeller drew the process with an arrow missing, and nothing said so. Now the plane names it
 * (`PlaneLayout.unrouted`), the flow is drawn as a plain elbow, and the file counts it.
 *
 * The case is a real one: the shipped 1,000-line example drawn top to bottom with four columns to a row leaves one flow the
 * router cannot place. A clean drawing writes no count, so its bytes stay as they were.
 */

const SOURCE = readExample('ZLEGACY_ORDER_FULFILLMENT_AUDIT_1000LOC.abap');
const OPTIONS = { processName: 'ZLEGACY', sourceFileName: 'zlegacy.abap' };

/** Ids of the sequence flows in the file, and ids of the elements its diagrams draw. */
function flowsAndEdges(xml: string): { flows: string[]; drawn: Set<string> } {
  const flows = [...xml.matchAll(/<bpmn:sequenceFlow id="([^"]+)"/g)].map((m) => m[1]);
  const drawn = new Set([...xml.matchAll(/<bpmndi:BPMNEdge id="[^"]+" bpmnElement="([^"]+)"/g)].map((m) => m[1]));
  return { flows, drawn };
}

for (const names of ['technical', 'plain'] as const) {
  test(`an unroutable flow is drawn and counted, not dropped (${names} names)`, () => {
    const { xml, stats } = buildBpmnExportFromSource(SOURCE, { ...OPTIONS, names, direction: 'TB', wrap: 4 });
    expect(stats.unrouted, 'the case this spec stands on still occurs').toBeGreaterThan(0);
    expect(xml).toContain(`unroutedConnections="${stats.unrouted}"`);
    const { flows, drawn } = flowsAndEdges(xml);
    const missing = flows.filter((id) => !drawn.has(id));
    expect(missing, 'every sequence flow has an edge in its diagram').toEqual([]);
  });

  test(`a clean drawing writes no count (${names} names)`, () => {
    const { xml, stats } = buildBpmnExportFromSource(SOURCE, { ...OPTIONS, names });
    expect(stats.unrouted).toBe(0);
    expect(xml).not.toContain('unroutedConnections');
    const { flows, drawn } = flowsAndEdges(xml);
    expect(flows.filter((id) => !drawn.has(id))).toEqual([]);
  });
}
