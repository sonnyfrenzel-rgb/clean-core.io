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
 * files and memory, unresolved calls.
 *
 * `l6Claims` adds the process reading (L6, `process.ts`; docs/design/engine4.md, "L6 (g): the ledger claims L6's
 * statements"): a statement is claimed only where a pass **drew** it — a node anchored on it (a gateway, a loop, a
 * step, an output, an end, a start), the arms of a drawn decision (`ELSEIF`, `ELSE`, `WHEN`), an `EXIT`/`CONTINUE` of
 * a drawn loop (an edge), the `CATCH` a drawn flow enters and its `TRY`, a run switch (pass 8, a condition on the
 * flow), the `COMMIT`/`ROLLBACK WORK` a flow carries, and the further parts of a drawn chained `WRITE`. An opaque call
 * (`call-opaque`: the reading does not know what runs) claims nothing; neither does what the walk passes without
 * drawing (a decision over nothing, an internal-table change, `MESSAGE … INTO`, a folded helper's body).
 *
 * Pure and inert: imports only `./`.
 */
import type { Block, BlockTree } from './blocks';
import { callGraph } from './calls';
import { effectSummary } from './effects';
import { dialogFlow } from './flow';
import { ENGINE4_CONSUMERS, type Consumer } from './ledger';
import { processSkeleton, type L6Skeleton } from './process';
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

/** The effect classes L6 can claim: everything with an effect; `unknown` never. */
const L6_CLASSES = ['control', 'compute', 'ui', 'callOut', 'dbRead', 'dbWrite', 'transaction', 'authorization', 'fileMemory', 'dynamic'] as const;
const LOOP_BLOCKS = new Set(['loop', 'do', 'while', 'select', 'provide']);

/** The statements the L6 passes draw, as a ledger consumer (inert). `sk` defaults to the source's own skeleton. */
export function l6Claims(list: readonly Statement[], tree: BlockTree, sk?: L6Skeleton): Consumer {
  const skeleton = sk ?? processSkeleton(list, tree);
  const drawn = new Set<number>();
  const loops = new Set<number>();
  for (const n of skeleton.nodes) {
    if (!n.anchor || n.kind === 'call-opaque') continue;
    const i = n.anchor.statementIndex;
    drawn.add(i);
    if (n.kind === 'loop') loops.add(i);
  }
  const blockOf = new Map<number, Block>();
  for (const b of tree.blocks) if (b.opener !== null) blockOf.set(b.opener, b);
  // The arms of a drawn decision: each one is a flow out of its gateway.
  for (const i of [...drawn]) {
    const b = blockOf.get(i);
    if (b && (b.kind === 'if' || b.kind === 'case' || b.kind === 'at' || b.kind === 'onChange')) for (const br of b.branches) if (br.head !== null) drawn.add(br.head);
  }
  // A CATCH whose body the walk drew (a flow entered it), and its TRY, which routes the flow there.
  for (const b of tree.blocks) {
    if (b.kind !== 'try' || b.opener === null) continue;
    let entered = false;
    for (const br of b.branches) {
      if (br.head === null || list[br.head]?.kind !== 'Catch') continue;
      for (const n of skeleton.nodes) {
        const at = n.anchor?.statementIndex ?? -1;
        if (n.kind !== 'call-opaque' && at > br.head && at <= br.last) { drawn.add(br.head); entered = true; break; }
      }
    }
    if (entered) drawn.add(b.opener);
  }
  // `EXIT` and `CONTINUE` of a drawn loop: the edge out of it and the edge back to it.
  for (const s of list) {
    if (s.kind !== 'Exit' && s.kind !== 'Continue') continue;
    for (let b: Block | null = tree.blocks[tree.owner[s.index]] ?? null; b; b = b.parent) {
      if (!LOOP_BLOCKS.has(b.kind) || b.opener === s.index) continue;
      if (b.opener !== null && loops.has(b.opener)) drawn.add(s.index);
      break;
    }
  }
  for (const r of skeleton.regions) if (r.guard) drawn.add(r.guard.statementIndex);
  for (const e of skeleton.luwEvents) drawn.add(e.statementIndex);
  // A chained WRITE is one list line: its further parts belong to the drawn head.
  for (const s of list) if (s.kind === 'Write' && s.chain && s.chain.index > 0 && drawn.has(s.index - s.chain.index)) drawn.add(s.index);
  return { id: 'L6 process', claims: L6_CLASSES, statements: drawn };
}
