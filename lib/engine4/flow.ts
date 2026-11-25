/**
 * Engine 4.0, L5: dialog and control flow that is no plain call (engine review §8.1 L3/L5, §5 #2–#6;
 * docs/design/engine4.md, "L5: dialog and control flow").
 *
 * `dialogFlow(statements, tree, graph?)` reads, as a model and without drawing anything:
 *
 *   - **Screens ↔ modules.** `CALL SCREEN n [STARTING AT]`, `CALL SELECTION-SCREEN n`, `SET SCREEN n`,
 *     `LEAVE TO SCREEN n`, `LEAVE SCREEN` (a number in a variable through `values.ts`); `MODULE x OUTPUT|INPUT`;
 *     a module's screen from screen flow logic in the source (`PROCESS BEFORE OUTPUT. MODULE x.`) or from its
 *     name (`STATUS_0100`, `USER_COMMAND_0100`: `how: 'name'`); `SELECTION-SCREEN BEGIN OF SCREEN n`. Per screen:
 *     who calls it, its PBO and PAI modules, the status and title its PBO sets, the screens its PAI moves to.
 *   - **User exits.** `FORM USEREXIT_…` (SAP's standard program performs them), customer-exit function modules
 *     (`FUNCTION EXIT_…`), the includes that hold them (`INCLUDE zxvvau01`, `MV45AFZZ`), and
 *     `CALL CUSTOMER-FUNCTION 'nnn'`. Each is an entry the source does not call itself.
 *   - **Exception routing.** Every `RAISE EXCEPTION` (class-based, by its type or the declared type of the object
 *     raised) is routed to the `CATCH` that takes it: the innermost `TRY` around it in its routine, then — when it
 *     leaves the routine — the call sites of the routine (L5 edges), outward, depth 8. A `CATCH` of a class the
 *     source does not define, other than `CX_ROOT`, may or may not take an exception whose chain leaves the source:
 *     `catchMaybe`. A classic `RAISE e` / `MESSAGE … RAISING e` goes to the call sites' `EXCEPTIONS e = n` (or
 *     `OTHERS`); a site without one is a runtime error. Unhandled at an entry: `escapes`.
 *   - **Handler registration.** `SET HANDLER h … FOR obj|ALL INSTANCES [ACTIVATION …]`: the handler method, the
 *     event it declares, whether it switches the handler off. A `RAISE EVENT` runs the handlers registered for that
 *     event of the raising class (or its superclasses); the call graph's edge to every `FOR EVENT` handler is the
 *     over-approximation this refines (`eventTargets`).
 *   - **Class constructors.** Every statement that touches a class with a `CLASS_CONSTRUCTOR` (static access,
 *     instantiation; a subclass's touches run the superclass's too): the runtime runs it before the first one.
 *   - **EML.** `READ|MODIFY ENTITIES OF bdef` / `ENTITY e`, `COMMIT|ROLLBACK ENTITIES`, `GET PERMISSIONS`, `SET
 *     LOCKS`, `RAISE ENTITY EVENT`: the behaviour definition, the entities, the operations, `IN LOCAL MODE`; and
 *     the RAP handler and saver classes (`INHERITING FROM cl_abap_behavior_handler|saver`), whose methods the RAP
 *     runtime calls.
 *
 * Pure: imports only `./`. On the product path from engine 3.5.2 through the switch
 * (`lib/abap/engine4-process.ts`, `engine-reads-352-gate.ts`).
 */
import type { Block, BlockTree } from './blocks';
import { callGraph, type CallGraph } from './calls';
import { classModel, lookupImpl, type ClassModel } from './dispatch';
import { unitsOf } from './statement-kinds';
import type { Statement } from './statements';
import { lookup, typeOfPath } from './symbols';
import { valueAt, valueContext, type ValueContext } from './values';

export type ScreenCallKind = 'callScreen' | 'callSelectionScreen' | 'setScreen' | 'leaveToScreen' | 'leaveScreen';

