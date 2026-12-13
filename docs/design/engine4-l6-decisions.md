# Engine 4, process map (L6): four decisions for the owner

*23 November 2026. Decision sheet for item 0 (e) of the next steps in `docs/design/engine4.md`. Nothing on this sheet
is switched on: the new process reading (L6) runs only beside today's engine and reaches no run, map or signature.
Once these four points are decided, the reading is frozen and measured once on the holdout (last section).*

> **Status (23.11.2026, late):** the owner decided all four points **as built**. An external review by another frontier
> model followed (`engine4-external-review.md`): 30 findings, all reproduced, 23 worked in without touching the four
> decisions. The headline numbers below are after that review; the numbers inside sections (i) to (iv) were measured
> before it (the alternatives were not re-measured; their differences to "as built" are what the decisions rest on).
> **The reading is now frozen for the one-time holdout run.**

## How to read this sheet

The new engine draws the process map from the ABAP code in a new way. On the 150 benchmark cases we are allowed to
look at (the "learn halves" of waves 1 to 3), it already finds far more of what the case book expects than today's
engine:

| All 150 learn cases | Today's engine | New reading (L6) as built |
|---|---|---|
| Expected steps found | 78.2 % | **98.4 %** (5,470 of 5,557; before the review 5,458) |
| Expected arrows found | 71.4 % | **96.0 %** (5,704 of 5,944; before the review 5,654 of 5,924) |
| Cases where the whole map agrees with the case book | 7 | **63** (before the review 60) |

Four places remain where the code does not say what the map should show. Each is a choice about **what a reader
should see**, not about reading the code correctly. For each one below: what today's engine does, what the new
reading does, a small example, the effect on the numbers and on readers, and a recommendation.

The numbers for the alternatives were measured by switching the alternative on in a scratch copy and running the
same benchmark (learn halves only) and the same three real-code collections: the learn corpus (394 files), the public
sample (300 files from open-source projects) and the owner copy (12 files). None of the alternatives is built.

---

## (i) Where does a process start?

**The question.** Some routines are never called by anything in the uploaded code: a FORM, a screen module, a public
method of a class. Something outside calls them — SAP's standard program, a screen, a framework, another program.
Should each of them start a process of its own on the map, or be listed as "not reached"?

- **Today:** they are listed as "not reached" and not drawn.
- **New reading:** each one is a starting point of its own, marked "started from outside; trigger not known".

**Example.**

```abap
REPORT zorder_list.
START-OF-SELECTION.
  PERFORM select_orders.
  PERFORM show_list.          " shows an ALV list with a callback

FORM select_orders. ... ENDFORM.
FORM show_list.
  CALL FUNCTION 'REUSE_ALV_GRID_DISPLAY'
    EXPORTING i_callback_user_command = 'HANDLE_CLICK' ...
ENDFORM.

FORM handle_click USING r_ucomm rs_selfield.   " nothing here calls it: the ALV list does
  IF r_ucomm = '&IC1'.
    CALL TRANSACTION 'VA03'.
  ENDIF.
ENDFORM.
```

Today:

```
(Start) -> [Select orders] -> [Show list] -> (End)
Not reached: HANDLE_CLICK
```

New reading:

```
(Start) -> [Select orders] -> [Show list] -> (End)

(Start: HANDLE_CLICK, started from outside) -> <Double-click?> --yes--> [Transaction VA03] -> (End)
                                                               --no---------------------------> (End)
```

**Effect on the benchmark.** Going back to "not reached" costs about one expected step in ten:

| All 150 learn cases | New reading as built | With "not reached" |
|---|---|---|
| Expected steps found | 98.2 % | 89.4 % (−488 steps) |
| Expected arrows found | 95.4 % | 95.9 % of a smaller set (fewer arrows can be compared at all) |
| Whole map agrees | 60 cases | 55 cases |

The case book draws these routines: ALV callbacks, screen modules, methods called by a framework.

**Effect on readers.** More separate start points. The learn corpus has 919 instead of 818, the public sample 4,159
instead of 3,971, the owner copy 338 instead of 296. Each one is a short process of its own, honestly marked as
started from outside. A class with many public methods becomes a list of small processes, one per method. The BPMN
check reports 18 more "several start events" hints over 552 sample sources.

**Recommendation: keep the new reading (each one is a start).** The code really runs there; hiding it under "not
reached" tells the reader something false ("this code never runs"), and the benchmark loses one step in ten without
it. The extra start points are labelled for what they are. If the map gets busy for large classes, the place to fix
that is the layout (group "started from outside" processes together), not the reading.

---

## (ii) Is changing an internal table a step?

