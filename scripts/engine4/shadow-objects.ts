/**
 * Shadow of the upload-wide L5 reading (`lib/engine4/objects.ts`) against the per-file reading of the same layers.
 *
 *   npx tsx scripts/engine4/shadow-objects.ts [--corpus <MANIFEST.json> --group <g>] [--samples]
 *
 * Both sides run the same engine-4 layers (symbols, call graph, effect summary, dialog flow, ledger claims):
 *
 *   - **per file:** every file on its own, with the macros L3 says it sees (`macrosByFile`), as every phase-2 shadow
 *     did so far;
 *   - **per object:** every L3 object of an upload (one benchmark case, one repository of the sample, one owner
 *     file) as one compilation unit — includes spliced in place (`readObjects`).
 *
 * Statements are compared by where they stand in the uploaded files (file and row), through `origins`. Every
 * difference goes into a named category; `unexplained` collects the rest. Never reads the holdout.
 */
import { callGraph, type CallGraph } from '../../lib/engine4/calls';
import { engine4Claims } from '../../lib/engine4/claims';
import { effectSummary } from '../../lib/engine4/effects';
import { dialogFlow } from '../../lib/engine4/flow';
// Aliased: engine 4's reader takes no engine version, and `readSource` is the name of a versioned reader
// (`lib/first-look.ts`) the engine version guard checks.
import { readSource as readEngine4Source } from '../../lib/engine4/index';
import { ledger } from '../../lib/engine4/ledger';
import { readObjects } from '../../lib/engine4/objects';
import { references } from '../../lib/engine4/references';
import type { Statement } from '../../lib/engine4/statements';
import type { BlockTree } from '../../lib/engine4/blocks';
import { corpusFromArgs, macrosByFile, type CorpusFile } from './shadow';

interface Side {
  statements: number;
  performStatic: number;
  performUnresolved: number;
  unreachableForms: number;
  methodEdges: Record<string, number>;
  /** Method calls on a variable or component the reading cannot type. */
  untypedReceivers: number;
  functionParameters: number;
  dbWrites: number;
  dbReads: number;
  programWrites: number;
  registrations: number;
  registrationsUnresolved: number;
  eventEdgesAll: number;
  eventEdgesRegistered: number;
  raisesCaughtInCaller: number;
  raisesEscape: number;
  unclaimed: number;
  complete: number;
  units: number;
}

const side = (): Side => ({
  statements: 0, performStatic: 0, performUnresolved: 0, unreachableForms: 0, methodEdges: {}, untypedReceivers: 0, functionParameters: 0,
  dbWrites: 0, dbReads: 0, programWrites: 0, registrations: 0, registrationsUnresolved: 0, eventEdgesAll: 0, eventEdgesRegistered: 0,
  raisesCaughtInCaller: 0, raisesEscape: 0, unclaimed: 0, complete: 0, units: 0,
});

/** What one reading (a file or an object) says, keyed by file and row. */
interface Keys {
  perform: Map<string, string>;
  unreachable: Set<string>;
  method: Map<string, string>;
  writes: Set<string>;
  reads: Set<string>;
  programWrites: Set<string>;
  registrations: Map<string, boolean>;
  caughtInCaller: Set<string>;
  unclaimed: Set<string>;
}

const keys = (): Keys => ({
  perform: new Map(), unreachable: new Set(), method: new Map(), writes: new Set(), reads: new Set(), programWrites: new Set(),
  registrations: new Map(), caughtInCaller: new Set(), unclaimed: new Set(),
});