export interface ScreenCall {
  kind: ScreenCallKind;
  /** Four digits (`0100`); null when it stays open or for `LEAVE SCREEN`. */
  screen: string | null;
  candidates?: string[];
  /** `CALL SCREEN n STARTING AT …`: a dialog box. */
  modal?: boolean;
  statement: number;
  row: number;
  routine: string;
}

export interface DialogModule {
  name: string;
  role: 'output' | 'input' | null;
  key: string;
  row: number;
  /** The screens it runs in. */
  screens: string[];
  how: 'flowLogic' | 'name' | 'none';
}

export interface Screen {
  number: string;
  selectionScreen: boolean;
  calls: ScreenCall[];
  pbo: string[];
  pai: string[];
  /** `SET PF-STATUS` / `SET TITLEBAR` in its PBO modules. */
  status: string[];
  titles: string[];
  /** Screens its PAI modules move to (`SET SCREEN`, `LEAVE TO SCREEN`); `0000` returns to the caller. */
  next: string[];
}

export interface UserExit {
  kind: 'userExitForm' | 'exitFunction' | 'exitInclude' | 'customerFunction';
  name: string;
  statement: number;
  row: number;
}

export interface Handler { statement: number; row: number; routine: string; how: 'catch' | 'catchMaybe' | 'exceptions' | 'others' }

export interface ExceptionRoute {
  kind: 'class' | 'classic';
  /** The exception class or the classic exception name; null when the reading cannot name it. */
  exception: string | null;
  statement: number;
  row: number;
  routine: string;
  handlers: Handler[];
  /** It leaves an entry (or a site without `EXCEPTIONS`) on some path. */
  escapes: boolean;
}

export interface HandlerRegistration {
  statement: number;
  row: number;
  routine: string;
  method: string;
  /** The handler routine of this source, or null. */
  key: string | null;
  event?: { event: string; of: string };
  forAll: boolean;
  /** `ACTIVATION space`: switches the handler off. */
  deactivates: boolean;
}

export interface ClassConstructorTrigger { cls: string; key: string; statement: number; row: number; routine: string }

export interface EmlStatement {
  op: 'read' | 'modify' | 'commit' | 'rollback' | 'getPermissions' | 'setLocks' | 'raiseEntityEvent';
  bdef: string | null;
  entities: string[];
  operations: string[];
  localMode: boolean;
  /** `READ|MODIFY ENTITIES OPERATIONS tab`: the entities and operations stand in a table at run time. */
  dynamic: boolean;
  statement: number;
  row: number;
  routine: string;
}

export interface DialogFlow {
  screens: Map<string, Screen>;
  screenCalls: ScreenCall[];
  modules: DialogModule[];
  userExits: UserExit[];
  raises: ExceptionRoute[];
  registrations: HandlerRegistration[];
  /** `RAISE EVENT` statement → the registered handlers it runs. */
  eventTargets: Map<number, string[]>;
  classConstructorTriggers: ClassConstructorTrigger[];
  eml: EmlStatement[];
  /** Methods the RAP runtime calls (handler and saver classes). */
  rapMethods: string[];
  graph: CallGraph;
}

const pad = (n: string) => (/^\d{1,4}$/.test(n) ? n.padStart(4, '0') : n);
const CUSTOMER_EXIT_INCLUDE = /^ZX\w{3,5}U\d\d$/;
const USER_EXIT_INCLUDE = /^(?:MV|RV|FV|LV|MM|SAPMV|RM)\w*(?:FZ|ZZ)\w*$/;
const SAP_EXCEPTION_ROOTS = new Set(['CX_ROOT', 'CX_STATIC_CHECK', 'CX_DYNAMIC_CHECK', 'CX_NO_CHECK']);

