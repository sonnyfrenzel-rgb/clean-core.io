/**
 * Engine 4.0, L5: which implementations a method call can run (engine review §8.1 L5; docs/design/engine4.md,
 * "L5: calls"). Split out of `calls.ts` so that the value reading can close method parameters over their call
 * sites (`values.ts`) without a cycle: dispatch needs the symbol table, never the value reading.
 *
 *   - `classModel(declarations)`: superclasses, subclasses and the implementations of every class of the source;
 *   - `dispatch` / `implementers`: the implementations a call on a class or interface type can reach — the
 *     inherited one, plus every subclass that redefines the method; FINAL prunes;
 *   - `methodCalls(statement)`: the method calls a statement writes, with the token of the method name;
 *   - `resolveMethodCall`: receiver → class (`me`, `super`, `cls=>`, or the receiver's declared type from the
 *     symbol table, per scope) → targets;
 *   - `methodSites`: every call site of every method of the source, with what it passes (`methodArguments`).
 *
 * Pure: imports only `./`. On the product path from engine 3.4.0 through `values.ts` and `references.ts` (the
 * class gap, ADR-141).
 */
import type { Declarations, MethodDeclaration, TypeDeclaration } from './declarations';
import type { Statement } from './statements';
import { typeOfPath, type SymbolTable } from './symbols';
import type { Token } from './tokens';

export interface ClassModel {
  classes: Map<string, TypeDeclaration>;
  interfaces: Map<string, TypeDeclaration>;
  superOf: Map<string, string>;
  subclasses: Map<string, string[]>;
  /** CLASS → implemented method name (`M`, `INTF~M`) → routine key. */
  impls: Map<string, Map<string, string>>;
}

export function classModel(d: Declarations): ClassModel {
  const m: ClassModel = { classes: new Map(), interfaces: new Map(), superOf: new Map(), subclasses: new Map(), impls: new Map() };
  for (const t of d.types) {
    if (t.kind === 'class') m.classes.set(t.name, t);
    else m.interfaces.set(t.name, t);
    if (t.superclass) {
      m.superOf.set(t.name, t.superclass);
      (m.subclasses.get(t.superclass) ?? m.subclasses.set(t.superclass, []).get(t.superclass)!).push(t.name);
    }
  }
  for (const i of d.implementations) {
    const map = m.impls.get(i.name) ?? new Map<string, string>();
    for (const name of i.methods.keys()) map.set(name, `METHOD ${i.name}=>${name}`);
    m.impls.set(i.name, map);
  }
  return m;
}

/** The implementation class `cls` runs for method `name`: its own or the nearest superclass's. */
export function lookupImpl(m: ClassModel, cls: string, name: string): string | null {
  const seen = new Set<string>();
  for (let c: string | undefined = cls; c && !seen.has(c); c = m.superOf.get(c)) {
    seen.add(c);
    const hit = m.impls.get(c)?.get(name);
    if (hit) return hit;
  }
  return null;
}

/** Is method `name` declared FINAL in `cls` or a superclass? */
function isFinalMethod(m: ClassModel, cls: string, name: string): boolean {
  // A source can declare a cycle of superclasses (`a INHERITING FROM b`, `b INHERITING FROM a`): it does not compile,
  // and the walk up must still end.
  const seen = new Set<string>();
  for (let c: string | undefined = cls; c && !seen.has(c); c = m.superOf.get(c)) {
    seen.add(c);
    const t = m.classes.get(c);
    const decl = t?.methods.find((x) => x.name === name);
    if (decl) return decl.isFinal;
    if (!t) return false;
  }
  return false;
}

/** Every implementation a call of `name` on an object declared as `cls` can run. */
export function dispatch(m: ClassModel, cls: string, name: string): string[] {
  const out = new Set<string>();
  const own = lookupImpl(m, cls, name);
  if (own) out.add(own);
  if (m.classes.get(cls)?.isFinal || isFinalMethod(m, cls, name)) return [...out];
  const queue = [...(m.subclasses.get(cls) ?? [])];
  const seen = new Set<string>();
  while (queue.length) {
    const c = queue.shift()!;
    if (seen.has(c)) continue;
    seen.add(c);
    const hit = m.impls.get(c)?.get(name);
    if (hit) out.add(hit);
    if (!m.classes.get(c)?.isFinal) queue.push(...(m.subclasses.get(c) ?? []));
  }
  return [...out];
}

