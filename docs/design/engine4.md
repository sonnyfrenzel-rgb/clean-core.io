# Engine 4.0: the new engine's module tree

Status: L0–L2, the Phase 0 foundation and the L3 upload layout (integrated on `integrate/engine4`, 22 November 2026). Owner decisions: ADR-124 and ADR-125 in
`docs/design/decisions.md`. Background: engine review `docs/design/engine-review-2026-11.md`, §2.4, §3, §4.3,
§8 and §11.

Engine 4.0 is built beside the shipping engine, in `lib/engine4/`, and is **inert**. No run, signature, audit
pack, page or route reads it until engine 4.0.0 is switched on behind its gate. It imports nothing from
`lib/abap/`, and nothing in the product imports it (`tests/engine4-layer-guard.spec.ts`). Every line is our own
code. Prior art supplied concepts only, and no third-party source is copied.

## Layers and contracts

| Layer | Module | Contract | State |
|---|---|---|---|
| L0 Lexer | `lexer.ts`, `tokens.ts` | `lex(source) → { tokens, diagnostics }` | built |
| L1 Statements | `statements.ts`, `statement-kinds.ts` | `statements(tokens, { macros? }) → Statement[]` | built |
| L2 Blocks | `blocks.ts` | `blocks(statements) → BlockTree` with recovery | built |
| Phase 0 | `parsed-source.ts`, `compat.ts` | `parseSource(source) → ParsedSource` (the shipping statement view, masks, container index) | built; **wired** into `readStatements` (ADR-133, 22.11.2026, `integrate/engine4`) |
| L3 Upload layout | `layout.ts`, `conventions.ts` | `layout(files) → UploadLayout`; `readUpload(files)` runs L0–L2 per part with L3's macros | built (layout and includes) |
| L4 references (first step) | `references.ts` | `references(statements, tree) → ReferenceTable`: every SAP reference with line, use and resolution | built, inert |
| L4 graded | `graded.ts`, `lib/knowledge/` | `gradeReferences(table) → GradedReference[]`: SAP's facts and a standing per reference (no A–D letter) | built, inert |
| L4 values | `values.ts` | `valueAt(valueContext(statements, tree), name, statement) → ValueAnswer`: scoped, loop- and call-aware, FORM parameters over call sites, provenance | built, inert |
| L3 declarations | `declarations.ts` | `declarations(statements, tree) → Declarations`: classes, interfaces, members, implementations | built, inert |
| L5 calls | `calls.ts` | `callGraph(statements, tree) → CallGraph`: routines, edges with dispatch and FINAL pruning, reachability | built, inert |
| rest of L3–L6 | — | screens, handler registration, exception routing, process model (review §8.1) | later |

`index.ts` is the public surface. `readSource(source)` runs L0 and L1 in one call and returns the statements
together with the diagnostics of both layers.

### L0: characters to tokens

- **Token kinds:** `word`, `number`, `textLiteral` (`'…'`), `stringLiteral` (`` `…` ``), the string-template
  pieces `template`, `templateBegin`, `templateMiddle` and `templateEnd`, `fieldSymbol` (`<fs>`), `pragma`
  (`##…`), `comment`, `pseudoComment` (`"#EC`), `period`, `colon`, `comma`, `punct` (brackets and every
  operator, including `->`, `=>`, `~`, `-`, `?=`, `&&=`), `nativeSql` and `unknown`.
- **Position:** every token stands on one line and carries its 1-based row and column, its offset and
  `spaceBefore`. ABAP treats blanks as syntax: `ls-f` is component access while `a - b` is subtraction, and
  `m(` is a call while `m (` is not.
- **Keywords are not decided here.** ABAP reserves no word (`DATA data TYPE i.` is valid), so L1 decides by
  position.
- **String templates are split like JavaScript template literals.** Each embedded expression is ordinary
  tokens between template pieces. Expressions may nest templates and may break across lines. Template *text*
  cannot span lines.
- **Native mode** applies after `EXEC SQL.` up to `ENDEXEC`, and in an AMDP body up to the line that starts
  with `ENDMETHOD`. Each native line becomes one `nativeSql` token, and ABAP's rules for `"`, `:` and `.` do
  not apply inside it.
- **Tolerance:** an unterminated literal or template text closes at the end of its line. A stray `}` or an
  unknown character becomes an `unknown` token. Each case gets a diagnostic and lexing continues. The lexer
  never throws.
- **Every character is accounted for:** `uncoveredCharacters(source, tokens)` is empty for every input. This
  holds for 600 seeded random inputs and for all 394 corpus files.
- **One rule is inherited from the shipping engine.** An indented `*` is a comment only where no statement
  is open. Inside an open statement it is a multiplication (`isAbapCommentLine`).

### L1: tokens to statements

- A statement ends at a period. A chain becomes one statement per part. Each part holds the head's tokens
  followed by its own, plus `headCount`, `chain { index, count, colon }` and its terminator (`,` or `.`).
  `start` and `end` cover the part's own tokens. A colon or comma inside brackets, a literal or a template
  never splits the statement.
- **The kind table** (`statement-kinds.ts`) has 240 rows and 237 kinds, plus 5 shape kinds (`Assignment`,
  `MethodCall`, `MacroCall`, `NativeSql`, `Unknown`). Classification runs in a fixed order:
  1. Shape: `x = …` (any assignment operator, and including `DATA(x) = …`) and a functional call chain.
  2. The table: the longest pattern of leading *units* wins. A unit is a run of words joined without blanks
     by `-`, `~`, `->` or `=>`.
  3. A macro defined earlier in the source, or passed in from another include of the upload.
  4. Otherwise `Unknown`. The diagnostic applies to that one statement only, and its neighbours are not
     affected.
- Each row also carries the block columns that L2 will use: `opens`, `closes`, `middle`, `candidate` (a
  `SELECT` loop is a block only if `ENDSELECT` closes it) and `event`. The rows for
  `CLASS … DEFINITION LOCAL FRIENDS`, `… DEFERRED`, `… LOAD` and `INTERFACE … LOAD` have no `opens`, so none
  of them can open a block.
- **Contexts:** `abap`; `macro` (the body between `DEFINE` and `END-OF-DEFINITION`); `native` (one
  `NativeSql` statement per region).
- Adding a statement kind means one table row and one sample in `tests/engine4-statements.spec.ts`. The
  sample map is typed `Record<StatementKind, …>`, so a new row does not compile until its sample exists.
- **Two L1 rules added with L2.** A `SELECT` whose list holds only aggregates (`COUNT(*)`, `SUM( x ) AS s`,
  in the classic form or after `FIELDS`) and no `GROUP BY` returns one row, so it is `Select`, not the
  candidate `SelectLoop`; inside a `SELECT … ENDSELECT` loop it no longer takes the loop's `ENDSELECT`. And a
  `DEFINE` inside an open macro body is read as ABAP, not as body text: a macro cannot define a macro, so the
  body before it lost its `END-OF-DEFINITION`.
- **Owner default for decimals (14.11.2026):** `12.50` stays one `number` token and gets an
  `unquoted-decimal` warning.

### L2: statements to the block tree

`blocks(statements) → { root, blocks, owner, diagnostics }`, pure and linear. `readSource(source)` now runs
L0, L1 and L2 and returns the tree with the statements.

- **What a block is.** Every block kind of the table (`opens`/`closes`): the routines FORM, METHOD, FUNCTION
  and MODULE; CLASS and INTERFACE; DEFINE; the control blocks IF, CASE, LOOP, DO, WHILE, TRY,
  `SELECT … ENDSELECT`, `AT … ENDAT`, PROVIDE, `ON CHANGE OF`, `CATCH SYSTEM-EXCEPTIONS`; enhancements,
  enhancement sections, test seams and test injections. Besides those, `event` (START-OF-SELECTION,
  `AT SELECTION-SCREEN` and the other `event` rows) and `program`, the root around everything.
- **Shape.** A block has its opener and closer statement indices, an inclusive statement range, source
  positions, a `name` (routine, class, interface, macro, or the event as written, upper-cased), its parent
  and depth, and branches. A branch starts at the opener or at a middle statement (`ELSEIF`, `ELSE`, `WHEN`,
  `CATCH`, `CLEANUP`) and lists its children in source order: statements and nested blocks. Heads and
  closers are not children. `owner[i]` is the innermost block of statement `i`. `enclosingBlocks(tree, i)`
  returns the chain of blocks around it.
- **`termination`:** `closer`, `implicit` (event blocks and the program, which have no closer) or `unclosed`.
  An unclosed block always has an `unclosed-block` diagnostic.
- **Placement.** FORM, FUNCTION, MODULE, CLASS, INTERFACE and event blocks stand at program level or in an
  enhancement. METHOD stands in a class. A DEFINE does not stand in a DEFINE. An opener that does not fit
  closes the blocks around it until it fits. This one rule ends an event block at the next event, FORM,
  MODULE, FUNCTION, CLASS or INTERFACE (not at a DEFINE, which is no processing block), and it ends an
  unclosed IF or FORM before the next FORM instead of nesting the next FORM inside it. A METHOD with no
  class around it stands at program level with a `block-outside-container` info, so a pasted method still
  reads.
- **Closers and middles** take the nearest open block of their kind. The blocks above it end on the
  statement before and are flagged. A control closer or middle never reaches across a routine, class,
  interface, event, macro or enhancement. A closer or middle with nothing to take is a leaf with an
  `unexpected-closer` or `unexpected-middle` warning.
- **Indentation breaks a tie.** If the nearest open block of the kind stands in another column than the
  closer, and one of the next eight blocks of that kind further out stands exactly in the closer's column,
  that one takes the closer, and the nearer ones are the unclosed ones. When an inner `ENDLOOP` is lost, the
  inner LOOP is flagged, not the outer one whose `ENDLOOP` still stands. Code without matching indentation
  falls back to the nearest block. The look-back is a constant, so the layer stays linear.
- **Candidates.** A `SelectLoop` is a block only if its `ENDSELECT` arrives before something else ends it.
  Otherwise it is dropped without a diagnostic, and its statements belong to its parent.
- **Leaves.** Statements in the `macro` context (a macro body is text pasted elsewhere, and an `IF` in it is
  balanced where the macro is called) and native SQL. After `PROCESS …` (dynpro flow logic), `MODULE x.`
  calls a module and opens nothing.
- **Linear.** The scan pushes and pops every frame once and finds the nearest open block of a kind through
  one index stack per kind, not by walking the stack. A second pass builds the tree from the kept blocks.
  20,000 nested IFs, and 20,000 IFs followed by 20,000 stray `ENDLOOP`s, each take a few milliseconds and do
  not recurse.

## What the first step built (L0, L1)

- `lib/engine4/` with 5 files and 1,240 lines. No file exceeds 1,500 lines and no function exceeds 150 lines;
  the guard enforces both limits.
- Specs, all server-free, 290 tests in total:
  - `engine4-lexer.spec.ts` (17): golden token streams, positions, tolerance, random and corpus input.
  - `engine4-statements.spec.ts` (256): one test per kind, plus boundaries, chains, ranges, Unknown
    isolation, macros, native SQL and shape before keyword.
  - `engine4-acceptance.spec.ts` (12): the three lexical defect classes of review §2.4, and metamorphic
    checks for case, line breaks and chaining.
  - `engine4-shadow.spec.ts` (2): see below.
  - `engine4-layer-guard.spec.ts` (3): the import rules and the size limits.
- **Shadow comparison:** `scripts/engine4/shadow.ts` (`npx tsx scripts/engine4/shadow.ts [--samples]`).
- **Speed:** new L0+L1 against the old `readStatements` on the 1,000-line starter example concatenated with
  itself, median of 5 runs:

  | Lines | New | Old |
  |---|---|---|
  | 1k | 4 ms | 15 ms |
  | 10k | 18 ms | 119 ms |
  | 25k | 46 ms | 270 ms |
  | 50k | 93 ms | 1,120 ms |

  The new layers scale linearly.

## Shadow numbers of L0/L1 (14.11.2026)

**Corpus:** 7 starter examples and the benchmark's learn halves (`split.json` `learn` + `w3_learn`). That is
394 files and 33,688 lines. The holdout is never opened. Each file is read by both engines. Statements are
aligned by start line and by their text with whitespace removed and case folded.

