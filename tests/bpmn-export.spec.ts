import { test, expect, type Page } from './helpers/test';
import { readFileSync } from 'fs';
import { join } from 'path';
import { buildProcessSkeleton } from '../lib/abap/process-skeleton';
import {
  buildBpmnExport,
  buildBpmnExportFromSource,
  bpmnFileName,
  CC_NAMESPACE,
} from '../lib/bpmn/export';
import { buildExportModel, MAX_NODES } from '../lib/bpmn/model';
import { shortCondition } from '../lib/bpmn/layout';
import { escapeAttribute, escapeText, ncName } from '../lib/bpmn/xml';
import { cleanCoreHints, countHints, GATEWAY_WITHOUT_CONDITION } from '../lib/process-hints';
import { parseBpmn } from '../lib/process-map';
import { pinnedExamplePath } from './helpers/starter-example-files';

/**
 * The BPMN export — roadmap 2.6.
 *
 * Every file here is read back by a real BPMN parser: `bpmn-moddle`, the one
 * bpmn-js itself uses, and then bpmn-js in a browser, which is what roadmap 2.5
 * will show the file with. A string that merely looks like XML proves nothing —
 * the export this replaces looked like XML too, and a project name with an
 * ampersand in it made it unreadable (CR-21).
 *
 * The numbers are counted **out of the parsed XML**, not copied from the
 * skeleton or from the exporter's own statistics; the statistics are then held
 * against the count, so 2.5 can trust them.
 */

const read = (name: string) => readFileSync(pinnedExamplePath(name), 'utf8');
const LEGACY = 'ZLEGACY_ORDER_FULFILLMENT_AUDIT_1000LOC.abap';
const PO = 'Z_MM_PO_APPROVAL.abap';

/* ------------------------------------------------------------------ *
 * A typed view of what bpmn-moddle returns. The package ships no types
 * for its entry point, so the few members read here are declared here.
 * ------------------------------------------------------------------ */

interface ModdleElement {
  $type: string;
  id?: string;
  name?: string;
  $instanceOf(type: string): boolean;
  [key: string]: unknown;
}

interface ParseResult {
  rootElement: ModdleElement;
  elementsById: Record<string, ModdleElement>;
  warnings: Array<{ message: string }>;
}

interface Moddle {
  fromXML(xml: string): Promise<ParseResult>;
  toXML(element: ModdleElement, options?: { format?: boolean }): Promise<{ xml: string }>;
}

async function moddle(): Promise<Moddle> {
  const loaded = (await import('bpmn-moddle')) as unknown as { BpmnModdle: new () => Moddle };
  return new loaded.BpmnModdle();
}

const list = <T>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);

function allFlowElements(container: ModdleElement): ModdleElement[] {
  const out: ModdleElement[] = [];
  for (const e of list<ModdleElement>(container.flowElements)) {
    out.push(e);
    if (e.$instanceOf('bpmn:SubProcess')) out.push(...allFlowElements(e));
  }
  return out;
}

function allArtifacts(container: ModdleElement): ModdleElement[] {
  const out = list<ModdleElement>(container.artifacts);
  for (const e of list<ModdleElement>(container.flowElements)) {
    if (e.$instanceOf('bpmn:SubProcess')) out.push(...allArtifacts(e));
  }
  return out;
}

function traceOf(element: ModdleElement): Record<string, string> | undefined {
  const ext = element.extensionElements as { values?: Array<Record<string, string>> } | undefined;
  return ext?.values?.find((v) => v.$type === 'cc:trace');
}

interface Counted {
  flowNodes: number;
  sequenceFlows: number;
  subProcesses: number;
  planes: number;
  dataStores: number;
  pools: number;
  messageFlows: number;
}

function countOf(definitions: ModdleElement): Counted & { process: ModdleElement; elements: ModdleElement[] } {
  const roots = list<ModdleElement>(definitions.rootElements);
  const process = roots.find((r) => r.$type === 'bpmn:Process') as ModdleElement;
  const collaboration = roots.find((r) => r.$type === 'bpmn:Collaboration');
  const elements = allFlowElements(process);
  return {
    process,
    elements,
    flowNodes: elements.filter((e) => e.$instanceOf('bpmn:FlowNode')).length,
    sequenceFlows: elements.filter((e) => e.$type === 'bpmn:SequenceFlow').length,
    subProcesses: elements.filter((e) => e.$type === 'bpmn:SubProcess').length,
    planes: list(definitions.diagrams).length,
    dataStores: roots.filter((r) => r.$type === 'bpmn:DataStore').length,
    pools: list<ModdleElement>(collaboration?.participants).filter((p) => !p.processRef).length,
    messageFlows: list(collaboration?.messageFlows).length,
  };
}

/** Every DI element of every plane, by the id of the element it draws. */
function diIndex(definitions: ModdleElement): Map<string, number> {
  const out = new Map<string, number>();
  for (const diagram of list<ModdleElement>(definitions.diagrams)) {
    const plane = diagram.plane as ModdleElement;
    for (const di of list<ModdleElement>(plane.planeElement)) {
      const id = (di.bpmnElement as ModdleElement | undefined)?.id;
      if (id) out.set(id, (out.get(id) ?? 0) + 1);
    }
  }
  return out;
}

const OPTIONS = (file: string) => ({ processName: file.replace(/\.\w+$/, ''), sourceFileName: file });
/**
 * The expanded reading, pinned: roadmap row "3.0.21 — The BPMN reconstruction stays at the business level" draws a
 * routine once and a run of guard checks as one step from engine 3.0.21 on (`lib/bpmn/model.ts`, `businessLevel`,
 * read for `exporterVersion`). The tests that are about the reading before it name the engine it was drawn for.
 */
const ENGINE_3020 = '3.0.20';

/* ================================================================== *
 * The eight programs this product ships
 * ================================================================== */

/** file, flow nodes, sequence flows, sub-processes, planes, data stores, pools, message flows — counted from the XML. */
const SHIPPED: Array<[string, number, number, number, number, number, number, number]> = [
  // 73 flows, not 68: five of them go around a folded run switch (decision 7).
  //
  // Roadmap 2.15 moved three rows, and the direction is the point of the step: a
  // gateway that only read a return code behind a call, a read or a write is no
  // longer an `exclusiveGateway` but the boundary event on that step, so the
  // flow node count stays where the gateway became the boundary and drops by one
  // where `walkFunction` had already hung one — LEGACY 65→64, BP_SYNC 17→16,
  // PO 73→71. The flows drop by two per folded double drawing plus nothing else:
  // both arms survive, they only start one node further up (LEGACY 76→73,
  // BP_SYNC 16→14, PO 82→72).
  //
  // Roadmap 2.17 (b) moved every row with a `LOOP AT` in it, and one way: the
  // loop is a collapsed `subProcess` with the body inside it instead of a
  // gateway with a cycle, so each loop that has a drawable body adds one plane
  // and one sub-process, adds the end event of that plane, and takes its
  // loop-back flow away. `Z_MM_PO_APPROVAL` has no `LOOP AT` and does not move
  // at all, which is the control. LEGACY 64→77 nodes / 73→74 flows / 7→15
  // sub-processes / 8→16 planes; the data store count went 8→8 with two
  // routines that used to collapse into a read and a write now standing as
  // phases (see `abap-process-skeleton.spec.ts`).
  //
  // ADR-054 (27.09.2026) moved every row with a routine drawn as a plane, and
  // again one way only. Each such plane starts at a `startEvent` of its own now
  // (one flow node and one flow each), and each early exit inside a plane ends
  // at an `endEvent` of its own (one flow node, no flow — the flow that went to
  // the normal end goes there). Sub-processes, planes, stores and pools do not
  // move. LEGACY 9 planes + 1 early end: 77→87 / 74→83. PO 9 planes + 4 early
  // `RETURN` ends on the exported planes (a fifth sits in a routine drawn as one
  // step): 71→84 / 72→81. A leaving `CHECK` gets none — §5.8 draws it as a
  // conditional flow. BP_SYNC and STOCK two planes, EXPENSE, INVOICE and SALES
  // one; ORDER_INTEGRITY has none and does not move.
  [LEGACY, 87, 83, 15, 16, 8, 1, 1],
  // 27.09.2026 (D4): the information popup in END-OF-SELECTION is a user task
  // now — one flow node and one flow more (17→18, 13→14).
  //
  // Roadmap 3.0.7 (841a91f9, ZMM review): a write to an internal table of the
  // program is no SAP data store any more — the routine stays a step, so flow
  // nodes and flows do not move. BP_SYNC `MODIFY gt_bp_data FROM gs_bp_data`
  // (line 59) 3→2 stores, STOCK `MODIFY gt_stock FROM gs_stock` (line 73) 4→3.
  ['Z_BUSINESS_PARTNER_SYNC.txt', 20, 16, 3, 4, 2, 0, 0],
  ['Z_EMPLOYEE_EXPENSE_VAL.txt', 14, 13, 2, 3, 0, 0, 0],
  // ADR-066 residuals (03.10.2026): the `CLOSE DATASET` behind the TRANSFER
  // loop is a task on the EXPORT_TO_APPLICATION_SERVER plane — one flow node
  // and one flow more (14→15, 11→12); the top plane does not move. Back to
  // 14/11 with the note of 03.10.2026: no "Close file" step any more.
  ['Z_INVOICE_EXTRACTOR.txt', 14, 11, 2, 3, 2, 0, 0],
  ['Z_MATERIAL_STOCK_CALC.txt', 18, 16, 4, 5, 3, 0, 0],
  [PO, 84, 81, 9, 10, 11, 0, 0],
  // Roadmap 2.14: the file's `FORM` is now the entry point it never had, so
  // the export has something to write. 0→5 flow nodes / 0→4 flows / 0→3 data
  // stores; still one plane and no pool.
  ['Z_ORDER_INTEGRITY_CHECK.txt', 5, 4, 0, 1, 3, 0, 0],
  ['Z_SALES_ORDER_CREATOR.txt', 14, 12, 2, 3, 0, 0, 0],
];

/**
 * Roadmap row "3.0.21 — The BPMN reconstruction stays at the business level": the rows `SHIPPED` holds are the
 * engine 3.0.20 reading. From 3.0.21 only PO moves: `CHECK_REQUISITION` checks `gs_eban-matnr IS INITIAL` (L78) and
 * `gs_eban-frgkz = 'X'` (L82), each performing `REJECT` and leaving — a run of two guards, now one business-rule task
 * "2 checks (L78, L82)", one "2 checks passed" gateway and one early end instead of two gateways, two `REJECT` tasks
 * and two early ends: 84→81 flow nodes, 81→78 flows; sub-processes, planes and stores do not move. No shipped file
 * performs a routine twice, so "drawn once" moves none of them. Every other file reads the same at both engines.
 */
const SHIPPED_3021: Record<string, [number, number, number, number, number, number, number]> = {
  [PO]: [81, 78, 9, 10, 11, 0, 0],
};