/** Every implementation of interface method `intf~name` among the classes of the source. */
export function implementers(m: ClassModel, intf: string, name: string): string[] {
  const out = new Set<string>();
  for (const [cls, t] of m.classes) {
    if (!t.interfaces.some((i) => i.name === intf)) continue;
    for (const k of dispatch(m, cls, `${intf}~${name}`)) out.add(k);
  }
  return [...out];
}

export interface MethodCallAt {
  /** `ME`, `SUPER`, `=>CLS`, `NEW CLS` (an object created in the statement), a variable, or '' for a bare call. */
  receiver: string;
  name: string;
  /** Token index of the method name in the statement. */
  token: number;
}

/**
 * The class of `NEW cls( … )` when the `)` at `close` ends one, else null; `NEW #( … )` names no class of its own.
 */
function newClassAt(t: Statement['tokens'], close: number): string | null {
  let depth = 0;
  for (let k = close; k >= 0; k--) {
    if (t[k].text === ')') depth += 1;
    else if (t[k].text === '(' && --depth === 0) {
      const cls = t[k - 1];
      const kw = t[k - 2];
      if (!cls || t[k].spaceBefore || cls.kind !== 'word' || !kw || kw.text.toUpperCase() !== 'NEW') return null;
      return cls.text.toUpperCase();
    }
  }
  return null;
}

/**
 * The method calls of one statement. `interfaceQualified` also reads `lo->intf~m( )`, `cls=>intf~m( )` and a bare
 * `intf~m( )` as a call of the component `INTF~M` (engine 4's call graph, from 3.6.0). The value reading's call sites
 * (`methodSites`, on the class-gap path since engine 3.4.0) do not ask for it, so signed readings stay as they were.
 */
export function methodCalls(s: Statement, options: { interfaceQualified?: boolean } = {}): MethodCallAt[] {
  const out: MethodCallAt[] = [];
  const t = s.tokens;
  // `CALL METHOD lo->m EXPORTING …`: the method is the last word of the name chain after METHOD.
  let named = -1;
  if (s.kind === 'CallMethod') {
    for (let k = 2; k < t.length; k++) {
      const n = t[k + 1];
      if (t[k].kind === 'word' && !(n && !n.spaceBefore && (n.text === '->' || n.text === '=>'))) { named = k; break; }
    }
  }
  for (let i = 0; i < t.length; i++) {
    const open = t[i + 1];
    const isCall = (open && open.text === '(' && !open.spaceBefore) || i === named;
    if (t[i].kind !== 'word' || !isCall) continue;
    const prev = t[i - 1];
    const recv = t[i - 2];
    if (prev && !prev.spaceBefore && (prev.text === '->' || prev.text === '=>') && recv && recv.kind === 'word' && !t[i].spaceBefore) {
      // Only the first link of a chain names its receiver: `a->b( )->c( )` resolves `b` only.
      const before = t[i - 3];
      if (before && !recv.spaceBefore && (before.text === ')' || before.text === '->' || before.text === '=>')) continue;
      // `ls-comp->m( )`: the receiver is a structure component, written whole (the table holds no component types).
      let receiver = recv.text.toUpperCase();
      for (let k = i - 3; k >= 1 && t[k].text === '-' && !t[k].spaceBefore && !t[k + 1].spaceBefore && (t[k - 1].kind === 'word' || t[k - 1].kind === 'fieldSymbol'); k -= 2) {
        receiver = `${t[k - 1].text.toUpperCase()}-${receiver}`;
      }
      out.push({ receiver: prev.text === '=>' ? `=>${receiver}` : receiver, name: t[i].text.toUpperCase(), token: i });
    } else if (prev && prev.text === '->' && !prev.spaceBefore && !t[i].spaceBefore && recv && recv.text === ')' && newClassAt(t, i - 2)) {
      // `NEW lcl( … )->m( )`: the object is created right there, so its class is the one written after `NEW`.
      out.push({ receiver: `NEW ${newClassAt(t, i - 2)}`, name: t[i].text.toUpperCase(), token: i });
    } else if (options.interfaceQualified && prev && prev.text === '~' && !prev.spaceBefore && !t[i].spaceBefore && recv && recv.kind === 'word') {
      // `lo->intf~m( )`, `cls=>intf~m( )`, `me->intf~m( )` or a bare `intf~m( )`: the component `INTF~M`.
      const name = `${recv.text.toUpperCase()}~${t[i].text.toUpperCase()}`;
      const arrow = t[i - 3];
      const obj = t[i - 4];
      if (arrow && !arrow.spaceBefore && (arrow.text === '->' || arrow.text === '=>')) {
        if (!obj || obj.kind !== 'word' || recv.spaceBefore) continue;
        // Only the first link of a chain names its receiver.
        const before = t[i - 5];
        if (before && !obj.spaceBefore && (before.text === ')' || before.text === '->' || before.text === '=>')) continue;
        out.push({ receiver: arrow.text === '=>' ? `=>${obj.text.toUpperCase()}` : obj.text.toUpperCase(), name, token: i });
      } else if (!arrow || !['->', '=>', '~', '-'].includes(arrow.text) || recv.spaceBefore) {
        out.push({ receiver: '', name, token: i });
      }
    } else if (!prev || !['->', '=>', '~', '-'].includes(prev.text) || prev.spaceBefore || t[i].spaceBefore) {
      // A bare `m( )`; the caller keeps it only where the own class has a method `m`.
      out.push({ receiver: '', name: t[i].text.toUpperCase(), token: i });
    }
  }
  return out;
}

