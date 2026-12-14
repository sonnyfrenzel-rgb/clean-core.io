/**
 * Engine 4.0, L6: the first pass set of the process reading (engine review §8.1 L6; docs/design/engine4.md,
 * "L6: the first pass set").
 *
 * `processSkeleton(statements, tree)` reads the process of one object (an L3 object read upload-wide, or one source)
 * into the **same node, edge and region model as today's skeleton** (`lib/abap/process-skeleton.ts`), so that the
 * benchmark waves can compare the two side by side. It does not import that model (ADR-125): the shapes are restated
 * here and are structurally the same. Five passes, each reading only engine-4 layers:
 *
 *   1. **Entries** (`entries`): the call graph's entries (event blocks in the order ABAP runs them, dialog modules,
 *      function modules, public methods of a global class, handlers), the user exits of the flow reading
 *      (`FORM USEREXIT_…` is SAP's entry), and the implicit `START-OF-SELECTION` of statements at program level. A
 *      source without an entry of its own takes every routine, as the effect summary does.
 *   2. **Regions**: one per entry, and one per routine a drawn call reaches (a sub-process with its own start and
 *      end). The call node points to it (`expandsTo`) and flows into its start.
 *   3. **The walk** over the L2 block tree of each region: `IF`/`CASE` are gateways with an arm per branch (the
 *      condition as written; `ELSE`/`OTHERS` the default), loops (`LOOP`, `DO`, `WHILE`, `SELECT … ENDSELECT`) have
 *      a body and a loop-back, `CHECK` is a gateway whose failing arm leaves the loop iteration or the routine,
 *      `EXIT`/`CONTINUE`/`RETURN`/`STOP`/`LEAVE` end paths where the language says. A gateway or loop that draws
 *      nothing and transfers no control is not drawn.
 *   4. **Helper folding by the effect summary**: a call of a routine of the source is drawn only when the routine,
 *      with everything it calls, has an effect (`effects.ts`: database, LUW, locks, postings, transactions, EML), a
 *      user-visible step (screen, list, message, file, a raised exception) or changes data of its caller (a global
 *      or a `CHANGING`/`TABLES` parameter). The two hidden-effect helpers of today's rule (a routine whose only
 *      effect is `COMMIT WORK`; a `SELECT` behind a pragma) are drawn, because the summary sees them.
 *   5. **Exception boundaries from the flow reading** (`flow.ts`): a `RAISE EXCEPTION` caught by a `CATCH` of its
 *      `TRY` flows into that `CATCH` (a `boundary` edge); a call inside a `TRY` whose callee raises what the `CATCH`
 *      takes gets an error boundary that flows into it.
 *
 * Node identity is `nd-<prefix><statement>-<slot>` (rule 7 of today's skeleton). Labels are tokens of the source.
 * Pure: imports only `./`. On the product path from engine 3.6.0 through the switch
 * (`lib/abap/engine4-process.ts`, `engine-reads-360-gate.ts`).
 */
import type { Block, BlockNode, BlockTree } from './blocks';
import { callGraph, type CallGraph } from './calls';
import { effectSummary, type EffectSummary } from './effects';
import { dialogFlow, type DialogFlow } from './flow';
import { references, type Reference } from './references';
import { kindInfo, unitsOf } from './statement-kinds';
import type { Statement } from './statements';
import { lookup } from './symbols';

export type L6NodeKind =
  | 'start' | 'end' | 'end-error' | 'gateway' | 'parallel-gateway' | 'loop' | 'sub-process' | 'call-activity'
  | 'transaction' | 'call-opaque' | 'task' | 'service-task' | 'send-task' | 'user-task' | 'business-rule-task'
  | 'read' | 'write' | 'output' | 'error-boundary';

export type L6EdgeKind = 'sequence' | 'conditional' | 'default' | 'loop-back' | 'boundary';

export interface L6Anchor {
  statementIndex: number;
  tokenOffset: number;
  /** Rows of the read text (an object's spliced text: map them back with `originOf`). */
  lineStart: number;
  lineEnd: number;
}

export interface L6Node {
  id: string;
  kind: L6NodeKind;
  label: string;
  anchor: L6Anchor | null;
  region: string;
  container: string | null;
  expandsTo?: string;
  /** Pass 7: the call of a routine small enough to be one step takes that step's kind (`detail.collapsedFrom`). */
  collapsed?: boolean;
  detail?: Record<string, string | number | boolean | string[]>;
}

export interface L6Edge {
  from: string;
  to: string;
  kind: L6EdgeKind;
  condition: string;
  reason?: string;
  /** The `COMMIT WORK`/`ROLLBACK WORK` statement this flow passes (an LUW event draws no node; the flow carries it). */
  luw?: number;
}

/** What the reader saw and did not draw or read: today's `SkeletonNote` reasons, on a statement. */
export interface L6Note {
  reason: string;
  statementIndex: number;
  row: number;
  detail: string;
}

export interface L6Region {
  key: string;
  kind: 'entry' | 'sub-process';
  label: string;
  routine: string;
  entryNodeId: string | null;
  endNodeId: string | null;
  /** Every end of the region the flow returns from to the caller: the normal end, `RETURN`, `EXIT`, a failed `CHECK`. */
  returns: string[];
  runtimeRank?: number;
  /** A leading `CHECK` on selection-screen switches only: a condition on the flow into the region, not a gateway (§5.8). */
  guard?: { condition: string; statementIndex: number; row: number };
}

export interface L6Skeleton {
  nodes: L6Node[];
  edges: L6Edge[];
  regions: L6Region[];
  /** Entry region keys in runtime order. */
  entries: string[];
  /** Routines a call reached and the effect summary folded as technical helpers. */
  folded: string[];
  /** Notes the walk wrote (macro calls, forks without a join); `processFacets` adds the source-level ones. */
  notes: L6Note[];
  /** The LUW events the walk passed, in walk order. */
  luwEvents: Array<{ kind: 'commit' | 'rollback'; statementIndex: number; row: number; token: string; andWait: boolean }>;
  graph: CallGraph;
  effects: EffectSummary;
  flow: DialogFlow;
}

/** The order ABAP raises the reporting events in. */
const EVENT_RANK: Record<string, number> = {
  'LOAD-OF-PROGRAM': 0, INITIALIZATION: 1, 'AT SELECTION-SCREEN OUTPUT': 2, 'AT SELECTION-SCREEN': 3,
  'START-OF-SELECTION': 4, GET: 5, 'END-OF-SELECTION': 6, 'TOP-OF-PAGE': 7, 'END-OF-PAGE': 8,
  'AT LINE-SELECTION': 9, 'AT USER-COMMAND': 10,
};
/** Reporting events that hand over to the next one in the same run. */
const REPORT_CHAIN = new Set(['LOAD-OF-PROGRAM', 'INITIALIZATION', 'START-OF-SELECTION', 'END-OF-SELECTION']);

const POPUP = /^(?:POPUP_|C14Z_POPUP|K_POPUP|REUSE_ALV_\w*DISPLAY|REUSE_ALV_POPUP|F4IF_|HELP_VALUES_GET)/;
const SENDING = /^(?:SO_(?:NEW_)?DOCUMENT_SEND|SO_OBJECT_SEND|MASTER_IDOC_DISTRIBUTE|IDOC_OUTBOUND|SWE_EVENT_CREATE|SAP_WAPI_CREATE_EVENT|EDI_DOCUMENT_|ALE_)/;
const ALV_DISPLAY = /^(?:DISPLAY|SET_TABLE_FOR_FIRST_DISPLAY)$/;
const CHANGING_KINDS = new Set(['Append', 'Collect', 'Insert', 'Modify', 'Delete', 'Refresh', 'Sort']);
const OUTPUT_KINDS = new Set(['Write', 'OpenDataset', 'CloseDataset', 'Transfer', 'ReadDataset', 'DeleteDataset']);

interface Pending { from: string; kind: L6EdgeKind; condition: string; reason?: string; luw?: number }
interface LoopCtx { node: string; breaks: Pending[]; continues: Pending[] }
interface TryCtx { catches: Map<number, Pending[]>; calls: string[]; first: string | null }
interface RegionCtx { returns: string[]; key: string; routine: string; container: string | null; exits: Pending[]; loop: LoopCtx | null; tries: TryCtx[]; stack: string[] }

const text = (s: Statement, from = 1) => s.tokens.slice(from).map((t) => t.text).join(' ');
/** Engine 3.1.0 (`flagStep`): the built-in values a flag is set to; any other bare name must be a constant. */
/** How deep a chain of calls is opened (today's `MAX_PERFORM_EXPANSION`); deeper, the call stays one box and a note. */
const MAX_EXPANSION = 200;
const FLAG_VALUES = new Set(['ABAP_TRUE', 'ABAP_FALSE', 'ABAP_UNDEFINED', 'SPACE']);
/** The statements whose condition decides (the readers of a flag). */
const DECIDING = new Set(['If', 'ElseIf', 'Case', 'When', 'Check', 'While']);

/** The message type of a `MESSAGE` statement (`E`, `S`, …), or null. */
function messageType(s: Statement): string | null {
  const u = unitsOf(s.tokens);
  const short = /^([AEISWX])\d{3}/.exec(u[1] ?? '');
  if (short) return short[1];
  const ti = u.indexOf('TYPE');
  // Only a literal says the type: `TYPE lv_type` is decided at run time (review F19).
  if (ti > 0 && u[ti + 1]) return /^'[A-Za-z]'$/.test(u[ti + 1]) ? u[ti + 1].charAt(1).toUpperCase() : null;
  const m = /^([AEISWX])\d{3}/.exec(u[1] ?? '');
  return m ? m[1] : null;
}

/** When a routine collapses to one step, which of its steps it becomes (today's `DOMINANT_ORDER`, `skeleton/collapse.ts`). */
const DOMINANT_ORDER: L6NodeKind[] = [
  'transaction', 'call-activity', 'call-opaque', 'send-task', 'user-task', 'service-task', 'write', 'output', 'read',
  'business-rule-task', 'task', 'sub-process',
];

/** Words a run switch may be compared with and stay one (today's `SWITCH_CONSTANTS`). */
const SWITCH_WORDS = new Set(['ABAP_TRUE', 'ABAP_FALSE', 'ABAP_ON', 'ABAP_OFF', 'ABAP_UNDEFINED', 'SPACE', 'IS', 'NOT', 'INITIAL', 'AND', 'OR', 'EQ', 'NE', 'X']);
const LOOP_BLOCKS = new Set(['loop', 'do', 'while', 'select']);
/** Statements that leave the routine or the program from wherever they stand. */
const LEAVING_KINDS = new Set(['Return', 'Stop', 'RaiseException', 'Raise', 'LeaveProgram', 'LeaveToTransaction', 'LeaveToScreen', 'LeaveScreen', 'LeaveListProcessing']);

const CONTROL = new Set(['if', 'case', 'loop', 'do', 'while', 'try', 'select', 'at', 'provide', 'onChange', 'catchSystemExceptions']);
const CALL_KINDS = new Set<L6NodeKind>(['service-task', 'send-task', 'call-opaque', 'call-activity', 'transaction', 'user-task']);
const SAP_ROOTS = ['CX_ROOT', 'CX_STATIC_CHECK', 'CX_DYNAMIC_CHECK', 'CX_NO_CHECK'];

type CallEdge = CallGraph['edges'][number];
type Routine = CallGraph['routines'][number];

