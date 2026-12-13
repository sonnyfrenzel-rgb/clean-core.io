import { CC_NAMESPACE, type BpmnExport } from './bpmn/export';
import { UNANCHORED, type NamedProcess, type NamingState } from './process-naming';
import { isProvenanceValue, provenance, type ProvenanceValue } from './provenance';
import { locateSourceLine, readIncludeAnchors } from './abap/include-resolution';

/**
 * The reading view of the reconstructed process — roadmap 2.5.
 *
 * 2.6 already writes the process as BPMN 2.0 XML, with every flow node carrying
 * its skeleton node, its line range and its status under `extensionElements` in
 * the Clean-Core.io namespace. 2.4 proposes business names for those same
 * skeleton nodes. This module puts the two together into one thing a screen can
 * draw, and it does that by **reading the file**, not by computing a second
 * opinion beside it:
 *
 *   - **The status of an element is the status in the file.** It is read out of
 *     `cc:trace/@status` and never derived here. Today 2.6 writes
 *     `reconstructed` on everything, because *Confirmed* is an account's word
 *     (roadmap 3.5) and *Proven* is evidence. When something in the product
 *     starts writing another value into that attribute, the legend follows on
 *     its own — there is no second table here to forget to update.
 *   - **An element without a line range is visibly `Unanchored`** — 2.4's word,
 *     imported rather than respelt — with the reason the skeleton gave. A good
 *     business name is not evidence, and neither is a tidy box on a diagram.
 *   - **The traceability quote is 2.6's `stats`**, not a number counted again
 *     here. Two counts of the same thing drift; one does not.
 *
 * Pure: no React, no DOM, no network. The browser builds a model to draw, the
 * route that stores the quote builds the same model from the project's stored
 * source, and both read this file. Nothing here reaches a signed run — the quote
 * is a measurement of the map, not evidence about the code, and it is not part
 * of any audit pack.
 */

/* ------------------------------------------------------------------ *
 * Reading the file 2.6 wrote.
 * ------------------------------------------------------------------ */

/** Bumped when the stored record changes shape. */
export const PROCESS_MAP_FORMAT_VERSION = 1;

/** What one `cc:trace` says about the element it sits on. */
export interface ReconstructionTrace {
  /** `@status` — a value of `lib/provenance.ts`, or null when the file says something else. */
  status: ProvenanceValue | null;
  /** `@node` — the skeleton node the element was drawn from. */
  node: string | null;
  /** `@kind` — the skeleton's kind, for readers that want more than the BPMN tag. */
  kind: string | null;
  lineStart: number | null;
  lineEnd: number | null;
  /** `@unanchoredReason`, when the element carries no line range. */
  unanchoredReason: string | null;
  /** `@early` — ADR-054: an end event of an early exit, not the normal end. */
  early: boolean;
  /** `@technicalName` — the source token, when the element's name is a plain label. */
  technicalName: string | null;
  /** `@fact` — what a collapsed phase holds, counted ("2 decisions · 1 error end"). */
  fact: string | null;
}

/**
 * Every `<…>` of a document, in order.
 *
 * A line-based scan is wrong here: `bpmn:documentation` carries newlines in its
 * text (they survive `escapeText` on purpose), so a closing tag can end a line
 * of prose. A `<` never appears inside text or inside an attribute value —
 * `lib/bpmn/xml.ts` escapes both — so finding the `>` that is not inside quotes
 * is enough, and it is exact rather than nearly right.
 */
function* tags(xml: string): Generator<[tag: string, end: number]> {
  let i = 0;
  while (i < xml.length) {
    const open = xml.indexOf('<', i);
    if (open < 0) return;
    if (xml.startsWith('<?', open) || xml.startsWith('<!', open)) {
      const end = xml.indexOf('>', open);
      if (end < 0) return;
      i = end + 1;
      continue;
    }
    let j = open + 1;
    let quote = '';
    while (j < xml.length) {
      const ch = xml[j];
      if (quote) {
        if (ch === quote) quote = '';
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '>') {
        break;
      }
      j += 1;
    }
    if (j >= xml.length) return;
    yield [xml.slice(open, j + 1), j + 1];
    i = j + 1;
  }
}

const ATTRIBUTE = /([A-Za-z_:][-A-Za-z0-9_:.]*)\s*=\s*"([^"]*)"/g;

const NAMED_ENTITY: Record<string, string> = { quot: '"', apos: "'", lt: '<', gt: '>', amp: '&' };

/**
 * The five entities `escapeAttribute` writes and every character reference —
 * bpmn-moddle, and so bpmn-js and the import, writes `<` in an attribute as
 * `&#60;`; unread, a saved condition compared unequal to the same condition in
 * the export.
 *
 * One pass, the way an XML parser reads it: each reference is decoded exactly
 * once, so `&#38;amp;` is the text `&amp;` and not `&`.
 */
function unescape(value: string): string {
  return value.replace(/&(quot|apos|lt|gt|amp|#x[0-9a-fA-F]{1,6}|#[0-9]{1,7});/g, (_, ref: string) => {
    if (ref[0] !== '#') return NAMED_ENTITY[ref];
    return safeChar(ref[1] === 'x' ? parseInt(ref.slice(2), 16) : Number(ref.slice(1)));
  });
}

/** A Unicode scalar value, or nothing: no NUL, no lone surrogate, nothing past U+10FFFF. */
function safeChar(code: number): string {
  return Number.isFinite(code) && code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff)
    ? String.fromCodePoint(code)
    : '';
}

/**
 * The text of an element whose open tag ends at `from`: up to its closing tag,
 * with character references decoded and a CDATA section read as written.
 */
