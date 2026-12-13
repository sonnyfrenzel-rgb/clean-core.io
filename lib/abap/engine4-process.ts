/**
 * Engine 4's process map in today's shape — the switch of engine 3.6.0 (`engine-reads-360-gate.ts`,
 * `docs/design/engine4-go-live.md`). `buildProcessSkeleton` calls `engine4ProcessSkeleton` for a run of that engine
 * version and later; every consumer of `ProcessSkeleton` then reads engine 4 unchanged.
 *
 * Three steps:
 *
 *   1. **Read** the source as an upload of one file (`readObjects`, L3): a joined project source is cut back at its
 *      include markers and each object (program, class pool, function group) read with the macros of its parts. An
 *      object another object already holds whole (an include that is also an object) is drawn once.
 *   2. **Draw** each object with L6 (`processSkeleton` + `processFacets`) and put it into `ProcessSkeleton`
 *      (`toProcessSkeleton`, the adapter the golden half of the switch rule measured; engine4.md "L6 (c)"). Several
 *      objects in one source draw upload-wide (`processUpload`): a call into another object of the upload is a call
 *      activity, as a call between planes is today.
 *   3. **Re-anchor** into the source the run signed: rows of an object's text go back to rows of the source
 *      (`origins`), and every statement number goes to today's statement reader (`readStatements`), because the
 *      rules, the business statements and the LUW states find their statement there (`facts.statements[i]`). A
 *      statement is found by its row and its place among the statements starting on that row.
 *
 * Imports `lib/engine4` (ADR-125 allows the product to read engine 4, never the other way round); the layer guard
 * (`tests/engine4-layer-guard.spec.ts`) names this module as the switch's one exception. Pure.
 */
import type { AbapStatement } from './statement-reader';
import { snippet } from './skeleton/anchors';
import { SkeletonGraph } from './skeleton/graph';
import { foldTechnicalGateways } from './skeleton/technical-gateways';
import type {
  LaneEvidence, NodeAnchor, ProcessSkeleton, SkeletonEdge, SkeletonLane, SkeletonNode, SkeletonNote, SkeletonRegion,
} from './process-skeleton';
import type { BlockTree } from '../engine4/blocks';
import { readObjects, type ObjectReading } from '../engine4/objects';
import { processSkeleton, processUpload, type L6Node, type L6Skeleton } from '../engine4/process';
import { processFacets, type L6Facets } from '../engine4/process-facets';
import type { Statement } from '../engine4/statements';

/**
 * Today's skeleton contracts engine 4's map is held to (`docs/design/engine4-go-live.md`, "Contracts to decide for
 * 3.6.0", B1–B6). Each is a switch of its own, so its cost can be measured alone and in combination
 * (`scripts/engine4/l6-bench.ts --product`). All off is the adapter alone: planes, today's labels, ids and anchors.
 */
export interface Engine4Contracts {
  /** B1 and B5: only today's entries, in today's runtime order; what only a dropped entry reaches goes with it. */
  entries: boolean;
  /** B2: a purely technical gateway (the `sy-subrc` check after a call) folds into its call as a boundary event. */
  technicalFold: boolean;
  /** B3: a `CATCH` is one error boundary on the step it guards, anchored on the `CATCH`; a raise in the body ends there. */
  catchOnStep: boolean;
  /** B4: a failed `CHECK` is a conditional flow (`NOT ( … )`) to the normal end of its block, or back to its loop. */
  checkFlow: boolean;
  /** B6: today's lanes and lane evidence, on engine 4's nodes. */
  lanes: boolean;
  /**
   * B7 (owner 26.11.2026, "Lesbarkeit ist ein wichtiger Usability-Faktor"): today's map is the readability reference.
   * Levels, steps and arms as today draws them on the same statements (`todaysShape`): a call opens a level only where
   * today's does, a step today does not draw (a message code, an authorization object, a `WRITE`) is not drawn, a run
   * switch is a condition on its step and not an extra arm, a level with no step is not opened.
   */
  readable: boolean;
  /**
   * B8 (13.12.2026, for the owner's decision; only with B7): a decision whose arms only set fields stays on the map where
   * today's map draws it — as a decision, or as the boundary its return-code check folds into (2.15). Owner 25.11.2026
   * (item 10) took such decisions out of L6's reading; B7's own rule says a decision today draws stays ("the risk rules
   * of the 1,000-line example are such decisions, and a reader looks for them"), and only B8 lets it: without it the
   * decision table of 3.0.7 (e), nine rules' place on the map, the fallback approver and the failed purchase order of the
   * PO example are gone. Off, item 10 holds as decided.
   */
  flagDecisions: boolean;
}

/** The contracts engine 3.6.0 draws with. */
export const ENGINE4_CONTRACTS: Readonly<Engine4Contracts> = {
  entries: true, technicalFold: true, catchOnStep: true, checkFlow: true, lanes: true, readable: true, flagDecisions: true,
};

/**
 * The process map of `source` drawn by engine 4, anchored in `source` and in today's statement numbers (`today`).
 * `labels`, when given, is today's map of the same facts: its labels are taken over (`relabel`). `contracts` overrides
 * `ENGINE4_CONTRACTS` (measurement only; the product never passes it).
 */
export function engine4ProcessSkeleton(source: string, today: readonly AbapStatement[], labels?: ProcessSkeleton, contracts?: Partial<Engine4Contracts>): ProcessSkeleton {
  const c: Engine4Contracts = { ...ENGINE4_CONTRACTS, ...(contracts ?? {}) };
  const objects = drawnObjects(readObjects([{ name: 'SOURCE', source }]).objects);
  if (!objects.length) return emptySkeleton();
  // B7 and B8 ask L6 to draw also what only today's map shows (a change to an internal table; a decision whose arms only
  // set fields); `todaysShape` keeps each where today draws it and takes the rest out (`L6Options`).
  const asToday = { todaysSteps: c.readable, flagDecisions: c.readable && c.flagDecisions, todaysEntries: c.entries };
  const drawn = objects.length === 1
    ? [{ o: objects[0], sk: processSkeleton(objects[0].statements, objects[0].tree, asToday) }]
    : processUpload(objects, asToday).skeletons.map(({ object, skeleton }) => ({ o: objects.find((x) => x.object === object)!, sk: skeleton }));
  const parts = drawn.map(({ o, sk }) => {
    let mapped = toProcessSkeleton(o.statements, o.tree, sk, processFacets(o.statements, o.tree, sk, o.parts));
    if (c.catchOnStep) mapped = catchOnStep(mapped, o.statements, o.tree);
    if (c.checkFlow) mapped = checkFlow(mapped, o.statements);
    return reanchor(mapped, o, today);
  });
  const drawnMap = renumber(parts.length === 1 ? parts[0] : merge(parts));
  if (!labels) return drawnMap;
  return todaysFacets(todaysContracts(relabel(drawnMap, labels, today), labels, today, c), labels, c);
}

/* ------------------------------------------------------------------ *
 *  B7: today's shape, the readability reference
 * ------------------------------------------------------------------ */

const STEP_KINDS_TODAY_DECIDES = new Set(['output', 'task', 'user-task']);
const NOT_A_STEP = new Set(['gateway', 'parallel-gateway', 'start', 'end', 'end-error', 'error-boundary']);


/** A node id in today's rule (`nd-<statement>-<slot>`) that the map does not use yet. */
function freeId(sk: ProcessSkeleton, statementIndex: number): string {
  let slot = 0;
  while (sk.nodes.some((n) => n.id === `nd-${statementIndex}-${slot}`)) slot += 1;
  return `nd-${statementIndex}-${slot}`;
}

/** Renames a node everywhere the skeleton names it. */
function renameNode(sk: ProcessSkeleton, from: string, to: string): void {
  if (from === to) return;
  for (const n of sk.nodes) {
    if (n.id === from) n.id = to;
    if (!n.detail) continue;
    for (const [k, v] of Object.entries(n.detail)) {
      if (v === from) n.detail[k] = to;
      else if (Array.isArray(v) && v.includes(from)) n.detail[k] = v.map((x) => (x === from ? to : x));
    }
  }
  for (const l of sk.lanes) l.nodeIds = l.nodeIds.map((x) => (x === from ? to : x));
  for (const r of sk.luw.registrations) if (r.nodeId === from) r.nodeId = to;
  for (const e of sk.edges) { if (e.from === from) e.from = to; if (e.to === from) e.to = to; }
  for (const g of sk.regions) { if (g.entryNodeId === from) g.entryNodeId = to; if (g.endNodeId === from) g.endNodeId = to; }
}

/**
 * Takes `x` out of the flow: every way into it is joined to every way out of it. The way in keeps its kind and
 * condition (an arm stays an arm); an unconditional way in takes the way out's. Returns false, and changes nothing, when
 * `x` has no way out or carries a boundary event (taking it out would end a path or orphan the boundary).
 */
function bypass(sk: ProcessSkeleton, id: string): boolean {
  const outs = sk.edges.filter((e) => e.from === id);
  if (!outs.length || outs.some((e) => e.kind === 'boundary')) return false;
  if (sk.regions.some((g) => g.endNodeId === id)) return false;
  // A plane whose start was folded away begins at its first step: it then begins at the next one.
  const entryOf = sk.regions.filter((g) => g.entryNodeId === id);
  if (entryOf.length && outs.length !== 1) return false;
  for (const g of entryOf) g.entryNodeId = outs[0].to;
  const ins = sk.edges.filter((e) => e.to === id);
  const joined: SkeletonEdge[] = [];
  for (const i of ins) {
    for (const o of outs) {
      if (o.to === id || i.from === id) continue;
      const carries = i.kind !== 'sequence' || !!i.condition;
      const e: SkeletonEdge = carries
        ? { ...i, to: o.to }
        : { ...o, from: i.from };
      if (!joined.some((x) => x.from === e.from && x.to === e.to && x.kind === e.kind && x.condition === e.condition)
        && !sk.edges.some((x) => x.from === e.from && x.to === e.to && x.kind === e.kind && x.condition === e.condition)) joined.push(e);
    }
  }
  sk.edges = [...sk.edges.filter((e) => e.from !== id && e.to !== id), ...joined];
  sk.nodes = sk.nodes.filter((n) => n.id !== id);
  return true;
}

