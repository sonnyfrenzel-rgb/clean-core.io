/**
 * Shadow of L5 dialog and control flow (`lib/engine4/flow.ts`) against today's engine.
 *
 *   npx tsx scripts/engine4/shadow-flow.ts [--corpus <MANIFEST.json> --group <g>] [--samples]
 *
 *   - **Screens ↔ modules:** today a screen module runs inside every `CALL SCREEN` the walk passed
 *     (`process-skeleton.ts`, `registeredAtEntry`, `screenCallSites`): module × call pairs. Engine 4 pairs a module
 *     with the calls of its own screen. Counted: modules by how their screen was found, calls by how their number
 *     was found, pairs old / new.
 *   - **User exits:** every `FORM USEREXIT_…` today's call graph (`readCallGraph`) lists unreachable is an SAP entry.
 *   - **Exceptions:** raises routed to a `CATCH` in the same routine, in a caller (today's skeleton has no route
 *     across routines: a `TRY` is a region boundary of its own routine), possibly caught, escaping.
 *   - **Events:** the call graph's edges to every `FOR EVENT` handler against the handlers `SET HANDLER` registers.
 *
 * Never reads the holdout.
 */
import { readCallGraph } from '../../lib/abap/call-graph';
// Aliased: engine 4's reader takes no engine version, and `readSource` is the name of a versioned reader
// (`lib/first-look.ts`) the engine version guard checks.
import { readSource as readEngine4Source } from '../../lib/engine4/index';
import { dialogFlow } from '../../lib/engine4/flow';
import { corpusFromArgs, type CorpusFile } from './shadow';

export interface FlowShadow {
  files: number;
  screens: { calls: number; callsStatic: number; callsValue: number; callsOpen: number; modules: number; byName: number; byFlowLogic: number; unassigned: number; pairsOld: number; pairsNew: number };
  userExits: Record<string, number>;
  exceptions: { raises: number; classic: number; caughtHere: number; caughtInCaller: number; maybe: number; escapes: number; classicHandled: number };
  events: { raises: number; edgesAll: number; edgesRegistered: number; registrations: number; unresolvedRegistrations: number };
  classConstructorTriggers: number;
  eml: Record<string, number>;
  rapMethods: number;
  categories: Record<string, number>;
  samples: Record<string, string[]>;
}

