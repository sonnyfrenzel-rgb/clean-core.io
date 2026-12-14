/**
 * Engine 4.0, L6 facets: what today's `ProcessSkeleton` carries beside the graph, restated over engine-4 layers
 * (docs/design/engine4.md, "L6 (b)"). Read off a finished `L6Skeleton` and the L2/L5 layers; draws nothing, changes no
 * node or edge except the LUW detail on the node a registration was drawn as.
 *
 *   - **Lane evidence and lanes** (today's `skeleton/lanes.ts`, roadmap 2.16): who acts, from the drawn steps only —
 *     `AUTHORITY-CHECK OBJECT x` (an actor outside the program, one lane per distinct object, holding no node), a user
 *     task or an information message (a person at the keyboard), `IN UPDATE TASK`, `IN BACKGROUND TASK`, `VIA JOB` (no
 *     person: the system), `DESTINATION d` (another system: recorded, never a lane). One lane for the run, named `User`
 *     or `System` by the first such evidence, else the program's name.
 *   - **LUW states** (today's `luw-states.ts`, roadmap 2.12): every drawn `CALL FUNCTION … IN UPDATE TASK` is a
 *     registration; following the flow from its node, the first `COMMIT WORK` (or `BAPI_TRANSACTION_COMMIT`) a path
 *     passes dispatches it, the first `ROLLBACK WORK` (`BAPI_TRANSACTION_ROLLBACK`) discards it; a path that ends the
 *     run without either leaves it orphaned, one that ends in a routine nothing drawn calls leaves it not determined.
 *     `SET UPDATE TASK LOCAL` anywhere the run reaches makes the update mode local, else it is not determined.
 *   - **Notes** (today's `SkeletonNote` reasons): an `INCLUDE` the upload does not hold, native SQL, a commit boundary,
 *     a container nothing closes, a `PERFORM` whose name is computed, no entry point; the walk's own (macro calls,
 *     forks without a join) are already on the skeleton.
 *   - **Not drawn**: routines built the same way (clone groups: bodies equal once every number is `#` and the
 *     routine's own name is removed), and the FORMs and modules no entry reaches.
 *
 * Pure: imports only `./`. On the product path from engine 3.6.0 through the switch
 * (`lib/abap/engine4-process.ts`, `engine-reads-360-gate.ts`).
 */
import type { BlockTree } from './blocks';
import type { L6Node, L6Note, L6Skeleton } from './process';
import { kindInfo, unitsOf } from './statement-kinds';
import type { Statement } from './statements';

export type L6LaneEvidenceKind = 'authority' | 'human' | 'system' | 'foreign-system';

export interface L6LaneEvidence {
  kind: L6LaneEvidenceKind;
  token: string;
  statementIndex: number;
  row: number;
  statement: string;
}

export interface L6Lane {
  id: string;
  kind: 'program' | 'authority' | 'human' | 'system';
  name: string;
  row: number;
  evidence: L6LaneEvidence[];
  nodeIds: string[];
}

export interface L6Registration {
  statementIndex: number;
  row: number;
  module: string | null;
  nodeId: string;
  outcomes: Array<{ state: 'dispatched' | 'discarded'; eventIndex: number; row: number }>;
  unresolved: 'orphaned' | 'not-determined' | null;
  updateMode: 'local' | 'not-determined';
}

export interface L6Luw {
  registrations: L6Registration[];
  events: Array<{ kind: 'commit' | 'rollback'; statementIndex: number; row: number; token: string; andWait: boolean; registrations: number[] }>;
}

export interface L6CloneGroup { names: string[]; rowStart: number; rowEnd: number }
export interface L6Unreached { name: string; kind: 'form' | 'module'; rowStart: number; rowEnd: number }

export interface L6Facets {
  laneEvidence: L6LaneEvidence[];
  lanes: L6Lane[];
  luw: L6Luw;
  notes: L6Note[];
  notDrawn: { clones: L6CloneGroup[]; unreached: L6Unreached[] };
}

/** Above this many lanes no further evidence opens one (today's `MAX_LANES`). */
const MAX_LANES = 12;

function messageType(s: Statement): string | null {
  const u = unitsOf(s.tokens);
  const short = /^([AEISWX])\d{3}/.exec(u[1] ?? '');
  if (short) return short[1];
  const ti = u.indexOf('TYPE');
  // Only a literal says the type (review F19, as in process.ts).
  if (ti > 0 && u[ti + 1]) return /^'[A-Za-z]'$/.test(u[ti + 1]) ? u[ti + 1].charAt(1).toUpperCase() : null;
  const m = /^([AEISWX])\d{3}/.exec(u[1] ?? '');
  return m ? m[1] : null;
}

