/**
 * Shadow of the first L6 pass set (`lib/engine4/process.ts`, read upload-wide) against today's skeleton
 * (`lib/abap/process-skeleton.ts`, per file) on a corpus without expected answers: the learn corpus, the public
 * sample, the owner copy.
 *
 *   npx tsx scripts/engine4/shadow-process.ts [--corpus <MANIFEST.json> --group <g>] [--samples]
 *
 * What it can say without a case book: both run on every file (throws), how long they take, the nodes each draws by
 * kind, the routines each folds as technical helpers, and the **helper seam** — a routine today folds whose
 * effect summary holds an effect, which L6 draws (review B2). Never reads the holdout.
 */
import { buildProcessSkeleton } from '../../lib/abap/process-skeleton';
import { readObjects } from '../../lib/engine4/objects';
import { processUpload } from '../../lib/engine4/process';
import { corpusFromArgs, type CorpusFile } from './shadow';

export interface ProcessShadow {
  files: number;
  uploads: number;
  throwsOld: number;
  throwsNew: number;
  msOld: number;
  msNew: number;
  slowestNew: { ms: number; name: string };
  kindsOld: Record<string, number>;
  kindsNew: Record<string, number>;
  regionsOld: number;
  regionsNew: number;
  helpersOld: number;
  helpersNew: number;
  /** Call sites collapsed into their routine's one step (pass 7), today / L6. */
  collapsedOld: number;
  collapsedNew: number;
  /** Routines today folds that L6 draws, by why L6 draws them. */
  seam: Record<string, number>;
  samples: Record<string, string[]>;
}

export function runProcessShadow(corpus: CorpusFile[]): ProcessShadow {
  const r: ProcessShadow = {
    files: corpus.length, uploads: 0, throwsOld: 0, throwsNew: 0, msOld: 0, msNew: 0, slowestNew: { ms: 0, name: '' },
    kindsOld: {}, kindsNew: {}, regionsOld: 0, regionsNew: 0, helpersOld: 0, helpersNew: 0, collapsedOld: 0, collapsedNew: 0, seam: {}, samples: {},
  };
  const add = (cat: string, s: string) => {
    r.seam[cat] = (r.seam[cat] ?? 0) + 1;
    const l = (r.samples[cat] ??= []);
    if (l.length < 6) l.push(s);
  };
  const groups = new Map<string, CorpusFile[]>();
  for (const f of corpus) groups.set(f.group, [...(groups.get(f.group) ?? []), f]);
  for (const files of groups.values()) {
    r.uploads += 1;
    const foldedToday = new Set<string>();
    const ruleToday = new Set<string>();
    for (const f of files) {
      const t0 = performance.now();
      try {
        const sk = buildProcessSkeleton(f.source, { engineVersion: '3.5.8' }); // today's builder, the last before engine 4
        for (const n of sk.nodes) r.kindsOld[n.kind] = (r.kindsOld[n.kind] ?? 0) + 1;
        r.collapsedOld += sk.nodes.filter((n) => n.collapsed).length;
        for (const n of sk.nodes) if (n.kind === 'business-rule-task') ruleToday.add(n.label.toUpperCase());
        r.regionsOld += sk.regions.length;
        r.helpersOld += sk.notDrawn.technicalHelpers.length;
        for (const h of sk.notDrawn.technicalHelpers) foldedToday.add(h.name.toUpperCase());
      } catch {
        r.throwsOld += 1;
      }
      r.msOld += performance.now() - t0;
    }
    const t1 = performance.now();
    try {
      const { objects } = readObjects(files.map((f) => ({ name: f.name, source: f.source })));
      const up = processUpload(objects);
      for (const { skeleton } of up.skeletons) {
        for (const n of skeleton.nodes) r.kindsNew[n.kind] = (r.kindsNew[n.kind] ?? 0) + 1;
        r.collapsedNew += skeleton.nodes.filter((n) => n.collapsed).length;
        r.regionsNew += skeleton.regions.length;
        r.helpersNew += skeleton.folded.length;
        // The business-rule seam (pass 6): what L6 makes of each routine today draws as a business-rule task.
        for (const n of skeleton.nodes) {
          if (!n.expandsTo || !ruleToday.has(n.label.toUpperCase())) continue;
          ruleToday.delete(n.label.toUpperCase());
          const routine = skeleton.regions.find((x) => x.key === n.expandsTo)?.routine ?? '';
          const why = n.kind === 'business-rule-task' ? 'rule' : skeleton.effects.routines.get(routine)?.reached.length ? 'step: an effect (L6 reads one today does not)'
            : 'step: changes data of its caller (REFRESH/APPEND/… of a global or a CHANGING table) or calls such a step';
          add(`today-rule-l6:${why}`, `${files[0].group} ${routine}`);
        }
        // Today writes a method as `CLASS=>M`, a FORM by its name.
        const byName = new Map(skeleton.regions.map((x) => [x.routine.replace(/^(?:FORM|METHOD) /, ''), x.routine]));
        for (const name of foldedToday) {
          const k = byName.get(name);
          if (!k) continue;
          const sum = skeleton.effects.routines.get(k);
          const kinds = [...new Set(sum?.reached.map((e) => e.kind) ?? [])];
          const entry = skeleton.regions.find((x) => x.routine === k)?.kind === 'entry';
          const why = kinds.length ? `effect ${kinds.sort().join('+')}` : entry ? 'an entry (public method, or nothing in the source calls it)' : 'user-visible-or-changes-caller-data';
          add(`today-folded-l6-draws:${why}`, `${files[0].group} ${k}`);
        }
      }
      for (const name of ruleToday) {
        const folded = up.skeletons.some((x) => x.skeleton.folded.some((k) => k.replace(/^\w+ /, '').toUpperCase() === name));
        add(`today-rule-l6:${folded ? 'folded (no decision over a business object L6 can see)' : 'not reached (no drawn call leads to it)'}`, `${files[0].group} ${name}`);
      }
    } catch (e) {
      r.throwsNew += 1;
      add('l6-throws', `${files[0].group}: ${(e as Error).message}`);
    }
    const ms = performance.now() - t1;
    r.msNew += ms;
    if (ms > r.slowestNew.ms) r.slowestNew = { ms, name: files[0].group };
  }
  return r;
}

if (require.main === module) {
  const r = runProcessShadow(corpusFromArgs());
  console.log(`files ${r.files}, uploads ${r.uploads}; throws today ${r.throwsOld}, L6 ${r.throwsNew}; time today ${Math.round(r.msOld)} ms, L6 ${Math.round(r.msNew)} ms (slowest upload ${Math.round(r.slowestNew.ms)} ms, ${r.slowestNew.name})`);
  console.log(`regions today ${r.regionsOld}, L6 ${r.regionsNew}; technical helpers folded today ${r.helpersOld}, L6 ${r.helpersNew}; collapsed call sites today ${r.collapsedOld}, L6 ${r.collapsedNew}`);
  const kinds = [...new Set([...Object.keys(r.kindsOld), ...Object.keys(r.kindsNew)])].sort();
  console.log(`nodes by kind (today / L6): ${kinds.map((k) => `${k} ${r.kindsOld[k] ?? 0}/${r.kindsNew[k] ?? 0}`).join(', ')}`);
  for (const [k, v] of Object.entries(r.seam).sort((a, b) => b[1] - a[1])) console.log(`  ${k}: ${v}`);
  if (process.argv.includes('--samples')) for (const [k, v] of Object.entries(r.samples)) console.log(`\n${k}\n  ${v.join('\n  ')}`);
}
