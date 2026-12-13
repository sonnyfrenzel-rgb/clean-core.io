import type { CustomerTexts } from '../abap/customer-texts';
import { buildProcessSkeleton, skeletonReadFor, type ProcessSkeleton, type SkeletonNode } from '../abap/process-skeleton';
import { buildProcessFacts } from '../abap/process-facts';
import type { ProvenanceValue } from '../provenance';
import { APP_VERSION } from '../version';
import { engineReads3021Apply } from '../abap/engine-reads-3021-gate';
import { engineReads310Apply } from '../abap/engine-reads-310-gate';
import { engineReads359Apply } from '../abap/engine-reads-359-gate';
import { anchorText, flowText, layoutModel, NOTE_W, type Bounds, type Direction, type PlaneLayout, type Point } from './layout';

/** Columns per row on a reading surface (workspace, landing, download): wide levels wrap. */
export const READING_WRAP = 6;
import { plainLabels } from '../abap/plain-language';
import {
  buildExportModel,
  isMultiInstanceLoop,
  type ExportContainer,
  type ExportModel,
  type ExportModelOptions,
  type ExportNode,
} from './model';
import { el, serialize, textEl, type XmlElement } from './xml';
import { readingExportsKey } from './reading-key';
import { aiMarkingField, aiMarkingStatement, aiModelWords, aiOriginOf, withAiMarking, type AiAuthorship } from '../ai-marking';
import { applyNaming, namingContextOf, type NamingContext, type NamingOrigin, type ProcessNamingRecord } from '../process-naming';

/**
 * BPMN 2.0 XML out of the process skeleton — roadmap 2.6.
 *
 * Deterministic and without a model: the same source gives byte-identical XML.
 * What is in the file and what is not:
 *
 * - **Every flow node carries a trace** in the Clean-Core.io namespace under
 *   `extensionElements`: the skeleton node, the file, the line range, and the
 *   status. The status is `reconstructed` and nothing else — *confirmed* is an
 *   account's word (roadmap 3.5) and *proven* is evidence, and this file is
 *   neither. An element without a line range carries a visible text annotation
 *   saying so, because extension elements are invisible in every modeller.
 * - **The process says what it is**, in its documentation and in a note on the
 *   diagram: reconstructed from code, not confirmed, not evidence of how the
 *   process runs — and what the skeleton read but did not draw.
 * - **No claim about a target tool.** The file is BPMN 2.0 XML. Whether SAP
 *   Signavio keeps foreign extension elements is roadmap 4.3, with a real
 *   workspace.
 */

export const CC_NAMESPACE = 'https://clean-core.io/schema/bpmn/reconstruction/1';

const STATUS: ProvenanceValue = 'reconstructed';

export interface BpmnExportOptions {
  /** The name of the process — a project name, typed by a person, escaped like everything else. */
  processName: string;
  /** The file the signed run analysed (`inputFingerprint.fileName`). */
  sourceFileName: string;
  /**
   * Recorded as `exporterVersion`. Defaults to this release. It is also the engine the map is drawn for: from 3.0.21
   * (`ENGINE_READS_3021_FROM`) at the business level — a routine drawn once, a run of guard checks as one step
   * (`ExportModelOptions.businessLevel`).
   */
  exporterVersion?: string | null;
  /**
   * `plain` names every element for a business reader (`lib/abap/plain-language.ts`,
   * deterministic, provenance `reconstructed`) and labels every branch; the
   * source token travels in the trace and the documentation. `technical` (the
   * default) names elements by the token itself.
   */
  names?: 'plain' | 'technical';
  /** The ABAP source — lets plain names read declarations and message texts. */
  source?: string;
  /**
   * 3.1.0 (H5b, owner decision 06.11.2026): the project's own dictionary texts from its abapGit upload
   * (`GET /api/projects/{id}/customer-texts`) — the first source of words for the plain file, each marked
   * "Customer text" in the element's documentation. Read only from engine 3.1.0 on.
   */
  customerTexts?: CustomerTexts | null;
  /** Layout direction. Default left to right. */
  direction?: Direction;
  /** Most columns in one row before a band continues below (`LayoutOptions.wrap`). */
  wrap?: number;
  /** Per plane, in place of `wrap` (`LayoutOptions.wrapOf`) — the phone's view only, never a file. */
  wrapOf?: (containerId: string) => number | undefined;
  /** Width of a plane's note (`LayoutOptions.noteWidth`) — the phone's view only, never a file. */
  noteWidth?: number;
  /**
   * 3.0.21 (acceptance test T08): element names a language model wrote — the business names of roadmap 2.4, keyed by
   * skeleton node id — and who wrote them, as recorded. An element named from here carries
   * `<cc:origin value="ai" ai_provider="…" ai_model="…"/>` in its `extensionElements`; the file then carries the AI
   * marking as its header comment and as `cc:aiMarking` in the process's extension elements, and its documentation
   * no longer says "without a language model". Every other element stays unmarked: absence is the engine's. Without
   * this option the file is byte-identical to what it was.
   */
  aiNames?: { names: Readonly<Record<string, string>>; authorship: AiAuthorship };
  /**
   * 3.0.21 (owner decision 23.10.2026): the project's stored business names (`GET /api/projects/{id}/process-naming`,
   * roadmap 2.4) for a download. Read by {@link buildBpmnExportFromSource} and {@link buildReadingExports}, which turn
   * it into `aiNames` with the provider and model of the receipt the server verified when it stored the names
   * ({@link aiNamesOfNaming}) — never a name written here. A naming made for another reading of the source applies to
   * nothing, and the file stays the engine's. `buildBpmnExport` itself reads only `aiNames`. Only a plain file
   * (`names: 'plain'`) takes it: the technical file stays byte for byte the engine's, for a clean round trip with
   * SAP Signavio (owner decision 23.10.2026).
   */
  naming?: ProcessNamingRecord | null;
}

