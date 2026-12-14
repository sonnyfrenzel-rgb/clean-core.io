/**
 * Engine 4.0, L5: the effect summary of every routine (docs/design/engine4.md, "L5: effects").
 *
 * What a routine does to the world, directly and through everything it calls: which database tables it reads and
 * writes (a dynamic name through `values.ts`: one value, or its candidates with `open`), which authorisation objects
 * it checks, where it commits or rolls back, what it hands to the update task, which locks it sets, which RAP
 * entities it reads or modifies, which transactions and programs it starts. It is the input of a later LUW model
 * and of the behaviour diff; it draws nothing and decides no step.
 *
 *   - **Direct effects** are read per statement from the reference table (tables, authorisation objects, function
 *     modules with their call form, transactions, programs) and from the statement kind (`COMMIT WORK`,
 *     `ROLLBACK WORK`, `SET UPDATE TASK LOCAL`, EML). A function module call is also a commit or a rollback
 *     (`BAPI_TRANSACTION_COMMIT`/`_ROLLBACK`), a lock (`ENQUEUE_*`/`DEQUEUE_*`), a posting (a BAPI that is not a
 *     read, or anything `IN UPDATE TASK`) or batch input (`BDC_INSERT`, `CALL TRANSACTION … USING`).
 *   - **Reached effects** travel along every call edge of L5 whose target is a routine of the source (static,
 *     dispatched, dynamic with candidates), until nothing changes. Each reached effect keeps the first routine it
 *     came through (`via`), so a later reader can name the path.
 *   - **Program effects** are the reached effects of the entries (`reached` from every entry routine); a source
 *     without an entry of its own (an include of FORMs) takes every routine as an entry.
 *
 * No routine is folded here. The process skeleton's helper rule ("a routine without an effect of its own is a
 * technical helper") decides on its own list (`lib/abap/skeleton/effects.ts`, `directEffects`); the shadow names
 * where that list and this summary differ.
 *
 * Pure: imports only `./`. On the product path from engine 3.6.0 through the switch
 * (`lib/abap/engine4-process.ts`, `engine-reads-360-gate.ts`).
 */
import type { Block, BlockTree } from './blocks';
import { callGraph, type CallGraph } from './calls';
import { references, type Reference, type ReferenceTable } from './references';
import { unitsOf } from './statement-kinds';
import type { Statement } from './statements';

export type EffectKind =
  | 'dbRead'
  | 'dbWrite'
  | 'authorityCheck'
  | 'commit'
  | 'rollback'
  | 'updateTask'
  | 'updateTaskLocal'
  | 'posting'
  | 'lock'
  | 'unlock'
  | 'batchInput'
  | 'entityRead'
  | 'entityModify'
  | 'entityCommit'
  | 'entityRollback'
  | 'callTransaction'
  | 'submit'
  | 'remoteCall';

export interface Effect {
  kind: EffectKind;
  /** The table, authorisation object, function module, transaction, program or entity; null when it stays open. */
  object: string | null;
  /** For an open dynamic name: every value the source can put in. */
  candidates?: string[];
  statement: number;
  row: number;
  /** The routine the effect stands in. */
  routine: string;
}

export interface ReachedEffect extends Effect {
  /** The callee of this routine it came through; absent for a direct effect. */
  via?: string;
}

export interface RoutineSummary {
  key: string;
  direct: Effect[];
  /** Direct and through callees, one per (kind, object or open candidates, statement). */
  reached: ReachedEffect[];
  reads: string[];
  writes: string[];
  authorityChecks: string[];
  /** A dynamic table name stays open somewhere in `reached`. */
  open: boolean;
}

export interface EffectSummary {
  routines: Map<string, RoutineSummary>;
  /** The routines a run starts in: the call graph's entries, or every routine when the source has no entry of its own. */
  entries: string[];
  /** Everything a run can reach from the entries. */
  program: { reads: string[]; writes: string[]; authorityChecks: string[]; commits: number; rollbacks: number; open: boolean };
  graph: CallGraph;
}

/** A BAPI that reads or steers the transaction is no posting (the reading `reachable-writes.ts` uses today). */
const READING_BAPI = /^BAPI_TRANSACTION_|_(?:GET\w*|GETDETAIL\w*|GETLIST|LIST\w*|READ\w*|EXISTENCECHECK|DISPLAY\w*|CHECK\w*)$/;

