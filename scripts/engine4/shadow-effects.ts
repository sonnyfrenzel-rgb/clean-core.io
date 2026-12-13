/**
 * Shadow of the L5 effect summary (`lib/engine4/effects.ts`) against today's engine:
 *
 *   1. **Tables per file** against `readTableDependencies` (`lib/abap/table-dependencies.ts`): every table read or
 *      written, named (dynamic targets counted apart).
 *   2. **Writes a run reaches** against `reachableWrites` (`lib/abap/reachable-writes.ts`): table writes, postings,
 *      batch input and EML modifications reached from the entries.
 *   3. **Technical helpers** against the process skeleton (`buildProcessSkeleton(…).notDrawn.technicalHelpers`):
 *      every routine the skeleton folds as "no effect of its own" whose summary holds a database, authority, LUW or
 *      posting effect — the seam the engine review named (B2; `directEffects` on `build/engine4-p3`).
 *
 *   npx tsx scripts/engine4/shadow-effects.ts [--corpus <MANIFEST.json> --group <g>] [--samples]
 *
 * Never reads the holdout.
 */
import { buildProcessSkeleton } from '../../lib/abap/process-skeleton';
import { readCallGraph } from '../../lib/abap/call-graph';
import { reachableWrites } from '../../lib/abap/reachable-writes';
import { readStatements } from '../../lib/abap/statement-reader';
import { readTableDependencies } from '../../lib/abap/table-dependencies';
// Aliased: engine 4's reader takes no engine version, and `readSource` is the name of a versioned reader
// (`lib/first-look.ts`) the engine version guard checks.
import { readSource as readEngine4Source } from '../../lib/engine4/index';
import { effectSummary, type EffectKind } from '../../lib/engine4/effects';
import { symbols } from '../../lib/engine4/symbols';
import { corpusFromArgs, type CorpusFile } from './shadow';

export interface EffectShadow {
  files: number;
  tables: { old: number; new: number; agree: number; oldDynamic: number; newOpen: number };
  reachable: { old: number; new: number; agree: number };
  helpers: { total: number; withEffect: number; byKind: Record<string, number> };
  effects: Record<string, number>;
  categories: Record<string, number>;
  samples: Record<string, string[]>;
  failures: string[];
}

const SUBSTANTIAL: ReadonlySet<EffectKind> = new Set([
  'dbRead', 'dbWrite', 'authorityCheck', 'commit', 'rollback', 'updateTask', 'posting', 'lock', 'unlock', 'batchInput',
  'entityRead', 'entityModify', 'entityCommit', 'entityRollback', 'callTransaction', 'submit', 'remoteCall', 'updateTaskLocal',
]);

