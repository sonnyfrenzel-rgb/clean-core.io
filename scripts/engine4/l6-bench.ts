/**
 * The first L6 pass set (`lib/engine4/process.ts`) beside today's skeleton (`lib/abap/process-skeleton.ts`) on the
 * process benchmark's **learn halves** only.
 *
 *   npx tsx scripts/engine4/l6-bench.ts [--samples] [--json <out.json>]
 *   npx tsx scripts/engine4/l6-bench.ts --product [--only 0,2,5]   (the product map per contract set, PRODUCT_SETS)
 *   npx tsx scripts/engine4/l6-bench.ts --readability [--examples]   (what a business reader meets, `readabilityOf`)
 *
 * Reads `split.json`'s `learn` (waves 1 and 2) and `w3_learn` (wave 3) lists and nothing else of it; the holdout
 * halves are never opened. Each case is scored as `tests/prozess-benchmark/evaluate.ts` scores it — an expected node
 * is hit when an engine node of a bridged kind is anchored on its statement (`SKELETON_BRIDGES`), an expected edge
 * when an engine edge of a fitting kind joins the two engine nodes its ends resolved to — once with today's skeleton
 * per file and once with L6 read upload-wide (every node mapped back to its file and row). Per wave: nodes and edges
 * hit on each side, and every expected node whose outcome differs, in named categories (expected type, the statement
 * keyword, and why). Nothing here is wired into the product.
 */
