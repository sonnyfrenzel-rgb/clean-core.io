/**
 * The shapes of the engine-led transformation (roadmap 3.0.12 extension,
 * `docs/design/engine-led-transformation.md`, ADR-101): the unit plan, the
 * ABAP slice, the fill markers, the scaffold, the trace and the generation
 * events. Track B (`lib/transformation/*` — plan, slice, markers, scaffolds,
 * trace) writes them; Track C (fill prompt, orchestrator, lease, verify) and
 * Track D (generation screen) read them. A change here is a change of the
 * contract between the tracks: say so in the design document (§6.1, §8, §9,
 * §15.5).
 *
 * Pure types and constants. No imports beyond types.
 */

import type { DeclaredDecimal, GuardEffect, SelectionInput } from '../abap/original-contract';

/* ------------------------------------------------------------- versions */

/**
 * The plan's rules (granularity, folding, fixtures, budgets). A new value changes unit ids.
 * 2 (3.0.13): a structure component the original only recalculates from its own value (`y = y + x`,
 * `ADD x TO y`) is a record field of the request, not a computed result, and starts at zero when the
 * original gives it no value (`recordInputOf`, `withInitialBase` in unit-plan.ts).
 */
export const PLAN_VERSION = 2;
/**
 * The engine-written package text. Enters the generation binding (§12.2); a new value does not make a draft stale.
 * 2 (3.0.12, DSAG ABAP guide review): the RAP scaffold checks authorization (`#CHECK`, access controls, handlers
 * that deny until filled), carries an access layer, ABAP Doc on every public method and, where the original runs in
 * the background, an Application Job. The Node scaffold's text is unchanged.
 * 3 (3.0.12, abapGit package): the RAP scaffold writes abapGit's metadata file for every object
 * (`abapgit-files.ts`), the table as abapGit XML instead of `.tabl.astabl`, the root package's
 * `package.devc.xml`, and a transparent table name within 16 characters. The Node scaffold's text is unchanged.
 * 4 (3.0.12, defect E of the fill A/B 13.10.2026): a work area that LOOP, READ TABLE or SELECT fills from an
 * internal table the program builds itself is a computed value, not an input record — a check on it is called
 * in the body with the value in `values` (`guard-basis.ts`). Both scaffolds' guard text changes where a check
 * reads such a work area (its values, its doc line); nothing signed changes (§12.3).
 * 5 (3.0.13, probes that reach the written functions): the Node scaffold's `test/acceptance-shims.ts` gains
 * entry points that run the whole process (`listOf`, `exportOf`, `recalcOf`, `writeOf`), and
 * `acceptance-adapter.json` maps the display-filter, recalculation and negative-write probes onto them where
 * the original shows the pattern, naming the unit each one reaches (`fill-probes.ts`). The RAP text is unchanged.
 * 6 (3.0.13, generated ABAP that activates — two external reviews of the SD example): the RAP logic class
 * carries a typed contract (`rap-contract.ts`): the original's TYPES as declared, its globals and selection
 * inputs as attributes under their names, its constants, one method per routine with the FORM's own
 * parameters, the run's selection, input and result structures, a refusal exception. Every carried guard runs
 * in the logic path: an engine-written predicate (the original's condition), called by the engine at the
 * method's entry or with the selection where that is exact, and by the body at the original's line otherwise —
 * no save validation with an empty selection. A program that writes no table becomes a custom entity with a
 * query provider instead of a managed business object; one that writes keeps the business object, run by an
 * action with the selection as its parameter. The access interface types each call from its call sites. The
 * Node scaffold's text is unchanged; nothing signed changes (§12.3).
 * 7 (3.0.13, the side-by-side route becomes real CAP, step 2 — a CAP shell around the Node core): the input is one
 * named list per input table of the original, each typed by its own structure (`input-lists.ts`), instead of one
 * record list folding every structure into `Rec`; a run starts with those rows in the original's own global tables
 * (`seedOf`), a skipping check's `record` is a row of its list, and only fields of a structure without an input
 * table stay in `records`. Around the unchanged core the engine writes the CAP shell (`cap-shell.ts`): package.json
 * with `@sap/cds` and `cds-serve`/`cds watch`, `db/schema.cds` with one type and entity per input structure (types
 * as declared), `srv/service.cds` with the action the architecture asks for (`simulate` for a read-only program,
 * `run` and the written customer tables for a writing one — the RAP route's decision, `architecture.ts`),
 * `srv/service.ts` handlers that only delegate to the core, `srv/access.ts` with remote services on released OData
 * APIs (placeholder definitions, mock data) or refusals with their reason, `mta.yaml` and `xs-security.json`.
 * Checked by `cds compile` where the compiler is installed (`cds-compile.ts`) and by the type check. The RAP text
 * is unchanged; stored packages keep their version and their request shape; nothing signed changes (§12.3).
 * 8 (3.0.13, contract gaps of the second real acceptance run, 14.10.2026): RAP — `INCLUDE STRUCTURE` inside a
 * structure is carried (BDCDATA and BDCMSGCOLL, which ABAP Cloud lacks, as local components), and a customer
 * table the original reads gets a read method in the access layer (a body's SELECT on it is refused, naming the
 * method). Node — one representation of a decimal: every `dec.*` helper takes decimal text, a number or a
 * `Scaled`; every guard helper and predicate takes (sel, st, record, values), `values` typed per value as the
 * original declares it (`abap-shapes.ts` `typeOf`) and `{}` when a check reads none; a step's arguments are typed
 * from its FORM; steps, process and guards import every type of `srv/lib/types.ts`, and `tsconfig.json` has no
 * DOM library. Merged on top of 7: both hold — named input lists and typed values/four-parameter checks.
 * Nothing signed changes (§12.3).
 * 9 (3.0.13, engine defects of the fourth real acceptance run, 14.10.2026): RAP — a customer table the original
 * writes or types data by, whose definition the package does not ship, is a structure type of the logic class under
 * the table's own name, built from the fields the original uses (`DATA ls_appr TYPE zmm_po_appr` activates); a
 * customer table it writes gets `write_<table>( is_row | it_rows )` in the access layer, and a body's INSERT, MODIFY,
 * UPDATE or DELETE on it is refused naming that method; a call to a class SAP releases for ABAP Cloud
 * (`cl_system_uuid=>…`, the synced `released-classes.latest.json`) is no longer "a call outside the logic class".
 * Node — the scaffold text is unchanged (the type check maps a body's missing return, reported on the signature, to
 * that body; the scaffold's own type check runs before the fills). Nothing signed changes (§12.3).
 * 10 (3.0.13, the first real activation, BTP ABAP trial, 15.10.2026): RAP — no generated table field or CDS element
 * carries a name the Dictionary refuses; the SQL reserved words SAP keeps in TRESE (`ddic-reserved.ts`) get `_value`
 * (the SD custom entity was refused for DEFERRED). Node — unchanged. Nothing signed changes (§12.3).
 * 11 (3.0.13, the first SAP activation and ABAP Unit run, BTP ABAP trial, 15.10.2026): RAP — a type the original
 * names as a component of a table or structure ABAP Cloud does not release (`TYPE rlgrap-filename`) is a built-in
 * type with a comment naming the original's (`cloudPhrase`); each SAP table the access layer reads or writes has a row
 * type of the logic class from the fields the original uses (`ty_vbak_row`), and a body typing data by the table is
 * refused naming it (`sap-type`); the ABAP Unit double of the access layer implements every method, empty (no
 * PARTIALLY IMPLEMENTED: every golden-master case died with CX_SY_DYN_CALL_ILLEGAL_METHOD); the fill markers are
 * plain comments (`" @cc-fill`), not ABAP Doc, which drew 71 activation warnings — the reader takes both forms. Node —
 * unchanged. Nothing signed changes (§12.3).
 * 12 (3.0.14 items 7 and 8, the first SAP activation's ABAP Unit run, 15.10.2026: 37 green, 0 red, 40 skipped): RAP —
 * the engine cases run in ABAP (`abap-engine-cases.ts`): a guard case asks the check's predicate `when_g<line>` on the
 * case's input (an attribute of the logic class or a parameter of the predicate; the test include makes
 * `ltc_engine_cases` a local friend of the logic class), a precision case assigns its value to the declared type and
 * asserts what it holds or the overflow; an input-channel or run-identity case, and an example with no value the engine
 * knows, keeps a skip naming why. The golden-master cases run and then report themselves as skipped — their result not
 * yet compared — unless an expected result of the original is on record (`GoldenMasterExpected`, the seam for 3.0.19);
 * a refusal of a case is caught as its outcome, not as a failure. Nothing signed changes (§12.3).
 * Also 12 (3.0.14 items 1 and 3, the generation pipeline):
 * Node — a whole number of the original (`i`, `int1`, `int2`, `int4`, `b`, `s`, `TYPE sy-tabix`) is a `number` in
 * `srv/lib/types.ts`, the guards' `values` and the steps' arguments, starts at `0`, and the input contract holds it as
 * one (`int8` stays exact text); the check export hands such a value in as a number; the original's demo cases put a
 * whole number into a number; `srv/fixtures.ts` reads no file (its test reads the cases' JSON), so the acceptance
 * suite runs a case by its number in the confined executor. Nothing signed changes (§12.3).
 * 13 (3.0.15 item 1, the second SAP import, 16.10.2026: ABAP Unit 134 methods, 80 green, 53 skipped, 1 red): RAP —
 * a called SAP function module with an exact counterpart in ABAP Cloud language means (`released-counterparts.ts`,
 * first DATE_CHECK_PLAUSIBILITY) is written by the engine in the default access class instead of a `@cc-open ACCESS`
 * stub that raised — every date read as implausible and the program refused every run; the counterpart is an explicit
 * Gregorian validity check (digits, year, month, days of the month, leap-year rule — not a conversion round trip), the
 * test double runs the same counterpart, and `ltc_counterparts` tests it in ABAP Unit. Nothing signed changes (§12.3).
 * 14 (3.0.15 items 3 and 5, the CAP route's first deploy to SAP BTP, 16.10.2026): Node — a writing program's CAP
 * action is `runProcess`, never `run` (a method of every `cds.Service`; CAP warned the action shadows it); the
 * handler in `srv/service.ts` catches an error inside a step and rejects that request with 500 — CAP shut the server
 * down on the uncaught TypeError until Cloud Foundry restarted it; a selection range a check of the original refuses
 * empty (`IF s_vkorg[] IS INITIAL. MESSAGE e…`) carries one value in the call contract's base request (its DEFAULT,
 * demo data or a fixed list), so the engine cases run. The RAP text is unchanged. Nothing signed changes (§12.3).
 * 15 (3.0.17, the acceptance set, 16.10.2026): both tracks — a routine is demo data by a name *part* that starts
 * with DEMO, FIXTURE or TESTDATA, or says SAMPLE DATA, never by "SAMPLE" anywhere in the name: the QM program's
 * ASSESS_SAMPLE judges the inspection sample, and it was dropped as a fixture with its eight checks, so neither
 * package carried the program's core. Every other demo routine of the examples and fixtures is still one. The
 * original's demo cases are demo data by their shape too (`golden-master.ts`): the routine that builds the baseline
 * rows from literals and the one that holds the case switch — QM's BUILD_BASELINE (580 lines) went to the model in
 * five parts, PM's APPLY_CASE (30,843 characters) as its largest unit. The orchestrator's lines include the
 * statements ABAP runs as an implicit START-OF-SELECTION (executable statements at program level); a source with no
 * entry point at all gets a process body written by the engine (`NO_ENTRY_POINT`) instead of a region the model
 * filled with an invented run order (roadmap 3.0.17 item 6). Nothing signed changes (§12.3).
 * Also 15 (3.0.17, owner decision 17.10.2026: a fill prompt must fit the cap): both tracks — a routine is split into
 * parts at its top-level statements when its fill prompt would be above `LEASED_PROMPT_MAX_CHARS`, the checks and rules
 * its lines carry counted (`estimateFillPrompt` in unit-plan.ts), not only when its ABAP is above the hard budget; each
 * part keeps the whole ABAP of its lines, and a statement too large to fit alone is named with its reason in the plan
 * (`promptOverCap`, shown by the pre-flight) instead of a prompt over the cap; the Node parent's comment says it was
 * split into parts.
 * Also 15 (3.0.17 criterion 3, the side-by-side starter example's real runs, 17.10.2026): Node — the original's
 * AUTHORITY-CHECKs are carried by the engine (`authority-node.ts`): `srv/lib/authority.ts` answers the sy-subrc of each
 * check and fails closed (4) until a developer maps it to the target's authorization, a demo or trial granting only with
 * `CC_AUTHORITY_DEMO=grant` and every granted run saying so; a step whose lines hold a check gets it written in its
 * frame (`const authority_L90 = (): number => authority_check(…)`), the body calling it where the original checks, and
 * the fill request names it (`authority`) — the model had nothing to compute sy-subrc from and invented it, three
 * runs out of three. The RAP text is unchanged.
 * Also 15 (3.0.17 criterion 3, the same runs): Node — the original's reads inside its steps (`SELECT SINGLE`, `SELECT …
 * INTO TABLE` on a SAP table) are input: one lookup list per table in the request and the action, its rows in
 * `st.local.db<Table>`, and `srv/lib/lookups.ts` with one engine-written function per read (first row or null with
 * sy-subrc 0/4; the matching rows with sy-subrc and sy-dbcnt), the frame holding `const lookup_L156 = () => …` where
 * every WHERE value is readable (`lookups-node.ts`) — the model searched lists that do not exist or declined the unit.
 * A body that omits the frame's authority check or ignores its answer is refused.
 * Also 15 (3.0.17 criterion 3, the same runs: FORM RATE_DEVIATION's `CHECK cs_result-status IS INITIAL`): both tracks
 * and the engine cases — a CHECK outside a loop inside a FORM, METHOD, FUNCTION or MODULE leaves that routine and the
 * run goes on (`stop_…`, the step returns), never a refusal of the input; in a loop it skips the pass (`skip_…`), and
 * only at event level does it end the event block as a refusal (`procedureLines`, lib/abap/original-contract.ts).
 * Node — a CHECK's predicate is written by the engine, with no fill region, where the condition is one `IS [NOT]
 * INITIAL`/`BOUND`/`ASSIGNED` or one comparison against a literal or constant on a value the check hands in, decided
 * by its declared type (`enginePredicateOf`): the model had inverted the CHECK's condition (an IF guard's predicate
 * stays the model's: the reach measurement and the repair rounds are built on those regions — except a single
 * `x IS [NOT] INITIAL`, the engine's on every type through `isInitial` of srv/lib/guards.ts, a dictionary type it has
 * not read as 'unknown': null, blank, 0, '00000000', '000000', named in the JSDoc and TRACE.md). RAP — the body is told to
 * leave the method (or the pass) where such a CHECK's condition does not hold.
 * Nothing signed changes (§12.3).
 * 16 (3.0.17 criterion 3, the 1,000-line starter example's trial run, 18.10.2026): Node — an input list a SELECT of a
 * step fills gets its rows where that SELECT fills the table, not at run start: the original's FORM INITIALIZE_RUN
 * clears GT_ORDERS before FORM SELECT_ORDERS reads it, the model ported the CLEAR faithfully, and every valid request
 * ran with no orders. The run holds those lists in `st.handedIn` (`handedInOf`), the step's frame writes the placement
 * at its entry in the original's order (`readPlacementsOf`, input-lists.ts); a SELECT folded into the run order keeps
 * the start seeding, and TRACE.md says which. The handed-in rows are the SELECT's result: its WHERE is not applied.
 * Also 16 (QM review of 18.10.2026, QM-01/QM-04): RAP — the golden master carries a case's deletions and field changes
 * on existing rows (READ … IF sy-subrc = 0 … MODIFY … INDEX sy-tabix, MODIFY … TRANSPORTING … WHERE, inline field
 * symbols, APPEND VALUE), and a case whose data it cannot carry exactly skips without running, naming the statement;
 * `run( )` catches the nofill exception of a stub at its boundary and returns the result with the unit in
 * `not_filled`, and a demo case that reaches a stub fails. Node — the not-run reason names the statements.
 * 17 (3.0.18, the end-to-end check of every starter example, 18.10.2026): both tracks — a method of a local class is a
 * unit by its class (`CLASS=>METHOD`): two classes' CALCULATE_TAX were one unit and the other was dropped unlisted (E1).
 * RAP — a method carries the parameters and RETURNING of its declaration in the class definition (an ancestor's for a
 * REDEFINITION), and the local classes' attributes are attributes of the logic class (E2). Both — an original with no
 * entry point carries the FORMs the process map begins at, called from outside, and the engine-written process body
 * names them (E3). Node — the base request of a package with lists and no base value is a list, empty, not
 * `run: true`, which its input check refuses where there is a list (E4). The claimed-integration lint reads a thrown
 * message and a function that only throws as a refusal, and the engine's frame names as no claim (E10).
 *    Also in 17 (the same check): RAP — a file on the application server (OPEN/READ/TRANSFER/
 * CLOSE/DELETE DATASET) is a method of the access layer per file, `write_file_<file>( it_lines )`, `read_file_<file>(
 * CHANGING ct_lines )` or `delete_file_<file>( )` (`access-layer.ts`), and a body with a DATASET statement is refused
 * naming it (`markers.ts`): ABAP Cloud has none of them, and the invoice example's package did not activate after three
 * repair rounds. Node — a `SELECT *` into a work area the step does not declare types its lookup row with every
 * component the program reads from it, not only those of the step (`lookups-node.ts`): the purchase-requisition
 * example's row held 10 of the EBAN fields the program reads, and a request sending MATNR was refused.
 * Nothing signed changes (§12.3).
 * 18: Node — `srv/lib/authority.ts` (`authority-node.ts`). Nothing signed changes.
 * 19 (3.0.18 item 14 and the package halves of item 13, 18.10.2026): Node — the original's ALV display
 * (`REUSE_ALV_GRID_DISPLAY` / `REUSE_ALV_LIST_DISPLAY` with TABLES t_outtab, `cl_salv_table=>factory` with CHANGING
 * t_table) becomes the run's rows: the frame of the step runs the body in a function of its own and copies the
 * displayed global table into `st.rows` after it, only when the routine reaches the display — a raw check in the body
 * that leaves before it is evaluated by the frame (`display-node.ts`; the 1,000-line example answered `rows: []`).
 * CAP — xs-security.json declares a scope per authorization object and activity of the original's AUTHORITY-CHECKs that
 * every run passes (owner decision 18.10.2026; a check on some paths only stays srv/lib/authority.ts's and TRACE.md lists
 * it as checked in the code, not a service scope) in the role template Runner, srv/service.cds carries `@requires` (an authenticated user where the original checks
 * none), and the development profile's mock user alice holds the scopes (`cap-shell.ts`). RAP — the business object
 * is `managed with unmanaged save` where the original writes through a BAPI, a standard business object or into a
 * standard table, `managed with additional save` where it writes its own table plus a change document or an update
 * function module, with a saver class (`rap-save.ts`) that is not wired yet, and STATUS.md, TRACE.md and the manifest say so; a query, job or action that hands the logic none of the input
 * tables it takes says so (`@cc-no-input`, QM-03/FI-F09); a reason or message component of the visible result whose
 * type CDS cannot name reaches the custom entity as text (QM-05). TRACE.md and STATUS.md state each.
 *    Also in 19 (item 13, the PM trial of 18.10.2026): RAP — the types the access interface's methods take (a table
 * type handed to a function module, the run's selection, a customer table's row) and what they read are declared in
 * the interface; the logic class keeps each name as an alias (`TYPES tt_csv TYPE zif_x_access=>tt_csv`), so the
 * interface needs nothing of the class that holds a reference to it — no activation cycle (`access-types.ts`); the
 * shipped abaplint.json runs `cyclic_oo`.
 * Also in 19: RAP — TRACE.md's ABAP Unit line names every class the acceptance counts,
 * ltc_counterparts with ltc_engine_cases and ltc_golden_master (`ABAP_UNIT_EVIDENCE_LINE`).
 * Nothing signed changes (§12.3).
 * 20 (3.0.19, owner decision 19.10.2026: a split program builds its code parts only): both tracks — where the engine
 * reads a program as partly key user and the decision builds code (RAP or CAP), the lines the key-user steps replace
 * (`keyUserPlanRanges`, lib/key-user-route.ts) reach the planner (`PlanInput.keyUser`): a FORM or METHOD wholly inside
 * them, and a FORM reached only from such routines, is no unit — no function, no fill request, no model call — and is
 * listed as not carried with reason `key-user`; TRACE.md names each as configured by a key user from
 * docs/key-user-steps.md. A program that does not split is planned as before. Nothing signed changes (§12.3).
 * 21 (3.0.20 quality, the SD acceptance of 21.10.2026: split part U10P2 was refused in two of three runs for using the
 * parent routine's locals bare): both tracks — the frame hands a split part every parent local its lines read or write
 * (`partLocalsOf`, unit-plan.ts) under its own name. RAP: each is a CHANGING parameter typed by its component of the
 * parent's structure (`TYPE ty_<parent>_local-lv_code`); the parent passes `ls_local-lv_code`; there is no `cs_local`
 * any more. Node: the parent starts `local` with each local's initial value, and the part declares each from `local`
 * before its body and writes it back after it, in a `finally`. A body that declares a handed local again, or names
 * `cs_local`, is refused (markers.ts). A local the original declares with STATICS keeps its value from one call to the
 * next (`staticLocalsOf`): RAP holds it in `STATICS ls_static`, started once;
 * Node in the run's own `local` (`STATICS_OF_RUN`, keyed by the run state). Nothing signed changes (§12.3).
 * 22 (3.0.20 quality, the slice review of 22.10.2026, tests/qa-3020-transformation.spec.ts): a long line keeps a
 * string template whole when it wraps (abap-line-length.ts); a file named by a string template is an access method
 * like a literal path (access-layer.ts); a case whose unchanged baseline table holds rows the state type has no place
 * for is not carried, with that reason, and the golden master's sentence and pass count speak only of the carried
 * cases (golden-master.ts, testing-abap-unit.ts); the Node fixtures' runCase also refuses a baseline with unread
 * statements (node-demo.ts). Also in 22 (owner decision 22.10.2026): RAP — a program where two different local classes
 * declare an attribute of the same name is not generated: the scaffold carries the refusal with the classes, their
 * lines and the name (`Scaffold.refusal`, rap-contract.ts), and the pre-flight check blocks the start with code
 * `rap-attribute-collision`; a class attribute that is also a global name stays the global's, and the Node track
 * carries no class attributes, so it merges nothing. Also in 22 (owner decision 22.10.2026): an engine case refused by
 * the original's authorization check says "the authority check refused it" instead of "this run did not grant it" —
 * true in the package's own run and in the app's sandbox, which always grants (engine-cases-core.mjs).
 * Also in 22 (owner decision 22.10.2026): both tracks — the parts of a split routine share a stop flag in the parent's
 * locals (RAP `ls_local-cc_routine_ended`, a CHANGING parameter of each part; Node `local.ccRoutineEnded`), a part sets
 * it right before it leaves the routine (RETURN, a CHECK or EXIT outside a loop), the parent calls the next part only
 * while it is not set, and a part body whose routine-level exit does not set it is refused (part-exit.ts, markers.ts).
 * Also in 22 (owner decision 22.10.2026): both tracks — a body with an empty CATCH (RAP) or catch (Node) is refused,
 * the reason telling the model to report what the original reports or raise again (markers.ts).
 * Also in 22 (owner decision 22.10.2026): RAP — a field of the custom entity whose type the engine cannot resolve from
 * the original (`status TYPE c LENGTH ode`) is carried as `abap.char( 255 )` with a `@cc-type-unresolved` note naming
 * its declaration and line, and TRACE.md and STATUS.md list it, instead of leaving the entity silently (rap-save.ts).
 * Nothing signed changes (§12.3).
 * 23 (3.0.21, the SD acceptance run of 3.0.20: a split part on Node never saw the routine's USING/CHANGING parameters
 * and guessed where its input came from): Node — every part of a split routine with parameters takes the parent's
 * `args` after `local` (`<fn>Part<n>(sel, st, local, args: <Fn>Args)`, the interface imported from the parent's file),
 * and the parent hands its own `args` to each part; the stop flag and the locals hand-over stay. RAP has always done
 * so. Also in 23 (owner decision 22.10.2026, the slice review): both tracks — a large METHOD of a local class is split
 * like a large FORM, at its own top-level statements (`topStatements` read the method's block as one more enclosing
 * level and never found one), with the same hand-over of the locals its parts read or write; a method that RETURNs a
 * value is kept whole (`methodReturnsValue`, unit-plan.ts). Also in 23 (the external MM review of 22.10.2026): RAP — the
 * query provider applies the request's filter and sort order to the rows the logic computed over the whole input, so
 * a display filter never removes a competing document from what is computed (`QUERY_FILTER_AND_SORT`); the custom
 * entity's amounts reference the row's currency key (`abap.cuky( 5 )`, `@Semantics.amount.currencyCode`, a packed
 * amount as `abap.curr`), and an integer amount is noted as the currency's smallest unit, not the amount
 * (`amountElements`). From engine 3.0.21 the architecture reads what a run reaches (`architecture.ts`). Nothing
 * signed changes (§12.3).
 * 24 (hotfix 3.0.22, HF-a, owner example A: `TYPE REF TO lif_store` and `TYPE REF TO lcl_change_service` in the frame,
 * three of four abaplint errors): RAP — a declaration the engine writes that refers to one of the original's own
 * classes or interfaces refers to the logic class instead, which carries their methods; a local exception class
 * becomes its nearest global ancestor (`localObjectTypes`, rap-contract.ts). Nothing signed changes (§12.3).
 * 25 (13.12.2026, the GitHub-sources review: abaplint 2.120.145 reads the 1,000-line starter example's
 * `TYPES gv_batch_mode TYPE c.` in `ty_run_result` as a syntax error, abaplint/abaplint#2405): RAP — a TYPES statement
 * the engine writes into a class or interface names the standard length of `c`, `n` and `x` (`TYPE c LENGTH 1`,
 * `ooTypesPhrase`, rap-contract.ts); the meaning is unchanged, METHODS parameters and DATA stay as they were.
 * Also in 25: CAP — API_BUSINESS_PARTNER, an OData V2 service without the `_SRV` suffix, is required as `odata-v2`
 * beside its V2 path, as SAP's CAP sample connects it (`odataKindOf`, cap-shell.ts; capire/xtravels).
 * Nothing signed changes (§12.3).
 */