**The question.** ABAP programs keep work lists in memory (internal tables). Adding a row (`APPEND`, `INSERT`),
removing one (`DELETE`), or emptying the list (`REFRESH`) changes that list but writes nothing to the database.
Should such a change appear as a step on the map?

- **Today:** not drawn. A file read on its own sometimes mistook such a change for a database write.
- **New reading:** not drawn either. A routine that changes a list of its caller still appears as a step (so nothing
  disappears), but the single `APPEND` or `DELETE` inside it is not a box of its own.

**Example.**

```abap
DATA gt_open TYPE STANDARD TABLE OF ty_item.     " a work list of the program

FORM check_items.
  LOOP AT gt_items INTO DATA(ls_item).
    IF ls_item-blocked = abap_true.
      APPEND ls_item TO gt_open.                  " remember it for later
    ENDIF.
  ENDLOOP.
  DELETE gt_open WHERE amount = 0.
ENDFORM.
```

Not drawn (as built):

```
(Start) -> [For each item] -> <Blocked?> --yes--> . --> (next item)
                                         --no---> . --> (next item)
        -> (End)
```

Drawn as steps (the alternative):

```
(Start) -> [For each item] -> <Blocked?> --yes--> [Append to open list] -> (next item)
                                         --no------------------------------> (next item)
        -> [Delete from open list] -> (End)
```

**Effect on the benchmark.** The case book marks such a change as a step in only four places in 150 cases. Drawing
every such change finds those four and six more steps, but many arrows no longer match:

| All 150 learn cases | Not drawn (as built) | Drawn as steps |
|---|---|---|
| Expected steps found | 98.2 % | 98.4 % (+10) |
| Expected arrows found | 95.4 % | 92.5 % (−152) |
| Whole map agrees | 60 cases | 41 cases |

**Effect on readers.** The map gets much busier with boxes that mean "the program updated a list in memory":

| Plain task boxes on the map | Learn corpus | Public sample | Owner copy |
|---|---|---|---|
| Not drawn (as built) | 33 | 5 | 19 |
| Drawn as steps | 372 | 1,989 | 1,411 |

On the owner copy that is more than 100 new boxes per program. A business reader cannot tell one apart from another;
they are bookkeeping, not process.

**Recommendation: do not draw them (keep as built).** The alternative gains 10 steps and loses 152 arrows and 19
fully matching cases, and it buries the business steps under bookkeeping. The four places the case book marks can be
shown later in a better form: a "data" symbol ("open items list") beside the step that fills it, in the IT view.
That is a separate small item, not part of this decision.

---

## (iii) A routine that decides and also records the decision

**The question.** Some routines look at a business object and decide something about it ("customer is blocked",
"offer can be approved"), and in the same routine write the result into a work list of the program. Should the map
show them as a **business rule** (the diamond-table symbol: "a decision is made here") or as an ordinary **step**?

- **Today:** a business rule. Today's check ignores changes to work lists.
- **New reading:** an ordinary step, because the routine changes data of the program, and the rule symbol is kept
  for routines that only decide.

The owner copy has 24 such routines. (They are not named here; the example below is written for this sheet.)

**Example.**

```abap
FORM rate_customer USING is_customer TYPE ty_customer.
  IF is_customer-credit_limit = 0.
    APPEND VALUE #( id = is_customer-id rating = 'BLOCK' ) TO gt_ratings.
  ELSEIF is_customer-overdue = abap_true.
    APPEND VALUE #( id = is_customer-id rating = 'REVIEW' ) TO gt_ratings.
  ENDIF.
ENDFORM.
```

As a step (as built):

```
... -> [Rate customer] -> ...
```

As a business rule (today, and the alternative):

```
... -> [<rule> Rate customer] -> ...
```

The box is in the same place either way; only its symbol (and its name in the legend) changes. Opening it shows the
same decisions inside.

**Effect on the benchmark.** None. The learn cases do not contain such a routine: every number stays the same with
either choice.

**Effect on readers.** How many rule symbols appear:

| Business-rule boxes | Learn corpus | Public sample | Owner copy |
|---|---|---|---|
| Today's engine | 9 | 49 | 102 |
| New reading as built (step) | 9 | 43 | 24 |
| Alternative (rule) | 15 | 122 | 96 |

On the owner copy the alternative comes close to today (96 against 102). On the public sample it marks two and a half
times as many rules as today (122 against 49): many routines in classes compare a field with a fixed value and fill
a table, and would all get the rule symbol.

**Recommendation: keep the step (as built), and decide again after the holdout run if the owner programs read
wrongly.** There is no benchmark evidence either way. The rule symbol only helps a reader if it is rare and means
"a pure decision"; the alternative would put it on 122 places in the public sample, where it stops meaning
anything. The decision inside the routine is still drawn when the reader opens it. If the owner prefers the rule
symbol for his own legacy programs, a narrower alternative is possible (rule only when the routine writes *one*
result per object it looks at); that would need its own measurement.