export interface MethodResolution {
  targets: string[];
  how: 'static' | 'dispatch' | 'external' | 'unresolved' | 'none';
  /** For an external or unresolved call: what is called. */
  external?: string;
  /** The class the call was resolved on, when it was. */
  cls?: string;
}

/** Resolve one method call at statement `at`, in class `own` (the class the call stands in, or ''). */
export function resolveMethodCall(m: ClassModel, table: SymbolTable, call: MethodCallAt, at: number, own: string): MethodResolution {
  const { receiver: recv } = call;
  let name = call.name;
  if (recv === '') {
    // A bare `m( )` is a method call only where the own class (or a superclass) has a method `m`.
    if (own) name = aliasOf(m, own, name);
    if (!own || !lookupImpl(m, own, name)) return { targets: [], how: 'none' };
    const targets = dispatch(m, own, name);
    return { targets, how: targets.length > 1 ? 'dispatch' : 'static', cls: own };
  }
  let cls: string | undefined;
  let fixed = false;
  if (recv === 'ME') cls = own || undefined;
  else if (recv === 'SUPER') { cls = m.superOf.get(own); fixed = true; }
  else if (recv.startsWith('=>')) { cls = recv.slice(2); fixed = true; }
  // The object is created in the statement: exactly this class runs the method (its own or an inherited one).
  else if (recv.startsWith('NEW ')) { cls = recv.slice(4); fixed = true; }
  else {
    const t = typeOfPath(table, recv, at);
    cls = t?.kind === 'ref' && t.name ? t.name : undefined;
  }
  if (!cls) return { targets: [], how: 'unresolved', external: `${recv}->${name}` };
  if (m.classes.has(cls)) name = aliasOf(m, cls, name);
  if (m.interfaces.has(cls)) {
    // `lo->intf~m( )` on a reference typed with `intf` (or an interface that includes it): the component names its interface.
    const [intf, short] = name.includes('~') ? name.split('~') : [cls, name];
    const targets = implementers(m, intf, short);
    if (!targets.length) return { targets, how: 'unresolved', external: `${cls}~${name}`, cls };
    return { targets, how: targets.length > 1 ? 'dispatch' : 'static', cls };
  }
  if (!m.classes.has(cls) && !m.impls.has(cls)) return { targets: [], how: 'external', external: `${cls}=>${name}`, cls };
  const targets = fixed ? [lookupImpl(m, cls, name)].filter((x): x is string => !!x) : dispatch(m, cls, name);
  if (!targets.length) {
    // A class of the source that inherits the method from a superclass the source does not define
    // (`lcx_x INHERITING FROM cx_static_check` → `get_text`): the call is external, to that superclass.
    const foreign = foreignAncestor(m, cls);
    if (foreign) return { targets, how: 'external', external: `${foreign}=>${name}`, cls };
    // An implementation whose definition the upload lacks (a `locals_imp` without its `locals_def`): its
    // superclass and aliases are unknown, so the method may stand outside the source.
    if (!m.classes.has(cls)) return { targets, how: 'external', external: `${cls}=>${name}`, cls };
    return { targets, how: 'unresolved', external: `${cls}=>${name}`, cls };
  }
  return { targets, how: targets.length > 1 ? 'dispatch' : 'static', cls };
}