function fromFunction(r: Reference, push: (kind: EffectKind, object: string | null, candidates?: string[]) => void): void {
  const names = r.name ? [r.name] : r.candidates ?? [];
  if (r.use === 'callUpdateTask') push('updateTask', r.name, r.name ? undefined : names);
  if (r.use === 'callRemote') push('remoteCall', r.name, r.name ? undefined : names);
  for (const n of names) {
    const bare = n.replace(/^\/\w+\//, '');
    if (bare === 'BAPI_TRANSACTION_COMMIT') push('commit', n);
    else if (bare === 'BAPI_TRANSACTION_ROLLBACK') push('rollback', n);
    else if (/^ENQUEUE_/.test(bare)) push('lock', n);
    else if (/^DEQUEUE_/.test(bare)) push('unlock', n);
    else if (/^BDC_(?:INSERT|OPEN_GROUP)$/.test(bare)) push('batchInput', n);
    else if ((/^BAPI_/.test(bare) && !READING_BAPI.test(bare)) || r.use === 'callUpdateTask') push('posting', n);
  }
}

/** The direct effects of one statement. */
function statementEffects(s: Statement, refs: readonly Reference[], routine: string): Effect[] {
  const out: Effect[] = [];
  const push = (kind: EffectKind, object: string | null, candidates?: string[]) =>
    out.push({ kind, object, ...(candidates && !object ? { candidates } : {}), statement: s.index, row: s.start.row, routine });
  for (const r of refs) {
    if (r.kind === 'table' && (r.use === 'read' || r.use === 'write')) push(r.use === 'read' ? 'dbRead' : 'dbWrite', r.name, r.candidates);
    else if (r.kind === 'authorizationObject' && r.use === 'authorityCheck') push('authorityCheck', r.name, r.candidates);
    else if (r.kind === 'functionModule') fromFunction(r, push);
    else if (r.kind === 'transaction' && r.use === 'callTransaction') {
      push('callTransaction', r.name, r.candidates);
      if (unitsOf(s.tokens).includes('USING')) push('batchInput', r.name, r.candidates);
    } else if (r.kind === 'transaction' && r.use === 'leaveToTransaction') push('callTransaction', r.name, r.candidates);
    else if (r.kind === 'program' && r.use === 'submit') push('submit', r.name, r.candidates);
  }
  const u = unitsOf(s.tokens);
  switch (s.kind) {
    case 'CommitWork': push('commit', null); break;
    case 'RollbackWork': push('rollback', null); break;
    case 'SetUpdateTask': push('updateTaskLocal', null); break;
    case 'CommitEntities': push('entityCommit', null); break;
    case 'RollbackEntities': push('entityRollback', null); break;
    case 'ReadEntities':
    case 'ModifyEntities': {
      // `READ|MODIFY ENTITIES OF bdef [IN LOCAL MODE] ENTITY e …` / `MODIFY ENTITY e …`.
      const of = u.indexOf('OF');
      const ent = u.indexOf('ENTITY');
      let k = of > 0 && of < 4 ? of + 1 : ent >= 0 ? ent + 1 : -1;
      // `ENTITY IN LOCAL MODE x`, `ENTITIES OF x PRIVILEGED`: the options are no entity.
      while (k > 0 && ['IN', 'LOCAL', 'MODE', 'PRIVILEGED'].includes(u[k])) k += 1;
      const object = k > 0 ? u[k] ?? null : null;
      push(s.kind === 'ReadEntities' ? 'entityRead' : 'entityModify', object ?? null);
      break;
    }
    default:
  }
  return out;
}

/** Statements that make a source a program with an entry of its own. */
const OWN_ENTRY_KINDS = new Set(['Report', 'Program', 'FunctionPool']);

const uniq = (xs: Iterable<string | null>) => [...new Set([...xs].filter((x): x is string => !!x))].sort();

/** The effect summary of a read source; the call graph and reference table may be handed in when already built. */
export function effectSummary(
  list: readonly Statement[],
  tree: BlockTree,
  given: { graph?: CallGraph; references?: ReferenceTable } = {},
): EffectSummary {
  const graph = given.graph ?? callGraph(list, tree);
  const table = given.references ?? references(list, tree);
  const refsAt = new Map<number, Reference[]>();
  for (const r of table.references) (refsAt.get(r.statement) ?? refsAt.set(r.statement, []).get(r.statement)!).push(r);
  // The routine of each statement, as the call graph keys it (the innermost routine block).
  const keyOfBlock = new Map(graph.routines.map((r) => [r.block, r.key]));
  const routineAt = (i: number): string => {
    for (let b: Block | null = tree.blocks[tree.owner[i]] ?? null; b; b = b.parent) {
      const k = keyOfBlock.get(b.id);
      if (k && b.kind !== 'program') return k;
    }
    return 'PROGRAM';
  };
  const routines = new Map<string, RoutineSummary>();
  for (const r of graph.routines) routines.set(r.key, { key: r.key, direct: [], reached: [], reads: [], writes: [], authorityChecks: [], open: false });
  // A macro body runs where the macro is called: its effects stand on the call site (nested calls to depth 4).
  const bodies = new Map<string, Statement[]>();
  for (const b of tree.blocks) {
    if (b.kind !== 'define' || !b.name || b.opener === null) continue;
    bodies.set(b.name, list.slice(b.opener + 1, b.closer ?? b.last + 1).filter((x) => x.context === 'macro'));
  }
  const expand = (call: Statement, key: string, depth: number): Effect[] => {
    const body = bodies.get(call.tokens[0]?.text.toUpperCase() ?? '');
    if (!body || depth > 4) return [];
    const out: Effect[] = [];
    for (const x of body) {
      const inner = x.kind === 'MacroCall' ? expand(x, key, depth + 1) : statementEffects(x, refsAt.get(x.index) ?? [], key);
      for (const e of inner) out.push({ ...e, statement: call.index, row: call.start.row });
    }
    return out;
  };
  for (const s of list) {
    if (s.context !== 'abap') continue;
    const key = routineAt(s.index);
    const r = routines.get(key);
    if (!r) continue;
    r.direct.push(...(s.kind === 'MacroCall' ? expand(s, key, 0) : statementEffects(s, refsAt.get(s.index) ?? [], key)));
  }
  // One effect per (kind, object, statement); an open dynamic name is told apart by its candidates, so two of them on
  // one statement (a macro's body, expanded at its call site) both reach the callers.
  const id = (e: Effect) => `${e.kind}|${e.object ?? `?${(e.candidates ?? []).join(',')}`}|${e.statement}`;
  const seen = new Map<string, Set<string>>();
  for (const r of routines.values()) {
    r.reached = r.direct.map((e) => ({ ...e }));
    seen.set(r.key, new Set(r.reached.map(id)));
  }
  const callees = new Map<string, string[]>();
  for (const e of graph.edges) if (e.to && e.to !== e.from) (callees.get(e.from) ?? callees.set(e.from, []).get(e.from)!).push(e.to);
  let changed = true;
  while (changed) {
    changed = false;
    for (const r of routines.values()) {
      const have = seen.get(r.key)!;
      for (const c of callees.get(r.key) ?? []) {
        for (const e of routines.get(c)?.reached ?? []) {
          const k = id(e);
          if (have.has(k)) continue;
          have.add(k);
          r.reached.push({ ...e, via: c });
          changed = true;
        }
      }
    }
  }
  for (const r of routines.values()) {
    r.reads = uniq(r.reached.filter((e) => e.kind === 'dbRead').flatMap((e) => (e.object ? [e.object] : e.candidates ?? [])));
    r.writes = uniq(r.reached.filter((e) => e.kind === 'dbWrite').flatMap((e) => (e.object ? [e.object] : e.candidates ?? [])));
    r.authorityChecks = uniq(r.reached.filter((e) => e.kind === 'authorityCheck').map((e) => e.object));
    r.open = r.reached.some((e) => (e.kind === 'dbRead' || e.kind === 'dbWrite') && !e.object);
  }
  // A source without an entry of its own (an include of FORMs, a pasted routine) is called from elsewhere: every
  // routine is a possible entry, as today's reading of reached writes assumes (`reachable-writes.ts`, `hasEntry`).
  const ownEntry = list.some((x) => x.context === 'abap' && OWN_ENTRY_KINDS.has(x.kind))
    || graph.routines.some((x) => x.kind === 'event' || x.kind === 'module' || x.kind === 'function')
    || graph.declarations.types.some((t) => t.isGlobal);
  const entries = ownEntry ? graph.entries : graph.routines.map((x) => x.key);
  const fromEntries = new Map<string, ReachedEffect>();
  for (const k of entries) for (const e of routines.get(k)?.reached ?? []) fromEntries.set(id(e), e);
  const all = [...fromEntries.values()];
  return {
    routines,
    entries,
    program: {
      reads: uniq(all.filter((e) => e.kind === 'dbRead').flatMap((e) => (e.object ? [e.object] : e.candidates ?? []))),
      writes: uniq(all.filter((e) => e.kind === 'dbWrite').flatMap((e) => (e.object ? [e.object] : e.candidates ?? []))),
      authorityChecks: uniq(all.filter((e) => e.kind === 'authorityCheck').map((e) => e.object)),
      commits: new Set(all.filter((e) => e.kind === 'commit' || e.kind === 'entityCommit').map((e) => e.statement)).size,
      rollbacks: new Set(all.filter((e) => e.kind === 'rollback' || e.kind === 'entityRollback').map((e) => e.statement)).size,
      open: all.some((e) => (e.kind === 'dbRead' || e.kind === 'dbWrite') && !e.object),
    },
    graph,
  };
}