export const SCAFFOLD_VERSION = 25;

/* -------------------------------------------------------------- budgets */

/** §7.2: soft slice budget per unit — a unit above it is listed, not split. */
/**
 * What the process body says when the original has no entry point (scaffold 15, roadmap 3.0.17 item 6): written by
 * the engine on both routes instead of a region the model would fill with an invented run order.
 */
export const NO_ENTRY_POINT = [
  'Clean-Core.io (engine): the original has no entry point - no event block, no module and no statement at',
  'program level - so starting it runs nothing, and there is no run order to port. Nothing is written here:',
  'call the steps from the entry point your target needs.',
];

/**
 * Scaffold 17: the lines after `NO_ENTRY_POINT` that name where the process begins, as the process map draws it — the
 * FORMs no PERFORM of the source names, called from outside it (`UnitPlan.calledFromOutside`) — and the function each
 * became (`nameOf`, the track's name of a unit). Empty when the plan names none. Lines of at most 110 characters.
 */
export function calledFromOutsideLines(plan: Pick<UnitPlan, 'calledFromOutside'>, nameOf: (unitId: string) => string | undefined): string[] {
  const entries = plan.calledFromOutside ?? [];
  if (entries.length === 0) return [];
  const words = entries.map((e) => {
    const name = e.unitId ? nameOf(e.unitId) : undefined;
    return `FORM ${e.routine} (L${e.line})${name ? ` - here ${name} (${e.unitId})` : ''}`;
  });
  const text =
    `The process map begins where the original is called from outside: ${words.join('; ')}. No PERFORM in this ` +
    `source names ${entries.length === 1 ? 'it' : 'them'}, so the caller is outside this source and not determined.`;
  const out: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    if (line && line.length + 1 + word.length > 110) {
      out.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) out.push(line);
  return out;
}

