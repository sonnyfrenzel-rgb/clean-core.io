import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { buildProcessSkeleton, skeletonReadFor } from '../lib/abap/process-skeleton';
import { buildProcessFacts } from '../lib/abap/process-facts';
import { engineVersionOfProject } from '../lib/run-engine-version';
import { ENGINE_READS_360_FROM } from '../lib/abap/engine-reads-360-gate';
import { buildBpmnExportFromSource, buildReadingExports, businessLevelOf } from '../lib/bpmn/export';
import { buildExportModel, type ExportContainer } from '../lib/bpmn/model';
import { deriveBusinessRules } from '../lib/abap/business-rule-set';
import { attachTo, buildBusinessStatements } from '../lib/abap/business-statement';
import { applyNaming, namingContextOf } from '../lib/process-naming';
import { buildProcessMapModel, elementsOfPlane } from '../lib/process-map';
import { buildProcessDocumentation } from '../lib/process-documentation-build';
import { buildProcessDocument } from '../lib/process-document-build';
import { buildRequirementSet } from '../lib/functional-requirements';
import { ruleRegisterFromSource } from '../lib/rule-register';
import { deriveEngineCases } from '../lib/testing-engine-cases';
import { buildOriginEngine } from '../lib/scenario-origin-engine';
import { DEMO_SOURCE_FILE } from '../lib/demo-marks';

/**
 * Release 3.6.0, the switch rule's last part (`docs/design/engine4-go-live.md`, item 7): every consumer of the
 * process map runs on an engine 4 map without throwing and without drawing nothing — on every starter example the
 * site offers and on the demo (Z_MM_PO_APPROVAL). Built for engine 3.6.0 explicitly, so the sweep holds before the
 * version bump as after it, and beside it today's engine (3.5.9), whose map each consumer must read just as well.
 *
 * The consumers: the Business view's map (`buildExportModel` over `businessLevelOf`), the BPMN files (plain and
 * technical, parsed by bpmn-moddle with zero warnings), the process map model, the rules, the business statements,
 * the documentation and the process description, the functional requirements, the rule register, the engine's test
 * cases and the test scenarios' origin.
 *
 * Pure: no server, no browser, no model.
 */

const STARTERS = path.join(__dirname, '..', 'public', 'starter-examples');
const starters = fs.readdirSync(STARTERS).filter((f) => /\.(abap|txt)$/.test(f)).sort();
const read = (f: string) => fs.readFileSync(path.join(STARTERS, f), 'utf8').replace(/\r\n/g, '\n');
const ENGINES = ['3.5.9', ENGINE_READS_360_FROM] as const;

interface ModdleElement { $type: string; $instanceOf(t: string): boolean; flowElements?: ModdleElement[]; [k: string]: unknown }
interface Moddle { fromXML(xml: string): Promise<{ rootElement: ModdleElement; warnings: Array<{ message: string }> }> }
async function moddle(): Promise<Moddle> {
  const loaded = (await import('bpmn-moddle')) as unknown as { BpmnModdle: new () => Moddle };
  return new loaded.BpmnModdle();
}

function flowNodes(c: ModdleElement): ModdleElement[] {
  const out: ModdleElement[] = [];
  for (const e of c.flowElements ?? []) {
    out.push(e);
    if (e.$instanceOf('bpmn:SubProcess')) out.push(...flowNodes(e));
  }
  return out;
}

const activities = (c: ExportContainer): number => c.nodes.filter((n) => !/Event$|Gateway$/.test(n.tag)).length;

test('the demo is one of the starter examples swept', () => {
  expect(starters).toContain(DEMO_SOURCE_FILE);
});