export interface BpmnExportStats {
  /** Flow nodes of every kind, on every plane (events, gateways, activities). */
  flowNodes: number;
  sequenceFlows: number;
  /** `subProcess` elements — each one a plane of its own. */
  subProcesses: number;
  /** BPMN diagrams: the top plane plus one per sub-process. */
  planes: number;
  dataStores: number;
  pools: number;
  messageFlows: number;
  /** Sequence flows that go around a folded run switch (`model.ts` decision 7). */
  guardBypasses: number;
  /** Lanes in the top-level process — roadmap 2.16. */
  lanes: number;
  /** Flow nodes with a line range, and flow nodes visibly without one. */
  anchored: number;
  unanchored: number;
  /**
   * Release 3.5.9 (external review A4-5): connections the layout found no way for (`PlaneLayout.unrouted`), on every
   * plane. Zero on a clean drawing; above it the file says so in `cc:reconstruction@unroutedConnections`.
   */
  unrouted?: number;
}

/** The tables one element reads and writes, upper-cased, in the order the model holds them. */
export interface ElementData {
  reads: string[];
  writes: string[];
}

export interface BpmnExport {
  xml: string;
  /** Element id in the XML → the skeleton node it was drawn from. For 2.5's click-to-code. */
  elementNode: Record<string, string>;
  /**
   * Element id in the XML → the tables it reads and writes.
   *
   * The same source the `dataStore`s and their associations in the file come
   * from — `ExportNode.reads`/`writes`, which `model.ts` follows down a chain of
   * collapsed call sites to the statement. It is here because the association
   * itself does not survive a reader: in BPMN a `dataInputAssociation` points at
   * a `dataStoreReference` by id, through a `<bpmn:sourceRef>` that holds text,
   * so a screen that wants "what does this step touch" would have to parse the
   * XML a second time to find out. An entry exists only for an element that
   * touches at least one table.
   */
  dataByElement: Record<string, ElementData>;
  stats: BpmnExportStats;
}

/**
 * The engine a reading is drawn for (since 3.5.0): the run's (`exporterVersion`); `null`, a
 * run signed before the engine stamp existed, reads as the oldest engine, as `engineVersionOfProject` says and every
 * gate reads it; absent, this release. Before, `null` fell back to this release, so the map and the file of an
 * unstamped run were drawn by an engine that never signed it.
 */
function readingEngineOf(options: { exporterVersion?: string | null }): string | null {
  return options.exporterVersion === undefined ? APP_VERSION : options.exporterVersion;
}

/** The engine a file records: the run's, `unstamped` for a run without a stamp, this release when absent. */
function recordedEngineOf(options: { exporterVersion?: string | null }): string {
  return options.exporterVersion === null ? 'unstamped' : options.exporterVersion ?? APP_VERSION;
}