/** `ALIASES name FOR intf~m` in `cls` or a superclass: the component it names, else `name`. */
export function aliasOf(m: ClassModel, cls: string, name: string): string {
  const seen = new Set<string>();
  for (let c: string | undefined = cls; c && !seen.has(c); c = m.superOf.get(c)) {
    seen.add(c);
    const a = m.classes.get(c)?.aliases.find((x) => x.alias === name);
    if (a) return a.target;
  }
  return name;
}

/** The first superclass of `cls` the source does not define, or null when the chain stays in the source. */
function foreignAncestor(m: ClassModel, cls: string): string | null {
  const seen = new Set<string>();
  for (let c: string | undefined = cls; c && !seen.has(c); c = m.superOf.get(c)) {
    seen.add(c);
    const s = m.superOf.get(c);
    if (s && !m.classes.has(s) && !m.impls.has(s)) return s;
  }
  return null;
}

/** One actual parameter: a literal (its value), a name (upper-cased), or something the reading does not see into. */
export type Actual = { kind: 'literal'; value: string } | { kind: 'name'; name: string } | { kind: 'other' };

export interface MethodSite {
  statement: number;
  row: number;
  /** Formal (upper-cased) → actual; the formal is the callee's `IMPORTING`/`CHANGING` parameter. */
  actuals: Map<string, Actual>;
  /** A single unnamed actual (`m( x )`), for the callee's preferred or only importing parameter. */
  positional?: Actual;
  /** True when the call names its arguments in a way this reading does not take apart (`PARAMETER-TABLE`). */
  opaque: boolean;
}

export interface MethodSites {
  /** Routine key (`METHOD C=>M`) → its call sites in the source. */
  byTarget: Map<string, MethodSite[]>;
  /** Method names a call may reach without this reading knowing the class (unresolved receiver, a type not defined here). */
  openNames: Set<string>;
  /** A `CALL METHOD (name)` or `lo->(name)`: any method may be called. */
  anyOpen: boolean;
}

function literalValue(text: string): string {
  const q = text[0];
  const body = text.slice(1, text.endsWith(q) && text.length > 1 ? -1 : undefined);
  return q === "'" ? body.replace(/''/g, "'") : q === '`' ? body.replace(/``/g, '`') : body;
}

/** The expression between `from` and `to` (exclusive) as one actual. */
function actualOf(t: readonly Token[], from: number, to: number): Actual {
  if (to - from === 1) {
    const x = t[from];
    if (x.kind === 'textLiteral' || x.kind === 'stringLiteral') return { kind: 'literal', value: literalValue(x.text) };
    if (x.kind === 'word' || x.kind === 'fieldSymbol') return { kind: 'name', name: x.text.toUpperCase() };
  }
  // `a-b` and `me->a` are one name.
  let joined = '';
  for (let k = from; k < to; k++) {
    const x = t[k];
    if (k > from && x.spaceBefore) return { kind: 'other' };
    if (!(x.kind === 'word' || x.kind === 'fieldSymbol' || (x.kind === 'punct' && (x.text === '-' || x.text === '->')))) return { kind: 'other' };
    joined += x.text;
  }
  return joined ? { kind: 'name', name: joined.toUpperCase() } : { kind: 'other' };
}

const ARG_SECTIONS = new Set(['EXPORTING', 'IMPORTING', 'CHANGING', 'RECEIVING', 'EXCEPTIONS', 'PARAMETER-TABLE', 'EXCEPTION-TABLE']);

