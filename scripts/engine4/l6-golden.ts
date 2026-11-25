/**
 * The golden half of the switch rule for L6 (docs/design/engine4.md, "L6 (c)"): L6, put in today's shape
 * (`l6-to-skeleton.ts`), against
 *
 *   1. **today's frozen skeleton digests** (`tests/fixtures/skeleton-v3.2.0-frozen.json`, the `@v3.2.0` line): first the
 *      base — today's build must still match the fixture, so the comparison is against the frozen skeleton — then the
 *      L6 digest (expected to differ), then every node difference (row and kind) in categories. For a learn file the
 *      case book judges the difference: a node only L6 draws where the case book expects one of a bridged kind is an
 *      **improvement**, a node only today draws there with no bridged L6 node beside it a **regression**, anything
 *      else at an expected row **representation**; a row the case book draws nothing on is **extra**. A starter,
 *      probe or concatenated case has no case book here and stays **unjudged** (counted).
 *   2. **the rendered BPMN**: both through `buildBpmnExport` (`lib/bpmn/export.ts`), read back by `bpmn-moddle`
 *      (warnings must be 0) and linted with the product's bpmnlint rule set (`lib/process-hints.ts`), each rule
 *      counted on both sides.
 *   3. **the business statements** (`lib/abap/business-statement.ts`): the sentences of the source attached to each
 *      side's nodes (`attachTo`); coverage of steps and decisions, and the same sentence where both draw the same node.
 *
 *   npx tsx scripts/engine4/l6-golden.ts [--limit n] [--samples] [--json out.json]
 *
 * Learn halves and the in-repository frozen corpus only; never the holdout. Inert.
 */
import { createHash } from 'crypto';
import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { buildProcessSkeleton, type ProcessSkeleton } from '../../lib/abap/process-skeleton';
import { readStatements } from '../../lib/abap/statement-reader';
import { buildBpmnExport } from '../../lib/bpmn/export';
import { attachTo, buildBusinessStatements } from '../../lib/abap/business-statement';
import { bpmnlintHints } from '../../lib/process-hints';
// Aliased: engine 4's reader takes no engine version, and `readSource` is the name of a versioned reader
// (`lib/first-look.ts`) the engine version guard checks.
import { readSource as readEngine4Source } from '../../lib/engine4/index';
import { processSkeleton } from '../../lib/engine4/process';
import { processFacets } from '../../lib/engine4/process-facets';
import { SKELETON_BRIDGES } from '../../tests/helpers/korpus-comparison';
import { skeletonCorpus } from '../engine/skeleton-neutrality';
import { learnCases } from './l6-bench';
import { toProcessSkeleton } from './l6-to-skeleton';

const FIXTURE = join(__dirname, '..', '..', 'tests', 'fixtures', 'skeleton-v3.2.0-frozen.json');
const ENGINE = 'v3.2.0';

export function l6AsSkeleton(source: string): ProcessSkeleton {
  const r = readEngine4Source(source);
  const sk = processSkeleton(r.statements, r.tree);
  return toProcessSkeleton(r.statements, r.tree, sk, processFacets(r.statements, r.tree, sk));
}

const STEP = new Set(['task', 'service-task', 'send-task', 'user-task', 'business-rule-task', 'sub-process', 'call-activity', 'transaction', 'call-opaque', 'read', 'write', 'output', 'gateway', 'loop']);

export type Verdict = 'improvement' | 'regression' | 'representation' | 'extra' | 'unjudged';

export interface GoldenResult {
  sources: number;
  base: { matches: number; differs: number };
  l6Digest: { matches: number; differs: number };
  verdicts: Record<Verdict, number>;
  categories: Record<string, number>;
  samples: Record<string, string[]>;
  bpmn: { throwsToday: number; throwsL6: number; moddleWarningsToday: number; moddleWarningsL6: number; lintToday: Record<string, number>; lintL6: Record<string, number>; sourcesWithNewLint: number };
  statements: { stepsToday: number; withToday: number; stepsL6: number; withL6: number; sameNode: number; sameSentence: number };
}

interface Moddle { fromXML(xml: string): Promise<{ rootElement: unknown; warnings: Array<{ message: string }> }> }

async function moddle(): Promise<Moddle> {
  const loaded = (await import('bpmn-moddle')) as unknown as { BpmnModdle: new () => Moddle };
  return new loaded.BpmnModdle();
}