| Measure | Value |
|---|---|
| Statements: old / new | 18,257 / 18,250 |
| Aligned (same start line and text) | 18,230, 99.85 % of old |
| End line agrees on aligned pairs | 100.00 % |
| Keyword statement or expression agrees | 18,172, 99.68 % |
| Block-opener role agrees (on the old engine's block kinds) | 100.00 % |
| `Unknown` statements (new) | 1 (0 since the L3 step, which settles BM-141) |
| Uncovered characters / lexer errors | 0 / 0 |

Each disagreement category, with a verdict:

- **`inline-declaration-is-an-assignment`, 57 cases. Verdict: new right.** For `DATA(lv) = …`, the old
  reader reports the keyword `DATA`, and the statement looks like a declaration to every
  `keyword === 'DATA'` check. The new reader classifies it as `Assignment`. The inline declaration stays
  visible in the tokens for L4 symbols.
- **`native-sql-region`, 27 old-only and 20 new-only statements in 3 files (the 1,000-line starter, BM-020,
  BM-095). Verdict: new right.** The old reader joins the native body and `ENDEXEC` into one statement (for
  example `SELECT … ENDEXEC`), and it cuts native SQL at every period. In BM-020 the qualified names
  `k.kunrg` and `p.netwr` split one cursor statement into fragments that do not exist (`kunrg, k`,
  `waerk, SUM( p`, …). The new reader produces `ExecSql`, one `NativeSql` statement and `EndExec`.
- **`call-or-assignment-starting-with-a-keyword-name`, 1 case. Verdict: new right.** `check( cs_order ).`
  (BM-214) calls a method named `check`. The old reader takes it for a `CHECK` statement.
- **`Unknown`, 1 case. Verdict: unclear and expected.** `RP_PROVIDE_FROM_LAST` in BM-141 is an SAP HR macro
  from an include that the upload does not contain. L3 (upload layout and includes) will settle it. The
  corpus has 93 other macro calls: 21 call a macro defined in the same file, and 72 call one defined in
  another include of the same case. The shadow passes each case's macro names across its files, as L3 will
  do, so all 93 are recognised. Without that, the 72 would be `Unknown`.
- **No disagreement is unexplained.** The shadow spec fails on any disagreement that no category covers, and
  on any drop below these numbers.

The block-opener agreement is 100 % only because this corpus is clean. The three defect classes of §2.4
(`LOCAL FRIENDS`, `INTERFACE … LOAD`, a template expression across lines) do not occur in it. They are
proven as acceptance tests in `engine4-acceptance.spec.ts` instead. The 300-file real-code sample of the
review is the fuzz corpus for phase 1. Under ADR-125 (5) it stays outside the repository, so it is not part
of these specs.

## L2 step (14.11.2026)

### What it built

- `lib/engine4/blocks.ts` (341 lines), exported from `index.ts`; `readSource` returns the tree.
- `tests/engine4-blocks.spec.ts` (53 tests): one block per kind (typed `Record<BlockKind, …>`), branches,
  names, event blocks, every recovery rule, candidates, macro bodies, native SQL, flow logic, and the tree
  invariants (proper nesting, every statement exactly once as head, closer or child, owners consistent) over
  the starter examples and 300 seeded random statement soups. Plus a lexer test for the decimal warning and
  two shadow tests.
- `scripts/engine4/shadow.ts` compares L2 with `readBlocks`; `scripts/engine4/shadow-damage.ts` compares
  recovery on damaged code; `scripts/engine4/timing.ts` measures both engines.

### Shadow on the clean corpus (394 files, 33,688 lines)

| Measure | Value |
|---|---|
| Blocks of the old kinds: old / new | 2,729 / 2,729 |
| Same opener and kind | 2,729, 100 % |
| Same end line and termination | 2,729, 100 % |
| Unterminated: old / new | 0 / 0 |
| Containers (routines, classes, function modules, event blocks) with the same kind, name and lines | 1,221 of 1,221 |
| Enclosing chain agrees on aligned statements | 18,230 of 18,230 |

No difference, so there is nothing to explain, and neither engine reports a false unterminated block. The
blocks that only the new layer has (`function`, `event`, `enhancement`, …) are outside the old kinds and not
counted.

### Shadow on damaged code

The clean corpus cannot show recovery, so `shadow-damage.ts` deletes one closer line per damage, at a
quarter, half and three quarters through each file's closers: 962 damages. Per engine: was the block that
lost its closer flagged, how many other regions moved (collateral), and how many other blocks were flagged.

| Measure | Old | New |
|---|---|---|
| Block that lost its closer flagged | 907 / 962 | 961 / 962 |
| Damages with collateral | 64 | 44 |
| Collateral regions | 68 | 49 |
| False unterminated blocks | 35 | 2 |

The 56 damages where the outcomes differ fall into three categories:

- **`indentation-picks-the-block-that-lost-its-closer`, 34. Verdict: new right.** An inner `ENDIF` or
  `ENDLOOP` is deleted. The old engine gives the outer closer to the inner block and flags the outer block,
  which is complete. The new layer follows indentation and flags the inner one.
- **`function-module-is-a-block`, 20. Verdict: new right.** The old engine never reports an unclosed
  `FUNCTION`. The new layer flags it.
- **`unclosed-macro-body-reads-on-as-macro`, 2 (BM-067, BM-229). Verdict: the old reading is better here;
  open question 5.** Once `END-OF-DEFINITION` is lost, L1 reads the rest of the file as macro text until the
  next `DEFINE` or `END-OF-DEFINITION`, so the code behind it has no blocks. The old engine reads it on as
  code.

Every damage outside these categories has the same outcome in both engines, collateral included. The
causes of that shared collateral have not been analysed one by one yet.

### Speed

Median of 5 runs, the 1,000-line starter concatenated:

| Lines | New L0+L1 | New L2 | Old `readStatements` | Old `readBlocks` |
|---|---|---|---|---|
| 1k | 3 ms | 0.6 ms | 21 ms | 0.3 ms |
| 10k | 19 ms | 2.6 ms | 155 ms | 1.6 ms |
| 25k | 69 ms | 12 ms | 492 ms | 7.5 ms |
| 50k | 152 ms | 21 ms | 851 ms | 10 ms |

L2 alone is slower than `readBlocks` because it builds the full tree with branches and owners. The old
module returns ranges and copies of the enclosing chains. Read together, the new L0–L2 take 81 ms at 25k
lines, and the old statement and block readers take 500 ms.

## Phase 0 "parse once": the foundation (15.11.2026)

Owner go of 15.11.2026. Engine review §4.3 and §11 step 2; ADR-125 (4).

### Which route, and why

**The `ParsedSource` and its proof are built in `lib/engine4/`. No reader in `lib/abap/` has moved yet.**
Wiring is the next step, and it needs an owner decision.

ADR-125 (4) makes Phase 0 the strand's first piece: "the parsed source of 3.5.0 is built on L0/L1 rather
than written twice". But (1) says that `lib/abap/` imports nothing from `lib/engine4/` until the switch,
and (2) says the strand is wired into nothing before engine 4.0.0. (4) names no exception to either rule,
and `tests/engine4-layer-guard.spec.ts` enforces (1). Moving one reader onto `ParsedSource` would break that
guard and change the ADR, which is not this step's call to make. So this step builds everything the move
needs and proves it neutral. Each reader can then move with no new design work once the owner allows it.

### What it built

- `lib/engine4/parsed-source.ts`: `parseSource(source, { macros? }) → ParsedSource`, exported from
  `index.ts`. Everything in it is computed once:
  - `source`, `lines`, `tokens`, `statements` (L1), `tree` (L2) and `diagnostics`. The tokens keep
    comments, pseudo-comments, pragmas, literal texts and qualified names (`ls-f`, `lo->m`, `cl=>m`)
    exactly as written. A reader that looks one of them up in a curated list loses nothing.
  - `compat`: the shipping `AbapStatement[]`, built from the tokens (`compat.ts`). `CompatStatement` has
    the shape of `AbapStatement` field for field, so it is assignable to it by structure without an import.
  - `maskedText(i)`: the shipping `maskLiterals(compat[i].text)`, derived from the token kinds (literal
    contents blanked, delimiters kept, a template's `{ … }` blanked). This is what replaces the
    `maskLiterals(…)` calls, 81 of them in `lib/` outside `statement-reader.ts`.
  - `maskNonCode()` and `maskComments()`: the whole-source masks, derived from the tokens and computed on
    first use.
  - `containers`: routines, classes, function modules and event blocks from the block tree, in the shipping
    order. `containerAt(line)` answers like the shipping `containerAt`, but by lookup instead of a scan
    over every container (the review's `containerAt` hotspot).
  - `recovered`: L2 had to recover (an unclosed block or a closer with nothing to close).
- **Two places copy a shipping reading that L1 deliberately does not share**, so that the move is neutral.
  Native SQL between `EXEC SQL` and `ENDEXEC` is cut at every period, and its last piece is joined with
  `ENDEXEC`. The AMDP body stays one statement, and its `"…"` identifiers are masked as comments. The
  shadow category `native-sql-region` is where L1 is right. Fixing it is a gated reading later, not
  Phase 0.

### The proof: `scripts/engine4/shadow-parsed.ts`

Run with `npx tsx scripts/engine4/shadow-parsed.ts [--samples]`. The spec is
`tests/engine4-parsed-source.spec.ts`. The corpus is the same one as the L0/L1 shadow: the starter
examples and the benchmark learn halves, never the holdout.

| Check, per file | Corpus (394 files, 33,688 lines) | Damaged (962 sources) |
|---|---|---|
| `compat` deep-equal to `readStatements` | 394 / 394 (18,257 statements) | 961 / 962 |
| `maskedText(i)` = `maskLiterals(text)` | 18,257 / 18,257 | 48,662 / 48,662 |
| `maskNonCode()` / `maskComments()` identical | 394 / 394 each | 962 / 962 |
| `containers` identical, order included | 394 / 394 | 814 / 962; all 148 others `recovered` |
| `containerAt` identical on every line | 394 / 394 | 814 / 962 |

**Why this proves a move neutral.** A reader is a pure function of the statements, the masks, the
containers and the source. On a file where all of these are identical, the reader cannot tell
`ParsedSource` from the shipping products, so its output, and every frozen digest built from it, stays
the same. On the corpus that holds for every file. The shipping frozen oracles and goldens
(`engine-version-rebuild`, the three `golden-master` specs) and the benchmark learn halves were run on
this branch. They are unchanged by construction, because `lib/abap/` is untouched.

**Where it is not neutral, and pinned** (the spec fails if this list changes):

- **Damaged code, containers.** The 148 damages where L2 recovers differently from `readBlocks` (see "Shadow
  on damaged code" above; L2 is right). Every one of them has `recovered` set. A neutral wiring keeps the
  shipping container reader for a recovered source until a gated reading switches it.
- **An AMDP method that lost its `ENDMETHOD`** (1 damage, BM-258). The shipping reader then reads the body
  as ABAP, and the compat view keeps it native.
- **Outside the corpus:** a template expression across lines (review §2.4; the shipping reader ends the
  statement in the wrong place), an unterminated literal (the shipping mask runs on into the next
  statement), and `CLASS … DEFINITION LOCAL FRIENDS` (review §2.4; the shipping reader opens a class
  container). In each of the three the new reading is the right one. Wiring would change it, so each one
  needs a gate, or a fallback to the shipping reader where `diagnostics` name the case.

### Speed: `scripts/engine4/timing-parse.ts`

"One read" means producing every product `ParsedSource` hands over (statements, blocks/containers, the mask
of every statement, both whole-source masks, `containerAt` for every line). The shipping way and
`parseSource` are compared on the 1,000-line starter concatenated, median of 5:

| Lines | Shipping way | `parseSource` | Factor |
|---|---|---|---|
| 1k | 23 ms | 5 ms | 4.3× |
| 10k | 197 ms | 44 ms | 4.4× |
| 25k | 1,072 ms | 213 ms | 5.0× |
| 50k | 2,227 ms | 287 ms | 7.8× |

The evidence pass today re-reads and re-masks the same text again and again. Under the V8 profiler
(`--profile`), `buildAbapEvidence` spends **285 of 612 ms (47 %) at 1k lines and 4,732 of 7,098 ms (67 %)
at 10k lines** in `statement-reader.ts` and `block-structure.ts` (self time). Parse once can remove that
share, down to the one read above. The end-to-end "after" can only be measured once readers consume
`ParsedSource`, so this step reports no product speed-up.

### The wiring step, pending the owner (settled by ADR-133; built, see "Phase 0 wiring")

1. **Decision:** an ADR-125 amendment that lets `lib/abap/` import `lib/engine4/parsed-source` (and only
   that) before the switch, as the "shared foundation" of (4), with the layer guard narrowed to that one
   module.
2. One entry point (`buildAbapEvidence`, `buildProcessFacts`, …) calls `parseSource` once and passes the
   `ParsedSource` down. Readers that take `statements: AbapStatement[]` take `parsed.compat`, and
   `maskLiterals(s.text)` becomes `parsed.maskedText(s.index)`. A recovered source keeps `readBlocks` for
   its containers. One reader per commit, and the frozen digests and goldens run on each.
3. Then item 3 below.
### Phase 0 wiring (22.11.2026, `integrate/engine4`)

ADR-133 (1) settled the decision above: from the 3.5.0 line today's engine may read `ParsedSource`. The wiring is
built and proven byte-neutral. It is a pure refactor: no engine version gate, no change to any signed output.

**What is wired** (`lib/abap/statement-reader.ts`, `block-structure.ts`, `callback-registrations.ts`):

1. **`readStatements(source)` reads through `parseSource(source).compat`.** The 3.x scanner stays as
   `readStatementsShipping` and answers wherever the two readings could differ (`parseOnceFallback`):
   - a lexer error: an unterminated literal, template, template expression or native SQL block, a stray brace,
     an unknown character;
   - an L2 recovery (`recovered`);
   - native SQL or AMDP anywhere in the source (`EXEC SQL`, `ENDEXEC`, `BY DATABASE`);
   - a string template whose `{ … }` runs across lines (review §2.4; also the ER-01 case of a multi-line
     template whose last line holds a `"`);
   - a period inside a template expression, a period between two digits (`ls_p000.1`, `4.03.2011`), an unquoted
     decimal.
   Each class was found or confirmed by the mutation run below; the parsed view never serves one of them.
2. **One reading per build.** `withParsedSource(fn)` wraps the entry points `buildAbapEvidence`,
   `buildProcessFacts` (so `buildProcessSkeleton`) and `buildBusinessStatements`. Inside it a source is read
   once and `maskLiterals(text)` is computed once per text. Every caller gets fresh copies, so a reader that
   changes its list cannot change the next reader's. The scope ends with the build, so no customer source is
   kept in memory after it. The builders are synchronous, so two requests cannot share a scope.
3. **Hotspots** (review §4.3): `containerAt` answers from a painted index from the second lookup in the same
   list on (the scan stays as `containerAtScan`, the reference); `namesThisProgram` reads what a statement writes
   into a variable once per list and variable, not once per ALV registration.
4. **Verify mode:** `ENGINE_PARSE_ONCE_VERIFY=1` makes every parsed reading also run the scanner and throw on a
   difference. **Kill switch:** `PARSE_ONCE_READER = false` restores the 3.x reader everywhere.
5. The layer guard allows exactly one import of the strand from the product:
   `lib/abap/statement-reader.ts` → `../engine4/parsed-source` (`tests/engine4-layer-guard.spec.ts`).

**Proof of neutrality**

| Check | Result |
|---|---|
| `tests/fixtures/engine-v3.2.0-frozen.json`, new: 330 digests of evidence and route (7 starters, 150 learn cases, 8 probes, both editions), captured from `lib/` at 6ee15d05 **before** the wiring (`scripts/engine/frozen-digests.ts capture`) | 330 / 330 unchanged after the wiring, in verify mode |
| `engine-version-rebuild.spec.ts`: the v3.0.11 (610) and v3.0.12 (616) frozen oracles | unchanged, in verify mode |
| The three `golden-master` specs | pass, in verify mode |
| Mutation run `scripts/engine/parse-once-neutrality.ts`: the corpus and 29,550 mutated sources (CRLF, tabs, deleted, duplicated and split lines, truncation, inserted `'`, `|`, `"`, `{`, `.`) | 20,728 served by the parsed view, **0 differ** from the scanner; 8,822 fall back |
| The same on the external real-code sample (312 files, 23,400 sources) | 13,992 served, **0 differ**; 9,408 fall back (897 of them templates across lines) |
| Before the fallback rules were complete, the same run found 18 differing sources | each one is a class above now |
| Server-free specs that import `lib/` (about 490 files, 6,653 tests, the engine, golden and frozen specs among them) in verify mode | pass; the one red test (`firestore-rules.spec.ts`) needs the emulator and is unrelated. Specs that talk to the emulators were left out (shared emulators) |
| `tests/parse-once-wiring.spec.ts` | corpus byte for byte, the fallback classes, scope and copies, the container index against the scan on every line |

**Speed** (`buildAbapEvidence`, the 1,000-line starter concatenated, this machine, Node 24):

| Lines | Before | After |
|---|---|---|
| 1k | 348 ms | 116 ms |
| 10k | 7.6 s | 0.9–1.9 s |
| 20k | 25.2 s | 2.8–4.0 s |
| 25k | 31.7 s | 5.0 s (target: under 8 s) |
| 50k | 82.6 s | 10–11 s |

**Scaling guard** (`scripts/engine/scaling-guard.ts`, `tests/engine-scaling-guard.spec.ts`; 2× input ≤ 2.4× time,
median of 3): 1k → 2k 1.72×, 10k → 20k 2.12×, 25k → 50k 2.19×. Before the wiring 10k → 20k was 3.3×. The rest of
the superlinear time sits in `callback-registrations` (`valueAlongTheRun`, per registration) and `call-graph`;
both are hotspots for the next step, not needed for the guard.

**Frozen digests per release** (`scripts/engine/frozen-digests.ts`, `tests/engine-frozen-digests.spec.ts`): a
format-2 fixture per release over starters, learn halves and probes (never the holdout), captured once and never
regenerated; the spec checks every such file. The release routine should run `capture --engine vX.Y.Z --commit
<sha>` on the release commit (not yet in a workflow).

**Not done, needs the owner:** `engineDigest` in every run (review §4.2 C, §8.3). It changes what `/api/runs/create`
stores and signs, so it is no neutral refactor. Proposal: SHA-256 over the sorted `lib/abap/**` and
`lib/engine4/**` sources plus the catalog `sourceSha256`s, computed at build time into a generated module, written
on the run's model card beside `engineVersion`; a digest that matches no frozen release reads "unreleased build".

## L3 step: upload layout and includes (15.11.2026)

Owner go 15.11.2026. This is the first half of L3 in the engine review §8.1, the upload layout and the include
graph. The second half (class and interface declarations, screens) is still to come.

### Contract

`layout(files) → UploadLayout` takes `files: { name, source }[]` exactly as the product receives them:

- one pasted source;
- several files;
- an abapGit folder, where `.xml` and other non-source files are left out with a `not-source` note;
- the joined source a project stores.

`readUpload(files)` runs the layout. It then reads every part through L1 and L2 with the macro names the layout
supplies, and returns the parts in reading order.

- **`parts`**: one per file, or one per region of a joined source. Each part carries:
  - `name`: what an `INCLUDE` calls it;
  - `file`;
  - `lineMap`: back to the file's rows, for a part cut out of a joined source;
  - `object`, `role` (see below) and `how` (the reason it was attached to its object);
  - `header`;
  - `includes`: every `INCLUDE` statement with its row, its `IF FOUND` flag, its target and its state (`resolved`,
    `missing`, `optional-missing`, `generated`, `cycle` or `repeated`);
  - `defines`: classes, interfaces, function modules, FORMs, modules and macros, each with its row and whether
    it is global;
  - its L0 tokens and L1 statements, so nothing is lexed twice.
- **`objects`**, in reading order. Each has:
  - `type`: `program`, `functionGroup`, `functionModule`, `class`, `interface`, `typePool` or `include`. An
    `include` object is a loose include with no host;
  - `main`: null when the upload lacks the main part;
  - `order`: its parts in the order SAP reads them;
  - `missing`: each with the part and row that names it, whether it is optional, and whether it is a customer
    name;
  - `macros`: the macros visible in the object, and `systemMacros`, the system macros among them.
- **`primary`**: the first object. **`order`**: every part once, the objects in order, each object's parts in
  its own order.
- **`diagnostics`**: file-level, with these codes:
  - errors: `include-cycle`, `include-repeated`;
  - warnings: `missing-include` (a customer include, not `IF FOUND`), `duplicate-part`, `second-header`;
  - info: `missing-sap-include`, `include-shared`, `missing-main`, `not-referenced`, `joined-source`,
    `not-source`.
- **`activatable`**: false when an include loops or is included twice. Each part is still read once.

Pure. `layout.ts` (about 550 lines) and `conventions.ts` (about 200 lines) import only within `lib/engine4/`. The
naming conventions are data in `conventions.ts`.

### How an upload is read

1. **Parts.** Every file becomes one part, named by abapGit's part name or else by its file name without the
   extension. A single pasted file, and the main text of a joined source, are named by their header instead,
   because their file name tells nothing. A joined source is cut back into its files at the product's
   markers, and the `INCLUDE` lines the join commented out are restored. This gives the same parts and the
   same order as the original files (spec). The marker texts are declared again in `conventions.ts`, and a
   spec fails if they ever differ from `include-resolution.ts`. The `INCLUDE` statements come from L1, so:
   - `INCLUDE: a, b.` names two includes;
   - a commented-out `INCLUDE`, and `INCLUDE STRUCTURE`/`TYPE`, name none;
   - a class include written with `=` padding (`zcl_x=====ccdef`) is one name.
2. **Anchors.** A part founds or joins an object by what it says about itself:
   - an abapGit name (`.clas`, `.intf`, `.fugr.<part>`);
   - a header (`REPORT`/`PROGRAM`, `FUNCTION-POOL`, `CLASS-POOL`, `INTERFACE-POOL`, `TYPE-POOL`);
   - a `SAPL…` name;
   - a global `CLASS … DEFINITION PUBLIC` or `INTERFACE … PUBLIC`;
   - a `FUNCTION` statement in a file without an include suffix, which makes a function module of its own.

   A TOP include that carries the program's header is the TOP, not the main. That holds for `FUNCTION-POOL` in
   `LZFOOTOP` and for `PROGRAM sapmzfoo.` in `MZFOOTOP`.
3. **Includes.** Whatever an anchored part includes belongs to that part's object, transitively.
4. **Conventions**, for parts that nothing includes:
   - a class include suffix (`CCDEF`/`CCMAC`/`CCIMP`/`CCAU` after `=` or `_`; `CU`/`CO`/`CI`/`CP`/`CMnnn`
     only after `=` padding) joins that class;
   - an ABAP include-name suffix (`TOP`, `SEL`/`SCR`, `CLS`/`Cnn`/`Dnn`, `UXX`/`Unn`, `Fnn`, `Onn`, `Inn`, `Enn`,
     `Pnn`, `Tnn`, optionally after `_`) joins its host. `L<fg>…` belongs to function group `<fg>`, `M…` to
     module pool `SAPM…`, `ZX<grp>…` to SAP's exit group `X<grp>`, and any other stem to the report of that
     name. If the upload lacks the host, the host is created with `main: null`;
   - an object's name followed by `_` joins that object (`ZBP_I_X_LHC` joins `ZBP_I_X`);
   - anything else is a loose `include` object.

   A function module in a file of its own joins the function group when the upload holds exactly one.
5. **Order.** From the main part, includes are expanded in place, depth first, exactly where their `INCLUDE`
   statement stands. In an abapGit function group, `INCLUDE l<fg>uxx` is `generated`: the module files stand
   where UXX would. Parts the main does not reach follow in SAP's include role order. So does the whole
   object when it has no main, or when it is a class whose main file holds no `INCLUDE`. The role order is:
   1. class local definitions, then class macros;
   2. TOP;
   3. main;
   4. the class sections;
   5. selection;
   6. local classes;
   7. UXX, then function modules;
   8. class local implementations, then methods;
   9. FORMs;
   10. PBO, then PAI;
   11. events;
   12. local implementations;
   13. other includes;
   14. tests.

   Objects are ordered by type (program, function group, function module, class, interface, type pool, loose
   include), with a main part before none, then by name. The order of the files never matters (spec), except
   for which of two copies of a part is kept.
6. **Macros.** An object's macros are the `DEFINE`s of all its parts, wherever they stand, plus the system
   macros that apply. A part sees the macros of every object that reads it. Another object's macros are not
   visible (spec: a class does not see a report's TOP macros).

### `RP_PROVIDE_FROM_LAST`, settled

The macro comes from the macro include `DBPNPMAC` of the HR logical databases PNP, PNPCE and PAP. Such a program
gets the include from its logical database; it does not upload it. The logical database is a program attribute,
not source, so L3 recognises the attachment by its traces in the source: `NODES peras`, `TABLES pernr`,
`GET pernr`/`GET peras`, or an `INCLUDE dbpnpmac` the code names itself. When one of these is present, the object
sees `RP_PROVIDE_FROM_LAST` and `RP_PROVIDE_FROM_FRST` as **system macros** (`systemMacros`, `from:
'hrLogicalDatabase'`). The hyphenated spellings (`RP-PROVIDE-FROM-LAST`, `RP-PROVIDE-FROM-FRST`) come from the
obsolete macro table `TRMAC` and are always visible. `INFOTYPES` alone is not a trace, because it is also used
without a logical database. A `DEFINE` of the same name in the upload wins. Only names are kept; macro bodies
are not, because expanding them is later work.

Source of the convention: the HR documentation "Programming Utilities for the Logical Databases PNP and PAP"
(PAXX, `PYINT_RMAC`), and community answers that cite it ("the program using the macro must contain the include
DBPNPMAC"). No SAP site was accessed by script. BM-141 now reads as a `MacroCall`, so the L0/L1 shadow has
**0 `Unknown` statements** (it had 1), and its spec floor is now 0.

### The shadow replaces the per-case macro union

`scripts/engine4/shadow.ts` and `shadow-damage.ts` now take each file's macros from `layout` (`macrosByFile`).
Before, they used the union of all `DEFINE`s across the case's files. L3 recognises **94 macro calls**; the
per-case union recognised 93, and no macros at all recognised 21. The difference is BM-141's system macro. No call
the union recognised is lost. BM-172's IDoc function module uses `STATUS_SETZEN` from `LZPOSTOP`, and it reaches
that macro by joining the only function group of the upload. The L0–L2 shadow numbers are otherwise unchanged.
The damage shadow is unchanged: 961/962 blocks flagged, 2 false.

### Shadow against the shipping upload path (15.11.2026)

`scripts/engine4/shadow-layout.ts` (`npx tsx scripts/engine4/shadow-layout.ts [--cases]`) runs on 157 uploads:
the 7 starter examples and the 150 learn cases. 86 of the uploads have several files, and the corpus has 394
files. The holdout is never opened. Three readings are compared:

- **join:** `resolveIncludes`, the join behind the own-code upload and a batch run;
- **concat:** `BM_CONCAT=1`, the file with the header first, then the rest by file name;
- **L3.**

| Measure | Value |
|---|---|
| Files read: join / L3 | 308 / **394** (the join leaves out 86) |
| Objects found by L3 | 101 programs, 31 function modules, 12 function groups, 77 classes, 2 interfaces, 19 loose includes |
| Same main file as the join | 128 of 157 (81.5 %) |
| The join's files in the same relative order in L3 | 133 of 157 (84.7 %) |
| Same missing includes as the join | 147 of 157 (93.6 %) |
| BM_CONCAT order equal to L3 order | 103 of 157 (65.6 %) |
| Macro calls recognised: L3 / per-case union / none | 94 / 93 / 21; `Unknown` 0 / 1 |

Every difference falls into a named category; `unexplained` is empty, and the spec fails if a new one appears:

- **`dropped-by-join:further-object`, 62 files. Verdict: L3 is right, as designed.** The join reads one program
  per upload and drops other programs, classes and function modules ("one project, one program"). L3 keeps every
  object. Whether a project reads all of them is a product decision (question 10).
- **`…join-reads-local-class-as-global-class`: 24 files in 15 multi-file cases; main 3, order 2, missing 10.
  Verdict: L3 is right, and this is a defect in the shipping upload.** `classifySource` matches the first
  `CLASS x DEFINITION` anywhere in a file, whether it is `DEFERRED` or local, and renames the include to that
  class. Two things follow:
  - `INCLUDE zrep_top.` finds nothing. The include is reported as not uploaded (BM-180, -208, -218, -288,
    -293, -295, -298: the TOP and the `C01`), and the join leaves it out as a "second program";
  - in the own-code upload the same file becomes a `second-program` **error**, which blocks the start. A
    second include with the same local class becomes `duplicate-different`.

  Reproduced in process on a three-file report: TOP with `CLASS lcl DEFINITION DEFERRED`, plus `C01`.
  `assembleOwnCode` refuses it. This matters beyond the benchmark: 15 of the 86 multi-file learn uploads hit it.
  It is a 3.x fix outside this strand (question 11).
- **`main:program-before-other-objects`, 20, and `order:other-main-object`, 15. Verdict: L3 is right (review §5
  #8).** In a report plus global class upload, the join takes whichever headed file comes first, often the
  class, and drops the report. L3 puts programs first.
- **`main:function-before-class`, 6. Verdict: a default (question 12).** With no program in the upload, L3
  reads a function module or group before classes. The join takes the first file.
- **`order:no-main-program-workbench-order`, 7. Verdict: L3 is better.** A function group or module pool
  without `SAPL…`/`SAPM…` is read TOP, function modules, FORMs, PBO, PAI. The join reads TOP and then file-name
  order, so `F01` comes before `U01`.
- **BM_CONCAT:**
  - `concat-ignores-include-order`, 34. The concatenation puts `_F01` before `_TOP` by name, so declarations come
    after their use. L3 follows the `INCLUDE` statements;
  - `concat-ignores-workbench-order`, 11;
  - `concat-interleaves-objects`, 9.

  This is a measurement artefact of the benchmark, not of the product. The product joins the same way as the
  join above.
- **`macro:system-macro`, 1 (BM-141).** See above.

### Specs

`tests/engine4-layout.spec.ts`, 28 tests, server-free:

- the conventions (suffixes, hosts, class includes, customer names, marker parity);
- one pasted source: a report, a fragment, a class, a function module, a joined source cut back with its line
  map, and unpaired markers;
- a report with chained, commented and `STRUCTURE` includes;
- independence from upload order;
- missing customer/SAP/`IF FOUND` includes;
- cycle and repeat;
- unreferenced includes;
- the `DEFERRED` TOP case, against the shipping join;
- duplicates and non-source files;
- report plus class (§5 #8);
- a lone function module joining the only group;
- function groups with and without `SAPL…` in plain and abapGit naming (UXX `generated`);
- customer exits;
- module pools with and without `SAPM…`;
- abapGit classes, SAP class-pool includes, plain-named class parts;
- the macros (cross-include, not cross-object, the HR system macro, TRMAC, an own `DEFINE` winning);
- the shadow, with floors.

The layer guard covers the two new files.

## Knowledge sources (owner requirement 15.11.2026)

Engine 4 has to use everything the shipping engine already knows, wherever it helps. This section lists every
curated list and reference source the shipping engine and its neighbours use, where each lives, how it is kept
current, and at which layer it should enter engine 4. Paths are relative to the repository root. Counts were
taken on 15.11.2026.

### Synced sources (weekly workflows; each opens a `chore/*` branch for review)

| Source | Data | Read today by | Sync | Licence | Engine 4 layer |
|---|---|---|---|---|---|
| SAP Cloudification Repository, release states (25,467 objects) | `lib/abap/generated/cloudification-repo.latest.json` | `catalog-service.ts`, `catalog-index.ts`, `sap-code-copy.ts`, then the grade Level A–D | `scripts/sync-cloudification-repo.ts`, `npm run sync:catalog`, `sync-catalog.yml`, Mon 06:00 UTC | Apache-2.0 (`THIRD-PARTY-NOTICES.md` §1) | L4 (a known SAP type, table or class is *void* but named, not unknown); L5 (target `external` with a release state); the readings |
| Cloudification object classifications (8,600) | `…/cloudification-repo.classifications-sap.json` | same | same | Apache-2.0 | L5/readings (the grade Level A–D stays outside signed packs) |
| Private Edition snapshots (4 releases) | `…/cloudification-repo.pce-*.json` | `catalog-snapshots.ts` | same, every release | Apache-2.0 | readings (grade per target release) |
| Released classes (1,417) and interfaces (3,356) | `…/released-classes.latest.json`, `…/released-interfaces.latest.json` | `key-user-candidates.ts`, `lib/transformation/*` | derived by the same sync | Apache-2.0 | L4: `TYPE REF TO` a released class or interface resolves to a known external type; L5: calls to them are `external` |
| SAP identifiers: CDS views 13,947, function modules 3,091, communication scenarios 54 | `lib/abap/generated/sap-identifiers.json` | `lib/sap-identifier-lists.ts` and the UI (the engine only cites it) | `scripts/sync-sap-identifiers.ts`, `npm run sync:identifiers`, Mon 06:45 UTC | Apache-2.0 plus CC BY 4.0 per fact | **L3** (a `CALL FUNCTION` target that is SAP's is no missing upload); L5 (`external` function module) |
| DSAG ABAP guide, structure and hashes only | `lib/generated/dsag-abap-guide.json` | `lib/dsag-guide.ts`, `lib/dsag-citations.ts` | `scripts/sync-dsag-guide.ts`, Mon 07:00 UTC | CC BY 4.0 | rule citations in the readings and findings (L6 and beyond), not parsing |
| SAP reference repos: cheat sheets, flight, Clean ABAP, abap-file-formats (metadata and hashes) | `lib/generated/sap-references/*.json` | `lib/sap-references.ts` | `scripts/sync-sap-references.ts`, `npm run sync:sap-references`, Mon 07:15 UTC | Apache-2.0, CC BY 3.0, MIT | L1 (statement kinds to cover, checked against the cheat-sheet topics); **L3** (abap-file-formats: the object types and their file parts); test inputs only as hashes, never as copied source |
| ABAP file format JSON schemas | `lib/generated/aff-schemas/*.json` | `lib/transformation/aff-schemas.ts` | same | MIT | L3, later: BDEF/CDS/SRVD files as data objects of an upload |
| SAP Architecture Center metadata | `lib/generated/sap-architecture-center.json` | `lib/sap-reference-architectures.ts` | `npm run sync:architecture-center` | Apache-2.0 | none (design and decision layer) |

### Hand-curated lists (TypeScript constants, no sync)

| List | Where | Engine 4 layer |
|---|---|---|
| SAP API catalog: tables mapped to released successors (about 80) | `lib/abap/sap-api-catalog.ts` | readings and the transformation; L5 for "is this target SAP's" |
| CDS catalog (6 table sets) | `lib/abap/cds-catalog.ts` | readings |
| SAP dictionary: tables, fields, values, function modules and BAPIs, transactions, authorisation objects | `lib/abap/sap-dictionary.ts` (pure data) | L4 (known SAP tables and fields as typed *void*); L6 (business names) |
| Plain glossary, business glossary, German terms, program domain | `lib/abap/plain-glossary.ts`, `business-glossary.ts`, `german-terms.ts`, `program-domain.ts` | L6 and the business language, not parsing |
| Level A–D, legacy technology, copied SAP code, header rules, key-user tools | `lib/abap/abcd-classification.ts`, `legacy-technology.ts`, `sap-code-copy.ts` (the `SAPM`/`SAPL` rule), `header-rules.ts`, `key-user-candidates.ts` | readings on top of L3–L5. **L3** gives `sap-code-copy` its objects: a `SAPL…`/`SAPM…` main is now an object with a type |
| Keyword and stop lists (`EVENT_KEYWORDS`, `CONDITION_KEYWORDS`, `SQL_KEYWORDS`, `KNOWN_TYPE_GROUPS` with 16 type groups, `SYSTEM_STRUCTURES`, `HYPHENATED_KEYWORDS`, …) | spread through `block-structure.ts`, `engine-rules.ts`, `security-review.ts`, `table-dependencies.ts`, … | **L1**: the kind table replaces the keyword lists, and the shadow proves it; `KNOWN_TYPE_GROUPS` belongs in **L3** (a `TYPE-POOLS` name that is SAP's is no missing upload) and L4 |
| Scope items and scenarios, SAP naming aliases | `lib/sap-scope-items.ts`, `lib/sap-curated-lists.ts`, `lib/sap-naming.ts` | readings (not the engine's parse) |
| Starter examples (7 files) | `public/starter-examples/` | every shadow and spec; already used by L0–L3 |

### What L3 uses today, and what it adds

- The **conventions** are new data in `lib/engine4/conventions.ts`. The shipping engine had none of them. It
  only knew abapGit's file names (`include-resolution.ts`) and `SAPL…` in `lib/portfolio/batch-split.ts`. The new
  data covers:
  - ABAP include-name suffixes;
  - `L<fg>`, `M…`, `SAPL…`/`SAPM…` hosts;
  - `ZX…` exit includes;
  - class-pool includes `CCDEF`/`CCMAC`/`CCIMP`/`CCAU`/`CU`/`CO`/`CI`/`CP`/`CMnnn`;
  - abapGit parts;
  - the customer namespace;
  - the HR system macros.

  They are written from SAP's include naming and abapGit's file layout (concept only, review §12, prior art
  SAP/abap-file-formats).
- Not used yet, and next for L3:
  - `sap-identifiers.json` function modules, so a `CALL FUNCTION 'BAPI_…'` is never mistaken for a missing
    upload;
  - `KNOWN_TYPE_GROUPS`, so `TYPE-POOLS slis` is no question to the reader.

  Neither changes the layout's contract; both feed `missing` and L5.

### How `lib/engine4` consumes them without importing `lib/abap` (ADR-125 (1))

**Proposal (default built for L3, not yet for the synced data): a pure data tree `lib/knowledge/`.**

- **Synced JSON stays where the syncs write it.** Engine 4 reads it through `lib/knowledge/`: one small module per
  source, with no imports apart from a JSON import and its types. Each module exports frozen lookups such as
  `isSapFunctionModule(name)` and `releaseStateOf(object)`. The parsing and normalising code that is pure today
  moves there: `cloudification-repo.ts` already has no imports.
- **Hand-curated constants move out of logic files into `lib/knowledge/`** as pure data, for example the SAP
  dictionary and the type groups. `lib/abap/` re-exports them, so the shipping engine's behaviour and the frozen
  digests do not change. The move is a neutral refactor that the digests prove.
- **The layer guard allows exactly two import roots** for `lib/engine4/`: `./` and `../knowledge/`. A second
  guard keeps `lib/knowledge/` pure: no imports from `lib/abap/`, `lib/engine4/`, React, Firebase or I/O. The data
  then has one home and two readers, and neither engine depends on the other.
- **Versioning.** Every knowledge module exports its source's `meta`: URL, commit or `sourceSha256`, and fetch
  date. A future signed engine 4 run can record which knowledge it read, as `engineDigest` does for code (review
  §8.3).
- **Licences.** Only data that is already synced and licensed (`THIRD-PARTY-NOTICES.md`, `NOTICE`) enters, as it
  is today. No third-party source text is copied. The DSAG and reference syncs hold structure and hashes only, and
  they stay that way.
- Until that tree exists, an engine 4 layer that needs a list either keeps its own small table of names, as
  `conventions.ts` does, or waits. It never imports `lib/abap/`.

## Real-code sample (15.11.2026)

The sample stays outside the repository (ADR-125 (5)); only aggregate numbers are recorded here. Both shadow
scripts read it with `--corpus <MANIFEST.json> [--group <g>]` (`manifestCorpus` in `shadow.ts`). The
manifest records each file's repository, licence, commit and path.

- **Public group: 300 files, 156,047 lines** from 17 public GitHub repositories whose `LICENSE` file is MIT
  (12 repositories, 244 files) or Apache-2.0 (5 repositories, 56 files), checked before cloning. These
  include abapGit, abap2xlsx, the ABAP cheat sheets, abapOpenChecks, the ABAP SDK for Azure, code pal, ajson,
  ABAP Logger, mockup loader and several standalone reports. Files are deduplicated by content hash. About
  half carry legacy markers: 40 programs or includes, 29 function-group files (12 of them dynpro flow logic),
  33 plain reports or includes, 192 FORMs, 101 event blocks, 74 macros with 1,079 macro calls, 8 function
  modules, 21 modules and 14 `SELECT … ENDSELECT` loops. The rest are classes (114), local classes (16),
  test classes (54) and interfaces (14).
- **Owner groups: 12 files, 18,544 lines** of real or realistic legacy programs, read in place and never
  copied: 4 owner examples, plus 8 further programs. 4 of the further 12 files the owner supplied were byte
  for byte copies of owner examples and are counted once. One is a different version of a starter example.

### Shadow on the clean sample

| Measure | Public (300) | Owner (12) |
|---|---|---|
| Statements: old / new | 88,084 / 88,118 | 17,619 / 17,620 |
| Aligned, end line agrees on aligned pairs | 99.96 %, 100 % | 99.99 %, 100 % |
| Uncovered characters / lexer errors | 0 / 0 | 0 / 0 |
| `Unknown` statements (new) | 12 | 0 |
| Blocks of the old kinds: old / new | 13,680 / 13,465 | 1,854 / 1,853 |
| **Unterminated: old / new** | **167 / 1** | **0 / 0** |
| Containers with the same kind, name and lines | 5,926 of 6,083 | 414 of 414 |

**The one block L2 reports as unterminated is a true positive.** A public learning program spells `ENDIF`
as `ENFIF`; the file does not compile. **So L2 gives no false unterminated block on the clean sample.**

The old engine gives 166 false ones. They have five causes, and L2 reads each of them correctly:

- 96 `MODULE` calls in dynpro flow logic: the old engine opens a module block for each.
- 26 `CLASS … DEFINITION LOCAL FRIENDS`: the old engine opens a class block.
- 21 functional calls of a method named `module(`.
- 21 `IF`, `CASE` and `METHOD` blocks where a string template breaks across lines (review §2.4).
- 2 assignments to a variable named `class`.

Every other L2 difference on the sample also traces to a file holding one of these causes, or to a macro
body whose `IF` the old engine nests as code. The enclosing chains differ on 10 % of the public statements,
almost all of them behind a `LOCAL FRIENDS` line. 8,372 of the 8,443 sit in the 17 files that have one.

### Damage shadow on the sample

817 damages (one closer line deleted at a quarter, half and three quarters of each file). The script now
counts apart the flags an engine already gives on the undamaged file. On the learn corpus there are none,
so its numbers above are unchanged.

| Measure | Old | New |
|---|---|---|
| Block that lost its closer flagged | 755 / 817 | 816 / 817 |
| Damages with collateral | 60 | 11 |
| Collateral regions | 97 | 90 |
| False unterminated blocks caused by the damage | 59 | 9 |

The outcomes differ in 173 damages, and the script names a cause for each of them. In 165 the new outcome
is better:

- 82 where only the old engine's flags on the undamaged file carry over.
- 58 where indentation picks the block that lost its closer.
- 22 in dynpro flow logic, where `MODULE` is a call.
- 3 where a function module is a block.

In the other **8 the new outcome is worse: `unclosed-macro-body-reads-on-as-macro`**. These 8 damages
account for all 9 false flags and for 79 of the 90 collateral regions. The one victim that is not flagged
sits in a file whose closers are indented two columns deeper than their openers. The nearest block takes
the closer, and the old engine does the same.

### Speed on the sample

All 312 files, median of 5: new L0+L1 680 ms, new L2 51 ms, old `readStatements` 4,762 ms, old `readBlocks`
31 ms. The largest file (9,459 lines) takes 24 ms in L0+L1 and 2 ms in L2. The old reader takes 196 ms.

## Integration on `origin/dev` (22.11.2026)

Branch `integrate/engine4`, cut from `origin/dev` 6ee15d05 (v3.2.0 plus the post-release docs), with the four strand
branches merged: `build/engine4` (L0–L2), `build/engine4-parse-once` (Phase 0), `build/engine4-l3` (L3 layout) and
`build/engine4-sample-tools` (external sample). All four share e8151ad6 and were 218 commits behind `dev`. The strand
stays inert: `tests/engine4-layer-guard.spec.ts` passes, nothing outside `lib/engine4/`, `scripts/engine4/` and the
`engine4-*` specs imports it.

Conflicts were in the shared files only (`CHANGELOG.md`, `docs/design/engine4.md`, `lib/engine4/index.ts`,
`scripts/engine4/shadow*.ts`, `tests/shard-plan.json`); the code of the four branches did not overlap. The shard
plan was taken from `dev` and refreshed (`node scripts/test/shard-plan.mjs refresh`).

**One spec changed because `dev` moved under it.** `engine4-layout.spec.ts` asserted the shipping upload's
local-class defect (question 11): `resolveIncludes` reported `ZREP_TOP` and `ZREP_C01` missing. 3.2.0 fixed the
defect (07cf0e32, "an include with a local class stays an include", ADR-134 Q11), so the spec now asserts that the
shipping join and L3 agree. The L3 shadow moved with it (below).

Checks on the integrated tree: `npx tsc --noEmit` clean; `npm run lint` 0 errors (416 warnings, all pre-existing on
`dev`); the eight `engine4-*` specs, 379 tests, pass server-free
(`npx playwright test -c playwright.serverfree.config.ts tests/engine4-`).

Every offline shadow re-run against **today's** shipping readers (`dev`, 218 commits newer than the branches):

| Shadow | Result on 22.11.2026 | Change from 15.11. |
|---|---|---|
| `shadow.ts`, corpus (394 files, 33,688 lines) | statements 18,257 / 18,250, aligned 99.85 %; L2 blocks 2,729 = 2,729, containers 1,221 = 1,221, chains 100 %; `unexplained` 0 | none |
| `shadow-damage.ts`, corpus (962 damages) | victim flagged old 907, new 961; false unterminated old 35, new 2 | none |
| `shadow-parsed.ts` (Phase 0 proof) | `compat` = `readStatements` 394 / 394; masks 18,257 / 18,257; containers and `containerAt` 394 / 394; damaged 961 / 962, containers 814 (all others `recovered`) | none: today's readers still match `ParsedSource` byte for byte |
| `shadow-layout.ts` (157 uploads) | join reads 335 files (drops 59, all `further-object`), L3 394; main file agrees 131 (83.4 %); missing includes agree 157 (100 %) | join-reads-local-class category gone (fixed in 3.2.0); main 128 → 131, missing 147 → 157 |
| `shadow.ts --corpus` sample (312 files, 174,591 lines) | statements 105,703 / 105,738, aligned 99.96 %; `Unknown` 12; unterminated old 167, new 1 (the true `ENFIF`) | none |
| `shadow-damage.ts --corpus` sample (817 damages) | victim flagged old 755, new 816; false unterminated old 59, new 9 | none (ADR-134 Q5/Q6 not built yet, see next steps) |
| `timing.ts` (L0+L1 / old statements) | 1k 3 / 13 ms, 10k 20 / 117 ms, 25k 45 / 568 ms, 50k 147 / 1,119 ms | within noise |
| `timing-parse.ts` (one read, old / new) | 1k 4.0×, 10k 3.3×, 25k 5.0×, 50k 5.3× | within noise (this machine, Node 24) |

## ADR-134 Q5, Q6 and Q9 built (22.11.2026, `build/engine4-p12`)

- **Q5, a lost `END-OF-DEFINITION`** (`statements.ts`, `blocks.ts`): a macro body ends at the first routine, class,
  interface or event boundary, or at the first statement that starts a line at or left of the `DEFINE` column. The
  statement is read as code again, and L2 ends the `DEFINE` before it as `unclosed` (the `unclosed-block`
  diagnostic stands on the `DEFINE`).
- **Q6, indentation only where damage is** (`blocks.ts`): `blocks()` reads first as the compiler does (the
  nearest open block takes every closer). Only if that pass finds damage (an unclosed block, a stray closer or
  middle) is the routine around the damage read a second time with indentation as the tie-breaker (look-back 8).
  Two linear passes at most. A spec shakes the indentation of every starter example (0–12 columns per line): no
  diagnostic, the same tree.
- **Q9, `GET <node>`** (`statement-kinds.ts`): rows `GetBit`, `GetCursor`, `GetLocale`, `GetPfStatus`,
  `GetRunTime`, `GetDataset`, `GetProperty`; then `GetNode` (`GET <node> [LATE] [FIELDS …].`) is an event block.
  The compat container view (`parsed-source.ts`) folds a GET event into the event right before it, or leaves it
  out, as `readBlocks` does, so `ParsedSource.containers` stays the shipping view.

| Shadow | Before (22.11. integration) | After |
|---|---|---|
| Damage, learn corpus (962) | victim flagged 961, collateral 1 region, false unterminated 2 | 961, collateral 1, false **1** |
| Damage, public sample (781 of 300 files) | — (817 incl. owner: collateral 90, false 9) | 780 / 781 flagged, collateral **1**, false **1** |
| Damage, owner copy (36 of 12 files, `scratch/engine4-sample-desktop`) | | 36 / 36, collateral 0, false 0 |
| Clean public sample: unterminated old / new | 167 / 1 | 167 / 1 (unchanged) |
| Learn corpus L2 containers | 1,221 = 1,221 | 1,220 + 1 range cut by a GET event (BM-151), + 3 new GET events (BM-141, -146, -151), category `get-node-is-an-event` |
| Category `unclosed-macro-body-reads-on-as-macro` | 8 | gone |

The damage shadow now also accepts an event block that ends earlier because the deleted line was its last
statement (an event has no closer); this changes no number of the old engine.

**Neutrality** (these three files feed today's reader through `parseSource`): frozen digests 330 / 330 unchanged;
mutation run on the corpus 29,550 sources, 20,728 served, 0 differ; on the public sample 22,500 sources, 13,454
served, 0 differ.

**Owner sample path.** `manifestCorpus` refuses any file under `Desktop`, `OneDrive…` or `mike-local`. The owner
group is read from `scratch/engine4-sample-desktop` through a manifest of its own, never through the `source`
paths of `scratch/engine4-sample/MANIFEST.json`.

## L4: references (22.11.2026, first step of Phase 2)

Engine review §8.1 L4 ("symbols") starts with the part a reader of clean core needs first: **every SAP object the
code points at, countable, with its line**. An external review (22.11.2026) named the gap in today's engine: only
`SELECT` tables and `CALL FUNCTION` literals become findings; `TYPE REF TO cl_gui_alv_grid`,
`cl_salv_table=>factory( )` and `CREATE OBJECT` get none, although the catalog already grades classes and
interfaces (1,461 CLAS and 3,385 INTF rows; `gradeSapObject` answers `CL_GUI_ALV_GRID` and `CL_SALV_TABLE` B,
`IF_HTTP_CLIENT` D). The gap is extraction, not knowledge. This step closes the extraction, inert.

### Contract

`references(statements, tree) → ReferenceTable` (`lib/engine4/references.ts`, exported from `index.ts`):

- `references`: one `Reference` per name, in source order, with
  - `kind`: `class`, `interface`, `classOrInterface` (the syntax does not say which: `TYPE REF TO x`, `x=>c`),
    `exception`, `type`, `table` (database table or view, CDS included), `functionModule`, `messageClass`,
    `authorizationObject`, `transaction`, `program`, `transformation`, `typePool`;
  - `use`: `typeRef`, `type`, `staticAccess`, `interfaceAccess`, `instantiation`, `cast`, `catch`, `raise`,
    `raising`, `inherit`, `implement`, `friend`, `declare`, `read`, `write`, `call` / `callRemote` /
    `callUpdateTask` / `callNewTask` / `callBackgroundTask`, `message`, `authorityCheck`, `callTransaction`,
    `leaveToTransaction`, `submit`, `performInProgram`, `transform`, `typePool`;
  - `statement`, `row`, `col`; `component` (`TYPE vbak-vbeln`), `number` (`MESSAGE e001(zmsg)`);
  - `resolution`: `static` (a name), `literal` (`'X'`), `constant` (`CONSTANTS … VALUE`), `value` (`DATA …
    VALUE`, never written again), `assigned` (a literal on the straight path before the use), `onlyValue`
    (every write in the source puts the same literal in), `declaredType` (`CREATE OBJECT o` with `o TYPE REF TO
    x`), `dynamic` (unresolved: `name` null, `candidates` = every literal the source writes into the variable);
  - `via`: the variable and the row its value was set on;
  - `defined`: the source defines the name itself (local class, interface or type; the uploaded class).
- `definitions`: the classes, interfaces and types the source defines.
- `counts`: references per kind that the source does not define — the countable claim.

**Straight path** (`assigned`): the last mention of the variable before the use is a literal write, and the write
stands in the same branch of every block around it as the use (the L2 branch path is a prefix). A write in the
`THEN` branch and a use after `ENDIF`, or in the `ELSE` branch, is no straight path. Any other mention between
(a read, an `INTO`, a `CHANGING`) ends the straight path: the claim is conservative by construction.

**What it does not do:** it knows no catalog. Whether a name is SAP's, its level, its release state and its
successor are the consumer's question: today the shadow asks `lib/abap/catalog-service.ts` (scripts may);
engine 4 will ask `lib/knowledge/` (ADR-133 (2)) at L5/the readings. Level and successor are therefore not fields
of `Reference`; a graded reference is `Reference & { level, state, successor }` one layer up. It does not follow
data across routines (L4 proper: scopes and data flow) and does not expand macros (it reads macro bodies as code).

### What is extracted, by statement

| Source | Reference |
|---|---|
| `TYPE x`, `TYPE [STANDARD…] TABLE OF x`, `TYPE LINE OF x`, `TYPE RANGE OF x`, `CREATE DATA … TYPE x`, `INCLUDE TYPE x`, `SELECT-OPTIONS … FOR x-f` | `type` (built-in and generic types left out) |
| `TYPE REF TO x` | `classOrInterface`, `typeRef` |
| `x=>m`, `x~m` (outside SQL) | `classOrInterface` `staticAccess`, `interface` `interfaceAccess` |
| `NEW x( )`, `CAST x( )`, `CONV/VALUE/CORRESPONDING/EXACT/REF x( )` | `class` `instantiation`, `classOrInterface` `cast`, `type` |
| `CREATE OBJECT o [TYPE x | TYPE (v)]` | `class` `instantiation`; without `TYPE` from `o`'s declaration (`declaredType`) |
| `CLASS … INHERITING FROM x`, `FRIENDS x`, `INTERFACES x`, `ALIASES … FOR x~m` | `class` `inherit`, `classOrInterface` `friend`, `interface` `implement` |
| `CATCH x y`, `RAISE [RESUMABLE] EXCEPTION TYPE x`, `RAISING x` (METHODS, FORM, EVENTS) | `exception` |
| `MESSAGE e001(x)`, `MESSAGE ID 'X'|v`, `REPORT … MESSAGE-ID x` | `messageClass` (with the number) |
| `AUTHORITY-CHECK OBJECT 'X'|v` | `authorizationObject` |
| `CALL TRANSACTION 'X'|v`, `LEAVE TO TRANSACTION` | `transaction` |
| `CALL FUNCTION 'X'|v [DESTINATION|IN UPDATE TASK|STARTING NEW TASK|IN BACKGROUND TASK]` | `functionModule` with the call form |
| `SUBMIT x|(v)`, `PERFORM f IN PROGRAM x`, `PERFORM f(x)` | `program` |
| `SELECT/OPEN CURSOR/WITH … FROM x | JOIN x | FROM (v)`, `UPDATE x`, `INSERT x FROM` / `INSERT INTO x`, `MODIFY x FROM`, `DELETE FROM x` / `DELETE x FROM`, `TABLES x` | `table` `read`/`write`/`declare`; a declared data object is an internal table, not a reference |
| `CALL TRANSFORMATION x|(v)`, `TYPE-POOLS x` | `transformation`, `typePool` |

### Shadow against today's evidence (`scripts/engine4/shadow-references.ts`)

For each reference the source does not define: the catalog's level (`gradeSapObject`, A–D or not listed) and
whether `buildAbapEvidence` names the object in a finding, on its line or anywhere. Corpus: 394 files (starters
and learn halves, never the holdout).

| Kind | Refs | Defined in source | Dynamic resolved / open | SAP-listed | A/B/C/D | Named by today (line / anywhere) | Listed C/D, never named |
|---|---|---|---|---|---|---|---|
| type | 3,207 | 520 | 0 / 0 | 2,378 | 52/0/1,951/375 | 3 / 413 | 2,016 |
| table | 754 | 0 | 0 / 1 | 516 | 1/0/263/252 | 476 / 701 | 47 |
| functionModule | 457 | 0 | 0 / 8 | 409 | 0/190/218/1 | 228 / 232 | 209 |
| classOrInterface | 403 | 35 | 0 / 0 | 159 | 31/71/24/33 | 1 / 1 | 57 |
| exception | 304 | 44 | 0 / 0 | 79 | 15/33/24/7 | 1 / 3 | 31 |
| messageClass | 145 | 0 | 0 / 7 | 1 | 0/0/1/0 | 0 / 0 | 1 |
| class | 114 | 32 | 0 / 2 | 41 | 21/4/16/0 | 0 / 1 | 16 |
| interface | 104 | 29 | 0 / 0 | 59 | 19/8/32/0 | 1 / 2 | 32 |
| authorizationObject | 33 | 0 | 0 / 0 | 23 | 0/0/23/0 | 0 / 0 | 23 |
| program, transaction, typePool, transformation | 42 | 0 | 1 / 4 | 33 | 0/0/33/0 | 25 / 25 | 13 |
| **all** | **5,563** | **660** | **1 / 22** | **3,698** | | **735 / 1,378** | **2,445** |

On the external real-code sample (312 files, more object-oriented): 25,468 references, 6,984 defined in the source;
classes, interfaces and exception classes 14,882 (of them 5,865 SAP-listed), named by today's evidence 79 times;
873 listed as C or D and never named.

**Verdict on the review's claim: confirmed.** Of 925 class, interface and exception references in the corpus
(338 SAP-listed), today's evidence names 7; 136 are listed C or D and never named. Tables and function modules are
covered (701 of 754 and 232 of 457 named; the function modules not named are mostly classic APIs and BAPIs that
today answer in the coverage report, not as findings).

**The other way round:** 11 objects today names that the table does not hold, all explained — `PERAS`
(logical-database node, question 9), names read out of native SQL and AMDP bodies (`WMS`, `:IT_VERBRAUCH;`),
enhancement and transport names that are no objects, and one CDS call with parameters that today names with its
bracket (`ZI_OFFENEPOSTEN(`). The spec pins the set.

**What the numbers say for the readings:** the `type` row is mostly DDIC data elements and structures, which the
catalog lists as C (not released for ABAP Cloud). Counting them is right; reporting each one as a finding would
be noise. A reading on top of L4 should group them (per object, per level) and show them in the IT view, not
as one finding per line. That is a product decision for the readings (question 18 below).

**Dynamic names in the corpus:** 23 of 5,563 are dynamic; 1 resolves (a transaction), 22 stay open with their
candidates. The resolution rules are proven by the spec, not by corpus volume; the sample adds 5 resolved and 98
open.

### Specs

`tests/engine4-references.spec.ts`: every kind on one program (33 references, each with row, use and
resolution), the branch rule, local definitions and internal tables, and the shadow floors.

## L4: values — which values a name can hold (22.11.2026, `build/engine4-p12`)

The independent engine review of 22.11.2026 (A1–A3) found the first-step resolver of the reference table unsound:
it took the last write in **source order**, across routines and event blocks, ignored scopes (a `CONSTANTS` of one
FORM resolved the same name in another) and ignored loops (a write after the use inside a `DO` never reached it).
Probe `p11`: a global set to `'Z_HARMLESS_READ'`, then `PERFORM call_it`, then set to `'BAPI_ACC_DOCUMENT_POST'`,
then `PERFORM call_it` again — the table answered `BAPI_ACC_DOCUMENT_POST` (`assigned`) for the call in the FORM.

`lib/engine4/values.ts` replaces it: `valueContext(statements, tree)` once, then `valueAt(context, name, statement)`
→ `{ name, resolution, row, candidates, provenance, scope }`. `references()` asks it for every dynamic name.

- **Scope from L2.** Names declared in a FORM, method, function module or module (including the FORM's and the
  method's parameters, from `FORM …` and the class definition's `METHODS …`) are that routine's; a class's attributes
  are the class's; the rest is global. Only mentions in the same scope count.
- **Straight path** (`assigned`, `value`): the last mention before the use is a literal write **in the same
  processing unit** (routine or event block), on a branch path that is a prefix of the use's; no loop around the use
  but not the write mentions the name; for a name that is not routine-local, no call (PERFORM, CALL FUNCTION/METHOD,
  a functional call, `CREATE OBJECT`, `RAISE EVENT`, a macro, an unknown statement) stands between them or in such a
  loop.
- **FORM parameters** (`parameter`): closed over every `PERFORM` of the upload, each actual resolved at its call site
  (literal, constant, or recursively, depth 4). No call site, a dynamic `PERFORM (lv)`, or `PERFORM f IN PROGRAM x`
  / `f(x)` (the reading cannot see that program's arguments) keep it open. The closed world is the upload.
- **Off the straight path** (`onlyValue`) every write in the scope must put in the same literal **and the start
  value must be that literal too**: a variable declared without `VALUE` can reach the use blank. The metamorphic
  spec found this: adding `g1 = 'Z_W'` in an uncalled FORM turned an open answer into `Z_W onlyValue`.
- **Provenance:** every answer lists the writes and call sites it read, with row, value and how (`declaration`,
  `constant`, `assignment`, `move`, `other`, `callSite`).

**Proof.** `tests/engine4-values.spec.ts`: A1 (scope: a constant of another FORM, a local hiding a global, a class
attribute per class), A2 (a write after the use in a loop; a write before it in the same iteration; a call in the
loop), A3 (two writes before two PERFORMs; a call between write and use opens a global, not a local; another event
block), FORM parameters (one value, two values, a constant passed in, no site, `IN PROGRAM`, dynamic PERFORM).
**Metamorphic:** 400 random reports with globals, FORMs, parameters, locals, IF/DO nesting and PERFORMs, each under
five transformations that only add paths (FORMs reordered, a write wrapped in IF, wrapped in DO, another call site,
another write in another FORM): no answer becomes more certain (`constant` > `value` = `assigned` > `parameter` >
`onlyValue` > open) or a different single value, over more than 3,000 compared answers.

**Shadow** (`scripts/engine4/shadow-values.ts`, the first-step resolver pinned in the script):

| Corpus | Dynamic names | Old resolved / open | New resolved / open | Changed |
|---|---|---|---|---|
| Learn corpus (394 files) | 23 | 1 / 22 | 1 / 22 | none |
| Public sample (300 files) | 101 | 4 / 97 | 2 / 99 | 2 newly open (`sy-msgid` in mockup loader: a call between write and use; the start value may reach the use) |
| Owner copy (12 files) | 2 | 1 / 1 | 1 / 1 | none |

Different single value: 0 everywhere. The real corpora hardly meet the unsound cases (their dynamic names were
open already); the probes and the metamorphic generator do. Inert: nothing in the product reads `values.ts`.

## Retiring the other splitters (22.11.2026, `build/engine4-p12`)

`declaration-parser.tokenize` and `plain-language`'s statement split now read the parse-once tokens, the way
`readStatements` does since Phase 0 — a pure refactor, no gate:

- `statement-reader.ts` exports `parsedSource(source)` (one `ParsedSource` per source and build inside
  `withParsedSource`, which `readStatements` now shares) and `periodStatements(parsed)`: the source statements cut at
  every period, chains not expanded, per row the text from the first to the last code token.
- `tokenize` joins those pieces with one blank, as its scan did; `plainStatements` collapses whitespace, as its scan
  did. Each keeps its 3.x scan (`tokenizeShipping`, `splitStatements`) as reference and fallback: every
  `parseOnceFallback` reason, plus for `tokenize` a **bare carriage return** (one line for the scan, a line break
  for the lexer) and for `plain-language` an **indented `*` line** (a comment for the lexer, code for the scan) and
  a **template with an escape** (`|a\|b|`: the scan knows no escape and ends the template there). The last two are
  defects of the old scans that the move keeps, byte-neutral; fixing them is a gated reading.
- Verify mode (`ENGINE_PARSE_ONCE_VERIFY=1`) compares both with their scans and throws on a difference.

| Proof | Result |
|---|---|
| `scripts/engine/splitter-neutrality.ts`, learn corpus + mutations (30,732 sources) | `tokenize` 21,116 served, 0 differ; plain 21,305 served, 0 differ |
| …public sample (23,400 sources) | `tokenize` 13,439 served, 0 differ; plain 13,432 served, 0 differ (the template-escape class was found here: 101 differences before the rule) |
| Frozen digests | 330 / 330 unchanged |
| Parse-once mutation run | 20,728 served, 0 differ (unchanged) |
| 355 server-free spec files that import `lib/` or `scripts/`, in verify mode | 6,137 passed; 5 failed, none from this change: two shard-plan checks (the new specs, refreshed below), the public-text inventory (`engine4.md` has no entry, as on `integrate/engine4`), and two that fail on this machine for reasons of their own (`tar` in `sec-2026-897-902`, CRLF in `test-run-lock`) |

## L3 second half: class and interface declarations (22.11.2026, `build/engine4-p12`)

`declarations(statements, tree)` (`lib/engine4/declarations.ts`) reads every `CLASS … DEFINITION` and `INTERFACE`
block of L2 and every `CLASS … IMPLEMENTATION`: options (global, ABSTRACT, FINAL, CREATE, FOR TESTING, INHERITING
FROM, FRIENDS, GLOBAL FRIENDS), and per member its section and flags — methods (static, abstract, final,
redefinition, constructor, class constructor, FOR TESTING, `FOR EVENT e OF t`, parameters with direction, passing,
type, OPTIONAL, DEFAULT, PREFERRED, RAISING, classic EXCEPTIONS), attributes (static, READ-ONLY, constant, type,
value; a `BEGIN OF … END OF` structure is one attribute), events, aliases, interfaces (with ABSTRACT/FINAL METHODS,
ALL METHODS ABSTRACT), types. Implementations map each `METHOD x.` (`INTF~M` included) to its L2 block — the input
of the call graph. `DEFERRED`/`LOAD` names are `announced`; `LOCAL FRIENDS` is a friendship, not a class.

**Shadow against `parseDeclarations`** (`scripts/engine4/shadow-declarations.ts`; `unexplained` empty on both):

| | Learn corpus | Public sample |
|---|---|---|
| Types old / new / options agree | 152 / 152 / 152 | 548 / 610 / 533 |
| Members old / new / agree | 514 / 439 / 424 | 5,693 / 5,480 / 5,428 |
| `old-reads-structure-components-as-attributes` | 64 | 177 |
| `old-reads-begin-of-as-an-attribute` | 22 | 72 |
| `new-reads-the-begin-of-structure-name` | 11 | 36 |
| `old-cuts-an-interface-method-name` (`METHODS if_x~m REDEFINITION` read as `IF_X`) | 8 | 30 |
| `old-splitter-stops-before-it` (the old splitter never closes a literal and reads nothing after it) | — | 77 types in 4 files |
| `old-reads-local-friends-as-a-class` | — | 15 |
| `method-named-like-an-option` (`METHODS abstract …`) | — | 2 |

Every category is an old-parser defect except the static flag of constants, which the shadow compares as the old
parser writes it: a constant is a static attribute in ABAP (`class=>c`), and L3 says so.

## L5 first step: the call graph (22.11.2026, `build/engine4-p12`)

`callGraph(statements, tree)` (`lib/engine4/calls.ts`): every routine (FORM, `METHOD CLASS=>M`, FUNCTION, MODULE,
event block, program level) and one edge per call — PERFORM (static; dynamic through `values.ts`; `IN PROGRAM`
external), CALL FUNCTION (through the reference table, so values resolve variables), method calls with the class
from the call or the receiver's declared type, **dispatch** over subclasses that redefine and over interface
implementers, **FINAL pruning** (a FINAL class or method has one target), `super->` without dispatch, constructors,
and `RAISE EVENT` to every `FOR EVENT` handler (an over-approximation until handler registration is read).
Reachability from the entries (events, program level, modules, function modules, public methods of a global
class, interface methods of a global class, class constructors, event handlers, FOR TESTING methods); `certain`
only without a dynamic or unresolved edge.

**Shadow against `readCallGraph`** (`scripts/engine4/shadow-calls.ts`; today has PERFORM edges only):

| | Learn corpus | Public sample |
|---|---|---|
| PERFORM edges old / new / agree | 217 / 217 / 217 | 326 / 326 / 326 |
| Unreachable FORMs old / new / agree | 296 / 296 / 296 | 34 / 34 / 34 |
| Method call edges static / dispatch / external / unresolved | 92 / 9 / 229 / 116 | 5,507 / 314 / 7,323 / 847 |

Not built yet: handler registration (`SET HANDLER`), callbacks by name (`callback-registrations.ts` today),
screens ↔ modules, user-exit includes, exception routing, chained calls past the first link, EML.

## L4: the symbol table (22.11.2026, `build/engine4-p12`, phase 2 step 1)

Until this step two readers kept a scope rule of their own: `values.ts` (which names are a routine's or a class's)
and `calls.ts` (which class a receiver is declared with — by name, the first `TYPE REF TO` in the source winning,
whatever its scope). `symbols(statements, tree)` (`lib/engine4/symbols.ts`) is the one table both read now.

- **Scopes:** `global` (program level, event blocks, and dialog modules — a `MODULE` has no local data in ABAP; the
  value reading had treated its `DATA` as local), `class:<name>` (attributes from L3), `routine:<kind> <name>#<block>`
  for FORM, method and function module.
- **Declarations** with their L3 `TypeUse`: `DATA`, `STATICS`, `CONSTANTS`, `FIELD-SYMBOLS`, `TYPES` (a namespace of
  their own: `TYPES x` does not hide `DATA x`), `RANGES`, `PARAMETERS`, `SELECT-OPTIONS`, `TABLES`, `NODES`, inline
  declarations, FORM parameters by section and position with their types, method parameters from the declaring class
  (a `REDEFINITION` takes the nearest superclass's signature, `INTF~M` the interface's). An inline `DATA(x) = NEW c( )`
  or `CAST c( )` has the reference type `c` (`inferred`).
- **Lookup** by ABAP's rule: the routine's names, then the attributes of the own class and its superclasses (not their
  private ones), then the globals. A name the table does not hold answers `global`, as the value reading always did.
- **Dispatch moved** to `lib/engine4/dispatch.ts` (class model, `dispatch`, `implementers`, `methodCalls`,
  `resolveMethodCall`, `methodSites`), so that `values.ts` can read call sites without a cycle through `calls.ts`.
- **Method parameters closed over their call sites** (`values.ts`): an `IMPORTING` or `CHANGING` parameter is
  `parameter` when every call site the dispatch resolves to the method passes the same value (named, `EXPORTING`, or a
  single positional actual for the only or `PREFERRED` importing parameter; an omitted optional one takes its `DEFAULT`
  literal). Open when the method can be called from outside the upload (public or protected method of a global class,
  an interface method of an interface the source does not define, event handlers, test methods, constructors), when a
  call with the same method name has a receiver of an unknown or foreign type (`TYPE REF TO object`, an SAP interface:
  it may hold one of the source's objects), on a dynamic method name, or on a `PARAMETER-TABLE`.

Two L3/L5 defects found on the way, fixed: a parameter written with the escape `!iv_x` kept the `!` in its name
(L3 `declarations`), so every escaped parameter was unknown to lookup; and `ls-comp->m( )` was read as a call on a
variable `comp` (today's reader does the same). The receiver is now the component, written whole, and stays
unresolved: the table holds no component types yet.

**Shadow against today's receiver typing** (`scripts/engine4/shadow-symbols.ts`, `readReferenceTypes` of
`method-resolution.ts`, which reads every `TYPE REF TO`, `NEW`, `CAST` and `CREATE OBJECT … TYPE` of the source into
one set per name, scope-blind). Method calls on a variable:

| | Learn corpus | Public sample | Owner copy |
|---|---|---|---|
| Calls on a variable | 255 | 5,800 | 58 |
| agree | 138 | 4,683 | 58 |
| both untyped | 101 | 556 | — |
| `old-two-scopes-new-one` (today gives up on two declarations in two scopes; the table takes the one in scope) | — | 360 | — |
| `old-from-assignment` (today adds the run-time class of `x = NEW c( )` and stays ambiguous; the table keeps the declared type, dispatch covers the subclasses) | 2 | 89 | — |
| `old-reads-a-structure-component-as-a-variable` / component untyped on both | 0 / 1 | 38 / 34 | — |
| `new-only` (escaped or scoped parameters, inline `NEW`) | — | 22 | — |
| `old-only:declared-nowhere-in-the-source` (a fragment: `go_log = NEW zcl( )` without a `DATA`) | 11 | — | — |
| `old-only:parameter-of-an-interface-not-in-the-source` (`if_oo_adt_classrun~main`'s `out`: today borrows another method's parameter of the same name) | — | 14 | — |
| `old-only:declared-without-ref-type` (`LIKE LINE OF`, a generic type) | 2 | 4 | — |
| unexplained | 0 | 0 | 0 |

Declarations read (public sample): 6,599 `DATA`, 5,059 method parameters, 2,591 inline, 1,453 attributes, 726 FORM
parameters; scopes: 300 global, 610 class, 4,698 routine.

**Effect on the layers that read it:**

| | Learn corpus | Public sample | Owner copy |
|---|---|---|---|
| Method call edges static / dispatch / external / unresolved, before | 92 / 9 / 229 / 116 | 5,507 / 314 / 7,323 / 847 | 299 / 0 / 6 / 0 |
| …after | 92 / 9 / 231 / 114 | 5,532 / 314 / 7,402 / 743 | 299 / 0 / 6 / 0 |
| Dynamic names resolved / open (values), before → after | 1 / 22 → 1 / 22 | 2 / 99 → **3 / 98** | 1 / 1 → 1 / 1 |
| PERFORM edges, unreachable FORMs | unchanged (217, 296) | unchanged (326, 34) | unchanged |

The newly resolved name is a method parameter: `lcl_test_base=>main_test( 'ZCL_MOCKUP_LOADER_STUB_FACTORY' )`, the one
call of a private class method, closes `CREATE OBJECT lo_dc TYPE (iv_factory_classname)`. Different single value: 0.

**Proof:** `tests/engine4-symbols.spec.ts` — local hides global, module data is global, the type namespace, protected
vs private superclass attributes, the redefinition's parameters and the escape, FORM parameter sections, inline `NEW`,
receiver typing by scope in the call graph; method parameters: one value, `DEFAULT`, positional, a second site, a
foreign-typed receiver and a dynamic method name, a variable actual, a public method of a global class; the shadow
floors. The metamorphic value spec (`engine4-values.spec.ts`, 400 reports × 5 transformations) passes unchanged.

**Not yet:** function module parameters (they stand in the `*"` comment interface, which L1 drops), structure
component types, `TYPE REF TO` through a typed table line (`LOOP AT lt INTO DATA(lo)`), interface attributes through
`intf~attr`.

## L5: the effect summary per routine (22.11.2026, `build/engine4-p12`, phase 2 step 2)

`effectSummary(statements, tree)` (`lib/engine4/effects.ts`): what every routine does to the world, directly and
through everything it calls — the input of a later LUW model and of the behaviour diff. It draws nothing and folds
nothing.

- **Direct effects** per statement, from the reference table and the statement kind: `dbRead`/`dbWrite` (a dynamic
  name through `values.ts`: one value, or its candidates and `open`), `authorityCheck`, `commit`/`rollback`
  (`COMMIT WORK`, `ROLLBACK WORK`, `BAPI_TRANSACTION_COMMIT`/`_ROLLBACK`), `updateTask` (`IN UPDATE TASK`),
  `updateTaskLocal`, `posting` (a BAPI that is not a read, or anything in the update task — the same reading list as
  `reachable-writes.ts`), `lock`/`unlock` (`ENQUEUE_*`/`DEQUEUE_*`), `batchInput` (`BDC_INSERT`, `CALL TRANSACTION …
  USING`), `entityRead`/`entityModify`/`entityCommit`/`entityRollback` (EML, `IN LOCAL MODE` and `PRIVILEGED` read
  past), `callTransaction`, `submit`, `remoteCall`. A macro call carries its body's effects on the call site.
- **Reached effects** travel along every L5 edge to a routine of the source (static, dispatched, dynamic with
  candidates) to a fixpoint; each keeps the callee it came through (`via`).
- **Program effects** from the entries; a source without an entry of its own (an include of FORMs, a pasted
  routine: no `REPORT`/`PROGRAM`/`FUNCTION-POOL`, no event, module, function module or global class) takes every
  routine as an entry, as `reachable-writes.ts` does.

**Shadow** (`scripts/engine4/shadow-effects.ts`): tables per file against `readTableDependencies`; the writes a run
reaches against `reachableWrites`; and every routine the process skeleton folds as a technical helper
(`notDrawn.technicalHelpers`) whose summary holds a substantial effect — the helper seam of the review (B2,
`directEffects` on `build/engine4-p3`).

| | Learn corpus | Public sample | Owner copy |
|---|---|---|---|
| Tables per file old / new / agree | 609 / 604 / 602 | 168 / 172 / 162 | 51 / 51 / 51 |
| Dynamic targets old / new open | 2 / 1 | 66 / 39 | 0 / 0 |
| Writes reached old / new / agree | 167 / 167 / 166 | 37 / 33 / 32 | 10 / 10 / 10 |
| Technical helpers / with an effect in the summary | 30 / **1** (commit) | 417 / **1** (read) | 82 / **1** (commit) |
| unexplained | 0 | 0 | 0 |

Every difference, named:

| Category | Learn | Public | What it is |
|---|---|---|---|
| `old-only:not-a-name` | 3 | 1 | today names `ZI_OFFENEPOSTEN(`, AMDP host variables `:IT_VERBRAUCH;`, `DATA'` |
| `old-only:native-sql-or-amdp-body` | 2 | — | `WMS`, `MSEG` inside native SQL / an AMDP body: engine 4 does not read SQLScript (a gap, not a defect) |
| `old-only:logical-database-node` | 2 | — | `PERAS` of `NODES`/`GET`: a read engine 4 does not count yet (LDB events are L2 since ADR-134 Q9) |
| `new-only:old-names-it-with-its-bracket` | 1 | — | the CDS call with parameters, `ZI_OFFENEPOSTEN` |
| `…a-data-object-declared-in-another-file-of-the-upload` (both) | 1 + 1 | — | `DELETE gt_rkwa.` in an F01 include whose `DATA gt_rkwa` stands in the main file: a per-file reading of either engine cannot see it; engine 4 reads it as the obsolete short form `DELETE dbtab`. Closes with the upload-wide summary (L3 objects) |
| `reach-old-only:old-reads-delete-dataset-as-a-table` | 1 | 1 | today's `DATASET` write |
| `old-only:old-reads-a-data-object-of-the-source-as-a-table` (+ reach) | — | 2 + 2 | `MODIFY ct_objects …`, a `TABLES` parameter: an internal table |
| `old-only:old-reads-a-static-attribute-as-a-table` (+ reach) | — | 2 + 2 | `DELETE zcl_smd_appl=>mt_obj INDEX …` read as table `ZCL_SMD_APPL` |
| `new-only:old-reader-lost-the-rest-of-the-file-at-a-literal` | — | 10 | `z_sde_standalone`: today's splitter stops at an unclosed literal (the known class); 10 real reads (`DD03L`, `DD07T`, `T777D`, …) |
| `old-only:old-reads-it-outside-a-sql-statement` | — | 1 | `LAYOUT` from a comment of the same file |
| `reach-new-only:old-reads-only-modify-entities-of` | — | 1 | `MODIFY ENTITY IN LOCAL MODE zdemo_…`: today reads only `MODIFY ENTITIES OF` |
| `helper-folded-with-effect:commit` | 1 | — | `FINALIZE_RUN` of the 1,000-line starter: its only effect is `COMMIT WORK`, which `directEffects` does not list — the skeleton folds the LUW end into its caller |
| `helper-folded-with-effect:dbRead` | — | 1 | `FIND_SOURCE_BRANCH` (abapGitServer): `##WARN_OK` before `SELECT` makes today's statement text start with the pragma, so `directEffects` misses the read |

**What the numbers say.** Table reading agrees almost everywhere, and every difference is a named defect of today's
regex readers or a gap engine 4 names (native SQL, logical databases, the per-file view). The helper seam is real but
narrow on these corpora: 2 routines on 529 folded helpers have an effect the skeleton cannot see, both LUW- or
pragma-related. The summary's value is for what comes next — LUW states, the behaviour diff — where today keeps
no per-routine record at all (`luw-states.ts` and `reachable-writes.ts` each re-read the text).

**Proof:** `tests/engine4-effects.spec.ts` (direct effects of every kind on one program, macro on the call site,
internal table not a write, reached effects with `via`, program effects from entries, a FORM include, an open dynamic
name with candidates; shadow floors).

## L5: dialog and control flow (22.11.2026, `build/engine4-p12`, phase 2 step 3)

`dialogFlow(statements, tree)` (`lib/engine4/flow.ts`) reads what is no plain call, as a model:

- **Screens ↔ modules:** `CALL SCREEN n [STARTING AT]`, `CALL SELECTION-SCREEN`, `SET SCREEN`, `LEAVE TO SCREEN`,
  `LEAVE SCREEN` (a number in a variable through `values.ts`), `SELECTION-SCREEN BEGIN OF SCREEN n`; `MODULE x
  OUTPUT|INPUT` with its screen from flow logic in the source (`PROCESS BEFORE OUTPUT. MODULE x.`) or its name
  (`STATUS_0100`, `how: 'name'`). Per screen: callers, PBO/PAI modules, `SET PF-STATUS`/`TITLEBAR` of its PBO, the
  screens its PAI moves to (`0000` = back to the caller).
- **User exits:** `FORM USEREXIT_…`, `FUNCTION EXIT_…`, exit includes (`ZX…U nn`, `MV45AFZZ`-style), `CALL
  CUSTOMER-FUNCTION 'nnn'` → `EXIT_<program>_nnn`.
- **Exception routing:** each `RAISE EXCEPTION` (type, `NEW x( )`, or the declared type of the object) to the `CATCH`
  that takes it — the innermost `TRY` body around it, then outward over the call sites of its routine (L5 edges,
  depth 8). A `CATCH` of a class the source does not define (other than `CX_ROOT`) is `catchMaybe` when the
  exception's chain leaves the source; a chain that ends in the source or at `CX_STATIC_CHECK`/`CX_DYNAMIC_CHECK`/
  `CX_NO_CHECK` decides. Classic `RAISE e` / `MESSAGE … RAISING e` go to the sites' `EXCEPTIONS e`/`OTHERS`; a site
  without them, or an entry, `escapes`.
- **Handler registration:** `SET HANDLER h … FOR obj|ALL INSTANCES [ACTIVATION space]` with the handler's routine and
  event; `eventTargets` — the handlers a `RAISE EVENT` runs (registered, not switched off, for the event of the raising
  class or a superclass) — refines the call graph's edge to every `FOR EVENT` handler.
- **Class constructors:** every statement touching a class (or subclass) with a `CLASS_CONSTRUCTOR`.
- **EML:** `READ|MODIFY ENTITIES OF bdef` / `ENTITY e` (`IN LOCAL MODE` read past), operations (`CREATE`, `UPDATE`,
  `DELETE`, `EXECUTE action`), `COMMIT|ROLLBACK ENTITIES`, `GET PERMISSIONS`, `SET LOCKS`, `RAISE ENTITY EVENT`,
  `ENTITIES OPERATIONS tab` as `dynamic`; the methods of RAP handler and saver classes as runtime entries.

**Shadow against today's engine** (`scripts/engine4/shadow-flow.ts`):

| | Learn corpus | Public sample | Owner copy |
|---|---|---|---|
| `CALL SCREEN` static / by value / open | 9 / 0 / 0 | 9 / 1 / 0 | 2 / 0 / 0 |
| Modules: screen by name / by flow logic / none | 41 / 0 / 15 | 17 / 0 / 4 | 4 / 0 / 0 |
| Module × `CALL SCREEN` pairs: today (every module inside every `CALL SCREEN` walked, `registeredAtEntry`) / engine 4 (its own screen) | 19 / 13 | 18 / 8 | 4 / 4 |
| User exits: `USEREXIT_` forms / exit FMs / exit includes | 7 / 1 / 1 | — | — |
| …`USEREXIT_` forms today's call graph lists **unreachable** (they are SAP's entries) | **7** | — | — |
| Class exceptions raised / caught in the routine / **caught in a caller** / maybe / escape on some path | 143 / 4 / **2** / 0 / 136 | 114 / 9 / **38** / 10 / 78 | 67 / 0 / **67** / 0 / 1 |
| Classic exceptions / handled by a site's `EXCEPTIONS` | 47 / 0 | 42 / 3 | 0 / 0 |
| `RAISE EVENT` edges: every `FOR EVENT` handler / registered | 13 / 0 | 40 / 33 | 0 / 0 |
| `SET HANDLER` / handler this file does not define | 17 / 12 | 186 / 14 | 0 / 0 |
| Class-constructor triggers; EML statements; RAP runtime methods | 0; 8; 6 | 70; 44; 5 | 0; 0; 0 |
| unexplained | 0 | 0 | 0 |

**What the numbers say.** One owner program raises its rejection exception 67 times in validation methods and
catches it once, in its service method: today's skeleton treats a `TRY` as a boundary of its own routine and cannot
connect a single one of those raises to the handler — the cross-routine route is exactly the
"exception routing" gap of review §5. The seven `USEREXIT_` forms are entries the call graph alone calls dead.
Screens: the per-number pairing removes 6 of 19 and 10 of 18 module/call pairings today makes; 15 + 4 modules carry
no number in their name (`EXIT_COMMAND`, `F4_GRUND`), where only uploaded flow logic would say. Events: on the learn
corpus no `SET HANDLER` registers a handler the same file defines (the handler classes stand in other files of the
upload), so the registered set is empty per file — the upload-wide reading (L3 objects) is the next step, and until
then a reading must keep the call graph's over-approximation. Escapes are high on the learn corpus because most
exceptions are raised in public methods of global classes, which are entries.

**Proof:** `tests/engine4-flow.spec.ts` (screens with modules, status, next screens and a number in a variable;
user exits of every kind; exception routing past a non-matching `CATCH`, out of the routine to the caller's, an SAP
exception with `catchMaybe` and `CX_ROOT`, an escape at program level; classic exceptions; registration with
`ACTIVATION space`; class-constructor triggers through a subclass; EML with local mode and RAP handler methods; the
shadow floor).

**Not yet:** flow logic as its own upload part (L3 does not cut `PROCESS …` files yet), handler registration and
events across the files of an upload, `RAISING` of SAP methods (an SAP call's exceptions are not known without the
catalog), resumable exceptions (`RESUME`), and `RETRY`.

## L4: graded references through `lib/knowledge/` (22.11.2026, `build/engine4-p12`)

ADR-133 (2) built, facts only. `lib/knowledge/` holds:

- `cloudification.ts`: SAP's release file (latest) and classification file, read from where the sync writes them
  (`lib/abap/generated/*.json`), with their `meta` (`CLOUDIFICATION_META`: source, release, fetch date, `sourceSha256`).
  `sapFacts(name)` → listed, release state, classification state, object type, successors, SAP's or the customer's.
- `identifiers.ts`: released classes (1,417) and interfaces (3,356), released CDS views (public and private lists),
  SAP's classic BAPIs (3,091).
- `type-groups.ts`: the sixteen SAP type groups, held equal to `KNOWN_TYPE_GROUPS` of `table-dependencies.ts` by a spec.

The tree imports only itself and the synced JSON (`tests/engine4-layer-guard.spec.ts`, new test); `lib/engine4/`
may import `./` and `../knowledge/` and nothing else. **No level rule moved:** the A–D letter is a rule on top of the
facts (`abcd-classification.ts`) and a signed-pack guard (`tests/process-overlays.spec.ts`) watches that module by
path; moving it needs its guard moved with it, which is a coordinated step with the strand that works on the
class-gap findings, not this one.

`lib/engine4/graded.ts`: `gradeReferences(table)` → every reference the source does not define, with `facts` and one
`standing`: `customer`, `released`, `classicApi`, `notReleased`, `unlisted` (an SAP-looking name neither file holds),
`unknown` (namespaced and unlisted, or a dynamic name that stays open). The release state decides before the
classification, as in the level rule (`CL_HTTP_CLIENT`: `classicAPI` and `notToBeReleased` → `notReleased`).

**Shadow** (`scripts/engine4/shadow-knowledge.ts`): the facts `sapFacts` reads equal the facts `getSapObjectStates`
reads for every reference — **4,881 / 4,881** on the learn corpus, **18,032 / 18,032** on the public sample. Each
standing maps to exactly one level of today's rule on the corpus (released → A 139, classicApi → B 306,
notReleased → D 668, unlisted → C 2,538, customer → no level 1,168); on the public sample notReleased is D 132 or C
12 (deprecated with a successor), as the rule says. The reading that turns standings into findings (question 18,
the class/interface/exception gap) is the gated step after this.

## Fuzz corpus (22.11.2026, `scripts/engine4/fuzz.ts`, outside CI)

Every engine 4 layer (L0 coverage, L1, L2 tree invariants, `parseSource`, L4 references, the value reading of every
dynamic name, the ledger) over a corpus and 17 mutations (truncation, deleted/inserted characters, deleted and
duplicated lines, inserted `'` `|` `{` `` ` ``, dropped periods, bare CR, BOM+CRLF, NBSP and tabs, upper case,
shuffled lines, everything on one line, random indentation), each read twice for determinism.

| Corpus | Sources | Throws | Nondeterministic | Slowest (all layers, one read) |
|---|---|---|---|---|
| Public sample (300 files) | 8,700 | 0 | 0 | 581 ms (7,925 lines) |
| Owner copy (12 files) | 348 | 0 | 0 | 121 ms (2,764 lines) |

## Statement ledger (design, 22.11.2026)

**Goal:** `coverage.complete` becomes a provable claim. Today it is computed from what the detectors know to be
unassessed (`coverage.ts`); a statement no detector looks at and no rule lists is silently "covered". A sweep of
109 non-holdout repository files (5,748 statements, 22.11.2026, by another agent with `@abaplint/core` as an
offline oracle) found 117 statement types, 81 of which never get a finding or a coverage gap (`ROLLBACK WORK`,
`MESSAGE`, `CALL KERNEL`, `RECEIVE`, `READ ENTITIES`, `WAIT`, `LEAVE …`). That set is the shadow baseline.

**Design:**

1. **Every L1 statement gets exactly one ledger state:**
   - `judged(by: reader[])`: at least one reader read it and either produced output (a finding, a node, a fact)
     or recorded an explicit "nothing to say" verdict for it;
   - `neutral(reason)`: its kind carries a reason in the kind table that no reader needs to look at it
     (declarations without a reference, closers, `ELSE`, list output such as `WRITE`/`ULINE`/`SKIP`, comments
     are no statements). The reason is data in `statement-kinds.ts` (a `neutral` column), reviewed once per kind;
   - `unread`: everything else. **`Unknown` statements and any kind without a reader and without a reason fall
     here.**
2. **Readers register what they read.** A reader receives `ParsedSource` and a `Ledger` handle and calls
   `ledger.judge(statementIndex, readerId)` for every statement it consumed. In engine 4 every reading is such a
   reader; in today's engine the readers that move onto `ParsedSource` register as they move (one reader per
   commit, frozen digests unchanged, because the ledger is beside the evidence, not in it).
3. **`coverage.complete` = no `unread` statement.** The coverage report lists the unread ones with their lines,
   grouped by kind ("12 statements of a kind the engine does not read: `CALL KERNEL` 1, `RECEIVE` 3, …").
4. **Shadow:** the ledger against today's `coverage`: every statement today calls covered that the ledger calls
   `unread` is a silent gap (the 81 kinds), every statement today lists as a gap that the ledger calls judged is
   a contradiction. The abaplint sweep supplies the statement-type baseline (offline only, ADR-125 (5)).
5. **Gate:** the ledger changes what a run says about completeness, so its effect on the evidence is a gated
   reading (from the release that switches it); the ledger itself is computed for every run and is not signed
   until then.
6. **Lexical defects** (ER-01, a multi-line template with `"` on its last line) make the statement list itself
   wrong; L0 already reads that case correctly and the parse-once fallback keeps the shipping reading for it, so
   the ledger must report a source that fell back (`parseOnceFallback` reason) as "read by the old reader" until
   that reader is retired.

Effort: the kind-table column and the ledger type are small (S); registering today's ~40 readers is the bulk (M,
one reader per commit); the shadow and the coverage wording are S each.

## Statement ledger by effect class (built inert, 22.11.2026, `build/engine4-p12`)

The engine review of 22.11.2026 (§3 L1) replaced the per-reader design above: instead of every reader calling
`ledger.judge(i)`, **every row of the kind table carries an effect class** (`effect` in `statement-kinds.ts`, required
by the type, so a new row does not compile without one): `declaration`, `structure`, `control`, `compute`, `dbRead`,
`dbWrite`, `transaction`, `callOut`, `ui`, `fileMemory`, `authorization`, `dynamic`, `unknown`. Block closers are
`structure`; a macro body is `structure` (it runs where the macro is called; the call is `dynamic`).

`lib/engine4/ledger.ts`:

- `effectOf(statement, references)` refines the kind's class per statement: `INSERT`/`UPDATE`/`MODIFY`/`DELETE`
  are `dbWrite` only where L4 names a database table written, else `compute` (an internal table); a statement whose
  object name stays open (`CALL FUNCTION lv` without one value, `values.ts`) is `dynamic`.
- `ledger(statements, consumers, { references, fallback })`: a statement is `neutral` (`declaration`, `structure`),
  `claimed` (a consumer claims its class) or `unclaimed`. `complete` = no unclaimed statement, no `Unknown`, no
  fallback reason. `unknown` cannot be claimed. `unclaimedKinds` is the coverage wording ("12 statements of a kind
  the engine does not read: …").
- `ENGINE4_CONSUMERS` today: only L4 references (`dbRead`, `dbWrite`, `authorization`). Engine 4's own ledger is
  therefore complete on 29 of 394 corpus files, honestly, until L5/L6 readings claim the rest.

**Shadow against today's engine** (`scripts/engine4/shadow-ledger.ts`): a statement is *judged today* when a finding
covers its lines, a coverage gap stands on its line, or a process-skeleton node is anchored on it; otherwise it
passes *silently*.

| | Learn corpus (394 files, 18,250 statements) | Public sample (300 files, 88,118) |
|---|---|---|
| Files today calls `coverage.complete` | 190 | 162 |
| …of them with silent statements of an effect class | **154** (1,643 statements) | **142** (6,986) |
| `dbWrite` silent | 0 of 115 | 1 of 90 |
| `dbRead` silent | 8 of 479 | 36 of 355 |
| `transaction` silent | 14 of 85 (all `ROLLBACK WORK`) | 14 of 24 |
| `fileMemory` silent | 20 of 50 | 146 of 154 |
| `ui` silent | 642 of 1,438 | 803 of 1,072 |
| Kinds of an effect class today never judges | 31 | 49 |

The 31 on the learn corpus (pinned in `tests/engine4-ledger.spec.ts`; a kind leaves the list when a reading starts
judging it): selection-screen declarations (`PARAMETERS` 298, `SELECT-OPTIONS` 90, `SELECTION-SCREEN` 88),
`Unknown` 73 (macro calls of another include: the ledger reads one file at a time here), `SORT`, `ADD`,
`SET PF-STATUS`, `WAIT`, `SET TITLEBAR`, **`ROLLBACK WORK` 14**, `COLLECT`, `ENDEXEC`, `MOVE-CORRESPONDING`,
`GET TIME`, `REFRESH`, `SPLIT`, `SET PARAMETER`, **`READ ENTITIES` 6**, `CALL TRANSFORMATION`, `DESCRIBE`,
`TRANSLATE`, `GET CURSOR`, `CATCH SYSTEM-EXCEPTIONS`, `SUM`, `ASSIGN`, `REJECT`, `RETRY`, `HIDE`, `FETCH`,
`CLOSE CURSOR`, `CONDENSE`. This confirms the abaplint sweep's finding (81 statement types without a finding or gap
on 109 files) with our own classes: "complete" today is a statement about the detectors, not about the program.

**Gate:** the ledger changes what a run says about completeness, so it reaches a run only as a gated reading of the
switch; until then it is computed in the shadow only.

## Readings claim the ledger (22.11.2026, `build/engine4-p12`, phase 2 step 4)

A consumer may now claim **statements**, not only classes (`Consumer.statements` in `ledger.ts`): a reading claims
a statement of its classes only where it produced something for it. `engine4Claims(statements, tree)`
(`lib/engine4/claims.ts`) builds the consumers of every reading so far:

| Consumer | Classes | Statements it claims |
|---|---|---|
| L4 references (unchanged) | `dbRead`, `dbWrite`, `authorization` | every one of the class |
| L4 symbols | `ui` | `PARAMETERS`, `SELECT-OPTIONS` the table declares with a type (the program's inputs) |
| L5 calls | `callOut`, `dynamic` | a call with an edge that names its target (static, dispatched, external, dynamic with candidates); `CREATE OBJECT`/`NEW` of a named class. An **unresolved** call stays unclaimed |
| L5 effects | `transaction`, `callOut`, `dbRead`, `dbWrite`, `dynamic` | every statement with an effect; a macro call whose body the source defines |
| L5 flow | `ui`, `control`, `callOut`, `transaction`, `dbRead`, `dbWrite`, `authorization` | screen statements, `SET PF-STATUS`/`TITLEBAR` of a module with a screen, `SELECTION-SCREEN BEGIN OF SCREEN`, every routed `RAISE`, every `CATCH` on a route, `SET HANDLER` of a handler of the source, `RAISE EVENT`, EML |

**Before / after** (`scripts/engine4/shadow-ledger.ts`; before = L4 references alone):

| | Learn corpus (394 files, 18,250 statements) | Public sample (300 files, 88,118) | Owner copy (12 files, 17,620) |
|---|---|---|---|
| Unclaimed statements | 9,255 → **7,566** (−18 %) | 48,838 → **37,015** (−24 %) | 12,434 → **10,815** (−13 %) |
| Complete files | 29 → 39 | 28 → 41 | 0 → 0 |
| `callOut` unclaimed | 1,308 → 375 | 11,360 → 1,121 | 1,396 → 0 |
| `transaction` | 85 → 0 | 24 → 0 | 11 → 0 |
| `ui` | 1,438 → 967 | 1,072 → 820 | 770 → 667 |
| `dynamic` | 75 → 51 | 1,181 → 76 | 39 → 4 |
| `control` | 2,930 → 2,754 | 12,864 → 12,661 | 2,497 → 2,423 |
| `compute`, `fileMemory`, `unknown` | unchanged (3,296; 50; 73) | unchanged (22,170; 154; 13) | unchanged (7,703; 18; —) |

What stays unclaimed is what no engine-4 reading reads yet, and the list says where the next readings must come
from: on the learn corpus `Assignment` 2,387, `IF` 1,178, `WRITE` 557, `CLEAR` 327, `LOOP` 299, `APPEND` 290,
`MESSAGE` 289, **`PERFORM` 266** (a FORM of another include of the upload: the per-file call graph leaves it
unresolved), `RETURN` 265, `WHEN` 244 — computation and control flow (L6), lists and messages (L6 and the
readings), and the upload-wide call graph (L3 objects). `ROLLBACK WORK` (14 on the learn corpus, a kind today
never judges) and `READ ENTITIES` (6) are now claimed.

**Proof:** `tests/engine4-ledger.spec.ts` (a consumer with statements claims only those; the phase-2 readings claim a
resolved `PERFORM`, `CALL SCREEN`, `COMMIT WORK` and a PBO's `SET PF-STATUS`, and leave an unresolved `PERFORM` and
an `IF` unclaimed; floors 9,255 → ≤ 7,566, complete ≥ 39, `transaction` 0). The fuzz run covers every phase-2 layer
(`scripts/engine4/fuzz.ts`; owner copy, 492 sources: 0 throws, 0 nondeterministic, slowest 185 ms on 2,764 lines;
public sample, one round, 5,100 sources: 0 throws, 0 nondeterministic, slowest 839 ms on 7,925 lines, every layer
read twice).

## L5 upload-wide: one reading per L3 object (22.11.2026, `build/engine4-p12`, phase 2 step 5)

Every phase-2 shadow named the same largest gap: each layer read one file, so a FORM of another include, a handler
class of another file and a global of the TOP were invisible. `readObjects(files)` (`lib/engine4/objects.ts`) reads
every L3 object **as one compilation unit**, as the ABAP compiler does: the main part, each resolved `INCLUDE`
spliced in place behind the row its statement ends on (depth first), then the parts no include reached in the
layout's order; L1 and L2 run once over that text with the object's macros. Symbols, call graph, effect summary,
dialog flow and ledger claims read the object's statement list unchanged: one table, one graph, one summary, one
flow over all parts. `origins[r - 1]` traces every row back to its part, file and file row (a part cut from a
joined source keeps its `lineMap`); a part whose last statement has no period is reported (`openEnds`), never
patched.

Also in this step:

- **Function module parameters** (L1 + L4): L1 keeps the `*"` comment lines behind a `FUNCTION` statement as
  `interfaceComment` (the one comment ABAP tooling reads as a signature); `functionParameters` reads them, or a
  signature written in the statement itself, into `functionParameter` symbols of the function module's scope
  (section, type, `OPTIONAL`, `DEFAULT`, `VALUE`/`REFERENCE`; `TABLES` as tables, `EXCEPTIONS` left out).
- **Structure component types, the cheap part** (L4): `BEGIN OF … END OF` of `DATA` and `TYPES` (nested too) record
  their components (`SymbolTable.components`); `typeOfPath(table, 'LS_CTX-SUB-INNER', at)` types a component path
  through a `DATA` structure or the `TYPES` structure a `DATA … TYPE` names. Dispatch and `SET HANDLER` use it for
  receivers. Components stay names of their scope as before, so no lookup changes. DDIC structures stay untyped.
- **Two dispatch defects found by the shadow, fixed** (`dispatch.ts`): a method a class of the source inherits from
  a superclass the source does not define (`lcx_x INHERITING FROM cx_static_check` → `get_text`) was `unresolved`;
  it is `external` to that superclass now (so is a method of an implementation whose definition the upload lacks).
  `ALIASES m FOR intf~m` was not followed: `lo->m( )` now reaches `INTF~M`.

**Shadow: per file → per object** (`scripts/engine4/shadow-objects.ts`; both sides run the same engine-4 layers,
per file with the macros L3 gives each file; statements compared by file and row):

| | Learn corpus (394 files, 157 uploads) | Public sample (300 files, 17 repositories) | Owner copy (12 files) |
|---|---|---|---|
| Objects / with more than one part | 242 / 61 | 252 / 34 | 12 / 0 |
| Statements per file / per object | 18,250 / 18,250 | 88,118 / 88,044 (3 files L3 drops, below) | 17,620 / 17,620 |
| `PERFORM` static / unresolved | 217 / 264 → **481 / 0** | 326 / 61, unchanged | 1,143 / 0, unchanged |
| Unreachable FORMs | 296 → **42** | 34, unchanged | 22, unchanged |
| Method edges static / dispatch / external / unresolved | 92 / 9 / 231 / 114 → 122 / 14 / 243 / **70** | 5,610 / 314 / 7,431 / 705 → **6,548** / 314 / 6,487 / 711 | 299 / 0 / 6 / 0, unchanged |
| `SET HANDLER` of a handler the reading does not hold | 12 of 17 → **3** | 13 of 186, unchanged | — |
| `RAISE EVENT` edges: every handler / registered | 13 / 0 → 13 / **13** | 40 / 33, unchanged | — |
| Class exceptions caught in a caller / escaping | 2 / 136 → **36 / 103** | 38 / 78, unchanged | 67 / 1, unchanged |
| Database writes (statement × table) / program writes | 113 / 92 → 108 / 85 | 74 / 21, unchanged | 7 / 5, unchanged |
| Function module parameters read | 229 | 11 | 0 |
| Unclaimed statements (ledger, phase-2 readings) | 7,566 → **7,168** (−5 %) | 36,974 → 36,905 | 10,815, unchanged |
| unexplained | 0 | 0 | 0 |

The per-file public method numbers already include the two dispatch fixes (before them: 7,402 external, 743
unresolved).

Every difference, named:

| Category | Learn | Public | What it is |
|---|---|---|---|
| `perform-resolved:form-in-another-part` | 264 | — | every unresolved `PERFORM` of the learn corpus: its FORM stands in another include |
| `form-unreachable-per-file-reached-upload-wide` | 254 | — | the same FORMs, now reached from the main program's events |
| `raise-caught-in-a-caller-of-another-part` | 34 | — | a FORM include's `RAISE EXCEPTION` caught by the `TRY` of the program that performs it |
| `method-typed:receiver-declared-in-another-part-with-a-foreign-class` | 30 | — | `go_alv->display( )` in an F01 whose `DATA go_alv TYPE REF TO cl_salv_table` stands in the TOP: unresolved → external |
| `method-resolved:class-defined-in-another-part` | 18 | 944 | the class of a call stands in another part (abapGit test classes calling their global class; local classes of `locals_imp`) |
| `method-resolved:receiver-or-class-declared-in-another-part` | 14 | — | receiver declared in the TOP, class in a `…_CLS` include |
| `set-handler-resolved:handler-defined-in-another-part` | 9 | — | the handler classes stand in other files: now registered, and the `RAISE EVENT` edges are the registered ones |
| `write-per-file-only:a-data-object-declared-in-another-part` (+ program writes) | 5 + 6 | — | `DELETE gt_rkwa.` in an F01 whose `DATA gt_rkwa` stands in the main file: per file the obsolete short form on a database table, upload-wide an internal table (closes that open category of the effect summary); one more program write per file only, an include read alone takes every routine as an entry |
| ledger: claimed upload-wide | `PERFORM` 264, macro calls 72 (macros of another include), method calls 38, `CREATE OBJECT` 11, `CATCH` 10, `SET HANDLER` 8 | `CATCH` 26, macro call 1 | |
| ledger: unclaimed upload-wide only | `DELETE` 4, `MODIFY` 1 | — | the internal-table statements above are `compute` now, which no reading claims yet |
| `l3-duplicate-part-name` / call sites in those files | — | 3 / 42 | an L3 defect the shadow found: abapGit flow logic of three function groups is named `SCREEN_0001` in each; L3 keeps the first copy (`duplicate-part`) and drops 74 statements. Open for L3 (part names of flow logic per group, with "flow logic as an upload part") |
| `two-versions-of-one-program-in-the-repository` | — | 8 | `ZZ_UML_CLASS_EXPORT` stands twice in one repository (`702/` and `latest/`): one object with two `REPORT` mains and its local classes declared twice. A corpus artefact; SAP holds one |

**What the numbers say.** On the benchmark-shaped uploads (a report with TOP/F01/CLS includes, a function group)
the upload-wide reading removes the per-file blindness completely for FORMs (264 → 0 unresolved, 296 → 42
unreachable) and mostly for handlers (12 → 3) and methods (114 → 70 unresolved); exception routes across parts
appear (2 → 36). The public sample is mostly abapGit classes, whose cross-file calls are test classes calling their
own global class (944 resolved); its FORM and handler numbers do not move because its programs are single files.
The owner copy is twelve single files: identical by construction, which is the neutral check.

**Proof:** `tests/engine4-objects.spec.ts` (splicing and origins; FORMs, handler, `RAISE EVENT`, exception route and
internal table across parts; function module parameters from `*"` and from a written signature; component paths
including a nested `BEGIN OF`; the foreign superclass and `ALIASES`; shadow floors: 264 → 0 unresolved `PERFORM`,
unreachable ≤ 42, unclaimed ≤ 7,168, no unexplained category). All 466 earlier engine-4 tests pass unchanged.

**Not yet:** flow logic as its own part with per-group names (the L3 defect above), interface attributes through
`intf~attr`, `TYPE REF TO` through a typed table line, DDIC structure components (they need the dictionary), and
closing function module parameters over their call sites as method parameters are.

## Phase 3: the skeleton builder as typed passes (22.11.2026, `build/engine4-p3`)

Owner decision 22.11.2026: engine 4.0 complete by 3.5.0, phases 1–4; the switch rule stays. Engine review §8.1 (L6)
and §8.5 (phase 3, "highest risk"). This section is the plan, written before the first pass moved, and the
ledger of what moved.

### What is split

`SkeletonBuilder` in `lib/abap/process-skeleton.ts` (5,817 lines in the file on `integrate/engine4`, about 4,600
in the class; the review counted 4,312 on 13.11.) builds the whole skeleton in one stateful object: 4 graph
arrays, an id allocator and about 50 private fields that one method writes and another reads later. Its
`build()` is already a sequence of passes; the seams are the calls in that method. Nothing about the order is
changed by the split: the order *is* the 60 days of decisions the review warns about, so each pass keeps its
place in `build()` and only moves out of the class.

### The model and the pass signature

- `lib/abap/skeleton/graph.ts`: `SkeletonGraph` — `nodes`, `edges`, `regions`, `notes` and the node-id
  allocator (`addNode`, rule 7; `connect`; `note`). One object, mutable, handed from pass to pass. Its arrays may be
  replaced (`graph.nodes = graph.nodes.filter(…)`); only `addNode` mints an id. `SkeletonReadings` (`reads310`,
  `reads320`) and `Exit` live here too.
- A pass is a function `pass(graph, input, readings?) → void | product`. `input` is a typed interface named after
  the pass that lists exactly what the pass reads besides the graph; the walk's products a pass needs (early ends,
  lane evidence, reached routines …) are fields of it. A pass imports only types from `process-skeleton.ts`, so
  the builder imports the passes and never the other way round.
- Shared readers move once, unchanged: `skeleton/anchors.ts` (`anchorOf`, `tokenIndexOf`, `bodyRange`, `snippet`,
  `programName`), `skeleton/statement-readers.ts` (`leavesDialogStep`, `resultParameters`, `assignmentTarget`,
  `classOf`), `skeleton/keywords.ts` (`FLOW_BLOCKS`, `ARM_HEADERS`, `LOOP_CLOSERS`, the report ranks). These files
  are where the recognisers gather — the "one recogniser per concept" half of phase 3 starts from them.

### The passes, in `build()` order

| # | Pass | Module | Input (besides the graph) | Output | Reading |
|---|---|---|---|---|---|
| 1 | declarations | `skeleton/declarations.ts` | statements, blocks, branches, call graph | `SourceDeclarations`: blocks by opener, branches, macros, forms, routines, methods, classes, superclasses, function and enhancement blocks, externally callable methods, selection names, local data, batch input, method call sites, candidate sites, event handlers | `reads320` (candidate sites, dispatch) |
| 2 | effects | `skeleton/effects.ts` | `SourceDeclarations`, branches | effects per routine, `performedFrom`, helpers | `reads310`, `reads320` |
| 3 | not-read notes | `skeleton/source-notes.ts` | statements, blocks, branches, call graph | notes | — |
| 4 | entries | `skeleton/entries.ts` | `SourceDeclarations`, effects | `EntryPoint[]`, run entries | `reads310`, `reads320` |
| 5 | walk | `skeleton/walk/*` (planned, last) | `SourceDeclarations`, effects, entries | regions, nodes, edges; the walk's products: early ends, region ends, lane evidence, reached routines, cut-off boundaries, callbacks (which add entries while the walk runs) | both |
| 6 | early ends | `skeleton/early-ends.ts` | statements, blocks, early ends, region ends, run ranks | edges moved, end nodes dropped | — |
| 7 | collapse | `skeleton/collapse.ts` | — | call-site kinds | `reads310` |
| 8 | guards | `skeleton/guards.ts` | — | conditional edges into guarded calls | — |
| 9 | technical gateways | `skeleton/technical-gateways.ts` | — | gateways folded onto boundaries | — |
| 10 | sub-process starts | `skeleton/starts.ts` | — | one start per plane | `reads310` |
| 11 | report chain | `skeleton/report-chain.ts` | — | `runtime-order`/`stop` edges | — |
| 12 | empty entries | `skeleton/starts.ts` | — | `region.drawsNothing` | `reads310` (whether it runs) |
| 13 | unreachable notes | `skeleton/unreachable-notes.ts` | statements, cut-off boundaries | notes | — |
| 14 | lanes | `skeleton/lanes.ts` | statements, lane evidence | `SkeletonLane[]` | — |
| 15 | LUW | `skeleton/luw.ts` | the facts | `SkeletonLuw`, node details | — |
| 16 | not drawn | `skeleton/not-drawn.ts` | statements, blocks, call graph, forms, entries built, reached routines, helpers, methods, call sites | `notDrawn` | — |

**Extraction order: from the back.** Passes 6–16 read the finished graph plus a handful of walk products; they
move first, each in its own commit. Then 3, 1 and 2 (they read only the source). Entries (4) next. The walk (5)
last, split inside itself along its own seams (`walkBranch`, `walkLoop`/`walkMultiInstanceLoop`, `walkTry`,
`walkParallel`, `walkStatement` and the call walkers), because it is mutually recursive with `routineRegion` and
carries most of the state.

### What proves each pass neutral

A pass is committed only when every check below is unchanged byte for byte; a pass that cannot be proven is
stopped, recorded here, and the next independent one taken.

1. `tests/skeleton-frozen-digests.spec.ts`: `tests/fixtures/skeleton-v3.2.0-frozen.json`, 1,656 SHA-256 digests of
   `JSON.stringify(buildProcessSkeleton(source, { engineVersion }))` — key order included — for 552 sources
   (7 starters, 150 learn cases concatenated, 387 learn files one by one, 8 probes; never the holdout) on each
   engine line the skeleton reads differently: 3.0.23, 3.1.0 (`reads310`), 3.2.0 (`reads320`). Captured from
   `lib/` at 3892cfca before the first pass. 237 sources draw differently under 3.1.0 than 3.0.23 and 22 under
   3.2.0 than 3.1.0, so both gates are exercised.
2. `scripts/engine/skeleton-neutrality.ts check --mutations 3`: every third of the 29 deterministic mutations of
   `parse-once-neutrality.ts` (CRLF, tabs, deleted/duplicated/split lines, truncation, inserted `'` `|` `"` `{`
   `.`) of each of the 552 sources, against a baseline captured from an untouched checkout of 3892cfca. This is
   where unclosed blocks, recovered containers and early ends in odd places are exercised.
3. The same on the external real-code sample, public group (300 files, outside the repository, ADR-125 (5)),
   with mutations.
4. `engine-frozen-digests.spec.ts` (evidence and route, 330), the skeleton specs (`abap-process-skeleton`,
   `process-skeleton-*`, `engine-reads-320`, `engine-method-collapse`, `callback-reachability`, `luw-states`), the
   golden masters and the reference corpus (`korpus-*`), server-free.

Nothing here touches what a signed run rebuilds to: the output is identical by the checks above, and no reading,
gate or version changes.

### Ledger (22.11.2026)

Every row is a commit on `build/engine4-p3`. "Frozen" is check 1 on that commit; the mutation and external runs
(checks 2 and 3) ran on the commits marked ✓ and cover every commit before them.

| Pass | Module | Commit | Frozen | Mutations (43,014) · external (10,800) |
|---|---|---|---|---|
| harness | `scripts/engine/skeleton-neutrality.ts`, fixture, spec | 1bd22864 | captured | baseline from 3892cfca |
| 0 graph | `skeleton/graph.ts`, `skeleton/anchors.ts` | 88c7330a | 1,656/1,656 | ✓ (0a97375f) |
| perf | parse-once scope around the skeleton build | 0a97375f | 1,656/1,656 | ✓ 0 moved |
| perf | `luw-states.ts`: perform sites and branches read once | f302f2fa | 1,656/1,656 | ✓ 0 · 0 moved |
| 15 LUW | `skeleton/luw.ts` | eca54345 | 1,656/1,656 | ✓ (with f302f2fa) |
| 16 not drawn | `skeleton/not-drawn.ts` | 4a540951 | 1,656/1,656 | ✓ (719e95fd) |
| 14 lanes | `skeleton/lanes.ts` | 7f820d4d | 1,656/1,656 | ✓ (719e95fd) |
| 13 unreachable notes | `skeleton/unreachable-notes.ts` | 05cd3c27 | 1,656/1,656 | ✓ (719e95fd) |
| 10, 12 starts | `skeleton/starts.ts` | 49d28462 | 1,656/1,656 | ✓ (719e95fd) |
| 11 report chain | `skeleton/report-chain.ts`, `skeleton/keywords.ts` | 699efac3 | 1,656/1,656 | ✓ (719e95fd) |
| 9 technical gateways | `skeleton/technical-gateways.ts` | ad7b4485 | 1,656/1,656 | ✓ (719e95fd) |
| 8 guards | `skeleton/guards.ts` | 69aed001 | 1,656/1,656 | ✓ (719e95fd) |
| 7 collapse | `skeleton/collapse.ts` | 9a6a7b2c | 1,656/1,656 | ✓ (719e95fd) |
| 6 early ends | `skeleton/early-ends.ts`, `skeleton/statement-readers.ts` | 719e95fd | 1,656/1,656 | ✓ 0 · 0 moved |
| 3 not-read notes | `skeleton/source-notes.ts` | 06ba99ae | 1,656/1,656 | ✓ (ed289189) |
| 1 declarations | `skeleton/declarations.ts` | ba494de9 | 1,656/1,656 | ✓ (ed289189) |
| recognisers | `skeleton/recognisers.ts` (32 readers and tables) | 96080dfd | 1,656/1,656 | ✓ (ed289189) |
| 2 effects | `skeleton/effects.ts` | ed289189 | 1,656/1,656 | ✓ 0 · 0 moved |
| dispatch | `skeleton/dispatch.ts` (`MethodDispatch`) | 76f83d7e | 1,656/1,656 | ✓ (5b4ffe9f) |
| 4 entries | `skeleton/entries.ts` (`EntryReader`) | 5b4ffe9f | 1,656/1,656 | ✓ 0 · 0 moved |
| walk readers | `skeleton/walk-readers.ts` (`WalkReaders`) | 5266b4f9 | 1,656/1,656 | ✓ 0 · 0 moved |
| tidy | section headers, blank lines | 726f7dd0 | 1,656/1,656 | — (comments only) |
| 5 walk state | `skeleton/walk/state.ts` (`WalkState`, 16 fields) | a6bf6942 | 1,656/1,656 | ✓ (235600de) |
| 5 walker | `skeleton/walk/walker.ts` (`Walker`, `WalkInput`, `WalkContext`), `walk/records.ts` | 2ec22777 | 1,656/1,656 | ✓ (235600de) |
| 5 callbacks | `skeleton/walk/callbacks.ts` | d23224f5 | 1,656/1,656 | ✓ (235600de) |
| 5 calls | `skeleton/walk/calls.ts` | 225907dc | 1,656/1,656 | ✓ (235600de) |
| 5 statement | `skeleton/walk/statement.ts` | c4c90cd2 | 1,656/1,656 | ✓ (235600de) |
| 5 parallel | `skeleton/walk/parallel.ts` | 753ae090 | 1,656/1,656 | ✓ (235600de) |
| 5 loop | `skeleton/walk/loop.ts` | 193b59bc | 1,656/1,656 | ✓ (235600de) |
| 5 try | `skeleton/walk/try.ts` | 235600de | 1,656/1,656 | ✓ 0 · 0 moved |
| 5 branch | `skeleton/walk/branch.ts` | 751703b7 | 1,656/1,656 | ✓ (bedfed38) |
| 5 range | `skeleton/walk/range.ts` (`Walker.range`) | 18a55119 | 1,656/1,656 | ✓ (bedfed38) |
| 5 regions | `skeleton/walk/regions.ts` (`Walker.routineRegion`) | 98448ebd | 1,656/1,656 | ✓ (bedfed38) |
| 5 one call | `skeleton/walk/walk.ts` (`createWalker`, `walkEntries`) | bedfed38 | 1,656/1,656 | ✓ 0 · 0 moved |
| probes | `tests/skeleton-recognisers.spec.ts` (25 tests, one group per concept) | 25e22eae | — (no lib change) | — |

On 5266b4f9, in parse-once verify mode (`ENGINE_PARSE_ONCE_VERIFY=1`), 34 server-free spec files with 1,922 tests: 1,919 pass, 2 skipped, 1 red — `engine-version-callers.spec.ts` "no call outside tests/ leaves the engine version to the default", red with the same seven script call sites (`scripts/engine/frozen-digests.ts`, `scaling-guard.ts`, `scripts/engine4/shadow-references.ts`, `timing-parse.ts`) on the untouched `integrate/engine4` (3892cfca) as well; none of them is a file of this strand. The skeleton, LUW, golden-master, reference-corpus (`korpus-*`), frozen evidence (330) and rebuild (v3.0.11/v3.0.12) specs are among the green.

Two pieces are not graph passes and are named for what they are: `MethodDispatch` (which implementation a call
reaches, the calls of one statement, the bound event handlers; it keeps the builder's caches) and `WalkReaders`
(the walk's read-only questions about the source). Both are asked by passes; neither draws.

**Performance, the user-visible part.** The independent engine review measured the skeleton super-linear
(10k → 25k lines 7.9×). The profile put 68 % of the time at 15k lines in `luw-states.ts fromRegistration`, re-masking
every `PERFORM` for every registration path, because the skeleton build ran outside the parse-once scope. Two
neutral fixes (0a97375f, f302f2fa). `buildProcessSkeletonFrom` on the 1,000-line starter concatenated, this
machine, Node 24, other agents running (`scripts/engine/skeleton-timing.ts`):

| Lines | Before | After |
|---|---|---|
| 1k | 54 ms | 24 ms |
| 5k | 240 ms | 60 ms |
| 10k | 1,597 ms | 94–108 ms |
| 25k | 20,171 ms | 325–482 ms |
| 50k | not measured (15k: 6,451 ms) | 1,030–1,287 ms |

`buildProcessFacts` is now the larger half (25k: 0.5–0.7 s, 50k: 1.9–2.1 s).

**Pass 5, the walk (22.11.2026, 12 commits).** The walk was one mutually recursive component inside the class: 39
methods over 16 fields of shared state. It moved in three steps, each commit byte-neutral on the frozen skeletons:

1. **The state, typed.** `WalkState` (`skeleton/walk/state.ts`) holds the 16 fields the walkers share
   (`registeredInWalk`, `registrationFrozen`, `expanding`, `regionOfRoutine`, `earlyEnds`, `regionLast`,
   `callbacks`, `screenCalled`, `screenCallSites`, `registrationsAtCall`, `reachedRoutines`, `entryOfBlock`,
   `cutOffBoundaries`, `evidence`, `evidenceSeen`, `fileRunDatasets`). The passes after the walk read its products
   from it by name.
2. **The walk, one object.** `Walker` (`skeleton/walk/walker.ts`) is `graph`, `input` (`WalkInput`: the source and
   what passes 1, 2 and 4 read, never written by the walk), `state` and `readings`, plus the two functions the
   walkers recurse through, `range` and `routineRegion`. Every walker is a function of its own module taking the
   walker first; the recursion goes through those two functions, never through an import, so no walker module
   imports one that imports it back. While the walkers moved one at a time, the two functions pointed back into
   the class; the last commit binds them to the modules (`createWalker`).
3. **One module per walker, leaf first.** `records` (lane evidence, reached routines), `callbacks`, `calls`,
   `statement`, `parallel`, `loop`, `try`, `branch`, `range`, `regions`, then `walk.ts` (`createWalker`,
   `walkEntries`): pass 5 is now one call in `build()`. Each module body is the method body as it was, `this.`
   replaced by `w.graph`/`w.input`/`w.state`/`w.readings`; the order of every test and every write is unchanged.

The recursion has one more stack frame per level than before (the arrow in `createWalker`). The expansion floor
(`MAX_PERFORM_EXPANSION`, 200 links; the stack gave out between 800 and 1,200) keeps its margin, and the mutated
corpus — unclosed blocks, deep chains — drew the same skeletons, including the same `throw:` digests.

Proof at the end of pass 5 (bedfed38): frozen 1,656/1,656 on every commit; mutations 43,014 and external 10,800
(`--mutations 7`, 300 public files) compared, 0 moved, at 235600de and at bedfed38. In parse-once verify mode, 36
server-free spec files with 1,965 tests (the 34 above, `skeleton-recognisers`, `shard-plan`): 1,962 pass, 2 skipped,
1 red — the same `engine-version-callers.spec.ts` test with the same seven script call sites as on 3892cfca. Timing
(`skeleton-timing.ts`, median of 3, other agents running), skeleton on top of facts: 1k 33 ms, 5k 81 ms, 10k 117 ms,
25k 477 ms, 50k 1,185 ms — inside the ranges measured before pass 5; the extra frame costs nothing measurable.

**What remains.** `process-skeleton.ts` went from 5,817 to 792 lines (types, the public functions, and a builder
that is `build()` and its field list); the passes are 34 modules in `lib/abap/skeleton/` and `skeleton/walk/`.
The second half of phase 3 has begun with the probe spec `tests/skeleton-recognisers.spec.ts`: one group per concept
(messages and the 3.2.0 case gate, `RAISE`, reads, list and file output, function-module task kinds and
enhancement calls, FORM conventions, the 3.1.0 arm outcomes, ALV event rows). Still open: the recognisers that sit
outside `recognisers.ts` (`statement-readers.ts`, `walk-readers.ts`, `dispatch.ts`, the inline tests in
`walk/statement.ts` such as `SUBMIT … AND RETURN`, `LEAVE TO TRANSACTION`, `CALL SCREEN`) gathered one per concept
behind the same probes, and closing review §5 #2–#6, #9 as gated readings.

**The helper seam (review B2).** Whether a routine is a step or a technical helper is decided in one place,
`skeleton/effects.ts` `directEffects`; `notDrawn.technicalHelpers` lists what it folded. A routine whose table write
that list does not recognise is folded and its write is not drawn. Widening the list is a reading (a new engine
version), not part of this refactor; the seam is documented in the module header.

## L6: the first pass set beside today's skeleton (22.11.2026, `build/engine4-p12`, phase 2 step 6)

`build/engine4-p3` (phase 3, the skeleton builder as typed passes, proven byte-neutral) is merged into this branch, so
the first L6 passes stand beside it. `lib/engine4/process.ts` reads the process of one L3 object (read upload-wide)
into **the same node, edge and region model as today's skeleton** (restated in `lib/engine4`, structurally equal, no
import of `lib/abap`), so every benchmark wave can compare the two. Inert: nothing in the product reads it.

| Pass | What it does | Read from |
|---|---|---|
| 1 Entries | event blocks in the order ABAP raises them, dialog modules, function modules, public methods of a global class, handlers; the user exits (`FORM USEREXIT_…`); every routine nothing in the source calls when something outside can call it (a FORM of an output-processing pool, an interface method, a redefinition, a public method; an uncalled private method is not); an implicit enhancement at program level; the implicit `START-OF-SELECTION` | L5 call graph, effect summary, flow |
| 2 Regions | one per entry, one per drawn routine (sub-process with its own start and end); a dispatched call flows into every implementation's region | L5 call graph (dispatch) |
| 3 Walk | gateways for `IF`/`CASE`/`AT` (an arm per branch, the condition as written, `ELSE`/`OTHERS` the default), loops with body, loop-back, `EXIT`, `CONTINUE`; `CHECK` as a gateway whose failing arm leaves the iteration or the routine; reads, writes (only where L4 names a database table), list and message output (an error message is output then error end; `MESSAGE … INTO` is no step), files, authority checks, calls (service, send, user, transaction, call activity, opaque); a gateway or loop over nothing that runs is not drawn | L2 block tree, L4 references |
| 4 Helper folding | a call of a routine is drawn when the routine, with all it calls, has an effect of the summary, a user-visible step, a call out of the source, or changes data of its caller (a global, an attribute, a `CHANGING`/`TABLES` parameter, a caller table through a field symbol); else folded | L5 effect summary, L4 symbols |
| 5 Exception boundaries | a raise caught by a `CATCH` of its `TRY` (in the routine or in a caller, the route of `flow.ts`) flows into that `CATCH`; the call it came through gets an error boundary; a `CATCH` no raise of the source reaches (an SAP or dynamic call) hangs on the last call of the `TRY` body | L5 flow |

Read flat, as the case book reads a process: a call flows into its callee's start, and every end the callee returns
from (the normal end, `RETURN`, `EXIT`, a failed `CHECK`) flows on where the call does; reporting events hand over in
runtime order. `processUpload` does the same across the objects of one upload (a user-exit include calling the global
class of the same upload, a report calling a function module of an uploaded group), including the raises a `CATCH`
around such a call takes.

**The two hidden-effect helpers of review B2 are drawn.** `FINALIZE_RUN` of the 1,000-line starter (its only effect is
`COMMIT WORK`) and `FIND_SOURCE_BRANCH` of abapGitServer (a `SELECT` behind `##WARN_OK`) are folded today and drawn by
L6, because the effect summary sees them (`scripts/engine4/shadow-process.ts`: `today-folded-l6-draws:effect commit`
on the learn corpus and the owner copy, `effect dbRead` on the public sample).

**Benchmark, learn halves only** (`scripts/engine4/l6-bench.ts`; `split.json` `learn` + `w3_learn`, never the
holdout; scored as `evaluate.ts` scores a case: an expected node is hit when an engine node of a bridged kind stands on
its statement, an expected edge when an engine edge of a fitting kind joins its two resolved ends; today's skeleton per
file, L6 read upload-wide and mapped back to file and row):

| Wave (learn half) | Cases | Nodes hit today | Nodes hit L6 | Edges hit today | Edges hit L6 | Cases whose skeleton facet agrees today / L6 | Engine nodes today / L6 |
|---|---|---|---|---|---|---|---|
| W1 | 50 | 1,423 / 1,717 (82.9 %) | **1,701 / 1,717 (99.1 %)** | 869 / 1,265 (68.7 %) | **1,849 / 1,903 (97.2 %)** | 2 / **28** | 1,816 / 1,833 |
| W2 | 50 | 1,322 / 1,644 (80.4 %) | **1,626 / 1,644 (98.9 %)** | 849 / 1,194 (71.1 %) | **1,692 / 1,767 (95.8 %)** | 4 / **21** | 1,691 / 1,801 |
| W3 | 50 | 1,600 / 2,196 (72.9 %) | **2,150 / 2,196 (97.9 %)** | 967 / 1,300 (74.4 %) | **2,152 / 2,303 (93.4 %)** | 1 / **12** | 2,092 / 2,385 |
| W1+W2 | 100 | 2,745 / 3,361 (81.7 %) | **3,327 / 3,361 (99.0 %)** | 1,718 / 2,459 (69.9 %) | **3,541 / 3,670 (96.5 %)** | 6 / **49** | 3,507 / 3,634 |

Better, by category (expected type @ statement keyword: today's outcome), all three waves: `call@PERFORM` 266, of
them 235 today `call-opaque` (the FORM stands in another include: the upload-wide reading) and 26 `end/call-opaque`;
`gateway@IF` missed 166 (today folds a decision over assignments or an error check as "technical") and
`gateway@IF` today `error-boundary` 150 (today draws the `IF sy-subrc` after `CALL FUNCTION … EXCEPTIONS` as the
boundary); `output@MESSAGE` missed 118; `start@METHOD` 66 and `end@ENDMETHOD` 46 (methods reached by dispatch, called
from outside, or run by the RAP runtime); `action@AUTHORITY-CHECK` 28; `start@FORM` 25; `end@RAISE` 22;
`end@RETURN` 22; `read@SELECT` 20; `opaque_call@CALL` 20; `loop@LOOP` 13; `gateway@CASE` 8; and smaller ones.

Worse, by category, all three waves (5 expected nodes in 150 cases):

| Category | W1 | W2 | W3 | What it is |
|---|---|---|---|---|
| `action@DELETE` / `action@INSERT`: missed | 2 + 1 | 1 | — | `DELETE gt_rkwa.`, `INSERT … INTO TABLE gt_done` on an internal table the TOP declares: the case book marks the change as a step, today drew it as a database write because it read the file alone; L6 knows it is an internal table and draws no step. Open: draw a change of caller data as a `task` (a modelling decision, not a reading defect) |
| `read@ET_VERBRAUCH`: missed | — | — | 1 | a `SELECT` inside an AMDP SQLScript body: engine 4 does not read SQLScript (the named gap of the effect summary) |

Edges L6 still misses (280 of 5,973 comparable, all waves), the largest: an end of a callee that returns into a
statement the case book continues at but L6 reaches by another route (`end->gateway` 34, `end->end` 28,
`end->start` 25 — mostly event hand-over and calls across objects the layout does not join), an `end` the case book
gives a condition (`end->call`/`end->output` 40: an error end it continues after), and 17 gateways whose arm the case
book names `next iteration` where L6 draws the default arm back to the loop.

**Shadow without a case book** (`scripts/engine4/shadow-process.ts`, today per file, L6 upload-wide):

| | Learn corpus | Public sample | Owner copy (12 files) |
|---|---|---|---|
| Throws today / L6 | 0 / 0 | 0 / 0 | 0 / 0 |
| Time today / L6 | 0.8 s / 0.4 s | 3.2 s / 1.8 s (slowest upload 0.47 s) | 0.63 s / 0.38 s |
| Regions today / L6 | 985 / 1,153 | 2,610 / 4,379 | 380 / 334 |
| Technical helpers folded today / L6 | 30 / 27 | 417 / 412 | 82 / 44 |
| Routines today folds that L6 draws: with an effect / user-visible or caller data / an entry | 1 (commit) / 15 / 0 | 2 (dbRead) / 31 / 210 | 1 (commit) / 45 / 1 |
| `business-rule-task` today / L6 | 9 / 0 | 49 / 0 | 102 / 0 |
| `sub-process` today / L6 | 99 / 579 | 1,404 / 3,676 | 431 / 1,181 |

Named structural differences: L6 has **no business-rule recogniser yet** (today's "a routine that classifies from
literals"), and **does not collapse a small routine** into its one step at the call site (today's
`collapseSmallRegions`: `PERFORM fatal` becomes the `service-task` of the function module it calls; L6 keeps a
sub-process and its region) — both are passes of today's skeleton not yet restated. The public sample draws more
regions because every public method of a global class and every dispatch target gets its own; 210 of the routines
today folds as technical helpers there are such entries (public methods of global classes), which a reading of the
class from outside does call.

**What the numbers say, and what they do not.** On every learn wave L6 is at least as good as today on nodes, edges
and agreeing cases, by a wide margin; the switch rule's first half (every wave) holds on the learn halves. Three
cautions: (1) part of the gain is the upload-wide reading (today reads each file alone; the 235 `call@PERFORM` and
most cross-file edges), not the passes; (2) the passes were tuned on these learn halves in this step (every rule is
an ABAP semantic, none names a case, but the holdout is the honest test and was not opened); (3) the golden half of
the switch rule (frozen skeleton digests, rendered BPMN, the business statements read off the skeleton) is not
measured here: L6 lacks lanes, LUW states, notes, clone groups, guards, multi-instance regions, parallel gateways,
the business-rule recogniser and the small-region collapse, so it cannot replace the skeleton yet.

**Proof:** `tests/engine4-process.spec.ts` (the walk on a loop with a gateway and `CONTINUE`; helper folding by the
effect summary: a `COMMIT`-only routine and a caller-table change drawn, pure computation folded; return edges;
exception boundaries and the raise into its `CATCH`; an uncalled user exit as an entry; an error message; the upload
link across objects; the floor: L6 ≥ today on nodes, edges and agreeing cases in each of W1, W2, W3). The fuzz run
reads L6 and the upload-wide reading too (`scripts/engine4/fuzz.ts`): owner copy 492 sources, public sample one round
5,100 sources, 0 throws, 0 nondeterministic, slowest 865 ms on 7,925 lines with every layer read twice.

### L6 (a): the business rule and the small-region collapse (22.11.2026)

Two passes of today's skeleton that change node kinds, restated over engine-4 layers (`lib/engine4/process.ts`):

| Pass | ABAP semantics it implements | Today's counterpart |
|---|---|---|
| 6 Business rule | A routine without an effect, a user-visible step or an internal table it builds, that decides a field of a structure against a literal (`IF cs_customer-sperr = 'X'`, also `ELSEIF`/`WHEN`) or sets a component to a literal under a decision (`<fs_order>-action = 'BLOCK'`), classifies: it is drawn, and its call is a `business-rule-task`. A flat name against a literal (`iv_level = 'WARN'`) is a helper's own parameter and does not count. A routine drawn only because it calls a rule is a rule too | `skeleton/effects.ts` `classifiesFromLiterals`, `walk/calls.ts` `onlyRule` |
| 7 Collapse | §5.8 draws a routine as a collapsed sub-process only above three elements. The call of a routine whose region holds one to three elements (start, ends and early ends not counted), one of them a step, takes the kind of its dominant step (`DOMINANT_ORDER`, as today) and `detail.collapsedFrom`; the region stays underneath. A multi-instance body or a phase of its own inside (a sub-process call that did not collapse) keeps the routine a sub-process; a rule keeps its kind (`collapsed` set at three or fewer). Kinds only: no node or edge added or dropped; repeated until stable | `skeleton/collapse.ts` (with the 3.1.0 phase rule) |

One deliberate difference in pass 6: an internal table the routine changes (`REFRESH gt_commands`, `APPEND … TO gt_out`)
makes it a calculation step, not a rule. Today's rule asks `databaseWriteIn`, which does not see `REFRESH` or `SORT`; L6 asks the
statement kind and L4's table references.

**Shadow** (`scripts/engine4/shadow-process.ts`, now with the business-rule seam and collapsed call sites):

| | Learn corpus | Public sample | Owner copy (12 files) |
|---|---|---|---|
| `business-rule-task` nodes today / L6 | 9 / **9** | 49 / 44 | 102 / 24 |
| Routines today draws as a rule: L6 rule / L6 step (changes caller data) / L6 not reached | 9 / 0 / 0 | 4 / 8 / 9 | 19 / 24 / 0 |
| Collapsed call sites today / L6 | 110 / 227 | 423 / 253 | 124 / 101 |
| `sub-process` nodes today / L6 (before (a): L6) | 99 / 357 (579) | 1,404 / 3,436 (3,676) | 431 / 1,085 (1,181) |
| Technical helpers folded today / L6 | 30 / 20 | 417 / 392 | 82 / 33 |

The learn corpus is at parity (the same nine routines of the 1,000-line starter: `DERIVE_CUSTOMER_RISK`,
`CALCULATE_RISK_SCORES`, the `RULE_*` routines, `DECIDE_ACTIONS`). The owner gap is one category: 24 routines of the
owner's legacy programs (`APPLY_CASE`, `APPROVE_OFFER`, …) that classify **and** `REFRESH`/`APPEND`/`MODIFY` a global
table; L6 draws them as steps. That is the reading the language supports (the routine changes program data), so it is
classed an improvement, not a regression; the owner decides if it is the wanted picture. The public sample's 9 "not
reached" are routines of classes whose callers L6 does not draw (no drawn call leads to them).

**Benchmark, learn halves** (after (a), before → after):

| Wave | Nodes hit L6 | Edges hit L6 | Agreeing cases L6 |
|---|---|---|---|
| W1 | 1,701 / 1,717 (99.1 %), unchanged | 1,849 / 1,903 (97.2 %), unchanged | 28, unchanged |
| W2 | 1,626 → **1,620** / 1,644 (98.5 %) | 1,692 / 1,767 → **1,678 / 1,753** (95.7 %) | 21 → **20** |
| W3 | 2,150 → **2,137** / 2,196 (97.3 %) | 2,152 / 2,303 → **2,127 / 2,271** (93.7 %) | 12 → **11** |
| W1+W2 | 3,327 → **3,321** / 3,361 (98.8 %) | 3,541 / 3,670 → **3,527 / 3,656** (96.5 %) | 49 → **48** |

The cost is pass 7 alone, and it is representation, not reading: 19 expected `call` nodes whose routine collapses to one
`output` (11), `send-task` (5), `call-opaque` (2) or `output` of a handler (1) step. The case book's `call` bridge
(`SKELETON_BRIDGES`) takes `sub-process`, `service-task`, `business-rule-task`, `read`, `write`, … but not those three
kinds; today pays the same price wherever it reaches such a routine. The edges follow the nodes (an edge counts only
when both ends resolve). Still better than today on every wave by a wide margin; the spec floor moved from 5,460 to
5,450 nodes (all waves) with that reason.

**Proof:** `tests/engine4-process.spec.ts` — a decision over a business object is a rule (collapsed, three or fewer
elements), a flat parameter against a literal folds; a routine that also appends to a global table is a step, a caller
of a rule only is a rule; one step collapses to its kind with `collapsedFrom` and keeps its region, four steps and a
phase inside stay sub-processes.

### L6 (b): everything today's skeleton carries beside the graph (22.11.2026)

Restated over engine-4 layers: guards, the multi-instance marker and parallel gateways in the walk
(`lib/engine4/process.ts`, passes 8–10), the rest read off the finished L6 skeleton (`lib/engine4/process-facets.ts`,
`processFacets`). Inert.

| Facet | ABAP semantics it implements | Today's counterpart |
|---|---|---|
| Lanes, lane evidence | Who acts, read from drawn steps only: `AUTHORITY-CHECK OBJECT x` names an actor outside the program (one lane per distinct object, holding no node); a user task (`CALL SCREEN`, a popup or list function module, an ALV display method) or an information message is a person at the keyboard; `IN UPDATE TASK`, `IN BACKGROUND TASK`, `SUBMIT … VIA JOB` hand the run to a work process nobody sits at; `DESTINATION d` is another system (recorded, never a lane). One run lane, named `User`/`System` by its first such evidence, else the program's name | `skeleton/lanes.ts`, `walk/records.ts` |
| LUW states | `CALL FUNCTION … IN UPDATE TASK` registers; the first `COMMIT WORK` (or `BAPI_TRANSACTION_COMMIT`) a path from it passes dispatches it, the first `ROLLBACK WORK` discards it; a path that ends a run (a reporting event, the program) without either orphans it; a path that ends in a routine entered from outside (a method, a function module, a user exit) leaves it not determined, because the caller may commit; an error end does neither. `SET UPDATE TASK LOCAL` the program reaches makes the mode local. The path is read **with the call stack**: a flow that entered a routine returns only to that call | `luw-states.ts`, `skeleton/luw.ts` |
| Notes | an `INCLUDE` the upload does not hold; native SQL (one per `EXEC SQL` block); a commit boundary (`COMMIT`/`ROLLBACK WORK`, `COMMIT`/`ROLLBACK ENTITIES`); a container nothing closes; a call whose name is computed (`PERFORM (x)`, `CALL METHOD (x)`, `(c)=>(m)`); a macro call; a fork without a join; statements nothing reaches after an abort; an entry whose trigger is outside the source; no entry point / not applicable (a source that only declares) | `skeleton/source-notes.ts`, `entries.ts`, `walk/calls.ts`, `walk/parallel.ts`, `unreachable-notes.ts` |
| Clone groups | FORMs whose bodies (header included) match once every number is `#` and their own name is removed | `not-drawn.ts` `clones` |
| Unreached | FORMs the call graph leaves unreachable and no region draws, modules that are no entry | `not-drawn.ts` `unreached` |
| Guard (pass 8) | A leading `CHECK` whose names are all `PARAMETERS`/`SELECT-OPTIONS` (or switch constants) is a run switch: no gateway, `region.guard`, `detail.guard` on every call, and the unconditional flow into the call takes the condition | `walk-readers.ts` `readGuard`, `skeleton/guards.ts` |
| Multi-instance (pass 9) | A `LOOP AT itab` whose body nothing leaves (no `RETURN`, `STOP`, `RAISE`, error message, `LEAVE …`, non-returning `SUBMIT`, and no `EXIT`/`CONTINUE`/`CHECK` of this loop) runs the whole body per row: `detail.multiInstance`, `isSequential`, `over` | `walk/loop.ts`, `bodyStaysInLoop` |
| Parallel (pass 10) | Two or more `CALL FUNCTION … STARTING NEW TASK` standing together that the source waits for (`WAIT UNTIL`/`WAIT FOR ASYNCHRONOUS TASKS` right after) or whose callback takes the result (`RECEIVE RESULTS` in the `PERFORMING`/`CALLING … ON END OF TASK` routine): a diverging and, at the `WAIT`, a converging `parallel-gateway`; without a wait the caller is one more branch (`fork-without-join`) | `walk/parallel.ts`, `parallelGroupAt` |

**Two representation choices**, named rather than hidden: (1) the multi-instance body stays in place under the
marked loop node with its loop-back (today moves the body into a region of its own and drops the loop-back); the BPMN
adapter of step (c) turns one into the other. (2) Lanes and the per-file notes are compared **per upload**: today
draws a run lane, a `no-entry-point`/`entry-not-applicable` note and an `include-not-read` note for every file of a
multi-file upload, L6 one per object.

**Shadow** (`scripts/engine4/shadow-facets.ts`): every facet item is a key (facet, file and row mapped back from the
object, token); "both" counts the keys both sides carry, and every key only one side carries is named by category
(facet, side, what it is, whether the upload has several files, whether the other side draws any node on that row).

| Facet: both / only today / only L6 | Learn corpus (394 files) | Public sample (300) | Owner copy (12) |
|---|---|---|---|
| Lanes | 196 / 30 / 11 | 28 / 0 / 2 | 28 / 0 / 0 |
| Lane evidence | 124 / 0 / 27 | 81 / 1 / 79 | 36 / 0 / 1 |
| LUW registrations (with state) | **11 / 0 / 0** | 0 / 0 / 0 | **2 / 0 / 0** |
| LUW events | **166 / 0 / 0** | 11 / 1 / 0 | **16 / 0 / 0** |
| Notes | 369 / 478 / 87 | 1,122 / 318 / 3,483 | 33 / 3 / 58 |
| Clone groups | 0 / 0 / 0 | 1 / 0 / 0 | 1 / 0 / 0 |
| Unreached | 0 / 2 / 0 | 0 / 28 / 0 | 0 / 19 / 0 |
| Guards | 4 / 0 / 5 | 0 / 0 / 0 | 4 / 0 / 0 |
| Multi-instance loops | 160 / 0 / 6 | 637 / 88 / 171 | 180 / 4 / 6 |
| Parallel gateways | 0 / 0 / 0 | 0 / 0 / 0 | 0 / 0 / 0 |

Every difference, by category (learn corpus unless named):

- **Upload-wide reading (improvement).** Guards L6-only 5: the `PARAMETERS` stand in the TOP include, today reads the
  F01 include alone and cannot see a run switch. Lane evidence L6-only: popups, `MESSAGE i…`, `UPDATE TASK` and
  authority checks in includes or routines today does not reach from the file it reads (10). Macro-call notes L6-only
  56 (public 1,021): the `DEFINE` is in another include. `include-not-read` today-only 124 (public 39): includes the
  upload holds and L6 splices. `no-entry-point`/`entry-not-applicable` today-only 53 (public 70): TOP/SEL includes
  read alone. `entry-trigger-not-determined` today-only 278: FORMs of an F01 include that today, reading it alone,
  takes as entries; L6 sees their callers.
- **ALV display methods are a person (improvement).** Lane evidence L6-only 17 (public 8): `lo_alv->display( )`,
  `set_table_for_first_display`; today draws the user task but records no evidence. Lane consequence: 9 runs named
  `User` (public 1) that today names after the program.
- **Per-file lanes (representation).** Lanes today-only `program` 28: one run lane per include file.
- **Native SQL (improvement).** Today splits an `EXEC SQL` body at every period (`k.kunrg`) and notes each piece
  (12); L6 notes the block once.
- **The L6 entry rule (named difference, owner question).** Every uncalled FORM, every dialog module and every public
  method is an entry in L6 (`entry-trigger-not-determined` L6-only 30, public 2,429; unreached today-only 2, public 28,
  owner 19: `LEGACY_CALL_SCREEN_EXAMPLE`, `STATUS_9000`, the ALV callback FORMs `R0_SET_PF_STATUS`…). Today lists
  them as not reached. Which is wanted for the business view is the same question as the 210 public methods of
  step 6.
- **Unreachable code (representation).** Today draws the normal end after an abort and notes it unreachable (11);
  L6 draws no end nothing reaches and notes the first unreached statement instead.
- **Loops one side draws (pre-existing).** Multi-instance L6-only 6 / public 171 and today-only public 88: loops
  over calculations L6 draws and today does not, or loops in routines today folds; every one is "the other side
  draws nothing on that row" — the marker agrees wherever both draw the loop.
- **Unclosed containers (improvement of L2).** Public today-only 166 `unterminated-container`: L2 closes them.
- **Computed names.** Public L6-only 22 `dynamic-call` (calls L5 marks dynamic that today does not note).
- **LUW.** Parity on registrations, states and events on the learn corpus and the owner copy. The one public
  today-only event is a `COMMIT WORK` in a method no drawn call reaches.

**Benchmark, learn halves** (after (b); before: after (a)): W1 nodes 1,699 / 1,717 (99.0 %), edges 1,842 / 1,897
(97.1 %), agreeing 28; W2 1,621 / 1,644 (98.6 %), 1,679 / 1,755 (95.7 %), 21; W3 2,138 / 2,196 (97.4 %), 2,127 /
2,272 (93.6 %), 11; **W1+W2 3,320 / 3,361 (98.8 %), edges 3,521 / 3,652 (96.4 %), agreeing 49.** The guard costs 5
expected `gateway@CHECK` nodes (the case book draws a run switch as a gateway, §5.8 and today as a condition on the
flow: representation) and gives back 5 `call` nodes whose routine no longer collapses (the `CHECK` is gone from the
region, so the routine's remaining elements decide the collapse anew).

**Proof:** `tests/engine4-process-facets.spec.ts`, ten probes written for the semantics above, none taken from the
benchmark: lanes with and without evidence; dispatched / orphaned / discarded; not determined in a method; the call
stack keeping two returns apart; a guard and a `CHECK` that is a decision; the marker with a nested `EXIT` and with a
`CHECK` of its own; a fork with a join, a callback fork without one, two tasks that stay tasks; the notes; an
interface that is not applicable and a method entry; a clone group.

### L6 (c): the golden half — frozen skeletons, rendered BPMN, business statements (22./23.11.2026)

`scripts/engine4/l6-to-skeleton.ts` puts L6 in today's shape (`ProcessSkeleton`); `scripts/engine4/l6-golden.ts` runs
it through the same consumers as today's skeleton, on the 552 sources of the frozen skeleton fixture
(`tests/fixtures/skeleton-v3.2.0-frozen.json`, the `@v3.2.0` line: 7 starters, 150 learn cases concatenated, 8 probes,
387 learn files read alone; never the holdout). The adapter changes only representation: no flow between two regions
(the flat reading's call → callee start, `return`, `dispatch` and cross-region raises are dropped; the call keeps its
own flow to the next step); region keys and sub-process starts in today's spelling (a region only collapsed calls reach
has no start); a marked `LOOP AT` body becomes a `loop:<TABLE>@<row>` plane; an error boundary hangs on its activity
by a `boundary` flow and leaves by a sequence flow; a routine that is an L6 entry and also called is the call's plane.

**1. Frozen digests.** Base first: today's build matches the frozen digest on **552 / 552** sources, so the comparison
is against the frozen skeleton. L6's digest matches on **0 / 552**, as expected (other ids, other passes). Every node
difference (row and kind, either side) was judged; for the 387 learn files read alone the case book judges it
(an L6-only node of a kind the case book's bridge takes where it expects a node: improvement; a today-only node there
with no bridged L6 node beside it: regression; any other difference at an expected row: representation; a row the
case book draws nothing on: extra); starters, probes and concatenated cases have no case book here (unjudged).

| Verdict | Node differences | Largest categories |
|---|---|---|
| Improvement | **798** | `gateway@IF` 317 (today folds decisions as technical), `output@MESSAGE` 118, `start@METHOD` 58 / `end@ENDMETHOD` 51 (methods today does not reach), `task@AUTHORITY-CHECK` 29, `service-task@CALL` 25, `start@FORM` 23, `end@RETURN` 22, `end-error@RAISE` 22, `read@SELECT` 21, `loop@LOOP` 14, `gateway@CASE` 11 |
| Representation | 710 | today's `error-boundary` on `IF sy-subrc` / `CALL FUNCTION … EXCEPTIONS` (150 + 120) where L6 draws the decision; L6's `output` beside today's `end-error` on an error `MESSAGE` (158); an information message `user-task` today, `output` L6 (35); `sub-process` vs `service-task` at a collapsed `PERFORM` (25 / 23); ALV `display( )` `call-opaque` today, `user-task` L6 (9) |
| Extra (case book draws nothing there) | 227 | today's `error-boundary@CATCH` 73, today's `task@APPEND` 30, L6's method start/end 18 |
| **Regression** | **20** | `task@PERFORM` 15 + `sub-process@PERFORM` 1: `ADD_ISSUE`/`PAKET_FEHLER` append to a table the TOP include declares; a file read **alone** cannot see it is global, so L6 folds the helper (the upload-wide reading draws it: these nodes are hits in the benchmark). `task@INSERT` 1 (an internal table the case book draws as a step, known since step 6), `read@ET_VERBRAUCH` 1 (SQLScript, known), `start@METHOD` 2 (two methods L6 reaches only by a dispatched call it does not resolve when the file is read alone) |
| Unjudged | 2,111 | the same categories on starters, probes and concatenated cases |

So the regressions of the golden half are one known modelling question (internal-table changes as steps), one known
gap (SQLScript), and 18 nodes that exist only because the fixture reads include files alone — the product reads uploads.

**2. Rendered BPMN.** Both sides through `buildBpmnExport`, read back by `bpmn-moddle`, linted with the product's
bpmnlint rule set (`BPMNLINT_RULES`, `lib/process-hints.ts`):

| | Today | L6 |
|---|---|---|
| Export throws | 0 | **0** |
| `bpmn-moddle` warnings (unparsable content, duplicate ids, unresolved references) | 0 | **0** |
| bpmnlint `fake-join` / `no-gateway-join-fork` | 784 / 447 | 884 / 486 |
| bpmnlint `single-blank-start-event` | 225 | 243 |
| bpmnlint `label-required` / `no-disconnected` / `no-implicit-start` | 247 / 22 / 51 | 235 / 7 / 49 |
| bpmnlint `no-duplicate-sequence-flows` / `no-implicit-split` | 24 / 10 | 0 / 0 |
| bpmnlint `end-event-required` / `start-event-required` | 58 / 58 | 58 / 58 |

L6 renders without errors and without a parser warning on every source. It reports fewer bpmnlint hints of the
structural kinds (no duplicate flows, no implicit split, fewer disconnected elements and missing labels) and more of the
two shape hints today's maps already carry everywhere: implicit joins (`fake-join`, an activity two arms flow into)
and a gateway that joins and forks at once, because L6 draws more decisions (+100 / +39 over 552 sources). The 18
extra `single-blank-start-event` are the L6 entry rule (uncalled interface methods as entries of their own, the owner
question of "L6 (b)"). On the way the rendering found and the adapter or L6 fixed: duplicate ids (a routine drawn as
an entry and as a called plane), a boundary event without flows, a loop or gateway without a label (`DO.`).

**3. Business statements.** The sentences of `buildBusinessStatements(source)` attached to each side's steps and
decisions (`attachTo`): today **5,507 / 6,539** steps carry a sentence (84.2 %), L6 **6,588 / 7,796** (84.5 %); where
both draw the same node (5,954), the sentence is the same on **5,954** — L6 changes no sentence, it carries 1,081 more.

**Proof:** `tests/engine4-process-golden.spec.ts` (the starters render with no moddle warning and one plane per
region; L6 carries at least as many sentences and the same sentence on a shared node; the adapter's multi-instance
plane). bpmnlint runs in the script only: its rule modules load under tsx, not under the test runner's loader.

### L6 (d): every pass rule, its ABAP semantics and a probe that is not the benchmark (22./23.11.2026)

The passes were tuned on the learn halves; the guard against overfitting is that every rule states the ABAP semantics
it implements and is held by a probe written from that semantics, not from a case. No rule names a case, a program, a
routine or a table of the benchmark; the name lists in `process.ts` are SAP's (`POPUP_*`, `REUSE_ALV_*DISPLAY`,
`SO_*_SEND*`, `BAPI_TRANSACTION_*`, `SET_TABLE_FOR_FIRST_DISPLAY`) and ABAP keywords. The holdout was not opened; it
stays the one-time, owner-gated test.

| Pass / rule | ABAP semantics | Probe (spec › test) |
|---|---|---|
| 1 Event order | The runtime raises `LOAD-OF-PROGRAM`, `INITIALIZATION`, `AT SELECTION-SCREEN …`, `START-OF-SELECTION`, `END-OF-SELECTION` in this order, whatever order they are written in; each hands over to the next | `engine4-process-probes` › reporting events run in ABAP's order |
| 1 Implicit event | Statements at program level of an executable program belong to `START-OF-SELECTION` | › statements at program level are the implicit START-OF-SELECTION |
| 1 Callable from outside | A method nothing in the source calls is an entry only where something outside can call it: public, an interface method, a redefinition; a private one is dead | › an uncalled public method is an entry … a private method is not |
| 1 User exit | `FORM USEREXIT_…` is called by SAP's standard program | › a user exit FORM is SAP's entry |
| 2 Dispatch | A call through an interface or superclass reference runs one implementation chosen at run time: it flows into every implementation of the source, every one returns, and the call is none of them (no collapse into one) | › a call through an interface reference flows into every implementation |
| 3 Branches | `IF`/`ELSEIF`/`CASE`/`WHEN`: one arm per branch with the condition as written; `ELSE`/`WHEN OTHERS` is the default; without one, the gateway itself is the way past | › CASE: an arm per WHEN … IF without ELSE |
| 3 Nothing runs | A decision or loop whose arms run no statement changes nothing | › a decision or loop over nothing that runs is not drawn |
| 3 `CHECK` | Outside a loop `CHECK` leaves the processing block; inside one it ends the iteration (rule 5) | › CHECK leaves the FORM … ends only the iteration |
| 3 `EXIT`, `SUBMIT` | `EXIT` in a loop leaves the loop; `SUBMIT` without `AND RETURN` never comes back, with it the caller goes on | › EXIT leaves the loop … SUBMIT |
| 3 Messages, lists | `MESSAGE … INTO` only fills a field; an `E`/`A`/`X` message is shown and ends processing; a chained `WRITE` is one list | › MESSAGE … INTO shows nothing |
| 3 Data stores | A write is a step on a database table only (L4 resolves the name); changing an internal table is no data store | › a write is drawn only on a database table |
| 3 Calls out | `CALL TRANSACTION` starts a transaction, `AUTHORITY-CHECK` checks a person's authorisation, `CALL SCREEN` waits for a person, `LEAVE PROGRAM` ends the program | › CALL TRANSACTION is a transaction … |
| 4 Helper folding | A routine whose run changes nothing outside itself and shows nothing is not a step of the process; changing a `CHANGING`/`TABLES` parameter, a global or an attribute is | › a routine that only computes … folds; one that changes its CHANGING table is drawn |
| 4 Up the call graph | A routine is a step when anything it calls is | › a routine that only calls a routine with an effect is drawn |
| 5 Raise into `CATCH` | A class-based exception raised in a callee and not caught there propagates to the caller's `TRY`; its `CATCH` takes it | › a RAISE in a callee caught by the caller's CATCH |
| 5 Outside raise | A `CATCH` of an exception no statement of the source raises catches one from outside (an SAP call): it can arise at the calls of the `TRY` body | › a CATCH no raise of the source reaches hangs on the last call |
| 6 Business rule | see "L6 (a)" | `engine4-process` › pass 6 (two tests) |
| 7 Collapse | see "L6 (a)" | `engine4-process` › pass 7 |
| 8 Guard, 9 multi-instance, 10 parallel, facets | see "L6 (b)" | `engine4-process-facets` (ten tests) |
| Adapter | today's planes, multi-instance plane, boundary attachment | `engine4-process-golden` › the adapter … |

**What the probes found.** Two defects that no benchmark case showed, both fixed in this step: (1) a call dispatched to
two implementations collapsed into the first implementation's one step (`write ZTAB_A`) and only that implementation's
ends returned — the call now carries `detail.dispatch`, never collapses, and every implementation returns; (2) a
source without program-level statements kept an empty `PROGRAM` entry region — removed. Benchmark after the fixes,
learn halves: nodes unchanged on every wave; edges W3 2,127 → **2,133** / 2,272 (93.9 %) (the second implementation's
returns), W1 and W2 unchanged; agreeing cases unchanged (28 / 21 / 11).

### L6 (g): the ledger claims L6's statements (23.11.2026)

`l6Claims(statements, tree)` (`lib/engine4/claims.ts`) makes the process reading a ledger consumer (`L6 process`), with
the same discipline as the phase-2 readings: a statement is claimed **only where a pass drew it**. Inert: the ledger
itself still reaches no run.

| Claimed | Why it counts as read |
|---|---|
| A statement a node is anchored on (gateway, loop, step, read, write, output, user task, start, end, error end, error boundary) | the pass drew it |
| `ELSEIF`, `ELSE`, `WHEN` of a drawn decision | each is an arm, a flow out of the gateway |
| `EXIT`, `CONTINUE` of a drawn loop | an edge out of the loop, an edge back to it |
| A `CATCH` whose body the walk drew, and its `TRY` | the flow the `TRY` routes into the `CATCH` |
| A run switch (pass 8) | the condition on the flow into its region |
| `COMMIT WORK`/`ROLLBACK WORK` the walk passed | the LUW event the flow carries |
| The further parts of a drawn chained `WRITE` | one list line with its head |

**Not claimed, on purpose:** an opaque call (`call-opaque`: the reading does not know what runs), a decision or loop
over nothing that runs (not drawn), an internal-table change (no step, owner question (ii) of `engine4-l6-decisions.md`), `MESSAGE … INTO` (fills a field), the body of a folded helper or of a routine no drawn
call reaches. Computation stays unclaimed: no pass draws an assignment.

**Before / after** (`scripts/engine4/shadow-ledger.ts --kinds`; before = the phase-2 readings, today's tip):

| | Learn corpus (394 files, 18,250 statements) | Public sample (300 files, 88,118) | Owner copy (12 files, 17,620) |
|---|---|---|---|
| Unclaimed statements | 7,566 → **3,937** (−48 %) | 36,974 → **26,425** (−29 %) | 10,815 → **7,840** (−28 %) |
| Complete files | 39 → **56** | 41 → 42 | 0 → 0 |
| `control` unclaimed | 2,754 → 105 | 12,661 → 2,918 | 2,423 → 125 |
| `ui` | 967 → 129 | 820 → 465 | 667 → 89 |
| `callOut` | 375 → 317 | 1,080 → 1,027 | 0 → 0 |
| `fileMemory` | 50 → 14 | 154 → 144 | 18 → 5 |
| `dynamic` | 51 → 41 | 76 → 41 | 4 → 3 |
| `compute` | 3,296 → 3,258 | 22,170 → 21,817 | 7,703 → 7,618 |
| `unknown` | 73 (unchanged) | 13 (unchanged) | — |

(The public sample's phase-2 figure was 37,015 when "Readings claim the ledger" was written; the upload-wide step
since moved it to 36,974.)

What stays unclaimed says where the next readings must come from. Learn corpus: `Assignment` 2,352, `CLEAR` 326,
`APPEND` 289 (computation, internal tables), `PERFORM` 235 (a FORM of another include: the per-file ledger cannot see
it; the upload-wide reading draws it), `READ TABLE` 90, `SELECTION-SCREEN` 88, `Unknown` 73. Public sample: the same
computation kinds, plus `IF` 722, `METHOD` calls 718, `CATCH` 534 / `TRY` 528 in methods no drawn call reaches or
helpers the effect summary folds (pure computation inside classes). Owner copy: computation, and `REFRESH` 113 /
`MODIFY` 75 on global internal tables — exactly the statements owner question (ii) is about.

**Proof:** `tests/engine4-ledger.spec.ts` › the L6 passes claim what they draw, and only that (a run switch, a loop
with `EXIT` and `CONTINUE`, two decisions, a chained `WRITE`, an error message, an `ELSE`, a `CATCH` with its `TRY`
claimed; a decision over nothing, an `APPEND` to a local table, `MESSAGE … INTO` and an unresolved `PERFORM`
unclaimed); the shadow floors (learn corpus: unclaimed ≤ 3,937, complete ≥ 56, `control` ≤ 105, `compute` ≥ 3,200, so
a future rule cannot quietly claim computation).

### L6 (e): the four owner decisions, measured (23.11.2026)

`docs/design/engine4-l6-decisions.md` is the decision sheet (plain language, for the owner). Each alternative was
measured by a scratch switch in `lib/engine4/process.ts` (not committed): (i) entries only for event blocks, function
modules, handlers, user exits, RAP methods, enhancements and dialog modules of a screen the source calls (no uncalled
FORM or method); (ii) an `APPEND`/`INSERT`/`DELETE`/`MODIFY`/`COLLECT`/`REFRESH`/`SORT` of a global or caller table
drawn as a `task`; (iii) the business rule ignores internal-table changes (today's rule); (iv) no guard pass, so the
`CHECK` stays a gateway. `l6-bench.ts` (learn halves, all 150 cases) and `shadow-process.ts` (three corpora):

| Variant | Nodes hit | Edges hit | Agreeing | Map effect (learn / public / owner) |
|---|---|---|---|---|
| As built | 5,458 / 5,557 (98.2 %) | 5,654 / 5,924 (95.4 %) | 60 | — |
| (i) no uncalled entries | 4,970 (89.4 %) | 5,158 / 5,377 (95.9 %) | 55 | regions 919→818 / 4,159→3,971 / 338→296 |
| (ii) table changes as tasks | 5,468 (98.4 %) | 5,502 / 5,947 (92.5 %) | 41 | `task` 33→372 / 5→1,989 / 19→1,411 |
| (iii) rule despite table change | unchanged | unchanged | 60 | `business-rule-task` 9→15 / 43→122 / 24→96 (today 9 / 49 / 102) |
| (iv) run switch as gateway | 5,463 (98.3 %) | 5,672 / 5,939 (95.5 %) | 60 | gateways +9 / 0 / +4 |

Recommendations on the sheet: keep (i), (ii), (iii) and (iv) as built; check whether the BPMN export leaves a
guarded flow without an alternative (a hypothesis, not yet checked) before (iv) is final.

### L6 external review (23.11.2026)

The owner had the L6 reading cross-checked by an external frontier model (`openai/gpt-6.2-astra` via OpenRouter, two
calls, 3.77 USD; engine source, design notes and four learn-half cases sent, nothing of the holdout, no owner code).
30 findings, all reproduced with the reviewer's snippets (`scripts/engine4/l6-map.ts`), 23 worked in, F20 and F29 left
for the owner, six deferred; a second call checked the fixes and its four regression claims were fixed too. Learn
halves after: steps 5,470 / 5,557 (98.4 %), arrows 5,704 / 5,944 (96.0 %), agreeing cases 63 (before 5,458, 5,654 /
5,924, 60), no wave lower. Probes: `tests/engine4-process-review.spec.ts`. Details, verdicts and the real-code numbers:
`docs/design/engine4-external-review.md`. **The L6 reading is frozen from here for the one-time holdout run.**

## The switch, built and gated (25.11.2026, `build/engine4-live`)

Owner 25.11.2026: "do everything so that engine 4 can go live". Engine 4 now reaches the product through one module,
`lib/abap/engine4-process.ts`, behind `ENGINE_READS_360_FROM` (3.6.0): `buildProcessSkeleton` and
`buildProcessSkeletonFrom` return L6 in today's shape for a run of that engine, today's builder for every older one.
The layer guard names the module as the third exception (after parse once and the class gap). The list of what
remains before the version bump, the owner questions and the dry run: `docs/design/engine4-go-live.md`.

## Next steps

0. **Phase 2 status (22.11.2026, `build/engine4-p12`):** symbol table, method parameters over call sites, effect
   summary, dialog and control flow, the ledger claims and the **upload-wide** reading (one compilation unit per L3
   object, function module parameters, structure components) are built inert with shadows. Open in phase 2: flow
   logic as an upload part (with per-group part names, the L3 defect the upload-wide shadow found), interface
   attributes, DDIC components.
   **L6 (built inert beside today's skeleton, above):** (a) business rule and collapse, (b) every facet of
   `ProcessSkeleton`, (c) the golden half, (d) a probe per pass rule — done 22./23.11.2026. Open, in this order:
   (e) owner decisions the shadows named: the L6 entry rule (uncalled FORMs, dialog modules, public and interface
   methods as entries vs today's "not reached"), internal-table changes as steps, routines that classify and change a
   global table (rule or step), the run switch as a condition (§5.8) vs the case book's gateway — **decision sheet
   `docs/design/engine4-l6-decisions.md` (23.11.2026), decided as built by the owner the same day; then the external
   review (`docs/design/engine4-external-review.md`, below) — the reading is frozen**; (f) the holdout waves, once,
   owner-gated, after (e) is frozen; (g) ~~the ledger claims L6's control and output statements~~ (built 23.11.2026,
   "L6 (g)" above); (h) the implicit-join shape in BPMN (`fake-join`) if the owner wants fewer hints than today. Only
   then the gate.
1. ~~Build ADR-134 Q5, Q6 and Q9~~ (built, see above). Rerun both shadows on the sample after every L2 change
   (it stays outside the repository, so the specs cannot read it).
2. **Phase 0, the rest** (3.5.0 item 2): `engineDigest` (owner decision, "Phase 0 wiring"); hand `ParsedSource`
   itself to the readers that also mask (`maskedText(i)`) and nest (`containers`) instead of the source-keyed
   scope; the remaining hotspots (`valueAlongTheRun`, `call-graph`); the capture step in the release routine.
3. ~~Remove the two other statement splitters~~ (on parse once since 22.11.2026, above; their scans stay as
   fallback until the gated readings fix the three classes they keep).
4. **L3, second half:** class and interface declarations (visibility, `FINAL`/`ABSTRACT`, events, aliases,
   redefinitions, `RAISING`) and screens by number from `MODULE` names and `CALL SCREEN` (review §8.1), on
   top of the layout. The layout part is done (above).
5. **L4, the rest:** grade the reference table through `lib/knowledge/` (catalog, released classes and
   interfaces, SAP identifiers; level, state, successor per reference) instead of the shadow's `lib/abap` import;
   then a reading that reports the class, interface and exception gap (question 18), gated; then scopes and data
   flow across routines (dynamic names set in another routine, parameters).
6. ~~Statement ledger~~ (built by effect class, above). Next: L5/L6 readings claim their classes; the coverage
   wording from `unclaimedKinds`, gated.

## Open design questions for the owner

**Questions 5–17 are decided: ADR-134 (15.11.2026 evening).** Q5, Q6 and Q9 change as recommended below (not
built yet on the strand), Q7 and Q8 stay, Q10–Q17 are accepted as built. Q11, the shipping upload defect, was
fixed in 3.2.0 (07cf0e32). The text below is the record the decision was taken on.

Settled 14.11.2026 by owner defaults: decimals stay numbers plus a warning (built); macro calls are
recognised and expansion comes later; `AT <field group>` is a block opener; `ENDEXEC` is its own statement.
Still open, each with the default this step built. Under each question is the evidence from the real-code
sample (15.11.2026) and a recommendation. Variants were measured on scratch copies of `lib/engine4/`. None
of them is built.

5. **A lost `END-OF-DEFINITION`.** At present the macro body runs to the next `DEFINE` or
   `END-OF-DEFINITION`, and the code behind it is not read as code (2 of 962 damages). The alternative is to
   end an unclosed body at the first statement that cannot stand in a macro, such as an event or a FORM.
   That needs a firm list of what a macro may contain. **Default: keep it, and decide with L3/L4 macro
   expansion.**
   - *Language.* A missing `END-OF-DEFINITION` is a syntax error, so no reading is "the" right one.
     abaplint, used as an offline oracle, also reads the rest of the source as macro content.
   - *Sample.* 74 macros in the public group, 3 in the owner group and 13 in the learn corpus. Of the 74
     public ones, 32 are defined inside a METHOD, 22 at class level and 20 at program level. The 90 clean
     macro bodies hold 647 statements. None of them is a routine, class, interface or event boundary (FORM,
     ENDFORM, METHOD, ENDMETHOD, FUNCTION, MODULE, CLASS, ENDCLASS, the event keywords). None of them begins
     a line at or left of the `DEFINE` column.
   - *Default on the sample.* This is the only damage where L2 does worse than the old engine. 8 damages
     cause all 9 false flags and 79 of the 90 collateral regions. A macro inside a METHOD that loses its end
     swallows the rest of the class.
   - *Variant* (body ends at a routine, class, interface or event boundary, or at a line that starts at or
     left of the `DEFINE` column). On the sample, collateral goes from 90 to 3 and false flags from 9 to 1.
     On the learn corpus, collateral goes from 49 to 42 and false flags from 2 to 1. The macro category
     disappears on both, and nothing changes on clean code.
   - **Recommendation: change it.** End the body at the first such statement, with a diagnostic on the
     `DEFINE`. Macro expansion (L3/L4) does not depend on this.
6. **Indentation as a tie-breaker.** It finds the block that lost its closer in 34 more damages, and it
   changes nothing on clean code (0 false unterminated blocks either way). It can still mislead on code that
   is indented wrongly *and* damaged. **Default: on, with a look-back of eight blocks.**
   - *Language.* A closer always closes the innermost open block. Indentation means nothing to the compiler.
     Clean ABAP asks for Pretty Printer indentation ("Indent and snap to tab"), which is why it is a useful
     signal on damaged code.
   - *Sample, as written.* Without the tie-breaker, 58 of 817 victims go unflagged (with it, 1), and false
     flags rise from 9 to 67.
   - *Sample, with indentation disturbed on purpose.* The tie-breaker runs on clean code too. With every
     line indented at random it reports **463 false unterminated blocks on clean code**. With 10 % of the
     lines shifted by up to four columns it reports 46. Without it, the count is 1, the true positive.
     Removing all indentation or indenting every closer two columns deeper changes nothing.
   - *Variant "only where damage is"* (read by nearest block first, and use indentation only inside a
     routine where that reading finds an unclosed block or a stray closer). On the sample as written it matches
     the current default exactly: 816 of 817 victims flagged, 9 false flags. On clean code it reports the true
     positive and nothing else, under every disturbance. With 10 % of the lines shifted and one closer
     deleted, it gives 54 false flags. The current default gives 30 plus 137 that are already there on the
     undamaged file, and the variant without indentation gives 67. With every line indented at random, it
     gives 300, against 1,470 for the current default and 67 without indentation. A whole-file gate (use
     indentation anywhere once the file has damage) did worse: 1,465 under random indentation.
   - **Recommendation: change it.** Keep the tie-breaker, but run it only where the nearest-block reading
     already finds damage. A file that balances is then read exactly as the compiler reads it, whatever its
     indentation. The look-back of eight can stay.
7. **A METHOD outside a class** stands at program level with an `info`, not a warning, because uploads are
   often a single pasted method. **Default: keep it.**
   - *Language.* `METHOD` is allowed only in `CLASS … IMPLEMENTATION`. Elsewhere it is a syntax error, and
     abaplint reports "Unexpected METHODIMPLEMENTATION".
   - *Sample.* 0 of 312 files, because abapGit-style files always carry their class. The learn corpus has 6,
     in 3 cases: 2 pasted single methods and 4 methods of a Web Dynpro component, whose source export has no
     `CLASS` around its methods.
   - **Recommendation: keep it.** These are normal uploads, not damage, so an info is the right level.
8. **Event blocks are not ended by `DEFINE`.** The old engine ends them there, but `DEFINE` is no processing
   block. On the corpus this changes nothing. **Default: the language reading.**
   - *Language.* The ABAP cheat sheet on selection screens and lists ("Event Blocks") says an event block
     is ended by the next processing block and has no closing statement. A macro definition is not a
     processing block, so the statements behind `END-OF-DEFINITION` still belong to the event.
   - *Sample.* 0 macros are defined inside an event block, in the sample (77 macros) and in the learn
     corpus (13). The variant that ends events at `DEFINE` gives identical numbers.
   - **Recommendation: keep the language reading.**
9. **Logical-database `GET node` events** are not event blocks yet (`Get` has no `event` column), because the
   corpus has none and `GET` has many other forms. **Default: leave it out until a case needs it.**
   - *Correction.* The learn corpus does have them: 3 HR cases (`NODES peras` with `GET peras`). In 2 cases
     the GET block's statements land at program level. In the third, they are attributed to the
     `START-OF-SELECTION` before them, which is wrong.
   - *Sample.* The 312 files have no `NODES` and no `GET node`. But 6 other `GET` statements (`GET BIT` 4,
     `GET CURSOR` 1, `GET LOCALE` 1) and 2 more `GET CURSOR` in the learn corpus fall into the catch-all
     `Get` row today. Giving `Get` an `event` column as it stands would make each of them an event and cut
     its routine in two.
   - **Recommendation: change it, narrowly.** First add rows for the other `GET` forms (`BIT`, `CURSOR`,
     `LOCALE`, `PF-STATUS`, `RUN TIME`, `DATASET`, `PROPERTY`). Then make only
     `GET <node> [LATE] [FIELDS …].` an event. abaplint also keeps the node form apart from `GET TIME`
     and `GET CURSOR`. Optionally, L3 can confirm the node against a `NODES`/`TABLES` declaration across
     the includes; in one of the 3 cases the declaration sits in the TOP include.
10. **Several objects in one upload.** L3 keeps every object: a report, its classes, its function modules. The
    shipping join reads only one program and drops the rest, 62 files on the learn corpus. Whether a project or a
    run should read all objects is a product decision for the switch, not one for L3. **Default: L3 returns all
    of them, the primary first. The consumer decides.**
11. **The shipping upload refuses programs whose includes hold local classes.** On 15 of the 86 multi-file
    learn uploads, a TOP with `CLASS lcl DEFINITION DEFERRED`, or a `C01`/`_CLS` include, is renamed to the
    class. The own-code upload then reports a `second-program` error and the include as not uploaded
    (`classifySource`, `lib/abap/include-resolution.ts`). This is a 3.x defect outside the inert strand, and
    fixing it changes stored sources and digests of new projects. **Default: nothing changed in `lib/abap/`. A
    roadmap row for the owner, with a fix that takes only `CLASS … DEFINITION PUBLIC` as a class header and
    leaves the rest as it is.**
12. **Object order with no program in the upload.** L3 reads function groups and function modules before
    classes and interfaces, and loose includes (user-exit includes such as `MV45AFZZ`) last. A user-exit
    include is often the business entry (review §5 #5). The process layer may want it first. **Default: type
    order as built. L6 chooses entries itself and does not depend on `primary`.**
13. **A function module in a file of its own joins the only function group of the upload.** Without this,
    BM-172 loses five macro calls. The file does not name its group, so this is an inference, and it is marked
    `how: 'onlyGroup'`. **Default: on when there is exactly one group; off with two or more.**
14. **Macro visibility is object-wide, not positional.** SAP sees a macro only after its `DEFINE` in the
    expanded source. L3 gives every part all of its object's macros, so a call before the definition is
    tolerated, not flagged. **Default: object-wide, for tolerance. A positional check can come with macro
    expansion (question 5).**
15. **System macros.** The list holds `RP_PROVIDE_FROM_LAST`/`_FRST` (HR logical database) and the hyphenated
    TRMAC spellings, and nothing else. **Default: these four names, recognised as calls and never expanded.
    More names enter only with a corpus case and a cited source.**
16. **Missing SAP includes.** An `INCLUDE` outside the customer namespace (`DBPNPMAC`, `<ICON>`-style
    standard includes) is `missing-sap-include` (info), not a question to the reader. **Default: as built.
    Customer names are `Z…`/`Y…`, `/ns/`, and the `L`/`M`/`SAPL`/`SAPM` frames around them.**
17. **The include role order** when no main program states the order: TOP, local classes, function modules,
    FORMs, PBO, PAI, events, tests. Local classes come before function modules because a class must be defined
    before the code that uses it (SAP's generated frame only fixes TOP and UXX). **Default: as built.**
18. **How the reference gap becomes visible** (new, 22.11.2026). L4 counts 925 class, interface and exception
    references on the corpus that today's evidence does not name (136 of them listed C or D), and 2,016 DDIC types
    listed C. Options: (a) one finding per object (not per line) for classes, interfaces and exceptions listed C or
    D, with its lines, the DDIC types only in the IT view grouped by level; (b) everything only in the IT view as
    a reference list with levels, no new findings; (c) findings for everything. **Default proposed: (a), behind an
    engine gate (it changes signed findings).**
    **Decided 22.11.2026: (a); built for 3.4.0** (`lib/abap/sap-class-references.ts`, gate `ENGINE_READS_340_FROM`,
    ADR-141 draft). Static references only: the engine review of 22.11.2026 showed the `constant`/`value`/`assigned`/
    `onlyValue` resolutions to be unsound across routines, loops and scopes, so no reading may consume them until L4
    has scopes and data flow. A RAP entity alias (`FOR order~set_status`, EML) is no longer an interface reference.
19. **`engineDigest` in the signed run** (Phase 0, new). It changes what a run stores and signs. **Default
    proposed: on the model card beside `engineVersion`, computed at build time; "unreleased build" when it
    matches no frozen release.**
    **Decided 22.11.2026; built for 3.4.0**: `scripts/engine/engine-digest.cjs` (the modules the three engine entry
    points reach, type-only imports, JSON data and `lib/version.ts` left out), `lib/engine-digest.ts`,
    `lib/engine-releases.json`; captured per release by `.github/workflows/engine-release-capture.yml`.