/** The export API. `skeleton` is `buildProcessSkeleton(source)` of the source the signed run analysed. */
export function buildBpmnExport(skeleton: ProcessSkeleton, options: BpmnExportOptions): BpmnExport {
  const version = readingEngineOf(options);
  const model = buildExportModel(skeleton, options.names === 'plain'
    ? businessLevelOf(skeleton, options.source, version, options.customerTexts)
    : { businessLevel: engineReads3021Apply(version), exactBranches: engineReads359Apply(version) });
  const nodes = model.containers.flatMap((c) => c.nodes);
  const anchored = nodes.filter((n) => n.source.anchor).length;
  // Before the layout, so a model-written name is measured as the name it is.
  const aiNamed = applyAiNames(nodes, options.aiNames);
  const ai = aiNamed.size > 0 && options.aiNames ? { authorship: options.aiNames.authorship, count: aiNamed.size } : null;
  model.root.annotations.unshift({
    id: 'note-reconstruction',
    text: reconstructionNote(options, anchored, nodes.length, ai),
  });
  const layout = layoutModel(model, { direction: options.direction, wrap: options.wrap, wrapOf: options.wrapOf, noteWidth: options.noteWidth });
  const unrouted = [...layout.planes.values()].reduce((n, plane) => n + (plane.unrouted?.length ?? 0), 0);

  const elementNode: Record<string, string> = {};
  const dataByElement: Record<string, ElementData> = {};
  for (const node of nodes) {
    elementNode[node.id] = node.source.id;
    if (node.reads.length || node.writes.length) {
      dataByElement[node.id] = { reads: [...node.reads], writes: [...node.writes] };
    }
  }

  const collaboration = model.pools.length
    ? el('bpmn:collaboration', [['id', 'collaboration']], [
      el('bpmn:participant', [['id', 'participant-program'], ['name', options.processName], ['processRef', 'process']]),
      ...model.pools.map((pool) => el('bpmn:participant', [['id', pool.id], ['name', pool.destination]], [
        el('bpmn:extensionElements', [], [trace({ kind: 'foreign-system' })]),
      ])),
      ...model.messages.map((message) => el('bpmn:messageFlow', [
        ['id', message.id], ['sourceRef', message.sourceId], ['targetRef', message.poolId],
      ], [
        el('bpmn:extensionElements', [], [nodeTrace(message.call, options.sourceFileName, { calls: message.calls })]),
      ])),
    ])
    : null;

  const process = el('bpmn:process', [
    ['id', 'process'], ['name', options.processName], ['isExecutable', 'false'],
  ], [
    textEl('bpmn:documentation', processDocumentation(skeleton, model, options, anchored, nodes.length, ai)),
    el('bpmn:extensionElements', [], [...(ai ? [aiMarkingElement(ai, options)] : []), el('cc:reconstruction', [
      ['status', STATUS],
      ['file', options.sourceFileName],
      ['engine', recordedEngineOf(options)],
      ['anchored', anchored],
      ['unanchored', nodes.length - anchored],
      ['unreachedRoutines', skeleton.notDrawn.unreached.length],
      ['unreachedLines', skeleton.notDrawn.unreachedLines],
      ['technicalHelpers', skeleton.notDrawn.technicalHelpers.length],
      ['cloneGroups', skeleton.notDrawn.clones.length],
      ['notes', skeleton.notes.length],
      ['lanes', model.lanes.length],
      // Written only when the drawing is not whole, so every clean file keeps its bytes.
      ['unroutedConnections', unrouted > 0 ? unrouted : undefined],
    ])]),
    // Roadmap 2.16. Before the flow elements, because that is the order the
    // BPMN 2.0 schema fixes for `tProcess`: laneSet*, then flowElement*.
    ...laneSet(model, options),
    ...containerContent(model.root, options, aiNamed),
  ]);

  const definitions = el('bpmn:definitions', [
    ['xmlns:bpmn', 'http://www.omg.org/spec/BPMN/20100524/MODEL'],
    ['xmlns:bpmndi', 'http://www.omg.org/spec/BPMN/20100524/DI'],
    ['xmlns:dc', 'http://www.omg.org/spec/DD/20100524/DC'],
    ['xmlns:di', 'http://www.omg.org/spec/DD/20100524/DI'],
    ['xmlns:xsi', 'http://www.w3.org/2001/XMLSchema-instance'],
    ['xmlns:cc', CC_NAMESPACE],
    ['id', 'definitions'],
    ['targetNamespace', 'https://clean-core.io/bpmn'],
    ['exporter', 'Clean-Core.io'],
    ['exporterVersion', options.exporterVersion ?? APP_VERSION],
  ], [
    ...model.stores.map((store) => el('bpmn:dataStore', [['id', store.id], ['name', store.table]], [
      el('bpmn:extensionElements', [], [trace({ table: store.table, namespace: tableNamespace(store.table) })]),
    ])),
    ...(collaboration ? [collaboration] : []),
    process,
    ...diagrams(model, layout.planes, layout.participant),
  ]);

  const xml = serialize(definitions);
  return {
    // The file-level marking, after the XML declaration (`withAiMarking` keeps it first).
    xml: ai ? withAiMarking('process.bpmn', xml, aiMarkingStatement(ai.authorship, options.exporterVersion ?? APP_VERSION)) : xml,
    elementNode,
    dataByElement,
    stats: {
      flowNodes: nodes.length,
      sequenceFlows: model.containers.reduce((n, c) => n + c.flows.length, 0),
      subProcesses: nodes.filter((n) => n.tag === 'subProcess').length,
      planes: 1 + nodes.filter((n) => n.tag === 'subProcess').length,
      dataStores: model.stores.length,
      pools: model.pools.length,
      messageFlows: model.messages.length,
      guardBypasses: model.containers.reduce((n, c) => n + c.flows.filter((f) => f.bypassOf).length, 0),
      lanes: model.lanes.length,
      anchored,
      unanchored: nodes.length - anchored,
      unrouted,
    },
  };
}

/**
 * The model options of the plain reading — the map a business reader sees — as the engine `engineVersion` draws it:
 * plain labels, from 3.0.21 the business level, from 3.1.0 the labels in business language and technique one level
 * down (`ENGINE_READS_310_FROM`). One function, so the file, the workspace map and the readability measure
 * (`tests/helpers/business-readability.ts`) read the same thing.
 */
export function businessLevelOf(
  skeleton: ProcessSkeleton,
  source: string | undefined,
  engineVersion: string | null,
  /** 3.1.0 (H5b): the project's customer texts — the first source of words, read only from that engine on. */
  customerTexts?: CustomerTexts | null,
): ExportModelOptions {
  return {
    labels: plainLabels(skeleton, source, { engineVersion, ...(customerTexts ? { customerTexts } : {}) }),
    businessLevel: engineReads3021Apply(engineVersion),
    foldTechnique: engineReads310Apply(engineVersion),
    readsObjects: engineReads310Apply(engineVersion),
    exactBranches: engineReads359Apply(engineVersion),
  };
}

/** The same, for a caller that holds the source rather than the skeleton. */
export function buildBpmnExportFromSource(source: string, options: BpmnExportOptions): BpmnExport {
  const { naming, ...rest } = options;
  // The technical file is the engine's alone (owner decision 23.10.2026): a naming applies to the plain file only.
  const engine = { engineVersion: readingEngineOf(rest) };
  if (!naming || rest.names !== 'plain') return buildBpmnExport(buildProcessSkeleton(source, engine), { source, ...rest });
  // The naming context reads the same skeleton (`buildProcessSkeletonFrom` of the same facts), so it is read once —
  // unless the run's engine draws another map than this release (`skeletonReadFor`).
  const context = namingContextOf(source, engine);
  const aiNames = aiNamesOfNaming(context, naming);
  const skeleton = skeletonReadFor(context.skeleton, () => buildProcessFacts(source), engine.engineVersion);
  return buildBpmnExport(skeleton, { source, ...rest, ...(aiNames ? { aiNames } : {}) });
}