function expressionText(xml: string, from: number, name: string): string {
  const close = xml.indexOf(`</${name}`, from);
  const raw = close < 0 ? '' : xml.slice(from, close);
  let out = '';
  let i = 0;
  while (i < raw.length) {
    const cdata = raw.indexOf('<![CDATA[', i);
    if (cdata < 0) {
      out += unescape(raw.slice(i));
      break;
    }
    out += unescape(raw.slice(i, cdata));
    const stop = raw.indexOf(']]>', cdata + 9);
    out += raw.slice(cdata + 9, stop < 0 ? raw.length : stop);
    i = stop < 0 ? raw.length : stop + 3;
  }
  return out.trim();
}

function attributes(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  // Past the element name, so a name containing `=` could not be read as one.
  const body = tag.replace(/^<\/?[A-Za-z_][-A-Za-z0-9_:.]*/, '');
  for (const match of body.matchAll(ATTRIBUTE)) out[match[1]] = unescape(match[2]);
  return out;
}

function tagName(tag: string): string {
  return /^<\/?([A-Za-z_][-A-Za-z0-9_:.]*)/.exec(tag)?.[1] ?? '';
}

function number(value: string | undefined): number | null {
  if (value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

interface ParsedElement {
  id: string;
  tag: string;
  name: string;
  /** Id of the enclosing `subProcess`, or null for the top-level process. */
  plane: string | null;
  trace: ReconstructionTrace | null;
}

interface ParsedFlow {
  id: string;
  sourceRef: string;
  targetRef: string;
  /**
   * The condition as the code writes it. Read from the flow's trace
   * (`@condition`), where the name may be a branch label ("Yes") or a shortened
   * condition; from the name only in a file without a trace.
   */
  condition: string;
  /** What the flow says on the map — its `name`. */
  label: string;
  /**
   * The text of the flow's `bpmn:conditionExpression`, or null when it has
   * none. Unlike `condition` this is what the file says the flow tests today,
   * whatever the trace remembers of the code.
   */
  expression: string | null;
}

export interface ParsedBpmn {
  /** Declares the Clean-Core.io namespace this module reads traces from. */
  namespace: string | null;
  processName: string;
  elements: ParsedElement[];
  flows: ParsedFlow[];
}

/** BPMN tags that are flow nodes — what a reader can select, focus and open a code card for. */
const FLOW_TAGS = new Set([
  'startEvent',
  'endEvent',
  'exclusiveGateway',
  'parallelGateway',
  // The reconstruction never draws these three; a file from SAP Signavio or another tool does (SAP Signavio Process
  // Manager's own BPMN MIWG exports B.2.0 and C.1.0, tests/fixtures/bpmn-miwg/). Left out, an imported revision lost
  // them from every comparison and count while the editor still drew them.
  'inclusiveGateway',
  'eventBasedGateway',
  'complexGateway',
  'task',
  'serviceTask',
  'sendTask',
  'receiveTask',
  'userTask',
  'manualTask',
  'businessRuleTask',
  'scriptTask',
  'callActivity',
  'subProcess',
  'boundaryEvent',
  'intermediateCatchEvent',
  'intermediateThrowEvent',
]);

/**
 * The BPMN of 2.6, read back.
 *
 * Only what a reading view needs: flow nodes with their trace, and the sequence
 * flows between them with the condition 2.6 wrote on each. Diagram interchange,
 * data stores, pools and annotations are drawn by bpmn-js from the same file and
 * are not repeated here.
 */
export function parseBpmn(xml: string): ParsedBpmn {
  const elements: ParsedElement[] = [];
  const flows: ParsedFlow[] = [];
  const stack: Array<{ tag: string; id: string | null }> = [];
  let namespace: string | null = null;
  let processName = '';

  const byId = new Map<string, ParsedElement>();
  const flowById = new Map<string, ParsedFlow>();

  for (const [tag, end] of tags(xml)) {
    const name = tagName(tag);
    if (tag.startsWith('</')) {
      // Pop to the matching open tag. `bpmn:documentation` and the other text
      // elements never open a frame, so the top of the stack is the match.
      for (let i = stack.length - 1; i >= 0; i -= 1) {
        if (stack[i].tag === name) {
          stack.length = i;
          break;
        }
      }
      continue;
    }
    const selfClosing = /\/>$/.test(tag);
    const attrs = attributes(tag);

    if (name === 'bpmn:definitions') namespace = attrs['xmlns:cc'] ?? null;
    if (name === 'bpmn:process') processName = attrs.name ?? '';

    const local = name.startsWith('bpmn:') ? name.slice('bpmn:'.length) : null;

    if (name === 'cc:trace') {
      // The nearest enclosing element with an id is the one this trace is about.
      const host = [...stack].reverse().find((frame) => frame.id);
      const element = host?.id ? byId.get(host.id) : undefined;
      if (element && !element.trace) {
        const status = attrs.status;
        element.trace = {
          status: isProvenanceValue(status) ? status : null,
          node: attrs.node ?? null,
          kind: attrs.kind ?? null,
          lineStart: number(attrs.lineStart),
          lineEnd: number(attrs.lineEnd),
          unanchoredReason: attrs.anchored === 'false' ? (attrs.unanchoredReason ?? '') : null,
          early: attrs.early === 'true',
          technicalName: attrs.technicalName ?? null,
          fact: attrs.fact ?? null,
        };
      }
      const flow = host?.id ? flowById.get(host.id) : undefined;
      if (flow) flow.condition = attrs.condition ?? '';
    }

    // The expression the flow actually carries. The editor writes a changed
    // condition here and nowhere else, and an imported file may change it while
    // keeping ids, names and the restored trace — so it is read on its own and
    // not taken from the trace.
    if (name === 'bpmn:conditionExpression') {
      const host = stack[stack.length - 1];
      const flow = host?.id ? flowById.get(host.id) : undefined;
      if (flow) flow.expression = selfClosing ? '' : expressionText(xml, end, name);
    }

    if (local && attrs.id) {
      if (FLOW_TAGS.has(local)) {
        const plane = [...stack].reverse().find((frame) => frame.tag === 'bpmn:subProcess')?.id ?? null;
        const element: ParsedElement = { id: attrs.id, tag: local, name: attrs.name ?? '', plane, trace: null };
        elements.push(element);
        byId.set(element.id, element);
      } else if (local === 'sequenceFlow' && attrs.sourceRef && attrs.targetRef) {
        const flow: ParsedFlow = {
          id: attrs.id,
          sourceRef: attrs.sourceRef,
          targetRef: attrs.targetRef,
          condition: attrs.name ?? '',
          label: attrs.name ?? '',
          expression: null,
        };
        flows.push(flow);
        flowById.set(flow.id, flow);
      }
    }

    if (!selfClosing) stack.push({ tag: name, id: attrs.id ?? null });
  }

  return { namespace, processName, elements, flows };
}

/* ------------------------------------------------------------------ *
 * The model a screen draws.
 * ------------------------------------------------------------------ */

/**
 * What a BPMN tag is called for a reader — the first half of an element's
 * accessible name (`DESIGN.md` §5.7: *"Decision point: amount above limit? …"*).
 */
const KIND_WORDS: Record<string, string> = {
  startEvent: 'Start',
  endEvent: 'End',
  exclusiveGateway: 'Decision point',
  parallelGateway: 'Parallel split',
  inclusiveGateway: 'Decision point',
  eventBasedGateway: 'Decision point',
  complexGateway: 'Decision point',
  task: 'Step',
  serviceTask: 'Service step',
  sendTask: 'Message step',
  receiveTask: 'Message wait',
  userTask: 'User step',
  manualTask: 'Manual step',
  businessRuleTask: 'Business rule',
  scriptTask: 'Step',
  callActivity: 'Call',
  subProcess: 'Sub-process',
  boundaryEvent: 'Error boundary',
  intermediateCatchEvent: 'Wait',
  intermediateThrowEvent: 'Event',
};

export function kindWord(tag: string): string {
  return KIND_WORDS[tag] ?? 'Step';
}

/**
 * ADR-054. What an end event of an early exit is called — the word that tells
 * a reader this is not the way the level normally ends. `End` stays first, so
 * the two ends of a level sort and read as a pair.
 */
export const EARLY_END_WORD = 'End (early)';

/**
 * Start and end events: where a level begins and ends. Never a step (ADR-054).
 *
 * And the milestone where two report-event blocks meet: the plain reading folds
 * an `END-OF-SELECTION` start into an `intermediateThrowEvent` (`lib/bpmn/model.ts`),
 * which is still that event, drawn as one — it takes no step number and no step
 * counter counts it, or folding the blocks would add a step the code never had.
 * A boundary event is not here: it sits on an activity and was always measured
 * with the steps.
 */
const EVENT_TAGS = new Set(['startEvent', 'endEvent', 'intermediateThrowEvent']);

/** True for a start, end or milestone event — the elements no counter of steps may count. */
export function isEventTag(tag: string): boolean {
  return EVENT_TAGS.has(tag);
}

const DECISION_TAGS = new Set(['exclusiveGateway', 'parallelGateway', 'inclusiveGateway', 'eventBasedGateway', 'complexGateway']);

/** True for a decision point — the elements `processCounts` counts as decisions. */
export function isDecisionTag(tag: string): boolean {
  return DECISION_TAGS.has(tag);
}
const ACTIVITY_TAGS = new Set([
  'task',
  'serviceTask',
  'sendTask',
  'receiveTask',
  'userTask',
  'manualTask',
  'businessRuleTask',
  'scriptTask',
  'callActivity',
  'subProcess',
]);

export interface ProcessMapBranch {
  /** The condition as the code writes it. Empty for an unconditional flow. */
  condition: string;
  /** The element the branch goes to. */
  to: string;
  /** What that element is called on the map. */
  toLabel: string;
  /** What the branch says on the map — "Yes", "No", a value; empty when nothing. */
  label?: string;
}

export interface ProcessMapElement {
  /** The BPMN element id — what bpmn-js knows it by, and what a selection names. */
  id: string;
  /** The BPMN tag without its prefix (`exclusiveGateway`, `serviceTask`). */
  tag: string;
  /** "Decision", "Service step" — `kindWord(tag)`. */
  kind: string;
  /** The technical label the skeleton read out of the source (the trace keeps it when the file's name is plain). */
  technicalName: string;
  /**
   * The plain-language name (`lib/abap/plain-language.ts`) — deterministic,
   * provenance `reconstructed`, never a model's. Null when the file names the
   * element by its technical token.
   */
  plainName: string | null;
  /** What a collapsed phase holds, counted; null for anything else or in a file without it. */
  fact: string | null;
  /** 2.4's business name for this node, or null. Beside the technical name, never instead of it. */
  businessName: string | null;
  /** What the step list shows first. The business name when there is one. */
  label: string;
  /** The skeleton node this element was drawn from (2.6's `elementNode`). */
  nodeId: string | null;
  /** Straight out of `cc:trace/@status`. */
  status: ProvenanceValue;
  anchor: { lineStart: number; lineEnd: number } | null;
  /** `Unanchored` when there is no line range, whatever the element is called. */
  evidenceLabel: string | null;
  unanchoredReason: string | null;
  /** The sub-process whose plane this element is drawn on; null for the top plane. */
  plane: string | null;
  /** The plane this element opens, when it is a collapsed sub-process. */
  opensPlane: string | null;
  /** The lane 2.4 proposed for this node, or null. A proposal, never a mandate. */
  lane: string | null;
  /** ADR-054: a start or an end event. Shown, anchored and navigable — never counted as a step. */
  event: boolean;
  /** ADR-054: an end event of an early exit (`cc:trace/@early`), shown as `EARLY_END_WORD`. */
  early: boolean;
  branches: ProcessMapBranch[];
  /** Kind, title, anchor and provenance in one line — `DESIGN.md` §5.7. */
  accessibleName: string;
}

export interface ProcessMapPlane {
  /** Null for the top plane; otherwise the id of the sub-process element. */
  id: string | null;
  label: string;
  elementIds: string[];
}

export interface ProcessMapLegendEntry {
  value: ProvenanceValue;
  label: string;
  count: number;
}

export interface ProcessMapTraceability {
  flowNodes: number;
  anchored: number;
  unanchored: number;
  /** `anchored / flowNodes`, as a percentage with one decimal. Null when there is nothing to anchor. */
  percent: number | null;
  /** The line above the map. Never rounds 99.9 % up to 100 %. */
  sentence: string;
}

export interface ProcessMapModel {
  processName: string;
  /** The file the signed run analysed. */
  fileName: string;
  /** The BPMN 2.0 XML of roadmap 2.6 — what the viewer draws, unchanged. */
  xml: string;
  /**
   * The same process with every element named by its source token — what the
   * map draws when a reader switches to "Technical names". Absent when `xml`
   * already is that file.
   */
  technicalXml?: string;
  elements: ProcessMapElement[];
  planes: ProcessMapPlane[];
  /** Reconstructed · Confirmed · Proven, in that order, counted from the file. */
  legend: ProcessMapLegendEntry[];
  traceability: ProcessMapTraceability;
  /** *"Process with 14 steps and 5 decision points."* — `DESIGN.md` §5.7. */
  overview: string;
  /** 2.4's state and its one sentence, passed through unchanged. */
  /**
   * `origin` (v3.1.0): who wrote the stored names, as the server recorded it from the model's receipt — what the AI mark
   * of each name in a download carries. Null without a naming; absent in a model built before.
   */
  naming: { state: NamingState; notice: string | null; named: number; origin?: { provider: string; modelId: string } | null };
  /** The lanes 2.4 proposed, with the sentence every one of them carries. */
  lanes: Array<{
    key: string;
    name: string;
    statement: string;
    anchored: boolean;
    /** The authorization object behind the lane, or null for a lane from naming alone. */
    authorityObject: string | null;
    /** The AUTHORITY-CHECK the lane rests on. Null exactly when it rests on none. */
    anchor: { lineStart: number; lineEnd: number } | null;
  }>;
}

/** The three the legend of roadmap 2.5 names, in the roadmap's order. */
export const LEGEND_VALUES: readonly ProvenanceValue[] = Object.freeze([
  'reconstructed',
  'confirmed',
  'proven',
] as ProvenanceValue[]);

function percentOf(anchored: number, total: number): number | null {
  if (total <= 0) return null;
  // Floor at one decimal: 40 of 41 is 97.5 %, and 41 of 41 is the only 100 %.
  return Math.floor((anchored / total) * 1000) / 10;
}

export function traceabilityOf(stats: { flowNodes: number; anchored: number; unanchored: number }): ProcessMapTraceability {
  const percent = percentOf(stats.anchored, stats.flowNodes);
  const sentence = stats.flowNodes === 0
    ? 'No element was drawn from this source, so there is nothing to trace.'
    : `${stats.anchored} of ${stats.flowNodes} shapes on this map carry a line anchor — ${percent?.toFixed(1)} % traceability. `
      + 'The map draws a small routine as one shape, so this count can differ from the number of process elements read from the code.'
      + (stats.unanchored > 0
        ? ` ${stats.unanchored} ${stats.unanchored === 1 ? 'is' : 'are'} ${UNANCHORED.toLowerCase()}.`
        : '');
  return { flowNodes: stats.flowNodes, anchored: stats.anchored, unanchored: stats.unanchored, percent, sentence };
}

/**
 * The steps and decisions a map draws — the one count of them, so the map's
 * own overview line and anything that summarises the map elsewhere (the Need &
 * process layer, `lib/process-summary.ts`) cannot disagree.
 */
export function processCounts(elements: readonly Pick<ProcessMapElement, 'tag'>[]): { steps: number; decisions: number } {
  return {
    steps: elements.filter((e) => ACTIVITY_TAGS.has(e.tag)).length,
    decisions: elements.filter((e) => DECISION_TAGS.has(e.tag)).length,
  };
}

function overviewOf(elements: ProcessMapElement[]): string {
  const { steps, decisions } = processCounts(elements);
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  return `Process with ${plural(steps, 'step', 'steps')} and ${plural(decisions, 'decision point', 'decision points')}.`;
}

function accessibleNameOf(element: Omit<ProcessMapElement, 'accessibleName'>): string {
  const where = element.anchor
    ? element.anchor.lineStart === element.anchor.lineEnd
      ? `line ${element.anchor.lineStart}`
      : `lines ${element.anchor.lineStart} to ${element.anchor.lineEnd}`
    : element.unanchoredReason
      ? `${UNANCHORED.toLowerCase()} — ${element.unanchoredReason.replace(/\.\s*$/, '')}`
      : UNANCHORED.toLowerCase();
  const shown = element.businessName ?? element.plainName;
  const name = shown && shown !== element.technicalName
    ? `${shown} (${element.technicalName})`
    : element.technicalName || element.id;
  return `${element.kind}: ${name}. ${where}, ${provenance(element.status).label.toLowerCase()}.`;
}

/** A draft element, before its accessible name is written. */
type Draft = Omit<ProcessMapElement, 'accessibleName'>;

/**
 * The elements of one plane, in the order a reader walks them.
 *
 * `DESIGN.md` §5.7 gives the arrow keys one meaning — *"→/↓ next step"* — and
 * "next" has to mean next **in the process**, not next in the array the export
 * happened to build. So: a depth-first walk from the start of the plane along
 * its sequence flows, branches in the order the file writes them, each element
 * visited once. Anything the walk never reaches — an error handler hanging off a
 * boundary event, a fragment with no inbound flow — follows in file order, so
 * the list is complete and the step list and the map stay the same list.
 *
 * Deterministic: the same file gives the same order, which is what lets a reader
 * learn where a step is (§5.9, "stabile Anordnung").
 */
function alongTheFlow(group: Draft[]): Draft[] {
  if (group.length < 2) return group;
  const inPlane = new Set(group.map((d) => d.id));
  const byId = new Map(group.map((d) => [d.id, d]));
  const targeted = new Set<string>();
  for (const draft of group) {
    for (const branch of draft.branches) if (inPlane.has(branch.to)) targeted.add(branch.to);
  }
  const roots = group.filter((d) => d.tag === 'startEvent' || !targeted.has(d.id));

  const seen = new Set<string>();
  const out: Draft[] = [];
  // An explicit stack rather than recursion: a plane may hold thousands of
  // elements in one chain (`lib/bpmn/model.ts` stops at 5,000), and a long
  // straight process should not be the thing that ends in a stack overflow.
  for (const root of roots) {
    const stack: Draft[] = [root];
    while (stack.length) {
      const draft = stack.pop() as Draft;
      if (seen.has(draft.id)) continue;
      seen.add(draft.id);
      out.push(draft);
      // Reversed, so the first branch in the file is the first one walked.
      for (let i = draft.branches.length - 1; i >= 0; i -= 1) {
        const next = byId.get(draft.branches[i].to);
        if (next && inPlane.has(draft.branches[i].to)) stack.push(next);
      }
    }
  }
  for (const draft of group) if (!seen.has(draft.id)) out.push(draft);
  return out;
}

export interface ProcessMapInput {
  /** What `buildBpmnExport` returned for the source the run signed. */
  bpmn: Pick<BpmnExport, 'xml' | 'elementNode' | 'stats'>;
  /**
   * The same export with technical names, when `bpmn` carries plain ones. Its
   * counts are the traceability line: the plain reading draws the report events
   * as one flow, and the line counts every element the code was read into.
   */
  technical?: Pick<BpmnExport, 'xml' | 'stats'>;
  /** What `applyNaming` returned for the same source. */
  named: NamedProcess;
  /** `inputFingerprint.fileName` of the signed run. */
  fileName: string;
}

/**
 * The model, out of the file and the naming.
 *
 * Every field that says something about the code comes from the file; every
 * field that says something in business language comes from the naming and is
 * marked as a proposal where it is shown. Nothing is invented in between.
 */
export function buildProcessMapModel({ bpmn, technical, named, fileName }: ProcessMapInput): ProcessMapModel {
  const parsed = parseBpmn(bpmn.xml);
  const namedById = new Map(named.nodes.map((n) => [n.id, n]));
  const laneOfNode = new Map<string, string>();
  for (const lane of named.lanes) for (const id of lane.nodes) laneOfNode.set(id, lane.name);
  const labelOf = new Map<string, string>();

  const drafts = parsed.elements.map((element) => {
    const nodeId = bpmn.elementNode[element.id] ?? element.trace?.node ?? null;
    const node = nodeId ? namedById.get(nodeId) : undefined;
    const plainName = element.trace?.technicalName ? (element.name || null) : null;
    const technicalName = element.trace?.technicalName || element.name || node?.technicalName || element.id;
    // A name equal to the one the file already draws is no model text on the map — the export keeps the engine's
    // name for it too (`applyAiNames`, `lib/bpmn/export.ts`), so neither marks it AI-generated (roadmap 3.1.0).
    const proposed = node?.businessName?.trim() || null;
    const businessName = proposed && proposed !== (element.name || '').trim() ? proposed : null;
    const label = businessName ?? plainName ?? technicalName;
    labelOf.set(element.id, label);
    const anchor = element.trace && element.trace.lineStart !== null && element.trace.lineEnd !== null
      ? { lineStart: element.trace.lineStart, lineEnd: element.trace.lineEnd }
      : null;
    const early = element.tag === 'endEvent' && element.trace?.early === true;
    return {
      id: element.id,
      tag: element.tag,
      kind: early ? EARLY_END_WORD : kindWord(element.tag),
      technicalName,
      plainName,
      fact: element.trace?.fact ?? null,
      businessName,
      label,
      nodeId,
      // A file that says nothing about an element's status is not a file that
      // proves one: `reconstructed` is the weakest thing the map can claim, and
      // claiming less than the file does is the safe direction.
      status: element.trace?.status ?? 'reconstructed',
      anchor,
      evidenceLabel: anchor ? null : UNANCHORED,
      unanchoredReason: element.trace?.unanchoredReason || null,
      plane: element.plane,
      opensPlane: element.tag === 'subProcess' ? element.id : null,
      lane: nodeId ? (laneOfNode.get(nodeId) ?? null) : null,
      event: isEventTag(element.tag),
      early,
      branches: [] as ProcessMapBranch[],
    };
  });

  const byId = new Map(drafts.map((d) => [d.id, d]));
  for (const flow of parsed.flows) {
    const source = byId.get(flow.sourceRef);
    if (!source) continue;
    source.branches.push({
      condition: flow.condition,
      to: flow.targetRef,
      toLabel: labelOf.get(flow.targetRef) ?? flow.targetRef,
      label: flow.label,
    });
  }

  // One group per plane, in the order the planes first appear in the file.
  const planeOrder: ProcessMapPlane[] = [{ id: null, label: parsed.processName || fileName, elementIds: [] }];
  const planeIndex = new Map<string | null, ProcessMapPlane>([[null, planeOrder[0]]]);
  const groups = new Map<string | null, typeof drafts>([[null, []]]);
  for (const draft of drafts) {
    let plane = planeIndex.get(draft.plane);
    if (!plane) {
      plane = { id: draft.plane, label: labelOf.get(draft.plane as string) ?? (draft.plane as string), elementIds: [] };
      planeIndex.set(draft.plane, plane);
      planeOrder.push(plane);
      groups.set(draft.plane, []);
    }
    groups.get(draft.plane)?.push(draft);
  }

  const elements: ProcessMapElement[] = [];
  for (const plane of planeOrder) {
    const ordered = alongTheFlow(groups.get(plane.id) ?? []);
    for (const draft of ordered) {
      plane.elementIds.push(draft.id);
      elements.push({ ...draft, accessibleName: accessibleNameOf(draft) });
    }
  }

  const counts = new Map<ProvenanceValue, number>();
  for (const element of elements) counts.set(element.status, (counts.get(element.status) ?? 0) + 1);

  return {
    processName: parsed.processName || fileName,
    fileName,
    xml: bpmn.xml,
    ...(technical ? { technicalXml: technical.xml } : {}),
    elements,
    planes: planeOrder,
    legend: LEGEND_VALUES.map((value) => ({
      value,
      label: provenance(value).label,
      count: counts.get(value) ?? 0,
    })),
    traceability: traceabilityOf(technical?.stats ?? bpmn.stats),
    overview: overviewOf(elements),
    naming: {
      state: named.state,
      notice: named.notice,
      named: named.counts.named,
      origin: named.origin ? { provider: named.origin.provider, modelId: named.origin.modelId } : null,
    },
    lanes: named.lanes.map((lane) => ({
      key: lane.key,
      name: lane.name,
      statement: lane.statement,
      anchored: lane.evidence === 'anchored',
      authorityObject: lane.authorityObject,
      anchor: lane.anchor ? { lineStart: lane.anchor.lineStart, lineEnd: lane.anchor.lineEnd } : null,
    })),
  };
}

/** The accessible name an element has with the engine's names only — what the canvas is built with (roadmap 3.1.0). */
export function engineAccessibleName(element: Omit<ProcessMapElement, 'accessibleName'>): string {
  return accessibleNameOf({ ...element, businessName: null });
}

/**
 * The map's file with the names the reader sees written in — one source of the shown name (v3.1.0 acceptance run).
 * The guided tour draws the map's file in a viewer of its own (`TourCanvas`), which has no name overlay; drawn as it
 * is, its canvas said the engine's names ("Prepare the run") while its chapter chips and the map's step list said the
 * model's ("Prepares the run"). Every element with a business name gets it as its `name`; nothing else of the file
 * changes. Pure.
 */
export function xmlWithShownNames(model: Pick<ProcessMapModel, 'xml' | 'elements'>): string {
  const names = new Map<string, string>();
  for (const e of model.elements) if (e.businessName) names.set(e.id, e.businessName);
  return xmlWithNames(model.xml, names);
}

const XML_ATTR_ESCAPE: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const XML_ATTR_UNESCAPE: Readonly<Record<string, string>> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'" };

/** `xml` with the `name` of each element whose `id` is a key of `names` set to its value (added where it has none). */
export function xmlWithNames(xml: string, names: ReadonlyMap<string, string>): string {
  if (names.size === 0) return xml;
  return xml.replace(/<([A-Za-z_][\w:.-]*)(\s[^<>]*?)?(\/?)>/g, (tag: string, element: string, attrs: string | undefined, close: string) => {
    if (!attrs) return tag;
    const id = /\sid="([^"]*)"/.exec(attrs);
    if (!id) return tag;
    const want = names.get(id[1].replace(/&(?:amp|lt|gt|quot|apos);/g, (e) => XML_ATTR_UNESCAPE[e] ?? e));
    if (want === undefined) return tag;
    const value = want.replace(/[&<>"]/g, (c) => XML_ATTR_ESCAPE[c] ?? c);
    const tail = /\s*$/.exec(attrs)?.[0] ?? '';
    const next = /\sname="[^"]*"/.test(attrs)
      ? attrs.replace(/\sname="[^"]*"/, () => ` name="${value}"`)
      : `${attrs.slice(0, attrs.length - tail.length)} name="${value}"${tail}`;
    return `<${element}${next}${close}>`;
  });
}

/**
 * The model as the reader sees it while the AI names arrive (`lib/naming-arrival.ts`): an element carries its
 * business name only once its swap has begun, so the step list, the code card and every accessible name say what the
 * canvas shows. Elements, order, anchors and branches are otherwise the model's.
 */
export function withShownNames(model: ProcessMapModel, shown: ReadonlyMap<string, string>): ProcessMapModel {
  const changed = model.elements.some((e) => (shown.get(e.id) ?? null) !== e.businessName);
  if (!changed) return model;
  const named = model.elements.map((e) => {
    const businessName = shown.get(e.id) ?? null;
    return { ...e, businessName, label: businessName ?? e.plainName ?? e.technicalName };
  });
  const label = new Map(named.map((e) => [e.id, e.label]));
  const elements = named.map((e) => {
    const draft = { ...e, branches: e.branches.map((b) => ({ ...b, toLabel: label.get(b.to) ?? b.toLabel })) };
    return { ...draft, accessibleName: accessibleNameOf(draft) };
  });
  return {
    ...model,
    elements,
    naming: { ...model.naming, named: elements.filter((e) => e.businessName !== null).length },
  };
}

/** The elements of one plane, in the order the file draws them. */
export function elementsOfPlane(model: ProcessMapModel, plane: string | null): ProcessMapElement[] {
  return model.elements.filter((element) => element.plane === plane);
}

/* ------------------------------------------------------------------ *
 * The code card.
 * ------------------------------------------------------------------ */

export type CodeTokenKind = 'keyword' | 'literal' | 'name' | 'comment' | 'plain';

export interface CodeToken {
  kind: CodeTokenKind;
  text: string;
}

export interface CodeCardLine {
  number: number;
  tokens: CodeToken[];
  highlighted?: boolean;
}

/**
 * ABAP, coloured just enough for `DESIGN.md` §1.1.
 *
 * Five colours and no more, and the one that matters is `literal`: a literal in
 * a condition is very often the hidden business rule this product exists to
 * find. Presentational only — nothing here decides anything, and the evidence
 * engine in `lib/abap/**` is the only thing that reads ABAP for meaning.
 */
const ABAP_KEYWORDS = new Set([
  'AND', 'APPEND', 'ASSIGN', 'AT', 'AUTHORITY-CHECK', 'BREAK-POINT', 'CALL', 'CASE', 'CATCH', 'CHECK',
  'CLASS', 'CLEAR', 'COMMIT', 'CONCATENATE', 'CONSTANTS', 'CONTINUE', 'CREATE', 'DATA', 'DELETE',
  'DESCRIBE', 'DO', 'ELSE', 'ELSEIF', 'END-OF-SELECTION', 'ENDCASE', 'ENDCLASS', 'ENDDO', 'ENDFORM',
  'ENDFUNCTION', 'ENDIF', 'ENDLOOP', 'ENDMETHOD', 'ENDMODULE', 'ENDSELECT', 'ENDTRY', 'ENDWHILE',
  'EXCEPTIONS', 'EXIT', 'EXPORT', 'EXPORTING', 'FIELD-SYMBOLS', 'FORM', 'FREE', 'FROM', 'FUNCTION',
  'IF', 'IMPORT', 'IMPORTING', 'IN', 'INCLUDE', 'INSERT', 'INTO', 'IS', 'LEAVE', 'LOOP', 'MESSAGE',
  'METHOD', 'MODIFY', 'MODULE', 'MOVE', 'NOT', 'OR', 'PARAMETERS', 'PERFORM', 'RAISE', 'READ',
  'RECEIVE', 'REPORT', 'RETURN', 'ROLLBACK', 'SELECT', 'SELECT-OPTIONS', 'SET', 'SORT',
  'START-OF-SELECTION', 'SUBMIT', 'TABLES', 'TRY', 'TYPE', 'TYPES', 'UPDATE', 'USING', 'VALUE',
  'WAIT', 'WHEN', 'WHERE', 'WHILE', 'WRITE',
]);

/** Keywords after which the next word names something — a form, a function, a program. */
const NAMES_FOLLOW = new Set(['PERFORM', 'FORM', 'FUNCTION', 'SUBMIT', 'INCLUDE', 'METHOD', 'CLASS', 'MODULE']);

export function tokenizeAbapLine(line: string): CodeToken[] {
  if (/^\*/.test(line)) return [{ kind: 'comment', text: line }];
  const tokens: CodeToken[] = [];
  let namesNext = false;
  // Words, quoted literals, an inline comment to the end of the line, and everything between.
  const pattern = /'(?:[^']|'')*'|`[^`]*`|"[^\n]*$|[A-Za-z_][A-Za-z0-9_/-]*|\d+(?:\.\d+)?|[^A-Za-z0-9_'"`]+/g;
  for (const match of line.matchAll(pattern)) {
    const text = match[0];
    if (text.startsWith('"')) {
      tokens.push({ kind: 'comment', text });
      continue;
    }
    if (text.startsWith("'") || text.startsWith('`') || /^\d/.test(text)) {
      tokens.push({ kind: 'literal', text });
      namesNext = false;
      continue;
    }
    if (/^[A-Za-z_]/.test(text)) {
      const upper = text.toUpperCase();
      if (ABAP_KEYWORDS.has(upper)) {
        tokens.push({ kind: 'keyword', text });
        namesNext = NAMES_FOLLOW.has(upper);
        continue;
      }
      tokens.push({ kind: namesNext ? 'name' : 'plain', text });
      namesNext = false;
      continue;
    }
    tokens.push({ kind: 'plain', text });
  }
  return tokens.length ? tokens : [{ kind: 'plain', text: line }];
}

