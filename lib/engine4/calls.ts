/**
 * Engine 4.0, L5 first step: the call graph (engine review §8.1; docs/design/engine4.md, "L5: calls").
 *
 * `callGraph(statements, tree)` lists every routine of a read source — FORMs, methods (`CLASS=>M`), function
 * modules, dialog modules, event blocks and the program level — and one edge per call:
 *
 *   - `PERFORM f` (static), `PERFORM (lv)` (dynamic: every FORM `values.ts` says `lv` can name, or open),
 *     `PERFORM f IN PROGRAM p` / `f(p)` (external);
 *   - `CALL FUNCTION`: to the function module of this source, else external, through the reference table, so a
 *     name in a variable is resolved by the value reading;
 *   - method calls (`lo->m( )`, `CALL METHOD`, `cls=>m( )`, `me->m( )`, a bare `m( )`, `super->m( )`): the class
 *     comes from the call (`cls=>`, `me`, the own class, the superclass) or from the declared type of the
 *     receiver (`DATA lo TYPE REF TO x`, an attribute, a parameter). Then **dispatch**: the implementation the
 *     class inherits, plus every subclass that redefines the method; for an interface type every class that
 *     implements it. **FINAL prunes**: a FINAL class has no subclasses to dispatch to, a FINAL method is never
 *     redefined. `super->m` never dispatches;
 *   - constructors (`CREATE OBJECT`, `NEW x( )`) and `RAISE EVENT e` (every handler `FOR EVENT e`, as registered
 *     handlers are not followed yet: an over-approximation, marked `dispatch`).
 *
 * Reachability runs from the entries (event blocks, the program level, dialog modules, function modules,
 * public methods of a global class, class constructors, event handlers). It is `certain` only when no edge is
 * dynamic or unresolved. Pure: imports only `./`. On the product path from engine 3.6.0 through the switch
 * (`lib/abap/engine4-process.ts`, `engine-reads-360-gate.ts`).
 */
import type { Block, BlockTree } from './blocks';
import { declarations, type Declarations } from './declarations';
import { classModel, lookupImpl, methodCalls, resolveMethodCall, type ClassModel } from './dispatch';
import { references } from './references';
import { unitsOf } from './statement-kinds';
import type { Statement } from './statements';
import { symbols, type SymbolTable } from './symbols';
import { valueAt, valueContext } from './values';

export type RoutineKind = 'form' | 'method' | 'function' | 'module' | 'event' | 'program';

export interface Routine {
  key: string;
  kind: RoutineKind;
  name: string;
  block: number;
  row: number;
}

export type CallKind = 'perform' | 'function' | 'method' | 'constructor' | 'event';
export type CallHow = 'static' | 'dispatch' | 'dynamic' | 'external' | 'unresolved';

export interface CallEdge {
  from: string;
  /** The routine of this source called, or null for an external or unresolved call. */
  to: string | null;
  /** For an external call: what is called (`FM Z_X`, `CLASS=>M`, `PROGRAM ZP FORM F`). */
  external?: string;
  kind: CallKind;
  how: CallHow;
  statement: number;
  row: number;
}

export interface CallGraph {
  routines: Routine[];
  edges: CallEdge[];
  entries: string[];
  unreachable: string[];
  /** False when an edge is dynamic or unresolved: reachability is then a lower bound. */
  certain: boolean;
  declarations: Declarations;
  symbols: SymbolTable;
}

const ROUTINE_KINDS = new Set(['form', 'method', 'function', 'module', 'event']);

/** The class block around a method block. */
function classOf(b: Block | null): Block | null {
  for (let x = b; x; x = x.parent) if (x.kind === 'class') return x;
  return null;
}