export const SOFT_SLICE_LINES = 150;
export const SOFT_SLICE_CHARS = 6_000;
/** §7.2: hard slice budget — a routine above it is split into parts at top-level statements. */
export const HARD_SLICE_LINES = 300;
export const HARD_SLICE_CHARS = 12_000;
/** §7.2: above this many units the plan bundles densely; above `MAX_UNITS_REFUSE` it refuses (fallback, §16.2). */
export const DENSE_UNITS = 60;
export const MAX_UNITS_REFUSE = 120;
/** §7.1 rule 3: a helper under this many lines, with no rule, guard or DB write and one caller, folds into its caller. */
export const FOLD_MAX_LINES = 12;
/** §8.1: the declarations a slice carries, at most this many characters. */
export const SLICE_DECLARATION_CHARS = 1_500;
/** §8.1: at most this many call sites per slice. */
export const SLICE_CALL_SITES = 3;
/** §9.2 rule 5: a body is refused above this many characters, or above 4× its slice. */
export const BODY_MAX_CHARS = 16_000;
export const BODY_SLICE_FACTOR = 4;

/* ---------------------------------------------------------------- rules */

/** The owner's decision on a rule as the scaffold applies it (§6.4). `clarify` and no answer are `open`. */
export type RuleDecision = 'keep' | 'change' | 'drop' | 'open';