/**
 * B7, today's shape (owner 26.11.2026: "Lesbarkeit in today ist deutlich besser" — today's map is the readability
 * reference; agreement with the case book does not justify a harder map). Engine 4 keeps what it reads; what it draws
 * follows today's map of the same source (`today`), statement by statement:
 *
 *   1. **A run switch is a condition on its step, not an arm.** Engine 4 draws the way past a guarded routine
 *      (`CHECK p_file IS NOT INITIAL` as its first statement) as a second arm (`guard-skip`); today writes the switch on
 *      the flow into the call and draws no arm past it. The arm goes; the routine keeps its guard.
 *   2. **Levels as today.** A call takes today's shape on its statement: a level where today opens one (today's kind),
 *      a step without a level where today draws one (`ADD_LOG`, a call drawn by its effect), nothing where today draws
 *      nothing (an effect-free helper such as `BUILD_FIELDCATALOG`, `PREPARE_ORDER_DATA`). A level no call opens any
 *      more goes, with everything in it.
 *   3. **Steps as today.** A message (`E001`, `W003`), an authorization object (`M_BANF_EKG`) or a list line (`WRITE`)
 *      is a step only where today draws one of that kind on the statement; a list output today draws one statement
 *      apart (`FORMAT` against `WRITE`) is the same step, with today's name. A `MESSAGE … TYPE 'E'` is its end event,
 *      as today.
 *   4. **No empty level.** A level that holds nothing between its start and its end after 2 and 3 is not opened; a
 *      loop whose body draws nothing is one step with the loop marker (2.17 (b)), never an arrow back onto itself.
 *   5. **Error boundaries as today** on a `CALL FUNCTION … EXCEPTIONS` whose return code is read next, so B2 folds the
 *      check behind it as today's fold does.
 *   6. **One end per plane** where today has one: an end engine 4 draws where today's flow runs on to the normal end
 *      (a `RETURN` with nothing after it, a call that never comes back) is that normal end.
 *   7. **No decision without a consequence**: a decision none of whose arms draws anything, and which today does not
 *      draw either, is taken out of the flow.
 */