/** How many lines of context the code card shows on each side of an anchor. */
export const CODE_CARD_CONTEXT = 4;

/**
 * The lines of the source an anchor points at, with a little context.
 *
 * The highlighted lines are the anchor's real lines — `lineStart` to `lineEnd`
 * of the file, counted from 1 — and never an approximation of them. A card that
 * marked "about here" would be worse than no card: the whole claim of this
 * product is that a statement on a screen can be checked against a line.
 */
export function codeCardLines(
  source: string,
  anchor: { lineStart: number; lineEnd: number },
  context = CODE_CARD_CONTEXT,
): CodeCardLine[] {
  const lines = source.split(/\r\n|\r|\n/);
  const first = Math.max(1, anchor.lineStart - context);
  const last = Math.min(lines.length, anchor.lineEnd + context);
  const out: CodeCardLine[] = [];
  for (let n = first; n <= last; n += 1) {
    const text = lines[n - 1] ?? '';
    const highlighted = n >= anchor.lineStart && n <= anchor.lineEnd;
    out.push({ number: n, tokens: tokenizeAbapLine(text), ...(highlighted ? { highlighted: true } : {}) });
  }
  return out;
}

/**
 * "Z_MM_PO_CHECK, lines 405 to 415" — the label of a code card.
 *
 * With the `source` the anchor counts in, a line that stands in an include the
 * program was uploaded with says so as well: "Z_DEMO_MAIN, line 120 — include
 * Z_DEMO_F01 (Z_DEMO_F01.abap), line 3". The anchor's own number stays first,
 * because every other anchor on the screen counts in the analysed source; the
 * include's line is where the reader finds it in the file they uploaded
 * (`lib/abap/include-resolution.ts`). A single file reads as it always did.
 */