/** The dialog and control flow of a read source. */
export function dialogFlow(list: readonly Statement[], tree: BlockTree, given: { graph?: CallGraph } = {}): DialogFlow {
  const graph = given.graph ?? callGraph(list, tree);
  const m = classModel(graph.declarations);
  const sym = graph.symbols;
  let ctx: ValueContext | null = null;
  const keyOfBlock = new Map(graph.routines.map((r) => [r.block, r.key]));
  const routineAt = (i: number): string => {
    for (let b: Block | null = tree.blocks[tree.owner[i]] ?? null; b; b = b.parent) {
      const k = keyOfBlock.get(b.id);
      if (k && b.kind !== 'program') return k;
    }
    return 'PROGRAM';
  };
  const ownClass = (i: number): string => {
    for (let b: Block | null = tree.blocks[tree.owner[i]] ?? null; b; b = b.parent) if (b.kind === 'class') return b.name ?? '';
    return '';
  };
  const valueOf = (name: string, at: number): { value: string | null; candidates?: string[] } => {
    ctx ??= valueContext(list, tree, new Set(), sym);
    const a = valueAt(ctx, name.toUpperCase(), at);
    return a.name ? { value: a.name } : { value: null, candidates: a.candidates };
  };

  // ---- Screens and modules. ----
  const screenCalls: ScreenCall[] = [];
  const screens = new Map<string, Screen>();
  const screen = (n: string, selection = false): Screen => {
    let s = screens.get(n);
    if (!s) screens.set(n, (s = { number: n, selectionScreen: selection, calls: [], pbo: [], pai: [], status: [], titles: [], next: [] }));
    if (selection) s.selectionScreen = true;
    return s;
  };
  const modules: DialogModule[] = [];
  const flowRole = new Map<string, 'pbo' | 'pai'>();
  let process: 'pbo' | 'pai' | null = null;
  for (const s of list) {
    if (s.context !== 'abap') continue;
    const u = unitsOf(s.tokens);
    const at = { statement: s.index, row: s.start.row, routine: routineAt(s.index) };
    const numberAt = (k: number): { screen: string | null; candidates?: string[] } => {
      const t = s.tokens[k];
      if (!t) return { screen: null };
      if (t.kind === 'number') return { screen: pad(t.text) };
      if (t.kind === 'textLiteral') return { screen: pad(t.text.slice(1, -1)) };
      if (t.kind === 'word') {
        const v = valueOf(t.text, s.index);
        return v.value ? { screen: pad(v.value) } : { screen: null, candidates: (v.candidates ?? []).map(pad) };
      }
      return { screen: null };
    };
    if (s.kind === 'Process') { process = u[1] === 'BEFORE' ? 'pbo' : u[1] === 'AFTER' ? 'pai' : null; continue; }
    if (s.kind === 'Module' && process && u.length === 2) { flowRole.set(u[1], process); continue; }
    if (s.kind === 'CallScreen' || s.kind === 'CallSelectionScreen' || s.kind === 'SetScreen' || s.kind === 'LeaveToScreen') {
      // The number stands after the keywords (`CALL SELECTION-SCREEN` may be lexed as one word or three).
      let k = 1;
      while (k < s.tokens.length && ['CALL', 'SET', 'LEAVE', 'TO', 'SCREEN', 'SELECTION', '-', 'SELECTION-SCREEN'].includes(s.tokens[k].text.toUpperCase())) k += 1;
      const kind: ScreenCallKind = s.kind === 'CallScreen' ? 'callScreen' : s.kind === 'CallSelectionScreen' ? 'callSelectionScreen' : s.kind === 'SetScreen' ? 'setScreen' : 'leaveToScreen';
      const n = numberAt(k);
      const call: ScreenCall = { kind, screen: n.screen, ...(n.candidates ? { candidates: n.candidates } : {}), ...(kind === 'callScreen' && u.includes('STARTING') ? { modal: true } : {}), ...at };
      screenCalls.push(call);
      for (const x of n.screen ? [n.screen] : n.candidates ?? []) screen(x, kind === 'callSelectionScreen').calls.push(call);
      continue;
    }
    if (s.kind === 'LeaveScreen') { screenCalls.push({ kind: 'leaveScreen', screen: null, ...at }); continue; }
    if (s.kind === 'SelectionScreen' && u[1] === 'BEGIN' && u[2] === 'OF' && u[3] === 'SCREEN') {
      const t = s.tokens.find((x, i) => i > 0 && x.kind === 'number');
      if (t) screen(pad(t.text), true);
    }
  }
  for (const b of tree.blocks) {
    if (b.kind !== 'module' || b.opener === null) continue;
    const u = unitsOf(list[b.opener].tokens);
    const name = u[1] ?? '';
    const role = u[2] === 'OUTPUT' ? 'output' : u[2] === 'INPUT' ? 'input' : null;
    const byName = /(?:^|_)(\d{3,4})(?:_|$)/.exec(name)?.[1];
    const flow = flowRole.get(name);
    const screensOf = byName ? [pad(byName)] : [];
    modules.push({ name, role: role ?? (flow === 'pbo' ? 'output' : flow === 'pai' ? 'input' : null), key: `MODULE ${name}`, row: b.start.row, screens: screensOf, how: flow ? 'flowLogic' : byName ? 'name' : 'none' });
    for (const n of screensOf) {
      const sc = screen(n);
      if (role === 'output' || flow === 'pbo') sc.pbo.push(name);
      else sc.pai.push(name);
      for (let i = b.first; i <= b.last; i++) {
        const x = list[i];
        const xu = unitsOf(x.tokens);
        if (x.kind === 'SetPfStatus' && xu[2]) sc.status.push(xu[2].replace(/^'|'$/g, ''));
        if (x.kind === 'SetTitlebar' && xu[2]) sc.titles.push(xu[2].replace(/^'|'$/g, ''));
      }
      for (const c of screenCalls) {
        if ((c.kind === 'setScreen' || c.kind === 'leaveToScreen') && c.statement >= b.first && c.statement <= b.last) sc.next.push(...(c.screen ? [c.screen] : c.candidates ?? []));
      }
    }
  }

  const c: Ctx = { list, tree, m, sym, routineAt, ownClass };
  const { registrations, eventTargets } = readHandlers(c);
  const { eml, rapMethods } = readEml(c);
  return {
    screens, screenCalls, modules, userExits: readUserExits(c), raises: routeExceptions(list, tree, graph, m, routineAt), registrations, eventTargets,
    classConstructorTriggers: readClassConstructors(c), eml, rapMethods, graph,
  };
}