/**
 * One rule decision handed to the planner — the shape of `ContextRule`
 * (`lib/transformation-context.ts`, Track A) reduced to what the scaffold
 * reads, so a caller passes `TransformationContextInput.rules.items` as is.
 */
export interface RuleDecisionInput {
  id: string;
  answer: 'keep' | 'change' | 'drop' | 'clarify' | null;
  /** The owner's text: the new rule (change), the reason (drop). */
  note: string | null;
}

/** A material rule of the program with the decision the scaffold applies. */
export interface PlanRule {
  id: string;
  type: 'rule' | 'control';
  decision: RuleDecision;
  /** The owner's proposal for a `change`, else null. */
  proposal: string | null;
  /** The condition as written. */
  label: string;
  /** The engine's rule text, cut short. */
  text: string;
  /** Upper-cased routine the rule stands in, or null at program level. */
  routine: string | null;
  ranges: Array<{ lineStart: number; lineEnd: number }>;
  /** The unit that carries it, or null (dropped, a fixture's, or at program level of the input contract). */
  unitId: string | null;
}

/** One check of the original that refuses, stops or skips (`readGuardsFrom`), with where the scaffold puts it. */
export interface PlanGuard {
  /** `G-0506` — the line of the IF/ELSEIF/CHECK, four digits or more. */
  id: string;
  line: number;
  endingLine: number;
  condition: string;
  effect: GuardEffect;
  ending: string;
  /** The engine's business rule on that line (the same mapping the engine cases use), else null. */
  rule: string | null;
  /** The decision of `rule`; `keep` for a check no rule names. */
  decision: RuleDecision;
  /** False for a check of a dropped rule, a fixture or an unreachable routine. */
  carried: boolean;
  /**
   * Refuses the whole input (an error message, RAISE, LEAVE, STOP, a CHECK at event level), stops the step
   * (RETURN, EXIT outside a loop, a CHECK in a FORM/METHOD/FUNCTION/MODULE outside a loop — it leaves the routine and
   * the run goes on) or skips one record (CONTINUE, a CHECK inside a loop).
   */
  outcome: 'refuses' | 'stops' | 'skips';
  /** The subject of a simple condition (`p_gjahr`, `ls_rcv-quota`), else null. */
  subject: string | null;
  /** Where the check stands: a routine's unit, the orchestrator, or the selection screen. */
  place: 'unit' | 'orchestrator' | 'selection-screen' | 'not-carried';
  /** The unit that owns the guard's predicate fill, or null when not carried. */
  unitId: string | null;
  /** The engine-written wrapper: `guard_BR_009_G0506` (refuses) / `skip_L0612` (skips). */
  helper: string;
  /** The fill region of the predicate: `U02.G0506`. */
  regionId: string | null;
  /**
   * `raw` — reads only the request (inputs, constants, input records): checked before any calculation.
   * `derived` — reads a value computed before it: the body must call the guard at the original's position
   * (rule 15; see guard-basis.ts).
   */
  basis: 'raw' | 'derived';
  /** Why derived, or null. */
  basisReason: string | null;
  /** The computed values a derived guard takes (its `values` argument). */
  operands: Array<{ name: string; key: string }>;
  /** Literals the condition compares against, and its operator when simple — for the inline check. */
  literals: string[];
  op: string | null;
  /**
   * Who calls the guard: `entry` — the stub, before the fill marker; `selection` — `checkSelection`, before any
   * step; `body` — the model's body, at the original's position (derived checks, skipping checks); `none` — not carried.
   */
  placement: 'entry' | 'selection' | 'body' | 'none';
}

/* ---------------------------------------------------------------- units */

export type UnitKind = 'routine' | 'method' | 'orchestrator' | 'event' | 'fixture';

export interface AbapRange {
  lineStart: number;
  lineEnd: number;
  /** Upper-cased routine or event block the lines belong to. */
  routine: string;
}