export function runEffectShadow(corpus: CorpusFile[]): EffectShadow {
  const r: EffectShadow = {
    files: 0, tables: { old: 0, new: 0, agree: 0, oldDynamic: 0, newOpen: 0 }, reachable: { old: 0, new: 0, agree: 0 },
    helpers: { total: 0, withEffect: 0, byKind: {} }, effects: {}, categories: {}, samples: {}, failures: [],
  };
  const add = (cat: string, s: string) => {
    r.categories[cat] = (r.categories[cat] ?? 0) + 1;
    const l = (r.samples[cat] ??= []);
    if (l.length < 6) l.push(s);
  };
  // The data objects every upload declares at program level, over all its files: a per-file reading cannot see them.
  const groupData = new Map<string, Set<string>>();
  for (const file of corpus) {
    const { statements: l, tree: t } = readEngine4Source(file.source);
    const set = groupData.get(file.group) ?? groupData.set(file.group, new Set()).get(file.group)!;
    for (const [name, e] of symbols(l, t).byScope.get('global') ?? []) if (e.kind !== 'tables' && e.kind !== 'nodes') set.add(name);
  }
  for (const file of corpus) {
    r.files += 1;
    const { statements: list, tree } = readEngine4Source(file.source);
    const symbolsHere = new Set(symbols(list, tree).symbols.map((e) => e.name));
    const sqlRows = new Set<number>();
    for (const x of list) if (['Select', 'OpenCursor', 'Insert', 'Update', 'Modify', 'Delete', 'Fetch', 'With', 'Tables', 'Nodes', 'Get', 'GetNode', 'ExecSql', 'NativeSql'].includes(x.kind)) for (let row = x.start.row; row <= x.end.row; row++) sqlRows.add(row);
    const nativeRows = new Set<number>();
    for (const x of list) if (x.context === 'native') for (let row = x.start.row; row <= x.end.row; row++) nativeRows.add(row);
    const sum = effectSummary(list, tree);
    const direct = [...sum.routines.values()].flatMap((x) => x.direct);
    for (const e of direct) r.effects[e.kind] = (r.effects[e.kind] ?? 0) + 1;

    // 1. Tables per file.
    let deps;
    try { deps = readTableDependencies(file.source); } catch (e) { r.failures.push(`${file.name}: ${(e as Error).message}`); continue; }
    const oldRoutes = new Map<string, string>();
    for (const d of deps.dependencies) {
      if (d.access === 'reference' || d.possibleTargetOf) continue;
      oldRoutes.set(`${d.access}|${d.table}`, d.route);
    }
    r.tables.oldDynamic += deps.unresolved.length + deps.dependencies.filter((d) => d.possibleTargetOf).length;
    const fresh = new Set<string>();
    for (const e of direct) {
      if (e.kind !== 'dbRead' && e.kind !== 'dbWrite') continue;
      if (!e.object) { r.tables.newOpen += 1; continue; }
      fresh.add(`${e.kind === 'dbRead' ? 'read' : 'write'}|${e.object}`);
    }
    r.tables.old += oldRoutes.size;
    r.tables.new += fresh.size;
    for (const [k, route] of oldRoutes) {
      if (fresh.has(k)) { r.tables.agree += 1; continue; }
      const [access, table] = k.split('|');
      const otherAccess = fresh.has(`${access === 'read' ? 'write' : 'read'}|${table}`);
      const dep = deps.dependencies.find((d) => `${d.access}|${d.table}` === k);
      if (!/^[A-Z0-9_\/]+$/.test(table)) { add('old-only:not-a-name (bracket, host variable)', `${file.name}: ${k}`); continue; }
      if (dep && nativeRows.has(dep.line)) { add('old-only:native-sql-or-amdp-body', `${file.name}: ${k}`); continue; }
      if (dep && dep.snippet.toUpperCase().includes(`${table}=>`)) { add('old-only:old-reads-a-static-attribute-as-a-table', `${file.name}: ${k}`); continue; }
      if (route === 'logical-database') { add('old-only:logical-database-node', `${file.name}: ${k}`); continue; }
      if (symbolsHere.has(table)) { add('old-only:old-reads-a-data-object-of-the-source-as-a-table', `${file.name}: ${k}`); continue; }
      if (dep && !sqlRows.has(dep.line)) { add('old-only:old-reads-it-outside-a-sql-statement (comment, literal)', `${file.name}: ${k}`); continue; }
      add(route === 'adbc' ? 'old-only:adbc-sql-text' : route === 'logical-database' ? 'old-only:logical-database-node' : route === 'program-global' ? 'old-only:program-global'
        : otherAccess ? `old-only:${access}-new-reads-it-as-${access === 'read' ? 'write' : 'read'}` : `old-only:${route}:unexplained`, `${file.name}: ${k}`);
    }
    for (const k of fresh) {
      if (oldRoutes.has(k)) continue;
      const [access, table] = k.split('|');
      const otherAccess = oldRoutes.has(`${access === 'read' ? 'write' : 'read'}|${table}`);
      if ([...oldRoutes.keys()].some((o) => o.startsWith(`${access}|${table}(`))) { add('new-only:old-names-it-with-its-bracket', `${file.name}: ${k}`); continue; }
      if (groupData.get(file.group)?.has(table)) { add('new-only:a-data-object-declared-in-another-file-of-the-upload', `${file.name}: ${k}`); continue; }
      if ([...oldRoutes.keys()].some((o) => /['`|]/.test(o))) { add('new-only:old-reader-lost-the-rest-of-the-file-at-a-literal', `${file.name}: ${k}`); continue; }
      add(otherAccess ? `new-only:${access}-old-reads-it-as-${access === 'read' ? 'write' : 'read'}` : `new-only:${access}:unexplained`, `${file.name}: ${k}`);
    }

    // 2. Writes a run reaches.
    try {
      const statements = readStatements(file.source);
      const old = reachableWrites({ source: file.source, statements, graph: readCallGraph(file.source) });
      const kindOf: Record<string, EffectKind[]> = { 'table-write': ['dbWrite'], 'posting-call': ['posting'], 'batch-input': ['batchInput'], 'entity-modify': ['entityModify'] };
      const reached = new Set<string>();
      for (const k of sum.entries) for (const e of sum.routines.get(k)?.reached ?? []) if (e.object) reached.add(`${e.kind}|${e.object}`);
      const oldSet = new Set(old.map((w) => `${w.kind}|${w.object}`));
      const newSet = new Set<string>();
      for (const w of [...reached]) {
        const [kind, object] = w.split('|');
        const k = Object.entries(kindOf).find(([, v]) => v.includes(kind as EffectKind))?.[0];
        if (k) newSet.add(`${k}|${object}`);
      }
      r.reachable.old += oldSet.size;
      r.reachable.new += newSet.size;
      const programWrite = (object: string) => direct.some((e) => e.object === object);
      for (const w of oldSet) {
        if (newSet.has(w)) { r.reachable.agree += 1; continue; }
        const object = w.split('|')[1];
        if (object === 'DATASET') { add('reach-old-only:old-reads-delete-dataset-as-a-table', `${file.name}: ${w}`); continue; }
        if (groupData.get(file.group)?.has(object)) { add('reach-old-only:old-counts-an-internal-table-of-another-file', `${file.name}: ${w}`); continue; }
        if (list.some((x) => x.tokens.some((t, i) => t.text.toUpperCase() === object && x.tokens[i + 1]?.text === '=>'))) { add('reach-old-only:old-counts-a-static-attribute-as-a-table', `${file.name}: ${w}`); continue; }
        if (symbolsHere.has(object) || object.includes('=')) { add('reach-old-only:old-counts-a-data-object-of-the-source', `${file.name}: ${w}`); continue; }
        add(programWrite(object) ? 'reach-old-only:new-finds-no-path-from-an-entry' : 'reach-old-only:unexplained', `${file.name}: ${w}`);
      }
      for (const w of newSet) {
        if (oldSet.has(w)) continue;
        const [kind, object] = w.split('|');
        const deadInOld = !old.some((x) => x.object === object) && direct.some((e) => e.object === object);
        add(groupData.get(file.group)?.has(object) ? 'reach-new-only:a-data-object-declared-in-another-file-of-the-upload' : kind === 'entity-modify' && !old.some((x) => x.kind === 'entity-modify') ? 'reach-new-only:old-reads-only-modify-entities-of (not MODIFY ENTITY, IN LOCAL MODE)' : kind === 'posting-call' && object.startsWith('BAPI_') ? 'reach-new-only:posting' : deadInOld ? 'reach-new-only:old-drops-it-unreached-or-gated' : 'reach-new-only:unexplained', `${file.name}: ${w}`);
      }
    } catch (e) {
      r.failures.push(`${file.name}: reachable ${(e as Error).message}`);
    }

    // 3. Technical helpers the skeleton folds.
    try {
      const sk = buildProcessSkeleton(file.source, { engineVersion: '3.5.8' }); // today's builder, the last before engine 4
      for (const h of sk.notDrawn.technicalHelpers) {
        r.helpers.total += 1;
        const key = h.name.includes('=>') ? `METHOD ${h.name}` : `FORM ${h.name}`;
        const s = sum.routines.get(key);
        if (!s) { add('helper-not-a-routine-here', `${file.name}: ${h.name}`); continue; }
        const kinds = [...new Set(s.reached.filter((e) => SUBSTANTIAL.has(e.kind)).map((e) => e.kind))].sort();
        if (!kinds.length) continue;
        r.helpers.withEffect += 1;
        for (const k of kinds) r.helpers.byKind[k] = (r.helpers.byKind[k] ?? 0) + 1;
        add(`helper-folded-with-effect:${kinds.join('+')}`, `${file.name}: ${h.name} (${s.reached.filter((e) => SUBSTANTIAL.has(e.kind)).slice(0, 3).map((e) => `${e.kind} ${e.object ?? '?'}@${e.row}${'via' in e && e.via ? ` via ${e.via}` : ''}`).join(', ')})`);
      }
    } catch (e) {
      r.failures.push(`${file.name}: skeleton ${(e as Error).message}`);
    }
  }
  return r;
}

if (require.main === module) {
  const r = runEffectShadow(corpusFromArgs());
  console.log(`files ${r.files}; failures ${r.failures.length}`);
  console.log(`direct effects: ${JSON.stringify(r.effects)}`);
  console.log(`tables per file old ${r.tables.old}, new ${r.tables.new}, agree ${r.tables.agree}; dynamic old ${r.tables.oldDynamic}, new open ${r.tables.newOpen}`);
  console.log(`reached writes old ${r.reachable.old}, new ${r.reachable.new}, agree ${r.reachable.agree}`);
  console.log(`technical helpers ${r.helpers.total}, with an effect in the summary ${r.helpers.withEffect}: ${JSON.stringify(r.helpers.byKind)}`);
  for (const [k, v] of Object.entries(r.categories).sort((a, b) => b[1] - a[1])) console.log(`  ${k}: ${v}`);
  if (process.argv.includes('--samples')) for (const [k, v] of Object.entries(r.samples)) console.log(`\n${k}\n  ${v.join('\n  ')}`);
  for (const f of r.failures.slice(0, 5)) console.log(`  failure ${f}`);
}