export function runFlowShadow(corpus: CorpusFile[]): FlowShadow {
  const r: FlowShadow = {
    files: 0,
    screens: { calls: 0, callsStatic: 0, callsValue: 0, callsOpen: 0, modules: 0, byName: 0, byFlowLogic: 0, unassigned: 0, pairsOld: 0, pairsNew: 0 },
    userExits: {}, exceptions: { raises: 0, classic: 0, caughtHere: 0, caughtInCaller: 0, maybe: 0, escapes: 0, classicHandled: 0 },
    events: { raises: 0, edgesAll: 0, edgesRegistered: 0, registrations: 0, unresolvedRegistrations: 0 },
    classConstructorTriggers: 0, eml: {}, rapMethods: 0, categories: {}, samples: {},
  };
  const add = (cat: string, s: string) => {
    r.categories[cat] = (r.categories[cat] ?? 0) + 1;
    const l = (r.samples[cat] ??= []);
    if (l.length < 6) l.push(s);
  };
  for (const file of corpus) {
    r.files += 1;
    const { statements: list, tree } = readEngine4Source(file.source);
    const f = dialogFlow(list, tree);

    // Screens.
    const calls = f.screenCalls.filter((c) => c.kind === 'callScreen');
    r.screens.calls += calls.length;
    for (const c of calls) {
      const t = list[c.statement].tokens.find((x, i) => i >= 2 && x.text !== '-');
      if (c.screen && (t?.kind === 'number' || t?.kind === 'textLiteral')) r.screens.callsStatic += 1;
      else if (c.screen) r.screens.callsValue += 1;
      else { r.screens.callsOpen += 1; add('call-screen-number-open', `${file.name}:${c.row}`); }
    }
    r.screens.modules += f.modules.length;
    for (const x of f.modules) {
      if (x.how === 'name') r.screens.byName += 1;
      else if (x.how === 'flowLogic') r.screens.byFlowLogic += 1;
      else { r.screens.unassigned += 1; add('module-without-screen (no number in its name, no flow logic)', `${file.name}: ${x.name}`); }
    }
    r.screens.pairsOld += f.modules.length * calls.length;
    for (const x of f.modules) for (const n of x.screens) r.screens.pairsNew += f.screens.get(n)?.calls.filter((c) => c.kind === 'callScreen').length ?? 0;
    for (const [n, sc] of f.screens) {
      const called = sc.calls.some((c) => c.kind === 'callScreen');
      if ((sc.pbo.length || sc.pai.length) && !called && !sc.selectionScreen && calls.length) add('screen-with-modules-not-called-here', `${file.name}: ${n}`);
    }

    // User exits.
    let old;
    try { old = readCallGraph(file.source); } catch { old = null; }
    for (const u of f.userExits) {
      r.userExits[u.kind] = (r.userExits[u.kind] ?? 0) + 1;
      if (u.kind === 'userExitForm' && old?.unreachable.includes(u.name)) add('userexit-form-today-unreachable-is-an-SAP-entry', `${file.name}: ${u.name}`);
    }

    // Exceptions.
    for (const x of f.raises) {
      if (x.kind === 'classic') {
        r.exceptions.classic += 1;
        if (x.handlers.length) r.exceptions.classicHandled += 1;
        continue;
      }
      r.exceptions.raises += 1;
      const sure = x.handlers.filter((h) => h.how === 'catch');
      if (sure.some((h) => h.routine === x.routine)) r.exceptions.caughtHere += 1;
      else if (sure.length) { r.exceptions.caughtInCaller += 1; add('raise-caught-in-a-caller (today: no route across routines)', `${file.name}:${x.row} ${x.exception} -> ${sure.map((h) => `${h.routine}@${h.row}`).join(', ')}`); }
      if (x.handlers.some((h) => h.how === 'catchMaybe')) r.exceptions.maybe += 1;
      if (x.escapes) r.exceptions.escapes += 1;
    }

    // Events.
    r.events.raises += f.eventTargets.size;
    r.events.edgesAll += f.graph.edges.filter((e) => e.kind === 'event').length;
    for (const t of f.eventTargets.values()) r.events.edgesRegistered += t.length;
    r.events.registrations += f.registrations.length;
    for (const g of f.registrations) if (!g.key) { r.events.unresolvedRegistrations += 1; add('set-handler-of-a-method-this-file-does-not-define (another file of the upload, or SAP)', `${file.name}:${g.row} ${g.method}`); }
    for (const [st, targets] of f.eventTargets) {
      const all = f.graph.edges.filter((e) => e.kind === 'event' && e.statement === st).map((e) => e.to);
      if (targets.length < all.length) add('raise-event-runs-fewer-handlers-than-declared (none registered in this file)', `${file.name}:${list[st].start.row} ${all.length} -> ${targets.length}`);
      if (targets.some((t) => !all.includes(t))) add('raise-event-registered-handler-outside-the-call-graph:unexplained', `${file.name}:${list[st].start.row}`);
    }

    r.classConstructorTriggers += f.classConstructorTriggers.length;
    for (const e of f.eml) r.eml[e.op] = (r.eml[e.op] ?? 0) + 1;
    for (const e of f.eml) if ((e.op === 'read' || e.op === 'modify') && !e.bdef && !e.entities.length) add(e.dynamic ? 'eml-dynamic-operations (ENTITIES OPERATIONS tab)' : 'eml-without-an-entity:unexplained', `${file.name}:${e.row}`);
    r.rapMethods += f.rapMethods.length;
  }
  return r;
}

if (require.main === module) {
  const r = runFlowShadow(corpusFromArgs());
  console.log(`files ${r.files}`);
  console.log(`screens ${JSON.stringify(r.screens)}`);
  console.log(`user exits ${JSON.stringify(r.userExits)}`);
  console.log(`exceptions ${JSON.stringify(r.exceptions)}`);
  console.log(`events ${JSON.stringify(r.events)}`);
  console.log(`class-constructor triggers ${r.classConstructorTriggers}; EML ${JSON.stringify(r.eml)}; RAP runtime methods ${r.rapMethods}`);
  for (const [k, v] of Object.entries(r.categories).sort((a, b) => b[1] - a[1])) console.log(`  ${k}: ${v}`);
  if (process.argv.includes('--samples')) for (const [k, v] of Object.entries(r.samples)) console.log(`\n${k}\n  ${v.join('\n  ')}`);
}