export interface Unit {
  /** `U02` — stable for one source and one `PLAN_VERSION`. `U00` is the orchestrator. */
  id: string;
  kind: UnitKind;
  /** `validatePolicy` (Node) — the RAP method name is `rapName`. */
  fn: string;
  /** `validate_policy` — ABAP method name (≤ 30 characters). */
  rapName: string;
  /** `srv/steps/02-validate-policy.ts`. */
  file: string;
  /** Engine plain name of the step: "Validate policy". */
  title: string;
  /** BPMN element id of the step; null — the scaffold does not build the process map (§4: no BPMN map build). */
  stepId: string | null;
  /** Upper-cased routine (FORM/METHOD) of the unit; null for the orchestrator. */
  routine: string | null;
  /**
   * The local class a METHOD unit implements, upper case (scaffold 17): methods of different classes share names, and
   * the class tells them apart. Absent for a FORM, and for a method the source shows no class of.
   */
  owner?: string;
  /** The unit's own lines first, then folded helpers. */
  abap: AbapRange[];
  /** Routines folded into this unit's slice (§7.1 rule 3). */
  folded: string[];
  /** Rule ids the unit carries, dropped ones excluded. */
  rules: string[];
  /** Guard ids whose predicate this unit fills. */
  guards: string[];
  /** Guard ids the stub calls before the fill marker (refusing guards of the routine). */
  guardCalls: string[];
  /** Guard ids the body must call at the original's position (placement `body`); `bodyGuards` refuses a body without them. */
  bodyCalls: string[];
  /** Unit ids this unit may call. */
  callees: string[];
  /** FORM parameters, in order. */
  parameters: Array<{ name: string; direction: 'using' | 'changing' | 'tables' }>;
  /** Engine-written Node signature; the model never changes it. */
  signature: string;
  /** The slice's size (§8.1), filled by the planner from `sliceFor`. */
  budget: { lines: number; chars: number };
  /** Over the soft budget (§7.2). */
  overSoftBudget: boolean;
  /** Part n of m when a routine was split above the hard budget or the fill prompt's cap (§7.2, 3.0.17); null otherwise. */
  part: { index: number; of: number; parent: string } | null;
  /**
   * Set when this function's fill prompt cannot fit one call even without platform context (3.0.17): the
   * estimate (`estimateFillPrompt` `least`) and why the engine could not split it smaller — one statement, or
   * the main path. Such a function is not sent; the reason is what the pre-flight and the report show.
   */
  promptOverCap?: { chars: number; reason: string };
}

export interface NotCarried {
  routine: string;
  /** `key-user` (scaffold 20, roadmap 3.0.19): configured by a key user in a program that splits — not generated. */
  reason: 'unreachable' | 'dropped' | 'fixture' | 'key-user';
  lineStart: number;
  lineEnd: number;
}

/** A field of the request the input contract validates, read from the original's declarations. */
export interface ContractField {
  /** As the original names it, upper case: `P_GJAHR`, `QUOTA`. */
  original: string;
  /** Request path: `gjahr`, `records[].quota`; null for an internal working variable. */
  path: string | null;
  /** The property name in the request (`gjahr`, `quota`). */
  key: string;
  where: 'selection' | 'record' | 'internal';
  kind: 'packed' | 'integer' | 'digits' | 'date' | 'flag' | 'range' | 'text';
  /** Packed: total digits and places, and the bound. Digits: the length. */
  digits: number | null;
  places: number;
  max: string | null;
  obligatory: boolean;
  defaultValue: string | null;
  line: number;
  /** `P(15,2)`, `TYPE gjahr`. */
  declaration: string;
  /**
   * The value the call contract's base request carries, and where it comes from — in this order: the selection
   * screen's DEFAULT (or INITIALIZATION), the original's demo data, a fixed list in the code, a value that satisfies
   * the original's checks on the field. Null: none known (an obligatory field is then listed as needing a value).
   */
  base: { value: string | boolean | string[]; source: 'default' | 'demo' | 'fixed-list' | 'guard' | 'kind' } | null;
}

export interface UnitPlan {
  version: number;
  program: string | null;
  /** sha256 of the source as planned (CRLF normalised). */
  sourceSha256: string;
  units: Unit[];
  rules: PlanRule[];
  guards: PlanGuard[];
  decimals: DeclaredDecimal[];
  inputs: SelectionInput[];
  /** The request the input contract validates (selection and record fields, internal decimals). */
  fields: ContractField[];
  /** Obligatory fields the original gives no valid value for (base-values.ts): the base request cannot carry them. */
  missingBaseValues: string[];
  /** CSV delimiter the original declares (`;`), else `,`. */
  csvDelimiter: string;
  notCarried: NotCarried[];
  folded: Array<{ routine: string; into: string }>;
  /**
   * Scaffold 17: where the original has no entry point, the FORMs the process begins at — no PERFORM of the source
   * names them, so their caller is outside it (`calledFromOutsideOf`, unit-plan.ts) — with the unit each became.
   * Absent when the original has an entry point. Not part of the plan digest: the units it names are.
   */
  calledFromOutside?: Array<{ routine: string; line: number; unitId: string | null }>;
  /** How the RAP track delivers the process — UI service, Application Job or both — and why (`abap-delivery.ts`). */
  abapDelivery: AbapDelivery;
  stats: PlanStats;
  /** sha256 over the plan's canonical form — the `<plan digest>` of the binding line `scaffold=` (§12.2). */
  digest: string;
}

/**
 * How the RAP scaffold delivers the process (DSAG ABAP guide, "Migration von Reports": a report becomes a Fiori app
 * on RAP or an Application Job). Read from the original by the engine; not part of the plan digest (the scaffold
 * digest covers what it changes).
 */
export type AbapDeliveryKind = 'ui-service' | 'application-job' | 'ui-service-and-job';

export interface AbapDeliveryEvidence {
  line: number;
  what: string;
}

export interface AbapDelivery {
  kind: AbapDeliveryKind;
  /** One sentence: why this kind, naming the evidence. */
  reason: string;
  /** Background use: `SUBMIT … VIA JOB`, `JOB_OPEN`/`JOB_CLOSE`/`JOB_SUBMIT`, `sy-batch`. */
  background: AbapDeliveryEvidence[];
  /** Interactive dialog: `CALL SCREEN`, `AT USER-COMMAND`, popups, ALV callbacks. */
  dialog: AbapDeliveryEvidence[];
  /** List output: `WRITE`, ALV display — in the background it goes to the spool. */
  output: AbapDeliveryEvidence[];
  /** Selection inputs of the original (`PARAMETERS`, `SELECT-OPTIONS`). */
  inputs: number;
}

export interface PlanStats {
  routines: number;
  reachable: number;
  unreachable: number;
  folded: number;
  fixtures: number;
  /** Units for routines and methods — the "fill units" of the design's measured table (§10). */
  routineUnits: number;
  /** All units, the orchestrator included. */
  units: number;
  overSoftBudget: string[];
  split: string[];
  /** Functions whose fill prompt cannot fit one call even split as far as the engine splits (`Unit.promptOverCap`). */
  promptOverCap: Array<{ unitId: string; chars: number; reason: string }>;
  guards: { total: number; inUnits: number; programLevel: number; notCarried: number };
  rules: { keep: number; change: number; drop: number; open: number };
  /** Bundling density Track C should use (§7.2): 4 units per call, 6 above `DENSE_UNITS`. */
  unitsPerCall: number;
}

/** Why a plan cannot be built — the fallback to the single-call path then runs (§16.2). */
export class PlanRefusal extends Error {
  readonly reason: 'too-many-units' | 'no-routine' | 'unsupported';
  constructor(reason: PlanRefusal['reason'], message: string) {
    super(message);
    this.name = 'PlanRefusal';
    this.reason = reason;
  }
}

/* ---------------------------------------------------------------- slice */

export interface AbapSlice {
  unitId: string;
  /** Original line numbers, own lines first, folded helpers next. */
  ranges: AbapRange[];
  /** `0500 FORM validate_policy.` — line-numbered, DROP lines masked, long comments shortened. */
  text: string;
  /** The global declarations the slice's lines read (≤ `SLICE_DECLARATION_CHARS`), line-numbered. */
  declarations: string;
  /** How many declarations were cut by the budget. */
  declarationsCut: number;
  /** Up to three call sites with their actual parameters. */
  callSites: Array<{ line: number; caller: string | null; text: string }>;
  /** Lines masked as belonging to a dropped rule. */
  masked: Array<{ line: number; rule: string }>;
  chars: number;
  lines: number;
}

/* -------------------------------------------------------------- markers */