export async function runGolden(options: { limit?: number } = {}): Promise<GoldenResult> {
  const frozen = (JSON.parse(readFileSync(FIXTURE, 'utf8')) as { digests: Record<string, string> }).digests;
  const corpus = skeletonCorpus().filter((s) => frozen[`${s.key}@${ENGINE}`]).slice(0, options.limit ?? Infinity);
  const expectedOf = new Map<string, Array<{ type: string; line: number }>>();
  for (const c of learnCases()) {
    for (const n of c.expected.skeleton.nodes) {
      const file = n.anchor?.file ?? c.sources[0]?.name;
      if (!file || n.anchor?.line == null || !n.type) continue;
      const k = `file:${c.id}/${file}`;
      (expectedOf.get(k) ?? expectedOf.set(k, []).get(k)!).push({ type: n.type, line: n.anchor.line });
    }
  }
  const r: GoldenResult = {
    sources: corpus.length, base: { matches: 0, differs: 0 }, l6Digest: { matches: 0, differs: 0 },
    verdicts: { improvement: 0, regression: 0, representation: 0, extra: 0, unjudged: 0 }, categories: {}, samples: {},
    bpmn: { throwsToday: 0, throwsL6: 0, moddleWarningsToday: 0, moddleWarningsL6: 0, lintToday: {}, lintL6: {}, sourcesWithNewLint: 0 },
    statements: { stepsToday: 0, withToday: 0, stepsL6: 0, withL6: 0, sameNode: 0, sameSentence: 0 },
  };
  const add = (cat: string, sample: string) => {
    r.categories[cat] = (r.categories[cat] ?? 0) + 1;
    const l = (r.samples[cat] ??= []);
    if (l.length < 5) l.push(sample);
  };
  const parser = await moddle();
  for (const s of corpus) {
    const today = buildProcessSkeleton(s.source, { engineVersion: ENGINE });
    const digest = createHash('sha256').update(JSON.stringify(today)).digest('hex');
    if (digest === frozen[`${s.key}@${ENGINE}`]) r.base.matches += 1; else r.base.differs += 1;
    const l6 = l6AsSkeleton(s.source);
    if (createHash('sha256').update(JSON.stringify(l6)).digest('hex') === frozen[`${s.key}@${ENGINE}`]) r.l6Digest.matches += 1; else r.l6Digest.differs += 1;

    // 1. Node differences, judged by the case book where there is one.
    const statements = readStatements(s.source);
    const keyword = (row: number) => (statements.find((x) => x.lineStart <= row && x.lineEnd >= row)?.text ?? '').trim().split(/[\s.(:]+/)[0]?.toUpperCase() ?? '';
    const textAt = (row: number) => statements.find((x) => x.lineStart <= row && x.lineEnd >= row);
    const bag = (sk: ProcessSkeleton) => {
      const m = new Map<string, number>();
      for (const n of sk.nodes) if (n.anchor) m.set(`${n.anchor.lineStart}|${n.kind}`, (m.get(`${n.anchor.lineStart}|${n.kind}`) ?? 0) + 1);
      return m;
    };
    const a = bag(today);
    const b = bag(l6);
    const expected = expectedOf.get(s.key);
    const kindsAt = (sk: ProcessSkeleton, row: number) => {
      const st = textAt(row);
      return new Set(sk.nodes.filter((n) => n.anchor && n.anchor.lineStart >= (st?.lineStart ?? row) && n.anchor.lineStart <= (st?.lineEnd ?? row)).map((n) => n.kind));
    };
    const judge = (side: 'today' | 'l6', row: number, kind: string): Verdict => {
      if (!expected) return 'unjudged';
      const st = textAt(row);
      const exp = expected.filter((e) => e.line >= (st?.lineStart ?? row) && e.line <= (st?.lineEnd ?? row));
      if (!exp.length) return 'extra';
      const allowed = new Set(exp.flatMap((e) => SKELETON_BRIDGES.filter((br) => br.type === e.type && br.construct.test(st?.text ?? '')).flatMap((br) => br.kinds as string[])));
      if (!allowed.has(kind)) return 'representation';
      const other = kindsAt(side === 'today' ? l6 : today, row);
      const otherHas = [...other].some((k) => allowed.has(k));
      if (side === 'l6') return otherHas ? 'representation' : 'improvement';
      return otherHas ? 'representation' : 'regression';
    };
    for (const [k, n] of a) {
      const d = n - (b.get(k) ?? 0);
      if (d <= 0) continue;
      const [row, kind] = k.split('|');
      for (let i = 0; i < d; i++) {
        const v = judge('today', Number(row), kind);
        r.verdicts[v] += 1;
        add(`${v}: today-only ${kind}@${keyword(Number(row))}`, `${s.key}:${row}`);
      }
    }
    for (const [k, n] of b) {
      const d = n - (a.get(k) ?? 0);
      if (d <= 0) continue;
      const [row, kind] = k.split('|');
      for (let i = 0; i < d; i++) {
        const v = judge('l6', Number(row), kind);
        r.verdicts[v] += 1;
        add(`${v}: L6-only ${kind}@${keyword(Number(row))}`, `${s.key}:${row}`);
      }
    }

    // 2. BPMN: render, read back, lint.
    const rendered: Array<Record<string, number> | null> = [];
    for (const [side, sk] of [['today', today], ['l6', l6]] as const) {
      let lint: Record<string, number> | null = null;
      try {
        const xml = buildBpmnExport(sk, { processName: s.key, sourceFileName: 'source.abap', exporterVersion: ENGINE }).xml;
        const parsed = await parser.fromXML(xml);
        if (side === 'today') r.bpmn.moddleWarningsToday += parsed.warnings.length; else r.bpmn.moddleWarningsL6 += parsed.warnings.length;
        if (side === 'l6') for (const w of parsed.warnings) add('bpmn: moddle warning', `${s.key}: ${w.message.slice(0, 120)}`);
        lint = {};
        for (const h of await bpmnlintHints(parsed.rootElement)) lint[h.ruleId] = (lint[h.ruleId] ?? 0) + 1;
        const into = side === 'today' ? r.bpmn.lintToday : r.bpmn.lintL6;
        for (const [rule, c] of Object.entries(lint)) into[rule] = (into[rule] ?? 0) + c;
      } catch (e) {
        if (side === 'today') r.bpmn.throwsToday += 1; else { r.bpmn.throwsL6 += 1; add('bpmn: L6 export throws', `${s.key}: ${(e as Error).message.slice(0, 160)}`); }
      }
      rendered.push(lint);
    }
    if (rendered[0] && rendered[1] && Object.entries(rendered[1]).some(([rule, c]) => c > (rendered[0]![rule] ?? 0))) {
      r.bpmn.sourcesWithNewLint += 1;
      for (const [rule, c] of Object.entries(rendered[1])) if (c > (rendered[0]![rule] ?? 0)) add(`bpmn: L6 adds ${rule}`, `${s.key}: ${c - (rendered[0]![rule] ?? 0)}`);
    }

    // 3. Business statements on each side's steps and decisions.
    const sentences = buildBusinessStatements(s.source);
    const steps = (sk: ProcessSkeleton) => sk.nodes.filter((n) => STEP.has(n.kind) && n.anchor);
    const onToday = attachTo(steps(today), sentences);
    const onL6 = attachTo(steps(l6), sentences);
    r.statements.stepsToday += steps(today).length;
    r.statements.withToday += onToday.size;
    r.statements.stepsL6 += steps(l6).length;
    r.statements.withL6 += onL6.size;
    const l6At = new Map(steps(l6).map((n) => [`${n.anchor!.lineStart}|${n.kind}`, n.id]));
    for (const n of steps(today)) {
      const other = l6At.get(`${n.anchor!.lineStart}|${n.kind}`);
      if (!other) continue;
      r.statements.sameNode += 1;
      if (onToday.get(n.id)?.id === onL6.get(other)?.id) r.statements.sameSentence += 1;
      else add('statements: same node, other sentence', `${s.key}:${n.anchor!.lineStart} ${n.kind}`);
    }
  }
  return r;
}

if (require.main === module) {
  const at = process.argv.indexOf('--limit');
  runGolden({ limit: at > 0 ? Number(process.argv[at + 1]) : undefined }).then((r) => {
    console.log(`sources ${r.sources} (frozen @${ENGINE})`);
    console.log(`base: today's build matches the frozen digest ${r.base.matches}, differs ${r.base.differs}`);
    console.log(`L6 digest matches ${r.l6Digest.matches}, differs ${r.l6Digest.differs}`);
    console.log(`node differences: ${Object.entries(r.verdicts).map(([k, v]) => `${k} ${v}`).join(', ')}`);
    for (const [k, v] of Object.entries(r.categories).sort((x, y) => y[1] - x[1]).slice(0, 60)) console.log(`  ${v}  ${k}`);
    console.log(`bpmn: throws today ${r.bpmn.throwsToday}, L6 ${r.bpmn.throwsL6}; moddle warnings today ${r.bpmn.moddleWarningsToday}, L6 ${r.bpmn.moddleWarningsL6}; sources where L6 adds a lint report ${r.bpmn.sourcesWithNewLint}`);
    const rules = [...new Set([...Object.keys(r.bpmn.lintToday), ...Object.keys(r.bpmn.lintL6)])].sort();
    for (const rule of rules) console.log(`  ${rule}: today ${r.bpmn.lintToday[rule] ?? 0}, L6 ${r.bpmn.lintL6[rule] ?? 0}`);
    const st = r.statements;
    console.log(`statements: steps with a sentence today ${st.withToday}/${st.stepsToday}, L6 ${st.withL6}/${st.stepsL6}; same node ${st.sameNode}, same sentence ${st.sameSentence}`);
    if (process.argv.includes('--samples')) for (const [k, v] of Object.entries(r.samples).sort()) console.log(`\n${k}\n  ${v.join('\n  ')}`);
    const j = process.argv.indexOf('--json');
    if (j > 0) writeFileSync(process.argv[j + 1], JSON.stringify(r, null, 1));
  });
}