/** The passes over one read source or object; `processSkeleton` is its one public use. */
class ProcessBuilder {
  readonly nodes: L6Node[] = [];
  readonly edges: L6Edge[] = [];
  readonly regions: L6Region[] = [];
  private readonly regionOf = new Map<string, L6Region>();
  private readonly folded = new Set<string>();
  /** Routines drawn only because they, or what they call, classify (pass 6): their call is a business-rule task. */
  private readonly ruleOnly = new Set<string>();
  private readonly used = new Set<string>();
  readonly notes: L6Note[] = [];
  readonly luwEvents: L6Skeleton['luwEvents'] = [];
  private readonly prefix: string;
  readonly graph: CallGraph;
  /** Routine keys another object of the upload defines (`METHOD ZCL=>M`, `FUNCTION Z_X`, `FORM F`): a call to one is drawn and linked. */
  private readonly elsewhere: ReadonlySet<string>;
  readonly effects: EffectSummary;
  readonly flow: DialogFlow;
  private readonly refsAt = new Map<number, Reference[]>();
  private readonly edgesAt = new Map<number, CallEdge[]>();
  private readonly routineByKey: Map<string, Routine>;
  private readonly blockById: Map<number, Block>;
  private readonly keyOfBlock: Map<number, string>;
  private readonly callees = new Map<string, string[]>();
  private readonly visible: Set<string>;
  /** `L6Options.todaysSteps` / `flagDecisions`: also draw what only today's map shows, for the product to keep where today does. */
  private readonly todaysSteps: boolean;
  private readonly flagDecisions: boolean;
  private readonly todaysEntries: boolean;

  constructor(
    private readonly list: readonly Statement[],
    private readonly tree: BlockTree,
    options: L6Options,
  ) {
    this.prefix = options.prefix ?? '';
    this.todaysSteps = options.todaysSteps ?? false;
    this.flagDecisions = options.flagDecisions ?? false;
    this.todaysEntries = options.todaysEntries ?? false;
    this.graph = options.graph ?? callGraph(list, tree);
    this.elsewhere = options.elsewhere ?? new Set<string>();
    const table = references(list, tree);
    this.effects = effectSummary(list, tree, { graph: this.graph, references: table });
    this.flow = dialogFlow(list, tree, { graph: this.graph });
    for (const r of table.references) (this.refsAt.get(r.statement) ?? this.refsAt.set(r.statement, []).get(r.statement)!).push(r);
    for (const e of this.graph.edges) (this.edgesAt.get(e.statement) ?? this.edgesAt.set(e.statement, []).get(e.statement)!).push(e);
    this.routineByKey = new Map(this.graph.routines.map((r) => [r.key, r]));
    this.blockById = new Map(tree.blocks.map((b) => [b.id, b]));
    this.keyOfBlock = new Map(this.graph.routines.map((r) => [r.block, r.key]));
    for (const e of this.graph.edges) if (e.to && e.to !== e.from) (this.callees.get(e.from) ?? this.callees.set(e.from, []).get(e.from)!).push(e.to);
    this.visible = this.visibleRoutines();
  }

  private routineAt(i: number): string {
    for (let b: Block | null = this.tree.blocks[this.tree.owner[i]] ?? null; b; b = b.parent) {
      const k = this.keyOfBlock.get(b.id);
      if (k && b.kind !== 'program') return k;
    }
    return 'PROGRAM';
  }

  /**
   * A whole internal table of the caller written at once: `gt = VALUE #( … )`, `ct = lt`, `CLEAR gt`, `FREE gt` on a
   * global, an attribute or a `CHANGING`/`TABLES` parameter declared as a table (directly or through a `TYPES … TABLE OF`
   * of the source). The same as `REFRESH` + `APPEND` for passes 4 and 6 (review F22).
   */
  private writesCallerTable(s: Statement): boolean {
    const u = unitsOf(s.tokens);
    const target = s.kind === 'Assignment' && u[1] === '=' ? u[0] : (s.kind === 'Clear' || s.kind === 'Free') ? u[1] : null;
    if (!target || target.replace(/^ME->/, '').includes('-') || target.startsWith('<')) return false;
    // A constructor setting up its own object's tables initialises, it changes nothing of a caller.
    if (/=>(CLASS_)?CONSTRUCTOR$/.test(this.routineAt(s.index))) return false;
    const decl = lookup(this.graph.symbols, target.replace(/^ME->/, '').replace(/\[\]$/, ''), s.index);
    if (!decl) return false;
    const outward = decl.scope === 'global' || decl.scope.startsWith('class:') || (decl.kind === 'formParameter' && decl.section !== 'USING')
      || (decl.kind === 'methodParameter' && decl.section !== 'IMPORTING') || (decl.kind === 'functionParameter' && decl.section !== 'IMPORTING');
    if (!outward) return false;
    if (decl.type.table || decl.section === 'TABLES') return true;
    const name = decl.type.name;
    if (!name) return false;
    for (const scope of this.graph.symbols.types.values()) { const t = scope.get(name); if (t?.type.table) return true; }
    return false;
  }

  /** Does a statement change data of the routine's caller: a global, an attribute, a `CHANGING`/`TABLES` parameter? */
  private changesCallerData(s: Statement, viaFieldSymbol: Map<string, Set<string>>, k: string): boolean {
    const outward = (decl: ReturnType<typeof lookup>) => !!decl && (decl.scope === 'global' || decl.scope.startsWith('class:')
      || (decl.kind === 'formParameter' && decl.section !== 'USING') || (decl.kind === 'methodParameter' && decl.section !== 'IMPORTING')
      || (decl.kind === 'functionParameter' && decl.section !== 'IMPORTING'));
    const u = unitsOf(s.tokens);
    if (CHANGING_KINDS.has(s.kind)) {
      const at = u.findIndex((w, i) => i > 0 && (w === 'TO' || w === 'INTO'));
      let target = at > 0 ? u[at + 1] === 'TABLE' ? u[at + 2] : u[at + 1] : u[1] === 'TABLE' ? u[2] : u[1];
      target = (target ?? '').replace(/^ME->/, '').split('-')[0].replace(/\[\]$/, '');
      if (target && outward(lookup(this.graph.symbols, target, s.index))) return true;
    }
    // `READ TABLE gt ASSIGNING <ls>` / `LOOP AT gt ASSIGNING <ls>` on data of the caller, then `<ls>-f = …`: the
    // routine changes that table through the field symbol.
    if ((s.kind === 'ReadTable' || s.kind === 'Loop') && u.includes('ASSIGNING')) {
      const tab = (s.kind === 'Loop' ? u[2] : u[2] === 'TABLE' ? u[3] : u[2]) ?? '';
      const fs = u[u.indexOf('ASSIGNING') + 1];
      if (fs && outward(lookup(this.graph.symbols, tab.replace(/^ME->/, '').replace(/\[\]$/, ''), s.index))) (viaFieldSymbol.get(k) ?? viaFieldSymbol.set(k, new Set()).get(k)!).add(fs.toUpperCase());
    }
    return s.kind === 'Assignment' && !!viaFieldSymbol.get(k)?.has((s.tokens[0]?.text ?? '').toUpperCase());
  }

  /**
   * Pass 4 input: which routines are visible — an effect, a user-visible step, or data of the caller changed — and
   * which of them are visible only as a business rule (pass 6, `ruleOnly`).
   */
  private visibleRoutines(): Set<string> {
    const effectOrUi = new Set<string>();
    for (const r of this.effects.routines.values()) if (r.direct.length) effectOrUi.add(r.key);
    const tableChange = new Set<string>();
    const callerChange = new Set<string>();
    const fieldSymbolChange = new Set<string>();
    const viaFieldSymbol = new Map<string, Set<string>>();
    for (const s of this.list) {
      if (s.context !== 'abap') continue;
      const k = this.routineAt(s.index);
      if (effectOrUi.has(k)) continue;
      const ui = s.kind === 'CallScreen' || s.kind === 'CallSelectionScreen' || s.kind === 'Message' || OUTPUT_KINDS.has(s.kind)
        || s.kind === 'RaiseException' || s.kind === 'Raise' || s.kind === 'LeaveProgram' || s.kind === 'Submit'
        || s.kind === 'CallTransaction' || s.kind === 'AuthorityCheck'
        // A call out of the source (a function module, a FORM of another program) is a step of its own, as today.
        || (this.edgesAt.get(s.index) ?? []).some((e) => (e.kind === 'function' || e.kind === 'perform') && !e.to);
      if (ui) { effectOrUi.add(k); continue; }
      // An internal table built or changed (`APPEND`, `MODIFY itab`, …) is a calculation, not a classification.
      if (CHANGING_KINDS.has(s.kind) && !(this.refsAt.get(s.index) ?? []).some((r) => r.kind === 'table' && r.use === 'write')) tableChange.add(k);
      if (this.changesCallerData(s, viaFieldSymbol, k)) (CHANGING_KINDS.has(s.kind) ? callerChange : fieldSymbolChange).add(k);
      if (this.writesCallerTable(s)) { tableChange.add(k); callerChange.add(k); }
    }
    // Pass 6, the business rule: a routine with no effect, no user-visible step and no table it builds, that decides
    // a business object's field against a literal (`IF cs_customer-sperr = 'X'`) or sets one to a literal inside a
    // decision (`<fs_order>-action = 'SET_DELIVERY_BLOCK'`), classifies. It is drawn, as a business-rule task.
    const rule = new Set<string>();
    for (const k of this.classifiers()) if (!effectOrUi.has(k) && !tableChange.has(k)) rule.add(k);
    // For today's steps (`todaysSteps`) a routine that only builds or changes an internal table is visible too: today
    // opens some of them as a level of their own, and B7 keeps a level only where today opens one.
    const direct = new Set([...effectOrUi, ...callerChange, ...[...fieldSymbolChange].filter((k) => !rule.has(k)), ...(this.todaysSteps ? tableChange : [])]);
    const close = (seed: Set<string>) => {
      const out = new Set(seed);
      for (let changed = true; changed;) {
        changed = false;
        for (const [from, to] of this.callees) if (!out.has(from) && to.some((t) => out.has(t))) { out.add(from); changed = true; }
      }
      return out;
    };
    const steps = close(direct);
    const visible = close(new Set([...direct, ...rule]));
    for (const k of visible) if (!steps.has(k)) this.ruleOnly.add(k);
    return visible;
  }