/** A fill region in an engine-written file: `U02` (a body) or `U02.G0506` (a guard predicate). */
export interface FillRegion {
  regionId: string;
  unitId: string;
  /** Guard id for a predicate region, else null. */
  guard: string | null;
  file: string;
  /** First 8 hex characters of sha256 over the region's engine-owned text (§9.1). */
  hash: string;
  /** Indentation of the marker lines. */
  indent: string;
  /** The stub between the markers as the engine wrote it. */
  stub: string;
}

export interface BodyGuardContext {
  track: 'node' | 'rap';
  /** Names the body may call: helpers, callees, guard wrappers. */
  available: readonly string[];
  /** Names the answer declares beyond `available`; only those also on the allowlist count. */
  needs?: readonly string[];
  /** Characters of the unit's ABAP slice (rule 5: at most 4× that). */
  sliceChars: number;
  /** Guard wrappers the stub calls before the marker; a body may not shadow them. */
  guardCalls?: readonly string[];
  /** Guards the body must call (placement `body`); a body that skips one, or writes its condition inline, is refused. */
  required?: readonly RequiredGuard[];
  /**
   * Node, since scaffold version 15: the original's AUTHORITY-CHECKs in the region's lines. A body that does not call
   * each one's `fn` (or, without one, `authority_check` with its object), or calls it and ignores the answer, is
   * refused: the check is the original's, never optional.
   */
  authority?: readonly AuthorityEntry[];
  /**
   * Parameters of the region's own signature beyond the step parameters every body has (`sel`, `st`, `record`, …):
   * `values` for the predicate of a derived check (`when_G0345(sel, st, record, values)`). A member call on one
   * (`values.lvCode.trim()`) reads the region's input and is no foreign call.
   */
  params?: readonly string[];
  /**
   * The fields of the region's parameters typed by a closed interface of the scaffold (`type-shapes.ts`):
   * `{ sel: […], st: […], args: […] }`. A body reading `st.gt_effects` when RunState has no such field is refused,
   * as `tsc` would refuse it — the name was invented (A/B 13.10.2026, defect D).
   */
  shapes?: Readonly<Record<string, readonly string[]>>;
  /**
   * Node, since scaffold version 21 (3.0.20): the parent routine's locals the frame of a split part declares from
   * `local` before the body (`Scaffold.partLocals`). A body that declares one again is refused: it would not compile.
   */
  partLocals?: readonly string[];
  /**
   * A part of a split routine, since scaffold version 22 (owner decision 22.10.2026): the flag "the routine has
   * ended" (`Scaffold.stopFlags`, part-exit.ts). A body that leaves the routine early — RAP: RETURN, a CHECK or EXIT
   * outside a loop; Node: a bare `return;` at its own function level — without setting it right before is refused.
   */
  stopFlag?: string;
  /**
   * RAP only (scaffold version 6): the names the logic class declares around this region — a body that calls a
   * method the class or the access interface does not have, or reads an original's global, selection input or
   * parameter-like name the class does not declare, is refused (`scaffold-rap.ts`, `rap-contract.ts`).
   */
  abap?: AbapRegionNames;
}

/** The names a RAP fill region can reach (scaffold version 6). Lower case. */
export interface AbapRegionNames {
  /** Instance attributes and constants: the original's globals, selection inputs and constants, the engine's own. */
  attributes: string[];
  /** The parameters of the region's method. */
  params: string[];
  /** Every method of the logic class. */
  methods: string[];
  /** The methods of the access interface (`mo_access->…`). */
  access: string[];
  /**
   * The tables the package ships itself (lower case). A body's SELECT on any other customer table is refused
   * (3.0.13, acceptance run 14.10.2026); absent on a scaffold before version 7.
   */
  tables?: string[];
  /** Customer tables the original reads → the access method that reads them (`zmm_vend_block` → `read_zmm_vend_block`). */
  customerReads?: Record<string, string>;
  /** Customer tables the original writes → the access method that writes them (`zmm_po_appr` → `write_zmm_po_appr`; acceptance run 4). */
  customerWrites?: Record<string, string>;
  /**
   * SAP tables the access layer reads or writes → the row type the logic class declares for each (`vbak` →
   * `ty_vbak_row`), null where it declares none. ABAP Cloud has no type of an SAP table: a body that types data by one
   * is refused, naming the row type (scaffold version 11, the first SAP activation, 15.10.2026).
   */
  sapTypes?: Record<string, string | null>;
  /** SAP tables the access layer reads → the access method that reads them (`vbak` → `read_vbak`). */
  sapReads?: Record<string, string>;
  /**
   * A part of a split routine (FI review C, 18.10.2026): the parent's locals, every one its shared structure holds. A
   * body that uses one bare without it being handed over, or names `cs_local`, is refused with the handed ones listed.
   */
  localComponents?: string[];
  /**
   * The parent's locals this part's lines read or write (3.0.20, scaffold version 21): the method's CHANGING parameters
   * under their own names, handed over by the frame. A body that declares one again is refused.
   */
  handedLocals?: string[];
  /**
   * The run's input (FI review D): `once` — the orchestrator calls `load_input( )` exactly once, where the original runs
   * its first demo-data routine; `never` — any other body; absent — the class has no input.
   */
  loadInput?: 'once' | 'never';
}

/**
 * The typed contract of the RAP logic class (scaffold version 6, roadmap 3.0.13 item 2): what a fill request
 * names per unit and what the body guards check. Absent on the Node track and on an older scaffold.
 */
export interface RapClassContract {
  logicClass: string;
  /** The refusal exception a body raises where the original refuses (`MESSAGE … TYPE 'E'`). */
  refusal: string;
  /** `METHODS check_stamp IMPORTING iv_stamp TYPE ty_stamp CHANGING cv_code TYPE ty_code.` by region id. */
  signatures: Record<string, string>;
  /** The declarations a unit's body reads — types, constants, attributes, callee and predicate signatures, access methods — by unit id. */
  unitTypes: Record<string, string>;
  regions: Record<string, AbapRegionNames>;
  /** Per carried guard id: its predicate, the call a body writes, and who calls it. */
  guards: Record<string, { predicate: string; call: string; calledBy: 'engine' | 'body'; written: 'engine' | 'model' }>;
  /** `custom-entity` for a program that writes no table, `managed-bo` for one that does. */
  architecture: 'custom-entity' | 'managed-bo';
}

/** A guard a fill body must call at the original's position. */
export interface RequiredGuard {
  id: string;
  /** The function the body calls: `guard_BR_004_G0066` (Node) / `when_g0066` (RAP). */
  helper: string;
  line: number;
  op: string | null;
  literals: string[];
}

export type BodyRefusalCode =
  | 'marker'
  | 'module-syntax'
  | 'declaration'
  | 'unbalanced'
  | 'unterminated'
  | 'guard-shadowed'
  | 'foreign-call'
  | 'too-long'
  | 'binary-number'
  | 'guard-missing'
  | 'guard-inlined'
  | 'authority-missing'
  | 'authority-unused'
  | 'unknown-field'
  | 'cloud-statement'
  | 'unknown-name'
  | 'sap-select'
  | 'customer-select'
  | 'customer-write'
  | 'sap-type'
  | 'part-exit'
  | 'empty-catch';

export interface BodyRefusal {
  code: BodyRefusalCode;
  message: string;
}

/** One answered region for the splice. */
export interface RegionBody {
  regionId: string;
  body: string;
}

export interface SpliceResult {
  /** False when the candidate is refused: the digest of engine-written text changed, or a marker is broken. */
  ok: boolean;
  reason: string | null;
  files: ScaffoldFile[];
  applied: string[];
  /** Regions whose body was refused — their stub stays. */
  refused: Array<{ regionId: string; reasons: BodyRefusal[] }>;
  digest: string;
}

/* ------------------------------------------------------------- scaffold */

export interface ScaffoldFile {
  path: string;
  content: string;
  /** `fill` — the file holds fill regions; everything outside them is still engine text. */
  owner: 'engine' | 'fill';
}

/** Why the engine refuses to generate a program, as the pre-flight check shows it: the code and this program's reason. */
export interface ScaffoldRefusal {
  code: 'rap-attribute-collision';
  detail: string;
}

