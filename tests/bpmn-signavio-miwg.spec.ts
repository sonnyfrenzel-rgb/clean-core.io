import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { buildReadingExports } from '../lib/bpmn/export';
import { importBpmn } from '../lib/bpmn/import';
import { isDecisionTag, kindWord, parseBpmn } from '../lib/process-map';

/**
 * The Signavio round trip against files SAP Signavio Process Manager really wrote. `process-import.spec.ts` imitates
 * Signavio by rewriting our own export (default namespace, `sid-` ids, extensions gone). These are Signavio 19.9.0's
 * own exports of the BPMN MIWG reference models (CC BY 3.0, tests/fixtures/bpmn-miwg/README.md). They hold what our
 * imitation does not: `signavio:signavioMetaData` on nearly every element, lanes and pools, message flows, boundary
 * events, and the inclusive and event-based gateways the reconstruction never draws.
 *
 * Measured before the fix: B.2.0 imported 83 flow nodes, but the parser behind the revision comparison and every count
 * (`parseBpmn`) knew only 80. It also knew only 20 of C.1.0's 21. Its two inclusive and two event-based gateways were
 * missing from the comparison while the editor drew them. Server-free.
 */

const DIR = path.join(__dirname, 'fixtures', 'bpmn-miwg', 'signavio-19.9.0');
const FILES = ['A.1.0-export.bpmn', 'B.2.0-export.bpmn', 'C.1.0-export.bpmn'] as const;
const read = (f: string) => fs.readFileSync(path.join(DIR, f), 'utf8');

/** The as-is process the import compares against: the 1,000-line example, which shares no element with these files. */
function ist(): string {
  const source = fs
    .readFileSync(path.join(__dirname, 'fixtures', 'starter-examples-3.0.17', 'ZLEGACY_ORDER_FULFILLMENT_AUDIT_1000LOC.abap'), 'utf8')
    .replace(/\r\n/g, '\n');
  return buildReadingExports(source, { processName: 'Order fulfilment audit', sourceFileName: 'Z.abap' }).bpmn.xml;
}

/** Flow nodes counted in the file itself, by tag, independent of bpmn-moddle and of `parseBpmn`. */
const FLOW_NODE = /<(startEvent|endEvent|intermediateThrowEvent|intermediateCatchEvent|boundaryEvent|exclusiveGateway|parallelGateway|inclusiveGateway|eventBasedGateway|complexGateway|task|userTask|serviceTask|sendTask|receiveTask|manualTask|businessRuleTask|scriptTask|callActivity|subProcess|transaction|adHocSubProcess)\s[^>]*\bid="([^"]+)"/g;
const flowNodesIn = (xml: string) => [...xml.matchAll(FLOW_NODE)].map((m) => ({ tag: m[1], id: m[2] }));

test.describe("SAP Signavio's own exports (BPMN MIWG reference models)", () => {
  test('the fixtures are the upstream files, unchanged', () => {
    // The README pins the commit; a hand-edited fixture would no longer be what Signavio wrote.
    for (const f of FILES) {
      const text = read(f);
      expect(text, f).toContain('exporter="Signavio Process Editor, http://www.signavio.com" exporterVersion="19.9.0"');
      expect(text, f).toContain('xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL"');
    }
    expect(fs.readFileSync(path.join(__dirname, 'fixtures', 'bpmn-miwg', 'LICENSE.txt'), 'utf8')).toContain('Creative Commons Attribution 3.0');
  });

  for (const f of FILES) {
    test(`${f}: read whole, every flow node in the comparison, nothing anchored, Signavio's extensions kept`, async () => {
      const text = read(f);
      const inFile = flowNodesIn(text);
      expect(inFile.length, f).toBeGreaterThan(3);
      const result = await importBpmn(text, { xml: ist(), revision: 1 });
      expect(result.ok, result.ok ? '' : result.message).toBe(true);
      if (!result.ok) return;
      expect(result.summary.flowNodes).toBe(inFile.length);
      // Nothing in a foreign model is an element of the as-is process: no anchor, nothing claimed.
      expect(result.summary.matchedById + result.summary.matchedByName).toBe(0);
      expect(result.summary.anchored).toBe(0);
      expect(result.summary.outside).toBe(inFile.length);
      expect(result.summary.droppedClaims).toBe(0);
      // The parser behind the comparison and the counts sees every flow node the import counted.
      const parsed = parseBpmn(result.xml);
      expect(parsed.elements.map((e) => e.id).sort()).toEqual(inFile.map((n) => n.id).sort());
      expect(result.summary.diff.added.length).toBe(inFile.length);
      // Only our own namespace is dropped; Signavio's metadata goes back out with the revision.
      expect((result.xml.match(/signavioMetaData/g) ?? []).length).toBe((text.match(/<signavio:signavioMetaData\b/g) ?? []).length);
    });
  }

  test('inclusive and event-based gateways are decision points, named as one', async () => {
    const seen = new Set<string>();
    for (const f of ['B.2.0-export.bpmn', 'C.1.0-export.bpmn']) {
      const result = await importBpmn(read(f), { xml: ist(), revision: 1 });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      for (const e of parseBpmn(result.xml).elements.filter((x) => /Gateway$/.test(x.tag))) {
        seen.add(e.tag);
        expect(isDecisionTag(e.tag), `${f} ${e.tag}`).toBe(true);
        expect(kindWord(e.tag), `${f} ${e.tag}`).not.toBe('Step');
      }
    }
    expect([...seen].sort()).toEqual(['eventBasedGateway', 'exclusiveGateway', 'inclusiveGateway', 'parallelGateway']);
    expect(kindWord('inclusiveGateway')).toBe('Decision point');
    expect(kindWord('eventBasedGateway')).toBe('Decision point');
  });
});
