/**
 * Engine 4.0, L4 symbols: one table of scopes, declarations and their types (engine review §8.1 L4;
 * docs/design/engine4.md, "L4: symbols").
 *
 * Until this step two readers each kept a scope rule of their own: `values.ts` (which names are a routine's, which
 * a class's) and `calls.ts` (which class a receiver is declared with — by name, the first declaration in the source
 * winning, whatever its scope). `symbols(statements, tree)` is the one table both read now:
 *
 *   - **Scopes** from L2: `global` (program level, event blocks and dialog modules — a `MODULE` has no local data
 *     in ABAP, its `DATA` is the program's), `class:<name>` (the attributes of a class or interface definition),
 *     and `routine:<kind> <name>#<block>` for a FORM, a method and a function module.
 *   - **Declarations** in each scope: `DATA`, `STATICS`, `CONSTANTS`, `FIELD-SYMBOLS`, `TYPES`, `RANGES`,
 *     `PARAMETERS`, `SELECT-OPTIONS`, `TABLES`, `NODES`, inline `DATA(x)` / `FINAL(x)` / `FIELD-SYMBOL(<x>)`, the
 *     FORM's parameters (by section and position), the method's parameters (from the class or interface that
 *     declares the method — for a `REDEFINITION`, the nearest superclass that declares it; for `INTF~M`, the
 *     interface), and the attributes of every class and interface (L3 `declarations`).
 *   - **Types** per declaration (`TypeUse` of L3). An inline declaration whose value is `NEW x( )` or `CAST x( )`
 *     has the reference type `x` (`inferred`), the one place the table reads a type from a value.
 *
 * **Lookup** (`lookup(table, name, statement)`) follows ABAP's rule: the routine's own names, then the attributes
 * of the class the code stands in and of its superclasses (not their private ones), then the program's globals.
 * A name the table does not hold is not declared in the source (an SAP structure component, a system field, a
 * name of another include); `scopeKey` answers `global` for it, as the value reading always did.
 *
 * Pure (ADR-125): imports only within `lib/engine4/`. On the product path from engine 3.4.0 through `values.ts`
 * and `references.ts` (the class gap, ADR-141).
 */
import type { Block, BlockTree } from './blocks';
import { declarations as readDeclarations, typeAt, type Declarations, type TypeUse, type Visibility } from './declarations';
import { unitsOf } from './statement-kinds';
import type { Statement } from './statements';

export type SymbolKind =
  | 'data'
  | 'statics'
  | 'constant'
  | 'fieldSymbol'
  | 'type'
  | 'ranges'
  | 'parameter'
  | 'selectOption'
  | 'tables'
  | 'nodes'
  | 'inline'
  | 'formParameter'
  | 'methodParameter'
  | 'functionParameter'
  | 'attribute';

export type ScopeKind = 'global' | 'class' | 'routine';

export interface Scope {
  key: string;
  kind: ScopeKind;
  /** The class, interface or routine name, upper-cased; '' for the program. */
  name: string;
  /** The L2 block (0 for the program). */
  block: number;
  routineKind?: 'form' | 'method' | 'function';
  /** For a method: its class (the implementation's name). */
  className?: string;
}

export interface SymbolEntry {
  /** Upper-cased; a field symbol with its brackets. */
  name: string;
  kind: SymbolKind;
  scope: string;
  statement: number;
  row: number;
  type: TypeUse;
  /** `VALUE x` as written (a literal keeps its quotes), for a constant or a start value. */
  value?: string;
  /** For a parameter: its section (`TABLES`, `USING`, `CHANGING` of a FORM; `IMPORTING`, … of a method) and position in it. */
  section?: string;
  position?: number;
  optional?: boolean;
  default?: string;
  preferred?: boolean;
  visibility?: Visibility;
  isStatic?: boolean;
  /** The type was read from the value (`DATA(x) = NEW c( )`), not from a declaration. */
  inferred?: 'new' | 'cast';
}