export interface Scaffold {
  track: 'node' | 'rap';
  version: number;
  files: ScaffoldFile[];
  units: Unit[];
  regions: FillRegion[];
  /** sha256 over every engine-owned character — all files, fill regions excluded (§9.3). */
  digest: string;
  /** acceptance-adapter.json (Node only). */
  adapter: AcceptanceAdapter | null;
  notCarried: NotCarried[];
  /** What a fill may call, per region (helpers, callees, guard wrappers) — the `available` of the prompt (§8.2). */
  available: Record<string, string[]>;
  /** The guards each body region must call (placement `body`); `spliceBodies` applies them. */
  required: Record<string, RequiredGuard[]>;
  /** RAP only, since scaffold version 6: the logic class's typed contract. */
  rap?: RapClassContract;
  /**
   * Since scaffold version 22 (owner decision 22.10.2026): why this program is not generated at all, with the code the
   * pre-flight check shows (`preflight.ts`) — no lease is bought and no model call is made. RAP: two different local
   * classes declare an attribute of the same name (`rap-contract.ts`, `attributeCollisions`). Absent otherwise.
   */
  refusal?: ScaffoldRefusal;
  /** Node only, since scaffold version 15 (3.0.17): the original's authority checks per region (`authority-node.ts`). */
  authority?: Record<string, AuthorityEntry[]>;
  /** Node only, since scaffold version 15 (3.0.17): the original's reads inside its steps, per region (`lookups-node.ts`). */
  lookups?: Record<string, LookupEntry[]>;
  /**
   * Node only, since scaffold version 21 (3.0.20): per split part, the parent routine's locals its lines read or write,
   * as the frame declares them from `local` before the body (`lvCode`). A body that declares one again is refused.
   */
  partLocals?: Record<string, string[]>;
  /**
   * Since scaffold version 22 (owner decision 22.10.2026), both tracks: per split part, the name of the flag in the
   * parent routine's shared locals that says the routine has ended (RAP `cc_routine_ended`, a CHANGING parameter of
   * the part; Node `ccRoutineEnded`, a property of `local`). The parent calls the next part only while it is not set.
   */
  stopFlags?: Record<string, string>;
  /**
   * Node only: for each check whose predicate stays a fill region, the ABAP type of each
   * value it reads, in words — the fill request names them, so the model writes that type's initial value.
   */
  predicateTypes?: Record<string, string[]>;
}

/**
 * One read of the original inside a unit's lines (Node, scaffold version 15): a `SELECT SINGLE` or a `SELECT … INTO
 * TABLE` on a SAP table, answered from the request's lookup list `list` by `helper` in `srv/lib/lookups.ts`. With
 * `fn`, the frame holds `const <fn> = (): <returns> => <call>;` and the body calls `<fn>()` where the original reads;
 * without, `call` is what the body writes there, `open` naming what only the routine knows (`<lv_matnr>` in `call`)
 * or the WHERE the engine did not write (the body passes it as a predicate on the row).
 */
export interface LookupEntry {
  line: number;
  /** The SAP table, upper case. */
  table: string;
  /** The request key of its lookup list (`kna1`). */
  list: string;
  /** The statement as the original writes it, on one line. */
  read: string;
  /** `select_kna1_L156`, the function in srv/lib/lookups.ts. */
  helper: string;
  /** `lookup_L156`: the frame's function; null when not written. */
  fn: string | null;
  /** `select_kna1_L156(st, { kunnr: args.isDelivery.kunnr })`. */
  call: string;
  /** `SelectSingle<Kna1Row>` or `SelectTable<LipsRow>`. */
  returns: string;
  open?: string[];
}

/**
 * One AUTHORITY-CHECK of the original inside a unit's lines (Node, scaffold version 15). With `fn`, the frame holds
 * `const <fn> = (): number => <call>;` and the body calls `<fn>()` where the original checks; without, `call` is
 * what the body writes at `line`, `unread` naming the values only the routine knows (`<lv_ekgrp>` in `call`).
 */
export interface AuthorityEntry {
  line: number;
  object: string;
  /** The statement as the original writes it, on one line. */
  check: string;
  /** `authority_L90`: the engine-written function that runs the check and answers sy-subrc; null when not written. */
  fn: string | null;
  /** `authority_check(st, 'V_LIKP_VST', { 'VSTEL': sel.vstel, 'ACTVT': '03' }, 90)`. */
  call: string;
  unread?: string[];
  /**
   * Set where the frame runs the whole sequence: the check stands at the top level of its
   * routine, only declarations and engine-run checks before it, and the very next statement is the derived check on
   * its sy-subrc (`IF sy-subrc <> 0. MESSAGE … TYPE 'E'.` / RETURN …). The frame calls `fn` and hands its answer to
   * `helper` (guard `guard`) at the step's entry; the body writes nothing for it.
   */
  wired?: { guard: string; helper: string };
  /**
   * How the original handles the check's sy-subrc, where it can be read: `loop` — its next
   * statement is the derived check and it skips the pass or leaves the loop (CONTINUE, CHECK or EXIT inside a loop),
   * so a body's continue or break is as strong; absent — it refuses or returns, or it cannot be read, and only return
   * or throw end the body's path.
   */
  ends?: 'loop';
  /** With `ends: 'loop'`: how many LOOP, DO, WHILE or SELECT loops of its routine enclose the check. */
  loopDepth?: number;
}

/** The harness adapter (`docs/failure-patterns/README.md`, `scripts/acceptance/run.mjs`). */
export interface AcceptanceAdapter {
  package: string;
  modules: Record<string, string>;
  probes: Record<string, unknown>;
}

/* ---------------------------------------------------------------- trace */

/**
 * Who wrote a unit's body. `empty`: the model answered with a body that holds no statement (only a comment, or
 * nothing) — not counted or marked as model-written, and not a stub (`emptyBodyComment`, engine-led.ts).
 */
export type FilledBy = 'engine' | 'model' | 'model-repair-1' | 'model-repair-2' | 'model-repair-3' | 'empty' | 'not-filled';

export interface TraceUnit {
  unitId: string;
  fn: string;
  file: string;
  title: string;
  kind: UnitKind;
  abap: AbapRange[];
  rules: Array<{ id: string; decision: RuleDecision; proposal?: string }>;
  guards: string[];
  filledBy: FilledBy;
  /** Check results per unit, set by Track C's verify (§13); null until then. */
  checks: { lint: number | null; cases: number | null; probes: number | null };
  /** Why the body is a stub, or which check still fails on it (step E, §16.1); absent when neither. */
  note?: string | null;
}

export interface Trace {
  format: 'clean-core.traceability/1';
  program: string | null;
  sourceSha256: string;
  contextDigest: string | null;
  scaffoldVersion: number;
  planDigest: string;
  scaffoldDigest: string;
  /** The run the package was built from (§12.3), when known. */
  runId: string | null;
  /** Every engine-written function too, so every function maps to ABAP lines or says it has none. */
  functions: Array<{ name: string; file: string; owner: 'engine' | 'fill'; unitId: string | null; abap: Array<{ lineStart: number; lineEnd: number }>; rules: string[] }>;
  units: TraceUnit[];
  notCarried: NotCarried[];
  openRules: string[];
  droppedRules: string[];
  /** 3.0.13 (6, A4): the golden master — the original's demo cases carried as test data (ABAP Unit `ltc_golden_master`, or Node's test/fixtures/original-demo.json), and whether their rows reach the logic. Absent when none was written. */
  goldenMaster?: { cases: number; rowsPassed: boolean; carrier?: 'abap-unit' | 'node-test'; notCarried?: number; compared?: number };
  /** 3.0.15 (1): the SAP function modules the access layer replaces with an engine-written ABAP Cloud counterpart (`released-counterparts.ts`). Absent when none. */
  engineCounterparts?: string[];
  /** 3.0.17: the original's authority checks `srv/lib/authority.ts` leaves open, failing closed (`authority-node.ts`). Absent when none. */
  openAuthority?: string[];
  /** 3.0.17 (scaffold 16): each input list a SELECT fills and where its rows reach the table (`readPlacementsOf`, input-lists.ts). Absent when none. */
  inputReads?: string[];
  /** 3.0.17: the lookup lists and the SAP table each comes from (`kna1 ← KNA1 (L156)`, `lookups-node.ts`). Absent when none. */
  lookupLists?: string[];
  /** 3.0.17: the checks whose IS INITIAL reads a type the engine has not read (`G-0199 (L196, lv_profl)`, `initial-node.ts`). Absent when none. */
  initialAssumptions?: string[];
  /** 3.0.18 (scaffold 18): each display of the original (ALV) and whether the frame makes it the run's rows (`display-node.ts`). Absent when none. */
  displays?: string[];
  /** 3.0.18 (scaffold 18): the CAP package's authorization — the scopes of xs-security.json and its role template (`cap-shell.ts`). Absent on the RAP route. */
  capAuthorization?: { scopes: string[]; roleTemplate: string | null; codeChecks?: string[] };
  /** 3.0.18 (scaffold 18): the RAP business object's implementation type and the reason the engine read (`rap-save.ts`). Absent on the Node route and for a custom entity. */
  rapSave?: string;
  /** 3.0.18 (QM-03, FI-F09): the logic's input tables no caller in the package hands in (`rapNoInputIn`). Absent when none. */
  noInput?: string[];
  /**
   * Since scaffold version 22 (owner decision 22.10.2026): the custom entity's fields whose type the engine did not
   * resolve from the original, each carried as text with its declaration and line (`rapUnresolvedTypesIn`). Absent when none.
   */
  unresolvedTypes?: string[];
  /** How the generation went (step E): written, repaired, not written with the reason, the checks. Absent on the scaffold alone. */
  generation?: {
    /** See `GenerationStatus`. */
    status: GenerationStatus;
    /** Node route (3.0.13): what of the type check, engine cases and probes did not run — why the status is `not-verified`. */
    unverified?: string[];
    units: number;
    written: number;
    repaired: number;
    notWritten: Array<{ unitId: string; reason: string }>;
    /** Units whose model body holds no statement, with the model's comment; absent when none. */
    empty?: Array<{ unitId: string; comment: string }>;
    /** `passed`, `notRun`, `scope` and the reasons since the honest count (step E); absent in an older trace. */
    checks: Array<{ kind: string; total: number; failed: number; passed?: number; notRun?: number; scope?: 'engine-code' | 'fills'; notRunReason?: string | null; baseThrew?: string | null }>;
    notRun: Array<{ kind: string; reason: string }>;
    scaffoldFindings: string[];
    callsUsed: number;
    rounds: number;
  };
}