/** Who wrote a stored naming, as the receipt the server verified says — nothing more, nothing assumed. */
export function authorshipOfNaming(origin: NamingOrigin): AiAuthorship {
  return {
    provider: origin.provider || null,
    modelId: origin.modelId || null,
    byok: typeof origin.byok === 'boolean' ? origin.byok : null,
    generatedAt: Number.isFinite(origin.issuedAt) ? new Date(origin.issuedAt).toISOString() : null,
    appVersion: null,
  };
}

/**
 * The `aiNames` of a stored naming: the business names that still apply to this reading (`applyNaming` — same
 * digest, same technical name), keyed by skeleton node id, with the authorship of the naming's receipt. `undefined`
 * when nothing applies — no naming, a stale one, or one whose names all fell away — so the file stays the engine's.
 */
export function aiNamesOfNaming(
  context: NamingContext,
  record: ProcessNamingRecord | null | undefined,
): BpmnExportOptions['aiNames'] | undefined {
  const named = applyNaming(context, record);
  if (named.state !== 'named' || !named.origin) return undefined;
  const names: Record<string, string> = {};
  for (const node of named.nodes) if (node.businessName) names[node.id] = node.businessName;
  if (Object.keys(names).length === 0) return undefined;
  return { names, authorship: authorshipOfNaming(named.origin) };
}

/**
 * The two files a reading surface draws from — the workspace map, the demo,
 * the download: plain names, report events as one flow, wide levels wrapped;
 * and beside it the technical file the "Technical names" switch shows. One
 * function, so the hook, the demo and the specs build exactly the same thing.
 */
export function buildReadingExports(
  source: string,
  options: Pick<BpmnExportOptions, 'processName' | 'sourceFileName' | 'exporterVersion' | 'naming' | 'customerTexts'>,
): { bpmn: BpmnExport; technical: BpmnExport } {
  // The same source and options always give the same reading, and laying out a
  // large program takes seconds: the map, the process summary and every tool of
  // the workspace ask for it again (owner, 11.10.2026 — a 2,000-line program
  // froze each page it opened). The last few are kept; callers only read them.
  const key = readingExportsKey(source, options);
  const hit = readingCache.get(key);
  if (hit) return hit;
  const { naming, ...base } = options;
  // A stored naming (a download, 3.0.21) puts the model's names on the plain file, marked; the technical file is the
  // code's own tokens and stays so.
  const engineVersion = readingEngineOf(options);
  const context = naming ? namingContextOf(source, { engineVersion }) : null;
  const skeleton = context
    ? skeletonReadFor(context.skeleton, () => buildProcessFacts(source), engineVersion)
    : buildProcessSkeleton(source, { engineVersion });
  const aiNames = context ? aiNamesOfNaming(context, naming) : undefined;
  const out = {
    bpmn: buildBpmnExport(skeleton, { ...base, source, names: 'plain', wrap: READING_WRAP, ...(aiNames ? { aiNames } : {}) }),
    technical: buildBpmnExport(skeleton, { ...base, source, wrap: READING_WRAP }),
  };
  if (readingCache.size >= 4) readingCache.delete(readingCache.keys().next().value as string);
  readingCache.set(key, out);
  return out;
}

const readingCache = new Map<string, { bpmn: BpmnExport; technical: BpmnExport }>();

/** Columns per row of a level the phone's view narrows, and the fewest it goes to. */
export const PHONE_WRAP = 3;
export const PHONE_MIN_WRAP = 2;

/**
 * The phone's view of a reading map (ADR-072, amended 04.10.2026).
 *
 * A level drawn with {@link READING_WRAP} columns can be far wider than a card
 * on a phone: the main path of Z_MM_PO_APPROVAL is some 1,350 units, and a
 * phone's floor of 40 % shows about 650 of them. Each level wider than
 * `fitWidth` is laid out again with fewer columns per row — three, or two
 * where three cannot fit — and the plane's note is no wider than the card.
 *
 * **A view, never a file.** The result is the same process as `readingXml` —
 * the same elements, ids, names, flows, traces and documentation; only the
 * diagram interchange (`bpmndi`) differs — and it is built for the canvas on a
 * phone and nowhere else. Nothing exported, downloaded, edited, compared or
 * stored is laid out with it: those all go on reading `buildReadingExports`,
 * which this does not touch. Checked here, not assumed: if the process part
 * of the result is not byte-identical to that of `readingXml` (a source or a
 * name that does not belong to it), the answer is `null` and the canvas draws
 * `readingXml` as it is. `null` too when every level already fits.
 */
export function buildPhoneReadingXml(
  source: string,
  options: Pick<BpmnExportOptions, 'processName' | 'sourceFileName' | 'exporterVersion'>,
  view: { readingXml: string; technical: boolean; fitWidth: number },
): string | null {
  const fit = Math.floor(view.fitWidth);
  if (!(fit > 0)) return null;
  const desk = planeWidths(view.readingXml);
  if (![...desk.values()].some((w) => w > fit)) return null;
  const keyOf = (id: string) => (desk.has(`${id}_plane`) ? `${id}_plane` : 'plane');
  // Half the columns where the level is at most twice the card; otherwise two.
  const chosen = (key: string) => {
    const w = desk.get(key) ?? 0;
    if (w <= fit) return undefined;
    return w <= 2 * fit ? PHONE_WRAP : PHONE_MIN_WRAP;
  };
  const skeleton = buildProcessSkeleton(source, { engineVersion: readingEngineOf(options) });
  const build = (wrapOf: (key: string) => number | undefined) =>
    buildBpmnExport(skeleton, {
      ...options,
      source,
      names: view.technical ? undefined : 'plain',
      wrap: READING_WRAP,
      wrapOf: (id) => wrapOf(keyOf(id)),
      noteWidth: Math.min(NOTE_W, fit),
    }).xml;
  let xml = build(chosen);
  // A level that three columns did not bring into the card: two.
  const retry = new Set([...planeWidths(xml)].filter(([key, w]) => w > fit && chosen(key) === PHONE_WRAP).map(([key]) => key));
  if (retry.size) xml = build((key) => (retry.has(key) ? PHONE_MIN_WRAP : chosen(key)));
  return processPart(xml) === processPart(view.readingXml) ? xml : null;
}