/** What the readers below share. */
interface Ctx {
  list: readonly Statement[];
  tree: BlockTree;
  m: ClassModel;
  sym: CallGraph['symbols'];
  routineAt: (i: number) => string;
  ownClass: (i: number) => string;
}

function readUserExits({ list, tree }: Ctx): UserExit[] {
  const userExits: UserExit[] = [];
  for (const b of tree.blocks) {
    if (b.opener === null || !b.name) continue;
    if (b.kind === 'form' && /^USEREXIT_/.test(b.name)) userExits.push({ kind: 'userExitForm', name: b.name, statement: b.opener, row: b.start.row });
    if (b.kind === 'function' && /^EXIT_/.test(b.name)) userExits.push({ kind: 'exitFunction', name: b.name, statement: b.opener, row: b.start.row });
  }
  const program = list.find((s) => s.kind === 'Report' || s.kind === 'Program');
  for (const s of list) {
    if (s.context !== 'abap') continue;
    const u = unitsOf(s.tokens);
    if (s.kind === 'Include' && u[1] && (CUSTOMER_EXIT_INCLUDE.test(u[1]) || USER_EXIT_INCLUDE.test(u[1]))) userExits.push({ kind: 'exitInclude', name: u[1], statement: s.index, row: s.start.row });
    if (s.kind === 'CallCustomerFunction') {
      const n = (u[2] ?? '').replace(/^'|'$/g, '');
      userExits.push({ kind: 'customerFunction', name: `EXIT_${program ? unitsOf(program.tokens)[1] ?? '?' : '?'}_${n}`, statement: s.index, row: s.start.row });
    }
  }

  return userExits;
}

