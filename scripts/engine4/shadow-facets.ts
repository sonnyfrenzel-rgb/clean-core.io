/**
 * Shadow of the L6 facets (`lib/engine4/process-facets.ts` and the walk's guards, multi-instance marker and parallel
 * gateways in `lib/engine4/process.ts`) against what today's `ProcessSkeleton` carries beside its graph: lanes, lane
 * evidence, LUW registrations and events, notes, clone groups, guards, multi-instance loops, parallel gateways.
 *
 *   npx tsx scripts/engine4/shadow-facets.ts [--corpus <MANIFEST.json> --group <g>] [--samples]
 *
 * Today reads per file, L6 per object read upload-wide; every L6 item is mapped back to its file and row. Each facet
 * item is a key (`facet|file:row|token`); the shadow counts the keys both carry, and **names every difference** by
 * category (facet, side, and what the item is). Never reads the holdout.
 */
import { buildProcessSkeleton, type ProcessSkeleton } from '../../lib/abap/process-skeleton';
import { readObjects, type ObjectReading } from '../../lib/engine4/objects';
import { processUpload, type L6Skeleton } from '../../lib/engine4/process';
import { processFacets, type L6Facets } from '../../lib/engine4/process-facets';
import { corpusFromArgs, type CorpusFile } from './shadow';

export type Facet = 'lane' | 'evidence' | 'registration' | 'luw-event' | 'note' | 'clone' | 'unreached' | 'guard' | 'multi-instance' | 'parallel';
export const FACETS: Facet[] = ['lane', 'evidence', 'registration', 'luw-event', 'note', 'clone', 'unreached', 'guard', 'multi-instance', 'parallel'];

export interface FacetShadow {
  files: number;
  uploads: number;
  throws: number;
  /** Per facet: keys both carry, keys only today carries, keys only L6 carries. */
  counts: Record<Facet, { both: number; today: number; l6: number }>;
  /** Every difference, by category (`facet:side:what`). */
  diffs: Record<string, number>;
  samples: Record<string, string[]>;
}

export type Item = { facet: Facet; key: string; what: string };

/** Today's facet items of one file. */
export function todayItems(file: string, sk: ProcessSkeleton): Item[] {
  const out: Item[] = [];
  const at = (row: number | undefined) => `${file}:${row ?? '?'}`;
  for (const l of sk.lanes) out.push({ facet: 'lane', key: `${l.kind}|${l.kind === 'program' ? '' : l.name}`, what: l.kind });
  for (const e of sk.laneEvidence) out.push({ facet: 'evidence', key: `${at(e.anchor.lineStart)}|${e.kind}|${e.token}`, what: `${e.kind} ${e.statement}` });
  for (const r of sk.luw.registrations) {
    const state = `${[...new Set(r.outcomes.map((o) => o.state))].sort().join('+') || '-'}/${r.unresolved?.state ?? 'resolved'}`;
    out.push({ facet: 'registration', key: `${at(r.lineStart)}|${state}`, what: state });
  }
  for (const e of sk.luw.events) out.push({ facet: 'luw-event', key: `${at(e.lineStart)}|${e.kind}`, what: e.kind });
  for (const n of sk.notes) out.push({ facet: 'note', key: `${at(n.lineStart)}|${n.reason}`, what: n.reason });
  for (const c of sk.notDrawn.clones) out.push({ facet: 'clone', key: `${file}|${c.names.map((x) => x.toUpperCase()).sort().join(',')}`, what: `${c.names.length} routines` });
  for (const u of sk.notDrawn.unreached) out.push({ facet: 'unreached', key: `${u.kind}|${u.name.toUpperCase()}`, what: u.kind });
  for (const r of sk.regions) if (r.guard) out.push({ facet: 'guard', key: `${at(r.guard.anchor.lineStart)}|${r.guard.condition.replace(/\s+/g, ' ').toUpperCase()}`, what: r.kind });
  for (const n of sk.nodes) {
    if (n.detail?.multiInstance === true && n.anchor) out.push({ facet: 'multi-instance', key: `${at(n.anchor.lineStart)}`, what: n.kind });
    if (n.kind === 'parallel-gateway' && n.anchor) out.push({ facet: 'parallel', key: `${at(n.anchor.lineStart)}|${n.detail?.direction}`, what: String(n.detail?.direction) });
  }
  return out;
}

/** L6's facet items of one object, mapped back to the files they stand in. */
export function l6Items(o: ObjectReading, sk: L6Skeleton, f: L6Facets): Item[] {
  const out: Item[] = [];
  const where = (row: number) => {
    const x = o.origins[row - 1];
    return x ? { file: x.file, row: x.row } : { file: o.object, row };
  };
  const at = (row: number) => { const w = where(row); return `${w.file}:${w.row}`; };
  const fileOf = (row: number) => where(row).file;
  // Lanes are compared per upload: today draws one run lane per file, L6 one per object.
  for (const l of f.lanes) out.push({ facet: 'lane', key: `${l.kind}|${l.kind === 'program' ? '' : l.name}`, what: l.kind });
  for (const e of f.laneEvidence) out.push({ facet: 'evidence', key: `${at(e.row)}|${e.kind}|${e.token}`, what: `${e.kind} ${e.statement}` });
  for (const r of f.luw.registrations) {
    const state = `${[...new Set(r.outcomes.map((x) => x.state))].sort().join('+') || '-'}/${r.unresolved ?? 'resolved'}`;
    out.push({ facet: 'registration', key: `${at(r.row)}|${state}`, what: state });
  }
  for (const e of f.luw.events) out.push({ facet: 'luw-event', key: `${at(e.row)}|${e.kind}`, what: e.kind });
  for (const n of f.notes) out.push({ facet: 'note', key: `${at(n.row)}|${n.reason}`, what: n.reason });
  for (const c of f.notDrawn.clones) out.push({ facet: 'clone', key: `${fileOf(c.rowStart)}|${c.names.map((x) => x.toUpperCase()).sort().join(',')}`, what: `${c.names.length} routines` });
  for (const u of f.notDrawn.unreached) out.push({ facet: 'unreached', key: `${u.kind}|${u.name.toUpperCase()}`, what: u.kind });
  for (const r of sk.regions) {
    if (!r.guard) continue;
    out.push({ facet: 'guard', key: `${at(r.guard.row)}|${r.guard.condition.replace(/\s+/g, ' ').toUpperCase()}`, what: r.kind });
  }
  for (const n of sk.nodes) {
    if (n.detail?.multiInstance === true && n.anchor) out.push({ facet: 'multi-instance', key: at(n.anchor.lineStart), what: n.kind });
    if (n.kind === 'parallel-gateway' && n.anchor) out.push({ facet: 'parallel', key: `${at(n.anchor.lineStart)}|${n.detail?.direction}`, what: String(n.detail?.direction) });
  }
  return out;
}