function readUnit(list: Statement[], tree: BlockTree, where: (row: number) => string, s: Side, k: Keys, groupKey: string): void {
  s.units += 1;
  s.statements += list.length;
  const table = references(list, tree);
  const graph: CallGraph = callGraph(list, tree);
  const effects = effectSummary(list, tree, { graph, references: table });
  const flow = dialogFlow(list, tree, { graph });
  const rowOf = (st: number) => where(list[st].start.row);
  for (const e of graph.edges) {
    const at = rowOf(e.statement);
    if (e.kind === 'perform') {
      if (e.how === 'static') s.performStatic += 1;
      if (e.how === 'unresolved') s.performUnresolved += 1;
      k.perform.set(`${at}|${(e.to ?? e.external ?? '').replace(/^FORM /, '')}`, e.how);
    }
    if (e.kind === 'method') {
      s.methodEdges[e.how] = (s.methodEdges[e.how] ?? 0) + 1;
      const name = e.to ? e.to.replace(/^METHOD /, '') : e.external ?? '?';
      const site = `${at}|${list[e.statement].start.col}|${name.split(/=>|->|~/).pop()}`;
      const prev = k.method.get(site);
      // One key per call site: the best how wins (static/dispatch over external over unresolved).
      const rank = (h?: string) => (h === 'static' || h === 'dispatch' ? 3 : h === 'external' ? 2 : h ? 1 : 0);
      if (rank(e.how) > rank(prev?.split(' ')[0])) k.method.set(site, `${e.how} ${name}`);
      if (e.how === 'unresolved' && /->/.test(name) && !/^(ME|SUPER)->/.test(name)) s.untypedReceivers += 1;
    }
  }
  for (const r of graph.routines) {
    if (r.kind === 'form' && graph.unreachable.includes(r.key)) { s.unreachableForms += 1; k.unreachable.add(`${groupKey}|${r.key}`); }
  }
  s.functionParameters += graph.symbols.symbols.filter((x) => x.kind === 'functionParameter').length;
  for (const r of effects.routines.values()) {
    for (const e of r.direct) {
      const objs = e.object ? [e.object] : e.candidates ?? [];
      for (const o of objs) {
        if (e.kind === 'dbWrite') { s.dbWrites += 1; k.writes.add(`${rowOf(e.statement)}|${o}`); }
        if (e.kind === 'dbRead') { s.dbReads += 1; k.reads.add(`${rowOf(e.statement)}|${o}`); }
      }
    }
  }
  for (const w of effects.program.writes) { s.programWrites += 1; k.programWrites.add(`${groupKey}|${w}`); }
  for (const g of flow.registrations) {
    s.registrations += 1;
    if (!g.key) s.registrationsUnresolved += 1;
    k.registrations.set(`${rowOf(g.statement)}|${g.method}`, !!g.key);
  }
  s.eventEdgesAll += graph.edges.filter((e) => e.kind === 'event').length;
  for (const t of flow.eventTargets.values()) s.eventEdgesRegistered += t.length;
  for (const x of flow.raises) {
    if (x.kind !== 'class') continue;
    const sure = x.handlers.filter((h) => h.how === 'catch');
    if (!sure.some((h) => h.routine === x.routine) && sure.length) { s.raisesCaughtInCaller += 1; k.caughtInCaller.add(rowOf(x.statement)); }
    if (x.escapes) s.raisesEscape += 1;
  }
  const led = ledger(list, engine4Claims(list, tree).consumers, { references: table });
  if (led.complete) s.complete += 1;
  for (const e of led.entries) if (e.state === 'unclaimed') { s.unclaimed += 1; k.unclaimed.add(`${where(e.row)}|${e.kind}`); }
}

export interface ObjectsShadow {
  files: number;
  uploads: number;
  objects: number;
  multiPartObjects: number;
  openEnds: number;
  perFile: Side;
  perObject: Side;
  categories: Record<string, number>;
  samples: Record<string, string[]>;
}