/**
 * Engine 3.1.0 (`ENGINE_READS_310_FROM`), the reading of this release; every engine from 3.0.21 to 3.0.23 reads as
 * `SHIPPED_3021`. Each added element is one flow node and one flow:
 * - a `LOOP AT` level begins at a start event on its `LOOP` line (022c9a3a): LEGACY 6 on the exported planes,
 *   BP_SYNC, EXPENSE, INVOICE and SALES 1 each, STOCK 2;
 * - the call of a technical helper is the outcome of an arm that draws no step of its own (3bbe6f27): LEGACY's
 *   `ADD_LOG` at L201, L415 and L553;
 * - an arm that only sets a flag a later decision reads is a step of that decision (87415241): PO's `gv_emergency`
 *   (L73), `gv_skip_limit` (L88) and `gv_approved` (L430) — and with its own flag step (L549) `REQUEST_APPROVAL` is
 *   a phase: a sub-process on a plane of its own (start, the `p_test` decision and its early end, the workflow event,
 *   the `iv_role` decision, the flag step, the end), its second call site a call activity. PO 81→91 / 78→88, one
 *   sub-process and one plane more.
 * ORDER_INTEGRITY does not move; no data store, pool or message flow moves anywhere.
 */
const SHIPPED_310: Record<string, [number, number, number, number, number, number, number]> = {
  [LEGACY]: [96, 92, 15, 16, 8, 1, 1],
  'Z_BUSINESS_PARTNER_SYNC.txt': [21, 17, 3, 4, 2, 0, 0],
  'Z_EMPLOYEE_EXPENSE_VAL.txt': [15, 14, 2, 3, 0, 0, 0],
  'Z_INVOICE_EXTRACTOR.txt': [15, 12, 2, 3, 2, 0, 0],
  'Z_MATERIAL_STOCK_CALC.txt': [20, 18, 4, 5, 3, 0, 0],
  [PO]: [91, 88, 10, 11, 11, 0, 0],
  'Z_SALES_ORDER_CREATOR.txt': [15, 13, 2, 3, 0, 0, 0],
};

test.describe('the eight programs this product ships', () => {
  for (const [file, ...at3020] of SHIPPED) {
    const at3021 = SHIPPED_3021[file] ?? at3020;
    const at310 = SHIPPED_310[file] ?? at3021;
    for (const [engine, [flowNodes, sequenceFlows, subProcesses, planes, dataStores, pools, messageFlows]] of [[ENGINE_3020, at3020], ['3.0.21', at3021], ['3.1.0', at310]] as const) {
    test(`${file} — engine ${engine}: ${flowNodes} flow nodes, ${sequenceFlows} flows, ${subProcesses} sub-processes, read without a warning`, async () => {
      const exported = buildBpmnExportFromSource(read(file), { ...OPTIONS(file), exporterVersion: engine });
      const parser = await moddle();
      const parsed = await parser.fromXML(exported.xml);
      expect(parsed.warnings.map((w) => w.message)).toEqual([]);
      expect(parsed.rootElement.$type).toBe('bpmn:Definitions');

      const counted = countOf(parsed.rootElement);
      expect({
        flowNodes: counted.flowNodes,
        sequenceFlows: counted.sequenceFlows,
        subProcesses: counted.subProcesses,
        planes: counted.planes,
        dataStores: counted.dataStores,
        pools: counted.pools,
        messageFlows: counted.messageFlows,
      }).toEqual({ flowNodes, sequenceFlows, subProcesses, planes, dataStores, pools, messageFlows });

      // What the exporter says about its file is what the file contains.
      expect(exported.stats).toMatchObject({ flowNodes, sequenceFlows, subProcesses, planes, dataStores, pools, messageFlows });
      expect(exported.stats.anchored + exported.stats.unanchored).toBe(flowNodes);
      expect(Object.keys(exported.elementNode)).toHaveLength(flowNodes);

      // Every flow node and every flow is drawn, and drawn exactly once.
      const di = diIndex(parsed.rootElement);
      for (const e of counted.elements) {
        if (!e.$instanceOf('bpmn:FlowNode') && e.$type !== 'bpmn:SequenceFlow') continue;
        expect(di.get(e.id as string), `${e.$type} ${e.id} has ${di.get(e.id as string) ?? 0} DI elements`).toBe(1);
      }
      // One plane per sub-process, and it is the sub-process's own.
      const subPlanes = list<ModdleElement>(parsed.rootElement.diagrams)
        .map((d) => ((d.plane as ModdleElement).bpmnElement as ModdleElement).$type)
        .filter((t) => t === 'bpmn:SubProcess');
      expect(subPlanes).toHaveLength(subProcesses);
    });
    }

    test(`${file} — survives a round trip and is byte-identical when built twice`, async () => {
      const source = read(file);
      const first = buildBpmnExportFromSource(source, OPTIONS(file)).xml;
      // Same source, same bytes — whichever line endings the checkout gave it.
      expect(buildBpmnExportFromSource(source, OPTIONS(file)).xml).toBe(first);
      expect(buildBpmnExportFromSource(source.replace(/\r\n/g, '\n'), OPTIONS(file)).xml).toBe(first);

      const parser = await moddle();
      const parsed = await parser.fromXML(first);
      const { xml: again } = await parser.toXML(parsed.rootElement, { format: true });
      const reparsed = await parser.fromXML(again);
      expect(reparsed.warnings.map((w) => w.message)).toEqual([]);
      expect(Object.keys(reparsed.elementsById).sort()).toEqual(Object.keys(parsed.elementsById).sort());
      const a = countOf(parsed.rootElement);
      const b = countOf(reparsed.rootElement);
      expect([b.flowNodes, b.sequenceFlows, b.subProcesses, b.planes, b.dataStores])
        .toEqual([a.flowNodes, a.sequenceFlows, a.subProcesses, a.planes, a.dataStores]);
      // The trace namespace is kept by a writer that does not know it.
      expect(again).toContain(`xmlns:cc="${CC_NAMESPACE}"`);
      expect(again).toContain('<cc:reconstruction status="reconstructed"');
    });
  }
});

/* ================================================================== *
 * CR-21 — names that broke the old export
 * ================================================================== */

const CR21_SOURCE = [
  'REPORT zcr21.',
  'PARAMETERS p_text TYPE c LENGTH 40 LOWER CASE.',
  'START-OF-SELECTION.',
  `  IF p_text = 'Größe & "Menge" <Grenze> ''x'''.`,
  "    MESSAGE 'Prüfung fehlgeschlagen' TYPE 'E'.",
  '  ENDIF.',
  '  CASE p_text.',
  "    WHEN 'Ä&Ö'.",
  "      UPDATE zlog SET status = 'X'.",
  '    WHEN OTHERS.',
  "      WRITE / 'nichts'.",
  '  ENDCASE.',
].join('\n');
const CR21_NAME = `Prüfung & "Freigabe" <Q3> 'intern'`;