/** Everything of a BPMN file but its diagram interchange: the process itself. */
function processPart(xml: string): string {
  const at = xml.indexOf('<bpmndi:BPMNDiagram');
  return at < 0 ? xml : xml.slice(0, at);
}

/** Plane id (`plane`, `<container>_plane`) → width of everything drawn on it. */
function planeWidths(xml: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const part of xml.split('<bpmndi:BPMNPlane').slice(1)) {
    const id = /\bid="([^"]+)"/.exec(part)?.[1];
    if (!id) continue;
    const body = part.slice(0, Math.max(0, part.indexOf('</bpmndi:BPMNPlane>')));
    let min = Infinity;
    let max = -Infinity;
    for (const m of body.matchAll(/<dc:Bounds x="(-?[\d.]+)" y="-?[\d.]+" width="([\d.]+)"/g)) {
      min = Math.min(min, Number(m[1]));
      max = Math.max(max, Number(m[1]) + Number(m[2]));
    }
    for (const m of body.matchAll(/<di:waypoint x="(-?[\d.]+)"/g)) {
      min = Math.min(min, Number(m[1]));
      max = Math.max(max, Number(m[1]));
    }
    out.set(id, max > min ? max - min : 0);
  }
  return out;
}

/** A file name for the download: the name, reduced to characters every file system keeps. */
export function bpmnFileName(name: string): string {
  const base = name.normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '');
  return `${base || 'process'}.bpmn`;
}

/* ------------------------------------------------------------------ */

/**
 * `DESIGN.md` §5.8 wants SAP and customer tables told apart. The name is all
 * this export knows: `Z*`/`Y*` is the customer namespace, `/…/` is a registered
 * namespace that can be SAP's or a partner's, everything else is SAP's.
 */
function tableNamespace(table: string): 'customer' | 'registered' | 'sap' {
  if (/^[ZY]/i.test(table)) return 'customer';
  if (table.startsWith('/')) return 'registered';
  return 'sap';
}

/** What the file says about the model's part, when a model named elements. */
interface AiPart {
  authorship: AiAuthorship;
  count: number;
}

/**
 * The model's names put on the elements they belong to; the ids of the export elements that got one. A name that is
 * empty after trimming is no name, and an element already called that stays the engine's.
 */
function applyAiNames(nodes: ExportNode[], aiNames: BpmnExportOptions['aiNames']): Set<string> {
  const named = new Set<string>();
  if (!aiNames) return named;
  for (const node of nodes) {
    const name = aiNames.names[node.source.id];
    if (typeof name !== 'string' || !name.trim() || name.trim() === node.name) continue;
    node.name = name.trim();
    named.add(node.id);
  }
  return named;
}

function aiSentence(ai: AiPart): string {
  return `${plural(ai.count, 'element name was', 'element names were')} written by a language model (${aiModelWords(ai.authorship)}) and ${ai.count === 1 ? 'is' : 'are'} marked cc:origin="ai"; everything else was reconstructed without a language model.`;
}

/** The file-level metadata field: the AI marking's statement and its parts (`lib/ai-marking.ts`). */
function aiMarkingElement(ai: AiPart, options: BpmnExportOptions): XmlElement {
  const field = aiMarkingField(ai.authorship, options.exporterVersion ?? APP_VERSION);
  return el('cc:aiMarking', [
    ['statement', field.statement],
    ['provider', field.provider ?? undefined],
    ['model', field.model ?? undefined],
    ['keyOwner', field.keyOwner ?? undefined],
    ['generatedOn', field.generatedOn ?? undefined],
    ['basis', field.basis],
    ['elements', ai.count],
  ]);
}

/** `<cc:origin value="ai" ai_provider="…" ai_model="…"/>` — the mark of one model-written element. */
function originElement(authorship: AiAuthorship): XmlElement {
  const o = aiOriginOf(authorship);
  return el('cc:origin', [['value', o.origin], ['ai_provider', o.provider], ['ai_model', o.model]]);
}

