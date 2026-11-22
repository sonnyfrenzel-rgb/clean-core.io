/**
 * L6 in today's shape: an `L6Skeleton` and its facets (`lib/engine4/process.ts`, `process-facets.ts`) turned into a
 * `ProcessSkeleton` (`lib/abap/process-skeleton.ts`), so the golden half of the switch rule can run L6 through the
 * same consumers as today's skeleton — the BPMN export (`lib/bpmn/export.ts`), the business statements
 * (`lib/abap/business-statement.ts`) — and digest it as the frozen fixture digests today's. It lives here, not in
 * `lib/engine4`, because engine 4 does not import `lib/abap` (ADR-125). Inert: nothing in the product reads it.
 *
 * What the adapter changes, and only that (docs/design/engine4.md, "L6 (c)"):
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
import type {
  LaneEvidence, NodeAnchor, ProcessSkeleton, SkeletonEdge, SkeletonLane, SkeletonNode, SkeletonNote, SkeletonRegion,
} from '../../lib/abap/process-skeleton';
import type { BlockTree } from '../../lib/engine4/blocks';
import type { L6Node, L6Skeleton } from '../../lib/engine4/process';
import type { L6Facets } from '../../lib/engine4/process-facets';
import type { Statement } from '../../lib/engine4/statements';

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
