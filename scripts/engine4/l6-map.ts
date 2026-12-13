/**
 * Prints the L6 process map of one ABAP source as text: regions, nodes (kind, row, label) and edges. A tool to check a
 * reading by hand, e.g. a reviewer's failing snippet (docs/design/engine4-external-review.md).
 *
 *   npx tsx scripts/engine4/l6-map.ts <file.abap> [more.abap …]
 *
 * Several files are read as one upload (`readObjects` + `processUpload`). Inert: prints only.
 */
import { readFileSync } from 'fs';
import { basename } from 'path';
import { readObjects } from '../../lib/engine4/objects';
import { processUpload } from '../../lib/engine4/process';
import { processFacets } from '../../lib/engine4/process-facets';

export function l6MapText(sources: Array<{ name: string; source: string }>): string {
  const { objects } = readObjects(sources);
  const up = processUpload(objects);
  const out: string[] = [];
  const all = up.skeletons.flatMap((x) => x.skeleton.nodes);
  const row = (id: string) => {
    const n = all.find((x) => x.id === id);
    return n ? `${n.kind}@${n.anchor?.lineStart ?? '-'}` : id;
  };
  for (const { object, skeleton: sk } of up.skeletons) {
    out.push(`# object ${object}; entries: ${sk.entries.join(', ')}; folded: ${sk.folded.join(', ') || '-'}`);
    for (const r of sk.regions) {
      out.push(`## region ${r.key} (${r.kind})${r.guard ? ` guard[${r.guard.condition}]` : ''}`);
      for (const n of sk.nodes.filter((x) => x.region === r.key)) {
        const d = n.detail ? ` ${JSON.stringify(n.detail)}` : '';
        out.push(`  ${n.id.padEnd(16)} ${n.kind.padEnd(18)} row ${String(n.anchor?.lineStart ?? '-').padStart(3)}  ${n.label}${n.expandsTo ? ` -> ${n.expandsTo}` : ''}${d}`);
      }
    }
    for (const e of sk.edges) out.push(`  ${row(e.from)} -> ${row(e.to)} ${e.kind}${e.condition ? ` [${e.condition}]` : ''}${e.reason ? ` (${e.reason})` : ''}${e.luw !== undefined ? ` luw@${e.luw}` : ''}`);
    for (const n of sk.notes) out.push(`  note ${n.reason} row ${n.row}`);
    const o = objects.find((x) => x.object === object)!;
    const f = processFacets(o.statements, o.tree, sk);
    for (const r of f.luw.registrations) out.push(`  luw registration row ${r.row}: ${r.outcomes.map((x) => `${x.state}@${x.row}`).join(', ') || '-'}${r.unresolved ? ` (${r.unresolved})` : ''} mode ${r.updateMode}`);
    for (const e of f.luw.events) out.push(`  luw event ${e.kind} row ${e.row}${e.andWait ? ' and wait' : ''}`);
  }
  for (const e of up.edges) out.push(`  upload: ${row(e.from)} -> ${row(e.to)} ${e.kind} (${e.reason ?? ''})`);
  return out.join('\n');
}

if (require.main === module) {
  const files = process.argv.slice(2);
  console.log(l6MapText(files.map((f) => ({ name: basename(f), source: readFileSync(f, 'utf8').replace(/\r\n/g, '\n') }))));
}