function reconstructionNote(options: BpmnExportOptions, anchored: number, total: number, ai: AiPart | null = null): string {
  return [
    ai
      ? `Reconstructed from the ABAP source ${options.sourceFileName}. ${aiSentence(ai)}`
      : `Reconstructed from the ABAP source ${options.sourceFileName} without a language model.`,
    'Not confirmed by anyone, and not evidence of how the process runs in production.',
    `${anchored} of ${total} elements carry a line anchor.`,
  ].join('\n');
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

function processDocumentation(
  skeleton: ProcessSkeleton,
  model: ExportModel,
  options: BpmnExportOptions,
  anchored: number,
  total: number,
  ai: AiPart | null = null,
): string {
  const lines = [
    ai
      ? `Reconstructed from the ABAP source ${options.sourceFileName} by Clean-Core.io ${options.exporterVersion ?? APP_VERSION}. ${aiSentence(ai)}`
      : `Reconstructed from the ABAP source ${options.sourceFileName} by Clean-Core.io ${options.exporterVersion ?? APP_VERSION}, without a language model.`,
    'Status: reconstructed. Derived from the code; not confirmed by anyone, and not evidence of how the process runs in production.',
    `${anchored} of ${total} elements carry a line anchor in the source.`,
  ];
  const notDrawn: string[] = [];
  if (skeleton.notDrawn.unreached.length) {
    notDrawn.push(`${plural(skeleton.notDrawn.unreached.length, 'routine or screen module', 'routines and screen modules')} not reached from any entry point (${plural(skeleton.notDrawn.unreachedLines, 'line', 'lines')})`);
  }
  if (skeleton.notDrawn.technicalHelpers.length) {
    notDrawn.push(`${plural(skeleton.notDrawn.technicalHelpers.length, 'technical helper', 'technical helpers')} folded into their callers`);
  }
  if (skeleton.notDrawn.clones.length) {
    notDrawn.push(`${plural(skeleton.notDrawn.clones.length, 'group', 'groups')} of identically built routines`);
  }
  if (skeleton.notes.length) {
    notDrawn.push(`${plural(skeleton.notes.length, 'passage', 'passages')} the reader did not interpret (includes, native SQL, dynamic calls, commit boundaries)`);
  }
  const limited = model.containers.flatMap((c) => c.nodes).filter((n) => n.fallback === 'expansion-limit').length;
  if (limited) notDrawn.push(`${plural(limited, 'routine', 'routines')} not expanded because the diagram reached its size limit`);
  if (notDrawn.length) lines.push(`Not drawn: ${notDrawn.join('; ')}.`);
  return lines.join('\n');
}

/* ------------------------------------------------------------------ */

function trace(attrs: Record<string, string | number | boolean | undefined>): XmlElement {
  return el('cc:trace', [['status', STATUS], ...Object.entries(attrs)]);
}

/** A valid XML attribute name for a detail key the skeleton wrote — they are identifiers, but not by contract. */
const ATTRIBUTE_NAME = /^[A-Za-z_][A-Za-z0-9_-]*$/;
const RESERVED = new Set(['status', 'node', 'kind', 'file', 'lineStart', 'lineEnd', 'statementIndex', 'tokenOffset', 'container']);

function nodeTrace(node: SkeletonNode, file: string, extra: Record<string, string | number> = {}): XmlElement {
  const attrs: Array<[string, string | number | boolean | undefined]> = [
    ['node', node.id],
    ['kind', node.kind],
    ['file', file],
  ];
  if (node.anchor) {
    attrs.push(
      ['lineStart', node.anchor.lineStart],
      ['lineEnd', node.anchor.lineEnd],
      ['statementIndex', node.anchor.statementIndex],
      ['tokenOffset', node.anchor.tokenOffset],
    );
    if (node.anchor.secondary) {
      attrs.push(
        ['secondaryLineStart', node.anchor.secondary.lineStart],
        ['secondaryLineEnd', node.anchor.secondary.lineEnd],
        ['secondaryReason', node.anchor.secondary.reason],
      );
    }
  } else {
    attrs.push(['anchored', 'false'], ['unanchoredReason', node.unanchoredReason ?? '']);
  }
  attrs.push(['container', node.container ?? undefined]);
  if (node.expandsTo) attrs.push(['expandsTo', node.expandsTo]);
  if (node.collapsed !== undefined) attrs.push(['collapsed', node.collapsed]);
  for (const [key, value] of Object.entries(node.detail ?? {})) {
    if (!ATTRIBUTE_NAME.test(key) || RESERVED.has(key)) continue;
    attrs.push([key, Array.isArray(value) ? value.join(' ') : value]);
  }
  for (const [key, value] of Object.entries(extra)) attrs.push([key, value]);
  return el('cc:trace', [['status', STATUS], ...attrs]);
}

/**
 * `laneSet` — roadmap 2.16, the part of the file that says **who acts**.
 *
 * Three things this writes and one it does not:
 *
 * - the lane's **name is the evidence token** out of the source (`V_VBAK_VKO`,
 *   `SCREEN 9000`, `UPDATE TASK`) and never a job title. §8 of the roadmap
 *   forbids role mandates, and a lane is the one element of this file that could
 *   quietly acquire one;
 * - the **anchor travels in the Clean-Core.io namespace** (2.6): the kind of
 *   evidence, its line range, and the tokens every piece of it was read from,
 *   so a reader can go back to the statement that produced the lane;
 * - the status is `reconstructed`, like every other element of this file.
 *
 * What it does **not** write is a `BPMNShape` for the lane. Lanes as bands on
 * the map are roadmap 2.5; DI is optional per element in BPMN 2.0, and a band
 * laid out here would be a layout decision taken twice.
 *
 * An `authority` lane carries no `flowNodeRef` on purpose — `DESIGN.md` §5.8
 * calls that actor *"reviewer (outside the program)"*, and the checker
 * executes none of this program's statements.
 */
function laneSet(model: ExportModel, options: BpmnExportOptions): XmlElement[] {
  if (!model.lanes.length) return [];
  return [el('bpmn:laneSet', [['id', 'laneSet']], model.lanes.map((lane) => {
    const anchor = lane.source.anchor;
    return el('bpmn:lane', [['id', lane.id], ['name', lane.name || undefined]], [
      el('bpmn:extensionElements', [], [trace({
        kind: lane.kind,
        file: options.sourceFileName,
        lineStart: anchor.lineStart,
        lineEnd: anchor.lineEnd,
        statementIndex: anchor.statementIndex,
        tokenOffset: anchor.tokenOffset,
        evidence: lane.source.evidence.map((e) => `${e.kind}:${e.token}@${e.anchor.lineStart}`).join(' ')
          || undefined,
        evidenceCount: lane.source.evidence.length,
        unnamedReason: lane.source.unnamedReason,
      })]),
      ...lane.flowNodeRefs.map((id) => textEl('bpmn:flowNodeRef', id)),
    ]);
  }))];
}

function containerContent(container: ExportContainer, options: BpmnExportOptions, aiNamed: ReadonlySet<string> = new Set()): XmlElement[] {
  const out: XmlElement[] = [];
  for (const node of container.nodes) out.push(flowNode(node, container, options, aiNamed));
  for (const flow of container.flows) {
    // The whole condition (`ExportFlow.formal`), never what the map draws of it: a run of collapsed checks draws
    // `… OR … (2 more)`, and a modeller evaluates the expression (external review A4-2).
    const condition = flow.formal ?? flow.condition;
    const conditional = condition !== '';
    const shown = flowText(flow);
    // What the flow says on the map (a branch label, or the condition cut to
    // fit) is its name; the whole condition is its expression, its trace and,
    // when the name is not the condition, its documentation.
    out.push(el('bpmn:sequenceFlow', [
      ['id', flow.id],
      ['name', shown || undefined],
      ['sourceRef', flow.sourceId],
      ['targetRef', flow.targetId],
    ], [
      ...(conditional && shown !== condition ? [textEl('bpmn:documentation', `Condition in the code: ${condition}`)] : []),
      el('bpmn:extensionElements', [], [trace({
        kind: flow.edge.kind,
        reason: flow.bypassOf ? 'guard-bypass' : flow.runtimeOrder ? 'runtime-order' : flow.edge.reason,
        bypasses: flow.bypassOf,
        condition: conditional ? condition : undefined,
      })]),
      ...(conditional
        ? [textEl('bpmn:conditionExpression', condition, [['xsi:type', 'bpmn:tFormalExpression']])]
        : []),
    ]));
  }
  for (const ref of container.storeRefs) {
    out.push(el('bpmn:dataStoreReference', [['id', ref.id], ['name', ref.table], ['dataStoreRef', ref.storeId]]));
  }
  for (const note of container.annotations) {
    out.push(el('bpmn:textAnnotation', [['id', note.id]], [textEl('bpmn:text', note.text)]));
    if (note.nodeId && note.associationId) {
      out.push(el('bpmn:association', [['id', note.associationId], ['sourceRef', note.nodeId], ['targetRef', note.id]]));
    }
  }
  return out;
}

function flowNode(node: ExportNode, container: ExportContainer, options: BpmnExportOptions, aiNamed: ReadonlySet<string>): XmlElement {
  const attrs: Array<[string, string | undefined]> = [['id', node.id], ['name', node.name]];
  if (node.tag === 'exclusiveGateway') attrs.push(['default', node.defaultFlow]);
  if (node.tag === 'boundaryEvent') attrs.push(['attachedToRef', node.attachedTo]);
  // Roadmap 2.17 (a). The direction is what the source proves: two or more
  // `STARTING NEW TASK` make the fork, a `WAIT UNTIL` makes the join — and
  // `DESIGN.md` §5.8 draws a fork without a join, because the code can write one
  // without the other.
  if (node.tag === 'parallelGateway') {
    attrs.push(['gatewayDirection', node.source.detail?.direction === 'converging' ? 'Converging' : 'Diverging']);
  }

  const extra: Record<string, string> = {};
  if (node.fallback) extra.fallback = node.fallback;
  if (node.name !== node.technicalName) extra.technicalName = node.technicalName;
  if (node.fact) extra.fact = node.fact;
  // 3.1.0: the steps folded into this one, each with its code and its lines — in the trace and in the documentation.
  if (node.folded?.length) extra.folded = node.folded.map((f) => `${f.technicalName}${f.anchor ? ` ${f.anchor}` : ''}`).join('; ');
  const anchor = anchorText(node.source.anchor);
  const foldedText = node.folded?.length
    ? ` Also in this step: ${node.folded.map((f) => `${f.name} — ${f.technicalName}${f.anchor ? ` (${f.anchor.replace(/^L/, 'line ')})` : ''}`).join('; ')}.`
    : '';
  const children: XmlElement[] = [
    // A plain name says what the step is; the documentation keeps what the code wrote.
    ...(node.name !== node.technicalName || foldedText
      ? [textEl('bpmn:documentation', `In the code: ${node.technique || node.technicalName}${anchor ? ` (${anchor.replace(/^L/, 'line ')})` : ''}${foldedText}${node.detail ? ` ${node.detail}` : ''}${node.comment ? ` ${node.comment}` : ''}`)]
      : []),
    el('bpmn:extensionElements', [], [
      nodeTrace(node.source, options.sourceFileName, extra),
      ...(aiNamed.has(node.id) && options.aiNames ? [originElement(options.aiNames.authorship)] : []),
    ]),
    ...node.incoming.map((id) => textEl('bpmn:incoming', id)),
    ...node.outgoing.map((id) => textEl('bpmn:outgoing', id)),
  ];

  const inputs = container.dataAssociations.filter((a) => a.nodeId === node.id && a.direction === 'input');
  const outputs = container.dataAssociations.filter((a) => a.nodeId === node.id && a.direction === 'output');
  if (inputs.length) {
    // A data input association needs a target inside the activity; this is the
    // placeholder property bpmn-js itself writes.
    children.push(el('bpmn:property', [['id', `${node.id}-input`], ['name', '__targetRef_placeholder']]));
    for (const a of inputs) {
      children.push(el('bpmn:dataInputAssociation', [['id', a.id]], [
        textEl('bpmn:sourceRef', a.storeRefId),
        textEl('bpmn:targetRef', `${node.id}-input`),
      ]));
    }
  }
  for (const a of outputs) {
    children.push(el('bpmn:dataOutputAssociation', [['id', a.id]], [textEl('bpmn:targetRef', a.storeRefId)]));
  }
  if (node.error) children.push(el('bpmn:errorEventDefinition', [['id', `${node.id}-error`]]));
  // Roadmap 2.17 (b): `DESIGN.md` §5.8's *Mehrfach-Instanz, sequenziell*. ABAP
  // runs the rows of a `LOOP AT` one after another, so `isSequential` is not a
  // choice — it is what the statement does. The element it sits on is the
  // collapsed sub-process that **contains** the body, which is the only shape
  // BPMN gives the marker a meaning on.
  if (isMultiInstanceLoop(node.source)) {
    children.push(el('bpmn:multiInstanceLoopCharacteristics', [
      ['id', `${node.id}-mi`], ['isSequential', true],
    ]));
  }
  if (node.inner) children.push(...containerContent(node.inner, options, aiNamed));

  return el(`bpmn:${node.tag}`, attrs, children);
}

/* ------------------------------------------------------------------ */

function bounds(b: Bounds): XmlElement {
  return el('dc:Bounds', [['x', b.x], ['y', b.y], ['width', b.width], ['height', b.height]]);
}

function waypoints(points: Point[]): XmlElement[] {
  return points.map((p) => el('di:waypoint', [['x', Math.round(p.x)], ['y', Math.round(p.y)]]));
}

function planeElements(container: ExportContainer, plane: PlaneLayout): XmlElement[] {
  const out: XmlElement[] = [];
  // A label's own bounds (BPMN DI `BPMNLabel`): where the layout put the name,
  // so a modeller draws it there rather than on top of a line.
  const label = (id: string): XmlElement[] => {
    const l = plane.labels.get(id);
    return l && l.lines.length ? [el('bpmndi:BPMNLabel', [], [bounds(l.nameBox)])] : [];
  };
  const shape = (id: string, extra: Array<[string, string | boolean]> = []) => {
    const b = plane.shapes.get(id);
    if (b) out.push(el('bpmndi:BPMNShape', [['id', `${id}_di`], ['bpmnElement', id], ...extra], [bounds(b), ...label(id)]));
  };
  const edge = (id: string) => {
    const points = plane.edges.get(id);
    if (points) out.push(el('bpmndi:BPMNEdge', [['id', `${id}_di`], ['bpmnElement', id]], [...waypoints(points), ...label(id)]));
  };
  // Hosts before the boundary events on them, so a reader draws the host first.
  for (const node of container.nodes) {
    if (node.tag === 'boundaryEvent') continue;
    const extra: Array<[string, string | boolean]> = [];
    if (node.tag === 'subProcess') extra.push(['isExpanded', false]);
    if (node.tag === 'exclusiveGateway') extra.push(['isMarkerVisible', true]);
    shape(node.id, extra);
  }
  for (const node of container.nodes) if (node.tag === 'boundaryEvent') shape(node.id);
  for (const ref of container.storeRefs) shape(ref.id);
  for (const note of container.annotations) shape(note.id);
  for (const flow of container.flows) edge(flow.id);
  for (const a of container.dataAssociations) edge(a.id);
  for (const note of container.annotations) if (note.associationId) edge(note.associationId);
  return out;
}

function diagrams(model: ExportModel, planes: Map<string, PlaneLayout>, participant?: Bounds): XmlElement[] {
  const out: XmlElement[] = [];
  for (const container of model.containers) {
    const plane = planes.get(container.id) as PlaneLayout;
    const isRoot = container === model.root;
    const content: XmlElement[] = [];
    if (isRoot && participant) {
      content.push(el('bpmndi:BPMNShape', [
        ['id', 'participant-program_di'], ['bpmnElement', 'participant-program'], ['isHorizontal', true],
      ], [bounds(participant)]));
    }
    content.push(...planeElements(container, plane));
    if (isRoot) {
      for (const pool of model.pools) {
        const b = plane.shapes.get(pool.id);
        if (b) {
          content.push(el('bpmndi:BPMNShape', [['id', `${pool.id}_di`], ['bpmnElement', pool.id], ['isHorizontal', true]], [bounds(b)]));
        }
      }
      for (const message of model.messages) {
        const points = plane.edges.get(message.id);
        if (points) content.push(el('bpmndi:BPMNEdge', [['id', `${message.id}_di`], ['bpmnElement', message.id]], waypoints(points)));
      }
    }
    const planeElement = isRoot ? (model.pools.length ? 'collaboration' : 'process') : container.id;
    const name = isRoot ? 'diagram' : `${container.id}_diagram`;
    out.push(el('bpmndi:BPMNDiagram', [['id', name]], [
      el('bpmndi:BPMNPlane', [['id', isRoot ? 'plane' : `${container.id}_plane`], ['bpmnElement', planeElement]], content),
    ]));
  }
  return out;
}