export function runObjectsShadow(corpus: CorpusFile[]): ObjectsShadow {
  const r: ObjectsShadow = { files: corpus.length, uploads: 0, objects: 0, multiPartObjects: 0, openEnds: 0, perFile: side(), perObject: side(), categories: {}, samples: {} };
  const add = (cat: string, sample: string) => {
    r.categories[cat] = (r.categories[cat] ?? 0) + 1;
    const l = (r.samples[cat] ??= []);
    if (l.length < 6) l.push(sample);
  };
  const macros = macrosByFile(corpus);
  const groups = new Map<string, CorpusFile[]>();
  for (const f of corpus) groups.set(f.group, [...(groups.get(f.group) ?? []), f]);
  for (const [group, files] of groups) {
    r.uploads += 1;
    const a = keys();
    const b = keys();
    for (const f of files) {
      const { statements: list, tree } = readEngine4Source(f.source, { macros: macros.get(f.name) ?? [] });
      readUnit(list, tree, (row) => `${f.name}:${row}`, r.perFile, a, group);
    }
    const { objects, layout: l } = readObjects(files.map((f) => ({ name: f.name, source: f.source })));
    // A repository may hold two versions of one program (`REPORT z` twice): SAP holds one, the layout reads both
    // as one object. Differences in their files are named as such.
    const twice = new Set<string>();
    for (const o of l.objects) {
      const mains = l.parts.filter((p) => p.object === o.name && (p.header?.kind === 'Report' || p.header?.kind === 'Program'));
      if (mains.length > 1) for (const p of mains) twice.add(p.file);
    }
    const dupes = new Set(l.diagnostics.filter((d) => d.code === 'duplicate-part').map((d) => d.file));
    for (const f of dupes) add('l3-duplicate-part-name:file-not-read-upload-wide (abapGit flow logic of two groups, both SCREEN_0001)', f);
    const addAt = (cat: string, sample: string) => {
      const file = sample.split(':')[0];
      if (twice.has(file)) add('two-versions-of-one-program-in-the-repository (same REPORT name, one object)', `${cat} ${sample}`);
      else if (dupes.has(file)) add('in-a-file-l3-did-not-read (duplicate part name)', `${cat} ${sample}`);
      else add(cat, sample);
    };
    for (const o of objects) {
      r.objects += 1;
      if (o.parts.length > 1) r.multiPartObjects += 1;
      r.openEnds += o.openEnds.length;
      readUnit(o.statements, o.tree, (row) => { const x = o.origins[row - 1]; return x ? `${x.file}:${x.row}` : `?${o.object}:${row}`; }, r.perObject, b, group);
    }
    // PERFORM edges.
    for (const [key, how] of a.perform) {
      const now = b.perform.get(key);
      if (how === now) continue;
      if (how === 'unresolved' && now === 'static') addAt('perform-resolved:form-in-another-part', key);
      else if (now === undefined) addAt('perform-lost-upload-wide:unexplained', `${key} ${how}`);
      else addAt(`perform:${how}->${now}:unexplained`, key);
    }
    for (const u of a.unreachable) if (!b.unreachable.has(u)) addAt('form-unreachable-per-file-reached-upload-wide (called from another part)', u);
    for (const u of b.unreachable) if (!a.unreachable.has(u)) addAt('form-reached-per-file-unreachable-upload-wide:unexplained', u);
    // Method calls.
    for (const [key, v] of a.method) {
      const w = b.method.get(key);
      if (!w || w === v) { if (!w) addAt('method-call-site-missing-upload-wide:unexplained', `${key} ${v}`); continue; }
      const [h0, n0] = v.split(' ');
      const [h1] = w.split(' ');
      if (h0 === h1) { addAt(`method-target-changed:${h0}`, `${key} ${v} -> ${w}`); continue; }
      if (h0 === 'unresolved' && (h1 === 'static' || h1 === 'dispatch')) addAt(/-/.test(n0.split('->')[0]) ? 'method-resolved:receiver-is-a-structure-component' : 'method-resolved:receiver-or-class-declared-in-another-part', `${key} ${v} -> ${w}`);
      else if (h0 === 'unresolved' && h1 === 'external') addAt('method-typed:receiver-declared-in-another-part-with-a-foreign-class', `${key} ${v} -> ${w}`);
      else if (h0 === 'external' && (h1 === 'static' || h1 === 'dispatch')) addAt('method-resolved:class-defined-in-another-part', `${key} ${v} -> ${w}`);
      else addAt(`method:${h0}->${h1}:unexplained`, `${key} ${v} -> ${w}`);
    }
    for (const key of b.method.keys()) if (!a.method.has(key)) addAt(`method-call-new-upload-wide:${b.method.get(key)!.split(' ')[0]} (a bare call of a method defined in another part, or a macro of another part)`, `${key} ${b.method.get(key)}`);
    // Tables.
    for (const w of a.writes) if (!b.writes.has(w)) addAt('write-per-file-only:a-data-object-declared-in-another-part (internal table, not a db table)', w);
    for (const w of b.writes) if (!a.writes.has(w)) addAt('write-upload-wide-only:unexplained', w);
    for (const w of a.reads) if (!b.reads.has(w)) addAt('read-per-file-only:a-data-object-declared-in-another-part', w);
    for (const w of b.reads) if (!a.reads.has(w)) addAt('read-upload-wide-only:unexplained', w);
    for (const w of a.programWrites) if (!b.programWrites.has(w)) addAt('program-write-per-file-only (a part read as its own program took every routine as an entry)', w);
    for (const w of b.programWrites) if (!a.programWrites.has(w)) addAt('program-write-upload-wide-only:unexplained', w);
    // Handlers and exceptions.
    for (const [key, ok] of a.registrations) {
      const now = b.registrations.get(key);
      if (!ok && now) addAt('set-handler-resolved:handler-defined-in-another-part', key);
      else if (ok && now === false) addAt('set-handler-lost-upload-wide:unexplained', key);
    }
    for (const x of b.caughtInCaller) if (!a.caughtInCaller.has(x)) addAt('raise-caught-in-a-caller-of-another-part', x);
    for (const x of a.caughtInCaller) if (!b.caughtInCaller.has(x)) addAt('raise-caught-in-a-caller-per-file-only:unexplained', x);
    // Ledger.
    for (const u of a.unclaimed) if (!b.unclaimed.has(u)) addAt(`claimed-upload-wide:${u.split('|').pop()}`, u);
    for (const u of b.unclaimed) if (!a.unclaimed.has(u)) addAt(`unclaimed-upload-wide-only:${u.split('|').pop()}`, u);
  }
  return r;
}