export function codeCardLabel(fileName: string, anchor: { lineStart: number; lineEnd: number }, source?: string): string {
  const own =
    anchor.lineStart === anchor.lineEnd
      ? `${fileName}, line ${anchor.lineStart}`
      : `${fileName}, lines ${anchor.lineStart} to ${anchor.lineEnd}`;
  const where = source ? includeLocationLabel(source, anchor) : null;
  return where ? `${own} — ${where}` : own;
}

/**
 * Where an anchor of a joined source stands in the include it came from — "include
 * Z_DEMO_F01 (Z_DEMO_F01.abap), lines 3 to 5" — or null when the source is one file,
 * the lines stand in the main program, or the range crosses from one file into
 * another (then the analysed source's numbers are the only honest ones).
 */
export function includeLocationLabel(source: string, anchor: { lineStart: number; lineEnd: number }): string | null {
  const map = readIncludeAnchors(source);
  if (!map.joined) return null;
  const first = locateSourceLine(map, anchor.lineStart);
  const last = locateSourceLine(map, anchor.lineEnd);
  if (!first || !last || first.object === null || first.object !== last.object) return null;
  if (first.marker || last.marker) return null;
  const file = first.file && first.file.split('/').pop() !== first.object ? ` (${first.file.split('/').pop()})` : '';
  return first.line === last.line
    ? `include ${first.object}${file}, line ${first.line}`
    : `include ${first.object}${file}, lines ${first.line} to ${last.line}`;
}

