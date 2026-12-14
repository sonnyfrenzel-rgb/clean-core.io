/**
 * The one-time holdout run of the L6 process reading (decision sheet `docs/design/engine4-l6-decisions.md`, item (f)).
 *
 *   npx tsx scripts/engine4/l6-holdout.ts --learn      # the same printout on the learn halves (harness check)
 *   npx tsx scripts/engine4/l6-holdout.ts --holdout --owner-approved "<who, date>"   # the holdout halves, once
 *
 * The holdout run is gated (`holdoutGate`, QA 3.6.0 b8042fe13437): it refuses without `--owner-approved`, and it
 * refuses for good once `docs/prozess-benchmark/holdout-log.md` records the L6 run (it did on 24.11.2026: the waves 1–3
 * holdout is not run again). A run is recorded in that log by hand; the gate reads it before any case is opened.
 *
 * Scores every case exactly as `l6-bench.ts` does (same scorer, same today's skeleton, same L6 upload reading,
 * same agreement rule) and prints **aggregates only**: per wave and in total, the expected steps found, the
 * expected arrows found and the cases whose whole map agrees, for today's engine and for L6, plus per-case
 * counts (cases where L6 finds more / as many / fewer steps and arrows than today). No case id, no file, no
 * construct and no expected answer is printed or written, so the holdout teaches nothing about its contents.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { learnCases, loadCases, runL6Bench, summarise, type CaseScore } from './l6-bench';

const BENCH = join(__dirname, '..', '..', 'tests', 'prozess-benchmark');

function holdoutCases() {
  const split = JSON.parse(readFileSync(join(BENCH, 'split.json'), 'utf8')) as { holdout: string[]; w3_holdout: string[] };
  return loadCases([...split.holdout, ...split.w3_holdout]);
}

const LOG = join(__dirname, '..', '..', 'docs', 'prozess-benchmark', 'holdout-log.md');
/** The heading `holdout-log.md` records the L6 holdout run under. */
export const L6_RUN_RECORDED = /^##\s.*engine 4, L6 process reading/m;

/** Whether a `--holdout` run may start: null when it may, else why not. `log` is the text of `holdout-log.md`. */
export function holdoutGate(argv: readonly string[], log: string): string | null {
  if (L6_RUN_RECORDED.test(log)) return 'The L6 holdout already ran once (docs/prozess-benchmark/holdout-log.md). It is not run again.';
  const k = argv.indexOf('--owner-approved');
  if (k < 0 || !(argv[k + 1] ?? '').trim() || argv[k + 1].startsWith('--')) return 'The holdout runs once and only with the owner\'s approval: pass --owner-approved "<who, date>".';
  return null;
}

function main(): void {
  const mode = process.argv.includes('--holdout') ? 'holdout' : process.argv.includes('--learn') ? 'learn' : null;
  if (!mode) {
    console.error('Pass --learn or --holdout.');
    process.exit(2);
  }
  if (mode === 'holdout') {
    const refused = holdoutGate(process.argv, readFileSync(LOG, 'utf8'));
    if (refused) {
      console.error(refused);
      process.exit(2);
    }
  }

  const t0 = Date.now();
  const scores: CaseScore[] = runL6Bench(mode === 'holdout' ? holdoutCases() : learnCases());
  const waves = summarise(scores);
  const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(1)} %` : '-');

  console.log(`L6 benchmark, ${mode} halves (aggregates only)`);
  for (const key of ['W1', 'W2', 'W3', 'W1+W2', 'all']) {
    const w = waves.get(key);
    if (!w) continue;
    const inWave = scores.filter((c) => key === 'all' || (key === 'W1+W2' ? c.wave < 3 : `W${c.wave}` === key));
    const hit = (c: CaseScore, s: 'old' | 'now') => c.nodes.filter((n) => n[s] === 'hit').length;
    const cmp = (f: (c: CaseScore) => number) => ({ more: inWave.filter((c) => f(c) > 0).length, same: inWave.filter((c) => f(c) === 0).length, fewer: inWave.filter((c) => f(c) < 0).length });
    const steps = cmp((c) => hit(c, 'now') - hit(c, 'old'));
    const arrows = cmp((c) => c.edges.now.hit - c.edges.old.hit);
    console.log(`\n${key}: ${w.cases} cases, ${w.expected} expected steps (${w.comparableOld} comparable today, ${w.comparableNew} comparable L6)`);
    console.log(`  steps found   today ${w.hitOld}/${w.comparableOld} (${pct(w.hitOld, w.comparableOld)})   L6 ${w.hitNew}/${w.comparableNew} (${pct(w.hitNew, w.comparableNew)})   over all expected: today ${pct(w.hitOld, w.expected)}, L6 ${pct(w.hitNew, w.expected)}`);
    console.log(`  arrows found  today ${w.edgesOld}/${w.edgeCompOld} (${pct(w.edgesOld, w.edgeCompOld)})   L6 ${w.edgesNew}/${w.edgeCompNew} (${pct(w.edgesNew, w.edgeCompNew)})`);
    console.log(`  whole map agrees: today ${w.agreeOld} cases, L6 ${w.agreeNew} cases`);
    console.log(`  per case, L6 vs today: steps more/same/fewer ${steps.more}/${steps.same}/${steps.fewer}; arrows more/same/fewer ${arrows.more}/${arrows.same}/${arrows.fewer}`);
  }
  console.log(`\n${scores.length} cases in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}

if (require.main === module) main();