function readHandlers({ list, m, sym, routineAt, ownClass }: Ctx): { registrations: HandlerRegistration[]; eventTargets: Map<number, string[]> } {
  const registrations: HandlerRegistration[] = [];
  for (const s of list) {
    if (s.context !== 'abap' || s.kind !== 'SetHandler') continue;
    const u = unitsOf(s.tokens);
    const forAt = u.indexOf('FOR');
    const act = u.indexOf('ACTIVATION');
    const deactivates = act > 0 && (u[act + 1] === 'SPACE' || u[act + 1] === "' '" || u[act + 1] === "''" || u[act + 1] === 'ABAP_FALSE');
    const own = ownClass(s.index);
    for (const h of u.slice(2, forAt > 0 ? forAt : act > 0 ? act : u.length)) {
      const arrow = h.lastIndexOf('->') >= 0 ? h.lastIndexOf('->') : h.lastIndexOf('=>');
      const method = arrow >= 0 ? h.slice(arrow + 2) : h;
      const recv = arrow >= 0 ? h.slice(0, arrow) : 'ME';
      let cls: string | undefined = recv === 'ME' ? own : h.includes('=>') ? recv : undefined;
      if (!cls) { const t = typeOfPath(sym, recv, s.index); cls = t?.kind === 'ref' && t.name ? t.name : undefined; }
      const key = cls ? lookupImpl(m, cls, method) : null;
      const decl = cls ? declOf(m, cls, method) : null;
      registrations.push({
        statement: s.index, row: s.start.row, routine: routineAt(s.index), method, key,
        ...(decl?.handles ? { event: decl.handles } : {}), forAll: u.includes('ALL') && u.includes('INSTANCES'), deactivates,
      });
    }
  }
  const eventTargets = new Map<number, string[]>();
  for (const s of list) {
    if (s.context !== 'abap' || s.kind !== 'RaiseEvent') continue;
    const written = unitsOf(s.tokens)[2] ?? '';
    const tilde = written.lastIndexOf('~');
    const event = tilde < 0 ? written : written.slice(tilde + 1);
    const owners = new Set<string>();
    if (tilde >= 0) owners.add(written.slice(0, tilde));
    const seen = new Set<string>();
    for (let c: string | undefined = ownClass(s.index); c && !seen.has(c); c = m.superOf.get(c)) { seen.add(c); owners.add(c); }
    const targets = registrations.filter((r) => !r.deactivates && r.key && r.event?.event === event && owners.has(r.event.of)).map((r) => r.key!);
    eventTargets.set(s.index, [...new Set(targets)]);
  }

  return { registrations, eventTargets };
}

function readClassConstructors({ list, m, sym, routineAt }: Ctx): ClassConstructorTrigger[] {
  const classConstructorTriggers: ClassConstructorTrigger[] = [];
  const cctor = new Map<string, string>();
  for (const [cls, impls] of m.impls) { const k = impls.get('CLASS_CONSTRUCTOR'); if (k) cctor.set(cls, k); }
  if (cctor.size) {
    for (const s of list) {
      if (s.context !== 'abap') continue;
      const touched = new Set<string>();
      const t = s.tokens;
      for (let i = 0; i + 1 < t.length; i++) {
        if (t[i].kind === 'word' && t[i + 1].text === '=>' && !t[i + 1].spaceBefore) touched.add(t[i].text.toUpperCase());
        const w = t[i].text.toUpperCase();
        if ((w === 'NEW' || w === 'TYPE') && t[i + 1].kind === 'word') touched.add(t[i + 1].text.toUpperCase());
      }
      if (s.kind === 'CreateObject') {
        const target = lookup(sym, unitsOf(t)[2] ?? '', s.index)?.type;
        if (target?.kind === 'ref' && target.name) touched.add(target.name);
      }
      for (const c of touched) {
        const seen = new Set<string>();
        for (let x: string | undefined = c; x && !seen.has(x); x = m.superOf.get(x)) {
          seen.add(x);
          const k = cctor.get(x);
          // The class constructor's own statements touch its class without running it again.
          if (k && routineAt(s.index) !== k) classConstructorTriggers.push({ cls: x, key: k, statement: s.index, row: s.start.row, routine: routineAt(s.index) });
        }
      }
    }
  }

  return classConstructorTriggers;
}