function todaysShape(sk: ProcessSkeleton, today: ProcessSkeleton, statements: readonly AbapStatement[]): ProcessSkeleton {
  // 1. Run switches.
  sk.edges = sk.edges.filter((e) => (e.reason as string | undefined) !== 'guard-skip');
  const todayAt = new Map<number, SkeletonNode[]>();
  for (const n of today.nodes) if (n.anchor) (todayAt.get(n.anchor.statementIndex) ?? todayAt.set(n.anchor.statementIndex, []).get(n.anchor.statementIndex)!).push(n);
  const todayRegions = new Set(today.regions.map((g) => g.key.toUpperCase()));
  // 2. Levels: every call (a node that opens a routine's plane, not a loop's) in today's shape.
  for (const n of [...sk.nodes]) {
    if (!n.expandsTo || n.kind === 'loop' || !n.anchor) continue;
    const twin = (todayAt.get(n.anchor.statementIndex) ?? []).find((t) => !NOT_A_STEP.has(t.kind) && t.kind !== 'loop');
    if (twin && twin.expandsTo && todayRegions.has(n.expandsTo.toUpperCase())) {
      if (twin.kind !== n.kind) n.detail = { ...structuredClone(twin.detail ?? {}), ...(n.detail ?? {}) };
      n.kind = twin.kind;
      // A level today draws collapsed (a one-step routine: the call is the step, the level opens on demand) is collapsed.
      if (twin.collapsed !== undefined) n.collapsed = twin.collapsed;
      continue;
    }
    if (twin) {
      n.detail = { ...structuredClone(twin.detail ?? {}), ...(n.detail ?? {}) };
      n.kind = twin.kind;
      n.label = twin.label;
      // Today's second range (the routine's definition behind a helper call) goes with today's kind.
      if (twin.anchor?.secondary && n.anchor && !n.anchor.secondary) n.anchor.secondary = { ...twin.anchor.secondary };
      delete n.expandsTo;
      if (n.detail) delete n.detail.subProcess;
      continue;
    }
    if (!bypass(sk, n.id)) { n.kind = 'task'; delete n.expandsTo; }
  }
  const dropOrphans = () => {
    for (let moved = true; moved;) {
      moved = false;
      const opened = new Set(sk.nodes.filter((n) => n.expandsTo).map((n) => n.expandsTo!));
      // A routine today draws as an entry of its own (a function module the source also calls, D1) is not dropped with
      // its call's level: it becomes the entry it is today.
      for (const g of sk.regions) {
        if (g.kind === 'entry' || opened.has(g.key) || g.multiInstance || !g.anchor) continue;
        const t = today.regions.find((r) => r.kind === 'entry' && r.anchor?.lineStart === g.anchor!.lineStart);
        if (!t || sk.regions.some((r) => r.key === t.key)) continue;
        g.kind = 'entry';
        if (t.runtimeRank !== undefined) g.runtimeRank = t.runtimeRank;
        renameRegions(sk, new Map([[g.key, t.key]]));
        if (!sk.entries.includes(t.key)) sk.entries.push(t.key);
      }
      const gone = new Set(sk.regions.filter((g) => g.kind !== 'entry' && !opened.has(g.key)).map((g) => g.key));
      if (!gone.size) break;
      const ids = new Set(sk.nodes.filter((n) => gone.has(n.region)).map((n) => n.id));
      sk.nodes = sk.nodes.filter((n) => !ids.has(n.id));
      sk.edges = sk.edges.filter((e) => !ids.has(e.from) && !ids.has(e.to));
      sk.regions = sk.regions.filter((g) => !gone.has(g.key));
      moved = true;
    }
  };
  dropOrphans();
  // 3. Steps: output, plain task and a message's dialog box only where today draws that kind on the statement, or a
  //    list output beside it; a step today draws in another kind takes today's kind.
  const at = (n: SkeletonNode) => n.anchor?.statementIndex ?? -1;
  const pairedToday = new Set<string>();
  for (const n of sk.nodes) {
    if (!STEP_KINDS_TODAY_DECIDES.has(n.kind) || n.expandsTo) continue;
    const t = (todayAt.get(at(n)) ?? []).find((x) => x.kind === n.kind);
    if (t) pairedToday.add(t.id);
  }
  const todayStep = (n: SkeletonNode) => (todayAt.get(at(n)) ?? []).find((x) => !NOT_A_STEP.has(x.kind) && x.kind !== 'loop' && !x.expandsTo);
  // A `SELECT … ENDSELECT` loop without a level of its own is the read today draws (a read that iterates, 2.17 (b)),
  // not a loop named "SELECT".
  for (const n of sk.nodes) {
    if (n.kind !== 'loop' || n.expandsTo || !n.anchor) continue;
    const t = todayStep(n);
    if (!t || (todayAt.get(at(n)) ?? []).some((x) => x.kind === 'loop')) continue;
    n.kind = t.kind;
    n.label = t.label;
    n.detail = { ...structuredClone(t.detail ?? {}) };
  }
  for (const n of [...sk.nodes].sort((a, b) => at(a) - at(b))) {
    if (NOT_A_STEP.has(n.kind) || n.kind === 'loop' || n.expandsTo) continue;
    // A step today draws on the same statement in another kind (a dialog box as a user task, an upload as an output):
    // today's kind and name.
    const other = (todayAt.get(at(n)) ?? []).some((x) => x.kind === n.kind) ? undefined : todayStep(n);
    if (other) { n.kind = other.kind; n.label = other.label; n.detail = { ...structuredClone(other.detail ?? {}), ...(n.detail ?? {}) }; continue; }
    // A helper engine 4 folds where today opens the routine as a level: today's step, without the level engine 4 has
    // nothing to fill with.
    const level = n.detail?.helperCall === true ? (todayAt.get(at(n)) ?? []).find((x) => x.expandsTo && !NOT_A_STEP.has(x.kind) && x.kind !== 'loop') : undefined;
    if (level) { n.kind = level.kind; n.label = level.label; n.detail = { ...structuredClone(level.detail ?? {}), helperCall: true }; continue; }
    // A helper call today does not draw that carries a CATCH boundary (B3 hung it on the protected part's last call):
    // the boundary goes where today hangs it, so the call can leave the map as today's does.
    if (n.detail?.helperCall === true && !(todayAt.get(at(n)) ?? []).length) {
      for (const e of sk.edges.filter((x) => x.from === n.id && x.kind === 'boundary')) {
        const b = sk.nodes.find((x) => x.id === e.to);
        const tb = b?.anchor ? (todayAt.get(b.anchor.statementIndex) ?? []).find((x) => x.kind === 'error-boundary') : undefined;
        const th = tb ? today.nodes.find((x) => x.id === tb.detail?.attachedTo) : undefined;
        const host = th?.anchor ? sk.nodes.find((x) => x.kind === th.kind && x.anchor?.statementIndex === th.anchor!.statementIndex) : undefined;
        if (b && tb && !th) {
          // Today hangs it on what entered the TRY (CR-07: the protected part draws no step): so does engine 4.
          const into = sk.edges.filter((x) => x.to === n.id).map((x) => x.from);
          if (!into.length) continue;
          sk.edges = sk.edges.filter((x) => x !== e);
          for (const from of into) sk.edges.push({ ...e, from });
          b.detail = { ...(b.detail ?? {}), attachedTo: '' };
          continue;
        }
        if (!b || !host) continue;
        e.from = host.id;
        b.detail = { ...(b.detail ?? {}), attachedTo: host.id };
      }
    }
    const dialogMessage = n.kind === 'user-task' && /^MESSAGE\b/i.test(statements[at(n)]?.text ?? '');
    if (!STEP_KINDS_TODAY_DECIDES.has(n.kind) && !dialogMessage) continue;
    if ((todayAt.get(at(n)) ?? []).some((x) => x.kind === n.kind)) continue;
    // A list output today anchors one statement apart: the same step, today's name.
    const beside = n.kind === 'output'
      ? today.nodes.find((t) => t.kind === 'output' && !t.expandsTo && !pairedToday.has(t.id) && t.region.toUpperCase() === n.region.toUpperCase()
        && t.anchor && !(todayAt.get(at(n)) ?? []).length && Math.abs(t.anchor.statementIndex - at(n)) <= 2 && !sk.nodes.some((x) => x !== n && x.anchor?.statementIndex === t.anchor!.statementIndex))
      : undefined;
    if (beside) {
      // Today's step: its name, and its statement (a plain name is read from the statement the step stands on).
      pairedToday.add(beside.id);
      n.label = beside.label;
      n.anchor = { ...beside.anchor! };
      n.detail = { ...(n.detail ?? {}), ...structuredClone(beside.detail ?? {}) };
      renameNode(sk, n.id, freeId(sk, beside.anchor!.statementIndex));
      continue;
    }
    bypass(sk, n.id);
  }
  // 5 (before 7, so the check behind the call stays B2's to fold). The error boundary today's walk hangs on a `CALL FUNCTION … EXCEPTIONS` whose return code the next statement
  //    reads: hung on engine 4's step of the same statement, so B2 folds the check behind it as today's fold does
  //    (the double drawing: the boundary takes the error arm, the gateway goes).
  for (const b of today.nodes) {
    if (b.kind !== 'error-boundary' || b.detail?.foldedGateway || !Array.isArray(b.detail?.exceptions)) continue;
    const host = today.nodes.find((t) => t.id === b.detail?.attachedTo);
    if (!host?.anchor) continue;
    const step = sk.nodes.find((n) => n.anchor?.statementIndex === host.anchor!.statementIndex && !NOT_A_STEP.has(n.kind) && n.kind !== 'loop');
    if (!step || sk.nodes.some((n) => n.kind === 'error-boundary' && n.detail?.attachedTo === step.id)) continue;
    const outs = sk.edges.filter((e) => e.from === step.id);
    const gateway = outs.length === 1 ? sk.nodes.find((n) => n.id === outs[0].to && n.kind === 'gateway') : undefined;
    if (!gateway) continue;
    const id = freeId(sk, host.anchor.statementIndex);
    sk.nodes.push({ id, kind: 'error-boundary', label: b.label, anchor: b.anchor ? { ...b.anchor } : null, region: step.region, container: step.container, detail: { ...structuredClone(b.detail), attachedTo: step.id } });
    sk.edges.push({ from: step.id, to: id, kind: 'boundary', condition: '' }, { from: id, to: gateway.id, kind: 'sequence', condition: '' });
  }
  // 7 (before 4, a level holding only such a decision is then empty). A decision none of whose arms draws anything (every arm leads to the same node) and that today does not draw
  //    either is no decision for a reader (owner 25.11.2026: arms that only set fields). Taken out of the flow. One
  //    today draws stays: the risk rules of the 1,000-line example are such decisions, and a reader looks for them.
  for (const g of [...sk.nodes]) {
    // Today draws it as a decision, or as the boundary its technical check folded into (2.15): it stays, and B2 folds it.
    if (g.kind !== 'gateway' || !g.anchor || (todayAt.get(g.anchor.statementIndex) ?? []).some((t) => t.kind === 'gateway' || (t.kind === 'error-boundary' && !!t.detail?.foldedGateway))) continue;
    const outs = sk.edges.filter((e) => e.from === g.id);
    if (outs.length < 2 || new Set(outs.map((e) => e.to)).size !== 1 || outs[0].to === g.id) continue;
    // The return-code check behind a boundary (5) is B2's to fold, as today does.
    if (sk.edges.some((e) => e.to === g.id && sk.nodes.find((x) => x.id === e.from)?.kind === 'error-boundary')) continue;
    const to = outs[0].to;
    for (const e of sk.edges) if (e.to === g.id) e.to = to;
    sk.edges = sk.edges.filter((e) => e.from !== g.id);
    sk.nodes = sk.nodes.filter((n) => n.id !== g.id);
    for (const r of sk.regions) if (r.entryNodeId === g.id) r.entryNodeId = to;
  }
  // 4, loops. A loop whose body draws nothing is one step with the loop marker (2.17 (b)), not a step with an arrow back onto
  //    itself ("Next row" drawn over its own shape).
  for (const n of sk.nodes) {
    if (n.kind !== 'loop' || n.expandsTo || !sk.edges.some((e) => e.from === n.id && e.to === n.id)) continue;
    sk.edges = sk.edges.filter((e) => !(e.from === n.id && e.to === n.id));
    for (const e of sk.edges) if (e.from === n.id && e.kind === 'default') { e.kind = 'sequence'; e.condition = ''; }
    n.detail = { ...(n.detail ?? {}), multiInstance: true };
  }
  // 4, levels. Empty levels.
  // A call that cannot be taken out of the flow stays a step without a level.
  for (;;) {
    const empty = sk.regions.filter((g) => g.kind !== 'entry' && !sk.nodes.some((n) => n.region === g.key && n.kind !== 'start' && n.kind !== 'end'));
    if (!empty.length) break;
    for (const g of empty) {
      // A loop whose body draws nothing is one step with the loop marker, as today (2.17 (b)).
      if (g.multiInstance) {
        for (const loop of sk.nodes.filter((n) => n.expandsTo === g.key)) delete loop.expandsTo;
        continue;
      }
      for (const call of sk.nodes.filter((n) => n.expandsTo === g.key)) {
        // Today draws the call as a step (its routine only sets fields, a decision engine 4 does not draw): the step
        // stays, without a level (`DERIVE_CUSTOMER_RISK`). Otherwise the call goes.
        const kept = call.anchor ? todayStep(call) ?? (todayAt.get(call.anchor.statementIndex) ?? []).find((t) => t.expandsTo && !NOT_A_STEP.has(t.kind)) : undefined;
        if (kept || !bypass(sk, call.id)) {
          if (kept) { call.kind = kept.kind; call.label = kept.label; } else call.kind = 'task';
          delete call.expandsTo;
          if (call.detail) delete call.detail.subProcess;
        }
      }
    }
    dropOrphans();
  }
  // 6. Ends as today: an end engine 4 draws where today's flow goes on to the plane's normal end (a `RETURN` with
  //    nothing drawn after it, a call whose routine never comes back) is that normal end — one end, as today.
  for (const n of [...sk.nodes]) {
    if (n.kind !== 'end' || !n.anchor) continue;
    if ((todayAt.get(n.anchor.statementIndex) ?? []).some((t) => t.kind === 'end')) continue;
    const g = sk.regions.find((x) => x.key === n.region);
    const normal = g && g.endNodeId !== n.id ? sk.nodes.find((x) => x.id === g.endNodeId && x.kind === 'end') : undefined;
    if (!normal) continue;
    for (const e of sk.edges) if (e.to === n.id) e.to = normal.id;
    sk.nodes = sk.nodes.filter((x) => x.id !== n.id);
  }
  // 8. What does not come back, as today (rule 3): a `SUBMIT` without `AND RETURN` or a `LEAVE TO TRANSACTION` is a call
  //    of another program that never returns — today a call activity whose one flow leads to the plane's end, marked
  //    `no-return`. Engine 4 ends the path there (an end event, or a call with no way out): today's call, today's flow.
  for (const t of today.nodes) {
    if (!t.anchor || !today.edges.some((e) => e.from === t.id && e.reason === 'no-return')) continue;
    const n = sk.nodes.find((x) => x.anchor?.statementIndex === t.anchor!.statementIndex && (x.kind === t.kind || x.kind === 'end'));
    if (!n || sk.edges.some((e) => e.from === n.id && e.reason !== 'no-return' && e.kind !== 'boundary')) continue;
    const g = sk.regions.find((x) => x.key === n.region);
    if (n.kind === 'end') {
      if (g?.endNodeId === n.id) continue;
      n.kind = t.kind;
      n.label = t.label;
      n.detail = { ...structuredClone(t.detail ?? {}) };
    }
    let end = g ? sk.nodes.find((x) => x.id === g.endNodeId && x.kind === 'end') : undefined;
    if (!end && g) {
      // The call was the plane's only way out: the plane gets today's normal end.
      const te = today.nodes.find((x) => x.id === today.regions.find((r) => r.key.toUpperCase() === g.key.toUpperCase())?.endNodeId);
      if (te?.anchor) {
        end = { id: freeId(sk, te.anchor.statementIndex), kind: 'end', label: te.label, anchor: { ...te.anchor }, region: g.key, container: n.container, ...(te.detail ? { detail: structuredClone(te.detail) } : {}) };
        sk.nodes.push(end);
        g.endNodeId = end.id;
      }
    }
    if (end && !sk.edges.some((e) => e.from === n.id && e.to === end.id)) sk.edges.push({ from: n.id, to: end.id, kind: 'sequence', condition: '', reason: 'no-return' });
  }
  const seen = new Set<string>();
  sk.edges = sk.edges.filter((e) => {
    const k = `${e.from}>${e.to}>${e.kind}>${e.condition}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  sk.entries = sk.entries.filter((k) => sk.regions.some((g) => g.key === k));
  return sk;
}

/* ------------------------------------------------------------------ *
 *  B3 and B4 on engine 4's own reading (before re-anchoring)
 * ------------------------------------------------------------------ */

const NOT_AN_ACTIVITY = new Set(['gateway', 'parallel-gateway', 'loop', 'start', 'end', 'end-error', 'error-boundary']);
const isCall = (n: SkeletonNode) => !!n.expandsTo || ['call-activity', 'call-opaque', 'service-task', 'send-task', 'sub-process', 'transaction'].includes(n.kind);

/**
 * B3, today's `walkTry` (`skeleton/walk/try.ts`) on engine 4's drawing: every `CATCH` is an error boundary event,
 * anchored on the `CATCH`, hanging on the step it guards, and its handler starts there.
 *
 * Engine 4 enters a handler three ways: from a boundary it hung on a call whose callee raises what the `CATCH` takes
 * (pass 5), from a `RAISE` in the protected part (an error end flowing on into the handler), or — nothing routed — from
 * a boundary on the last call of the protected part. Under B3 the step it guards is the call engine 4 found raising,
 * else the last call of the protected part, else its first activity; one boundary per guarded step. A raise in the
 * protected part stays the error end it is and no longer flows on (an end event has no outgoing flow); the boundary
 * carries the failure path. A protected part without an activity hangs the boundary on what entered the `TRY`, as
 * today does. A handler that draws nothing, and `CLEANUP` (which engine 4 does not walk), are left as drawn.
 */
function catchOnStep(sk: ProcessSkeleton, list: readonly Statement[], tree: BlockTree): ProcessSkeleton {
  const byId = new Map(sk.nodes.map((n) => [n.id, n]));
  const at = (n: SkeletonNode, from: number, to: number) => !!n.anchor && n.anchor.statementIndex >= from && n.anchor.statementIndex <= to;
  const drop = new Set<string>();
  for (const b of tree.blocks) {
    if (b.kind !== 'try') continue;
    const body = b.branches[0];
    if (!body) continue;
    const bodyFrom = body.first + 1;
    const bodyTo = body.last;
    for (const br of b.branches.slice(1)) {
      if (br.head === null || list[br.head]?.kind !== 'Catch') continue;
      const handler = new Set(sk.nodes.filter((n) => n.kind !== 'error-boundary' && at(n, br.first + 1, br.last)).map((n) => n.id));
      if (!handler.size) continue;
      const entering = sk.edges.filter((e) => handler.has(e.to) && !handler.has(e.from));
      // Nothing flows in (a step-free TRY in a plane whose start was folded away): the handler still is a path, its
      // boundary still drawn — on the handler's first steps, hung on what the plane has (today's CR-07 rule).
      const targets = entering.length
        ? [...new Set(entering.map((e) => e.to))]
        : [...handler].filter((id) => !sk.edges.some((e) => e.to === id && handler.has(e.from)));
      if (!targets.length) continue;
      const region = byId.get(targets[0])!.region;
      const sources = entering.map((e) => byId.get(e.from)).filter((n): n is SkeletonNode => !!n);
      // The steps it guards: the calls engine 4 hung a boundary on, in source order.
      const guarded = [...new Set(sources.filter((n) => n.kind === 'error-boundary').map((n) => String(n.detail?.attachedTo ?? '')))]
        .map((id) => byId.get(id)).filter((n): n is SkeletonNode => !!n && n.region === region && !NOT_AN_ACTIVITY.has(n.kind))
        .sort((x, y) => (x.anchor?.statementIndex ?? 0) - (y.anchor?.statementIndex ?? 0));
      if (!guarded.length) {
        const steps = sk.nodes.filter((n) => n.region === region && !NOT_AN_ACTIVITY.has(n.kind) && at(n, bodyFrom, bodyTo))
          .sort((x, y) => (x.anchor?.statementIndex ?? 0) - (y.anchor?.statementIndex ?? 0));
        const host = [...steps].reverse().find(isCall) ?? steps[0];
        if (host) guarded.push(host);
      }
      // What entered the TRY: the flows into the protected part's first node from before it.
      let entered: string[] = [];
      if (!guarded.length) {
        const first = sk.nodes.filter((n) => n.region === region && at(n, bodyFrom, bodyTo))
          .sort((x, y) => (x.anchor?.statementIndex ?? 0) - (y.anchor?.statementIndex ?? 0))[0];
        entered = first
          ? sk.edges.filter((e) => e.to === first.id && !at(byId.get(e.from) ?? first, bodyFrom, bodyTo)).map((e) => e.from)
          : sources.filter((n) => n.kind !== 'error-boundary' && n.kind !== 'end-error').map((n) => n.id);
        if (!entered.length && entering.length) continue;
      }
      // Engine 4's ways in are replaced by today's one.
      const gone = new Set(entering);
      sk.edges = sk.edges.filter((e) => !gone.has(e));
      for (const s of sources) {
        if (s.kind === 'error-boundary' && !sk.edges.some((e) => e.from === s.id)) drop.add(s.id);
      }
      const catchText = list[br.head].tokens.slice(1).map((t) => t.text).join(' ') || 'CATCH';
      const anchor = stAnchor(list, br.head);
      const hosts = guarded.length ? guarded.map((g) => g.id) : [null];
      hosts.forEach((host, i) => {
        const id = `b3-${br.head}-${i}`;
        const node: SkeletonNode = { id, kind: 'error-boundary', label: catchText, anchor, region, container: byId.get(targets[0])!.container, detail: { attachedTo: host ?? '', source: 'CATCH' } };
        sk.nodes.push(node);
        byId.set(id, node);
        if (host) sk.edges.push({ from: host, to: id, kind: 'boundary', condition: '' });
        else for (const from of entered) sk.edges.push({ from, to: id, kind: 'boundary', condition: '' });
        for (const to of targets) sk.edges.push({ from: id, to, kind: 'sequence', condition: '' });
      });
    }
  }
  if (drop.size) {
    sk.nodes = sk.nodes.filter((n) => !drop.has(n.id));
    sk.edges = sk.edges.filter((e) => !drop.has(e.from) && !drop.has(e.to));
  }
  return sk;
}

/**
 * B4, today's `walkCheck` (`skeleton/walk/statement.ts`, rule 5) on engine 4's drawing. Engine 4 already leads a failed
 * `CHECK` to the normal end of its block (or back to its loop) and draws no early end for it; what it writes differs:
 * the arm is a `default` flow without words, and an event block's `CHECK` says it leaves a FORM. Under B4 the arm is a
 * `conditional` flow carrying `NOT ( <condition> )` (a `loop-back` inside a loop), its reason names what it leaves —
 * `check-leaves-event`, `check-leaves-form` or `check-leaves-loop` — and the gateway carries today's
 * `detail.source = 'CHECK'` and its condition.
 */
function checkFlow(sk: ProcessSkeleton, list: readonly Statement[]): ProcessSkeleton {
  const byId = new Map(sk.nodes.map((n) => [n.id, n]));
  const regionKind = new Map(sk.regions.map((g) => [g.key, g]));
  for (const g of sk.nodes) {
    if (g.kind !== 'gateway' || g.detail?.check !== true || !g.anchor) continue;
    const s = list[g.anchor.statementIndex];
    const condition = s ? s.tokens.slice(1).map((t) => t.text).join(' ') : g.label;
    g.detail = { ...g.detail, source: 'CHECK', condition };
    const region = regionKind.get(g.region);
    for (const e of sk.edges) {
      if (e.from !== g.id) continue;
      if (e.reason !== 'check-leaves-form' && e.reason !== 'check-leaves-loop') continue;
      e.condition = `NOT ( ${condition} )`;
      // In a multi-instance body (its own plane) the iteration ends at the plane's end.
      if (e.reason === 'check-leaves-loop') {
        e.kind = byId.get(e.to)?.kind === 'loop' ? 'loop-back' : 'conditional';
      } else {
        e.reason = region?.kind === 'entry' ? 'check-leaves-event' : 'check-leaves-form';
        e.kind = 'conditional';
      }
    }
  }
  return sk;
}

/**
 * B1, B5 and B6 (owner 25.11.2026) and the facets of group A that belong to the whole map: which regions are entries
 * and in which order they run, what is not drawn, the notes, the lanes and the LUW — today's, on engine 4's nodes.
 *
 *   - An entry engine 4 opens that today does not (an unperformed FORM or public method beside a real beginning) is
 *     left out with what only it holds; today lists it as not reached. An entry both open keeps today's key, rank and
 *     place in the order.
 *   - Lanes and lane evidence are today's; a lane names the engine 4 nodes on the statements of its nodes.
 *   - Notes are today's, plus engine 4's of a reason today never writes.
 */
function todaysFacets(sk: ProcessSkeleton, today: ProcessSkeleton, c: Engine4Contracts): ProcessSkeleton {
  const norm = (k: string) => k.toUpperCase();
  const todayRegion = new Map(today.regions.map((g) => [norm(g.key), g]));
  // An entry both read, keyed apart: today names a dialog module with its direction (`entry:status_9000 OUTPUT@685`),
  // engine 4 by its name (`entry:STATUS_9000@685`). Same row, same entry.
  const rowOf = (k: string) => /^entry:.*@(\d+)$/.exec(k)?.[1];
  const todayEntryAt = new Map(today.regions.filter((g) => g.kind === 'entry' && rowOf(g.key)).map((g) => [rowOf(g.key)!, g]));
  for (const g of sk.regions) {
    const row = g.kind === 'entry' && !todayRegion.has(norm(g.key)) ? rowOf(g.key) : undefined;
    const t = row ? todayEntryAt.get(row) : undefined;
    if (t && !sk.regions.some((x) => norm(x.key) === norm(t.key))) todayRegion.set(norm(g.key), t);
  }
  const todayEntries = new Set(today.entries.map(norm));
  // B1: entries per today's contract.
  const drop = new Set<string>();
  for (const g of sk.regions) {
    if (g.kind !== 'entry' || !c.entries) continue;
    if (!todayEntries.has(norm(todayRegion.get(norm(g.key))?.key ?? g.key))) drop.add(g.key);
  }
  // A region only a dropped entry reaches goes with it.
  for (let moved = true; moved;) {
    moved = false;
    const reached = new Set<string>();
    for (const n of sk.nodes) if (!drop.has(n.region) && n.expandsTo) reached.add(n.expandsTo);
    for (const g of sk.regions) {
      if (g.kind === 'entry' || drop.has(g.key) || reached.has(g.key)) continue;
      if (sk.nodes.some((n) => n.expandsTo === g.key && drop.has(n.region))) { drop.add(g.key); moved = true; }
    }
  }
  if (drop.size) {
    const gone = new Set(sk.nodes.filter((n) => drop.has(n.region)).map((n) => n.id));
    sk.nodes = sk.nodes.filter((n) => !gone.has(n.id));
    sk.edges = sk.edges.filter((e) => !gone.has(e.from) && !gone.has(e.to));
    sk.regions = sk.regions.filter((g) => !drop.has(g.key));
  }
  // Today's keys, ranks and kinds for the regions both know; B5: today's order of entries.
  const rename = new Map<string, string>();
  for (const g of sk.regions) {
    const t = todayRegion.get(norm(g.key));
    if (!t) continue;
    if (t.key !== g.key) rename.set(g.key, t.key);
    g.label = t.label;
    // What the routine does (`effects`) and its run switch (`guard`) are today's reading of the same routine.
    if (t.effects && !g.effects) g.effects = [...t.effects];
    if (t.guard && !g.guard) g.guard = structuredClone(t.guard);
    if (!c.entries) continue;
    if (t.runtimeRank !== undefined) g.runtimeRank = t.runtimeRank; else delete g.runtimeRank;
  }
  if (rename.size) renameRegions(sk, rename);
  const have = new Set(sk.regions.map((g) => g.key));
  if (c.entries) sk.entries = today.entries.filter((k) => have.has(k));
  // What is not drawn, notes, lanes and LUW: today's.
  sk.notDrawn = structuredClone(today.notDrawn);
  const todaysReasons = new Set(today.notes.map((n) => n.reason));
  // Rule 1: a routine nothing closes (no `ENDFORM`) has no statement to end on. Today draws its end without an anchor,
  // saying why; engine 4 anchors it on the routine's last statement, which reads as if the code said so.
  for (const g of sk.regions) {
    const t = todayRegion.get(norm(g.key));
    const te = t ? today.nodes.find((x) => x.id === t.endNodeId) : undefined;
    const end = sk.nodes.find((x) => x.id === g.endNodeId);
    if (!te || te.anchor || !end || end.kind !== 'end' || sk.nodes.some((x) => x.id === te.id)) continue;
    renameNode(sk, end.id, te.id);
    end.anchor = null;
    end.label = te.label;
    if (te.unanchoredReason) end.unanchoredReason = te.unanchoredReason;
  }
  // A loop level's start and end take today's ids (`nd-<statement>-<slot>`, rule 7) where today draws them: engine 4
  // derives them from the loop's id (`…-s`, `…-e`).
  for (const n of sk.nodes) {
    if (!/-[se]$/.test(n.id) || !n.anchor) continue;
    const t = today.nodes.find((x) => x.kind === n.kind && norm(x.region) === norm(n.region) && x.anchor?.statementIndex === n.anchor!.statementIndex);
    if (t && !sk.nodes.some((x) => x.id === t.id)) renameNode(sk, n.id, t.id);
  }
  // ADR-054: a `RETURN` with nothing drawn after it is the normal end, which stands where the block ends. Engine 4 ends
  // the plane on the `RETURN` itself when nothing else ends it; the normal end goes where today's stands.
  for (const g of sk.regions) {
    const t = todayRegion.get(norm(g.key));
    const te = t ? today.nodes.find((x) => x.id === t.endNodeId) : undefined;
    const end = sk.nodes.find((x) => x.id === g.endNodeId);
    if (!te?.anchor || !end?.anchor || end.kind !== 'end' || te.anchor.statementIndex === end.anchor.statementIndex) continue;
    if (today.nodes.some((x) => x.kind === 'end' && x.anchor?.statementIndex === end.anchor!.statementIndex)) continue;
    end.anchor = { ...te.anchor };
    end.label = te.label;
    if (end.detail) { delete end.detail.early; delete end.detail.exit; }
    if (!sk.nodes.some((x) => x.id === te.id)) renameNode(sk, end.id, te.id);
  }
  // ADR-054 / K5: a level begins at a start event where today's does. Today draws a routine that is one step (its call
  // carries the step, `collapsedFrom`) with a level but no start; engine 4 opens every level with one.
  for (const g of sk.regions) {
    const t = todayRegion.get(norm(g.key));
    if (!t || g.kind === 'entry' || today.nodes.some((x) => x.region === t.key && x.kind === 'start')) continue;
    for (const s of sk.nodes.filter((x) => x.region === g.key && x.kind === 'start')) bypass(sk, s.id);
  }
  // A level's container is the routine as today writes it (`on_end`, not `ON_END`): the BPMN names its pool after it.
  const todaysContainer = new Map<string, string>();
  for (const n of today.nodes) if (n.container && !todaysContainer.has(norm(n.region))) todaysContainer.set(norm(n.region), n.container);
  for (const n of sk.nodes) {
    const k = todaysContainer.get(norm(n.region));
    if (k !== undefined && n.container && k.toUpperCase() === n.container.toUpperCase()) n.container = k;
  }
  // Under B1 the entries are today's, and so is what is said about their triggers: a callback, a user exit or a handler
  // whose trigger today reads from the source is not "not determined" because engine 4 does not read it.
  const entryNote = (reason: string) => c.entries && reason === 'entry-trigger-not-determined';
  sk.notes = [...structuredClone(today.notes), ...sk.notes.filter((n) => !todaysReasons.has(n.reason) && !entryNote(n.reason))];
  // Why a flow runs (`reason`: an early `RETURN`, a `STOP`, a `LEAVE TO SCREEN`, the run order of the event blocks) is
  // today's where the flow joins the same two elements today's does — consumers read it (the Business view's labels,
  // Ask this case, the walk guide).
  const keysOf = (m: ProcessSkeleton) => new Map(m.nodes.map((n) => [n.id, n.anchor ? `${n.kind}@${n.anchor.statementIndex}` : `#${n.id}`]));
  const keys = new Map<ProcessSkeleton, Map<string, string>>([[today, keysOf(today)], [sk, keysOf(sk)]]);
  const statementKey = (m: ProcessSkeleton, id: string) => keys.get(m)!.get(id) ?? `#${id}`;
  // B5: the hand-over from one reporting event block to the next (`runtime-order`, a `STOP` into END-OF-SELECTION) is
  // the language's run order, which today's `chainReportEvents` writes: an `EXIT` or `RETURN` in START-OF-SELECTION
  // ends the run, a `STOP` goes on with END-OF-SELECTION. Today's hand-overs, between the elements both draw.
  if (c.entries) {
    const chain = (m: ProcessSkeleton, e: SkeletonEdge) => e.reason === 'runtime-order'
      || (e.reason === 'stop' && m.nodes.find((n) => n.id === e.from)?.region !== m.nodes.find((n) => n.id === e.to)?.region);
    const edgeKey = (m: ProcessSkeleton, e: SkeletonEdge) => `${statementKey(m, e.from)}>${statementKey(m, e.to)}`;
    const todays = today.edges.filter((e) => chain(today, e));
    const wanted = new Set(todays.map((e) => edgeKey(today, e)));
    sk.edges = sk.edges.filter((e) => !chain(sk, e) || wanted.has(edgeKey(sk, e)));
    const idAt = new Map<string, string>();
    for (const [id, k] of keys.get(sk)!) if (!k.startsWith('#') && !idAt.has(k)) idAt.set(k, id);
    const have = new Set(sk.edges.filter((e) => chain(sk, e)).map((e) => edgeKey(sk, e)));
    for (const e of todays) {
      const from = idAt.get(statementKey(today, e.from));
      const to = idAt.get(statementKey(today, e.to));
      if (!from || !to || have.has(edgeKey(today, e))) continue;
      sk.edges.push({ ...structuredClone(e), from, to });
      have.add(edgeKey(today, e));
    }
  }
  // The kind of a flow (`loop-back`, `conditional`, `default`) and its words are today's where today joins the same two
  // elements by exactly one flow: an `ENDSELECT` loop's way back is a loop-back, not a sequence, as today draws it.
  {
    const between = new Map<string, SkeletonEdge[]>();
    for (const e of today.edges) {
      const k = `${statementKey(today, e.from)}>${statementKey(today, e.to)}`;
      (between.get(k) ?? between.set(k, []).get(k)!).push(e);
    }
    const ours = new Map<string, number>();
    for (const e of sk.edges) { const k = `${statementKey(sk, e.from)}>${statementKey(sk, e.to)}`; ours.set(k, (ours.get(k) ?? 0) + 1); }
    for (const e of sk.edges) {
      const k = `${statementKey(sk, e.from)}>${statementKey(sk, e.to)}`;
      const t = between.get(k);
      if (!t || e.kind === 'boundary') continue;
      // Only where each side has one flow: with several (a `CHECK` in a loop, both arms back to the loop) engine 4's
      // kinds stand — today's `loop-back` on the passing arm costs the case book ten arrows on wave 3 for the same
      // arrow on the map (measured 13.12.2026, learn halves).
      const same = t.length === 1 && ours.get(k) === 1 ? t[0] : undefined;
      if (!same || same.kind === 'boundary') continue;
      // An arm keeps its words: today's flow without words between the same two elements is another flow (today's
      // decision there has another shape), and taking it would leave the decision with two arms that read the same.
      if (e.condition && !same.condition) continue;
      e.kind = same.kind;
      e.condition = same.condition;
      if (same.reason) e.reason = same.reason;
    }
  }
  const todaysReason = new Map<string, SkeletonEdge['reason']>();
  for (const e of today.edges) if (e.reason) todaysReason.set(`${statementKey(today, e.from)}>${statementKey(today, e.to)}>${e.condition}`, e.reason);
  for (const e of sk.edges) {
    if (e.reason) continue;
    const r = todaysReason.get(`${statementKey(sk, e.from)}>${statementKey(sk, e.to)}>${e.condition}`);
    if (r) e.reason = r;
  }
  // Rule 7, ids as today: two elements on one statement take today's slots (`nd-<statement>-<slot>`), so an element both
  // engines draw keeps its id — a stored naming, a quote or a link that names it finds it under 3.6.0 as under 3.5.x.
  {
    const target = new Map<string, string>();
    for (const t of today.nodes) {
      if (!t.anchor) continue;
      const n = sk.nodes.find((x) => x.kind === t.kind && x.anchor?.statementIndex === t.anchor!.statementIndex
        && (x.kind !== 'start' && x.kind !== 'end' ? true : norm(x.region) === norm(t.region)) && !target.has(x.id));
      if (n && n.id !== t.id && ![...target.values()].includes(t.id)) target.set(n.id, t.id);
    }
    const kept = new Set(sk.nodes.filter((n) => !target.has(n.id)).map((n) => n.id));
    const moves = [...target].filter(([, to]) => !kept.has(to));
    moves.forEach(([from], i) => renameNode(sk, from, `__e4slot${i}`));
    moves.forEach(([, to], i) => renameNode(sk, `__e4slot${i}`, to));
    if (moves.length) for (const k of [today, sk]) keys.set(k, keysOf(k));
  }
  const byStatement = new Map<string, string>();
  for (const n of sk.nodes) if (n.anchor) byStatement.set(`${n.kind}@${n.anchor.statementIndex}`, n.id);
  const twinOf = new Map<string, string>();
  for (const n of today.nodes) {
    const id = n.anchor ? byStatement.get(`${n.kind}@${n.anchor.statementIndex}`) : undefined;
    if (id) twinOf.set(n.id, id);
  }
  if (c.lanes) {
    sk.lanes = today.lanes.map((l) => ({ ...structuredClone(l), nodeIds: l.nodeIds.map((id) => twinOf.get(id)).filter((x): x is string => !!x) }));
    sk.laneEvidence = structuredClone(today.laneEvidence);
  }
  sk.luw = structuredClone(today.luw);
  for (const r of sk.luw.registrations) r.nodeId = r.nodeId ? twinOf.get(r.nodeId) ?? null : null;
  // Today's order: an element both draw stands where today's stands, one only engine 4 draws right after the element
  // before it. The order carries no meaning, but the BPMN file, the walk and every list a reader sees follow it.
  const inTodaysOrder = <T>(xs: T[], todayIndex: (x: T) => number | undefined): T[] => {
    let last = -1;
    const keyed = xs.map((x, i) => {
      const t = todayIndex(x);
      if (t !== undefined) last = t;
      return { x, k: t ?? last + 0.5, i };
    });
    return keyed.sort((a, b) => a.k - b.k || a.i - b.i).map((y) => y.x);
  };
  const nodeIndex = new Map<string, number>();
  today.nodes.forEach((n, i) => { const id = twinOf.get(n.id); if (id && !nodeIndex.has(id)) nodeIndex.set(id, i); });
  sk.nodes = inTodaysOrder(sk.nodes, (n) => nodeIndex.get(n.id));
  const edgeIndex = new Map<string, number>();
  today.edges.forEach((e, i) => { const k = `${statementKey(today, e.from)}>${statementKey(today, e.to)}>${e.condition}`; if (!edgeIndex.has(k)) edgeIndex.set(k, i); });
  sk.edges = inTodaysOrder(sk.edges, (e) => edgeIndex.get(`${statementKey(sk, e.from)}>${statementKey(sk, e.to)}>${e.condition}`));
  sk.anchoredNodes = sk.nodes.filter((n) => n.anchor).length;
  sk.unanchoredNodes = sk.nodes.length - sk.anchoredNodes;
  return sk;
}

/** A condition in today's spelling: engine 4 joins tokens with blanks, today writes `sy-subrc`, `cls=>c`, `ref->m`. */
function spelled(condition: string): string {
  return condition.replace(/([\w>)\]]) - (?=[\w<(])/g, '$1-').replace(/ ?(=>|->|~) ?/g, '$1').replace(/\[ \]/g, '[]').replace(/([\w>]) \[\]/g, '$1[]');
}

/**
 * Today's contracts on engine 4's drawing (owner 25.11.2026: "keep today's contracts, make engine 4 meet them").
 * Each step is one of today's passes run on engine 4's graph, or the same rule written for it; listed in
 * `docs/design/engine4-go-live.md`, "Today's contracts".
 */
function todaysContracts(sk: ProcessSkeleton, today: ProcessSkeleton, statements: readonly AbapStatement[], c: Engine4Contracts): ProcessSkeleton {
  for (const e of sk.edges) if (e.condition) e.condition = spelled(e.condition);
  // Rule 6: a condition is the source's words. An `ELSE` or `WHEN OTHERS` arm has none (today writes ''); engine 4
  // wrote 'else' and 'OTHERS'. 'else' read as a condition nobody wrote: it kept B2 from seeing the arm as the bare other
  // half of a return-code check, and named the decision "… or else?" with an "Else" arm; 'OTHERS' put "Others" on the
  // map where today says "Other".
  for (const e of sk.edges) if (/^else$/i.test(e.condition.trim()) || (e.kind === 'default' && /^others$/i.test(e.condition.trim()))) e.condition = '';
  for (const n of sk.nodes) if (typeof n.detail?.condition === 'string') n.detail.condition = spelled(n.detail.condition);
  if (c.readable) todaysShape(sk, today, statements);
  if (!c.technicalFold) return sk;
  // B2: a purely technical gateway (the sy-subrc check after a call) folds into its call (`foldTechnicalGateways`).
  const graph = new SkeletonGraph();
  graph.nodes = sk.nodes;
  graph.edges = sk.edges;
  graph.regions = sk.regions;
  graph.notes = sk.notes;
  foldTechnicalGateways(graph, { reads350: true });
  sk.nodes = graph.nodes;
  sk.edges = graph.edges;
  sk.regions = graph.regions;
  sk.notes = graph.notes;
  sk.anchoredNodes = sk.nodes.filter((n) => n.anchor).length;
  sk.unanchoredNodes = sk.nodes.length - sk.anchoredNodes;
  return sk;
}

/**
 * Labels in today's rule (rule 6 of `skeleton/graph.ts`). Every consumer reads them — the technical BPMN names, the
 * plain names of the Business view (`plain-language.ts` parses `IF …`, table names, routine names), the naming a
 * model wrote against `technicalName` — so engine 4 keeps today's words and changes only what is drawn:
 *
 *   - a node today's builder draws with the same kind on the same statement takes today's label;
 *   - a region today knows by the same key takes today's label, and its start and end are labelled after it;
 *   - otherwise a gateway is its statement as written, a loop the table it runs over (else its keyword), a start or an
 *     end its region's label. Any other node keeps engine 4's label.
 */
function relabel(sk: ProcessSkeleton, today: ProcessSkeleton, statements: readonly AbapStatement[]): ProcessSkeleton {
  // Two starts or ends can stand on one statement (a loop level's end on the plane's last `ENDLOOP`): the twin is the
  // one of the same level, else the first.
  const byStatement = new Map<string, string>();
  const twin = new Map<string, SkeletonNode>();
  const level = (k: string) => k.toUpperCase();
  for (const n of today.nodes) {
    if (!n.anchor) continue;
    const k = `${n.kind}@${n.anchor.statementIndex}`;
    if (!twin.has(k)) { byStatement.set(k, n.label); twin.set(k, n); }
    twin.set(`${k}@${level(n.region)}`, n);
  }
  const twinOf = (n: SkeletonNode) => {
    if (!n.anchor) return undefined;
    const k = `${n.kind}@${n.anchor.statementIndex}`;
    if (n.kind === 'start' || n.kind === 'end') {
      const same = twin.get(`${k}@${level(n.region)}`);
      if (same) return same;
      // Of several, never one that belongs to another level.
      return today.nodes.filter((x) => x.kind === n.kind && x.anchor?.statementIndex === n.anchor!.statementIndex).length > 1 ? undefined : twin.get(k);
    }
    return twin.get(k);
  };
  // The facets today's reading attaches to a node engine 4 draws as well (same kind, same statement): the trigger of a
  // start, the early end, the loop kind, the second range of a PERFORM or macro, the token the evidence begins at.
  // Engine 4's own detail wins where both say something.
  for (const n of sk.nodes) {
    const t = twinOf(n);
    if (!t) continue;
    if (t.detail) n.detail = { ...t.detail, ...(n.detail ?? {}) };
    if (t.collapsed !== undefined) n.collapsed = t.collapsed;
    if (t.anchor && n.anchor) {
      n.anchor.tokenOffset = t.anchor.tokenOffset;
      // The range of a step today draws over several statements (a list run, a file step with its `CLOSE DATASET`,
      // ADR-066) is today's: the step stands on the same statement and covers what today's covers.
      if (t.anchor.lineStart === n.anchor.lineStart && t.anchor.lineEnd > n.anchor.lineEnd) n.anchor.lineEnd = t.anchor.lineEnd;
      if (t.anchor.secondary && !n.anchor.secondary) n.anchor.secondary = { ...t.anchor.secondary };
    }
  }
  const regionLabel = new Map(today.regions.map((g) => [g.key, g.label]));
  for (const g of sk.regions) g.label = regionLabel.get(g.key) ?? g.label;
  const ownRegion = new Map(sk.regions.map((g) => [g.key, g.label]));
  const text = (i: number) => snippet(statements[i]?.text ?? '');
  for (const n of sk.nodes) {
    const kept = twinOf(n)?.label;
    if (kept !== undefined) { n.label = kept; continue; }
    if ((n.kind === 'start' || n.kind === 'end') && ownRegion.has(n.region) && !(n.detail?.loopLevel)) { n.label = ownRegion.get(n.region)!; continue; }
    if (!n.anchor) continue;
    if (n.kind === 'gateway') n.label = text(n.anchor.statementIndex);
    else if (n.kind === 'loop') {
      const st = statements[n.anchor.statementIndex];
      const m = st ? /^LOOP\s+AT\s+(?:GROUP\s+)?([^\s.]+)/i.exec(st.text) : null;
      n.label = m ? m[1].replace(/\[\]$/, '') : st?.keyword || n.label;
    }
  }
  // A loop plane's start and end carry the table as the loop does.
  for (const n of sk.nodes) {
    if (!(n.kind === 'start' || n.kind === 'end')) continue;
    const g = sk.regions.find((x) => x.key === n.region);
    if (g?.multiInstance) n.label = g.label;
  }
  for (const g of sk.regions) {
    if (!g.multiInstance) continue;
    const loop = sk.nodes.find((n) => n.expandsTo === g.key && n.kind === 'loop');
    if (loop && !regionLabel.has(g.key)) {
      g.label = loop.label;
      for (const n of sk.nodes) if (n.region === g.key && (n.kind === 'start' || n.kind === 'end')) n.label = loop.label;
    }
  }
  return sk;
}

/**
 * Node ids in today's rule (`skeleton/graph.ts`): `nd-<statement>-<slot>`, the statement numbered by today's reader.
 * L6 numbers by its own statements (and an object prefix upload-wide); the ids are renamed everywhere a node is named.
 * A node without an anchor keeps its id; a node L6 derived from another (`<id>-s`, `<id>-e` of a loop plane) follows it.
 */
function renumber(sk: ProcessSkeleton): ProcessSkeleton {
  const rename = new Map<string, string>();
  const used = new Set<string>();
  for (const n of sk.nodes) {
    if (!n.anchor || /-[se]$/.test(n.id)) continue;
    let slot = 0;
    let id = `nd-${n.anchor.statementIndex}-${slot}`;
    while (used.has(id)) id = `nd-${n.anchor.statementIndex}-${++slot}`;
    used.add(id);
    rename.set(n.id, id);
  }
  for (const n of sk.nodes) {
    const m = /^(.*)-([se])$/.exec(n.id);
    if (m && rename.has(m[1])) rename.set(n.id, `${rename.get(m[1])}-${m[2]}`);
    else if (!rename.has(n.id)) { rename.set(n.id, n.id); }
  }
  // A kept id could collide with a renamed one: keep it apart.
  for (const n of sk.nodes) if (rename.get(n.id) === n.id && [...rename].some(([k, v]) => v === n.id && k !== n.id)) rename.set(n.id, `${n.id}-e4`);
  const to = (id: string) => rename.get(id) ?? id;
  for (const n of sk.nodes) {
    n.id = to(n.id);
    if (n.detail) {
      for (const [k, v] of Object.entries(n.detail)) {
        if (typeof v === 'string' && rename.has(v)) n.detail[k] = to(v);
        else if (Array.isArray(v) && v.some((x) => rename.has(x))) n.detail[k] = v.map(to);
      }
    }
  }
  for (const e of sk.edges) { e.from = to(e.from); e.to = to(e.to); }
  for (const g of sk.regions) {
    g.endNodeId = to(g.endNodeId);
    if (g.entryNodeId) g.entryNodeId = to(g.entryNodeId);
  }
  for (const l of sk.lanes) l.nodeIds = l.nodeIds.map(to);
  for (const r of sk.luw.registrations) if (r.nodeId) r.nodeId = to(r.nodeId);
  return sk;
}

/**
 * The objects to draw: an object whose every row another object already holds is left out. A joined source names an
 * include once, but L3 reads an include that is an object of its own (a class pool, a program) both as part of the
 * program that includes it and as itself; drawn twice, its routines would stand on the map twice.
 */
function drawnObjects(objects: readonly ObjectReading[]): ObjectReading[] {
  const rows = objects.map((o) => new Set(o.origins.map((g) => g.row)));
  const within = (i: number, j: number) => [...rows[i]].every((r) => rows[j].has(r));
  return objects.filter((_, i) => !objects.some((__, j) => j !== i && within(i, j) && (rows[j].size > rows[i].size || j < i)));
}

function emptySkeleton(): ProcessSkeleton {
  return {
    nodes: [], edges: [], regions: [], lanes: [], laneEvidence: [], entries: [],
    notDrawn: { unreached: [], unreachedLines: 0, technicalHelpers: [], clones: [] },
    anchoredNodes: 0, unanchoredNodes: 0, notes: [], luw: { registrations: [], events: [] },
  };
}

/* ------------------------------------------------------------------ *
 *  Re-anchoring
 * ------------------------------------------------------------------ */

/** Rows of `o`'s text → rows of the source, and engine 4 statement numbers of `o` → today's statement numbers. */
function anchorMaps(o: ObjectReading, today: readonly AbapStatement[]): { row: (r: number) => number; index: (i: number) => number } {
  const row = (r: number): number => o.origins[r - 1]?.row ?? r;
  const startingAt = new Map<number, AbapStatement[]>();
  for (const s of today) (startingAt.get(s.lineStart) ?? startingAt.set(s.lineStart, []).get(s.lineStart)!).push(s);
  // The place of each engine 4 statement among the engine 4 statements that start on its source row.
  const ordinal = new Map<number, number>();
  const seen = new Map<number, number>();
  for (const s of o.statements) {
    const r = row(s.start.row);
    const k = seen.get(r) ?? 0;
    ordinal.set(s.index, k);
    seen.set(r, k + 1);
  }
  const covering = (r: number): number => {
    let best = -1;
    for (const s of today) if (s.lineStart <= r && s.lineEnd >= r) best = s.index;
    return best;
  };
  const cache = new Map<number, number>();
  const index = (i: number): number => {
    const hit = cache.get(i);
    if (hit !== undefined) return hit;
    const s = o.statements[i];
    let out = -1;
    if (s) {
      const r = row(s.start.row);
      const at = startingAt.get(r);
      if (at?.length) out = at[Math.min(ordinal.get(i) ?? 0, at.length - 1)].index;
      else out = covering(r);
    }
    cache.set(i, out);
    return out;
  };
  return { row, index };
}

/**
 * Every row and statement number of a skeleton drawn over `o`, moved into the source and today's statement numbers.
 * Walks the whole value: a `lineStart` (with its `lineEnd`) is a row, a `statementIndex` or `eventIndex` a statement
 * number, an LUW event's `registrations` statement numbers. Keys of the shape are fixed by `ProcessSkeleton`.
 */
function reanchor(sk: ProcessSkeleton, o: ObjectReading, today: readonly AbapStatement[]): ProcessSkeleton {
  const { row, index } = anchorMaps(o, today);
  const seen = new Set<object>();
  const visit = (v: unknown): void => {
    if (!v || typeof v !== 'object' || seen.has(v as object)) return;
    seen.add(v as object);
    if (Array.isArray(v)) { for (const x of v) visit(x); return; }
    const r = v as Record<string, unknown>;
    if (typeof r.lineStart === 'number') {
      const start = r.lineStart;
      r.lineStart = row(start);
      if (typeof r.lineEnd === 'number') r.lineEnd = row(r.lineEnd);
    }
    if (typeof r.statementIndex === 'number') r.statementIndex = index(r.statementIndex);
    if (typeof r.eventIndex === 'number') r.eventIndex = index(r.eventIndex);
    for (const [k, x] of Object.entries(r)) {
      if (k === 'registrations' && Array.isArray(x) && x.every((n) => typeof n === 'number')) r[k] = x.map((n) => index(n as number));
      else visit(x);
    }
  };
  visit(sk);
  // Entry keys name their row (`entry:<label>@<row>`): the row of the source, as today's engine writes it.
  const rename = new Map<string, string>();
  for (const g of sk.regions) {
    const m = /^entry:(.*)@(\d+)$/.exec(g.key);
    if (m && g.anchor) rename.set(g.key, `entry:${m[1]}@${g.anchor.lineStart}`);
  }
  if (rename.size) renameRegions(sk, rename);
  return sk;
}

function renameRegions(sk: ProcessSkeleton, rename: ReadonlyMap<string, string>): void {
  for (const g of sk.regions) g.key = rename.get(g.key) ?? g.key;
  for (const n of sk.nodes) {
    n.region = rename.get(n.region) ?? n.region;
    if (n.expandsTo) n.expandsTo = rename.get(n.expandsTo) ?? n.expandsTo;
  }
  sk.entries = sk.entries.map((k) => rename.get(k) ?? k);
}

/** Several objects of one source, one map: their planes side by side. A region key two objects share keeps the first. */
function merge(parts: ProcessSkeleton[]): ProcessSkeleton {
  const out = emptySkeleton();
  const keys = new Set<string>();
  const lanes = new Set<string>();
  parts.forEach((p, i) => {
    const clash = new Map<string, string>();
    for (const g of p.regions) if (keys.has(g.key)) clash.set(g.key, `${g.key}#${i + 1}`);
    if (clash.size) renameRegions(p, clash);
    for (const g of p.regions) keys.add(g.key);
    const laneId = new Map<string, string>();
    for (const l of p.lanes) {
      const id = lanes.has(l.id) ? `${l.id}-${i + 1}` : l.id;
      laneId.set(l.id, id);
      lanes.add(id);
    }
    out.nodes.push(...p.nodes);
    out.edges.push(...p.edges);
    out.regions.push(...p.regions);
    out.lanes.push(...p.lanes.map((l) => ({ ...l, id: laneId.get(l.id)! })));
    out.laneEvidence.push(...p.laneEvidence);
    out.entries.push(...p.entries);
    out.notDrawn.unreached.push(...p.notDrawn.unreached);
    out.notDrawn.unreachedLines += p.notDrawn.unreachedLines;
    out.notDrawn.technicalHelpers.push(...p.notDrawn.technicalHelpers);
    out.notDrawn.clones.push(...p.notDrawn.clones);
    out.notes.push(...p.notes);
    out.luw.registrations.push(...p.luw.registrations);
    out.luw.events.push(...p.luw.events);
  });
  out.anchoredNodes = out.nodes.filter((n) => n.anchor).length;
  out.unanchoredNodes = out.nodes.length - out.anchoredNodes;
  out.notes.sort((a, b) => a.lineStart - b.lineStart);
  return out;
}

/* ------------------------------------------------------------------ *
 *  L6 in today's shape (moved from scripts/engine4/l6-to-skeleton.ts)
 * ------------------------------------------------------------------ */

const anchorOf = (n: { anchor: L6Node['anchor'] }): NodeAnchor | null => (n.anchor
  ? { statementIndex: n.anchor.statementIndex, tokenOffset: n.anchor.tokenOffset, lineStart: n.anchor.lineStart, lineEnd: n.anchor.lineEnd }
  : null);

const stAnchor = (list: readonly Statement[], i: number): NodeAnchor => ({
  statementIndex: i, tokenOffset: 0, lineStart: list[i]?.start.row ?? 1, lineEnd: list[i]?.end.row ?? 1,
});

function regionKey(key: string, kind: SkeletonRegion['kind'], label: string, row: number | undefined): string {
  if (kind === 'entry') return `entry:${label}@${row ?? 0}`;
  const m = /^sub:(FORM|METHOD|FUNCTION|MODULE|ENHANCEMENT) (.+)$/.exec(key);
  return m ? `${m[1].toLowerCase()}:${m[2]}` : key;
}

/**
 * An `L6Skeleton` and its facets turned into a `ProcessSkeleton`, in the rows and statement numbers of engine 4's own
 * reading (`list`). What it changes, and only that (docs/design/engine4.md, "L6 (c)"):
 *
 *   1. **Planes.** L6 is read flat for the case book: a call flows into its callee's start and every end of the callee
 *      returns to the caller's next step. Today a call is one box and the routine a plane of its own, joined to it by
 *      `expandsTo` only. So every flow between two regions (call → callee start, `return`, `dispatch`, a raise in a
 *      callee into a caller's `CATCH`) is dropped; the call's own flow to its next step stays.
 *   2. **Region keys and starts.** `sub:FORM X` → `form:X`, `sub:METHOD C=>M` → `method:C=>M`, `sub:FUNCTION F` →
 *      `function:F`, entries `entry:<label>@<row>`. A region opened as a plane (some call of it is a `sub-process`)
 *      keeps its start, marked `detail.subProcess`; a region only collapsed calls reach loses it, as today.
 *   3. **Multi-instance bodies.** The body under a marked `LOOP AT` moves into a region `loop:<TABLE>@<row>` of its
 *      own (`multiInstance`), with a start at the `LOOP` line and an end at the `ENDLOOP`; the loop node opens it and
 *      its loop-back flows end there.
 *   4. **Facets** in today's types: lanes, lane evidence, LUW, notes, not drawn.
 */
export function toProcessSkeleton(list: readonly Statement[], tree: BlockTree, l6: L6Skeleton, f: L6Facets): ProcessSkeleton {
  const nodes: SkeletonNode[] = l6.nodes.map((n) => ({
    id: n.id, kind: n.kind, label: n.label, anchor: anchorOf(n),
    ...(n.anchor ? {} : { unanchoredReason: 'The source supports no line range for this node.' }),
    region: n.region, container: n.container ? n.container.toUpperCase() : null,
    ...(n.expandsTo ? { expandsTo: n.expandsTo } : {}),
    ...(n.collapsed !== undefined ? { collapsed: n.collapsed } : {}),
    ...(n.detail ? { detail: { ...n.detail } } : {}),
  }));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  let edges: SkeletonEdge[] = l6.edges.map((e) => ({ from: e.from, to: e.to, kind: e.kind, condition: e.condition, ...(e.reason && e.reason !== 'return' && e.reason !== 'dispatch' ? { reason: e.reason as SkeletonEdge['reason'] } : {}) }));
  const regions: SkeletonRegion[] = l6.regions.map((r) => {
    const start = r.entryNodeId ? byId.get(r.entryNodeId) : undefined;
    return {
      key: r.key, kind: r.kind, label: r.label, anchor: start?.anchor ?? null,
      ...(r.runtimeRank !== undefined ? { runtimeRank: r.runtimeRank } : {}),
      endNodeId: r.endNodeId ?? r.returns[0] ?? '',
      entryNodeId: r.entryNodeId,
      ...(r.guard ? { guard: { condition: r.guard.condition, anchor: stAnchor(list, r.guard.statementIndex) } } : {}),
    };
  });

  // A routine L6 takes as an entry (a public method) that a drawn call of this source also opens is, as today, the
  // plane of that call: one region in one place, never a top-level entry and a sub-process plane at once.
  const called = new Set(nodes.filter((n) => n.expandsTo).map((n) => n.expandsTo!));
  for (const r of regions) if (r.kind === 'entry' && called.has(r.key)) { r.kind = 'sub-process'; delete r.runtimeRank; }
  // A region that holds no node (the implicit START-OF-SELECTION of a source without program-level statements).
  for (let i = regions.length - 1; i >= 0; i--) if (!nodes.some((n) => n.region === regions[i].key)) regions.splice(i, 1);

  // 3. Multi-instance bodies into regions of their own.
  for (const loop of nodes.filter((n) => n.kind === 'loop' && n.detail?.multiInstance === true && n.anchor)) {
    const body = new Set<string>();
    const queue = edges.filter((e) => e.from === loop.id && e.kind === 'conditional').map((e) => e.to);
    while (queue.length) {
      const id = queue.shift()!;
      const n = byId.get(id);
      if (!n || id === loop.id || body.has(id) || n.region !== loop.region) continue;
      body.add(id);
      for (const e of edges) if (e.from === id) queue.push(e.to);
    }
    if (!body.size) { delete loop.detail!.multiInstance; continue; }
    const row = loop.anchor!.lineStart;
    const key = `loop:${String(loop.detail!.over)}@${row}`;
    const owner = tree.blocks[tree.owner[loop.anchor!.statementIndex]];
    const closer = owner?.closer ?? null;
    const start: SkeletonNode = { id: `${loop.id}-s`, kind: 'start', label: String(loop.detail!.over), anchor: loop.anchor, region: key, container: loop.container, detail: { subProcess: true, loopLevel: true } };
    const end: SkeletonNode = { id: `${loop.id}-e`, kind: 'end', label: String(loop.detail!.over), anchor: closer !== null ? stAnchor(list, closer) : null, region: key, container: loop.container, ...(closer !== null ? {} : { unanchoredReason: 'The LOOP is not closed in this source.' }) };
    for (const id of body) byId.get(id)!.region = key;
    edges = edges.flatMap((e) => {
      if (e.from === loop.id && body.has(e.to)) return [{ from: start.id, to: e.to, kind: 'sequence' as const, condition: '' }];
      if (body.has(e.from) && e.to === loop.id) return [{ ...e, to: end.id, kind: 'sequence' as const }];
      return [e];
    });
    nodes.splice(nodes.indexOf(loop) + 1, 0, start, end);
    byId.set(start.id, start);
    byId.set(end.id, end);
    loop.expandsTo = key;
    regions.push({ key, kind: 'sub-process', label: String(loop.detail!.over), anchor: loop.anchor, endNodeId: end.id, entryNodeId: start.id, multiInstance: true });
  }
  // A loop with its body moved out has no loop-back of its own: its next row is the body's plane.
  // An error boundary hangs on its activity: today says so with a boundary flow from the activity to the event.
  for (const n of nodes) {
    const host = n.kind === 'error-boundary' && typeof n.detail?.attachedTo === 'string' ? byId.get(n.detail.attachedTo) : undefined;
    if (host && !edges.some((e) => e.from === host.id && e.to === n.id)) edges.push({ from: host.id, to: n.id, kind: 'boundary', condition: '' });
  }
  // Out of a boundary event the flow is a sequence flow (today's shape); `boundary` is the hanging flow above.
  for (const e of edges) if (e.kind === 'boundary' && byId.get(e.from)?.kind === 'error-boundary') e.kind = 'sequence';
  // 1. Planes: no flow between two regions.
  edges = edges.filter((e) => byId.get(e.from)?.region === byId.get(e.to)?.region || e.reason === 'runtime-order');

  // 2. Starts of regions only collapsed calls reach.
  const planes = new Set(nodes.filter((n) => (n.kind === 'sub-process' || n.kind === 'loop') && n.expandsTo).map((n) => n.expandsTo!));
  for (const r of regions) {
    if (r.kind !== 'sub-process' || !r.entryNodeId || r.multiInstance) continue;
    const start = byId.get(r.entryNodeId);
    if (!start || start.kind !== 'start') continue;
    if (planes.has(r.key)) { start.detail = { ...(start.detail ?? {}), subProcess: true }; continue; }
    const next = edges.find((e) => e.from === start.id)?.to ?? null;
    nodes.splice(nodes.indexOf(start), 1);
    byId.delete(start.id);
    edges = edges.filter((e) => e.from !== start.id && e.to !== start.id);
    r.entryNodeId = next;
  }
  // An entry that draws nothing between its start and its end (not a reporting event, which hands over).
  for (const r of regions) {
    if (r.kind !== 'entry') continue;
    const inner = nodes.filter((n) => n.region === r.key && n.kind !== 'start' && n.kind !== 'end');
    if (!inner.length && r.runtimeRank === undefined) r.drawsNothing = true;
  }

  // Region keys in today's spelling, everywhere they are named.
  const rename = new Map(regions.map((r) => [r.key, regionKey(r.key.replace(/^entry:(?=(?:FORM|METHOD|FUNCTION|MODULE|ENHANCEMENT) )/, 'sub:'), r.kind, r.label, r.anchor?.lineStart)]));
  for (const r of regions) r.key = rename.get(r.key)!;
  for (const n of nodes) {
    n.region = rename.get(n.region) ?? n.region;
    if (n.expandsTo) n.expandsTo = rename.get(n.expandsTo) ?? n.expandsTo;
  }

  const evidence = (e: L6Facets['laneEvidence'][number]): LaneEvidence => ({ kind: e.kind, token: e.token, anchor: stAnchor(list, e.statementIndex), statement: e.statement });
  const lanes: SkeletonLane[] = f.lanes.map((l) => ({
    id: l.id, kind: l.kind, name: l.name, anchor: l.evidence[0] ? stAnchor(list, l.evidence[0].statementIndex) : nodes.find((n) => n.anchor)?.anchor ?? stAnchor(list, 0),
    evidence: l.evidence.map(evidence), nodeIds: l.nodeIds.filter((id) => byId.has(id)), status: 'reconstructed',
    ...(l.name ? {} : { unnamedReason: 'The source names no dialogue, no background task and no program name.' }),
  }));
  const notes: SkeletonNote[] = f.notes.map((n) => ({ reason: n.reason as SkeletonNote['reason'], detail: n.detail, snippet: list[n.statementIndex]?.tokens.slice(0, 8).map((t) => t.text).join(' ') ?? '', lineStart: n.row, lineEnd: list[n.statementIndex]?.end.row ?? n.row }));
  const anchored = nodes.filter((n) => n.anchor).length;
  const rankOf = (key: string) => regions.find((r) => r.key === key);
  return {
    nodes, edges, regions, lanes,
    laneEvidence: f.laneEvidence.map(evidence),
    entries: l6.entries.map((k) => rename.get(k) ?? k).filter((k) => rankOf(k)?.kind === 'entry'),
    notDrawn: {
      unreached: f.notDrawn.unreached.map((u) => ({ name: u.name, kind: u.kind, lineStart: u.rowStart, lineEnd: u.rowEnd })),
      unreachedLines: f.notDrawn.unreached.reduce((s, u) => s + u.rowEnd - u.rowStart + 1, 0),
      technicalHelpers: l6.folded.map((k) => {
        const r = l6.graph.routines.find((x) => x.key === k);
        const b = r ? tree.blocks[r.block] : undefined;
        return { name: r?.name ?? k, lineStart: b?.start.row ?? 0, lineEnd: b?.end.row ?? 0, callSites: l6.graph.edges.filter((e) => e.to === k).length };
      }),
      clones: f.notDrawn.clones.map((c) => ({ names: c.names, lineStart: c.rowStart, lineEnd: c.rowEnd, shape: '' })),
    },
    anchoredNodes: anchored,
    unanchoredNodes: nodes.length - anchored,
    notes,
    luw: {
      registrations: f.luw.registrations.map((r) => ({
        statementIndex: r.statementIndex, lineStart: r.row, lineEnd: list[r.statementIndex]?.end.row ?? r.row, module: r.module, state: 'registered' as const,
        outcomes: r.outcomes.map((o) => ({ state: o.state, eventIndex: o.eventIndex, lineStart: o.row, lineEnd: o.row, conditional: !!r.unresolved })),
        unresolved: r.unresolved ? { state: r.unresolved, reason: r.unresolved === 'orphaned' ? 'A path from the registration ends the run without a COMMIT WORK.' : 'A path ends in a routine whose caller is outside this source.', lineStart: r.row, lineEnd: r.row } : null,
        updateMode: { value: r.updateMode, setAt: null, reason: r.updateMode === 'local' ? 'SET UPDATE TASK LOCAL is reached.' : 'No SET UPDATE TASK LOCAL is proven.' },
        updateKind: { value: 'not-determined' as const, reason: 'V1/V2 is an attribute of the module, not of the call.' },
        nodeId: byId.has(r.nodeId) ? r.nodeId : null,
      })),
      events: f.luw.events.map((e) => ({ kind: e.kind, statementIndex: e.statementIndex, lineStart: e.row, lineEnd: list[e.statementIndex]?.end.row ?? e.row, token: e.token, andWait: e.kind === 'commit' ? e.andWait : null, subrcRead: false, subrcCarriesUpdateResult: e.andWait, registrations: e.registrations })),
    },
  };
}