/**
 * Two sides' items of one facet compared as multisets: a key one side carries twice (two files with the same lane) and
 * the other once is one item both carry and one only the first carries (QA 3.6.0, 34a84634b77a).
 */
export function compareItems(a: readonly Item[], b: readonly Item[]): { both: number; today: Item[]; l6: Item[] } {
  const left = new Map<string, Item[]>();
  for (const x of a) (left.get(x.key) ?? left.set(x.key, []).get(x.key)!).push(x);
  const out = { both: 0, today: [] as Item[], l6: [] as Item[] };
  for (const x of b) {
    const same = left.get(x.key);
    if (same?.length) { same.shift(); out.both += 1; } else out.l6.push(x);
  }
  for (const rest of left.values()) out.today.push(...rest);
  return out;
}

export function runFacetShadow(corpus: CorpusFile[]): FacetShadow {
  const r: FacetShadow = {
    files: corpus.length, uploads: 0, throws: 0,
    counts: Object.fromEntries(FACETS.map((f) => [f, { both: 0, today: 0, l6: 0 }])) as FacetShadow['counts'],
    diffs: {}, samples: {},
  };
  const add = (cat: string, s: string) => {
    r.diffs[cat] = (r.diffs[cat] ?? 0) + 1;
    const l = (r.samples[cat] ??= []);
    if (l.length < 6) l.push(s);
  };
  const groups = new Map<string, CorpusFile[]>();
  for (const f of corpus) groups.set(f.group, [...(groups.get(f.group) ?? []), f]);
  for (const files of groups.values()) {
    r.uploads += 1;
    try {
      const old: Item[] = [];
      for (const f of files) old.push(...todayItems(f.name, buildProcessSkeleton(f.source, { engineVersion: '3.5.8' })));
      const { objects } = readObjects(files.map((f) => ({ name: f.name, source: f.source })));
      const up = processUpload(objects);
      const now: Item[] = [];
      const rowsOld = new Set<string>();
      const rowsNew = new Set<string>();
      for (const f of files) for (const n of buildProcessSkeleton(f.source, { engineVersion: '3.5.8' }).nodes) if (n.anchor) rowsOld.add(`${f.name}:${n.anchor.lineStart}`);
      for (const { object, skeleton } of up.skeletons) {
        const o = objects.find((x) => x.object === object)!;
        now.push(...l6Items(o, skeleton, processFacets(o.statements, o.tree, skeleton, o.parts)));
        for (const n of skeleton.nodes) {
          const x = n.anchor ? o.origins[n.anchor.lineStart - 1] : null;
          if (x) rowsNew.add(`${x.file}:${x.row}`);
        }
      }
      // What qualifies a difference: a multi-file upload (today reads each file alone), and whether the other side
      // draws any node on that row at all.
      const multi = files.length > 1 ? ' [multi-file]' : '';
      const row = (k: string) => /^[^|]+:\d+/.exec(k)?.[0] ?? '';
      const qualify = (k: string, other: Set<string>) => (row(k) && !other.has(row(k)) ? ' [other side draws nothing on the row]' : '');
      for (const facet of FACETS) {
        const c = compareItems(old.filter((x) => x.facet === facet), now.filter((x) => x.facet === facet));
        r.counts[facet].both += c.both;
        for (const x of c.today) { r.counts[facet].today += 1; add(`${facet}:only-today:${x.what}${multi}${qualify(x.key, rowsNew)}`, x.key); }
        for (const x of c.l6) { r.counts[facet].l6 += 1; add(`${facet}:only-l6:${x.what}${multi}${qualify(x.key, rowsOld)}`, x.key); }
      }
    } catch (e) {
      r.throws += 1;
      add('throws', `${files[0].group}: ${(e as Error).message}`);
    }
  }
  return r;
}

if (require.main === module) {
  const r = runFacetShadow(corpusFromArgs());
  console.log(`files ${r.files}, uploads ${r.uploads}, throws ${r.throws}`);
  for (const f of FACETS) {
    const c = r.counts[f];
    console.log(`  ${f.padEnd(15)} both ${c.both}, only today ${c.today}, only L6 ${c.l6}`);
  }
  for (const [k, v] of Object.entries(r.diffs).sort((a, b) => a[0].localeCompare(b[0]))) console.log(`    ${k}: ${v}`);
  if (process.argv.includes('--samples')) for (const [k, v] of Object.entries(r.samples).sort()) console.log(`\n${k}\n  ${v.join('\n  ')}`);
}
