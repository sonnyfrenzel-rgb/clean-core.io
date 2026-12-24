# Changelog

All notable changes to the Clean-Core.io platform are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [v3.7.2] — 2026-12-24

Analyze's opening screen builds its arc and says what is happening: one progress rail, the moment's detail, no Skip and no time on the screen.

### Changed — the opening before Analyze (owner request 24.12.2026, ADR-149)

- One progress rail runs through the engine's four phases — read the code, rebuild the process, find the rules, sign the run — and, where the page still has work, *Put the page together*. Each segment fills as its work goes; the step is named above it and *Step n of N* stands in the head row.
- Beneath the rail, what is happening this moment, from the signed run only: the line being read with its code and *n of N lines read*, the step just placed on the map with its line, the rule just found with its line, the signature, or the piece of the page in work with its AI mark and *n of N ready*.
- No Skip and no Esc: the opening ends by itself the moment the page behind is complete, within the one bound of ADR-147. *Open the analysis* appears once the page is complete. The title takes focus on arrival.
- No time on the screen: *at most 2½ minutes from now* is gone; *Putting your analysis page together* counts the pieces instead, the running one highlighted. While the engine is done and the page is not, the title says *Almost there* instead of *ready*.
- The engine line reads *fixed rules — the same result on every run*; the phone shows the moment's code line once (the ticker under the map is gone).
- DESIGN.md 1.8.22 (§1.7, §5.4) records the opening as the one exception to "Skip always visible".

## [v3.7.1] — 2026-12-23

Gemini Helium on the platform key for analyze, the business statements, design and testing; documentation and transformation unchanged.

### Changed — analyze, statements, design and testing on `gemini-helium` (owner decision 23.12.2026)

- On the platform key, analyze (MEDIUM), the business statements (MINIMAL, plain wording LOW by its shape rule), design (MEDIUM) and testing (HIGH) now run on `gemini-helium`, in dev and production alike (`GEMINI_STAGE_MODELS` in `deploy.yml`, levels in `lib/model-thinking.ts`). Documentation stays on `gemini-4-hydrogen` MEDIUM and transformation on the product model by the same decision; naming keeps its own model. Measured on learn cases only (`docs/design/model-combination.md` §6, §7): design 15 : 2 over Hydrogen, statements level at a third of the cost, analyze 10 : 5 (not significant), testing 13 : 1 over the product model at 4.3× the cost per call today (2.2× from 2027). Helium stays evaluation-only: a client naming it is refused. Own keys unchanged.
- `gemini-helium` is registered (`lib/gemini-register.ts`; liveness probe 23.12.2026 in `tests/gemini-register-liveness.json`).
- Through the real `/api/gemini` handler (`tests/helium-route-refusal.spec.ts`, emulators, Google intercepted): a client naming `gemini-helium` gets 400 before any call to Google; a request for the product default on the testing stage is sent to `gemini-helium` and answered as such. The register-level check stays in `tests/gemini-model-pin.spec.ts` (QA 886b3839edd8, d85fde3b68f9).

## [v3.7.0] — 2026-12-23

Own Claude keys (BYOK) on Claude Sonnet 5.6 under the Additional Agreement ZV-BYOK-1.1 (legal statements 27c, 27d); every public text consistent with it; the Anthropic key test no longer hangs the save; es-toolkit and parse5 patched.

### Added — the AI can be switched off entirely, said where people look (owner request 23.12.2026)

- Landing FAQ "Can I switch the AI off completely?": the seven AI steps and "All automatic AI steps" off in Settings means no code goes to any model provider, the assistant included; what the engine keeps doing and what then says "Not generated". The whitepaper has a new section "Can it run without any AI at all?" (`ENGINE_ONLY` in `lib/whitepaper.ts`) with the switches, what keeps working, what is not generated, and that the storage and the five free runs are unchanged. Both PDFs regenerated.
- The landing FAQ on what leaves names it: with a Claude key, Anthropic, processing in the United States.

### Changed — own Claude keys run on Claude Sonnet 5.6, with ZV-BYOK-1.1 (owner decision 23.12.2026)

- `CLAUDE_SONNET_5_6_LIVE` is on: an own Claude key runs `claude-sonnet-5-6`, and only the Additional Agreement ZV-BYOK-1.1 can be accepted (its identifier, language and SHA-256 digest are recorded; 1.0 stays published, no longer acceptable). Lawyer's statement 27c (F4, F5): 1.1 takes effect today without notice period because nobody on production accepted 1.0; clause 4 in her wording (another generally available Claude model only without change of recipient, region, kind of data and price per token; otherwise two weeks' notice).
- A.3 of 1.1 no longer names an identifier for the version a further provider would need (in 1.0 it named 1.1, the identifier this version now carries) — legal statement 27d, F7, in its wording, the English idiom fixed as 27d (4) offers. Digests re-archived.
- Verified with real calls (owner's key, 23.12.2026): the exact request body against `claude-sonnet-5-5` and `claude-sonnet-5-6` — small schema, the Transformation schema and the schema-less JSON path, effort medium and high — every answer 200, `inference_geo` `us`, valid JSON.

### Built — Claude Sonnet 5.6 for own Claude keys, behind one switch (owner instruction 23.12.2026; set the same day, see above)

- One constant, `CLAUDE_SONNET_5_6_LIVE` in `lib/claude-model-switch.ts` (set on 23.12.2026, see the entry above), moves the model of an own Claude key
  (`claude-sonnet-5-5` → `claude-sonnet-5-6`, *Claude Sonnet 5.6*) and the version of the Additional Agreement on Own
  Model Keys in force (ZV-BYOK-1.0 → ZV-BYOK-1.1) together: the model receipt, the key card (C3), the acceptance
  sentence, the version a save accepts and the wording at /terms/byok-addendum all read it. It was set the same day,
  after legal statement 27c.
- ZV-BYOK-1.1 (German and English) is archived with its digests at `docs/byok-addendum/` and published at its version
  address; ZV-BYOK-1.0 stays published and unchanged. As legal statement 27c (23.12.2026) requires, 1.1 differs from
  1.0 only in the identifier, the effective date (23 December 2026, no notice period: no account accepted 1.0 on
  production) and clause 4 in the statement's wording: it names claude-sonnet-5-6 and allows a move to another
  generally available Claude model only when recipient, data region, kind of data and price per token stay; any other
  move is announced two weeks ahead in Settings and by e-mail. With the switch set, only 1.1 can be accepted.
  `scripts/legal/archive-terms.ts --addendum <id>` writes one version's files from its own source. The checks before
  the switch goes to `main` (T03, T08, one real call in the data region "us") are in `docs/OPERATIONS.md`.
- The proxy no longer calls Claude on a key whose recorded acceptance names another version than the one in force
  (`byok-addendum-outdated`, clause 12: a change applies only once accepted); nothing falls back to the platform key,
  and storing the key again accepts the version in force.
- A Claude call for a stage without a thinking level now asks for `high` effort itself (`CLAUDE_DEFAULT_EFFORT`):
  Sonnet 5.5's default, so nothing changes today, and on Sonnet 5.6 (default `medium`) the stages keep the effort they
  were used with. The stop reason `schema_enforcement_failed` of Sonnet 5.6 is mapped by name and refused as an
  unfinished answer; no schema we send carries a keyword 5.6 refuses (`tests/claude-sonnet-5-6.spec.ts`).

### Changed — own Claude keys are switched on (way A, 23.12.2026)

- Own Anthropic keys can be stored since 23 December 2026: `ANTHROPIC_OWN_KEY_OFFERED` in `lib/model-providers.ts` is `true` (owner decision 23.12.2026, way A). Settings offers Anthropic Claude beside Google Gemini, the save and key-test routes accept an Anthropic key (still only with the Additional Agreement on Own Model Keys accepted), and the proxy sends a call on an own Claude key to Anthropic, never to the platform key. The model stays Claude Sonnet 5.5 (`claude-sonnet-5-5`). The amended Terms are in effect since 23.12.2026 and the acceptance tests T01, T03 and T08 are confirmed.
- Terms v2.3.0 (5.2) and the privacy policy 1.7 (section 2) stay as archived. Their status sentence ("We will enable own Anthropic keys once the functions they require have passed acceptance; …") is conditional, its condition is met, and it is replaced in their next regular versions. The lawyer is asked to confirm this in Vorlage 27; production only after her answer and the owner's go.
- The Trust page, which is not an archived text, says the current state at once: "Your own Anthropic key. Since 23 December 2026 you can store your own Anthropic key; the settings show which providers are currently offered." (`lib/legal/texts/trust.en.ts`). The register entry `anthropicGoLive` (`lib/legal/open-values.ts`) records way A.
- Lawyer's statement 27c (23.12.2026) confirms way A (F1) and gives the Trust page wording used above (F2). AGB 5.2 and DSE 2 get the undated sentence "You can store your own Anthropic key; the settings show which providers are currently offered." — the privacy policy with its version due by 31.12.2026, the Terms with their next announced version, not as a change of its own. Privacy policy 1.7 checked: no other future-tense wording about Anthropic.
- Specs pin the switched-on state: `tests/byok-claude.spec.ts`, `tests/byok-3021.spec.ts`, `tests/ask-knowledge-35.spec.ts`, `tests/legal-fassung11-decisions-3021.spec.ts` (status sentence kept in DSE 2 and Terms 5.2, gone from the Trust page); `tests/byok-claude-routes.spec.ts` runs the switched-on proxy paths unconditionally (they were skipped while the switch was off).

### Changed — every public and product text says what is true with the switch on (23.12.2026)

- No text announces the own Claude key as future any more. Landing (JSON-LD feature list, "Own key (BYOK)", the price card) and the demo showcase read the new `OWN_KEY_PROVIDERS_PHRASE` ("Google Gemini or Claude (Anthropic)", `lib/model-providers.ts`), derived from `ANTHROPIC_OWN_KEY_OFFERED` like the sentence in `lib/model-provider-sentence.ts`; no Claude model version is named. The showcase's account note adds that a model step on a Claude key is processed in the United States.
- Texts that named only a Gemini key for the user say "your own model key": the stage pages (Design, Testing, Transformation), the cost lines (Documentation, Transformation, statement proposals), the own-code payment lines, the error texts of the generation, the MFA notice, the quota line, the welcome and tenant mails, the board deck, `/licenses`, the upload consent help (no more "EU-compliant servers"), the whitepaper's trust lead, the assistant's knowledge (Claude key: Additional Agreement, processing in the United States at 1.1× the price, billed by Anthropic) and the README. The landing lead says "Your code is stored in the EU" instead of "stays in the EU".
- The PDF stamps of the whitepaper and the guide now include `lib/model-provider-sentence.ts` and `lib/model-providers.ts`: the switch changed the embedded sentence without changing any stamped source, so both PDFs said "from 23 December 2026" while their check said current. Both PDFs regenerated.

## [v3.6.1] — 2026-12-16

The head of every tool stays in view: the views, the tools and the sections no longer scroll away (owner request and
acceptance on dev, 16.12.2026).

### Changed — the head of a tool stays in view

- Scrolling down a tool no longer takes the views, the tools and the sections out of view (owner request and decisions 16.12.2026, ADR-148). The head row — the way back with the program's name, the Business | IT | Management switch or *One page for all three views*, *Invite to view* — and the tool row stay pinned under the shell bar on every tool, the title block scrolls away under them, and "On this page" sticks right under them; a section clicked there lands below the bar, and the bar marks the section being read below the pinned rows.
- On a phone (below 640 px) only the tool row stays pinned with "On this page", about a fifth of the window rather than a third; on Analyze and Design it starts with the view's name (*Business*, *IT*, *Management*), at no extra height, and only on a phone.
- The tool row on a phone starts on a whole tool or on the *Re-design ›* group with its dashed border, not in the middle of a word beside "2 of 7", and fades only at the end where more tools wait.
- The pinned rows and "On this page" stand one step under the shell bar on the layer scale, so the shell's menus (*Ask this case*, the account) open over them.
- On a phone the current tool stands clear of the fade at the end of the tool row, where more tools wait; under the fade it read as disabled.
- On Analyze, Business the note *Best after the business walk-through* stands under the tool row instead of at its end.
- The slim one-line head of 3.5.4 (M1) is retired: the pinned way back and view switch carry what it said. One mechanism in `components/StageHeader.tsx` (the header is `display: contents`; the pinned height is `--cc-stage-pin` on the root). Held by `tests/stage-head-pinned.spec.ts`; `tests/sticky-head-capture.spec.ts` photographs it on request.

## [v3.6.0] — 2026-12-14

Engine 4 draws the process map. Engine 4 is the new reading of ABAP the engine has been built on since November: one
pass over the source (tokens, statements, blocks, the upload's objects, a symbol table with ABAP's lookup rule, a call
graph with dispatch, effects and the dialog flow) from which the process map is drawn. From this release a run's map
comes from that reading. On the screen the map looks largely like today's — on purpose: the owner made today's map
the reference for readability, and engine 4 draws what today draws on the same statements. The gain lies underneath:
more of the flows the process benchmark expects are found, and calls are read more sturdily (a method on an object
created in the statement, a function module the source also calls, a `CLEANUP` that passes its exception on, the
native SQL call in an assignment). Runs of older engines keep the map they signed, byte for byte.

### Changed — Analyze opens complete

- After the opening, Analyze opens only once the page is complete: the start's narrative written and its run signed, the BPMN map laid out, the business names on the map and the plain wording of "What this program does" in. The opening does not stand still while it waits — *Preparing your analysis page* lists each piece of work with its state and why it is done, AI work marked as such — and opens the moment the page is ready, at most 150 s after it began; Skip still opens at once (ADR-147).

### Fixed — weekly syncs

- The weekly SAP syncs failed with HTTP 403 from api.github.com: their calls went without a token and share the runners' IP limit of 60 an hour. The sync step now carries the job's read-only token (`contents: read`, after the install step, never in the push job's place) and the catalog sync sends it to api.github.com only; the guard of SEC-2026-684 names both tokens and where each may stand.

### Changed — wording

- The custom code analysis page no longer promises that the tool decouples the system, isolates modifications, decides the route or prevents upgrade blockages: it identifies dependencies deterministically and recommends a route, and teams find potential upgrade blockers with it (UX-189, UX review of 46bb6f6).
- The first-run guide leads every step with the action and its result. Steps 3 and 6 keep the signed run, the example's size, the honest gaps and what each later tool does as short labelled hints under the step instead of one long paragraph; nothing was dropped (UX-190).

### Changed — Analyze, Business view

- "What this program does" opens with what the program is for, before what it touches (owner, 14.12.2026: the reader must understand at once what the program is about). The lead is built from the map's own step names and the object words the summary already says, each sentence on the lines of the steps it names, no model call (`lib/what-it-does-lead.ts`). Three rules, the first that holds speaks: a decision after at least two business checks, with whom the deciding step asks and what an approval leads to; one business check that calculates, requests or rates; or the run's own top steps that calculate, collect, decide or export. The summary's sentence on what the program creates or changes, or else what comes out, follows within the same 40 words. Emergency purchase approval (and the demo): "Creates purchase orders and starts workflows in SAP. The result is a list on screen." → "Decides the approval of a purchase requisition after checking it, the vendor and the price. It asks the department head or the manager for approval; if approved, it creates a purchase order." Freight check: "Records entries in a custom table in SAP." → "Checks the deliveries: it calculates the expected charge, requests the carrier quote and rates the deviation." Stock valuation, invoice export, delivery priority and the order audit lead with what they calculate, export, total or decide; the sales order creator keeps its text. Checks of the run itself (authority, inputs, a file) never count. The home card's stored "In short" uses the same sentences for new runs (spec `tests/what-it-does-361.spec.ts`). QA review of 3.6.0: a check's steps are joined with "and" only where they stand on one path — a step on another arm of the same decision is left out (5a3d2d61765a; the freight check's three steps stand on one path and keep their sentence); a decision with too few checks before it no longer silences a later one that has them (819327aebf11).

### Changed — engine 3.6.0 (`ENGINE_READS_360_FROM`; runs of earlier engines keep what they signed)

- The process map of a run of engine 3.6.0 is engine 4's reading put into today's map (`lib/abap/engine4-process.ts`):
  the Business view, the BPMN files, the rules, the business statements, the documentation and the tests read it
  without a change of their own.
- Engine 4 is held to eight of today's map contracts, each measured on its own: B1/B5 only real beginnings, in the
  order the program runs; B2 the technical return-code check folds into its step; B3 a `CATCH` hangs on the step it
  guards; B4 a failed `CHECK` is a conditional flow; B6 today's lanes; B7 today's shape (levels, steps, arms and ends
  as today draws them on the same statements); B8 a decision whose arms only set fields stays where today draws it.
- Measured on the learn halves of the process benchmark (waves 1–3) against engine 3.5.9: steps found equal or more on
  every wave (W1 1,423 = 1,423, W2 1,325 > 1,322, W3 1,600 = 1,600), arrows found more on every wave (877 > 866,
  864 > 845, 969 > 961), whole maps equal (2, 4, 1); no source reads worse than today on any readability measure. The
  reference corpus: one case more in agreement (CC-037), two cases lose one node each (CC-017, CC-018: a routine
  whose only step is a call on a method outside the source is folded, as decided on 25.11.2026).
- A macro's effect is drawn at its call site (rule 2) and a call on a receiver of unknown type in an excerpt of bare
  methods reaches the method of that name (2.14), both as today's engine draws them (QA review of ab3fed0e2,
  c4a661f24614, f3e73d724213). Not yet in engine 4 (today's engine keeps it, a test marks it open): an AMDP body as
  one read step.

### Fixed — engine 4 (QA review of ab3fed0e2)

- An interface-qualified call (`lo->lif~m( )`, `me->lif~m( )`, `lif~m( )`) is a call of the implementation in engine
  4's call graph; it was skipped (8c77d9bf380e). The value reading's call sites, on the signed class-gap path since
  engine 3.4.0, are unchanged.
- Two open dynamic table names on one statement (a macro's body at its call site) both reach the callers' effects;
  the second was dropped (845647dbca55).
- L6's update mode reads `SET UPDATE TASK LOCAL` only where a run reaches it, not in a FORM nobody calls
  (10447e0e7566; the product map keeps today's LUW reading).
- The process benchmark scores an expected arrow only against arrows of its own file: per-file maps repeat their node
  ids, and an arrow of another file counted as a hit (2d5c8cf67e32). The figures above are rescored: today's arrows
  2,685 → 2,672, engine 4's 2,722 → 2,710; the engine changes of this round move no learn-half figure.
- `scripts/engine4/l6-holdout.ts --holdout` refuses to run once `holdout-log.md` records the L6 run, and without
  `--owner-approved` (b8042fe13437). The facet shadow counts a key as often as each side carries it (34a84634b77a).
- The corpus probe S1 no longer skips on the outcome it measures: on engine 4 it asserts that the falsification still
  reaches the maps, in exactly CC-030 and CC-048 (428473c313f1).

### Internal

- The reference corpus ratchet keeps one baseline per engine (`tests/korpus/baseline-engine4.json` from 3.6.0).
- `tests/engine4-consumer-sweep.spec.ts` runs every consumer of the map on every starter example and the demo for
  engine 3.5.9 and 3.6.0.
- `scripts/engine4/l6-bench.ts --product` prints the product map per wave and the full contract set without each
  contract; `docs/design/engine4-go-live.md` records the numbers.

### Changed — one approval per release

- A main deploy waits for one approval: the job `approve-production` alone stands in the `production` environment
  (the owner as reviewer); the runner and the app deploy wait for it and run in `production-deploy`, which admits
  `main` only. v3.5.8 had asked twice, once per deploy job.

## [v3.5.9] — 2026-12-14

False certainty out of the chain. An external review of 13.12.2026 was checked claim by claim against the code; what
held is fixed here. Where the engine is unsure, the page now says so instead of reading the doubt away: a possible
write stays possible, a gap that can hide a database or API access caps the verdict, wrapper advice follows the
edition, SAP's verdict and our curated mapping stay apart, and the exported BPMN is exact under BPMN 2.0 semantics.
Privacy policy 1.7 names the start mode's four storage entries in the lawyer's wording (statement 26c).

### Changed — engine 3.5.9 (`ENGINE_READS_359_FROM`; runs of earlier engines keep what they signed)

- A write through a dynamic table name the source does not settle no longer turns a certain read into "Read/Write".
  The data coupling counts certain accesses only, lists the possible ones (`possibleWriteOf`, `possibleReadOf`) and
  keeps the risk at least Medium while a write is possible.
- A coverage gap that can hide a database or API access (an unread include, a macro, a dynamic call or table name, an
  unlisted function module, file I/O, generated code) caps both tracks at "Partially Compatible" and is named.
  Classic list output alone caps nothing; the ABAP Cloud track names it as not assessed.
- Wrapper advice follows the edition: a Public Edition target is offered no "classic ABAP behind a wrapper" in the
  route rationale or in the classic-API, unreleased-API and unreleased-class recommendations.
- The exported BPMN is exact under BPMN 2.0 semantics: a bypass around a folded run switch excludes the other ways
  out of the same step, and a collapsed run of checks names every leaving condition with the way on as the default.

### Changed — trust and wording

- SAP's "no released path" verdict stays SAP's: a curated mapping (KONV, COBK) no longer removes it, and the Public
  Cloud Fit no longer attributes our mapping to SAP's repository.
- The evidence-only Analyze page names what the run's signature covers and says the Level A–D grades are not signed.
  A failed classification lookup says it failed instead of "SAP has not classified them".
- The audit pack's decision record names the engine that made the run, not the exporting one.
- The analysis report quotes every engine recommendation and the route's reasons calmly and by today's edition
  names, older runs included; display only, the signed evidence is unchanged.

### Fixed

- BPMN export: a run of collapsed checks writes its whole condition as `conditionExpression`; the map keeps the short
  label. A connection the router cannot place is drawn as a plain elbow and counted (`unroutedConnections`) instead
  of silently missing.
- Delivery reads "Ready" only over a complete transformation; a partial, not-activatable or not-runnable package
  keeps it at "Review only". A new test suite must name the generated package it was written for.
- The analysis report's executive summary fits one A4 sheet again.

### Fixed — QA full review of v3.5.8

- Blocking a project's content (content hold) can no longer lose a write that lands during the move: each document is
  deleted only in the version that was copied, and the project is re-read until nothing is left. Deleting held
  content and extending its retention each check and claim the hold in one transaction.
- The program decision and its findings are read per project and active run, so a new run is never shown with the
  previous run's decision.
- From engine 3.5.9 a declared deviation to the on-stack route no longer says no construct needs a decoupled runtime:
  the side-by-side alternative is set aside by the deviation and names the route's drivers with their lines.
- The BPMN layout has one routing budget per drawing: a large, branch-heavy program is drawn in seconds instead of
  minutes; connections beyond the budget are drawn as plain elbows and counted.
- Case answers handle model replies more strictly.
- The ABAP Cloud track names classic list output in every branch; a path switch whose AND binds inside parentheses is
  read operand by operand; storage-key dates must be real calendar days.

### Changed — privacy and release rule (lawyer's statement 26c)

- Privacy policy 1.7: section 7 names `cc.analyze.opened.…` and `cc.analyze.guide.done` in local storage and
  `cc.analyze.guide.on` and `cc.analyze.guide.after` in session storage, in the lawyer's wording, with her change
  notice. Earlier versions stay at /datenschutz/versions/1.1–1.6; the sign-up box and consent record name 1.7.
- Release rule: `tests/storage-keys-register.spec.ts` fails on a storage key section 7 does not name, unless the
  register records an owner-approved exception (approved, submitted to the lawyer, deadline); it fails from the day
  after the deadline.
- The Usage Risk Matrix's level lookup is tested to grade by the run's engine.

## [v3.5.8] — 2026-12-13

Level A–D the way SAP counts it, a first look that explains itself, and a report people want to read. Three
releases in one (3.5.6, 3.5.7, 3.5.8): one next step, the same everywhere; an opening screen and a guide through the
three views when a project is first opened; the Analysis report with a live A4 preview; the decided target wins over
the engine's route; SAP's clean core skills, the partner classifications and the pinned 2025 FPS02 list taken in; and
from engine 3.5.8 the levels follow SAP's own notes. Under the hood: exact dependency pins, Node 22 everywhere, a red
scheduled run reaches the admin the same day, and main deploys wait for the owner's approval.

### Changed — Level A–D the way SAP counts it (engine 3.5.8, owner decision 13.12.2026)

- From engine 3.5.8 the levels follow SAP's clean core skills: a deprecated released object keeps its classification
  (with a new information finding "deprecated, successor X" that costs no points); a notToBeReleased object is B where
  SAP's classification file lists it as classic API and C on its own; D stays for objects without an API; code in
  classic ABAP is at most level B, and the map's level overlay says so. Runs of earlier engines keep their levels and
  findings, byte for byte.
- Classes like CL_BCS become classic-API findings naming SAP's successor; the BAdI, batch-input and exit findings cite
  Note 3578329 (a kernel-based BAdI is level A; batch input B or C; user exits and VOFM routines B or D).
- The engine reads the partner classification files: a call to a partner's noAPI or classic-API function module and a
  reference to a partner's noAPI class or interface become findings worded as the partner's statement, with file and
  commit — never as SAP's. A partner's classic-API class or interface is graded B in the levels, not a finding.
- Level A–D stays orientation and never enters the signed audit pack. The levels Analyze, the report, Public Cloud
  fit and the platform comparison show follow the engine of the project's run, as the process map's do.

### Fixed — found through SAP's and the community's own GitHub material

- Generated RAP classes name the length of one-character types in TYPES statements (`TYPE c LENGTH 1`), which ABAP
  requires in classes (scaffold version 25).
- The generated CAP package connects API_BUSINESS_PARTNER as OData V2, as SAP's CAP sample does; it was declared V4
  next to a V2 path.
- Inclusive, event-based and complex gateways in an imported BPMN file (e.g. from SAP Signavio) stay in the revision
  comparison and the counts; tested against SAP Signavio's own BPMN MIWG exports.
- The IT view names the open-source project behind objects in namespaces SAP registered for open source (/ABAPGIT/,
  /APMG/, /Z2UI5/ and 14 more) instead of "namespace not determined".
- The tool row no longer shows "Next: Economics" for a moment before the decision is read.
- Under reduced motion the opening's "Open the analysis" takes the focus once it stands.

### Changed — tests and CI

- The CI shard plan is re-measured from a green main run; an unmeasured spec counts at the median of its class.
  Dead waits removed (`networkidle` on signed-in pages, the fixed 4 s pause after every sign-in, fixed waits in the
  third-party capture). A red e2e shard uploads its traces for 7 days. A rendered run-guard spec covers every tool
  after Analyze. The seven `playwright.port*.config.ts` are gone.

### Changed — One next step, the same everywhere (3.5.6, UX audit of the next-step bar, owner 03.12.2026)

- One rule table (`lib/next-step-rule.ts`) decides the next step for every project state, and the bar, the tool row,
  the Decide result, Analyze in the Management view, Transformation, Testing, Economics and the My workspace tiles
  all read it. Each state has one action with a verb: Upload the code, Run the analysis (again), Decide…, Record the
  decision, Decide again, Write/Confirm the design, Generate/Regenerate the code, Write the documentation,
  Prepare/Run the tests, Review the failed run, Hand over the package.
- The bar never points to the page it stands on. "Step n of 7" is gone (owner decision): the tool row shows where
  the reader stands, and tags the Decide group when the decision is next.
- After Keep, Move to SAP standard or Retire a quiet "Done: … builds nothing" line with the way to the decision
  replaces the missing bar; Design says the option builds nothing and links to Economics plainly instead of asking
  for a price. When code, documentation and tests are ready, the next step is handing over the package.
- An outdated decision says "Decide again". A need that was "not determined" when the decision was recorded (process
  not reconstructed, or no business answer confirmed) no longer makes the decision out of date once it is filled in;
  a change to anything the record did bind still does.
- Readers see "Waiting for the owner's decision" or "Open …" instead of owner actions; in Analyze Management, quiet
  states (nothing waiting, handed over, waiting for the owner) make the way to the decision secondary.
- A Keep chosen before 3.5.4 with a design built ahead no longer sends every tool to Design; the legacy skip of
  Decide holds for a Rebuild only. The Decide page asks for the route of a Rebuild whose run and analysis name none,
  and refuses to record without one.
- The tool row and the Testing page read one testing state: a run the server has a receipt for counts as passed on
  both, verdicts set by hand read "Marked as passed" on both.

### Added — Analyze start mode (mockup accepted 13.12.2026, ADR-146)

- The first time a project is opened in a browser, and right after a start, an opening screen replays what the engine
  did with the signed run — read the code, rebuild the process, find the rules, sign the run — in about five seconds,
  then Analyze opens by itself. Skip or Esc at any time; reduced motion shows the still ready frame. Only facts of the
  signed run, no AI on this screen; a fact the run lacks is left out.
- A guide through the three views follows on the first project opened in a browser: one card per view between the
  title and the answer — who the view is for, the question it answers, this program's answer — with numbered markers
  on the page's own elements, ending in the existing walk-through. Help on Analyze, and on a phone the foot of the
  Business view, play the opening and the guide again.
- Remembered in this browser only; no account field, no usage log. DESIGN.md 1.8.21 allows the third staging.

### Changed — the Analysis report (mockup accepted 13.12.2026)

- The analysis handover is now the **Analysis report**. One choice of reader — Steering brief, Process handover,
  Technical evidence, Complete report — preselected from the view you came from and never written into the file; the
  real A4 pages beside it with thumbnails, page numbers and contents; Word + PDF by default, the other formats one tap
  away; a toast instead of the files step. The documents and the ZIP are named `*-analysis-report.*`; the workbook
  stays `*-analysis-tables.xlsx`, the process `*_Process.bpmn`.
- The report leads with the answer: a cover with the score and one sentence, and an executive summary in every
  edition — four figures, the distance from 100, the objects by Level A–D as orientation, the route, where the
  decision stands and the next step. The process lists each step's rules and findings, linked by line ranges;
  finding cards carry the engine's recommendation and SAP's successor; a "Ready to decide?" page; provenance said
  once on "About this document". Still no model call, nothing stored, the document not signed, no project address in
  the file.
- Word: a running head after the cover, a foot "Restates signed run … · not signed · created …" with Page n of m, a
  real contents field, the Clean-Core.io mark on the cover, named styles a company template restyles, header rows
  that repeat on every page. The workbook: a styled, frozen header row, a filter on every sheet, column widths from
  the content, counts as numbers.

### Changed — the decided target wins over the engine's route (owner decision 13.12.2026)

- A project decided as CAP whose analysis read ABAP Cloud is now tested, handed over and designed as side-by-side
  (CAP/Node); a project decided as RAP is treated as ABAP Cloud. Without a decision the engine's route stands as
  before; an outdated decision keeps its route until you decide again. `lib/build-route.ts` is the one answer, read by
  Testing, Delivery, the ABAP Unit result import (from the server record), the phase contract, test generation,
  Design's prompt and export, and Transformation's fallback wording.

### Added — SAP sources

- **SAP's clean core skills** (SAP/ai-skills-library, Apache-2.0) are the fifth SAP reference synced weekly; their
  renditions of Notes 3578329, 3761018, 3758771 and 3690029 are cited row by row. The expected ATC line now names the
  message code (`CLSSIC`, `INTRNL`) and answers a direct read (`SELECT`, priority 2), a direct write (`UPDATE`,
  priority 1) and a deprecated object (priority 3) that were "not determined"; grades are unchanged.
- **Partner classifications:** a call to a partner's classic API (the partner files SAP merges into its
  Cloudification Repository, 30 namespaces, 1,409 objects) grades from that file — B for classicAPI, D for noAPI —
  labelled "partner classification": the partner's statement, merged by SAP, not SAP's own. Orientation only.
- **SAP's pinned 2025 FPS02 Private Edition list** is synced and selectable; a project naming 2025 FPS02 reads it
  instead of the moving list.
- The catalog sync fetches every file at one pinned upstream commit, and stops with a clear message when SAP no
  longer serves a file or a partner file disappears; `sync:catalog:all` syncs exactly what the build ships.

### Changed — build

- Production and CI run on the same Node major: `engines.node` is `22.x` (the Cloud Run buildpack picks the newest
  version a range allows, and `>=22.8` had built production on Node 26), `.nvmrc` holds `22`, every workflow reads it.
- Security CI: the high tar advisories are allowlisted on their three development-tooling paths (Tailwind oxide,
  firebase-tools, node-gyp under re2) with a review date of 31.01.2027; nothing ships tar, and tar 8 breaks node-gyp.

### Added — a red scheduled run reaches the admin the same day

- `scheduled-watch.yml` mails the admin the moment a scheduled run on `main` fails — the SAP syncs, Security CI, the
  usage report, the weekly health check and the lock canary. It needs no checkout, no npm and no repository code, so
  it cannot fail with the run it reports (Security CI's own alert job ran `npm ci` first and died on the lock error it
  was meant to report). A guard keeps every scheduled workflow on its list.
- Dependabot alerts, security updates, secret scanning and push protection are on (13.12.2026); version updates
  arrive as grouped weekly pull requests against `dev` (`.github/dependabot.yml`).
- A deploy from `main` waits for the owner's approval in the new `production` environment; `dev` deploys run in a
  `dev` environment without a reviewer. A ruleset keeps `main` and `dev` from being force-pushed or deleted.
- `lock-canary.yml` checks every morning that `npm ci` accepts the lock on `main`, with the npm bundled with Node 22
  (CI) and with npm 11 (the Cloud Run buildpack).

### Changed — the review agents (owner-approved 13.12.2026, incl. their guardrails)

- QA health: a red weekly record fails the job, so the scheduled-run watch mails it; the session-start check runs its
  GitHub reads six at a time (about 15 s instead of about 67 s) and leaves its own workflow out.
- Security CI: the admin alert runs without npm (plain Node, built-in fetch), so a broken lockfile can no longer
  silence it.
- Security agent: every successful audit is a base for the next release, and what it did not read joins the next
  delta; the delta mode, dead since 25.11.2026, comes back after one manual restart. The audit waits for the QA full
  review of its release (not at all when there is none), not 30 minutes of the whole QA run.
- QA review: signals go only to the batch that holds their file; acceptance is merged per criterion; `lib/` and
  `hooks/` rank above UI files; changed tests are packed with the module they test; up to 20 batches under a $1.40
  cap per push (was 10 and $1). A changed `package.json` comes with facts read from the lockfile (no npm run);
  `.py`, `.sh` and `.ps1` are reviewed, and so are the agents' own briefs and skills.
- QA loop: the dev smoke check runs in `qa-smoke.yml` once the deploy pipeline has finished, instead of a polling job
  the next push cancelled; `await.mjs` exits 2 when the kill switch cannot be read.
- `SECURITY.md` and the agent skills describe the pinned models and the current caps.

### Fixed

- `npm ci` failed in CI and in the weekly SAP catalog sync since 07.12.2026: js-yaml 4.3.3 and 3.15.3 were published,
  the range overrides resolve to them, and the lock still named 4.3.2/3.15.2. The lock now names the patched versions.
- The deploy gate (`npm audit --omit=dev --audit-level=high`) failed on unzipper ≤0.12.4 (GHSA-2756-j7rr-9464), which
  exceljs pulls in: exceljs' unzipper is overridden to 0.12.5. exceljs reads unzipper only in its streaming reader,
  which does not work with 0.12.x and which the app never uses (it reads workbooks with `xlsx.load`); a guard keeps it
  so while the override stands. dompurify 3.5.1 and tar 7.5.24 are taken in within their ranges.
- Every override in package.json names one exact version, and overridden direct dependencies (postcss, undici) name
  the same version in both places: a range override let `npm ci` fail the day upstream published a patch (js-yaml,
  06.12.2026). A guard keeps every override exact and the lock on its pins.
- The CI shard plan names every spec file again.
- The next step's decision read under way is shared per account and project, no longer per project alone, so a read
  started for the owner is never handed to an invited reader signed in since in the same tab (QA review of
  e00af4745556).
- The v3.5.5 notes said every object SAP added on 12.11./18.11.2026 grades Level B; 26 of the 377 are released in
  SAP's release file and grade A. Each added object is now pinned by its own test.

## [v3.5.5] — 2026-12-03

Take the analysis to your own tools, and what the site says made true. Everyone who moves on after Analyze gets
the whole analysis as Word, PDF, Markdown, Confluence, BPMN and tables, made in the browser from the signed run
without a model. An external analysis of 28.11.2026 was checked claim by claim; what held is fixed here — what
the tenant connection reads, the local CALL FUNCTION, the catalog's weekly check, the licence, the BTP trial
proof. SAP's classifications of 12.11. and 18.11.2026 are taken in: 8,977 entries (from 8,600), 34,228
classified objects (from 33,877), every new object at Level B.

### Added — Take the analysis to your own tools (owner-approved mockup of 28.11.2026)

- A third ending in Analyze (Business view) and an "Analysis handover…" entry in the Export menu open a sub-page of
  Analyze. There you choose chapters (all on by default; code excerpts and a stored AI narrative off) and formats:
  Word, PDF (print), Markdown, Confluence HTML, BPMN 2.0, a three-sheet workbook (SAP objects, business rules,
  findings), CSV × 3, and optionally the signed audit pack; three or more formats save as one ZIP. Everything is made
  in the browser from the signed run: no model call, nothing sent, nothing stored, the project unchanged. The cover
  says the document restates the signed run and is not signed itself; Level A–D is marked as orientation.
- The Export menu of Analyze IT now shows for every signed run; Confluence still needs a stored narrative.

### Changed — trust and facts (external analysis of 28.11.2026, each claim checked)

- `/tenant-security` says what is read: only a service's `$metadata`, processed in memory and never stored, no
  business data; like `/trust`, it says generated code is never run against the system. The knowledge FAQ, the
  assistant and the locked-path notice lost the sentence on business data processed in transit.
- A local `CALL FUNCTION` is described as the engine reads it; the gap sentence follows from engine 3.5.5, earlier
  runs rebuild unchanged.
- The weekly catalog sync now takes in SAP's classification file behind Level A–D; `/catalog`, `/facts`,
  `/facts.json`, `/method/levels` and `llms.txt` say "checked every week; last SAP change taken in <date>".
- `/catalog` names which objects have a page (the ones with a successor are indexed) and the base of its area counts.
- One sentence on the model providers, derived from the Claude switch, on `/clean-core-explained`, `/whitepaper`, the
  guide FAQ and `/how-it-works`.
- `/licenses` and the whitepaper name the product's own licence, Apache-2.0.
- The portfolio batch (with a stored and tested own model key) and the usage-data import (SCMON, UPL, ST03N) are
  named on `/features` and in `llms.txt`.
- `/how-it-works` publishes the SAP BTP trial proof of 3.0.17/3.0.18 for the shipped acceptance packages.
- Only a rebuild asks the business questions and leads to a design, code and tests; keep, move to SAP standard or
  retire builds nothing; the options are priced on your own Economics figures where they price all four, otherwise
  as a simulation — the same wording everywhere (`lib/decide-copy.ts`). An outdated Rebuild on Decide shows the
  route its record binds and says its cost line shows today's figure.

### Fixed


- Account erasure: S/4 connection details saved while an erasure runs go with the profile; before, a save that
  committed after the early step could leave the encrypted vault behind (QA full review of v3.5.4).
- The acceptance scanner does not follow a `package.json` that is a symbolic link; a guard keeps every value in
  `.env.example` empty or a placeholder (security audit of v3.5.4, IDs in `docs/ROADMAP.md` §12).
- Decide's model buttons are tested past a granted lease; the client boundary of `lib/decide.ts` is checked by a spec.
- Dependencies: `ws`, `websocket-driver`, `websocket-extensions` and `cross-spawn` updated within their ranges for
  advisories published in December 2026; the production audit has no high or critical finding.

## [v3.5.4] — 2026-11-28

The decision in one go, a rebuilt "Ask this case", a quieter head on every tool and one view in My workspace. The
program decision is taken on one page, Decide, with one confirmation; "Ask this case" answers from the case, says
honestly what went wrong and links every anchor to its place; the tools say "From the engine" once; My workspace
drops the lens, and privacy policy 1.6 no longer names its storage entry. With it the findings of the v3.5.3
security audit and QA reviews that were scheduled for this release.


### Changed — Decide in one go (3.5.4, owner-approved mockup of 25.11.2026, ADR-145)

- The program decision is taken on one page, "Decide": what each choice costs (a simulation on typical assumptions
  unless Economics holds your own figures), the four options as one choice with nothing pre-selected, the route and
  the business questions for a Rebuild or a reason for the others (asked only when departing from the indication),
  one bar and one confirmation that records option, route and decision together. A decision that builds nothing ends
  there. My workspace and the endings of Analyze keep the name Re-design for the way there.
- New server command `decide`: sign-off, draft and confirmation in one transaction with the bindings of before (run,
  evidence, what the page read; 409 on a moved run). A Rebuild that a limit of the architecture contract blocks says
  so and cannot be recorded. No rules change.
- In the confirmation of a Rebuild, "Record and write the design (sends answers to {provider})" records the decision
  and starts the design, with the hint above it naming what goes to the provider; "Record only" records without a
  model call; with the design step switched off only "Record the decision" is offered. After a Rebuild,
  "Generate draft (sends code to {provider})" starts the code generation from its click; opening or reloading a
  tool still starts no model (lawyer's statement 24c).
- Design, Management view: shows the decided option; no second confirmation, checklist or second set of options;
  "Change target" stays. Economics is no longer the station before the decision.
- "SAP standard may fit better" appears on the decision only where the code shows signals for it.
- A decision recorded while new costs were saved in Economics is refused (409), not signed on the old figures;
  Rebuild waits until the business questions are read; "Generate draft" on the result starts the generation once
  Transformation has read its files.
- Projects signed in Design before 3.5.4 with tools built on them keep their way on to the next tool; the Decide
  page still lists their decision as open.
- On a phone the tool row's legend button no longer makes the page scroll sideways.
- A Rebuild for which neither the reader nor the analysis names a route is no longer recorded as RAP by default: the
  page asks for the route and records only once one is chosen.
- The texts around the decision no longer promise business questions and a design draft for every option, nor
  costs priced in Economics when the page shows a simulation; Design's Management view no longer asks "Ready to…?"
  after a decision is recorded; "Ask this case" describes the Decide page as it is.

### Changed — the head of a tool, quieter (3.5.4)

- Scrolled past the title, one slim line stands under the shell bar — the way back, the tool, the program and the
  view — and the "On this page" bar steps down under it. On a phone the way back is "My workspace" on one line.
- The legend of the tool marks ("done · started · out of date") opens on request from an "i" at the end of the tool
  row instead of standing in the row.
- "From the engine" is said once per page, in the head; blocks show a provenance chip only where they depart from
  it: AI-generated, Yours, Simulation, Not determined, Signed, imported data, the engine's effort proposal.
- Every tool shows its lead under the title in every state. A density guard fails if the head grows back.

### Changed — My workspace, one view (3.5.4, owner 27.11.2026)

- My workspace shows one view for everyone: the "Read as Business · IT · Management" switch is gone and no fact on a
  tile is highlighted. Tiles | List stays. The browser no longer keeps `cc.workspace.lens`; a stored value is removed
  once. Privacy policy 1.6 no longer names that entry.

### Changed — Ask this case (3.5.4, items 1–4 and 8)

- "Ask this case" answers a glossary term only when asked "What is …?" / "What does … mean?" or given the bare
  term; "Explain RAP vs CAP", "How does TCO analysis work?" and case questions that mention a term are answered
  from the case.
- Outside a project the assistant's model answer goes through the same output pipeline as inside one: Markdown
  cleaned, checked against the product knowledge base (made-up figures, places and offers removed), sensitive text
  masked, marked AI-generated.
- Glossary, decision and no-evidence answers need no model and are given with "All automatic AI steps" off;
  signed-out visitors are asked to sign in; rate limit, timeout, refused own key, unreachable model and a failed
  evidence read each say what happened.
- The assistant's knowledge base and suggested questions describe the product as it is in 3.5: Analyze with three
  views, the seven tools in tool-bar order, the program decision, sharing by invitation, own model key and the SAP
  test system in Settings; no Live Tenant tab, no sidebar.
- Tests: the assistant's answer path is tested end to end without a server (mocked model, every error, project
  detection on all tool routes and Re-design); a check that could not fail was replaced.
- Every line anchor in an answer opens its place — the source line in the IT view, the map element in Business — and
  the decision anchor opens the decision; glossary terms in an answer carry the glossary popover.
- The reader's tool and view go into the prompt as a hint, never stored; the program decision, the recommended route
  and the Level A–D of named objects are answered as anchored facts; "What was decided?" is answered from the
  decision record without a model call.
- A negation clears a missing place only in its own clause, and an answer for a page the reader has left is dropped
  even when the reader leaves while the model is answering.

### Security (audit of v3.5.3)

- Five findings of the security audit of v3.5.3 fixed (IDs in `docs/ROADMAP.md` §12), and an account erasure whose
  sign-in could not be deleted now withdraws that sign-in's administrator rights at once.
- The model's artefacts on a project are written by the server only: the rules were deployed on 27.11.2026, after
  v3.5.3 went live.

### Fixed

- Account erasure: when the sign-in of an erased account cannot be deleted, its administrator claim is withdrawn and
  its tokens are revoked, each on its own, so one failing does not skip the other. The erasure marker is written
  without an expiry and is given one only once the sign-in is really gone, so an administrator check keeps refusing
  that account for as long as the sign-in survives (QA reviews of the v3.5.3 release, 27.11.2026).

- Turning off the authenticator waits a bounded time for Firebase Auth. If it gets no answer, own-key saves stay
  blocked until the reservation runs out, and the profile flag is never cleared while an own model key is stored, so
  a key cannot end up on an account whose factor requirement is off.
- The catalog level lookup reads its request body under a size bound (413 above it) and skips entries whose name is
  over 120 characters, so one entry cannot cause unbounded work.
- An invitation to a project or a portfolio whose mail cannot be prepared is withdrawn in the same request and
  reported as not sent, like one the mail provider refused.
- The test-account cleanup script refuses a `--limit` that is not a positive whole number, and it reports the real
  accounts it keeps as a count instead of listing their addresses.
- On the decision, "Confirm decision…" with no option chosen yet scrolls to the four options and puts the focus there;
  before, it set the address the page already had and nothing visible happened.

### Tests

- Route-level tests: the public verify and survey routes, the own-key routes, model stages, the catalog lookup and two
  project routes answer an oversized request body with 413, both with a declared length and with a streamed body
  that has none, and read no further than the bound.

### Docs

- `docs/ROADMAP.md`: 3.5.4 opens with the rework of "Ask this case" (eight items, owner request 27.11.2026), followed
  by the quieter tool head (M1, Q4, Q5, Q2) and the QA findings carried from 3.5.3; §12 records the intake of the
  v3.5.3 security audit (IDs only).

## [v3.5.3] — 2026-11-27

The fixes of the external audit of 25 November 2026, every page with a way on (the walk-through of 26 November),
one next step at the foot of every tool, the views read as perspectives rather than people, Design's option
comparison at a glance, exports whose process figure reads whole, and the review findings carried since 3.5.0
closed. The model's artefacts on a project are written by the server only; that rule takes effect with the rules
deploy that follows this release. The MCP beta is in the code but stays off outside `dev`. The engine reads every
program as 3.5.2 did; runs signed before keep their reading.

### Security (external audit 25.11.2026)

An outside review of v3.5.2 was checked finding by finding; the public IDs are `EXT-2511-NNN` in
`docs/ROADMAP.md` §12. What changed:

- **Pipeline health at session start** counts only runs of push, schedule or dispatch on `main`/`dev`; a pull
  request's run neither turns it red nor reaches the session. Log text is flattened, fenced and left out of the
  session-start note.
- **Generation leases:** at most ten per account in 24 hours (three an hour as before), and a call under a lease
  must be a fill call (JSON answer in the fill shape), refused before the lease is read.
- **Candidate type check** reads only TypeScript's library, `@types` and what `@types/node` depends on outside the
  candidate; its library cache is capped, a candidate above 400 files or 2 MB is not checked, and the check stops
  at a 20 s budget and says it did not finish.
- **Accounts:** erasure deletes other owners' invitations to the account's address only when that address is
  confirmed; suspension also removes the admin claim in Firebase Auth; delete, withdraw and the second-factor
  routes check that the token was not revoked; reading the content-hold list needs the admin step-up; the second
  factor is removed only after a stored own model key; S/4 credentials never write a deleted profile back and
  their save reads a bounded body.
- **Mail:** a provider's diagnostic text is cut to 500 characters before addresses are removed; one address
  receives at most three invitation mails a day across all senders; proof records found twice are one record.
- **Receipts and packs:** a narrative receipt is claimed for its project in `runs/create`; a repeated store under
  one receipt counts as a retry only with the same content; both pack verifiers refuse an archive entry whose
  name differs between directory, Unicode path field and local header.
- **CI and agents:** the runner relay keeps every path under the run's capability and reads answers with a byte
  limit; secret redaction covers JSON keys, unquoted `.env`/YAML values and more key formats; the sync and
  usage-report workflows run only on `main`; the runner's own package is audited and gets an SBOM; only a
  complete security audit becomes the next delta's base.
- **Pages and data:** the portfolio invitation and shared-view pages get the enforced CSP; project commands read a
  bounded body and replace the fields they change; the workspace list reads projects page by page; the
  portfolio's daily program count lives in a per-account ledger, erased with the account; the ABAP input check
  matches a horizontal indent only.
- **MCP beta:** every result field copied from the source ends in `_quoted` (`entries_quoted`, `operator_quoted`).
- **Rules** (deployed by hand): the model's artefacts on a project (`generatedCode`, `documentation`,
  `businessDocumentation`, `testSuite`, `coverageEstimate`) leave the client update allowlist; only the server
  writes them.
- **Generated code and packages:** the call-contract check reads export lists in one linear pass; the node:test
  runner writes its verdicts with primitives captured before the suite loads and ends with a finish mark; a
  generated `package.json` keeps registry versions and known fields only, entry paths are quoted; bundle
  entries may not write into `.git` or carry C1 or text-direction characters; the project-name fallback for the
  program name is cleaned before it reaches comments and labels.

### MCP beta on dev only (owner decision 25.11.2026)

- A remote MCP server inside the app, for a private beta with one user on the `dev` service: `/api/mcp/<key>`
  (the key as the last path segment, the form a Claude custom connector without OAuth can take) and `/api/mcp`
  with `Authorization: Bearer <key>`. Streamable HTTP, stateless, protocol revisions 2025-11-25, 2025-06-18 and
  2025-03-26; no new dependency (`lib/mcp/`).
- Three read-only, deterministic tools: `analyze_abap` (process steps with line ranges, business rules, clean core
  findings with the level of each SAP object (A to D, or Unknown where the catalog does not grade it), places where nothing is processed, what the engine could not
  assess, and the SHA-256, line count and first code line of the source received), `lookup_sap_object_level` (the
  catalog lookup of `/api/abcd-classify`) and `export_bpmn` (the engine's process map as BPMN 2.0 XML, engine
  labels only). Same pre-checks and engine calls as `runs/create`; default edition `private`. Every result says
  `origin: "engine"` and `ai_generated: false`. No model call, no project, no run, nothing stored; the log line
  holds the method, tool, outcome, size bucket and duration only.
- Comment text of the source is never returned; literals are capped; control, zero-width and bidi characters are
  removed and markdown image or link syntax is broken up (`lib/mcp/sanitize.ts`).
- Off unless `MCP_BETA_KEY` (at least 32 characters) is set and the deployment is not production; production
  answers 404 even with the key set. 60 tool calls an hour in total. How to connect it in Claude and how to switch
  it off: `docs/design/mcp-beta.md`; threat model: `SECURITY.md` §17. Privacy policy and terms are unchanged.
- Tests: `tests/mcp-beta.spec.ts` (server-free) and `tests/mcp-beta-route.spec.ts` (routes of a running build).

### Fixed

- **Carried review findings closed.**
  - The security audit runs in full when no earlier audit is marked complete, instead of starting after a run that
    may have been partial.
  - Both audit-pack verifiers (web page and command line) also check the file name in a local header's Unicode
    Path field, so one file cannot carry two names there.
  - An own model key can no longer be stored while the second factor is being turned off: the removal reserves
    itself on the profile, and the key save checks the reservation, the flag and the factor in one transaction.
  - The test-run relay refuses a path that hides a `..` segment behind an encoded slash or backslash.
  - Pipeline health asks for our own runs directly, so a burst of fork pull requests cannot push them out of view.
  - The guard on deleting S/4 credentials now requires the deletion's transaction to be awaited.
  - The engine 4 call graph no longer loops forever on a class hierarchy that inherits from itself, and it types a
    receiver by an attribute the class inherits before it guesses from an unrelated class.
  - The engine 4 source header now names the two product paths that already read it.
- **No page ends without a way on (walk-through 26.11.2026).**
  - Design's Management view no longer says "Ready for your confirmation" over a closed button. When every check is
    done but the design on record is the older text form with no target to confirm, it says so, and its one action
    writes the design again.
  - Analyze IT carries "Re-design this program" as its primary, as the Management view does.
  - Analyze Business without a map leads the owner to the re-run in My workspace instead of a sentence alone.
  - Re-design reads Economics as "Not started" until a figure is stored. Its answer names work built ahead of the
    decision instead of "Not started" above steps marked Done.
  - Delivery's answer names how many things block the handover and the first one; the rest stand under it.
  - One destination, one label: the decision is "Open the decision" in Design and Economics.
  - My workspace: "Re-design a program" with several analysed programs opens a choice that names each one and leads
    to its Re-design; before, it filtered the list silently and looked as if nothing happened. With none analysed it
    says to analyse first and offers it. One program still opens directly.
  - The public pages (Knowledge, the dated paragraph of llms.txt and /facts) say the decision is taken in Re-design,
    once Economics has priced the options, no longer "in the Management view".
- **The views are perspectives, not people.**
  - Removed copy that addressed a department or a role: "IT checks…", "Owner · IT" on open questions, "decided in
    Management", "One page for every reader: business, IT and management", "Back to Analyze, Management".
  - Pointers that still sent the decision to the Management view now name Re-design, where it is taken.
  - `tests/journey-dead-ends.spec.ts` holds the line, and `tests/journey-dead-ends-rendered.spec.ts` renders it on a
    real run.
- **CI: six specs follow the audit fixes of 25.11.2026.** They describe what is now the case:
  - The deployed 3.3.0 rules carry the write ceiling.
  - The artefact fields are off the client allowlist.
  - Erasure deletes invitations only for a confirmed address.
  - Erasure deletes the daily batch ledger.
  - The selection-invitation limit is imported statically.
- **One next step on every tool.** A bar at the foot of the window names the one next step with one button, worked out
  by Re-design's own rule (`lib/journey-next.ts`, decision included), and the tool row's "Next" tag reads the same
  source — the two can no longer point to different places. On the page that is the next step, the bar names the step
  after it ("After this page: Decide"). It waits until the project and the decision are read, stands on every tool
  after Analyze (Analyze keeps its walk-through and its own way on, plan AB-4) and not on Re-design, which is the step
  list; once a later tool holds a record it no longer sends the reader back to Economics or the decision. A control
  scrolled into view stops above the bar. A browser that refuses storage still reaches the demo through sign-in.
- **Words that sent the reader to someone else are gone.** The landing page and the demo's last screen offer one
  "Share the demo link" instead of "Send to your IT colleague / your manager"; the sign-up dialog and the first-run
  guide describe today's product (My workspace, the Business view's map and walk-through, the rules answered in Design)
  instead of the old dashboard and "Decide on n rules".
- **Demo:** the Management view of Analyze is a management page of its own (the decision in short, four facets, the
  four options, risks with line anchors, the way on to Re-design) instead of a copy of the IT view; no `/demo/*` page
  ends in a sign-in redirect any more — a signed-out reader lands on the public demo; the strip above every demo tool
  says its three lines in one row under the notice.
- **Exports: the process figure reads whole.** In Word, the Confluence page and print, Figure 1 was cut into a left
  and a right half, so no row could be read through. A figure too small for an upright page now gets a landscape
  page, a long one is cut between rows (not through a step, a name or a flow label, unless one of them is taller than a whole page) with "part 1 of 2 (continues in
  part 2)", labels are drawn on top, and an SVG never overflows its page. The Confluence page's chapter links point
  at the anchors Confluence Cloud gives its headings (Data Center prefixes the page title and is not covered); IDs
  such as `BR-009` no longer break at the hyphen in the Confluence and HTML exports (Word keeps a plain hyphen so the ID stays findable); a Word table's header keeps with its first row.
- **One "Next" on the tool row.** The row never marks the tool the reader is on as next, the demo reads the way on as
  its Re-design page does (the row said "Analyze · Next" while Re-design said "Start with Economics"), and the six
  tools after Analyze stand in the "Re-design ›" group on every tool, not only on Analyze. The demo's Transformation
  lead no longer counts the findings a second way under the answer card.
- **Design's option comparison reads at a glance** (IT view; owner 26.11.2026, mock-up accepted the same day). The
  answer first — the proposed option with its reason, beside what the others miss — then a matrix: SAP standard, key
  user, in-app RAP and side-by-side CAP against coverage, effort, running cost, data and target release, each cell a
  level (fits / partly / does not fit / not determined) and one short line. Each option's full text opens in a details
  panel beside the page, as "Cloud service integrations" does. The model now writes a level and a line of at most
  eight words per aspect; a comparison stored before shows the first sentence, shortened, and no invented level. The
  levels are value states, not proof: the section keeps its AI-generated mark.
- **A decision that cannot be confirmed leads to what blocks it.** "Confirm decision" says why on hover, and a click
  goes to the first place that lifts the block: the analysis, the choice of an option, or the target's sign-off in
  Design's Management view; the places stand as links under the reason (`decisionUnblockSteps` in
  `lib/decision-manager.ts`). "Sign off the route in Design" opens Design's Management view, where the sign-off stands.
- **The "On this page" bar is flush** with the frame and its cards on every tool; it no longer reaches into the gutter.
- **Design's next step speaks to the one reader.** The three views are places to look, not IT or Management acting:
  "See what Management still needs" and "IT reads it in the IT view; Management confirms the target" are gone.
- **Documentation:** an SOP and RACI written on request stay open and come into view when they are done. The business
  sentences say why one would ask for them and how long it takes, and show the time running while they are written.
- **Economics no longer stops the way to Design after "take over the proposals".** Where the run offered the
  key-user option, Clean-Core.io proposes no days for it, so it was the one gap left: Economics never counted as
  priced, Re-design kept sending the reader back to Economics, and "Fill in the effort" opened a section far down the
  page without showing it. An untouched key-user option is now left out of the comparison (`optionLeftOpen` in
  `lib/cost-assumptions.ts`), so taking over the proposals prices the options and the next action is the decision,
  then Design. Any figure typed into the key-user option brings it back with all of its rules. "Fill in the effort"
  now opens the cards still missing effort, scrolls to the section and focuses its first empty field. Guard: `tests/economics-keyuser-left-open.spec.ts`.

## [v3.5.2] — 2026-11-25

The landing page says what comes after the analysis, "Clean core explained" is brought up to date, the privacy
policy 1.5 of the lawyer's statement 22c takes effect, and the QA agent reads code again. It also carries what
went live on 25 November 2026 under the 3.5.0 label (main 7f6e7d937, never tagged on its own): Economics with one
click of typical assumptions, Re-design that ends after Retire, Keep or SAP standard, the test-script fix of the
purchase order example, the phone fixes and shorter texts. Engine 4 is not part of this release: its switch is
gated from 3.6.0 (`docs/design/engine4-go-live.md` on `build/engine4-live`). The reading of every run signed
before 3.5.2 stays as it was signed; two corrections of the process skeleton apply from engine 3.5.2
(`lib/abap/engine-reads-352-fixes-gate.ts`, see "Fixed" below). How runs are signed and what the audit pack holds
do not change.

### 3.5.2: the landing page says what comes after the analysis; "Clean core explained" brought up to date (owner approval 25.11.2026)

- Landing page (ADR-122, amended 25.11.2026): the hero text stays word for word. The reader row under it becomes
  the chain "One chain of evidence, from code to handover. Free at every step." (1 · Analyze, 2 · Decide,
  3 · Re-design). Section 3 is now "Analyze, then Re-design": six step cards (Price it, Decide, Design the target,
  Draft the code, Document and test it, Hand it over), each with its tool name read from `PHASES` and its
  provenance chip, and the line "Your system stays as it is. Clean-Core.io deploys nothing to it." The seven tool
  chips and the card "What it is, and what it is not" are gone; their sentences stand in the steps and the FAQ.
  The three trust cards are one row of checkmarks with their sources (from `lib/trust-claims.ts`), the two
  "For IT" folds of the evidence section are one, and the process link row has five links instead of eight
  (RAP/CAP, modernization and audit evidence moved to the Re-design row, which also links the whitepaper). The
  footer closes like the video: "Legacy ABAP, finally explained." with the five USPs beside the two buttons.
  The six cards stay cards on a phone.
- FAQ: "Does Clean-Core.io only analyze, or does it rebuild too?" replaces "Is my code kept confidential?"; who can
  open a project moved into the storage answer, now "Where is my code stored, who can open it, and what leaves
  it?". Still ten questions; the `FAQPage` JSON-LD and `/llms-full.txt` read the same list.
- Honest wording: the share text, the whitepaper's short USP, the site-wide default description, the social card
  (re-rendered `public/social-card.png` and its alt text), the README and `/llms.txt` said "a reviewed, tested
  rebuild" without qualification. They now say "a rebuild draft you review", which is what the product delivers.
- Search and answer engines: title "SAP Clean Core Accelerator · ABAP Analysis & Re-design" (the approved title
  without " | Clean-Core.io", which would take it to 70 characters, over the 60 the snippet guard allows), a new
  meta description, a `featureList` entry for Re-design and a `HowTo` node with the six visible steps. `/llms.txt`
  gains "Analyze, then Re-design", the five USPs and Economics as its own step of the chain (the decision follows it,
  as in the product since 3.5.0). No `VideoObject` until the video is published.
- "Clean core explained" (`/clean-core-explained`): one reading width (896 px) instead of text at 768 px inside
  1,216 px cards. Fifteen outdated or wrong statements corrected: level D no longer lists classic screen programs
  (Dynpro is level B), level C means a changelog check before each upgrade, the grade work plan matches the table,
  the ATC note says the level-to-priority mapping is not yet checked in an SAP system, the level note names
  Unknown, chapter 1.3 and the FAQ say which cloud edition drops the older techniques (SAP S/4HANA Cloud Public
  Edition; SAP Cloud ERP Private still runs them), and the FAQ answer on finding problem objects says one program
  at a time, level per SAP object or Unknown. Part 6 is four sentences and a link to the whitepaper; the
  printable edition keeps its capability table, now in the product's order (Economics before the decision, which
  is a step of Re-design) with the current Economics, Documentation and Transformation wording. The closing
  button opens the public demo. The page shows "Last updated", and its Article JSON-LD carries `datePublished`
  and `dateModified` from `lib/content-dates.ts`, the date the sitemap uses. Both PDFs (guide and whitepaper)
  re-rendered.

### 3.5.2: the lawyer's statement 22c (owner approval 25.11.2026)

- Privacy policy **1.5** (`/datenschutz/versions/1.5`, German at `/de`): section 7 no longer names the two browser
  entries the interface stopped writing with 3.5.0, `cc.workspace.coachMarks.dismissed` and
  `cc:design-skip-questions:…`; the change note at the top is the one drafted in document 22, question 1. Nothing
  else changes, and there is no notice mail (statement 22c, 1). Its date is the 3.5.2 release day
  (`PRIVACY_15_DATE_ISO`, provisionally 25.11.2026). The sign-up box and the consent record name 1.5.
- A signed-in visit removes the leftover `cc.workspace.coachMarks.dismissed` from local storage once per page load
  (`lib/storage-cleanup.ts`). `lib/storage-keys.ts` keeps it on `STORAGE_CLEANUPS`, not as a named entry, and
  `tests/storage-keys-register.spec.ts` now also checks text → register: every key section 7 names must be a named
  entry of the register, so a key nothing writes any more cannot stay in the policy unnoticed.
- Documentation: the button that asks for the business sentences names where the code goes, as *Generate draft*
  does — "Propose business sentences (sends code to Google)", "Ask the model again (sends code to …)" — with the
  provider of the key actually used (Anthropic once own Claude keys are on). The waiting sentence of the progress
  card ("… nothing is sent before"), not shown since 3.5.0, is removed.
- Onboarding: the quota line says what Terms section 6 says — "5 free analysis runs; every tool after the analysis
  is included, its model calls within the fair-use rate limit (the hourly limit on model calls)".
- `tests/legal-22c.spec.ts`: both sign-up forms carry the button name the contract notice C1 cites, and the quota
  line agrees with the Terms and the Trust page.
- Roadmap: statement 22c recorded in §9; Economics AI proposals (ECO-N6) scheduled with the lawyer's conditions
  (§7, "after 3.5.2 — with the next privacy policy version"); the Anthropic label tests before the key switch on
  23.12.2026. The two-stage registration (L6) is not built for now (owner decision 25.11.2026).

### Fixed (QA agent)
- A response from OpenRouter that is not JSON after a 200 (a cut connection) is retried like a 5xx instead of
  ending the review: the 3.5.2 delta review failed on it twice in a row without reading a line
  (`scripts/qa/lib/openrouter.mjs`, `tests/qa-review-guard.spec.ts`).
- The QA delta review starts from `main` when its last checkpoint lies behind `main`. Since 24.11.2026 the checkpoint
  sat behind the 3.5.0 and 3.5.1 releases, the range no longer fit one call, and every push to `dev` came back
  `no_review` without reading any code (`scripts/qa/lib/git-delta.mjs`, `tests/qa-review-guard.spec.ts`).

### Fixed (QA review of 3645b6175)
- Naming check: a word of a model's name is covered by its own forms only (plural, `-ed`, `-ing`, `-ion`, `-ation`,
  `-al`, `-ment`, and the authority/authorized family), no longer by sharing its first six letters, and an outcome
  word (`successful`, `failed`, …) is no longer free. Measured without a model on the 7 starters and the 150 LEARN
  cases (candidate names: every engine label of the program, plus "Successful …"/"… failed" per node): outcome
  candidates accepted 1,040 → 4 (starters) and 11,632 → 90 (LEARN); other candidates newly refused in 3 starters
  (40) and 41 LEARN cases (424), most of them "Authorized?" that passed on "Author's comment" (`lib/naming-facts.ts`,
  QA `488a6df8ebda`, `0a3edfe44f0b`).
- Naming check: `valid` and `invalid` are no longer free either; a state needs evidence like an outcome. Measured the
  same way: 57 more candidate pairs refused in LEARN cases, none in the starters (`lib/naming-facts.ts`;
  QA `7ec92b0dee99`). `ok`/`okay` stay free for now: refusing them would refuse 1,669 more pairs, mostly borrowed
  "… OK?" questions — left for the owner.
- The map's "measured and kept with this model" date belongs to the active run only. A quote measured for an earlier
  run of the same source (another engine draws another map) is no longer handed out; the next measurement replaces
  it (`quoteOfActiveRun`, `lib/process-map.ts`, `app/api/projects/[projectId]/process-map/route.ts`; QA `854742965114`).
- Tests: the engine digest is checked through the run route itself — the created run carries the digest of the build
  that serves it, verifies, and stops verifying when the digest is changed or dropped
  (`tests/assessment-profile-wiring.spec.ts`; QA `ceff928e4e83`, `f02c00e605e0`, `1e8290b1e58b`, `1d049b79a3fc`,
  `b7fa4778ad39`).
- Engine 3.5.2 (gated, `ENGINE_READS_352_FIXES_FROM`, `lib/abap/engine-reads-352-fixes-gate.ts`; maps and business statements
  of earlier runs stay as they were): the small-region collapse runs again when a call site only turns collapsed, so a
  routine above a self-calling routine no longer stays a phase around a single step (`lib/abap/skeleton/collapse.ts`;
  QA `bb86e2693aa2`, `923c7582a6ef`); and `PERFORM f USING 'IN PROGRAM'.` is a local call for the unit-of-work
  reading, which used to take the words inside the literal for the external form (`lib/abap/luw-states.ts`;
  QA `5f9333754909`). Repro: `tests/engine-352-fixes-skeleton-readings.spec.ts`.
- Tests: the CSP spec checks that `next.config.mjs` and the route classifier both name Re-design and the
  requirements page (`tests/csp-report-only.spec.ts`; QA `3ae77275d7ec`).
- My workspace: the own-rows read and a run started from a row are functions of what they call
  (`lib/workspace-row-flow.ts`), so their order of answers is played through in a test: an older rows answer or
  failure arriving after a newer one changes nothing, and Cancel while the project is read starts no run and shows no
  stage (`tests/workspace-row-flow.spec.ts`; behaviour unchanged; QA `22bebcbecde1`, `51aefff9ec2b`, `b719ddf860e5`).
  The same spec now also holds that `truncated: true` reaches the list, and that a stage reported after the row was
  lost is not shown (QA `a07ec67fb046`, `23f078263d72`).
- Tests (rendered, need the emulators and a server): a Ctrl/Cmd-click on a later tool before the walk-through opens
  it in a new tab with no soft-gate note (`tests/analyze-endings.spec.ts`; QA `eef17812d68e`); the walk-through on
  the real Analyze page at 1024 px — two stations fit with the card above, Pause hands the focus back and resumes
  there (`tests/analyze-tour-inline.spec.ts`; QA `32a2ea8122b9`, `477bceee0676`); the text around the map reaches
  `ready` while every naming read is held (`tests/around-the-map-naming-held.spec.ts`; QA `a4390fb823a1`,
  `6ef1368e30be`); a refused run (source or profile moved) leaves no "In short" and no summary, a committed one
  writes both for its run (`tests/conservative-invalidity.spec.ts`, `tests/assessment-profile-wiring.spec.ts`;
  QA `2e419e6ecb2c`).
- Tests (Firestore and Auth emulators): a signed-in browser can neither create its profile with the usage-report
  objection marker nor set, move or clear it; each refusal is paired with the same call without the marker succeeding
  (`tests/usage-report-objection-rules.spec.ts`; QA `99c8e1d82624`).

### Changed

- Economics: one click on **Use typical assumptions** (3.5.1, ADR-144; owner 24.11.2026) fills every figure still
  missing with a typical value and prices all four options at once: EUR, 1,000 a developer day, 700 a key-user day,
  5 years and 1 release a year, each with its source in `lib/typical-assumptions.ts`, and the effort per option from
  the existing size proposal (Keep's upgrade deferral stated as not determined). It never overwrites a figure the
  reader stated or a proposal they took over, and gives key-user extensibility no days (none are proposed for it).
  Every typical value stays marked as one (dashed chip, a note under the field, "Simulation · typical assumption" on
  the effort cards) until the reader changes it in place; the marks are stored with the figures, are part of the
  assumptions revision, and reach the print, the delivery package's cost revision, Management, Analyze's Management
  view, the steering one-pager and the handover, which no longer call such a scenario "your own figures". Priced, the
  next step is the decision in Re-design, then Design.
- Economics is simpler: the answer and the comparison first; *How firm is the answer?* joins the folds (closed by
  default) under them; the first-visit box "I have my figures" is gone (its button is the answer's "Enter my own
  figures"); the side column has two cards, "Saved" moved into "What the figures rest on", and the decision link
  stands once. "1 release a year" is no longer "1 releases a year".

- Mobile readability (owner, 24.11.2026), phone breakpoints only: a provenance chip in a narrow column puts its
  note on a line of its own instead of breaking it one letter per line; the Economics options table keeps the
  columns it drops below 720 px dropped when it stacks on a phone (no more rows of "—"); line anchors get a finger
  box 8 px taller on touch screens, with nothing drawn differently. The phone step of the type scale waits.

- Shorter texts on top, everything still one click deeper (owner feedback 24.11.2026: "viel zu lang", but no
  content may go missing). Display and copy only — no engine output, signed run, audit pack, export or legal text
  changes:
  - `components/FoldedText.tsx` (with `lib/text-fold.ts`) shows the first sentences of a long paragraph and folds
    the rest with `CcDisclosure`, never cutting a word. Used for the router's rationale in the route card (418 words
    for the demo program, now 44 on top), a decision checkpoint's evaluation, and the IT objects/types leads and the
    business-rules lead (one sentence on top).
  - The demo strip says what the screen is and that it is never signed in 42 words instead of 93; why a demo cannot be
    signed and that it costs no analysis run moved into an "About the demo" fold (`components/demo/DemoAbout.tsx`).
  - The demo's "the demo stops where the model begins" notices and its Testing, Delivery and Re-design answer cards
    say the same in roughly half the words.
  - New model texts get length budgets: the analysis narrative (summary at most 3 sentences / 60 words, as-is context
    100 words, gap rationale 40, next steps 5 × 20 words; `ANALYSIS_LENGTH_RULE`), the design overview (2–3
    sentences, 70 words), business statements (aim for 25 words) and SOP claims (25 words). Texts already written
    keep their length.
  - `tests/text-fold.spec.ts` holds it.

### Security

- Security audit of v3.5.0 (653cff96abb5) taken in: nine findings, four fixed with tests, five refuted with evidence
  (sealed register; IDs in `docs/ROADMAP.md` §12). SEC-653cff9-01 (P2), -03 (P3), -04 (P3) and -05 (P3) are fixed:
  `tests/export-manifest-required.spec.ts`, `tests/acceptance-local-only.spec.ts`, a new case in
  `tests/signing-key-guard.spec.ts`; comments that stated more than code or tests show now cite the spec that holds
  them, and `tests/firestore-rules-readers.spec.ts` gains the case its rules comment promised. `docs/ux/ux-brief.md`
  says where a security observation goes instead of only that it is out of scope. No `firestore.rules` change.
- The four QA full-review findings scheduled for the two Testing OData routes removed in v3.5.0 are closed by that
  removal (`docs/ROADMAP.md` §14).

### Fixed

- Re-design no longer dead-ends after a decision that builds nothing (decision-flow S1). After a confirmed Keep, Move
  to SAP standard or Retire, Design reads "Not needed" too (before, only Transformation to Delivery did, and Design
  stayed "Not started" with nothing to write), every step without a record says why ("Not needed: Retire builds
  nothing"), and the one action is "Open the decision" with "Done. … no step is waiting" instead of "Open Design" for
  ever. A step that already holds something keeps its own state; an option only chosen reads "Not needed once … is
  confirmed" and the decision stays the next step. Rebuild is unchanged (`lib/redesign.ts`;
  `tests/redesign-way-on.spec.ts`, rendered `tests/redesign-decision-ends.spec.ts`).
- Economics' "Take it to the decision" opens Re-design's decision step directly instead of an old address and a
  redirect, and its condition line says the decision is taken in Re-design, not in Management.
- Testing: writing the scenarios for the starter example Z_MM_PO_APPROVAL could end in an error message (owner report
  24.11.2026), with every server call answered 200. The model filled the input of `run( )` as ABAP Cloud writes it,
  `VALUE zcl_mm_po_approv_logic=>ty_run_selection( … )`, and the declaration check of the model's ABAP Unit class read
  that constructor expression's type as a call of an undeclared static method `ty_run_selection`. The class was
  refused, the repair round was asked to remove a call that was not there, and when that answer was refused too the
  page showed "The ABAP Unit test class does not fit the class under test". Reproduced with the real model: three of
  six answers to the same prompt were refused; all six, and the one the walk stored, pass the check now. A constructor operator (`VALUE`, `CONV`, `CORRESPONDING`, `NEW`, `REF`,
  `CAST`, `EXACT`, `REDUCE`, `FILTER`, `COND`, `SWITCH`) before `class=>name(` now makes the name a type; a call of a
  method the class does not declare is still refused, inside such an expression too (`lib/testing-abap-unit.ts`,
  `tests/testing-abap-constructor-type.spec.ts`). Every project on the ABAP Cloud (RAP) route whose package declares
  its selection type on the logic class shared the path; the Node.js (CAP) route does not run this check.

### Engine 4 (inert until the switch)

- Engine 4 reads like today's map (owner 26.11.2026: readability outranks agreement with the case book; today's map is
  the reference). Contract B7 (`todaysShape`, on in `ENGINE4_CONTRACTS`): a run switch is a condition on its step, not
  a second arm; a call opens a level only where today's does; message codes, authorization objects and `WRITE` lines are
  steps only where today draws one; no empty level, no loop arrow onto its own step; one end per plane where today has
  one; no decision whose arms all meet that today does not draw. An `ELSE`/`WHEN OTHERS` arm no longer carries the
  invented condition `else`/`OTHERS` (the "… or else?" decisions, and what kept B2 from folding). B2 stays on and meets
  its target: 7 technical gateways of 40 on the pinned examples, today's seven. Learn halves: 0 of 387 sources read
  worse than today on any readability measure (were 192); the PO and sales order examples draw today's picture; the
  1,000-line example is 19 levels deep, not 30. Case book: 77.8 % steps / 73.6 % arrows / 6 whole maps, level with
  today (78.2 / 71.4 % / 7); map specs at 3.6.0: 69 of 392 failing (were 115). New: `l6-bench.ts --readability`
  (`engine4-go-live.md`, "Readability first").
- Engine 4 contracts B3 and B4 built, each of B1–B6 a switch of its own (`ENGINE4_CONTRACTS`, inert until 3.6.0): a
  `CATCH` is one error boundary on the step it guards, anchored on the `CATCH`; a failed `CHECK` is a conditional flow
  `NOT ( … )` to the normal end (back to its loop inside one). B1 now keeps a dialog module entry today keys with its
  direction. Learn halves, product map: all but the fold 85.8 % steps / 80.2 % arrows / 30 whole maps, full set
  81.7 / 77.6 % / 14, today 78.2 / 71.4 % / 7 (`scripts/engine4/l6-bench.ts --product`; `engine4-go-live.md`).
- Engine 4 moves to 3.6.0 (owner 25.11.2026): 3.5.2 ships without it; the switch is `ENGINE_READS_360_FROM`. The
  honest basis for 3.6.0 is the product map, not the raw reading both holdouts scored: on the learn halves of waves
  1–3 the map a user would see finds 91.8 % of the steps and 78.9 % of the arrows with engine 4 in today's planes
  (today's engine: 78.2 % / 71.4 %), and 75.9 % / 77.6 % once today's entries and gateway fold are carried over.
  Each of today's map contracts (B1–B6) is listed with what it buys and costs in `docs/design/engine4-go-live.md`.
  Fixed on the way, inert until 3.6.0 unless noted: engine 4 keeps today's labels and facets, a call chain deeper than
  200 routines no longer overflows, and three LOW QA findings (a FINAL check that hung on a cycle of superclasses —
  on the class gap's path in every release —, a superclass attribute receiver, the L0 header).
- Engine 4 go-live work, 25.11.2026: the wave-4 holdout ran once on the frozen reading and passed (all expected
  nodes 89.1 → 95.7 %, business steps 85.6 → 89.5 %; ADR-125 and the 5-point rule), so the switch moves to engine
  3.5.2 (since moved to 3.6.0, below). Engine 4's map now keeps today's labels, which every consumer reads, and a call
  chain deeper than 200 routines is drawn and noted instead of overflowing the stack. The bump itself is still open:
  with `APP_VERSION` at the switch about 290 server-free specs that pin today's map fail (`docs/design/engine4-go-live.md`,
  "The bump").
- Engine 4, owner decisions of 25.11.2026 (after the wave-3 holdout, before the wave-4 holdout): a macro body whose
  `END-OF-DEFINITION` is present ends there, the column rule of ADR-134 Q5 stays for a lost terminator (F29, engine
  4's own reading only; the shipping parse-once reader is unchanged); the engine 3.1.0 flag step is carried into L6
  with the same detail and Business-view label; a decision whose arms only set flags no later decision reads is not
  drawn. Learn halves of waves 1–3: steps 98.4 → 97.9 %, arrows 96.0 → 95.8 %, whole maps 63 → 57 (v1 case book,
  which draws those decisions). Probes: `tests/engine4-owner-2511.spec.ts`; logged in `holdout-log.md`.
- Engine 4 switch, built and gated (inert until `APP_VERSION` reaches 3.6.0; owner 25.11.2026): from engine 3.6.0
  (`ENGINE_READS_360_FROM`, `lib/abap/engine-reads-360-gate.ts`) `buildProcessSkeleton` returns engine 4's process
  reading (L6) in today's `ProcessSkeleton` shape (`lib/abap/engine4-process.ts`, the adapter moved out of
  `scripts/engine4/`), so the Business view's map, the BPMN files, the rules, the business statements and the
  documentation read engine 4 without a change of their own. Rows go back to the source the run signed and statement
  numbers to today's statement reader, node ids follow today's `nd-<statement>-<slot>`, an include that is also an
  object is drawn once. Runs of older engines keep their map (frozen digests unchanged). Dry run on 552 sources: no
  error in any consumer, no misplaced anchor, business statements on the map 7,262 → 8,041
  (`docs/design/engine4-go-live.md`, `tests/engine4-switch.spec.ts`).
- Engine 4.0, L6 external review (inert): an external frontier model reviewed the process reading adversarially; all 30 findings reproduced, 23 worked in (selection-screen checks before START-OF-SELECTION, `RAISE EVENT` into its handlers, `STOP` into END-OF-SELECTION, update-task and `ON COMMIT` registrations no longer drawn as run in place, a routine that never returns ends its caller's path, a way past a run switch, classic exceptions back to a mapping caller, calls inside conditions, whole-table writes as caller changes, and smaller ones). Learn halves: steps 98.2 → 98.4 %, arrows 95.4 → 96.0 %, agreeing cases 60 → 63, no wave lower. The reading is frozen for the one-time holdout run (`docs/design/engine4-external-review.md`).

## [v3.5.0] — 2026-11-24

### Security

- Accepting or previewing an invitation to read a project or a portfolio selection now needs the second factor, as
  every other signed-in route does: a first-factor token of an account with MFA could read the invitation and turn it
  into read access (QA full review of v3.4.0; also prepared as a hotfix for `main` on `hotfix/3.4.1`).

### 3.5.0, the Christmas release (built on `integrate/3.5.0`, 23.11.2026)

The new UX along the accepted mock-ups, every proposal of the UX review of 22.11.2026 taken up (owner, 23.11.2026).

- **One frame for every tool.** Each tool opens under the program's business name with the tool above it, one back link
  to My workspace, one row of tools at every width ("2 of 7" with each tool's state on a phone), one "On this page" bar,
  an answer card with four figures, six provenance chips instead of many, and "Invite to view" for the owner.
- **Tool order Analyze → Economics → Design → Transformation → Documentation → Testing → Delivery** everywhere.
- **Analyze, Management** is a page of its own: "Keep, rebuild or retire?", the analysis' indication (an indication, not
  a decision), distance to clean core with the Level A–D mix, cost from Economics only, risk if nothing changes and what
  we need from you; one button, "Re-design this program".
- **Re-design** (`/project/<id>/redesign`): the six tools after Analyze in order, the program decision as step 2 after
  Economics has priced the options, one button for the next step. Every way on from Analyze leads here instead of
  jumping into a single tool (owner, 23.11.2026).
- **Analyze, IT** is one page, code first: the score and what moves it, the findings that matter most beside their code,
  everything the program touches in SAP, risks for a change and the open technical questions. The workspace page is
  gone: every old project address, bookmark and mail link lands on the matching place in Analyze.
- **Economics** answers first (keeping, the cheapest change, the lowest overall, each with its condition), assumptions
  as chips edited in place, a range chart with keeping as the reference, "How firm is the answer?" in plain words; one
  cost model, the demonstration forecast (payback, ROI) is gone.
- **Design** shows a different page for Business (today's steps marked by your answers), IT (the canvas full width,
  every object with its level and released successor) and Management ("Is the design ready to sign off?").
- **Transformation** answers "What became of the program?", one flow finding → target → object, the code in a drawer
  with every line marked engine or model, one checks table; generating runs inside the page.
- **Documentation** is one page in the order of the Word file, Analyze's process map as Figure 1 on screen and in every
  export, no inputs and no view switch.
- **Testing** answers "Is this program tested?" and always says where the result ran; results by business rule and one
  "Not proven" list replace the charts. **Delivery** answers "Can this program be handed over?" with one table of what is
  proven and what is not; a pack reads "Sealed", never "Handed over", and nothing unconfirmed reads as confirmed.
- **My workspace**: "Continue where you left off" with the map miniature and "In short"; a list on a phone.
  **Profile settings**: one name, sections for profile, sign-in security, AI model, your SAP test system, mail, ending
  the account. One wording for free analysis runs and one size limit (up to 256 KB of ABAP source).
- **Start page and demo**: seven sections, about eight screens on a laptop instead of 21; the first button opens the
  public demo at `/demo` with no account; no old product pictures.
- **Engine 3.5.0** (gated; runs signed before keep what they signed): `PERFORM … ON COMMIT` drawn where the commit runs
  it, `LEAVE PROGRAM` a normal end, `CALL SCREEN` names its modules, `sy-tabix` no return code, `WAIT UNTIL` joins only
  what it waits for, ALV event rows filled after the call no callback, method parameters read in their own interface
  or superclass; an unstamped run reads as the oldest engine everywhere; customer texts give up after 4 s.

### Changed

- One spelling, "Analyze", wherever the product speaks English (owner, 23.11.2026): "Analyze another Z program",
  "Not analyzed yet", "Analyzed", "analyze the object in parts" and every other user-visible "analyse",
  "analysed" and "analysing" in pages, messages, API errors, mails, the whitepaper and `llms.txt`. Addresses,
  ids and stored values are unchanged; the legal texts are untouched, and the engine's own wording in signed
  results ("Not established for the analysed code") stays until an engine release gates it.

### Removed

- **The Testing OData explorer** (owner, 23.11.2026). Its page part had left Testing with ADR-131; its two routes go now:
  `/api/fetch-odata-metadata` (a service's metadata for the explorer) and `/api/test-s4-odata-read` (the entity-set
  check), with `lib/s4-entity-set-metadata.ts` and the specs that held only them. The connection check in Settings
  ("Your SAP test system", `/api/test-s4-connection`) stays as it was. Help, Settings, the access mail, the chatbot
  and the locked-path text no longer promise "one read-only call".
- The charts under the map count FORM and method names apart: a FORM named like a method finds its `PERFORM`
  callers again, and only `PERFORM` calls a FORM (`lib/process-fact-charts.ts`, display only; QA d0f38d1a7bc7).
- The UX review workflow runs on `main` only; started on any other ref, every job is skipped (SEC-35f5c34-01).
- Roadmap: the eight "family" mock-ups accepted by the owner on 15.11.2026 are on `dev` with their decisions and
  3.5.0 items (they had stayed on a side branch): Documentation v2 (ADR-127), Economics (ADR-128, Economics
  before Design in the tool order — recorded, not built), Transformation (ADR-129), Design (ADR-130), Testing
  (ADR-131), Delivery (ADR-132), Profile settings (ADR-139) and Analyze in the family (ADR-140), with one page for
  every reader and one "On this page" bar on every tool (ADR-126); `docs/roadmap/*-next-mockup.html`,
  `documentation-v2-mockup.html`, `analyze-family-mockup.html`; ROADMAP 3.5.0 items (6)–(6i). Documentation only.

### Fixed

- An engine reading gated for 3.5.0 (`ENGINE_READS_350_FROM`); runs signed before keep what they signed (SEC-2026-1005).
- Found while bringing the rendered suite onto 3.5.0:
  - Re-design and Analyze (Business view) show which revision of the process they are on, and a notice when
    another tab moved it; a decision is never dropped silently.
  - Analyze's Management view opens the steering one-pager again, old links to it keep working, and its
    Level A–D marks explain themselves on hover, keyboard focus and tap.
  - Re-design says when a step's model is switched off for your account; Design, Economics and Transformation
    send the decision to Re-design.
  - Usage and ATC data can be added before the first run; open
    questions and "In short" use the one line notation ("line 42").
  - The process map fits a phone again for runs without an engine stamp; no tool page is wider than a 360 px
    phone; a view switch starts the new view at its top; the demo's way back no longer leads to itself.
  - Design's sign-off dialog closes on confirm, and a stored route setting that disagrees with the code is named.
  - Economics keeps every proposal on "Take over all", and a choice's link opens the assumptions editor.
  - Delivery: an Economics not yet priced no longer holds back the audit pack seal (ADR-022).
  - Testing: a result imported from your SAP system reads "imported", never as an engine reading.
  - The whitepaper PDF is rebuilt from the current page.
  - Analyze IT draws the dependency graph again above "What it touches in SAP"; a node or line label jumps to its
    row. The Public-Cloud-Fit card (four buckets) is back, under Technical detail.
  - Switching views with the arrow keys keeps the keyboard focus on the view switch.
  - Projects analysed before signed runs show again what their record does not hold.
  - Re-design: the Need row says again what the process map counts; a link to the decision (`#decide`) scrolls to
    it once the page has loaded; long action links wrap on a phone instead of widening the page.
  - A program name without spaces wraps in the tool title instead of widening the page on a phone.
  - Transformation counts findings, not the places in the code, in "What this generation will use".
  - The BPMN editor in full screen keeps its canvas when the check hints are open, gives the canvas more height on
    a short window, and lets you switch "Technical names" while editing on Analyze.
  - Delivery's Tests part says who stands behind the result on record (imported from your system, or your
    self-declaration).
  - Documentation: the RACI matrix with six role columns fits at 1440 px without scrolling sideways.
  - Design: the "On this page" bar stands above the answer it names first, as in the mockup; on every page with
    that bar, a control brought into view or focused no longer lands under the bar.
  - Analyze IT no longer fails on an old project whose stored usage import or code list is incomplete, and an old
    project with no run names what its record does not hold above the upload.
  - Line anchors read "line 8" in the standard-touch and fit cards too; the Public-Cloud-Fit part uses the current
    edition name; the dependency graph's heading follows its section's level.
  - On a page with the process map, Ctrl+K goes to the map's step search; the project search is the search button
    in the bar.
  - Sign-up with e-mail: the button reads "Create my workspace", the label the sign-up notice names.

### Fixed

UX review of 22.11.2026, the defects that are wrong whatever the 3.5.0 redesign brings (quick wins Q1, Q4, Q6):

- **Delivery says the status, not the kind of coverage.** "The pack's own chain" showed "Decision — Confirmed · your
  statement" and "Receipt — Proven · signed" on a project with no decision and no test, directly above "Nobody has
  confirmed anything on this project yet". Each link now carries the status of this project with one plain line: the
  decision is a statement only once the target is signed off, and the receipt row says it is the model's receipt —
  where the narrative came from — and not a test run. The Audit pack card says whether the pack is sealed yet ("Not
  sealed yet · the first download seals its 13 files"), and the Delivery bundle card says what the ZIP holds now and
  what is not in it yet, instead of promising code, tests and documentation the project does not have.
- **No dead ends.** On Analyze, "No process map yet" no longer offers "Open Analyze", which only opened the page the
  reader was on. Transformation shows "Copy Code" only once there is code to copy. Documentation's progress card no
  longer reads "Nothing more to write — Not written yet." while the SOP and RACI wait for the click; it says the
  process description is done and the SOP and RACI wait for *Generate draft*.
- **The process map on Analyze opens readable on a desktop.** It opened at 42 % on a 1440 px screen, names about
  5 px high. On a canvas from 640 px up it now opens no smaller than 80 % — the floor the other maps read at — from
  the top of the process, and the reader pans; *Fit*, full screen, the walk-through and the Documentation map still
  show the whole level. The phone keeps its 40 % floor.

## [v3.4.0] — 2026-11-23

The engine release. What changes for anyone who analyses a program:

- **Faster analysis of large programs.** The engine reads a source once and every reader shares that reading, and the
  process outline is built in passes that no longer repeat work. Measured on a program of 25,000 lines: the evidence
  takes about 5 seconds instead of 32, the process outline well under a second instead of about 20. This rebuild
  alone changes no result: on the frozen corpus (evidence 330 of 330, process skeleton 1,656) its output is the same
  byte for byte. The new readings below do change results, from engine 3.4.0 on.
- **SAP classes and interfaces are graded.** Every SAP class, interface and exception class a program names, and that
  SAP's files place at level C or D, is now a finding of its own with every line it stands on. Before, almost all of
  them went unmentioned. The data types the code declares with are shown by level in the IT view.
- **An engine fingerprint on every run.** The model card names the exact engine build that read the code, beside the
  version, and the signed run and the audit pack carry it, so a reader can tell which engine answered.
- **Honest coverage for files saved with CR-only line ends or a byte order mark.** Such a file used to be read as one
  comment line: no finding, and a coverage that said "complete". It is now read line by line like any other file.
- **Fewer false findings.** `INSERT REPORT`, `DELETE REPORT` and `READ REPORT` (and their `TEXTPOOL` and `DYNPRO`
  forms) are no longer reported as a critical write to a table called `REPORT`. A constant declared in one
  subroutine no longer decides which table a dynamic statement in another subroutine touches: `DELETE FROM (name)`
  was reported as a critical write to a table the statement never names; it is now listed as not determined. A
  subroutine that declares the name itself, also inline with `DATA( )` or `FINAL( )`, hides a global constant of it.
- Runs signed by an earlier engine keep exactly what they signed: every change above applies from engine 3.4.0 on.

### 3.4.0 — the engine release (owner decision 22.11.2026)
Every reading below is gated by engine version (`ENGINE_READS_340_FROM`, `lib/abap/engine-reads-340-gate.ts`): a run of
an earlier engine rebuilds as it signed, and the v3.2.0 frozen digests are unchanged (330 of 330).

- **The class gap is closed** (ER-03). Every SAP class, interface and exception class a program writes by name and
  SAP's files grade at level C or D is one finding per object, kind `unreleased-class`, listing every line it stands on
  (`lines`). The names come from the L4 reference table, static references only: a name read from a constant, a start
  value or an assignment never becomes a finding (ADR-141, draft). An object another finding already names is said
  there. The finding cites SAP's state, never the A–D letter; it costs no score points and is rework on the ABAP
  Cloud track, named in the route's rationale. Measured on the starter examples and the reference corpus: 4 new
  findings (one starter, two corpus cases), no score and no route moved.
- **DDIC types by level in the IT view.** The data elements, structures and table types a program declares with are
  graded and shown grouped by level, worst first ("DDIC types the code declares with"); not findings, never signed.
- **`engineDigest` on the model card** beside `engineVersion`: a SHA-256 over the TypeScript modules the three engine
  entry points reach (`scripts/engine/engine-digest.cjs` defines the files), computed at build time by
  `next.config.mjs`, signed in the run (`model.engineDigest`) and mirrored on the project's model card and in the
  audit pack's model card and engine metadata, with the release it matches or "unreleased build". A run signed before
  3.4.0 has none and verifies as it was sealed. v3.2.0's digest is recorded after the fact from its release merge.
- **Frozen digests per release, captured in the release workflow**: `.github/workflows/engine-release-capture.yml`
  runs on every push to `main` whose version has no fixture yet (a manual run too, from `main` only: dispatched on any
  other ref the capture and the push job are skipped, QA 8bcde2dc4871), captures the starters, the benchmark learn halves
  and the probes (never the holdout) in a new format 3 that adds the process skeleton, the business statements and the
  engine digest, and pushes the fixture and `lib/engine-releases.json` to the bot branch
  `chore/engine-release-capture`. `tests/engine-frozen-digests.spec.ts` checks every release fixture,
  `tests/engine-digest.spec.ts` the registry against the fixtures. A release recorded after the fact is recomputed
  from its commit in a test of its own; a commit missing from the clone skips only that release locally and fails
  under CI, whose test jobs fetch the full history (QA 92721e404824, c8edce86c25e, 1754b7686e51, 5303a617dcd8,
  ae3f17cccba5, b5af81fb7c3f, 0b53bd088269). The engine-version guard accepts the release replay of
  `frozen-digests.ts#digestOf` only with its own `engine` parameter (QA c68319d48404), and the engine 4 value
  reading's metamorphic test counts an answer that disappears as a violation (QA 7393c7330fbb). The replay's skip
  is conditioned on not running under CI (`CI` or `GITHUB_ACTIONS`) in the skip itself, so it cannot pass vacuously
  there (QA 4ba42a53b0a7). A new capture no longer force-pushes over a capture still waiting on the bot branch: the
  push job fails while `chore/engine-release-capture` is ahead of `main` (QA 03ae7fa40a1e).
- **Input hygiene** (`lib/abap/input-hygiene.ts`): from 3.4.0 a byte order mark is dropped and a lone CR ends a line
  before the engine reads a source, so a program saved with CR-only line ends is read line by line. Before 3.4.0 such
  a program was read as one comment line — no finding and a "complete" coverage; a run signed by an earlier engine
  still rebuilds that way. A `\r\n` line end is left as it is, so no line number of any other source moves. The
  business statements and the map's walk-through read the source the same way when an engine is named
  (`buildBusinessStatements(source, { engineVersion })`, passed by the documentation build and the workspace map), so
  the Business view of a CR-only file no longer loses every statement after its first comment (QA 3813c52d1c6c); a
  call naming no engine — the frozen business digests — reads the source as given.
- **`INSERT REPORT` is no table write**: `INSERT/DELETE/READ REPORT`, `TEXTPOOL` and `DYNPRO` were read as a CRITICAL
  write to a standard table named `REPORT`.
- **A constant closes a dynamic target only in its own scope** (B1 of the engine review of 22.11.2026): the table
  dependencies looked a constant up in the whole source, so `CONSTANTS lv_other … VALUE 'VBAK'` in one `FORM` made
  `DELETE FROM (lv_other)` in another `FORM` a CRITICAL write to VBAK. A constant of a `FORM`, method or function
  module is now seen only there; a global one is hidden in a routine that declares the name itself — a `DATA`, a
  `STATICS`, an inline `DATA( )`, a `FORM` parameter or a method's formal parameter from its `METHODS` declaration
  (QA 7db68ed0ee64: the method parameter was missed, so a parameter named like a global constant still closed the
  target on that constant). A hidden name is never closed by an assignment elsewhere: it stays an open target and
  such a value is only a possible one (pinned for QA 9fdd7c97ca76). The statement
  becomes a `dynamic-target` gap (`readTableDependencies` option `scopedConstants`, passed by the evidence engine and
  its coverage; `tests/engine-340-scoped-constants.spec.ts`). Display readers without the option keep the old lookup.
  A constant of a class (`CONSTANTS` in its definition) is seen inside that class only, where it hides a global one
  of the same name; outside it, it is no global constant (QA 5734c73ebeb0).
- The class-gap finding stands where every other finding stands: at the first line of the statement that names the
  class, quoting the statement as read (no comment), and in line order among the findings
  (`tests/abap-metamorphic.spec.ts` P2 and P3 at 3.4.0). Being one finding per object for the whole file (owner
  decision 22.11.2026), it is exempt from P4's row union like the call graph and the coverage summary: a program
  joined to itself names each object once. P4 asserts instead that the objects of the joined file are the union of
  the parts' objects (for `A + A`, exactly those of `A`), each with both parts' lines.
- **The skeleton builder as typed passes** (engine 4 phase 3, `lib/abap/skeleton/`): `process-skeleton.ts` split into
  passes and its hotspot removed (25k lines: 20.2 s to 0.3–0.5 s), byte-neutral on 1,656 frozen skeleton digests
  (`tests/fixtures/skeleton-v3.2.0-frozen.json`, `tests/skeleton-frozen-digests.spec.ts`).
- The L4 reference table no longer reads a RAP entity alias (`FOR order~set_status`, EML) as an interface.
- The class gap no longer loses an SAP class or interface the program announces with `CLASS x DEFINITION LOAD`, `CLASS x LOAD`, `CLASS x DEFINITION DEFERRED` or `INTERFACE x LOAD|DEFERRED`: an announcement names an object defined elsewhere, so only the source's own `CLASS x DEFINITION` or `INTERFACE x` makes a name local (QA ba12b4543f85; `tests/engine-340-class-gap.spec.ts`).
- The 3.4.0 scoped constant reading of dynamic table names scans a routine once per constant name instead of once per dynamic statement, and not at all for a name no constant carries; same answers (QA 142df2df5404).
- L2 blocks: a module implementation (`MODULE x OUTPUT|INPUT.`) written after dynpro flow logic in the same upload opens its block again; before, every `MODULE` after the first `PROCESS` was taken as a flow-logic call (QA 46b7cc0e1754).
- Engine guard specs: the line-break metamorphic test asserts its input really changed (QA b0dfc6b1aa41); the layer guard rejects a computed `import()`/`require()` (QA e223d01ebdb5) and checks every module under `lib/knowledge/`, subdirectories included (QA 475338d3c389).
- The scaling guard measures the process skeleton and the business statements too, at today's curve (5k → 10k lines) plus a noise margin, so a
  regression fails; both are super-linear today (25k lines: about 19 s and 25 s).

### Engine (3.5.0 line, ADR-133)
- Parse once, wired and proven neutral: `readStatements` reads the engine 4.0 strand's `ParsedSource` and falls back to the 3.x scanner wherever the two could differ; every build reads a source once (the 3.4.0 class gap included: its reference table reads the same `ParsedSource` as the statement reader, QA f73d9d8a7a2b), `containerAt` answers from an index. Signed output does not change (a new frozen-digest fixture for v3.2.0, the v3.0.11 and v3.0.12 oracles, the golden masters, and 52,950 mutated sources in verify mode). `buildAbapEvidence` on 25,000 lines takes 5 s instead of 32 s; a scaling guard keeps twice the input under 2.4 times the time (`tests/engine-scaling-guard.spec.ts`), and frozen digests per release are checked on every run (`tests/engine-frozen-digests.spec.ts`).

### Engine 4.0 strand (inert)
Built beside the shipping engine and wired into nothing apart from the parse-once reader above (ADR-133) and, from engine 3.4.0, the L4 reference table behind the class gap (`lib/abap/sap-class-references.ts`, ADR-141): no run, signature, audit pack, page or route reads the rest (ADR-125).

- Engine 4.0, first step: an own lexer (L0) and statement layer (L1) in `lib/engine4/`, with a table of 237 statement kinds, chain expansion, macros and native SQL as kinds, and `Unknown` isolated to one statement. A shadow comparison against the shipping statement reader over the starter examples and the benchmark learn halves aligns 99.85 % of statements; every difference is explained in `docs/design/engine4.md`.
- Engine 4.0, L2: a block layer (`lib/engine4/blocks.ts`) nests the statements into routines, classes, event blocks and control blocks with their branches, in linear time. It recovers from damage in one place: unclosed blocks are flagged and end where they were ended, an event block ends at the next event or routine, and a lost inner closer is located by indentation. On the clean corpus it matches the shipping block reader on all 2,729 blocks, 1,221 containers and every enclosing chain. On 962 deliberately damaged files it flags the block that lost its closer in 961 cases (shipping reader: 907), and it raises 2 false unterminated reports (shipping reader: 35). Alongside it: aggregate-only `SELECT`s are no longer loop candidates, a `DEFINE` ends a macro body that lost its `END-OF-DEFINITION`, and an unquoted decimal gets a warning.
- Engine 4.0, Phase 0 "parse once", the foundation: `parseSource` (`lib/engine4/parsed-source.ts`) reads a source once and holds its tokens, statements, block tree, the shipping engine's statement view, the literal and comment masks derived from the tokens, and a container index with a constant-time lookup. A shadow proof shows every one of them identical to the shipping readers on all 394 corpus files (18,257 statements, every line's container). Producing all of it takes 4–8× less time than producing the same products the shipping way. The shipping statement reader reads it since the wiring above (ADR-133).
- Engine 4.0, L3 upload layout: `lib/engine4/layout.ts` reads the files of an upload — one paste, several files, an abapGit folder, or a joined project source cut back at its markers — into programs, function groups, function modules, classes and interfaces with their parts, the order SAP reads them in, the includes that are missing, and the macro names every part sees (an HR program's `RP_PROVIDE_FROM_LAST` included). On the starter examples and benchmark learn halves it reads all 394 files (the shipping join leaves 86 out) and recognises every macro call; every difference from the shipping upload path is categorised in `docs/design/engine4.md`, which also gains an inventory of the engine's knowledge sources and how engine 4 will consume them.
- Engine 4.0, real-code sample: L2 was run over 312 ABAP files and 174,591 lines that stay outside the repository. 300 of the files come from 17 MIT and Apache-2.0 repositories; the other 12 are owner programs. L2 reports no false unterminated block; its one report is a real typo. The shipping block reader reports 166 false ones. The shadow scripts take `--corpus <MANIFEST.json>`, and the damage shadow counts apart the flags an engine already gives on the undamaged file. `docs/design/engine4.md` records the numbers and the evidence on open questions 5 to 9, with a recommendation for each.
- Engine 4.0, L4 first step (inert): a reference table (`lib/engine4/references.ts`) lists every SAP object a program points at — classes, interfaces, exception classes, types, tables, function modules, message classes, authorisation objects, transactions, programs, transformations, type pools — with its line, its use and how the name was found; a dynamic name (`CALL FUNCTION lv_fm`, `FROM (lv_tab)`) is resolved where the source sets it on the straight path or as a constant, and otherwise lists every value the source writes. A shadow against today's evidence confirms a reviewer's finding: of 925 class, interface and exception references in the corpus, today's findings name 7. Also designed: a statement ledger that makes `coverage.complete` provable (`docs/design/engine4.md`).
- QA review of the v3.4.0 candidate (inert modules, no signed output moves): a dynamic `PERFORM (name)` the value reading fixes to a FORM the source does not define is an unresolved edge, so reachability is no longer called certain (`calls.ts`, QA 365a3f83ed04); a receiver that is a class attribute resolves to its own class's attribute type before another class's of the same name (`calls.ts`, QA f4b1eb13816a); without a reference table the ledger reads `INSERT`/`UPDATE`/`MODIFY`/`DELETE` as `unknown` instead of guessing a database write (`ledger.ts`, QA 1fa0b4ed2e9e); `ParsedSource.maskNonCode` masks a literal with an astral character to its full length, as the shipping mask does (`parsed-source.ts`, QA 188cda29e6b5), and so does the mask of each statement (`compat.ts`, QA e495a5d09166). `abapGitName` types its result with the full object-type union (QA 538c8a806453). The headers of `index.ts`, `compat.ts`, `values.ts` and two specs no longer call modules on the product path inert (QA 63fec651e2e9, 88ca06da5ca3); the layer guard reads subdirectories of `lib/engine4/` and every module the product reaches (QA f080c61f61d4). Code comments under `lib/` say what the code does and cite no finding fingerprint, so the comment hygiene guard holds again (a round-1 comment in `statement-reader.ts` had broken it).

## [v3.3.0] — 2026-11-23

My workspace offers two products, Analyse and Re-design, and a returning account sees its programs as tiles. The
privacy policy 1.4 takes effect with it. Engine 3.3.0 carries two readings of the engine review of 22.11.2026
(ER-01, ER-02), gated from 3.3.0: a run signed before 3.3.0 keeps what it signed; a run signed by engine 3.3.0
carries them, so some of its findings and its coverage differ (see Fixed). How runs are signed and what the audit
pack holds do not change. With it: the 3.2.0 rules deployed, the privacy policy 1.3 notice sent, the weekly secret
scan green again.

### Added (3.3.0 — My workspace, two products; integrated on 3.2.0)
- 3.3.0, step 1 (ADR-123): a new account's My workspace offers two equal products. "Analyse it" holds the
  two starts side by side, the example and your own code, with what an analysis costs. "Re-design it" shows its six
  tools, says it is not counted against your runs, and starts with "Re-design an example end to end": the example's
  analysis runs, then Design opens on it. The intent stays in this session's memory and is never stored. Nothing
  says "optional" any more. After the demo, a banner continues it ("Run Z_MM_PO_APPROVAL yourself"). The slice of
  the demo map left the page, so no bpmn-js loads on My workspace.
- 3.3.0, step 2 (ADR-123 (5), W11): the project summary every signed run has written since 3.2.0 (AB-14c) is what
  the tiles read — the map's top level as compact geometry, its number of elements, the run's score, recommendation
  and the process's business name. The own rows of My workspace (`GET /api/workspace-rows`) now carry each project's
  tile, computed on the server like the row itself: still no source code, no artefact and no model text
  (`lib/home-rows.ts`, `tests/home-rows.spec.ts`).
- 3.3.0, step 3a (ADR-123 (4)): a returning account sees its programs as tiles in three sections. "Next step" holds
  the page's one filled button and a line for another program that waits. "At a glance" shows five count tiles from
  three programs on; they are the filter, and they count changes in the last 7 days. "Your programs" gives each
  program a tile of one size: its map as a thumbnail, three facts (steps, clean core score, decision), and a line for
  Analyse and for Re-design, each with one action. A decision other than Rebuild reads "Not needed — decided: …"
  (W5). "Read as Business · IT · Management" only marks one fact (W9); the analysis opens as always, because privacy policy 1.4 says the view decides nothing else. The home
  list of 3.2.0 (AB-14b: tabs, "Needs your attention", the Figures switch, the two doors) is the list mode, one click
  away; its levels and rules are read per row in that mode only. The last tile and
  "Analyse another Z program" start the next analysis. Lens and mode are remembered by this browser only
  (`cc.workspace.lens`, `cc.workspace.mode`). The example gallery and the sharing card moved behind the start panel
  and "Sharing".
- 3.3.0, step 4 (ADR-123 (5)): My workspace no longer renders the old dashboard while the profile loads. It shows
  its own frame at final sizes, and the account shell holds a screen-high place while it waits for the sign-in
  answer, so the footer no longer jumps. The old dashboard moved to `app/(app)/dashboard/LegacyDashboard.tsx` and
  loads only for the accounts that get it (suspended, being activated, no profile yet). The invite dialog loads on
  first use. Measured on production builds against the emulators, before (integrate/3.2.0) → after, 1440 / 390:
  CLS 0.52–0.99 → ≤ 0.007; JavaScript decoded 4.8–5.0 MB → 2.9–3.7 MB (transferred 1.25–1.57 MB → 0.93–1.19 MB);
  bpmn-js on a new account's page yes → no; first tile or start card 120–300 ms in both (local emulator).
  `tests/workspace-performance.spec.ts` measures it and runs unchanged against a checkout of the release before.
- 3.3.0, owner answers of 14.11.2026 (ADR-123 (7)): a program tile is titled with the business name of its process —
  the title line of the source's header as the engine reads it from engine 3.0.21 ("Emergency purchase approval"),
  never a model's answer — with the project's name small below it; without a title line, or where both are the same,
  the project's name is the title, said once. The name travels in the server-written project summary
  (`processTitle`); `scripts/backfill-project-summary.ts` also gives an earlier summary its name. Delete and Invite
  still name the project. The unused slice of the demo map is gone (`lib/home-map-slice.ts`,
  `components/process-map/MapSlice.tsx` and the cut `lib/bpmn/slice.ts` only it used, with the export's `view`
  hook). The stored lens, mode and demo mark are read hydration-safe instead of in a `useState` initialiser. The two
  storage keys stay; `PRIVACY_PENDING_STORAGE_KEYS` in `lib/workspace-prefs.ts` registers them for the Privacy
  Policy's list until the lawyer's text names them (privacy texts not changed here).
- Privacy policy 1.4, built word for word from the lawyer's statement 20c (E4: "1.4 with 3.3.0: the workspace keys,
  E2, E3"). Section 7 names `cc.workspace.lens` and `cc.workspace.mode` in the wording of document 20, 2.1/2.2
  (approved in E1), right after `cc.workspace.analysis.read`, and closes the local-storage list with the E2 sentence
  that the view says nothing about the reader's role. Section 3 appends the E3 sentence on the project summary,
  with the title line (the summary carries `processTitle`). The head carries document 20's change note 2.4. Archived
  at `/datenschutz/versions/1.4` and `/1.4/de` (`docs/privacy/1.4*.md`, digests in `lib/legal/privacy-versions.ts`);
  1.1 to 1.3 render byte for byte as archived. The sign-up box now takes version, date and address from the version
  record. The date is one constant, `PRIVACY_14_DATE_ISO`: 23.11.2026, the release day of 3.3.0.
  `PRIVACY_PENDING_STORAGE_KEYS` is empty and the storage register marks both keys as named. No notice mail
  (20c E5).
- The project summary never outlives the source it was taken from (lawyer, statement 20c E3 (4)). `POST
  /api/runs/create` removes the previous run's summary in the same transaction that writes the new source and active
  run, then writes this run's summary whole; a failed write leaves none (the separate clean-up after a failed write is
  gone). `firestore.rules` lets a browser change `legacyCode` only on a project without a summary and without a signed run, and `summary`
  stays off the client allowlist. No app path writes the source of an existing project from the browser; the rule
  closes the door the allowlist still left open. Recorded as pending in `docs/registers/rules-deployment.json`: the
  rules go live **before** the 3.3.0 code (lawyer). Specs: `tests/project-summary.spec.ts` (server-free),
  `tests/firestore-rules-field-validation.spec.ts` (emulator).
- 3.3.0, owner decisions of 22.11.2026: the list mode and the tiles now say the same thing.
  - "Needs attention" has one meaning in both places: the code changed since the analysis, or the program was not
    analysed yet. Before, the count tile said 2 and the list's "Needs your attention" box said 1, because the box
    counted changed code only. The box, its Status filter and the count tile now use one predicate,
    `needsAttention`/`attentionOf` in `lib/workspace-tiles.ts`. Each row of the box still names its reason.
  - Each program's next step has one source, `programNextStep`/`programNextLink`. The tile's actions, the list's
    Next step column and the Next step card's button all read it. A signed program reads "Re-design this program" in
    the list too (before: "Nothing open"). A retired one reads "Open the decision" with "Not needed — decided:
    Retire" under it. A re-design under way reads "Continue: Testing".
  - On a new account's Analyse card, the recommended example's text is clamped to three lines from 601 px on, as in
    the mock-up, so the Re-design card beside it has no empty band at 1440.
  - Map thumbnails have one maximum scale (`thumbDisplayViewBox`, at least 600 × 500 BPMN units, the mock-up's
    reference density). A small map is drawn centred at that scale, so twenty steps folded into four sub-processes
    no longer show as four boxes the size of the tile. Large maps still fit their frame.
  - Specs: `tests/home-rows.spec.ts`, `tests/workspace-tiles.spec.ts`, `tests/home-list.spec.ts`,
    `tests/workflow-phases-guard.spec.ts`.

### Operations
- The 3.2.0 Firestore rules are deployed and verified on every database (16.11.2026,
  `docs/registers/rules-deployment.json`); the TTL on `erased_accounts.expiresAt` is active and
  `scripts/retention-verify.ts` passes.
- The one-time privacy policy 1.3 notice was sent on 22.11.2026 with the owner's go, to 68 accounts in two runs
  (40 + 28, none failed). The scheduled send of 16.11.2026 had been switched off because nobody could supervise
  it; since then two accounts had joined, so the guard on the recipient count stopped the first attempt and was
  re-run with the current count.
- The weekly full-history secret scan (`security-ci.yml`, gitleaks) was red on `main` since 12.10.2026 on eight
  false positives, no leaked secret: a fake token in the redaction spec, a local perf placeholder, two camelCase
  keys and public SAP interface names in the synced catalog. Each is allowlisted in `.gitleaks.toml` by rule, path
  and shape, not by fingerprint.
- The SAP identifier sync of 16.11.2026 is merged: no identifier added or removed, only timestamps, the SAP docs
  source revision and its attribution links.
- The UX review agent runs on `openai/gpt-6-luna-pro` instead of `openai/gpt-6-luna` (owner request 22.11.2026):
  the same price per token, image input, the same parameters.

### Planned
- An external review of the engine was reproduced claim by claim and scheduled as ER-01 to ER-07
  (`docs/ROADMAP.md`): two defects, fixed in this release (ER-01, ER-02, see Fixed), a reference inventory and a statement ledger for engine 4,
  curated exit successors, a behaviour diff with the 3.5.1 quality row; abaplint at analysis time declined.

### Reviews
- Security audit of v3.2.0: SEC-2026-992 to -999 refuted; SEC-2026-1000 and -1001 scheduled for the next
  patch, SEC-2026-1002 for the next rules deploy (`docs/ROADMAP.md` §12).
- QA full review of v3.2.0: the one high finding refuted; the QA review of 72ff92919908 recorded.

### Fixed
- Engine 3.3.0 (ER-01, gated from `ENGINE_READS_330_FROM`, `lib/abap/engine-reads-330-gate.ts`): a string template
  whose embedded expression `{ … }` spans lines, with a `"` in the template text of its last line, no longer swallows
  the rest of the source. The statement reader under the findings, the table dependencies and the coverage started
  its comment scan afresh on every line, took that `"` for a comment, lost the closing `|` and its period, and read
  the rest of the file as one statement: the coverage reported no gap and `complete: true` over code no rule had
  read. The comment scan now carries the literal state of the line before (`tokenize`, `multiLineTemplates`). A run
  of 3.2.0 or older keeps what it signed (`tests/engine-reads-330.spec.ts`).
- Engine 3.3.0 (ER-02, same gate): a dynamic `CALL FUNCTION name` whose name the source closes — a constant, a
  `DATA … VALUE '…'` the source never names again, or a literal or constant assigned on the straight line right
  before the call — is read as the call of that module (`lib/abap/dynamic-call-resolution.ts`): the catalog answers it
  as it answers a literal call, its findings stand at the call, and it is no `dynamic-invocation` gap. The ALV,
  frontend-file and SAPoffice findings no longer stand on the `CONSTANTS` line while the call itself is listed as not
  determined. A reassignment in a branch or loop, a parameter, a second declaration, any other mention of the
  variable, a structure component or a `DESTINATION` keeps the call dynamic. Reference corpus: CC-006 and CC-011 now
  agree on the level when measured at 3.3.0 (`KORPUS_ENGINE_VERSION=3.3.0`; `tests/helpers/korpus-comparison.ts` now
  passes that version to the evidence too); `tests/korpus/baseline.json` strikes the two entries with the version
  bump. `SELECT … FROM (lv_tab)` with `DATA lv_tab … VALUE '…'` is read by another resolver
  (`readTableDependencies`) and stays a `dynamic-target` gap.
- QA review of 6cbb4fd5d133, round 1. The project summary a signed run writes after its commit is written only while
  that run is still the project's active run (`writeProjectSummary` in a transaction): two runs of one project could
  commit one after the other and write their summaries in the other order, leaving the earlier run's summary under
  the newer run's source (ddce067b4191; lawyer, statement 20c E3 (4); behavioural test in
  `tests/project-summary.spec.ts`, 5dfd492bd01d). `firestore.rules` also refuses a browser's `legacyCode` change on a
  project with a signed run (`activeRunId`), not only on one with a summary — a failed summary write leaves a signed
  run without one (1d658b69a3d6; emulator test in `tests/firestore-rules-field-validation.spec.ts`). The pending
  record in `docs/registers/rules-deployment.json` carries the new text; the rules still go live before the 3.3.0
  code. The workspace's lens and mode controls answer the arrow keys with one tab stop, as a radio group does
  (9c44faece6d3). `homeAnalyseCostLine` says the start tile's line through `wsQuotaLine` (e88165b56339). Tests:
  `full-pipeline` requires an actionable, enabled start again, not the tiles container (92ba4ba017dc, 38a985dd8002);
  the rendered workspace spec requires both products' starts enabled, a 16 px side gutter, and that Design opens on
  the same project whose run is signed (33418c4b3b46, 89dc729101ad, afa4774ce08d); the affected-rendered fixture
  keeps the dashboard route beside `LegacyDashboard.tsx` (35ee16103b6a); `tests/workspace-performance.spec.ts`
  reports CLS by session windows as web-vitals does, and transferred JavaScript by `transferSize` only, with the
  compressed size its own figure (03a0ca726c01, f9ba67e85085). The step-4 figures above were taken before that
  change: their CLS summed every shift (an upper bound of the standard figure), and their "transferred" sizes
  counted a cached script's compressed size.

### Under investigation
- An owner report of 16.11.2026: after the footer link "Tenant Security" on the landing page the product shell
  can look half signed in. Not reproduced yet for a signed-out visitor (production) or a signed-in account
  (emulator); the fix goes into the next patch once the state that shows it is known.

## [v3.2.0] — 2026-11-16

The Business page is complete. Every new engine reading is gated from 3.2.0: a run signed before 3.2.0 keeps what
it signed; a run signed by engine 3.2.0 carries its readings, so some of its findings differ (see Engine 3.2.0 and
Fixed). How runs are signed and what the audit pack holds do not change.

### Added
- A register of every browser storage key the app writes (`lib/storage-keys.ts`): area, what it holds, its purpose,
  its lifetime and whether privacy policy section 7 names it. `tests/storage-keys-register.spec.ts` reads every
  `setItem` / `removeItem` in `app/`, `components/`, `hooks/` and `lib/`, follows the key through constants, imports,
  key functions, object properties and parameters, and fails on an unregistered key, a key it cannot follow, a
  registered key nothing writes, and a register that disagrees with section 7. Privacy policy 1.3 names every key
  written today.
- Privacy policy 1.3 of 16 November 2026, in force from this release: the passages of the lawyer's document 21,
  approved unchanged, word for word in German and in the same meaning in English — section 9 "Server logs & usage
  figures" describes the weekly usage report; sections 2, 5 and 6 refer to it (data you provide, the right to object,
  legal basis and a 24-month retention); section 7 adds `cc.processMap.outline.page`, `cc.analyze.walked.…`,
  `cc.analyze.nextHidden.…`, `cc.analyze.toolOpened.…`, `cc.auth.signedIn` and `cc:design-skip-questions:…`. The
  change note at the top points to 1.2, which stays published at `/datenschutz/versions/1.2`; 1.3 is archived at
  `docs/privacy/1.3.md` / `1.3.de.md` with its digests, the sign-up box names it, and the consent record stores `1.3`
  (`lib/legal/privacy-versions.ts`, `tests/legal-names-wording.spec.ts`).
- An objection to the usage figures (privacy policy section 9) can be recorded: an account that objects by e-mail is
  marked by the operator in the Admin Console (`usage-report-objection-on` / `-off`, an audit row in the same batch),
  and from the next weekly report on its account, runs, projects and mails are left out of every figure. The marker
  `users/{uid}.usageReportObjectionAt` is written by the Admin SDK only — firestore.rules already deny it to browsers,
  so no rules deploy is needed — and goes with the profile when the account is erased
  (`tests/usage-report-objection.spec.ts`).

### Changed
- The walk-through runs on the Analyze page itself: a card beside the map on desktop, above it up to 1100 px. It
  ends in two equal endings, "Re-design this program" and "Analyse another Z program", with "What you can do next"
  below them, hidden per project in the browser only. A later tool clicked before the walk-through shows a soft
  hint; nothing is locked (AB-4, ADR-118).
- Full screen on the Business map: one bar to find a step, zoom, fit and the overview map; editing behind an "Edit"
  toggle, saved as a revision; the walk-through and the code in a side column. Not editable on a phone (AB-5, ADR-119).
- The text around the map replaces the first insights in Business: what the program does, how it runs, why it
  exists, who is involved and questions for the business, every sentence with its line; the AI mark only where a
  model wrote (AB-6, ADR-116).
- Two charts below the map, "How a case can end" and "What it changes, what it only reads", counted from the
  engine's facts (AB-7, ADR-117).
- The browser keeps only *that* the walk-through of Analyze was finished or its hint dismissed
  (`cc.analyze.walked.<id>` holds `1`), no longer the day. A return visit reads "Welcome back · you walked through it
  before" without a date. An entry with a day from an earlier build still counts as walked (privacy policy 1.3,
  owner decision 15.11.2026).
- Without sign-in, a page that failed to load a chunk after a release writes nothing to the browser (privacy policy
  section 7: no session storage before sign-in). The reload-loop guard `cc_chunk_reload_at` is written to session
  storage only when the signed-in hint is set; for everybody else the browser's own Navigation Timing record is the
  guard — a document that came from a reload does not reload again, so a build that keeps failing stops after one
  reload and shows the new-version card (`lib/stale-build.ts`, `tests/stale-build-signed-out-storage.spec.ts`; the
  storage register now says "signed-in").
- The weekly usage report holds only what privacy policy 1.3 names (owner decision 15.11.2026: trim the report to
  the text). Gone from the report, the stored snapshot and the mail: the count of accounts with their own model key,
  distinct analysed programmes, the all-time totals of runs, used and granted units, and the list of analyses per
  newly activated account — no per-account figure at all. Kept: new, active and newly activated accounts, runs,
  projects and used units for the week and the week before; accounts in total, never started and at their limit; the
  delivery counts. Snapshots stored before keep their old fields; nothing reads them and nothing is migrated
  (`tests/usage-report-trimmed.spec.ts`, `docs/DATA-RETENTION.md`).
- Mail opens and clicks are not recorded. Tracking is off in the mail provider's account; an open or a click that
  arrives at the webhook anyway is acknowledged and dropped, neither delivery record stores it, and the weekly usage
  report counts delivery only ("Zugestellt", no "geöffnet"). An older record whose status is an open or a click
  counts as delivered (`lib/mail-status.ts`, `tests/mail-engagement-not-recorded.spec.ts`).
- The weekly usage report's snapshots (`usage_reports`) are kept 24 months after the week they cover, no longer
  without end: each carries `expiresAt`, a Firestore TTL policy deletes on it and `npm run retention:verify` checks
  that policy; `scripts/backfill-usage-report-expiry.ts` dates the snapshots stored before (one-off, dry run first).
  The TTL policy and the backfill are run by the owner (`docs/DATA-RETENTION.md`,
  `tests/usage-report-retention.spec.ts`).
- Home page v2 part 2 (AB-14b): My workspace lists every project up to 2,000, not the newest 25; past 2,000 the list says
  that only the first 2,000 are shown (QA
  `c559b61a9b31`). The own rows come lean from `GET /api/workspace-rows` (Admin SDK, behind the second factor),
  without source code; search, filters and sort run over all of them. Four columns: Project, Status, Next step, Last
  change. The status words are *No code yet*, *Not analysed yet*, *Analysed*, *Re-design under way* (with "N of 6
  steps done" and a small six-step bar), *Re-design done*, *Handed over* (H-O3). An analysed project has nothing
  open; re-design is never offered as a next step. Dates read "6 Nov 2026" (H-O10). Tabs: My projects, Shared with
  me, Invitations sent; the Sharing card lives in them. "Needs your attention" appears only with a reason (the code
  changed, the design no longer matches the analysis, a test run failed), with at most three projects. Filters
  appear from ten projects on. A "Figures" switch shows lines, findings, levels, score and rules, for the page view
  only: nothing is stored in the browser (owner decision 15.11.2026). The demo and the examples are two doors below the
  list. A run from a row only starts through a confirmation dialog with its cost and model. The free runs show as
  small marks in the shell, and `/dashboard` ends in the one-line footer. The row menu has no "Open project".
- The data of the Continue card (AB-14c, stored, not shown): every signed run now writes "In short" (the
  engine's "What this program does", each sentence with its line, no model) and the project summary with the map
  miniature (taken unchanged from the 3.3.0 branch, ADR-123) onto the project, through the Admin SDK, outside the
  signed run and the audit pack. `firestore.rules` gains only the summary's type line (pending, deployed by hand).

### Removed
- The session mark `cc.auth.redirectPending` and the landing's redirect sign-in check behind it. Nothing ever set the
  mark — the Google button opens a popup — so `markRedirectPending` was a write path nobody called, and the check in
  `LandingModals` never ran. Gone from `lib/auth-hint.ts`, `components/landing/LandingModalsLazy.tsx`,
  `components/LandingModals.tsx` and the storage register; `tests/public-no-google-before-signin-guard.spec.ts` now
  holds that no sign-in goes by redirect and nothing asks for a redirect result.
- The "Your turn" card of My workspace (`YourTurnCard.tsx`), the demo as the first row of the list, and the example
  gallery under the list (AB-14b). "Needs your attention" and the two doors take their place.

### Engine 3.2.0 (gated from 3.2.0; a run signed earlier keeps its map)
- A call the source cannot resolve statically (an interface reference with several implementations, a redefined
  method) names its candidates, and each implementation no other call reaches is drawn as an entry of its own
  instead of vanishing from the map (ADR-120).
- An entry that runs inside the program's run starts with the event handlers registered there, so a RAISE EVENT
  runs its handler's steps; MESSAGE and TYPE are read in any case.
- CALL BADI and CALL CUSTOMER-FUNCTION are calls into an enhancement outside this source.
- Interface calls are resolved to the implementations the program itself defines (AB-15b, ADR-120 item 5,
  `lib/abap/class-hierarchy.ts`). The engine now reads the reference's type where the program writes it: the
  declaration in the routine or event block of the call, a factory method's return type, a loop over a table of
  references, interfaces that include other interfaces, inherited implementations. An abstract class is never the
  object's class. One implementation is the call's target; a type the program does not define changes nothing.
- A call that can reach two to four of these implementations is drawn as its alternatives: a gateway named as the
  call, with one call activity per implementation, conditioned on its class. Each implementation stays drawn as a
  beginning of its own. A call with more stays the opaque call that lists its candidates. A call typed only by the
  method name never gets alternatives. Process benchmark, learning halves only: wave 3 84.4 % → 85.1 % of
  comparable nodes (OO 84.1 % → 85.0 %); waves 1+2 unchanged at 87.2 % (BERICHT §8.1).

### Fixed
- Own-code upload: an include that holds a local class (`CLASS lcl DEFINITION DEFERRED.`, a local definition and
  implementation, `LOCAL FRIENDS`) stays an include. Before, it was taken for a class of that name: a TOP include
  blocked the upload as a second program, and its includes counted as not uploaded. Only `CLASS … DEFINITION PUBLIC`
  names a global class now, as `INTERFACE … PUBLIC` already did. Upload only; signed runs do not change.
- Own-code upload: a local class whose header names something in a `/PUBLIC/` namespace
  (`INHERITING FROM /public/cl_base`) is no longer taken for a global class; only `PUBLIC` as a word of its own counts.
  Upload only (`tests/include-local-class.spec.ts`).
- A credential assigned from a backtick literal or a string template (`DATA(lv_password) = |…|`) is redacted from finding snippets, titles and details, like a single-quoted one; a template goes whole, embedded expressions included. Engine reading from 3.2.0 (`ENGINE_READS_320_FROM`): it changes signed findings, so a run of 3.1.0 keeps what it signed (QA full review of v3.1.0, 25ecb183cbf5).
- A function-module name copied into a variable no longer counts as called when the variable is overwritten on the straight line before any call (`lv_fm = c_gui. lv_fm = c_other. CALL FUNCTION lv_fm.`); a branch or loop in between keeps the reading before. Engine reading from 3.2.0 (QA full review of v3.1.0, bb4c536fe4fd, 5298757260c1).
- The map's full screen on Analyze, Business is announced as a modal dialog (`aria-modal`), so a screen reader stays
  inside it; Escape still leaves it, and a dialog opened over it still takes Escape first (`components/cc/modal.ts`).
  Tab no longer leaves it either: the edges of the Tab loop counted the map's nodes, which Tab skips, so a Tab from
  the map's one focusable node went out to the page behind (Tab and Shift+Tab walked in the rendered
  `tests/analyze-fullscreen.spec.ts`).
- Engine 3.2.0: a call matched by the method name alone (`DATA(go) = zcl_factory=>get( ). go->run( ).`, a field
  symbol typed `any`) no longer makes the implementations here that share the name beginnings "candidate of" it; its
  object may be of a class outside this source. The call stays opaque and still lists them, as in 3.1.0
  (`tests/engine-reads-320.spec.ts`). The benchmark figures above were measured before this change.
- The read of every own project behind My workspace is budgeted: 120 reads an hour per account (was 600), and the list
  reads again on coming back into view at most every 30 seconds (`app/api/workspace-rows/route.ts`,
  `components/workspace/WorkspaceListReport.tsx`, `tests/home-rows.spec.ts`).
- A row run in My workspace stops right after its project read when it was cancelled or the list was left meanwhile,
  instead of setting the run up and letting the analysis stop on the cancelled signal
  (`components/workspace/WorkspaceListReport.tsx`, `tests/home-rows.spec.ts`).
- Every full screen of the map is a named modal dialog that keeps Tab inside — in Documentation, the workspace and the
  demo too, not only on Analyze (`components/process-map/BpmnCanvas.tsx`; rendered
  `tests/documentation-map-controls.spec.ts`).
- The walk-through resumed at a later station opens there also when its tour is read after the card opened; before, it
  fell back to the first station (`components/workspace/ProcessTour.tsx`, `tests/analyze-tour-inline.spec.ts`).
- `npm run retention:verify` fails when the policy file loses the row of a retention TTL policy (`usage_reports`,
  `erased_accounts`) or names another field in it, instead of passing without checking that policy
  (`scripts/retention-verify.ts`, `tests/retention-verify.spec.ts`).
- A saved drawing's refresh of the project summary that arrives late no longer puts an older revision's thumbnail
  over a newer one (`lib/project-summary-server.ts`, `tests/project-summary.spec.ts`).
- A chart row under the map lights only the steps of its own routine: where two classes implement a method of the
  same name, a write in one no longer lights the callers of the other; an instance call that could reach either
  lights neither (`lib/process-fact-charts.ts`, `tests/process-fact-charts.spec.ts`).
- My workspace reads a row's levels and rules again after any edit of its source, also one that keeps the source's
  length: the row's key now carries a short fingerprint of the source, never the source (`lib/home-rows.ts`,
  `tests/home-rows.spec.ts`).
- An edit of the map asked for on one project no longer opens the editor on the next project the same page shows: the
  request is held for the project and source it was made on (`components/process-map/ProcessMap.tsx`,
  `tests/process-map-draft-identity.spec.ts`).
- The walk-through on the page keeps its place and the keyboard when the map is re-read with its AI names: the tour
  was dropped until it was read off the new map, so the card lost the focus and the arrow keys pressed in that moment
  went nowhere. A re-read that changes only names keeps the tour (`lib/process-map-identity.ts`,
  `tests/process-tour.spec.ts`; rendered `tests/analyze-tour-inline.spec.ts` with a key).
- A chart row pressed under the map stays lit when the map is re-read with its AI names: the map was announced as
  gone and then as new on every re-read, which dropped the light and the "Showing: … · Clear" line within seconds for
  an account with a model key. A new map now replaces the old one directly and keeps a spotlight whose elements it
  still holds (`lib/process-map-spotlight.ts`, `tests/process-fact-charts.spec.ts`, rendered
  `tests/analyze-fact-charts.spec.ts` with a key).
- The map's compact level path (the phone's full-screen bar) no longer gives the visually hidden levels above a Tab
  stop: the focus could land on a link nobody could see. A screen reader still reads them; the keyboard goes up by
  the way up (`components/process-map/ProcessBreadcrumb.tsx`, `tests/analyze-fullscreen.spec.ts`).
- A credential assigned from a string template is redacted whole however its embedded expressions nest: a template
  inside `{ … }`, or a `}` or bar inside a literal of the expression, no longer ends the redaction early and leaves the
  rest of the secret in the snippet. The value is now read by a small scanner instead of one pattern; an empty first
  literal (`'' && |secret|`) opens the chain like any other and does not end it unredacted. Same engine
  reading from 3.2.0; a run of 3.1.0 keeps what it signed (`tests/qa-full-c23d6ca.spec.ts`).
- A credential assigned from literals joined by `&&` or `&` (`lv_password = |abc| && |def|.`, backtick or quoted
  parts alike) is redacted whole; before, only the first literal went and the rest of the secret stayed in the
  snippet. Same engine reading from 3.2.0 as the redaction above; a run of 3.1.0 keeps what it signed
  (`tests/qa-full-c23d6ca.spec.ts`).
- A credential name written inside a literal is no assignment: in
  `CONCATENATE 'https://api.example.com/x?token=' lv_token INTO lv_url.` the 3.2.0 redaction above took the quote
  closing the literal for the opening of a value and redacted the rest of the line. Found by the version bump to
  3.2.0, before any run was signed with it; 3.1.0 never read the line that way (`tests/credential-redaction.spec.ts`).

### Security
- Two hardening items from the audit of v3.1.0, SEC-2026-979 and SEC-2026-980, in `firestore.rules` and the account
  erasure, with a short-lived erasure marker (`erased_accounts`, two hours, TTL on `expiresAt`). Needs the manual
  rules deploy and the TTL policy on `erased_accounts` (`docs/DATA-RETENTION.md`) on release.


## [v3.1.0] — 2026-11-15

Analyze opens business first. Every new engine reading is gated from 3.1.0: a run signed by an earlier version reads as before.
Signed runs and the audit pack do not change.

### Changed
- Roadmap: My workspace becomes two equal products, Analyse and Re-design, with program tiles for returning
  accounts, as release 3.3.0 before 3.5.0 (owner decision 14.11.2026, ADR-123).
- Roadmap: the engine and benchmark part of 3.5.0 (honest measurement, benchmark v2, parse once) and the way to
  engine 4.0 after 3.5 (own lexer, symbols and dispatch, typed passes, side-by-side switch; owner decision 14.11.2026).
- Benchmark v2 decided: the expected answers follow DESIGN.md §5.8, honest denominators and a reader score; wave 4 of
  legacy Z transactions within 50 EUR; abaplint only as an offline oracle (ADR-124).
- QA: a manual slice can ask for a backlog budget (up to 45 batches under $4) for one range too large for ten; its job may run 120 minutes instead of 30.
- A project opens in Analyze, Business. The process map is the page, and the map starts within the first screen at
  1440 × 900. Its tools sit in the canvas's own row, and what describes the map sits under it. With one code panel
  open beside it, the canvas stays wide (plan AB-2, ADR-109).
- Step names come from the code's facts at once. Checked AI names replace them visibly, with a status line
  (AB-1, AB-3, ADR-108). The tour's map, the main map and its step list show the same names.
- The paced build-up at the start is retired. The first insights stand in their end state below the map.
- The workspace page keeps only the IT and Management views. The demo opens at `/demo/analyze`, like a project.
- A new account lands on the home page's new first view with the start built in (AB-14a, ADR-110).
- An object-oriented program shows its moves as the process: Create, Save, Submit, Approve, Cancel, Apply. Its
  technical methods are folded (AB-15a, ADR-112).
- "What this program does" opens on the program's status workflow when it keeps its data in its own objects.
- Shell bar below 1024 px: inside a project the path starts at the project, without the "My workspace" step, so
  the project's name is no longer cut off. Help shows as its "?" icon and keeps its name and tooltip (ADR-115).
- Legal texts: once the release asks for business names again, privacy section 3, the Trust page and the
  one-time notice before the first automatic model call name them as a second automatic step. Before that
  release they keep saying the names are paused. The wording waits for the lawyer's release (document 19).

### Decided
- Engine 4.0 is built in parallel from now on, as its own module tree that nothing reads until the switch (ADR-125); benchmark convention K3 settled: commits stay in the technical layer.

### Fixed

#### Operations and security
- S/4 metadata: a service path that is not text is refused instead of reading the default service.
- Portfolio selections, their invitations and the own-key automatic-steps switch read request bodies under a size
  bound.
- The automatic-steps switch is recorded in the audit log in the same write as the switch itself.
- Re-testing a saved own key records its result only on that key, not on one saved while the test ran.
- Deployment: the list of SAP hosts a connection may use (`S4_HOST_ALLOWLIST`) and the model per stage reach the service as one value each; the deploy step split them at their commas, so only the first host was allowed.
- QA agent: a push to dev no longer cancels a manually started backlog review; the push's own review would not have continued it.

#### Legal texts and consent
- Privacy policy: an address with a version number (`clean-core.io/datenschutz/versions/1.2`) links to that version; it linked to `/versions/1`, a page that does not exist, and the browser's prefetch of it never settled.
- A repeated invitation unsubscribe writes nothing and keeps the first opt-out time.
- ATC import: the privacy notice names every field that is kept, including include, priority, line and exemption.
- Verify an audit pack: the AI statement is said to be covered by the signature only for a pack that verified.
- Invitation unsubscribe: two requests with the same link arriving together store the opt-out once and keep its first time; the list entry is created in one step instead of read, then written.

#### Analyze, the process map and the tour
- Analyze, Business: on a phone or tablet the outline beside the map can be opened and closed; it was folded with no way to open it below the desktop width.
- Process map: a failed AI naming of one map is no longer reported for another project or source opened on the same page.
- Process map: the guided tour shows the same step names as the main map while AI names are still arriving.
- Analyze: a project read that answers late no longer puts the pre-run state back over the result of a run that has just been signed.
- Process map: a routine whose only extra elements are log notes stays one step; a routine calling itself is not drawn as a phase of its own.
- A click on a step with an AI name opens its code. Before, the name's label took the click.
- Analyze no longer gets refused requests (HTTP 401) while the sign-in is restored.
- The project search (Ctrl+K) is back where a project opens.
- Leaving the first view of a new account no longer throws a page error.
- On a phone, and at 1024 px beside the code panel, Analyze's map grows to show its whole level instead of cutting
  off a step at its bottom edge. Full screen is unchanged.
- An old IT address to the process (`?view=it#need`) opened inside the workspace now lands on Analyze's map
  (`#process-map`), as the direct link does.
- After a project's first run on Analyze, the page lands in the Business view (the map) that the address names.
  Before, it stayed in IT, because the view reader read the address before the router had written it.
- Demo: Analyze, Business draws the map in the page layout with the code panel beside it, as a project does, and
  opening it clears "result ready" on the demo workspace's Analyze tool.
- The process modeller no longer stays open, with its Save, when the same map is shown for a project the account may
  only read.
- A link to the process map on Analyze, Business now reaches the map even when the project takes longer than five
  seconds to load.
- The demo's Analyze summary: each line anchor now opens its lines in the code panel beside the map, as in a project.
- Process map: an arm that only sets a flag becomes a step only when a later decision reads the same variable; a
  same-named local in another routine no longer counts.
- The first-run guide no longer promises a timed first look with Pause and Skip; it describes the first insights as
  they now appear.
- The naming status line announces only its settled result to a screen reader, not every count while names arrive.
- AI names that arrive after the 45-second limit are held back with reduced motion too, as without it.
- The process map shows "loading" rather than the previous map when the run's engine version changes.
- Analyze: while the start run begun in the Business view is still being signed, IT and Management keep "Start
  Analysis" closed and say the analysis is running, and the Business view shows it running instead of a sign button
  that did nothing.
- First insights: the short change list beside the story now reads the project's own engine version, as the full
  list does, so a project read by an earlier engine no longer shows customer texts or list markings in it.

#### Engine readings (gated from 3.1.0; runs signed before keep their reading)
- Customer texts: storing them re-checks the project in the same transaction, so texts sent while the project is being deleted are not left behind.
- Business view: a program's own component named with an English word reads as that word, not as "Field KIND".
- Business view: a check on "not DE, AT or CH" and a `WHILE … <> 0` loop read the way the code tests them; a run signed before 3.1.0 keeps its words.
- AI names in the delivery package's process documentation name the model that wrote them.
- Status workflow: a CHECK inside a loop guards only the rest of that pass. It no longer applies to the status moves
  after ENDLOOP.
- Business wording: two bounds on one field read "between" or "outside" only where those words keep each endpoint;
  otherwise the strict and inclusive bounds keep their operators.
- Customer texts: a decision whose question uses a customer text carries the "Customer text" marker, and a value
  map sent as an array is refused.
- Dictionary: RFC_READ_TABLE reads "Read a table via RFC" and no longer claims another system.
- A table declared with a local row type and filled by a SELECT is now named after the table it is read from ("For
  each sales order" instead of "For each data").
- Status workflow: an authority check inside a loop is no longer reported as guarding status moves after the loop,
  and when two classes implement a method of the same name, a status precondition from a call to one is no longer
  attributed to the other.
- Status workflow: a stopping check inside a loop no longer supplies a "from" state to a move after the loop, and a
  qualified constant (`zif_a=>c_status`) resolves in its own interface or class, never to another type's same-named
  constant.
- Customer-text markers match whole words only; a text such as "Plan" is no longer credited to a sentence that says
  "planned".
- Business view: methods named `refresh_<something>` are folded as technique only when they refresh the screen
  (`refresh_alv`, `refresh_grid`, …); a method such as `refresh_credit_limit` stays a step of the process.
- Customer texts of a large abapGit package are trimmed to what one project document holds instead of failing to store.
- Rules: a selection parameter is set apart as a test data switch only while no other condition decides on it
  (`IF p_mode = 1. PERFORM post_orders.` keeps its CASE among the rules).
- Rules: a value of a thousand million or more is a "no limit" cap only where the rule compares against it; an
  equality test (`vbeln = '1000000000'`) stays a business rule.
- Rules: limits on one amount in different currencies are asked together, each with its currency.
- Rules: a status the program sets itself is no longer called its own marker when a read also fills that field.
- Business view: a routine called inside a condition is worded with the 3.1.0 vocabulary, and two bounds read as a
  range ("between", "outside") only when they are numbers in order.
- Dictionary review list: a domain value is counted only in the cases that write that value, not in every case that
  names the field.
- The Business view's change list uses the project's customer texts, as the process story beside it does.
- Process documentation: an authorization named only in a text literal is no longer reported as the program's own
  role check.
- Business rules: an `IMPORT … FROM MEMORY` now counts only the local field it fills as read from outside, not the
  name the value was stored under, so a status the program sets itself stays its own marker.
- Author's comments: an escaped `\|` inside a string template no longer ends the template, so a `"` in its text is not
  quoted as the author's comment.
- Author's comments: an `&` inside a comment (`Sales & Distribution`) is quoted as written; only the editor's frame signs at its edges are left out.
- Business rules: an `EXIT` on a test-data selector inside a loop ends that loop, a business use of the selector, so its `CASE` stays among the rules.
- In short: a German program name written as one word (`ZMM_RECHNUNGSPRUEFUNG`) gives its purpose like the same words written apart; a compound with a word the engine does not know gives none.
- In short: an inbound IDoc function is said as one SAP calls where a process code is assigned to it; the code alone does not show that assignment.
- Status workflow: a status check whose stop sits inside a further decision or loop (`IF status <> 'DRAFT'. IF force. RETURN. ENDIF. ENDIF.`) no longer supplies a "from" state; only a stop every path reaches does.
- Author's comments: a comment at the end of a statement that spans more than three lines is quoted as that statement's own.
- Customer texts: a sentence that says more than four customer texts names every one of them in its "Customer text" marker.
- Customer texts: a customer table named by its customer text counts as worded in the business language, as its business term already did.
- Business view: a stop whose German `WITH` text the engine cannot put into English, with no condition before it, says "Stop with a message in German" and keeps the text in its detail, instead of putting the German into the label.
- Process map: a field symbol a routine declares for itself (`FIELD-SYMBOLS <x>`, `FIELD-SYMBOL(<x>)`) is no longer taken for the same-named field symbol of another routine, so no flag step is drawn for an unrelated value.
- In short: names written only inside a text literal (`WRITE 'idoc_contrl idoc_data'`) no longer make a program an inbound IDoc function or a BW extractor.

#### Workspace, Documentation and Testing
- Documentation: after a reload the business sentences still say what the rewording did to the draft; reading them back left that out.
- Home: when reading the own project list fails after it had answered empty, the regular page stays instead of the first view for a new account.
- Demo: confirming the target route no longer loses rule confirmations a browser still held in the demo's older format.
- Workspace: after an account switch, an earlier error reading the project list no longer shows the regular page before the new list has answered.
- Home: the recommended example's start button tells a screen reader that the example ran before and that starting it again uses a run, as the list buttons already did.
- Documentation: where the business sentences are reworded for a business reader, the proposals card says that asking for them takes two model calls.
- Portfolio: a batch whose first programs could not be stored no longer stays behind and blocks the retry.
- Portfolio selection invitations follow the same sender rules as project invitations.
- Portfolio selection invitations share the daily send limit of project invitations.
- Testing: the note that the owner edited the suite now also stands beside a recorded run with failures.
- My workspace: an example run before says so in its button's accessible name, not only in the visible badge.
- Documentation: until the server has said which model the stage runs on, the cost line names no model instead of the
  product default.

#### Tests
- Tests: the first look is checked to say the project's customer texts in its story and rule explanation, and pasted code to enter the same file assembly as an upload.
- Tests: the Documentation page is required to pass the project's customer texts to the process document.
- Tests: the first look's states are recorded from before the start is pressed, and the process story must be visible, not only present.
- Tests: the Gemini route is run in process for the automatic-naming notice gate and for the fallback model of the statements stage.
- Tests: the fallback model of the statements stage is checked in its receipt and in the account's stage record as well as in the answer.
- Tests: the dictionary review count of a domain value says what it counts and holds an assigned value beside a read one.
- Tests: a review diff cut into parts must keep every line exactly once and in order, no longer 99 % of its characters.
- Tests: the customer-texts route refuses a well-formed token naming the owner that no known key signed.
- Tests: the statement store is run with a reworded answer — merged with a verifying second receipt, the draft kept with any other — instead of reading the route's source.
- Tests: every clean-core.io address in the legal texts is rendered through the page's own linker and must link to the whole address.
- Tests: the readability measurement fails when a surface throws, instead of measuring it as empty.
- Tests: the Business view's primary buttons are counted page-wide again, the "Next step" bar's one named as the only exception.
- Tests: the modules that read the rewording of the statement draft are pinned, so it cannot reach a signed path unnoticed.
- Tests: every route that reads a request body under a bound is checked to refuse an oversized one with 413 before using it.
- Tests: the ATC privacy notice check requires the check title by name and whole words for object and check.
- Tests: the BPMN download's AI mark is checked on the element the model named, not only counted.
- Tests: the run hash and both run-signature forms are pinned to known values worked out independently, so a signer and verifier that change together can no longer pass while runs signed before stop verifying.
- Tests: the C14 notice case "the steps already off" turns off both automatic steps, since the business names start by themselves again in 3.1.0; the outline reset of the navigation acceptance triggers the twisty instead of clicking a position the shrinking list has already moved; the Analyze layout states are measured for an account that has answered the notice on automatic AI steps, which since 3.1.0 stands above the map until it is answered.
- Tests: the first-screen counter no longer counts a control faded out by its parent or lying beside the viewport.
- Tests: a stored naming's digest is applied through the map's naming step, not only compared; a line anchor's
  highlighted row is matched by its line number, not by digits in its code; the readers Analyze calls on its first
  render must await the session right before every read of the user; the home viewports also fail on a focus outside
  its frame; the example rerun warning is checked to send no run request; a mockup shot that fails to capture fails
  the screen capture.
- Process benchmark tooling: the naming measurement refuses a budget or case count that is not a finite number before it creates a model client, and a measurement whose range and split select no case stops instead of reading the manifest a previous run left behind; the case selection is tested.
- Process benchmark tooling: the paid stage and statement runners accept only a case id or a starter file name from their id file, so no path outside those folders can reach a prompt, and their spend cap counts the calls in flight, each reserving its worst case before it is sent.
- Dictionary review list: a domain value is counted for a field only in a case that compares or assigns that value to the field, not in every case that names the field and has the same literal somewhere else.
- Process benchmark: the run selection the evaluator writes on every run is no longer committed (it slipped in a second time) and is ignored; the corpus stays pinned by its frozen digests.
- Privacy archive script: an archived version whose file differs from the rendered source is never overwritten, also when the script runs without version ids; it names the files and stops before writing anything, and only `--force` overwrites.
- Model proxy: the fallback model's call on the community key is counted against the day's platform budget before it is sent; when the budget refuses it or cannot be read, the fallback is not asked and the incomplete first answer is reported as before.
- Rule baskets (engine 3.1.0): a database read into one routine's local field no longer counts for another routine's local field of the same name, so a status that routine sets and reads back itself is again recognised as its own marker.
- Documentation: a literal that is only the word "authorization" is output, not a check of the program's own, and an authorization call inside a string template's expression is found again.
- Statement rewording: a rewording that turns a comparison the other way ("at least 10" into "at most 10") keeps the draft, as a changed number or negation already did.
- Rule baskets (engine 3.1.0): a method's own parameters count as its own fields too, so a database read into one method's parameter no longer counts for another method's parameter of the same name.
- Status workflow: a stop inside a `SELECT … INTO TABLE … PACKAGE SIZE … ENDSELECT` loop runs only when rows are found and no longer supplies a "from" state.
- Documentation: a literal that is the word "authorization" with punctuation around it ('Authorization:') is output too, not a check of the program's own.
- Statement rewording: a rewording that keeps both bounds of a range but swaps their values ("at least 10 and at most 20" into "at most 10 and at least 20") keeps the draft.
- Privacy archive script: `--force` overwrites only the versions named with it and never a published one; without ids it overwrites nothing.
- Process benchmark tooling: a paid runner takes its spend ledger for itself, so a second runner on the same ledger is refused before its first call instead of passing the cap beside the first.
- German words (engine 3.1.0): a word between string-template pipes or backquotes (`|Rabatt|`) is recognised as German.

### Removed
- The unused workspace layer section and layer bar, their texts, and the "Back to top of section" spec that tested
  them (AB-11, brought forward to 3.1.0).

Study for the owner's question of 13.11.2026 (`docs/design/model-combination.md`): whether `gemini-4-hydrogen` and
the product model together write the business statements better than either alone. The size and fallback rules
below stay off unless the deployment sets them; the model per stage is switched on for dev and production with
v3.1.0 (owner decision 14.11.2026, see Changed). The separate hotfix 3.0.24 is dropped.

### Added — the model per stage and the model combination (study 13.11.2026)

- **Two deterministic rules for the statements stage in `/api/gemini`, off by default** (`lib/model-combination.ts`):
  a prompt longer than `GEMINI_LARGE_PROMPT_CHARS` (default 12,500 characters, about 200 ABAP lines; `0` = every
  prompt of the stage, which is what the study recommends) is answered by `GEMINI_LARGE_PROMPT_MODEL`; an answer the
  first model did not finish (output bound, empty, unfinished — not the provider's filter) is asked once more of
  `GEMINI_FALLBACK_MODEL`, under the same bound and deadline. Both decide by the prompt's length and the answer's
  finish reason and by nothing a client sent; both run only on the platform key; a named model must be in the
  register. Measured on 150 learn cases, judged blind in one round: the statements on `gemini-4-hydrogen` at MEDIUM
  85.2 % equal against 77.2 % on the product model, 5 against 10 sentences contradicting the code, no dropout
  against 5, 30 s against 72 s median; a rewording of that draft by the product model at LOW (designed, not built)
  87.8 % and a fifth as many technical sentences.
- **A thinking level per model and stage** (`lib/model-thinking.ts`): `gemini-4-hydrogen` thinks MEDIUM for the
  statements (measured blind on the seven largest learn cases: as many statements equal as the default, fewer
  technical ones, 28 % cheaper and faster, never near the output bound). The product model keeps its default.
- **The usage log line says how the provider ended the answer** (`finishReason`): a call cut off at the output
  bound used to read `failed: false` with 32,768 tokens and nothing more.
- **The business statements reworded for a business reader, off unless `GEMINI_STATEMENTS_REWORDING=on`**
  (`lib/statement-rewording.ts`, owner decision 13.11.2026): after the draft, a second call of the statements stage
  in the shape `statements-rewording` (product model, thinking LOW, no schema) rewords every checked sentence; a
  guard keeps the draft's sentence wherever the rewording moved an anchor, changed the element, lost a number, a
  quoted literal, a negation or a limit, added an identifier or changed the control flow (a sentence that "ends",
  "stops", "is left", "is skipped" or "continues" where the draft did not, or no longer does). The store verifies
  both receipts, merges deterministically on the server and records the draft's model as `origin.draft`; the chip
  says "Written by … from a draft by …", the panel counts the sentences worded and kept, the button says "Two model
  calls". Measured blind on 150 learn cases before the guard: 87.8 % equal against 85.2 % for the draft alone, a
  fifth as many technical sentences. **Measured once on the frozen holdout** (150 cases, 1,759 statements, one blind
  round, `docs/prozess-benchmark/MODEL-COMBO-FREEZE-2026-11-13.md`): the statements on `gemini-4-hydrogen` MEDIUM
  84.6 % equal against 68.2 % on the product model (13 of 150 cases lost to its thinking loop), 8 against 15
  sentences contradicting the code, 32 s against 64 s median; the guarded rewording on top 86.5 %, technical
  sentences 50 % → 31 %, one contradicting sentence more than the draft.
- **`tests/prozess-benchmark/weg-b-model.ts`**: the Weg B harness with a selectable model, thinking level and output
  bound, a spend ledger with a cap, a rewording mode on the product's prompt and guard, and a re-read mode that
  applies the current guard to stored rewordings without a call.

- **The model per stage, written by the deploy pipeline per environment** (`GEMINI_STAGE_MODELS`,
  `lib/model-combination.ts`; owner decision 13.11.2026): every call of a named stage runs on that model, answer
  shapes included, except the rewording of the statements; register-checked, platform key only. `env-ctx` in
  `.github/workflows/deploy.yml` names the stages per branch — the owner approves each stage after its
  measurement. `gemini-4-hydrogen` stays under evaluation for clients and is served where the deployment
  names it. BYOK accounts are unchanged. `tests/prozess-benchmark/stage-bench.ts` measures a stage with the
  product's own prompt builders and validators before it joins the list.

### Changed — the model per stage

- **Statements, Analyze, Design and Documentation run on `gemini-4-hydrogen` on the platform key, in dev and
  production, with v3.1.0** (owner decision 14.11.2026, instead of a hotfix 3.0.24): `GEMINI_STAGE_MODELS=
  statements=…,analyze=…,design=…,documentation=…` in both lanes of `env-ctx`, thinking MEDIUM per
  `lib/model-thinking.ts`, no rewording step. Measured on the holdout: statements 84.6 % against 68.2 % equal,
  analyze 40:7 and documentation 41:6 blind wins with fewer sentences contradicting the code; design answered
  47 of 47 with a usable design and is not yet judged. Testing, Transformation and naming stay on their models;
  own keys are unchanged. `tests/model-combination.spec.ts` holds both lanes to this list and Testing out of it.
- **The Documentation page's cost line names the model the stage runs on** (design §3.3): `GET /api/model-stages`
  reports `stageModels` per stage for the account's key — the deployment's stage list on the platform key, the model
  the client asks for on an own key — and the line prints the documentation stage's; it named `gemini-3.8-flash`
  whatever answered. The model register (`ALLOWED_MODELS`, `EVALUATION_ONLY_MODELS`) moved unchanged from
  `app/api/gemini/route.ts` to `lib/gemini-register.ts` so the route can read it; `tests/stage-model-cost-line.spec.ts`.
- **The receipt, the stage record and `answeredBy` name the model that answered** (`answeredModel`): the planned
  model, or the fallback when it answered after an incomplete first answer. The receipt's claim set is unchanged.
- **The statements output bound is 65,536** (was 32,768): thinking counts against the bound, and on a 1,000-line
  program a thinking model ended as incomplete inside the old one.


## [v3.0.23] — 2026-11-13

A hotfix after 3.0.22: the leftovers of the 3.0.22 acceptance run and the findings scheduled for it
(`docs/ROADMAP.md`, row 3.0.23), and a model register whose emergency exit works again. No engine-version
gate: what a signed run says does not move.

### Fixed

- **A model call the generation lease refuses no longer costs the community key's daily budget.** The budget counts
  a call before the lease checks it; a call the lease then refuses never reaches the provider and is now given back
  to the day it was counted on, also when the lease check itself fails.
- **The delivery-package verdict says only what was checked.** Checked against an authentic audit pack, a delivery
  package is reported as matching its own manifest, which names the run and source digest the pack signed — no
  longer as coming from the signed run, because the pack's signature does not cover the package's files. The
  offline verifier exits 2 for it (consistent but not signed), the verify page shows it as a warning, and the
  archive name is printed with control characters escaped.
- **One status per function in Transformation.** STATUS.md, TRACE.md and the page decide each function's status
  once: a function whose body was written but whose guard predicate was not is "written, a check still fails"
  everywhere, and the counts agree.
- **A function the model left without a statement is "left empty by the model".** Its comment is shown as plain text;
  it is no longer counted as written or traced as model-written.
- **The rule line adds up.** The Business view's line counts rules, not questions ("5 questions for the business
  cover 16 rules · 4 technical rules stay as coded · 21 not determined"), so it matches the business-rule count
  beside it.
- **No "Code generated" tick while the code is not activatable.** Transformation's "Status of the code" says what
  the tool bar says.
- **Delivery labels the signed-off target "Design target".** It no longer shows "Architecture decision: Confirmed"
  beside the unconfirmed keep, rebuild or retire decision.
- **"When the the value is below 3" reads "When the value is below 3".** Rule statements add the article once
  where the code tests an expression without a field name.
- **Who may act is read once in the process documentation.** Without an AUTHORITY-CHECK, the "Roles" gap no longer
  says the source proves authorization objects; it repeats the Controls line (the program's own role check, or "No
  AUTHORITY-CHECK and no role check in the code") in the delivery package, on screen and in the description's
  question. The stored document is unchanged.
- **The handbook's roles block names the RACI when there is one.** It no longer says "No AI-generated draft for
  roles exists" beside a RACI the SOP and RACI step wrote, and a RACI a person edited is not called the AI-generated draft;
  without a RACI it says what the code shows.

### Changed

- **The model register's emergency exit works again.** `gemini-2.5-flash` (refuses the thinking level the fill and
  wording calls send; shut down by Google on 1 December 2026) and `gemini-3.5-flash` (rerouted by Google to
  `gemini-3.6-flash`, so a receipt would name a model that did not answer) are struck; `gemini-3.6-flash` is the
  exit. `gemini-4-hydrogen` is registered for evaluation; the product model stays `gemini-3.8-flash`. The register
  probe now sends a thinking level and counts a rerouted answer as not answered.

## [v3.0.22] — 2026-11-12

A hotfix from an end-to-end run of an owner example: a 936-line object-oriented program with a status workflow and
role checks, run on a production build with the real model. No engine-version gate: what a signed run says does not
move.

### Fixed

- **Transformation of an object-oriented program activates.** The engine-built frame named the original's local
  interface and local service class, which the generated logic class does not have — three of four abaplint errors.
  A reference to the original's own classes and interfaces now names the logic class; a local exception class
  becomes its nearest global ancestor. The tool bar says "Generated – not activatable" while the stored check fails,
  never "done".
- **No stub for a long core routine.** A fill unit over the 28,000-character prompt cap sends its rules' and checks'
  text by their start (the ABAP slice is never cut) instead of being skipped. A unit that still does not fit is
  named.
- **Testing passes on the first attempt or says why.** ABAP Unit method names over 30 characters are shortened,
  uniquely, instead of failing the attempt. A model call is no longer cut off by the server's transport after
  300 seconds; it runs to the step's own 870-second deadline, and a failed call says whether it timed out or lost
  its connection, instead of "Network error … regional restrictions".
- **No claim of an absence the engine did not check.** A program whose own code approves or overrides is no longer
  called "read-only" or said to have "no approval workflow". A program that checks roles in its own code (a role it
  requires, `'NOT_AUTHORIZED'`) is no longer said to check "no authorization of its own": Documentation says its own
  code names an authorization or a role it checks, and where nothing is found it says only "No AUTHORITY-CHECK and no role check".
- **Economics, counts and Delivery.** Rebuild, Move to SAP standard and Retire each get the effort of their own
  option (Retire has no running effort). Design, Transformation, Documentation and Testing count business rules
  from one source and say what each number counts ("5 questions cover 16 of the 41 business rules"). One line count
  everywhere. Delivery names the confirmed design apart from the decision still to record.
- **An open project follows the signed-in account.** Signing in as another account in a second tab switched an
  open project tab to that account while it kept showing the first account's project and code. Every project page
  now reloads as the new account (and is refused if that account has no access); after a sign-out nothing of the
  project stays on screen.
- **The pack check shows the result of the pack you chose.** On `/verify-pack`, a slow check of one audit pack or
  delivery package could finish after another pack was chosen and appear beneath it; a result that is no longer
  current is now dropped.
- Raw JSON project exports and the Transformation's draft download carry the AI-marking field like every other
  export.
- The assistant describes the transformation (the engine builds the skeleton, the model fills method bodies) and
  the Delivery page as they are.
- **SAP reference patterns are named again where SAP restored them.** SAP archived several reference architectures
  of its Architecture Center on 9 October 2026 and restored some of them on 27 October 2026. The integration target
  names RA0022 and RA0021 again, XSUAA and IAM roles RA0019, the Destination service RA0021 and RA0022 (partial),
  and the Delivery handover RA0023 for CAP, integration and event targets. A CAP target names RA0023 (its lifecycle) and RA0021
  (its integration) as partial patterns: no current SAP pattern describes a CAP extension as a whole.

### Operations

- `npm run retention:backfill-email-expiry` gives mail delivery records written before v3.0.21 their expiry date,
  so the retention policy removes them (dry run by default, `--apply` writes).
- SAP Architecture Center, DSAG ABAP guide and ABAP cheat-sheet references synced (9 November 2026).

## [v3.0.21] — 2026-11-09

Released on 9 November 2026 (first cut on dev 24 October 2026). Engine-version gated (3.0.21, `ENGINE_READS_3021_FROM`): a project analysed by an
earlier engine keeps the reading it was given — its First insights, Documentation, BPMN, rule baskets and signed
run do not move. New runs read with the 3.0.21 engine.

### Changed — First insights and the tour (owner decisions 22 October 2026, ADR-103)

- **First insights in five blocks on one screen:** in short; started by, goes in, comes out; one line per step;
  what the code gives away; what it decides beside what it changes. The three biggest changes stand on top in
  business words, each with its detail one fold down. Checks and stops sit one fold down as well; checks the code
  gives no words for are counted there, not listed.
- **"What the code gives away"** — at most three things a business reader would not expect, each a plain question
  with its line anchor and who to ask (IT, the users, the business): code no run reaches, input asked for and then
  ignored, a test or demo switch in production code, a fixed data scope, a header comment the code contradicts,
  direct writes to SAP tables, the authority check. Read from the code only, no model call. Unreachable code is
  named only when reachability is certain and no include is missing; with nothing found the block says "none of
  the seven signs found", never "clean". Counted before release on the starter examples, the demo and a
  benchmark sample: 10 findings on 35 cases, 0 false.
- **The story reads like the business would tell it:** a check on a raw field is said with the program's own
  message on that branch, or left out of the business line and counted; loops and set-up steps are no longer
  business steps; a stop is said once, without its message code.
- **The purpose is wider and shown whenever it exists** (approval, priority, extraction …), and the header's title
  line is quoted as the author's claim, not taken as a fact.
- **"What it decides" lists the rules of the business basket** — the same classification the basket line counts.
- **"Ask this case" moved to the IT view** and Help, to make room; the test-data box is one line.
- **The tour starts with an overview** — what the process is about, who starts it, where it starts and ends, what
  comes out — before station 1. The story's checks and stops are at the station they belong to, one level down,
  and a long case list carries its short form. On a phone the card sits under the map.

### Changed — Design and the view on every tool

- **Every tool shows the view it is read in** — "Business | IT | Management" top right of the stage header; one
  click changes the view in the address and stays on the tool. Still a view only, never stored.
- **Design reads canvas first:** the questions for the business stand beside the canvas (below it on a phone),
  those that change the target on top and the rest folded; the proposal and the option comparison show once the
  questions are answered or skipped. The design is still written on a click.
- **The key-user limits** ("Your company may draw its own line") stand only where key user is proposed,
  recommended or chosen.

### Changed — AI-generated, own keys and Claude

- **"AI-generated" replaces "Model proposal"** in every chip, export, help and public text; the pen icon stays,
  and the tooltip names provider and model from the run's model receipt. What the engine wrote never carries the
  label, and every model-written element of a mixed artefact carries its own origin. No signed format changes.
- **Automatic steps with an own key are a switch, off by default.** With the platform key the automatic plain
  wording and business names stay as they are; with your own Gemini or Claude key they run only after you turn
  on "Automatic steps" in Settings, and come on a click until then.
- **Claude as your own key (BYOK) is built and switched off.** Code, the Additional Agreement on Own Model Keys
  (ZV-BYOK-1.0) and the texts ship with this release, but Anthropic is not selectable
  (`ANTHROPIC_OWN_KEY_OFFERED` is `false`): Settings shows it with a status sentence, and the key routes and the
  proxy refuse an Anthropic key. It is switched on once Terms v2.3.0 are in effect (23 December 2026) and the
  acceptance tests T01, T03 and T08 have passed. Settings names the model as a reader reads it (Claude Sonnet
  5.5); an own key counts only after a successful test, and a key saved again is untested again.
- **The glossary assistant says it is an AI system** and marks its answers AI-generated (Art. 50(1) AI Act).
- **A switched-off provider says since when and why.**

### Changed — legal texts, Fassung 1.1

- **Privacy policy, Terms of Service v2.3.0, the BYOK agreement, the trust page and the consent texts** in German
  and English, each from one source, with the lawyer's replacement texts G01–G23: a precautionary joint
  controllership clause, the billing-address criterion, the contract kept apart from community mail, an amendment
  accepted early taking effect on its announced day, Resend retention by account setting, the ATC fields and the
  SAP interface warranty. Terms v2.2.0 stays in force beside v2.3.0. Fassung 1.1 is released on 9 November 2026,
  and Terms v2.3.0 carries that date as its version id (`/terms/versions/2026-11-09`); for an existing account it
  takes effect on 23 December 2026, and only if the account accepts it. Every open value of the texts is confirmed
  by the owner, and the release gate on `main` holds them.
- **The notice of the amended Terms** goes to every account with a contract on 10 November 2026, six weeks before
  the change takes effect, with the changed provisions, their reasons and the full changed wording as a text file
  in German and English. The in-app dialog shows the same list, the effective date and the same file for download,
  and says that nobody has to accept: without acceptance the previous version continues to apply.
- **Terms 5.4 and 13, clarified:** with the model-supported steps switched off, a model is still called when you
  start a step yourself or ask the assistant a question; the Additional Agreement on own keys ends by deleting the
  key or by writing to us in text form, in both places the Terms mention it.
- **The record of an acceptance** carries the language version and its digest, and the confirmation mail the full
  wording and the effective date. Proof records carry a deletion date and are pseudonymised on erasure; the five
  proof-log TTL policies and the pseudonym pepper are in place in production since 9 November 2026.
- **No request to Google before sign-in:** public pages load the Auth SDK only for a browser that holds the
  signed-in hint, an open access dialog or a pending redirect. A page that needs an account, opened without the
  hint, is not rendered: the reader goes to sign-in and back, without Auth starting on the way (the network capture
  of 9 November 2026 had found /dashboard contacting Google on Safari). Opening the sign-in dialog itself contacts
  Google on Safari and phones, by design. A browser that still holds a session from before this release takes one
  hop through the sign-in dialog, once. After a Google sign-in the profile picture address
  leaves the account record.
- **The operator's new-account mail** carries the account id, the sign-in method, the Terms version and the
  time — no name, no address, no motivation.
- **/report and /report/de** — the reporting notes the Terms point to. One suppression list covers project and
  portfolio invitations.
- **The tenant connection reads structure only:** the S/4 catalogue mode is gone; only a named service's
  `$metadata` is read, never a record, a field value or a count.

### Changed — the way in and the way back (owner decisions 22 October 2026)

- **A signed-out project or tool link goes to sign-in and comes back to it,** instead of a 404; an account without
  access reads one sentence and "Go to My workspace".
- **The quota has one name:** analysis runs, counted as left ("4 of 5 runs left") in the header, Settings, the
  server's message and the assistant. When the free runs are spent, "Add your own key" links every hop to the key.
- **A new invited reader** keeps the invitation through the address confirmation, can create an account from the
  invitation page, sees "Signed in as … · Use another account", and opens the project directly on accepting. On
  the workspace and the tools an invited reader sees one strip, "Shared with you for reading by … — read only".
- **One error boundary** for the workspace and all seven tools, with "Back to project workspace".
- **A tab left open across a deploy** shows a quiet "Clean-Core.io was updated — Reload"; never an automatic
  reload while you type.
- **The start shows the target as one line** ("Assessed against SAP Cloud ERP Private · Change"), and the own-code
  footer names the edition actually chosen (it always said SAP Cloud ERP Private).
- **The sign-in dialog** is titled "Sign in or create a free account"; "already registered" offers "Sign in
  instead" and "Reset password". The sign-up fields are unchanged.

### Changed — engine and transformation

- **A constant the code filters its reads with, or writes into what it creates, is a business decision** — "only
  purchasing organisation 1000 — still right?" — not "declared, not used".
- **The program's writes are read from what a run reaches:** posting calls, `IN UPDATE TASK`, batch input and
  `MODIFY ENTITIES` count as writes; a write or an RFC call no run reaches decides nothing; a `NONE` destination
  constant is local. The target architecture and the extensibility route read the same fact.
- **The BPMN stays at the business level for class-based code:** a routine is drawn once (later call sites are
  call activities), and a run of guard checks is one step "N checks" with every guard line. On the PO demo two
  rejecting guards become one step (84 → 81 flow nodes).
- **Complexity and criticality print on their own 1–10 scale** in the audit pack and the board deck, with bands
  a 1–10 score can reach. A pack issued before keeps its bytes.
- **Generated packages (scaffold version 23):** a split part on the Node track gets its parent routine's
  parameters; a large method of a local class is split like a large FORM; a rule answered "Move to SAP standard" is
  no longer rebuilt. From the rest of the external MM review: the RAP query provider applies filter and sort after
  the logic, amounts carry their currency and scale, the design does not exclude the SAP standard with a blanket
  claim, and "why no result" names the concrete states.
- **Process benchmark (300 cases): unchanged** — 76.1 % node hits, 71.6 % edges; wave 1 81.9 %, wave 2 82.2 %,
  wave 3 66.4 % node hits. Every case reads exactly as with 3.0.20: the new readings sit above the process
  skeleton the benchmark measures.

### Added — includes and ATC

- **A program read with its includes traces every line back to its file** — one pure join for the upload and a
  batch, abapGit file names understood, each code card naming the include and line. A named include that is
  missing stays "not read". Macros are not expanded; every line that uses one is now named beside its definition.
- **ATC results dock on as evidence:** the ADT ATC worklist XML and checkstyle XML are read, the run date is said
  only where it is known, and ATC findings are placed line by line beside the engine's — never merged, never in a
  signed run or the score.

### Added — portfolio, step 1

- **Many programs in one batch, one aggregated read-only view** — for accounts with a tested own model key. A
  batch upload becomes one project per program, each analysed by the engine and signed as its own run, with no
  model call. The view shows score bands, Level A–D of the SAP objects used, the four buckets with "not decided",
  recurring objects and findings, and what it covers ("412 of 430 analysed · 18 failed"). Never a portfolio
  score; nothing aggregated is signed. CSV/XLSX export, a one-page print, named selections, and sharing by the same
  e-mail-bound read invitation.

### Changed — fit to standard: one honest check

- **The IT view's Standard fit table and the model's "Standard Fit" (High/Medium/Low) are gone** — every row read
  "Not determined". The Management card is the one standard check, "What stands in the way of the SAP standard",
  and says that functional fit to the standard is not measured. Stored analyses that carry the old field still open.
- **"Where this program touches SAP standard"** (IT view, one line on the Management card): SAP application areas
  from the Cloudification Repository, the departures with their lines, and the gate classes A–D or why not.
- **A guided check and a workshop package:** one question per rule from a fixed catalogue, open points shown as
  conditions on "Move to SAP standard", and an agenda (Word or Markdown) and the process (BPMN 2.0) for your own
  workshop. No model call, no SAP website, no Signavio content.

### Fixed — security and the external code audit of v3.0.20

- **Test receipts** carry their verdicts on a channel the suite cannot write, one worse-wins rule counts what is
  shown, and a receipt says whether the suite that ran is the one stored (CA-INT-01).
- **Model receipts** bind the prompt as well as the answer and are used once (CA-INT-02); every model call names
  its stage and is bounded by it, and the community key keeps a daily budget with a breaker (SEC-01).
- **Runs and audit packs are signed under separate derived keys;** everything signed before still verifies, and the
  verify endpoint answers only for a canonical manifest (CA-INT-03).
- **Invitations** need a confirmed address and stay within a daily budget (SEC-02); one test run per account at a
  time, with runner seconds per day (SEC-04); self-service journal rows carry no address, and erasure
  pseudonymises the rest (PRV-01); also L-01, L-05, L-09, L-29, and `security.txt` with a reporting section in
  SECURITY.md (L-21).
- **SEC-2026-906 to -910 fixed.** SEC-2026-888 to -890 are fixed in `firestore.rules`, which waits for the owner's
  rules deploy. The runner image is pinned to the Node security release. Details stay in the sealed register.
- **Operator steps after the deploy:** Firestore TTL policies on `expiresAt` for `platform_model_budget` and
  `model_receipt_uses` and for the proof log (`docs/DATA-RETENTION.md`).

### Fixed

- **A reconstruction larger than one Firestore document is stored compressed,** and a refused baseline no longer
  reads as a missing analysis.
- **A narrative gap without a rationale, strategy, severity or complexity is stored with an empty value** instead
  of failing the run after its reservation.
- **The revision history is read in pages of 50,** newest first, with older revisions on request.

### Test infrastructure

- **The E2E shards run whole spec files split by measured duration** (`tests/shard-plan.json`), about 19 minutes a
  shard, and each shard lists its skipped tests with their reason and the tests that passed only on retry.
- **`scripts/test/affected-rendered.mjs`** names the rendered specs a change needs before a push.
- **The QA triage tells a rewritten assertion from a removed one.**

## [v3.0.20] — 2026-10-22

### Fixed — hotfix 05 November 2026

- **The assistant says it is an AI system.** A permanent notice at the input of the assistant names the
  generative model behind the answers and says they are drafts, not reviewed advice (Art. 50(1) AI Act). Not in
  the demo, where no model is called.

### Changed — the Business view for business readers (owner decisions 21 October 2026)

The first insights are for understanding only: they explain, they ask for no decision. Engine-version gated
(3.0.20): a source read by an earlier engine gives the panel it gave before, and no signed reading changes.

- **The first insights say what a program is for.** "In short" opens with a purpose sentence built from the
  program's own names (verb from the program name, business objects from names, messages, tables and calls); it
  says "not determined" when there is no verb or object. Demo routines and test-data switches are set apart, and
  their rules leave the business count. Technical checks are folded. The rules are said in one sentence that leads
  into Design; no rule card, and no rule decision, in the Business view.
- **The walk-through is a guided tour on the BPMN map.** The map fills the screen; at every station the tour opens
  the element's level, moves to the element and marks it, and a small card beside it (under the map on a phone)
  says in plain business words what happens, why it matters and where it goes next. No question, no answer, no
  code on the card; "More about it" folds the lines and the engine sentence behind a model wording.
- **Business rules in three baskets.** Every rule goes into one: questions for the business, technical rules that
  stay as coded, or not determined (with why). The business rules become one question per subject, weightiest
  first; Design asks at most five at a time with four answers (yes / it should be … / not needed / someone else
  decides), and "Accept all proposals" is a self-declaration of the signed-in account. Technical rules are
  confirmed once, together. The full register is in the IT view, grouped by basket. Older answers ("Move to
  configuration", "SAP standard") read as yes.
- **Plain wording and business names come by themselves.** Technical steps are reworded for a business reader
  without a click (the engine sentence stays one fold down), and the "Suggest business names" button is gone: the
  names are asked for once per project and source, only on the owner's page and only when a model key exists.
- **The Business view fits a phone.**
- **Design asks the business first, then writes the design on a click** (owner decisions 22 October 2026). Opening
  Design writes nothing. The questions for the business come first; in every row the recommended answer is framed
  and labelled "Recommended", with its reason in one line, and nothing is pre-selected. "Generate the design",
  "Regenerate" and "Try again" are enabled once every question has an answer; until then the reason stands beside
  them, with the choice to write it without the open answers. The answers reach the design as given requirements —
  a changed value is designed in, a dropped rule left out, an open one named as open — and a changed answer marks
  the design as needing regeneration. The architecture options for IT (configuration, SAP standard) moved to the
  rule register of the IT view; Design names them in one line with a link.
- **The run limit a page shows is the one the server counts against.** An account whose limit the operator raised
  was blocked by the page at five runs while the server would have let it run.


### Removed

- **Fit to standard and the rules workshop view** (owner decisions 21 October 2026). Both were built on dev and
  taken out before release: fit to standard is not usable while SAP's scope items, capabilities and best-practice
  processes are not machine-readable, and the workshop view put a business reader off. The decision format and the
  Economics canonical form are as in v3.0.19. Fit to standard is a later row on the roadmap.

### Fixed

- **A split part gets the locals of its parent routine.** The lines a part reads or writes from the parent's frame
  are handed over under their own names — RAP as `CHANGING` parameters with start values set by the parent, Node
  declared locally and written back in a `finally`; a redeclared handed local is refused. `STATICS` of a split
  routine keep their value from call to call. This removes the refusal of the SD return credit part U10P2
  scheduled from 3.0.19. Scaffold version 21, and 22 for the fixes of the slice review below.
- **A key-user decision ships no code from an earlier decision,** and the Level line says that Level A by
  construction holds once each candidate's release is checked in the target system. A key-user check record
  carries the version of the list that built it.
- **The program's own personal data is masked** in the process documentation, the level D register's "As written"
  and the Analyze export's code excerpts (e-mail, phone, IBAN, secrets). The signed evidence and the code excerpt
  at a line anchor stay as written. Credential-shaped assignments are redacted; a counter such as `lv_token_count`
  stays readable.
- **A cost revision is matched by its full fingerprint,** not by the twelve characters of its key; a basis recorded
  before is still read.
- **Demo cases without a demo flag are set apart only by rows of fixed values** the branches write themselves; a
  routine call never counts, and a database write or a row the program read never does (owner decision 22 October
  2026). A program with a demo flag is read by its flag, as before.
- **Every reading of an existing project uses the engine its run was made with** — the rule derivation, the first
  insights, the documentation and the summaries. `tests/engine-version-callers.spec.ts` names every caller.
- **The slice review of 22 October 2026** read the whole release again, from v3.0.19, in four parts; of 128 open
  findings 23 were confirmed and fixed, 100 refuted with evidence in the sealed register, 5 wait for an owner decision. For the generated
  packages (scaffold version 22): a long line keeps a string template whole when it wraps; a file named by a string
  template gets its access method like a literal path; a golden-master case whose baseline table has no place in the
  state type is not carried, with that reason, and the pass count speaks only of carried cases; the Node fixtures
  refuse a baseline with unread statements. In the app: no account menu before sign-in has answered; a tour or tour
  map that cannot load says so; plain wording asks once per browser session even when the view is left; the tour's
  stations pick the step a reader learns most from.
- **The rule baskets read more carefully:** a value written like test data (TEST*, DUMMY*, DEMO*) is test data only in a
  program with demo cases of its own — elsewhere the business is asked (owner decision 22 October 2026); a marker is a
  field the program writes and reads back on one row type,
  not another field whose name ends alike; a rule that also picks out a live value is not test data; "within a
  tolerance" is said only when a condition, a filter or a calculation applies it.
- **A loop skip is said as a skip,** never as stopping the process.
- **An external review of a generated MM package (22 October 2026)** found the routine split losing its early exits:
  a `RETURN` in the first part of a split routine left only that part, and the next part could overwrite a
  rejection with an acceptance. Every split routine now carries a stop flag (`cc_routine_ended`, Node
  `ccRoutineEnded`): a part sets it before it leaves the routine, the wrapper calls no further part once it is set,
  and a fill check refuses a part body that leaves the routine without setting it — an exit inside a loop or an
  inner block stays local. Also from that review: an empty `CATCH` in a generated body is refused (the original's
  error must be reported or raised again); a result field whose original type cannot be resolved stays in the
  service entity as text, with a note, instead of being dropped; an invalid length in the original (`LENGTH ode`,
  no number and no constant) is reported as an input problem with its line; "posted history" in a header comment is
  no longer read as a claim that the program posts; the design post-check no longer refuses a sentence that says a
  custom entity has no DCL, and no longer lists delivered objects as "not in the package"; a test method that only
  calls the code with an empty input and checks that something comes back is not counted as a test. The review's
  other points are a 3.0.21 row of the roadmap. Scaffold version 22.
- **The owner's reference programs are read only when `CC_OWNER_SOURCES` names their folder** — specs and the
  acceptance suite no longer default to a personal synced folder.
- **Security:** SEC-2026-892, -894 and -897 to -902 fixed. SEC-2026-888 to -890 still wait for the next Firestore
  rules deploy. Details stay in the sealed register.

## [v3.0.19] — 2026-10-21

### Added — key-user extensibility (roadmap 3.0.19, owner decisions 18 and 19 October 2026)

A small change that SAP's key-user tools cover is no longer sent through a developer build it does not need.
Engine-version gated (3.0.19): for projects analysed by an earlier engine the engine's findings, the score, the route, the recommendation and the generated code do not change. One thing does: a new design comparison names key user as its fourth option for every project, and for an earlier engine's run it says that key-user coverage is not determined, because that run has no key-user reading.

- **The engine names key-user candidates from the code, each with its limit:** a custom field (`ZZ`/`YY`
  components of an SAP table), custom logic (an exit or BAdI that only checks or derives — no write, no external
  call, no commit, no function call, at most 20 statements), a custom CDS view or analytical query (a reading list
  on tables with a released view in SAP's synced catalog), Adapt UI (screen-only exits), and a custom business
  configuration or business object (a small own table that is only read). The statement limits (20, and 40 for the
  rest) are Clean-Core.io's own rule, not SAP's, and the text says so. Where the repository cannot say whether a
  key-user BAdI or view is released for key-user use, the candidate says "not determined" with the check to make.
- **Key user is a fourth option** in the design comparison (standard · key user · RAP · CAP) and a route the
  decision can choose. Where the whole program is key user the recommendation is key user, and choosing RAP or CAP
  is the departure that needs a reason; where it splits, the code part keeps RAP or CAP. The score is unchanged —
  it scores the code as it stands — and "Level A by construction as key-user extensibility" stands beside it.
- **When the decision is key user, no code is generated:** Transformation shows the engine-built step list (which
  app, which object and context, which fields and rules, each step anchored to the ABAP lines it replaces, how to
  test it) — no scaffold, no model call, no lease. A split program generates code only for its code parts: a
  routine wholly inside the key-user lines gets no unit and no model call, and TRACE.md names it. Testing turns the
  steps into acceptance checks a key user runs in the system and records them as a self-declaration of the
  signed-in account; Delivery waits for them. Economics prices key-user days as an option of its own, at the
  account's own rate, with no proposed amounts. The package carries `docs/key-user-steps.md`; `docs/decision.md`
  weighs key user beside the other routes.
- **Your company may draw its own line** (owner 21.10.2026). Key user is a path SAP releases, and Level A — and a
  company may still restrict or rule it out in its own clean core programme: logic maintained by business key users
  sits outside the development toolchain (code review, ATC, automated tests, the developer transport pipeline), the
  logic apps still contain an ABAP editor, key-user and developer extensibility objects cannot use each other by
  default, and a transported field cannot simply be deleted. The design comparison, the sign-off choice and the
  package's step list say so and ask the reader to check the company's extensibility policy.
  `tests/key-user-company-policy.spec.ts`.
- **A starter example of its own:** `Z_SD_DELIVERY_PRIORITY` (132 lines) — a custom field, a derivation BAdI, a
  settings table and a priority report, all key user, Level A by construction; in the gallery's "Next" (Material
  Stock Calc moves to "More").
- **Measured on the 300 benchmark programs:** 15 are key user as a whole, 103 split into key-user and code parts,
  182 have no key-user part; 169 of 604 parts are key-user candidates. The process benchmark itself is unchanged.
- Scaffold version 20.

### Acceptance (21 October 2026, acceptance suite on 4a2100ca, $0.77)

| Case | Route | Generation | On SAP |
|---|---|---|---|
| Delivery priority (the key-user starter example) | key user | no code by decision — 0 model calls | — (the step list and its acceptance checks are the package) |
| PM shutdown slot plan | RAP | 21 of 21 | 28 objects activated, 0 errors; ABAP Unit 6 green, 0 red, 46 skipped |
| SD return credit reconciliation | RAP | 31 of 32: U10P2 refused by the fill checks | 39 objects activated, 0 errors; ABAP Unit 25 green, **32 red** (every red case reached the stub U10P2), 22 skipped |
| Freight rate check, 1,000-line order audit | CAP | 11 of 11, 39 of 39 | generated and gated; the Cloud Foundry run of 3.0.18 stands (scopes and rows unchanged) |

The SD split part U10P2 was refused in two of the last three runs (the model uses the parent routine's locals
without `cs_local`). It is no longer occasional: the engine has to hand the part what it needs — scheduled for
3.0.20.

### Fixed

- **A visitor nobody signed in for is shown no account.** The public pages under the product shell (About,
  Knowledge) showed the account menu with an empty name, "Settings & Profile" and "Sign Out", which read as being
  signed in to a pseudo account; no session existed. Signed out, the shell now offers "Sign in".
  `tests/shell-signed-out.spec.ts`.
- **While the first insights are written, the workspace does not ask to run the analysis.** The "Continue with"
  card offered "Run the analysis" with a button while the start run was still with the server; it now says the
  analysis is running and that there is nothing to press. `tests/workspace-hub-running.spec.ts`.
- **While Design writes the solution design, the requirements workspace waits.** "Open the requirements workspace"
  was a live link during the run, and a click left the page and cut the run off; the button is now disabled with
  its reason under it until the design is written. `tests/requirements-entry-wait.spec.ts`.
- **Analyze: a replacement file unstages the earlier source when its read starts, and a failed read is refused**
  (QA full review of v3.0.18).
- **Security:** the v3.0.18 audit — SEC-2026-886, -891, -893 fixed; SEC-2026-885 and -887 refuted; SEC-2026-888
  to -890 wait for the next Firestore rules deploy. Details stay in the sealed register.

## [v3.0.18] — 2026-10-19

A quality release with no new feature (owner decision 18.10.2026). Every change below is a fix of something that
was wrong, a check that now proves what it claims, or a starter example that now runs cleanly end to end. Engine
output that moved is gated to engine 3.0.18: runs signed by an earlier engine rebuild unchanged.

### Acceptance — the 3.0.18 packages on SAP (roadmap 3.0.18 items 13 and 14)

The acceptance suite now drives the SAP BTP trial itself (`--trial-rap`: push to the trial repository, abapGit
pull, activation, ABAP Unit through ADT, no hand work). Its first run, on the packages kept from the 3.0.17
acceptance: SD 18 objects activated, 0 errors, ABAP Unit 25 green / 0 red / 54 skipped; PM 18, 0, 6 / 0 / 46; QM
30, 0, 30 / 0 / 48 — the 3.0.17 figures, now without hand work.

The packages this release generates, on 19 October 2026 (acceptance suite on 62eae6a0, one generation per case,
$2.10 for both runs; the RAP packages through `--trial-rap`, the CAP packages with `cf push` and only the trial
manifest added; no hand edit in any package):

| Case | Route | Generation | On SAP | Tests |
|---|---|---|---|---|
| SD return credit reconciliation, run 1 | RAP | 31 of 32: U10P2 refused by the fill checks (a split part used the parent routine's locals) | 40 objects activated, 0 errors | ABAP Unit 25 green, **32 red**, 22 skipped — every red one a golden-master case that reached the stub U10P2, said as such |
| SD return credit reconciliation, run 2 | RAP | 32 of 32 | 41 objects activated, 0 errors | ABAP Unit 25 green, 0 red, 54 skipped |
| PM shutdown slot plan | RAP | 21 of 21 | 32 objects activated, 0 errors | ABAP Unit 6 green, 0 red, 46 skipped |
| QM inspection evidence | RAP | 17 of 17 | 32 objects activated, 0 errors | ABAP Unit 30 green, 0 red, 48 skipped |
| Freight rate check (starter example) | CAP | 11 of 11 | `cf push` builds and starts | no credentials 401; a user without the scope 403 ("lacking required roles: V_LIKP_VST_03"); `alice` 200: 3 delivery rows (121.50 expected for the one with a rate; NO_QUOTE without the carrier gateway, NO_RATE for the two without a rate card entry); missing obligatory input 400; malformed body 400 |
| 1,000-line order audit (starter example) | CAP | 39 of 39 | `cf push` builds and starts | 401 / 403 / 200 as above (scope V_VBAK_VKO_03); `P_ALV = X`: the four orders and the run summary as rows; `P_ALV` blank: the run summary only; malformed body 400 |

The split-part refusal of run 1 is the limit 3.0.17 named for the FI holdout: a model answer that uses the parent
routine's locals is refused, the function stays a stub with its reason, and every case that reaches it is red —
never passed. The model-written test classes are proposals (C(7)) and are not in these figures.

### What moved, measured

- **Starter examples** (3.0.18 end-to-end check of every example). The PO demo and the 1,000-line example are now
  valid ABAP with no dead code: abaplint finds no parser error, no unreached routine and no clone on any shipped
  example. PO demo: 668 → 552 lines, 33 → 26 findings (two of them the 3.0.18 classic-API rule: SAP_WAPI_CREATE_EVENT,
  BAPI_PO_CREATE1), score 37 → 40, rules 12 (all now carried by a unit), process steps 84 → 97. 1,000-line example: still 1,000 lines; the fourteen copies of one routine became sixteen
  distinct order rules, the native SQL count, the document-flow `SUBMIT` and `CALL SCREEN 9000` are part of the run
  (switched by `P_TRACE` and `P_ALV`, which did nothing before); 45 → 40 findings (two of them the 3.0.18
  classic-API rule: GUID_CREATE, DATE_COMPUTE_DAY), score 45 → 40, 20 → 39 fill units. The invoice extractor
  reads its application-server file as three findings (6 findings, score 83).
  `Z_ORDER_INTEGRITY_CHECK`, `Z_EMPLOYEE_EXPENSE_VAL` and `Z_BUSINESS_PARTNER_SYNC` left the site in 3.0.17 and are
  now test fixtures. The 3.0.17 copies of the two changed examples stay as fixtures for the engine specs that need
  dead code and clones to read. `tests/starter-examples-3018.spec.ts`.
- **Process benchmark (300 blind cases):** unchanged by every change of this release — W1 81.9 %, W2 82.2 %, W3
  66.4 % node hits, W1+W2 check half 82.6 %, edges 71.6 %. The targets of item 8 (W1+W2 ≥ 87 %, W3 ≥ 75 %, edges
  ≥ 78 %) are **not met**; item 8 is cut from this release by owner decision (18.10.2026) and moves to the next
  quality slot, never into a feature release.

### Fixed — security

- The v3.0.17 security audit: SEC-2026-871, -872, -874, -875, -876 fixed; SEC-2026-873 fixed by owner decision (b);
  SEC-2026-877 to -884 (statements in code comments, no runtime effect) wait for the owner's decision on comment
  hygiene. Details stay in the sealed register.
- Next.js 15.5.25 → 15.5.28 (a moderate advisory for self-hosted ISR pages; the site serves ISR pages on Cloud Run).

### Fixed — the engine says only what it read (items 4 and the QA full review of v3.0.17)

- **A constant is a module call only when the program calls through it.** A `CONSTANTS` declaration whose value
  names a function module (`'REUSE_ALV_GRID_DISPLAY'`, say) counted as a call of that module, even when nothing
  called it; it now counts only when a dynamic `CALL FUNCTION` uses it, directly, through a structure component or
  through a plain copy made before the call.
- **A literal that starts with "Sys" is no system identifier.** `'Systemfehler …'` produced a High hardcoded-system
  finding; `PRD`, `SYS` and `CLNT` now need the shape of a system or client identifier.
- **Credit-management words in a literal are text, not logic.** `iv_text = 'credit risk ok'` beside an unrelated
  BAPI call produced a High credit-management finding; the words are now read in the code with literals masked.
- **The starter examples' engine defects E1–E10:** methods are units by their class (`CLASS=>METHOD`), with their
  declared signature; a program with no entry point gets one verdict, said alike in the process map and the
  transformation; the base request of a package with lists and no base value is an empty list its input check
  accepts; a classic API on the ABAP Cloud route and a file on the application server are findings that cost points
  (the coverage gap they left is gone); findings inside routines nothing calls are marked "uncalled" and still
  charged (owner decision CR-A6); a global work area types its lookup rows with every component the program reads;
  a change to an internal table reads as a change of the list in the Business view; the engine's own refusals carry
  no P0.
- **The carried QA findings** (3.0.18 items 1–7; about 250 findings resolved): a local RFC is no evidence of a released API, a file
  dialog is no completed transfer, Side-by-Side is not "highly compatible" with direct SAP table writes, a Public
  Edition target no longer assumes Level A against findings; contextual successors and the catalog's freshness
  stamp where they are promised; SAP-owned slash namespaces are not customer modules; a caught or resumable `RAISE`
  ends nothing, a gate inside a conditional block marks nothing unreachable, FORM parameters shadow constants; a
  nested `SELECT … ENDSELECT` closes itself; sparse rule IDs are listed, not ranged.
- **Handover:** code built before the latest decisions (a changed generation context) and the suite written for it
  now block the handover, and every place that names the blocker says "built before the latest decisions".

### Fixed — the screens do what they say (items 2, 3, 12 and the UX register)

- **Transformation: Cancel, lease and reload do what the screen says.** Cancel ends a pending contract read and
  lease request, and a lease that arrives after it is closed unused; a refused lease generates nothing; a refused
  contract is said before any click and keeps *Generate* disabled, and *Generate* waits until the plan before the
  click is read; the lease route needs a run id, answers 409 for a charge confirmation without an open lease and
  re-reads the project in its transaction; a reload opens an engine-led Node package at its first step; a changed
  generation context makes Testing stale.
- **Documentation ends cleanly:** after a failed part every sibling call settles before the run ends and releases
  its lease; a load error keeps the progress card with *Try again*; a failed artefact read ends the dashboard's
  loading state with a message.
- **The UX register:** every entry still scheduled to a released step is decided against today's code (57 fixed,
  7 obsolete through the rebuild, 25 open); the 21 scheduled to 3.0.18 are fixed — among them the error page shows
  a workspace card with the technical details folded away instead of the raw message, a disabled Analyze start
  and Register button say why under them, line anchors in the model summary open the source, the dashboard's Invite is a labelled
  button, the workspace says "Loading the workspace…" visibly after 300 ms, the Confluence export confirms that
  nothing was sent, the score's FAQ says it is Clean-Core.io's own measure and not SAP's Technical Debt Score.
- A same-page choice link settles at its place; the failed Execution status reads the receipt-backed result, not a
  client-written field.

### Fixed — the delivery packages (items 6, 13, 14)

- **The original's ALV display becomes the run's rows (CAP/Node).** `REUSE_ALV_GRID_DISPLAY`/`_LIST_DISPLAY` with
  `t_outtab` and `cl_salv_table=>factory` are read; the engine-written frame runs the body and then sets the rows to
  a copy of the displayed table, only when the routine reaches the display (a check at its entry or one on the
  request decides). The 1,000-line example answers its orders as rows with `P_ALV = X` and none without; where the
  engine cannot prove the display is reached, the frame says why in TRACE.md.
- **CAP authorization from the original's AUTHORITY-CHECKs.** Every check every run passes becomes a scope
  (`$XSAPPNAME.<object>_<activity>`) in the `Runner` role template of `xs-security.json` and the service's
  `@requires`; checks inside branches stay fail-closed in `srv/lib/authority.ts` and are listed as "checked in the
  code, not a service scope"; with none, the service requires an authenticated user. The development mock user
  `alice` carries the scopes. STATUS.md and TRACE.md say which role collection to assign. The demo grant of the
  authority seam applies only outside the production profile; a local container trial needs
  `-e NODE_ENV=development`.
- **The RAP implementation type follows the original:** a program that writes through a BAPI, a standard business
  object or a standard table gets `managed with unmanaged save`; one that writes its own table plus a change
  document or an update-task function `with additional save`; the reason stands in the behaviour definition and in
  TRACE.md. The saver names the access-layer methods but does not call them yet — STATUS.md lists it under known
  limits ("changes are not persisted until it is wired").
- **No activation cycle between the access interface and the logic class:** the types the interface takes live in
  the interface, the class keeps their names as aliases; the shipped `abaplint.json` checks `cyclic_oo`.
- **Honest packages:** where query and job hand no input to the logic class, the package calls itself a business
  library (QM-03, FI-F09); reason and message columns of the visible result reach the custom entity (QM-05); a
  unit the engine wrote entirely is never sent to the model; the SAP reference scan reads every valid reference
  form; a quoted zero no longer fails an inferred passing case; ABAP lines stay within 255 characters.
- **ABAP Unit results:** a red method of the model-written test class reads "model proposal, red in SAP" and is
  never counted as passed (owner decision C(7)); the four test states — case method created, case data carried
  completely, result compared, passed in SAP — stay four numbers wherever an SAP result is on record.
- Scaffold version 19.

### Fixed — documentation and design say what is true (item 13)

- **A short rule keeps its parent condition** (QM-06, FI-F11): business statements, functional requirements and
  the process document's rule rows say "Only when <outer condition> (Lnn): …", and an ELSE says which conditions
  did not hold.
- **The design describes the package that is delivered** (QM-07, FI-F02): the list of delivered objects comes from
  the package's own files, a delivered object is never called "not generated", and DCL with `pfcg_auth` is refused
  for a custom entity, with SAP's reason that a custom entity is protected in its query class.
- **A binding pre-posting check point** (FI-F01): where the program posts (`BAPI_ACC_*_POST` and the like), the
  design states the architecture decision — the check runs in the logic immediately before the posting call — with
  a channel matrix, and names the original's own check or says it is missing.
- **The rule register keeps three facts apart** (QM-09): statically mapped to a unit (from the package's trace),
  decided by an account, and behaviour-tested by a passing engine case.
- **SAP identifiers in model text are checked** (QM-08, FI-F12): a sentence whose scope item or app ID contradicts
  SAP's own record is dropped and SAP's title stands in its place; an unknown ID stays "to check".

### Fixed — model text is checked before it is shown (item 9)

- **"Ask this case" is grounded sentence by sentence.** Measured first, on 48 live answers over the six starter
  examples: no unanchored sentence today, but six declines were mislabelled as "named none of the evidence". Now a
  sentence without an offered anchor is dropped with a note, an invented anchor refuses the whole answer, a decline
  is said as a decline, and names and numbers in a sentence must appear in the facts or lines it cites.
- **The case prompt treats evidence as data:** every value is quoted inside a fenced block, comment lines are
  marked as comments.
- **A rule-based check for secrets and personal data** on case answers, fill bodies and documentation exports:
  passwords, private keys, API keys and tokens, e-mail addresses, IBANs (check digits verified) and phone numbers
  are masked; a fill body carrying a secret is refused, naming its kind, never its value.

### Fixed — tests prove what they claim, and the machinery (items 5, 10, 11)

- **Guards that prove what they claim:** the gate error texts are checked through the routes themselves; the
  activation gate fails for the right reason; documentation is shown only after its store; the owner-reference
  skips fail a release run (`CC_REQUIRE_REFERENCES=1`); the engine-version guard follows wrappers that forward a
  version to their callers; the level-D register is checked in the bundles and the signed bytes instead of by a
  literal source scan; every citation on a line is read; the scenario checker reads no null switch as case 0 and
  consumes each expected message once.
- **The acceptance suite drives the SAP trial itself** (`--trial-rap`): every kept RAP package is pushed to its
  trial repository, pulled, activated and run in ABAP Unit through ADT, and the numbers go into the suite report.
- **No abandoned Firestore channel after a test:** Playwright closes the context with its page still open, so the
  page's `pagehide` never ran and every test left its last channel open in the emulator. A shared test fixture
  closes every page before its context goes; a guard keeps every page spec on it.
- **The QA machinery:** the dev smoke check waits 80 minutes for the deploy pipeline inside a 105-minute job (the
  pipeline ran 52–54 minutes, the check gave up at 45); the UX review's request body is pinned to the parameters
  the pinned model supports.
- The ten slowest server-free specs named — compute-bound 300-case sweeps, none waiting for a window.
- Release records: the app's release dates match this file; both pack verifiers read a ZIP comment that contains
  an end-of-central-directory signature alike; every sync workflow runs one at a time.

### Not in this release

- Item 8 (the benchmark targets) — cut, see above.
- One manual UX review run to confirm the 06.10.2026 HTTP 404 is gone (the request body is pinned by a test; the run
  needs the owner's go).
- Offering the bounded repair of red model test methods on a screen (the core is built; where to offer it would be
  new UI).
- The reason columns of the QM program's characteristic and sample results as a second entity (owner decision
  18.10.2026: a later feature).

## [v3.0.17] — 2026-10-18

### Acceptance — RAP and CAP proven on SAP (roadmap 3.0.17, criterion 5)

Run on the SAP BTP trial on 18 October 2026 with the packages the engine of this release generates (acceptance
suite, one generation per case; the SAP side driven through ADT — abapGit pull, mass activation, ABAP Unit — and
Cloud Foundry `cf push` with only the trial manifest added). No hand edit in any package.

| Case | Route | Generation | On SAP | Tests |
|---|---|---|---|---|
| SD return credit reconciliation | RAP | 32 of 32 functions | 55 objects activated, 0 errors | ABAP Unit 25 green, 0 red, 54 skipped |
| PM shutdown slot plan | RAP | 21 of 21 | activated, 0 errors | ABAP Unit 6 green, 0 red, 46 skipped |
| QM inspection evidence | RAP | 17 of 17 | activated, 0 errors | ABAP Unit 30 green, 0 red, 48 skipped |
| Freight rate check (starter example) | CAP | 11 of 11 (1 engine-written) | `cf push` builds and starts | valid selection answered with 3 rows (90.00 + 12.5 % fuel = 101.25, NO_RATE, MANUAL); missing obligatory input refused 400 with the original's field; malformed body 400, service up; `npm test` 14 passed, 0 failed, 28 not run |
| 1,000-line order audit (starter example) | CAP | 20 of 20 | `cf push` builds and starts | valid selection: 4 records, complete; `days < 0` refused 400 with the original's message; malformed body 400, service up; `npm test` 14 passed, 0 failed, 18 not run |
| FI journal review (holdout) | RAP, checked locally only | 20 of 21 | not imported: the BTP ABAP trial shows every import to all trial users | gate passed; U10P2 a stub with its reason (a split part used the parent's locals) |

Every skipped ABAP Unit method names its reason (no recorded result of the original to compare, or a case ABAP's
typed parameters make inexpressible); none is skipped for missing code. The model-written test class counts as a
proposal, not evidence (owner decision 18.10.2026), and is not in these figures. Known and scheduled for 3.0.18:
the original's ALV list does not yet become the run's rows (the 1,000-line example answers `rows: []` with its
records processed); an error inside a step (expected: 500, service up) was not separately provoked in this run.

### Fixed

- **Analysis: the arms of the original's demo-case switch are no longer business rules** (3.0.17 item 8, owner
  17.10.2026, from the QM acceptance program: 31 rules of the form "CASE p_case has 32 branches; this one is for
  1", shown to business readers in Analyze and the documentation). Since 3.0.13 the rule register set a demo-case
  switch apart only when the case routine was performed inside the test of the demo flag; a program that performs
  it after that test, or checks the flag only with `IF p_demo <> 'X'. MESSAGE … ENDIF.`, kept every arm as a rule.
  Where a demo flag is declared, the case switch the golden master reads by shape (`readGoldenMaster`: a `CASE` on
  a selection parameter whose integer arms change the tables a baseline routine builds from literals) now counts as
  a demo-case switch too, wherever it is performed: its arms are counted apart with their numbers left free, like
  the other demo switches. Without a demo flag a `CASE` on a number stays a rule, as before, and a business `CASE`
  (over a document type, say) stays rules. The rule set is derived from the source, not stored in a run, so no
  engine gate applies. Shipped starter examples unchanged (none declares a demo flag), and so are the 300
  benchmark cases (none declares one either). `tests/demo-case-switch-rules.spec.ts`.
- **Transformation: a fill prompt fits the cap — the checks and rules a routine carries now count when it is split**
  (3.0.17, owner decision 17.10.2026). The engine split a routine into parts only by the lines and characters of
  its ABAP. The checks and rules that travel with a function were not counted, so a routine of 290 lines with 67
  checks and 51 rules stayed one part, and its fill prompt reached about 68,000 characters against the 28,000 one
  call may carry; only the platform context was cut, and the call was not sent. The plan now estimates each
  function's prompt the way the fill call builds it — the whole ABAP slice, the rules, the checks, the callees, the
  class text the RAP route adds and the whole platform context — and splits at the same top-level statements until
  every part fits. Every part keeps the whole ABAP of its lines, the checks and rules go with the part whose lines
  hold them, and the engine-written parent still calls the parts in order. The estimate stays above the real prompt
  of every unit of the shipped examples and the local acceptance programs, on both routes. A single statement too
  large for one call — a LOOP with dozens of checks — is not cut: the plan names it with its reason, and the
  pre-flight shows that reason for a function it cannot send. The shipped examples keep their functions; of the
  local acceptance programs five now split more routines, and none has a call over the cap any more (before: one
  call each of the PM and QM programs, about 32,000 characters). Scaffold version 15.
  `tests/transformation-prompt-split.spec.ts`, `tests/transformation-gate-repair.spec.ts`.
- **Transformation: "sample" is no longer read as demo data** (3.0.17, the acceptance set). The engine leaves a
  routine named as demo data out of both packages, and it decided that by finding DEMO, FIXTURE, TESTDATA or
  SAMPLE anywhere in the name. In the quality-management acceptance program the sample is the inspection sample:
  `ASSESS_SAMPLE`, the routine that judges each sample, was dropped with its eight checks, so neither the RAP nor
  the CAP package carried the program's core. A name *part* now has to start with DEMO, FIXTURE or TESTDATA, or
  say SAMPLE DATA. Every demo routine of the shipped examples and the test fixtures is still recognised; the QM
  program now carries all its checks (54 in units, none left out). Scaffold version 15.
  `tests/transformation-unit-plan.spec.ts`.
- **Transformation: the original's demo cases are demo data whatever their routines are called.** The engine
  already read the demo cases by their shape for the tests (the routine that builds the baseline rows from
  literals, and the one that switches the cases), but left them in the packages unless their names said demo.
  The QM program's `BUILD_BASELINE` — 580 lines of literal rows — went to the model to "fill" in five parts, and
  the PM program's `APPLY_CASE` was its largest unit (30,843 characters of ABAP, over the prompt cap on both
  routes). Both are now demo data like `BUILD_DEMO`: the model fills only the logic. PM: 17 units instead of 25,
  QM: 14 instead of 20, none over budget; the two shipped examples and the test fixtures are unchanged.
  `tests/transformation-unit-plan.spec.ts`, `tests/transformation-gate-repair.spec.ts`.
- **Transformation: the main path is ported from its own lines, or written by the engine when there is none**
  (3.0.17 item 6). The process function — `runSteps` on Node, `run_steps` in RAP — got the original's event blocks as
  its lines. A report that runs its statements without the keyword START-OF-SELECTION (ABAP treats them as an
  implicit one) gave it no line at all, and the model wrote the main path from a comment listing the calls; those
  statements are now its lines. A source with no entry point — the starter example `Z_ORDER_INTEGRITY_CHECK`,
  classes and a FORM nobody calls — runs nothing when it is started; its process body is now written by the engine
  and says so, instead of a region the model filled with a run order the original does not have. No shipped example
  or test program with event blocks changes; the head of a pool (CLASS-POOL, INTERFACE-POOL, FUNCTION-POOL, TYPE-POOL)
  runs nothing and is no entry point. `tests/transformation-unit-plan.spec.ts`,
  `tests/transformation-starter-gate.spec.ts`.
- **An example project edited in Analyze is the reader's code again** (QA review of 5fbd4c1f11c5). The Analyze tool
  skipped the personal-data hint for every project started from an example, also after the reader changed its
  source in the editor; only the unchanged text of a shipped example skips it now, as in the gallery and the
  own-code import. `tests/personal-data-hint-gate.spec.ts`.

- **The offline export verifier gives every check its own folder.** `scripts/verify-export.ps1` extracted an
  archive into a folder named after the clock and removed that folder first if it existed, so two checks started
  together shared it: the second refilled the first one's files, and a correctly signed archive could fail on the
  other archive's content (and, the other way round, a changed archive could be read against the right files). The
  folder now has a unique name per run. Seen as a flaky test locally; `tests/verify-export-runtime.spec.ts`
  ("checks started together each read their own archive").

### Tests

- **Every shipped starter example passes the Transformation gate in CI** (3.0.17, acceptance criterion 13). The
  gate — the engine prepares the package, the RAP scaffold is activatable for abaplint, the Node core type-checks
  with `tsc` actually run, the CAP shell compiles, every unit the model fills is anchored to lines of the original —
  ran in CI only on the PO demo: the other acceptance programs are not in the repository and were skipped there.
  It now runs on all nine examples, both routes. It found one gap, fixed in the same step: a source with no event block left the
  orchestrator to the model with no line to port (roadmap 3.0.17 item 6). `tests/transformation-starter-gate.spec.ts`.

- **The assistant's answer has room on a desktop** (owner 16.10.2026: "the answer window is far too small").
  The panel was 520 × 384 px and kept its six suggestions after the first question, so they took half of it
  and an answer showed in a slit; a long code line in an answer scrolled the whole list sideways. The panel
  is now up to 760 px high (never more than the window allows) and 480 px wide, 576 px on a wide screen; the
  suggestions fold away after the first question on every screen, as they already did on a phone; code in an
  answer wraps. `tests/mobile-responsive.spec.ts` ("desktop: the assistant").

### Examples: a side-by-side example without personal data (owner 16.10.2026)

- **New starter example `Z_SD_FREIGHT_RATE_CHECK` (407 lines): a freight charge check before goods issue.**
  It weighs each outbound delivery of a shipping point (real against volumetric weight), prices it from the
  carrier rate card (zone, express uplift, fuel and dangerous goods surcharges, minimum charge) and compares
  the result with the quote of the external carrier system, reached through an RFC destination; a quote far
  above the rate card holds the goods issue. The call to that other system is the one construct that makes
  the engine recommend a side-by-side extension on SAP BTP, in the Public and in the Private Edition, so the
  CAP route is visible without overriding the design. Until now only the 1,000-line order audit routed
  side-by-side, and it carries a fixed e-mail sender that raises the personal-data hint; this example raises
  none. The engine's Node/CAP package for it type-checks and its own checks pass before any model fill.
  Nine starter examples now. `tests/starter-example-freight-cap.spec.ts`.

### Changed
- **An unchanged starter example no longer shows the personal-data hint** (roadmap 3.0.17 (4), owner
  16.10.2026). Starting the 1,000-line order audit example stopped at a panel about its own fictional sender
  address, and two other shipped examples did the same — a warning about the product's own text, which tells a
  newcomer nothing and puts them off. A source is now recognised as a shipped example by its SHA-256
  fingerprint, taken after dropping a byte-order mark, turning CRLF into LF and dropping spaces at line ends
  and blank lines at the end — transport artefacts that cannot carry a value. Recognised, it skips the hint in
  the example gallery, the own-code import and the Analyze tool; change one character and it is the reader's
  code again, and the hint comes back on the same lines as for any upload. The panel's wording is unchanged and
  still claims nothing about what any source contains. The fingerprints are committed in
  `lib/shipped-example-fingerprint.ts` and `tests/shipped-example-fingerprint.spec.ts` recomputes them from
  `public/starter-examples/`, so an edited example fails the suite instead of drifting.
- **Testing the S/4HANA connection reads no business record** (owner decision 17.10.2026, data protection). The
  test sent HEAD — GET when HEAD was refused — to the saved address exactly as typed. The form asks for a system
  address, but nothing stopped one from naming an entity set with `$top=1`, and a Gateway answers HEAD by running
  the read and dropping the body; the body was cancelled unread, so nothing reached a log, Firestore or the
  browser, yet the tenant still read records for a request whose only purpose was to say "connected". The test
  now sends one request only, by owner specification (privacy by design, Art. 25 GDPR): `GET <service-root>/$metadata`
  — the schema, which describes entity types and holds no rows; an HTTP 200 confirms authentication and the
  authorisation for the service. No HEAD fallback, no CSRF-token fetch, no `$top`, no `$count`; the body is
  cancelled unread. The address is reduced to its origin and a plain path prefix, its query and fragment are
  dropped, a service named in it keeps `/sap/opu/odata/{namespace}/{service}` and loses whatever follows; without
  one, the test checks `API_BUSINESS_PARTNER`, the service the metadata and read routes default to. An address
  that names another OData root is refused rather than guessed at. The answer says exactly what was checked —
  "Reachable, signed in via Basic Auth, service API_BUSINESS_PARTNER found and authorised. Checked: the service
  description ($metadata, schema only) answered HTTP 200. No record was read." — and carries
  `checked.recordsRead: false`; a rejected credential and
  an unreachable host are reported as before, a missing service as a 404 that names the path. Reading one record
  stays a separate action in the Testing stage, now labelled "Read one record from the tenant", behind the same
  tenant-access, second-factor and rate-limit gates; it returns a count and field names, never a value. The host
  allowlist, the SSRF checks, the stored-credential vault and the limits are unchanged. `lib/s4-connection-probe.ts`,
  `tests/s4-connection-probe.spec.ts` (mocked SAP endpoint: no entity set, no query option, no body read).

### Route, from requirements the owner states in the source (roadmap 3.0.17, owner 17.10.2026)

- **The route recommendation reads the requirements a program's owner states in its comments, and says
  they were stated, not read from the code.** The router used to read constructs only. A program with no
  RFC to another system whose header binds operating requirements — one externally accessible service over
  several independent ERP systems, no ERP owning the workflow state, no new ERP-side table authorized, SAP
  BTP / CAP as the approved target — was recommended RAP, which was wrong for that owner. A new pure reader
  (`lib/abap/stated-requirements.ts`) finds labelled requirement items (`NFR-07:`, `REQ-3`, `Requirement:`,
  `Approved target:` …) and the items of a requirements block (`REQUIREMENTS`, `NON-FUNCTIONAL
  REQUIREMENTS`, `OPERATING REQUIREMENTS`, `ARCHITECTURE`, `CONSTRAINTS`) in `*` and `"` comment lines,
  keeps each with its lines and words, and classifies it as side-by-side, on-stack or neutral. A binding
  statement (must, shall, required, mandated, approved, authorized, governance, a prohibition) counts; a
  hedged one (could, consider, optional, preferred, future) is named but never sets the route; a mention in
  passing ("unlike CAP", "see the BTP docs", "via the released RAP APIs") and commented-out code are no
  statement at all, and a negated one ("must not run on SAP BTP") counts for the other side. Where binding
  statements set a target and the code does not force the other route, the recommendation follows them: the
  rationale quotes each statement with its lines, as stated in the source, and says what the code alone
  would have recommended. Where the code forces the other route — an RFC call to another system against a
  stated on-stack target, an enhancement, exit or modification (code that runs inside SAP's processing)
  against a stated side-by-side one — the code's route stands and the conflict is named. The statements
  never become findings or drivers, and the Clean Core score does not read them. Confidence for a route set
  by a statement is 70 (75 with a second binding statement), below every route the code drives; a conflict
  costs the code's route 15 points, contradictory statements 10. The Analyze route card names the stated
  requirement with a line anchor where no construct drives the route; the option comparison's engine facts
  say the same. Gated on the engine version (`STATED_REQUIREMENTS_FROM = '3.0.17'`): a run signed by an
  earlier engine re-renders exactly as before, and the change goes live when `APP_VERSION` reaches v3.0.17.
  None of the nine starter examples, the demo or the 300 benchmark cases changes route, score or words. A negated phrase counts for the other side ("workflow state must not be kept outside the ERP" is no side-by-side target); a hedge in a concessive clause ("…, although RAP could be considered") no longer erases a binding target before it; a range or list of labels ("NFR-01..06") is no label of its own; and where a stated target sets the route off the stack next to direct writes to SAP standard tables, the side-by-side track is partially compatible and names the writes to replace first (QA review of 081f6457d09e).
  `tests/stated-requirements.spec.ts`.

### Machine-readable marking of model-generated content (roadmap 3.0.17, AI Act Art. 50(2), owner decision 17.10.2026)

- **Every artefact a model wrote or co-wrote says so, in one statement:** `Generated with AI assistance (<provider>
  <model>) by Clean-Core.io <version>, <date>`, built in one place (`lib/ai-marking.ts`). It is the header comment
  of the file in its own syntax — ABAP `*`, TypeScript and CDS `//`, Markdown, HTML and XML `<!-- -->`, YAML and
  Dockerfile `#` — and the same statement as a metadata field: `aiGeneration` in the delivery package's
  `manifest.json` (per source: the files, the JSON files a comment cannot reach, provider, model, key owner, date),
  `<meta name="ai-generated">` in the HTML exports, the core properties of the Word exports, the description of the
  test-case workbook. Provider and model are never written into the code: they come from the model receipt of the
  call, which the server now verifies when it stores the generated package (`generationBinding.model`), the test
  suite (`testSuiteModel`) and the business layer (`businessDocumentationModel`) — account, stage and MAC, without
  the text of one answer (`verifyModelReceiptIssuer`) — or from the signed run's model card for the analysis
  narrative. A model-written artefact whose call was not recorded is marked with "provider and model not recorded".
- **What the engine wrote alone carries nothing.** Templates, records (README, STATUS, decision record, rule
  register), the engine's process documentation and the deterministic findings are not marked. In an engine-led
  package a file is co-written — and marked — only when its trace names a body the model filled in it; the
  engine-led suite is the engine's until the Testing stage writes one. The line numbers the package's check records
  name are moved with the header, so every line stated is a line of the file as it ships.
- **The signed audit pack carries the marking as a new, versioned field.** Packs are issued in manifest format 5
  (`5.0`, `5.1` with Ed25519), whose signed string binds `aiGeneration` — which artefact of the run a model wrote
  (the analysis narrative, not in the pack), the statement, provider, model and date, read from the signed run —
  in an `ai=` section after `covers=`. Formats 2 to 4 sign exactly the bytes they signed before and still verify; a
  format-4 manifest that carries the field is refused, and an edited or removed marking fails the hash. The web
  verifier and `scripts/verify-pack.mjs` read it alike; the script prints it.
- **An export with the text of several models names every one** (QA review of fddd9ce18548). The process
  document's Markdown and Word export used only the first statement when it carried both the business layer and
  the analysis model's proposal; it now writes one header comment line per statement, and all of them in the Word
  file's `dc:description`, joined by `; `. The Confluence pages write one comment line and one `<meta>` per
  statement. The delivery package's `aiGeneration` already lists every source.
- **The NFR and specification exports carry the marking in every format.** The Markdown and HTML of the
  non-functional requirements and of the specification (Design stage, copy and download), and the Markdown and
  Confluence page of the requirements specification, now carry the statement themselves — header comment, and
  comment plus `<meta name="ai-generated">` in HTML — exactly when the output prints a model proposal or a model's
  wording; the Word files follow the same rule. Without one they are unmarked, as before.
- No MCP endpoint exists, so the read-only MCP answers of item (3) carry the field when that step is built.
  `tests/ai-marking.spec.ts`.

## [v3.0.16] — 2026-10-16

### Fixed
- Security: SEC-66dd82b-01 — an audit pack of a manifest format that does not sign its issue date
  and run fields is verified in part, never in full: `/verify-pack` shows the warning verdict
  "Signature Verified (Export Details Not Covered)" and marks those export details as not covered by
  the signature; `scripts/verify-pack.mjs` prints its verdict in yellow and names the same fields.
  Packs of format 3 and later are unchanged.
- Audit pack verification (web and `scripts/verify-pack.mjs`) treats an archive whose end record
  sits inside the comment of an earlier, equally valid end record as not checked, so it never
  passes integrity (QA full review of 66dd82b73417).
- Deploy pipeline: the app and runner deploys of one branch run one at a time (a concurrency group
  per service, never cancelling a running deploy), behind a new `deploy-gate` job that checks the
  branch head before either deploy can queue; each deploy still re-reads the head as its last step
  (QA full review of 66dd82b73417).

## [v3.0.15] — 2026-10-16

### Transformation, from the second SAP import (owner 16.10.2026)

- **A simple SAP function module with an exact ABAP Cloud counterpart is written by the engine, not left as
  a stub.** The access layer used to leave every SAP function module the original calls as an open stub that
  raised its exception. For `DATE_CHECK_PLAUSIBILITY` the logic reads that exception as "implausible date", so
  every timestamp read as invalid and the program refused every run in a real system until someone wired the
  check. The default access class now carries the check in ABAP language means only: the date survives the
  round trip through the day count (`CONV d( CONV i( lv_date ) ) = lv_date`), as the function module accepts
  it, and raises where it raised `PLAUSIBILITY_CHECK_FAILED`. The test double runs the same code, and the test
  include gets `ltc_counterparts`, which asks the counterpart for valid, initial and impossible dates, so the
  SAP system the package is imported into checks the claim. The list is
  short on purpose and lives in one module, with the reason each entry is exact
  (`lib/transformation/released-counterparts.ts`); `CONVERSION_EXIT_ALPHA_*`, `DATE_GET_WEEK` and
  `DATE_COMPUTE_DAY` were considered and stay open because they are not exact for every input. A call whose
  parameters are not the module's own stays open too. STATUS.md and TRACE.md name the replaced calls. Scaffold
  version 13.
- **The tests the model writes run on the test double.** The one red method of 134 created the logic class
  with `NEW zcl_<x>_logic( )`, which uses the default access that calls SAP, so it tested the missing SAP
  connection and not the logic. The Testing prompt now names the class under test and the double
  (`NEW <logic>( io_access = NEW ltd_access( ) )`). Before the suite is stored, `NEW <logic>( )`, `NEW #( )`
  for a variable of that class and `CREATE OBJECT` without `EXPORTING` are rewritten to pass the double, with
  a comment at the top of the suite saying so. A creation that passes the default access class, or no
  `io_access` in any other form, is refused with its line and goes into the repair round. A suite stored
  earlier gets the same rewrite when Delivery places it into the test include. The prompt's last guideline,
  which still named `cl_abap_unit_test` and `cl_aunit_assert`, now names only `cl_abap_unit_assert`.
- **The CAP route, from its first deploy to SAP BTP** (the 1,000-line starter example, generated on v3.0.14 and
  pushed to the Cloud Foundry trial). Scaffold version 14.
  - The CAP action of a writing program is `runProcess`, not `run`. Every CAP service already has a method
    `run`, and CAP warned that the action shadowed it.
  - The server's type check now runs on every CAP/Node generation. The production build compiled the call
    that loads the TypeScript compiler to `undefined`, so every generation stored "type check not run". The
    error that crashed the trial run (a step calling `checked` with four arguments, TS2554) now goes to the
    repair round. The CDS compile check loads the same way.
  - An error inside a step answers 500 for that request, and the service keeps running. Before, CAP shut
    the server down on the uncaught `TypeError` until Cloud Foundry restarted it.
  - The delivery package keeps the engine's `package.json`, `tsconfig.json` and `Dockerfile` for an
    engine-led CAP package. Before, the template replaced `start: cds-serve` with a start that served
    nothing, dropped `test` and `compile`, and shipped a tsconfig without `allowImportingTsExtensions`
    (158 false errors).
  - The code checks no longer report `@sap/xssec`, `@cap-js/hana`, `@cap-js/sqlite` and `@cap-js/cds-types`
    as unused in a configured CAP package. CAP loads them through its configuration or a types reference,
    not through an import.
  - The engine cases' base request now carries a value for every selection range the original refuses
    when empty (`IF s_vkorg[] IS INITIAL. MESSAGE e…`): its DEFAULT, demo data or a fixed list. Before,
    31 cases did not run because the base request had no sales organisation.
### Data sovereignty over the model — Claude as an own key (roadmap 3.0.15, part B)

Built and switched off in this release: the Claude choice is not offered until the privacy policy, the
terms and the data processing terms name Anthropic (`ANTHROPIC_OWN_KEY_OFFERED`). What applies today:
no fallback to the platform key and "who answered" for the Gemini key.

- **Your own Anthropic key beside Gemini.** Settings asks which provider your own key belongs to —
  Google Gemini or Anthropic Claude — and stores one own key per account; saving a key of the other
  provider replaces the saved one. With an own Claude key every model stage runs on Claude
  (`claude-sonnet-5-5`, set in one place, `lib/model-providers.ts`) through the same server-side proxy,
  with the same answer schemas (as structured outputs), the same completeness check and the same model
  receipt. The key is sealed as before (AES-256-GCM under `BYOK_ENCRYPTION_KEY`, the provider bound into
  the additional data) and never reaches the browser. Keys stored before this change carry no provider
  and read as Gemini keys; nothing in production is migrated.
- **The key test spends no tokens.** An Anthropic key is tested against Anthropic's Models API
  (`GET /v1/models`) from the server.
- **No fallback to the platform key.** An account with an own key is never served with the platform key:
  a key the profile names and the store does not hold (`own-key-missing`), one the server cannot open, or
  one the provider refuses (`own-key-rejected`) stops the step and says so.
- **Who answered is shown.** Settings shows per stage which provider, model and key (your own or the
  platform's) answered last. The model receipt names the provider that answered (`anthropic` for an own
  Claude key; Gemini receipts unchanged), so a signed run, its audit pack and the delivery package's
  `STATUS.md` (new "Language model" row) name provider, model and key owner of the analysis. The signed
  payload's shape is unchanged; runs signed before name Gemini as they did.
- **Trust page: where your code goes.** Per provider, with links to the provider's own terms instead of a
  paraphrase, and the engine-only path named as the choice for code that may not leave.
- The platform's own key stays Gemini (part A, after the quality comparison).

### Security (audit of v3.0.14)

- Security: SEC-2026-842 — the stored business layer keeps only the SOP and RACI rows of a business
  step; a row of any other id is dropped when the layer is stored. Layers stored earlier render as before.
- Security: SEC-2026-843, SEC-2026-845 — the audit-pack verifier, on the page and on the command line,
  counts an archive's entries from its bytes and refuses one over the limit, or a ZIP64 container, before
  unpacking it.
- Security: SEC-2026-844 — the read of a project's stored artefacts checks read access again on the
  project document its transaction reads, and answers "not found" without it.
- Security: SEC-2026-846 — the test-run and artefact routes pass an error's text on only for the check's
  own refusal; any other error is logged and answered with a fixed sentence.

## [v3.0.14] — 2026-10-16

- **Stale code says what moved** (owner 16.10.2026). Code generated before a decision was confirmed in
  Management (or a rule decision or accepted requirement changed) read "Built for a previous source",
  although the source had not moved. Transformation and Delivery now say "Built before the latest
  decisions" and point to the Built on card; a changed source or target profile keeps its own words.
### Testing: a new Transformation makes the suite out of date, and the generation shows its time (owner 16.10.2026)

- **Regenerating the Transformation package makes Testing out of date.** Testing used to read stale only
  when the source changed; a new package left the test cases, the suite and the stage's state looking
  current, although they were written for and run against the previous package. The suite is now stored
  with the digest of the package it was written for (`testSuiteBasis`, written by the server only, and
  refused with nothing saved when a new package was stored while the suite was being written). A
  different package on the project makes Testing stale: the rail and the tool bar say "Test cases
  written for a previous generated package" with *Bring Testing up to date*, Delivery names the suite as
  what blocks the handover, and closing Testing without a passing run is refused until the suite is
  regenerated. A suite stored before this change carries no record and is not turned stale by the
  deploy. A recorded test run already stopped covering a changed package; the phase now says why.
- **Writing the suite shows what it is doing and for how long.** The same card as Documentation's: four
  stages (reading the signed source, writing the scenarios and the suite, checking the answer, saving),
  the elapsed time from the click and of the running stage, the number of model calls, and the expected
  time of one call ("about 1–5 minutes", from seven measured calls on dev). Once written it folds to one
  quiet line with the number of scenarios and the total time; a stop keeps the card and names the stage.

### Transformation: the generated ABAP Unit tests check something (RAP route)

From the first SAP activation of a generated package (the SD example in an SAP BTP ABAP environment
trial, 15.10.2026): ABAP Unit ran 77 methods, 37 green, 0 red and 40 skipped, and the demo cases that
ran green had compared nothing. Scaffold version 12.

- **The engine cases run in ABAP.** Each TC_ENG_* case used to be its specification in comments
  followed by a skip. Now the test writes the case's given/when/then as ABAP against the logic class
  and the test double of the access layer. A check case puts the case's input where the original's
  condition reads it (an attribute of the class, or a parameter of the check's predicate
  `when_g<line>`), asks the predicate and asserts the original's answer. A precision case assigns the
  value to the declared type (a selection input by the class's own selection type) and asserts the
  value it holds, the exact decimal result, or the overflow. On the CO, PP and SD fixtures and the PO
  demo, 102 of 122 cases now run; before, 28 did (only exact arithmetic). A predicate the model has not filled yet makes its
  case fail, not skip.
- **A case that cannot run says why.** An input-channel case (an empty request, "2026x", NaN, an
  invalid date, null) and the run-identity case have no counterpart in the logic class: the typed
  parameters of the service or the job check that input before `run( )` sees it. A check whose
  condition gives the engine no single input value (an `OR`, a constant) or names a value of unknown
  type keeps a skip naming exactly that. Never a pass without a comparison.
- **The golden master no longer reports a case it did not compare as passed.** Each demo case of the
  original still runs through the logic. With no expected result of the original on record, the case
  then reports itself as skipped ("ran; its result is not compared"). A refusal of a case is caught
  as its outcome, with the guard and the message, not as a failure of the run. Expected results
  (refused or not, values, row counts) are asserted where they are on record. That is the hook for
  the characterization samples of 3.0.17; nothing supplies them yet.
- The testing evidence and STATUS count the demo cases that compare a result separately from the
  ones that only ran.

### Large programs fit

- **A project keeps its large artefacts in documents of their own.** One project used to be one
  Firestore document of at most 1 MiB, and the SD reference program no longer fit: saving its
  business documentation would have made the project 1,229 KB, a regenerated package 1,018 KB,
  against a budget of 1,008 KB. Nothing was lost — the write was refused whole — but a large
  program could not keep its artefacts. The generated package, the process documentation, the
  business documentation and the test cases are now stored beside the project, one per artefact,
  split over several documents where one is not enough, written and read by the server only.
- **Existing projects load as before.** A project stored with its artefacts on the project document
  is read exactly as it was; the next write of an artefact moves it.
- **Nothing signed moves.** Signed runs, run manifests and audit packs are byte-identical, and every
  digest over an artefact — the stale reading after a source change, the test-run receipt, the
  generation token — is computed over the same content as before.
- **The Documentation and Testing stages store through the server.** Their writes, and the checks
  that made them safe against a second tab, run in one server transaction; the refusals read as
  before. A refusal for size now names the artefact or the project document it is about.
- No Firestore rules change.

### Documentation: SOP and RACI on the business level

- **One entry per business step.** The business SOP and the RACI used to have a row for every element of the process map — 196 for the SD reference program, "For each raw" and "No raw found?" among them, each with its own narrative, exception and guessed roles. They now have one entry per step the description lists under "How it works" (14 for the SD reference, 11 for the PO demo), and the model is asked for exactly those. Each step's technical steps (its decisions, loops, checks and calls) are folded underneath with their lines, on screen, in the Confluence page and in the delivery package's SOP file. The answer is much smaller: the SD reference is written in 2 parts instead of 4 (owner, 16.10.2026).
- **A layer stored before still renders.** It shows folded, with a note that regenerating SOP and RACI gives the business-level form. Nothing signed changes.
- **The "On this page" bar names the SOP & RACI card.** While the RACI was on screen, the bar marked "Open questions", because it kept the last section it had passed. The card has its own anchor now, and in a part of the page the bar does not name, nothing is marked.

### Side by side

- Transformation, side by side: Sync Scroll follows the package's trace instead of the scroll percentage — a line of the original brings its function to the top of the open file, a function brings its ABAP lines, and a newly chosen file opens at the function of the original's current line; a file with no traced function (TRACE.md, metadata, configuration) or a package without traceability says that sync does not apply, and on a phone the stacked panes say they scroll on their own (roadmap 3.0.14, item 6).

### Transformation — generation pipeline

- Acceptance suite: a Node scenario is judged by the generated package's own case of its ID. A scenario that names
  one of the original's demo cases — by the case switch in its input (`p_case`) or by its ID (`CASE-07`, `case_07`,
  `7`) — runs that case through the package in the confined executor, and its output is compared with the sealed
  expectation in memory: every expected value found and equal passes, a found value that differs fails when at least
  half the values were found, anything
  less is "ran, not judged". The report says per program how many scenarios ran, passed and failed; only IDs,
  verdicts and counts leave the comparison. The package's case module (`srv/fixtures.ts`) reads no file any more —
  its test reads the cases' JSON — so the executor can load it. RAP scenarios stay "not run here": they need ABAP
  Unit in an SAP system (3.0.14 item 3).
- Node: a whole number of the original (`TYPE i`, `int1`, `int2`, `int4`, `b`, `s`, `TYPE sy-tabix`) is a number in
  the package — in `srv/lib/types.ts`, the guards' values, the steps' arguments, the input contract and the
  original's demo cases (`int8` stays exact text). It was text while the fill prompt called counts numbers, and
  `values.lvCount > 5000` or `lvCount: rows.length` were the most frequent type errors of the acceptance runs.
  Scaffold version 12 (3.0.14 item 1).
- A type or activation error inside a check's predicate is named by its check (`predicate G-0523 line 1 — …`), and
  the repair round carries that predicate's previous body. Before, it read as "body line 1" of the unit, the round
  rewrote the step, and the predicate's error stayed through every round (3.0.14 item 1).
- A repair of gate errors (the activation check of a RAP body, the type check of a Node one) carries the failing
  body whole with its errors, its signature, its declarations and the names it may call — not its ABAP slice again
  and not the context pack. The largest units of SD, CO and PP sat just under the 28,000-character cap of a leased
  call with their whole slice; a repair added the failure and the previous body on top, went over the cap and was
  never sent. Measured on the six non-holdout acceptance programs: 7 units over the cap before, none after; the
  largest gate repair is 27,272 characters (3.0.14 item 2).
- The body guard accepts SAP's released interfaces as well as its released classes: `if_abap_behv=>mk-on` is no
  longer refused as "a call outside the logic class". The names come from the synced Cloudification Repository list
  (`released-interfaces.latest.json`, names only, written by `npm run sync:catalog` beside the class list); an
  unreleased or invented interface is still refused (3.0.14 item 4).

### Fixes from the QA full review of v3.0.13

- Security: QA cc210998fb05 — audit pack verification (web page and `scripts/verify-pack.mjs`).
- Account deletion: a project, example, ticket or file saved in a still-open tab while the deletion runs is deleted with the account; the client-creatable data is swept a second time once the profile is gone (QA 5a693a12546c). No Firestore rules change.

## [v3.0.13] — 2026-10-15

Transformation becomes a real tool: the generated ABAP has to pass an activation check before it is
called complete, it is written against a typed contract taken from the original's FORM interfaces,
and the side-by-side route is real SAP CAP around a typed Node core. Where a package does not pass,
it says so — *not activatable*, *not runnable* or *not verified* — instead of *complete*. The
original's own demo cases travel as tests on both routes. Measured with the real model on the seven
reference programs: in the fourth acceptance run 6 of 7 programs passed the activation check in all
three runs on the RAP route, and the remaining one (PO) passed in the fifth; on the Node route the
median is between 0 and 6 type errors per program, so that route is not yet type-clean everywhere.
Nothing generated has been imported into an SAP system yet. After two external reviews of the SD
example and the QA and security reviews of v3.0.12.

### Transformation: ABAP that activates (RAP route)

- **An activation check decides the status.** Before a package is stored, abaplint runs with exactly
  the `abaplint.json` the package ships (syntax and unknown types included), against the package's
  own objects and declarations of the SAP superclasses it uses. A parser or syntax error makes the
  generation *generated — not activatable*, with the counts of that run, in the record, `STATUS.md`,
  `TRACE.md` and on the Built-on card; the raw findings go into the package (`checks/abaplint.md`),
  and Testing cannot be closed on it. References to SAP objects the check cannot see are counted
  apart and named. Records stored before keep their words.
- **A typed contract before any fill.** The logic class declares the original's types as declared,
  its constants, its globals and selection fields as attributes under their own names, and one
  method per routine with the FORM's own `USING`/`CHANGING` parameters. Access methods are typed
  from their call sites. The empty scaffold passes the activation check before the model writes a
  line.
- **Guards run in the logic path.** Every carried check of the original has a predicate with the
  original's condition, called by the engine at the entry where that is exact, otherwise required
  of the body at the original's line — never only as a save validation.
- **The architecture follows the program.** A program that writes no table becomes a custom entity
  with a query provider; one that writes keeps the business object, run by an action with the
  selection.
- **Customer tables go through the access layer.** A customer table the original reads gets a read
  method, one it writes a write method, and one it types data by becomes a structure of the logic
  class under the table's name with the fields the original uses. A body that selects from or
  writes to a customer table directly is refused and told which method to call.
- **Fills against the contract.** The fill request names the class's attributes, types and access
  methods, the exact call syntax and how to call a guard. `WRITE`, `MESSAGE`, `ULINE`, SELECTs on
  SAP tables, undeclared names and classes SAP does not list as released are refused (released
  classes come from SAP's synced catalog). After the fills the activation check runs again, and its
  syntax and type errors become the repair reason of the function that holds them.
- **More room for repairs.** A generation may spend 16 further calls, after its 48, only on repairs
  of gate errors (at most 64 per generation; hourly limits unchanged), and a third repair round runs
  for functions the gate still fails. A single large function gives up the rules' text before
  context lines; its ABAP slice is never cut.

### Transformation: the side-by-side route is real SAP CAP

- **A typed Node core.** Every structure of the original is an interface, the globals are typed
  state with ABAP initial values, and each input table of the original is a named list typed by its
  own structure instead of one record list for all of them. A body that reads a field its types do
  not declare is refused, and `Number()` on any value is refused with what to write instead
  (decimal helpers, a digits check).
- **A real type check.** The TypeScript compiler checks every Node candidate with the package's own
  `tsconfig.json`. Type errors go back to the function that holds them; a package with type errors
  reads *generated — not runnable*, and one whose type check, cases or probes did not run in full
  reads *generated — not verified*. Testing cannot be closed on either.
- **A CAP shell around the core.** `package.json` with `@sap/cds`, a data model with one type and one
  entity per input structure, a service with the route's decision (a simulation for a read-only
  program, a run plus the written customer tables for a writing one), handlers that only delegate to
  the core, an access layer with remote services on released OData APIs of the curated catalog (mock
  data, placeholder definitions) and a refusal with its reason elsewhere, `mta.yaml` and
  `xs-security.json` without secrets.
- **SAP CAP is yours to install.** SAP's CDS compiler is under the SAP Developer License, so
  Clean-Core.io's server does not run it: `STATUS.md`, the README and the Built-on card say that you
  install SAP CAP (`@sap/cds` and its CDS compiler) and how to check and start the package
  (`npm install`, `npm run compile`, `cds watch`); the CAP capabilities read *to be checked in your
  environment*, never implemented. Where the compile ran (CI, specs, the acceptance suite) its result
  is reported.

### Testing: the original's demo cases are the golden master

- **Both routes carry the original's demo cases.** The engine reads the in-code demo cases of the
  original (fixture routines or a row-by-row baseline, the case switch that changes the demo data)
  and carries them over as test data — ABAP Unit methods on the RAP route, fixtures and a test file
  on the Node route. It computes no expected values: a case shows that it runs, not that its result
  is right.
- **Tests are counted honestly.** A test method counts only when it calls the code under test and
  does not skip; a skipped engine case reads *NOT RUN — not evidence*. The testing model's ABAP Unit
  class is checked against the class under test (undeclared methods or parameters, names over 30
  characters, reserved names), gets one repair round and is otherwise refused.
- **Probes reach the written functions:** a display filter, an additive recalculation and a
  negative write are read from where the original applies them and run over the whole process; a
  run that reaches a stub reads *not run*, never passed or failed.
- **Testing fits a large package:** its prompt carries the code, not the metadata and documents.

### Before, during and after a run

- **Every click of Generate is its own run with its own lease.** Cancel closes the run's lease and
  also aborts a pending read of the plan; a busy lease waits for a free slot instead of failing; a
  lease is usable only after its hourly charge went through; a slot held by a dead instance frees
  itself.
- **Fill calls think at a low level** (median about 5 s instead of two to four minutes per call), and
  a function too large to share a call goes alone and uncut up to 28,000 characters.
- **The start screen shows the plan and its limits** — calls, budget, calls at once, per-call
  deadline, time limit, prompt cap, generations this hour, expected duration; a plan that cannot
  succeed does not start and says why. Every function row says what is happening, and every failure
  its code.
- **After the run the result comes first:** the package listed by object with who wrote each part
  (engine or model), *Generate again* folded away.
- **A rebuild against a live decision on record** carries "DRAFT AGAINST THE DECISION ON RECORD" as
  the first line of every main file. SAP identifiers in the written bodies are checked, and a line
  reference outside a function's own lines is marked.

### Analysis precision (engine 3.0.13; a run signed by an earlier engine keeps what it signed)

- **Code behind a constant gate is unreachable.** `IF <constant> <> 'X'` with a stopping arm locks
  the rest of the routine: "In short" describes the path a run takes, a finding in locked code is
  labelled *unreachable* (still charged), and an input used only there selects nothing.
- **Demo switches and header rules are counted apart.** Arms of the demo case switch and checks on
  demo parameters leave the rule register, counted apart (SD example 73 → 40 + 33); numbered rules in
  the header comment become register candidates, "stated in the header, not read from code".
- **Negated claims stay negated.** A header that says what the program does *not* post is not read
  as a posting; `f <> 'X' AND f <> space` reads "is neither X nor blank"; an `IF` around the last
  step is optional, not a check.
- **`DESTINATION 'NONE'` is the whole literal**; a direct write to an SAP standard table is named
  beside the driver that chose the route; an authorization check counts as evaluated only when the
  next statement decides on `sy-subrc` (or on a copy of it), and a file-name validation only when
  its failure stops the program (SEC-2026-812, SEC-2026-813, SEC-2026-814). RESB beside AUFK alone
  is a reservation, and the IDoc sentence attributes SAP's classification only to SAP's modules.
- `tests/fixtures/engine-v3.0.12-frozen.json` holds what the v3.0.12 engine answered for the 300
  benchmark programs; a 3.0.13 change that leaks past its gate fails there.

### Engine rules (engine 3.0.13; none costs score points or chooses the route)

- **The server's date and time** is a finding where it decides something — a comparison, a
  deadline, a scheduled job — with the remedy `sy-datlo` or `cl_abap_context_info` and a
  day-boundary test case. A value only stored (`erdat = sy-datum`) is one note beside the findings.
  300-case benchmark: 175 → 96 findings, 104 programs carry the note.
- **Exit, BAdI and VOFM implementations** say whether the logic sits in the hook or is delegated.
- **Form output** (SAPscript, Smart Forms, Adobe Forms) is read; output management is an optional
  item. **ABAP proxies** are recognised: regenerated, not transported, with the question whether
  the process behind them still runs.
- **The customer's own enhancement point** (`ENHANCEMENT-POINT`/`-SECTION` in a Z program for a Z
  spot) is no level D enhancement and costs no score points.
- On the 300-case benchmark no route and no score changes. The demo gains one finding (the PO
  program compares and stores `sy-datum`): 33 findings, score 37, in-app.

### Level A–D beside what ATC reports

- **The expected ATC message stands beside the level** — "ATC expected: … priority n" or "ATC: not
  determined" — per object in the A–D panel and on every catalog object page. No level changed;
  `docs/design/abcd-vs-atc.md` sets out what SAP's public sources say the clean core ATC check
  reports, and how to verify it in a trial system.

### Design and Documentation

- **The RAP design speaks for its route.** No Node.js or side-by-side template text in a RAP
  design, object names from the scaffold, no promise of consistent reads from HANA MVCC or snapshot
  isolation; `developer-guidelines.md` is written from the package and the engine's findings.
- **The decision record names its weighing** of keep, standard, rebuild in-app, rebuild side by side
  and retire, and a circular reason ("as the target architecture says") is labelled as restating
  the choice.
- **A curated successor carries the catalog's review stamp** on the architecture canvas.
- **Documentation says what it is doing and how long it takes:** a progress card from the first
  moment (reading the run, reading the process, writing the description, writing SOP and RACI,
  storing), with elapsed and expected time and a clear end. Its business layer waits as long as a
  model call may take instead of 90 s, and a program too large for one answer is written in parts.

### Model calls and security

- **A per-account attempt limit at `/api/gemini`** before the body is read (60 a minute, 300 an
  hour per instance, answered 429 with `Retry-After`); administrators have an hourly model-call
  limit of their own; only the limiter's own refusal reaches the caller (SEC-2026-827, SEC-2026-830,
  SEC-2026-831).
- **The ATC gate never clears a finding its words do not classify** — such findings put it in a
  third state, *unreviewed* (SEC-2026-811). Acceptance-script fixes SEC-2026-815 and SEC-2026-816.
- **The Transformation phase goes stale on a changed context** (a rule decision, the decision record
  or an accepted requirement changed since generation); the Built-on card compares every fact.
- An absent option comparison is not labelled *proposed*; the SAP Cloud ERP Private target card
  names the former product name first in its text.

### Acceptance suite

- **Every reference program generated end to end before a release.** A suite runs the
  Transformation tool's own modules for each program and route with the real model (hard cost cap)
  or a stub, through the same gates and repair loop as the page, and records the gate result,
  functions written, engine cases and probes, duration, calls and cost per program, as the median of
  three runs. The external reviewers' scenarios are kept as sealed data; one program is a holdout
  without expectations.

## [v3.0.12] — 2026-10-13

Transformation is led by the engine: it writes the package's skeleton from what it already knows
about the original, the model fills only the function bodies, and every check says whether it ran
and whose code it judged — after external reviews of a CO, PP, SD and FI case. Routes, findings and
levels follow the DSAG ABAP guideline and SAP's own sources, each cited with its licence.

### Transformation: the engine writes, the model fills (ADR-101)

- **The engine writes the scaffold.** Types with the original's decimal places and bounds, one
  input contract for every channel, guards with their rule ids, a run store bound to a run id, an
  app factory that does not start a server on import, CSV with a formula guard, the call contract
  the tests use, and one function stub per reachable routine with its ABAP lines and rule ids. The
  RAP path gets typed CDS, one validation per guard, determinations, a behavior pool and an ABAP
  Unit skeleton.
- **Step-wise fills under a lease.** The model writes only function bodies, from that routine's
  ABAP lines, its rules and the facts the earlier tools established, in small calls (usually up
  to 14,000 characters; a routine that cannot be split goes alone, up to 28,000; at most four in flight, one lease of at most 48 calls per generation).
  A body is spliced between markers and refused if a character of the scaffold moves. Failing
  functions alone go back, for at most two repair rounds. Where no scaffold can be built, the
  single model call remains as the fallback.
- **A trace with line anchors.** Every function names its ABAP lines and rule ids in the code, in
  `traceability.json`, `TRACE.md`, `STATUS.md` and on the screen. Nothing generated is signed.
  Packages stored before 3.0.12 keep their binding and say they were generated in one model call.
- **Before the run:** optional quality tips (open rules, requirements, non-functional
  requirements, a design older than the latest run) with deep links and a way back, and a
  decision warning above them — never a gate. The warning reads the standard-fit gate: a design
  that weighed SAP's standard against RAP and CAP ends it; a decision record against a rebuild
  still warns. During the run the screen shows the earlier tools as a chain in workflow order with
  this project's numbers, then scaffold, fills and checks as they happen.
- **The design reasons with SAP's standard** (moved in from 3.0.13): the design prompt compares
  standard, RAP and CAP on the engine's option facts with a release-bound data contract (actual
  ACDOCA, plan ACDOCP or the planning source as configured, statistical key figures apart, the
  currency named) and refuses a circular reason; the delivery package carries
  `docs/cost-revision.md`.

### Checks that say what ran

- **Passed, failed or not run**, counted apart, and split by whose code decided: the
  engine-written code (precision, empty request, run identity, the engine probes) or the written
  functions (guard and record-count cases, any other probe). Green only when something of the
  written functions passed and nothing failed or was left not run. Records stored before the split
  read "reported".
- **Guard cases reach the written functions:** a case asks the check's predicate directly where
  the request cannot carry the value (a system field, a computed decimal, the record table),
  measured by mutation. Deterministic lints cover lenient number parsing, global state, run ids,
  decimals, CSV, a start on import, claimed integrations and ignored options.
- **The PO demo's engine cases run:** its obligatory `P_BANFN` gets a `DEFAULT` in the demo source
  (line count and every anchor unchanged), so the cases no longer all read "no valid base value
  known". The demo's headline figures stay: 32 findings, score 37, in-app.
- **Confined execution.** The engine pass and the failure-pattern probe pass load the generated
  modules in an SES compartment, with the probes and the outcome writer out of their reach; a
  module that patches globals can no longer report its own probes as passed. The isolated test
  runner speaks protocol 3 and is redeployed with the release.

### The route

- **On-stack constructs stay on-stack** (engine 3.0.12): BDC, native SQL, a local RFC
  (`DESTINATION 'NONE'`, `IN GROUP`), a Public Edition custom table and a frontend file upload or
  download no longer force a side-by-side route; the only side-by-side driver left is an RFC call
  to another system. On the 300-case benchmark 161 routes move from side-by-side to in-app (Public
  Edition 147 → 14 side-by-side, SAP Cloud ERP Private 42 → 14), none the other way.
- **A run keeps what it signed.** Every screen that rebuilds a project's evidence or route uses
  the engine of the project's signed run, so a run made before 3.0.12 shows its own findings and
  route, not the new ones.

### New findings (engine 3.0.12, from the DSAG ABAP guideline review)

- **Security review tasks:** an AUTHORITY-CHECK whose result is not read, dummy or wildcard
  fields, `SUBMIT … USER`, dynamic SQL clauses or file paths filled from input, `CLIENT
  SPECIFIED`, native SQL, generated programs, `CALL TRANSACTION` without an explicit
  authority-check addition. Tasks, not verdicts — no effect on score or route.
- **Possibly copied SAP code** (a Z/Y name over an SAP program, class, interface or function
  module, or a "copy of" header), at low confidence.
- **Classic programming models:** BOPF, SEGW and DDIC-based CDS views. **Parallel processing:**
  an asynchronous RFC that stays in the system is no RFC call; it is a finding of its own that
  names `CL_ABAP_PARALLEL` for ABAP Cloud while SAP's release data lists it as released.
- **Levels:** ALV, Dynpro and SAP GUI findings are worded by SAP Note 3578329 — level B through
  the listed classic APIs; a classic Dynpro or SAP GUI screen estimates as level B, not D
  (level C when its criticality is high). An
  estimate never yields level A: level A needs a released object from SAP's catalog.
- Design and Transformation tips name the ABAP Cloud successor of a classic concept (application
  log, background job, mail, BOPF, table maintenance); Documentation lists every modification and
  level D enhancement with its open questions; an imported ATC result may baseline legacy
  findings, never security findings.

### RAP scaffold

- **Authorization on:** both views check access, each has an access control that grants nothing
  until a developer writes the check (fail-closed), and the behavior's authorization helpers deny
  until filled.
- **An application job** for a program that runs in the background, a UI service for one that
  runs in dialog, or both — with the reason. An **access layer**: one interface per original with
  a method per SAP object read, written or called, a default that raises until connected, and a
  test double. **ABAP Doc** on every public method, anchored at the original's line.
- **abaplint under ABAP Cloud syntax** runs on the server when a package is stored, with 21 rules
  from Clean ABAP adopted (54 considered); the delivered `abaplint.json` is the same configuration.
- **abapGit metadata files:** every object gets its abapGit XML, the package its `.abapgit.xml`
  and `package.devc.xml`, so the package is laid out in the structure abapGit's serializer writes; the single-call RAP
  path writes the same class files. The files are format-checked against abapGit's serializers (as
  abapGit wrote them in SAP's own samples) and against SAP's ABAP file formats — **they have not
  been import-verified in an SAP system.**

### SAP identifiers

- **Every SAP name is checked against the best source that holds it:** an SAP page checked by
  hand, then SAP's documentation on GitHub (SAP-docs, CC BY 4.0), then the owner's curated lists
  (a name found in a list, never "verified"), then the catalog ("name found in catalog").
  Mismatches on name, protocol or release are said as such. Communication scenario IDs with
  letters are read; a model's line reference that disagrees with the engine's anchors is dropped.

### Sources and licences

- **Six sources sync weekly:** SAP-docs (CC BY 4.0), the DSAG ABAP guideline (CC BY 4.0), SAP's
  ABAP cheat sheets and the flight reference scenario (Apache-2.0), Clean ABAP (CC BY 3.0) and
  SAP's ABAP file formats (MIT). The sync stores commits, headings and hashes, no prose; every
  citation is registered as adopted, adopted with correction or not adopted, and a changed adopted
  section stops for review. All six are named on `/licenses`, in `NOTICE` and in
  `THIRD-PARTY-NOTICES.md`, and SAP-docs material carries its attribution wherever it is shown and
  in every export.

### Naming

- **Levels, not tiers.** The deployment choice, the analysis prompt, the option comparison, the
  target edition and the classification page speak in clean core levels A–D; a wrapper goes with
  an influence request to SAP and is never called upgrade-safe.
- **SAP Cloud ERP.** SAP S/4HANA Cloud Private Edition is now called SAP Cloud ERP Private:
  "SAP Cloud ERP Private (formerly SAP S/4HANA Cloud Private Edition)" at the first mention,
  "SAP Cloud ERP Private" after it. SAP S/4HANA Cloud Public Edition keeps its name ("part of SAP
  Cloud ERP" at the first mention). Screens, exports, prompts and engine findings from 3.0.12 use
  these names; a run signed before 3.0.12 keeps the words it signed.

### Fixed in the release run

- **CSV exports:** the audit pack's findings and the rule register neutralise a spreadsheet formula
  also when it follows leading spaces, through one shared guard (SEC-2026-803). The process-state
  confirmation reads its request body under a size bound (SEC-2026-804).
- **abaplint loads from `node_modules` on the server.** Bundled, it registered its handlers twice
  and every generation store answered 500 on a production build.
- **Test races:** specs that bundle a component write into their own process's folder, so
  parallel workers no longer read a half-written bundle; the benchmark's route distribution builds
  each side's evidence with that side's engine.

### v3.0.12 hotfix (13.10.2026)

- **`@abaplint/core` is a production dependency.** The server loads it from `node_modules`, and
  the production image installs no devDependencies, so every Transformation store answered 500. A
  guard holds every server-external package out of devDependencies.
- **A model call ends before Cloud Run does.** `/api/gemini` stops the provider call 270 s after
  the request arrived and answers 504 `model-timeout`; a generation lease lasts as long as its
  call budget needs (15 to 60 minutes) instead of a flat 15.
- **A leased call carries at most 28,000 characters** (413 `lease-prompt-too-large` above it); the
  orchestrator never sends a larger one. Every model call logs its token counts, never its text.

## [v3.0.11] — 2026-10-12

Every view opens with what the program is for, the documentation keeps rules apart that differ,
and a large program no longer freezes the page — after an external review of a real CO case.

### What everyone notices

- **What the program is for comes first** (ADR-098). Business, Analyze, Documentation and
  Management open with one shared summary built from what the engine reads: the business objects
  behind the tables, the selection screen's own texts, the values fixed in the code, what it
  produces, and whether it posts or changes data in SAP. Purpose, then what it changes, the result
  and who starts it; reads, rules and limits one level down. A model's wording, or the program's
  own headed header comment (*Author's claim*), stands first only when it contradicts none of those
  facts; the engine's sentence stays underneath. Management adds what the decision has to cover,
  with the open rules counted from the rule register.
- **A large program no longer freezes the page.** The process map, its summary and the phone's
  narrower layout are drawn in a background worker; the page stays usable and says it is drawing
  the map until it arrives. A program's map is laid out once per page, not once per view.
- **Reopening a project:** a one-line intro and the seven tools stand at the top of the Business
  view (ADR-099; a "Tools" menu on a phone). "Next step" says it is working the step out instead of
  standing empty, and "First insights" never stays on "Reading …".
- **Standard fit moves to the IT view** (ADR-096). For a program without SAP catalog successors it
  repeated "no catalog hit" once per rule group; the rules, the target's SAP pattern and the
  distance to standard are already on the page. Old links lead to IT.
- **One name for the score:** Clean Core Score everywhere; a score that was not computed says so
  instead of "0 / 100".
- **Economics: any currency.** Besides the list, "Other currency…" takes an ISO code (e.g. NOK);
  a code already in the list selects it there.
- **Delivery tells one story.** Downloading the signed audit pack seals it, and the page shows the
  seal at once — no reload. The next step is to download (seal) the pack while it is open, and
  "hand the package to operations" only when nothing is left; a still-needed item made on this page
  links to its section.

### Documentation and delivery

- **Rules that differ are never folded** (ADR-097). Rules at different places stay separate entries,
  even with word-for-word identical sentences; sentences that only describe ABAP mechanics stand in
  the technical appendix.
- **The main path follows the order a run takes**, in the process documentation and in the business
  SOP: alternatives before a shared step side by side — a CASE without WHEN OTHERS reads as one
  choice "or none of them" — a check inside its branch, an optional step marked as optional.
- **A program whose changes run only on a user's command** is introduced by what it shows; the
  changes follow as "on a user's command it can also …". A program that needs the user's front end
  is not said to run as a background job. A header comment that names a table the code does not
  write, or is in a language the check does not read, is not quoted.
- **One rule count per document:** the rule statements say how they relate to the register's
  business rules. A structure include stays in the technical appendix.
- **An absence is only stated when the code rules it out.** While dynamic reads or calls are
  unresolved, the documentation no longer says the program does not reconcile against the ledger,
  send mail or ask for approval.
- **The limit line names the business object of each master data table** ("Cost center master
  data (CSKS)"), not a generic "master and credit data".
- **Scope items are checked against SAP's titles**, each with a public SAP Help source; a scope item
  named for another area reads *mismatched*, not *not verified*.
- **The delivery package's STATUS.md** tells five rule states apart — not detected, not read, open,
  approved, changed on purpose — and no longer says the process was not reconstructed when it was.
  A **rule register** (`docs/rule-register.md` and `.csv`) carries every rule from current meaning
  to proposal, decision, implementation and test. The data mode is no longer guessed: it reads
  "not recorded" unless a run recorded it — neither "synthetic" nor "supplied by the caller", since
  a generated service may build its own sample data.

### Tests

- Server-free specs for the rule fold, the main path, the shared summary and its fact check, the
  rule register and its CSV, the master data wording, the scope-item check and the reading worker;
  rendered specs for the reopened workspace, the Business tool bar and a responsive page while a
  slow map is drawn.

## [v3.0.10] — 2026-10-11

Analyze leads with the score and what moves it, a failed test run can be closed honestly, and the
delivery package, the tests and the documentation say what they are based on — after an external
review of a real FI case.e

### What everyone notices

- **Analyze: the score is the hero** (ADR-093, mockup approved by the owner). The signed Clean
  Core Score with its band, the edition rule with the other edition's figure ("computed from the
  same findings; only one is signed") and where it comes from; below it "What moves it" — every
  deduction, largest first, with its lines, adding up to the signed score. Meters, the code
  inventory, the module heatmap and data coupling leave Analyze; the inventory is the IT view's.
  One "Add evidence" menu and one Export menu.
- **A finished project opens with its process.** In My workspace the project's name opens the
  workspace (Business view with the process map and First insights); Continue goes to the next
  open tool. Analyze links to "Process (BPMN)".
- **Every choice has one address and a way back** (foundation). A link to a choice lands on the
  element, not on the top of the tool, and the target offers "Back to …" the place the reader came
  from.
- **IT: a dependency graph** beside the object table — the same inventory and line ranges, as a
  picture.
- **The decision names the cost revision it was priced on** (ADR-092). A later cost change makes a
  confirmed decision outdated only when a different option is now the cheapest; otherwise it says
  "priced on revision N, costs changed since". Decisions confirmed before 3.0.10 say that the
  revision was not recorded.
- **Readable process and rules.** Process steps say what they do for the business ("Show the
  result list", "Read a file from the user's PC") with the SAP technique underneath; every
  business rule has a title in words — fields, operators and AND/OR — with the ABAP condition
  kept below it.
- **Every finding names the SAP object it is graded on**, or says it is a statement with no level
  — no bare question mark. The level facet counts statements as statements, not as Unknown.
- **The process map's buttons say what they do**, and Outline opens beside the map.
- **Requirements:** a requirement moved by its arrow stays under the pointer and keeps the focus.
- **Management:** the score trend with one run says what was measured, not what is missing.

### Testing

- **A failed or impossible test run can be closed** by the project owner with a reason (ADR-094).
  The project moves on, marked "Closed · not verified" — never "proven". Delivery reads "Ready ·
  tests not verified"; the audit pack carries the closure as a user attestation only. A newer run
  or other code makes it no longer apply. A run that gave no result is recorded with its cause.
- **The suite repair names the package's own import paths.** It used to tell the model "./app" for
  every route, so every repair of a package suite failed to build.
- **Tests trace the business rules** (ADR-095): the prompt asks for at least one case per rule (the
  first 60; rules past them are named as not given to the model and count as not covered), with an
  expected result the model states from the original ABAP, not verified; each case says passed
  (expectation not verified), failed on a rule marked to change, defect or not yet assessable. A
  shared-selection invariant checks that the list agrees with the totals and the export it finds, and
  a mutation probe says how many deliberate defects the suite catches.
- **Code drafts** follow four rules (no demo values in logic, full-key lookups, one selection,
  posted values kept); hard-coded document numbers are flagged.

### Delivery and documentation

- **The package tells the truth.** README is written from the files actually in the archive;
  STATUS.md and manifest.json state the decision, the business rules decided and open, the tests
  (passed, failed, closed or not run), the data mode and the known limits, each file with its
  status and SHA-256; docs/decision.md shows the score's deduction table. One consistent set of
  build and test templates on Node 22. The ERP publisher is a sketch, never a released BAdI.
- **SAP apps, scope items, APIs and communication scenarios named by the model are checked** —
  verified with source, mismatched, or not verified.
- **Documentation opens with one business page** built from engine facts only — what the program
  does, what it does not do, the limits of the reading. Every SOP sentence says whether it was
  reconstructed from the code, proposed by the model, or is a proposal not in the program; roles,
  approval and escalation are never stated as current practice. The technical reconstruction is
  the appendix; on the FI case 526 sentences become 83 entries.

### Fixed

- Three QA review rounds on dev: every finding fixed with a test or refuted with evidence; a phone
  layout that was twice the screen wide on Analyze and the demo.

### Tests

- Guards and rendered tests for the score hero, the testing closure, the rule trace, the invariant
  and the mutation probe, the delivery package, the business page and its provenance, the readable
  rule titles, the finished project's process and the choice addresses.

### Fixed after release (11.10.2026, same version)

- An open popover — "What the tools do", "Why?", the message popover, a glossary term, a level
  explanation — stands over the sticky bars of the page. The "On this page" bar cut through
  "What the tools do" on Documentation and Testing.
- A large program no longer freezes the page. Laying out the process map of a 1,500-line program
  took about a minute in the browser, a 2,000-line one several minutes; the map's flow router now
  needs seconds (2.6 s and about 15 s for the first build), draws the same flows, and the reading is
  kept for the page, so switching views and tools does not lay it out again.

## [v3.0.9] — 2026-10-11

The target names its SAP reference architecture, every tool has one "On this page" bar, Economics
helps you state your figures, and a Private Edition program no longer loses points for writing its
own tables.

### What everyone notices

- **The target names its SAP reference architecture** (ADR-089). Design and the workspace name,
  for the target and for each building block, the current reference architecture of the SAP
  Architecture Center that fits — linked, with how well it fits and why. The mapping is reviewed
  by hand; only the metadata is synced, every Monday, onto a branch that is reviewed before it
  ships. SAP's Architecture Center is credited on `/licenses` (Apache-2.0).
- **One "On this page" bar in every tool with sections** (ADR-091) — same place, same wording,
  sticky under the shell bar. Design and Economics have none.
- **Economics helps you state your figures.** The currency is picked from a list as you type —
  "EU", "Euro" or "Germany" offers EUR, "US" or "Dollar" USD — for the ten currencies our readers
  come from, and any other ISO code can still be typed. Every figure has a hint, its unit and a
  message that says what is allowed. Every proposed effort says how it was proposed, with this
  project's numbers (for example "668 lines ÷ 1,000 × 2–5 days"). The option cards show their
  figures instead of only a chip, explain what is still missing — the upgrade deferral, in plain
  words — and offer the input next to it. "Cost: Not determined" says why and leads to the missing
  field. Each section shows "Saving…", "Saved · time" or "Not saved · Retry". Nothing has a
  default: every figure is still yours to state.
- **A test status is read only from what the server recorded.** A stored "Simulated" names no
  execution any more; the mock-run label comes from the server's receipt of a run.

### Engine

- **Own Z/Y table writes cost no Clean Core Score points in Private Edition** (owner decision,
  10.10.2026). Public Cloud keeps the deduction; a write to an SAP table, or to a namespaced
  `/…/` table, costs the same as before in both editions. Runs signed before 3.0.9 keep the rule
  they were signed under, so their score still adds up when it is read again. The demo moves from
  23 to 37 in Private Edition, the reference analysis from 31 to 45 — both stay in the same band.
  The Clean Core Score page states the edition rule.

### Security

- **SEC-2026-758, SEC-2026-764:** per-account limits on projects and support tickets created
  from the browser. They take effect with the Firestore rules, deployed by hand right after this
  release — the app first, then the rules.
- **SEC-2026-759:** the client no longer reads a retired connection field; the production data
  that still held it was cleaned before this release.

### Fixed

- QA reviews on dev: every finding fixed or refuted with evidence.

### Tests

- Guards for the write limit (rules, against the emulator), for the retired connection field,
  for the score rule per edition and engine version, for the currency list and the Economics
  help, for the reference-architecture mapping and the "On this page" bar, and for the weekly
  sync workflow.

## [v3.0.8] — 2026-10-11

Search engines and answer engines hear the 3.0 story: the pages people arrive on say what they find,
the method pages describe the 3.0 chain, and no public text promises more than the engine answers.

### What everyone notices

- **The pages people search for say what they are.** `/sap-cloudification`, `/catalog` and
  `/abap-custom-code-analysis` have titles and descriptions written for the searches that reach
  them ("cloudify SAP", "cloudification repository viewer") — and say plainly that SAP has its own
  viewer. Every page in a sitemap keeps its title within 60 and its description within 155
  characters, so a search result no longer cuts the brand or the limits off.
- **`/how-it-works` and `/knowledge` describe 3.0.** The process as BPMN with line anchors, the
  Level A–D, the decision, then design, code draft and tests on the same evidence, sealed as a
  signed run — instead of the 2.x pipeline they still described.
- **One page answers "SAP clean core".** `/clean-core-explained` opens with a definition; the two
  PDFs point search engines to their HTML pages, and the three cloudification pages no longer
  compete — `/features/cloudification-catalog` hands over to `/sap-cloudification`.
- **Dated facts.** `/facts`, `llms.txt` and the landing FAQ say what Clean-Core.io is as of this
  version and what changed in 3.0, read from the version itself.
- **An honest comparison of ABAP analysis tools** on `/abap-custom-code-analysis`: the OWASP ABAP
  scanner, abaplint, ATC/Code Inspector and SonarQube, each with what it is for.
- **No text promises every SAP object a level.** Where SAP's published data holds no answer for an
  object, the level is *Unknown*, and every public text — landing, FAQ, `llms.txt`, README,
  whitepaper, guide, method pages — now says so.
- **A finished analysis is not overlooked** (ADR-090). "Result ready" on the Analyze chip and
  "Your analysis is ready" in the hub, until this browser has opened Analyze.
- **The main line on the first screen shows all of itself** — readable labels, a cue when more
  follows, the button inside its card.
- **A link to the process map lands on the map.** It used to stop a screen above it when the
  blocks above the map grew in steps; the page now holds the map for five seconds, and any wheel,
  touch, key or press of the reader — a scrollbar drag included — ends that at once.
- **Old layer addresses** redirect reliably on a fresh load, and the open-questions line no longer
  shifts the page.

### Engine

- **Batch input stays with its own call.** Two `CALL TRANSACTION … USING` on one line keep their
  own transaction, and a screen field belongs to the call whose table it was appended to — before,
  two calls in one routine each got every field. Where the table cannot be read with certainty,
  nothing is dropped.
- A batch input to a Create transaction creates a document; the data-effect sentence names
  batch-input changes; a `FOR ALL ENTRIES` guard counts only where it covers the read; constants
  that are only decision-table values are no business rule.
- The process benchmark (300 cases) is unchanged by these fixes.

### Fixed

- The route card says "not determined" when no route is on record; the rule that decides whether
  the signed route report is shown is its own module with a behavioural test.
- The exported overview draws a business-rule task as a task; the steering one-pager opens by
  click; exports wait for the saved RACI; Authorization values of any length are redacted.
- QA reviews of `32285ae`, `e8a1245`, `46ad87a`, `1e34e3a`, `dc0f92e`, `b651578` and `347c6b3`:
  every finding fixed or refuted with evidence; the refutations are in the sealed register.

### Search and answer engines

- The Organization carries `alternateName` and `knowsAbout` against the brand mix-ups;
  `/method/levels` dates itself as an ISO date; the PDFs are canonical to their pages.

### Tests

- The snippet-length guard reads every sitemap page's metadata; it loads page modules with
  `require`, since a run-time `import()` misses the path mapping on Node 22.
- A guard reads every public text that names the level and fails on a sentence that grades every
  SAP object without saying *Unknown*.
- The map-follow tests prove the follow is alive before they test that it stops.

## [v3.0.7] — 2026-10-10

The engine finishes what the ZMM review showed, the first screen says what it is, and every view
and Documentation keep only what their reader needs.

### What everyone notices

- **The first screen is named for what it is.** A new project opens on "First insights into your
  process", with one sentence saying it is the first reading of the program, not the analysis;
  the demo tour uses the same name. The main line of the process now stays on the right after the
  build-up — the overview on top, the detailed map below when you scroll.
- **The Management view shows only its own content** (ADR-087). The decision comes first: the
  question, the answer naming the option and who chose or confirmed it, the next step, the four
  options side by side and the record with Confirm. Beside it the distance to SAP standard and the
  readiness trend; below it one *Evidence* fold and one row of links to Business, IT, Economics and
  Delivery. No layer bar, no repeated cards, each fact once.
- **The decision's open conditions say what to do and link to the place** (ADR-085). "What it
  rests on" is one list — Need, Option, Costs, Architecture contract — each with its state, one
  line and one action that opens the exact place in Business or IT. The need condition counts
  business rules and decision points (12 and 13 for the demo), not every element of the map; the
  walk-through reaches every one of them. Limits nobody here can close are shown apart under "Stays
  open with the decision". The Costs row no longer says "Not determined" beside four priced
  options: Economics prices them on your own assumptions, and the decision does not record costs.
  Because the condition text changed, a decision with an open need that was confirmed before this
  release shows as outdated until it is confirmed again.
- **The steering one-pager prints on one A4 landscape sheet** (ADR-088) — no browser header or
  footer, links as plain text, ids only in the footer.
- **The IT view shows only its own content** (ADR-086). Its answer, four figures and the next
  step, then its own section bar — Findings, Objects & dependencies, Open questions, Route,
  Run & trust — with the current section marked as you scroll. Findings come before what the code
  uses; objects and their uses are one table, each use with its own lines; settled open questions
  fold under "Settled". Old layer links lead to the right place.
- **Switching views starts the new view at its top.** A place that belongs to the old view is
  dropped; a subject such as a code line stays, so the other view opens on the same thing.
- **Documentation says each thing once** (ADR-082). One *Export* menu (Word, Print/PDF, Confluence,
  Markdown, BPMN 2.0) instead of seven buttons; one card for model proposals; the open questions are
  the project's one list. Documentation no longer stores its files as generated code, so opening it
  first can no longer mark code as present. Blueprints stored before 3.0.5 keep their data behind
  one strip: download as it was, or replace with the code reading.
- **The process description follows a reader's questions** (ADR-084). Seven chapters in a chapter
  bar that stays in view, each with a count; the title leads with the process and the program; the
  run starts with how it starts, its selection screen and defaults; *Systems and data* says which
  rows each read selects and which values the program computes. *Who acts* appears only where the
  code proves an actor. Decision tables say how they are read; an open question shared by several
  rows is said once above the table. Two pictures from the engine: the main path as a flow, and the
  tables the program reads beside the tables it changes. The appendix opens with a summary table
  of the steps.
- **The owner can edit the RACI.** Every cell, role names and roles, saved through the server and
  then shown as confirmed by the owner, in the exports too; readers see it read-only. The SOP stays
  a model proposal.
- **Inputs are honest about what they do** (ADR-083). Transformation's checklist says it is kept in
  this browser only; the demo no longer shows a Delivery decision the product does not have.
  Re-reading or regenerating anything you already have asks first — *Replace* or *Keep mine*, with
  the cost line. An invited reader sees "Only the owner can decide or change this." instead of
  buttons that do nothing.
- **Analyze, first clean-up.** The route report survives a reload; one route card with its
  drivers, confidence and what it holds under, and "Decide in Management" instead of a route switch
  that recorded no reason; the strategy sentence the code did not support and a "Confirm" that
  recorded nothing are gone. A notice says when the source changed since the run. Nothing signed
  changes.
- **The Private Edition release is asked at the start.** Both start screens offer an optional
  release (default: SAP's latest list), handed to the first signed run like *Change target*; the
  target card says what the release means. Public Edition has no release row.
- **My workspace says what its row buttons do** — "Actions" and "Open project" on wider screens.

### Engine

- **Batch input is read field by field**: the effect reads, for example, "changes the delivery date
  (EKET-EEIND) via ME22" and is graded as a write to that table with SAP's successor.
  `CALL TRANSACTION` without `USING` is SAP GUI navigation, not batch input.
- **The authorization check is assessed**: only the LOW value of a range checked, a display
  activity while the program writes, writes without a check (findings without a score change).
- **The process follows ABAP's run order**: a reporting event that ends normally flows into the
  next; `STOP` continues with `END-OF-SELECTION`. A `CASE` with more than two arms gives one rule per
  arm; IF/ELSEIF and CASE chains that set one field become one decision table; user actions reached
  from a list are alternatives, not a sequence. Lanes are named *User* or *System* from role
  evidence.
- Internal-table changes are plain steps; the callback program is read at the call site; input that
  is read and ignored, data scope (`WHERE` filters), computed values and selection presets are
  reported.
- Measured on the 300-case benchmark: nodes unchanged, edges 66.94 % → 67.34 %; level agreement on
  the learning half 120 → 118 (two batch input cases now stricter), holdout 112 → 113. The demo
  reveals 12 rules instead of 11; its score is unchanged.

### Fixed

- QA full review of v3.0.6 (`3b742fc`): f7c64ceb4e3f, 29935b8109f6, 5b36ba237426, ae49537d00e3,
  e3d9cca3197b, f34458de6705, d0157527e4b5, bd707017502e, 5e3dfe48fec0, 6d987e6b97cd, e4e8e512167b,
  76b83beec3c3, fe125dab988e, a9af34d4346f, f34d31d63233, 73f480886489, 04ad2108af07, cb7ed86b0d3b,
  0ce264ac607d; 16 findings refuted with evidence.
- QA delta reviews on dev: 1bc866b7ca58, 785474c693d6, 4dab673673fd, f18d0ae677c4, 975b5ad60247,
  c65a238c3cd2, 59842baa5efe.

### Security

- SEC-2026-751 to SEC-2026-755 are fixed. Two of them, together with a tenant access request and
  the extensibility route becoming server-written only, took effect with the Firestore rules, which
  were deployed by hand right after this release (10.10.2026) and verified against the source on
  all six databases with `npm run rules:verify`.

### Tests

- The test server answers model calls with a stub by default; only listed specs may reach the real
  model, and a newer push cancels the older test run. Test runs and production still share one
  model key until a separate test key exists.

## [v3.0.6] — 2026-10-09

"Not determined" becomes a short list of open questions you can close, the Business view opens
on the process map, and the engine answers what SAP's catalog already knows.

### What everyone notices

- **Open questions instead of scattered "Not determined".** One list per project, grouped by
  what resolves each question: add the includes, name a call target, add ATC results, choose
  the target, add usage data, confirm the rules with the business. Each group names who can
  answer it and offers one action. A group ends resolved by evidence, answered (shown as
  confirmed, never as proven) or accepted as known open with a reason. An answer changes no
  score, level, bucket or route and never enters a signed run; it is stored by the server and
  opens again when the questions change. Everywhere else one line says how many are open and
  which comes first. List output, macros and code generated at runtime are named once as the
  limits of the reading.
- **SAP's catalog answers function-module calls.** A local call of a function module SAP's
  classification file lists is answered with SAP's state instead of "Not determined"; a module
  SAP marks as not an API is reported as a finding. SAP's published classification, never a
  check of what the call does at runtime. The demo goes from 11 to 8 open constructs; no
  example score changes.
- **The Business view opens on the process map.** Need & process is no longer repeated there
  (it stays in IT and Management); old links land on the map, and every imported usage record
  is shown beside it instead of the first five.
- **No "Run the analysis" while the first analysis runs.** The first look of a new project
  said the analysis was still to start while it was already signing — and the button could
  start a second one. Next step now says it is running. The first look also no longer waits
  forever for a process name when animation is off.
- **A tab from the previous build says so.** After a deploy, an open tab shows "A new version
  of Clean-Core.io is available" with a reload button instead of an error message.
- **Level chips explain themselves everywhere**, now also on the steering one-pager, the print
  sheet and the Analyze tables. The one-pager prints compactly instead of at 70 %.

### Engine

- `COMMIT WORK` is on-stack rework: a program whose only finding is an explicit commit is no
  longer rated highly compatible with ABAP Cloud, and every rationale says the commit gives way
  to the RAP save sequence.
- A callback's program is read from the writes before its registration; `MOVE … TO`, `CLEAR`
  and `INTO` count as writes.
- No sentence asks for an include upload the project does not offer.

### Fixed

- The target-change notice names only the tools this change made outdated; generation-log rows
  keep their own time; a usage count counts only when finite and not negative; the owner's
  invitation list reads every open invitation; Management's "choose the target" leads to the IT
  view's target profile once a run exists.

### Security

- Turning off two-factor authentication always needs a recent sign-in and cannot race a new
  enrolment. Seventeen findings of the security audits of 3.0.4 and 3.0.5 are fixed (sanitizer,
  account deletion, logs, error messages, review inputs). The Firestore rules narrow what a
  browser may write to a project; they are deployed by hand after this release.

## [v3.0.5] — 2026-10-07

The target system is asked again, the Management view answers keep, rebuild, move to SAP
standard or retire, and German ABAP reads in English.

### What everyone notices

- **Public or Private is asked before the first run.** Since 3 October a new example or upload
  was signed as Private without asking, and routing, score, design and the Management view
  followed a choice nobody made. Both start screens ask again, Private preselected.
- **The target can be changed later**, in the IT view's Target profile card: the dialog shows
  which objects change bucket, which tools become outdated and what it costs, then signs a
  new run. Changing the target of an example is free, also repeatedly; a confirmed decision
  shows as outdated.
- **The Management view leads with the decision.** The question as the heading, the four
  options Keep · Rebuild · Move to SAP standard · Retire side by side, each with what the
  evidence says, effort in days from your own Economics figures and cost as a simulation.
  Keep, Move to SAP standard and Retire are chosen right there, with a reason; Rebuild still
  goes through Design. "Distance to SAP standard" shows how far the program is from the
  standard on its target edition, the other edition in one line. "Do nothing" is Keep now,
  in Economics too. The steering one-pager carries the same picture. (ADR-079)
- **German ABAP reads in English**, the original in parentheses: "Lieferdatum aendern"
  becomes "Change delivery date (Lieferdatum ändern)". A name with an unknown German word is
  shown as written, never half translated. No model call.
- **"Work from this process"** is a band of its own under the map: the next step, the three
  views with what each audience gets, and the seven tools with their state.
- **Two names for two ways back:** "Back to project workspace · ‹project› · ‹view›" from a
  tool, "Back to My workspace" to the list of all projects.
- **Level A–D explains itself** on hover, focus or tap in the IT and the Management view.
- **The Transformation progress** follows the real steps with the elapsed time instead of
  standing at 95 % for the whole model call.
- **"Back to top of section"** appears only where there is something to scroll back to.

### Engine

- ALV callbacks (`I_CALLBACK_*`, `IT_EVENTS`, `ON END OF TASK`) are reached: the routines a
  list's user command runs no longer read as "never called".
- A change to an internal table is no database write in the call graph, so the requirements
  no longer say a program "only reads" the table it writes.
- A quoted literal passed to a function module stays whole; the batch-input recommendation
  no longer names the sales order API for every transaction.
- Process benchmark (200 cases): node hits and class results unchanged.

### Planning

- The security hardening planned for 3.0.5 moves to 3.0.6, together with "not determined"
  as open questions you can close; the rest of the engine review is 3.0.7.

## [v3.0.4] — 2026-10-06

Faster pages, the security audit of 3.0.3 closed, and review agents that cost cents again.

### What everyone notices

- **The start page loads faster:** on a phone the main text is on screen after 3.3 s instead
  of 4.8 s (local production build, Lighthouse median), and the page asks for 167 KiB of
  JavaScript before it is interactive instead of 408 KiB. The sign-in dialog, the database
  client and the animation code load after the first paint; the page looks the same, pixel
  for pixel. A finished Google sign-in is picked up up to about two seconds later than
  before. Analyze is ready about half a second sooner; Delivery loads its ZIP library when
  you build the bundle. Method and numbers: `docs/perf/REPORT.md`.
- **The name form in Settings** asks for a first and a last name of at most 100 characters,
  the same rule sign-up has always had.

### Security

- The Firestore rules hold the values of a profile change to the bounds sign-up holds, no
  browser can delete a profile (erasure runs on the server only), an upload's creation time
  is the server's, and an administrator's rights end with a suspension on the rules side
  too. Deployed on 06.10.2026.
- Deleting stored S/4 credentials removes the credentials and the profile entry in one
  step.
- The weekly catalog sync no longer leaves a write token where package install scripts can
  read it.
- Dependencies: proxy-addr 2.0.8, compression 1.8.2, source-map-js 1.2.2, fast-copy 4.1.2,
  firebase-tools 15.32.1.

### Review agents

- Every agent pins its model again (owner's decision, 06.10.2026): no Auto Router. One
  delta review of a push now costs about a cent.
- The security audit of a release reads what changed since the last audited release,
  including deleted files, and waits for the QA review of the same release.
- A release gets a full QA review only for a larger change, which the agent decides itself.
- The UX review is started by hand.

## [v3.0.3] — 2026-10-04

What the owner found reading 3.0.2 as a manager, an IT reader and a business reader, and a
specification an external implementer can build from.

### What everyone notices

- **A requirements workspace in Design:** functional and non-functional requirements are
  one module, started from one card on Design. It opens a specification document — title
  page, contents, nine sections from purpose to glossary, a traceability matrix — read
  from the code, completed by your decisions in side panels with suggested answers, edited
  in a controlled format, saved as you work, in full-screen focus mode, and exported as
  Word, Markdown, Confluence or print. Model wording stays an opt-in proposal; the
  specification is not part of the signed audit pack (ADR-078).
- **Documentation reads like the other tools:** a one-page summary with key figures, the
  main path, the rules and risks to know; sections as cards; steps as a timeline; open
  questions as a grouped decision list with what blocks the design first; 43 % fewer
  words, with everything else in the appendix (ADR-077, amended). The RACI shows every
  Accountable and says when a proposal names more roles than the process needs.
- **One calm header in every view:** the technical metadata sits behind Details, the
  project status is one folded row, the tools are one row with a single "What the tools
  do". In Management, Not determined is folded and grouped by kind, and the steering
  one-pager opens from the decision card and from Export.
- **Google sign-in works on the first attempt:** a second click no longer leaves a stray
  Google window, and a reload during the second-factor step says what happened instead
  of returning silently to the sign-in screen.
- **The process map fits a phone** at a readable zoom: on a narrow screen the main path is
  laid out in fewer columns; the BPMN file you export or edit is unchanged.

### Review agents

- The security audit gives each of its five consultants a fair share of calls, so the
  pipeline and cloud files are read again, in smaller batches; its cap is 46 USD (owner's
  decision, 04.10.2026).

## [v3.0.2] — 2026-10-04

A follow-up to 3.0.1 on the same day: what the first hours of 3.0.1 showed, and the
review agents made able to finish a release.

### What everyone notices

- **Documentation leads with the process description:** its business summary opens it,
  then the nine sections; the SOP and RACI follow, then "Explore the process" with the map
  and its chapters, then the technical trace as the appendix (ADR-077, amended). The demo
  shows the same order.
- **The tour starts at your next step** in every view and never scrolls the page on its
  own; it moves only when you go on to the next tip. On a phone no tip covers its target
  or the next-step button.
- **Testing reads model answers like Transformation:** a fixed answer format, tolerant
  reading, one automatic retry, and an empty test suite is refused before anything is
  saved — the previous suite stays.
- **Delivery's link to the tests** lands on the first step when no scenario is written
  yet; the result from your SAP system is read again when a read fails, and a failed read
  is said, never shown as "no result".

### Review agents

- The UX review of a release may answer with up to 48,000 tokens; the security audit's
  consultants too, with its cap at 28 USD (owner's decisions, 04.10.2026).

## [v3.0.1] — 2026-10-04

The first release after the 3.0 soft go-live. It works through what the owner found using
3.0 as a business reader, a manager and an IT reader, and through the full QA, security and
UX reviews of 3.0.0. Externally this is still 3.0. Sign-up and account are unchanged.

### What everyone notices

- **A project starts on its signed engine run and opens on the full process map** (ADR-072).
  The first look builds the process up in about 20 seconds, one headline per step — code
  read, process recognised, plain names, hard-coded rules, what is not determined, your
  process — can be paused or skipped, and ends on the process as numbered steps. With the
  model on, the narrative is written in parallel into the same signed run.
- **The Business view opens business-first:** one next step, the process in five to eight
  numbered plain-language steps with their lines, what it decides and what it changes; the
  figures are folded under "How this was read". Business keeps three sections (Need &
  process, Standard fit, Evidence & controls); costs and architecture live in Economics and
  IT.
- **Decide on rules:** every hard-coded rule is answered with Keep, Change, Drop or Clarify;
  Clarify asks its question and stays open. Steps of the process can be confirmed from the
  Business view, one by one or by walking through the process; the Confirmed count follows.
  Proven is not offered where nothing can prove it.
- **A branch in the code is a *decision point*;** *decision* means only the program decision
  — keep, rebuild, move to SAP standard or retire (ADR-073). Explanations open by tap.
- **Management leads with the decision:** its headline in plain words, the four things it
  rests on (need, option, costs, architecture contract), the open conditions as plain lines,
  and fit to standard as one figure — or "No SAP dependency" where the code uses no SAP
  object (ADR-069). The steering one-pager is one A4 page.
- **The IT view** states one honest state, what the code uses with its levels, and one
  not-determined count.
- **Design writes its content when it opens** (the functional requirements stay on a
  button): functional and non-functional requirements are read from the code, with questions
  for the business apart (ADR-070, ADR-074); the design document is an overview and four
  groups.
- **Documentation is a process description** a successor can read — purpose and scope,
  trigger and inputs, the process overview, decision points and business rules, exceptions,
  effects, integrations, controls, open questions, the technical trace as appendix — built
  when the stage opens and exported as Confluence HTML, Markdown or Word (ADR-077). The
  business layer (SOP, RACI) comes first as a picture (ADR-068).
- **Testing:** every scenario shows its details, where it can be tested and what it was
  derived from, checked against the source (ADR-071). On the ABAP Cloud route the result
  comes from your own SAP system — an uploaded ABAP Unit result or your confirmation, a
  self-declaration, never Proven (ADR-075).
- **Economics** is four guided steps with proposals taken over in one action, no raw
  floats, and the figures are stored: they survive leaving the tool and a reload. Keep and
  Do nothing get a maintenance-baseline proposal. Costs stay a simulation, never a quote.
- **Transformation** survives a model answer that is not clean JSON and tries once more on
  its own; the generate button names what is missing and never does nothing silently.
- **Tool marks:** a check only when the phase is done, a separate mark for started work
  (ADR-060).
- **Process maps** go one level up and down inline and in full screen, with the level path
  in the control row; details and dialogs stay visible over a canvas in full screen.
- **On a phone:** touch on every map, full screen with a clear exit, no page wider than the
  screen, the Terms gate readable and answerable, the assistant readable.
- **The assistant is the Clean-Core.io Assistant** — help with Clean-Core.io and the clean
  core method it works with, not SAP product support.
- **The home page, the demo and the public texts** describe and show the product as it is:
  new captures of the workspace, the demo answers rules as the product does and shows the
  process description.

### Engine

- Framework entry points that SAP calls by a documented contract are read as entry points,
  and residual constructs are named (ADR-066). `CLOSE DATASET` is folded, ALV events keep
  their scope, BAPI and function-module calls count in the fit figure.
- One line count, the editor's (668 for the 668-line example).

### Security and quality

- A report-only Content Security Policy without `unsafe-inline`, a nonce on per-request
  pages and `/api/csp-report` (SEC-2026-336, stage 1, ADR-065).
- The findings of the QA full review, the security audit and the UX review of 3.0.0 are
  triaged; confirmed ones are fixed or scheduled in `docs/ROADMAP.md`.
- Deployment skew protection: a page from an older build reloads once instead of failing.

## [v3.0.0] — 2026-10-03

3.0 gives every project one workspace, and the seven stages are no longer the product: the
process reconstructed from the ABAP code as BPMN, three views of it (Business, IT, Management)
and the seven stages as tools inside it. It is the release the 2.10–2.20 work states were
building towards (`docs/ROADMAP.md` §4). Sign-up and account are unchanged; the views are
presentation only and are stored nowhere.

### What everyone notices

- **Every project opens in the workspace** — Business, IT and Management view over the same
  facts, with layers, the process map and the seven tools side by side, each marked with what
  is on record and a green check once used (ADR-060). The administrator's preview switch is
  gone; examples open the first look; the announcements board is dropped (3.0.1, ADR-061).
  Existing projects open with their IDs, runs and signatures unchanged (3.0.2).
- **Every stage stands in one frame,** the workspace's, in the product and in the demo, so
  nothing moves between tools (ADR-063).
- **A demo project with a tour.** `Z_MM_PO_APPROVAL` in all views, a tour of twelve stations,
  progress kept only in the browser, "Show tips again" in the help menu (3.0.7). "Explore the
  demo" on the home page leads to `/demo/workspace` after sign-in (3.0.1).
- **A new home page** built from captures of the real workspace, not mockups; the catalog and
  knowledge pages keep their URLs, canonicals and content and take the 3.0 look (3.0.6). The
  share card shows the reconstructed process with a line anchor; FAQ, JSON-LD and `llms.txt`
  come from one source; `llms-full.txt` is new.
- **The Management view answers in one sentence** — at most six cards, the four buckets with
  *not assigned* as its own area, the readiness history per rule version, level A–D, what
  blocks the decision and the decision status; every number names its coverage and is
  reachable as text; costs only as a simulation with their assumption revision (3.0.10).
- **A professional BPMN editor** with properties, compare, tidy and import of BPMN 2.0 files
  as a new revision: line anchors are never taken from the file, everything without one is
  marked "added outside Clean-Core.io" (ADR-056). Whether SAP Signavio accepts our file is
  still not verified, and the product says so.
- **Documentation is written from the engine** — process skeleton, business statements,
  effect states and names — no longer by a model reading only the start of the code (3.0.5).
  Long lists start folded with a count and a summary.
- **Analyze shows each answer once:** score and findings on top, route and *not determined*
  beside them, detail behind closed sections; business value moved to Economics. The score
  bands are Clean-Core.io's own, derived from its deductions (5–59, 60–80, 81–90, 91–100);
  SAP publishes no Clean Core Score. Far from clean core reads red, then amber, then indigo
  (ADR-057).
- **Analyze, Transformation and the fit panel read the project's evidence from the server,**
  as the signed run does.
- **An SAP object written directly is level D,** whatever its own level, and its own level is
  shown beside it (ADR-062). An include that was not uploaded is named, not read as clean.
- **Testing is one guided flow;** a mock run reaches the isolated runner or says why not.
  Delivery is the handover: evidence chain, package, who confirmed what. New packs are titled
  Audit Pack.
- **SAP BTP keeps its name:** "SAP BTP, part of the SAP Business AI Platform" at first mention
  and SAP BTP after it; SAP's own service names are kept (3.0.15, ADR-064).
- **Accessibility baseline:** keyboard paths, screen-reader headings and live regions,
  `forced-colors`, phone layout in breakpoint S, print layout, "Keyboard shortcuts" in the
  help menu (3.0.4).
- **The whole app on one design system** (Block D): every screen on the `DESIGN.md` tokens and
  components, the old dashboard rebuilt as My workspace, native dialogs replaced; the design
  guards now demand zero exceptions.
- **Terms of Service v2.2.0** take effect on 3 October 2026: section 4.1 says which results the
  deterministic engine computes and which a model writes. Every existing account accepts it
  once at its next sign-in; sign-in and data are unchanged.

### Security

- **BYOK hardening (3.0.13):** a truncated or aborted model response is not a result and gets
  no receipt; the provider is recorded explicitly; the BYOK tier rule is checked on the server;
  key test, save and removal are limited per account; errors are logged as codes; a missing
  Terms consent is not treated as accepted; BYOK keys have their own versioned encryption key,
  and the production deploy stops without it.
- **Blocked accounts lose Firestore access immediately** — the rules read the account status
  on project, run and user documents (3.0.12; deployed by the owner before the app).
- **Generation is stored server-side with compare-and-swap** against a token read before the
  model call; two tabs cannot overwrite a newer generation (3.0.11).
- **A project that would outgrow its document is refused** with 413, and the draft is kept.
- **The external review of 02.10.2026** (Codex, twelve code and architecture passes, plus an
  external audit of copy, privacy, SEO and security) was verified finding by finding: fixed
  with a test, refuted with evidence, or scheduled after 3.0 (3.0.16). Details of security
  findings stay private.
- **Production gets a sealed smoke check after every `main` deploy**, and the rollback command
  is documented.
- The security audit of v2.20.0 (steps B, C and F, rules with field checks), a hardened health
  check (key floor, audit rows), Ed25519 verification on `verify-pack`, dependency updates
  (basic-ftp 6.2.1, GHSA-c475-qrg2-pj4r).

### Behind the scenes

- The engine: Codex code-engine pass, target profile as an input through analysis, catalog
  lookup, result, decision and receipt (7.10), with the PCE catalog shipped; business
  statements in English. The SAP catalog left every first-load bundle.
- QA: the carried register went from 254 to 77 open findings (108 fixed with tests, 23 already
  fixed, 46 refuted); the full review of v2.20.0 fixed 256 medium/low findings.
- Public repository text: one inventory (`docs/registers/public-texts.json`), 49 documents
  moved to the archive, everything public in English — documents, code comments and test
  titles (3.0.8, 3.0.14). The public-text guard is armed and fails on German prose.
- SECURITY.md 5.0 and the security parts of ARCHITECTURE, OPERATIONS and DATA-RETENTION
  checked against the code.

## [v2.20.0] — 2026-09-28

The process gets more accurate: measured against a new benchmark of 300 constructed,
blind-written and cross-checked ABAP cases (`docs/prozess-benchmark/BERICHT.md`),
the reconstructed process skeleton hits 81.1 % instead of 61.3 % of the target nodes, on the
hidden test half 82.1 %; on the hard, object-oriented third wave 72.3 %
instead of 39.5 %. The business statements say almost nothing wrong any more, and a Model proposal with
evidence and contradiction marking is ready for the workspace preview (17.10).
On top of that, the start of Block D — the whole app of a piece along `DESIGN.md`, before 3.0 —,
step A from the security audit of v2.19.0 and the findings of the full review.

### What everyone notices

- **The process from object-oriented code and from module pools is complete.**
  A method call used not to be a step: if a report called `go_x->run( )` on a
  class in the same source, the whole method body was missing from the process. Now it opens
  a subprocess like a `PERFORM`, and a call to a foreign method stands there as a
  call. Dynpro modules and function modules are entry points, even if the source
  additionally writes an event such as `LOAD-OF-PROGRAM`. A FORM called via `PERFORM`
  no longer additionally appears as a start of its own, and a popup
  (`MESSAGE … TYPE 'I'`) is a step the user confirms. Measured against a
  new benchmark of 200 constructed ABAP cases (`tests/prozess-benchmark/`):
  node hits across pasted programs with includes from 61.3 % to 69.4 %, on the
  test half that stayed hidden during development, from 61.9 % to 69.1 %.
- **Every level of the process has a visible start, and an early end is
  recognisable as such (ADR-054).** If you expand a subprocess, it begins at
  a start event on its `FORM` or `METHOD` line. A `RETURN`, an `EXIT`
  outside a loop or a `STOP` in the middle of a routine ends on an end event
  of its own, labelled "End (early)" and with the condition verbatim on the edge —
  instead of running silently into the shared end. A `CHECK` stays a conditional flow.
  Events count nowhere as a step. Measured on the process benchmark: node hits
  from 69.4 % to 78.7 %, on the hidden test half from 69.1 % to 78.8 %.
- **What the runtime calls also begins in the process.** A `RAISE EVENT` is no longer an
  error end that cut off the flow, but calls the handler bound via `SET HANDLER`
  — but only if the registration was passed through beforehand and is
  nowhere deregistered. After `LEAVE TO SCREEN` the flow no longer continues.
  Callbacks (`ON END OF TASK`), ALV event handlers, BAdI methods (`intf~meth`) and
  redefinitions of a superclass that is not in the upload are entry points instead of "not
  reached" — with the note that their trigger is not in the code. Final result on the
  benchmark: 81.1 % (test half 82.1 %); on the hard third wave 72.3 %.
- **The business statements of the Business view no longer say anything the code does not carry.**
  Five independent reviews over 2,273 target statements found the same errors: `CHECK` read
  everywhere "kleinere werden übersprungen, die Schleife läuft weiter", every `sy-subrc`
  became "Ohne Treffer", `GET PARAMETER ID` a logical database, every
  transaction an "Anlage", `MESSAGE … INTO` an output, and routines in the
  same source were called "im gelieferten Code nicht belegt". Now the statement follows the
  statement in the code: `CHECK` names the consequence of its location, after `sy-subrc` stands what the setting
  statement means ("Ist die Sperre nicht zu erhalten, …"), a called routine says
  what it does. On top of that, one statement instead of five identical ones, correct articles before field names and
  German terms for the SAP standard tables and fields. In the reference corpus
  no statement violates any of the 166 forbidden assertions any more (four before).
- **Business statements in plain language from the model, the statement from the code as evidence below
  (17.10, with the workspace preview).** A button in the Documentation lets the
  model propose a business statement per step and says beforehand what that costs: one
  model call, not on the analysis runs, but on the hourly limit. The proposal
  stands on top with *Model proposal*, the engine's statement below with *Reconstructed* —
  it never drops away. If the proposal says something the statements at its lines
  do not carry — a "displayed" message that `MESSAGE … INTO` only writes into variables,
  a "program end" before an `END-OF-SELECTION` —, it carries *Contradicts
  the evidence* or *Not supported by the code*, with the reason on request. The
  proposal lies outside every signature; without it the page stays as it was.
  The basis is a blind assessment of 2,273 target statements by five judges: the
  model hits the business meaning in 86.5 % of cases, the engine in 10.3 %, but the
  model invents more often (39 against 11 false assertions).
- **The seven stages have a header.** Every stage carries its name from the same
  list as the stepper, in 22 px / 800, with a neutral icon instead of a green bubble and
  "Back to workspace" above — the link leads back into the view and layer from which
  the stage was opened. The Documentation stage is called "Documentation" everywhere.
- **The Analyze stage is rebuilt (D.10a).** Colours from tokens instead of a palette of its own, one type scale, four button styles, no emojis and no AI symbolism; green only where something is evidenced. The title is now "Analyze", as in the stepper. An invented route rationale ("AI analyzed legacy database joins…") now honestly reads "No rationale was recorded for this route."
- **Stepper, notices and error pages speak one language.** Outdated states are
  a warning instead of pink, error pages and empty states use the same building blocks,
  the stage labels are no longer 9 px small.
- **Focus visible everywhere.** Every operable element shows the same
  focus ring when tabbing, also outside the new workspace; anyone who has set reduced
  motion no longer sees CSS animations.
- **Date and number look the same everywhere** — "15 Sep 2026", times with their zone,
  independent of the browser's language setting.
- **Blocked accounts no longer read anything via the API either.** The project routes check
  the account status like the Firestore rules.
- **The consent before the analysis can no longer be skipped via the address.**
  Only a saved example project is exempt from this.
- **A deletion stays a deletion.** Registration, MFA reconciliation and
  model settings no longer recreate a deleted profile; an invitation
  is not created under a deleted project.

### Security (audit of v2.19.0, step A)

- Document IDs from a request are checked in one place before they form a
  database path — in around twenty routes, held by a guard
  (SEC-2026-514).
- The S/4 routes no longer pass any response text of a token or metadata endpoint
  to the caller (SEC-2026-525); three routes answer with fixed wording instead of
  internal error texts (SEC-2026-481, -492, -497).
- The audit itself: 81 verified findings, 55 scheduled, 26 refuted — the first
  run with the batch check.

### Behind the scenes

- **Design guard with ratchet (D.1):** 19 rules from `DESIGN.md` across all
  UI files; per file and rule the count may only fall, new files have no
  exception. The stage frame is already at zero.
- **The building-block library is complete (D.5a–d):** dialog and message popover with
  a shared modal behaviour, checkbox, radio group, select, textarea, switch,
  skeleton, busy state on the button, expand, tabs, "Show all N" in tables,
  date display, the severity of a finding as the fifth fixed list and chart colours
  from tokens.
- **Foundations (D.3):** text roles `cc-text-*`, `lib/format.ts`, one print rule for
  the whole page.
- **`DESIGN.md` 1.5 (D.4):** the decisions of 24.09. as ADR-047 to ADR-053 —
  12 px for meta/chip, 2 px only in chips, stage header 22/800, severity as a fixed list,
  tokens in public too, dashboard and stage demo are rebuilt, the German
  Datenschutzerklärung as the legal-text exception.
- An overload at Gemini and a foreign time zone name no longer break tests;
  `CcButton` keeps a passed `aria-busy`.

## [v2.19.0] — 2026-09-24

The isolated test runner (8.9) is built and running, the mails arrive at Microsoft,
and the full review of v2.18.0 is worked through. The new start page and the workspace
for everyone stay held back for 3.0.

### What everyone notices

- **Mails land in the inbox instead of spam — at Microsoft and Gmail.** All mails to
  users have a plain layout: paragraphs, a single visible link at the end, no
  large button, no emojis, always with a text part. The address confirmation links to
  clean-core.io instead of a Firebase address. In the seed test Office 365 rose from 4 to
  7 of 8 mails in the inbox, Outlook.com from 1 to 8 of 8; Gmail stayed at 8 of 8.
  GMX and web.de keep filtering — there the sender's reputation counts, not the content.
- **An overload at Gemini no longer aborts the analysis at the first no.** If
  the model reports "high demand" (503), the server asks again up to three times, as it already did
  for a quota limit.
- **Two open tabs no longer overwrite each other's Transformation.** The server
  saves code, test suite and status in one transaction, checked against the state on
  which the generation began; a design changed in the meantime leads to an
  understandable rejection instead of silent overwriting.
- **Blocked accounts lose access immediately,** not only when their sign-in token
  expires. The Firestore rules read the account status; rolled out on 24.09.2026.
- **The route map shows the signed confidence,** never again a number from the
  model text.
- **"Not determined" no longer disappears** in the A–D display of the process map.
- **The BPMN editor saves what is on the canvas,** even if you save directly after
  a change.

### Test runner (8.9)

- Generated tests run in a Cloud Run service of their own without roles, without secrets and
  without an open network; a live run reaches the tenant only through a proxy of the app that
  inserts the credentials itself. The live path stays locked until the negative test on the
  deployed profile, the IAM check and an evidenced check of our own are in place (decision
  24.09.2026: no external audit).
- The runners' self-test runs from the admin console with one click; "incomplete"
  never looks like "passed".

### Behind the scenes

- The security agent checks its candidates de-duplicated and in batches with the code at the
  cited lines; what it could not check it names by name, and the report then
  no longer says "Risiko niedrig". Budget 5 USD per release.
- The UX agent measures against the binding target picture, the mockups 2.8.
- Tests with the Firebase client now run only against the emulator and with throwaway accounts.
- The automatic analysis via URL parameter is removed; sending to the model always checks
  the same preconditions as the button.
- A Transformation without a valid test suite is not saved.
- A `JOIN` in an SQL string no longer creates an invented table dependency.

## [v2.18.0] — 2026-09-24

Phase 8 of the roadmap, "Decide and hand over", except for the isolated test runner
(8.9). On top of that, the first parts of 3.0 behind the admin switch and the model measurements
from §17. v2.16 and v2.17 never appeared as versions of their own; their steps are
in v2.15.0 and in this one.

### What everyone notices

- **The Documentation stage reads the whole program.** Until now the model got the
  first 1,000 characters each of code, design and analysis and wrote from that a blueprint
  with roles, KPIs and durations that appear nowhere in the code. Now the
  documentation is created without a model call from the engine: process steps with line anchor,
  business statements, effect status of the update task and the lanes the code evidences. What the
  code does not say — process owner, roles, KPIs, duration — stands as "not determined"
  with a reason. In the purchase order approval example, the emergency limit from line 422 thus arrives in the
  document; with 1,000 characters it never got there. Older blueprints stay readable and
  are marked as an earlier form. The Business layer (RACI, SOP) is still written by the
  model.
- **The Transformation follows the architecture decision.** Until now it took its target from
  a toggle in the analysis that every click switched without a rationale, and did not read the
  justified approval at all. Now it generates against the architecture contract;
  a deviation from the recommendation is recorded and applied.
- **An approval is bound to the run you read.** If the analysis has changed
  since then, the server rejects and names what has changed, instead of silently hanging the
  approval onto the new state. A rejection used to look like
  success.
- **Auto-healing in the Testing stage works.** The server creates an immutable
  repair draft, the runner executes exactly this one, and it is adopted only
  if the state has not changed in the meantime. Before, the repetition ran against
  the old code.
- **A business gap that the model delivers as a single object instead of a list is no longer
  lost.** Measured, this occurred with the 1,000-line example in two of three
  runs; the gap fell silently out of the work list, and the signing route would have
  failed on it. Every other unreadable form is now stated instead of emptied.
- **The invitation page names, before acceptance, who is inviting and until when** — only to the
  signed-in account with the invited, confirmed address. The project name stays
  behind the acceptance.
- **Approval links for S/4 tenant access no longer act on opening and are valid
  exactly once.** Both links of a request expire as soon as one has been used, and
  with every new request. Links from mails before this version no longer work;
  anyone affected makes the request again.
- **The naming stage is faster.** It runs on `gemini-3.5-flash-lite` and explicitly requires
  start, end and branches by name: median 2.0 instead of 4.6 seconds,
  96 % of the load-bearing nodes named.
- Smaller corrections from the UX review: the admin tab "Not active" is named for what it
  contains; the read-only board no longer invites discussion; error pages
  show the technical message collapsed.

### The evidence chain in the audit pack

From format 4.0 (HMAC) and 4.1 (Ed25519), the signature manifest names the
handover chain — requirement, decision, receipt, delivery artefact — as `covers[]`
in the signed string, and `09-evidence-chain.json` says per link whether the signature
carries it, whether it is a self-declaration or whether it is not determined, with a reason. Today
the signature carries at most one link (the receipt, if the run has a
model receipt), a self-declaration a second one, and two are open; the pack
says so instead of showing a shorter chain. Web verifier and
`scripts/verify-pack.mjs` check it; older packs verify as before.

### Behind the admin switch (preparation for 3.0)

The new workspace gets the IT view (findings with both catalog views and the
honest chain requirement → anchor → finding → target draft), the decision card
(need, option, cost revision, contract; confirmation as a self-declaration, withdrawal with
a trace), the steering one-pager for printing, a Management overview with charts in
which "not determined" is an area of its own, and the evidence that every reference case
of the preservation register holds there. Existing projects open in every saved
form without anything being written; an unreadable run is now called that, instead of
counting green as present.

### Measurements (§17)

Three passes per model on all eight start examples: the same model fluctuates
between passes on average by 33 percentage points of anchor rate — more than any
model difference. The product default stays. Business statements from the model (path B) hit 7
to 9 of 173 target statements against 69 for the engine; the engine stays alone.

## [v2.15.0] — 2026-09-23

### Our own address was in a public log — and in the source code

The repository is public, and so is every Actions log. The weekly report
printed on every scheduled run the subject line ("9 von 43 Accounts aktiv"), the
weekly numbers on registrations, activations, runs and projects and the address
of the administrator directly there — demonstrably in run 35333168862 and eleven more since
20.08. The security warning was worse: it printed the recipient **and the
whole warning text**, i.e. the failed jobs of a security run.

It is the same class for which the survey scripts were switched off on 15.09. The fix
back then gave `send-survey-digest.ts` its bolt; the other two were overlooked,
**because nothing compared the senders**. The rule therefore now lives in
`tests/public-log-guard.spec.ts` over all four senders instead of in the scripts — the same
pattern as `SectionHeader` and `StageHeader`. Twelve published runs deleted, 404
re-checked.

On top of that, the address left the source code: four files held it as a string, now
`scripts/lib/report-recipient.ts` reads it from `REPORT_RECIPIENT`, without a fallback. **What
this does not fix and belongs here:** the same address is the author address of all 1,318
commits, and the GitHub API gives it out publicly. The source code is the only
copy that could be removed.

### The security audit was pinned to the cheapest endpoint, and it was broken

The morning's run failed with two empty CISO answers and **51 of 60 failed
consultant calls** — and the 51 were not in the log with a single word, only as a number.

Measured instead of guessed: the model is alive, 26 endpoints, all with plenty of output budget.
A single one is defective — **OpenInference, 0 of 7 calls with content**, independent of the
input size; the same request runs without error on Fireworks and CoreWeave. It is the
cheapest of the 26, OpenRouter sorts by price, and `allow_fallbacks: false` nailed the
audit to it. Now a named provider list; the data commitment stays at
`data_collection: deny` in both branches.

Two defects fixed independently of that: failures leave their reason behind — a word from a
closed vocabulary, never an error text, because the repo is public —, and an audit
aborts **before** the expensive CISO calls if less than 85 % of the planned code was
read. Before, a sealed report over 15 % of the code would have appeared and looked like
a complete audit.

**Left open, and the first live run showed it:** the basis for re-checking
breaks away on a different axis. The audit for this release ran through cleanly, but for
none of the 203 consultant findings did the cited code come along — the *input* limit of the
CISO prompt was reached. Result: "Risiko niedrig, 0 Befunde", and the CISO itself writes
that this is not a statement about security, but the lowest value of the
scale for an empty list.

### The weekly report ran with the deploy's rights

`usage-report.yml` and `deploy.yml` shared the project's default compute account.
The report needs one thing of it: read Firestore and write a snapshot. It now has
an account of its own with `roles/datastore.user` and nothing more.

### The Business view gets statements that fall out of the code (17.5, 17.7)

The corpus facet `fachsaetze` stood at 0 of 173 and read like a finding. It was
none: **the facet compared nothing.** It checked the anchor and did not hold the content
next to it at all — a statement, correctly anchored and completely wrong, got through. And
no module produced a business statement anyway.

Now it measures: the key is the ABAP statement at the anchor line, the text measure can be
recomputed by hand, and the threshold 0.50 is **recalibrated on the corpus on every run**
— different target statements reach at most 0.400, the mildest rewording does
not fall below 0.571.

On that basis, `lib/abap/business-statement.ts` produces the statements deterministically from the code,
without a model and without a network: **69 of 173 hit, coverage 167 of 173.** Vagueness is
resolved *and* flagged, in that order — "not determined" may never take the
place of a statement, and a throw during construction prevents an empty core statement.

The ceiling is measured too: **116.** No producer that invents nothing can hit more;
the missing target statements are judgement prose of the case book. Acceptance is therefore set at
90, the rest is carried by the model.

An error in it, found by the QA review: in the detection, a **real
backspace character (0x08)** stood in the place of the word boundary. ABAP contains no control characters,
so the rule never hit — the producer never distinguished whether an `UPDATE` hits a
specific row or the whole table.

### No cost winner as long as an option is incomplete (7.4, 7.11, 7.12)

Options with costs only from an assumption revision. Four reasons not to name a winner,
and the most instructive is the fourth: **overlapping ranges name no one** — if the
upper bound of the cheapest does not lie below the lower bound of the next, the difference is
within the effort range and thus not established. "Do nothing" is a mandatory option;
its upgrade backlog is named, not priced.

On top of that, two decisions: the page had eight hard euro signs and not a single
input field for the currency, while the panel below asked for it — now one currency
for the whole page, no number without a currency. And the set sensitivity radius of
±25 % is **gone without replacement**: the panel computes the tipping point, i.e. how far an assumption
has to move until the lead changes.

### The workspace (6.1, 6.3, 6.4, 6.10)

The three views in motion on "New project", derived from the example code instead of
copywritten. For Management the mockup sketches *"Rebuild — part of decision DEC-1"* — **that
is not there**, there is no DEC-1, and an object without a catalog entry falls under *not
assigned*. On the page that promises "never passes an assumption off as a fact", that would
be the most expensive invention; the absence now stands there.

Overlays on the process model: a join on the anchor alone hit **8 of 102**
object locations — the median anchor is one line, i.e. the line that *calls* a step,
not the code behind it. With the body of every `FORM` that a `PERFORM` in the anchor
names, it is 23 on 17 elements; the rest were looked up instead of rounded away.

The Management view answers four questions, but draws **no line through one
point** ("a history needs two runs measured by the same rule"), and "confirmed" means
`proven`, never `done`. Most recently it read in the wrong order — public cloud fit,
member list, only then the verdict; fixed, and in the process it turned out that **no
structure guard had ever pinned the order down**.

### A target profile that cannot be signed if it was rejected (7.10)

`AssessmentProfile` with three coverage states and nine gap codes;
`profileManifestInput()` throws on `rejected` — a rejection that can be signed
anyway is none. While building, an error came up that is in effect today: `catalog-service.ts`
knows neither `deployment` nor `edition`, and the only snapshot is the
release list of the **Public** Cloud. A Private Edition project is assessed against it
without the result saying which snapshot answered.

### Smaller changes

- The roadmap's status instrument reported "gesamt 0" (total 0) — an empty roadmap instead of a
  broken parser: it split on the bare line break, and `core.autocrlf=true` is the normal case under
  Windows.
- The QA delta review was allowed to spend 32,000 tokens and used them up, only 3,855 of them
  for thinking. The batching splits by *input*, and for this error that is the
  wrong axis; now 48,000, the number the full review has run with since 15.09.

### Two review agents judged code they had never seen

The security audit for v2.14.0 reported **"Risiko kritisch: 7 kritisch, 18 hoch"**. All
154 findings were checked against the code — **not a single critical one held.**
The consultant whose area of responsibility is `firestore.rules` never
got the file (ten of fifty-one model calls had failed) and writes that
himself in five of his findings; the frontend consultant never got `lib/sanitize-html.ts`
and rated five XSS findings with "Sanitizer nicht einsehbar". **19 of the
46 medium findings fall closed for the same reason.**

The QA full review had the same design: five critical "rotate credentials" were
three localStorage keys, one interpolated template and one public URL — each
as `RE-RAISED after refutation`, because the refutation lies in the register and the hit
arises anew in the scanner on every run. And it reported **470 files with 5.4 MB as
NOT REVIEWED**: half of the code base, and the newest half at that.

Both are repaired at the cause, not via an exception list. A file on the new
`PINNED` list rides along in *every* call of its consultant; the secret rule
decides by the value instead of by the path; and the full review runs on a model whose
price no longer decides how much of the product is read.

### The signed run ran under the wrong edition

In the analysis dialog, `setTargetDeployment(x)` and `handleAnalyze(code)` stood in the same
handler — but a state setter does not change the value that this closure has already
captured. On the **first** run the target platform was therefore `null`, on a switch the old one.
And everywhere at that: evidence run, extensibility routing, prompt and `s4Deployment` on the
**signed run** — while the screen showed the new selection. A result that
does not belong to the run that attests it. The edition is now an argument.

On top of that: a blocked account kept write access via the client SDK (`adminRevokeUser`
only marked, did not revoke tokens — the window is now one hour instead of unlimited,
it is closed with a rules change), and a revocation of read access could resurrect a
deleted project as a ghost document.

### 367 objects without a released path were called "clean-core-ready" (7.9)

`buildMerged()` never visited the classification file. What that means in the product is shown by
the test: a SCMON import with 90,000 calls to such a BAPI landed in the
quadrant `prioritize` — green, "you can postpone this". Now `no-released-api-path`
and `danger`. The catalog page also answers two questions separately instead of one
unclear one, and **183 of the 259 `deprecated` objects name no successor at all** — they
are flagged as a check, not as a finished verdict.

### The return code belongs to the step (2.15)

A `CALL FUNCTION … EXCEPTIONS` and an `IF sy-subrc <> 0` behind it were two
drawings of the same thing. 20 technical gateways are now boundary events on the step;
the share of purely technical XOR falls from **32.7 % to 14.6 %**. The target of ≤ 10 %
is thereby deliberately corrected: of the seven remaining, four set the
return code **without drawing a node** — steps are missing, not conditions.

The corpus caught a real defect in the process before it shipped: at
CC-055 the folding would have output "Fehlermeldung vorhanden?" as *Fehler der Transaktion*
— a statement the source does not contain.

### The workspace says which state it is on (6.9)

Revision display next to the title, a notice with two equivalent ways out when
the state moves, and a confirmation before the only writing action — a
revocation of read access cannot be undone. Cost: six reads per
minute per open tab, under any concurrency. The fragment anchor now also survives
the view switch when rendered.

### "Ask this case" (6.8)

In the project the assistant answers from anchored evidence about the uploaded code —
or it does not answer. Without evidence there is no `prompt` field, so nothing to send;
measured in the browser with an intercepted `/api/gemini`: no call. An answer that cites none
of the passed anchors is discarded and replaced by the evidence.

### Smaller changes

- The weekly report no longer names new accounts by name, but counts them.
- An audit pack with `"files": null` reports itself as invalid instead of throwing.
- `render()` in the circular mail escapes the first name that the browser is allowed to write.
- Two red workflows: the secret scanner's exception list quoted the name it
  excused; and an `HTTP 503` **4.5 seconds** after the start cost the whole
  UX review of a version — an immediate gateway error is now retried,
  a late one still is not.

## [v2.14.0] — 2026-09-22

### Both review agents have emptied their inbox — and the engine is a thousand times faster

**316 findings decided.** 90 open security findings and 226 high findings of the
QA full review of `b88c77b`, each checked at the cited line instead of against the report.
Result: **244 refutations with evidence**, around 65 findings had already been fixed since the reviewed
commit, around thirty real errors remain — the most urgent are built in
this version, the rest is scheduled.

What explains the number: the same location came up to **six times** under different
fingerprints; a batch of 26 findings consisted of four matters, one of
36 of thirteen. And several times the reviewer cited lines that contained neither today nor at the
reviewed commit what he claimed.

### The engine: 482 seconds to 447 milliseconds

`tokenize` rescanned the buffer on every line — quadratic. `buildAbapEvidence`
on a 378 kB source took **482 seconds**; now **447 milliseconds**. On top of that,
two stack overflows: `walk` is iterative, and the mutual recursion of the
skeleton, which tipped over between 800 and 1200 chain links, has a floor at 200 —
**with a named message** `expansion-depth-reached`. The engine says that it did not
read, instead of silently finding less.

**The equality is proven, not claimed:** the state `98f374d` in a
side tree, 92 real ABAP sources times four readings — 368 comparisons, zero
differences; `tokenize` additionally over 60,092 inputs. The only difference
at all is the new, reported floor. Not yet linear: double the source still costs
about three times as much, and that is in the test.

### An error message can no longer become a Transformation result

If the model did not answer with JSON — a refusal, a quota message, running text
—, the `catch` branch wrapped the text as a source file and saved it with
`status: 'transformed'`. No race, no special case: it happened whenever the model
once did not answer in the format. Now it is a generation error, and the
completeness gate checks the mandatory set per track — derived from the prompt itself.

### Two promises on the landing page that the code did not keep

The example advertised as "Real abapGit Package" was **non-functional**: the
SELECT aliases did not match the structure components, all eight fields stayed initial.
And the transformation animation showed "Compiled — 0 errors" from a
`setTimeout` — without a compiler, without a test, without a notice. The animation stays, but
now says visibly that it is an illustration; deliberately in slate instead of emerald,
because a green notice under a green check reads as a third check.

### Routes and interface

Thirteen places handed raw error messages to the caller. The two
outgoing metadata routes get a limit per account — they had none, and the
middleware excludes `api`. Three routes let a suspended account keep working;
the heaviest was the read access to the reader list, which skipped the limit **and** the account status.
`DELETE /projects/{id}` was an existence oracle and now answers like
the GET above it.

`/api/health` checks the Ed25519 key as well: a key that was set but unusable
was so far only logged, while signing carried on without it. The
deep probe deliberately gets **no** rate limit but a cooldown — the limiter
itself runs a Firestore transaction and would have cost exactly the read access
that it refuses.

The trust page promised hashed MFA backup codes, which have not existed since 16.09.
The project document grew without bound, because every export stored a full
HTML copy and nothing cleaned up. And the pepper of the rate limiter fell back to
a literal in the source code — in a public repository that is not a
pepper.

### The rules are rolled out

Commit `9d77219` had added a `delete` rule for `/abap_examples` without
updating the deploy record and the preservation register — that had kept the pipeline red since
21.09. Both registers are updated, and on 22.09. the rules were rolled out to all six
databases, with `npm run rules:verify` as the cross-check. The delete button
in the dashboard ran into default-deny before.

### A false alarm with a real cause

"Possible Google API key committed" appeared in the report as a critical finding on **every** push,
while `docs/QA-REVIEW-LOOP.md` next to it claimed it was suppressed.
Both were true: the suppression compares the *path* of a hit, the last
net before sending reports under `outgoing message`, and the delta review did not
filter at all. Now the *value* is compared as well. This is how a false alarm survives
two months: the prose was checked and the code was not.

### Roadmap

New is **§16**: the evaluation of an SAP process collection of 1,246 diagrams, from
which seven steps follow — 1.9 sharpened and brought forward, 2.15, 2.16 and 2.17 new,
plus additions to 2.4, 2.10, 2.14, 3.3 and 7.8. The collection is bound by licence;
nothing was taken over as content, only as insight. §16 also names
what was checked and **rejected**, and the six questions the collection cannot
answer.

**§9 No. 20 decided:** naming and provenance are separated. `sourceToken`
stays unchanged and carries the anchor, next to it an approved `businessLabel`.

### Tooling

`npm run lint` could no longer run locally — `eslint .` ran into the working copies
of parallel sessions and died of memory. CI never saw that.

One line per commit, newest first:

- `9e4e25d` docs(agents, roadmap): both inboxes emptied, the rules rolled out - and a false alarm that had a real cause
- `36b9a1b` sec(routes, engine, interface): 21 confirmed findings from two review agents - and an engine that is a thousand times faster
- `98f374d` sec(routes, audit-pack): two missing gates and a counter that believed the claimed count
- `b378e51` sec(audit-pack, evidence): two follow-ups from the QA review - a redaction in one place, and "uncounted" does not mean "clean"
- `9d77219` sec(audit): three findings from the b88c77b audit, each re-checked against the code - and the name resolution measured instead of claimed
- `351e169` sec(audit-pack): an alias of a signed path counts as the same path
- `c90fb65` chore(security): the allowlist no longer quotes the pattern it explains
- `fce3464` fix(test): the closing bracket the merge swallowed
- `36a5463` sec(trust-chain): bytes instead of text, one path instead of two, and a revocation that arrives
- `875bb99` fix(engine): a literal is text, not code - and three steps the reader overlooked
- `2af1890` fix(engine): the judging part no longer says more than it found - ten defects
- `8680352` docs: four cross-review findings marked as fixed, and a dead key in the history
- `50ac4b6` chore(security): three false alarms of the full run recorded, with a reason per entry
- `4f18fc6` fix(cross-review): CR-13, CR-14, CR-16 and CR-20 fixed, CR-09 gets its interim protection
- `4770b77` docs(roadmap): cross-review c5085bb taken in - 20 findings checked, eleven steps, four decisions
- `c5085bb` docs(end-of-day): status of 18.09.2026 - three decisions, the full review, Unreleased
- `acf09bb` docs(agents): three inboxes for b88c77b decided - UX 16, Security 83, QA full review 49 critical
- `1db8523` sec(audit): five medium findings from b88c77b fixed - one real href, three bindings, one ring
- `1a90b06` fix(ux): seven findings from the UX review of b88c77b, each with a guard
- `d6a2bfc` feat(7.6): What changes for users - four fields, each with status and source
- `076bfcf` docs(security): audit of b88c77b decided - 16 high, one real
- `f9f4ac1` sec(xss): a model URL reaches an anchor only as http(s)
- `ce7dd9c` feat(7.5): the panel is wired, checked rendered, and the static calls evidenced
- `4ddc262` feat(7.5): check tasks instead of pseudo-knowledge - three kinds of not-knowing become tasks
- `43b7fab` docs(backlog): observation on the QA delta review - a prose diff pushed along was treated as not included
- `13e474c` fix(mfa): a missing profile is a refusal where enrolment is required
- `a650a09` docs(backlog): scope items - no official machine-readable source, two ways remain
- `14ab490` docs(security): SEC-2026-135/136/137 fixed in 7a5a6b0, rows in ROADMAP paragraph 12
- `7a5a6b0` sec(mfa): mandatory enrolment for S/4 access and the own Gemini key
- `e61f26c` chore(rules): rolled out - production, register and working copy match

## [v2.13.0] — 2026-09-18

### The process now comes out of the code — as BPMN, named, navigable, and with one engine defect instead of twenty-four

**Phase 2 is complete.** Eleven steps, four of them on this day: the business
naming, the BPMN view, the export and the first look — plus the navigation of
large processes and the work on what the reference corpus found in the
engine.

**Navigating large processes (2.9).** The process map now carries programs the
size of real legacy reports. The overview opens with collapsed subprocesses,
each with a line range, counters (decisions · hard-coded · not determined) and
a problem line in plain language; below it a path line, an outline tree with a stable
number per step, a minimap across all levels, "Main path" and "Show paths to here",
overlays as filters, run variants from the selection switches and a search across
all levels. Level and selection are in the URL fragment: a shared link opens
the same place, Back and Forward do what is expected. **The acceptance is measured,
across all 65 nodes individually instead of by samples:** on the 1,000-line example
every step is reachable with the mouse in at most 2 and with the keyboard in exactly 3 actions
(`Ctrl+K`, outline number, `Enter`). The number exists because names
are not unique — 65 elements carry 42 different labels.

Along the way it became clear that **a guard is not a branch**: a leading
`CHECK p_rfc = abap_true.` is drawn in the BPMN as a conditional flow without a bypass edge.
Whoever follows it like a branch claims the program ends at the
switch — "31 of 65 steps do not run", where it is 59. The navigation
distinguishes the two; the clean solution in `lib/bpmn` is noted as a follow-up to
2.6.

**BPMN export from the skeleton of the signed run (2.6).** The export comes from
the code, not from a model flow: valid XML with escaping, stable IDs,
conditions on the edges, its own layout, anchor and state in a separate
namespace under `extensionElements`
(`https://clean-core.io/schema/bpmn/reconstruction/1`). Collapsed subprocesses
are real BPMN subprocesses, external systems a pool with message flow. The
schema check runs in the test.

**Business naming (2.4).** The model gets node ID, kind, technical label,
the condition texts of the edges and the AUTHORITY-CHECK objects — no source code,
no field values — and may return exactly two things: names for node IDs and
lane proposals. Whatever does not fit is discarded and counted, not repaired: 20
rules, from "unknown ID" and "node named twice" through "new nodes/edges"
to the lane named "CFO". The technical name stays, the business name next to it,
the anchor never moves, and an element without an anchor is called "Unanchored", even with
a nice name. Lanes carry the sentence *"Reconstructed from AUTHORITY-CHECK and
naming, not an organisational statement"*. A naming is stored only with a
valid receipt; without a key or with the stage switched off, the
complete skeleton appears with technical names and a sentence that says why.

**Dependencies the engine did not see (2.11, family c).** Nine corpus cases in
which nothing was reported or something invented. The string template of an
ADBC call *is* SQL; the macro placeholder `&1` is never an object, the effect
is at the call site; `(LC_TAB)` was never a table name, the constant next to it
names KNA1; and `(P_TAB)` stood where the source does not determine any target at all — an
unresolved target is now the coverage class `dynamic-target` ("Not determined"),
and the value next to it a *possible* target, marked and never as known. `TABLES:`,
`TYPE kna1`, `INCLUDE STRUCTURE`, `NODES`/`GET` and `ASSIGN ('(SAPMV45A)VBAK-VBELN')`
are dependencies with their own usage (`Reference`), not a read access. Both
engines read this from **one** file (`lib/abap/table-dependencies.ts`) instead of from
two copies of the same pattern, and the same file queries the declarations — which is why
`MODIFY gt_bp_data FROM gs_bp_data` is no longer an invented database coupling.

**The baseline, re-measured.** 340 pairs, **205** matches instead of 178, **one
engine defect instead of 24**. Not through a more lenient measurement: the comparison layer
got exactly *one* new bridge, and that where the engine
actually carries the statement; four cases moved from "not comparable" to a visible verdict,
because the engine now produces the statement class at all. Deliberately no
bridge for R29, R15, R26, R12 and R13b: there the engine carries no finding marker, and a
bridge would have counted "missed" where nothing is claimed.

### Security

**SEC-2026-025 — file read hole in the test-run sandbox (critical after review).**
The esbuild bundler in the parent process only rejected relative `.js` traversal. Two
plugins split the cases between them and left a gap in between: absolute paths and
relative imports of any other extension were passed unchanged to esbuild's default resolver,
which reads directly from the file system. A submitted test could thereby pull
service account JSON and application source code into the bundle and get it back
in the response field; the only precondition was a confirmed owner account. Now
a single `onResolve` plugin owns the whole import surface: everything relative or absolute
must resolve within `testDir` before the default resolver even sees the path. The
refusal is fixed and path-free, and the 500 branch no longer discloses internal
error messages.

### UX

**UX-102 — the how-to page describes the product that exists.** It kept two
phase lists of its own — one for the `HowTo` JSON-LD, one for the tour — with six
instead of seven phases, Testing before Documentation and Node.js/TypeScript/XSUAA on
both tracks. Both now derive count, order and titles from `PHASES`; the
texts sit per `PhaseKey` in `lib/how-to-content.ts`, so that an eighth phase without
text does not compile. Removed instead of reworded: the six screenshots from July
with their hotspots, the narrator text and the three concept cards under "SAP Verified
Strategy" — a corrected sentence next to a contradicting picture remains a
contradiction. Instead, every slide links to the same phase in the demo project.
Done along the way: **UX-008** (slideshow controls without names, hijacked arrow keys).

### QA

Four findings of the review of `13d1ffa` reported as `high` refuted — all four
the same misreading: the reviewer saw in the diff the deleted one-line assertion and
not the multi-line, stricter one that took its place. `expect(manifest.attested)`
has additionally bound the SHA-256 of the sealed bytes since `c69be3e`; the
provenance sentence now reads "user-attested — nobody vouches for what it says."
instead of "— not covered by the signature.", because manifest version 3 does bind the bytes
and the old sentence would thereby have become wrong.


**The last root of 2.11 family (a).** A DDIC type dependency (`TABLES`, `TYPE`,
`INCLUDE STRUCTURE`, `SELECT-OPTIONS … FOR`) is now a usage of its own and is
graded by the state of the object: **C** for a table that SAP does not release,
instead of the name grade **D**, which accused the program of bypassing the application,
although it does not touch a single row. A type reference to an *own* name deliberately stays
`Unknown`. Plus a second rule bridge for reading via a logical database at the
`GET` event. **Of 24 engine defects in the baseline of 17.09., one remains** —
CC-050, and that is not an error of the object grade, but the missing answer "level per
artefact": a product decision, not a bug fix.

**Three places still told the story of the product from July (UX-015, UX-104).** The chatbot
generated its `/how-to` tour from a handwritten list with six wrong
phases and named cards and exports that do not exist in Delivery, Documentation and Design
— it now reads the same source as the page. The landing page showed the same
six July screenshots that were thrown out of `/how-to`; they are **deleted, not
replaced** (hand-picked pictures from today are July pictures again in January, and roadmap
3.0.6 already owns this decision), in their place seven cards from the same
phase source, each with a link into the demo project, as a server component. The sitemap date
of a route is now read from everything it renders — twelve routes reported a
date that no content change could move. And eleven public pages had four
answers to the question of the way back; one of them, `router.back()`, did nothing at all for a
reader coming from search and sent signed-out users behind the login.

**The QA reviewer reads completely again.** The call budget of a delta review rises from
four to ten. Four was no longer a limit but a dead end: an incomplete
review leaves the checkpoint at its base, so the unread delta came back —
plus everything pushed since. Money was never the binding limit ($0.1031 against
a cap of $0.50), and the cap stays real: ten full calls are estimated
at $0.4983, the eleventh is refused.

**The full review of `a19945ef01dc` is fully triaged.** Of 504 reported
findings, all 30 critical and all 94 high ones are decided — of the high ones: 15
known, 14 refuted with evidence, 62 confirmed (39 distinct defects), 3 unclear. 21
of them were reproduced on the running code. The pattern behind the refutations: **the
reviewer reads a backward-compatibility test as a frozen defect** — six of
fourteen are this one fallacy.

### Modelling — Phase 3 complete

**Editor (3.1).** The process can be edited: the same modeller behind the same
props as the reading map, with a palette of 19 named buttons for pools,
lanes, events, gateways, all task types, subprocess, data object, message flow
and annotation, plus rename, delete, undo and redo. Operable with the keyboard, because
the same draft sits next to it as a list — the bpmn-js palette is not reachable with Tab
and does not know task types and the parallel gateway at all. **The reconstructed
as-is is never written in the process**: the editor works on a copy, and the test measures
that on the drawing of the reading map, not on the intention.

**Revisions (3.2).** Every save creates an immutable revision, written
only by the server via `DocumentReference.create()` — no `set`, no `update`, no
`merge`. Revision 1 is the as-is reconstructed from the signed source and cannot be set by
any request; for that the run is loaded and its signature checked
before reconstructing. Every further revision carries account and server clock. Two
revisions can be compared, per element via the stable ids from 2.6, so that a
renamed step appears as a rename and not as one that disappeared plus a
new one. The same bytes twice do not create a second revision; if someone else has
saved in the meantime, nothing is overwritten, and the sentence names the revision
to open.

**Check hints (3.3).** bpmnlint's standard rules plus four of our own — task without anchor,
gateway without condition, lane only reconstructed, element deviates from the code without a state.
On the 1,000-line example 28 hints, countable, switchable off, each with a jump to the element.
**No hint blocks anything.** Exactly one unlabelled branch is a default flow and
is never reported.

**States per element and rule (3.5).** Keep · change deliberately · drop ·
clarify, for every process element and every business rule `BR-nnn`. A confirmation is
a **requirement revision** with account and server time, immutable in its own
subcollection — not in the process revisions, because their route deliberately answers unchanged bytes
without a write, and states there would have softened exactly this rule.
**"Keep" means that the business still needs the thing; it does not preserve
an ABAP line** — that is stated above the list and on every card. Change and drop
require a reason. Undecided is not a state but its absence, and
is counted as such. A confirmed rule that moves marks only the
elements that were drawn from it.

**As-is and to-be (3.6).** The to-be is derived from the reconstructed map and the states:
what is kept stays, what is dropped disappears from it — but
keeps its lines in the comparison, because it is evidenced that the code existed —, what is deliberately changed stays
marked, and "clarify" like "undecided" stay open, counted separately. **An
element that exists only in the to-be has no anchor and does not get one either**: the function
that creates a requirement without code is not handed an element at all and has nothing to
copy. The comparison counts such an element as added, never as confirmed. A
to-be is not a statement about the code; it goes into no signed audit pack.

### The trust chain

**A test result is an observation by the server, not a claim by the browser.**
`/api/run-tests` executes the **stored** artefacts — code and tests from the body
are no longer read — and writes verdicts and an immutable receipt in
one go, bound to the signed run and to the checksums of code, suite and
case list. Testing and Delivery turn green only with that; a self-set "Passed"
stays visible and is called **"Self-reported"**.

**The signing route no longer accepts non-ABAP text** as a completed analysis, and
it checks this before a quota is booked. An architect approval is created in
a transaction and can therefore not end up on a run that nobody has checked.

**`/.well-known/` publishes a key ring instead of a single key.**
An evidence pack from yesterday still verifies after a rotation. A key no longer
listed yields "could not check", never "failed" — the difference
between not knowing and a verdict.

### Security

**Revoked rights now end where they apply.** An administrator no longer exports
someone else's evidence pack and no longer signs a run in someone else's project; a
suspended account no longer reaches an S/4 client; a withdrawn admin claim
is removed from the token instead of only being checked on the admin routes; and a rights grant
that went through only halfway leaves nothing usable behind. The signing key of the
trust chain has a floor of 32 characters. The four routes that talk to someone else's
S/4 client read its response through a shared helper with a time and
size limit instead of four times without limit.

### Engine

**Text is not code — the rule now exists once instead of eight times halfway.** Thirteen
engine defects of the full review shared one root: every detector brought its own
half masking, none knew the string template, two did not know comments
either. Six detectors now read the same preliminary stage; five separate literal copies are
deleted. That closes eleven findings, among them the two most serious — and neither invented
anything, they **deleted** something: a commented-out declaration made the critical
write access to VBAK disappear completely, and a word in a string template turned
a real write access into an internal table operation.

**A guard is not a branch.** Next to every folded switch the BPMN
now carries a bypass edge with the negated condition. With that, the file itself says that
the program does not end at the switch — even in someone else's modelling tool. On the
1,000-line example: with `p_rfc` off, exactly one step is not reached instead of everything
behind the switch.

### Honest statements

**Every answer to the running satisfaction survey was invisible.** A dot in the
key is not a field path in Firestore's `set()` but a character in the field name: the
route reported `ok`, the page showed returning users a blank sheet, the digest counted
nobody. Plus five places where the product claimed more than it does — the
landing page called static examples compiled and tested, the whitepaper promised
a compiled package, SAP HANA services got the PostgreSQL instructions, the
Confluence export invented routing evidence when the analysis supplied none, and the
auto-heal replaced the whole generated package with a single unchecked file. **Where
a sentence had no mechanism behind it, the sentence went, not its
wording.**

**The how-to page and the landing page describe the product that exists.** Both
kept phase lists with six instead of seven phases; the landing page also showed six
screenshots from July with "Upload" as a stage of its own, without Economics, Testing before
Documentation, and badges like "AI Verified" and "92 % Estimated Coverage". They are
deleted, not painted over, and in their place are seven cards from the same
phase source, each with a link into the demo project. The sitemap date of a route is now
read from everything it renders — twelve routes reported a date that no
content change could move. And eleven public pages had four answers to the
question of the way back; one of them sent signed-out users behind the login.

### QA

The checkpoint of the delta review stood still for two days, because an incomplete review leaves it
at its base and the unread delta grew with every push. The
call budget rises from four to ten; the cost cap of $0.50 stays and stays
real. Since then the review reads completely again.

Of 504 reported findings of the full review, **all 30 critical and all 94 high ones are
decided**. Of the high ones: 15 known, 14 refuted with evidence, 62 confirmed (39
distinct defects), 3 unclear. The pattern behind the refutations is more valuable than
their number: **the reviewer reads a backward-compatibility test as a frozen
defect** — he sees a manifest of version 2.0 stay green and concludes from it that the
spec pins the implementation, without opening the spec next to it, which demands exactly the opposite
for today's output format.

## [v2.12.0] — 2026-09-17

### A signed evidence pack was forgeable. The reference corpus now lives in the repository and checks the engine. And nine promises that held nothing are gone — four of them without replacement

**The most important thing first, because it concerned the core claim of the product:** a signed
evidence pack could be forged. The file name was allowed to carry the separator of the canonical form,
so two signed evidence files could be merged into one — same
canonical bytes, valid signature, one evidence file fewer in the archive, and
`scripts/verify-pack.mjs` answered "Verified." with exit 0. Reproduced before anything
was repaired: two different file lists, byte-identical canonical string.
On top of that, the check of the attested files bound only their *existence*
(`lib/audit-pack-verify.ts` asked `!!zip.file(path)`): `07-user-attested.md` could be rewritten from
"sign-off: not given" to an invented sign-off, and both verifiers stayed
green. And issue date and format version were not bound at all — a date set to 2019
was printed by the CLI as confirmed.

Fixed with format 3 of the canonical form: a uniqueness check, one digest per attested
file, the issue section before the hash. **All packs shipped so far keep verifying
byte-identically** — without `version` or under format 3 the canonical string is
unchanged, and the separator check closes the hole retroactively on them too. One
trap along the way that matters: the first, broader rule took down the issuer route with a 500,
because the real catalog status contains a colon *and* a comma and every previous pack is signed with exactly
this value. The run-binding fields therefore keep only the section character
free, from format 3 on it is masked, and a spec pins the live value.

**An administrator could delete any project of someone else.** `DELETE /api/projects/{id}` accepted
`decoded.admin === true` as ownership, and the only other hurdle — the
MFA gate — lets every token through if the account has not *enabled* a second factor
(`lib/mfa-gate.ts`: `if (!mfaEnabled) return null`). An administrator without a configured
second factor could thus delete other people's projects including signed
runs from an ordinary ID token — without step-up, without a mirror check, without a journal entry. Now: only the owner.
Nobody loses a function, because `firestore.rules` already took *reading* other people's projects away from the
operator on 16.09.

- **Roadmap 2.10 — the reference corpus lives in the repository and checks the engine.**
  `docs/korpus/referenzkorpus-v2.1.md` is the case book (68 cases), `tests/korpus/cases/` the
  bundle generated deterministically from it (209 files, every source file checked against the hash
  declared in the case book), `tests/korpus-engine.spec.ts` the ratchet. The baseline says
  for the first time in numbers how far the engine is from the corpus: 340 case-and-classes,
  178 matching, **24 engine defects**, 4 cases in which the corpus itself is wrong,
  and 134 statement classes that the engine does not produce at all yet. The 134 are not a
  weakness of the corpus — that is the measured status of Phase 2. The most expensive defect: an
  `UPDATE KNA1` via ADBC yields exactly one finding (`commit-work`), no data coupling, and
  the word KNA1 does not occur anywhere in the output. The three defect families are in the roadmap as
  step **2.11**. No foreign code in the repository: the occurrences carry
  class, lines and hash, no pointer, and a test turns red as soon as a hostname or a
  forty-character commit ID gets into `docs/korpus/`.
- **Roadmap 2.3 — the process skeleton is built from the code.** `lib/abap/process-skeleton.ts`
  builds, from branches and calls in *one* reading, nodes, edges with literal
  condition text, regions and entry points in runtime order; palette exactly per
  `DESIGN.md` §5.8, without a model call. Every node carries an anchor or a reason why
  not. Opaque calls do not end the caller's flow — except `SUBMIT` without `AND RETURN`
  and `LEAVE TO TRANSACTION`. Event blocks are entry points, even without `START-OF-SELECTION`.
  `CHECK` gets three different edges. `Z_ORDER_INTEGRITY_CHECK` gets **0 nodes and
  a note** instead of an invented start: the file has no entry point.
- **Roadmap 2.8 — hidden business rules.** `lib/abap/business-rules.ts` finds literals
  in conditions as rule candidates with an anchor: 140 across the eight examples. The price tolerance
  `lv_dev_pct > 5` in `Z_MM_PO_APPROVAL.abap:412` is such a case — a five in the code that in
  truth is a business rule nobody ever wrote down. Where a number looks like a
  monetary limit, it says "Amount, currency not derivable from the code" instead of a
  euro statement. 66 false alarms are excluded, each with a reason in the output instead of
  silently.
- **Roadmap 0.2 — nine UX findings, four promises removed without replacement.** The
  remediation switch switched text, never code: the generated code was byte-identical in both positions,
  the prompt did not even know the mode. The three "Transformation Insights" were
  the same for every project and named Express and TypeORM in the RAP track too. The
  SAP Build badge promised an export that does not exist. And the forum reported "Thread
  Posted Successfully!" after it had written to `useState` — the writing half is
  gone, the announcements stay readable and are labelled as read-only. Also: the green check
  now stands only for what was checked, the compatibility statement carries a permanently visible
  caveat instead of a hover tooltip, cancelling the onboarding blames nobody,
  the Jira modal invents no epics and no boards, and the first run quotes the
  quota like the header does. **Step 0.2 is not finished with this** — facts service and
  copy CI are outstanding, and §14 plans around thirty QA findings into the same step.
- **Two checks above the engine that need no expected answer.** `@abaplint/core` reads along
  since this release as a second, independent parser; nine deviations are in the register with a verdict and
  reasoning, and "we are right" is forbidden there. Plus five metamorphic
  properties (98 tests): renaming is invisible, formatting moves anchors and nothing
  else, a comment changes nothing, concatenating is union, every anchor points to
  its construct. Both found defects on day one that no test case would have seen:
  `IF lv = |Status: ok|.` made a gateway disappear from the diagram, and `ENDIF. " done`
  did not count as a closer — a program was considered more complex because it was commented.
- **The QA agent reads again.** The corpus bundle had driven the accumulated delta to 3.3 MB,
  80 % of it generated fixtures; the checkpoint could no longer advance, and
  the review of `5f84bb2` made **zero model calls** — and still reported
  `go_with_notes`. A green check over unread code is worse than a red one.
  `tests/korpus/cases/**` is now on the same exclusion list as the other generated
  paths; ratchet, manifest, spec and converter remain reviewed.

**The full review of v2.11.1 is complete:** all 30 critical findings decided —
6 were known, 13 refuted with evidence, 11 confirmed and fixed. Refuted were, among
others, `vercel.json` and two survey workflows that do not exist at all at the reviewed commit,
and three "secret-named literal" hits that refer to the public verifier and a
documented test key.

## [v2.11.1] — 2026-09-16

### Phase 1 is complete, Phase 0 except for one step, Phase 2 begins — and four places that claimed evidence nobody had checked

**What stays open in Phase 0, so that it does not disappear in a heading:** step **0.2**. Its
Signavio part went out in v2.10.2, the rest did not — the UX register still routes nine confirmed findings
there, among them UX-027 ("green tick for unchecked code"), UX-037 ("Transformation promises Node.js
in the RAP track too") and UX-059 ("forum pretends a public post, saves only locally"). That is
the same kind of untruth this release clears away in four other places, and it still stands. In addition,
one point from 0.17 stays open (`42a7d6a55d3b`): the security agent's loss tolerance is tested on its
building blocks, not at the entry point — a change to the agent itself and therefore a step of its own.

- **Roadmap 0.5 and 0.6 — a run says what it was computed from, and an old result stays bound to
  it.** A run named its inputs in five unconnected fields, and nobody ever compared
  more than the source digest: a catalog resync, a different rule set or a different target system
  shifted the findings, and every earlier result still read as current. `lib/input-manifest.ts`
  now carries six inputs with data class, revision and digest in the signed payload, mirrored to
  `auditMetadata.inputManifest` and in the pack as `08-input-manifest.json`. `binding` tells the truth about
  the hash — `value` means the bytes were read, `reference` means the input was bound under name and
  revision, never the claim that five megabytes of catalog were read. The freshness heuristic
  asked "does anything prove this is old?" and fell back to "current" when nothing proved it — an
  unreadable fingerprint, an empty source, an input never compared. Now the question is the other way round:
  which input can still be shown to be the same? The data class decides the consequence — source,
  catalog, rule set and target system block, engine build and narrative model only report, otherwise
  every release would invalidate every project. Plus W22-A06: an analysis that started on source A and
  committed after the project had switched to B silently wrote A, `activeRunId` included, over B; run and
  project state now go in one transaction that re-reads the source, the quota unit comes
  back, the route answers 409. The canonical form of the audit packs is untouched — every previously
  sealed pack verifies byte for byte.
- **Roadmap 0.7 — an approval is created on the server or not at all, and the rules have a
  deployment record.** Six fields leave the client-writable allowlist in `firestore.rules` — the
  five approval fields and the usage import — and are written only by
  `POST /api/projects/{projectId}/commands`. Until now the browser decided itself which
  address stood on the approval: it sent `auth.currentUser.email`. It now comes from the verified
  ID token, the timestamp from the server clock, ownership and not admin rights decides over the route,
  and every accepted change writes its `audit_events` line in the same `WriteBatch` —
  otherwise, after a failed second write, there stands a recorded architect approval
  that records nothing. Closes SEC-2026-008. **The rules deploy was the real finding:** CI never rolls out
  `firestore.rules`, and the first look via the Rules API — there had been none until then — showed
  the ruleset of 20 August in production, a month and three tightenings behind the repository. Rolled out
  with Sonny's go on 16.09. at 14:43:04Z and then re-checked on all six databases.
  `docs/registers/rules-deployment.json` records which text is live, `npm run deploy:rules` rolls out
  *and* writes it down, `npm run rules:verify` asks production. **This release changes the rules
  again and needs the same manual step before the app deploy.**
- **The administrator no longer reads projects** (decision Sonny, 16.09.2026). `firestore.rules`
  no longer grants admin read access on `projects/{id}` and `projects/{id}/runs/{runId}`, and the
  blanket admin `update` on projects is gone too — reading was the permission at issue, and an
  operator who edits someone else's evidence is the worse half of the same thing. The
  Datenschutzerklärung names the one exception: a credible report of malicious code in an
  upload is handled server-side via the Admin SDK, which bypasses the rules by design — a
  deliberate act with a log, not a standing permission. Found along the way: the GDPR deletion test proved
  its cascade by signing in as administrator and reading the documents as a client, that is, with exactly
  the permission that was removed; it now checks server-side.
- **Roadmap 0.9, 0.10 and 0.11 — the first look costs nothing and promises nothing.** A new account
  had to pay for the way to its first result out of the five runs it needs for its own code: the
  eight bundled examples are now free once each, recognised server-side by the fingerprint of the unchanged
  source — a client flag would print free runs, and an edited example is your own
  code and costs. Every further start of the same example is an ordinary analysis, deliberately past the
  repeat exemption, and the screen says so before the click. `/demo/{stage}` shows the seven
  stages on a real engine run over `Z_MM_PO_APPROVAL` — 30 findings with line anchors, Clean Core
  Score 43, every number computed at runtime instead of copied. The demo is kept out of the trust chain not
  by a flag but by construction: its own route, no project document, no run, no pack, no
  Firestore write, plus an executed invariant that throws at build time if a trust-chain field ever
  appears in it. Above the upload stands the card "Your code and your trust", and it is
  not copy: every line is a claim in `lib/trust-claims.ts` next to the sentence from the Terms, privacy policy
  or `SECURITY.md` that carries it — `tests/trust-card-guard.spec.ts` fails if a piece of evidence is not
  verbatim in the document or cannot be found on the rendered page. One line was left out because
  nothing carries it: "Others see it only if you invite them" — sharing does not exist yet.
- **Roadmap 0.3 — the score says what it is, whose it is and which way it points.** The name stays "Clean
  Core Score" (decision Sonny, 16.09.2026) and is made known; `/clean-core-score` keeps its URL,
  canonical and position. The page promised "predict your TCO savings" in the hero, named the reduction of
  test and development costs as one of the four pillars of the score, and served "A high score dramatically
  minimizes this testing effort" as a schema.org answer to answer engines. Five such promises on
  four surfaces are gone — and the guard that should have caught them so far only caught amounts with
  currency symbols, not the promise in words. `/method/levels` names the version of the level rule, and
  it is measured instead of typed: a fingerprint over all 48 inputs the derivation can
  distinguish, plus release and checksum of both SAP files. Chatbot knowledge, `/llms.txt` and the score page
  distinguish the score from SAP's `Technical Debt Score`, which points the other way (closes
  UX-088).
- **Roadmap 0.17 and 0.18 — checks that check, and known domain errors of the engine.** A
  `rejects.not.toThrow('…')` is satisfied by every error that is not exactly this one: the trust-chain suite
  was green while audit-pack generation, as far as it could see, was completely broken. It now runs
  against the emulators — 422 without a run, an archive whose signature the public
  `/api/export/verify` accepts and a one-byte difference does not, 409 for the run altered after the fact.
  Plus: the TCO guard computes the same function as the page instead of a copy of its arithmetic, the
  MFA refusal is proven on all routes that check for the factor (the catalog found three
  unlisted ones in doing so: account deletion, Jira URL, Gemini key test), the reference runs are matched instead of
  counted, and the preservation register knows the path from field name to visible element. From the engine:
  an internal table is not a database — `INSERT ls_item INTO TABLE lt_items` appeared as
  medium coupling to a table named LS_ITEM —, unassessed constructs lower the score and routing text
  instead of reporting "100 %, trivial", a SELECT in a text literal is not a query, and VBKD and LQUA
  are removed from the catalog instead of being replaced by a guess.
- **Roadmap 1.1 and 1.2 — the preservation register, and a run without a key.** Before rebuilding,
  what works is written down: the seven stages with inputs, outputs, preconditions, errors
  and one reference case each, plus commit, build and — because CI never rolls them out — `firestore.rules` together with
  the write allowlist, pinned to their hash. The register is data, not prose, so that a machine can compare it
  with the code: 25 tests re-derive every claim from the source and build the
  seven reference cases in the emulator without a single model call. It found nine limits while being
  written and recorded them as limits instead of preserving them as parity. — An account without a
  Gemini key used to get 503 and ended *without any run*: no evidence, no signature, nothing for
  the next stage, although every finding on this page is computed before any model. The model call is
  now a section of the analysis that may be missing; the run is signed over the deterministic evidence
  and carries `modelParticipation: 'none'`, instead of writing `provider: google-gemini` and a preset
  model ID into a signature nobody checked. Five model stages can be switched on
  individually, and where a narrative is missing it says "not generated" instead of an empty box — before, the
  Analyze stage showed the upload form again for a signed run without a narrative.
- **Roadmap 1.5, 1.4 and 1.8 — the new interface grows behind the switch.** `DESIGN.md` as code:
  semantic tokens instead of two colour dialects, a provenance list `lib/provenance.ts` with nine values, from
  which `CcProvenanceChip` takes its label — a wrong badge can no longer be
  written, only valued wrongly, and TypeScript catches that. No component takes a `className`; that is
  the hole through which every style guard leaks. `/project/{id}` has never delivered anything and now delivers
  the workspace shell — for administrators with the preview switched on, for everyone else
  unchanged nothing: header with the input manifest from 0.5 ("not recorded" instead of a dash, where
  nobody wrote anything down), seven status chips whose green is reachable only from `proven`,
  layer bar and the "Not determined" area with reason and line. Two chips say "not started" and
  name what is missing instead of borrowing the routing recommendation that sits on the project. Plus "My
  workspace" as a List Report: zero is not zero findings — a project nobody has analysed prints
  a word and not a number —, empty and "no match" are two components with two sentences, *Stale* stands
  as a provenance chip next to the object status and not as a status, and the price stands before the click.
- **Roadmap 1.6 and 1.7 — no dark mode, and green means proven.** What was removed was never a theme:
  58 lines of `.dark` overrides recoloured a hand-picked list of
  utility classes with `!important`, and everything the list did not name stayed light — the dashboard table kept
  its white background under an almost black body, the project row lost almost all its contrast.
  The UX review found the same from outside, without reading the code (UX-023, UX-044, UX-061, UX-062). The
  guard adds `class="dark"` to `<html>` and requires that not a single colour moves on around 600 elements;
  the profile field `theme` stays as a dead field, because deleting it would be a migration of
  account data. — The Verification Rail painted the phase the reader was on green before it asked
  anything else, and five of the seven greens stood for work that checked nothing: a
  design the account had approved itself, code the model wrote and nobody compiled.
  `phaseTone` in `lib/workflow-steps.ts` is now the one rule for stepper, rail and
  dashboard row: green exactly when a signed run, an executed verdict or a handover
  stands on it. The lock notice of the live test mode stood three times on one screen, and none of the three
  refusals said how to get the connection; now it stands once, with the BYOT path and the sentence that
  a BYOT approval does not lift G0:R0.
- **Phase 2 has begun: 2.1 and 2.2, both deterministic.** IF/ELSEIF/ELSE and CASE/WHEN come out of the code with the
  condition text in the wording of the source and each with its own line range, the nesting
  preserved instead of flattened; plus the FORM/PERFORM graph with recursion and missing targets,
  function modules with BAPIs marked, CALL TRANSACTION, SUBMIT with program names,
  AUTHORITY-CHECK with object and fields, and the write accesses. Until now the engine followed not a single
  PERFORM and captured AUTHORITY-CHECK without object and without fields. A name that is not a literal is
  not guessed: `CALL TRANSACTION c_tcode_va02` is resolved via the constant; if a
  variable stands there, the call is called `dynamic`. Reachability is not the same as "is called", and if
  there is a `PERFORM (name)` in the source, `reachabilityCertain` reports false, because the list is then an opinion.
  None of this goes into the signed run; the process skeleton comes with 2.3. **The phase is
  not finished with this** — 2.3 to 2.9 are outstanding, and the roadmap keeps them as open.
- **An indented asterisk is multiplication or comment, depending on what stands above it.**
  `declaration-parser.ts` and `select-parser.ts` threw away every line matching `^\s*\*`. In
  `Z_MM_PO_APPROVAL.abap:411` that is the second line of a multiplication written over two lines:
  the assignment never found its period and swallowed the statement below it — `IF lv_dev_pct > 5.`, the
  price tolerance check. The engine silently lost a branch in a file this product ships as a
  starter example, and every reader of this evidence was told there was nothing there. The
  opposite error costs just as much: `Z_SALES_ORDER_CREATOR.txt:70` has an indented asterisk
  as a real comment directly above a BAPI call. The rule now stands once, in
  `statement-reader.ts`, and all three parsers read it: column 1 is always a comment, indented only
  when no statement is open. Across the eight shipped examples exactly one number changes —
  `Z_MM_PO_APPROVAL.abap` from 387 to 388 statements and from 39 to 40 IFs; score, finding count,
  data coupling and complexity of all eight stay the same — the recovered branch goes into
  none of these metrics. With someone else's code it can, and that is the point.
- **The security agent's first complete audit: 247 reported findings, 24 decided, most of them
  refuted.** The report itself says that its verification stage did not come back — the findings are
  reported, not checked. Of the three reported as critical, not one holds: a "secret in the
  code" that is the public URL of the public signing key; an "unauthenticated"
  seed route that has three independent gates; and the claim that `firestore.rules` was not in the scope
  of the audit — refuted by two findings of the same report that quote line numbers from it. Of 29 reported as
  high, 21 are decided, fourteen of them refuted; the largest refuted block reads the
  calling line and not the function that receives it. Fixed and shipped:
  **SEC-2026-021** — `scripts/verify-export.ps1` ended on every path with `Verification complete: SUCCESS.`
  and exit code 0, also for an archive with no signature at all and for one whose signature nobody
  had checked for lack of a key; the sibling script `verify-pack.mjs` had the rule
  right all along (0 verified, 1 failed, 2 not checkable), and two verifiers of the same product must not
  answer the same question in opposite ways. **SEC-2026-023** — the recovery script for a
  lost authenticator, an administrator's most security-relevant action on someone else's
  account, wrote only a `mfaResetAt` stamp: a field that the next reset overwrites and that
  names nobody, while the Datenschutzerklärung promises an entry with acting administrator, account and
  time. It now writes to `audit_events` and requires `--operator <mail>` for it.
  **SEC-2026-024** — the `validate` job runs the whole Playwright suite and in doing so received
  `S4_ENCRYPTION_KEY`, `MFA_BACKUP_CODE_PEPPER` and `PILOT_APPROVAL_SECRET` from the same
  repository secrets with which the running service is deployed; it now receives no
  production secret any more, and two guards hold both halves. **SEC-2026-014 and -015** — the
  Analyze stage's Confluence export escapes every insertion through an escaper in one place
  (`lib/export-safety.ts`), and `sanitizeMermaidSvg` is no longer a chain of regular expressions but
  DOMPurify with `HTML_INTEGRATION_POINTS: { foreignobject: true }` — six of ten forms that have no business in an
  image passed through the old chain unchanged. Publicly only IDs stand
  (`docs/ROADMAP.md` §12).
- **UX review and around a dozen QA rounds.** The delta review of v2.11.0 brought seven decided
  findings, two of them refuted: the empty Blueprint page offered export of nothing because the action bar
  asked a different condition than the page below it; the package download failed silently; two
  icon buttons of the usage matrix had no name; and the 2FA copy button reported "copied to
  clipboard!" without awaiting the result of `navigator.clipboard.writeText` — where the browser refuses the
  clipboard, the reader then had pasted nothing and did not know it. `docs/ROADMAP.md`
  §13 has since been generated from the register instead of maintained beside it; the table had drifted. The
  most serious confirmed QA finding: **the audit pack attributed the engine's work to the model.** Under
  "Usage Context", *every* pack carried a fixed list of five things "the AI model did",
  two of them never true — the deterministic engine computes the clean core score and extensibility route before
  any model, and a signed run recomputes both server-side. Likewise "BYOK: No — platform
  key" stood in packs whose own data sheet says that no model ran at all. `modelParticipation` remains derived from
  the only fact the route can check — whether a narrative is in the request body —,
  and the data sheet now says so in a line of its own instead of leaving it to the reader. Turning it into a
  server-side observed fact needs a receipt from `/api/gemini` and is a
  step of its own.

## [v2.11.0] — 2026-09-16

### The second factor is Firebase's own, and four cut-0 steps work through the full review

- **Roadmap 0.13 — the second factor applies before the session.** The in-house TOTP apparatus checked the code
  only when the Firebase session was already established: entering the password meant being signed in, the prompt was
  a React state in front of it. Now the factor is Firebase's own (Identity Platform): Firebase issues
  no ID token before the code, and the token names the factor in
  `firebase.sign_in_second_factor`, which the server gates read (`lib/mfa-gate.ts`). Enrolment
  happens in the browser against Firebase Auth, `POST /api/mfa/enrolled` reads the factor back and sets
  the flag, `POST /api/mfa/disable` removes it via the Admin SDK — the factor first, the flag after,
  so that every error state is too strict rather than too lax; a flag without a factor is cleaned up by the same route
  without step-up. The old apparatus (own routes, `mfa_session` cookie, encrypted
  `mfa_secrets`, backup codes) is gone; recovery goes through the admin
  (`scripts/mfa-reset.ts`). **Not checkable in CI:** the Auth emulator cannot do TOTP — gate logic and
  negative paths are tested, enrolment and factor sign-in are checked on `dev` against the real Auth.
- **Roadmap 0.14 — account, keys and rights report only what happened.** A revoked
  admin claim kept working until the token expired, and the display mirror `users.isAdmin` was
  a second path to admin rights. Now only the claim grants, a revocation revokes the
  refresh tokens, a token with the claim is checked against the revocation — and the mirror refuses,
  even if revoking the tokens failed. Deleting a stored secret
  swallowed its own error and reported `ok`; account deletion removed the account first
  and could leave the rest standing. Plus: rate-limit key from the last
  `X-Forwarded-For` entry, size and time limit for S/4 responses, and a profile fetch from an
  old session no longer overwrites the new one.
- **Roadmap 0.15 — dashboard, admin and the seven stages say what they know.** The quota
  locked exactly the accounts that the same page advised to store their own Gemini key
  — the rule now stands once in `lib/run-quota-rule.ts` and matches the server's.
  "Is this ABAP?" was answered with "is the field not empty?": a pasted e-mail went to the
  model, cost an analysis and was signed as legacy code. The security scan now runs in the
  analysis start itself, on exactly the text that leaves the browser. Model copies of the signed
  metrics are discarded before saving, the Confluence export prints the signed score
  or "not computed". An empty model response is no longer saved as a finished transformation,
  and no second generation starts beside the first. The year-1 ROI includes the investment
  (before, "20 %" stood next to its own year-1 result of −80,000 €). Both Confluence exports
  escape every model word, the design preview no longer opens in its own origin. Plus: 1 MB applies,
  "Suspended" means "Suspended", undelivered admin mails are errors, and the abapGit package on
  the landing page can really be activated.
- **Roadmap 0.16 — scripts and workflows.** The review workflow downloaded an unversioned installer script
  from the net and ran it with the model key and PR write permission beside it; it now runs on
  an artefact pinned to SHA-256, without these rights in the step that reads PR content. The
  migration check declared documents intact after comparing three metadata fields —
  it now compares a canonical hash of every document and recomputes every signed run.
  The security agent also checks the briefs it loads as a prompt itself; the UX agent sees the
  text modules and all mail renderers. Mail: the community campaign sent before logging
  (outbox plus idempotency key), missing mail configuration in production reported success, a
  failed one-click opt-out answered 200, and a later scanner event overwrote the
  bounce reason.
- **The security agent no longer loses an audit to the last call.** The CISO wrote the verdict on
  every finding and the whole report around it in one response; three release audits in a row ended without a
  report, each time after around fifty consultant calls had been paid for and read. Now two calls: first
  the findings with the code beneath them, then the prose from the findings that remained — without code. If one
  half fails, the audit delivers the other and says in the report which one is missing.
- **QA rounds for every step.** The findings of the delta reviews are fixed in the same steps,
  refuted ones recorded with evidence in `docs/qa/refuted-findings.enc.json` (37 entries).
  Open and scheduled in 0.17: three guards that read source where only runtime evidence counts.

## [v2.10.8] — 2026-09-16

### Signed exports read only from the run, the board deck no longer seals anything, the full review is worked through

- **Roadmap 0.12 — the audit pack signs only what the server knows.** Until now the generators were
  given the whole project document under the run, and everything the owner may write in the
  browser — target architecture, sign-off, approver, justification, name — ended up in
  hashed, signed files: an approval typed into the form came out as server evidence with a
  signature. Now `lib/audit-pack-build.ts` builds the input of the signed generators from
  a named list of run fields; the account's statements are in `07-user-attested.md`,
  which `manifest.json` lists under `attested` — the name is bound into the signed hash, the
  content deliberately not. Web and offline verifiers show the file as "user-attested · not covered by
  the signature", reject a pack without it and allow no second one after sealing; packs from
  before this version canonicalise byte for byte as before. The model's narrative gaps go only
  into the project worklist, never into the signed run. An emulator test goes through both routes
  and compares every signed file field by field with the stored run.
- **Roadmap 0.8 — zero findings are not a verdict.** The board deck rolled an empty finding list up to
  "Fully Supported" and printed "Unconditional Go-Live Approved / LOW RISK" for an analysis that
  had returned nothing. Now it says "not determined" — without level, risk and recommendation —,
  and slides 2–5 say "coverage not established" instead of green rows. No more "Approved" from
  the static roll-up: the sign-off is reported as it is (recorded/self-attested/not
  recorded), the approval stays with the architect. "Resolved Objects" was object count minus finding count
  and is now called "Findings by Level". The Delivery page shows a detector error instead of passing it on as
  an empty list.
- **The full review of v2.10.7 is worked through:** 144 findings, 130 confirmed, 11 refuted with evidence,
  2 unclear. Fixed: test-account detection counts only the CI domain (a prefix like
  `security-user-` made real addresses deletion candidates); the migration's delta sync
  overwrites no target document that is not provably older; the survey scripts print neither
  addresses nor the digest into the public Actions log, claim every recipient transactionally
  before the provider call and count invitees from the records; the offline verifier follows no
  `signingKeyUrl` from the pack, rejects unlisted archive entries and ends an
  unsigned pack with 2 instead of 0; `vercel.json` (every route publicly cacheable) is gone. The
  remaining confirmed findings stand with step and status in `docs/ROADMAP.md` §14.
- **The QA loop delivers the review first.** A round on `dev` took 14–17 minutes, of which
  8–125 seconds were model; the rest was the deploy. `scripts/qa/await.mjs` prints the findings as soon as
  the review job is done, and waits for the smoke check only on a clean review. The
  security agent asks a truncated CISO call once more and runs with effort `medium`;
  the OpenRouter client names the stop reason and the token counts on an invalid response.
- **Roadmap:** adaptation options to the standard per operating model in process map, process chain and
  standard-fit tables (7.8); repo texts and mail deliverability with 3.0 (3.0.8, 3.0.9); a
  faster Cloud Run deploy as a Phase 0 step alongside.

## [v2.10.7] — 2026-09-15

### Target picture 3.0 accepted, current SAP catalog, an eighth example

- **DESIGN.md and the mockups 2.8 are accepted.** `DESIGN.md` (version 1.4.2) defines the look,
  structure and behaviour of the 3.0 interface: SAP Fiori patterns in the look of
  Clean-Core.io, green only for what is proven, fixed lists for provenance and status, Business · IT ·
  Management as views, BPMN from ABAP with navigation for large processes, "New project" with
  clean core at three glances, a demo project with a tour, and trust before the upload. The
  44 decisions stand with their occasion in `docs/design/decisions.md`. The 16 screens of the mockups
  and the likewise accepted new landing page (`docs/roadmap/clean-core-landing-v3_0.html`)
  are found 1:1 in `docs/ROADMAP.md` §5; `tests/mockup-roadmap-guard.spec.ts` holds that.
  The new start page belongs to 3.0, with real product views instead of mockup images.
- **The SAP catalog is current.** The release file of the Cloudification Repository dated from
  01.07.2026. Now: 25,467 instead of 23,696 entries, together with SAP's object classification
  33,864 classified objects instead of 32,103, 404 with a successor instead of 387. The catalog pages and
  the catalog sitemap thus show more objects.
- **An eighth starter example: `Z_MM_PO_APPROVAL`** (Emergency purchase approval, 668 lines,
  fictitious). The same case as in the mockups and the basis of the future demo project; the
  line anchors that `DESIGN.md` quotes are its real lines. Every example is now checked with
  file, test twin, line count and load path.
- **Pages with search reach stay.** According to Google Search Console, catalog, classification,
  Cloudification, Knowledge, code analysis, score, feature pages, how-to, whitepaper, licences,
  About and Trust have impressions. `tests/seo-surface-guard.spec.ts` holds routes, canonicals,
  sitemaps and robots.txt, so that the rebuild to 3.0 loses none of them.
- **The security audit no longer loses its report to a rate limit.** Two self-tests
  failed on the last call with HTTP 429 after around 100 seconds of retries. The
  security agent now waits with its own pauses for up to around 12 minutes per call; if the provider names
  its wait time (up to 120 seconds per attempt), it can be up to 16 minutes. The provider rule
  (no fallback, no provider that stores prompts) stays unchanged.

## [v2.10.6] — 2026-09-15

### QA review of bd0f380: the saved suite runs, money in words, no AI cost estimate

- **A saved test suite starts selected.** Since v2.10.5 the suite appears after
  reloading. But nothing was selected, and "Run Selected" stayed locked without
  anything saying that a tick was missing. The deploy pipeline failed on exactly that:
  `tests/full-pipeline.spec.ts` had always expected a preloaded suite, which until
  then never existed. Now a saved suite is fully selected when it first appears,
  like a freshly generated one. A later selection by the user stays.
- **Amounts in words.** The masking from v2.10.5 knew symbols and codes ("€5,000",
  "USD 40,000"), but no words. "5,000 dollars" and "3 million euros" are now
  replaced as well.
- **No AI cost estimate.** The chatbot glossary promised "AI-powered TCO estimation".
  Economics is a demonstration model on the user's own numbers; no model
  estimates costs. Glossary and limits section are corrected. A guard checks all
  pages, components and libraries for such claims.
- Eight findings of the review were wrong and are refuted with evidence:
  - the invalid test token as a "secret"
  - the supposedly missing callers of full review and UX fetch, which are in the same delta
  - the supposedly deleted guard assertions, which were replaced and not deleted
  - the batch limit, which is exactly right

## [v2.10.5] — 2026-09-15

### QA review of a0c1085: the whole prompt, money in prose, the stored test suite

- **The analysis prompt as a whole.** It now lives in `lib/analysis-prompt.ts` instead of inline
  in the page. A field comment still demanded `[F-id]`, although the CITATIONS block next to it
  was correct; the tests had only checked the block. The comment now points to the block. A test
  checks the assembled prompt, with findings and without: every citation example in it must be
  accepted by the parser.
- **No money amount in prose (step 0.4, finished).** A model can write
  "Projected annual savings: €5,000" into a value driver. An analysis stored before 0.4
  already contains such sentences. Every reader of a stored analysis now goes through
  `readStoredAnalysis` (`lib/money-honesty.ts`), which replaces every amount with
  "(amount removed: no approved cost assumptions)":
  - the Analyze stage
  - the Confluence export
  - the Markdown report in the dashboard and the Delivery bundle
  - the Design prompt

  The prompt says so itself as well. An emulator test opens such an analysis and downloads
  its export: the amounts are gone, the replacement text is there.
- **The stored test suite after a reload.** `useTestGeneration` read
  `project.testCases` once on the first render, while the project was still loading. Whoever
  reloaded the Testing page saw "Generate Your Test Suite" instead of their tests. Now the
  tests come from the project. With that, the lock test also checks execution:
  - In the Tenant tab with a test selected, "Run Selected" is locked, and a click
    does not reach the runner.
  - In the Mock tab, the same selection can be run.
- **UX agent, earlier reports.** The workflow searched for them in a window of 40 runs.
  Skipped dev pushes leave no artifact, and 40 of them made every earlier report
  impossible to find. `scripts/ux/fetch-reports.mjs` searches via the artifact list, like
  the session start.

## [v2.10.4] — 2026-09-15

### QA review of 7bdac5e: classes instead of single spots

The review found spots that the fixes of 0.1 and 1.3 had missed. They had only repaired
single occurrences, and the tests had only checked the repaired files. This round fixes the
whole class each time and checks the behaviour instead of the source text.

- **Locked live path (`G0:R0`).** `tests/locked-paths-guard.spec.ts` no longer reads
  fourteen fixed files but every file under `app/`, `components/`, `hooks/` and
  `lib/` (comments excluded) plus the README and the whitepaper template. Added to that are
  patterns for isolation the runner does not have: "isolated sandbox", "secure sandbox",
  "containerized", "code directly against your". Corrected were:
  - the Knowledge panel and the landing slideshow
  - the approval mail ("Execute dynamic SAP Cloud SDK code directly against your … sandbox")
  - the revocation mail ("fallback-routed to localized mock engines")
  - chatbot, How-to and the glossary box

  Everywhere it now says: the tests run against mocks in a restricted
  Node.js process.
- **The lock, observed.** `/api/run-tests` rejects a live run directly after reading
  the body, before the project lookup, temp directory, probe and credentials. New
  emulator tests:
  - A live run gets 403 with the lock notice and `locked: "G0:R0"`.
  - The same call on mocks gets 200.
  - The Testing page shows the notice and "Check only" in the Tenant tab and sends no run.
- **Anchors (1.3).** Non-numeric invented IDs such as `[F-credit-limit]` still count as
  invented. The instruction for a report without findings shows no finding ID. Its
  line example lies within the file.
- **UX agent, session start.** The artifact search pages by the raw page size.
  A full page with an expired artifact used to count as the last page. If the
  search ends at its limit, it says so instead of reporting "nothing open".
- Whitepaper and guide PDF regenerated.

Found along the way, not in this round: the Testing page does not show a stored test suite after
a reload (`hooks/useTestGeneration.ts:10` takes `project.testCases` only on the
first render, and at that point the project is still loading) — it is in the BACKLOG.

## [v2.10.3] — 2026-09-15

### Roadmap step 0.4: no money values without approved assumptions

The analysis asked the model for `estimatedMaintenanceCostRange` and a `cloudRoiSummary`
with "projected savings of approximately $Y–$Z per year". The Analyze stage showed that as
"Est. Maint. Cost: 3.000 €–8.000 €/yr" and "Estimated Cloud ROI". The Confluence export
carried it to the customer as "Estimated Annual Maintenance Cost" and "Expected Cloud ROI". Behind
none of these numbers stood an assumption that anyone had approved. Asking for a
range and a calibration note only turned an invented number into a
cautiously worded one.

**Now:**
- The prompt no longer asks for any money value, and the type knows none.
- The Analyze stage and the export say "not determined": a cost or ROI value needs
  approved cost assumptions, and the analysis has none. Calculations happen only in the
  Economics stage, with the figures the user enters themselves (since v2.9.8).
- The button is called "Economics: model with your own figures" instead of "C-Level TCO & ROI
  Calculator 📊".
- Corrected along the way:
  - "executive briefs with strategic ROI metrics" in the onboarding,
  - "summarizing the transformation, ROI" on the handover page (the deck contains no
    savings),
  - "TCO & ROI · Upgrade-impact calculator" in the whitepaper,
  - the chatbot, which still described an "AI-Powered Estimation" of the costs.

**Acceptance** (V25-A06: "Analyze, brief and export without an assumption revision show no
money value; the prompt contains no monetary fields"): `tests/money-honesty-guard.spec.ts`
checks:
- the prompt block,
- the type,
- "not determined" in the stage and the export,
- and that apart from the Economics page no file under `app/`, `components/` and `lib/`
  formats a money amount.

Without the change, all four tests fail.

## [v2.10.2] — 2026-09-15

### Roadmap step 0.2, first part: no more promise of a Signavio import that was never checked

Roadmap version 2.8 added a point to step 0.2: the Signavio statements
go back to "BPMN 2.0 XML" until step 4.3 proves the import with a real Signavio.
Twelve spots turned up, among them:
- the badge "Signavio-Importable" on the documentation page ("designed for seamless
  import into SAP Signavio Process Manager"),
- the comparison line of the home page ("hands the template to Signavio"),
- the alt text of the slideshow ("validated for SAP Signavio and SAP Build"),
- the features page ("SAP Signavio / SAP Build compatible"),
- How-to ("designed for direct import"), whitepaper including PDF ("importable into SAP
  Signavio"), Knowledge, capabilities guide including PDF and the chatbot's knowledge base.

They now say "BPMN 2.0 XML". Where Signavio is named, it says alongside that the import
has not been checked yet. Naming Signavio as a standalone SAP tool remains correct.
So does the note that Clean-Core.io has no Signavio certification.

And to be honest: even "BPMN 2.0 XML" does not yet hold up against every input. The
escaping of the export file is faulty (CR-21) and will be fixed in step 2.6.

**Acceptance** (Phase 0: "no page and no badge promises a Signavio import any more"):
`tests/signavio-claims-guard.spec.ts` reads every file under `app/` and `components/`
as well as features, capabilities, chatbot, whitepaper template and README:
- None of the ten forms of the promise may occur any more.
- Every visible sentence that names Signavio and "import" together must say "not checked".

The guard fires 12 times on the old texts.

### QA round 2 on the UX agent, and a bug the second run showed

- **The report fetch failed on itself.** In the loop, `[ "$found" -ge 10 ] &&
  break` was the last command. As long as fewer than ten reports had been found, the
  false test became the exit status of the whole step (run 34952723977). Now there are
  if statements there, and a guard forbids the pattern.
- **The baseline travels along** (`27096ea7fdbc`): every report names the complete
  full review it builds on. That way it does not drop out of the window of the ten most recently
  loaded reports, and there is no second full review by accident.
- **Session start** (`006ed32a72cc`): the search goes over the review artifacts, not over
  runs. Skipped runs have none, self-tests are passed over, no matter how many there are.
- **Images only count if they are in the call** (`115d8f705a0d`): a screenshot that the
  byte limit sorts out makes the review incomplete. That also applies to the synthesis.
- **Deleted files in full** (`a064a718fbb9`): no more silent truncation at 40,000 characters.
  The batch limit captures oversize and notes it.

## [v2.10.1] — 2026-09-15

### Roadmap step 1.3, brought forward: citations of the engine IDs finally count as evidenced

The analysis asks the model to back every sentence with an anchor and measures
the traceability rate from that. The engine has always numbered its findings `CC-001`; the parser
(`lib/abap/narrative-anchors.ts`), however, only recognised `[F-…]`. The consequences:
- A correct citation `[CC-003]` matched nothing and counted as "unevidenced".
- The example in the prompt, `[F-017]`, could only be an invention.
- The test used the same invented `F-` IDs and therefore ran green.
- The displayed rate was lower than what the model had actually evidenced.

**Fixed.**
- The parser reads every ID of the form `XX-017` as a finding citation and checks it against the
  report: a real ID is anchored, an invented one (including `[F-017]`) is counted as
  invented, not ignored.
- The prompt example is the first real ID of the report.

**Acceptance:** "Test with real engine IDs". `tests/narrative-anchors.spec.ts` builds the
evidence report with `buildAbapEvidence` from a small ABAP program:
- The real ID gets anchored.
- The example in the generated prompt resolves.
- `[F-017]` counts as invented.

The fixtures now use the engine's form. Without the fix, 6 of the 14 tests fail.

## [v2.10.0] — 2026-09-15

### Roadmap step 0.1 (`G0:R0`): live tests against a tenant are locked — and now that is stated everywhere they were offered

The first step of Phase 0 "Evidenced". Decided on 12.09. ("Route 2"): a known
blocker is fixed or locked with a reason. The lock already existed technically, because
`deploy.yml` never sets `S4_TEST_RUNNER_EGRESS_ENFORCED`. But nobody said so:
`SECURITY.md` described the live mode as "off unless enforced", and around 30
visible texts offered tests against one's own tenant as a feature. A live run from
the Testing page ended in a raw HTTP 403, which appeared as "Execution Error" in the terminal
and went to Gemini to explain an error that was a decision.

**One definition.** `lib/locked-paths.ts` (`LIVE_TEST_EXECUTION`) holds the lock in
one place:
- **Boundary:** locked is `POST /api/run-tests` with `s4Environment: "live"`. Open
  remain the sandbox against mocks, the connection test, reading the metadata and a
  reading OData call.
- **Reason:** generated code runs as a child process in the API service. The protection layers
  are defense in depth, not an isolation boundary, and the service has open egress (CR-15).
- **Reopening, all four conditions:**
  1. a dedicated short-lived runner service with a minimal service account,
  2. deny-by-default egress with the tenant as the only destination, proven in CI,
  3. an external review with closed findings,
  4. Sonny's decision.
- **Notice text** for the users.

**The route checks the lock first, and only then measures.** A passed egress probe
no longer opens anything, because two addresses are a sample, not a boundary.

**`SECURITY.md` v4.1, new §7.1.** It contains boundary, reason, conditions and
notice text verbatim from the definition. The summary, the findings table (F-02), the
flow diagram and the variables table now say "locked".

**The interface says so.**
- The Tenant tab is called "Check only", the panel names the lock.
- "Run Selected" is locked for CAP projects in tenant mode, and the hook does not even send the
  request.
- The simulated ABAP report no longer promises a "real verdict" through a tenant.

**Texts corrected:**
- Landing page: "Validated · Runs test suites against your S/4HANA sandbox" becomes
  "Sandbox + Connection Check".
- The pages Tenant Security, Knowledge, How-to (including hotspots), whitepaper and the
  chatbot's knowledge base.
- Approval mail for tenant access, capabilities guide and README.
- `ARCHITECTURE.md` and the bridge docs. Their header now marks that the sections
  on test execution describe the locked path.
- Whitepaper PDF and guide PDF are regenerated.

**Found along the way, same panels:** two security statements were not true.
- "Browser-side Encryption: … encrypted locally in the browser" is wrong. Encryption
  happens on the server with AES-256-GCM.
- An "isolated BTP proxy channel" does not exist. The calls run server-side via
  the SSRF-checked fetch.

**Acceptance** (`docs/roadmap/SCHNITT-0-UMFANG.md` §1): "The boundary is in `SECURITY.md`",
"No view, no text and no export presents the locked path as available".
`tests/locked-paths-guard.spec.ts`, 19 tests:
- `SECURITY.md` §7.1 against the definition.
- Route: lock before measurement, 403 before loading the credentials.
- Hook: no request, no model call.
- Page: notice and locked button.
- 14 surfaces against the 16 statements of 15.09. Plus the rule: every sentence about tests
  against a tenant must contain "locked".

## [v2.9.17] — 2026-09-15

### The UX agent: every version on main gets a UX review — the first one takes on the whole product

Sonny's assignment of 15.09.: an agent that checks every `main` state for UX problems,
questions design decisions, delivers improvements, looks at new features from the user's perspective
and checks end to end whether colours, shapes and fonts are consistent — with Muse
Spark 1.3 via OpenRouter, autonomously, cost-optimised, within guardrails. And: the first time,
check the whole code with respect to UX, with as precise a prompt as possible.

**The prompt** (`docs/ux/ux-brief.md`): a principal product designer with a single
goal. He knows the users (ABAP developer, architect, process owners, management,
first-time visitors) and the product rules as a UX requirement: missing stays missing,
reconstructed is never confirmed, and the interface must distinguish that *visibly*. The
mockups 2.7 are the target picture. He checks from ten perspectives, in this order:
journey, orientation, feedback, visual consistency across all screens, texts, WCAG 2.2
AA, phone, trust, design decisions, new features. Severity is measured in consequences for users.
No finding without a line, screenshot or scan figure. There are separate sections for
the full review per area, the end-to-end synthesis and the release review.

**What he sees.** A deterministic design scan of the whole product, without tokens. Even
the first trial run counts 207 colour shades, 78 different button styles across 84 buttons,
883 places with font size below 12 px, gray and slate as well as green and emerald side by side and
22 `dark:` variants. Plus screenshots from `tests/capture-screens.spec.ts`: a seeded
demo project, 16 screens on desktop and phone at screen heights instead of unreadable
full-page images, three screens in dark mode and the six views of the mockups. He gets the code
bundled per journey, from the import graph: access, knowledge, frame, analysis,
draft, evidence, system.

**Three jobs.** `scope` without secrets; `capture` builds and photographs the app without any
secret, with throwaway keys; `review` holds the model and seal keys and runs no
`npm ci`. Screenshots are only accepted as bytes with the expected name and JPEG signature.
The report is sealed; the log names mode, calls and cost.

**Cost.** Estimated budgets per mode, checked before every call against actual spending plus
a conservative estimate: full review $6, release $1.50, self-test $0.30; the hard
limit is the credit limit of the OpenRouter key. No guessed base — without a checkpoint and without a previous `main` state, the run aborts.

**Claude's side:** skill `ux-review-intake`. It fetches the report and the screenshots
(`scripts/ux/inbox.mjs`), checks each finding against line and image, decides
(`scripts/ux/register.mjs`) and schedules into the new **Roadmap §13**. At session start
a hook reports undecided findings; after a push to `main`, the post-push hook reminds.

**Taken along:** the QA agent's OpenRouter transport now takes model, image parts and
title per agent. Rejected calls name a fixed interpretation of the status code, for instance 403 =
model not enabled for account or key. That is exactly the current state: **Muse Spark 1.3
requires an 18+ confirmation in the OpenRouter settings that only Sonny can give.**

Revoke: `UX_REVIEW_ENABLED=false`. Runbook: `docs/UX-REVIEW-AGENT.md`.
`tests/ux-review-guard.spec.ts`, 23 tests.

### QA round 1 on the UX agent — seven findings fixed, and `dev` green again

- **The pipeline on `dev` was red.** `npm run lint` allows 661 warnings, the UX push
  brought 662: a `catch (err: any)` in the capture test. The warning is removed, the
  budget not raised. Now at 660.
- **No release delta before the full review** (`e4b1d7916a95`): scope now only decides *whether*
  a run takes place (`auto`); `review.mjs` opens the reports and makes every automatic
  run a full review as long as no complete one exists — on `main` as on `dev`.
- **Deleted screens count** (`25c4ed925224`): a removed file goes to the reviewer with its last
  content; a release that only deletes no longer counts as invisible.
- **Session start** (`c3109a9fdfb1`): looks for the newest real review behind skipped runs
  and self-tests.
- **Budget named honestly** (`504b555454c1`): estimated budget, not a hard limit; the
  estimate calculates with 2.5 instead of 3.5 characters per token.
- **Recurring findings stay open** (`4875aa3e7409`): a decision closes what was reported
  before it — not a later regression, even across someone else's release.
- **Mockups** (`b255c3fc77a5`): the selection asked for `m3`, the capture writes `m3-mockup`;
  one shared constant, tested with the real file names.
- **Screenshots per screen** (`a553413f50d9`): if the image of a screen that a call needs is missing,
  the review is incomplete — a single other image is no longer enough.

And the third round on the security agent: shallow clones and git errors no longer hide a
recurring finding (`9068756162e7`); exclusions in the attack surface map now name
only file types, never whole directories (`ffcb81ab61a8`).

### Security self-test: the cause of the HTTP 400 narrowed down

The third self-test also failed in the first turn ($0). From the fixed word list, only
`workspace` came this time. That fits the Anthropic message for a reached usage or
spend limit of the workspace. This message is now a class of its own, and the word list
knows the words for it (`limit`, `usage`, `spend`, `access` …). The next run confirms
or refutes the hypothesis. It is to be checked in the Anthropic Console at the workspace of the
key `SECURITY_AGENT`.

## [v2.9.16] — 2026-09-15

### No more "AI Studio" in the repo — where it is possible without effect on the code

Sonny's assignment of 15.09.: the project started in Firebase AI Studio, that was long
ago, and "AI Studio" sounds like a hobby. Removed is everything that can be renamed or deleted
without a change in behaviour.

- **Package name** `ai-studio-applet` → `clean-core-io` (`package.json`, both places in
  `package-lock.json`; checked with `npm ci --dry-run` on Node 22/npm 11).
- **`firebase-applet-config.json` → `firebase-config.json`**, with all 14 imports, the
  source export, SECURITY.md and the test docs. The gitleaks allowance for the public
  Firebase web key applies to the new name; the old one stays for the scan of the history.
- **Deleted, because nothing reads them:** `metadata.json` (applet description "Project
  Platform"), `firebase-blueprint.json` (draft schema from the setup), `.eslintrc.json.bak`.
- **Comments and docs** without AI Studio reference: `.env.example`, `next.config.mjs`,
  `JiraIntegrationModal.tsx`, `firestore-oversized-fields.ts`, DATA-RETENTION, BACKLOG, the
  migration plan; `docs/SCREENING-AISTUDIO-ALTLASTEN.md` is now called `SCREENING-GCP-ALTLASTEN.md`.

**Stays, because they are real resource names:** the Firestore database of `dev`
(`ai-studio-030e1ee1…`, us-west1), the retired `ai-studio-*` databases and the
bucket in the cleanup lists. A database cannot be renamed, only migrated — just
as production was on 20.08. to `clean-core-eu`. That is an infrastructure step with
Sonny's approval, not a rename.

### QA round 1 on the security agent — nine findings fixed, one refuted

- **No release without an audit:** the concurrency group held only one waiting run; a
  third push would have cancelled the second. The group is removed, every run stands on its own
  anyway (`0ea9860d60be`).
- **Delivery after "Re-run failed jobs":** the artifact name now comes as an output from the
  audit job, instead of being rebuilt in the delivery job with its new attempt number
  (`566a50b8581a`). The inbox likewise picks the artifact by name, not by
  extraction time (`4fb3804a2d49`).
- **Read the report only once it is written:** the result is read only after the flush of both
  output files (`9755c9d18aa8`; not reproducible locally, the waiting is pinned down with a
  test).
- **Recurring findings:** a finding marked as fixed that an audit of a
  commit *with* the fix reports again counts as open again (`cf4293a0d91a`).
  `register.mjs` works in a fresh clone without an inbox (`def5abdae94c`).
- **Honest coverage:** excluded files appear with reason and count in the map;
  whatever is shipped or runs (HTML in `public/`, SVG, scripts) is always included
  (`b9dfa00d5649`). An `npm audit` without a result means "did not run", not "clean"
  (`5be8e955fc64`).
- **Mail on the phone:** long words and URLs wrap in every card instead of being cut
  off; the test now checks every element, not only the page scrolling (`73eba29aa463`).
- **Refuted:** the "critical" finding in `envelope.mjs` is the path to the *public*
  key, which the redactor's name pattern `…_KEY…` took for a key (`8e1761103200`).

The first self-test failed with API error 400 in the first turn, $0. The log now names
an error class from a fixed list (e.g. "credit balance too low"), never the text.

### QA round 2 on the security agent — three remaining cases fixed, three false alarms refuted

- **Recurring findings, even without complete history:** if the clone lacks the fix or
  the checked commit, the finding is shown again instead of hidden — a failed
  git command is no proof (`71baa4a01baa`). One shared check for both inboxes.
- **Coverage:** whatever can run or render (scripts, JSX, shell, HTML, SVG, YAML) is never
  excluded, no matter which directory (`f9942b308569`). The SAP catalog no longer appears
  as "covered by the dependency audit" in the map — that only applies to the lockfile (`bdd2bd0a760c`).
- **Self-test diagnosis:** the second run showed `hint=unrecognised`. The log now additionally names
  which words of a fixed API vocabulary list occur in the error or in the stderr log.
- **Refuted:** the public Firebase web key after the file was renamed; the path to the
  public key (the constant is now called `AUDIT_PUBLIC_PEM`, so the name pattern
  no longer matches); and a hit in the outgoing prompt that my own
  refutation reasoning had triggered, because it quoted the line.

## [v2.9.15] — 2026-09-15

### The security agent: every version on main gets a full audit — the report comes by mail

Sonny's assignment of 15.09.: a second agent that works like a CISO with his security
consultants, knows current attack patterns, checks the entire code after every new `main` state
and delivers an evidenced, understandable report in German —
without changing anything itself.

**Who checks.** Claude Fable 5.1 in Claude Code, headless, with Ultracode: a CISO and
five consultants — API security, identity and cryptography, data and Firestore rules,
frontend and supply chain, CI/cloud/LLM. The CISO instruction (`docs/security/ciso-brief.md`)
names method, current attack patterns (Next.js middleware bypass, Firebase rules, OWASP
API and LLM Top 10, Actions injection, cloud metadata), severities and report structure.
No finding without a line that was read; hypotheses go under "Limits".

**Full analysis, frugal.** Before the model, a map of the attack surface is built — every
file with its domain, every API route with auth markers, every dangerous sink,
workflow permissions, rule blocks, CSP, `npm audit` — in two seconds and without tokens. The
consultants read from there in a targeted way; every file is covered by at least one method,
and the report names the coverage. Hard limit: `--max-budget-usd 25`.

**Read-only, technically enforced.** For the agent, exactly Read, Grep, Glob,
Agent and Workflow exist; Bash, PowerShell, Edit, Write, WebFetch and WebSearch are additionally
forbidden; `--restricted` and `--strict-mcp-config`. The consultants have Read, Grep, Glob.

**Three jobs, three trust levels.** `scope` without secrets; `audit` with the
Anthropic key and the **public** key — it can seal but cannot open a
report; `deliver` with the private key and Resend — opens, renders, mails and
runs no model. No third-party code next to a key: the map is our own code
using only `node:` modules, the mail job runs without `npm ci`.

**Nothing becomes public.** The CLI transcript goes into files, never into the log; the log carries
status fields and numbers. Report and register are sealed (RSA-OAEP + AES-256-GCM). The
roadmap gets §12 with a table that may only show ID, severity, priority, step and status.

**The mail** is in the Clean-Core.io look — the same responsive shell as all other mails,
a test keeps it character-identical —, reads at 320 px without horizontal scrolling (test in the
browser) and escapes every model text. It contains overall risk, short conclusion, every finding with
location, precondition, impact, evidence, recommendation and **Check before the fix**,
hardening, what is good, scope and limits, and an **evidence** section: version, commit, model,
duration, cost and the SHA-256 of the sealed report.

**Self-test.** If the agent itself changes on `dev`, the whole chain runs once with
Haiku 4.5 and a $1 budget — up to the real mail with `[SELBSTTEST]` in the subject. A
local trial run under Windows had failed at the 8,191-character limit of `cmd`;
what is checked is therefore the path that actually runs.

**Claude Code's side:** skill `security-audit-intake` — fetch (`scripts/security/inbox.mjs`),
check every finding at its location, decide in the register (`register.mjs accept |
refute | risk | fixed`), schedule by priority: critical immediately as a step of its own, high
into the running phase, medium into the next fitting step. At session start
a hook reports unassessed findings of the last audit.

Revoke: `SECURITY_AUDIT_ENABLED=false`. Runbook: `docs/SECURITY-AUDIT-AGENT.md`.
`tests/security-audit-guard.spec.ts`, 18 tests.

### QA round 3 on v2.9.14 — two findings fixed, four refuted with evidence

Seven findings, $0.91. **Fixed:** without any shared history with `main` (orphaned
history, missing `main` in the clone), the agent checked only the last commit and considered that
complete — now the run aborts and demands a base (`1b9c06bebe30`, which also
covers the remaining case of `80cae7cd7d5a`). The schema validator let `constructor` and
`__proto__` through as allowed fields because it also read the prototype chain (`8cc6caa6085a`).
**Refuted:** four findings about reports in the format before v2.9.14 — checked against all
stored reports: there is no refutation before this round, no re-raised
finding and no old report with unread code; the cases cannot occur.

And a false alarm in Security CI: gitleaks read a comment in `redact.mjs` that listed the
*names* of the key variables as an assignment. Comment reworded; the old
commit is in `.gitleaksignore` with commit, file, rule and line — no path, no pattern.

## [v2.9.14] — 2026-09-15

### QA round 2: ten findings by the agent about itself — and a test that was only green here

**v2.9.13 did not reach dev.** The `validate` job failed on a new test:
"without a checkpoint, everything that is not on `main`" was checked against the local Git state.
The pipeline checks out shallow, there is no `origin/main` there — `null`
instead of a commit. The red run was reported by the QA agent's smoke check
("pipeline failure; new revision serving: no"), and by the weekly check as well. The
range selection is now a pure function with its own tests, and `mergeBaseWithMain`
is checked in a Git repository created specifically for it — independent of how the
test is checked out.

The review of v2.9.13 ($1.28) brought three high and seven medium findings; each
was checked against the code, none was wrong:

| Finding | Severity | What has changed |
|---|---|---|
| Valid JSON without review fields (`{}`) became "go" via default values | high | the answer is checked locally against the schema; the error message names only the path in the schema |
| An old refutation made a re-raised finding disappear on the push after next | high | a refutation only applies to raisings *before* it; everything later stays open until it is fixed or refuted anew |
| A partial review got "go", and the checkpoint jumped over unread code | high | unread or truncated code makes the report **incomplete**: no clean "go", the loop stays open, the checkpoint stays put |
| A GitHub "Re-run" keeps the run ID — artifacts of earlier attempts could count | medium | artifact names and reports carry the attempt; only what a successful job of exactly this attempt produced is read |
| The cost budget was described as a hard limit but is an estimate | medium | statement corrected, response schema included in the calculation; **the hard limit is the credit limit on the OpenRouter key** |
| An unreadable pipeline state appeared as "all green" | medium | expired login, rate limit, network errors are called `UNKNOWN` and keep the check open; only a confirmed "does not exist" is a finding about the repository |
| Ten pushes could make a scheduled workflow look "asleep" | medium | the last scheduled run is queried separately |
| `finish_reason` let arbitrary lowercase letters into the public log | medium | only known values are named |
| The redaction did not know `QA_REVIEW_KEY`, `AUDIT_SIGNING_KEY`, `S4_ENCRYPTION_KEY` | medium | names ending in `…_KEY` are recognised |
| After a force push with an unusable checkpoint, only the last commit was checked | medium | without a usable checkpoint it always holds: everything that is not on `main`; the push's `before` is never taken, only a manual run sets a base |

`tests/qa-review-guard.spec.ts`, now 45 tests.

## [v2.9.13] — 2026-09-15

### The QA agent reviewed itself — nine findings, all confirmed, all fixed

The first real run on `dev` came back without a report: **"OpenRouter returned no
review content"**. With reasoning models the thinking tokens count towards `max_tokens`, and
at `effort: high` GPT-6 Astra had used up all 12,000 tokens on thinking.
The budget is now 32,000; from now on the error message names
`finish_reason` and the token counts — numbers only, no content. Proven locally on
exactly the range that failed: one call, **$0.81** actual.

This review was of v2.9.12, i.e. the agent itself. Every finding was checked against the
code before the fix; none was wrong:

| Finding | Severity | What changed |
|---|---|---|
| Commit subject lines bypassed redaction on the way to OpenRouter | critical | subject lines are redacted, and before every send a final redaction pass runs over the whole message |
| Without an earlier report an aborted delta was lost — exactly that would have happened on the next push | high | without a reviewed state the review covers everything not yet on `main`; the search goes back 50 runs instead of 15 |
| A refutation suppressed the same finding forever, even after a real regression | high | a finding raised again stays and is marked; only the *carry-over* of refuted findings is dropped |
| A stale artefact could make a failed rerun look green | medium | fresh folder per run; a report counts only for the commit it was made for |
| Retries after timeout, connection drop or 5xx could bill twice — outside the cap | medium | only a 429 is retried, a rejection before any generation |
| A broken 200 response could bring text into the public log via the `SyntaxError` message | medium | all error messages of the model call are fixed text plus numbers |
| A later batch overwrote "fixed" with "not touched" | medium | a verdict beats "not touched"; between "fixed" and "open", "open" wins |
| Deleted files lost their diff and the caller analysis | medium | deletions come with a diff; removed exports are looked up at their remaining callers |
| A missing cost figure was reported as $0 | medium | if it is missing, it says "unknown"; the cap then uses the estimate |

**The cost cap now calculates honestly.** It used to be estimated at the full
output limit of every call — with 32,000 tokens a second batch would
practically always have been dropped. Now each call is preceded by a check:
actual spend plus the worst-case estimate for exactly this call.

### Weekly: pipeline health — and the catalog sync is no longer red

Sonny's instruction of 15.09.: the QA agent also looks at the pipelines once a
week. Occasion: **"Sync SAP Cloudification Repository" was red on 7 and 14.09.**
The sync itself had worked — SAP had published new catalog data, it
sat on `chore/sync-cloudification-repo` —, only the last step failed:
*"GitHub Actions is not permitted to create or approve pull requests."* A red
scheduled run reports to nobody; the update sat unnoticed for a week.

- **The sync no longer opens a pull request** (decided: the repo setting stays
  off). It pushes the branch, ends green and writes in the summary that an
  update is ready; the PR permission is removed from the workflow.
- **`qa-weekly-health.yml`**, Mondays 07:30 UTC after the scheduled jobs: per workflow
  the latest result — red (with job, step and first error line, redacted),
  dormant, ok — and bot branches that are ahead of `main`. No model, no
  costs, read-only, result sealed.
- **At session start** the same check runs (`scripts/qa/health.mjs --brief`) and
  brings what is red and open into Claude's context, even without a push. If it fails, it says
  so — a silent hook would have hidden exactly its own error in the first test:
  a workflow not yet on `main` made the whole check abort. That
  is fixed; a workflow that cannot be queried counts as "unknown".

The pending catalog update (18,708 lines added, 9,751 removed, one file) is checked and taken over as
a separate step via `dev`. The sync stays red in the weekly check
until this workflow change is on `main` and it has run once.

`tests/qa-review-guard.spec.ts`, now 38 tests — new: no retry after possible
generation, no response excerpts in errors, final redaction pass,
unknown costs, checkpoint fallback, deleted exports, artefacts per run,
status merging across batches, findings raised again, weekly assessment,
sync without PR.

## [v2.9.12] — 2026-09-15

### The QA agent: every push to dev is reviewed — sealed, capped, only the delta

Decided by Sonny on 15.09.: from now on and until revoked, a QA agent reviews
every new state on `dev`, on its own and within fixed guardrails. Model: GPT-6
Astra via OpenRouter, fixed.

Two jobs in `.github/workflows/qa-review.yml`:

- **Delta review.** Only the commits since the last *reviewed* state — so an
  aborted run loses nothing. Before the model, a pre-check runs without
  tokens: risk tags per file, signals of weakened tests, quoted
  acceptance criteria from the CHANGELOG, code without a test in the same delta, and the
  callers of changed functions outside the delta. The model reviews like a
  QA engineer — intent and acceptance, correctness, security, trust chain,
  regression, tests, honesty of the claims — and looks for **simplifications, but only
  those with provably identical behaviour**. Open findings are carried into the next
  round until a review reports them as fixed.
- **Smoke check.** Waits for the deploy of the same commit, checks that
  `/api/health` reports exactly this commit, that the core pages respond and the
  security headers are set. No model, no costs.

**Nothing security-relevant becomes public.** The repository and its logs are
public, the dev revision is reachable. Both results leave the runner
only sealed (AES-256-GCM); the log says that a review took place and what it cost —
**no verdict, no count per severity**. Key patterns in the delta are redacted before
sending and reported as a critical finding, without the value.
Credential files are never read. OpenRouter gets `data_collection: deny` and
no fallback models.

**The agent can only read.** Token with `contents: read` and `actions: read`, no
stored checkout token, a model without tools. It does not comment, open
issues, push or deploy. Revoke with one variable:
`QA_REVIEW_ENABLED=false`.

**Costs capped.** At most $2.50 per review, estimated before the first call;
reasoning at `high` only for security, trust chain and CI; pure docs pushes
cost nothing. What does not fit the budget is listed in the report as "not reviewed".
In the dry run: a typical step estimated at $0.65–0.70, 16 commits at once
$2.33 with 26 named, unreviewed files.

**The loop.** `scripts/qa/await.mjs` fetches both results locally and unseals
them; a hook reminds of it after every push to `dev`. Every finding is checked
before code is changed; confirmed ones are fixed, refuted ones filed with evidence
(`scripts/qa/refute.mjs`, also sealed). At most three rounds per step,
`main` only after a clean round and only on Sonny's go. Working instructions in the
skill `qa-review-loop`, runbook in `docs/QA-REVIEW-LOOP.md`.

In passing: `/api/health` now also reports the revision's commit (`COMMIT_SHA` from
`deploy.yml`). The repository is public, the value reveals nothing new — but only
this way can the smoke check recognise a new revision when a fix is shipped
without a version bump.

Before its first real use, the dry run found a bug in the agent itself:
the check "is this commit an ancestor?" threw internally and was treated as
"no" — every delta would have shrunk to a single commit.

`tests/qa-review-guard.spec.ts`, 24 tests: workflow permissions and pinned actions,
secrets only as environment, seal with tamper detection, public line without
content, redaction, blocked credential files, a model without tools and fallbacks,
retry only on rate limit, cost cap and risk order, validation of the
workflow inputs, carry-over and refutation of findings, the post-push hook, the
commit in `/api/health`.

## [v2.9.11] — 2026-09-11

### A red scheduled run of Security CI now reaches the admin — by mail

Open since 10.09., decided on 11.09.: **mail to the admin.**

On 7 September the Monday run of Security CI went red on six high advisories
and stayed that way for three days, while a critical Next.js advisory was running in
production. A failed scheduled run reports to nobody,
and that week nobody pushed. The deploy gate would have caught it — on the
next deploy.

New job `alert-admin` in `security-ci.yml`: runs when a **scheduled** run
fails (push and PR runs do not — whoever pushed sees them anyway), after
all three gates and also when one of them is red (`always()`). It sends
a mail to the admin via Resend — the same key and sender as the weekly report —:
which job, what it means and what to do, link to the run.
No Firestore, no Google Cloud. If sending fails, the job turns red:
a warning that could not be delivered is exactly the silence this
is meant to end.

**No GitHub issue, on purpose:** the repository is public, and an issue
would announce the open window to everyone before the admin has read it. A
guard holds that the workflow opens no issues.

To check the whole path, Security CI now has a manual trigger
with `test_alert`; it sends a mail marked **[TEST]**.

`lib/security-alert-email.ts` (pure, tested), `scripts/send-security-alert.ts`,
`tests/security-alert-guard.spec.ts`: condition and order in the workflow, no
issues, context only via environment variables, mapping of the failed jobs,
content of the mail, TEST marking, and that nothing from the run context is
rendered as markup.

## [v2.9.10] — 2026-09-11

### The deploy now also waits for the typecheck — across the tests

Roadmap E16-F01-US02, release 2.9: **"Typecheck, tests and required
business approvals are set up as mandatory checks."**

`next build` checks the application's types and stops there. `tsc` never ran
over the tests, and two type errors in `tests/run-integrity-guard.spec.ts` had sat
unnoticed since 27 August — Playwright transpiles without checking. Fixed
(a generic signature for the test helper, the test checks the same as
before), and `npm run typecheck` — `tsc --noEmit` over the whole tsconfig — is
now a step in the `validate` job the deploy depends on: after the build,
so that the route types generated there are checked too, before the E2E tests.
`tests/quality-gate-guard.spec.ts` holds the script, order, dependency and the
coverage of the tests in the tsconfig.

The second part of the same story — a high finding blocks the deploy without an
approved, time-limited exception — was already met more strictly than required: the
deploy gate blocks on every high (`--audit-level=high`) and knows no
exception at all. The guard now holds that as well.

**Deliberately not in this release:** the notification on a red
scheduled run of Security CI. The obvious route — a job that opens a GitHub issue
— would announce in the public repository that a known
gap is currently open. That is a trade-off for Sonny (issue or mail to the admin),
not for the code.

## [v2.9.9] — 2026-09-11

### Passed only from a mapped result — and every other outcome with a name

Roadmap E07-F01, release 2.9, P0, from CR-12, CR-13 and CR-14. The acceptance criteria:
**"The regressions for TAP SKIP/TODO yield skipped and todo respectively."** and **"The
mock path writes simulated, a metadata call connectivity. Delivery
uses these types unchanged and must not produce an AUnit/compliance badge
from them."** Plus from the feature description: **"Stubs become visible."**

The finding register was half out of date here — `Simulated`, `Not run` and
the exact ID mapping already existed. Measured what was still open:

- **The live ABAP path wrote `Passed` for things that are not tests.** A
  "Live Tenant Validation Report" with six kinds of check — tenant
  reachable, login accepted, `$metadata` readable, EntitySets declared in the
  schema, one OData read per set, CSRF — all as `Passed`. None of them runs
  the generated code. The CSRF line was `Passed` as soon as the login worked,
  with the message "CSRF token can be fetched"; an x-csrf-token request was never
  made.
- **SKIP and TODO both became `Not run`** — honest about the pass, silent about the
  reason. A deliberately skipped test and one that nobody has written yet
  call for different actions.
- **The stubs were invisible.** The runner replaces every npm package the
  generated code imports with an empty proxy so that the module loads. A
  pass against a stubbed `express` says that the logic ran — not that it runs
  with express. Nothing said which packages were replaced.

**What holds now:** new states `Skipped`, `Todo`, `Connectivity`, `Error`.
The TAP reader lives in `lib/test-verdicts.ts` and is called directly by the tests.
The live checks write `Connectivity` or `Error`, CSRF is called
"Not checked", and the report is now called "Live Tenant *Connectivity* Report"
and says: "No test of the generated code was executed." `/api/run-tests` returns
`stubbedPackages`; the Testing page and the QA report name them. The
phase contract counts connectivity separately, never as a pass; Delivery names them as
"connectivity checks — not tests of the code".

`tests/test-verdicts-guard.spec.ts`: the reader over real TAP lines (pass,
failure with message, SKIP with reason, TODO), the live branch without a single
`Passed`, CSRF no longer derived from the login — and **a real run through
the sandbox**: a suite that imports `express`, with `test.skip` and
`test.todo`, against `/api/run-tests` → `stubbedPackages: ['express']`, TC_01
Passed, TC_02 Skipped, TC_03 Todo. `verdict-honesty-guard` now checks the parser
by calling it instead of searching for the right words.

**What remains:** verdicts are still not stored (see v2.9.5). A
signed, attributable test receipt is E07-F02 (3.0), as is a real ABAP Unit
run in the tenant.

## [v2.9.8] — 2026-09-11

### No savings forecast from numbers nobody entered

Roadmap E12-F01-US02, release 2.9, P0, triggered by CR-23. The acceptance criterion:
**"Without suitable cost inputs no savings forecast is shown. With
negative annual benefits there is no negative payback period, but
'no payback in the model'."** And from the feature description: score→euro and
the fixed 85 % improvement are removed **or clearly locked as a non-reliable
demonstration model**.

**The finding:** the Economics page opened with a developer day rate of
€900, a key-user rate of €650 and an investment of €15,000 — according to the
comment "standard enterprise SAP guidelines", nobody had supplied them — and
immediately showed annual savings, payback, ROI and a
five-year chart on that basis. The print button was called "Print Business Case", the footer
"Business Value Report", a badge claimed "Better Practice Mapped". The
inputs were sliders — and a slider cannot be empty.

**What holds now:**

- The three cost values are **empty number fields**. As long as one is missing, there is
  no savings, no payback, no ROI, no chart, but "No
  savings forecast yet — Missing: …". Deleting a value removes the forecast
  again.
- Above the forecast it says **what of it remains an assumption**: effort per 1,000 lines
  (2.5 / 0.8 / 1.8 / 0.6 days), 85 % less regression test effort, target score
  95 — none of it from observed effort. "A demonstration model, not a
  business case." The print button is called "Print Model Estimate", the printed
  footer says the same, the badge is called "Demonstration model".
- No payback: **"No payback in the model"**, not "Never" and never a
  negative number.
- "No baseline" remains a page of its own only for what no input can
  change (no signed score, score ≥ 95). An inventory that is too small is explained
  next to the inputs that would change it.

The safeguards from v2.8.6/v2.9.4 (guard before the division, finite
values, ROI at investment 0) are unchanged and still held in place
where they are. Nine unused imports of the page are removed; lint budget
671 → 662.

`tests/tco-cost-inputs-guard.spec.ts`: the cost values start empty, the guard
sits before the model, the wording, and rendered: no forecast without
values, none with two of three, forecast with all three, gone after
deleting a value.

**What remains:** CR-23 at its core. The coefficients are now marked
and locked as an assumption, not replaced. An options calculation on evidenced
costs is E12-F02 (2.10/2.11).

## [v2.9.7] — 2026-09-11

### A usage import you can believe — and one that is stored at all

Roadmap E03-F02, release 2.9, P1, triggered by CR-24. The acceptance criteria:
**"With locale de-DE, 05.04.2026 is stored as 5 April. The start of measurement
comes from declared capture, not from the first observed execution;
seasonality lying outside produces a warning."** and **"Negative
calls are quarantined. Empty counters stay unknown and are distinct
from measured zero values; ST03N and SCMON values are not added
without checking."**

Yesterday this item was missing from the 2.9 exit list. Reproduced today, and
worse than in the finding register: `05.04.2026` became **3 May**. `new Date()` reads
the string month first (4 May), and `toISOString()` converts
midnight to UTC and, in every time zone east of Greenwich, lands one
day earlier. A negative call count was taken over as a measurement. The
"measurement period" was the span between the first and last execution in the export —
and an export over six weeks turned a year-end closing program with
zero calls into a retirement candidate.

**Plus a find that weighs more than the roadmap items:** the import was
**never stored**. Every record from an export without a type column carried
`objectType: undefined`; the Firestore client rejects `undefined` as long as
`ignoreUndefinedProperties` is not set, and `getDb()` does not set it. The
rejection landed in the `catch` of the Analyze page and was only logged. Verified,
not assumed: passing the same data shape to the client yields
`Unsupported field value: undefined`. The report existed in a browser tab.

**What holds now:**

- **Date format is declared, not guessed.** Choice of de-DE / en-GB /
  en-US / ISO. ISO and SAP-internal (`YYYYMMDD`) are unambiguous and always work.
  Every other date is read in the declared order — assembled from its
  parts, without a date parser and without a time zone — or rejected with a reason:
  not declared, two-digit year, 31.02.
- **The monitoring window is declared.** The observed span is now called
  `observedFrom/observedTo` and stays separate from it; the old names
  `measuredFrom/To` are only carried by reports from before v2.9.7 and are read as
  observed. A window that would end before it begins, or in the
  future, is rejected before reading in.
- **A zero is evidence only over 13 months.** Without a declared window or
  with a shorter one, a measured zero becomes "Not seen (short window)",
  quadrant *unknown*, never *retire-candidate* — and the import warns, for a
  window without a year-end, explicitly with "no year-end". This also affects
  existing reports: none has a declared window, so none proposes
  a retirement on a zero any more.
- **Quarantine instead of silent take-over:** negative counters, dates that do not match the
  format or do not exist, dates after the window end or after the
  import day, rows without an object name. Each with row number and reason. An empty
  counter stays `null` (unknown), an unreadable one too — with a warning of how many.
- **Preview before take-over.** Declare → file → preview with all
  rejected rows → "Import N objects". A changed declaration re-reads
  immediately. Nothing is stored until confirmed.
- **No sum across sources.** A report has one source; the join
  refuses records from several instead of adding ST03N transaction steps and
  SCMON calls. The call now lives in the component, so that such a
  refusal lands in the SectionBoundary and does not take the whole Analyze page
  down with it.
- The report is free of `undefined` — it is stored.

`tests/usage-import-guard.spec.ts`: the acceptance criterion verbatim (`05.04.2026` → 5 April),
all formats and rejections, every quarantine rule with row and reason, window
against observed span, zero over 89 days (not retire) against zero over 426
days (retire), mixed sources, no `undefined`, and **the whole path in the
browser**: file without declared format → German date rejected → choose de-DE
→ re-read → nothing in Firestore before confirming → confirm → the
document says 5 April, 1234 calls, 89 days, one rejected row.
`tests/usage-unknown-guard.spec.ts` gets, for "a measured zero means
dormant", the window this statement now needs, and a counterpart without one.

Lint budget 672 → 671.

## [v2.9.6] — 2026-09-11

### After a source change nothing old counts as current any more

Roadmap E01-F01-US02, release 2.9, P0, the open remainder of CR-11 and the
2.9 part of CR-10. The acceptance criterion: **"If the source digest differs from the
analysis input used, Transformation and controlled
handover are blocked until reassessment. A client status change does not bypass the
block."**

**The finding:** a new analysis run with different source code left design, code,
tests, documentation and the architect sign-off standing — everything still read
as current. Transformation generated new code from the old design, and the
signed audit pack carried a sign-off that had been given for code
that was no longer the reviewed code. Exactly what the user story calls "do not
approve someone else's revision".

**How the block comes about — without a field the client can set:**

- `/api/runs/create` recognises that the source digest changes, and writes,
  **in the same batch** as the switch of the active run, the digests of design,
  code, tests, documentation and sign-off as they stood at that moment
  (`auditMetadata.sourceChange`). Nothing is deleted; it is the
  user's work.
- Everything that still carries the same digest afterwards has not been regenerated since
  and is therefore built for the previous source: **stale**. That is lifted only
  by regenerating it or giving the sign-off again — there is no flag
  to flip, and `auditMetadata` is not in the client allowlist. `status`
  plays no role anywhere.
- Tests are hashed **without their verdicts**: running a stale suite
  does not make it current.
- Independently of that, every view compares SHA-256 of the source code with the digest
  the run signed. The Analyze page never writes one without the
  other; a direct write could, and then the analysis itself is
  stale.

**Where it blocks:** Transformation does not generate from a stale design
or under a stale sign-off (not even the automatic first run when
the page opens). Documentation and Testing additionally do not generate from
stale code — otherwise a stale state could be laundered into a fresh-looking
artefact. Delivery blocks the bundle and the audit pack button.
Design allows "Continue to Transformation" only with a sign-off for the
current source. Stepper, rail and dashboard show `stale` in red, every
affected page says what has to be regenerated first.

**Server-side, because a button is not a block:** `/api/audit-pack/create`
answers with **409** and a machine-readable `blockers` list if

- the project's source code is not the one the run analysed
  (`source-changed`), or
- the sign-off the pack carries in its decision record was given for a previous
  source (`sign-off-stale`). For projects whose source changed
  *before* this release and that therefore have no entry, the run history
  determines since when the current source has been analysed,
  and the sign-off must come after that.

The Delivery bundle is created in the browser; there the page is the block, and
that is said here explicitly.

**No change to `firestore.rules`.** The rules are not deployed by CI;
a solution that needed new client fields would have required a manual
production deploy and broken the saving of designs if
the app had gone live first. The record is written with the Admin SDK.

`lib/artefact-digest.ts` is a synchronous SHA-256 without imports — the
phase contract runs during rendering, `crypto.subtle` can only do promises.
The server route that writes the record imports the same function;
producer and reader cannot hash differently.
`tests/source-change-guard.spec.ts` checks it against Node crypto (padding boundaries,
umlauts, emoji, 3,000 lines), the contract in all transitions and end-to-end
against the emulator: same source code → no entry; new source code → entry
with the right digests; the pack refuses the old sign-off, **even after
the client writes `status: 'completed'`** (with the owner's token, under the
real rules); the pages show the block, the buttons are off;
regenerating and signing off again lift it; source code written past the run
is rejected with `source-changed`.

**What this is not:** a tamper-proof revision chain. Whoever may
write a field can change its digest — what is protected against is the
reuse of something nobody has touched since the source change,
not against intent. Dependencies across stages (docs that, after a
code rerun, stem from the old code) are prevented here by blocking
generation on a stale state, not detected afterwards. The
immutable, parent-chained revision store is E01-F02 in 2.10.
Projects whose source changed before this release still show their old
artefacts in the views as current — only the sign-off is checked by the
server for them.

## [v2.9.5] — 2026-09-11

### Three views, three progress states — now one contract

Roadmap E01-F01, release 2.9, P0, triggered by CR-11 (and CR-16 in the same
box). The acceptance criterion for US01: **"Given generated but not executed
tests. When dashboard, stepper and Delivery load, then all show
'test draft present', not 'Testing complete'; Economics appears as the
sixth phase."**

Measured before, one project, three views:

- **Stepper:** Upload · Analyze · Design · Transformation · Testing ·
  Documentation · Delivery. Upload as a phase of its own, no Economics — the
  TCO page therefore showed itself as step 1, because it had no number of its own.
  And ticking off went by **position**: whoever opened Testing saw Design and
  Transformation as done, whether anything existed or not.
- **Rail:** Testing "done" as soon as test cases had been *generated*.
- **Dashboard:** read `status` — a field the client writes. When
  the tests are generated it is set to `'testing'`, the dashboard turned
  that into "Testing & QA (85%)". A project with `status: 'completed'` was
  "Completed (100%)", whatever was in it.

**And a find that was not in the roadmap:** the project tree in the dashboard
offered a downloadable "6. Quality Engineering Report". Without a stored
report — so for every project, since nothing stores one — it was
*invented*: "All test cases compiled and executed successfully", "Database
Persistency Sync: Verified via isolated PostgreSQL Mocking", a
Node runtime version. For a suite that had only been generated. It now counts
verdicts and says when there is no run.

**What holds now:** `lib/workflow-steps.ts` is the only place that knows the phases and
their state. Stepper, rail, dashboard and Delivery render it; no
view has a list or count of its own any more. Order per roadmap §7.0:
Analyze (with upload) · Design · Transformation · Documentation · Testing ·
**Economics** · Delivery. Every phase is `empty`, `partial` or `done`:

| Phase | `partial` means | `done` means |
|---|---|---|
| Analyze | source present, no signed run | signed run |
| Design | generated, target architecture not confirmed | confirmed (self-declaration) |
| Testing | **test draft** — generated, no run recorded; or partial/failed | every case `Passed` |
| Economics | model estimate from assumed coefficients | — not reachable in 2.9 |
| Delivery | review material only | code, docs and a passed test run recorded |

`status` is no longer read anywhere. The stepper shows state instead of position,
"Continue" in the dashboard goes to the first open phase (Economics excepted —
there is nothing to complete there in this release, and a continue button that
parks you there permanently is not one).

**Fixed in passing, because it was the same finding in another form:**

- The rail was rendered on Design, Transformation, Documentation and Delivery **only in the
  loading state** — it sat in the early `return` and nowhere else, and
  disappeared exactly when there was something to report.
- Delivery opened every project with "The transformation lifecycle is complete
  … ready for deployment". The QA status turned green for generated, never-run
  tests ("All artefacts present"). The tick of the test line also went green
  next to *simulated* cases — the condition checked for failures and
  missing verdicts, not for mocks.
- Two quality sub-lines claimed compliance with no check behind them
  ("Restricted clean ABAP syntax check compliant", "Strongly-typed model
  boundaries compliant") — CR-16.
- Navigation now follows the canonical order (Transformation →
  Documentation → Testing → Economics → Delivery). The product's own texts
  already called Documentation "stage 4"; only the buttons did not.
  The first-run guide and the welcome mail called Analyze "stage 2".

**What this means for real projects, explicitly:** the Testing page shows the
verdicts of a run on screen, **but does not store them**. That is why
Testing — and with it Delivery — stays `partial` in practice. That is the honest
statement about what is recorded; a run in a browser tab is not
evidence the next view can read. The solution is not a client write
of `Passed`, but a server-side test receipt (E07-F02).

`tests/workflow-phases-guard.spec.ts`: the contract as a unit (order,
test draft, simulation ≠ pass, `status` is ignored, Economics never done),
source guards (no position-driven stepper, every page renders rail and
stepper equally often, forward buttons in canonical order, no invented
report) and the acceptance criterion rendered: a project with a test draft and
`status: 'completed'`, dashboard, stepper and Delivery all show "Test draft",
Economics is the sixth circle.

**Still open from E01-F01:** US02 — after a source change, block Transformation and
controlled handover without a client status change bypassing the
block. Comes as a separate release.

## [v2.9.4] — 2026-09-10

### The division v2.8.6 missed because it stood one line above

Roadmap E12-F01, release 2.9, P0, triggered by CR-22 and CR-23. The acceptance for
US01 names the cases: **"The cases score 100, score 99,
zero investment and missing score deliver valid, clearly labelled results
or not computable. No chart receives non-finite numbers."**

v2.8.6 closed two unguarded divisions on this page — ROI at
investment 0, payback at savings 0. The third stood one line
above and stayed:

```
const factor = (100 - scoreAfter) / (100 - scoreBefore);
```

At score 100 the divisor is zero. `factor` becomes `Infinity`, and from there
it travels on: ROI `-Infinity`, "overhead reduction" `-Infinity`, and the
five-year chart gets `Infinity` for every modernised year. Exactly what
the acceptance rules out. The guards from v2.8.6 all sit *below*
this point and therefore do not catch it.

**The score 99 case is the nastier one.** Nothing divides by zero there, the
result is finite and therefore looks trustworthy: `factor` 5, the
model claims modernisation costs 3.35 times as much, ROI −749 %,
"overhead reduction" −235 %. A number that is obviously broken does
less damage than one that is wrong and looks like a statement.

Both have the same cause, and it is not a weakness in the arithmetic: `scoreAfter` is
a **fixed assumption of 95**. Code that is already at 95 or above has
nothing to improve in this model — so the model no longer calculates there
but declines. A negative business case that arises from an assumed
target value is not a statement about the customer's code but one about
the assumption.

The page now says so too, instead of claiming "no baseline", which would not
be true: the score is there after all. It states that the code already reaches the
assumed target value, that the model therefore has nothing to
price, and that this is a statement about the assumption.

On top of that a safety net, explicitly not as the primary defence: before
any number is returned, `everyFigureFinite` checks all figures
and every chart value. Every known path is secured above; this catches
the next input nobody thought of — because a chart is the one
place where a non-finite number is rendered without complaint.

`tests/tco-finite-guard.spec.ts` checks all four cases named by the acceptance
plus eight scores from 0 to 100 for finiteness, and additionally that the guard
stands in the source *before* the division it protects. The model lives inline in
the page component, so the test reproduces its arithmetic instead of
importing it — a real weakness, named in the test: whoever moves the model to
`lib/` takes this spec along.

**What this does not settle:** CR-23 at its core. The effort coefficients (2.5 /
0.8 / 1.8 / 0.6 days per 1,000 lines), the 85 % test automation assumption and
the target score 95 are still not derived from observed effort. The
alternatives calculation with evidenced costs is E12-F02 and belongs to 2.10.

## [v2.9.3] — 2026-09-10

### A custom Z table was no reason to leave the stack

Roadmap CR-04, P0, and named in the immediate measures as "the automatic CAP
obligation defused". The treatment there: **"No technology choice from a
single legacy symptom."**

A single write access to a custom Z table set the recommendation to
Side-by-Side (BTP) — in *both* operating models, with the rationale
"Custom tables and side-effect logging require decoupled Side-by-Side
architecture (CAP)". The same statement stood a second time in the architecture panel:
RAP was listed under `notFor` with "Custom Z-table persistence", CAP under
`bestFor` with "Custom data models (Z-tables)".

For Private Edition / RISE this is the wrong way round. Custom persistence in the
customer namespace is the textbook case for Developer Extensibility: the table
is a dictionary object, a RAP business object sits on top of it, and that runs
on-stack. A Z table is not a clean core violation — writing to *SAP*
tables is. So for the most common legacy pattern of all, the product
sent people off the stack to BTP, and in the same breath claimed that RAP
was not meant for exactly what RAP is meant for.

**The boundary runs along the operating model, not the construct** — and that is the
actual finding. In Public Edition the custom write remains a
Side-by-Side trigger, because the strict SaaS model there offers no on-stack path for
custom persistence. So the rule now reads `deploymentModel` instead of
the finding, and the two models reach different results for the same source.
Before, they did not: the deployment made no difference at all for this
construct.

The SAP boundary was clarified with the architect before the change, not inferred from the
code. That is deliberate: v2.9.0 showed what happens when a
derivation rule looks plausible and is still read wrongly.

The rationale now also says *why* — "writing to your own table is not a
clean core violation, writing to SAP's is" stands in the rationale and is held by a
test. A sentence that stops the next review from writing the same
finding again is cheaper than the discussion that would otherwise
follow.

What explicitly stays unchanged: RFC, BDC, Native SQL and
GUI file access still trigger Side-by-Side, in Private Edition too —
narrowing one rule must not silently narrow the neighbouring rules with it.
`tests/extensibility-route-guard.spec.ts` checks both, and also that panel
and router do not drift apart again: two surfaces for one rule, and
the reader believes the one they saw first.

The confidence value was affected as well — it counted custom writes as evidence for a
decision they no longer make in Private Edition. It now counts them only
where they were actually decisive.

## [v2.9.2] — 2026-09-10

### "No findings" and "nothing to find" are two different sentences

From the roadmap, CR-06, P0, and from the immediate measures in section 3.4:
**"Uncovered syntax must not come across as '100% clean'."** Plus the acceptance from
E03-F04-US02: "The UI shows the limited scope of the check; **no numeric score
may cover it up as fully checked.**"

Measured before the first change, against the seven bundled
starter examples:

| Example | Findings | what is actually in it |
|---|---|---|
| `Z_SALES_ORDER_CREATOR` | **0** | three local `CALL FUNCTION` (BAPIs) |
| `Z_EMPLOYEE_EXPENSE_VAL` | **0** | five `WRITE` list outputs |
| `Z_INVOICE_EXTRACTOR` | 2 | four file accesses (`OPEN DATASET`/`TRANSFER`), none of them among the findings |

The RFC detector only fires on `CALL FUNCTION ... DESTINATION`; a local
call — the classic BAPI — is looked at by no detector. For
file access there is no detector. And the classic UI detectors cover
Dynpro and classic ALV, not the plain `WRITE` list, which does not even exist in ABAP for
Cloud Development.

So whoever opens this product for the first time will very
likely land on a legacy example that the engine considers flawless.

**The fault today is not the missing detector but the silence.** The
detectors themselves are release 2.10 (E03-F04, size L, with a parser spike). What
can be corrected now is the statement: the engine says what it
passed over.

`lib/abap/coverage.ts` keeps a coverage report next to the findings —
explicitly **not** inside them. An unassessed construct is not a defect;
listing it as a finding would trade a false acquittal for a false
accusation. Recorded are file accesses, local function calls,
dynamic calls and field accesses, classic list output, macro definitions
and code generated at runtime — each with line anchor, statement and the
reason why the detector set cannot judge it.

Every hit runs through `tokenize()`, which removes comments and respects string and
backtick literals. So what the acceptance demands holds: "Comments,
string literals and `INSERT` into internal tables still produce no false
hits." Likewise excluded: `WRITE x TO y` is formatting and not
list output, and a `CALL FUNCTION` with `DESTINATION` stays with the
RFC detector instead of being counted twice.

On the analysis page the result stands next to the findings list — deliberately grey
and not red, because nobody is being accused of anything here. With full
coverage **nothing** appears: "We checked everything" is a claim with
its own burden of proof that this engine cannot carry.

`tests/coverage-honesty.spec.ts` holds the core, as a property
rather than a single case: for **each** of the seven examples, zero findings
are only permitted together with a stated scope of the check. An example that
neither finds anything nor says what it did not look at makes the suite
fail.

Tidied up along the way: `joinUsageWithEvidence` took the whole evidence report,
although it only reads the findings. That would have forced every caller to make up a
`coverage` — and the plausible value for a made-up one is "nothing
skipped", exactly the false acquittal this release removes.
The parameter is now as narrow as what is read.

## [v2.9.1] — 2026-09-10

### One variable that did two things — and checked neither

From the roadmap, release 2.9, P0: **E08-F01 — hard execution limit or
safe shutdown.** The acceptance for US02 is there verbatim: "With a
deactivated or unattested runner the API rejects new executions
server-side. **A frontend flag or merely setting an
egress environment variable does not activate it.**"

That is exactly what it did. `S4_TEST_RUNNER_EGRESS_ENFORCED=true` was the whole gate, and
it opened two at once:

1. It allowed the live run against S/4HANA — decrypted client credentials
   pass into the child process in it.
2. It **deleted `__netguard.mjs`** — the only defence that stops generated
   test code from reading the metadata endpoint `169.254.169.254` and
   thereby fetching the service account's runtime token.

The two effects cannot see each other at the call site. Whoever sets the variable
because they want to "switch on live mode" silently removes the network protection —
and for exactly the run that is the only one carrying real credentials. It was
never checked whether the egress rule the variable claims holds at all.

**A variable is a claim. Now it is measured.** Before every live run
the runtime attempts a TCP connection to the metadata endpoint and to a
public address. If either answers, egress is not restricted — the
run is rejected, stating what was reachable. The variable alone
grants nothing any more.

The details that carry the result: the public probe uses an
IP literal address, not a hostname — otherwise you test DNS along with it, and a container
without a resolver but with open egress would look closed. `ECONNREFUSED`
does **not** count as blocked: an RST comes from something that received the packet,
so the path exists and only the port is closed. And every unknown error
counts as reachable, so that it is not a surprise of all things that opens the gate.

**The network protection is no longer removed but narrowed.** It is now preloaded on
*every* run. An attested live run does not switch it off but
restricts TCP to the host suffixes from `S4_HOST_ALLOWLIST`: the
client call goes through, everything else keeps throwing. The metadata endpoint
is an IP literal address and matches no host suffix — so it stays unreachable
on this path too, and that is the property that matters.

Honest about the limits, because otherwise the same kind of error comes back: two
endpoints are a sample, not proof of a deny-by-default rule — a
policy that blocks exactly these two and allows a third would get through.
And on the narrowed path DNS stays available, because the client host must be
resolvable; DNS tunnelling is therefore possible again there. Both are stated in the
code at the place where it happens, not only here.

What changes for production today: nothing. The variable is not set in
`deploy.yml`, live mode was and stays off, the sandbox run
blocks network, DNS and `fetch` completely as before. What was closed was a
trap, not an ongoing incident — the path from "hardened" to "client credentials
in a process with open egress" was a single line long.

`tests/runner-egress-guard.spec.ts` holds both halves, and the executed one
is the one that counts: three of the thirteen tests actually set the variable to `true` on this
machine and check that the live run is rejected nonetheless
— because egress is open here and the claim is therefore false. A test that
only reads source code could be satisfied by a refactor that changes the
behaviour.

E08-F01-US01 — the real isolation: a dedicated one-off runner, minimal service account,
proven egress rules — stays open and is infrastructure work in GCP.

## [v2.9.0] — 2026-09-10

### Verifiable by someone who is not us

Three claims the product made that until now only we ourselves could
check. None of them was a calculation error — the numbers were right. What
was missing each time was the possibility for someone from outside to retrace it.

**"Anyone can check this" stood on the page while every signature was HMAC-SHA256
against `AUDIT_SIGNING_KEY`.** HMAC is symmetric: whoever can check a signature
can also forge it — the only place in the world that could verify an
audit pack was the server that issued it. An
auditor could not have checked anything without being handed the means to
forge. The sentence was true of nobody.

Ed25519 now runs **alongside** the HMAC, never in its place. Packs already
issued keep verifying as before; new ones carry both, over exactly
the same string, so that the two can never disagree about what was
signed. The public key sits unauthenticated at
`/.well-known/clean-core-io-signing.json`, and `scripts/verify-pack.mjs` checks
a pack against it — without an account, without a secret and without any call to us apart from
fetching that key. Every hash is re-derived from the ZIP instead of trusting the
manifest that describes it.

The private key is optional on purpose. Without `AUDIT_SIGNING_PRIVATE_KEY`
nothing changes: HMAC only, no `signatureEd25519` field, and the
well-known endpoint answers 503 and says so — instead of serving an empty
key set that an auditor could read as "revoked". So this ships
before any key exists, and on the day the secret is
set, packs carry the second signature without a code change.

The key ID is derived from the key — sixteen hex from SHA-256 over the
raw public bytes — in the issuer, in the verify route and in the CLI
alike. A configured ID can name the wrong key, and
an ID that lies about its key is worse than none at all. It also
makes rotation visible: a new key shows up as a new ID in every pack.

Checked end to end instead of in pieces: a real pack verifies (exit 0);
the same pack with one changed file names that file and fails
(exit 1); the same pack against a foreign key fails on the signature
and warns that the IDs diverge. The first version of the CLI also warned
about an ID conflict when the check was correct — a warning that fires on success
teaches people to ignore warnings.

**Two independent code reviews wrote the same priority-0 report in September,
and both were wrong.** SAP's classification file calls CL_BCS
a `classicAPI`, the page assigns D — so the release status supposedly overrules the
classification wrongly. The reasoning stood in the doc comment
directly above the function, which neither of the two reviews opened. Recalculated against the
artefacts instead of believing the comment: 21 of the 22 disputed
objects carry an explicit successor, one does not — exactly as it says there.
Level B means "acceptable where there is no A path"; where SAP names the A path,
B is the wrong answer.

So nothing changes in the grading. What the episode shows: the rule cannot be
read from its result. Two careful readers reconstructed it from the
source and both got it the wrong way round. An agent handed one of the
reviews would have reordered four lines and thereby silently regraded 22
objects.

So it is now visible. `GradedObject` carries `cloudView` and `classicView`
next to the grade — purely informative, they derive nothing. Object pages show a
two-column panel that names each of the two SAP files, what it says and what
that means; for the 22 objects where they contradict each other, a note explains
why the release status decides. And `/method/levels` publishes the
precedence rule in the order in which the code checks it, each branch with
its reason, the disputed case worked through on CL_BCS instead of asserted. The
page says explicitly that this is an interpretation of SAP's level definitions
and not a quote, and that one can see it differently — seeing it differently *by accident*
is what is supposed to stop here.

Every number there comes from `getLevelDerivationCensus()`, computed at build time over both
artefacts. Nothing is typed in, so that a catalog sync cannot make the page
silently wrong about its own data. Among them was a sentence
that arithmetic nearly made a lie: "21 of the 22 carry a successor"
stood as `total - 1` in the code — true today, and with the first data state that
moves, unchanged and wrong on the page.

**The analysis narrative now names lines of code — or says that it
cannot.** Both roadmaps of this product start with the same condition: a
business narrative without line reference is an LLM opinion, and in this market every consultancy
already sells LLM opinions. Both then schedule the implementation
for January 2027, behind two full releases, estimated at one to three
weeks. A precondition that is pushed back sixteen months is not one.

The estimate was expensively wrong in the cheap direction: `EvidenceFinding` has carried
`id`, `lineStart` and `lineEnd` since the engine was written. Everything
the model could point to was long there — what was missing was the contract. The model is
now asked to end every sentence about *this* program with `[F-017]` or
`[L380-412]`, and every reference is checked instead of believed: a
finding ID must exist in the evidence report passed in, a line range must fall
within the file. General advice stays unevidenced on purpose, and that is
a valid result.

The difference the parser holds is the one between *missing* and *made up*.
A sentence without evidence is honestly unevidenced; a sentence with `[F-999]` puts on show
evidence it does not have. Merging both into "not anchored"
would hide the serious case in the harmless one — they are counted separately,
coloured differently, and the made-up reference is named on screen.

Nothing is deleted. An unevidenced sentence stays, grey — removing it
would leave prose that looks fully evidenced and whose gaps are
invisible, that is, exactly the failure the anchors exist against. And the rate is
`null` over zero sentences, not 100 %. This kind of number is the one that has to
be got out of this codebase again and again.

The prompt instruction stands next to the parser that enforces it, and a test
sends every example from the instruction through the validator: a prompt whose
own examples the validator rejects trains every successor to
loosen the validator.

**And the key would never have arrived in production.** `.env.example`
documents `AUDIT_SIGNING_PRIVATE_KEY`, `.github/workflows/deploy.yml` did not
pass it through. The sentence "on the day the secret is set,
packs carry the second signature without a code change" would thus have been
wrong for exactly the environment where it counts: Cloud Run would never have seen the variable, the
well-known endpoint would have answered 503 permanently, and nobody could have
checked anything. It is now passed through — and deliberately *not* added to "Assert
Production Secrets Configured", because it stays optional. A feature
that needs a workflow change to activate is not optional but
unreachable.

### A critical RCE that had been in production for days

The push to `dev` turned both security gates red — and rightly so.
None of it came from this release: it changed nothing in the
dependencies. These are new advisories, and Security CI had therefore already been red since
07.09. without a push making that visible.

**Next.js itself, critical, two unauthenticated RCEs**
(`GHSA-p293-qw3h-jr36`, `GHSA-2xp9-vwfh-vxw4`). The vulnerable range extends
up to 15.5.23, pinned was 15.5.22 — right in the middle, and with it what
was running on clean-core.io. One of the two affects only Windows hosts and is no concern of
Cloud Run; the other sits in the image optimization API and is.
Now 15.5.25 from the backport line: a patch step within 15.5, no
jump to 16. `npm audit fix --force` would have *downgraded* to 15.5.25 "outside the
stated range" — the same version, but sold as a downgrade,
because the pin was exact.

**And twice the same mistake as with `fast-uri` in v2.8.6: an override whose
lower bound sits exactly on the hole.** `sharp` stood at `^0.35.3`, vulnerable
is `<0.35.4` — the bound held the hole in place instead of excluding it, and
`^` alone raises nothing that already satisfies the range. Likewise `js-yaml` under
`firebase-tools` at `^3.15.1` with an advisory for `>=3.0.0 <3.15.2`. Both
floors raised, both now resolve to the patched version. That the same
form turns up for the third time is the actual finding: a caret over a
vulnerable version reads like maintenance and is not.

The lockfile was generated with the matching toolchain (`node@22` + `npm@11`,
`--package-lock-only`) and cross-checked with `npm ci --dry-run`, because npm 10.5
under local Node 20 silently drops nested override entries
and the deploy then only dies in Cloud Build. Both nested
`js-yaml` entries are demonstrably preserved. Both gates now run green:
`npm audit --omit=dev --audit-level=high` without findings, `audit-ci` against the empty
allowlist passed. The seven remaining moderates (`mermaid`, `qs`/`express`,
`protobufjs`) are below the threshold and stay open.

### Three things this release would not have let through

**The lint gate stood at 679 against a maximum of 677.** Two new warnings
from v2.8.6, both `(r: any)` in the Testing page — superfluous, because
`testResults` has long been `TestCase[]`. Without the annotation TypeScript checks the
status comparisons against the union v2.8.6 had only just introduced: a
`'passed'` with a lower-case p now fails the build instead of silently counting zero.
Six warnings gone, now at 673, and the ceiling pulled down to 673 — a
limit above the actual count allows exactly the regression it was
set against.

**`/method/levels` was in the sitemap and missing from the content date map.**
`contentDate()` falls back to the release date for unknown routes — so the
new page would have got its `lastmod` from the deploy, which v2.7.2 had just
stopped.

**And the map itself had not been regenerated since v2.7.2.** On rebuild
22 more routes move to 31.08.2026: that is the day v2.7.2
rolled `withTwitterCard()` out across all pages. The file is generated and
says so, so adding to it by hand was not an option — and a `lastmod`
claiming `/about` last changed on 07.07. was already
wrong before.

## [v2.8.6] — 2026-09-08

### Standing still

No new feature. Four places where the product claimed something that
the code does not back — and a licence without which a fifth claim was
legally empty.

**The testing step said "verified" about tests that never ran.** Two
paths led there. A TAP line with the directive `# SKIP` or `# TODO`
begins with `ok` according to the protocol — that is the notation for "was not
executed", not for "passed" — and a parser that only looks at the first word
read it as passed. And a test case about which the runner
reported nothing at all inherited its status from the exit code of the
overall run, with the message "Verified by Node.js Test Runner". Both carried through
to the Delivery page, where "Clean AUnit local test
doubles verified" stood next to a green tick — driven solely by the number of *generated*
test cases.

There are now two more states, `Not run` and `Simulated`, and only `Passed`
counts as verified. The ABAP mock, which set every selected test to `Passed`
and wrote `[SIMULATED]` into the message, now sets the status
the message already stated. The rate in the QA dashboard is computed over the tests with
a verdict instead of over all of them, because a pass rate over tests that never ran is no
rate, and tests without a verdict get their own colour instead of the red for
failure — "we don't know" is neither a passed nor a failed
check.

**The TCO view could show `Infinity`.** Two divisions without a guard,
both reachable from the page's sliders: an investment of 0 made the
ROI infinite, and code that already reaches the target value saves nothing per year
and made the payback infinite. Both now return "no value" with a
line that says why.

**The deploy gate was looser than the security CI.** The deploy only blocked
on `critical`, the security CI on `high` — two gates with two thresholds,
which makes the stricter one non-binding. On 7 September the security CI
was red because of six high advisories in `fast-uri` and `browserslist`, and a deploy
of the same commit would have gone through. One threshold now, and it is the
stricter one.

**And a `LICENSE`.** There was none. Code without a licence file is "all rights
reserved", whatever a roadmap promises — the self-hosting
promise could not be honoured legally. The repository is now under
Apache-2.0, with `NOTICE` for the synchronised SAP artefacts and the
nominative trademark use. The README previously said, correctly, "proprietary — all
rights reserved"; it now says what applies.

### The survey questioned mail gateways, not people

Twelve of the thirteen answers to the campaign of 2 September came about
between 07:13:39 and 07:15:01 — within the eighty-three seconds the
sending to thirty-seven recipients took. Four to twelve seconds
between link fetch and answer, each only to the question that was in the mail as a link,
none to the questions that live on the page.

The defence was built and aimed at the wrong half. The vote endpoint is
deliberately POST, on the reasoning that a gateway does not execute scripts. Defender
Safe Links, Proofpoint and Mimecast open every link in a headless browser
and execute the JavaScript to detect phishing — and the page submitted
the answer from the mail in a `useEffect` on mount, without any
interaction.

The effect is gone. The tapped answer arrives as a preselection, visible as
such and not counted until a real press confirms it; every press is
checked for `isTrusted`, which is false for an event triggered by script.
The mail question is now rendered on the page — before, it could only be answered
via the auto-POST. Count and review read from their own
copy of what the server actually has, so that the page cannot show anything as
saved before it is. The invitation said "One
tap records it" twice; that is no longer true like that and no longer stands there either.

Delivery was never the problem: all 55 events in the webhook are at
`email.delivered`, no bounce, no complaint. What the survey was meant to settle —
inbox or spam — is still open, because it asks over the same channel
it measures.

### Dependencies

Six high advisories that had kept the security CI red since 7 September.
`fast-uri` was already in `overrides`, pinned to `^3.1.5` — and `3.0.0–3.1.5`
is exactly the vulnerable range, the override held the hole in place. Floor now
at `^3.1.6`, `browserslist` newly at `^4.28.7`; both parent packages accepted
the patched versions anyway, no major bump was needed.

Plus `dompurify` from 3.4.11 to 3.4.15. Not a high and not a gate blocker, but it
is the XSS defence behind `lib/sanitize-html.ts`, and one of the two holes
leaves a detached subtree executable.

## [v2.8.5] — 2026-09-01

### The survey, one day before sending

Four changes, and none of them is a defect. Three are design mistakes that
only show once a person uses the thing, and one is a limit at the
provider that nobody would have seen, because it silently swallows recipients.

**The invitation now says thank you first.** It began with "four candidates
are up for a vote" — factually correct, and for a mail that asks
a favour, a cold first line. Now a thank-you stands before it, and one that
holds for all 36 recipients: *"Thank you for using Clean-Core.io — and if you
have not got round to it yet, thank you for signing up anyway."* The second
half is not politeness but accuracy. Part of this list has
never started an analysis — that is the reason the survey exists at
all — and a blanket "thanks for using it" would be demonstrably false for exactly these
readers.

**The only button on the page looked like "Submit".** Every question saves
on tap, without a button and without a page change. Only the free-text field cannot
do that, because typed text has to be sent on purpose — so it has a
button. That button carried the product's dark primary style, stood at the foot of a
questionnaire and was greyed out as long as nothing was typed. That is the
visual language of "this is where the form gets submitted", and whoever had answered everything
saw a dead submit button and concluded that nothing had arrived.

Three changes, each with one job:

1. **Secondary style instead of primary style.** White with a border. With that it stops
   being the page's closing action.
2. **The button sits in the box.** Text field and button share one outline,
   so it is visible what it belongs to. Label "Send this note" instead of "Send
   it", and above it a line that spells it out: *"Everything above is already
   saved — this box is the only thing on the page with a button."*
3. **The greyed-out state is no longer silent.** Next to the button there is always
   one of the four truths: *nothing typed, so nothing to send — your
   answers above are saved anyway* · *not sent yet* · *sent,
   thank you* · *that went wrong*. A greyed-out button that explains itself is
   not the same thing as one that does not.

The condition behind it is also new and more honest: the button is active exactly
when the field holds something that is not yet on the server — `comment !==
sentComment`. Before, it was tied to "field not empty", which stayed
active after saving and could not tell a correction apart.

**The page claimed something about readers who had not tapped anything.** "Your
answer is saved" is only true for someone who hit an answer area in the mail.
Whoever opens the bare link — a forward, a second visit, the
text part — got a first sentence about themselves that had not happened.
The line now depends on whether `?q=…&a=…` arrived at all.

### The sending outran Resend

Resend allows two requests per second. The loop waited for one response and
immediately started the next, which from a CI runner is four to eight per second.
Some of the 36 messages would have come back with `429` — and the old
loop wrote `FAILED` and moved on.

What that means: these people are never asked, the workflow still reports
success, and the survey closes after seven days, before the next scheduled
run could collect them. The same kind of error as yesterday's `localhost` links —
loud in its effect, silent in the log.

- **700 ms pause** between messages. With 36 recipients that costs 25
  seconds.
- **Three attempts** with growing wait time on `429` and `5xx`. Any other
  `4xx` is the message itself and is not retried.
- **`process.exitCode = 1`** as soon as anyone is left over. A run in which
  recipients are missing must not be green.

### Deliverability, final check

Checked against `8.8.8.8` and against production, not from memory:

| Check | Status |
|---|---|
| SPF `clean-core.io` | `v=spf1 include:amazonses.com ~all` |
| DKIM `resend._domainkey` | published, 1024 bit |
| DMARC | `p=reject; rua=mailto:dmarc@clean-core.io; fo=1` |
| Return-Path `send.clean-core.io` | own SPF + `feedback-smtp.eu-west-1.amazonses.com` → SPF alignment |
| `List-Unsubscribe` + One-Click | set; `POST /api/unsubscribe` answers live with `200` |
| Text part | present |
| Images, attachments, tracking pixels | none |
| Links | exclusively `clean-core.io` |
| `GET /api/survey/vote` | `405` — a mail gateway cannot vote |

Two gaps were still open, both closed:

**The invitation gave no postal address.** `lib/welcome-email.ts` has carried it
since the first sending, this template did not — and that is the wrong way round: the
welcome mail is transactional, the survey is bulk mail, and the rule is written for
bulk mail. A named person at a real address is
also one of the few things a filter can credit to such a young
domain.

**The text part left out the unsubscribe.** That made it worse than the
HTML part, of all things for the reader most likely to see it — and a filter
that compares both parts has no reason to read the discrepancy kindly.
Address and unsubscribe link are now in both parts.

**Not touched, on purpose:** the DKIM key has 1024 bit; 2048 would be
somewhat stronger, but a key rotation on the eve of a sending is a
DNS change that could be in the middle of propagating tomorrow at 09:00. After,
not before.

### Six new guards

`tests/survey-guard.spec.ts` (28 checks, all green): address in both
parts, unsubscribe link in both parts, RFC 8058 headers in the send script, pause
between messages, retry instead of discard on `429`, red run on
lost recipients — and for the page: the note button does not carry
`bg-gray-950`, and a text exists for each of its states.

## [v2.8.4] — 2026-08-31

### All three test mails contained links to `localhost:3000`

That is why voting did not work. The mail looked right, Resend accepted it,
the workflow reported success — and every answer surface pointed at the
reader's own machine.

**Why nobody saw it.** `APP_BASE_URL` in `lib/constants.ts` reads
`NEXT_PUBLIC_APP_URL` and otherwise falls back to `http://localhost:3000`. The
deploy sets the variable for the running application, which is why welcome
and admin mails from Cloud Run are fine. A workflow step inherits none of that,
and `survey-send.yml` did not set it.

It was not the check page: single choice, multiple choice, progress and
overview worked flawlessly in a real browser against production —
I had checked the *page* and never the *address in the mail*.

**On Wednesday it would have hit all 36 recipients**, and silently: the
sending reports success in both cases. A survey with dead links is worse
than none — it uses up the one opportunity to ask.

### Three repairs, not one

1. **`survey-send.yml` sets `NEXT_PUBLIC_APP_URL`.** Fixes the case.
2. **`scripts/send-survey.ts` refuses to run** if the base URL does not
   start with `https://`. That is the safeguard that counts: it applies no matter which
   workflow forgets the variable in future and no matter where the script runs from.
3. **Two guards** in `tests/survey-guard.spec.ts` — one checks that the workflow
   passes a real base URL through, one that the refusal is in the script.

**The lesson, and it is an uncomfortable one:** nothing was wrong with the code. The error lived
in the gap between a module's default value and a workflow's
environment — exactly where no unit test looks. All checks in this session
aimed at the rendered page and at the arithmetic; none asked whether the
address in the message leads anywhere at all.

## [v2.8.3] — 2026-08-31

### The first real use found two errors

Both are design errors, not defects — API and storage answered with `200` the
whole time. That is exactly why they would not have been noticed without a human at the mail.

**The page reported completion before it asked anything.** Heading "Thank you
— that is recorded", below it a green confirmation box, and only below that the
questions. That is the visual language of an end state: on the phone the
visible area ends behind the box, the three questions below look like an appendix,
and someone who has just answered concludes they are done. The first person
who used it said exactly that.

The page now leads with what is outstanding instead of what is done:
heading **"The ballot for version 3.0"**, and in place of the
confirmation box a **progress bar** — "1 of 4 answered", four
segments, and the saved state as a small line next to it. A count
of what is missing cannot be mistaken for an end.

**And nowhere did the user see what they had answered overall.** The selection
was marked, but the only proof of a vote was a green border
somewhere further up. "Did that count?" is a fair question when you
tap something that navigates nowhere.

At the end of the page there is now **"Your answers"**: every question with your own answer,
multiple choice with all ticks, unanswered ones as "not answered" instead of as a
gap.

### The invitation, halved

151 words instead of a good twice that. Out are the paragraph about the groundwork
of recent months, the explanation of why guessing would be bad, and the
"What happens with it" box. What remains says the same in four blocks: the
heading, one sentence on the situation, the question with three surfaces, and the way to the first
run. The rest is one line about the deadline and the option to reply.

The reason for the brevity is the same as for everything else here: a mail
that asks for a minute of attention must not be three minutes long.

## [v2.8.2] — 2026-08-31

### The invitation now says where this is heading

Three beats instead of two, and the third was missing:

1. **On the way to 3.0.** The past months went into the parts that
   nobody asks for by name — evidence chain, object catalog, GDPR deletion cascade, a
   long list of corrections. This foundation stands. The next major version
   is a question of direction, not of repair.
2. **The vote has a say.** Four candidates, all documented and unbuilt. "I
   know what each of them costs. I do not know which one you would use."
3. **And a nudge to actually use it.** The part that was missing so far.

### Where the uncomfortable fact stands

That quite a few accounts have never started an analysis is back in the mail —
but **two thirds down, next to a link and a time estimate**, not in the
opening paragraph as a confession.

The difference is not cosmetic. "Most of you have never used this"
is a fact about the operator dressed as a fact about the reader, and
it asks for participation while declaring that participation is rare. In the
place where it now stands, the same sentence does work: it names the reader's
likely situation, names the real reason — getting started looked like
preparation — and answers it with two minutes and a button instead of with
an argument.

Concretely: a box "If you have not run one yet, it is shorter than it looks", with
the path via the ready-made ABAP examples on the dashboard — full
evidence report, RAP or CAP design and signed audit pack in about two
minutes, without an SAP connection and without your own code. Plus the pointer to
`/first-run` for those who would rather read first.

The subject is now **"On the way to v3.0 — your vote, and a two-minute first
run"**: both reasons to open it are in it, and neither of them is a request.

The ballot question is no longer "which of these would you use" but
**"Which of these should version 3.0 bring?"** — the same question, but with the
consequence visible next to it.

## [v2.8.1] — 2026-08-31

### The tone of the invitation, and a question that gives something back

**What is out.** The invitation explained in its second paragraph that most accounts
had never started an analysis. That is a fact about the operator, not
about the reader — and putting it before someone whose participation you are asking for buys
nothing. The questions still measure it just as well. The reasoning under the
delivery question ("nobody here knows, there are no events for those mails") has also
given way to a line that asks the same without spreading out one's own
blind spot.

**What has been added:** a fourth question, and it is the only one in which the
respondents get something instead of only giving. Four things that are on the list
and not built, as multiple choice — the vote decides the order.

| Idea | Documented in |
|---|---|
| German version of interface and docs | `docs/CONCEPT-DE-LOCALIZATION.md`, backlog S-05 |
| Import ATC results | `docs/CLEAN_CORE_ENRICHMENT_CONCEPT.md` §3 |
| Model choice: Claude alongside Gemini, own key | `docs/ROADMAP-2.0.md` |
| The before-after comparison on the phone | `docs/BACKLOG.md`, round 2 |

**And a guard for it.** `tests/survey-guard.spec.ts` checks that **every** option
on the ballot is documented in one of the concept or backlog documents. A
survey that offers features nobody has thought about is a survey
whose winner cannot be built — and a promise to 36 people that
is silently not kept.

**Multiple choice means: count people, not ticks.** Someone who ticks three things
is one answer and three counts. Dividing by the ticks would make every share
shrink the more people tick — and the one person who picks only one
would appear at 25 % instead of 50 % of respondents. The shares therefore add up
to more than 100, and the report **says so**, instead of letting the reader take a
bar of 180 % for an error.

The box is square where several answers are allowed, and round where exactly one
applies. That is the only signal a reader has before tapping.

## [v2.8.0] — 2026-08-31

### The activation survey

It was promised to the thirty accounts from the community activation "in fourteen
days", so by 02.09. It goes out on **Wednesday, 09:00 Berlin time** and
runs for a week.

**What it is meant to find out**, and why it is exactly these three questions: most
accounts here have never started an analysis, and there are two
completely different explanations for that — a usage problem or a delivery problem.
Those are two separate work sites, and so far it is unknown which one it is.

| Question | Where | What for |
|---|---|---|
| Have you started an analysis yet? | in the mail | the base number |
| What would help you most? | on the page | the question that changes something |
| Did the welcome mail ever arrive? | on the page | the most expensive open question about the platform |

Question three costs one line and has been unanswerable since the community activation,
because those thirty mails predate the Resend webhook and there are no
delivery events for them and never will be.

### "Vote directly in the mail" — what of it works and what does not

**There is no way to capture an answer from inside an e-mail
without the reader leaving it.** Mail programs do not run code. The
only exception, AMP for Email, requires sender registration with Google
and works only in Gmail — the wrong half of an SAP audience.

What is built is therefore the closest thing to it: **one tap, and that is all.**
No form, no login, nothing to type. The answer is captured before the
page has finished drawing. The two follow-up questions are on that very page,
again one tap per answer — where there is a reader who is already taking part anyway.

**And a trap that would have made the numbers worthless:** corporate mail gateways
fetch every link in a message before a human sees it. If a tap
on "Not yet" were a GET that writes a vote, the result would be a
census among security appliances. Capture is therefore done by a **POST** that
the page itself sends — a gateway does not run scripts and never gets that
far. The fetch itself is still noted: "link fetched, never answered"
describes a mail that reached an organisation and got stuck at its edge,
and that is exactly one of the two explanations that need to be
separated.

### The daily interim result

Once a day, 09:00 Berlin time, while the survey is running. **The charts
are tables** — every mail program renders a `<td>` with a percentage width and
background colour, almost none loads an external image unasked, and a chart
nobody sees is worse than a number.

What the report does not do: a question nobody has answered shows a
zero and the number of invitees — no percentages over a denominator that was
shrunk until it looked healthy. The heading says "3 of 36",
never "8 %", as long as the numbers are too small to carry a percentage. That
is the same rule that `no-fabricated-figures.spec.ts` enforces in the product, and
a survey about whether the product is used is the last place to start
rounding.

It stays silent before the invitation is out, and after a final result one
day after closing. A cron that sends "0 of 0" every morning trains its
reader to delete it unread — and the one morning on which it
matters is the one on which it gets deleted unread.

### The safeguard

`tests/survey-guard.spec.ts`, fourteen checks, against the four ways in which
a survey silently delivers a wrong result:

- **A forgeable link.** Tampered payloads, expired and nonsensical tokens
  are rejected; the signature carries its own namespace and can never pass as an
  approval token.
- **A question that suggests its answer.** All answer surfaces of the mail are
  checked for identical style. One of them as a dark primary button would be a way
  of asking the question and supplying the answer along with it.
- **Arithmetic that converts silence into agreement.** No answers, no
  percent signs; a gateway fetch is not a vote; an unanswered question
  does not borrow the answers of the others.
- **A mail that falls apart on the phone.** Both messages are rendered
  and measured at 320 pixels, and the bars must fit in their chart.

Sending and interim report run via two workflows whose slot selection depends on the
triggering cron and not on the wall clock — the same construction that
repaired the weekly report this morning.

## [v2.7.3] — 2026-08-31

### N-02: the two rows where the page was wrong against itself

The comparison table listed two capabilities as **✕ Not Available** at SAP:

| Row | Claim up to v2.7.2 |
|---|---|
| Sandbox Verification (BYOT) | "Requires separate manual testing frameworks." |
| Business Process Blueprinting | "No process flow visualization available." |

Both are wrong, and verifiably so. SAP ships ABAP Unit and the CDS Test
Double Framework; SAP provides Signavio and Cloud ALM for process modelling.
The same page writes two sections further on that its own BPMN output is **handed over to
Signavio** — and claims right next to it that SAP has no process visualisation.

The other four rows have long used the graded scale (`~`, `–`) correctly. Only
these two had stayed binary, and they were the only place where a
page whose whole argument is "evidenced, not claimed" itself claimed
without evidence. An SAP architect needs less than a minute for that.

Both are now at `~` and name what the tool actually adds
instead of inventing a gap — which is the stronger statement:

- **Sandbox Verification:** "ABAP Unit and the CDS Test Double Framework are on
  board; the test environment is assembled by hand."
- **Business Process Blueprinting:** "Not in the ATC/ADT core scope — covered by
  SAP Signavio and SAP Cloud ALM under their own licences." And next to it, what
  Clean-Core.io contributes: the BPMN 2.0 draft directly from the code analysis, handed
  over to Signavio.

That closes the last open point from finding v3, which the reviewer had carried as
priority 1 across three versions.

### The weekly report was never sent on 28.08.

GitHub started the scheduled run **four hours late** (14:01 instead of 10:00
UTC). The guard that is meant to decide which of the two DST slots is the right
one asked "is it 12 o'clock in Berlin now?" — and thereby accidentally
also answered "did GitHub start on time?". Both runs discarded themselves, **both
reported `success`**, and nothing said so.

On 21.08. it only ran because the delay was eight minutes. GitHub
explicitly does not guarantee punctual starts; so the check depended from the start on
something that is not guaranteed.

The slot is now determined via `github.event.schedule` — the triggering
cron expression, which does not shift — combined with the UTC offset for the
season. No matter how late GitHub is, exactly one of the two runs goes through.
The report of 28.08. was caught up manually on 31.08.

### The fourth overflow cause, and a guard that was only right in my time zone

The overflow guard from v2.7.1 found on the Linux runner what fit on Windows:
`PilotWarningBanner` puts three links, two separators, a dash and the
dismiss button into **one row with `shrink-0` and without `flex-wrap`** — 332px
of rigid content in a 320px window. Linux renders the text wider. That is the
fourth cause of a symptom of which the backlog knew one, and the reason
why the guard measures the rendered page in CI instead of relying on a screenshot.

And an error in this morning's sitemap guard: it compared timestamps against
`new Date(APP_RELEASE_DATE)`, which yields **local** midnight, while a
content date is built as `…T00:00:00Z`. On UTC+2 these are different moments, on the
UTC runner the same — the guard reported the start page as dateless, on the day
its content changed. It now reads the `on('<route>')` calls from
`app/sitemap.ts` and checks the keys. Route keys collide with no
time zone.

## [v2.7.2] — 2026-08-31

### V9 — the published fallback key is gone

In three production routes there was `process.env.AUDIT_SIGNING_KEY` with an `||` and
a fixed constant behind it. The repo is public, so the constant was
too.

The guard in front of it required `NODE_ENV === 'production'` **and** a
switched-off emulator flag before it refused to run without a real key.
Everything that slipped past either half — a
preview build, a container without `NODE_ENV` set, a revision outside
the pipeline — signed runs and audit packs with a string that anyone can
look up. And `/api/export/verify` verified against the same fallback: the
page whose only purpose is to say "this pack is genuine" would have said so
about a forged one.

**Why it survived five releases**, and that is the instructive part: two
tests in `audit-compliance-v181.spec.ts` signed their test data with the same
constant. Deleting it turned the suite red, and the suite is a mandatory stage before
every deploy. The note in the backlog concluded from this that CI needed its own
GitHub secret. It does not — the test key signs test data against a
test server and protects nothing. `playwright.config.ts` had long set exactly this pattern
for `PILOT_APPROVAL_SECRET` and `MFA_BACKUP_CODE_PEPPER`;
only the third line was missing.

Now:

- `lib/audit-signing-key.ts` is the only place that reads the key.
- No fallback, in **any** environment. If the key is missing, the three
  routes answer with 500 — production, preview, CI and laptop alike.
- `tests/signing-key-guard.spec.ts` fires if the constant comes back,
  if a route reads directly from `process.env` again, if an
  `isProduction` loophole appears — and checks on the running server that a
  pack forged with the old key comes back as invalid.
- `.env.example` now says that the key is needed everywhere.

**Not rotated, and on purpose.** The production key is a real
secret, `/api/health` confirms it on production and dev, and a change would
invalidate every run signature already issued and every audit pack delivered.
The constant was the problem, not the key.

### Finding v3: the evidenced points

External SEO/GEO review of 28.08. on v2.7.0. Five findings re-checked and
worked off; two of its open questions are answered from the inside.

**S-08 — the sitemap dated deploys, not content.** `app/sitemap.ts` stamped
`lastModified: new Date()` on around thirty URLs. The comment next to it defended
this as a "real freshness signal"; it was the opposite. With three releases in four
days, every page reported daily change, the legal texts from July
included. Google recognises the pattern and then devalues `lastmod`
**domain-wide** — so the damage hits precisely the new pages that need the signal.

`lib/content-dates.ts` now holds per route the date on which its content
was actually last changed, generated from the Git history of the files that
render the route (`npm run sync:content-dates`). **Twelve different dates across
two months**, each of them true. `tests/sitemap-guard.spec.ts` forbids any
timestamp after the release — which a build stamp would always be.

**S-09 — the Twitter card fell back to the domain default.** The finding found it
on `/knowledge`; measured, it is 21 pages. 22 pages set `openGraph`, exactly
one set `twitter`. Anyone who shared the clean core explainer got the heading
of the start page. `lib/page-metadata.ts` mirrors what the page has already
declared; `tests/social-card-guard.spec.ts` compares the **rendered**
tags, because a helper function is a convenience and not a guarantee.

**K-05 — two names for the same SAP hub.** SAP renamed the API Business Hub to
Business Accelerator Hub in 2023. The start page had the discontinued
name twice and the current one once — in the same section. Unified,
also in the shipped Markdown artefacts and in the product interface. The
two remaining occurrences in `lib/abap/` are source citations and still name the
source as it was called at the time.

**K-06 — the confidence badge took back the prose.** The BSEG case in the showroom
is clearly more cautious in its running text than the VBAK case — "candidate", and
currency, authorisations and client handling explicitly named as open.
Below it stood the same green badge as for the clean case. There are now three
levels instead of two: green means resolved, blue means candidate, yellow means the
engine refused to guess.

**K-03 — the VBAK discrepancy is called by its name.** The explanatory sentence under
the object list was correct and abstract. It now names the case: `VBAK` appears
there as `I_SALESDOCUMENT`, in the showroom as `I_SalesOrder`, and why.

**Two of the reviewer's open questions, answered from the inside:** `/catalog/[object]` is
statically pre-rendered (`generateStaticParams`, ISR 24h, its own
`catalog-sitemap.xml`) — so the individual URLs per object exist, which the reviewer
could not see from outside. And `llms.txt` has been at
`app/llms.txt/route.ts` since 26.08.

**Not touched, because it is positioning and not a correction:** N-02, the
two ✕ rows of the comparison table. And G-06, the author profile — the
`Person` schema with `sameAs` is already in `app/page.tsx`, what is missing is the
professional history on `/about`, and only its author can write that.

## [v2.7.1] — 2026-08-31

### The lint gate never checked what it was built for

`eslint.config.mjs` imported three plugins and enabled the rules of exactly
one. `@typescript-eslint` and `eslint-plugin-react-hooks` were registered and
switched on for nothing — the `rules` block spread only the
Next presets. `npm run lint` is a mandatory stage of the deploy pipeline.
With every release it thus reported a green tick for a check that
did not take place.

Switching it on brings **706 problems** to light. They are sorted, not
muted:

| Class | Count | Treatment |
|---|---|---|
| `no-explicit-any` | 365 | parked as a warning |
| `no-unused-vars` | 274 | parked as a warning |
| `set-state-in-effect` | 25 | parked as a warning |
| `no-require-imports` | 24 | switched off in `scripts/` and `tests/`, justified individually in `lib/` |
| React Hooks correctness | 13 | fixed |
| other TypeScript | 5 | fixed |

Errors are now at **zero**. The 677 remaining warnings are pinned with
`eslint . --max-warnings 677` — a number on record that can get smaller
and not bigger.

### What had passed through the green gate

**A click without effect.** In `testing/page.tsx`, after the access request, there was
`profile.s4TenantAccessRequested = true`, with the comment "Force profile update
trigger client-side". A mutation of a hook's return value re-renders nothing
— the line did exactly the opposite of what its comment claimed. It was
also superfluous: the route writes the flag into the user document, and
`useUserProfile` listens to it. So the button does toggle, but because of the server,
not because of this line.

**A ref written to during rendering.** `EvidenceSweep.tsx`
kept its completion callback up to date with `onCompleteRef.current = onComplete` in the
render body. Under StrictMode the render runs twice, and the
discarded pass writes into the same ref that the surviving one reads. Now
in the effect.

**Four constants from the temporal dead zone.** Two in `approve-tenant`, one
in `LandingModals`: an effect called functions that were only declared below it as `const`.
It works — but only because an effect runs after the render
in which the constant comes into being. That is a coincidence, not a promise.
Declaration and call are now in the right order.

**A metric that depended on render time.** `UsageQuotaPanel` computed
"active in 7 days" with `Date.now()` **inside** two `useMemo`. A
clock call is a hidden input the memo does not depend on: for
the same data a different number came out, depending on when React last
re-rendered. The boundary now hangs on `lastSync` — the moment the
data arrived.

**And an unchecked crypto signature.** `lib/totp.ts` fetched Web Crypto via
`require('crypto').webcrypto`, three times inline. The return value was `any`, so
the whole `subtle.importKey` call was untyped. A function with a real
`Crypto` return type immediately exposed that `base32ToBytes` returned a
`Uint8Array<ArrayBufferLike>` where `importKey` only accepts `ArrayBuffer`.
The build breaks on that — it just never saw it.

### The page slid sideways on the phone

One cause was known: the label "S/4HANA Sandbox Connection — Security
Profile", 340px wide, with `whitespace-nowrap` between two `flex-1` lines. It
could not shrink and pushed the document wider than the window.

The new guard found two more, both in the page header: the loading placeholder of the
sign-in button was a fixed 176px wide with `w-44`, and the resolved label "Get Free
Access or Login" does not fit next to the wordmark at 320px. The placeholder is
narrower below `sm`, the label below `sm` is "Get Free Access". **From `sm`
upwards — every width at which the page was ever reviewed — nothing
changes.**

`tests/landing-style-guard.spec.ts` now measures this at 320, 390 and 768 pixels,
and **twice per width**: once while the header is still loading, once
after. A page that slides sideways for half a second and then catches itself
is a page that slid sideways. If the check fires, it names the
elements that stick out past the right edge — and skips everything that sits in a
scroll container, because a snap strip *should* be 700px wide and otherwise
five innocents hide the culprit.





## [v2.7.0] — 2026-08-28

### One style, and it is measured instead of claimed

The interface did not have a style problem in the sense of "chose the wrong colours". It
had no chosen colours at all — every page carried its own copy of the classes,
and nothing compared them with each other.

**On the landing page:** three eyebrow variants, four heading sizes, an
emoji on one section, an `h3` where an `h2` belongs, and one section — the
seven steps — with no header at all, so that of all things the step that explains the flow
looked like a widget between two arguments.

**In the workflow it was worse.** Seven stages, seven titles:

| Stage | Size | Weight | Ink | Case |
|---|---|---|---|---|
| analyze | `text-4xl` fixed | extrabold | gray-900 | normal |
| design | `text-2xl sm:text-3xl` | **bold** | gray-900 | normal |
| transformation | `text-4xl` fixed | black | gray-900 | normal |
| testing | `text-3xl md:text-4xl` | black | `#0b1c30` | normal |
| documentation | `text-3xl md:text-4xl` | black | `#0b1c30` | **UPPERCASE** |
| delivery | `text-3xl md:text-5xl` | black | gray-900 | **UPPERCASE** |
| tco | `text-3xl md:text-4xl` | black | `#0b1c30` | **UPPERCASE** |

Three font weights, four sizes, two inks, two letter cases, and two stages
without any responsive step. The title jumped in size, weight
and colour at every step — exactly that makes a seven-stage flow feel like seven tools
instead of one product.

**`components/SectionHeader.tsx`** and **`components/StageHeader.tsx`** own
that now. `app/page.tsx` no longer writes an `<h2>`, no stage writes its
own title. The ink is `gray-950` in both, so that the two halves of the
product agree.

**And the reason nothing ever felt related:** 56 colour shades —
`slate-650`, `gray-955`, `green-150`, `emerald-505`, `blue-105`, `amber-205` and
fifty more — were written in 103 places, and **Tailwind generated no CSS for any
of them.** None is a standard shade, there was no `@theme` block.
Each of these elements silently inherited its colour.

It mostly looked close enough, which is why it survived. But two headings
side by side, one `text-gray-950` and one `text-gray-955`, were never two
shades apart: one was styled, the other was not, and the second
moved with whatever it happened to sit in. All 56 are now declared,
each interpolated in oklch between its two neighbours.

### The safeguard

`tests/landing-style-guard.spec.ts` and `tests/workflow-style-guard.spec.ts`.
Both load the **rendered page** and compare computed styles — size,
weight, family, letter-spacing, case, colour. That is the point: a pure
source check could be defeated by a component that quietly passes through a
`className`; computed style cannot. Plus a third check that searches
every `.tsx` for colour classes whose shade is declared nowhere.

### The landing page, content-wise

The order is now **Showroom → the seven steps → proof → the rest.** The
Showroom used to sit behind the carousel, the business-department argument and the tool matrix —
the only verifiable piece of evidence, four screens below the claim it
proves. Grok 4.6, GPT-5.6-sol and GLM-5v independently proposed the same
thing.

It now also carries the question it had left out. `ProcessStrip` places the
flow between "what is it" and "what becomes of it" — in the BPMN language that
stage 4 actually outputs, read per example from the ABAP in the same tab.
The heading reads "See a real ABAP program transformed" instead of
"Transformation Showroom": a name tells nobody that these are examples.

One filled button in the hero instead of two. The 21/17/4 as a proportional bar in
which every segment carries its own number. The scan bar was built and then
removed again — it caused more confusion than orientation.

### And the benefit card

It carried its heading inside: the section's argument dressed as a
card. That is why it read as something different from all the other sections. The
text moved up word for word, and the card became 80 words shorter.

The left half now mirrors the right — label, the generated output at
result size, provenance small underneath. Before, the sentence that matters stood in
small italics behind a hairline, under a caveat that you read before
you knew what it referred to.

### Verification Rail

`components/VerificationRail.tsx` keeps "where am I, what lies behind me, what is
open" on screen while the stepper scrolls away — the same circles, as a
column at the right edge from 1536 px, below that a button with the same list as a
sheet. It adds nothing: `lib/workflow-steps.ts` derives every state from
an existing artefact, never reports and never decides, and cannot report a
step as done because a page was opened.

401 tests, 399 green, one skipped.

## [v2.6.2] — 2026-08-28

### Ignored options, unearned confidence, four sentences too many

Release 5 of five, the conclusion of the implementation plan.

**`unordered` was in the interface and was never read.** Every comparison
in `result-diff.ts` was a set comparison, so `[A, B]` against `[B, A]` came back as
`equal: true` — even when the caller explicitly passed `{ unordered: false }`.
An option that exists and is ignored is worse than none,
because callers write it and believe it. The default stays set-based
— the docstring has always promised that, and an ABAP `SELECT` without `ORDER BY`
has no guaranteed row order —, but `unordered: false` now means what it
says.

**A matching table set was worth 0.95 confidence.** In something that
nobody had checked: join conditions, cardinality, selected fields and
filters are invisible to `matchCdsView`. `SELECT … FROM vbak CROSS JOIN vbap`
has the same table set as the join that `I_SalesOrderItem` models, and
got the same value. Now 0.6 for the exact set, 0.35 for a superset —
and the recommendation says "check", not "replace".

**`differentialVerified` is gone.** Nobody set the flag, but
its shape was the trap: **one** Boolean for a whole run would, combined
with `cds?.exact`, have marked *every* exact match as "fully verified" — on
the basis of a single test or none at all. Verification is a per-query thing.

**Four sentences that claimed more than they could:**

- The Datenschutzerklärung described only Google Sign-In. The e-mail/password path
  has always existed and processes data; it is in there now.
- It said "applicable terms", while the whitepaper in its "Honest
  boundary" box explicitly states that other Google terms apply to free-tier
  keys. Of the two documents, the Datenschutzerklärung is
  the authoritative one — the caveat belongs there.
- The catalog module pages counted "N objects … carry a released successor",
  while the table two rows below renders "no released
  path" for individual objects. It now counts what it claims.
- The reference page invites you to recompute ("you should see the same numbers")
  and listed the analysis time in milliseconds next to it — a wall-clock measurement on
  the Cloud Run instance that happened to serve the request, different on every call.
  Now as an order of magnitude.

### And the red pipeline

The tenant access test failed on CI, not locally: release 4 distinguished
"never attempted" from "rejected" via `NODE_ENV` — but CI builds for production and has
no `RESEND_API_KEY`, which is not a misconfiguration there. The criterion is
now the emulator marker that the rest of the code already uses for exactly this distinction
(`lib/firebase-admin.ts`).

New: `tests/engine-honesty-guard.spec.ts`, 12 checks. Two existing
assertions in `abap-sql-joins.spec.ts` were nailed to the old confidence values
and were rewritten to the statement that actually matters:
a superset lies below an exact set, and both well below anything
that reads like "verified".

388 tests, 387 green — the one failure is an `ECONNRESET` against the seed API.

## [v2.6.1] — 2026-08-28

### Session, delivery, second factor

Release 4 of five. Five findings with the same shape: **something reports a success
it has not established.**

**The QR code was decoration.** `MockQrCode` accepted the `value` property
and drew a hand-drawn SVG that was always the same — under the heading "1.
Scan Authenticator QR". Scanning set nothing up. So the documented
main path into two-factor authentication did not work at all; only
typing in the secret manually did.

A real QR code needs a vetted encoder, and a new dependency
means regenerating the lockfile here — according to `CLAUDE.md` a risk of its own. Until that is a deliberate decision, the two paths that
actually work are there: the `otpauth://` address that the server generates
anyway, as a button "Open in authenticator app", and the key for
typing in.

**A backup code could be redeemed twice.** Reading, checking and writing back
were three separate steps. Two concurrent requests with the same code
read the same list, both passed, and both wrote their own remaining list
— the second overwrote the first. One code, two twelve-hour sessions.
Single use is the whole promise of a backup code; that is worth a
transaction. If it fails, no session is issued.

**Two mail routes never looked at the provider's answer.**
`send-tenant-approval-email` and `send-tenant-revoke-email` logged
"Success", whatever Resend answered. `send-approval-email` logged
the error and reported `success: true` anyway. The admin console thus
reported that a customer had been notified while no message had been
accepted. All three now check, answer a rejection with 502, and
record the message ID — the link to the delivery events from v2.5.1.

**Tenant requests reported success without notification.** The requester
got "has been received", `s4TenantAccessRequested` was set, and nobody
held an approval token. The request is still stored — it is not
lost —, but the caller is no longer lied to, and
`s4TenantAccessNotified` makes an undelivered request findable. If the
key is missing outside production, the console output is the delivery path; in
production a missing key is the same outcome as a rejection.

**The profile listener outlived its user.**
`return () => unsubscribeProfile();` stood in the return value of the
`onAuthStateChanged` callback — which Firebase discards. The snapshot listener of the
previous account stayed active and could call `setProfile` with someone else's data. It
is now released on user change and on cleanup of the effect.

New: `tests/session-delivery-guard.spec.ts`, 12 checks.

376 tests, 375 green. `full-pipeline.spec.ts` failed once because Gemini returned
broken JSON during the run, and passes in isolation — the two users of
`getStats` are both safeguarded, the change from v2.6.0 cannot
trigger it.

## [v2.6.0] — 2026-08-28

### Green verdicts nobody earned

Release 3 of five. It is the class of defect for which the fake
sandbox tester was removed in v2.5.0 and for which `docs/ARCHITECTURE.md` §5.7
states the rule — both reviews found it again in ten places. The pattern is
always the same: **a value is missing, and the code substitutes the best possible one.**

**The displayed Clean Core Score was not the signed one.** The UI
recomputed it in the browser: 60 % construct coverage + 30 % a "standardFitBonus",
read from the Gemini prose via regex `/high|medium|low/` and defaulting to **80**
when nothing matched + 10 % the stored value. A
model answer "High" thus raised the display above what the immutable run
and the audit pack can prove — under the label on which the whole
trust chain rests. Shown now is what `/api/runs/create` signed.
Without a run there is a dash, not an 80.

**"Malicious Payload Check passed" for code that nothing checked.** On
upload the scan was real and blocking. On **paste** it was not: the text area
set `legacyCode` directly from `onChange`, and the banner depended only on
there being any code at all. The scan now lives in `lib/staged-code-scan.ts` and runs
on both paths; the banner shows the result, not the presence of text.
On a hit a red block with the reason appears instead.

**The delivery page declared unfinished projects finished.** Loading the page
wrote `status: 'completed'` — without looking at code, tests, documentation or
approval. Navigating directly to `/delivery` was enough. Next to it stood, unconditionally,
**"Ready for Deployment"** with a pulsing green dot, and the
integrity report handed out green ticks for artefacts it never looked at. The
write is gone; the report now checks what it reports on, and the
QA block names what is missing.

**"AI Verified" without a validator.** No compiler, no test run, no
deterministic check looked at the generated code — the path even accepts
arbitrary non-JSON text. It now says "AI Generated".

**Ticks raised compliance to 100.** `signedOffIds.size / signOffFindings.length`
pulled the displayed value from the signed 40 towards 100. The ticks are
browser state: not stored, bound to no person, no justification and no
check result, and no new signed run is created. Displayed is
the signed value; the review progress stays as a line of its own.

**The TCO page invented a business case.** `scoreBefore = cleanCoreScore || 30`,
`scoreAfter = 95` hard-wired, and `setLoc(Math.max(1000, Math.min(lineCount * 10, 50000)))`
turned ten uploaded lines into **a thousand**. From that came "Annual Net
Savings", payback months and ROI in euros. Without a signed score the
page now renders no model at all, but says why. The line count is the real one,
and the figure is called "Scenario".

**Four more substitutions:** a missing coverage summary became
"fully supported"; a missing deployment target became "Private Cloud (RISE)",
a concrete statement about the customer's system landscape; zero findings became
"Pristine Codebase Detected", a verdict on code that does not follow from the absence of
findings; and `standardFit` became **90 % / 50 % / 15 %** with
progress bars, where the model delivers one of three words. Plus `NaN%` as
pass rate for an empty test run.

New: `tests/unearned-verdicts-guard.spec.ts`, 19 checks. They read the
comment-free state, so that the explanations above the fixes do not satisfy their
own assertions.

364 tests green.

## [v2.5.5] — 2026-08-28

### The engine no longer invents decommissioning candidates

Release 2 of five from the implementation plan.

**Missing usage data was zero calls.** `usage-parser.ts` wrote
`callCount: callCount ?? 0`. `parseCallCount()` returns `undefined` when the
column is missing or unreadable — and that became a **0**.

`usage-join.ts` carries an explicit protection against exactly this case, with
the comment "Missing data is not evidence of non-use". The protection checks whether a
record *exists*. It says nothing about its content. So a record with an
invented zero got through, became `dormant`, and `dormant` yields the
`retire-candidate` quadrant for any feasibility.

An SCMON or UPL export whose call column is named differently than expected thus made
**every object in it a decommissioning candidate** — a recommendation
to delete productive code, derived from the absence of data.

`callCount` is now `number | null`; `null` becomes `unknown`, before any
further check. A *measured* zero stays `dormant` — the fix does not blunt the
function. And the import now warns when no call column was recognised,
instead of showing a matrix full of "unknown" without explanation.

**A finding no model reported.** While testing the neighbouring fix it became
apparent: `collectLocalDataObjects` treats the name after **every** `INTO` as a
local data object. Right for `LOOP AT it INTO wa` and `SELECT … INTO lt_x` —
wrong for `INSERT INTO <dbtab>`, the normal Open SQL insert. The table was
registered as a variable, `processTableAccess` aborted before it looked at it, and
**a direct write access to an SAP standard table in the most common
syntax produced no finding at all.** `INSERT INTO vbak VALUES @ls_order.`
was invisible. For standard as well as customer tables.

**And the opposite direction:** `INSERT <wa> INTO <itab>` is internal ABAP, but was
reported as a database write access — a **Critical** finding on a
local variable. The two protection levels behind it (declared in the source,
or `LS_`/`GS_` naming convention) do not apply to exactly the snippets
the tool is used for. The distinction is now made by where `INTO` stands:
after a name it is the internal form, directly after `INSERT` it is Open SQL.

**Missing ancestors no longer count as resolved.** If a superclass was missing from the
upload, it was not noted as missing as long as its name began with `CL_`, `CX_`,
`ZCL_` or `ZCX_`. For SAP's own namespaces that is defensible — the
classes exist in the system, just not in the upload. For `ZCL_`/`ZCX_`/`ZIF_` it is not:
those are customer objects, and if they are missing, they were not parsed.
"Inheritance chain fully resolved" was a statement about code nobody had
read.

**The "measurement period" was none.** It was formed from the earliest and latest
execution date: a year's export in which everything ran on 1 and 2 June
reported a **one-day** measurement window — displayed as "📅 1-day measurement
window". Execution times are not the observation window. The field is now called
`observedSpanDays` and the UI says "days of observed activity".

New: `tests/usage-unknown-guard.spec.ts` (11) and
`tests/abap-internal-insert-guard.spec.ts` (10). The usage tests run the
real parser over real CSV text, because the defect lay in the seam between two
modules that each looked right on their own.

345 tests green.

## [v2.5.4] — 2026-08-28

### Five tests that checked nothing

Release 1 of five from the implementation plan
(`docs/reviews/2026-08-28-UMSETZUNGSPLAN.md`). First, because what
all following test runs are worth depends on it.

Five specs wrapped their entire assertion in a condition on the existence
of the element they were supposed to check — `if (await locator.count() > 0)`.
If the element disappears, the test passes silently. That is worse than a
missing test, because it is counted as a safeguard.

**Three of them looked for things that do not exist at all:**

- `"Free Community Tool"` does not occur anywhere in the code. The page says
  "Free Community Edition".
- The title `"Search S/4HANA Glossary"` does not exist. The real one is
  "Open Clean Core Glossary Guide".
- The chatbot trigger lives in the signed-in shell layout, while the tests loaded the
  public start page. It was never to be found there.

All three passed for months without checking anything.

**What the tightening brought to light:** `GlossarySidebar` is imported in
`app/(app)/layout.tsx` and **never rendered**. Only the chatbot hangs
in the shell. Exactly the shape in which `UserOnboarding` was found yesterday — and
the test that should have shown it was the silently passing one. The
test now checks what is there; the dead inclusion stands as a finding in the plan instead of
being covered up by an assertion on a non-existent element.

The glossary test is called "toggle behavior" and now also toggles: open,
check, close, check.

New: `tests/no-vacuous-tests.spec.ts`. A deliberately coarse, repo-wide check —
no spec may make an assertion depend on the asserted
element existing.

324 tests green.

## [v2.5.3] — 2026-08-28

### Delivery figures in the weekly report

The webhook from v2.5.1 writes delivery events to Firestore and puts a
badge on the user row. What was missing was the summary: how much mail
went out, how much of it arrived, and if not — for whom and why.

The Friday report now has a section **Mailzustellung** (mail delivery): sent,
delivered (of which opened), delayed, bounced, reported as spam. Below it,
only when there is something to show, a red block **Nicht angekommen** (not arrived) with
recipient, type of mail, time and the reason in the provider's wording.

Three decisions in it:

- **`email.sent` gets its own line "Ohne Rückmeldung"** (no response), not 0 %
  delivered. Before the webhook every record stayed at `sent` forever; if
  this number goes up again while mail goes out, the report says explicitly
  that the webhook is not live — and not that delivery is broken.
- **Zero values produce no line.** A week without bounces shows no
  bounce entry; the section is meant to be read, not skimmed.
- **Test accounts are excluded**, by the same rule as everywhere else in the
  report. CI sends far more mail than real users.

### The other half of the race

Since v2.5.1 `recordEmailSent` has protected a verdict that had already arrived from
being overwritten by `email.sent`. The mirroring onto the user row was
not covered by that: `recordEmailEvent` reads `uid` and `kind` from the document, and
an event that arrives before the send record finds neither — the bounce
stood correctly in `email_events`, the red badge never appeared. Of all things
with the fastest bounce. `recordEmailSent` now mirrors after the fact when it finds a
document whose status is no longer `sent`.

### "Motivation / Use Case" is back in the sign-up form

The Google path never stopped asking. Since a rework, the e-mail/password path
had sent a hard-coded `motivation: ''` — backend, Firestore document
and the admin notification could handle the field all along, only nobody asked for
it any more. The mail printed a heading with nothing underneath.

Optional, 2000 characters, no `required`. Two sentences about the use case are the
difference between a line in a list and knowing who has
come — but making a hurdle of it would be the opposite of what
the approval was abolished for in v2.4.2.

### Operations

The Resend webhook is live. The GitHub secret alone is not enough:
it is injected as an environment variable at deploy, and until then the
route answered everyone with 503 — which could also be seen in the logs of a live sign-up at 06:03,
four times in eight seconds.

`CLAUDE.md` now carries the local emulator trap: without `--project=cleancore-491216`
the CLI falls back to `demo-no-project`, and the Admin SDK rejects every token with
`incorrect "aud" claim`. The symptom is four failing auth-dependent
specs in an otherwise green suite — it reads like a regression and is not one.

323 tests green.

## [v2.5.2] — 2026-08-27

### A page that argues from verifiability is measured by it

An external finding from 27.08. (`docs/reviews/2026-08-27-EXTERNAL-AUDIT-V2.md`)
found four contradictions on the start page: two object counts, two labels
for the same cell, two names for the same row, two dates. Three of them
had a common cause — **the comparison matrix stood twice, verbatim, in
the same file**, once for the stacked cards below `md`, once for the
desktop rows, and the copies had drifted apart.

Aligning four values would have left the mechanism standing that produced them.
The matrix is therefore now **one** definition, rendered twice. The object count
is interpolated from the same `catalogStats` that already shows the live number two centimetres
above — it stood as `23,000+` in the text while the trust bar
computed 32,103. And both renderers derive their presentation from `level` instead
of from the badge text; exactly that comparison had let "Not Supported" and "Not
Available" drift apart without either view looking wrong.

The same number was also typed in on `/how-it-works` and `/abap-custom-code-analysis`.
Both read it now.

### Privacy policy and Impressum were linked behind the login

The notice banner in the app shell pointed to `/settings#privacy` and
`/settings#legal`. The finding found that on `/knowledge`; in fact it weighs
more heavily, because this layout also wraps `/how-to` and `/first-run` — that is,
every public cluster page, all in the sitemap, all reachable without sign-in.
Datenschutzerklärung and Impressum must be available directly and without registration
(§ 5 DDG, Art. 12/13 GDPR). They now point to `/datenschutz`
and `/impressum`, as the footer of the same page always did.

For the same reason the logo leads to `/` for readers who are not signed in. A hard
link to `/dashboard` was a dead end for anyone who landed on
`/knowledge` via a search query — and a signal that distorted the internal link graph.

### Smaller fixes

- `{APP_VERSION} · July 2026` in the Showroom and in the example pack: one half
  updated with every release, the other did not. Both now come from
  `lib/version.ts`.
- The object list on the benefit card now says whose naming it shows.
  Without that sentence, `VBAK → I_SALESDOCUMENT` reads like an error when the
  run hands a developer `API_SALES_ORDER_SRV`. Both are
  defensible, but only one is SAP's — and SAP's is the claim that stands
  next to it.

New: `tests/landing-consistency-guard.spec.ts`, nine checks. They safeguard the
mechanism, not the values: that the matrix has one definition, that no
number stands in the text, that no date stands frozen next to a living version,
that the legal pages are linked publicly.

316 tests green.

## [v2.5.1] — 2026-08-27

### Mail delivery is now observable

A 200 from `POST https://api.resend.com/emails` means "put into the
queue" and nothing else. The platform logged that as success and
never learned anything again afterwards — a welcome mail in the quarantine of a
corporate filter and one in the inbox looked identical in the log.

That weighs more than it sounds: the entire registration flow hangs on this one
message. It carries the First-Start Guide and the security answers
someone needs before pasting ABAP into the tool. Thirty accounts from the
community activation were created without anyone being able to say whether the
mail arrived. The low usage of the platform is explained at least as well by unseen
mails as by anything about the product.

**New: `POST /api/webhooks/resend`.** Unauthenticated out of necessity — Resend
cannot carry a Firebase token —, the signature *is* the authentication:
Svix HMAC over `${svix-id}.${svix-timestamp}.${Rohtext}` with a five-minute
replay window, implemented in `lib/email-events.ts` itself instead of pulled in as a dependency.
Without `RESEND_WEBHOOK_SECRET` the route answers 503 and writes nothing.
For payloads it does not understand it answers 2xx — a webhook that returns an
error is retried.

**It becomes visible where people look anyway.** `email_events` is
server-only, because the documents carry recipient addresses; the admin console cannot
read them. The welcome mail's send record therefore keeps the `uid`, and
a delivery event mirrors its status onto `registration_requests/{uid}`. An
account that was created and never used now looks different from one whose
First-Start Guide lay in a quarantine. `email.sent` deliberately gets no
badge — that is the state the platform always knew, and exactly
the one that was worth nothing.

### Three things on the sending side

- The Resend message ID is recorded at sending. Without it, an
  event arriving later cannot be matched to a send.
- Every mail now carries a text part, generated from the same markup so that it
  cannot drift. Both registration mails were pure HTML — a spam signal known for
  years.
- Every mail carries `reply_to: info@clean-core.io`. `team@` and `system@` are
  sender identities, not mailboxes at the provider — a reply to them
  bounced, while the welcome mail asked people to reply. The
  authentication was never affected by this (SPF and DKIM apply to the domain),
  the reply path was simply broken.

### Still to do, and only possible by hand

Create the webhook endpoint in the Resend dashboard and store its signing secret as the
GitHub secret `RESEND_WEBHOOK_SECRET`. The pipeline already passes it
through. See `docs/BACKLOG.md`.

307 tests green.

## [v2.5.0] — 2026-08-27

Two more full-codebase reviews, run through OpenRouter against the same bundles
as the Grok pass the day before: GLM 5.3 and GPT-5.6-sol. Between them roughly a
hundred findings, of which thirty-odd were reproduced against the code and five
refuted. The three reviews overlap less than you would expect — about a third —
and the two worst defects in the product were each found by exactly one model.

The triage lives in `docs/reviews/2026-08-27-GLM-TRIAGE.md`; the raw output of
all passes sits beside it, unedited.

### Fixed — a stolen ID token was enough to replace someone's second factor

`mfa/setup/start` and `mfa/setup/verify` checked only that the caller held a
valid bearer token. For a first enrolment that is unavoidable — the factor cannot
be required before it exists. For an account that already had MFA it meant the
factor could be swapped for nothing: call start, take the fresh secret, compute
its current code, call verify, and both the stored secret and the `mfa_session`
cookie belong to the caller.

`tests/mfa-coverage-guard.spec.ts` listed both routes as MUST_NOT_GATE with the
right reasoning attached to the wrong scope, so a test held the hole open. The
rule is the enrolled state, not the route: no gate without a factor, full
step-up with one.

Found only by GPT-5.6-sol.

### Fixed — the audit pack signed runs it never verified

`audit-pack/create` confirmed `runHash` was a non-empty string and then signed a
manifest attesting to it. Nothing recomputed the hash; nothing checked the run's
HMAC. And it read two client-writable fields from the project in preference to
the run:

    worklist: projectData.worklist || runData.worklist,
    extensibilityRoute: projectData.extensibilityRoute || runData.extensibilityRoute,

Both are in the update allowlist in `firestore.rules`. So the owner could delete
an inconvenient finding, mark one fully mapped, or change the recommended route,
and the pack would sign the edited version and present it as bound to the
immutable run. For a product whose argument is a verifiable evidence chain, this
was the worst reachable defect in it.

Evidence now comes from `runData` only, and `verifyRunIntegrity` runs before
anything is signed. `lib/run-signature.ts` is new and holds the canonicaliser,
the hash and the HMAC in one place: the verifier has to rebuild the payload the
way the producer built it, and two implementations of "canonical" drift. A
verification that drifts is a verification that passes.

Also found only by GPT-5.6-sol.

### Removed — three things that reported work they had not done

**The "Differential Sandbox Tester" in stage 3.** A button that waited 1200ms on
a setTimeout and rendered "ResultSet Equivalence Verified" over "S/4HANA: 243
rows fetched / 243 items compared" — 243 a literal in the markup. It executed
nothing and contacted nothing, and the same callback added the complex-sql-join
finding to `signedOffIds`, which feeds the compliance figure on that page. A
timer raised a score and signed off the one finding class that most needs real
verification.

The capability it mimed already existed and was reachable from no UI at all:
`/api/test-s4-odata-read` reads records from the tenant the user connected.
Stage 5 had every step leading to it, so the read is the last step of that flow
now — one button per entity type, feeding the console already on the page. It
reports the count it actually got back, and says in the console that it is a read
and not a comparison.

**Savings figures in the board deck.** `weeksSaved = complexity * 0.4` and
`techDebtSaved = complexity * 850`, rendered as "N Weeks" and "€X/yr" in front of
a steering committee — from a complexity that itself defaulted to 50 when nothing
had been measured. Deleted rather than rewritten: there is no honest version of a
savings figure this product can compute. A test asserted one of those labels was
present, which is how the multipliers survived.

**Invented figures in the Confluence export.** An asset score of 82/55/35 chosen
by string comparison, a maintenance cost of `(100 - score) * 180 + 1200` rendered
as €/yr, value drivers picked by searching the context for the word "partner",
and a flat "~40%" ROI claim. The prompt three hundred lines above asks the model
for a range, hedged language and a calibration disclaimer; the fallback threw
that discipline away.

And `?? 100` on the board deck's score and coverage: a project that was never
scored presented 100/100 and 100 % coverage. That is Grok's V4 in a second file
the earlier fix never reached.

### Fixed — provenance, in three places

`buildMerged()` resolves SAP's published release data and a hand-curated layer
and knows which is which. `evidence-model.ts` discarded the distinction, stamped
every replacement `'Catalog Match'` and hung SAP's catalog version beside it, and
two UI sites relabelled `'Verified'` as `'Catalog Match'` on screen. Measured
against the shipped release data, all 21 findings in the reference run's settled
bucket resolve through the curated layer and none through SAP's — while the
landing page said "a released SAP successor from SAP's own data" next to six
pairs of names.

The card reads the repository layer directly now, so `VBAK → I_SALESDOCUMENT` is
SAP's own naming and the sentence beside it is true. `replacementProvenance()`
maps 'sap-official' to 'Catalog Match' with the catalog version and 'curated' to
'Verified' without it. `bucketOf` accepts both, so the published numbers do not
move.

`verifyAuditPack` returned `success: true` for any internally consistent ZIP,
including one anyone can assemble with `signed: false`. It means authentic now;
local consistency keeps its own field.

And consent recorded whatever the consenting party said it recorded —
`privacyVersion` and `contentSha256` came from the request body straight into the
append-only row. Both are server-derived now. That one was introduced in v2.4.2
while fixing V14: recording consent server-side was the right half, taking the
caller's word for what it covered was a smaller version of the same defect.

### Changed — the landing benefit card, and the section competing with it

A thousand pixels below the card stood "Verifiable Integrity — No AI Black-Box
Promises": the same argument, the same three categories, the same three colours,
in 5xl caps on dark. The card had the computed evidence and whispered; the
section had the typography and not one number in it. Two models were asked what
was visually wrong with the card and neither could see this — they were shown the
card, not the page.

The section is merged in. Its three descriptions are the sentence printed under
each computed number — they already existed in `lib/reference-analysis.ts`,
written for exactly this and rendered nowhere — and its dark treatment moved to
the half of the card that holds the proof. There is exactly one dark region on
the card now and it is the evidence: big tabular numbers, the split bar, the
object roll-call in monospace. The prose stays light, so a reader can tell a
measurement from a sentence somebody wrote.

Before that, the card had already been rebuilt around a sentence rather than a
layout: the old two-column premise was 2231px tall at 360px and its halves
stacked below 1024px, so the comparison it was built on never happened, and the
closing line still said "the question on the right" to a phone that has no right.

Page height 13,752px to 13,227px.

### Changed — registration, and both of its mails

Everything from v2.4.2 reaches production with this release, because main was
still on the previous build. Signing up is no longer an application: accounts
activate through `POST /api/account/register`, the two registration mails became
one, and the administrator gets a notification carrying no privileged action.

Both mails were rebuilt as fluid tables. They depended on a media query in the
document `<style>`, which mail clients are free to strip — reported from a real
phone as content being cut off. The welcome mail is half its former length, and
the recipient confirmed both on a device.

### Tests

292, all passing. New: `run-integrity-guard`, `fabricated-verification-guard`,
`benefit-card-guard`, `registration-email-guard`, `registration-flow-guard`.

Six existing tests were rewritten rather than deleted, because each was pinning a
defect in place: two asserted `'Catalog Match'` for a curated mapping, one
asserted the board deck's "Estimated Effort Saved" label existed, one asserted an
unsigned pack verifies successfully, one listed the MFA setup routes as ungated,
and one seeded a run with `runHash: 'testrunhash'`.

### Known, not fixed

- 24 GLM findings and most of GPT's remain unverified. Both triage files list
  them by name rather than implying coverage.
- **V9** still waits on a decision: the published fallback signing key cannot go
  until CI has its own `AUDIT_SIGNING_KEY`, because the suite signs with the
  fallback and asserts the result is valid. GPT adds that the guard is
  `NODE_ENV === 'production' && !emulator`, so a preview deployment signs with
  the committed constant.
- The landing page scrolls sideways on narrow screens under Linux font metrics.
  One cause, one line: `whitespace-nowrap` on the "S/4HANA Sandbox Connection"
  label in `app/page.tsx`.
- V15, V16 and V18 from the Grok triage.
- `eslint.config.mjs` imports the TypeScript and React-hooks plugins and enables
  neither, so `npm run lint` checks neither. That is how two Rules of Hooks
  violations reached production through a green gate. Left for its own change,
  because turning the rules on will surface a backlog.

## [v2.4.2] — 2026-08-27

Signing up stopped being an application. An account is now active the moment it
is created, the two registration mails became one, and the consent behind it is
recorded by the server instead of asserted by the browser — which is finding V14
from the same review, fixed in the flow it lives in.

### Changed — registration no longer waits for anybody

Creating an account produced a "we are reviewing your application" mail, a
waiting-room screen, and two HMAC-signed one-click links in an administrator's
mailbox. If one of those was ever clicked, a second, near-identical "approved"
mail followed. Until then the account could do nothing.

The browser still writes the profile as `pending` — the Firestore create rule
pins that value and rejects any other — and `POST /api/account/register` is now
the only thing that moves it to `approved`. Automatic is not client-decided: the
decision stays on the server, so a Firestore write cannot mint an active account.

- `activateAccount()` runs once per account, in a transaction, and refuses
  anything that is not `pending` or that already carries `activatedAt`.
- `adminRevokeUser` writes `status: 'suspended'` instead of pushing the account
  back to `pending`. As `pending`, a revoked account was indistinguishable from
  a fresh signup and would have reinstated itself on the next registration call.
- The admin console's tabs are `all / active / suspended`; the approve button is
  a **Reinstate** button, because there is nothing left to approve.

Removed with the gate: `/api/request-pilot`, `/api/send-pending-email`,
`/api/admin/approve-user`, `/admin/approve` and `approveUserWithToken`. A
privileged action that travels by email is not worth keeping for a decision
nobody makes any more. Live-tenant (BYOT) access is a separate approval that a
human still makes, and it keeps its HMAC token flow unchanged.

### Changed — one welcome mail that does the whole job

`lib/welcome-email.ts` replaces both registration mails. It leads with the
workspace link, then carries the five-step first run condensed from `/first-run`,
what "free" actually means (only the stage-2 analysis is metered), and a security
block written to be forwarded to whoever has to sign the platform off: EU
processing in europe-west1, code excluded from model training, keys never in the
browser, BYOK encrypted with AES-256-GCM, HMAC-signed runs, TOTP 2FA, and
self-service erasure under Art. 17.

`lib/admin-signup-email.ts` is the administrator's copy: every detail of the
signup, including whether a consent record exists, and no action in it at all —
the only link goes to the admin console, behind a login and a step-up check.

### Fixed — V14: consent was a claim, not a record

`termsVersionAccepted` and `termsAcceptedAt` sat in `userClientCreateKeys()`, so
a browser recorded its own Terms acceptance, timestamped by its own clock, with
no `consent_events` row behind it. Both fields are out of the allowlist.
`lib/consent.ts` is the single writer — append-only event plus the profile mirror,
both through the Admin SDK — and is shared by `POST /api/consent` and the
registration route.

While fixing it: `components/UserOnboarding.tsx` was **not mounted anywhere**. The
Google sign-in path deliberately created a profile without consent fields on the
grounds that "onboarding collects the agreement properly" — but the component
that would have collected it never rendered, so those accounts had no consent
record and no way to give one. The modal is now mounted in the app shell and the
silent auto-provisioning branch is gone; a first Google sign-in is asked for a
name and both agreements before an account exists. That path also now fails
closed on a profile read error, like the email and redirect paths already did.

### Changed — the landing benefit card says what people search for

`upgrade`, `audit` and "free SAP custom code assessment" are in the card because
each is true and checkable: clean core exists for upgrade stability, the pack
really is signed, and it really is free. The three benefit questions that already
place on this page are now marked up as question-and-answer pairs in the existing
`FAQPage` node, in both languages, with every answer restating visible copy.

The figures this market ranks for — "20–30% faster upgrades", "reduce TCO by 62%"
— stay out. One proposed edit was dropped on contact with the data: the reference
file's hand-work bucket renders as `dynpro, native-sql`, with no `modification` in
it, so calling those findings "the upgrade blockers" would have contradicted the
numbers printed beside them. The SPAU sentence now renders only when a
modification is actually present.

### Tests

`tests/registration-flow-guard.spec.ts` is new. `security-compliance.spec.ts`
gains emulator-backed proof that registration activates and records consent, that
a second call is a no-op, that a suspended account cannot reinstate itself, and
that a client create carrying the consent fields is refused by the rules.

One of those tests exists because of a hole found while writing them: an account
revoked *before* this release is `pending` with a zeroed quota and no
`activatedAt` to recognise it by, so the new endpoint would have reinstated it.
The zeroed quota is the discriminator — a client-created profile always carries a
limit of 5, because the Firestore create rule hardcodes it.

### Fixed — consent was recorded but not required

A GLM 5.3 review of the whole codebase, run against this release, found a defect
the release had introduced: `POST /api/account/register` recorded consent where it
was given but activated the account either way. A client posting
`acceptedTerms: false` came out `approved` with full API access and no
`consent_events` row — which makes the V14 mechanism above optional in practice.
`assertAccountActive` would not have caught it either; it grandfathers a *missing*
acceptance so pre-consent accounts are not locked out, and only blocks a
previously accepted version that has gone stale.

The route now refuses activation without a consent record. The full review, and
the one finding of its ~50 that was checked and refuted, are in
`docs/reviews/2026-08-27-GLM-INDEX.md`.

244 tests, 0 failed. Note for local runs: the suite is flaky at Playwright's
default worker count against `npm run dev` (ECONNRESET, `auth/email-already-in-use`
races between workers seeding the same emulator). Run it `--workers=1`, which is
what CI does.

### Known, not fixed in this release

- The landing benefit card's left column is still the hand-written credit-check
  story. The copy edits closed the keyword gap; they did not close the gap the
  review actually named — that the card asserts the differentiator and proves the
  commodity. Proposals 2 and 3 in `docs/reviews/2026-08-26-BENEFIT-NEXT-STEPS.md`
  are the work for that.
- V9, V15, V16 and V18 from the Grok triage remain open. V9 is a decision, not
  work: removing the published fallback signing key breaks the test that signs
  with it, so CI needs its own `AUDIT_SIGNING_KEY` first.

## [v2.4.1] — 2026-08-26

Everything an external code review found, worked through. A Grok 4.6 pass over
the whole codebase produced roughly twenty findings; each was reproduced against
the code before being acted on, and two were refuted rather than fixed. Five
engine defects shipped in v2.4.0; this release covers the rest, plus a rebuilt
benefit section on the landing page.

The full triage, and the raw review output unedited, are in `docs/reviews/`.

### Fixed — numbers nobody measured

The delivery handover screen read `project?.testCases?.length || 10` and
`coverageEstimate?.percentage || 92`. With those fields missing — and because
`length === 0` is falsy, also when a run generated nothing at all — it stated
**10 automated tests and 92% estimated coverage**, under a green tick, on the one
screen a customer photographs for a steering pack. Two more sites did the same
for confidence: 95% routing confidence in Analyze, and 75% recommendation
confidence in Design, the latter directly above the architect's signature.

All four now say what is true: "No test suite generated", "Coverage not
estimated", "Confidence not computed". `ArchitectSignOff.confidenceScore` is
optional, so a caller cannot silently default it, and the tick in front of each
line follows the fact rather than the layout. Product defaults are untouched —
the free tier's 5 transformations is configuration, not a measurement.

### Fixed — security

- **A rate-limited verification reported a valid pack as forged.** `QuotaError`
  carries `.status`; `/api/export/verify` and `/api/audit-pack/create` tested
  `.statusCode`, so the 429 branch was unreachable and the outer catch answered
  HTTP 200 `{ valid: false }`. The 31st verification in a minute told an auditor
  the signature was bad. Both now test the property the class sets, and the
  failure path returns 500 with no `valid` field: failing to check a signature is
  a different statement from checking it and finding it bad.
- **The trust chain did not require MFA.** Firebase Auth issues a valid ID token
  before any custom second factor runs — the TOTP prompt is a React state change,
  not an authentication step. `assertMfaSatisfied` guarded the S/4, Gemini and
  secrets routes but not the two that MINT signed runs and signed audit packs,
  nor project deletion, which destroys the runs underneath. Those three are now
  gated. An audit of every mutating route found the rest already covered:
  `account/delete` and `mfa/disable` use `assertMfaStepUp`, and the four admin
  routes use `assertAdminStepUp`, which also requires recent auth and an enrolled
  factor.
- **Two client sign-in paths let a session survive.** The email path read the
  profile inside the same `try` as the credential check, so a Firestore error
  surfaced as "Invalid email or password" while the session stayed live and the
  MFA branch never ran — the user was signed in by an error telling them they
  were not. The redirect path went straight to the dashboard without consulting
  the profile at all, skipping the second factor on that path only. Both now fail
  closed.
- **Stored S/4 credentials could be sent to a caller-supplied URL.** Four routes
  merged the stored connection field by field, so a request could ask for the
  vault and supply its own `url` — and the decrypted password went there.
  `resolveS4Connection()` now owns the invariant for all four: stored means the
  whole connection identity comes from storage, or nothing does.
- **Any non-boolean granted admin.** `isAdmin !== false` gave the claim to the
  string `"false"` and to `"0"`.
- **Shell injection in the weekly usage report.** `${{ inputs.recipient }}` was
  interpolated into a `run:` block in a job holding `id-token: write`, GCP
  workload identity federation and the Resend key. The input now reaches the
  shell only as an environment variable.
- **Consent was recorded where it was never given.** Google auto-provisioning
  wrote `termsVersionAccepted`, so the record existed and the person was never
  asked. Those fields are gone from that branch; the sign-up form's Google button
  is gated on the same checkboxes as its submit button. The email registration
  path also recorded `identityProvider: 'google'`.

### Fixed — four more, from the same review

- **An OData service path was constrained in one route and not its sibling.** The
  SSRF allowlist decides which *host* may be reached; nothing decided which
  *path*, so `/api/fetch-s4-metadata` concatenated the raw body value onto an
  allowlisted host and could read anything those credentials can — the vault's,
  under `useStoredCredentials`. `isSafeODataServicePath()` now lives in
  `lib/url-validation.ts` and both routes use it.
- **The audit pack export timestamp never landed.** Firestore's `set` does not
  interpret dotted field names — only `update` does — so
  `set({ 'auditMetadata.auditPackExportedAt': x }, { merge: true })` created a
  literal top-level field with a dot in its name and left the intended one unset.
  No exception, no warning. Written nested now; a scan confirmed it was the only
  instance.
- **The compliance HUD claimed 100 %.** Two substitutions:
  `project?.cleanCoreScore || 70` invented a baseline for an unscored project,
  and `signOffFindings.length > 0 ? … : 100` declared full compliance whenever no
  finding happened to require sign-off — which happens on a parse miss, on empty
  source, and whenever all findings are informational. It overrode a real stored
  score of 40 with a green ring. The project's own score now stands, and an
  unscored project shows "Not scored yet" rather than a number.
- **The Jira flow reported success it had not achieved.** The callback sent
  `JIRA_AUTH_SUCCESS` while token persistence is still a TODO, and the modal's
  sync ran a timer and jumped to a success screen. Nothing renders that modal
  today, but a fake success in the tree is a trap for whoever wires it up.

### Known, not fixed in this release

- Sign-offs in the transformation view are component state only, so a refresh
  discards them and the score moves back. Persisting them is a product change,
  not a fix.
- The published fallback signing key (`dev_audit_signing_key_fallback_clean_core`)
  remains in three routes, and `tests/audit-compliance-v181.spec.ts` signs with
  it and asserts the result is valid — so setting a real `AUDIT_SIGNING_KEY` in
  CI would break the suite. Production is protected by the deploy guard, which
  fails the deploy when the secret is missing. Closing this needs a decision
  about giving CI its own key.
- Four medium findings remain open and are listed in
  `docs/reviews/2026-08-26-TRIAGE.md`.

### Fixed — two Rules of Hooks violations

`UserOnboarding` returned on `!auth` before its `useEffect`: the server render
stopped early (auth is null there) while the browser render ran it, and React
throws on the hook-count mismatch during hydration. `RoutingRationale` returned
on a missing route before its `useMemo`, which fires whenever a project loads
asynchronously and the same instance renders again with a route. Both guards
moved below the hooks.

### Changed — the landing page benefit section

Rebuilt around the two questions every legacy decision waits on, and moved below
the slideshow. A competitor scan drove the shape: smartShift inventories code and
reports retain/retire/redesign; CoreAssess.AI produces a backlog and sells on
"up to 70% faster"; SAP Signavio is the only one facing the business and it mines
transaction data, so it can show a process is slow but not what a Z-program does
inside it. Everyone ships a backlog, and a backlog never says why the program
exists.

So "What does this thing actually do?" leads and takes three fifths of the
width, with the artifacts drawn rather than listed — a plain-language answer, a
BPMN flow, a RACI in business roles. "How much work is this?" sits beside it with
the 21/17/4 split. Still no time or percentage claim: against "70% faster" the
answer is a reproducible figure, not a larger one.

### Refuted — checked, not defects

- *"Unhandled release states are counted as residual C."* Both generated
  artifacts contain only `released`, `notToBeReleased`, `deprecated`,
  `classicAPI` and `noAPI`. Enumerated.
- *"`set({chargedInputs}, {merge:true})` replaces the map and breaks quota
  idempotency."* Firestore merges map fields recursively. Proven on the emulator:
  after writing a second fingerprint the first is still `true` and the counter
  reads 2.

### Added — guards for each class of defect

`no-fabricated-figures`, `credential-and-consent-guard` and `mfa-coverage-guard`
(37 tests). Mostly source-level, because each defect is a shape rather than a
behaviour: `|| <number>` on a measured value, a `${{ }}` expression inside
`run:`, a hook after an early return, a field-by-field merge of stored
credentials. The MFA spec lists both which routes must require the factor and
which must not — enrolment cannot depend on the factor being enrolled — so adding
a route forces a decision instead of defaulting to unguarded.

Also `reference-analysis.spec.ts`, which guards the published run's properties
rather than freezing its numbers: the buckets partition the findings exactly,
nothing counts as settled without a real catalog lookup, and the handed-back
bucket is never silently emptied. An empty red band would read as "we transform
everything".

223 passed, 0 failed.

## [v2.4.0] — 2026-08-26

Clean core levels stop being an estimate. SAP publishes a second classification
file that this repo was not syncing; with it, levels A, B and D become lookups
against SAP's own data instead of inferences from a risk heuristic. Alongside
that, the search-visibility fixes that three months of Search Console data
showed were losing traffic the site had already earned.

### Added
- **`objectClassifications_SAP.json` is now synced** (formatVersion 2, 8,587
  entries after normalisation). It carries the two states that separate level B
  from level D: `classicAPI` (8,116 — documented, upgrade-stable classic APIs)
  and `noAPI` (471 — not intended for customer use). It is near-disjoint from
  `objectReleaseInfoLatest.json` (196 keys overlap), so catalog coverage grows
  from 23,696 to **32,103** classified objects.
- **`gradeFromSapStates()` and `gradeSapObject()`** derive the clean core level
  from SAP data: `released` → A, `classicAPI` → B, `noAPI` / `notToBeReleased`
  → D, `deprecated` → C with a successor and D without. An SAP object listed in
  neither file is graded C, which is what the clean core level concept defines
  level C to be. Every result carries a `provenance` field (`catalog`,
  `catalog-residual`, `heuristic`).
- **`/api/abcd-classify`** — auth-gated, read-only batch lookup, capped at 500
  objects per call. It exists because the analyze panel is a client component
  and the catalog artifacts are ~4 MB: names go out, grades come back, and the
  analyze bundle stays at 161 kB.
- **A–D census on `/sap-clean-core-object-classification`** — the distribution
  across everything SAP publishes (A 72.1% · B 24.7% · C 0.2% · D 3.0% over
  32,103 objects), with both source files named by sha256 and fetch date so the
  figures can be reproduced. Labelled as a census of SAP's data, not a
  benchmark of any customer's code.
- **Enhancement and modification detection** — two new evidence kinds. Statement
  level: `ENHANCEMENT`, `ENHANCEMENT-POINT`, `ENHANCEMENT-SECTION` (level D
  technologies), `GET`/`CALL BADI` and `CL_EXITHANDLER=>GET_INSTANCE` (level B,
  reported at low severity so an SAP-provided extension point is not penalised
  like a modification). Modification markers (`*{ INSERT|REPLACE|DELETE`) are
  full-line comments that `tokenize()` drops by design, so they are matched
  against the raw source in a separate pass — without it, the most severe clean
  core violation was invisible to the engine. Both feed the Clean Core Score.
- **`/llms.txt`** — previously a 404. States what the site holds, the figures
  worth citing with their provenance, the entry points and the limits. Figures
  are read from the generated artifact, not hardcoded.
- Registry entries for the 2025 PCE releases and the BTP release file. A grade
  is release-dependent: an object released in 2025 is still unreleased against
  a 2023 target.

### Changed
- **The A–D grade is now presented in two tiers instead of one blanket
  disclaimer.** Looked-up grades are marked "SAP data" with the state that
  produced them; only customer Z/Y objects, which SAP cannot have classified,
  fall back to the heuristic and are marked "est.". The analyze panel states
  the split ("N of M grades come from SAP's published object data"). The grade
  remains outside the signed audit pack, and every surface still says so.
- **Catalog object pages show the clean core level** under the object name
  (VBAK → D, `notToBeReleased`; MAKT → C, listed in neither file).
- **`/knowledge` FAQ answers are in the server HTML.** They were rendered as
  `{isActive && (...)}` with `activeFaq` starting at `null`, so the page shipped
  five headings and no substance — 5,401 characters of visible text in a 63,719
  byte page, with the answers reachable only inside the JSON-LD block that text
  extractors strip. The answer now stays in the DOM and collapses visually; the
  header became a real button with `aria-expanded`/`aria-controls`. Visible
  text: 5,401 → 8,633 characters.
- **`dateModified` in the homepage JSON-LD tracks the release constant.** It was
  frozen at 2026-06-26. The new `APP_RELEASE_DATE_ISO` is an explicit literal:
  deriving it from `APP_RELEASE_DATE` via `toISOString()` shifts the date one
  day back in every positive UTC offset, CET included.
- **`/sap-cloudification` leads with the lookup.** It held position 8.4 on
  "cloudification repository (viewer)" queries at 0.11% CTR because its snippet
  read as an article. Title, description and an above-the-fold entry point now
  point at `/catalog`, which already carried the correct title but ranked lower.
- **`/whitepaper` retitled** to lead with the searched term rather than the
  product name (position 12, 0% CTR over three months).
- **SAP BAIP is documented alongside SAP BTP, not instead of it.** SAP announced
  the Business AI Platform at Sapphire 2026, but shipped "SAP BTP ABAP
  Environment — Release 2608" on 15 August 2026 under the old name. BTP stays
  as the name of the concrete services; BAIP is noted as the portfolio around
  them in the glossary, the chatbot knowledge base and on `/knowledge`.

### Fixed
- **The ATC severity mapping is no longer asserted as SAP doctrine.** `ABCD_META`
  published A/B/C/D = no message/P3/P2/P1 as fact, and no SAP source for that
  mapping could be cited. The field is now `atcReading` and is shown as our
  reading; the four places in public copy claiming the grades "map to ATC
  priorities" no longer say so.
- **FUGR rows in the classification file are indexed by function module.** SAP
  puts the function GROUP in `tadirObjName` and the MODULE in `objectKey`, and
  custom code calls the module — 5,246 entries would otherwise have been filed
  under a name nothing looks up.
- `released` takes precedence over `classicAPI` for the 196 objects listed in
  both files. Reversed, it would have silently downgraded released objects from
  A to B. Covered by test.
- The hero on the classification page said SAP grades "technical objects"; SAP
  grades extensions.

### Fixed — false positives found by an external code review

A Grok 4.6 review over the full codebase surfaced four defects in the evidence
engine, all reproduced before fixing. Three of them predate this release; they
are fixed here because they put wrong findings in front of architects.

- **Internal table operations were reported as database writes.** ABAP spells
  internal-table and database access with the same keywords, and the detectors
  matched the first token after INSERT/MODIFY/DELETE. `INSERT ls_wa INTO TABLE
  lt_vbap.` produced a Critical "direct write to SAP standard table LS_WA", and
  `INSERT LINES OF …` produced one against an object called LINES. Since every
  real ABAP program uses internal tables constantly, this inflated the Critical
  count, depressed the Clean Core Score and could flip the routing decision to
  side-by-side. The engine now collects the data objects declared in the source
  and excludes them, guards on the clauses that only exist in the internal-table
  form, and treats `DELETE itab WHERE` (no FROM) as internal. Where syntax alone
  cannot decide — `MODIFY lt_x FROM ls_y` and `MODIFY dbtab FROM ls_y` are
  identical — a conventional ABAP prefix decides, but only for names absent from
  both SAP artifacts: 103 real SAP objects (CS_BOM_EXPL_MAT_V2, RS_*, CT_*) share
  those prefixes and must stay detectable.
- **The correct ABAP Cloud pattern was reported as a violation.** `SELECT * FROM
  i_salesorder` was a High "illegal standard-table read" on public cloud, with
  the invented successor `I_I_SALESORDER`. I_SALESORDER is `released` in the
  artifact the engine already loads. Released objects are now the target state,
  not a finding.
- **Successors are no longer guessed.** An unmapped object produced
  `sapReplacement: I_${name}` at confidence "Candidate" — an object that does not
  exist, shown beside a catalog version. Only real catalog matches are emitted.
- **The release state now decides before the classification state.** 180 objects
  appear in both SAP files; 158 are released, and the other 22 are `classicAPI`
  together with `notToBeReleased` or `deprecated`. 21 of those 22 carry an
  explicit successor (CL_HTTP_CLIENT → IF_WEB_HTTP_CLIENT, CL_BCS →
  CL_BCS_MAIL_MESSAGE). Level B means "usable where no level A path exists", and
  here SAP names the path, so B was wrong. The published census moves
  accordingly: B 7,958 → 7,936, D 938 → 959, C 68 → 69.
- **Reserved-namespace objects are no longer claimed as SAP-internal.**
  `/ACME/TABLE1` was graded residual C, and a write to `/ACME/ZTAB` was a
  Critical standard-table violation. A `/NS/` name can belong to SAP, a partner
  or the customer; when it appears in neither artifact the grade falls through to
  the heuristic and is labelled estimated. Namespaced objects SAP does list
  (/AIF/CL_TRANSFORM_DATA) keep their catalog grade.

### Added — a guard against the class of bug above

`tests/false-positive-guard.spec.ts` (16 tests). The three existing engine specs
carry 116 assertions between them and not one asserts absence — no
`toHaveLength(0)`, no `.not.`, no `toBe(0)`. Every test states that a pattern
*produces* a finding, so a detector that fires on everything passes all 116. That
is how these defects survived. The new spec asserts what must NOT be reported,
with a "must still fire" block so suppression cannot regress the other way.
- **`tar` bumped past GHSA-r292-9mhp-454m.** The existing override pinned
  `^7.5.16`, which resolved to 7.5.19 — still inside the advisory's `<=7.5.20`
  range, so the Security CI gate (audit-ci, high+) failed while the deploy gate
  (`--omit=dev --audit-level=critical`) passed, because `tar` is a dev-only
  transitive. Override is now `^7.5.21`, resolving to 7.5.22. The lockfile was
  regenerated with the pinned Node 22 / npm 11 toolchain, and the nested
  `@apidevtools/json-schema-ref-parser/node_modules/js-yaml` entry that local
  npm 10.5 silently drops was verified present afterwards.

## [v2.3.1] — 2026-08-20

Community activation. A long-form Clean Core explainer built to be forwarded, a
paper edition of it as a PDF, and the sharing affordances around both. Nothing in
the analysis engine or the trust chain changed.

### Added
- **`/clean-core-explained` — the complete Clean Core explainer.** Seven parts,
  about twenty minutes, every term defined before it is used: from what "the core"
  is and why modifying it breaks upgrades, through the five dimensions and the
  in-app-versus-side-by-side decision, to the A–D grading model. Part 6 states what
  Clean-Core.io does per stage with its benefit, its effort and — as plainly —
  *where it stops*, followed by Honest Scope.
- **Content as data.** `lib/clean-core-guide.ts` and `lib/clean-core-capabilities.ts`
  hold the material; the visible text and the `Article` + `FAQPage` JSON-LD are
  generated from the same objects, so the two cannot drift.
- **`/clean-core-explained-print` and a PDF build step.** A second renderer over the
  same data with a cover, controlled page breaks and ink-frugal styling, printed to
  `public/clean-core-explained.pdf` by `npm run build:guide-pdf` (Chromium, so the
  result is vector text with real page numbers). `-- --check` compares a hash of the
  source files against `public/clean-core-explained.pdf.sha256` and fails if the PDF
  is stale. The route is `noindex` and outside the `(app)` group, so it inherits no
  header, footer or chatbot.
- **Share bar at the top of the guide** (`components/GuideShareBar.tsx`): copy the
  link, download the PDF, share on LinkedIn. Staggered entrance, hover lift and a
  copied-state confirmation; everything collapses to a plain fade under
  `prefers-reduced-motion`.
- **Landing announcement.** A "NEW" pill above the hero eyebrow pointing at the
  guide, plus nav, footer, sitemap and knowledge-hub entries.
- **Campaign registry in the bulk sender.** `scripts/send-community-mail.ts` now takes
  `--campaign`; the id recorded in `email_sends`, the subject and the two template
  files are registered together so they cannot drift apart.

### Changed
- **Landing header spacing.** A fourth nav item made the labels wrap onto two lines,
  which read as uneven spacing. Labels are now `whitespace-nowrap`; to make room the
  community badge appears from `2xl` and *Classification A–D* from `xl` (both remain
  reachable from the hero eyebrow and the footer). Verified at 390 / 768 / 1024 /
  1152 / 1280 / 1440 / 1536 / 1920 px.
- **Comparison tables restack on phones.** `.doc-table` (in `app/globals.css`) turns
  three-column tables into labelled blocks below 640px — one DOM, so crawlers and
  screen readers still receive a real `<table>` instead of a sideways scroll.
- **Print edition: 21 pages down to 15.** `break-inside: avoid` on `.chapter` was the
  cause; two chapters measured 1001px and 1090px against a 979px page, so the rule
  could not be honoured and the fragmenter stranded the pages before them at under
  16% full. Only small units stay atomic now, `.part:first-of-type` (which never
  matched, because the answer box is also a `<section>`) became an explicit class,
  and the setting is tighter — body leading 1.62 → 1.52, a narrower term column —
  so the vocabulary list and the FAQ each fit their page.


### Removed
- **`/api/share/guide`, the mail-the-PDF endpoint.** Removed at the owner's call
  before it saw real traffic. An unauthenticated endpoint that sends mail from this
  domain to an address a stranger types is a spam relay unless every defence holds
  at once, and the domain also carries the community list — one abuse incident would
  have cost deliverability for every recipient on it. The defences were in place
  (constant subject, name stripped to letters, per-IP and global rate limits,
  honeypot, nothing stored), but the downside was uncapped and the upside was saving
  a sharer one attachment step. The download covers the same intention.

### Operations
- Community mail `clean-core-explained` sent to 30 recipients (0 failures); the
  account holder had already received it as the test send.
- The manually-registered "Super Duper" test account was added to
  `email_suppressions` — `lib/test-accounts.ts` only recognises CI-created accounts,
  and `ifcoat.com` is a disposable-mail domain, so a bounce there would have cost
  reputation on the first bulk campaign.

## [v2.3.0] — 2026-08-19

Metering realignment. The free community quota now counts what the product actually
promises — ABAP-to-Cloud transformations — instead of individual AI calls, and the
Admin Control Room gained a live view of that consumption per user.

### Changed
- **The metered unit is now one analysis run, not one Gemini call (BREAKING for
  metering semantics).** The quota gate moved from `/api/gemini` to
  `/api/runs/create` (`reserveRunQuota` in `lib/firebase-admin.ts`). Previously every
  AI request was charged, so a single ABAP object cost 6–7 units across the seven
  workflow stages — a free account could not finish one project, which contradicted
  both "Up to 5 ABAP-to-Cloud transformations" and "Full 7-stage modernization
  workflow — every feature included" on the pricing card, and Terms §6. One object
  now costs exactly one unit; design, transformation, documentation, testing, TCO and
  delivery are unmetered.
- **The glossary chatbot no longer consumes quota.** It falls out of metering with the
  gate move, without a special case in the code. The same applies to the test-suite
  self-healing loop, which could previously burn up to five units in a single click.
- **Charging is idempotent per source fingerprint.** Re-analysing the same ABAP source
  — a retry, a tweak, the same object in a second project — is free. Paid-for
  fingerprints live in `users/{uid}.chargedInputs`, which the Firestore rules keep
  outside the client's write allowlist, so it cannot be forged.
- **Terms §6 now names the unit precisely** — what counts, what does not, and that
  re-analysis is free.

### Added
- **Starter examples for every account.** `abap_examples` is per-user and starts
  empty, so an approved account's first task was extracting custom ABAP out of a
  customer system — an IP and effort hurdle before any value had been shown, and
  two thirds of accounts never cleared it. Seven realistic, fictional legacy reports
  (87 to 1,000 lines, the same files the engine is regression-tested against) now sit
  on the dashboard above the personal library. One click creates the project with the
  source staged and lands in the analysis. Served from `public/starter-examples/` and
  fetched on demand, so the ABAP never enters the client bundle.
- **`/first-run` — the click-by-click first run.** Seven steps from signing in to a
  downloadable package, naming the literal on-screen labels and what should appear
  after each click. `/how-to` keeps the narrated tour and links here.
- **One-click unsubscribe (RFC 8058).** `POST /api/unsubscribe` honours an
  unauthenticated, signed-token opt-out — the `List-Unsubscribe` /
  `List-Unsubscribe-Post` target Gmail and Yahoo require of bulk senders. GET hands
  the reader the `/unsubscribe` confirmation page instead of acting, since scanners
  and prefetchers follow GETs. Opt-outs land in `email_suppressions`, server-only in
  the rules. Tokens are HMAC-signed with `PILOT_APPROVAL_SECRET` under a separate
  `unsub` purpose (`lib/unsubscribe-token.ts`), so no new deployment secret is needed.
- **`scripts/send-community-mail.ts`** — batched bulk sender. Dry run by default;
  excludes CI accounts, suppressions and anyone already recorded in `email_sends` for
  the campaign, so an interrupted run resumes without double-sending.

- **Admin Control Room: "Usage & Quota" section** (`components/admin/UsageQuotaPanel.tsx`).
  Live `onSnapshot` on `users` — no new API surface — with a KPI strip (units consumed
  vs. granted, distinct ABAP objects, active last 7 days, accounts at limit, BYOK,
  total), per-user meters, filters (at limit / active / unused / BYOK), search, sorting
  and an expandable per-user detail row.
- `tests/admin-usage-panel.spec.ts` — E2E coverage of the panel against a seeded cohort
  (fresh, partial, exhausted, BYOK, pending), including a clipping measurement on the
  expanded detail row.


### Removed
- The dead client-side charging path: the `incrementTransformations()` no-op in
  `useUserProfile` and the `charged`-flag guard in the analyze stage, both of which
  suggested a per-project charge that had not been in effect since F-06.

### Security
- `/api/gemini` keeps authentication, MFA, the account-state gate and `assertRateLimit`.
  With per-call metering gone, that rate limit (20/h per user+IP) is now the primary
  cost guard on the shared community Gemini key.

## [v2.2.0] — 2026-07-11

Codex Delta "part 2" — the trust-boundary items deferred from v2.1.0, done as
non-breaking changes with live-production safety as the hard constraint (E2E stays
green, the environment stays runnable). Structured and verified via the fable-method loop.

### Changed
- **Untrusted test runner is now network-egress-blocked (F-01, P0).** `/api/run-tests`
  preloads a guard into the sandboxed child (`--import __netguard.mjs`) that neutralises every
  outbound path — `net.Socket.prototype.connect`, `net.connect`/`createConnection`, `dgram`,
  global `fetch`, `process.binding`, and every `dns` entry point (c-ares/getaddrinfo bypass
  `net.Socket`) — BEFORE the test bundle loads. With the existing Node
  permission model (no child-process/worker/native-addon escape), pure-JS test code can no
  longer reach the GCP metadata endpoint (`169.254.169.254`) or any network — closing the
  runtime-identity token-exfiltration path. **In-cloud CAP test execution is kept.** Verified
  locally through the real `node:test` runner path (fetch/`net.connect` blocked, normal tests
  pass). Defense-in-depth, not a formal microVM boundary — the isolated runner service remains
  roadmap.
- **Audit pack ships a signed provenance manifest (F-04).** A new \`00-provenance.md\` (hashed +
  HMAC-signed like every other file) labels each evidence file and headline field by class —
  \`server-computed\` / \`model-generated\` / \`user-attested\` / \`static\` — making the
  signature's meaning explicit (package integrity, not per-value determinism) so auditors can
  separate deterministic facts from AI drafts and self-attested inputs.
- **A/B/C/D preview derivation is more honest (F-05).** Added an \`Unknown\` grade for
  insufficient evidence (no more silent default to Medium), unknown catalog state now maps to
  \`Unknown\`, and a \`worstGrade()\` worst-finding rollup helper — unit-tested
  (\`tests/abcd-classification.spec.ts\`). Still a labelled preview, excluded from the signed pack.

### Deferred (roadmap)
- Fully isolated zero-trust runner service (F-01 gold standard), append-only reviewEvents
  provenance refactor (F-04), full SAP target-release A/B/C/D model (F-05), dedicated runtime
  service account (F-12), operational control-evidence pack (F-13), and asymmetric
  offline-verifiable signatures (F-18) — infra/crypto-heavy, deferred to protect live stability.

## [v2.1.0] — 2026-07-10

Trust-boundary hardening per the Codex v2.0.0 Delta / Tiefenanalyse review (2026-07-10).
Closes the central-authorization, deletion, admin-MFA, provenance-labeling and claim-hygiene
findings (gates G0–G2). The untrusted test-runner network isolation (F-01, P0) is tracked
separately and intentionally deferred in this release.

### Added
- **Central account-state gate `assertAccountActive`** applied to every business API
  (`/api/gemini`, `/api/runs/create`, `/api/audit-pack/create`, `/api/run-tests`,
  `/api/secrets/gemini`): a `pending`/`suspended`/stale-Terms account is consistently 403 —
  **including the BYOK path**, which previously bypassed the shared-quota approval check (F-02).
- **Server-authoritative project deletion** `DELETE /api/projects/{id}` using Admin SDK
  `recursiveDelete`, so the immutable `runs/{runId}` subcollection is purged too. Client
  project deletes are disabled in Firestore rules; the account-erasure cascade gained a
  collection-group backstop for legacy orphaned runs (F-03).
- **Server-authoritative Terms consent** `POST /api/consent`: append-only `consent_events`
  (server timestamp + server-derived email), mirrored to the profile; the account gate
  enforces re-consent when a previously accepted version goes stale (F-16).

### Changed
- **A/B/C/D "Cloud Readiness Classification" is now an explicit Experimental Preview** in the
  analysis panel and knowledge page, and is **removed from the signed audit pack** — it is a
  heuristic estimate, not an authoritative SAP ATC classification (F-05).
- **Admin actions require enrolled MFA** — `assertAdminStepUp` fails closed without it in
  production (relaxed only under the Firebase emulator for CI/E2E) (F-06).
- **Account erasure no longer swallows partial failures** — errors are collected, a missing
  resource is tolerated as idempotent, and a partial erasure throws instead of reporting
  success (F-07).
- **Rate-limit records are pseudonymised** (HMAC document id) and carry an `expiresAt` for a
  Firestore TTL, so they hold no durable PII and self-expire (F-10).
- **Gemini model allowlist** cleaned — dead 2.0 IDs removed; GA vs. preview documented (F-09).
- **Overstated public claims corrected** across the whitepaper page + PDF, board deck,
  homepage, trust page, feature content, transactional emails, settings and onboarding:
  "deterministic AST engine" → deterministic evidence scanner; "credentials in memory only" →
  encrypted at rest, server-side only; "atomic/immediate erasure" → idempotent multi-system
  workflow; "GDPR-compliant by design" / "conform fully to GDPR" → GDPR-aligned; "all
  permissive licenses" → generated inventory reviewed per build; residual "Tier-2" → "classic";
  fixed the `vv2.0.0` double-`v` render (F-08, F-14).
- **Security dependency audit is now a required deploy gate** (`deploy.needs: [validate,
  security]`, `npm audit --omit=dev --audit-level=critical`); the client-bundled
  `NEXT_PUBLIC_GEMINI_API_KEY` test env var was removed (F-11).
- **Old `/sap-tier-2-extensions` URL** permanently redirects to
  `/sap-clean-core-object-classification` (F-17).

### Fixed
- **`scripts/verify-export.ps1`** uses `-LiteralPath` throughout, so Next.js dynamic-route
  files (`[projectId]` etc.) no longer report a false "File missing" (F-15).

### Security / deferred
- The mock purchase-order route and the incomplete Jira OAuth callback are gated out of
  production behind flags so they cannot return a simulated success (F-19, F-20).
- **Deferred (roadmap):** isolated zero-trust test runner (F-01, P0), full per-field audit
  provenance model (F-04), full SAP-exact A/B/C/D derivation (F-05), asymmetric offline-
  verifiable signatures (F-18), operational control-evidence (F-13) and the enterprise
  identity/governance track.

## [Unreleased] — Promo-readiness hardening (2026-07-07)

Claim-hygiene and a real GDPR erasure fix ahead of broader promotion, per the Codex
Promo-Readiness Delta review (2026-07-06). No feature changes.

### Fixed
- **Admin account deletion now runs the full GDPR Art. 17 cascade.** `adminDeleteUser`
  previously removed only `users` + `registration_requests`, orphaning projects, immutable
  runs, encrypted BYOK/S4 secrets, MFA data and the Firebase Auth account. It now delegates
  to `deleteUserDataAndAccount` (identical to self-service deletion); the Auth delete is
  idempotent (`auth/user-not-found` tolerated). Covered by a new emulator E2E test
  (_admin console delete-user runs the full GDPR erasure cascade_).

### Changed
- **Softened absolute GDPR/EU/sovereignty claims** to defensible wording across the trust
  page, landing page, about page and board deck: "GDPR-aligned", "EU-hosted storage", and
  explicit disclosure that AI (Gemini) and email (Resend) subprocessors process data under
  their own terms — instead of "GDPR Compliant", "data does not leave the EU",
  "strictly enforced / fully sovereign".
- **Landing `/whitepaper` page** now mirrors the downloadable PDF (LinkedIn whitepaper)
  content and drops the "fits enterprise procurement expectations" wording.
- **Business SOP & Compliance** documentation is generated in pure business language — no
  IT/technical terms (those already live in the Technical Blueprint).
- **Video subtitles** (en/de/es): "Pilot" → "Free Community Edition", "automated SaaS engine"
  → "free community assistant", "final deployable asset" → "reviewable handover package".
- **Footer & sitemap**: added `/terms` and `/licenses` to the shared site footer and sitemap.
- **Terms consent**: record `termsVersionAccepted` + `termsAcceptedAt` at signup (additive
  Firestore rule, deployed to all databases); `COMMUNITY_QUOTA` centralized.


### Removed
- **Stale public self-certification / marketing artifacts** carrying unsupported claims:
  `public/whitepaper-template.html` ("CISO APPROVED", "Customer-Grade", "fully sovereign"),
  `public/QE_Engineer_Report.pdf` + `public/report-template.html` ("RELEASE-TESTS PASSED",
  "This document certifies…"), the `generate-report.js` script + `build:report` npm script,
  and the admin "Quality Engineering Audit" banner.

## [v2.0.0] — 2026-07-02

Special milestone release: a **security-hardened, audit-friendly trust chain and operational readiness** for the Free Community Edition, plus a **sharpened community / complementary narrative**. This is not a certified, procurement-grade enterprise platform — enterprise identity/governance features (SSO, multi-role RBAC, formal DPA/TOMs, external pentest) are intentionally in the backlog for the current audience — see `docs/ROADMAP-2.0.md`.

### Added
- **Server-authoritative audit packs** (`POST /api/audit-pack/create`): evidence files are generated, hashed and HMAC-signed entirely server-side from the immutable run — the client never supplies content or hashes for signing.
- **Complete GDPR Art. 17 erasure**: the deletion cascade now purges `runs` subcollections, encrypted BYOK keys (`user_secrets`) and `mfa_pending`; enforced by an automated test.
- **Supply-chain CI** (`.github/workflows/security-ci.yml`): gitleaks secret scan, `audit-ci` High/Critical gate, and a CycloneDX SBOM.
- **`/api/health`** liveness/readiness probe and **structured JSON logging** on critical routes (`lib/logger.ts`).
- **Public `/trust` page**, `docs/DATA-RETENTION.md`, `docs/INCIDENT-RESPONSE.md`, `docs/OPERATIONS.md`, `docs/ROADMAP-2.0.md`, and **SECURITY.md v4.0** documenting the evidence trust chain.
- **Public SAP Object Catalog** (`/catalog`) — hundreds of SEO/GEO reference pages generated from the merged Cloudification catalog.
- **Test auto-healing**: on a compilation error the AI repairs the offending module/test code and retries automatically.
- Full emulator-backed trust-chain E2E tests (audit-pack + sign endpoint negatives: foreign user, stale run, missing runHash).

### Changed
- **Narrative**: removed monetization/locked-export UI and premium signals — every feature is free (5 transformations; BYOK for unlimited); retired visible "pilot" wording in favour of "Free Community Edition" (internal tier identifiers are kept for compatibility); positioned as **complementary** to SAP tooling (ADT/ATC), not a competitor.
- The **AI narrative is excluded from the signed run payload** — signatures attest to server-computed evidence, not client free-text.
- Global **SAP non-affiliation trademark disclaimer**; removed false "certified / SAP-approved" claims; unified ROI figures; hedged absolute claims.
- Migrated Excel parsing from `xlsx` (unfixed advisory) to `exceljs`; dropped `xlsx`.

### Fixed
- **Empty Solution Design** (production): Firestore rules had never been deployed to the named production database, so the `runs` subcollection was unreadable and analysis never reached downstream pages. Rules deployed to all databases + multi-database `firebase.json` and an `npm run deploy:rules` script.
- **Blank Target Architecture diagram**: the SVG sanitizer stripped mermaid's `<foreignObject>` labels; added a mermaid-aware sanitizer that preserves labels while stripping active content.
- **False "analyzed with an older engine" banner**: run-capability detection now reads findings from `evidenceReport`.
- **Test sandbox "esbuild not installed"**: moved `esbuild` to runtime dependencies.
- `loadProjectAndHydrate` now surfaces run-load failures instead of silently rendering an empty page.

## [v1.22.1] — 2026-07-02

### Fixed
- **Usage Persistence**: Added `usageReport` to Firestore Rules project update allowlist with `is map` validation. Usage imports now persist across page reloads.
- **Usage Bucketing (Low ≠ Dormant)**: Introduced new `low` usage bucket for objects with below-average but non-zero, recent usage. Low-frequency objects (monthly closings, year-end, audit reports) are no longer misclassified as `dormant` or `retire-candidate`.
- **Retire-Candidate Guardrails**: `retire-candidate` quadrant now requires zero usage or 13+ months dormancy. Description updated to require "business owner confirmation" before retirement.
- **Call Count Locale Parsing**: Fixed number format ambiguity where `1,234` (EN) was misinterpreted as `1.234` → rounded to `1`. New locale-aware parser correctly handles DE (`1.234`), EN (`1,234`), mixed (`1.234,00` / `1,234.00`), and space-separated (`1 234`) formats.
- **Solution Design Generation**: Fixed object/string type mismatch in `prepareAnalysisContext()` where Firestore hydration returned analysis as an object instead of a string. Added comprehensive `[Design]`-prefixed debug logging.
- **Evidence Scan Visual Overhaul**: SweepVerdictBar with stronger contrast, colored top borders, scale effects. SweepCodeViewer with larger fonts, line-level severity highlighting. Minimum scan duration increased to 6 seconds.
- **Export Script P0 Fix**: Replaced all `-Path` with `-LiteralPath` in `export-source.ps1` to correctly handle Next.js dynamic routes with square brackets (`[projectId]`).

### Changed
- **Risk Matrix UI**: Added `Low Usage` row with yellow color scheme between Moderate and Dormant. Tooltips for Low, Dormant, and Unknown rows explaining classification logic.
- **package-lock.json**: Regenerated from scratch to fix Cloud Build `npm ci` sync failures (missing `js-yaml@3.15.0`, `argparse@1.0.10`).

## [v1.22.0] — 2026-07-02

### Added
- **Usage Import & Risk Prioritization**: Upload SAP usage exports (SCMON, UPL, ST03N) for usage-weighted risk analysis. Format-tolerant parser with CSV delimiter sniffing and XLSX support via SheetJS.
- **Risk/Usage Matrix**: Interactive 2D quadrant visualization (Usage × Feasibility) with drill-down object detail flyout. Quadrants: Danger Zone, Prioritize, Retire Candidate, Low Priority, Unknown.
- **"Unknown ≠ Dormant" Safeguard**: Objects without usage data always show "Unknown" status with mandatory tooltip. Never classified as unused or retire-candidate without evidence.
- **Privacy-First Import Layer**: Whitelist-based PII sanitization strips usernames, terminals, IPs before persistence. Only object × frequency stored. 90-day retention TTL.
- **UPL Aggregation**: Procedure-level Usage & Procedure Logging exports automatically aggregated to object-level for evidence engine matching.
- **Run Capabilities Extension**: Shape-based `hasUsageData` capability. Usage is optional — absence does not trigger legacy run.
- **Solution Design Rendering Patch**: All design page sections wrapped in SectionBoundary for crash isolation. LegacyRunBanner for pre-v1.14 runs. RoutingRationale/TargetArchitectureDiagram data guards.

### Changed
- `lib/run-capabilities.ts` extended with `usageReport` field and `hasUsageData` capability
- `lib/types.ts` Project interface extended with `usageReport` field

## [v1.21.0] — 2026-07-02

### Added
- **Evidence Sweep Animation (v1.21 Roadmap)**: Real-time animated overlay during analysis that replays the instant `buildAbapEvidence()` scan results. Findings appear sequentially with a glowing scan-line sweeping through the source code, replacing the previous fake loading stages.
- **SweepCodeViewer**: Monospace ABAP code viewer with syntax highlighting, line numbers, finding badges pinned to exact code lines, and auto-scroll following the scan-line position.
- **SweepVerdictBar**: Animated severity counter tiles (Critical/High/Medium/Low) that tick up as findings appear. Verdict "locks in" with glow pulse on completion.
- **EvidenceSweep Orchestrator**: Sequences finding reveals over ~3.5s minimum duration. Gemini API call runs in parallel — results are buffered until the sweep animation completes.
- **Accessibility**: `prefers-reduced-motion` skips animation entirely and shows instant end-state. `aria-live` on verdict region. All new components fully responsive (mobile-first).

### Fixed
- **Solution Design 1000+ LOC Bug**: Fixed critical bug where Solution Design generation failed for large ABAP programs (1000+ LOC). Added `prepareAnalysisContext()` that extracts only design-relevant analysis fields (capped at 15K chars) instead of dumping the full 30-50KB raw analysis JSON into the design prompt.
- **Design Error State**: Replaced silent `alert()` with persistent `designError` state and visible error UI with retry button and contextual guidance.

## [v1.20.0] — 2026-07-02

### Added
- **SAP Cloudification Repository Integration**: Analysis engine now maps against SAP's official Cloudification Repository (23,696 classified objects) — the same authoritative source SAP's own ATC compliance checks use.
- **Layered Catalog Architecture**: Curated field-level entries (Layer 1) always take precedence; SAP repository entries (Layer 2) provide broad, authoritative coverage. Each finding carries its source layer (`curated` vs. `sap-official`) for full audit traceability.
- **No-Path Verdicts**: Objects without released successors now produce a positive "no clean path" signal backed by SAP's official classification — not just absence from a curated list.
- **Auto-Sync Pipeline**: Weekly GitHub Actions workflow (`sync-catalog.yml`) syncs the repository, generates a deterministic artifact (SHA-256 verified), and opens a PR. Catalog version in every Audit Pack includes commit hash, entry count, and fetch date.
- **Dynamic Catalog Badge**: Landing page comparison section shows live classified-object count from the synced artifact.

### Changed
- **Narrative Correction**: Corrected terminology from "SAP API Business Hub" to "SAP Cloudification Repository" across all public-facing pages (landing page, how-it-works, ABAP analysis, QuickAnswer blocks).
- **T005 Mapping Upgrade**: T005 (Countries) now correctly maps to `I_COUNTRY` (SAP-official) instead of guessed `I_T005`.

## [v1.19.0] — 2026-07-02

### Trust Chain Closure (Security / P0)
- **Downstream Run Enforcement**: All 6 downstream pages (Design, Transformation, Testing, Documentation, Delivery, TCO) now enforce `activeRunId` presence via `enforceActiveRun()` guard. Projects without an immutable analysis run are redirected to the Analyze page with an informational banner.
- **Run Guard Module**: New `lib/run-guard.ts` provides `hasActiveRun()` and `enforceActiveRun()` utilities for centralized Trust Chain enforcement across the platform.
- **Audit Pack Run Gate**: Audit Pack export now throws an explicit error when no `activeRunId` exists, preventing generation of unbound packs with empty run references.
- **Server-Authoritative Run Validation**: The `/api/export/sign` endpoint now validates that the requested run is the active run for the project (HTTP 409 if stale) and that the run has a valid `runHash` (HTTP 422 if incomplete).
- **E2E Trust Chain Test**: New `tests/trust-chain-e2e.spec.ts` with 15 test cases covering run guard logic, audit pack run gate, sign endpoint validation, downstream page guards, and module completeness.

## [v1.18.1] — 2026-07-01

### Added
- **Cryptographic Run Binding**: Server-side signing endpoint is now bound to the Firestore Run document by including the project ID, run ID, run hash, engine version, and SAP API catalog version in the signature input.
- **Unsigned Suffix Alignment**: Unsigned manifest exports also compute and check the same suffix metadata context, ensuring uniform integrity verification across all platforms.
- **Signature verification hardening**: Enforced input length and hex constraints on signature verification to protect the public API endpoint.

## [v1.18.0] — 2026-07-01

### Added
- **Enterprise Non-Functional Requirements**: Dedicated Gemini-powered call in Solution Design to generate detailed guidelines across 8 categories (Data Migration, Retention, Audit Trail, Authorization, Error Handling, Monitoring, SLAs, Cutover). Rendered using a premium accordion UI.
- **Credit Management Detection**: Deterministic finding for legacy Credit Management patterns (Z_CREDIT_*, FSCM) indicating SAP standard replacement paths and tagging for architect review.
- **Verify Pack Distinction**: Visual warning states in the Audit Verification page to clearly flag unsigned integrity-only packages from authentic (cryptographically signed) exports.
- **E2E Test Coverage**: Complete regression suite (`tests/evidence-engine-v118.spec.ts`) asserting new scanner mechanics and scoring calibrations.

### Changed
- **Verified -> Catalog Match**: Global rename of confidence labels to align with professional auditing terminology. Full backward compatibility maintained for existing Firestore runs.
- **Deployment-Aware Severity**: Calibration of Standard Fit severity where Public Cloud table reads trigger Critical/High severity warnings, and Private Cloud table reads show Medium severity upgrade risks.
- **Granular API Mappings**: Matched tables like MARD to `I_MaterialStockInStorageLocation` instead of broad Product master data, adding MARDH and MCHB mappings.
- **ROI Range Estimates**: Replaced single-value dollar figures with range-based TCO projections and baseline calibration warnings.
- **Signature Input Alignment**: Uniform HMAC-SHA256 calculation over the manifest SHA-256 hash across both PowerShell and Web-based exports.

## [v1.17.0] — 2026-07-01

### Audit Pack v2 & Signed Exports
- **Cryptographic Manifest**: Every Audit Pack ZIP now contains a `manifest.json` with SHA-256 hashes for all included files, engine metadata, and SAP API Catalog version.
- **Server-Side HMAC Signing**: New API endpoint `POST /api/export/sign` computes an HMAC-SHA256 signature over the canonical manifest using the server-only `AUDIT_SIGNING_KEY`, ensuring tamper-proof audit exports without exposing the signing key to the client.
- **Public Verification Endpoint**: New `POST /api/export/verify` endpoint allows external auditors (e.g., KPMG, SAP) to verify audit pack signatures without a platform account.
- **Verification Engine** (`lib/audit-pack-verify.ts`): Client-side ZIP integrity checker that validates file hashes, manifest consistency, and cryptographic signatures via the server endpoint.
- **Verify Pack Page** (`/verify-pack`): Drag-and-drop compliance verification page with real-time integrity badges, file-by-file hash status, signature verification, and export metadata display.
- **AnalysisRun Completeness**: Extended the `AnalysisRun` interface with `dataCoupling`, `codeInventory`, `worklist`, and recommendation fields to ensure audit packs contain all assessment data from immutable run documents.
- **Graceful Fallback**: If the signing service is unavailable, audit packs are exported with an unsigned manifest and a clear warning — no data loss or export failure.
- **Catalog Version Display**: Executive Summary and Model Card now include the SAP API Catalog version for full audit traceability.

## [v1.16.0] — 2026-07-01

### Security Hardening
- **Phase 2 — Immutable Analysis Runs & Fallback Hardening (F-01)**: Fully completed the transition to server-authoritative calculations for runs in [route.ts](app/api/runs/create/route.ts). Enforced that the server loads/validates inputs (`legacyCode` & `s4Deployment`) directly from the parent project, with a fallback to body parameters for initial uploads or re-analysis.
- **Run Metadata Cleanup**: Ensured the deletion of denormalized analysis result fields on the parent project document to prevent stale data conflicts.
- **Strict Firestore Rules Allowlist**: Overhauled update rules in [firestore.rules](firestore.rules) to enforce a strict allowlist of permitted client-writable draft/interactive fields (e.g. `status`, `s4Environment`, `solutionDesign`, `targetArchitecture`), ensuring all other metadata and results remain immutable.
- **Workflows Signing Key Verification**: Configured the GitHub Actions [deploy.yml](.github/workflows/deploy.yml) workflow to assert that the `AUDIT_SIGNING_KEY` environment secret is set before triggering compilation.
- **Cryptographic Export Signing**: Upgraded the [export-source.ps1](scripts/export-source.ps1) script to dynamically read the platform version from `package.json`, generate a `manifest.json` with file hashes, and compute an HMAC-SHA256 signature using the `AUDIT_SIGNING_KEY`.
- **Export Verification Utility**: Added a new PowerShell script [verify-export.ps1](scripts/verify-export.ps1) to verify manifest integrity and authenticate signatures of exported codebase zip archives.
- **Downstream Page Hydration**: Unified downstream page state loading by replacing direct `getDoc` calls with a shared `loadProjectAndHydrate()` resolver across all stage controllers.

## [v1.15.0] — 2026-06-30

### Security Hardening
- **Phase 2 — BYOK Server-Only Secret Store (F-01)**: Migrated Gemini API Key storage from client-readable Firestore profiles (`users/{uid}`) to a server-only encrypted collection (`user_secrets/{uid}/providers/gemini`). Credentials are encrypted at rest using AES-256-GCM under the `S4_ENCRYPTION_KEY` environment variable.
- **Client Profile Security Isolation**: Restricted Firestore client-side update access rules by removing `'geminiApiKey'` from the permitted client update keys and fully blocking direct client-side read/write access to the `user_secrets` collection.
- **Client-to-Server BYOK Endpoints**: Implemented new API routes `/api/secrets/gemini` (POST to save, DELETE to delete) and `/api/secrets/gemini/test` (POST to verify connectivity using server-side decrypted credentials) to ensure client-side code never handles cleartext keys in transit or at rest.
- **Playwright E2E Security Tests**: Added automated E2E test suites in `tests/security-compliance.spec.ts` asserting secure key rotation, API key deletion, connection testing, and Firestore rules blocking client-side access.
- **Admin Panel Reference Sanitization**: Verified and ensured the removal of name placeholders ("e.g. Sonny Frenzel") from the platform administrator and tenant approval panels.

## [v1.14.0] — 2026-06-29

### Added
- **Phase 2 & 3 — Deterministic Evidence Scanner:** Implemented a statement-based static scanner (`buildAbapEvidence` in `lib/abap/evidence-model.ts`) that extracts concrete legacy patterns (BDC, RFC, Native SQL, DB Writes, Dynpro, ALV, GUI Downloads) and persists the complete report as `evidenceReport` in Firestore.
- **Phase 4 & 7 — Extensibility Router & Score Calibration:** Added `lib/abap/extensibility-router.ts` to calculate Clean Core score, recommendation confidence, decision checkpoints, and target architectures (In-App RAP vs Side-by-Side CAP) mathematically from scanner findings, eliminating LLM hallucinations.
- **Class Model Resolver:** Created `lib/abap/class-model-resolver.ts` to build topological sort linearization and missing dependency trees, replacing the mocked `ClassModel` across all 5 analysis UI hooks.
- **Evidence Findings Table:** Added a dedicated evidence findings table to the Decision & Evidence tab — deduplicated by kind+objectName, sorted Critical→Low, with severity filter buttons and occurrence count aggregation.
- **Inline Code Viewer:** Replaced the external "DOCS ↗" link in the Gaps Worklist with an inline "View Code" toggle showing source code context (±2 lines) with amber line highlighting for each occurrence.
- **Confluence Export — Evidence & Worklist:** Added Evidence Findings table and Gaps Worklist table to the Confluence HTML export with Pattern, Lines, Snippet, Severity, SAP Replacement + Confidence, Target, Status.
- **Inheritance Unit Tests:** Added unit tests verifying inheritance linearization and missing dependencies in `tests/abap-inheritance.spec.ts`.

### Changed
- **Phase 5 & 6 — Unified Report Model & Grounding:** Restructured the Gemini prompt to act purely as a narrative generator, grounded on deterministic findings instead of raw legacy code.
- **Score Formula Recalibration:** Replaced linear per-finding deductions with diminishing returns per category and a 5% floor, producing realistic 12-18% scores for heavily legacy code (was 0%).
- **Criticality Score Boost:** Added business-critical process detection (Sales/Delivery/Credit/Audit/Partner tables and keywords) raising fulfillment code from 5/10 to 7-8/10.
- **Prompt Hardening:** Softened decommissioning language ("retire after validation and business sign-off"), added API confidence markers (Verified/Candidate/Needs Validation), hedged ROI claims with ranges and assumptions, instructed hybrid routing guidance.
- **Worklist Deduplication:** Grouped evidence findings by kind+objectName in both the Gaps Worklist and fallback builder, aggregating line numbers into a single row with `(N×)` count.
- **Sprint 1 Data Coupling:** Hardened data coupling table parser with `tokenize` statement grouping, blacklist filtering (MODE, RISK, SCREEN, LINE, ADJACENT), and correct data export mapping.
- **Dynamic Version in Exports:** Confluence report footer now uses `APP_VERSION` dynamically instead of hardcoded `v1.13`.

### Fixed
- **Language Consistency:** Translated remaining German UI text ("Aktion erforderlich" block) to English for consistent language across the entire platform.

### Security
- **Admin Rate-Limit Bypass:** Enabled admins (`admin: true`) to bypass the hourly quota limits in `app/api/gemini/route.ts` to prevent "Rate limit exceeded" blockages during large modernization runs.

---

## [v1.13.2] — 2026-06-28

### Security
- **F-15 — Seed Route Defense-in-Depth:** `/api/test/seed` now requires three independent gates (NODE_ENV ≠ production, emulator flag = true, secret header match). Returns 404 instead of 403.
- **F-03 — Mermaid Label Sanitizer:** Hardened `sanitize()` in TargetArchitectureDiagram to strip HTML tags, JS protocol, event handlers, and Mermaid control tokens.
- **F-08 — mfa_pending Firestore Rule:** Added explicit `allow read, write: if false` for audit clarity (was covered by default-deny).
- **CI Assertion:** Deploy workflow now fails if `NEXT_PUBLIC_USE_FIREBASE_EMULATOR` is accidentally set to `true` in production.

### Fixed
- **Google Auth on Production:** CSP `frame-src` was blocking `accounts.google.com`, preventing the OAuth popup from opening. Added Google OAuth domains to `frame-src` and `connect-src`.
- **F-05 — Email Registration Bearer Token:** Password sign-up now sends a Bearer token to `/api/request-pilot`, matching the Google sign-in flow. Previously, the approval email silently failed with 401.
- **Google Auth UX:** Improved error messages when both popup and redirect sign-in fail.

### Changed
- **F-10 — Admin Panel:** Replaced personal example name with generic "platform administrator" text.

---

## [v1.13.1] — 2026-06-28

### Fixed
- **Clean Core Score formula:** Redesigned from stale AI-only value to a generic weighted formula (60% deterministic construct coverage, 30% standard fit, 10% AI calibration). Scores now correctly reflect migration readiness.
- **Mermaid architecture diagrams:** Fixed empty boxes caused by DOMPurify stripping foreignObject HTML children. Diagrams now render with full labels.
- **Severity consistency:** Prioritization Matrix gap items now show Effort (complexity) matching the Worklist column instead of contradictory severity labels.
- **AI recommendation contradictions:** Reconciliation logic suppresses "rewrite" recommendations when an object is marked for decommission/retirement.

### Changed
- **Tab rename:** "Detailed Assessment" → "Assessment & Value" to surface the Business Value Audit / ROI section.
- **Cloud Service Integrations:** Labels and deep dives are now context-aware — SAP-native services (CDS Views, IAM, LUW Manager) show dedicated ABAP code patterns and "Released SAP Objects" instead of generic Node.js NPM content.
- 5 new SAP-native deep dive entries: Released CDS View, IAM Business Roles, LUW Manager, BAdI Enhancement, RAP Service Binding.

### Security
- MermaidDiagram component bypasses DOMPurify for deterministically generated chart content (no user input in chart data). All other HTML sanitization remains intact.

---

## [v1.13.0] — 2026-06-28

### Added
- **UX Concept Block A — Evidence Backbone:** Deterministic Coverage Verdict donut chart + Construct Findings checklist from `findings-detector`, replacing opaque LLM-generated coverage numbers.
- **UX Concept Block B — Progressive Output:** Sticky Decision-Header with route badge, Clean Core Score, deployment target, and "Continue to Design" CTA. Tabbed workspace layout (Evidence, Gaps Backlog, Detailed Assessment, Modernization Strategy). Sequential stage simulation logs during analysis.
- **UX Concept Block C — Interactive Gaps Worklist:** Sortable/filterable backlog table with per-row status management (Open → In Review → Signed Off), burndown progress bar, and Firestore-persisted `WorklistItem` data model.
- **UX Concept Block D — Target Architecture Diagram:** Auto-generated Mermaid flowchart from DesignData JSON (RAP/CAP). "Why This Routing" rationale panel binding Design back to Analyze evidence. Security Hardening ↔ Construct coupling badges.
- **UX Concept Block E — Input & Gap Guidance:** Missing Dependency Prompt for ancestor classes/interfaces. Pre-Analysis Preview showing LOC, recognized constructs, object type, and estimated coverage before the full analysis run.
- **UX Concept Block F — Monolith Split:** Design page decomposed into 9 modular components: `ArchitectureOverview`, `InteractiveTopology`, `ProjectBlueprintExplorer`, `ApiEndpointsCatalog`, `ApiBusinessHubMapping`, `CloudServiceIntegrations`, `SecurityHardeningChecklist`, `ModernizationRoadmap`, `SyncPatternCard`.
- 27 new component files in `components/analyze/` and `components/design/`.
- GDPR consent checkboxes and AI disclaimer integrated into the signup form.
- Inline legal consent notice ("By signing in, you agree to...") on the sign-in form.
- Auto-profile creation for Google sign-in users (no separate onboarding step).
- `CHANGELOG.md` and release process documentation.

### Changed
- Auth modal now fully responsive with `max-h-[95vh]`, scroll support, and mobile-optimized padding.
- Signup form requires GDPR + Terms acceptance before the Register button enables.


### Removed
- **Pilot Registration Modal (`UserOnboarding.tsx`):** The blocking post-login onboarding modal is removed from `layout.tsx`. Profile creation is now handled inline during authentication.

---

## [v1.12.2] — 2026-06-26

### Fixed
- Security patch A-01: `approveUserWithToken` reject branch now deletes the orphaned Firebase Auth user, preventing re-registration issues.

### Changed
- Bumped all version references from v1.12.0 to v1.12.2 across landing page, showroom, replay, sample package, and board-deck components.
- Updated `SECURITY.md` to v3.6 with A-01 finding documentation.

---

## [v1.12.0] — 2026-06-25

### Added
- Server-side two-factor authentication (MFA) via TOTP using AES-256-GCM encrypted secrets and hashed backup codes.
- Interactive Modernization Whitepaper page at `/whitepaper` (Edition 2.0) — 10-section enterprise guide.
- Firestore-backed API rate limiting on Gemini, MFA, pilot request, and tenant request endpoints.
- XSS protection (`escapeHtml`) on all email template name fields with length validation.
- S/4HANA test runner egress enforcement gate for live tenant connections.
- `rate_limits` collection in Firestore security rules (blocked from client access).

### Changed
- Hardened client-side onboarding by restricting default fields in Firestore security rules to prevent privilege escalation.
- Removed all hardcoded admin email checks — admin authorization now uses Firebase Custom Claims exclusively.
- Added `assertAdminStepUp` enforcement (recent auth + MFA) on all admin API routes.
- Enforced MFA backup code pepper minimum length (32 chars).
- Removed CSP-Report-Only header (report-only, no enforcement value).
- Updated hero CTA to link to whitepaper page instead of static PDF download.

---

## [v1.11.0] — 2026-06-25

### Added
- Redesigned Board Presentation (Stage 7): deterministic, evidence-based slides derived from project metrics and findings.
- Metrics, support-specification-matrix, and risk-register slide types in `PresentationViewer`.
- Word document (.doc) executive summary exports in client-generated Compliance Audit Pack ZIP.

### Changed
- Overall recommendation automatically downgrades based on findings severity (Worst-Case Rollup).
- Unified specifications from `SUPPORT_MATRIX` with deep links to how-it-works documentation.

### Security
- Hardened onboarding email links with action-bound cryptographic HMAC signatures and timing-safe verify routes.
- Secured Markdown and chat responses from HTML Injection / XSS using DOMPurify and `marked` sanitizers.
- Implemented strict sandbox `securityLevel` for Mermaid BPMN 2.0 flowcharts.

---

## [v1.10.0] — 2026-06-24

### Added
- Compliance Audit Pack — exportable ZIP evidence package for architecture governance and compliance reviews.
- Audit pack includes: executive summary, SHA-256 input fingerprint, architecture decision record, findings CSV, model card, and known limitations.
- Input fingerprint (SHA-256 hash) computed silently during analysis — only hashes code content, no secrets or PII.
- Model card metadata (provider, model, engine version, BYOK flag) logged per project analysis for full traceability.
- Audit Pack section in Delivery stage as collapsible accordion.

---

## [v1.9.0] — 2026-06-24

### Added
- Modernization Assessment engine computing complexity and business-criticality scores from uploaded ABAP code.
- Code Inventory and Data Coupling analysis panels with collapsible accordion UI pattern (Stage 1).
- Deterministic architecture recommendation logic (Decision Tree) based on parsed table access and code structure.
- Architect Sign-Off gate in Solution Design (Stage 2) requiring explicit target architecture confirmation.
- Override flow with justification tracking and audit trail for architecture decisions.

### Changed
- Gated Stage 3 navigation behind architecture approval to prevent mismatched transformation output.
- Created reusable `CollapsibleAccordion` and `ArchitectSignOff` UI components, fully responsive on mobile.
- Extended `Project` type with assessment fields (`complexityScore`, `criticalityScore`, `codeInventory`, `dataCoupling`, `targetArchitecture`).

---

## [v1.8.0] — 2026-06-24

### Security
- Moved GDPR account deletion to server-side transaction API, recursively purging credentials, projects, and metadata (Art. 17 compliance).
- Enforced cryptographic HMAC verification of onboarding email approval links.
- Admin-gated all live S/4HANA bridge connectivity (BYOT) endpoints behind strict role and custom-claim validation.
- Sanitized pilot welcome and administrator approval email templates against HTML injection.

### Changed
- Replaced dynamic site-generation dates with static constants in `sitemap.xml` for stable SEO crawl signals.
- Aligned documentation regarding live credentials storage (AES-256-GCM) and business data processing (stateless in-memory).
- Bumped Next.js from v15.5.14 to v15.5.19 (security advisory).
- Introduced comprehensive Playwright E2E security and compliance test suites.

---

## [v1.7.4] — 2026-06-17

### Added
- Visual Code-Transformation Compliance Shield (Hero HUD) showing dynamic scores.
- Interactive Code-Integrity Minimap heatmap scrollbar.
- Sliding Grounded Audit Drawer panel with CDS mappings, SQL quirk settings, and differential sandbox query tester.
- Realistic ABAP OO / SQL Join test script balloon in workspace for pilot testing.

### Changed
- Improved landing page with visual compliance highlights and direct links to Methodology page.
- Admin identification via Custom Claims instead of hardcoded email addresses (patch-F-10).
- Firestore log level set to silent; transient stream errors handled cleanly at point-of-use (F-09).

---

## [v1.7.3] — 2026-06-16

### Added
- Standalone `/impressum` and `/datenschutz` legal route pages for SEO and GDPR compliance.
- Transformation Showroom with real end-to-end code examples.
- `/how-it-works` page with honest coverage matrix.
- Mobile-optimized comparison table with stacked card layout.

### Fixed
- JSON-LD structured data: removed duplicate schema, added static dates for Google Rich Results.
- Improved Transformation Showroom ABAP-Unit test with proper CDS Test Double pattern.
- Corrected Quick Answer heading hierarchy (h2 → semantic span badge).
- Removed Jira Integration placeholders from Solution Design page.
- Enhanced SAP API Hub mapping accuracy for financial tables (BSEG, BKPF).

---

## [v1.7.0] — 2026-06-01

### Added
- BPMN 2.0 business process blueprinting.
- Level 5 SOP narrative generation.
- RACI matrix auto-generation.
- Side-by-side code transformation view improvements.

---

## [v1.6.0] — 2026-05-15

### Added
- Live S/4HANA tenant connection (BYOT) with admin approval gate.
- Enhanced sandbox test runner with real-time TAP output.
- Confluence blueprint export format.
- Improved abapGit ZIP packaging with proper directory structure.

---

## [v1.5.0] — 2026-04-28

### Added
- **Initial public pilot release.**
- Core ABAP parser and AST extraction engine.
- SAP API Business Hub integration.
- Dual-target code generation (RAP + CAP Node.js).
- ABAP-Unit test class generation.
- Clean Core compliance scoring.