---

## (iv) The run switch: a condition on the arrow, or a decision diamond?

**The question.** Many reports have checkboxes on the selection screen ("send mail", "test run"), and a routine
starts with `CHECK p_mail = abap_true.` — the routine only runs when the box is ticked.

- **Today and the design guide (`DESIGN.md` §5.8, accepted):** a condition written on the arrow into the step:
  "only with Mail". No diamond.
- **New reading:** the same as today and §5.8.
- **The case book** draws a decision diamond instead.

**Example.**

```abap
PARAMETERS p_mail AS CHECKBOX.
...
START-OF-SELECTION.
  PERFORM build_list.
  PERFORM send_mail.

FORM send_mail.
  CHECK p_mail = abap_true.
  CALL FUNCTION 'SO_NEW_DOCUMENT_SEND_API1' ...
ENDFORM.
```

As a condition (as built, §5.8):

```
(Start) -> [Build list] --only with "Mail"--> [Send mail] -> (End)
```

As a diamond (the case book):

```
(Start) -> [Build list] -> <Mail ticked?> --yes--> [Send mail] -> (End)
                                          --no---------------------> (End)
```

**Effect on the benchmark.** Small, in favour of the diamond:

| All 150 learn cases | Condition (as built) | Diamond |
|---|---|---|
| Expected steps found | 98.2 % | 98.3 % (+5) |
| Expected arrows found | 95.4 % | 95.5 % (+18) |
| Whole map agrees | 60 cases | 60 cases |

**Effect on readers.** The diamond adds one shape and one "no" arrow per switched routine: 9 more diamonds on the
learn corpus, 4 on the owner copy, none on the public sample. The condition is shorter and reads like a sentence
("only with Mail"). One point to check before deciding: in strict BPMN, an arrow with a condition and no
alternative leaves the process with nowhere to go when the condition is false. Whether the exported file for
Signavio shows that gap has not been checked yet; if it does, the export needs a "skip" arrow, or the diamond is the
cleaner choice.

*Update after the external review (finding F10):* the gap was real in the reading itself, not only in the export —
the guarded call had no way past it. The reading now draws a plain default flow past the call beside the conditional
one ("only with Mail" into the step, the default arrow around it). The condition stays on the arrow, as decided.

**Recommendation: keep the condition (§5.8).** It is an accepted design decision, it reads well, and the benchmark
difference is 5 steps and 18 arrows in 150 cases. Check the Signavio export for the gap described above; if it is
there, either add the skip arrow in the export or switch to the diamond — then this decision changes, and §5.8 with it.

---

## The holdout run

**What it is.** The benchmark has 300 hand-checked cases in three waves. Half of each wave (the learn halves, 150
cases) is what every number on this sheet comes from: the new reading was built and tuned while looking at them.
The other half (the holdout, 150 cases) has not been opened while engine 4 was built. It is the only honest
test of whether the new reading works on code it has not seen.

**Why only once.** As soon as someone looks at a holdout result and changes a rule because of it, the holdout has
become a learn set, and there is no blind test left. So it is run exactly once, after the four decisions above are
taken and the reading is frozen, and its result is recorded as it comes out. That is why the decisions come first:
each of them moves the numbers.

**What result would justify the switch.** The rule already agreed for engine 4 (engine review §8.3, ADR-125): the
new engine becomes the default only when it is at least as good as today's engine **on every wave**, and on every
frozen reference map. For the holdout that means, per wave: at least as many expected steps found, at least as many
expected arrows found, and at least as many fully matching cases as today's engine on the same cases. In addition
(a proposal, not yet agreed): the holdout rate for steps found should be no more than about 5 points below the
learn rate (today 98.2 %). A larger gap would mean the reading has learned the learn cases rather than ABAP, even if
it still beats today's engine.

**The risk.** If the holdout falls short, the engine cannot simply be adjusted and measured again: a second run on
the same cases would no longer be blind. The way forward would then be new blind cases (the planned benchmark v2)
before a new attempt, which costs weeks. The opposite risk is smaller: a good holdout result does not prove every
customer program reads well, which is why the reading also has to pass the frozen reference maps and the real-code
collections, as it does today.

## What is needed from the owner

| # | Decision | Recommendation |
|---|---|---|
| (i) | Uncalled routines: start of their own process, or "not reached"? | Start of their own process (as built) |
| (ii) | Changing an internal table: a step on the map? | No (as built); a "data" symbol later, separately |
| (iii) | Routine that decides and records: rule or step? | Step (as built); look again after the holdout |
| (iv) | Run switch: condition on the arrow or diamond? | Condition (§5.8, as built); check the Signavio export first |
| (f) | Run the holdout once after (i)–(iv) are decided | Yes, with the criteria above |