function readEml({ list, m, routineAt }: Ctx): { eml: EmlStatement[]; rapMethods: string[] } {
  const eml: EmlStatement[] = [];
  const EML_OPS: Record<string, EmlStatement['op']> = {
    ReadEntities: 'read', ModifyEntities: 'modify', CommitEntities: 'commit', RollbackEntities: 'rollback',
    GetPermissions: 'getPermissions', SetLocks: 'setLocks', RaiseEntityEvent: 'raiseEntityEvent',
  };
  const OPS = new Set(['CREATE', 'UPDATE', 'DELETE', 'EXECUTE', 'FIELDS', 'ALL', 'FROM', 'BY', 'AUTO', 'SET']);
  for (const s of list) {
    const op = EML_OPS[s.kind];
    if (!op || s.context !== 'abap') continue;
    const u = unitsOf(s.tokens);
    const skip = (k: number) => { while (k > 0 && ['IN', 'LOCAL', 'MODE', 'PRIVILEGED'].includes(u[k])) k += 1; return k; };
    const of = u.indexOf('OF');
    const bdef = of > 0 && of < 5 ? u[skip(of + 1)] ?? null : null;
    const entities: string[] = [];
    const operations: string[] = [];
    for (let k = 0; k < u.length; k++) {
      if (u[k] === 'ENTITY') { const e = u[skip(k + 1)]; if (e) entities.push(e); }
      if (OPS.has(u[k]) && (u[k] !== 'FROM' || u[k - 1] !== 'CREATE') && ['CREATE', 'UPDATE', 'DELETE', 'EXECUTE'].includes(u[k])) operations.push(u[k] === 'EXECUTE' && u[k + 1] ? `EXECUTE ${u[k + 1]}` : u[k]);
    }
    eml.push({ op, bdef, entities: [...new Set(entities)], operations: [...new Set(operations)], localMode: u.includes('LOCAL') && u.includes('MODE'), dynamic: u[2] === 'OPERATIONS', statement: s.index, row: s.start.row, routine: routineAt(s.index) });
  }
  const rapMethods: string[] = [];
  for (const [cls] of m.classes) {
    const seen = new Set<string>();
    let rap = false;
    for (let x: string | undefined = cls; x && !seen.has(x); x = m.superOf.get(x)) { seen.add(x); if (/^CL_ABAP_BEHAVIOR_(?:HANDLER|SAVER(?:_FAILED)?)$/.test(x)) rap = true; }
    if (rap) for (const k of m.impls.get(cls)?.values() ?? []) rapMethods.push(k);
  }

  return { eml, rapMethods };
}

function declOf(m: ClassModel, cls: string, method: string) {
  const seen = new Set<string>();
  for (let c: string | undefined = cls; c && !seen.has(c); c = m.superOf.get(c)) {
    seen.add(c);
    const d = m.classes.get(c)?.methods.find((x) => x.name === method && !x.isRedefinition);
    if (d) return d;
  }
  return null;
}

/** Does `CATCH c` take exception `x`? `yes`, `no`, or `maybe` (the chain leaves the source before it decides). */
function catches(m: ClassModel, x: string | null, c: string): 'yes' | 'no' | 'maybe' {
  if (c === 'CX_ROOT') return 'yes';
  if (!x) return 'maybe';
  const seen = new Set<string>();
  let last = x;
  for (let at: string | undefined = x; at && !seen.has(at); at = m.superOf.get(at)) {
    if (at === c) return 'yes';
    seen.add(at);
    last = at;
  }
  // The chain ended at `last`: defined here without a superclass (no exception class of the language), or outside.
  if (m.classes.has(last) && !m.superOf.has(last)) return 'no';
  if (SAP_EXCEPTION_ROOTS.has(last)) return 'no';
  // A class the source defines cannot be a superclass of one outside it.
  return m.classes.has(c) ? 'no' : 'maybe';
}