/* ------------------------------------------------------------------ *
 * The stored quote.
 * ------------------------------------------------------------------ */

/**
 * What the server stores per model — roadmap 2.5, *"Traceability-Quote je
 * Modell gespeichert"*.
 *
 * Bound to the source it was measured on. A quote measured on other bytes is
 * not this model's quote, and the screen shows nothing rather than a number
 * that belongs to a source nobody is looking at.
 */
export interface ProcessMapRecord {
  formatVersion: typeof PROCESS_MAP_FORMAT_VERSION;
  /** SHA-256 of the source the quote was measured on — the run's `inputFingerprint.sha256`. */
  sourceSha256: string;
  fileName: string;
  /** The run active when the quote was measured, when there was one. */
  runId: string | null;
  flowNodes: number;
  anchored: number;
  unanchored: number;
  percent: number | null;
  /** Elements per status, as the file states them. */
  statuses: Partial<Record<ProvenanceValue, number>>;
  /** The engine release that read the source. */
  engine: string;
  /** ISO time the server measured it. */
  measuredAt: string;
}

export function isProcessMapRecord(value: unknown): value is ProcessMapRecord {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return record.formatVersion === PROCESS_MAP_FORMAT_VERSION
    && typeof record.sourceSha256 === 'string'
    && typeof record.fileName === 'string'
    && (record.runId === null || typeof record.runId === 'string')
    && typeof record.flowNodes === 'number'
    && typeof record.anchored === 'number'
    && typeof record.unanchored === 'number'
    && (record.percent === null || typeof record.percent === 'number')
    && typeof record.engine === 'string'
    && typeof record.measuredAt === 'string'
    && typeof record.statuses === 'object' && record.statuses !== null;
}