## Holdout result, 24.11.2026

*Run once, as approved by the owner on 23.11.2026 (item (f)). Recorded as it came out; no engine code was changed
after any holdout number was seen, and the run was not repeated. Log entry: `docs/prozess-benchmark/holdout-log.md`.*

**What was run.** Commit `235d3b2be` on `build/engine4-p12`: the frozen reading of `7fec65d15` (no file under `lib/`
differs) plus a measurement script, `scripts/engine4/l6-holdout.ts`, which scores each case with the scorer of
`l6-bench.ts` unchanged and prints aggregates only. Before the holdout the script was run on the learn halves and
reproduced this sheet's learn numbers exactly (today 4,345 / 5,557 steps, 2,685 / 3,759 arrows, 7 cases; L6 5,470 /
5,557, 5,704 / 5,944, 63). Then `npx tsx scripts/engine4/l6-holdout.ts --holdout` on `split.json`'s `holdout`
(waves 1 and 2) and `w3_holdout` (wave 3) lists, 150 cases, once, at 00:33 on 24.11.2026. No case, file or expected
answer of the holdout was printed or opened. This is the sixth known holdout event for waves 1 to 3 overall and the
first for engine 4.

Denominators as on this sheet: steps over the comparable expected steps (the same set for both engines), arrows over
the expected arrows whose two ends each engine resolved (so the denominator differs per engine; the count is what the
criterion compares).

| Holdout | Today's engine: steps | L6: steps | Today: arrows | L6: arrows | Today: whole map agrees | L6: whole map agrees |
|---|---|---|---|---|---|---|
| W1 (50) | 1,550 / 1,886 (82.2 %) | **1,847** / 1,886 (97.9 %) | 1,015 / 1,402 (72.4 %) | **1,967** / 2,026 (97.1 %) | 3 | **26** |
| W2 (50) | 1,662 / 1,973 (84.2 %) | **1,900** / 1,973 (96.3 %) | 1,045 / 1,471 (71.0 %) | **1,952** / 2,021 (96.6 %) | 0 | **23** |
| W3 (50) | 1,486 / 2,222 (66.9 %) | **2,106** / 2,222 (94.8 %) | 865 / 1,209 (71.5 %) | **2,032** / 2,145 (94.7 %) | 1 | **14** |
| All 150 | 4,698 / 6,081 (77.3 %) | **5,853** / 6,081 (96.3 %) | 2,925 / 4,082 (71.7 %) | **5,951** / 6,192 (96.1 %) | 4 | **63** |

Over **all** expected steps (6,935, including those no bridge can compare): today 67.7 %, L6 84.4 % (learn: 69.0 %,
86.9 %). Per case, L6 against today: steps more / same / fewer in 129 / 20 / 1 cases (the one fewer is in W2),
arrows 145 / 5 / 0.

**Learn against holdout, L6** (steps found over comparable):

| | Learn | Holdout | Gap |
|---|---|---|---|
| W1 | 99.4 % | 97.9 % | −1.5 points |
| W2 | 98.8 % | 96.3 % | −2.5 points |
| W3 | 97.4 % | 94.8 % | −2.6 points |
| All | 98.4 % | 96.3 % | −2.1 points |
| Arrows, all | 96.0 % | 96.1 % | +0.1 points |
| Whole map agrees, all | 63 of 150 | 63 of 150 | 0 |

**Criteria.**

| Criterion | W1 | W2 | W3 | Verdict |
|---|---|---|---|---|
| (a) ADR-125, steps: L6 ≥ today | 1,847 ≥ 1,550 | 1,900 ≥ 1,662 | 2,106 ≥ 1,486 | **PASS** |
| (a) ADR-125, arrows: L6 ≥ today | 1,967 ≥ 1,015 | 1,952 ≥ 1,045 | 2,032 ≥ 865 | **PASS** |
| (a) ADR-125, whole map agrees: L6 ≥ today | 26 ≥ 3 | 23 ≥ 0 | 14 ≥ 1 | **PASS** |
| (b) owner's rule: holdout steps rate ≤ ~5 points below learn | −1.5 | −2.5 | −2.6 | **PASS** (all: −2.1) |

**Verdict:** both pre-agreed holdout criteria pass on every wave. What this run does not cover: ADR-125's second
condition, every frozen reference map (`l6-golden.ts`, measured on the learn side as before), and the open points of
the external review (F20, F29 and the deferred findings) remain as they were. One holdout case of W2 has fewer steps
found under L6 than under today's engine; it was not opened.
