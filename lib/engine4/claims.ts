/**
 * Engine 4.0: which statements the readings of engine 4 claim in the ledger (docs/design/engine4.md, "Readings
 * claim the ledger").
 *
 * The ledger (`ledger.ts`) accounts a statement as read when a consumer claims its effect class. Until phase 2
 * only L4's reference table claimed anything (`ENGINE4_CONSUMERS`: database reads and writes, authorisation). The
 * readings of phase 2 claim **per statement**, only where they produced something:
 *
 *   - **L4 symbols:** the selection-screen inputs (`PARAMETERS`, `SELECT-OPTIONS`) the symbol table declares with
 *     their type — the program's inputs;
 *   - **L5 calls:** a call statement (`PERFORM`, `CALL FUNCTION`, a method call, `CREATE OBJECT`, `RAISE EVENT`) with
 *     an edge that names its target — static, dispatched, external, or dynamic with candidates; an unresolved call
 *     stays unclaimed; `CREATE OBJECT`/`NEW` of a class the reading names (its constructor, or none);
 *   - **L5 effects:** every statement that carries an effect (LUW, update task, postings, locks, EML, transactions,
 *     programs, RFC), and a macro call whose body the source defines (its effects stand on the call);
 *   - **L5 flow:** screen statements (`CALL SCREEN`, `SET SCREEN`, `LEAVE TO SCREEN`, `LEAVE SCREEN`,
 *     `CALL SELECTION-SCREEN`, `SELECTION-SCREEN BEGIN OF SCREEN`), the `SET PF-STATUS`/`TITLEBAR` of a module with a
 *     screen, every `RAISE EXCEPTION`/`RAISE`/`MESSAGE … RAISING` routed, every `CATCH` on a route, `SET HANDLER`
 *     with a handler of the source, and EML.
 *
 * What stays unclaimed is what no engine-4 reading reads yet: control flow and computation (L6), lists and messages,
 * files and memory, unresolved calls. Pure and inert: imports only `./`.
 */
import type { BlockTree } from './blocks';
import { callGraph } from './calls';
import { effectSummary } from './effects';
import { dialogFlow } from './flow';
import { ENGINE4_CONSUMERS, type Consumer } from './ledger';
import { references, type ReferenceTable } from './references';
import type { Statement } from './statements';

export interface Engine4Claims {
  consumers: Consumer[];
  references: ReferenceTable;
}

/** The consumers of every engine-4 reading built so far, with the statements each one claims. */
export function engine4Claims(list: readonly Statement[], tree: BlockTree): Engine4Claims {
  const table = references(list, tree);
  const graph = callGraph(list, tree);
  const effects = effectSummary(list, tree, { graph, references: table });
  const flow = dialogFlow(list, tree, { graph });

  const inputs = new Set<number>();
  for (const e of graph.symbols.symbols) if (e.kind === 'parameter' || e.kind === 'selectOption') inputs.add(e.statement);

  const calls = new Set<number>();
  for (const e of graph.edges) if (e.to || e.how === 'external' || (e.how === 'dynamic' && e.external && !e.external.endsWith('?') && !e.external.startsWith('PERFORM ('))) calls.add(e.statement);
  // An instantiation of a class the reading named: it runs that class's constructor, or none when the class has none.
  for (const r of table.references) if (r.use === 'instantiation' && r.name) calls.add(r.statement);

  const effected = new Set<number>();
  for (const r of effects.routines.values()) for (const e of r.direct) effected.add(e.statement);
  const macros = new Set(tree.blocks.filter((b) => b.kind === 'define' && b.name).map((b) => b.name!));
  for (const s of list) if (s.kind === 'MacroCall' && s.context === 'abap' && macros.has(s.tokens[0]?.text.toUpperCase() ?? '')) effected.add(s.index);

  const flowRead = new Set<number>();
  for (const c of flow.screenCalls) flowRead.add(c.statement);
  for (const s of list) {
    if (s.kind === 'SelectionScreen' && s.tokens[1]?.text.toUpperCase() === 'BEGIN' && s.tokens.some((t) => t.text.toUpperCase() === 'SCREEN')) flowRead.add(s.index);
  }
  for (const m of flow.modules) {
    if (!m.screens.length) continue;
    const b = tree.blocks.find((x) => x.kind === 'module' && x.name === m.name);
    if (b) for (let i = b.first; i <= b.last; i++) if (list[i].kind === 'SetPfStatus' || list[i].kind === 'SetTitlebar') flowRead.add(i);
  }
  for (const r of flow.raises) {
    flowRead.add(r.statement);
    for (const h of r.handlers) if (h.how === 'catch' || h.how === 'catchMaybe') flowRead.add(h.statement);
  }
  for (const g of flow.registrations) if (g.key) flowRead.add(g.statement);
  for (const st of flow.eventTargets.keys()) flowRead.add(st);
  for (const e of flow.eml) flowRead.add(e.statement);

  return {
    references: table,
    consumers: [
      ...ENGINE4_CONSUMERS,
      { id: 'L4 symbols', claims: ['ui'], statements: inputs },
      { id: 'L5 calls', claims: ['callOut', 'dynamic'], statements: calls },
      { id: 'L5 effects', claims: ['transaction', 'callOut', 'dbRead', 'dbWrite', 'dynamic'], statements: effected },
      { id: 'L5 flow', claims: ['ui', 'control', 'callOut', 'transaction', 'dbRead', 'dbWrite', 'authorization'], statements: flowRead },
    ],
  };
}