import { readFileSync, readdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import { buildProcessSkeleton, type ProcessSkeleton } from '../../lib/abap/process-skeleton';
import { businessLevelOf } from '../../lib/bpmn/export';
import { buildExportModel, type ExportContainer } from '../../lib/bpmn/model';
import type { Engine4Contracts } from '../../lib/abap/engine4-process';
import { readStatements, type AbapStatement } from '../../lib/abap/statement-reader';
import { readObjects, type ObjectReading } from '../../lib/engine4/objects';
import { processUpload } from '../../lib/engine4/process';
import { SKELETON_BRIDGES } from '../../tests/helpers/korpus-comparison';

const BENCH = join(__dirname, '..', '..', 'tests', 'prozess-benchmark');

interface ENode { id: string; kind: string; anchor: { lineStart: number; lineEnd: number } | null }
interface EEdge { from: string; to: string; kind: string }
interface FileSide { file: string; nodes: ENode[]; statements: AbapStatement[] }
interface Side { files: Map<string, FileSide>; edges: EEdge[] }

interface Expected { skeleton: { nodes: Array<{ id: string; type?: string; anchor?: { file?: string; line?: number } }>; edges: Array<{ from: string; to: string; condition?: string }> } }

const EDGE_WORDS: Array<{ re: RegExp; kinds: string[] }> = [
  { re: /^(always|normal return|call returns.*|.*returns normally)$/i, kinds: ['sequence', 'default'] },
  { re: /^next iteration$/i, kinds: ['loop-back'] },
  { re: /^(next row|for each .*)$/i, kinds: ['sequence', 'conditional'] },
  { re: /^(no more rows|exhausted)$/i, kinds: ['sequence', 'default'] },
  { re: /^(sonst|other command|else)$/i, kinds: ['default', 'conditional'] },
];
const edgeKinds = (c?: string) => EDGE_WORDS.find((e) => e.re.test((c ?? '').trim()))?.kinds ?? ['conditional', 'default', 'boundary'];

export type Outcome = 'hit' | 'wrong-kind' | 'missed' | 'no-bridge' | 'no-anchor';

export interface CaseScore {
  id: string;
  wave: 1 | 2 | 3;
  nodes: Array<{ id: string; type: string; file: string; line: number | null; keyword: string; old: Outcome; now: Outcome; oldKinds: string[]; newKinds: string[] }>;
  edges: { old: { comparable: number; hit: number }; now: { comparable: number; hit: number } };
  edgeMisses: { old: string[]; now: string[] };
  engineNodes: { old: number; now: number };
}

export function score(e: Expected, sources: Array<{ name: string }>, side: Side): { nodes: Map<string, { outcome: Outcome; kinds: string[]; keyword: string; file: string; line: number | null; type: string }>; comparable: number; hit: number; misses: string[] } {
  const def = sources[0]?.name ?? '';
  const resolved = new Map<string, string>();
  const out = new Map<string, { outcome: Outcome; kinds: string[]; keyword: string; file: string; line: number | null; type: string }>();
  for (const n of e.skeleton.nodes) {
    const file = n.anchor?.file ?? def;
    const line = n.anchor?.line ?? null;
    const f = side.files.get(file);
    const rec = { outcome: 'no-anchor' as Outcome, kinds: [] as string[], keyword: '', file, line, type: n.type ?? '?' };
    out.set(n.id, rec);
    if (!f || line == null || !n.type) continue;
    const st = f.statements.find((s) => s.lineStart <= line && s.lineEnd >= line);
    rec.keyword = (st?.text ?? '').trim().split(/[\s.(:]+/)[0]?.toUpperCase() ?? '';
    const from = st?.lineStart ?? line;
    const to = st?.lineEnd ?? line;
    const at = f.nodes.filter((c) => c.anchor && c.anchor.lineStart >= from && c.anchor.lineStart <= to);
    rec.kinds = [...new Set(at.map((c) => c.kind))];
    const bridges = SKELETON_BRIDGES.filter((b) => b.type === n.type && b.construct.test(st?.text ?? ''));
    if (!bridges.length) { rec.outcome = 'no-bridge'; continue; }
    if (!at.length) { rec.outcome = 'missed'; continue; }
    const allowed = new Set<string>(bridges.flatMap((b) => b.kinds));
    const m = at.find((c) => allowed.has(c.kind));
    if (m) { rec.outcome = 'hit'; resolved.set(n.id, m.id); } else rec.outcome = 'wrong-kind';
  }
  let comparable = 0;
  let hit = 0;
  const misses: string[] = [];
  for (const ed of e.skeleton.edges) {
    const a = resolved.get(ed.from);
    const b = resolved.get(ed.to);
    if (!a || !b) continue;
    comparable += 1;
    if (side.edges.some((x) => x.from === a && x.to === b && edgeKinds(ed.condition).includes(x.kind))) { hit += 1; continue; }
    const cond = EDGE_WORDS.findIndex((w) => w.re.test((ed.condition ?? '').trim()));
    const label = cond < 0 ? 'condition' : (ed.condition ?? '').trim().toLowerCase();
    const between = side.edges.filter((x) => x.from === a && x.to === b);
    const why = between.length ? `kind ${[...new Set(between.map((x) => x.kind))].join('/')}` : side.edges.some((x) => x.from === a) ? 'goes elsewhere' : 'no edge out';
    misses.push(`${out.get(ed.from)?.type}->${out.get(ed.to)?.type} (${label}): ${why}`);
  }
  return { nodes: out, comparable, hit, misses };
}

/** L6 read upload-wide, its nodes put back into the files they stand in. */
export function l6Side(sources: Array<{ name: string; code: string }>): { side: Side; objects: ObjectReading[]; folded: Map<string, string[]> } {
  const { objects } = readObjects(sources.map((s) => ({ name: s.name, source: s.code })));
  const files = new Map<string, FileSide>(sources.map((s) => [s.name, { file: s.name, nodes: [], statements: readStatements(s.code) }]));
  const edges: EEdge[] = [];
  const folded = new Map<string, string[]>();
  const upload = processUpload(objects);
  edges.push(...upload.edges);
  for (const { object, skeleton: sk } of upload.skeletons) {
    const o = objects.find((x) => x.object === object)!;
    folded.set(o.object, sk.folded);
    for (const n of sk.nodes) {
      if (!n.anchor) continue;
      const a = o.origins[n.anchor.lineStart - 1];
      const b = o.origins[n.anchor.lineEnd - 1];
      const f = a ? files.get(a.file) : undefined;
      if (!f) continue;
      f.nodes.push({ id: n.id, kind: n.kind, anchor: { lineStart: a!.row, lineEnd: b && b.file === a!.file ? b.row : a!.row } });
    }
    edges.push(...sk.edges);
  }
  return { side: { files, edges }, objects, folded };
}

/**
 * One file's map, built on its own: its node ids (`nd-<statement>-<slot>`) repeat in every other file, so ids and
 * edges are qualified with the file — an expected edge can then only be hit by an edge of the file its ends resolved in
 * (QA 3.6.0, 2d5c8cf67e32).
 */
export function perFile(s: { name: string; code: string }, sk: Pick<ProcessSkeleton, 'nodes' | 'edges'>, files: Map<string, FileSide>, edges: EEdge[]): void {
  const q = (id: string) => `${s.name}#${id}`;
  files.set(s.name, { file: s.name, nodes: sk.nodes.map((n) => ({ id: q(n.id), kind: n.kind, anchor: n.anchor ? { lineStart: n.anchor.lineStart, lineEnd: n.anchor.lineEnd } : null })), statements: readStatements(s.code) });
  edges.push(...sk.edges.map((e) => ({ from: q(e.from), to: q(e.to), kind: e.kind })));
}

export function todaySide(sources: Array<{ name: string; code: string }>, engineVersion?: string): Side {
  const files = new Map<string, FileSide>();
  const edges: EEdge[] = [];
  for (const s of sources) {
    const sk = buildProcessSkeleton(s.code, engineVersion === undefined ? {} : { engineVersion });
    perFile(s, sk, files, edges);
  }
  return { files, edges };
}

export interface BenchCase { id: string; wave: 1 | 2 | 3; sources: Array<{ name: string; code: string }>; expected: Expected }

/** The learn halves of the benchmark, never the holdout. */
export function learnCases(): BenchCase[] {
  const split = JSON.parse(readFileSync(join(BENCH, 'split.json'), 'utf8')) as { learn: string[]; w3_learn: string[] };
  return loadCases([...split.learn, ...split.w3_learn]);
}

/** Reads the given benchmark cases (sources and case book) by id. */
export function loadCases(ids: string[]): BenchCase[] {
  return [...ids].sort().map((id) => {
    const dir = join(BENCH, 'cases', id);
    const sources = readdirSync(dir).filter((n) => n.endsWith('.abap')).sort().map((name) => ({ name, code: readFileSync(join(dir, name), 'utf8').replace(/\r\n/g, '\n') }));
    const n = Number(id.slice(3));
    return { id, wave: (n <= 100 ? 1 : n <= 200 ? 2 : 3) as 1 | 2 | 3, sources, expected: JSON.parse(readFileSync(join(dir, 'expected.json'), 'utf8')) as Expected };
  });
}

export function runL6Bench(cases: BenchCase[] = learnCases()): CaseScore[] {
  const out: CaseScore[] = [];
  for (const c of cases) {
    const old = todaySide(c.sources);
    const now = l6Side(c.sources).side;
    const a = score(c.expected, c.sources, old);
    const b = score(c.expected, c.sources, now);
    out.push({
      id: c.id,
      wave: c.wave,
      nodes: [...a.nodes].map(([nid, x]) => {
        const y = b.nodes.get(nid)!;
        return { id: nid, type: x.type, file: x.file, line: x.line, keyword: x.keyword, old: x.outcome, now: y.outcome, oldKinds: x.kinds, newKinds: y.kinds };
      }),
      edges: { old: { comparable: a.comparable, hit: a.hit }, now: { comparable: b.comparable, hit: b.hit } },
      edgeMisses: { old: a.misses, now: b.misses },
      engineNodes: { old: [...old.files.values()].reduce((s, f) => s + f.nodes.length, 0), now: [...now.files.values()].reduce((s, f) => s + f.nodes.length, 0) },
    });
  }
  return out;
}

export function summarise(scores: CaseScore[]) {
  const waves = new Map<string, { cases: number; expected: number; comparableOld: number; comparableNew: number; hitOld: number; hitNew: number; edgesOld: number; edgesNew: number; edgeCompOld: number; edgeCompNew: number; engineOld: number; engineNew: number; agreeOld: number; agreeNew: number; better: Record<string, number>; worse: Record<string, number>; samples: Record<string, string[]> }>();
  const compar = (o: Outcome) => o === 'hit' || o === 'missed' || o === 'wrong-kind';
  for (const c of scores) {
    for (const key of [`W${c.wave}`, ...(c.wave < 3 ? ['W1+W2'] : []), 'all']) {
      const w = waves.get(key) ?? { cases: 0, expected: 0, comparableOld: 0, comparableNew: 0, hitOld: 0, hitNew: 0, edgesOld: 0, edgesNew: 0, edgeCompOld: 0, edgeCompNew: 0, engineOld: 0, engineNew: 0, agreeOld: 0, agreeNew: 0, better: {}, worse: {}, samples: {} };
      waves.set(key, w);
      w.cases += 1;
      w.edgesOld += c.edges.old.hit;
      w.edgesNew += c.edges.now.hit;
      w.edgeCompOld += c.edges.old.comparable;
      w.edgeCompNew += c.edges.now.comparable;
      w.engineOld += c.engineNodes.old;
      w.engineNew += c.engineNodes.now;
      // The case's skeleton facet agrees (evaluate.ts / compareSkeleton): at least half the expected nodes comparable,
      // every comparable node hit, every comparable edge hit.
      const agrees = (side: 'old' | 'now') => {
        const comp = c.nodes.filter((n) => compar(n[side])).length;
        return comp > 0 && comp * 2 >= c.nodes.length && c.nodes.every((n) => !compar(n[side]) || n[side] === 'hit') && c.edges[side].hit === c.edges[side].comparable;
      };
      if (agrees('old')) w.agreeOld += 1;
      if (agrees('now')) w.agreeNew += 1;
      for (const n of c.nodes) {
        w.expected += 1;
        if (compar(n.old)) w.comparableOld += 1;
        if (compar(n.now)) w.comparableNew += 1;
        if (n.old === 'hit') w.hitOld += 1;
        if (n.now === 'hit') w.hitNew += 1;
        if (n.old === n.now || (n.old !== 'hit' && n.now !== 'hit')) continue;
        const better = n.now === 'hit';
        const why = better ? `${n.old}${n.oldKinds.length ? ` (today ${n.oldKinds.join('/')})` : ''}` : `${n.now}${n.newKinds.length ? ` (L6 ${n.newKinds.join('/')})` : ''}`;
        const cat = `${n.type}@${n.keyword}: ${why}`;
        const bag = better ? w.better : w.worse;
        bag[cat] = (bag[cat] ?? 0) + 1;
        const l = (w.samples[`${better ? '+' : '-'} ${cat}`] ??= []);
        if (l.length < 4) l.push(`${c.id} ${n.file}:${n.line}`);
      }
    }
  }
  return waves;
}

/**
 * The product map (engine 3.6.0: L6 in today's planes through `engine4-process.ts`) per file, held to the given
 * contracts (`Engine4Contracts`, B1–B6 of `docs/design/engine4-go-live.md`); built as the product builds it.
 */
export function productSide(sources: Array<{ name: string; code: string }>, contracts: Partial<Engine4Contracts>): Side {
  const files = new Map<string, FileSide>();
  const edges: EEdge[] = [];
  for (const s of sources) {
    const sk = buildProcessSkeleton(s.code, { engineVersion: '3.6.0', engine4Contracts: contracts });
    perFile(s, sk, files, edges);
  }
  return { files, edges };
}

const NONE: Engine4Contracts = { entries: false, technicalFold: false, catchOnStep: false, checkFlow: false, lanes: false, readable: false, flagDecisions: false };

/** The contract sets of the go-live table: the adapter alone, each contract alone, and all of them. */
export const PRODUCT_SETS: Array<{ name: string; contracts: Engine4Contracts }> = [
  { name: 'adapter only', contracts: NONE },
  { name: '+ B3 (CATCH on its step)', contracts: { ...NONE, catchOnStep: true } },
  { name: '+ B4 (CHECK as conditional flow)', contracts: { ...NONE, checkFlow: true } },
  { name: '+ B1/B5 (entries, order)', contracts: { ...NONE, entries: true } },
  { name: '+ B2 (technical fold)', contracts: { ...NONE, technicalFold: true } },
  { name: '+ B3 + B4', contracts: { ...NONE, catchOnStep: true, checkFlow: true } },
  { name: '+ B3 + B4 + B6', contracts: { ...NONE, catchOnStep: true, checkFlow: true, lanes: true } },
  { name: '+ B1/B5 + B3 + B4 + B6 (no fold)', contracts: { ...NONE, entries: true, catchOnStep: true, checkFlow: true, lanes: true } },
  { name: 'full set B1-B6', contracts: { ...NONE, entries: true, technicalFold: true, catchOnStep: true, checkFlow: true, lanes: true } },
  { name: "+ B7 (today's shape)", contracts: { ...NONE, readable: true } },
  { name: 'full set B1-B7 (no B8)', contracts: { entries: true, technicalFold: true, catchOnStep: true, checkFlow: true, lanes: true, readable: true, flagDecisions: false } },
  { name: 'full set B1-B8 (ENGINE4_CONTRACTS)', contracts: { entries: true, technicalFold: true, catchOnStep: true, checkFlow: true, lanes: true, readable: true, flagDecisions: true } },
  // Each contract taken out of the full set: what the owner's decision on it costs or buys (13.12.2026).
  ...([['B1/B5', 'entries'], ['B2', 'technicalFold'], ['B3', 'catchOnStep'], ['B4', 'checkFlow'], ['B6', 'lanes'], ['B7', 'readable']] as const).map(([b, k]) => ({
    name: `full set without ${b}`,
    contracts: { entries: true, technicalFold: true, catchOnStep: true, checkFlow: true, lanes: true, readable: true, flagDecisions: true, [k]: false } as Engine4Contracts,
  })),
];

/** Today's engine in the product comparison: the last engine before the switch. 3.5.1 is kept for the 26.11 numbers. */
export const TODAY_ENGINE = '3.5.9';

/** Steps found, arrows found and whole maps that agree, per side and per wave, as the go-live table counts them. */
function productTable(cases: BenchCase[]): void {
  const sides: Array<{ name: string; build: (c: BenchCase) => Side }> = [
    { name: `today's engine (${TODAY_ENGINE})`, build: (c) => todaySide(c.sources, TODAY_ENGINE) },
    { name: "today's engine (3.5.1)", build: (c) => todaySide(c.sources, '3.5.1') },
    { name: 'raw L6', build: (c) => l6Side(c.sources).side },
    ...PRODUCT_SETS.map((s) => ({ name: `product map, ${s.name}`, build: (c: BenchCase) => productSide(c.sources, s.contracts) })),
  ];
  const only = process.argv.indexOf('--only');
  const pick = only > 0 ? new Set(process.argv[only + 1].split(',').map(Number)) : null;
  const waves: Array<{ name: string; of: (c: BenchCase) => boolean }> = [
    { name: 'W1', of: (c) => c.wave === 1 }, { name: 'W2', of: (c) => c.wave === 2 }, { name: 'W3', of: (c) => c.wave === 3 }, { name: 'all', of: () => true },
  ];
  console.log('| Side | Wave | Steps found | Arrows found | Whole maps agree |\n|---|---|---|---|---|');
  sides.forEach((side, k) => {
    if (pick && !pick.has(k)) return;
    const scored = cases.map((c) => ({ c, r: score(c.expected, c.sources, side.build(c)) }));
    for (const wave of waves) {
      let hit = 0; let comp = 0; let eHit = 0; let eComp = 0; let agree = 0;
      for (const { r } of scored.filter((x) => wave.of(x.c))) {
        const outs = [...r.nodes.values()].map((x) => x.outcome);
        const compar = (o: Outcome) => o === 'hit' || o === 'missed' || o === 'wrong-kind';
        const cc = outs.filter(compar).length;
        comp += cc;
        hit += outs.filter((o) => o === 'hit').length;
        eHit += r.hit;
        eComp += r.comparable;
        if (cc > 0 && cc * 2 >= outs.length && outs.every((o) => !compar(o) || o === 'hit') && r.hit === r.comparable) agree += 1;
      }
      const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(1)} %` : '—');
      console.log(`| ${side.name} | ${wave.name} | ${pct(hit, comp)} (${hit} / ${comp}) | ${pct(eHit, eComp)} (${eHit} / ${eComp}) | ${agree} |`);
    }
  });
}

/* ------------------------------------------------------------------ *
 *  Readability (owner 26.11.2026: "Lesbarkeit ist ein wichtiger Usability-Faktor")
 * ------------------------------------------------------------------ */

/**
 * What a business reader meets on the map, beside the case-book score. Gateways and technical gateways are counted
 * on the skeleton, as the contract "27 of 68 → 7 of 48" of `tests/abap-process-skeleton.spec.ts` counts them;
 * everything else on the Business view's BPMN model (`buildExportModel` with the plain names of `businessLevelOf`),
 * which is what the Business view draws. Lower is better for every count but `activities` and `levels` (context).
 */
export interface Readability {
  /** Gateways of the skeleton. */
  gateways: number;
  /** Of those, purely technical: every worded arm tests `sy-subrc`, `sy-tabix`, `IS ASSIGNED`/`BOUND` or `lines( )`. */
  technical: number;
  /** Decisions with two arms that read the same (both unlabelled, or the same words). */
  sameArms: number;
  /** Steps named by a message code (`E001`), an object name (`M_BANF_EKG`), a literal, or a bare keyword (`Write`). */
  codeSteps: number;
  /** Levels (sub-processes) with nothing between their start and their end. */
  emptyLevels: number;
  /** The deepest nesting of levels; the top level is 1. */
  depth: number;
  /** Two-way decisions not asked as a question with Yes/No: "… or else?", an "Else" arm. */
  elseNames: number;
  /** A run switch drawn as an extra arm past its step (`guard-skip`). */
  switchArms: number;
  /** Arrows from a step back onto itself (a loop drawn as "Next row" over its own shape). */
  selfLoops: number;
  activities: number;
  levels: number;
}

const TECHNICAL = /\bSY-SUBRC\b|\bSY-TABIX\b|\bIS\s+(?:NOT\s+)?ASSIGNED\b|\bIS\s+(?:NOT\s+)?BOUND\b|\bLINES\s*\(/i;
const ACTIVITY_TAG = /^(task|serviceTask|userTask|sendTask|receiveTask|scriptTask|manualTask|businessRuleTask|subProcess|callActivity)$/;
const CODE_NAME = [
  /^[A-Z]{1,2}\d{3}$/i, // a message code
  /^[A-Z][A-Z0-9]*(?:[_/][A-Z0-9]+)+$/, // an object name: M_BANF_EKG, V_VBAK_VKO
  /^'.*'$/, // a literal
  /^(?:write|format|uline|skip|message|new-line|new-page)$/i, // a bare keyword
];

export function readabilityOf(skeleton: ProcessSkeleton, source: string, engineVersion: string): Readability {
  const r: Readability = { gateways: 0, technical: 0, sameArms: 0, codeSteps: 0, emptyLevels: 0, depth: 0, elseNames: 0, switchArms: 0, selfLoops: 0, activities: 0, levels: 0 };
  for (const n of skeleton.nodes) {
    if (n.kind !== 'gateway') continue;
    r.gateways += 1;
    const conditions = skeleton.edges.filter((e) => e.from === n.id).map((e) => e.condition).filter((c) => c.trim());
    if (conditions.length && conditions.every((c) => TECHNICAL.test(c))) r.technical += 1;
  }
  r.switchArms = skeleton.edges.filter((e) => (e.reason as string | undefined) === 'guard-skip').length;
  const model = buildExportModel(skeleton, businessLevelOf(skeleton, source, engineVersion));
  r.levels = model.containers.length;
  const depthOf = (c: ExportContainer): number => 1 + Math.max(0, ...c.nodes.filter((n) => n.inner).map((n) => depthOf(n.inner!)));
  r.depth = model.containers.length ? depthOf(model.root) : 0;
  for (const c of model.containers) {
    r.selfLoops += c.flows.filter((f) => f.sourceId === f.targetId).length;
    if (c !== model.root && !c.nodes.some((n) => n.tag !== 'startEvent' && n.tag !== 'endEvent')) r.emptyLevels += 1;
    for (const n of c.nodes) {
      if (ACTIVITY_TAG.test(n.tag)) {
        r.activities += 1;
        if (CODE_NAME.some((re) => re.test(n.name.trim()))) r.codeSteps += 1;
      }
      if (n.tag !== 'exclusiveGateway') continue;
      const arms = c.flows.filter((f) => f.sourceId === n.id).map((f) => (f.label ?? f.condition ?? '').trim());
      if (arms.length >= 2 && new Set(arms).size < arms.length) r.sameArms += 1;
      if (arms.length === 2 && (/\bor else\?$/i.test(n.name.trim()) || arms.some((a) => /^else$/i.test(a)))) r.elseNames += 1;
    }
  }
  return r;
}

const READ_SIDES: Array<{ name: string; engine: string; contracts?: Partial<Engine4Contracts> }> = [
  { name: 'today (3.5.9)', engine: '3.5.9' },
  { name: 'engine 4, B1-B6', engine: '3.6.0', contracts: { readable: false, flagDecisions: false } },
  { name: 'engine 4, B1-B7', engine: '3.6.0', contracts: { flagDecisions: false } },
  { name: 'engine 4, B1-B8', engine: '3.6.0' },
];
const READ_KEYS: Array<keyof Readability> = ['gateways', 'technical', 'sameArms', 'codeSteps', 'emptyLevels', 'depth', 'elseNames', 'switchArms', 'selfLoops', 'activities', 'levels'];
/** The measures where more is harder to read. */
const WORSE_KEYS = ['technical', 'sameArms', 'codeSteps', 'emptyLevels', 'depth', 'elseNames', 'switchArms', 'selfLoops'] as const;
const addUp = (a: Readability, b: Readability): Readability => Object.fromEntries(READ_KEYS.map((k) => [k, k === 'depth' ? Math.max(a[k], b[k]) : a[k] + b[k]])) as unknown as Readability;
const zero = (): Readability => Object.fromEntries(READ_KEYS.map((k) => [k, 0])) as unknown as Readability;

function readabilityTable(rows: Array<{ name: string; sides: Readability[] }>): void {
  console.log(`| Map | Side | ${READ_KEYS.join(' | ')} |\n|---|---|${READ_KEYS.map(() => '---').join('|')}|`);
  for (const row of rows) row.sides.forEach((r, i) => console.log(`| ${i ? '' : row.name} | ${READ_SIDES[i].name} | ${READ_KEYS.map((k) => r[k]).join(' | ')} |`));
}

if (require.main === module && process.argv.includes('--readability')) {
  const t0 = Date.now();
  const build = (code: string, side: typeof READ_SIDES[number]) => readabilityOf(
    buildProcessSkeleton(code, { engineVersion: side.engine, ...(side.contracts ? { engine4Contracts: side.contracts } : {}) }), code, side.engine);
  if (process.argv.includes('--examples')) {
    const dir = join(__dirname, '..', '..', 'public', 'starter-examples');
    const rows = readdirSync(dir).filter((f) => /\.(abap|txt)$/.test(f)).sort().map((f) => {
      const code = readFileSync(join(dir, f), 'utf8').replace(/\r\n/g, '\n');
      return { name: f.replace(/\.(abap|txt)$/, ''), sides: READ_SIDES.map((side) => build(code, side)) };
    });
    readabilityTable(rows);
  }
  const cases = learnCases();
  const sums = READ_SIDES.map(() => zero());
  const worse = READ_SIDES.map(() => 0);
  const worseBy: Record<string, number>[] = READ_SIDES.map(() => ({}));
  const more = READ_SIDES.map(() => ({ steps: 0, levels: 0 }));
  for (const c of cases) {
    for (const s of c.sources) {
      const per = READ_SIDES.map((side) => build(s.code, side));
      per.forEach((r, i) => { sums[i] = addUp(sums[i], r); });
      per.forEach((r, i) => {
        const by = WORSE_KEYS.filter((k) => r[k] > per[0][k]);
        if (i && by.length) worse[i] += 1;
        for (const k of by) worseBy[i][k] = (worseBy[i][k] ?? 0) + 1;
        if (i && r.activities > per[0].activities) more[i].steps += 1;
        if (i && r.levels > per[0].levels) more[i].levels += 1;
      });
    }
  }
  console.log(`\nLearn halves, waves 1-3 (${cases.length} cases, ${cases.reduce((n, c) => n + c.sources.length, 0)} sources), summed (depth: the deepest):`);
  readabilityTable([{ name: 'learn halves', sides: sums }]);
  console.log(`\nSources reading worse than today on any of ${WORSE_KEYS.join('/')}:`);
  READ_SIDES.forEach((s, i) => { if (i) console.log(`  ${s.name}: ${worse[i]} (${Object.entries(worseBy[i]).map(([k, v]) => `${k} ${v}`).join(', ')})`); });
  console.log('Sources with more steps / more levels than today (context: a step engine 4 finds may be a real one):');
  READ_SIDES.forEach((s, i) => { if (i) console.log(`  ${s.name}: ${more[i].steps} / ${more[i].levels}`); });
  console.log(`\n${((Date.now() - t0) / 1000).toFixed(1)} s`);
} else if (require.main === module && process.argv.includes('--product')) {
  const t0 = Date.now();
  const cases = learnCases();
  productTable(cases);
  console.log(`\n${cases.length} cases in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
} else if (require.main === module) {
  const t0 = Date.now();
  const scores = runL6Bench();
  const waves = summarise(scores);
  const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(1)} %` : '—');
  for (const [k, w] of waves) {
    console.log(`\n${k}: ${w.cases} cases, ${w.expected} expected nodes`);
    console.log(`  nodes hit: today ${w.hitOld}/${w.comparableOld} (${pct(w.hitOld, w.comparableOld)})  L6 ${w.hitNew}/${w.comparableNew} (${pct(w.hitNew, w.comparableNew)})`);
    console.log(`  edges hit: today ${w.edgesOld}/${w.edgeCompOld} (${pct(w.edgesOld, w.edgeCompOld)})  L6 ${w.edgesNew}/${w.edgeCompNew} (${pct(w.edgesNew, w.edgeCompNew)})`);
    console.log(`  skeleton facet agrees: today ${w.agreeOld} cases, L6 ${w.agreeNew}; engine nodes today ${w.engineOld}, L6 ${w.engineNew}`);
    const top = (bag: Record<string, number>) => Object.entries(bag).sort((a, b) => b[1] - a[1]).slice(0, 25).map(([c, n]) => `    ${n}  ${c}`).join('\n');
    console.log(`  better (${Object.values(w.better).reduce((a, b) => a + b, 0)}):\n${top(w.better)}`);
    console.log(`  worse (${Object.values(w.worse).reduce((a, b) => a + b, 0)}):\n${top(w.worse)}`);
    if (process.argv.includes('--samples') && k === 'all') for (const [c, s] of Object.entries(w.samples)) console.log(`  ${c}: ${s.join(', ')}`);
  }
  const bag = (side: 'old' | 'now') => {
    const m: Record<string, number> = {};
    for (const c of scores) for (const x of c.edgeMisses[side]) m[x] = (m[x] ?? 0) + 1;
    return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 20).map(([k, v]) => `    ${v}  ${k}`).join('\n');
  };
  console.log(`\nedges missed, today:\n${bag('old')}\nedges missed, L6:\n${bag('now')}`);
  const j = process.argv.indexOf('--json');
  if (j > 0) writeFileSync(process.argv[j + 1], JSON.stringify(scores, null, 1));
  console.log(`\n${scores.length} cases in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}