export interface SymbolTable {
  scopes: Map<string, Scope>;
  symbols: SymbolEntry[];
  /** Scope key → data object name → its declaration (the first one in the scope). */
  byScope: Map<string, Map<string, SymbolEntry>>;
  /** Scope key → type name (`TYPES`) → its declaration. */
  types: Map<string, Map<string, SymbolEntry>>;
  /** Per statement: the key of the local scope (FORM, method, function module) it stands in, or null. */
  routineScope: Array<string | null>;
  /** Per statement: the class (definition or implementation) it stands in, or null. */
  classAt: Array<string | null>;
  superOf: ReadonlyMap<string, string>;
  declarations: Declarations;
  /**
   * Structure components declared with `BEGIN OF … END OF` (`DATA` and `TYPES`), keyed by the structure's path
   * (`<scope>|data|LS_X`, `<scope>|type|TY_X`, nested: `…|TY_X-SUB`). A `BEGIN OF` symbol's own type is
   * `{ kind: 'value', name: '#<path>' }`.
   */
  components: Map<string, Map<string, TypeUse>>;
}

const LOCAL_ROUTINES = new Set(['form', 'method', 'function']);
const DECLARING: Record<string, SymbolKind> = {
  Data: 'data', ClassData: 'data', Statics: 'statics', Constants: 'constant', FieldSymbols: 'fieldSymbol', Types: 'type',
  Ranges: 'ranges', Parameters: 'parameter', SelectOptions: 'selectOption', Tables: 'tables', Nodes: 'nodes',
};

export const GLOBAL_SCOPE = 'global';
export const routineScopeKey = (b: Block): string => `routine:${b.kind} ${b.name ?? ''}#${b.id}`;
export const classScopeKey = (name: string): string => `class:${name}`;

/** The parameter names of a FORM signature, by section (`TABLES`, `USING`, `CHANGING`), in order. */
export function formSignature(u: readonly string[], from: number): Map<string, string[]> {
  const sections = new Map<string, string[]>();
  let section = 'USING';
  const STOP = new Set(['RAISING', 'EXCEPTIONS', 'ABSTRACT', 'FINAL', 'REDEFINITION', 'FOR', 'DEFAULT']);
  for (let i = from; i < u.length; i++) {
    const w = u[i];
    if (['TABLES', 'USING', 'CHANGING', 'IMPORTING', 'EXPORTING', 'RETURNING'].includes(w)) { section = w; continue; }
    if (STOP.has(w)) { section = ''; continue; }
    if (!section) continue;
    if (['TYPE', 'LIKE', 'STRUCTURE'].includes(w)) {
      i += 1;
      while (u[i + 1] && ['REF', 'TO', 'TABLE', 'OF', 'STANDARD', 'LINE', 'RANGE'].includes(u[i])) i += 1;
      continue;
    }
    if ((w === 'VALUE' || w === 'REFERENCE') && u[i + 1] === '(' && u[i + 2]) {
      (sections.get(section) ?? sections.set(section, []).get(section)!).push(u[i + 2]);
      i += 3;
      continue;
    }
    if (/^!?[A-Z_\/][A-Z0-9_\/]*$/.test(w) && w !== 'OPTIONAL') {
      (sections.get(section) ?? sections.set(section, []).get(section)!).push(w.replace(/^!/, ''));
    }
  }
  return sections;
}

/** The type of a FORM parameter: `p TYPE x`, `p LIKE x`, `p STRUCTURE x`, after its name at `u[i]`. */
function formParamType(u: readonly string[], i: number): TypeUse {
  const k = u[i + 1] === ')' ? i + 2 : i + 1;
  if (u[k] === 'TYPE' || u[k] === 'LIKE') return typeAt(u, k).type;
  if (u[k] === 'STRUCTURE') return { kind: 'value', name: u[k + 1] ?? null };
  return { kind: 'generic', name: null };
}

export interface FunctionParameter {
  name: string;
  /** `IMPORTING`, `EXPORTING`, `CHANGING`, `TABLES`. */
  section: string;
  type: TypeUse;
  optional: boolean;
  default?: string;
  passing: 'value' | 'reference';
}

