# Engine 4, L6 process reading: external review (23.11.2026)

*Owner order of 23.11.2026: have engine 4 cross-checked by an external frontier model, then work in what makes sense.
Branch `build/engine4-p12`. Inert like the rest of `lib/engine4/` (ADR-125 (2)). After this review the L6 reading is
**frozen** for the one-time holdout run (decision sheet `engine4-l6-decisions.md`, item (f)).*

## Model, cost, what was sent

| | |
|---|---|
| Model | `openai/gpt-6.2-astra` via OpenRouter, `reasoning.effort: high`, `provider.require_parameters: true`, JSON output |
| Why this model | The newest flagship of the strongest families on OpenRouter on 23.11.2026 (OpenAI GPT-6.2 Astra, Anthropic Claude Fable 5.2, Google Gemini 4 Neon). Astra over Fable because the reviewer should not be from the same family as the agent that built and verifies the engine; Astra over its "pro" mode because pro mode multiplies reasoning spend under a 15 USD cap; over Gemini 4 Neon because Neon is the mid-priced model of its family |
| Calls | 2: the adversarial review (226,388 prompt tokens, 15,250 completion) and a check of the fixes (32,010 / 14,434) |
| Cost | **3.77 USD** (2.87 + 0.90), from the `usage.cost` of the responses; cap 15 USD |
| Sent | the full source of `lib/engine4/` with line numbers (public repository, Apache-2.0); `lib/abap/process-skeleton.ts` for comparison; `tests/engine4-process-probes.spec.ts`; the decision sheet; `DESIGN.md` §5.8; the L6 sections of `engine4.md`; the learn-half numbers of `scripts/engine4/l6-bench.ts`; four **learn-half** cases (W1 BM-016, W2 BM-176, W3 BM-238 and BM-213: their ABAP, the case book's expected skeleton, what L6 draws, the scorer's verdicts); in the second call the diff and the verdicts below |
| Not sent | nothing of the holdout (never opened, read or listed; the cases were taken through `learnCases()` of `l6-bench.ts`, which reads only `split.json`'s learn lists); no owner program and no owner routine name (two routine names in the copied `engine4.md` text were removed before sending); nothing from the Desktop or OneDrive |

## How the findings were checked

Each finding came with a small ABAP source. Every one was run through the engine with `scripts/engine4/l6-map.ts`
(new: prints the L6 map and the LUW facet of one or more files) and the output compared with the reviewer's
"produced" claim. A finding is **CONFIRMED** when the engine draws what the reviewer predicted, **REFUTED** when it does
not, **UNCLEAR** when the run does not decide it. Every change was then measured on the learn halves
(`l6-bench.ts`) and the three real-code collections (`shadow-process.ts`: learn corpus, public sample, owner copy —
the owner copy only locally) and kept only where no wave lost expected steps, arrows or agreeing cases. The
regression probes are `tests/engine4-process-review.spec.ts` (28 tests; all 21 first-round probes fail on the
engine before the review).

## Findings (first call: 30) and verdicts

All 30 reproduced: **30 CONFIRMED, 0 REFUTED, 0 UNCLEAR.** 23 were worked in (fully or in part), 1 was measured and
left for the owner (F20), 6 were deferred with a reason. The second call checked the fixes: it rated F03 and F24
correct, called four of them regressions (F10, F12, F13, F25) and the rest incomplete. Each of the four was
reproduced and fixed (second-round probes in the same spec); the incomplete points are listed under "what is left".

| # | Sev. | Finding (short) | Verdict | What was done |
|---|---|---|---|---|
| F01 | crit | A call of a routine that never returns (`LEAVE PROGRAM`) still flows on behind the call | CONFIRMED | Fixed: no continuation when the callee region has an entry and no return. Second round: a guarded callee keeps the way past it (see F10) |
| F02 | crit | A local function module called `IN UPDATE TASK` is drawn as run in place | CONFIRMED | Fixed: `IN UPDATE TASK` / `IN BACKGROUND TASK` is a registration step (`service-task`, `detail.deferred`); the module is a process of its own (decision (i)); second round: also for a module of another object of the upload (no synchronous upload link) |
| F03 | crit | The LUW facet counts another call site's ROLLBACK for a registration | CONFIRMED | Fixed: the return is checked against the call stack before its LUW event counts, and matched on the LUW event too |
| F04 | high | `AT SELECTION-SCREEN` is not between INITIALIZATION and START-OF-SELECTION | CONFIRMED | Fixed in part: the checks (plain, `ON field/BLOCK/RADIOBUTTON`; not `OUTPUT`, value or help request, exit command) hand over in runtime order, field checks first. An `E` message there stays an error end (the re-entry loop to the screen is not drawn) |
| F05 | high | A redefined hook in a subclass of another object of the upload is not reached from the base class | CONFIRMED | Deferred: needs an upload-wide class model (L5) |
| F06 | high | A routine called in an `IF` condition is not drawn | CONFIRMED | Fixed for `IF`/`CASE` openers and `CHECK`: drawn routines called in the head run before the gateway. `ELSEIF` heads and short-circuit evaluation are not modelled |
| F07 | high | `RAISE EVENT` does not reach its handler | CONFIRMED | Fixed: the raise flows into every drawn handler the call graph links; the raiser goes on after them. Which receivers are registered (`SET HANDLER`) is not checked |
| F08 | high | `PERFORM … ON COMMIT` is drawn as run in place | CONFIRMED | Fixed: a registration step; the FORM is a process of its own. Not yet part of the LUW facet |
| F09 | high | A data object named like a database table hides `DELETE FROM`, `UPDATE`, `INSERT INTO` | CONFIRMED | Fixed in L4 (`references.ts`): these positions and `INSERT dbtab FROM` are always the database. Real-code variant found while checking: `DATA mara TYPE mara.` hid `DELETE FROM mara`. `MODIFY x FROM wa` stays ambiguous |
| F10 | high | The run switch on the arrow leaves no way past the routine (decision (iv)) | CONFIRMED | Fixed, within (iv): the condition stays on the arrow, and a `default` flow (`guard-skip`) goes past the call. Second round: also when the callee never returns, when an `IF` arm leads to the call, and carrying the arrow's own LUW event |
| F11 | high | Read flat, a shared routine's end flows to every caller's next step | CONFIRMED (property of the flat reading) | Not changed: the flat reading is the case book's and §5.8 draws regions as planes; the facet traversal is stack-aware (F03) |
| F12 | high | `PERFORM (f) IN PROGRAM (p)` is bound to a FORM of the same name here | CONFIRMED | Fixed for the dynamic form; second round: only the `IN PROGRAM` addition counts and only `SY-REPID` proves the own program. Static external FORM keys of the upload linker unchanged |
| F13 | high | A classic `RAISE` mapped by the caller (`EXCEPTIONS e = n`) is a dead end | CONFIRMED | Fixed: `RAISE e` and `MESSAGE … RAISING e` return to the caller where a call of the source maps the exception (or `OTHERS`), or where nothing in the object calls the routine. Second round: an unmapped one does not return |
| F14 | high | `CLEANUP` bodies are never drawn | CONFIRMED | Deferred: needs unwinding through nested `TRY`s |
| F15 | high | An unmatched `CATCH` can hang a boundary event on a gateway | CONFIRMED | Fixed: a boundary hangs on an activity only; otherwise the `CATCH` is entered from the `TRY`'s incoming flow (a fallback, not a proven throw point) |
| F16 | high | Any `WAIT UNTIL` after async tasks is drawn as an all-tasks join | CONFIRMED | Deferred: proving what a `WAIT UNTIL` condition waits for |
| F17 | high | A bare `DO.` gets a way past it with zero iterations | CONFIRMED | Fixed: only `EXIT` (or what leaves the routine) gets past a bare `DO` |
| F18 | high | `CASE` draws an extra arm for its selector | CONFIRMED | Fixed |
| F19 | high | `MESSAGE … TYPE lv_type` is an error end when the variable's name starts with E | CONFIRMED | Fixed in both copies: only a literal type or the short form (`e001(zz)`, read first) |
| F20 | high | A routine whose only effect is a method call outside the source folds | CONFIRMED | **Measured, not worked in — owner question.** Learn halves: +4 steps, +5 arrows (W3 rate 94.3 → 94.2 %). Public sample: technical helpers folded 388 → 245, sub-process nodes 3,625 → 4,297, call-opaque 4,680 → 5,276, business-rule nodes 53 → 20 (it moves decision (iii)'s picture). Learn corpus and owner copy: hardly any change |
| F21 | high | A macro that fills the caller's table hides its routine | CONFIRMED | Deferred: macro summaries (L3/L4) |
| F22 | high | Replacing a caller's whole table (`ct = VALUE #( … )`, `CLEAR`) is not a change of caller data; the routine can get the rule symbol | CONFIRMED | Fixed: counts like `APPEND`/`REFRESH` for passes 4 and 6 (decision (iii): a step), for tables declared directly or through a `TYPES … TABLE OF` of the source; a constructor filling its own attributes does not count (found on learn case BM-218, where it cost an arrow; stated as ABAP semantics: initialisation changes nothing of a caller) |
| F23 | high | A recursive call disappears | CONFIRMED | Fixed: drawn, points to the region being read (`detail.recursive`). Second round: an unconditional recursion still shows a normal return (open) |
| F24 | high | `LEAVE TO LIST-PROCESSING` ends the module and drops the list built after it | CONFIRMED | Fixed (rated correct in the second round) |
| F25 | high | `STOP` does not hand over to END-OF-SELECTION | CONFIRMED | Fixed; second round: not from a routine END-OF-SELECTION itself reaches |
| F26 | high | `CREATE OBJECT … TYPE (dyn)` is not drawn, so its `CATCH` hangs on nothing | CONFIRMED | Fixed: a `call-opaque` step |
| F27 | high | `SET UPDATE TASK LOCAL` anywhere marks every registration local | CONFIRMED | Deferred (facet, IT view); the reviewer asks at least for "used somewhere" wording |
| F28 | med | `ELSE` inside `ON CHANGE OF` is not attached to it | CONFIRMED | Deferred: obsolete statement, L2 block reading |
| F29 | med | A column-0 macro body line ends the macro although `END-OF-DEFINITION` follows | CONFIRMED | **Not changed — owner question.** The L1 rule comes from ADR-134 (Q5), which is worded for a *lost* `END-OF-DEFINITION`; as built it applies even when the terminator is there. Changing L1 is outside this L6 review |
| F30 | med | `BAPI_TRANSACTION_COMMIT` with `wait = abap_true` is a non-waiting commit | CONFIRMED | Fixed; second round: `WAIT` is read in the `EXPORTING` list |

Nothing was refuted. Two first-call claims were narrower than stated: F05 only shows with the classes in separate
files of an upload (in one file the engine links the redefinition), and F11 is the flat reading the case book uses,
not a defect of a pass.

## Numbers before and after

**Learn halves** (`scripts/engine4/l6-bench.ts`, 150 cases; expected steps found / arrows found / cases whose map
agrees):

| Wave | Before | After |
|---|---|---|
| W1 | 1,699 / 1,717 · 1,842 / 1,897 · 28 | **1,707** / 1,717 · **1,856** / 1,911 · **29** |
| W2 | 1,621 / 1,644 · 1,679 / 1,755 · 21 | **1,624** / 1,644 · **1,704** / 1,758 · **23** |
| W3 | 2,138 / 2,196 · 2,133 / 2,272 · 11 | **2,139** / 2,196 · **2,144** / 2,275 · 11 |
| All | 5,458 (98.2 %) · 5,654 / 5,924 (95.4 %) · 60 | **5,470 (98.4 %) · 5,704 / 5,944 (96.0 %) · 63** |

No wave lost a step, an arrow or an agreeing case. Where the gains come from: the selection-screen hand-over
(F04, +10 arrows, +1 case), `RAISE EVENT` (F07, +13 arrows, +1 case), whole-table writes (F22, +8 steps, +14 arrows,
+1 case), calls in conditions (F06, +3 steps, +4 arrows), classic exceptions (F13, +4 arrows), the rest small.

**Real-code collections** (`scripts/engine4/shadow-process.ts`; L6 before → after):

| | Learn corpus (394 files) | Public sample (300) | Owner copy (12, local only) |
|---|---|---|---|
| Throws | 0 → 0 | 0 → 0 | 0 → 0 |
| Regions | 919 → 922 | 4,166 → 4,210 | 338 → 340 |
| Technical helpers folded | 20 → 18 | 392 → 388 | 33 → 32 |
| `sub-process` nodes | 375 → 394 | 3,467 → 3,625 | 1,095 → 1,096 |
| `business-rule-task` nodes | 9 → 9 | 44 → 53 | 24 → 24 |
| `call-opaque` nodes | 134 → 136 | 4,601 → 4,680 | 3 → 3 |

**Ledger** (`shadow-ledger.ts`, learn corpus): unclaimed statements 3,937 → 3,932, complete files 56 → 56 (inside the
floors of `tests/engine4-ledger.spec.ts`).

**Golden half** (`scripts/engine4/l6-golden.ts`, 552 frozen sources): today's build still matches all 552 frozen
digests; L6 node differences judged by the case book: improvements 798 → **802**, regressions 20 → **20**,
representation 710 → 737, extra 227 → 226; rendered BPMN: 0 throws and 0 moddle warnings on both sides, sources
where L6 adds a lint report 156 → **134**. Lint counts L6 before → after: `fake-join` 884 → 833,
`no-gateway-join-fork` 486 → 455, `no-disconnected` 7 → 5, `single-blank-start-event` 243 → 240, `no-implicit-start`
49 → 47, `label-required` 235 → 235, and one new kind: `conditional-flows` 0 → **7** (a flow without condition beside
a conditional one leaving the same element; most likely where a guard's skip starts at a routine end that the flat
reading also joins to another caller, F11 — not traced further, recorded as open). A first run after the fixes had
also shown 26 `no-implicit-end` hints: a caller's plane stopped at a call whose routine never returns (F01); such a
call now gets an end event behind it (except where a `CATCH` around the call takes the raise), and the hint is gone.
Business statements: L6 carries 6,614 / 7,851 step sentences (before 6,588 / 7,796); on the 5,968 nodes both sides
draw, the sentence is the same on all

**Specs:** all 532 engine-4 specs pass server-free (504 before + 28 new); `tsc --noEmit` and ESLint clean.

## What is left (not worked in), and why

- **Owner questions:** F20 (draw routines whose only effect is an outside method call: correct reading, much busier
  OO maps, fewer rule symbols); F29 (L1 macro rule of ADR-134 Q5 applied with a present `END-OF-DEFINITION`).
- **Deferred to later engine work, after the holdout:** F05 (upload-wide virtual dispatch), F14 (`CLEANUP`), F16
  (`WAIT UNTIL` semantics), F21 (macro summaries), F27 (update mode per LUW), F28 (`ON CHANGE OF … ELSE`).
- **Second-round "incomplete" notes kept as known limits:** F04 tie order of several `ON` checks and checks of
  secondary screens; F06 call occurrences (two calls of the same method in one condition draw one); F07 handler
  registration per receiver; F08 `ON COMMIT` registrations not yet in the LUW facet; F15 the fallback entry of an
  unmatched `CATCH`; F17 an empty bare `DO` is still elided; F18 executable text before the first `WHEN`; F22
  type lookup across scopes; F23 unconditional recursion shows a return; F26 a resolved call in a dynamic
  constructor's arguments.

## Frozen

With this review the L6 reading (`lib/engine4/process.ts`, `process-facets.ts`, and the L4/L5 changes above in
`references.ts` and `calls.ts`) is **frozen** for the one-time holdout run the owner approved. No rule changes before
that run; its result is recorded as it comes out (decision sheet, "The holdout run").
