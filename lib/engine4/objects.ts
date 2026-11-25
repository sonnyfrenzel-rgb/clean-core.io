/**
 * Engine 4.0, L5 upload-wide: one reading per L3 object (docs/design/engine4.md, "L5 upload-wide").
 *
 * Until this step every L4/L5 reading (symbols, call graph, effect summary, dialog flow, ledger claims) read one
 * file. A FORM of another include, a handler class of another file, a global of the TOP include were invisible:
 * the largest named gap in every phase-2 shadow. `readObjects(files)` reads every object of the layout (L3) as the
 * ABAP compiler does — **one compilation unit**: the main part, each resolved `INCLUDE` spliced in place behind
 * the line its statement ends on, depth first, then the object's parts no include reached in the layout's order —
 * and runs L1 and L2 once over that text with the object's macros. Every later layer reads the object's statement
 * list unchanged, so one symbol table, one call graph, one effect summary and one flow cover all parts.
 *
 *   - `origin(row)` maps a row of the object's text back to its part, file and file row (a part cut from a joined
 *     source keeps its `lineMap`).
 *   - A part read in two objects (`include-shared`) is spliced into each.
 *   - A part whose last statement has no period would swallow the first statement of the next part: the reading
 *     keeps the text as it is and says so (`part-ends-open`), it does not invent a period.
 *
 * Pure: imports only `./`. On the product path from engine 3.5.2 through the switch
 * (`lib/abap/engine4-process.ts`, `engine-reads-352-gate.ts`).
 */
import { blocks, type BlockTree } from './blocks';
import { layout, type UploadFile, type UploadLayout, type UploadObject, type UploadPart } from './layout';
import { lex } from './lexer';
import { statements, type Statement } from './statements';
import type { Diagnostic } from './tokens';

export interface RowOrigin {
  part: string;
  file: string;
  /** Row in the uploaded file. */
  row: number;
  /** Row in the part's own text. */
  partRow: number;
}

export interface ObjectReading {
  object: string;
  type: UploadObject['type'];
  /** The object's text: its parts spliced in reading order. */
  source: string;
  statements: Statement[];
  tree: BlockTree;
  diagnostics: Diagnostic[];
  /** The parts in the order their text stands in `source`. */
  parts: string[];
  /** `origins[r - 1]` is where row `r` of `source` came from. */
  origins: RowOrigin[];
  /** Parts whose last statement has no period (it runs into the next part). */
  openEnds: string[];
}

/** Where row `row` of an object's text came from. */
export function originOf(o: ObjectReading, row: number): RowOrigin | null {
  return o.origins[row - 1] ?? null;
}

/** The object's text, includes spliced in place, with the origin of every row. */
export function spliceObject(l: UploadLayout, o: UploadObject): { source: string; origins: RowOrigin[]; parts: string[]; openEnds: string[] } {
  const byName = new Map(l.parts.map((p) => [p.name, p]));
  const lines: string[] = [];
  const origins: RowOrigin[] = [];
  const emitted = new Set<string>();
  const parts: string[] = [];
  const openEnds: string[] = [];
  const inObject = new Set(o.order);
  const emit = (p: UploadPart, stack: string[]): void => {
    emitted.add(p.name);
    parts.push(p.name);
    const own = p.source.split(/\r?\n/);
    if (own.length > 1 && own[own.length - 1] === '') own.pop();
    // Splice points: the end row of each resolved INCLUDE statement → its target.
    const at = new Map<number, string[]>();
    for (const s of p.statements) {
      if (s.kind !== 'Include' || s.context !== 'abap') continue;
      const ref = p.includes.find((r) => r.row === s.start.row && r.target);
      const target = ref?.target;
      if (!target || !inObject.has(target)) continue;
      (at.get(s.end.row) ?? at.set(s.end.row, []).get(s.end.row)!).push(target);
    }
    const last = [...p.statements].reverse().find((s) => s.context === 'abap');
    if (last && last.terminator === null) openEnds.push(p.name);
    own.forEach((text, i) => {
      const r = i + 1;
      lines.push(text);
      origins.push({ part: p.name, file: p.file, row: p.lineMap ? p.lineMap[i] ?? r : r, partRow: r });
      for (const target of at.get(r) ?? []) {
        const t = byName.get(target);
        if (t && !emitted.has(target) && !stack.includes(target)) emit(t, [...stack, p.name]);
      }
    });
  };
  const main = o.main ? byName.get(o.main) : undefined;
  if (main && main.includes.length > 0) emit(main, []);
  for (const name of o.order) {
    const p = byName.get(name);
    if (p && !emitted.has(name)) emit(p, []);
  }
  return { source: lines.join('\n') + (lines.length ? '\n' : ''), origins, parts, openEnds };
}

/** Read one object of a layout as one compilation unit. */
export function readObject(l: UploadLayout, o: UploadObject): ObjectReading {
  const spliced = spliceObject(l, o);
  const lexed = lex(spliced.source);
  const list = statements(lexed.tokens, { macros: o.macros, terminatedMacros: true });
  const tree = blocks(list);
  return {
    object: o.name,
    type: o.type,
    source: spliced.source,
    statements: list,
    tree,
    diagnostics: [...lexed.diagnostics, ...list.flatMap((s) => s.diagnostics), ...tree.diagnostics],
    parts: spliced.parts,
    origins: spliced.origins,
    openEnds: spliced.openEnds,
  };
}

/** Every object of an upload, each read as one compilation unit, in the layout's object order. */
export function readObjects(files: readonly UploadFile[]): { layout: UploadLayout; objects: ObjectReading[] } {
  const l = layout(files);
  return { layout: l, objects: l.objects.map((o) => readObject(l, o)) };
}
