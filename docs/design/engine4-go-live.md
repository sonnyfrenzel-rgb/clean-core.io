# Engine 4 go-live: what stands between the new process reading and a signed run

*25 November 2026. Owner's order of the same day: "do everything so that engine 4 can go live". This page lists
every item between the engine 4 process reading (L6, `lib/engine4/process.ts`) and the process maps of runs signed in
production. Each item says what it is, why it blocks, the effort, and who does it. The record behind each item:
`engine4.md` (design, shadows, next steps), `engine4-l6-decisions.md` (the four L6 choices and the holdout result),
`engine4-external-review.md` (the external review), `docs/prozess-benchmark/holdout-log.md`, and `WAVE4.md` on
`bench/wave4`.*

## How the switch works

The process map of a run is built by `buildProcessSkeleton(source, { engineVersion })`. Every caller passes the run's
engine version, so a gated reading changes only runs of that engine version and later; signed runs of older versions
keep their map (the frozen digests in `tests/skeleton-frozen-digests.spec.ts` and `tests/engine-frozen-digests.spec.ts`
prove it). Engine 4 goes live as such a gated reading: `ENGINE_READS_360_FROM` (`lib/abap/engine-reads-360-gate.ts`).
From that version, the skeleton is L6 put into today's `ProcessSkeleton` shape (`lib/abap/engine4-process.ts`), so
every consumer — the Business view's map, the BPMN export, the rules, the business statements, documentation and
tests — reads engine 4 without a change of its own. Nothing changes until `APP_VERSION` reaches the gate's version.

## The list

| # | Item | Why it blocks | Effort | Who | Status 25.11. |
|---|---|---|---|---|---|
| 1 | Merge the engine 4 branch with 3.5.1 | `build/engine4-p12` was based on 3.5.0-era code | small | me | **done** (`build/engine4-live`) |
| 2 | The adapter from L6 to today's skeleton in `lib/` | It lived in `scripts/` (benchmark only); the product cannot import a script | medium | me | **done**, see below |
| 3 | Statement numbers in today's reading | Rules, business statements and the LUW states find their statement by `statementIndex` of today's statement reader; L6 counts statements its own way | medium | me | **done** (re-indexed by row) |
| 4 | The gate `ENGINE_READS_360_FROM` and the route in `buildProcessSkeleton` | Without it engine 4 cannot reach a run, and old runs must keep their map | small | me | **done**, inert until `APP_VERSION` reaches 3.6.0 |
| 5 | The layer guard's third exception (ADR-125) | The guard forbids product imports of `lib/engine4` except parse once and the class gap | small | me | **done** |
| 6 | The Business view's map (business-level BPMN) fed by engine 4 | The Business view draws `buildExportModel` over the skeleton; until item 4 it had no engine 4 input, so wave 4 had no reader score for engine 4 | small once 4 stands | me | **done** through item 4; dry run below |
| 7 | Dry run of every consumer on engine 4 | A consumer could throw or draw nothing on an L6 shape it never saw | medium | me | **done** for the starters and the learn corpus, numbers below |
| 8 | **F20**: draw a routine whose only effect is a method call outside the source | Changes the map of OO code markedly (busier maps, fewer rule symbols) | small | **owner** | open — recommendation below |
| 9 | **F29**: the macro rule of ADR-134 Q5 also applies when `END-OF-DEFINITION` is present | A body line at column 0 ends the macro early | small | **owner** | open — recommendation below |
| 10 | **Flag-only branches** (wave 4 §7): is an `IF` whose branches only set a flag a decision on the map? | Decides what the business reader sees, and precision on wave 4 | small | **owner** | open — recommendation below |
| 11 | Case book v2 acceptance (wave 4 §8) | The wave-4 holdout and the v2 freeze of waves 1–3 need the accepted conventions | none for me | **owner** | open |
| 12 | Wave-4 holdout half, run once | The second blind measurement of engine 4, on code from another vendor | small, once | me, after 11 | **pending** (not run: needs item 11 and the frozen reading after 8–10) |
| 13 | Reference maps of the starter examples and the demo | The demo, the landing hero and the tour show fixed numbers of today's maps; specs pin them (e.g. `process-navigation`) | medium | me | open, at the version bump: the numbers move with engine 4 |
| 15 | **The flag step of engine 3.1.0** (`detail.flagStep`): an arm that only sets a flag a later decision reads is drawn as a step of that decision, and `plain-language.ts` names it ("approved below the limit") | Engine 4 does not carry it (`tests/process-skeleton-reads-310.spec.ts` stops at 3.5.x); the Business view would lose those labels. Adding it to L6 changes the reading after its holdout run | small to build, protocol question | **owner** (same question as item 10), then me | open |
| 14 | Release: version bump to 3.6.0, frozen digests captured, CHANGELOG | The gate only opens with the version | small | me, on the owner's go | open |

The waves 1–3 holdout ran once on 24.11.2026 and passed both criteria (`holdout-log.md`). It is not run again.

## The owner questions, with a recommendation

- **F20 (a routine whose only effect is a method call outside the source).** Recommendation: **keep it as built**
  (folded). The map stays readable, the call still stands as a step in its caller, and the learn halves barely move
  (+4 steps, +5 arrows).
- **F29 (a macro whose `END-OF-DEFINITION` is present).** Recommendation: **change it**: where `END-OF-DEFINITION`
  stands, the macro ends there. The ADR-134 Q5 rule was written for a *lost* terminator; as built it ends a body early.
- **Flag-only branches.** Recommendation: **do not draw them as decisions; note the flag at the step that reads it
  later** ("blocked when …"). The map stays calm and the effect stays visible.
- **Flag step (item 15).** Recommendation: **carry today's flag step into engine 4 before the bump**, as a named
  reading after the holdout (logged as such), because the Business view's labels rest on it; it answers item 10 too.
- **Case book v2.** Recommendation: **accept it**, so the wave-4 holdout can run once.

## Dry run (25.11.2026, `build/engine4-live`)

Every consumer run on engine 3.6.0 against 3.5.1, aggregates only (`tests/engine4-switch.spec.ts` holds the
starter half):

| | 7 starter examples | In-repo corpus (552 sources: frozen probes and learn halves, never the holdout) |
|---|---|---|
| Errors in skeleton, plain and technical BPMN, rules, business statements | 0 | 0 |
| Nodes whose statement number misses today's statement at their row | 0 | 0 of 13,051 |
| Business statements attached to a node, 3.5.1 → 3.6.0 | e.g. PO example 102 → 110 of 152 | 7,262 → 8,041 of 10,214 |
| Business rules, 3.5.1 → 3.6.0 | equal on every example | 836 → 836 |
| Skeleton build time, 3.5.1 → 3.6.0 | — | 1.8 s → 1.9 s for all 552 |
| Sources with an empty map | — | 9 only on engine 4 (declaration-only `_top` includes read alone; in a project they are joined), 9 only on 3.5.1, 49 on both |

The Business view's map on engine 4, PO example: 45 → 46 activities, 18 → 24 decision points (plain BPMN).

**What the switch does not do.** A call into another object of the same upload is a call activity without a plane
of its own (today's engine reads such a source as one program); an include that is also an object is drawn once, inside
the program that includes it. Bundling `lib/engine4` into the client grows the pages that build a skeleton in the
browser; measure it at the version bump (item 14).