for (const f of starters) {
  for (const engineVersion of ENGINES) {
    test(`${f}, engine ${engineVersion}: every consumer reads the map and draws something`, async () => {
      const source = read(f);
      const sk = buildProcessSkeleton(source, { engineVersion });
      expect(sk.nodes.some((n) => !['start', 'end'].includes(n.kind)), 'skeleton draws a step').toBe(true);

      // The Business view's map.
      const model = buildExportModel(sk, businessLevelOf(sk, source, engineVersion));
      expect(model.containers.length).toBeGreaterThan(0);
      expect(model.containers.reduce((n, c) => n + activities(c), 0), 'Business view activities').toBeGreaterThan(0);
      const ids = new Set(model.containers.flatMap((c) => c.nodes.map((n) => n.id)));
      for (const c of model.containers) for (const fl of c.flows) expect(ids.has(fl.sourceId) && ids.has(fl.targetId), `${fl.sourceId} → ${fl.targetId}`).toBe(true);

      // The BPMN files, parsed.
      const m = await moddle();
      for (const names of ['plain', 'technical'] as const) {
        const bpmn = buildBpmnExportFromSource(source, { processName: f, sourceFileName: f, exporterVersion: engineVersion, names, source });
        const parsed = await m.fromXML(bpmn.xml);
        expect(parsed.warnings.map((w) => w.message), `${names} BPMN warnings`).toEqual([]);
        const process = ((parsed.rootElement.rootElements as ModdleElement[] | undefined) ?? []).find((e) => e.$instanceOf('bpmn:Process'));
        expect(process, `${names} BPMN process`).toBeDefined();
        expect(flowNodes(process!).filter((e) => e.$instanceOf('bpmn:Activity')).length, `${names} BPMN activities`).toBeGreaterThan(0);
      }

      // The process map model, the documentation and the process description.
      const bpmn = buildBpmnExportFromSource(source, { processName: f, sourceFileName: f, exporterVersion: engineVersion });
      const map = buildProcessMapModel({ bpmn, named: applyNaming(namingContextOf(source, { engineVersion }), null), fileName: f });
      expect(map.elements.length, 'process map elements').toBeGreaterThan(0);
      // "Map | Steps": the step list is the map's plane in the map's order — on the model the page builds (the reading
      // worker's plain and technical files, `useProcessMap`) as on this one. (The two models differ from each other on
      // the two largest examples under 3.5.9 as under 3.6.0; each is only held to itself here.)
      const reading = buildReadingExports(source, { processName: f, sourceFileName: f, exporterVersion: engineVersion });
      const page = buildProcessMapModel({ bpmn: reading.bpmn, technical: reading.technical, named: applyNaming(namingContextOf(source, { engineVersion }), null), fileName: f });
      for (const m of [map, page]) {
        for (const plane of m.planes) expect(elementsOfPlane(m, plane.id).map((e) => e.id), `steps of ${plane.label}`).toEqual(plane.elementIds);
      }
      const doc = buildProcessDocumentation({ source, map, skeleton: sk, engineVersion });
      expect(JSON.stringify(doc).length).toBeGreaterThan(100);
      const description = buildProcessDocument({ source, map, engine: doc, engineVersion });
      expect(JSON.stringify(description).length).toBeGreaterThan(100);

      // Rules, business statements, requirements, rule register, test cases, scenario origin.
      const rules = deriveBusinessRules(source, engineVersion);
      const statements = buildBusinessStatements(source, { engineVersion });
      if (statements.length) expect(attachTo(sk.nodes, statements).size, 'business statements on the map').toBeGreaterThan(0);
      const requirements = buildRequirementSet({ source, engineVersion });
      expect(requirements).toBeTruthy();
      const register = ruleRegisterFromSource(source, undefined, engineVersion);
      expect(register).toBeTruthy();
      expect(deriveEngineCases(source, rules.rules)).toBeTruthy();
      expect(buildOriginEngine(source, null, engineVersion)).toBeTruthy();
    });
  }

  test(`${f}: engine 4 keeps what today's map gives the reader — rules, statements on the map, steps`, () => {
    const source = read(f);
    const [today, now] = ENGINES.map((engineVersion) => ({
      sk: buildProcessSkeleton(source, { engineVersion }),
      rules: deriveBusinessRules(source, engineVersion).rules.length,
      engineVersion,
    }));
    expect(now.rules, 'business rules').toBe(today.rules);
    // Every business statement today's map shows on a decision, a data access, a call or a process step, engine 4's map
    // shows too. A list line may be grouped differently (one `WRITE` run instead of two), so a statement only on an
    // output may move; none on anything else may be lost.
    const shown = (x: typeof today) => {
      const map = attachTo(x.sk.nodes, buildBusinessStatements(source, { engineVersion: x.engineVersion }));
      return new Map([...map].map(([id, st]) => [st.text, x.sk.nodes.find((n) => n.id === id)!.kind]));
    };
    const on4 = shown(now);
    const lost = [...shown(today)].filter(([text, kind]) => !on4.has(text) && kind !== 'output').map(([text, kind]) => `${kind}: ${text}`);
    expect(lost, 'business statements engine 4 no longer shows').toEqual([]);
    const steps = (x: typeof today) => {
      const model = buildExportModel(x.sk, businessLevelOf(x.sk, source, x.engineVersion));
      return model.containers.reduce((n, c) => n + activities(c), 0);
    };
    // Engine 4 draws as today (B7) and only what its reading adds or drops: never less than nine tenths.
    expect(steps(now), 'Business view activities').toBeGreaterThanOrEqual(Math.floor(steps(today) * 0.9));
  });
}

test('a run without an engine stamp is read by the oldest engine: never engine 4', () => {
  // `engineVersionOfProject` returns null for a project whose run carries no stamp, and the gates read null as the
  // oldest engine. Its map is today's builder's, so a model built for this release (3.6.0) is not the map such a page
  // shows — a spec that compares the two must stamp its run (`tests/process-map.spec.ts`).
  expect(engineVersionOfProject({ activeRunId: 'run-1' })).toBeNull();
  const source = read(DEMO_SOURCE_FILE);
  const unstamped = buildProcessSkeleton(source, { engineVersion: null });
  expect(skeletonReadFor(unstamped, buildProcessFacts(source), null)).toBe(unstamped);
  expect(JSON.stringify(unstamped)).not.toBe(JSON.stringify(buildProcessSkeleton(source, { engineVersion: ENGINE_READS_360_FROM })));
  expect(engineVersionOfProject({ activeRunId: 'run-1', analyzerVersion: ENGINE_READS_360_FROM })).toBe(ENGINE_READS_360_FROM);
});
