# Engine 4 go-live: what stands between the new process reading and a signed run

*25 November 2026. Owner's order of the same day: "do everything so that engine 4 can go live". This page lists
every item between the engine 4 process reading (L6, `lib/engine4/process.ts`) and the process maps of runs signed in
production. Each item says what it is, why it blocks, the effort, and who does it. The record behind each item:
`engine4.md` (design, shadows, next steps), `engine4-l6-decisions.md` (the four L6 choices and the holdout result),
`engine4-external-review.md` (the external review), `docs/prozess-benchmark/holdout-log.md`, and `WAVE4.md` on
`bench/wave4`.*

> **Status 25.11.2026, evening (owner):** 3.5.2 ships **without** engine 4; the switch is gated at **3.6.0**
> (`ENGINE_READS_360_FROM`). The product-level numbers below are the basis for the 3.6.0 decisions: both holdouts
> measured the raw L6 reading, not the map a user sees.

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
| 8 | **F20**: draw a routine whose only effect is a method call outside the source | Changes the map of OO code markedly (busier maps, fewer rule symbols) | small | **owner** | **decided 25.11.: as built** (folded) |
| 9 | **F29**: the macro rule of ADR-134 Q5 also applies when `END-OF-DEFINITION` is present | A body line at column 0 ends the macro early | small | **owner** | **decided 25.11.: changed** — built in L1 for engine 4's reading only (`terminatedMacros`); the shipping parse-once reader keeps its statements |
| 10 | **Flag-only branches** (wave 4 §7): is an `IF` whose branches only set a flag a decision on the map? | Decides what the business reader sees, and precision on wave 4 | small | **owner** | **decided 25.11.: not drawn** when no later decision reads the flag — built in L6 |
| 11 | Case book v2 acceptance (wave 4 §8) | The wave-4 holdout and the v2 freeze of waves 1–3 need the accepted conventions | none for me | **owner** | **accepted 25.11.** |
| 12 | Wave-4 holdout half, run once | The second blind measurement of engine 4, on code from another vendor | small, once | me, after 11 | **passed 25.11.** (all nodes 89.1 → 95.7 %, steps 85.6 → 89.5 %; `holdout-log.md`) |
| 13 | Reference maps of the starter examples and the demo | The demo records are generated against `APP_VERSION`; specs pin today's maps | medium | me | **measured**, generated at the bump (see "The bump") |
| 15 | **The flag step of engine 3.1.0** (`detail.flagStep`): an arm that only sets a flag a later decision reads is drawn as a step of that decision, and `plain-language.ts` names it ("approved below the limit") | Engine 4 does not carry it (`tests/process-skeleton-reads-310.spec.ts` stops at 3.5.x); the Business view would lose those labels. Adding it to L6 changes the reading after its holdout run | small to build, protocol question | **owner** (same question as item 10), then me | **decided 25.11.: carried into L6**, same detail and label as today |
| 14 | Release: version bump to 3.6.0, frozen digests captured, CHANGELOG | The gate only opens with the version | **large**: ~290 server-free specs pin today's map (see "The bump") | coordinator, on the owner's go | **open, blocker** |
| 16 | Labels in today's rule | Half of engine 4's labels differed (`sy - subrc`, ends named `ENDMETHOD`); every consumer reads labels | small | me | **done** (`relabel`, 11,026 shared nodes equal) |
| 17 | Call chains deeper than 200 routines | Engine 4 overflowed the stack between 800 and 1,200 links | small | me | **done** (today's floor and note) |

The waves 1–3 holdout ran once on 24.11.2026 and passed both criteria (`holdout-log.md`). It is not run again.

## What a user would see: the product map, measured (25.11.2026, contracts measured one by one 26.11.2026)

Both holdouts scored the **raw** L6 reading, read flat as the case book is written: a call flows into its callee's
start and the callee's ends flow back. The product shows L6 in today's planes (`toProcessSkeleton`): a call is one
box, the routine a plane of its own, no flow between planes. The learn halves of waves 1–3 (v1 case book, 150 cases),
scored the same way: `npx tsx scripts/engine4/l6-bench.ts --product`, which builds each product map with
`engineVersion` 3.6.0 and one contract set (`Engine4Contracts`, `SkeletonBuildOptions.engine4Contracts`).

| Learn halves, waves 1–3 | Steps found | Arrows found | Whole maps agree |
|---|---|---|---|
| Today's engine (3.5.1) | 78.2 % (4,345 / 5,557) | 71.4 % (2,685 / 3,759) | 7 |
| Raw L6 (the basis of both holdouts) | 97.9 % (5,441 / 5,557) | 95.8 % (5,627 / 5,871) | 57 |
| Product map, adapter only (planes, today's labels and ids) | 91.8 % (5,099) | 78.9 % (4,056 / 5,139) | 34 |
| + B3 (CATCH on its step) | 91.8 % (5,099) | 78.9 % (4,056 / 5,139) | 34 |
| + B4 (CHECK as conditional flow) | 91.8 % (5,099) | 78.6 % (4,038 / 5,139) | 30 |
| + B1/B5 (today's entries, their order) | 85.8 % (4,768) | 80.6 % (3,805 / 4,721) | 34 |
| + B2 (technical-gateway fold) | 87.4 % (4,859) | 76.2 % (3,423 / 4,491) | 17 |
| + B3 + B4 (+ B6: same) | 91.8 % (5,099) | 78.6 % (4,038 / 5,139) | 30 |
| + B1/B5 + B3 + B4 + B6 (all but the fold) | 85.8 % (4,768) | 80.2 % (3,788 / 4,721) | 30 |
| Full set B1–B6 | 81.7 % (4,538) | 77.6 % (3,177 / 4,096) | 14 |

Arrows are scored between nodes both sides resolved, so their denominator moves with the nodes drawn. B1/B5 measured
79.9 % / 30 on 25.11.: until `b9c68b0a3` B1 dropped a dialog module entry today keys with its direction
(`entry:status_9000 OUTPUT@685` against engine 4's `entry:STATUS_9000@685`) and everything only it reaches. The wave-4
learn half was not re-measured at product level (its bench builds today's side from the `bench/wave4` checkout).

**The map specs per contract set** (`APP_VERSION` set to 3.6.0 in a throwaway copy, server-free; on 3.5.x all pass):
`abap-process-skeleton`, `bpmn-export`, `bpmn-layout-quality`, `process-map`, `process-skeleton-framework-entries`,
`process-skeleton-qa220`, `process-skeleton-residuals`, `abap-business-rule-set`, `abap-engine-review-307` — 392 tests.

| Set | Failing of 392 | of which `abap-process-skeleton` (119) |
|---|---|---|
| Adapter only | 140 | 64 |
| + B3 | 136 | 61 |
| + B4 | 135 | 59 |
| + B3 + B4 | 132 | 57 |
| + B1/B5 | 123 | 55 |
| + B2 | 138 | 61 |
| + B6 | 139 | 62 |
| All but B2 | 116 | 48 |
| Full set B1–B6 | 115 | 46 |

The rest are pinned numbers of today's map (node, edge and region counts of the shipped programs, gateway counts,
layout overlaps) and rules no contract covers: early RETURN/EXIT/STOP ends (ADR-054), RAISE EVENT handlers, LEAVE TO
SCREEN, an ON END OF TASK FORM as an entry, a CLEANUP's propagating end, and the ADBC call in an assignment that engine 4
draws no step for (so its CATCH has nothing to hang on).

## Contracts to decide for 3.6.0

Today's skeleton contracts (`tests/abap-process-skeleton.spec.ts` and the other map specs) that engine 4 does not meet
as drawn. Owner 25.11.2026 first decided "keep today's contracts"; with the numbers above, each is to be decided again
for 3.6.0. Each is a switch of `ENGINE4_CONTRACTS` (`lib/abap/engine4-process.ts`); all six are on. Cost: against the
adapter alone, learn halves; specs: failing map specs with the contract alone (adapter alone: 140).

| # | Contract | What it buys a business reader | Cost against the case book (learn halves) | Status |
|---|---|---|---|---|
| B1 | Entries: only real beginnings (event blocks, modules, callbacks, exits, RAP handlers); an unperformed FORM or a private, local or interface-only method is "not reached", not a start | One clear beginning per program; no start events for code nobody calls from here | with B5: steps 91.8 → 85.8 %, arrows 78.9 → 80.6 %, whole maps 34 → 34 (the case book draws those routines); specs 140 → 123 | built (`todaysFacets`; entries matched by key, else by row) |
| B2 | Purely technical gateways (the `sy-subrc` check after a call) fold into the call as a boundary event | Fewer diamonds that only say "did the call work"; contract "27 of 68 → 7 of 48" | steps 91.8 → 87.4 %, arrows 78.9 → 76.2 %, whole maps 34 → 17; with the other five 30 → 14; specs 140 → 138 | built (today's `foldTechnicalGateways` on engine 4's graph); the contract count still fails (113 gateways where today draws 48) |
| B3 | A `CATCH` hangs as an error boundary on the step it guards | The failure path starts at the step that can fail; no end event with an outgoing flow (a `RAISE` in a `TRY` flowed on into its handler) | none (91.8 % / 78.9 % / 34); specs 140 → 136 | **built 26.11.** (`catchOnStep`): one boundary per guarded step, anchored on the `CATCH`; host the call engine 4 found raising, else the last call of the protected part, else its first activity, else what entered the `TRY`. Not covered: `CLEANUP` (engine 4 does not walk it) |
| B4 | A `CHECK` in an event block or FORM is a conditional flow to the normal end, not an early end | No extra end events for guard checks; the leaving arm carries `NOT ( … )` | arrows 78.9 → 78.6 %, whole maps 34 → 30 — all 20 lost arrows are a `CHECK` inside a loop, now `loop-back` (today's rule 5) where the case book counts "else" as `default`/`conditional`; the arrow on the map is the same; specs 140 → 135 | **built 26.11.** (`checkFlow`): engine 4 already leads the arm to the normal end; B4 writes today's kind, condition and reason (`check-leaves-event/-form/-loop`). Rule 5 specs pass |
| B5 | Entries in runtime order (INITIALIZATION, AT SELECTION-SCREEN, START-OF-SELECTION, GET in source order …) | The map reads in the order the program runs | none (order only) | built with B1 |
| B6 | Lanes per today's contract (two lanes on the 1,000-line example, evidence only in reachable code) | Who performs the steps, from evidence | none (lanes are not scored); specs 140 → 139 | built (today's lanes on engine 4's nodes) |

With all six the product map scores above today's engine on every measure (81.7 / 77.6 % / 14 against 78.2 / 71.4 % /
7); without B2 it scores 85.8 / 80.2 % / 30. Pictures of three shipped examples on each variant, and the readability
gaps they show beyond B1–B6, are in the owner's handover of 26.11.2026 (`scripts/engine4/side-by-side.ts` draws them).

## Changes after the wave-3 holdout (owner 25.11.2026)

The waves 1–3 holdout ran once on 24.11.2026 on the frozen L6 reading. The owner then decided four questions; two of
them change the reading. They are recorded here and in `docs/prozess-benchmark/holdout-log.md` as changes made
after that holdout, measured on the learn halves only, before the wave-4 holdout runs once:

| Change | Where | Probe (not from the benchmark) | Learn halves, waves 1–3 (v1 case book) |
|---|---|---|---|
| F29: a macro body with its `END-OF-DEFINITION` ends there; the column rule only for a lost terminator | `lib/engine4/statements.ts` (`terminatedMacros`, on for engine 4's reading, off for parse once) | `tests/engine4-owner-2511.spec.ts` | no change |
| The flag step of engine 3.1.0 in L6 (`detail.flagStep`, same label in the Business view) | `lib/engine4/process.ts` (`flagStep`) | same spec | arrows 5,704 → 5,696, whole maps 63 → 62 |
| A decision whose arms only set flags no later decision reads is not drawn | `lib/engine4/process.ts` (`onlyFlags`) | same spec | steps 5,470 → 5,441 (98.4 → 97.9 %), arrows → 5,627 / 5,871 (95.8 %), whole maps → 57 |

The last change costs against the v1 case book, which draws such decisions; case book v2 (accepted the same day)
does not. F20 stays as built.

## Bundle size (25.11.2026)

`next build` of `7f6e7d937` (3.5.1 on dev) against `build/engine4-live`: engine 4 now ships with the pages that build
a skeleton in the browser. First-load JS grows by 41–67 kB (about 4–6 %) on 15 routes: the seven project tools
(Transformation +67 kB to 1.04 MB, Analyze +51 kB to 1.18 MB, the others +45–46 kB), `/demo/analyze` and
`/demo/[stage]` (+51 kB), `/demo/workspace`, `/settings`, `/admin/new-project` and its upload (+45–46 kB). The
landing page (131 kB) and the `/demo` showcase (141 kB) do not change; the shared chunk stays at 105 kB.

## The bump (measured in a probe worktree with `APP_VERSION` = v3.5.2, 25.11.2026; the switch was then at 3.5.2)

Files the bump touches for engine 4, beyond the usual release files (`lib/version.ts`, `package.json` and the lock
through the npm 11 toolchain, `CHANGELOG.md`, `docs/registers/preservation-register.json`, the PDFs):

- `lib/demo-release.json` — `npm run demo:regenerate`: the demo map has 110 process elements instead of 104;
- `lib/demo-showcase-planes.json` — `npx tsx scripts/regenerate-demo-showcase.ts`: 12 levels, redrawn;
- `lib/engine-releases.json` and `tests/fixtures/engine-v3.5.2-frozen.json` — written by the release capture
  workflow after the push to `main` (its v3.5.0 branch `chore/engine-release-capture` is still pending);
- `tests/engine4-switch.spec.ts` — delete the test "this release does not draw with engine 4 yet";
- outside the repository: the 3.5 video says "all hundred and four elements"; with engine 4 the demo map has 110.

**Blocker.** With `APP_VERSION` at 3.5.2 the server-free suite has 294 failures in 59 spec files that pass on 3.5.1
(rendered specs not run; about five are bump mechanics: version drift, version dates, preservation register,
whitepaper). They pin today's map, and some read as contract checks of today's skeleton rules rather than numbers:

| Failures | Spec |
|---|---|
| 85 | `abap-process-skeleton.spec.ts` (node counts and palettes of the shipped programs; rules 1–7: anchors, what comes back, starts and their order, CHECK, labels) |
| 22 | `bpmn-export.spec.ts` |
| 16 | `bpmn-layout-quality.spec.ts` (label/shape and label/edge overlaps on engine 4 maps) |
| 13 | `abap-business-rule-set.spec.ts` (rule counts and ties of the shipped programs) |
| 12 | `abap-engine-review-307.spec.ts` |
| 10 | `documentation-business-level.spec.ts` |
| 8 each | `first-look-plain.spec.ts`, `views-review-307.spec.ts` |
| 7 | `process-navigation.spec.ts` |
| 6 each | `process-document.spec.ts`, `process-skeleton-framework-entries.spec.ts` |
| 5 each | `element-comparability`, `process-skeleton-residuals`, `process-technique-words`, `process-walk-guide` |
| 4 each | `abap-engine-limits-b88c77b` (the stack overflow, fixed since; rules byte for byte), `process-tour-3021`, `three-views-stage` |
| 1–3 each | 40 further files, among them `korpus-engine` (cases that agreed with the corpus no longer do), `process-map` (an unclosed FORM), `landing-hero-rules`, `functional-requirements`, `process-naming`, `plain-language` |

Each one needs a decision: a pinned number moves with engine 4 (update it), or engine 4 breaks a rule today's map
keeps (fix engine 4 or the adapter). Shipping engine 4 with 3.5.2 means working through this list first; the bump
alone turns CI red.

## Dry run (25.11.2026, `build/engine4-live`)

Every consumer run on engine 3.5.2 against 3.5.1, aggregates only (`tests/engine4-switch.spec.ts` holds the
starter half):

| | 7 starter examples | In-repo corpus (552 sources: frozen probes and learn halves, never the holdout) |
|---|---|---|
| Errors in skeleton, plain and technical BPMN, rules, business statements | 0 | 0 |
| Nodes whose statement number misses today's statement at their row | 0 | 0 of 13,051 |
| Business statements attached to a node, 3.5.1 → 3.5.2 | e.g. PO example 102 → 110 of 152 | 7,262 → 8,041 of 10,214 |
| Business rules, 3.5.1 → 3.5.2 | equal on every example | 836 → 836 |
| Skeleton build time, 3.5.1 → 3.5.2 | — | 1.8 s → 1.9 s for all 552 |
| Sources with an empty map | — | 9 only on engine 4 (declaration-only `_top` includes read alone; in a project they are joined), 9 only on 3.5.1, 49 on both |

The Business view's map on engine 4, PO example: 45 → 46 activities, 18 → 24 decision points (plain BPMN).

**What the switch does not do.** A call into another object of the same upload is a call activity without a plane
of its own (today's engine reads such a source as one program); an include that is also an object is drawn once, inside
the program that includes it. Bundling `lib/engine4` into the client grows the pages that build a skeleton in the
browser; measure it at the version bump (item 14).