  /**
   * Pass 6 input: the routines that decide a field of a structure against a literal, or set one to a literal under a
   * decision — today's `classifiesFromLiterals`, read off the L2 tree. A flat name against a literal (`iv_level =
   * 'WARN'`) is not enough: that is a helper's own parameter, not a business object.
   */
  private classifiers(): Set<string> {
    const out = new Set<string>();
    const component = (u: string) => /^[\w<>/]+-[\w-]+$/.test(u) && !/^['`]/.test(u);
    const literal = (u: string) => /^['`]/.test(u);
    for (const b of this.tree.blocks) {
      if ((b.kind !== 'if' && b.kind !== 'case') || b.opener === null) continue;
      const k = this.routineAt(b.opener);
      if (k === 'PROGRAM' || out.has(k)) continue;
      let hit = false;
      for (const br of b.branches) {
        const head = br.head !== null ? this.list[br.head] : null;
        if (!head || head.kind === 'Else' || head.kind === 'Case') continue;
        const u = unitsOf(head.tokens).slice(1);
        if (u.some(component) && u.some(literal)) { hit = true; break; }
      }
      for (let i = b.first + 1; !hit && i < b.last; i++) {
        const s = this.list[i];
        if (s.kind !== 'Assignment') continue;
        const u = unitsOf(s.tokens);
        if (component(u[0] ?? '') && u[1] === '=' && literal(u[2] ?? '')) hit = true;
      }
      if (hit) out.add(k);
    }
    return out;
  }

  /** Pass 1: the entries, in no particular order. */
  private entryKeys(): string[] {
    const g = this.graph;
    const userExits = this.flow.userExits.filter((u) => u.kind === 'userExitForm' || u.kind === 'exitFunction').map((u) => `${u.kind === 'userExitForm' ? 'FORM' : 'FUNCTION'} ${u.name}`);
    // A routine nothing in the source calls is called from outside (output processing performs `ENTRY` of a FORM
    // pool, `PERFORM … IN PROGRAM`, a user exit, a handler the runtime calls): it is an entry of its own.
    const called = new Set(g.edges.filter((e) => e.to && e.to !== e.from && !this.deferredCall(this.list[e.statement])).map((e) => e.to!));
    // A method nothing here calls is an entry only where something outside can call it: an interface method, a
    // redefinition, a public method (a framework, a BAdI, the RAP or OData runtime). An uncalled private helper is not.
    const types = new Map(g.declarations.types.map((t) => [t.name, t]));
    const callableFromOutside = (key: string): boolean => {
      const m = /^METHOD (.+?)=>(.+)$/.exec(key);
      if (!m || m[2].includes('~')) return true;
      const decl = types.get(m[1])?.methods.find((x) => x.name === m[2]);
      return !decl || decl.isRedefinition || decl.visibility === 'public';
    };
    const uncalled = g.routines.filter((r) => r.kind !== 'program' && r.kind !== 'event' && !called.has(r.key) && callableFromOutside(r.key)).map((r) => r.key);
    // An implicit enhancement implementation (`ENHANCEMENT n name.` at program level) runs where SAP's program has
    // its enhancement point: an entry of its own.
    const enhancements: string[] = [];
    for (const b of this.tree.blocks) {
      if (b.kind !== 'enhancement' || b.parent?.kind !== 'program' || b.opener === null) continue;
      const key = `ENHANCEMENT ${b.name ?? ''}@${b.start.row}`;
      this.routineByKey.set(key, { key, kind: 'function', name: unitsOf(this.list[b.opener].tokens).slice(0, 3).join(' '), block: b.id, row: b.start.row });
      enhancements.push(key);
    }
    // For today's entries (`todaysEntries`, the product's B1): a function module is an entry even where the source calls
    // it too — a function module is called from outside by its nature (today's D1); B1 keeps it where today lists it.
    const functions = this.todaysEntries ? g.routines.filter((r) => r.kind === 'function' && r.key.startsWith('FUNCTION ')).map((r) => r.key) : [];
    // The methods of a RAP handler or saver class are called by the RAP runtime, private or not.
    return [...new Set([...functions, ...enhancements, ...this.effects.entries, ...userExits.filter((k) => this.routineByKey.has(k)), ...this.flow.rapMethods.filter((k) => this.routineByKey.has(k)), ...uncalled])];
  }

  private targetOf(e: CallEdge): string | null {
    const x = e.external ?? '';
    let key: string | null = null;
    if (e.kind === 'function' && x.startsWith('FM ')) key = `FUNCTION ${x.slice(3)}`;
    else if ((e.kind === 'method' || e.kind === 'constructor') && x.includes('=>')) key = `METHOD ${x}`;
    else if (e.kind === 'perform' && / FORM /.test(x)) key = `FORM ${x.split(' FORM ')[1]}`;
    return key && this.elsewhere.has(key) ? key : null;
  }

  private id(statement: number, slot = 0): string {
    let n = `nd-${this.prefix}${statement}-${slot}`;
    while (this.used.has(n)) n = `nd-${this.prefix}${statement}-${++slot}`;
    this.used.add(n);
    return n;
  }

  private anchor(s: Statement, tokenOffset = 0): L6Anchor {
    return { statementIndex: s.index, tokenOffset, lineStart: s.start.row, lineEnd: s.end.row };
  }

  private note(reason: string, s: Statement, detail: string): void {
    if (!this.notes.some((n) => n.reason === reason && n.statementIndex === s.index)) this.notes.push({ reason, statementIndex: s.index, row: s.start.row, detail });
  }

  private connect(from: Pending[], to: string): void {
    for (const p of from) this.edges.push({ from: p.from, to, kind: p.kind, condition: p.condition, ...(p.reason ? { reason: p.reason } : {}), ...(p.luw !== undefined ? { luw: p.luw } : {}) });
  }

  private emit(ctx: RegionCtx, incoming: Pending[], kind: L6NodeKind, s: Statement, label: string, extra: Partial<L6Node> = {}): string {
    const n: L6Node = { id: this.id(s.index), kind, label, anchor: this.anchor(s), region: ctx.key, container: ctx.container, ...extra };
    this.nodes.push(n);
    this.connect(incoming, n.id);
    if (CALL_KINDS.has(kind)) ctx.tries[ctx.tries.length - 1]?.calls.push(n.id);
    return n.id;
  }

  private seq(from: string): Pending[] {
    return [{ from, kind: 'sequence', condition: '' }];
  }

  /** Pass 2: the region of a routine, built once (its own walk). */
  private regionFor(key: string, kind: 'entry' | 'sub-process', stack: string[]): L6Region | null {
    const have = this.regionOf.get(key);
    if (have) return have;
    const r = this.routineByKey.get(key);
    const b = r ? this.blockById.get(r.block) : undefined;
    if (!r || !b) return null;
    const region: L6Region = { key: `${kind === 'entry' ? 'entry' : 'sub'}:${key}${r.kind === 'event' ? `@${r.row}` : ''}`, kind, label: r.name || 'START-OF-SELECTION', routine: key, entryNodeId: null, endNodeId: null, returns: [] };
    if (r.kind === 'event') region.runtimeRank = EVENT_RANK[r.name] ?? 4;
    this.regionOf.set(key, region);
    this.regions.push(region);
    const ctx: RegionCtx = { returns: region.returns, key: region.key, routine: key, container: r.name || null, exits: [], loop: null, tries: [], stack: [...stack, key] };
    const startStatement = b.opener !== null ? this.list[b.opener] : this.firstExecutable(b);
    if (!startStatement) return region;
    const start: L6Node = { id: this.id(startStatement.index), kind: 'start', label: region.label, anchor: this.anchor(startStatement), region: region.key, container: ctx.container };
    this.nodes.push(start);
    region.entryNodeId = start.id;
    const all = b.branches[0]?.children ?? [];
    let children = r.kind === 'program' ? all.filter((c) => (c.type === 'block' ? CONTROL.has(c.block.kind) : this.executable(this.list[c.index]))) : all;
    // Pass 8, the guard: a leading `CHECK` on selection-screen switches only is the condition of the flow into the
    // region (§5.8's conditional flow), not a gateway inside it.
    const lead = children.find((c) => c.type === 'block' || this.executable(this.list[c.index]));
    if (lead?.type === 'statement' && this.list[lead.index].kind === 'Check' && this.isRunSwitch(this.list[lead.index])) {
      const g = this.list[lead.index];
      region.guard = { condition: text(g), statementIndex: g.index, row: g.start.row };
      children = children.filter((c) => c !== lead);
    }
    const tail = [...this.walk(children, this.seq(start.id), ctx), ...ctx.exits];
    if (tail.length) {
      const last = b.closer !== null ? this.list[b.closer] : this.list[this.lastExecutable(children) ?? b.last];
      const end: L6Node = { id: this.id(last.index, 1), kind: 'end', label: last.tokens[0]?.text.toUpperCase() ?? 'END', anchor: this.anchor(last), region: region.key, container: ctx.container };
      this.nodes.push(end);
      this.connect(tail, end.id);
      region.endNodeId = end.id;
      region.returns.push(end.id);
    }
    return region;
  }

  /** Every name in the condition is a selection-screen name (`PARAMETERS`, `SELECT-OPTIONS`) or a switch constant. */
  private isRunSwitch(s: Statement): boolean {
    let seen = false;
    for (const t of s.tokens.slice(1)) {
      if (t.kind !== 'word') continue;
      const w = t.text.toUpperCase();
      if (SWITCH_WORDS.has(w)) continue;
      const decl = lookup(this.graph.symbols, w, s.index);
      if (decl && (decl.kind === 'parameter' || decl.kind === 'selectOption')) { seen = true; continue; }
      return false;
    }
    return seen;
  }

  /** The innermost `LOOP`/`DO`/`WHILE`/`SELECT` block around statement `i`, the one `EXIT`, `CONTINUE` and `CHECK` act on. */
  private innermostLoop(i: number): Block | null {
    for (let b: Block | null = this.tree.blocks[this.tree.owner[i]] ?? null; b; b = b.parent) {
      if (LOOP_BLOCKS.has(b.kind) && b.opener !== i) return b;
    }
    return null;
  }

  /**
   * Pass 9, the multi-instance marker: does the body of this `LOOP AT` stay inside it? Nothing in it leaves the routine
   * or the program (`RETURN`, `STOP`, `RAISE`, an error message, `LEAVE …`, a `SUBMIT` that does not come back), and no
   * `EXIT`, `CONTINUE` or `CHECK` of this very loop ends an iteration early. Then every row runs the whole body: §5.8's
   * sequential multi-instance activity.
   */
  private bodyStaysInLoop(b: Block): boolean {
    for (let i = b.first + 1; i < b.last; i++) {
      const s = this.list[i];
      if (s.context !== 'abap') continue;
      const u = unitsOf(s.tokens);
      if (LEAVING_KINDS.has(s.kind)) return false;
      if (s.kind === 'Message' && !u.includes('INTO')) {
        const t = messageType(s);
        if (t === 'E' || t === 'A' || t === 'X' || u.includes('RAISING')) return false;
      }
      if (s.kind === 'Submit' && !u.includes('RETURN') && !(u.includes('VIA') && u.includes('JOB'))) return false;
      if ((s.kind === 'Exit' || s.kind === 'Continue' || s.kind === 'Check') && this.innermostLoop(i) === b) return false;
    }
    return true;
  }

  private isAsync(s: Statement): boolean {
    if (s.kind !== 'CallFunction') return false;
    const u = unitsOf(s.tokens);
    const k = u.indexOf('STARTING');
    return k > 0 && u[k + 1] === 'NEW' && u[k + 2] === 'TASK';
  }

  /** `PERFORMING f ON END OF TASK` / `CALLING m ON END OF TASK` whose routine takes the result (`RECEIVE RESULTS`). */
  private receivesResults(s: Statement): boolean {
    const u = unitsOf(s.tokens);
    const k = u.findIndex((w) => w === 'PERFORMING' || w === 'CALLING');
    if (k < 0) return false;
    const name = (u[k + 1] ?? '').replace(/^'|'$/g, '').replace(/^ME->/, '');
    const r = this.graph.routines.find((x) => (x.kind === 'form' || x.kind === 'method') && x.name === name);
    const b = r ? this.blockById.get(r.block) : undefined;
    if (!b) return false;
    for (let i = b.first; i <= b.last; i++) if (this.list[i].kind === 'Receive') return true;
    return false;
  }

  private isCloser(s: Statement): boolean {
    return /^End/.test(s.kind);
  }

  private executable(s: Statement | undefined): boolean {
    if (!s || s.context !== 'abap') return false;
    const e = kindInfo(s.kind).effect;
    return e !== 'declaration' && e !== 'structure' && !['Parameters', 'SelectOptions', 'SelectionScreen'].includes(s.kind);
  }

  private firstExecutable(b: Block): Statement | null {
    for (const c of b.branches[0]?.children ?? []) {
      if (c.type === 'statement' && this.executable(this.list[c.index])) return this.list[c.index];
      if (c.type === 'block' && CONTROL.has(c.block.kind) && c.block.opener !== null) return this.list[c.block.opener];
    }
    return null;
  }

  /** Does a branch hold anything that runs (an assignment counts: a decision over it is a decision the code makes)? */
  private hasExecutable(children: readonly BlockNode[]): boolean {
    return children.some((c) => (c.type === 'statement' ? this.executable(this.list[c.index]) : CONTROL.has(c.block.kind)));
  }

  private lastExecutable(children: BlockNode[]): number | null {
    for (let k = children.length - 1; k >= 0; k--) {
      const c = children[k];
      if (c.type === 'statement' && this.executable(this.list[c.index])) return c.index;
      if (c.type === 'block') return c.block.closer ?? c.block.last;
    }
    return null;
  }

  /** A call of routine `key` at `s`: a sub-process node into its region, or nothing for a folded helper (pass 4). */
  private callRoutine(ctx: RegionCtx, incoming: Pending[], s: Statement, key: string, others: readonly string[] = []): Pending[] | null {
    if (!this.visible.has(key)) {
      this.folded.add(key);
      // A folded technical helper: no step in L6's reading. Today draws its call as a task where it is all an arm
      // does (engine 3.1.0); for today's steps (`todaysSteps`) a task that B7 keeps only where today draws one.
      const helper = this.routineByKey.get(key);
      return this.todaysSteps && helper ? this.seq(this.emit(ctx, incoming, 'task', s, helper.name, { detail: { helperCall: true } })) : null;
    }
    const r = this.routineByKey.get(key)!;
    // A recursive call is drawn and points to the region being read; it is not expanded again (review F23).
    if (ctx.stack.includes(key)) {
      const open = this.regionOf.get(key);
      return this.seq(this.emit(ctx, incoming, this.ruleOnly.has(key) ? 'business-rule-task' : 'sub-process', s, r.name, open ? { expandsTo: open.key, detail: { recursive: true } } : { detail: { recursive: true } }));
    }
    // A chain of calls is read by recursion, so its depth is the depth of the call stack: past the floor the call is
    // drawn and the routine is not opened, and a note says so (today's floor, `skeleton/walk/regions.ts`).
    if (ctx.stack.length >= MAX_EXPANSION && !this.regionOf.has(key)) {
      const b = this.blockById.get(r.block);
      const at = b?.opener !== null && b?.opener !== undefined ? this.list[b.opener] : s;
      this.note('expansion-depth-reached', at, `${r.name} is performed ${MAX_EXPANSION} calls deep, in a chain that starts at ${this.routineByKey.get(ctx.stack[1] ?? ctx.stack[0])?.name ?? ctx.stack[0]}. The call is drawn; what this routine does is not read, so no step inside it is in this skeleton.`);
      return this.seq(this.emit(ctx, incoming, 'sub-process', s, r.name, { detail: { notOpened: true } }));
    }
    const region = this.regionFor(key, 'sub-process', ctx.stack);
    const n = this.emit(ctx, incoming, this.ruleOnly.has(key) ? 'business-rule-task' : 'sub-process', s, r.name, region ? { expandsTo: region.key } : {});
    if (region?.entryNodeId) this.edges.push({ from: n, to: region.entryNodeId, kind: 'sequence', condition: '' });
    // A dispatched call runs one of several implementations: each is a region the call flows into, and each returns.
    const returns = [...(region?.returns ?? [])];
    let implementations = 1;
    for (const k of others) {
      if (k === key || ctx.stack.includes(k) || !this.visible.has(k)) continue;
      const other = this.regionFor(k, 'sub-process', ctx.stack);
      if (!other?.entryNodeId) continue;
      this.edges.push({ from: n, to: other.entryNodeId, kind: 'sequence', condition: '', reason: 'dispatch' });
      returns.push(...other.returns);
      implementations += 1;
    }
    // Which implementation runs is decided at run time: the call is not one implementation's step (pass 7 keeps it).
    if (implementations > 1) { const node = this.nodes.find((x) => x.id === n)!; node.detail = { ...(node.detail ?? {}), dispatch: implementations }; }
    ctx.tries[ctx.tries.length - 1]?.calls.push(n);
    this.boundaries(ctx, s, n, key);
    // A callee that never returns (every path ends the program, a STOP, an error) has no way on after the call (review F01).
    // A guarded routine (pass 8) is skipped when its switch is off: its call always has a way on (second round, F10).
    if (region?.entryNodeId && !returns.length) {
      // A guarded routine that never returns: when its switch is off the flow goes past the call, else it ends there.
      if (region.guard) return incoming.map((p) => ({ ...p, kind: p.condition ? p.kind : 'default' as L6EdgeKind, reason: 'guard-skip' }));
      // The caller's path ends with its callee: an end event behind the call, so the plane has no implicit end. Not
      // where a CATCH around the call takes what the callee raises: the flow goes on through its boundary.
      if (!this.nodes.some((x) => x.kind === 'error-boundary' && x.detail?.attachedTo === n)) this.emit(ctx, this.seq(n), 'end', s, 'END', { detail: { early: true, endsInCallee: true } });
      return [];
    }
    // The flow goes on after the call, and — read flat — from every end the callee returns from.
    return [...this.seq(n), ...returns.map((from) => ({ from, kind: 'sequence' as L6EdgeKind, condition: '', reason: 'return' }))];
  }

  /** Pass 5: a call inside a TRY whose callee raises what one of its CATCHes takes gets an error boundary. */
  private boundaries(ctx: RegionCtx, s: Statement, node: string, callee: string): void {
    if (!ctx.tries.length) return;
    const reach = new Set<string>([callee]);
    const queue = [callee];
    while (queue.length) for (const c of this.callees.get(queue.shift()!) ?? []) if (!reach.has(c)) { reach.add(c); queue.push(c); }
    let hung = false;
    for (const t of ctx.tries) {
      for (const x of this.flow.raises) {
        if (!reach.has(x.routine)) continue;
        for (const h of x.handlers) {
          const arm = t.catches.get(h.statement);
          if (!arm) continue;
          if (!hung) {
            const b = this.id(s.index, 1);
            this.nodes.push({ id: b, kind: 'error-boundary', label: x.exception ?? 'EXCEPTION', anchor: this.anchor(s), region: ctx.key, container: ctx.container, detail: { attachedTo: node } });
            arm.push({ from: b, kind: 'boundary', condition: x.exception ?? '' });
            hung = true;
          }
          // Read flat, the raise itself flows into the CATCH that takes it (the route of `flow.ts`).
          const raised = this.nodes.find((n) => n.kind === 'end-error' && n.anchor?.statementIndex === x.statement);
          if (raised) arm.push({ from: raised.id, kind: 'boundary', condition: x.exception ?? '' });
        }
      }
    }
  }

  /** Pass 3, one statement: what leaves the path, what it shows, reads, writes and calls. */
  /**
   * For today's steps (`todaysSteps`): what L6's own reading draws nothing for but today's map does, for B7 to keep
   * where today draws it. Null where the statement is L6's to read.
   */
  private todaysStep(ctx: RegionCtx, incoming: Pending[], s: Statement): Pending[] | null {
    if (!this.todaysSteps) return null;
    const refs = this.refsAt.get(s.index) ?? [];
    switch (s.kind) {
      case 'NewPage':
      case 'Uline':
      case 'Skip':
      case 'Format':
      case 'NewLine':
        // List layout: today draws a list step on some of them (a `NEW-PAGE PRINT ON` that sends the list to the
        // spool, a `ULINE` that opens a list block).
        if (s.chain && s.chain.index > 0) return incoming;
        return this.seq(this.emit(ctx, incoming, 'output', s, unitsOf(s.tokens)[0] ?? s.kind));
      case 'Write':
        // A later part of a `WRITE:` chain: one list line with the first in L6's reading; today sometimes draws a part
        // as a list step of its own (a run it cut off). Only the later parts; the first is L6's.
        return s.chain && s.chain.index > 0 ? this.seq(this.emit(ctx, incoming, 'output', s, 'WRITE')) : null;
      case 'Append':
      case 'Collect':
        // A row added to an internal table (roadmap 3.0.7): a plain task where today draws one.
        return this.seq(this.emit(ctx, incoming, 'task', s, s.kind.toUpperCase(), { detail: { operation: s.kind.toUpperCase(), internalTable: true } }));
      case 'With': {
        // `WITH +cte AS ( SELECT … ) SELECT …`: a read of the tables its subqueries name.
        const read = refs.find((r) => r.kind === 'table' && r.use === 'read');
        return read ? this.seq(this.emit(ctx, incoming, 'read', s, read.name ?? 'WITH')) : incoming;
      }
      case 'Assignment': {
        // ADBC: `lv = lo_stmt->execute_update( lv_sql ).` runs native SQL through a functional call in an assignment;
        // today draws it as an opaque call, so the CATCH around it has its step.
        const k = s.tokens.findIndex((t, i) => i > 0 && /^EXECUTE_(?:UPDATE|QUERY|DDL)$/i.test(t.text) && s.tokens[i - 1].text === '->' && s.tokens[i + 1]?.text === '(');
        return k > 0 ? this.seq(this.emit(ctx, incoming, 'call-opaque', s, s.tokens[k].text.toUpperCase(), { detail: { nativeSql: true } })) : null;
      }
      default:
        return null;
    }
  }

  /**
   * For today's steps (`todaysSteps`): rule 2 of today's skeleton, a macro takes effect where it is used. The leaf
   * effects of the body (a database write or read, a function module call, a message, a list or file output; today's
   * `macroEffectNode`) are drawn one after the other, each anchored at the call site, so B7 and the facets of today's
   * map (`fromMacro`, the definition as second range) meet them there. A branch inside the body is not drawn (its
   * condition holds `&1`), nor a nested macro (today reads neither). Null when the body draws nothing.
   */
  private macroSteps(ctx: RegionCtx, incoming: Pending[], s: Statement): Pending[] | null {
    const name = (s.tokens[0]?.text ?? '').toUpperCase();
    const block = this.tree.blocks.find((b) => b.kind === 'define' && b.opener !== null && (b.name ?? '').toUpperCase() === name);
    if (!block || block.opener === null) return null;
    const body = this.list.slice(block.opener + 1, block.closer ?? block.last + 1).filter((x) => x.context === 'macro');
    let cur = incoming;
    let drawn = false;
    const step = (kind: L6NodeKind, label: string, detail: Record<string, string | number | boolean | string[]> = {}) => {
      drawn = true;
      return this.emit(ctx, cur, kind, s, label, { detail: { ...detail, fromMacro: name } });
    };
    for (const x of body) {
      if (!cur.length) break;
      const u = unitsOf(x.tokens);
      const refs = this.refsAt.get(x.index) ?? [];
      switch (x.kind) {
        case 'Insert':
        case 'Update':
        case 'Modify':
        case 'Delete': {
          const w = refs.find((r) => r.kind === 'table' && r.use === 'write');
          if (w) cur = this.seq(step('write', w.name ?? u[1] ?? x.kind, { operation: u[0] }));
          else if (x.kind !== 'Update') cur = this.seq(step('task', u[1] ?? x.kind, { operation: u[0], internalTable: true }));
          break;
        }
        case 'Select':
        case 'SelectLoop': {
          const r = refs.find((y) => y.kind === 'table' && y.use === 'read');
          if (r) cur = this.seq(step('read', r.name ?? u[0]));
          break;
        }
        case 'CallFunction': {
          const fm = refs.find((r) => r.kind === 'functionModule')?.name;
          if (fm) cur = this.seq(step(POPUP.test(fm) ? 'user-task' : SENDING.test(fm) ? 'send-task' : 'service-task', fm));
          break;
        }
        case 'Message': {
          if (u.includes('INTO')) break;
          const t = messageType(x);
          if (t === 'E' || t === 'A' || t === 'X') { step('end-error', u[1] ?? 'MESSAGE'); cur = []; }
          else cur = this.seq(step('output', u[1] ?? 'MESSAGE'));
          break;
        }
        default:
          if (OUTPUT_KINDS.has(x.kind) && !(x.chain && x.chain.index > 0)) cur = this.seq(step('output', x.kind === 'Write' ? 'WRITE' : u[2] ?? u[1] ?? x.kind));
      }
    }
    return drawn ? cur : null;
  }

  private statementStep(ctx: RegionCtx, incoming: Pending[], s: Statement): Pending[] {
    const u = unitsOf(s.tokens);
    const refs = this.refsAt.get(s.index) ?? [];
    const asToday = this.todaysStep(ctx, incoming, s);
    if (asToday) return asToday;
    switch (s.kind) {
      case 'Check': {
        incoming = this.headCalls(ctx, incoming, s);
        if (!incoming.length) return [];
        const g = this.emit(ctx, incoming, 'gateway', s, text(s), { detail: { check: true } });
        const fail: Pending = { from: g, kind: 'default', condition: '', reason: ctx.loop ? 'check-leaves-loop' : 'check-leaves-form' };
        if (ctx.loop) ctx.loop.continues.push(fail);
        else ctx.exits.push(fail);
        return [{ from: g, kind: 'conditional', condition: text(s) }];
      }
      case 'Exit':
        if (ctx.loop) { ctx.loop.breaks.push(...incoming.map((p) => ({ ...p, reason: 'exit-loop' }))); return []; }
        ctx.returns.push(this.emit(ctx, incoming, 'end', s, 'EXIT', { detail: { early: true } }));
        return [];
      case 'Continue':
        if (ctx.loop) ctx.loop.continues.push(...incoming);
        return [];
      case 'CommitWork':
      case 'RollbackWork': {
        // An LUW event draws no node (a commit boundary is IT knowledge, today's `commit-boundary`); the flow carries it.
        const kind = s.kind === 'CommitWork' ? 'commit' : 'rollback';
        const andWait = kind === 'commit' && u[2] === 'AND' && u[3] === 'WAIT';
        if (!this.luwEvents.some((e) => e.statementIndex === s.index)) this.luwEvents.push({ kind, statementIndex: s.index, row: s.start.row, token: andWait ? 'COMMIT WORK AND WAIT' : u.slice(0, 2).join(' '), andWait });
        return incoming.map((p) => ({ ...p, luw: p.luw ?? s.index }));
      }
      case 'RaiseEvent': {
        // `RAISE EVENT e`: the handlers of the source registered for it run now, one after the other, and the raiser
        // goes on after them (review F07). Each handler stays an entry of its own as well (decision (i)).
        let cur = incoming;
        const seen = new Set<string>();
        for (const e of this.edgesAt.get(s.index) ?? []) {
          if (e.kind !== 'event' || !e.to || seen.has(e.to) || !this.visible.has(e.to)) continue;
          seen.add(e.to);
          cur = this.callRoutine(ctx, cur, s, e.to) ?? cur;
          if (!cur.length) break;
        }
        // No handler of the source is registered: who handles it is decided at run time. Today draws an opaque call on
        // the event (§5.8); for today's steps (`todaysSteps`) so does L6.
        if (!seen.size && this.todaysSteps) return this.seq(this.emit(ctx, incoming, 'call-opaque', s, (u[2] ?? 'EVENT').toUpperCase()));
        return cur;
      }
      case 'MacroCall': {
        const expanded = this.todaysSteps ? this.macroSteps(ctx, incoming, s) : null;
        if (expanded) return expanded;
        this.note('macro-call', s, 'A macro call: its body is not expanded by this reading, so what it does is not drawn here.');
        return incoming;
      }
      case 'Return':
        ctx.returns.push(this.emit(ctx, incoming, 'end', s, 'RETURN', { detail: { early: true } }));
        return [];
      case 'LeaveToListProcessing':
        // Asks for list processing after the current dialog step; the module goes on and builds the list (review F24).
        return incoming;
      case 'Stop':
        // STOP ends the selection event; the runtime goes on with END-OF-SELECTION (review F25, linked in `build`).
        this.emit(ctx, incoming, 'end', s, 'STOP', { detail: { early: true, stop: true } });
        return [];
      case 'LeaveProgram':
      case 'LeaveToTransaction':
      case 'LeaveToScreen':
      case 'LeaveScreen':
      case 'LeaveListProcessing':
      case 'Leave':
        this.emit(ctx, incoming, 'end', s, u.slice(0, 3).join(' '), { detail: { early: true } });
        return [];
      case 'RaiseException':
      case 'Raise': {
        const route = this.flow.raises.find((x) => x.statement === s.index);
        const n = this.emit(ctx, incoming, 'end-error', s, u[2] === 'TYPE' ? u[3] ?? 'EXCEPTION' : u[1] ?? 'RAISE', { detail: { raise: route?.exception ?? '' } });
        for (const t of ctx.tries) for (const h of route?.handlers ?? []) t.catches.get(h.statement)?.push({ from: n, kind: 'boundary', condition: route?.exception ?? '' });
        // A classic exception (`RAISE e` in a function module or method) ends the routine and returns to its caller
        // where a caller of the source maps it to sy-subrc (`EXCEPTIONS e = n` or `OTHERS`) and goes on (review F13).
        if (s.kind === 'Raise' && this.classicReturns(s.index)) ctx.returns.push(n);
        return [];
      }
      case 'Message': {
        // `MESSAGE … INTO lv`: the text is put into a variable; nothing is shown and the flow goes on.
        if (u.includes('INTO')) return incoming;
        const t = messageType(s);
        // An error message is shown, then ends the path: the message (output) and the error end, on one statement.
        if (t === 'E' || t === 'A' || t === 'X' || u.includes('RAISING')) {
          const shown = this.emit(ctx, incoming, 'output', s, u[1] ?? 'MESSAGE');
          const ended = this.emit(ctx, this.seq(shown), 'end-error', s, u[1] ?? 'MESSAGE');
          // `MESSAGE … RAISING e`: a classic exception when the caller maps it; it returns there, as `RAISE e` (review F13).
          if (u.includes('RAISING') && this.classicReturns(s.index)) ctx.returns.push(ended);
          return [];
        }
        return this.seq(this.emit(ctx, incoming, 'output', s, u[1] ?? 'MESSAGE'));
      }
      case 'Write':
        // One node per written statement: the parts of a chain are one list line.
        if (s.chain && s.chain.index > 0) return incoming;
        return this.seq(this.emit(ctx, incoming, 'output', s, 'WRITE'));
      case 'OpenDataset':
      case 'CloseDataset':
      case 'Transfer':
      case 'ReadDataset':
        return this.seq(this.emit(ctx, incoming, 'output', s, u[2] ?? u[1] ?? s.kind));
      case 'Select':
      case 'SelectLoop':
      case 'OpenCursor':
      case 'Fetch':
      case 'ReadEntities':
        return this.seq(this.emit(ctx, incoming, 'read', s, refs.find((r) => r.kind === 'table' && r.use === 'read')?.name ?? u[0]));
      case 'Insert':
      case 'Update':
      case 'Modify':
      case 'Delete':
      case 'ModifyEntities': {
        const w = refs.find((r) => r.kind === 'table' && r.use === 'write');
        // A change to an internal table (roadmap 3.0.7): no node in L6's reading; for today's shape (`forToday`) a plain
        // task (`todaysSteps`), which B7 keeps only where today's map draws one on the statement (today's label and detail).
        if (!w && this.todaysSteps && s.kind !== 'Update' && s.kind !== 'ModifyEntities') return this.seq(this.emit(ctx, incoming, 'task', s, u[1] ?? s.kind, { detail: { operation: u[0], internalTable: true } }));
        if (!w && s.kind !== 'ModifyEntities') return incoming;
        return this.seq(this.emit(ctx, incoming, 'write', s, w?.name ?? 'ENTITIES'));
      }
      case 'AuthorityCheck':
        return this.seq(this.emit(ctx, incoming, 'task', s, refs.find((r) => r.kind === 'authorizationObject')?.name ?? 'AUTHORITY-CHECK'));
      case 'CallTransaction':
        return this.seq(this.emit(ctx, incoming, 'transaction', s, refs.find((r) => r.kind === 'transaction')?.name ?? 'CALL TRANSACTION'));
      case 'Submit': {
        const n = this.emit(ctx, incoming, 'call-activity', s, refs.find((r) => r.kind === 'program')?.name ?? 'SUBMIT');
        return u.includes('RETURN') ? this.seq(n) : [];
      }
      case 'CallScreen':
      case 'CallSelectionScreen':
        return this.seq(this.emit(ctx, incoming, 'user-task', s, u.slice(0, 3).join(' ')));
      case 'CallBadi':
      case 'CallCustomerFunction':
      case 'Receive':
        return this.seq(this.emit(ctx, incoming, 'service-task', s, u.slice(0, 3).join(' ')));
      default:
        return this.callStep(ctx, incoming, s);
    }
  }

  /** Pass 3, a call: a drawn routine of the source, a routine of another object, or a call out of the source. */
  private callStep(ctx: RegionCtx, incoming: Pending[], s: Statement): Pending[] {
    const u = unitsOf(s.tokens);
    const at = this.edgesAt.get(s.index) ?? [];
    const refs = this.refsAt.get(s.index) ?? [];
    // A registration, not a call: `PERFORM f ON COMMIT|ROLLBACK` and `CALL FUNCTION … IN UPDATE|BACKGROUND TASK` run the
    // routine later (at COMMIT WORK, in the update or a background work process), or never (ROLLBACK WORK). The step
    // registers it; the routine is a process of its own, started from outside this flow (review F02, F08).
    const deferred = this.deferredCall(s);
    if (deferred && at.some((e) => e.to)) {
      const key = at.find((e) => e.to)!.to!;
      return this.seq(this.emit(ctx, incoming, 'service-task', s, this.routineByKey.get(key)?.name ?? key, { detail: { deferred, implementation: key } }));
    }
    if (s.kind === 'Perform') {
      const local = at.find((e) => e.to);
      if (local) return this.callRoutine(ctx, incoming, s, local.to!) ?? incoming;
      const ext = at[0];
      const target = ext ? this.targetOf(ext) : null;
      return this.seq(this.emit(ctx, incoming, ext?.how === 'external' || target ? 'call-activity' : 'call-opaque', s, (u[1] === '(' ? u[2] : u[1]) ?? 'PERFORM', target ? { detail: { target } } : {}));
    }
    if (s.kind === 'CallFunction') {
      const local = at.find((e) => e.kind === 'function' && e.to);
      if (local) return this.callRoutine(ctx, incoming, s, local.to!) ?? incoming;
      const name = refs.find((r) => r.kind === 'functionModule')?.name ?? '';
      const kind: L6NodeKind = POPUP.test(name) ? 'user-task' : SENDING.test(name) ? 'send-task' : 'service-task';
      const target = at.map((e) => this.targetOf(e)).find((x) => x) ?? null;
      // A registration of a module another object defines points to it but is not linked as a call (second round, F02).
      const later = this.deferredCall(s);
      if (later) return this.seq(this.emit(ctx, incoming, kind, s, name || 'CALL FUNCTION', { detail: { deferred: later, ...(target ? { implementation: target } : {}) } }));
      return this.seq(this.emit(ctx, incoming, kind, s, name || 'CALL FUNCTION', target ? { detail: { target } } : {}));
    }
    // Method calls and constructors.
    const calls = at.filter((e) => e.kind === 'method' || e.kind === 'constructor');
    const local = calls.filter((e) => e.to && this.visible.has(e.to));
    if (local.length) return this.callRoutine(ctx, incoming, s, local[0].to!, local.slice(1).map((e) => e.to!)) ?? incoming;
    for (const e of calls) if (e.to) this.folded.add(e.to);
    // A method of another object of the upload (the global class a user exit calls): a call activity, linked later.
    const across = calls.map((e) => this.targetOf(e)).find((x) => x);
    if (across) return this.seq(this.emit(ctx, incoming, 'call-activity', s, across.replace(/^METHOD /, ''), { detail: { target: across } }));
    // `CREATE OBJECT o TYPE (lv_class)`: a class named at run time is created; which constructor runs is not known
    // (review F26).
    if (s.kind === 'CreateObject' && !calls.length) {
      const u2 = unitsOf(s.tokens);
      const ti = u2.indexOf('TYPE');
      if (ti > 0 && u2[ti + 1] === '(') return this.seq(this.emit(ctx, incoming, 'call-opaque', s, text(s, 0).slice(0, 60)));
    }
    const standalone = s.kind === 'MethodCall' || s.kind === 'CallMethod';
    // A standalone call nothing resolves: a dynamic `CALL METHOD (c)=>(m)`, or a method inherited from a class
    // outside the source (`copy_data_to_ref( )` of an SAP superclass).
    if (standalone && !calls.length) return this.seq(this.emit(ctx, incoming, 'call-opaque', s, text(s, 0).slice(0, 60)));
    const outside = calls.find((x) => x.kind === 'method' && !x.to);
    if (standalone && outside) {
      const method = (outside.external ?? '').split(/=>|->|~/).pop() ?? '';
      return this.seq(this.emit(ctx, incoming, ALV_DISPLAY.test(method) ? 'user-task' : 'call-opaque', s, outside.external ?? 'CALL METHOD'));
    }
    return incoming;
  }

  private walk(children: readonly BlockNode[], incoming: Pending[], ctx: RegionCtx): Pending[] {
    let cur = incoming;
    for (let k = 0; k < children.length; k++) {
      const c = children[k];
      if (!cur.length) {
        // Nothing reaches the rest: an abort (`LEAVE PROGRAM`, `RAISE`, an error message, …) cut it off.
        const rest = children.slice(k).find((x) => (x.type === 'block' ? CONTROL.has(x.block.kind) : this.executable(this.list[x.index])));
        const at = rest ? (rest.type === 'block' ? this.list[rest.block.opener ?? rest.block.first] : this.list[rest.index]) : null;
        if (at && !this.isCloser(at)) this.note('unreachable-after-abort', at, 'Nothing reaches this statement: the path before it ends (an abort, a RETURN, a raise), so it is not drawn.');
        break;
      }
      if (c.type === 'block') { cur = this.blockStep(ctx, cur, c.block); continue; }
      const s = this.list[c.index];
      if (s.context !== 'abap') continue;
      if (this.isAsync(s)) {
        const fork = this.parallel(ctx, cur, children, k);
        if (fork) { cur = fork.out; k = fork.resume - 1; continue; }
      }
      cur = this.statementStep(ctx, cur, s);
    }
    return cur;
  }

  /**
   * Pass 10, parallelism (roadmap 2.17 (a)): two or more `CALL FUNCTION … STARTING NEW TASK` standing together (only
   * declarations between them) that the source waits for (`WAIT UNTIL` / `WAIT FOR ASYNCHRONOUS TASKS` right after) or
   * whose result a callback takes (`RECEIVE RESULTS`) are one fork. The join is the `WAIT`; without one the caller is
   * one more branch of the fork and the tasks end outside the program (`fork-without-join`).
   */
  private parallel(ctx: RegionCtx, incoming: Pending[], children: readonly BlockNode[], k: number): { out: Pending[]; resume: number } | null {
    const members: Statement[] = [];
    let j = k;
    for (; j < children.length; j++) {
      const c = children[j];
      if (c.type === 'block') break;
      const s = this.list[c.index];
      if (s.context === 'abap' && !this.executable(s)) continue;
      if (!this.isAsync(s)) break;
      members.push(s);
    }
    if (members.length < 2) return null;
    let join: Statement | null = null;
    for (let w = j; w < children.length; w++) {
      const c = children[w];
      if (c.type === 'block') break;
      const s = this.list[c.index];
      if (s.context === 'abap' && !this.executable(s)) continue;
      const u = unitsOf(s.tokens);
      if (s.kind === 'Wait' && (u.includes('UNTIL') || (u[1] === 'FOR' && u[2] === 'ASYNCHRONOUS'))) { join = s; j = w + 1; }
      break;
    }
    if (!join && !members.some((m) => this.receivesResults(m))) return null;
    const first = members[0];
    const fork = this.emit(ctx, incoming, 'parallel-gateway', first, 'STARTING NEW TASK', { detail: { direction: 'diverging', branches: members.length } });
    const exits: Pending[] = [];
    for (const m of members) exits.push(...this.statementStep(ctx, this.seq(fork), m));
    if (!join) {
      this.note('fork-without-join', first, `${members.length} tasks are started asynchronously and nothing in this source waits for them: the branches are drawn without a join.`);
      return { out: this.seq(fork), resume: j };
    }
    const joined = this.emit(ctx, exits, 'parallel-gateway', join, text(join, 0), { detail: { direction: 'converging', branches: members.length } });
    return { out: this.seq(joined), resume: j };
  }

  /**
   * A routine called inside a condition (`IF lcl=>allowed( ) = abap_true`, `CHECK is_valid( ls )`) runs before the
   * decision is taken: its call is drawn in front of the gateway (review F06). Only drawn routines of the source.
   */
  private headCalls(ctx: RegionCtx, incoming: Pending[], s: Statement): Pending[] {
    let cur = incoming;
    const seen = new Set<string>();
    for (const e of this.edgesAt.get(s.index) ?? []) {
      if (!e.to || seen.has(e.to) || !this.visible.has(e.to) || (e.kind !== 'method' && e.kind !== 'function')) continue;
      seen.add(e.to);
      cur = this.callRoutine(ctx, cur, s, e.to) ?? cur;
      if (!cur.length) break;
    }
    return cur;
  }

  /**
   * Does the classic exception raised at `i` return to a caller? Where a call of the source maps it (`EXCEPTIONS e = n`
   * or `OTHERS`), or where nothing in this object calls the routine (a function module or method called from another
   * object or program, whose caller maps its exceptions there). A caller here that does not map it gets a runtime error.
   */
  private classicReturns(i: number): boolean {
    const route = this.flow.raises.find((x) => x.statement === i);
    if (!route) return false;
    if (route.handlers.length) return true;
    return !this.graph.edges.some((e) => e.to === route.routine && e.from !== route.routine);
  }

  /** `PERFORM … ON COMMIT|ROLLBACK`, `CALL FUNCTION … IN UPDATE TASK|IN BACKGROUND TASK`: when the routine runs, or null. */
  private deferredCall(s: Statement): string | null {
    const u = unitsOf(s.tokens);
    if (s.kind === 'Perform') {
      const on = u.indexOf('ON');
      return on > 0 && (u[on + 1] === 'COMMIT' || u[on + 1] === 'ROLLBACK') ? `on-${u[on + 1].toLowerCase()}` : null;
    }
    if (s.kind === 'CallFunction') {
      const k = u.indexOf('TASK');
      return k > 1 && u[k - 2] === 'IN' && (u[k - 1] === 'UPDATE' || u[k - 1] === 'BACKGROUND') ? `${u[k - 1].toLowerCase()}-task` : null;
    }
    return null;
  }

  /** Pass 3, a decision: a gateway with an arm per branch; not drawn when no arm runs anything or moves control. */
  private decision(ctx: RegionCtx, incoming: Pending[], b: Block, opener: Statement): Pending[] {
    incoming = this.headCalls(ctx, incoming, opener);
    if (!incoming.length) return [];
    const mark = this.nodes.length;
    const g = this.id(opener.index);
    const outs: Pending[] = [];
    let transfers = false;
    let hasDefault = false;
    for (const br of b.branches) {
      const head = br.head !== null ? this.list[br.head] : opener;
      // `CASE x.` names the selector; only its `WHEN`s are arms (review F18).
      if (b.kind === 'case' && head.kind === 'Case' && !this.hasExecutable(br.children)) continue;
      const isDefault = head.kind === 'Else' || (head.kind === 'When' && unitsOf(head.tokens)[1] === 'OTHERS');
      if (isDefault) hasDefault = true;
      const arm: Pending[] = [{ from: g, kind: isDefault ? 'default' : 'conditional', condition: head.kind === 'Else' ? 'else' : text(head) }];
      const before = { exits: ctx.exits.length, br: ctx.loop?.breaks.length ?? 0, co: ctx.loop?.continues.length ?? 0, nodes: this.nodes.length };
      let out = this.walk(br.children, arm, ctx);
      const moved = ctx.exits.length > before.exits || (ctx.loop && (ctx.loop.breaks.length > before.br || ctx.loop.continues.length > before.co));
      const untouched = this.nodes.length === before.nodes && !moved && out.length === 1 && out[0] === arm[0];
      // Engine 3.1.0's flag step, carried into L6 (owner 25.11.2026): an arm that draws nothing but sets a flag a
      // later decision reads is that decision taken in advance — a task on the assignment.
      const flag = untouched ? this.flagStep(ctx, arm, br.children, b) : null;
      if (flag) out = this.seq(flag);
      // An arm that only sets flags no later decision reads decides nothing on the map (owner 25.11.2026).
      // With `flagDecisions` (the product's B8) the decision is drawn; B7 keeps it only where today's map draws it.
      const flagsOnly = untouched && !flag && !this.flagDecisions && this.onlyFlags(br.children);
      if ((this.hasExecutable(br.children) && !flagsOnly) || this.nodes.length > before.nodes || moved || out.length !== 1 || out[0] !== arm[0]) transfers = true;
      outs.push(...out);
    }
    if (!hasDefault) outs.push({ from: g, kind: 'default', condition: '' });
    if (!transfers) { this.used.delete(g); return incoming; }
    this.nodes.splice(mark, 0, { id: g, kind: 'gateway', label: text(opener) || unitsOf(opener.tokens)[0], anchor: this.anchor(opener), region: ctx.key, container: ctx.container });
    this.connect(incoming, g);
    return outs;
  }

  /** A flag assignment `field = value` (value one literal, number, `abap_true`/`space`, a constant): field and value. */
  private flagOf(st: Statement): { field: string; value: string } | null {
    if (st.kind !== 'Assignment' || st.headCount) return null;
    const t = st.tokens;
    const eq = t.findIndex((x) => x.kind === 'punct' && x.text === '=');
    if (eq < 1) return null;
    // `cls=>constant` is one value written in three tokens without blanks.
    if (eq === t.length - 4 && t[eq + 2].text === '=>' && !t[eq + 2].spaceBefore && !t[eq + 3].spaceBefore && t[eq + 1].kind === 'word' && t[eq + 3].kind === 'word') {
      for (let i = 1; i < eq; i++) if (t[i].spaceBefore) return null;
      const target = t.slice(0, eq).map((x) => x.text).join('');
      return /^(?:<[\w/]+>|[\w/]+)(?:-[\w/]+)*$/i.test(target) ? { field: target, value: `${t[eq + 1].text}=>${t[eq + 3].text}` } : null;
    }
    if (eq !== t.length - 2) return null;
    // The target written without blanks (`gs_x-flag`, `<fs>-flag`): one name.
    for (let i = 1; i < eq; i++) if (t[i].spaceBefore) return null;
    const field = t.slice(0, eq).map((x) => x.text).join('');
    if (!/^(?:<[\w/]+>|[\w/]+)(?:-[\w/]+)*$/i.test(field)) return null;
    const v = t[eq + 1];
    if (v.kind === 'textLiteral' || v.kind === 'stringLiteral' || v.kind === 'number') return { field, value: v.text };
    if (v.kind !== 'word' || !/^[\w/]+(?:=>[\w/]+)?$/.test(v.text)) return null;
    const u = v.text.toUpperCase();
    if (FLAG_VALUES.has(u) || u.includes('=>') || this.constantNames().has(u)) return { field, value: v.text };
    return null;
  }

  private constantsCache: Set<string> | null = null;
  private constantNames(): Set<string> {
    if (this.constantsCache) return this.constantsCache;
    const out = new Set<string>();
    for (const st of this.list) {
      if (st.kind !== 'Constants') continue;
      const own = unitsOf(st.tokens.slice(st.headCount));
      const name = st.headCount ? own[0] : own[1];
      if (name && name !== 'BEGIN' && name !== 'END') out.add(name);
    }
    return (this.constantsCache = out);
  }

  /** The statements of an arm, nested blocks included. */
  private armStatements(children: readonly BlockNode[]): Statement[] {
    const out: Statement[] = [];
    for (const c of children) {
      if (c.type === 'statement') out.push(this.list[c.index]);
      else for (let i = c.block.first; i <= c.block.last; i++) out.push(this.list[i]);
    }
    return out;
  }

  /** Every executable statement of the arm is a flag assignment (and there is one). */
  private onlyFlags(children: readonly BlockNode[]): boolean {
    const xs = this.armStatements(children).filter((x) => this.executable(x));
    return xs.length > 0 && xs.every((x) => this.flagOf(x) !== null);
  }

  /** Rows of the decisions outside `own` whose condition reads `field`, the same variable (same declaration). */
  private decisionsReading(field: string, own: Block, at: number): number[] {
    const name = field.toUpperCase();
    const head = name.split('-')[0];
    const mine = lookup(this.graph.symbols, head, at);
    const rows: number[] = [];
    for (const st of this.list) {
      if (!DECIDING.has(st.kind) || (st.index >= own.first && st.index <= own.last)) continue;
      const units = unitsOf(st.tokens);
      if (!units.some((u) => u === name)) continue;
      const theirs = lookup(this.graph.symbols, head, st.index);
      if (mine !== theirs) continue;
      if (!rows.includes(st.start.row)) rows.push(st.start.row);
    }
    return rows;
  }

  /** Engine 3.1.0's `flagStep` in L6: the first flag of a drawing-free arm a later decision reads, as a task. */
  private flagStep(ctx: RegionCtx, arm: Pending[], children: readonly BlockNode[], b: Block): string | null {
    const flags: Array<{ field: string; value: string; st: Statement; readAt: number[] }> = [];
    const texts: string[] = [];
    for (const st of this.armStatements(children)) {
      const f = this.flagOf(st);
      if (!f) continue;
      if (/^['`]/.test(f.value)) {
        const said = f.value.slice(1, -1).replace(/''/g, "'").trim();
        if (/[A-Za-z]{2}/.test(said) && said.includes(' ')) texts.push(said);
      }
      const readAt = this.decisionsReading(f.field, b, st.index);
      if (readAt.length) flags.push({ ...f, st, readAt });
    }
    if (!flags.length) return null;
    const first = flags[0];
    const label = first.st.tokens.map((t) => t.text).join(' ').replace(/ - /g, '-').replace(/\s*=\s*/, ' = ');
    return this.emit(ctx, arm, 'task', first.st, label, {
      detail: {
        flagStep: true,
        flag: first.field.toUpperCase(),
        value: first.value,
        ...(flags.length > 1 ? { flags: flags.map((f) => f.field.toUpperCase()) } : {}),
        readAtLines: first.readAt.map(String),
        ...(texts.length ? { programTexts: texts } : {}),
      },
    });
  }

  /** Pass 3, a loop: the body, its loop-back, `EXIT` out of it, `CONTINUE` and a failed `CHECK` back to it. */
  private loop(ctx: RegionCtx, incoming: Pending[], b: Block, opener: Statement): Pending[] {
    const mark = this.nodes.length;
    const l = this.id(opener.index);
    const loop: LoopCtx = { node: l, breaks: [], continues: [] };
    const outer = ctx.loop;
    ctx.loop = loop;
    const body = this.walk(b.branches[0]?.children ?? [], [{ from: l, kind: 'conditional', condition: 'next row' }], ctx);
    ctx.loop = outer;
    if (!this.hasExecutable(b.branches[0]?.children ?? []) && this.nodes.length === mark && !loop.breaks.length) { this.used.delete(l); return incoming; }
    const over = unitsOf(opener.tokens);
    const multi = b.kind === 'loop' && over[1] === 'AT' && !!over[2] && this.bodyStaysInLoop(b);
    this.nodes.splice(mark, 0, { id: l, kind: 'loop', label: text(opener) || unitsOf(opener.tokens)[0], anchor: this.anchor(opener), region: ctx.key, container: ctx.container,
      ...(multi ? { detail: { loopKind: 'multi-instance', over: over[2].replace(/\[\]$/, ''), multiInstance: true, isSequential: true } } : {}) });
    this.connect(incoming, l);
    for (const p of [...body, ...loop.continues]) this.edges.push({ from: p.from, to: l, kind: p.kind === 'sequence' ? 'loop-back' : p.kind, condition: p.condition, ...(p.reason ? { reason: p.reason } : {}), ...(p.luw !== undefined ? { luw: p.luw } : {}) });
    // A bare `DO.` has no end of its own: only `EXIT` (or what leaves the routine) gets past it (review F17).
    if (b.kind === 'do' && over.length === 1) return loop.breaks;
    return [{ from: l, kind: 'default', condition: '' }, ...loop.breaks];
  }

  /** Pass 3 and 5, a TRY: its body, then each CATCH entered from the raises and calls routed to it. */
  private tryBlock(ctx: RegionCtx, incoming: Pending[], b: Block): Pending[] {
    const t: TryCtx = { catches: new Map(), calls: [], first: null };
    const before = this.nodes.length;
    for (const br of b.branches) if (br.head !== null && this.list[br.head].kind === 'Catch') t.catches.set(br.head, []);
    ctx.tries.push(t);
    const outs = [...this.walk(b.branches[0]?.children ?? [], incoming, ctx)];
    ctx.tries.pop();
    t.first = this.nodes.length > before ? this.nodes[before].id : null;
    for (const br of b.branches) {
      if (br.head === null || this.list[br.head].kind !== 'Catch') continue;
      const arm = t.catches.get(br.head) ?? [];
      // No raise of the source is routed here: the exception comes from outside (an SAP call, a dynamic call). It can
      // arise at any call of the TRY body; the boundary hangs on the last of them, else on the body's first node.
      if (!arm.length && this.hasExecutable(br.children)) {
        const host = t.calls[t.calls.length - 1] ?? t.first;
        // A boundary event hangs on an activity only, never on a gateway or a loop (review F15).
        const activity = host ? !['gateway', 'parallel-gateway', 'loop', 'start', 'end', 'end-error', 'error-boundary'].includes(this.nodes.find((x) => x.id === host)!.kind) : false;
        const caught = unitsOf(this.list[br.head].tokens)[1] ?? 'CATCH';
        if (host && activity) {
          const h = this.nodes.find((x) => x.id === host)!;
          const bid = this.id(h.anchor?.statementIndex ?? this.list[br.head].index, 1);
          this.nodes.push({ id: bid, kind: 'error-boundary', label: caught, anchor: h.anchor, region: ctx.key, container: ctx.container, detail: { attachedTo: host } });
          arm.push({ from: bid, kind: 'boundary', condition: caught });
        } else arm.push(...incoming.map((p) => ({ ...p, kind: 'boundary' as L6EdgeKind })));
      }
      if (arm.length) outs.push(...this.walk(br.children, arm, ctx));
    }
    // `CLEANUP` (for today's steps, `todaysSteps`; L6's own reading does not walk it): when an exception leaves the TRY
    // uncaught, the cleanup runs and the exception goes on — a boundary on the body's last call, the cleanup's steps,
    // and an error end on the `CLEANUP` that passes the exception on, never the flow after ENDTRY.
    for (const br of b.branches) {
      if (!this.todaysSteps || br.head === null || this.list[br.head].kind !== 'Cleanup' || !this.hasExecutable(br.children)) continue;
      const host = t.calls[t.calls.length - 1] ?? t.first;
      const h = host ? this.nodes.find((x) => x.id === host) : undefined;
      if (!h || ['gateway', 'parallel-gateway', 'loop', 'start', 'end', 'end-error', 'error-boundary'].includes(h.kind)) continue;
      const head = this.list[br.head];
      const bid = this.id(head.index);
      this.nodes.push({ id: bid, kind: 'error-boundary', label: 'CLEANUP', anchor: this.anchor(head), region: ctx.key, container: ctx.container, detail: { attachedTo: host, source: 'CLEANUP' } });
      this.edges.push({ from: host!, to: bid, kind: 'boundary', condition: '' });
      const out = this.walk(br.children, [{ from: bid, kind: 'sequence', condition: '' }], ctx);
      if (out.length) this.emit(ctx, out, 'end-error', head, 'CLEANUP', { detail: { propagates: true } });
    }
    return outs;
  }

  private blockStep(ctx: RegionCtx, incoming: Pending[], b: Block): Pending[] {
    const opener = b.opener !== null ? this.list[b.opener] : null;
    if (!opener) return incoming;
    switch (b.kind) {
      case 'if':
      case 'case':
      case 'at':
      case 'onChange':
        return this.decision(ctx, incoming, b, opener);
      case 'loop':
      case 'do':
      case 'while':
      case 'select':
      case 'provide':
        return this.loop(ctx, incoming, b, opener);
      case 'try':
        return this.tryBlock(ctx, incoming, b);
      default:
        // Enhancements, test seams, CATCH SYSTEM-EXCEPTIONS: their body runs in place.
        return this.walk(b.branches[0]?.children ?? [], incoming, ctx);
    }
  }

  /**
   * Pass 7, the small-region collapse (`DESIGN.md` §5.8: a routine is drawn as a collapsed sub-process only above three
   * elements). The call of a routine whose region holds one to three elements, at least one of them a step, takes the
   * kind of its dominant step (`DOMINANT_ORDER`) and `detail.collapsedFrom`; the region stays underneath. A routine
   * holding a phase of its own (a sub-process call that did not collapse) or a multi-instance body stays a
   * sub-process; a business rule keeps its kind. Only kinds change: no node or edge is added or dropped. Repeated
   * until nothing moves, so a chain of small routines settles innermost first.
   */
  private collapse(): void {
    const inRegion = new Map<string, L6Node[]>();
    const callersOf = new Map<string, L6Node[]>();
    for (const n of this.nodes) {
      (inRegion.get(n.region) ?? inRegion.set(n.region, []).get(n.region)!).push(n);
      if (n.expandsTo) (callersOf.get(n.expandsTo) ?? callersOf.set(n.expandsTo, []).get(n.expandsTo)!).push(n);
    }
    for (let pass = 0; pass <= this.regions.length; pass++) {
      let changed = false;
      for (const region of this.regions) {
        if (region.kind !== 'sub-process') continue;
        const callers = callersOf.get(region.key) ?? [];
        if (!callers.length) continue;
        const inner = (inRegion.get(region.key) ?? []).filter((n) => n.id !== region.entryNodeId && n.id !== region.endNodeId && n.detail?.early !== true);
        const keep = () => { for (const c of callers) c.collapsed = false; };
        // A call dispatched to several implementations is none of them: it stays a sub-process.
        if (callers.some((c) => typeof c.detail?.dispatch === 'number')) { keep(); continue; }
        if (inner.some((n) => n.detail?.multiInstance === true)) { keep(); continue; }
        if (this.ruleOnly.has(region.routine)) { for (const c of callers) c.collapsed = inner.length <= 3; continue; }
        if (inner.some((n) => n.kind === 'sub-process' && n.expandsTo && n.expandsTo !== region.key && !n.collapsed)) {
          for (const c of callers) {
            if (!c.collapsed) { c.collapsed = false; continue; }
            c.collapsed = false;
            c.kind = 'sub-process';
            if (c.detail) delete c.detail.collapsedFrom;
            changed = true;
          }
          continue;
        }
        const steps = inner.filter((n) => DOMINANT_ORDER.includes(n.kind));
        if (!inner.length || inner.length > 3 || !steps.length) { keep(); continue; }
        const dominant = [...steps].sort((a, b) => DOMINANT_ORDER.indexOf(a.kind) - DOMINANT_ORDER.indexOf(b.kind))[0];
        for (const c of callers) {
          if (c.kind !== dominant.kind) changed = true;
          c.kind = dominant.kind;
          c.collapsed = true;
          c.detail = { ...(c.detail ?? {}), collapsedFrom: dominant.label };
        }
      }
      if (!changed) break;
    }
  }

  /**
   * Pass 8, after the walk: the run switch sits on the flow into a guarded region. Each call of it carries
   * `detail.guard`; an unconditional flow into the call takes the condition. A flow that already has one keeps it: an
   * `IF` around the call said something the switch does not, and joining the two would be a condition nobody wrote.
   */
  private applyGuards(): void {
    for (const region of this.regions) {
      if (!region.guard) continue;
      const ids = new Set(this.nodes.filter((n) => n.expandsTo === region.key).map((n) => n.id));
      for (const n of this.nodes) if (ids.has(n.id)) n.detail = { ...(n.detail ?? {}), guard: region.guard.condition };
      const guarded: L6Edge[] = [];
      for (const e of this.edges) {
        if (!ids.has(e.to)) continue;
        // An arm of an IF around the call keeps its own condition (as built); it still needs the way past.
        if (!e.condition) { e.kind = 'conditional'; e.condition = region.guard.condition; guarded.push(e); } else guarded.push({ ...e, kind: e.kind, condition: e.condition, reason: 'arm' });
      }
      // When the switch is off the routine does not run and the flow goes on behind its call: the default flow past it,
      // so a conditional flow is never the only way out (review F10; decision (iv) keeps the condition on the arrow).
      const entry = region.entryNodeId;
      for (const e of guarded) {
        for (const next of this.edges.filter((x) => x.from === e.to && x.to !== entry && x.reason !== 'dispatch')) {
          if (!this.edges.some((x) => x.from === e.from && x.to === next.to && x.reason === 'guard-skip')) {
            const luw = e.luw ?? next.luw;
            const arm = e.reason === 'arm';
            this.edges.push({ from: e.from, to: next.to, kind: arm ? e.kind : 'default', condition: arm ? e.condition : '', reason: 'guard-skip', ...(luw !== undefined ? { luw } : {}) });
          }
        }
      }
    }
  }

  /** Entries in runtime order, the regions their calls reach, and the hand-over between reporting events. */
  build(): L6Skeleton {
    const rank = (r: Routine) => (r.kind === 'event' || r.kind === 'program' ? EVENT_RANK[r.name || 'START-OF-SELECTION'] ?? 4 : 50);
    const ranked = this.entryKeys().map((k) => this.routineByKey.get(k)).filter((r): r is Routine => !!r).sort((a, b) => rank(a) - rank(b) || a.row - b.row);
    const entryRegions: L6Region[] = [];
    for (const r of ranked) {
      const region = this.regionFor(r.key, 'entry', []);
      if (!region) continue;
      region.kind = 'entry';
      // The program region of a source without program-level statements holds nothing: no region.
      if (r.kind === 'program' && !region.entryNodeId) { this.regions.splice(this.regions.indexOf(region), 1); continue; }
      entryRegions.push(region);
    }
    // Reporting events hand over to the next one ABAP raises in the same run.
    // The checks of the selection screen (`AT SELECTION-SCREEN`, `… ON field|BLOCK|RADIOBUTTON GROUP`) run after the input
    // and before START-OF-SELECTION; field checks first. Not the screen's PBO (`OUTPUT`), help, value help or exit
    // command, which run only when the screen is shown or the user asks (review F04).
    const screenCheck = (x: L6Region): number | null => {
      if (x.label !== 'AT SELECTION-SCREEN') return null;
      const r = this.routineByKey.get(x.routine);
      const b = r ? this.blockById.get(r.block) : undefined;
      const u = b?.opener != null ? unitsOf(this.list[b.opener].tokens) : [];
      if (u.some((w) => ['OUTPUT', 'VALUE-REQUEST', 'HELP-REQUEST', 'EXIT-COMMAND'].includes(w))) return null;
      return u[2] === 'ON' ? 3 : 3.5;
    };
    const order = (x: L6Region) => screenCheck(x) ?? x.runtimeRank ?? 4;
    const chain = entryRegions.filter((x) => (REPORT_CHAIN.has(x.label) || screenCheck(x) !== null) && x.entryNodeId).sort((a, b) => order(a) - order(b));
    for (let k = 0; k + 1 < chain.length; k++) {
      for (const from of chain[k].returns) this.edges.push({ from, to: chain[k + 1].entryNodeId!, kind: 'sequence', condition: '', reason: 'runtime-order' });
    }
    // STOP in a selection event hands over to END-OF-SELECTION (review F25).
    const eos = entryRegions.find((x) => x.label === 'END-OF-SELECTION' && x.entryNodeId);
    const fromEos = new Set<string>();
    if (eos) {
      // Regions END-OF-SELECTION reaches through its calls: a STOP there ends the event, it does not restart it.
      const queue = [eos.key];
      while (queue.length) {
        const k = queue.shift()!;
        if (fromEos.has(k)) continue;
        fromEos.add(k);
        for (const n of this.nodes) if (n.region === k && n.expandsTo && !fromEos.has(n.expandsTo)) queue.push(n.expandsTo);
      }
    }
    if (eos) for (const n of this.nodes) if (n.detail?.stop === true && !fromEos.has(n.region)) this.edges.push({ from: n.id, to: eos.entryNodeId!, kind: 'sequence', condition: '', reason: 'stop' });
    this.collapse();
    this.applyGuards();
    return {
      notes: this.notes, luwEvents: this.luwEvents,
      nodes: this.nodes, edges: this.edges, regions: this.regions, entries: entryRegions.map((x) => x.key),
      folded: [...this.folded].filter((k) => !this.regionOf.has(k)).sort(), graph: this.graph, effects: this.effects, flow: this.flow,
    };
  }
}

/**
 * Options of the L6 reading. `prefix` keeps node ids apart across objects; `graph` and `elsewhere` are the upload's.
 * Two switches for the product map (`lib/abap/engine4-process.ts`; the benchmark's raw reading sets neither) draw what L6
 * itself leaves out but today's map shows, so that B7 (`todaysShape`) can keep each one exactly where today's map draws
 * it and take the rest out: `todaysSteps` (B7) a change to an internal table (roadmap 3.0.7), a `RAISE EVENT` no
 * handler of the source takes (an opaque call, §5.8), the read of a `WITH` (a CTE) and an ADBC call in an assignment
 * (CR-07), `todaysEntries` (B1) a function module the source also calls as an entry of its own, `flagDecisions` (B8) a
 * decision whose arms only set fields (owner 25.11.2026: not drawn in L6's reading).
 */
export interface L6Options { prefix?: string; graph?: CallGraph; elsewhere?: ReadonlySet<string>; todaysSteps?: boolean; flagDecisions?: boolean; todaysEntries?: boolean }

/** The process skeleton of a read source or object. */
export function processSkeleton(
  list: readonly Statement[],
  tree: BlockTree,
  options: L6Options = {},
): L6Skeleton {
  return new ProcessBuilder(list, tree, options).build();
}

/**
 * The process of a whole upload: every object read upload-wide (`readObjects`), its skeleton, and the calls from one
 * object into a routine another object defines (a user-exit include calling the global class of the same upload, a
 * report calling a function module of an uploaded group) linked as a flat reading does inside one object: the call
 * flows into the callee's start, and every end the callee returns from flows on where the call does.
 */
export function processUpload(objects: ReadonlyArray<{ object: string; statements: Statement[]; tree: BlockTree }>, options: Pick<L6Options, 'todaysSteps' | 'flagDecisions' | 'todaysEntries'> = {}): { skeletons: Array<{ object: string; skeleton: L6Skeleton }>; edges: L6Edge[] } {
  const graphs = objects.map((o) => callGraph(o.statements, o.tree));
  const owner = new Map<string, number>();
  graphs.forEach((g, i) => { for (const r of g.routines) if (r.kind !== 'program' && r.kind !== 'event' && !owner.has(r.key)) owner.set(r.key, i); });
  const skeletons = objects.map((o, i) => {
    const elsewhere = new Set([...owner].filter(([, j]) => j !== i).map(([k]) => k));
    return { object: o.object, skeleton: processSkeleton(o.statements, o.tree, { prefix: `${o.object}:`, graph: graphs[i], elsewhere, todaysSteps: options.todaysSteps, flagDecisions: options.flagDecisions, todaysEntries: options.todaysEntries }) };
  });
  const regionOf = new Map<string, L6Region>();
  for (const { skeleton } of skeletons) for (const r of skeleton.regions) if (!regionOf.has(r.routine)) regionOf.set(r.routine, r);
  const all = skeletons.flatMap((x) => x.skeleton.edges);
  const edges: L6Edge[] = [];
  for (const { skeleton } of skeletons) {
    for (const n of skeleton.nodes) {
      const target = n.detail?.target;
      const region = typeof target === 'string' ? regionOf.get(target) : undefined;
      if (!region?.entryNodeId) continue;
      edges.push({ from: n.id, to: region.entryNodeId, kind: 'sequence', condition: '', reason: 'call' });
      for (const next of all.filter((e) => e.from === n.id)) for (const from of region.returns) edges.push({ from, to: next.to, kind: next.kind, condition: next.condition, reason: 'return' });
      // What the callee raises and a CATCH around this call takes flows into that CATCH (the route `flow.ts` draws
      // inside one object, across objects): the raise's error end into the CATCH body.
      const catches = skeleton.nodes.filter((b) => b.kind === 'error-boundary' && b.detail?.attachedTo === n.id);
      if (!catches.length) continue;
      const raises = skeletons.flatMap((x) => x.skeleton.nodes).filter((r) => r.kind === 'end-error' && r.region === region.key && typeof r.detail?.raise === 'string');
      for (const b of catches) {
        for (const into of all.filter((e) => e.from === b.id)) {
          for (const r of raises) {
            const x = String(r.detail!.raise);
            if (x === b.label || SAP_ROOTS.includes(b.label)) edges.push({ from: r.id, to: into.to, kind: 'boundary', condition: x, reason: 'raise' });
          }
        }
      }
    }
  }
  return { skeletons, edges };
}