/**
 * The status of an engine-led generation. `complete`: every function written and nothing below holds;
 * `partial`: a function left as a stub; `not-activatable` (3.0.13, ABAP route): abaplint's parser or syntax
 * errors were left; `not-runnable` (3.0.13, Node route): the TypeScript compiler, with the package's own
 * tsconfig.json, finds type errors; `not-verified` (3.0.13, Node route): every function written and compiling,
 * but the type check, the engine cases or the probes did not run (or ran in part) — never evidence.
 */
export type GenerationStatus = 'complete' | 'partial' | 'not-activatable' | 'not-runnable' | 'not-verified';

/** What Track C reports per region after the fills, for `traceOf`. */
export interface FillOutcome {
  regionId: string;
  state: 'model' | 'model-repair-1' | 'model-repair-2' | 'model-repair-3' | 'refused' | 'unusable' | 'not-sent';
}

/* --------------------------------------------------------- fill contract */

/**
 * The fill request and answer (§8.2). Track C builds and validates them
 * (`lib/transformation/fill-prompt.ts`); the shapes live here so the plan,
 * the splice and the prompt cannot drift.
 */
export interface FillRequestUnit {
  unitId: string;
  function: { name: string; file: string; signature: string; returns: string };
  /** `text` is the slice with original line numbers ("0500 FORM validate_policy."); declarations and call sites as `sliceFor` cuts them. */
  abap: { ranges: AbapRange[]; text: string; declarations?: string; callSites?: AbapSlice['callSites'] };
  /** DROP rules are never listed (§6.4). */
  rules: Array<{ id: string; decision: Exclude<RuleDecision, 'drop'>; text: string; proposal?: string }>;
  /**
   * The unit's guards. `placement`: `entry` — the stub calls it before the marker; `body` — the body must call it at
   * the original's line, handing in `values` (derived checks; `bodyGuards` refuses a body without the call or with
   * the condition inline); `selection` — run before any step. `regionId` is the predicate the unit writes.
   */
  guards: Array<{
    id: string;
    rule: string | null;
    helper: string;
    condition: string;
    effect: string;
    line?: number;
    regionId?: string | null;
    placement?: PlanGuard['placement'];
    basis?: PlanGuard['basis'];
    values?: string[];
    /** Node: the ABAP type of each value, where the predicate is the model's (`Scaffold.predicateTypes`). */
    declared?: string[];
  }>;
  facts: { decimals: Array<{ name: string; digits: number; decimals: number; type: string }> };
  available: { helpers: string[]; callees: string[] };
  /**
   * The declarations of the types the signature and the callees' signatures name, with the types they name one
   * level down — as the scaffold writes them (`type-shapes.ts`), so a body reads fields that exist (Node only).
   */
  types?: string;
  /**
   * Node, since scaffold version 15: the original's AUTHORITY-CHECKs in this unit's lines — the function `fn` the
   * engine wrote (the body calls `fn()` where the original checks; it answers sy-subrc), or, without one, the
   * `call` the body writes there.
   */
  authority?: Array<Pick<AuthorityEntry, 'line' | 'fn' | 'call' | 'wired'>>;
  /**
   * Node, since scaffold version 15: the original's reads inside this unit's lines (`SELECT SINGLE`, `SELECT … INTO
   * TABLE`) — the function `fn` the engine wrote (the body calls `fn()` where the original reads), or, without one,
   * the `call` the body writes there with its `open` values; `returns` is what it answers.
   */
  lookups?: Array<Pick<LookupEntry, 'line' | 'table' | 'list' | 'fn' | 'call' | 'returns' | 'open'>>;
}

/** A repair round's addition to a unit (§13.2 step 3). */
export interface FillRepair {
  unitId: string;
  round: 1 | 2 | 3;
  /** ≤ 2,000 characters. */
  failure: string;
  previousBody: string | null;
  /**
   * The previous bodies of the unit's check predicates the failure names (`predicate G-0685`), by check id (3.0.14
   * item 1): an error in a predicate is repaired in the predicate, which the repair round did not show.
   */
  previousGuards?: Record<string, string>;
}

export interface FillRequest {
  schema: 'cc.fill.v1';
  track: 'node' | 'rap';
  program: string | null;
  context: string;
  rules: string;
  units: FillRequestUnit[];
  repair: FillRepair[] | null;
}

export interface FillAnswerUnit {
  unitId: string;
  /** Statements only — the body of the unit's function (region `unitId`). */
  body: string;
  /** Predicate bodies by guard id (`G-0506` → region `U02.G0506`): statements returning whether the original's condition holds. */
  guards?: Record<string, string>;
  needs: string[];
  refused: { reason: string } | null;
}

export interface FillAnswer {
  units: FillAnswerUnit[];
}

/* -------------------------------------------------------------- events */

/** A context slot key (Track A, `CONTEXT_SLOTS`); a string until that module lands. */
export type ContextSlotKey = string;

/** §15.5 — Track C emits, Track D renders. */
export type GenerationEvent =
  | { t: 'slot'; slot: ContextSlotKey; state: 'loading' | 'loaded' | 'missing' | 'stale'; at: number }
  | { t: 'scaffold'; units: number; guards: number; decimals: number; inputs: number; cases: number; ms: number }
  | {
      t: 'fill';
      unitId: string;
      /** `waiting-slot`: the server said `lease-busy` and the call waits for a free slot (13.10.2026). */
      state: 'writing' | 'waiting-slot' | 'written' | 'refused' | 'unusable';
      at: number;
      /** Why, in words, on `refused` / `unusable` — the reason the unit carries. */
      reason?: string;
      /** The code of the failure (`lib/transformation/error-codes.ts`) and the HTTP status, when there was one. */
      code?: string;
      status?: number;
    }
  /** One model call begins or ends — what the remaining-time estimate is read from. `admitted`: the server counted it. */
  | { t: 'call'; callId: number; state: 'start' | 'end'; at: number; admitted?: boolean }
  | {
      t: 'check';
      /** `abap` (3.0.13): abaplint's parser and syntax check of an ABAP candidate. */
      kind: 'guards' | 'lint' | 'cases' | 'probes' | 'formats' | 'abap' | 'types';
      total: number;
      failed: number;
      /** Split of `total` (step E): passed, failed, not run — absent on the guards and the lints. */
      passed?: number;
      notRun?: number;
      /** Who decides the outcome: engine-written code, or the written functions (orchestrator `CheckScope`). */
      scope?: 'engine-code' | 'fills';
      notRunReason?: string | null;
      baseThrew?: string | null;
      ms: number;
    }
  | { t: 'repair'; round: 1 | 2 | 3; unitIds: string[]; state: 'start' | 'done'; fixed?: number }
  | { t: 'fallback'; reason: string }
  | { t: 'stored' }
  | { t: 'failed'; message: string };