const FM_SECTIONS = new Set(['IMPORTING', 'EXPORTING', 'CHANGING', 'TABLES', 'EXCEPTIONS', 'RAISING']);

/**
 * A function module's parameters: from the `*"` interface comment the workbench writes behind `FUNCTION` (L1 keeps
 * it as `interfaceComment`), or from a signature written in the statement itself (`FUNCTION z IMPORTING …`).
 * `EXCEPTIONS` and `RAISING` name no data object and are left out.
 */
export function functionParameters(s: Statement): FunctionParameter[] {
  const out: FunctionParameter[] = [];
  const words: string[] = [];
  if (s.interfaceComment) {
    for (const line of s.interfaceComment) {
      // `*"*"Local Interface:` and the rulers are no part of the signature.
      if (/^\s*(?:\*"|-{3,})/.test(line) || /Interface\s*:/i.test(line)) continue;
      words.push(...(line.toUpperCase().match(/'(?:[^']|'')*'|`[^`]*`|VALUE\([^)]*\)|REFERENCE\([^)]*\)|[^\s]+/g) ?? []));
    }
  } else {
    const u = unitsOf(s.tokens);
    for (let i = 2; i < u.length; i++) {
      if ((u[i] === 'VALUE' || u[i] === 'REFERENCE') && u[i + 1] === '(' && u[i + 3] === ')') { words.push(`${u[i]}(${u[i + 2]})`); i += 3; continue; }
      words.push(u[i]);
    }
  }
  let section = '';
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (FM_SECTIONS.has(w)) { section = w; continue; }
    if (!section || section === 'EXCEPTIONS' || section === 'RAISING') continue;
    const passed = /^(VALUE|REFERENCE)\((!?[A-Z_\/][A-Z0-9_\/]*)\)$/.exec(w);
    const name = passed ? passed[2].replace(/^!/, '') : /^!?[A-Z_\/][A-Z0-9_\/]*$/.test(w) && !['TYPE', 'LIKE', 'STRUCTURE', 'OPTIONAL', 'DEFAULT', 'REF', 'TO'].includes(w) ? w.replace(/^!/, '') : null;
    if (!name) continue;
    const p: FunctionParameter = { name, section, type: { kind: 'generic', name: null }, optional: false, passing: passed?.[1] === 'VALUE' ? 'value' : 'reference' };
    let k = i + 1;
    if (words[k] === 'TYPE' || words[k] === 'LIKE') {
      const t = typeAt(words, k);
      p.type = t.type;
      k = t.next;
    } else if (words[k] === 'STRUCTURE') {
      p.type = { kind: 'value', name: words[k + 1] ?? null };
      k += 2;
    }
    if (section === 'TABLES' && p.type.kind !== 'ref') p.type = { ...p.type, table: true };
    for (; k < words.length; k++) {
      if (words[k] === 'OPTIONAL') p.optional = true;
      else if (words[k] === 'DEFAULT' && words[k + 1]) { p.default = words[k + 1]; p.optional = true; k += 1; }
      else break;
    }
    out.push(p);
    i = k - 1;
  }
  return out;
}

/** The own units of a declaration statement after its keyword (a chain part's own). */
function declUnits(s: Statement): string[] {
  const own = unitsOf(s.tokens.slice(s.headCount));
  return s.headCount === 0 ? own.slice(1) : own;
}

/** Build the symbol table of a read source. */
export function symbols(list: readonly Statement[], tree: BlockTree, d: Declarations = readDeclarations(list, tree)): SymbolTable {
  const scopes = new Map<string, Scope>([[GLOBAL_SCOPE, { key: GLOBAL_SCOPE, kind: 'global', name: '', block: 0 }]]);
  const byScope = new Map<string, Map<string, SymbolEntry>>([[GLOBAL_SCOPE, new Map()]]);
  const all: SymbolEntry[] = [];
  const typesByScope = new Map<string, Map<string, SymbolEntry>>();
  const add = (e: SymbolEntry) => {
    all.push(e);
    // Types and data objects have namespaces of their own: `TYPES x` does not hide `DATA x`.
    const maps = e.kind === 'type' ? typesByScope : byScope;
    const m = maps.get(e.scope) ?? maps.set(e.scope, new Map()).get(e.scope)!;
    if (!m.has(e.name)) m.set(e.name, e);
  };
  const routineScope: Array<string | null> = new Array(list.length).fill(null);
  const classAt: Array<string | null> = new Array(list.length).fill(null);
  const routineBlock: Array<Block | null> = new Array(list.length).fill(null);
  for (let i = 0; i < list.length; i++) {
    for (let b: Block | null = tree.blocks[tree.owner[i]] ?? null; b; b = b.parent) {
      if (!routineBlock[i] && LOCAL_ROUTINES.has(b.kind)) routineBlock[i] = b;
      if (!classAt[i] && (b.kind === 'class' || b.kind === 'interface') && b.name) classAt[i] = b.name;
    }
    if (routineBlock[i]) routineScope[i] = routineScopeKey(routineBlock[i]!);
  }
  const superOf = new Map<string, string>();
  for (const t of d.types) if (t.superclass) superOf.set(t.name, t.superclass);
  const definitionBlocks = new Set(d.types.map((t) => t.block));
  const inDefinition = (i: number): boolean => {
    for (let b: Block | null = tree.blocks[tree.owner[i]] ?? null; b; b = b.parent) if (definitionBlocks.has(b.id)) return true;
    return false;
  };

  // Class and interface attributes (L3).
  for (const t of d.types) {
    const key = classScopeKey(t.name);
    scopes.set(key, { key, kind: 'class', name: t.name, block: t.block });
    byScope.set(key, byScope.get(key) ?? new Map());
    for (const a of t.attributes) {
      add({
        name: a.name, kind: a.isConstant ? 'constant' : 'attribute', scope: key, statement: a.statement, row: a.row, type: a.type,
        visibility: a.visibility, isStatic: a.isStatic, ...(a.value !== undefined ? { value: a.value } : {}),
      });
    }
  }

  // Routine scopes and their parameters.
  const typeByName = new Map(d.types.map((t) => [t.name, t]));
  /** The declaration of method `name` as seen from class `cls`: own, a superclass's (not a redefinition), or the interface's. */
  const methodDecl = (cls: string, name: string) => {
    if (name.includes('~')) {
      const [intf, m] = name.split('~');
      return typeByName.get(intf)?.methods.find((x) => x.name === m) ?? null;
    }
    const seen = new Set<string>();
    for (let c: string | undefined = cls; c && !seen.has(c); c = superOf.get(c)) {
      seen.add(c);
      const decl = typeByName.get(c)?.methods.find((x) => x.name === name && !x.isRedefinition);
      if (decl) return decl;
    }
    return null;
  };
  for (const b of tree.blocks) {
    if (!LOCAL_ROUTINES.has(b.kind) || b.opener === null) continue;
    const key = routineScopeKey(b);
    let cls: Block | null = b.parent;
    while (cls && cls.kind !== 'class') cls = cls.parent;
    scopes.set(key, { key, kind: 'routine', name: b.name ?? '', block: b.id, routineKind: b.kind as Scope['routineKind'], ...(b.kind === 'method' ? { className: cls?.name ?? '' } : {}) });
    byScope.set(key, new Map());
    const opener = list[b.opener];
    if (b.kind === 'form') {
      const u = unitsOf(opener.tokens);
      const sig = formSignature(u, 2);
      for (const [section, names] of sig) {
        names.forEach((name, position) => {
          const at = u.indexOf(name, 2) >= 0 ? u.indexOf(name, 2) : u.indexOf(`!${name}`, 2);
          add({ name, kind: 'formParameter', scope: key, statement: opener.index, row: opener.start.row, type: at > 0 ? formParamType(u, at) : { kind: 'generic', name: null }, section, position });
        });
      }
    } else if (b.kind === 'function') {
      functionParameters(opener).forEach((p, position) => add({
        name: p.name, kind: 'functionParameter', scope: key, statement: opener.index, row: opener.start.row, type: p.type,
        section: p.section, position, optional: p.optional, ...(p.default !== undefined ? { default: p.default } : {}),
      }));
    } else if (b.kind === 'method' && cls?.name) {
      const decl = methodDecl(cls.name, b.name ?? '');
      decl?.parameters.forEach((p, position) => add({
        name: p.name, kind: 'methodParameter', scope: key, statement: opener.index, row: opener.start.row, type: p.type,
        section: p.direction.toUpperCase(), position, optional: p.optional,
        ...(p.default !== undefined ? { default: p.default } : {}), ...(p.preferred ? { preferred: true } : {}),
      }));
    }
  }

  // Declarations and inline declarations, statement by statement.
  const openStructures = new Map<string, string[]>();
  const components = new Map<string, Map<string, TypeUse>>();
  for (const s of list) {
    if (s.context !== 'abap') continue;
    const r = routineBlock[s.index];
    // The attributes of a class or interface definition came from L3 above.
    if (!r && inDefinition(s.index)) continue;
    const scope = r && !(DECLARING[s.kind] === 'tables' || DECLARING[s.kind] === 'nodes') ? routineScopeKey(r) : GLOBAL_SCOPE;
    const kind = DECLARING[s.kind];
    if (kind) {
      const u = declUnits(s);
      const ns = kind === 'type' ? 'type' : 'data';
      const stackKey = `${scope}|${ns}`;
      const open = openStructures.get(stackKey) ?? openStructures.set(stackKey, []).get(stackKey)!;
      if (u[0] === 'END') { open.pop(); continue; }
      const name = u[0] === 'BEGIN' ? (u[1] === 'OF' ? u[2] : u[1]) : u[0];
      if (name && /^[A-Z_\/<%][A-Z0-9_\/<>%~-]*$/.test(name) && name !== 'OF') {
        const ti = u.findIndex((x, k) => k > 0 && (x === 'TYPE' || x === 'LIKE'));
        const type: TypeUse = ti > 0 ? typeAt(u, ti).type : kind === 'tables' || kind === 'nodes' ? { kind: 'value', name } : kind === 'selectOption' && u[1] === 'FOR' ? { kind: 'like', name: u[2] ?? null, table: true } : { kind: 'generic', name: null };
        const vi = u.indexOf('VALUE');
        // A component of an open `BEGIN OF` (structure component types, the cheap part): recorded under the
        // structure's path; it is also kept as a name of the scope, as before, so no lookup changes.
        const parent = open[open.length - 1];
        if (parent) {
          const m = components.get(parent) ?? components.set(parent, new Map()).get(parent)!;
          if (!m.has(name)) m.set(name, u[0] === 'BEGIN' ? { kind: 'value', name: `#${parent}-${name}` } : type);
        }
        if (u[0] === 'BEGIN') open.push(parent ? `${parent}-${name}` : `${scope}|${ns}|${name}`);
        add({ name, kind, scope, statement: s.index, row: s.start.row, type: u[0] === 'BEGIN' ? { kind: 'value', name: `#${parent ? `${parent}-${name}` : `${scope}|${ns}|${name}`}` } : type, ...(vi > 0 && u[vi + 1] ? { value: u[vi + 1] } : {}) });
      }
    }
    const t = s.tokens;
    for (let i = 0; i + 3 < t.length; i++) {
      const w = t[i].text.toUpperCase();
      if (!(w === 'DATA' || w === 'FINAL' || w === 'FIELD-SYMBOL') || t[i + 1].text !== '(' || t[i + 1].spaceBefore) continue;
      if (t[i + 3]?.text !== ')') continue;
      const name = t[i + 2].text.toUpperCase();
      let type: TypeUse = { kind: 'generic', name: null };
      let inferred: SymbolEntry['inferred'];
      // `DATA(x) = NEW c( … )` / `CAST c( … )`: the reference type is the class written.
      const op = t[i + 4]?.text;
      const how = t[i + 5]?.text.toUpperCase();
      if ((op === '=' || op === '?=') && (how === 'NEW' || how === 'CAST') && t[i + 6]?.kind === 'word' && t[i + 7]?.text === '(' && !t[i + 7].spaceBefore) {
        type = { kind: 'ref', name: t[i + 6].text.toUpperCase() };
        inferred = how === 'NEW' ? 'new' : 'cast';
      }
      add({ name, kind: 'inline', scope: r ? routineScopeKey(r) : GLOBAL_SCOPE, statement: s.index, row: t[i + 2].row, type, ...(inferred ? { inferred } : {}) });
    }
  }
  return { scopes, symbols: all, byScope, types: typesByScope, routineScope, classAt, superOf, declarations: d, components };
}

/** The base name a use writes: `ME->X` → `X`, `LS_X-F` → `LS_X`, `<FS>-F` → `<FS>`. */
export function baseName(name: string): string {
  const n = name.toUpperCase().replace(/^ME->/, '').replace(/^!/, '');
  const dash = n.indexOf('-', n.startsWith('<') ? n.indexOf('>') : 0);
  return dash > 0 ? n.slice(0, dash) : n;
}

/** The declaration a name used at statement `at` refers to, by ABAP's lookup rule, or null. */
export function lookup(t: SymbolTable, name: string, at: number): SymbolEntry | null {
  const n = name.toUpperCase();
  const r = t.routineScope[at];
  if (r) {
    const hit = t.byScope.get(r)?.get(n);
    if (hit) return hit;
  }
  const own = t.classAt[at];
  const seen = new Set<string>();
  for (let c: string | undefined = own ?? undefined; c && !seen.has(c); c = t.superOf.get(c)) {
    seen.add(c);
    const hit = t.byScope.get(classScopeKey(c))?.get(n);
    if (hit && (c === own || hit.visibility !== 'private')) return hit;
  }
  return t.byScope.get(GLOBAL_SCOPE)?.get(n) ?? null;
}

/** The scope key of the declaration `name` refers to at `at`; `global` for a name the source does not declare. */
export function scopeKey(t: SymbolTable, name: string, at: number): string {
  return lookup(t, name, at)?.scope ?? GLOBAL_SCOPE;
}

/** The declared type of `name` at `at`, or null. */
export function typeOf(t: SymbolTable, name: string, at: number): TypeUse | null {
  return lookup(t, name, at)?.type ?? null;
}

/** The `components` key of the structure a type names at `at`, or null (not a structure the source declares). */
function structureKey(t: SymbolTable, type: TypeUse, at: number, depth = 0): string | null {
  if (!type.name || type.table || depth > 6) return null;
  if (type.name.startsWith('#')) return type.name.slice(1);
  if (type.kind === 'value') {
    const scopes = [t.routineScope[at], ...(t.classAt[at] ? [classScopeKey(t.classAt[at]!)] : []), GLOBAL_SCOPE].filter((x): x is string => !!x);
    for (const sc of scopes) {
      const key = `${sc}|type|${type.name}`;
      if (t.components.has(key)) return key;
      const alias: SymbolEntry | undefined = t.types.get(sc)?.get(type.name);
      if (alias && alias.type.name !== type.name) return structureKey(t, alias.type, at, depth + 1);
    }
    return null;
  }
  if (type.kind === 'like') {
    const base = lookup(t, type.name, at);
    return base ? structureKey(t, base.type, at, depth + 1) : null;
  }
  return null;
}

/**
 * The declared type of a name or a component path used at `at` (`LS_X-COMP`, `ME->MS_X-SUB-COMP`): the base by
 * `lookup`, then each component through the structures the source declares with `BEGIN OF` (a `DATA` structure,
 * or a `TYPES` structure a `DATA … TYPE` names). Null where a link is not such a structure (a DDIC type, a table).
 */
export function typeOfPath(t: SymbolTable, path: string, at: number): TypeUse | null {
  const parts = path.toUpperCase().replace(/^ME->/, '').split('-');
  const base = lookup(t, parts[0], at);
  if (!base) return null;
  let cur: TypeUse = base.type;
  for (const comp of parts.slice(1)) {
    const key = structureKey(t, cur, at);
    const next = key ? t.components.get(key)?.get(comp) : undefined;
    if (!next) return null;
    cur = next;
  }
  return cur;
}
