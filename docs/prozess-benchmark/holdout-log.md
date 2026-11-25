# Process benchmark: holdout log

Every run that measures the holdout halves of the process benchmark (`tests/prozess-benchmark/split.json`: `holdout`
for waves 1 and 2, `w3_holdout` for wave 3) is recorded here: date, commit, who approved it, what was run, the result.
A holdout half stays a blind test only as long as no rule is changed because of what it showed.

Earlier holdout events for waves 1 to 3 (five known, among them the 3.2.0 measurement of 13.11.2026 in
`BERICHT.md` §8 with `ENGINE-320-FREEZE-2026-11-13.md`) were recorded in the documents of their time, not here.

## 24.11.2026: engine 4, L6 process reading

| | |
|---|---|
| Date | 24.11.2026, 00:33 (Europe/Berlin) |
| Commit | `235d3b2bee4e46e8bbabf467f270b75a368b3e0a` on `build/engine4-p12`; working tree clean; `lib/` identical to the frozen reading `7fec65d15` |
| Approved by | Sonny Frenzel (owner), 23.11.2026: run once on the frozen reading, record as it comes out, no engine change after any holdout number |
| Event | The **sixth** known holdout event for waves 1 to 3 overall; the **first** for engine 4 |
| What was run | `npx tsx scripts/engine4/l6-holdout.ts --holdout`: today's engine (`buildProcessSkeleton`, per file) and L6 (`processUpload`, upload-wide) on the same 150 holdout cases, scored as `scripts/engine4/l6-bench.ts` scores the learn halves. Aggregates only were printed; no case, file or expected answer was opened. Harness checked first on the learn halves (reproduced the decision sheet exactly) |
| Runs | One |

| Holdout | Steps found, today → L6 | Arrows found, today → L6 | Whole map agrees, today → L6 |
|---|---|---|---|
| W1 | 1,550 → 1,847 of 1,886 (82.2 → 97.9 %) | 1,015 / 1,402 → 1,967 / 2,026 (72.4 → 97.1 %) | 3 → 26 |
| W2 | 1,662 → 1,900 of 1,973 (84.2 → 96.3 %) | 1,045 / 1,471 → 1,952 / 2,021 (71.0 → 96.6 %) | 0 → 23 |
| W3 | 1,486 → 2,106 of 2,222 (66.9 → 94.8 %) | 865 / 1,209 → 2,032 / 2,145 (71.5 → 94.7 %) | 1 → 14 |
| All | 4,698 → 5,853 of 6,081 (77.3 → 96.3 %) | 2,925 / 4,082 → 5,951 / 6,192 (71.7 → 96.1 %) | 4 → 63 |

Criteria: (a) ADR-125, L6 ≥ today on every wave for steps, arrows and agreeing cases: **PASS** on W1, W2, W3.
(b) Owner's rule, L6 holdout steps rate no more than about 5 points below learn (98.4 %): 96.3 %, gap 2.1 points
(W1 1.5, W2 2.5, W3 2.6): **PASS**. Details: `docs/design/engine4-l6-decisions.md`, "Holdout result, 24.11.2026".

## 25.11.2026: changes to the engine 4 reading after the wave-3 holdout

Not a holdout run. Recorded because the holdout halves of waves 1–3 were measured on 24.11.2026 and the reading
changed afterwards, on the owner's decisions of 25.11.2026 (`docs/design/engine4-go-live.md`, "Changes after the
wave-3 holdout"): F29 (a macro body with its `END-OF-DEFINITION` ends there), the engine 3.1.0 flag step carried
into L6, and a decision of flag assignments no later decision reads is not drawn. None of them was derived from a
holdout figure; each has a probe of its own (`tests/engine4-owner-2511.spec.ts`) and was measured on the learn
halves only (steps 98.4 → 97.9 %, arrows 96.0 → 95.8 %, whole maps 63 → 57, v1 case book). The 24.11.2026 holdout
numbers above belong to the reading before these changes; waves 1–3 are not measured again for this release.

## 25.11.2026: engine 4, wave 4

| | |
|---|---|
| Date | 25.11.2026, 09:39 (Europe/Berlin) |
| Reading | `c0445e9a8` on `build/engine4-live` (the frozen reading with the owner decisions of 25.11.2026); working tree clean |
| Runner | `tests/prozess-benchmark/wave4/engine4-bench.ts` on `bench/wave4` at `2ed3b2047`, `BM_SPLIT=holdout`, through `holdout-gate.ts` (logged in `holdout-log.jsonl` before the first case was read; aggregates only) |
| Approved by | Sonny Frenzel (owner), 25.11.2026: accept case book v2, run the wave-4 holdout once on the frozen reading |
| Event | The **first** wave-4 holdout run; the second holdout event for engine 4 |
| Runs | One |
| Criteria, fixed before the run | (a) ADR-125: engine 4 at least today on all expected nodes, business steps, edges and agreeing maps; (b) owner's rule: holdout no more than about 5 points below learn (learn on the same reading: all nodes 95.6 %, steps 88.6 %) |

| Wave 4 (77 cases with an answer) | Today's engine | Engine 4 |
|---|---|---|
| All expected nodes, v2 bridges | 11,279 / 12,665 = 89.1 % | **12,125 / 12,665 = 95.7 %** |
| Business steps | 3,218 / 3,761 = 85.6 % | **3,365 / 3,761 = 89.5 %** |
| Comparable v1 | 91.9 % | 98.9 % |
| Edges hit / comparable | 7,547 / 12,281 | **9,150 / 14,230** |
| Whole maps agree | 0 | 0 |
| Engine errors | — | 0 |

(a) **PASS**: engine 4 is ahead on nodes, steps and edges; no map agrees whole on either side (wave-4 cases are
large; the criterion holds as equal). (b) **PASS**: holdout vs learn +0.1 points (all nodes) and +0.9 points (steps).
Engine 4 draws more nodes on statements no expected node claims (18,110 vs 16,450): the precision question of
WAVE4.md §7 stays open as a measure, not a criterion.

## 25.11.2026, evening: what the holdout numbers describe

Not a holdout run. Both engine 4 holdout entries above score the **raw** L6 reading. The map a user sees puts L6 into
today's planes and, on the owner's first decision, today's contracts; on the learn halves of waves 1–3 that product
map scores 91.8 % steps / 78.9 % arrows with the planes alone and 75.9 % / 77.6 % with today's entries and gateway
fold (today's engine: 78.2 % / 71.4 %; `docs/design/engine4-go-live.md`). The owner then moved engine 4 from 3.5.2 to
3.6.0. The wave-4 log line names `v3.5.2` as the engine it was run for; the reading is unchanged by the move.