/** The call graph of a read source. */
export function callGraph(list: readonly Statement[], tree: BlockTree): CallGraph {
  const d = declarations(list, tree);
  const m = classModel(d);
  const table = symbols(list, tree, d);
  const routines: Routine[] = [{ key: 'PROGRAM', kind: 'program', name: '', block: 0, row: 1 }];
  const keyOf = new Map<number, string>([[0, 'PROGRAM']]);
  for (const b of tree.blocks) {
    if (!ROUTINE_KINDS.has(b.kind) || b.opener === null) continue;
    const name = b.name ?? '';
    const cls = b.kind === 'method' ? classOf(b.parent)?.name ?? '' : '';
    const key = b.kind === 'method' ? `METHOD ${cls}=>${name}` : b.kind === 'event' ? `EVENT ${name}@${b.start.row}` : `${b.kind.toUpperCase()} ${name}`;
    keyOf.set(b.id, key);
    routines.push({ key, kind: b.kind as RoutineKind, name, block: b.id, row: b.start.row });
  }
  const has = new Set(routines.map((r) => r.key));
  const routineAt = (i: number): string => {
    for (let b: Block | null = tree.blocks[tree.owner[i]] ?? null; b; b = b.parent) {
      const k = keyOf.get(b.id);
      if (k && b.kind !== 'program') return k;
    }
    return 'PROGRAM';
  };
  const ownClass = (i: number): string => classOf(tree.blocks[tree.owner[i]] ?? null)?.name ?? '';
  const refTable = references(list, tree);
  const refsAt = new Map<number, typeof refTable.references>();
  for (const r of refTable.references) (refsAt.get(r.statement) ?? refsAt.set(r.statement, []).get(r.statement)!).push(r);
  const edges: CallEdge[] = [];
  const push = (s: Statement, kind: CallKind, how: CallHow, to: string | null, external?: string) =>
    edges.push({ from: routineAt(s.index), to, kind, how, statement: s.index, row: s.start.row, ...(external ? { external } : {}) });
  let context: ReturnType<typeof valueContext> | null = null;

  for (const s of list) {
    if (s.context !== 'abap') continue;
    const u = unitsOf(s.tokens);
    if (s.kind === 'Perform') {
      // `PERFORM (f) IN PROGRAM (p)`: a FORM of another program, even when a FORM of that name stands here (review F12).
      // The addition is `IN PROGRAM`; only SY-REPID names this program for certain (SY-CPROG can be a caller's).
      const pi = u.findIndex((x, i) => x === 'PROGRAM' && u[i - 1] === 'IN');
      const prog = pi > 0 ? (u[pi + 1] === '(' ? u[pi + 2] : u[pi + 1]) ?? '' : '';
      if (u[1] === '(' && pi > 0 && prog !== 'SY-REPID') {
        push(s, 'perform', 'dynamic', null, `PROGRAM ${prog} FORM (${u[2] ?? ''})`);
      } else if (u[1] === '(') {
        context ??= valueContext(list, tree, new Set(), table);
        const a = valueAt(context, u[2] ?? '', s.index);
        const names = a.name ? [a.name] : a.candidates ?? [];
        if (!a.name) push(s, 'perform', 'dynamic', null, `PERFORM (${u[2] ?? ''})`);
        for (const n of names) if (has.has(`FORM ${n}`)) push(s, 'perform', a.name ? 'static' : 'dynamic', `FORM ${n}`);
        // A name the value reading fixes but this source does not define is as open as `PERFORM f` without a FORM f.
        if (a.name && !has.has(`FORM ${a.name}`)) push(s, 'perform', 'unresolved', null, `FORM ${a.name}`);
      } else if (u.includes('PROGRAM') || (u[2] === '(' && !s.tokens[2]?.spaceBefore)) {
        push(s, 'perform', 'external', null, `PROGRAM ${u.includes('PROGRAM') ? u[u.indexOf('PROGRAM') + 1] : u[3]} FORM ${u[1]}`);
      } else if (has.has(`FORM ${u[1]}`)) push(s, 'perform', 'static', `FORM ${u[1]}`);
      else push(s, 'perform', 'unresolved', null, `FORM ${u[1]}`);
      continue;
    }
    for (const r of refsAt.get(s.index) ?? []) {
      if (r.kind === 'functionModule') {
        const names = r.name ? [r.name] : r.candidates ?? [];
        if (!r.name) push(s, 'function', names.length ? 'dynamic' : 'unresolved', null, 'FM ?');
        for (const n of names) push(s, 'function', r.name ? (has.has(`FUNCTION ${n}`) ? 'static' : 'external') : 'dynamic', has.has(`FUNCTION ${n}`) ? `FUNCTION ${n}` : null, has.has(`FUNCTION ${n}`) ? undefined : `FM ${n}`);
      }
      if (r.use === 'instantiation' && r.name) {
        const ctor = lookupImpl(m, r.name, 'CONSTRUCTOR');
        if (ctor) push(s, 'constructor', 'static', ctor);
        else if (!m.classes.has(r.name)) push(s, 'constructor', 'external', null, `${r.name}=>CONSTRUCTOR`);
        const cctor = m.impls.get(r.name)?.get('CLASS_CONSTRUCTOR');
        if (cctor) push(s, 'constructor', 'static', cctor);
      }
    }
    if (s.kind === 'RaiseEvent') {
      const e = u[2] ?? '';
      for (const t of m.classes.values()) for (const me of t.methods) {
        if (me.handles?.event !== e) continue;
        const k = lookupImpl(m, t.name, me.name);
        if (k) push(s, 'event', 'dispatch', k);
      }
      continue;
    }
    for (const call of methodCalls(s, { interfaceQualified: true })) {
      const r = resolveMethodCall(m, table, call, s.index, ownClass(s.index));
      if (r.how === 'none') continue;
      // A bare excerpt (methods written without their class, a controller's methods pasted alone): a call on a receiver
      // whose class the source does not say reaches the one method of that name the excerpt writes without a class
      // (today's rule 2.14). Only such a method: one inside a class is reached through its class or not at all.
      if (!r.targets.length && r.how === 'unresolved' && !r.cls && call.receiver && !call.receiver.startsWith('=>') && !call.name.includes('~')) {
        const bare = `METHOD =>${call.name}`;
        if (has.has(bare)) { push(s, 'method', 'unresolved', bare, r.external); continue; }
      }
      if (!r.targets.length) { push(s, 'method', r.how as CallHow, null, r.external); continue; }
      for (const k of r.targets) push(s, 'method', r.how as CallHow, k);
    }
  }
  return { ...reach(routines, edges, d, m), routines, edges, declarations: d, symbols: table };
}