function routeExceptions(list: readonly Statement[], tree: BlockTree, graph: CallGraph, m: ClassModel, routineAt: (i: number) => string): ExceptionRoute[] {
  const sym = graph.symbols;
  const callers = new Map<string, Array<{ statement: number; from: string }>>();
  for (const e of graph.edges) if (e.to) (callers.get(e.to) ?? callers.set(e.to, []).get(e.to)!).push({ statement: e.statement, from: e.from });
  const entries = new Set(graph.entries);
  const catchClasses = (head: number): string[] => {
    const u = unitsOf(list[head].tokens);
    const out: string[] = [];
    for (let k = 1; k < u.length && u[k] !== 'INTO'; k++) if (u[k] !== 'BEFORE' && u[k] !== 'UNWIND') out.push(u[k]);
    return out;
  };
  /** The TRY blocks whose body holds statement `i`, innermost first, inside its routine. */
  const triesAround = (i: number): Block[] => {
    const out: Block[] = [];
    for (let b: Block | null = tree.blocks[tree.owner[i]] ?? null; b; b = b.parent) {
      if (['form', 'method', 'function', 'module', 'event'].includes(b.kind)) break;
      if (b.kind !== 'try' || b.opener === i) continue;
      const body = b.branches[0];
      if (body && body.first <= i && i <= body.last) out.push(b);
    }
    return out;
  };
  const routeClass = (x: string | null, at: number, routine: string, depth: number, out: ExceptionRoute, seen: Set<string>) => {
    for (const t of triesAround(at)) {
      let decided = false;
      for (const br of t.branches.slice(1)) {
        if (br.head === null || list[br.head].kind !== 'Catch') continue;
        const verdicts = catchClasses(br.head).map((c) => catches(m, x, c));
        if (verdicts.includes('yes')) { out.handlers.push({ statement: br.head, row: list[br.head].start.row, routine, how: 'catch' }); decided = true; break; }
        if (verdicts.includes('maybe')) out.handlers.push({ statement: br.head, row: list[br.head].start.row, routine, how: 'catchMaybe' });
      }
      if (decided) return;
    }
    // It leaves the routine: to every call site, outward.
    const sites = callers.get(routine) ?? [];
    if (entries.has(routine) || sites.length === 0 || depth >= 8) out.escapes = true;
    if (depth >= 8) return;
    for (const site of sites) {
      const k = `${site.statement}|${site.from}`;
      if (seen.has(k)) continue;
      seen.add(k);
      routeClass(x, site.statement, site.from, depth + 1, out, seen);
    }
  };
  const out: ExceptionRoute[] = [];
  for (const s of list) {
    if (s.context !== 'abap') continue;
    const u = unitsOf(s.tokens);
    const routine = routineAt(s.index);
    if (s.kind === 'RaiseException') {
      const k = u.indexOf('EXCEPTION') + 1;
      let x: string | null = null;
      if (u[k] === 'TYPE') x = u[k + 1] ?? null;
      else if (u[k] === 'NEW') x = u[k + 1] && u[k + 1] !== '#' ? u[k + 1] : null;
      else if (u[k]) {
        const t = lookup(sym, u[k], s.index)?.type;
        x = t?.kind === 'ref' && t.name ? t.name : null;
      }
      const r: ExceptionRoute = { kind: 'class', exception: x, statement: s.index, row: s.start.row, routine, handlers: [], escapes: false };
      routeClass(x, s.index, routine, 0, r, new Set());
      out.push(r);
      continue;
    }
    const classic = s.kind === 'Raise' ? u[1] ?? null : s.kind === 'Message' && u.includes('RAISING') ? u[u.indexOf('RAISING') + 1] ?? null : null;
    if (!classic) continue;
    const r: ExceptionRoute = { kind: 'classic', exception: classic, statement: s.index, row: s.start.row, routine, handlers: [], escapes: false };
    const sites = callers.get(routine) ?? [];
    if (entries.has(routine) || sites.length === 0) r.escapes = true;
    for (const site of sites) {
      const su = unitsOf(list[site.statement].tokens);
      const ex = su.indexOf('EXCEPTIONS');
      const listed = ex >= 0 ? su.slice(ex + 1) : [];
      if (listed.includes(classic)) r.handlers.push({ statement: site.statement, row: list[site.statement].start.row, routine: site.from, how: 'exceptions' });
      else if (listed.includes('OTHERS')) r.handlers.push({ statement: site.statement, row: list[site.statement].start.row, routine: site.from, how: 'others' });
      else r.escapes = true;
    }
    out.push(r);
  }
  return out;
}