/**
 * The stored quote, if it measured the map of the project's active run. The map is drawn with the engine that run
 * signed (`engineVersionOfProject`), so a quote of an earlier run — the same source analysed again under another
 * engine — is a count of another map, even with the same source digest. Null then, and the next measurement replaces it.
 */
export function quoteOfActiveRun(record: ProcessMapRecord | null, activeRunId: unknown): ProcessMapRecord | null {
  if (!record || typeof activeRunId !== 'string' || record.runId !== activeRunId) return null;
  return record;
}

/** The namespace a trace must be in for this module to read it. Held to 2.6 by `tests/process-map.spec.ts`. */
export const RECONSTRUCTION_NAMESPACE = CC_NAMESPACE;

/**
 * The same model as a developer reads it: every element by its source token,
 * the file with technical names on the canvas. The plain-language names are a
 * reading of the same thing, so nothing else changes — ids, anchors, order,
 * branches and planes stay exactly as they are.
 */
export function technicalView(model: ProcessMapModel): ProcessMapModel {
  if (!model.technicalXml) return model;
  const label = new Map(model.elements.map((e) => [e.id, e.technicalName]));
  const elements = model.elements.map((e) => {
    const draft = {
      ...e,
      label: e.technicalName,
      plainName: null,
      branches: e.branches.map((b) => ({ ...b, toLabel: label.get(b.to) ?? b.toLabel, label: b.condition })),
    };
    return { ...draft, accessibleName: accessibleNameOf({ ...draft, businessName: null }) };
  });
  return {
    ...model,
    xml: model.technicalXml,
    elements,
    planes: model.planes.map((p) => ({ ...p, label: p.id ? (label.get(p.id) ?? p.label) : p.label })),
  };
}