function reach(routines: Routine[], edges: CallEdge[], d: Declarations, m: ClassModel): { entries: string[]; unreachable: string[]; certain: boolean } {
  const globals = new Set(d.types.filter((t) => t.isGlobal).map((t) => t.name));
  const handlers = new Set<string>();
  for (const t of m.classes.values()) for (const me of t.methods) {
    // The test runner calls FOR TESTING methods; an event handler and a class constructor run without a call here.
    if (me.handles || me.isClassConstructor || me.isForTesting || (globals.has(t.name) && me.visibility === 'public')) {
      const k = lookupImpl(m, t.name, me.name);
      if (k) handlers.add(k);
    }
  }
  // Interface methods of a global class are callable from outside too.
  for (const c of globals) for (const k of m.impls.get(c)?.values() ?? []) if (k.includes('~')) handlers.add(k);
  const entries = routines.filter((r) => r.kind === 'program' || r.kind === 'event' || r.kind === 'module' || r.kind === 'function' || handlers.has(r.key)).map((r) => r.key);
  const out = new Map<string, string[]>();
  for (const e of edges) if (e.to) (out.get(e.from) ?? out.set(e.from, []).get(e.from)!).push(e.to);
  const seen = new Set<string>(entries);
  const queue = [...entries];
  while (queue.length) for (const n of out.get(queue.shift()!) ?? []) if (!seen.has(n)) { seen.add(n); queue.push(n); }
  return {
    entries,
    unreachable: routines.filter((r) => !seen.has(r.key)).map((r) => r.key),
    certain: !edges.some((e) => e.how === 'dynamic' || e.how === 'unresolved'),
  };
}
