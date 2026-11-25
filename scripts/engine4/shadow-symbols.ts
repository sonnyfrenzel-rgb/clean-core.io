/**
 * Shadow of the L4 symbol table (`lib/engine4/symbols.ts`) against today's receiver typing
 * (`lib/abap/method-resolution.ts`, `readReferenceTypes`): for every method call on a variable, which class does
 * each side say the variable holds?
 *
 *   npx tsx scripts/engine4/shadow-symbols.ts [--corpus <MANIFEST.json> --group <g>] [--samples]
 *
 * Today reads every `TYPE REF TO`, `NEW`, `CAST` and `CREATE OBJECT … TYPE` of the whole source into one set per
 * name, scope-blind; a name with two types is unresolved. The symbol table reads the declaration the name refers to
 * at the call, by scope. Categories: `agree`, `both-untyped`, `old-two-scopes-new-one` (two declarations of one name
 * in different scopes: today gives up, the table takes the one in scope), `new-other-scope` (today's single type
 * comes from a declaration in another scope), `old-from-assignment` (today reads `x = NEW c( )` or `CREATE OBJECT x
 * TYPE c` on a variable declared with another type — the run-time class, not the declared type), `new-only`, `old-only`.
 * Also: the method-parameter answers the value reading now closes over call sites. Never reads the holdout.
 */
import { readReferenceTypes } from '../../lib/abap/method-resolution';
import { readStatements } from '../../lib/abap/statement-reader';
// Aliased: engine 4's reader takes no engine version, and `readSource` is the name of a versioned reader
// (`lib/first-look.ts`) the engine version guard checks.
import { readSource as readEngine4Source } from '../../lib/engine4/index';
import { methodCalls } from '../../lib/engine4/dispatch';
import { lookup, symbols } from '../../lib/engine4/symbols';
import { corpusFromArgs, type CorpusFile } from './shadow';

export interface SymbolShadow {
  files: number;
  declarations: Record<string, number>;
  scopes: Record<string, number>;
  receivers: number;
  categories: Record<string, number>;
  samples: Record<string, string[]>;
}

export function runSymbolShadow(corpus: CorpusFile[]): SymbolShadow {
  const r: SymbolShadow = { files: 0, declarations: {}, scopes: {}, receivers: 0, categories: {}, samples: {} };
  const add = (cat: string, s: string) => {
    r.categories[cat] = (r.categories[cat] ?? 0) + 1;
    const l = (r.samples[cat] ??= []);
    if (l.length < 6) l.push(s);
  };
  for (const file of corpus) {
    r.files += 1;
    const { statements: list, tree } = readEngine4Source(file.source);
    const t = symbols(list, tree);
    for (const e of t.symbols) r.declarations[e.kind] = (r.declarations[e.kind] ?? 0) + 1;
    for (const s of t.scopes.values()) r.scopes[s.kind] = (r.scopes[s.kind] ?? 0) + 1;
    const old = readReferenceTypes(readStatements(file.source));
    for (const s of list) {
      if (s.context !== 'abap') continue;
      for (const call of methodCalls(s)) {
        if (!call.receiver || call.receiver === 'ME' || call.receiver === 'SUPER' || call.receiver.startsWith('=>')) continue;
        r.receivers += 1;
        if (call.receiver.includes('-')) {
          const comp = call.receiver.split('-').pop()!;
          const o = old.get(comp);
          add(o ? 'old-reads-a-structure-component-as-a-variable' : 'component-both-untyped', `${file.name}:${s.start.row} ${call.receiver}->${call.name}: old ${o ? [...o].join('|') : '-'}`);
          continue;
        }
        const o = old.get(call.receiver);
        const oldType = o && o.size === 1 ? [...o][0] : null;
        const decl = lookup(t, call.receiver, s.index);
        const newType = decl?.type.kind === 'ref' ? decl.type.name : null;
        const where = `${file.name}:${s.start.row} ${call.receiver}->${call.name}: old ${o ? [...o].join('|') : '-'}, new ${newType ?? '-'} [${decl?.scope ?? 'undeclared'}]`;
        if (oldType && newType && oldType === newType) { add('agree', where); continue; }
        if (!o && !newType) { add('both-untyped', where); continue; }
        if (o && o.size > 1 && newType && o.has(newType)) {
          const others = t.symbols.filter((e) => e.name === call.receiver && e.type.kind === 'ref');
          add(new Set(others.map((e) => e.scope)).size > 1 ? 'old-two-scopes-new-one' : 'old-from-assignment', where);
          continue;
        }
        if (oldType && newType) {
          const others = t.symbols.filter((e) => e.name === call.receiver && e.type.kind === 'ref' && e.type.name === oldType);
          add(others.length ? 'new-other-scope' : 'old-from-assignment', where);
          continue;
        }
        if (newType) { add(o ? 'new-only:old-ambiguous' : 'new-only', where); continue; }
        if (!decl) {
          const scope = t.scopes.get(t.routineScope[s.index] ?? '');
          const intf = scope?.routineKind === 'method' && scope.name.includes('~') ? scope.name.split('~')[0] : null;
          if (intf && !t.declarations.types.some((x) => x.name === intf)) add('old-only:parameter-of-an-interface-not-in-the-source', where);
          else if (!t.symbols.some((e) => e.name === call.receiver)) add('old-only:declared-nowhere-in-the-source', where);
          else add('old-only:undeclared-here:unexplained', where);
          continue;
        }
        add(decl.type.kind === 'ref' ? 'old-only:unexplained' : 'old-only:declared-without-ref-type', where);
      }
    }
  }
  return r;
}

if (require.main === module) {
  const r = runSymbolShadow(corpusFromArgs());
  console.log(`files ${r.files}; scopes ${JSON.stringify(r.scopes)}`);
  console.log(`declarations ${JSON.stringify(r.declarations)}`);
  console.log(`method calls on a variable: ${r.receivers}`);
  for (const [k, v] of Object.entries(r.categories).sort((a, b) => b[1] - a[1])) console.log(`  ${k}: ${v}`);
  if (process.argv.includes('--samples')) for (const [k, v] of Object.entries(r.samples)) if (k !== 'agree' && k !== 'both-untyped') console.log(`\n${k}\n  ${v.join('\n  ')}`);
}