/** What a call passes: from the token after the method name (`(` of a functional call, or `EXPORTING` of CALL METHOD). */
export function methodArguments(s: Statement, nameToken: number): Omit<MethodSite, 'statement' | 'row'> {
  const t = s.tokens;
  let from = nameToken + 1;
  let to = t.length;
  if (t[from]?.text === '(' && !t[from].spaceBefore) {
    let depth = 0;
    for (let k = from; k < t.length; k++) {
      if (t[k].kind !== 'punct') continue;
      if (t[k].text === '(') depth += 1;
      else if (t[k].text === ')' && --depth === 0) { to = k; break; }
    }
    from += 1;
  }
  const actuals = new Map<string, Actual>();
  let opaque = false;
  // Sections: callee's IMPORTING = caller's EXPORTING; callee's CHANGING = caller's CHANGING.
  let section: string | null = null;
  let sawSection = false;
  let sawNamed = false;
  let k = from;
  while (k < to) {
    const w = t[k].text.toUpperCase();
    if (t[k].kind === 'word' && ARG_SECTIONS.has(w)) {
      section = w;
      sawSection = true;
      if (w === 'PARAMETER-TABLE') opaque = true;
      k += 1;
      continue;
    }
    // `formal = actual`: the actual runs to the next `name =` or section word.
    if (t[k].kind === 'word' && t[k + 1]?.text === '=' && t[k + 1].kind === 'punct') {
      sawNamed = true;
      let e = k + 2;
      let depth = 0;
      for (; e < to; e++) {
        const x = t[e];
        if (x.kind === 'punct' && (x.text === '(' || x.text === '[')) depth += 1;
        else if (x.kind === 'punct' && (x.text === ')' || x.text === ']')) depth -= 1;
        if (depth > 0) continue;
        if (x.kind === 'word' && ARG_SECTIONS.has(x.text.toUpperCase())) break;
        if (x.kind === 'word' && t[e + 1]?.text === '=' && t[e + 1].kind === 'punct' && e > k + 2) break;
      }
      if (section === null || section === 'EXPORTING' || section === 'CHANGING') actuals.set(w, actualOf(t, k + 2, e));
      k = e;
      continue;
    }
    k += 1;
  }
  if (!sawSection && !sawNamed && to > from) return { actuals, positional: actualOf(t, from, to), opaque };
  return { actuals, opaque };
}

/** Every call site of every method the source implements, and the names a call may reach unseen. */
export function methodSites(list: readonly Statement[], m: ClassModel, table: SymbolTable): MethodSites {
  const byTarget = new Map<string, MethodSite[]>();
  const openNames = new Set<string>();
  let anyOpen = false;
  for (const s of list) {
    if (s.context !== 'abap') continue;
    const t = s.tokens;
    // `CALL METHOD (name)`, `lo->(name)( )`, `cls=>(name)`: the method is a value.
    for (let k = 1; k < t.length; k++) {
      if (t[k].text === '(' && !t[k].spaceBefore && ['->', '=>'].includes(t[k - 1].text)) anyOpen = true;
    }
    if (s.kind === 'CallMethod' && t[2]?.text === '(') anyOpen = true;
    for (const call of methodCalls(s)) {
      const own = table.classAt[s.index] ?? '';
      const r = resolveMethodCall(m, table, call, s.index, own);
      if (r.how === 'none') continue;
      // A receiver of a type the source does not define (`TYPE REF TO object`, an SAP interface) may hold one of
      // the source's objects: the call may reach a method of the same name here.
      if (r.how === 'unresolved' || r.how === 'external') { openNames.add(call.name); continue; }
      for (const key of r.targets) {
        const site: MethodSite = { statement: s.index, row: s.start.row, ...methodArguments(s, call.token) };
        (byTarget.get(key) ?? byTarget.set(key, []).get(key)!).push(site);
      }
    }
  }
  return { byTarget, openNames, anyOpen };
}

/** The declaration of the method a routine key names (`METHOD C=>M`, `METHOD C=>INTF~M`), seen from its class. */
export function methodDeclarationOf(m: ClassModel, key: string): MethodDeclaration | null {
  const hit = /^METHOD (.+?)=>(.+)$/.exec(key);
  if (!hit) return null;
  const [, cls, name] = hit;
  if (name.includes('~')) {
    const [intf, short] = name.split('~');
    return m.interfaces.get(intf)?.methods.find((x) => x.name === short) ?? null;
  }
  const seen = new Set<string>();
  for (let c: string | undefined = cls; c && !seen.has(c); c = m.superOf.get(c)) {
    seen.add(c);
    const decl = m.classes.get(c)?.methods.find((x) => x.name === name && !x.isRedefinition);
    if (decl) return decl;
  }
  return null;
}