const unquote = (w: string | undefined) => (w ?? '').replace(/^['`]|['`]$/g, '').toUpperCase();

/** The lane evidence of the drawn steps, in source order (one per statement, kind and token). */
function laneEvidence(list: readonly Statement[], nodes: readonly L6Node[]): L6LaneEvidence[] {
  const out: L6LaneEvidence[] = [];
  const seen = new Set<string>();
  const add = (kind: L6LaneEvidenceKind, token: string, s: Statement) => {
    const key = `${s.index}|${kind}|${token}`;
    if (!token || seen.has(key)) return;
    seen.add(key);
    out.push({ kind, token, statementIndex: s.index, row: s.start.row, statement: unitsOf(s.tokens)[0] ?? '' });
  };
  const at = new Map<number, L6Node[]>();
  // A collapsed call carries its routine's step kind; the evidence is the routine's own statement, not the call.
  for (const n of nodes) if (n.anchor && !n.collapsed) (at.get(n.anchor.statementIndex) ?? at.set(n.anchor.statementIndex, []).get(n.anchor.statementIndex)!).push(n);
  for (const [i, drawn] of [...at].sort((a, b) => a[0] - b[0])) {
    const s = list[i];
    if (!s) continue;
    const u = unitsOf(s.tokens);
    if (s.kind === 'AuthorityCheck') add('authority', unquote(u[u.indexOf('OBJECT') + 1]), s);
    if (s.kind === 'CallScreen') add('human', `SCREEN ${u[2] ?? ''}`, s);
    else if (drawn.some((n) => n.kind === 'user-task')) add('human', drawn.find((n) => n.kind === 'user-task')!.label.toUpperCase(), s);
    if (s.kind === 'Message' && !u.includes('INTO') && messageType(s) === 'I') add('human', `MESSAGE ${/^I\d/.test(u[1] ?? '') ? u[1] : "TYPE 'I'"}`, s);
    const word = (w: string) => u.indexOf(w);
    if (word('UPDATE') > 0 && u[word('UPDATE') - 1] === 'IN' && u[word('UPDATE') + 1] === 'TASK') add('system', 'UPDATE TASK', s);
    if (word('BACKGROUND') > 0 && u[word('BACKGROUND') - 1] === 'IN' && u[word('BACKGROUND') + 1] === 'TASK') add('system', 'BACKGROUND TASK', s);
    if (s.kind === 'Submit' && word('VIA') > 0 && u[word('VIA') + 1] === 'JOB') add('system', 'VIA JOB', s);
    if (s.kind === 'CallFunction' && word('DESTINATION') > 0) add('foreign-system', unquote(u[word('DESTINATION') + 1]), s);
  }
  return out;
}

/** Today's two rules: one lane for the run (named by its first human or system evidence), one per authorisation object. */
function lanes(list: readonly Statement[], nodes: readonly L6Node[], evidence: readonly L6LaneEvidence[]): L6Lane[] {
  if (!nodes.length) return [];
  const run = evidence.filter((e) => e.kind === 'human' || e.kind === 'system');
  const named = run[0];
  const program = list.find((s) => s.kind === 'Report' || s.kind === 'Program');
  const programName = program ? unitsOf(program.tokens)[1] ?? '' : '';
  const out: L6Lane[] = [{
    id: 'lane-1',
    kind: named ? (named.kind === 'human' ? 'human' : 'system') : 'program',
    name: named ? (named.kind === 'human' ? 'User' : 'System') : programName,
    row: named?.row ?? program?.start.row ?? nodes.find((n) => n.anchor)?.anchor?.lineStart ?? 0,
    evidence: run,
    nodeIds: nodes.map((n) => n.id),
  }];
  const byObject = new Map<string, L6LaneEvidence[]>();
  for (const e of evidence) if (e.kind === 'authority') byObject.set(e.token, [...(byObject.get(e.token) ?? []), e]);
  for (const [token, ev] of byObject) {
    if (out.length >= MAX_LANES) break;
    out.push({ id: `lane-${out.length + 1}`, kind: 'authority', name: token, row: ev[0].row, evidence: ev, nodeIds: [] });
  }
  return out;
}

/** The registrations and what the flow from each reaches first. */
function luw(list: readonly Statement[], sk: L6Skeleton): L6Luw {
  const out = new Map<string, Array<{ to: string; luw?: number; reason?: string }>>();
  for (const e of sk.edges) (out.get(e.from) ?? out.set(e.from, []).get(e.from)!).push({ to: e.to, luw: e.luw, reason: e.reason });
  const entryOf = new Map(sk.regions.filter((r) => r.entryNodeId).map((r) => [r.entryNodeId!, r.key]));
  const byId = new Map(sk.nodes.map((n) => [n.id, n]));
  // A run ends at the end of a reporting event or a dialog module's program; a routine entered from outside (a method,
  // a function module, a user exit) returns to a caller this source does not hold, which may still commit.
  const routineKind = new Map(sk.graph.routines.map((r) => [r.key, r.kind]));
  const endsTheRun = new Map(sk.regions.map((r) => [r.key, r.kind === 'entry' && ['event', 'program'].includes(routineKind.get(r.routine) ?? '')]));
  const bapi = (n: L6Node): 'commit' | 'rollback' | null => {
    if (n.kind !== 'service-task' || !n.anchor) return null;
    const u = unitsOf(list[n.anchor.statementIndex]?.tokens ?? []);
    if (u.includes('DESTINATION') || (u.includes('UPDATE') && u.includes('TASK'))) return null;
    return n.label === 'BAPI_TRANSACTION_COMMIT' ? 'commit' : n.label === 'BAPI_TRANSACTION_ROLLBACK' ? 'rollback' : null;
  };
  const events: L6Luw['events'] = sk.luwEvents.map((e) => ({ ...e, registrations: [] }));
  for (const n of sk.nodes) {
    const kind = bapi(n);
    if (kind && n.anchor && !events.some((e) => e.statementIndex === n.anchor!.statementIndex)) {
      // `EXPORTING wait = abap_true` (or 'X'): the commit waits for the update (review F30).
      const v = unitsOf(list[n.anchor.statementIndex]?.tokens ?? []);
      const w = v.findIndex((x, i) => x === 'WAIT' && i > v.indexOf('EXPORTING') && v.indexOf('EXPORTING') > 0);
      const andWait = kind === 'commit' && w > 0 && v[w + 1] === '=' && /^(ABAP_TRUE|'X')$/i.test(v[w + 2] ?? '');
      events.push({ kind, statementIndex: n.anchor.statementIndex, row: n.anchor.lineStart, token: `CALL FUNCTION '${n.label}'`, andWait, registrations: [] });
    }
  }
  // Only where a run reaches it: the entries' reached effects (a FORM nobody calls sets nothing).
  const local = sk.effects.entries.some((k) => sk.effects.routines.get(k)?.reached.some((e) => e.kind === 'updateTaskLocal'));
  const registrations: L6Registration[] = [];
  for (const n of sk.nodes) {
    if (!n.anchor || (n.kind !== 'service-task' && n.kind !== 'send-task')) continue;
    const s = list[n.anchor.statementIndex];
    const u = unitsOf(s?.tokens ?? []);
    const k = u.indexOf('UPDATE');
    if (s?.kind !== 'CallFunction' || k < 1 || u[k - 1] !== 'IN' || u[k + 1] !== 'TASK') continue;
    const outcomes: L6Registration['outcomes'] = [];
    let orphaned = false;
    let open = false;
    // Read with the call stack: a flow that entered a routine through a call returns only to that call's continuation
    // (the flat graph joins every end of a routine to every caller's next step). A flow that starts inside a routine
    // returns to every caller: which one called it is open.
    const seen = new Set<string>();
    const queue: Array<{ id: string; stack: string[] }> = [{ id: n.id, stack: [] }];
    while (queue.length) {
      const { id, stack } = queue.shift()!;
      const next = out.get(id) ?? [];
      if (!next.length) {
        const at = byId.get(id);
        // An error end stops the run with an error; it neither dispatches nor orphans (as today).
        if (at && at.kind === 'end') {
          if (endsTheRun.get(at.region)) orphaned = true;
          else open = true;
        }
        continue;
      }
      // A call that opens a region is followed into it; its own flow to the next step is the flat reading's shortcut
      // past the callee (the callee's ends return there), so it is not a path of its own.
      const here = byId.get(id);
      const enters = here?.expandsTo !== undefined && next.some((e) => entryOf.get(e.to) === here.expandsTo);
      for (const e of next) {
        if (enters && e.reason !== 'dispatch' && entryOf.get(e.to) !== here!.expandsTo) continue;
        // A return is checked against the call stack before its LUW event counts: a return to another call site's
        // continuation carries that site's commit or rollback, not this registration's (review F03).
        let nextStack = stack;
        if (e.reason === 'return') {
          const top = stack[stack.length - 1];
          if (top !== undefined) {
            if (!(out.get(top) ?? []).some((x) => x.to === e.to && x.luw === e.luw && x.reason !== 'return')) continue;
            nextStack = stack.slice(0, -1);
          }
        }
        const ev = e.luw !== undefined ? events.find((x) => x.statementIndex === e.luw) : undefined;
        const target = byId.get(e.to);
        const viaBapi = target ? bapi(target) : null;
        const hit = ev ?? (viaBapi && target?.anchor ? events.find((x) => x.statementIndex === target.anchor!.statementIndex) : undefined);
        if (hit) {
          if (!outcomes.some((o) => o.eventIndex === hit.statementIndex)) outcomes.push({ state: hit.kind === 'commit' ? 'dispatched' : 'discarded', eventIndex: hit.statementIndex, row: hit.row });
          if (!hit.registrations.includes(s.index)) hit.registrations.push(s.index);
          continue;
        }
        if (e.reason === 'return') {
          // popped above
        } else if (e.reason === 'dispatch' || (byId.get(id)?.expandsTo !== undefined && entryOf.get(e.to) === byId.get(id)?.expandsTo)) {
          nextStack = stack.length < 64 ? [...stack, id] : stack;
        }
        const key = `${e.to}|${nextStack.join(',')}`;
        if (seen.has(key) || seen.size > 50_000) continue;
        seen.add(key);
        queue.push({ id: e.to, stack: nextStack });
      }
    }
    const unresolved = orphaned ? 'orphaned' : open || !outcomes.length ? 'not-determined' : null;
    const reg: L6Registration = {
      statementIndex: s.index, row: s.start.row, module: (u[2] ?? '').startsWith("'") ? unquote(u[2]) : null, nodeId: n.id,
      outcomes, unresolved, updateMode: local ? 'local' : 'not-determined',
    };
    registrations.push(reg);
    n.detail = {
      ...(n.detail ?? {}), effectState: 'registered', effectOutcomes: [...new Set(outcomes.map((o) => o.state))],
      ...(unresolved ? { effectEnd: unresolved } : {}), updateMode: reg.updateMode,
    };
  }
  return { registrations, events };
}

/** Source-level notes: what the reading saw and does not read. `parts` are the upload parts the object was spliced from. */
function sourceNotes(list: readonly Statement[], tree: BlockTree, sk: L6Skeleton, parts: readonly string[] | null): L6Note[] {
  const out: L6Note[] = [];
  const add = (reason: string, s: Statement, detail: string) => out.push({ reason, statementIndex: s.index, row: s.start.row, detail });
  const held = new Set((parts ?? []).map((p) => p.toUpperCase().replace(/\.[^.]*$/, '').replace(/^.*[\\/]/, '')));
  let nativeOpen = false;
  for (const s of list) {
    const u = unitsOf(s.tokens);
    if (s.kind === 'Include' && s.context === 'abap' && u[1] !== 'STRUCTURE' && u[1] !== 'TYPE' && !held.has(u[1] ?? '')) {
      add('include-not-read', s, 'The text of this INCLUDE is not part of the upload, so what it contributes to the process is not drawn.');
    }
    // One note per native block (`EXEC SQL … ENDEXEC`): its first native statement.
    if (s.context === 'native') {
      if (!nativeOpen) add('native-sql', s, 'Native SQL is passed through to the database unread. What it touches is not drawn.');
      nativeOpen = true;
    } else nativeOpen = false;
    if (['CommitWork', 'RollbackWork', 'CommitEntities', 'RollbackEntities'].includes(s.kind)) {
      add('commit-boundary', s, 'A commit boundary is IT knowledge and belongs in the Technical overlay, not in the flow; what it does to an update registration is recorded as an LUW state.');
    }
  }
  for (const b of tree.blocks) {
    if (b.termination !== 'unclosed' || b.opener === null) continue;
    add('unterminated-container', list[b.opener], `No closing statement ends this ${b.kind}. Everything read inside it runs to where recovery ended it and is a guess, not an anchor.`);
  }
  // `CALL METHOD (name)`, `CALL METHOD (cls)=>(meth)`: a name computed at run time, whatever the L5 graph made of it.
  for (const s of list) {
    if (s.kind !== 'CallMethod') continue;
    const u = unitsOf(s.tokens);
    if (u[2] === '(' || u.some((w, i) => (w === '=>' || w === '->') && u[i + 1] === '(') || /^\(|[=-]>\(/.test(u[2] ?? '')) {
      add('dynamic-call', s, 'The name of the method is computed at run time. The call is drawn, its target is not claimed.');
    }
  }
  for (const e of sk.graph.edges) {
    if (e.how !== 'dynamic' || out.some((n) => n.reason === 'dynamic-call' && n.statementIndex === e.statement)) continue;
    add('dynamic-call', list[e.statement], 'The name of the routine is computed at run time. The call is drawn, its target is not claimed.');
  }
  // An entry that is a routine nothing here calls: what triggers it is outside the source.
  const routines = new Map(sk.graph.routines.map((r) => [r.key, r]));
  for (const r of sk.regions) {
    const routine = routines.get(r.routine);
    if (r.kind !== 'entry' || !routine || !['form', 'method', 'function'].includes(routine.kind)) continue;
    const b = tree.blocks[routine.block];
    if (b?.opener == null) continue;
    add('entry-trigger-not-determined', list[b.opener], `The process is drawn as beginning at ${routine.name} because nothing in this source calls it; what triggers it (a remote call, an IDoc, a BAdI, a batch job, a person) is not in this source.`);
  }
  if (!sk.regions.some((r) => r.kind === 'entry' && r.entryNodeId)) {
    const runs = list.some((s) => s.context === 'abap' && (s.kind === 'Include' || !['declaration', 'structure'].includes(kindInfo(s.kind).effect)));
    const iface = tree.blocks.find((b) => b.kind === 'interface' && b.opener !== null);
    const first = list.find((s) => s.context === 'abap');
    if (!runs && (iface || first)) add('entry-not-applicable', iface ? list[iface.opener!] : first!, 'This source declares and does not run: a process view is not applicable here, a property of the upload and not an empty result.');
    else if (first) add('no-entry-point', first, 'Nothing in this source is an entry: no event block, no module, no routine callable from outside with a statement to run.');
  }
  return out;
}

/** Routines whose bodies match once every number is `#` and their own name is removed (today's clone rule, FORMs). */
function clones(list: readonly Statement[], tree: BlockTree, sk: L6Skeleton): L6CloneGroup[] {
  const groups = new Map<string, Array<{ name: string; rowStart: number; rowEnd: number }>>();
  const blocks = new Map(sk.graph.routines.map((r) => [r.key, r]));
  for (const r of blocks.values()) {
    if (r.kind !== 'form') continue;
    const b = tree.blocks[r.block];
    if (!b || b.opener === null) continue;
    const body: string[] = [];
    for (let i = b.opener; i <= (b.closer ?? b.last) - (b.closer !== null ? 1 : 0); i++) body.push(list[i].tokens.map((t) => t.text.toUpperCase()).join(' ').replace(/\d+/g, '#'));
    const shape = body.join(' | ').split(r.name.toUpperCase()).join('<SELF>');
    groups.set(shape, [...(groups.get(shape) ?? []), { name: r.name, rowStart: b.start.row, rowEnd: b.end.row }]);
  }
  return [...groups.values()].filter((g) => g.length > 1)
    .map((g) => ({ names: g.map((x) => x.name).sort(), rowStart: Math.min(...g.map((x) => x.rowStart)), rowEnd: Math.max(...g.map((x) => x.rowEnd)) }))
    .sort((a, b) => a.rowStart - b.rowStart);
}

/** FORMs the call graph leaves unreachable that no region draws, and modules that are no entry. */
function unreached(list: readonly Statement[], tree: BlockTree, sk: L6Skeleton): L6Unreached[] {
  const drawn = new Set(sk.regions.map((r) => r.routine));
  const out: L6Unreached[] = [];
  for (const r of sk.graph.routines) {
    if ((r.kind !== 'form' && r.kind !== 'module') || drawn.has(r.key) || sk.folded.includes(r.key)) continue;
    if (r.kind === 'form' && !sk.graph.unreachable.includes(r.key)) continue;
    const b = tree.blocks[r.block];
    out.push({ name: r.name, kind: r.kind, rowStart: b.start.row, rowEnd: b.end.row });
  }
  return out.sort((a, b) => a.rowStart - b.rowStart);
}

/** The facets of one object's L6 skeleton. `parts`: the upload parts spliced into it (for `include-not-read`). */
export function processFacets(list: readonly Statement[], tree: BlockTree, sk: L6Skeleton, parts: readonly string[] | null = null): L6Facets {
  const evidence = laneEvidence(list, sk.nodes);
  return {
    laneEvidence: evidence,
    lanes: lanes(list, sk.nodes, evidence),
    luw: luw(list, sk),
    notes: [...sourceNotes(list, tree, sk, parts), ...sk.notes].sort((a, b) => a.statementIndex - b.statementIndex),
    notDrawn: { clones: clones(list, tree, sk), unreached: unreached(list, tree, sk) },
  };
}