test.describe('CR-21 — umlauts, ampersands and quotes give valid XML', () => {
  test('a project name and conditions with all of them come back exactly as written', async () => {
    const exported = buildBpmnExportFromSource(CR21_SOURCE, { processName: CR21_NAME, sourceFileName: 'z_prüfung&co.abap' });
    const parsed = await (await moddle()).fromXML(exported.xml);
    expect(parsed.warnings.map((w) => w.message)).toEqual([]);

    const { process, elements } = countOf(parsed.rootElement);
    expect(process.name).toBe(CR21_NAME);

    const gateway = elements.find((e) => e.$type === 'bpmn:ExclusiveGateway' && String(e.name).startsWith('IF '));
    expect(gateway?.name).toBe(`IF p_text = 'Größe & "Menge" <Grenze> ''x'''`);

    const conditions = elements
      .filter((e) => e.$type === 'bpmn:SequenceFlow' && e.conditionExpression)
      .map((e) => [e.name, (e.conditionExpression as { body: string }).body]);
    // The expression keeps the condition exactly; the name is what the map
    // shows on the flow — the condition, cut at a word when it is long (the
    // whole of it is in the expression, the trace and the tooltip).
    const long = `p_text = 'Größe & "Menge" <Grenze> ''x'''`;
    expect(conditions).toEqual([
      [shortCondition(long), long],
      [`'Ä&Ö'`, `'Ä&Ö'`],
    ]);
    expect(shortCondition(long)).toMatch(/^p_text = 'Größe & "Menge"/);
    expect(traceOf(gateway as ModdleElement)?.file).toBe('z_prüfung&co.abap');
  });

  test('a condition over several lines keeps its line breaks, and a character XML cannot hold is replaced, not fatal', async () => {
    const skeleton = buildProcessSkeleton(CR21_SOURCE);
    const multiline = `p_text = 'a'\n  AND\tp_flag = 'b'\r`;
    const edge = skeleton.edges.find((e) => e.condition.startsWith('p_text ='));
    expect(edge).toBeDefined();
    (edge as { condition: string }).condition = multiline;

    const exported = buildBpmnExport(skeleton, { processName: 'x y', sourceFileName: 'z.abap' });
    const parsed = await (await moddle()).fromXML(exported.xml);
    expect(parsed.warnings.map((w) => w.message)).toEqual([]);
    const flow = countOf(parsed.rootElement).elements.find((e) => (e.conditionExpression as { body?: string } | undefined)?.body?.startsWith("p_text = 'a'"));
    const expected = `p_text = 'a'\n  AND\tp_flag = 'b'\r�`;
    expect(flow?.name).toBe(shortCondition(expected));
    expect((flow?.conditionExpression as { body: string }).body).toBe(expected);
    expect(countOf(parsed.rootElement).process.name).toBe('x�y');
  });

  test('the two escapers and the id maker', () => {
    expect(escapeText(`<a & "b">`)).toBe('&lt;a &amp; "b"&gt;');
    expect(escapeAttribute(`Größe & "Menge" <x> 'y'\n\t`)).toBe('Größe &amp; &quot;Menge&quot; &lt;x&gt; &apos;y&apos;&#10;&#9;');
    // A lone surrogate is not a character; a pair is.
    expect(escapeText('a\uD800b😀')).toBe('a�b😀');
    expect(ncName('nd-184-0')).toBe('nd-184-0');
    expect(ncName('/SCWM/ORDIM_O')).toBe('_SCWM_ORDIM_O');
    expect(ncName('1abc')).toBe('_1abc');
    expect(bpmnFileName(CR21_NAME)).toBe('Prufung_Freigabe_Q3_intern.bpmn');
    expect(bpmnFileName('***')).toBe('process.bpmn');
  });
});

/* ================================================================== *
 * Phase 2 acceptance: anchored or visibly not, and never more than reconstructed
 * ================================================================== */

const UNTERMINATED = [
  'REPORT zopen.',
  'START-OF-SELECTION.',
  '  PERFORM run.',
  'FORM run.',
  "  SELECT SINGLE * FROM mara INTO ls_mara WHERE matnr = '1'.",
  "  UPDATE zlog SET x = 'X'.",
  '  IF sy-subrc <> 0.',
  '    MESSAGE e001(zz).',
  '  ENDIF.',
  "  CALL FUNCTION 'Z_NOTIFY'.",
].join('\n');

test.describe('every task and gateway carries a line anchor, or visibly says it has none', () => {
  for (const [file] of SHIPPED) {
    test(`${file} — every flow node has a line range in its trace`, async () => {
      const parsed = await (await moddle()).fromXML(buildBpmnExportFromSource(read(file), OPTIONS(file)).xml);
      for (const e of countOf(parsed.rootElement).elements) {
        if (!e.$instanceOf('bpmn:FlowNode')) continue;
        const t = traceOf(e);
        expect(t, `${e.$type} ${e.id} has no trace`).toBeDefined();
        expect(t?.status).toBe('reconstructed');
        expect(t?.file).toBe(file);
        expect(Number(t?.lineStart), `${e.id} lineStart`).toBeGreaterThan(0);
        expect(Number(t?.lineEnd)).toBeGreaterThanOrEqual(Number(t?.lineStart));
      }
    });
  }

  test('an element without a line range carries a note a modeller shows', async () => {
    const exported = buildBpmnExportFromSource(UNTERMINATED, { processName: 'open', sourceFileName: 'zopen.abap' });
    expect(exported.stats.unanchored).toBe(1);
    const parsed = await (await moddle()).fromXML(exported.xml);
    expect(parsed.warnings.map((w) => w.message)).toEqual([]);

    const { elements, process } = countOf(parsed.rootElement);
    const bare = elements.filter((e) => e.$instanceOf('bpmn:FlowNode') && traceOf(e)?.anchored === 'false');
    expect(bare.map((e) => e.id)).toEqual(['nd-x-1']);
    expect(traceOf(bare[0])?.lineStart).toBeUndefined();

    const artifacts = allArtifacts(process);
    const link = artifacts.find((a) => a.$type === 'bpmn:Association' && (a.sourceRef as ModdleElement).id === 'nd-x-1');
    const note = link?.targetRef as ModdleElement | undefined;
    expect(note?.$type).toBe('bpmn:TextAnnotation');
    expect(String(note?.text)).toMatch(/^Not anchored: FORM RUN is not closed by ENDFORM/);
    // Drawn, not only present: a note nobody sees is not "visibly" anything.
    const di = diIndex(parsed.rootElement);
    expect(di.get(note?.id as string)).toBe(1);
    expect(di.get(link?.id as string)).toBe(1);
  });
});

test.describe('a syntactically valid model is never presented as an evidenced as-is process', () => {
  test('every status in the file is "reconstructed", and the file says what that means', async () => {
    const exported = buildBpmnExportFromSource(read(LEGACY), OPTIONS(LEGACY));
    const statuses = [...exported.xml.matchAll(/\bstatus="([^"]*)"/g)].map((m) => m[1]);
    expect(statuses.length).toBeGreaterThan(100);
    expect([...new Set(statuses)]).toEqual(['reconstructed']);

    const parsed = await (await moddle()).fromXML(exported.xml);
    const { process } = countOf(parsed.rootElement);
    const documentation = list<{ text: string }>(process.documentation).map((d) => d.text).join('\n');
    expect(documentation).toContain('Status: reconstructed.');
    expect(documentation).toContain('not confirmed by anyone, and not evidence of how the process runs in production');
    // What was read and not drawn is said, not silently left out.
    expect(documentation).toContain('19 routines and screen modules not reached from any entry point (323 lines)');
    expect(documentation).toContain('6 technical helpers folded into their callers');

    // The same sentence on the diagram, where a reader of the picture sees it.
    const note = allArtifacts(process).find((a) => a.id === 'note-reconstruction');
    expect(String(note?.text)).toContain('Not confirmed by anyone, and not evidence of how the process runs in production.');
    // 64 since 2.15: one gateway of this program was drawn twice — once as the
    // boundary event on the call, once as the `IF sy-subrc` behind it.
    // 77 since 2.17 (b): nine `LOOP AT` bodies became planes of their own, and a
    // plane ends at an end event anchored at its `ENDLOOP`. Still every element
    // of the file, and still every one of them anchored.
    // 87 since ADR-054: nine planes start at a start event anchored at their
    // `FORM` line, and the `EXIT` in SELECT_ITEMS ends on its own line.
    // 96 with engine 3.1.0: six loop levels begin at a start event on their `LOOP` line, and three `ADD_LOG` calls
    // are the outcome of an arm (`SHIPPED_310`) — every one anchored. A run signed before 3.1.0 says 87 of 87.
    expect(String(note?.text)).toContain('96 of 96 elements carry a line anchor.');
    expect(buildBpmnExportFromSource(read(LEGACY), { ...OPTIONS(LEGACY), exporterVersion: '3.0.23' }).xml)
      .toContain('87 of 87 elements carry a line anchor.');
    expect(diIndex(parsed.rootElement).get('note-reconstruction')).toBe(1);

    // No promise about a target tool (roadmap 4.3 has not happened).
    expect(exported.xml).not.toMatch(/signavio/i);
    expect(exported.xml).not.toMatch(/\b(?:confirmed|proven|verified)"/);
  });
});

/* ================================================================== *
 * What the file is made of
 * ================================================================== */

test.describe('the palette, as BPMN', () => {
  test(`${LEGACY} — collapsed sub-processes are real sub-processes on planes of their own`, async () => {
    const parsed = await (await moddle()).fromXML(buildBpmnExportFromSource(read(LEGACY), OPTIONS(LEGACY)).xml);
    const { elements } = countOf(parsed.rootElement);
    const phase = elements.find((e) => e.$type === 'bpmn:SubProcess' && e.name === 'PROCESS_ACTIONS') as ModdleElement;
    expect(phase.id).toBe('nd-160-0');
    const inside = list<ModdleElement>(phase.flowElements).filter((e) => e.$instanceOf('bpmn:FlowNode'));
    // 2.17 (b): the phase holds its end event and the iteration, and the
    // iteration holds what happens per order — one plane deeper, because a
    // multi-instance marker belongs on the element that **contains** the body.
    // ADR-054: and it begins at a start event of its own, anchored at
    // `FORM process_actions` — the first of the two `PROCESS_ACTIONS` here.
    expect(inside.map((e) => e.name)).toEqual(['PROCESS_ACTIONS', 'PROCESS_ACTIONS', 'LOOP AT gt_orders']);
    expect(inside.map((e) => e.$type).slice(0, 2)).toEqual(['bpmn:StartEvent', 'bpmn:EndEvent']);
    const iteration = inside.find((e) => e.name === 'LOOP AT gt_orders') as ModdleElement;
    expect(iteration.$type).toBe('bpmn:SubProcess');
    expect(list<ModdleElement>(iteration.loopCharacteristics ? [iteration.loopCharacteristics as ModdleElement] : [])
      .map((c) => [c.$type, c.isSequential]))
      .toEqual([['bpmn:MultiInstanceLoopCharacteristics', true]]);
    const perOrder = list<ModdleElement>(iteration.flowElements).filter((e) => e.$instanceOf('bpmn:FlowNode'));
    // Engine 3.1.0 (022c9a3a): the level of the iteration begins at a start event of its own on its `LOOP` line,
    // named after the table, before the steps per order.
    expect(perOrder[0].$type).toBe('bpmn:StartEvent');
    expect(perOrder.map((e) => e.name)).toEqual([
      'gt_orders', '<fs_order>-action', 'IF p_upd = abap_true AND p_bdc = abap_true',
      'CHANGE_SALES_ORDER_BDC', 'CREATE_LEGACY_REVIEW_TASK', 'UPDATE_LEGACY_LOG_TASK', 'gt_orders',
    ]);
    const plane = list<ModdleElement>(parsed.rootElement.diagrams)
      .map((d) => d.plane as ModdleElement)
      .find((p) => (p.bpmnElement as ModdleElement).id === 'nd-160-0');
    expect(plane).toBeDefined();
    const shape = list<ModdleElement>((list<ModdleElement>(parsed.rootElement.diagrams)[0].plane as ModdleElement).planeElement)
      .find((d) => (d.bpmnElement as ModdleElement).id === 'nd-160-0');
    expect(shape?.isExpanded).toBe(false);

    // A small routine stays the one step it is; a scoring routine stays a rule task.
    const byName = (name: string) => elements.find((e) => e.name === name);
    expect(byName('SEND_SUMMARY_MAIL')?.$type).toBe('bpmn:SendTask');
    expect(byName('DISPLAY_ALV')?.$type).toBe('bpmn:UserTask');
    expect(byName('CALCULATE_RISK_SCORES')?.$type).toBe('bpmn:BusinessRuleTask');
    expect(byName('CHANGE_SALES_ORDER_BDC')?.$type).toBe('bpmn:CallActivity');
  });

  test(`${LEGACY} — conditions stand on the flows, and the default flow has none`, async () => {
    const source = read(LEGACY);
    const xml = buildBpmnExportFromSource(source, OPTIONS(LEGACY)).xml;
    const parsed = await (await moddle()).fromXML(xml);
    const { elements } = countOf(parsed.rootElement);

    // QA24-A10: the file is read whole. The export it replaces asked a model
    // about the first 1.000 characters of the source, so a rule further down
    // could not reach the file at all. This one is at line 439, some 16.000
    // characters in, and it is on a flow of the exported model.
    const deep = 'p_upd = abap_true AND p_bdc = abap_true';
    expect(source.indexOf(deep)).toBeGreaterThan(9000);
    expect(xml).toContain(deep);
    const gateway = elements.find((e) => e.name === '<fs_order>-action') as ModdleElement;
    const outgoing = list<ModdleElement>(gateway.outgoing);
    expect(outgoing.map((f) => (f.conditionExpression as { body?: string } | undefined)?.body ?? null))
      .toEqual(["'SET_DELIVERY_BLOCK'", "'CREATE_REVIEW_TASK'", null]);
    const fallback = gateway.default as ModdleElement;
    expect(fallback.id).toBe(outgoing[2].id);
    expect(fallback.conditionExpression).toBeUndefined();

    // The run switch of §5.8 is a conditional flow, not a gateway.
    const toCredit = elements.find((e) => e.$type === 'bpmn:SequenceFlow'
      && (e.targetRef as ModdleElement).$type === 'bpmn:SubProcess'
      && (e.targetRef as ModdleElement).name === 'REMOTE_CREDIT_CHECK');
    expect((toCredit?.conditionExpression as { body: string }).body).toBe('p_rfc = abap_true');

    // Every gateway's default is one of its own outgoing flows and carries no condition.
    for (const g of elements.filter((e) => e.$type === 'bpmn:ExclusiveGateway' && e.default)) {
      const d = g.default as ModdleElement;
      expect(list<ModdleElement>(g.outgoing).map((f) => f.id)).toContain(d.id);
      expect(d.conditionExpression, `default of ${g.id}`).toBeUndefined();
    }
  });

  /* ---------------------------------------------------------------- *
   * The way past a run switch — `model.ts` decision 7
   * ---------------------------------------------------------------- */

  // From engine 3.5.9 (`ExportModelOptions.exactBranches`, external review A4-1) a bypass out of a step that also
  // leads into a guarded step writes, as its expression, the negation of every switch it went past as well: BPMN takes
  // every flow whose condition holds out of an activity. The map's name stays the switch it drew before.
  const BYPASSES: Record<string, string[][]> = {
    '3.5.8': [
      ['nd-157-0', 'nd-159-0', 'NOT ( p_rfc = abap_true )', 'nd-158-0'],
      ['nd-161-0', 'nd-163-1', 'p_mail = abap_true', 'nd-162-0'],
      ['nd-162-0', 'nd-163-0', 'NOT ( p_mail = abap_true )', 'nd-163-1'],
      ['nd-161-0', 'nd-163-0', 'NOT ( p_mail = abap_true )', 'nd-163-1'],
      ['nd-164-0', 'nd-167-0', 'NOT ( p_alv = abap_true )', 'nd-166-0'],
    ],
    '3.5.9': [
      ['nd-157-0', 'nd-159-0', 'NOT ( p_rfc = abap_true )', 'nd-158-0'],
      ['nd-161-0', 'nd-163-1', 'NOT ( p_down = abap_true ) AND p_mail = abap_true', 'nd-162-0'],
      ['nd-162-0', 'nd-163-0', 'NOT ( p_mail = abap_true )', 'nd-163-1'],
      ['nd-161-0', 'nd-163-0', 'NOT ( p_down = abap_true ) AND NOT ( p_mail = abap_true )', 'nd-163-1'],
      ['nd-164-0', 'nd-167-0', 'NOT ( p_alv = abap_true )', 'nd-166-0'],
    ],
  };

  for (const engine of Object.keys(BYPASSES)) {
    test(`${LEGACY} — every folded run switch has a flow that goes around it (engine ${engine})`, async () => {
      const parsed = await (await moddle()).fromXML(buildBpmnExportFromSource(read(LEGACY), { ...OPTIONS(LEGACY), exporterVersion: engine }).xml);
      const { elements } = countOf(parsed.rootElement);
      const bypasses = elements.filter((e) => e.$type === 'bpmn:SequenceFlow' && traceOf(e)?.reason === 'guard-bypass');

      // Four routines of the example open with a `CHECK` on a selection-screen
      // switch. `SEND_SUMMARY_MAIL` gets two ways past it, because the step before
      // it is guarded too and a reader coming round that one has to be able to
      // skip this one as well.
      expect(bypasses.map((f) => [
        (f.sourceRef as ModdleElement).id,
        (f.targetRef as ModdleElement).id,
        (f.conditionExpression as { body: string }).body,
        traceOf(f)?.bypasses,
      ])).toEqual(BYPASSES[engine]);

      // Every one of them starts where the guarded flow starts and ends where the
      // guarded step leads: a way round the step, not a way out of the process.
      for (const flow of bypasses) {
        const around = elements.find((e) => e.id === traceOf(flow)?.bypasses) as ModdleElement;
        const source = (flow.sourceRef as ModdleElement).id;
        expect(list<ModdleElement>(around.incoming).map((f) => (f.sourceRef as ModdleElement).id)).toContain(source);
        expect(list<ModdleElement>(around.outgoing).map((f) => (f.targetRef as ModdleElement).id))
          .toContain((flow.targetRef as ModdleElement).id);
        // The name is the switch the map draws; the expression ends with it.
        const body = (flow.conditionExpression as { body: string }).body;
        if (engine === '3.5.8') expect(flow.name).toBe(body);
        else expect(body.endsWith(flow.name as string), `${body} ends with ${flow.name}`).toBe(true);
      }
    });
  }

  test(`${LEGACY} — with a switch off the file still leads to the end, and skips exactly one step`, async () => {
    const parsed = await (await moddle()).fromXML(buildBpmnExportFromSource(read(LEGACY), OPTIONS(LEGACY)).xml);
    const roots = list<ModdleElement>(parsed.rootElement.rootElements);
    const process = roots.find((r) => r.$type === 'bpmn:Process') as ModdleElement;
    const elements = list<ModdleElement>(process.flowElements);
    const nodes = elements.filter((e) => e.$instanceOf('bpmn:FlowNode'));
    const flows = elements.filter((e) => e.$type === 'bpmn:SequenceFlow');

    /**
     * What a reader that has only the file reaches, with these switches off.
     *
     * The rule is the one any modeller applies: a flow whose condition asserts a
     * switch that is off cannot be taken, and the negation of such a condition
     * is the way the run takes instead. Nothing here knows about `CHECK`,
     * guards, or this product's own navigation — the point of the test is that
     * the **file** answers, not that our reader is clever.
     */
    const reached = (off: string[]): Set<string> => {
      const asserts = (body: string, name: string) =>
        new RegExp(`(^|[^\\w/])${name}\\s*=\\s*abap_true`, 'i').test(body);
      // A conjunction (engine 3.5.9 writes `NOT ( p_down = abap_true ) AND p_mail = abap_true`) is taken only when
      // every operand may be: each one is read by the same rule.
      const passable = (body: string) => body.split(/\s+AND\s+(?![^(]*\))/i).every((operand) => {
        const negated = /^NOT\s*\(/i.test(operand.trim());
        return off.every((name) => !asserts(operand, name) || negated);
      });
      const onward = new Map<string, ModdleElement[]>();
      for (const flow of flows) {
        const body = (flow.conditionExpression as { body?: string } | undefined)?.body ?? '';
        if (body && !passable(body)) continue;
        const from = (flow.sourceRef as ModdleElement).id as string;
        onward.set(from, [...(onward.get(from) ?? []), flow]);
      }
      const seen = new Set<string>(nodes.filter((e) => e.$type === 'bpmn:StartEvent').map((e) => e.id as string));
      const stack = [...seen];
      while (stack.length) {
        const id = stack.pop() as string;
        for (const flow of onward.get(id) ?? []) {
          const to = (flow.targetRef as ModdleElement).id as string;
          if (seen.has(to)) continue;
          seen.add(to);
          stack.push(to);
        }
      }
      return seen;
    };

    const notReached = (off: string[]) =>
      nodes.filter((n) => !reached(off).has(n.id as string)).map((n) => n.name).sort();

    expect(nodes).toHaveLength(23);
    expect(notReached([]), 'with every switch as the source sets it, the file leads everywhere').toEqual([]);
    // The finding this test exists for: `p_rfc` off used to leave everything
    // after `REMOTE_CREDIT_CHECK` with no way in at all — 31 of the 65 elements
    // of this example, where the program runs 59 of them. One step is skipped.
    expect(notReached(['p_rfc'])).toEqual(['REMOTE_CREDIT_CHECK']);
    expect(notReached(['p_down'])).toEqual(['DOWNLOAD_RESULT_FILE']);
    expect(notReached(['p_alv'])).toEqual(['DISPLAY_ALV']);
    // Two guarded steps in a row, in all four positions of their switches.
    expect(notReached(['p_mail'])).toEqual(['SEND_SUMMARY_MAIL']);
    expect(notReached(['p_down', 'p_mail'])).toEqual(['DOWNLOAD_RESULT_FILE', 'SEND_SUMMARY_MAIL']);
  });

  test('a guarded step at the end of a loop body is skipped back to the loop, not into a dead end', async () => {
    // None of the eight programs has this shape, and it is the one where the
    // way past the switch is a loop-back rather than a forward flow.
    const source = [
      'REPORT zloopguard.',
      "PARAMETERS p_log AS CHECKBOX DEFAULT 'X'.",
      'DATA gt TYPE TABLE OF vbak.',
      'START-OF-SELECTION.',
      '  SELECT * FROM vbak INTO TABLE gt.',
      '  LOOP AT gt INTO vbak.',
      '    PERFORM enrich.',
      '    PERFORM write_log.',
      '  ENDLOOP.',
      '',
      'FORM enrich.',
      '  UPDATE vbak SET erdat = sy-datum.',
      'ENDFORM.',
      '',
      'FORM write_log.',
      '  CHECK p_log = abap_true.',
      '  INSERT zlog FROM vbak.',
      '  UPDATE zlog2 SET a = 1.',
      'ENDFORM.',
    ].join('\n');
    const exported = buildBpmnExportFromSource(source, { processName: 'Loop guard', sourceFileName: 'z.abap' });
    const parsed = await (await moddle()).fromXML(exported.xml);
    expect(parsed.warnings.map((w) => w.message)).toEqual([]);
    const { elements } = countOf(parsed.rootElement);

    const guarded = elements.find((e) => e.name === 'WRITE_LOG') as ModdleElement;
    const into = list<ModdleElement>(guarded.incoming)[0];
    expect((into.conditionExpression as { body: string }).body).toBe('p_log = abap_true');
    // 2.17 (b): what the guarded step leads to is no longer the loop gateway
    // above it but the end of the iteration — the `LOOP AT` is a multi-instance
    // sub-process now, and the last step of its body ends the round. The point
    // of this test is unchanged and it is the reason decision 7 exists: with
    // `p_log` off, `WRITE_LOG` does nothing and the round still finishes, so the
    // file has to carry a second way on. It does.
    const onwards = (list<ModdleElement>(guarded.outgoing)[0].targetRef as ModdleElement);
    expect(onwards.$type).toBe('bpmn:EndEvent');
    expect(onwards.name).toBe('gt');
    const iteration = elements.find((e) => e.name === 'LOOP AT gt') as ModdleElement;
    expect(iteration.$type).toBe('bpmn:SubProcess');

    const bypass = elements.find((e) => e.$type === 'bpmn:SequenceFlow' && traceOf(e)?.reason === 'guard-bypass') as ModdleElement;
    expect((bypass.sourceRef as ModdleElement).id).toBe((into.sourceRef as ModdleElement).id);
    expect((bypass.targetRef as ModdleElement).id).toBe(onwards.id);
    expect((bypass.conditionExpression as { body: string }).body).toBe('NOT ( p_log = abap_true )');
    expect(traceOf(bypass)).toMatchObject({ kind: 'conditional', bypasses: guarded.id as string });
    expect(exported.stats.guardBypasses).toBe(1);
  });

  /* ---------------------------------------------------------------- *
   * `dataByElement` — the associations, without a second parser
   * ---------------------------------------------------------------- */

  for (const file of [LEGACY, PO]) {
    test(`${file} — dataByElement says exactly what the data associations in the file say`, async () => {
      const exported = buildBpmnExportFromSource(read(file), OPTIONS(file));
      const parsed = await (await moddle()).fromXML(exported.xml);
      const { elements } = countOf(parsed.rootElement);

      /** The table behind a `dataStoreReference`, the way a reader of the XML has to find it. */
      const tableOf = (ref: ModdleElement | undefined) => (ref?.dataStoreRef as ModdleElement | undefined)?.name;
      const fromFile: Record<string, { reads: string[]; writes: string[] }> = {};
      for (const element of elements) {
        const reads = list<ModdleElement>(element.dataInputAssociations)
          .map((a) => tableOf(list<ModdleElement>(a.sourceRef)[0])).filter(Boolean) as string[];
        const writes = list<ModdleElement>(element.dataOutputAssociations)
          .map((a) => tableOf(a.targetRef as ModdleElement)).filter(Boolean) as string[];
        if (reads.length || writes.length) fromFile[element.id as string] = { reads, writes };
      }

      expect(Object.keys(fromFile).length, 'the file has no data association at all').toBeGreaterThan(0);
      expect(exported.dataByElement).toEqual(fromFile);
      // Every id is an element of the file, and every table an exported store.
      const stores = new Set(list<ModdleElement>(parsed.rootElement.rootElements)
        .filter((r) => r.$type === 'bpmn:DataStore').map((r) => r.name as string));
      for (const [id, data] of Object.entries(exported.dataByElement)) {
        expect(exported.elementNode[id], `${id} is not a flow node of the file`).toBeDefined();
        for (const table of [...data.reads, ...data.writes]) expect(stores).toContain(table);
      }
    });
  }

  test(`${LEGACY} — error boundary, loop, data stores and the other system`, async () => {
    const parsed = await (await moddle()).fromXML(buildBpmnExportFromSource(read(LEGACY), OPTIONS(LEGACY)).xml);
    const { elements } = countOf(parsed.rootElement);

    const boundary = elements.find((e) => e.$type === 'bpmn:BoundaryEvent' && (e.attachedToRef as ModdleElement).name === 'Z_CREDIT_EXPOSURE_READ');
    expect((boundary?.attachedToRef as ModdleElement).$type).toBe('bpmn:ServiceTask');
    expect(list<ModdleElement>(boundary?.eventDefinitions).map((d) => d.$type)).toEqual(['bpmn:ErrorEventDefinition']);

    // 2.17 (b): a `LOOP AT` over a table is a sequential multi-instance
    // activity, not a gateway the body returns to. `DESIGN.md` §5.8 wrote it
    // that way from the start — *Mehrfach-Instanz, sequenziell* — and until 2.17
    // the code did the opposite.
    const loop = elements.find((e) => e.name === 'LOOP AT gt_orders' && traceOf(e)?.container === 'REMOTE_CREDIT_CHECK') as ModdleElement;
    expect(loop.$type).toBe('bpmn:SubProcess');
    expect(traceOf(loop)?.loopKind).toBe('multi-instance');
    expect(traceOf(loop)?.multiInstance).toBe('true');
    const marker = loop.loopCharacteristics as ModdleElement | undefined;
    expect(marker?.$type).toBe('bpmn:MultiInstanceLoopCharacteristics');
    expect(marker?.isSequential).toBe(true);
    // Nothing flows back into it any more, here or anywhere in the file.
    expect(list<ModdleElement>(loop.incoming).filter((f) => traceOf(f)?.kind === 'loop-back')).toHaveLength(0);
    expect(elements.filter((e) => e.$type === 'bpmn:SequenceFlow' && traceOf(e)?.kind === 'loop-back')).toHaveLength(0);

    // DESIGN.md §5.8: reads VBAK, VBAP, KNA1, KNB1, MARA, MARD; writes ZSD_ORD_RISK, ZSD_LEGACY_LOG.
    const stores = list<ModdleElement>(parsed.rootElement.rootElements).filter((r) => r.$type === 'bpmn:DataStore');
    expect(stores.map((s) => s.name).sort()).toEqual(['KNA1', 'KNB1', 'MARA', 'MARD', 'VBAK', 'VBAP', 'ZSD_LEGACY_LOG', 'ZSD_ORD_RISK']);
    const selectVbak = elements.find((e) => e.name === 'SELECT_ORDERS') as ModdleElement;
    const reads = list<ModdleElement>(selectVbak.dataInputAssociations);
    expect(reads.map((a) => ((list<ModdleElement>(a.sourceRef)[0]).dataStoreRef as ModdleElement).name)).toEqual(['VBAK']);

    // `CALL FUNCTION … DESTINATION` is another system: a pool, and a message
    // flow from the element on the top plane that contains the call.
    const collaboration = list<ModdleElement>(parsed.rootElement.rootElements).find((r) => r.$type === 'bpmn:Collaboration') as ModdleElement;
    const pool = list<ModdleElement>(collaboration.participants).find((p) => !p.processRef) as ModdleElement;
    expect(pool.name).toBe('c_destination');
    const message = list<ModdleElement>(collaboration.messageFlows)[0];
    expect((message.sourceRef as ModdleElement).name).toBe('REMOTE_CREDIT_CHECK');
    expect(traceOf(message)).toMatchObject({ node: 'nd-332-0', lineStart: '401', lineEnd: '411' });
  });

  test(`${PO} — a routine name is never drawn as a table`, async () => {
    const skeleton = buildProcessSkeleton(read(PO));
    const routines = new Set(skeleton.regions.filter((r) => r.kind === 'sub-process').map((r) => r.label));
    const parsed = await (await moddle()).fromXML(buildBpmnExport(skeleton, OPTIONS(PO)).xml);
    const stores = list<ModdleElement>(parsed.rootElement.rootElements).filter((r) => r.$type === 'bpmn:DataStore').map((s) => String(s.name));
    // `CHECK_VENDOR` is a write because it performs `REJECT`, which performs
    // `LOG_APPROVAL`, which inserts into `ZMM_PO_APPR`. The store is the table.
    expect(stores.filter((s) => routines.has(s))).toEqual([]);
    expect(stores).toContain('ZMM_PO_APPR');
  });

  test('a routine performed twice is expanded twice with unique ids, a recursive one stops, a handler with nothing to sit on says so', async () => {
    const post = [
      "  SELECT SINGLE * FROM mara INTO ls_mara WHERE matnr = '1'.",
      "  UPDATE zlog SET x = 'X'.",
      '  IF sy-subrc <> 0.',
      '    MESSAGE e001(zz).',
      '  ENDIF.',
      "  CALL FUNCTION 'Z_NOTIFY'.",
    ];
    const twice = ['REPORT ztwice.', 'START-OF-SELECTION.', '  PERFORM post.', '  PERFORM post.', 'FORM post.', ...post, 'ENDFORM.'].join('\n');
    const recursive = [
      'REPORT zrec.', 'START-OF-SELECTION.', '  PERFORM walk.', 'FORM walk.',
      "  SELECT SINGLE * FROM mara INTO ls_mara WHERE matnr = '1'.",
      '  IF sy-subrc = 0.', '    PERFORM walk.', '  ENDIF.',
      "  UPDATE zlog SET x = 'X'.", "  CALL FUNCTION 'Z_NOTIFY'.", 'ENDFORM.',
    ].join('\n');
    // A protected part that is a calculation draws no step, so the handler has
    // nothing to sit on. It used to be an ADBC call — which draws a step since
    // CR-07, and is asserted as the attached case in `abap-process-skeleton`.
    const handler = [
      'REPORT zcatch.', 'START-OF-SELECTION.', '  TRY.',
      '      lv_rows = lv_rows + 1.',
      '    CATCH cx_sql_exception.', "      WRITE / 'DB_ERROR'.", '  ENDTRY.',
    ].join('\n');
    const parser = await moddle();

    // The expanded reading, pinned to engine 3.0.20; the 3.0.21 one is the next test.
    const a = await parser.fromXML(buildBpmnExportFromSource(twice, { processName: 't', sourceFileName: 't.abap', exporterVersion: ENGINE_3020 }).xml);
    expect(a.warnings.map((w) => w.message)).toEqual([]);
    const subs = countOf(a.rootElement).elements.filter((e) => e.$type === 'bpmn:SubProcess');
    expect(subs.map((s) => s.id)).toEqual(['nd-2-0', 'nd-3-1']);
    const ids = (s: ModdleElement) => list<ModdleElement>(s.flowElements).filter((e) => e.$instanceOf('bpmn:FlowNode')).map((e) => e.id);
    // ADR-054: each copy begins at the start event of the plane, `nd-4-0` on
    // the `FORM post.` line, prefixed like every other element of the copy.
    expect(ids(subs[0])).toEqual(['nd-4-0', 'nd-11-0', 'nd-5-0', 'nd-6-0', 'nd-7-0', 'nd-8-0', 'nd-10-0']);
    expect(ids(subs[1])).toEqual(['nd-3-1__nd-4-0', 'nd-3-1__nd-11-0', 'nd-3-1__nd-5-0', 'nd-3-1__nd-6-0', 'nd-3-1__nd-7-0', 'nd-3-1__nd-8-0', 'nd-3-1__nd-10-0']);
    // The second copy still names the skeleton node it was drawn from.
    expect(traceOf(list<ModdleElement>(subs[1].flowElements)[0])?.node).toBe('nd-4-0');

    const b = await parser.fromXML(buildBpmnExportFromSource(recursive, { processName: 'r', sourceFileName: 'r.abap' }).xml);
    expect(b.warnings.map((w) => w.message)).toEqual([]);
    const call = countOf(b.rootElement).elements.find((e) => e.id === 'nd-6-0') as ModdleElement;
    expect(call.$type).toBe('bpmn:CallActivity');
    expect(traceOf(call)?.fallback).toBe('recursion');

    const c = await parser.fromXML(buildBpmnExportFromSource(handler, { processName: 'h', sourceFileName: 'h.abap' }).xml);
    expect(c.warnings.map((w) => w.message)).toEqual([]);
    const catcher = countOf(c.rootElement).elements.find((e) => e.name === 'cx_sql_exception') as ModdleElement;
    expect(catcher.$type).toBe('bpmn:IntermediateCatchEvent');
    expect(list<ModdleElement>(catcher.eventDefinitions).map((d) => d.$type)).toEqual(['bpmn:ErrorEventDefinition']);
    expect(traceOf(catcher)?.fallback).toBe('unattached-handler');
  });

  test('from engine 3.0.21 a routine performed twice is drawn once; the second call site is a call to it', async () => {
    // Roadmap row "3.0.21 — The BPMN reconstruction stays at the business level": a routine is drawn once, later
    // call sites are call activities (`fallback="drawn-once"`), still anchored on their own `PERFORM` line.
    const post = [
      "  SELECT SINGLE * FROM mara INTO ls_mara WHERE matnr = '1'.",
      "  UPDATE zlog SET x = 'X'.",
      '  IF sy-subrc <> 0.',
      '    MESSAGE e001(zz).',
      '  ENDIF.',
      "  CALL FUNCTION 'Z_NOTIFY'.",
    ];
    const twice = ['REPORT ztwice.', 'START-OF-SELECTION.', '  PERFORM post.', '  PERFORM post.', 'FORM post.', ...post, 'ENDFORM.'].join('\n');
    const parsed = await (await moddle()).fromXML(buildBpmnExportFromSource(twice, { processName: 't', sourceFileName: 't.abap', exporterVersion: '3.0.21' }).xml);
    expect(parsed.warnings.map((w) => w.message)).toEqual([]);
    const elements = countOf(parsed.rootElement).elements;
    const subs = elements.filter((e) => e.$type === 'bpmn:SubProcess');
    expect(subs.map((s) => s.id)).toEqual(['nd-2-0']);
    const ids = (s: ModdleElement) => list<ModdleElement>(s.flowElements).filter((e) => e.$instanceOf('bpmn:FlowNode')).map((e) => e.id);
    expect(ids(subs[0])).toEqual(['nd-4-0', 'nd-11-0', 'nd-5-0', 'nd-6-0', 'nd-7-0', 'nd-8-0', 'nd-10-0']);
    expect(elements.some((e) => String(e.id).startsWith('nd-3-1__'))).toBe(false);
    const call = elements.find((e) => e.id === 'nd-3-1') as ModdleElement;
    expect(call.$type).toBe('bpmn:CallActivity');
    expect(call.name).toBe('POST');
    expect(traceOf(call)).toMatchObject({ node: 'nd-3-1', lineStart: '4', fallback: 'drawn-once' });
  });

  test('a source that performs one routine from everywhere stops expanding at the limit', () => {
    // Ten levels, each routine performing the next twice: 2^10 copies of the
    // last one if nothing stopped it.
    const lines = ['REPORT zfan.', 'START-OF-SELECTION.', '  PERFORM r0.'];
    for (let i = 0; i < 14; i++) {
      lines.push(`FORM r${i}.`, `  PERFORM r${i + 1}.`, `  PERFORM r${i + 1}.`,
        `  SELECT SINGLE * FROM mara INTO ls_mara WHERE matnr = '${i}'.`, `  UPDATE zlog${i} SET x = 'X'.`, 'ENDFORM.');
    }
    lines.push('FORM r14.', "  UPDATE zend SET x = 'X'.", "  CALL FUNCTION 'Z_END'.", "  SELECT SINGLE * FROM mara INTO ls_mara WHERE matnr = 'e'.", "  UPDATE zend2 SET x = 'X'.", 'ENDFORM.');
    // The expanded reading, pinned to engine 3.0.20: it is the one that copies a routine at every call site.
    const exported = buildBpmnExportFromSource(lines.join('\n'), { processName: 'fan', sourceFileName: 'fan.abap', exporterVersion: ENGINE_3020 });
    // The limit is checked before each expansion; the routines already open on
    // the way down still finish, which is at most a depth's worth of nodes more.
    expect(exported.stats.flowNodes).toBeGreaterThan(MAX_NODES / 2);
    expect(exported.stats.flowNodes).toBeLessThanOrEqual(MAX_NODES + 100);
    expect(exported.xml).toContain('fallback="expansion-limit"');
    expect(exported.xml).toContain('not expanded because the diagram reached its size limit');

    // Roadmap row "3.0.21 — The BPMN reconstruction stays at the business level": from engine 3.0.21 each of the
    // fifteen routines is drawn once and the second `PERFORM` of each level is a call to it, so the fan-out never
    // reaches the limit — 15 sub-processes, 14 call activities, 93 flow nodes.
    const business = buildBpmnExportFromSource(lines.join('\n'), { processName: 'fan', sourceFileName: 'fan.abap', exporterVersion: '3.0.21' });
    expect(business.stats).toMatchObject({ flowNodes: 93, sequenceFlows: 77, subProcesses: 15, planes: 16 });
    expect((business.xml.match(/<bpmn:callActivity /g) ?? []).length).toBe(14);
    expect((business.xml.match(/fallback="drawn-once"/g) ?? []).length).toBe(14);
    expect(business.xml).not.toContain('fallback="expansion-limit"');
  });
});

/* ================================================================== *
 * The layout
 * ================================================================== */

test.describe('the automatic layout', () => {
  for (const file of [LEGACY, PO, 'Z_BUSINESS_PARTNER_SYNC.txt']) {
    test(`${file} — left to right, loop-backs go back, nothing drawn on top of anything`, async () => {
      const parsed = await (await moddle()).fromXML(buildBpmnExportFromSource(read(file), OPTIONS(file)).xml);
      for (const diagram of list<ModdleElement>(parsed.rootElement.diagrams)) {
        const plane = diagram.plane as ModdleElement;
        const shapes = new Map<string, { x: number; y: number; width: number; height: number }>();
        const nodes: Array<[string, { x: number; y: number; width: number; height: number }]> = [];
        for (const di of list<ModdleElement>(plane.planeElement)) {
          const element = di.bpmnElement as ModdleElement;
          if (di.$type !== 'bpmndi:BPMNShape') continue;
          const b = di.bounds as { x: number; y: number; width: number; height: number };
          shapes.set(element.id as string, b);
          if (element.$instanceOf('bpmn:FlowNode') && element.$type !== 'bpmn:BoundaryEvent') nodes.push([element.id as string, b]);
        }
        for (const di of list<ModdleElement>(plane.planeElement)) {
          const element = di.bpmnElement as ModdleElement;
          if (element.$type !== 'bpmn:SequenceFlow') continue;
          const s = shapes.get((element.sourceRef as ModdleElement).id as string);
          const t = shapes.get((element.targetRef as ModdleElement).id as string);
          expect(s && t, `${element.id} joins shapes on this plane`).toBeTruthy();
          if (!s || !t) continue;
          if (traceOf(element)?.kind === 'loop-back') expect(t.x, `${element.id} runs back`).toBeLessThanOrEqual(s.x);
          else expect(t.x, `${element.id} runs forward`).toBeGreaterThan(s.x);
          expect(list(di.waypoint).length).toBeGreaterThanOrEqual(2);
        }
        for (let i = 0; i < nodes.length; i++) {
          for (let j = i + 1; j < nodes.length; j++) {
            const [ia, a] = nodes[i];
            const [ib, b] = nodes[j];
            const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
            expect(apart, `${ia} and ${ib} overlap`).toBe(true);
          }
        }
      }
    });
  }

  test(`${LEGACY} — the entries are stacked in the order ABAP runs them`, async () => {
    const parsed = await (await moddle()).fromXML(buildBpmnExportFromSource(read(LEGACY), OPTIONS(LEGACY)).xml);
    const top = list<ModdleElement>(parsed.rootElement.diagrams)[0].plane as ModdleElement;
    const starts = list<ModdleElement>(top.planeElement)
      .filter((d) => (d.bpmnElement as ModdleElement).$type === 'bpmn:StartEvent')
      .map((d) => [(d.bpmnElement as ModdleElement).name, (d.bounds as { y: number }).y] as const)
      .sort((a, b) => a[1] - b[1])
      .map(([name]) => name);
    expect(starts).toEqual(['INITIALIZATION', 'AT SELECTION-SCREEN', 'START-OF-SELECTION', 'END-OF-SELECTION']);
  });
});

/* ================================================================== *
 * bpmn-js opens it — roadmap 2.5 depends on exactly this
 * ================================================================== */

async function importInBpmnJs(page: Page, xml: string): Promise<{ warnings: string[]; roots: string[] }> {
  return page.evaluate(async (text) => {
    type Viewer = {
      importXML: (x: string) => Promise<{ warnings: Array<{ message: string }> }>;
      get: (name: string) => { getRootElements: () => Array<{ id: string }> };
      destroy: () => void;
    };
    const w = window as unknown as { BpmnJS: new (o: object) => Viewer; current?: Viewer };
    w.current?.destroy();
    const viewer = new w.BpmnJS({ container: '#canvas' });
    w.current = viewer;
    const { warnings } = await viewer.importXML(text);
    return {
      warnings: warnings.map((x) => x.message),
      roots: viewer.get('canvas').getRootElements().map((r) => r.id),
    };
  }, xml);
}

test.describe('bpmn-js imports every export without a warning', () => {
  test.beforeEach(async ({ page }) => {
    await page.setContent('<!doctype html><html><body><div id="canvas" style="width:1200px;height:800px"></div></body></html>');
    await page.addScriptTag({ path: join(process.cwd(), 'node_modules/bpmn-js/dist/bpmn-viewer.production.min.js') });
  });

  for (const [file, , , , planesBefore] of SHIPPED) {
    // The export of this release: engine 3.1.0 gives PO one plane more, `REQUEST_APPROVAL` (`SHIPPED_310`).
    const planes = (SHIPPED_310[file] ?? SHIPPED_3021[file])?.[3] ?? planesBefore;
    test(`${file} — ${planes} planes`, async ({ page }) => {
      const exported = buildBpmnExportFromSource(read(file), OPTIONS(file));
      const result = await importInBpmnJs(page, exported.xml);
      expect(result.warnings).toEqual([]);
      expect(result.roots).toHaveLength(planes);
      const missing = await page.evaluate((ids) => {
        const w = window as unknown as { current: { get: (n: string) => { get: (id: string) => unknown } } };
        return ids.filter((id) => !w.current.get('elementRegistry').get(id));
      }, Object.keys(exported.elementNode));
      expect(missing).toEqual([]);
    });
  }

  test('the CR-21 names', async ({ page }) => {
    const exported = buildBpmnExportFromSource(CR21_SOURCE, { processName: CR21_NAME, sourceFileName: 'z_prüfung&co.abap' });
    const result = await importInBpmnJs(page, exported.xml);
    expect(result.warnings).toEqual([]);
  });
});

/* ================================================================== *
 * The documentation stage offers this file, and only this file
 * ================================================================== */

test('the documentation stage exports the skeleton of the signed run, not a model-written flow', () => {
  const page = readFileSync(join(process.cwd(), 'app/(app)/project/[projectId]/documentation/page.tsx'), 'utf8');
  // The generator that interpolated model output into XML is gone, and nothing
  // on the page writes BPMN markup by hand.
  expect(page).not.toContain('generateBPMN');
  expect(page).not.toMatch(/<bpmn:|<bpmndi:/);
  expect(page).toContain("import('@/lib/bpmn/export')");
  // Built from the source whose digest the active run signed, and from nothing else.
  // The handler ends at its own closing brace: the RACI helper of the other
  // exports (`exportRaci`) sits between it and the Confluence export since e8a12456.
  const start = page.indexOf('const downloadBPMN');
  const handler = page.slice(start, page.indexOf('\n  };', start));
  expect(handler).toContain('saveAs(blob, bpmnFileName(');
  // The plain reading the map is drawn from, from the reading worker (owner, 12.10.2026) —
  // byte-equal to buildBpmnExportFromSource with plain names and READING_WRAP
  // (tests/reading-exports-worker.spec.ts), under the same process name as before.
  expect(handler).toContain('readingExportsOffThread(signedSource.source');
  expect(handler).toContain('processName: project?.name || signedSource.fileName');
  expect(handler).toContain('bpmn: { xml }');
  expect(handler).toContain('signedSource');
  expect(handler).not.toMatch(/parsedDoc|parsedBusinessDoc|l3_flow|sop_details|raci/);
  // The source is only the run's while its digest is the one the run signed.
  const guard = page.slice(page.indexOf('const signedSource'), page.indexOf('const downloadBPMN'));
  expect(guard).toContain('sha256Hex(source) !== signed.sha256');
  expect(guard).toContain('project?.activeRunId');
});

/* ---------------------------------------------------------------- *
 * Roadmap 2.15 — the share of purely technical XOR in the file
 * ---------------------------------------------------------------- */

test.describe('roadmap 2.15 — a return code is not an exclusive gateway', () => {
  const TECHNICAL = /\bSY-SUBRC\b|\bSY-TABIX\b|\bIS\s+(?:NOT\s+)?ASSIGNED\b|\bIS\s+(?:NOT\s+)?BOUND\b|\bLINES\s*\(/i;

  /** Exclusive gateways in the export of the eight files, and how many of them only read a return code. */
  function technicalShare(exporterVersion: string): { gateways: number; technical: number } {
    let gateways = 0;
    let technical = 0;
    for (const [file] of SHIPPED) {
      // The map that engine draws, not this release's: the exporter version alone left the skeleton on 3.1.0.
      const skeleton = buildProcessSkeleton(read(file), { engineVersion: exporterVersion });
      const exported = buildBpmnExport(skeleton, { ...OPTIONS(file), exporterVersion });
      const conditions = new Map<string, string[]>();
      for (const edge of skeleton.edges) {
        const own = conditions.get(edge.from) ?? [];
        own.push(edge.condition);
        conditions.set(edge.from, own);
      }
      const byId = new Map(skeleton.nodes.map((n) => [n.id, n]));
      for (const [elementId, nodeId] of Object.entries(exported.elementNode)) {
        if (!exported.xml.includes(`<bpmn:exclusiveGateway id="${elementId}"`)) continue;
        gateways += 1;
        if (byId.get(nodeId)?.kind !== 'gateway') continue;
        const own = (conditions.get(nodeId) ?? []).filter((c) => c.trim());
        if (own.length && own.every((c) => TECHNICAL.test(c))) technical += 1;
      }
    }
    return { gateways, technical };
  }

  test('from engine 3.0.21 6 of 31 exclusive gateways are purely technical — the guard run in PO is one decision', () => {
    // Roadmap row "3.0.21 — The BPMN reconstruction stays at the business level": the two guards of
    // `CHECK_REQUISITION` in PO (L78, L82) become one "2 checks" step and one "2 checks passed" gateway, so the
    // denominator loses one business gateway (32→31). Neither guard reads a return code: the six technical ones stay.
    expect(technicalShare('3.0.21')).toEqual({ gateways: 31, technical: 6 });
  });

  test('from engine 3.1.0 6 of 33 — the phase REQUEST_APPROVAL brings two business decisions, no technical one', () => {
    // `REQUEST_APPROVAL` of PO is a phase from 3.1.0 (`SHIPPED_310`): its `IF p_test = abap_true` (L523) and
    // `IF iv_role = 'DEPT_HEAD'` (L548) are drawn on its plane. Neither reads a return code: the six stay six.
    expect(technicalShare('3.1.0')).toEqual({ gateways: 33, technical: 6 });
  });

  test('6 of 32 exclusive gateways in the eight files are purely technical, from 17 of 52', () => {
    // Engine 3.0.20, pinned: the share 2.15 measured. The 3.0.21 business-level figure is the test above.
    // Counted out of the XML, like every other number in this file, and counted
    // over the whole export rather than over the skeleton: an `exclusiveGateway`
    // is what a reader of the file sees, and `model.ts` draws a loop as one too.
    //
    // 2.15 sets the bar at ≤ 10 % and says that is a setting, not a measured
    // optimum. **It is not reached: 18,8 %** — and 2.17 (b) is why the figure
    // moved, not a new technical gateway. The numerator is the same six it was;
    // the denominator lost the nine `LOOP AT` gateways that were never decisions
    // at all, so 6 of 41 (14,6 %) became 6 of 32 (18,8 %). The old share was the
    // truer-looking one and the more wrong: it counted iterations as decisions
    // and read better for it. The six that are left all fail the
    // rule 2.15 writes, and five of them for one reason — the statement that set
    // `sy-subrc` is not the step in front of the branch (`AUTHORITY-CHECK` and
    // `READ TABLE` draw no node at all, `OPEN DATASET` draws an `output`), so
    // there is no activity whose failure this is. The gap is that, not a
    // condition the fold could not read.
    const { gateways, technical } = technicalShare(ENGINE_3020);
    console.log(`2.15: ${technical} of ${gateways} exclusive gateways in the eight files are purely technical (${(technical / gateways * 100).toFixed(1)} %)`);
    expect(gateways).toBe(32);
    expect(technical).toBe(6);
  });

  test(`${PO} — the error arm leaves a boundary event and keeps the words of the source`, async () => {
    const parsed = await (await moddle()).fromXML(buildBpmnExportFromSource(read(PO), OPTIONS(PO)).xml);
    const { elements } = countOf(parsed.rootElement);

    // `SELECT SINGLE … FROM lfa1` at line 148 and the `IF sy-subrc <> 0.` behind
    // it: one task, one boundary event on it, and the error path leaving the
    // boundary with the condition of the source on it. Before 2.15 this was a
    // task, an exclusive gateway and two arms of a decision nobody takes.
    const boundaries = elements.filter((e) => e.$type === 'bpmn:BoundaryEvent');
    expect(boundaries.length).toBe(8);
    const onRead = boundaries.filter((b) => (b.attachedToRef as ModdleElement)?.$type === 'bpmn:Task');
    expect(onRead.length).toBeGreaterThan(0);

    const withCondition = boundaries.flatMap((b) => list<ModdleElement>(b.outgoing))
      .map((f) => (f.conditionExpression as { body?: string } | undefined)?.body)
      .filter((c): c is string => !!c);
    expect(withCondition.some((c) => /sy-subrc/i.test(c)), 'rule 6: the words stay on the flow').toBe(true);

    // And every one of them sits on an activity — a boundary event that found
    // nothing to attach to would have become an `intermediateCatchEvent`
    // (`model.ts` decision 3), and none did.
    expect(elements.filter((e) => e.$type === 'bpmn:IntermediateCatchEvent')).toHaveLength(0);
    for (const boundary of boundaries) expect(boundary.attachedToRef).toBeTruthy();
  });
});

/* ================================================================== *
 * Roadmap 2.16 — the lanes in the file
 * ================================================================== */

/**
 * `laneSet` came out of `lib/bpmn/` **nullmal** until this step: our maps said
 * what happens and never who does it, while the reference holding of 1.246 SAP
 * diagrams carries 3.711 lanes.
 *
 * Everything here is read back out of the parsed XML by `bpmn-moddle`, like the
 * rest of this file — a `laneSet` this exporter believes in is worth nothing if
 * a real reader drops it, and a `flowNodeRef` that points at an id the file does
 * not contain is worse than no lane at all.
 */
test.describe('roadmap 2.16 — lanes in the exported file', () => {
  test('the 1.000-line example exports two lanes, and both are read back', async () => {
    const { rootElement } = await (await moddle()).fromXML(
      buildBpmnExportFromSource(read(LEGACY), OPTIONS(LEGACY)).xml,
    );
    const { process } = countOf(rootElement);
    const laneSets = list<ModdleElement>(process.laneSets);
    expect(laneSets, 'the process carries exactly one laneSet').toHaveLength(1);
    const lanes = list<ModdleElement>(laneSets[0].lanes);
    // Roadmap 3.0.7 (841a91f9): the run lane is named for the role its evidence
    // proves — `System` here, nobody at the keyboard — not after the token that
    // proved it. Still two lanes; the token stays in the lane's evidence.
    expect(lanes.map((l) => l.name)).toEqual(['System', 'V_VBAK_VKO']);
    const run = traceOf(lanes[0]);
    expect(run?.kind).toBe('system');
    expect(run?.evidence, 'the run lane lost the statement that proves it').toMatch(/UPDATE TASK@\d+/);
  });

  test('every flowNodeRef resolves to a flow node of the same process', async () => {
    // The acceptance of 2.16, and the one a modeller punishes: bpmn-moddle
    // resolves a `flowNodeRef` into the element itself when the id exists and
    // leaves a dangling reference when it does not.
    for (const [file] of SHIPPED) {
      const { rootElement } = await (await moddle()).fromXML(
        buildBpmnExportFromSource(read(file), OPTIONS(file)).xml,
      );
      const { process, elements } = countOf(rootElement);
      const own = new Set(list<ModdleElement>(process.flowElements).map((e) => e.id));
      const known = new Set(elements.map((e) => e.id));
      for (const lane of list<ModdleElement>(process.laneSets).flatMap((s) => list<ModdleElement>(s.lanes))) {
        for (const ref of list<ModdleElement>(lane.flowNodeRefs)) {
          expect(typeof ref, `${file}: ${lane.name} resolves its refs`).toBe('object');
          expect(known.has(ref.id as string), `${file}: ${ref.id} is an element of the file`).toBe(true);
          expect(own.has(ref.id as string), `${file}: ${ref.id} is on the same plane as the laneSet`).toBe(true);
          expect(ref.$instanceOf('bpmn:FlowNode'), `${file}: ${ref.id} is a flow node`).toBe(true);
        }
      }
    }
  });

  test('every lane carries its anchor and its evidence in the Clean-Core.io namespace', async () => {
    const { rootElement } = await (await moddle()).fromXML(
      buildBpmnExportFromSource(read(LEGACY), OPTIONS(LEGACY)).xml,
    );
    const { process } = countOf(rootElement);
    const lanes = list<ModdleElement>(process.laneSets).flatMap((s) => list<ModdleElement>(s.lanes));
    for (const lane of lanes) {
      const trace = traceOf(lane);
      expect(trace, `${lane.name} carries a trace`).toBeTruthy();
      expect(trace?.status).toBe('reconstructed');
      expect(Number(trace?.lineStart), `${lane.name} is anchored`).toBeGreaterThan(0);
      expect(trace?.file).toBe(LEGACY);
    }
    const checker = lanes.find((l) => l.name === 'V_VBAK_VKO') as ModdleElement;
    expect(traceOf(checker)?.kind).toBe('authority');
    // Both checks travel, so a reader can go back to either statement.
    expect(traceOf(checker)?.evidence).toBe('authority:V_VBAK_VKO@197 authority:V_VBAK_VKO@205');
    // §5.8 calls this actor "checker (outside the program)": the lane holds
    // no flow node, because the checker runs none of this program's statements.
    expect(list(checker.flowNodeRefs)).toHaveLength(0);
  });

  test('the run lane holds every element of the top plane, and the file counts them', () => {
    const exported = buildBpmnExportFromSource(read(LEGACY), OPTIONS(LEGACY));
    expect(exported.stats.lanes).toBe(2);
    const model = buildExportModel(buildProcessSkeleton(read(LEGACY)));
    const run = model.lanes[0];
    expect(run.flowNodeRefs).toHaveLength(model.root.nodes.length);
    expect(model.root.nodes.length).toBeGreaterThan(0);
  });

  test('no lane, and no name, where the source proves neither', async () => {
    // A source that draws nothing has no process and therefore no actor. The
    // file then carries no `laneSet` at all rather than an empty band.
    //
    // The probe used to be `Z_ORDER_INTEGRITY_CHECK.txt`; since 2.14 that file
    // has an entry point and a lane. An interface is the case that stays empty
    // on purpose — it declares methods and runs nothing, which the engine calls
    // "not applicable" rather than an empty result.
    const source = [
      'INTERFACE zif_cc_route PUBLIC.',
      '  METHODS determine IMPORTING iv_amount TYPE p',
      '                    CHANGING cv_route TYPE string.',
      'ENDINTERFACE.',
    ].join('\n');
    expect(buildProcessSkeleton(source).nodes).toEqual([]);
    const { rootElement } = await (await moddle()).fromXML(
      buildBpmnExportFromSource(source, OPTIONS('zif_cc_route.intf.abap')).xml,
    );
    const { process } = countOf(rootElement);
    expect(list(process.laneSets)).toHaveLength(0);
  });
});


/* ---------------------------------------------------------------- *
 * Roadmap 2.17 — DESIGN.md §5.8 and the file in agreement
 * ---------------------------------------------------------------- */

test.describe('roadmap 2.17 — the palette rows the file did not have', () => {
  const PARALLEL = [
    'REPORT z_parallel.',
    'DATA gv_done TYPE i.',
    'START-OF-SELECTION.',
    "  CALL FUNCTION 'Z_CC_PRICE' STARTING NEW TASK 'T1'",
    '    PERFORMING on_end ON END OF TASK.',
    "  CALL FUNCTION 'Z_CC_STOCK' STARTING NEW TASK 'T2'",
    '    PERFORMING on_end ON END OF TASK.',
    '  WAIT UNTIL gv_done >= 2.',
    "  WRITE / 'both back'.",
    'FORM on_end USING p_task TYPE clike.',
    "  RECEIVE RESULTS FROM FUNCTION 'Z_CC_PRICE'.",
    '  gv_done = gv_done + 1.',
    'ENDFORM.',
  ].join('\n');

  test('(a) the parallel probe is a fork, two service tasks and a join in the file', async () => {
    const exported = buildBpmnExportFromSource(PARALLEL, { processName: 'Parallel', sourceFileName: 'p.abap' });
    const parsed = await (await moddle()).fromXML(exported.xml);
    expect(parsed.warnings.map((w) => w.message)).toEqual([]);
    const { elements } = countOf(parsed.rootElement);

    const gateways = elements.filter((e) => e.$type === 'bpmn:ParallelGateway');
    expect(gateways.map((g) => [g.name, g.gatewayDirection])).toEqual([
      ['STARTING NEW TASK', 'Diverging'],
      ['WAIT UNTIL gv_done >= 2', 'Converging'],
    ]);
    const [fork, join] = gateways;
    const branches = list<ModdleElement>(fork.outgoing).map((f) => f.targetRef as ModdleElement);
    expect(branches.map((b) => [b.$type, b.name])).toEqual([
      ['bpmn:ServiceTask', 'Z_CC_PRICE'],
      ['bpmn:ServiceTask', 'Z_CC_STOCK'],
    ]);
    expect(list<ModdleElement>(join.incoming).map((f) => (f.sourceRef as ModdleElement).id).sort())
      .toEqual(branches.map((b) => b.id as string).sort());

    // Not a decision: no arm of either gateway carries a condition, and both
    // carry an anchor like every other element of the file.
    for (const gateway of gateways) {
      for (const flow of list<ModdleElement>(gateway.outgoing)) {
        expect(flow.conditionExpression).toBeUndefined();
      }
      expect(Number(traceOf(gateway)?.lineStart)).toBeGreaterThan(0);
      expect(traceOf(gateway)?.status).toBe('reconstructed');
    }
    // A parallel gateway is never reported as a decision without a condition —
    // `lib/process-hints.ts` excludes the tag by definition.
    expect(exported.xml).not.toContain('<bpmn:exclusiveGateway');
  });

  test('(a) without WAIT UNTIL the file carries a fork and no join', async () => {
    const source = PARALLEL.replace('  WAIT UNTIL gv_done >= 2.' + '\n', '');
    const exported = buildBpmnExportFromSource(source, { processName: 'Parallel', sourceFileName: 'p.abap' });
    const parsed = await (await moddle()).fromXML(exported.xml);
    expect(parsed.warnings.map((w) => w.message)).toEqual([]);
    const gateways = countOf(parsed.rootElement).elements.filter((e) => e.$type === 'bpmn:ParallelGateway');
    expect(gateways.map((g) => g.gatewayDirection)).toEqual(['Diverging']);
  });

  test('(b) every LOOP AT in the eight files is a multi-instance activity, and no flow goes back', async () => {
    let markers = 0;
    let loopElements = 0;
    for (const [file] of SHIPPED) {
      const exported = buildBpmnExportFromSource(read(file), OPTIONS(file));
      const parsed = await (await moddle()).fromXML(exported.xml);
      expect(parsed.warnings.map((w) => w.message), file).toEqual([]);
      const { elements } = countOf(parsed.rootElement);
      for (const element of elements) {
        if (traceOf(element)?.kind !== 'loop') continue;
        loopElements += 1;
        // Every one of them: §5.8's *Mehrfach-Instanz, sequenziell*, on an
        // activity — a sub-process where the body draws something, a task where
        // it draws nothing.
        expect(['bpmn:SubProcess', 'bpmn:Task'], `${file} ${String(element.name)}`).toContain(element.$type);
        const marker = element.loopCharacteristics as ModdleElement | undefined;
        expect(marker?.$type, `${file} ${String(element.name)}`).toBe('bpmn:MultiInstanceLoopCharacteristics');
        expect(marker?.isSequential).toBe(true);
        markers += 1;
      }
      // Not one loop-back flow is left in any of the eight files.
      expect(elements.filter((e) => e.$type === 'bpmn:SequenceFlow' && traceOf(e)?.kind === 'loop-back'), file)
        .toHaveLength(0);
    }
    // Measured: fourteen loop elements reach the files over the eight programs
    // and every one of them carries the marker. The skeleton holds 17 — the
    // other three sit in a routine performed from more than one place, whose
    // later instances share the count, or in code no entry point reaches, which
    // §5.8 names under the map rather than drawing.
    console.log(`2.17: ${markers} multi-instance activities of ${loopElements} loop elements in the eight files`);
    expect(loopElements).toBe(14);
    expect(markers).toBe(14);
  });

  test('(b) a loop the body leaves is still an exclusive gateway with a cycle', async () => {
    const source = [
      'REPORT z_cycle.',
      'START-OF-SELECTION.',
      '  LOOP AT gt_orders INTO ls_order.',
      '    UPDATE vbak SET loekz = 1.',
      '    CHECK ls_order-netwr > 100.',
      '    INSERT zlog FROM ls_order.',
      '  ENDLOOP.',
    ].join('\n');
    const exported = buildBpmnExportFromSource(source, { processName: 'Cycle', sourceFileName: 'c.abap' });
    const parsed = await (await moddle()).fromXML(exported.xml);
    expect(parsed.warnings.map((w) => w.message)).toEqual([]);
    const { elements } = countOf(parsed.rootElement);
    const loop = elements.find((e) => traceOf(e)?.kind === 'loop') as ModdleElement;
    expect(loop.$type).toBe('bpmn:ExclusiveGateway');
    expect(loop.loopCharacteristics).toBeUndefined();
    expect(elements.some((e) => e.$type === 'bpmn:SequenceFlow' && traceOf(e)?.kind === 'loop-back')).toBe(true);
  });

  test('(b) the 1.000-line example carries no "gateway without a condition" any more', () => {
    // The finding that decided 2.17 (b), measured the way the product measures
    // it: our own rule fired six times on our own reconstruction, and all six
    // were `LOOP AT` gateways. The rule was not silenced — the gateway stopped
    // being drawn, so there is nothing left for it to report.
    const exported = buildBpmnExportFromSource(read(LEGACY), OPTIONS(LEGACY));
    const parsed = parseBpmn(exported.xml);
    const labels = new Map(parsed.elements.map((element) => [element.id, element.name]));
    const hints = cleanCoreHints({ xml: exported.xml, labels });
    const byRule = countHints(hints).byRule;
    expect(byRule.get(GATEWAY_WITHOUT_CONDITION) ?? 0).toBe(0);
  });
});

/* ================================================================== *
 * ADR-054 — start events in sub-processes, one end per early exit
 * ================================================================== */

test.describe('ADR-054 — the events are valid BPMN, survive a round trip and never overlap', () => {
  const EARLY = [
    'REPORT zadr054_export.',
    'START-OF-SELECTION.',
    '  PERFORM release_order.',
    'FORM release_order.',
    '  SELECT SINGLE * FROM vbak INTO @DATA(ls_vbak) WHERE vbeln = @p_vbeln.',
    '  IF ls_vbak-lifsk IS NOT INITIAL.',
    '    RETURN.',
    '  ENDIF.',
    '  CHECK ls_vbak-netwr > 0.',
    "  UPDATE vbak SET lifsk = ' ' WHERE vbeln = @p_vbeln.",
    "  CALL FUNCTION 'Z_NOTIFY_SALES'.",
    'ENDFORM.',
  ].join('\n');

  test('a sub-process holds its start event and one end event per way out', async () => {
    const parser = await moddle();
    const parsed = await parser.fromXML(buildBpmnExportFromSource(EARLY, OPTIONS('zadr054.abap')).xml);
    expect(parsed.warnings.map((w) => w.message)).toEqual([]);
    const { elements } = countOf(parsed.rootElement);
    const sub = elements.find((e) => e.$type === 'bpmn:SubProcess' && e.name === 'RELEASE_ORDER') as ModdleElement;
    const inside = list<ModdleElement>(sub.flowElements);
    expect(inside.filter((e) => e.$type === 'bpmn:StartEvent').map((e) => traceOf(e)?.lineStart)).toEqual(['4']);
    const ends = inside.filter((e) => e.$type === 'bpmn:EndEvent');
    // The `RETURN` ends on its own line; the leaving `CHECK` is a conditional
    // flow (§5.8) and goes to the normal end, carrying its negated condition.
    expect(ends.map((e) => [e.name, traceOf(e)?.lineStart, traceOf(e)?.early ?? null])).toEqual([
      ['RELEASE_ORDER', '12', null],
      ['RELEASE_ORDER (RETURN)', '7', 'true'],
    ]);
    const into = (end: ModdleElement) => list<ModdleElement>(end.incoming)
      .map((f) => (f.conditionExpression as { body?: string } | undefined)?.body ?? null);
    expect(into(ends[1])).toEqual(['ls_vbak-lifsk IS NOT INITIAL']);
    expect(into(ends[0])).toContain('NOT ( ls_vbak-netwr > 0 )');
  });

  test('the file survives a round trip through bpmn-moddle, events included', async () => {
    const parser = await moddle();
    for (const file of [LEGACY, PO]) {
      const first = await parser.fromXML(buildBpmnExportFromSource(read(file), OPTIONS(file)).xml);
      const { xml } = await parser.toXML(first.rootElement);
      const second = await parser.fromXML(xml);
      expect(second.warnings.map((w) => w.message), file).toEqual([]);
      const types = (definitions: ModdleElement) => countOf(definitions).elements
        .filter((e) => e.$type === 'bpmn:StartEvent' || e.$type === 'bpmn:EndEvent')
        .map((e) => `${e.$type} ${e.id} ${traceOf(e)?.early ?? ''}`);
      expect(types(second.rootElement), file).toEqual(types(first.rootElement));
    }
  });

  test('no start or end event overlaps another shape on its plane', async () => {
    const parser = await moddle();
    for (const file of [...SHIPPED.map((row) => row[0]), 'zadr054.abap']) {
      const source = file === 'zadr054.abap' ? EARLY : read(file);
      const parsed = await parser.fromXML(buildBpmnExportFromSource(source, OPTIONS(file)).xml);
      for (const diagram of list<ModdleElement>(parsed.rootElement.diagrams)) {
        const shapes = list<ModdleElement>((diagram.plane as ModdleElement).planeElement)
          .filter((d) => d.$type === 'bpmndi:BPMNShape')
          .map((d) => ({ element: d.bpmnElement as ModdleElement, b: d.bounds as { x: number; y: number; width: number; height: number } }))
          .filter((s) => s.element.$instanceOf('bpmn:FlowNode') && s.element.$type !== 'bpmn:BoundaryEvent');
        for (const event of shapes.filter((s) => /^bpmn:(?:Start|End)Event$/.test(s.element.$type))) {
          for (const other of shapes) {
            if (other === event) continue;
            const apart = event.b.x + event.b.width <= other.b.x || other.b.x + other.b.width <= event.b.x
              || event.b.y + event.b.height <= other.b.y || other.b.y + other.b.height <= event.b.y;
            expect(apart, `${file}: ${event.element.id} overlaps ${other.element.id}`).toBe(true);
          }
        }
      }
    }
  });
});