function line(name: string, x: Side): string {
  return `${name}: units ${x.units}, statements ${x.statements}, PERFORM static ${x.performStatic} / unresolved ${x.performUnresolved}, unreachable FORMs ${x.unreachableForms}, `
    + `method edges ${JSON.stringify(x.methodEdges)}, untyped receivers ${x.untypedReceivers}, FM parameters ${x.functionParameters}, `
    + `db writes ${x.dbWrites} / reads ${x.dbReads}, program writes ${x.programWrites}, SET HANDLER ${x.registrations} (unresolved ${x.registrationsUnresolved}), `
    + `RAISE EVENT edges all ${x.eventEdgesAll} / registered ${x.eventEdgesRegistered}, raises caught in a caller ${x.raisesCaughtInCaller}, escaping ${x.raisesEscape}, `
    + `unclaimed ${x.unclaimed}, complete units ${x.complete}`;
}

if (require.main === module) {
  const r = runObjectsShadow(corpusFromArgs());
  console.log(`files ${r.files}, uploads ${r.uploads}, objects ${r.objects} (${r.multiPartObjects} with more than one part), parts ending open ${r.openEnds}`);
  console.log(line('per file  ', r.perFile));
  console.log(line('per object', r.perObject));
  const cats = Object.entries(r.categories).sort((a, b) => b[1] - a[1]);
  const claimed = cats.filter(([k]) => k.startsWith('claimed-upload-wide:') || k.startsWith('unclaimed-upload-wide-only:'));
  for (const [k, v] of cats.filter(([k]) => !claimed.some(([c]) => c === k))) console.log(`  ${k}: ${v}`);
  console.log(`  ledger: ${claimed.map(([k, v]) => `${k} ${v}`).join(', ')}`);
  if (process.argv.includes('--samples')) for (const [k, v] of Object.entries(r.samples)) console.log(`\n${k}\n  ${v.join('\n  ')}`);
}
