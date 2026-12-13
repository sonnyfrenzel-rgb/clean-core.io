# Clean-Core.io — Architecture & Runbook

Deep reference for the platform. For the quick orientation read `CLAUDE.md`; for the security threat model read `SECURITY.md`; for the product/roadmap read `README.md`.

---

## 1. System overview

Clean-Core.io takes custom SAP ABAP from "nobody understands it" to an evidence-backed decision, aligned with SAP's Clean Core paradigm. Every project opens in its **workspace** (roadmap 3.0.1): the business process reconstructed from the code as BPMN leads (Business view), with an IT view and a Management view over the same facts, and the seven stages — process → design → code draft → tests → handover on one chain of evidence — as tools of that workspace. The pipeline is **deterministic-first, AI-second**: a static ABAP evidence engine (`lib/abap/`) produces the auditable facts, and Gemini only *narrates/transforms* on top of them. Every analysis is frozen into an immutable, HMAC-signed **Run**, which is the root of the trust/audit chain.

```
Upload ABAP ─▶ Deterministic Evidence Engine (lib/abap) ─▶ Run (immutable, signed)
                                                              │
        Gemini narrative / transformation ◀──────────────────┤
                                                              ▼
   Design ▶ Transformation ▶ Documentation ▶ Testing ▶ TCO ▶ Delivery
                                                              │
                                                     Audit Pack (signed ZIP) ▶ Verify
```

**Stack:** Next.js 15 App Router · React 19 · TypeScript strict · Tailwind v4 · Firebase (client SDK + Admin SDK) · Google Gemini (`@google/genai`). Node ≥ 22.8. Deploy: Google Cloud Run (`europe-west1`, project `cleancore-491216`).

---

## 2. Analyze, its three views, and the seven tools

**Since v3.5.0 every project opens in Analyze, in every view (AB-11).** `app/(app)/project/[projectId]/page.tsx` is no page any more: it redirects every address the workspace ever wrote — a bookmark, a mail, a stage's way back, a choice's link — to the place in Analyze (or, for `#costs`, the Economics tool) that holds its content, through one table, `WORKSPACE_PLACES` in `lib/workspace-redirect.ts` (`tests/workspace-redirect.spec.ts` checks every row). The fragment never reaches the server, so the redirect is the browser's. `workspaceBackHref` and the choice addresses (`lib/choice-addresses.ts`) send their places through the same table, so no way back takes the extra hop. `WorkspaceShell`, its view switch, its status fold and its coach marks (`CoachMarks`, `lib/coach-marks.ts`, `useCoachMarks`) are gone; "Show tips again" brings back the demo tour only. Views, layers and their labels stay in `lib/workspace-model.ts` for the demo workspace (`/demo/workspace`, `DemoWorkspaceShell`) and the redirect. Business, IT and Management are views only and never stored (CLAUDE.md).

**Analyze, IT is one page, code first (v3.5.0, AB-9, ADR-140; `components/analyze/AnalyzeIt.tsx`, rules in `lib/analyze-it.ts`).** The family frame: the answer card (the score and its band in one sentence, the two largest deductions as its "why" with their lines, where the figure comes from in one line and the rest behind *Details*, *Add evidence* and *Export*, four facets), the shared "On this page" bar, then two columns from 1100 px: *What moves the score*, *Look here first*, *Where in the program*, *Findings by kind*, *What it touches in SAP* (the findings route's `uses` through `itObjects`, with the program's own parts folded), the model summary and *Technical detail* (folded) in the main column; the route, *Not determined* with the project's one list of open questions (`#not-determined`), *Risks for a change* and the main sequence in the side column. *Technical detail* holds what the workspace's IT view held besides: the target profile with *Change target* (`#it-target-profile`), the route contract (`#it-route`), the signed run (`#it-trust`), where it touches SAP standard (`#standard`), the DDIC types and the rule register (`#business-rules`); an address that names one opens the fold (`FoldedSection` `revealOn`). Management is Analyze's third view (AB-10).

**Since v3.1.0 a project opens in Analyze, Business view (ADR-109, plan `docs/design/analyze-business-first-plan.md` AB-2).** `analyze/page.tsx` is one route with three views (`?view=`, read with `useLocationSearch`): Business — the default — renders `components/analyze/AnalyzeBusiness.tsx` (what the program does, the map from the signed run with the code on click beside it, and until v3.2.0 the First insights blocks and "Next step" below the map); Management renders `components/analyze/AnalyzeManagement.tsx` since 3.5.0 (AB-10, ADR-143: the decision read-only, Re-design as its one way on; the decision record and the findings read through `hooks/useProgramDecision.ts`); IT renders `AnalyzeIt` inside the score page's frame (`AnalyzeScorePage`, which also keeps a working address — `?reason=`, `?add=` — and the upload and start path of a project without source). **Re-design** (`app/(app)/project/[projectId]/redesign/page.tsx`, `components/redesign/RedesignPage.tsx`, model `lib/redesign.ts`, ADR-143) is the way on from Analyze: a read-only page that lists the six tools after Analyze in `PHASES` order with the program decision as step 2 (reusing `DecisionOptions` and `DecisionCard`, which write through the commands route), every state from `workflowSteps()` and the decision record, one primary action, nothing stored. Every "go on" link of Analyze (endings, the route card's decision, the start after a run, My workspace's tile actions) leads there; the tool row of Analyze groups the six tools under "Re-design ›". Until v3.5.0 the workspace route sent `/project/<id>` in Business, or with no view, to Analyze (`lib/analyze-entry.ts`); since v3.5.0 it sends every view there (above). The signed start run of a new project (ADR-072, `useStartRun`) is started by Analyze on a `?first=1` visit — the workspace starts none since v3.1.0; the starter examples and the own-code import open `/project/<id>/analyze?first=1`. `WorkspaceShell` draws IT and Management only (`ShellView`): its Business branch, the "Work from this process" hub (`WorkspaceHub`) and the "Your analysis is ready" line (`AnalysisReady`, ADR-090) are gone; the `#process-map` follower and the map's unsaved draft (held by the Analyze route, above its view switch) moved with the map. The first insights (`components/workspace/FirstLook.tsx`) render their end state only — the paced build-up (`FirstLookBuildUp`, `lib/first-look-buildup.ts`, `lib/first-look-excerpt.ts`) retired with AB-3. The demo opens the same way (O10): `app/(app)/demo/analyze/page.tsx` renders `components/demo/DemoAnalyzeBusiness.tsx` for Business (demo data, no model, no write, an account required like `/demo/workspace`) and the demo's Analyze stage for IT and Management; `/demo/workspace` keeps IT and Management and sends Business there; both read the demo's browser state through `lib/demo-workspace-state.ts`. The tool bar (`components/workspace/ToolBar.tsx`) leads from the workspace to the seven stages.

**Since v3.2.0 the Business page is complete (AB-4 – AB-7, ADR-116 – ADR-119).** The first insights and "Next step" below the map are gone. In their place: the walk-through runs on the page (a card beside the map on desktop, above it up to 1100 px; two endings and "What you can do next", held in the browser only — `cc.analyze.walked.<id>` holds `1`, no day); the text around the map (`lib/around-the-map.ts`: what the program does, how it runs, why it exists, who is involved, questions for the business, every sentence with its line); and two charts counted from the engine's facts on the map's own elements (`lib/process-fact-charts.ts`). Full screen (`components/process-map/ProcessFullScreen.tsx`) is a modal dialog (`aria-modal`, Tab kept inside, `components/cc/modal.ts`) with one bar, a side column and editing behind "Edit". The map and the parts around it talk through window events, not shared state: `lib/process-map-spotlight.ts` carries the drawn model and a chart row's spotlight, every message bound to its project. **A map re-read with its AI names is the same map:** `sameMapElements` (`lib/process-map-identity.ts`) compares element ids in order, so a re-read that changes only names keeps the tour's place and focus and a lit chart row — a new model replaces the old one directly instead of being announced as gone and then as new. An edit asked for on one project is held for that project and source (`components/process-map/ProcessMap.tsx`), so it never opens the editor on the next project the page shows.

**My workspace lists every project (v3.2.0, AB-14b, mockup `docs/roadmap/home-mockup-v2.html`).** The account's own rows come from `GET /api/workspace-rows` (`app/api/workspace-rows/route.ts`): Admin SDK, behind the second factor, rate-limited, refused for an inactive account, owner only (the query is on `userId`), at most 2,000 projects with `truncated` past that. Each project is read with its stored artefacts (§3), so the phase contract sees what it needs, and answered as one lean `HomeRow` (`lib/home-rows.ts`, `HOME_ROW_KEYS`): no source, no artefact, no model text; a project whose parts cannot be read is still listed. Shared projects are still read through the rules and go through the same `toHomeRow` in the browser. Search, filters and sort run over all rows in `components/workspace/WorkspaceListReport.tsx`; the status words come from `lib/home-status.ts`. A run started from a row goes through a confirmation dialog with its cost and model. The demo and the examples are two doors below the list.

Under `app/(app)/project/[projectId]/`, each stage is its own `page.tsx` (`'use client'`, `export const dynamic = 'force-dynamic'`), hydrated by `lib/project-loader.ts` and gated by `lib/run-guard.ts`:

| # | Stage | Route | Purpose |
|---|-------|-------|---------|
| 1 | Analyze | `analyze/` | Upload ABAP → run static evidence engine → code inventory + findings → create Run |
| 2 | Economics | `tco/` | The options of the program decision priced on the reader's own figures — one money model, `lib/cost-assumptions.ts`, answered first (`lib/economics-answer.ts`, `components/tco/EconomicsObjectPage.tsx`); second since ADR-128 (5), it prices the program decision before Design, which shows the priced range as its guard rail (`lib/economics-guard-rail.ts`) |
| 3 | Design | `design/` | Target architecture (RAP/CAP/…), topology, roadmap |
| 4 | Transformation | `transformation/` | Gemini-generated modern code |
| 5 | Documentation | `documentation/` | Process docs / BPMN |
| 6 | Testing | `testing/` | Test generation & sandbox execution against mocks; optional S/4 connection check — **tests against a tenant are locked** (`lib/locked-paths.ts`, SECURITY.md §7.1) |
| 7 | Delivery | `delivery/` | Final delivery + audit pack |

Downstream stages call `enforceActiveRun()` — missing Run redirects to Analyze. Legacy runs degrade gracefully via `lib/run-capabilities.ts` (shape detection → `LegacyRunBanner`).

**One phase contract — `lib/workflow-steps.ts`.** The order above, and each phase's state, come from `workflowSteps(project)` and nowhere else. The tools bar (`components/workspace/ToolBar.tsx`, under every stage header — it replaced the stepper and the rail with roadmap 3.0.1), the workspace's status line, the "My workspace" row and the delivery page all render it; none keeps its own list or numbering. Each phase is `empty`, `partial` (something exists that is not yet the phase's evidence — a staged source, an unconfirmed design, generated tests with no run on record, the cost model), `done`, or `stale` (built for a source that is no longer the one under analysis — see §3, source change). Rules worth knowing before changing it:

- **`project.status` is not read.** It is a client-writable label; the dashboard used to turn "tests generated" into "Testing & QA (85%)" from it. Every state derives from an artefact or a verdict.
- **Testing is done only when every case carries `Passed`.** `Simulated`, `Not run`, `Pending` and absent are not passes. The testing page shows a run's verdicts on screen but does not store them, so in practice Testing — and therefore Delivery — stays `partial`; a stored, attributable run is E07-F02's receipt, not a client write.
- **Economics is `done` only when stored figures price every option** (`economicsProgress`, the comparison alone since ADR-128 (2) removed the demonstration forecast), and never proven (CR-23 / E12-F02). `workflowSummary().next` names it right after Analyze and passes over it once a later tool holds a record (`economicsPassedOver`, ADR-128 (5)), so "continue" never parks a reader who went on without it.
- The tool bar shows state, not position: being on Testing says nothing about Design. `tests/workflow-phases-guard.spec.ts` holds this, including a rendered check that dashboard, tool bar and delivery agree on a test draft.

**What each stage reads, writes, requires and does when something fails** is the preservation register — `docs/PRESERVATION-REGISTER.md` (the reasoning and the limits) and `docs/registers/preservation-register.json` (the same thing field by field, with one seeded reference case per stage). `tests/preservation-register.spec.ts` re-derives all of it from the code, so a stage that gains or loses a field, a guard or a blocker fails the suite. Roadmap step 1.1; it is what step 3.0.3 re-runs against the rebuilt workspace.

**My workspace (`/dashboard`, 3.3.0, ADR-123).** One projects query (plus the shared-with-me list), nothing per tile. A new account sees the two products, Analyse and Re-design (`components/workspace/HomeFirstView.tsx`). A returning account sees Next step, the count tiles and the program tiles (`components/workspace/WorkspaceTiles.tsx`, model `lib/workspace-tiles.ts`); the table is its list mode, and only that mode reads levels and rules per row (`hooks/useWorkspaceRowFacts.ts`). What a tile shows beyond the project document comes from the **project summary** (`lib/project-summary.ts`): the map's top level as compact geometry, its element count, the derived rules, and the active run's score and recommendation. Only the Admin SDK writes it: `POST /api/runs/create` after the signed transaction, `POST /api/projects/{id}/process-revisions` for a saved drawing (map fields only), and the one-off `scripts/backfill-project-summary.ts`. It is on no client allowlist of `firestore.rules`. It is bound to the active run by `runId` and is never part of a run, an audit pack or an export. The page loads no bpmn-js: thumbnails are drawn from the geometry as inline SVG by React, and nothing stored is ever injected as markup.

---

## 3. The trust chain (server-authoritative)

This is the platform's core differentiator — keep it intact when editing.

- **Run creation** — `app/api/runs/create/route.ts`: canonical-JSON serialization + HMAC signature (a key derived from `AUDIT_SIGNING_KEY` for runs, `signatureScheme` in the signed payload since 3.0.21; older runs verify with the key itself). Stored at `projects/{id}/runs/{runId}`, immutable.
- **Run enforcement** — `lib/run-guard.ts`: `hasActiveRun` / `enforceActiveRun`.
- **Hydration** — `lib/project-loader.ts`: `loadProjectAndHydrate` merges project doc + active run subdoc, and the large artefacts kept beside the project (next point).
- **Large artefacts in documents of their own** (roadmap 3.0.14, item 9) — `generatedCode`, `documentation`, `businessDocumentation` and `testCases` live at `projects/{id}/artefacts/{field}-{n}` (a value larger than one document is split over several parts; the project document keeps only the index `artefactStore`: revision and part count per field). Admin SDK only: `firestore.rules` has no match for the collection, so no browser reads or writes it — no rules change. Server: `lib/project-artefact-store.ts` (`withStoredArtefacts` to read, inside the caller's transaction where it has one; `planArtefactWrite` + `writeArtefactParts` to write, in the transaction the writer already runs, so every compare-and-swap holds; the project document is written on every artefact write, so its update time still moves). Browser: `lib/project-artefacts-client.ts` reads through `GET /api/projects/{id}/artefacts` (owner and invited reader) and writes the Documentation and Testing stages' artefacts through `POST` of the same route (`lib/project-artefact-writes.ts`, the preconditions the browser transactions held). A project stored before 3.0.14 keeps its fields inline and loads unchanged; an inline value always wins over the parts. The values are stored as they were, so every digest over them (source-change record, test-run subject, generation token) is unchanged, and the signed half of an audit pack never read them. `recursiveDelete` on the project takes the parts along.
- **Source change → stale artefacts** (E01-F01-US02) — when `runs/create` sees the source digest change, it writes, in the same batch as the `activeRunId` switch, `auditMetadata.sourceChange`: the digests of design, code, tests (without verdicts) and docs, and the sign-off timestamp, as they stood. Anything still carrying its recorded digest is stale until regenerated; `staleness()` / `generationBlockers()` / `handoverBlockers()` in `lib/workflow-steps.ts` read it, and `lib/artefact-digest.ts` (sync SHA-256, no imports) is shared by writer and readers so they cannot hash differently. `audit-pack/create` returns **409** with `blockers: ['source-changed' | 'sign-off-stale']`. No rules change was needed — `auditMetadata` is server-only. Not a tamper-evident chain (that is E01-F02).
- **Display-only mirrors, written after the signed transaction** (v3.2.0; AB-14c data, ADR-123 (5)) — once the run is committed, `runs/create` writes two keys onto the project document through the Admin SDK: `inShort` (`lib/project-in-short.ts` / `lib/project-in-short-server.ts`: the engine's "What this program does", each sentence with its line, no model) and `summary` (`lib/project-summary.ts` / `lib/project-summary-server.ts`: the map's thumbnail as geometry, its size, the rules, score and recommendation; its map is refreshed when a drawing is saved through `process-revisions`, and `scripts/backfill-project-summary.ts` gives older projects one from their signed run). Both are bound to the run by `runId` and read back only for the active run; neither is part of the run, its signature or the audit pack, and nothing downstream may treat them as evidence. A failure to write them fails nothing. Neither key is on a client allowlist of `firestore.rules`; the rules carry only the summary's type line (deployed with the 3.2.0 rules). Since v3.5.0 the Continue card on My workspace shows them: `HomeRow.inShort` carries the stored sentences of the active run, read in the browser through the engine-free `lib/project-in-short-read.ts`, and the miniature is the tile's own `summary.mapThumb`.
- **Audit pack** — `lib/audit-pack.ts` / `lib/audit-pack-verify.ts`: build/verify signed ZIP (SHA-256 manifest + HMAC-SHA256 under a key derived from `AUDIT_SIGNING_KEY` for manifests — `lib/pack-signature.ts`, older packs keep verifying — plus Ed25519 when `AUDIT_SIGNING_PRIVATE_KEY` is set; the public keys, retired ones included, are published at `/.well-known/clean-core-io-signing.json`, so `scripts/verify-pack.mjs` can verify a pack offline without a secret). Sign endpoint validates that the requested run is the active run (409) and has a valid `runHash` (422). Three-tier verify status: `authentic` → `integrity-only` → `failed`. A delivery package (`lib/delivery-package-verify.ts`, `scripts/verify-pack.mjs --package`) is built in the browser and covered by no signature: checked against an authentic pack, its best verdict is `names-signed-run` — consistent with its own manifest, which names the pack's run and signed source digest — never that its files come from the run.

- **The signing key** — `lib/audit-signing-key.ts` (`getAuditSigningKey`) is the accessor every signing and verifying route uses, with **no fallback** and a 32-character minimum; `/api/health` only checks that the variable is present. If the variable is unset or too short, the routes that sign or verify return 500 — in every environment, not only when `NODE_ENV === 'production'`. Until v2.7.2 a constant committed to this public repository stood in for it, and `/api/export/verify` honoured that constant too, so any instance running without the variable would certify a forged pack as genuine. `tests/signing-key-guard.spec.ts` keeps it out. Local development needs the variable in `.env.local`; the Playwright run gets a throwaway value from `playwright.config.ts`.

**Invariant:** the client must never be able to forge run binding or supply signed content. When touching runs/audit/sign/verify, preserve server-side validation and re-read `docs/codex-audit-v119.md` + `docs/WEEK2_AUDIT_INTEGRITY_PLAN.md`.

---

## 4. The ABAP evidence engine (`lib/abap/`, ~24 files)

Deterministic, no LLM. Runs synchronously so results can be replayed as the Evidence Sweep overlay during the Gemini call.

- `evidence-model.ts` — core `buildAbapEvidence`, `EvidenceKind`/`EvidenceFinding` taxonomy.
- `coverage.ts` — `assessCoverage`, returned on the report as `coverage`. Records what the detectors did **not** judge (file I/O, local `CALL FUNCTION`, dynamic invocation, classic `WRITE` lists, macros, runtime-generated code) with line anchors. Deliberately beside `findings` and never inside it: an unassessed construct is a limit of the question, not a defect. Without it an empty finding list is indistinguishable from a clean program — which is how two starter examples came to be presented as spotless while calling BAPIs and writing files.
- `code-assessment.ts` — `extractCodeInventory`, `extractDataCoupling`, complexity/criticality scoring, standard-table → CDS/API map.
- Parsers: `declaration-parser.ts` (tokenizer), `select-parser.ts`, `sql-model.ts`, `sql-quirk-rules.ts`, `complex-join-findings.ts`, `findings-detector.ts`, `result-diff.ts`.
- `extensibility-router.ts` — `routeExtensibility` decides RAP (in-app) vs CAP (side-by-side) track. A write to the customer's own Z-table is **not** on its own a reason to leave the stack: in SAP Cloud ERP Private (formerly SAP S/4HANA Cloud Private Edition) that is the developer-extensibility case (Dictionary object + RAP business object, on-stack), and only Public Edition's strict SaaS model routes custom persistence Side-by-Side. The rule therefore reads `deploymentModel`, not the finding. `components/ArchitectSignOff.tsx` states the same rule for the reader, and `tests/extensibility-route-guard.spec.ts` fails if the two drift apart.
- Object-oriented programs as business processes (roadmap 3.1.0, AB-15a, gated from engine 3.1.0): `state-machine.ts` (pure) reads a status workflow — a field whose own name says status/state, its moves (assignments or a `set_status`-style setter), where each comes from (an enclosing or guarding status check, or every caller's status arm), the other checks and the authority checks before it — and counts it only with two moves to two values, a condition reading the field and at least one move from a stated value. `technical-methods.ts` (pure) names constructor, getters/setters and show/display/output methods. `plain-language.ts` says a move beside its routine ("Approve (Submitted → Approved)", "Set status to Approved"); `lib/bpmn/model.ts` (`readsObjects`) folds technical method steps like a lock and lifts an entry that only calls one method so that method's content is the first level. Round 2 (13.11.2026): where one routine runs the workflow as a decision over a command (a `CASE` or `IF` chain over an operand that is not the status, with moves in at least two arms of two commands), `state-machine.ts` also reads that command workflow and its check-only arms, and a scenario driver (a routine with no decision of its own that sends the command at least twice with literal command values); guards and role checks inside an arm guard only that arm. `plain-language.ts` names each arm as the move (`PlainLabels.workflow`), and `lib/bpmn/model.ts` (`readWorkflow`) wraps each moving arm into one step with its checks one level down, folds a decision whose arms all meet at one element, and lets the workflow plane replace a driver's band of the top plane, the driver's steps folded onto the start with their lines. A command written as a code names nothing and stays as drawn. Neither module is read by the skeleton's node kinds, the rules, a run or the audit pack. Decision: ADR-112.
- Object orientation, part 2, and the engine readings of 3.2.0 (gated from `ENGINE_READS_320_FROM`, `engine-reads-320-gate.ts`; ADR-120, ADR-135): a call the source cannot resolve statically names its candidates, and each implementation no other call reaches is a beginning of its own (`method-resolution.ts`, `process-skeleton.ts`). `class-hierarchy.ts` (pure, AB-15b) resolves an interface or class reference to the program's own implementations from the type the source writes — the declaration in the routine or event block of the call, a factory's return type, the line type of a table of references in a loop, interface composition, inheritance. An `ABSTRACT` class is never the object's class, a type the source does not define changes nothing, and nothing is narrowed by the classes the source instantiates. One implementation is the call's target; a *typed* call with two to four is drawn as alternatives (a gateway plus one call activity per class); more, or a call matched by the method name alone, stays the opaque call that lists its candidates. The same gate covers two evidence readings that change signed findings: a credential assigned from a backtick literal, a string template (read by a small scanner, embedded expressions included) or literals joined by `&&`/`&` is redacted whole, and a function-module name copied into a variable stops counting once it is overwritten on the straight line. A run signed earlier keeps what it signed: whatever rebuilds a map passes the run's engine version (`engineVersionOfProject`, `skeletonReadFor`). The engine review recommends that this be the last reading with a gate file of its own.
- Engine readings of 3.3.0 (gated from `ENGINE_READS_330_FROM`, `engine-reads-330-gate.ts`; engine review ER-01/ER-02), both in the evidence engine: `tokenize` (`declaration-parser.ts`, option `multiLineTemplates`) carries the literal state across lines for its comment scan, so a template's embedded expression may span lines without a `"` in the template text ending the line; `buildAbapEvidence` passes the same option to `readTableDependencies` and `assessCoverage`, whose statement indices must agree with its own. `dynamic-call-resolution.ts` (pure) reads a dynamic `CALL FUNCTION name` as the call of the module the source closes it to — a constant, a `DATA … VALUE` named nowhere else, a literal or constant assigned on the straight line right before — and the catalog, the module detectors and the coverage (`resolvedCalls`) treat it as the literal call. The other callers of `tokenize`, `readTableDependencies` and `assessCoverage` (class parser, data coupling, review tasks, workspace) keep the earlier cut.
- OO resolver: `class-model.ts` / `class-model-resolver.ts` — linearizes inheritance (MRO), maps constructors/interface aliases before LLM to prevent structure hallucination.
- Usage import: `usage-*.ts` — SCMON/UPL/ST03N parsing + `usage-privacy.ts` (pseudonymization). Since v2.9.7 (E03-F02) the importer **declares** the date format (`UsageDateLocale`) and the monitoring window; dates are built from their parts (`parseUsageDate`, never `new Date(text)`), bad rows go to `report.quarantined` with row and reason, and `UsageUpload` shows a preview and stores only on confirm. A zero count is `dormant` only across a declared window ≥ `RETIREMENT_WINDOW_DAYS` (394); otherwise `unobserved` → quadrant `unknown`. The join refuses mixed sources. The report must stay free of `undefined` — the Firestore client refuses it and the save used to fail silently.
- Catalog: `catalog-service.ts` (`getMergedCatalogVersion`, `MERGED_TABLE_MAP`), `sap-api-catalog.ts`, `cds-catalog.ts`, `cloudification-repo.ts`, `support-matrix.ts`. Refresh via `npm run sync:catalog` (single release) or `npm run sync:catalog:all`.

### 4.1 The two catalog files, and why both

SAP's [Cloudification Repository](https://github.com/SAP/abap-atc-cr-cv-s4hc) ships two schemas, and the engine syncs both into `lib/abap/generated/`:

| Artifact | Source | formatVersion | Entries | States |
|---|---|---|---|---|
| `cloudification-repo.latest.json` | `objectReleaseInfoLatest.json` | 1 | 25,467 | `released`, `deprecated`, `notToBeReleased` |
| `cloudification-repo.classifications-sap.json` | `objectClassifications_SAP.json` | 2 | 8,977 | `classicAPI`, `noAPI` |

They are **near-disjoint** — 216 keys overlap — so the second file is additional coverage, not a restatement. Together they classify **34,228** objects (both files checked against SAP on 2026-12-03: the release file unchanged since its 2026-09-15 content, the classifications grown from 8,600 to 8,977 with SAP's updates of 12.11. and 18.11.2026 — before that 8,587 to 8,600 on 2026-10-01; before 2026-09-15 the release file dated from 2026-07-01 and the total was 32,103).

Two things about the second file are easy to get wrong:

- **FUGR rows name the function GROUP in `tadirObjName` and the function MODULE in `objectKey`.** Custom code calls the module (`CALL FUNCTION 'BAPI_…'`), so `normalizeClassificationFile()` indexes FUGR rows by `objectKey` and everything else by `tadirObjName`. Indexing all rows the same way would file 5,246 entries under a name nothing looks up.
- **`released` beats `classicAPI`** on the 190 overlapping objects. Reversed, released (level A) objects would be silently downgraded to B.

`scripts/sync-cloudification-repo.ts` dispatches on the registry entry (`CLASSIFICATION_RELEASES`) rather than sniffing the payload, and throws on a shape mismatch — a half-parsed catalog would produce confidently wrong grades.

Since 13.12.2026 (owner decision) every file of one sync is fetched at **one upstream commit** (`CR_COMMIT`, resolved once per workflow run with `--resolve-commit`) and the commit is written into each artifact's `meta.commit` with the content. A file the registry names that SAP no longer serves stops the run with the file and the commit in the message (`UpstreamFileMissing`) — nothing is written, nothing is silently dropped. SAP's rename of "BTP ABAP Environment" to "BAIP ABAP Environment" (commit `b59b7b98`, 23.11.2026) touched only the viewer; no synced file moved. `sync:catalog:all` syncs what the build ships (`SHIPPED_CATALOG_SNAPSHOTS`), not `btp-latest`.

Two more parts of the repository are synced since then:

| Artifact | Source | Entries | Read by |
|---|---|---|---|
| `cloudification-repo.pce-2025-2.json` | `objectReleaseInfo_PCE2025_2.json` (2025 FPS02, pinned) | 15,580 | a Private Edition target naming 2025 FPS02, like `pce-2025-1`/`-0`/`pce-2023-3` (`catalog-snapshots.ts`) |
| `cloudification-repo.classifications-partner.json` | `src/partner/objectClassifications_<NS>.json`, 30 files | 1,409 (1,227 `classicAPI`, 183 `noAPI`, at `b59b7b98`) | only lookups that pass `{ partner: true }`: `/api/abcd-classify`, the IT findings, the MCP tools |

**Partner classifications are the partner's statement, never SAP's.** A partner generates its file for its own namespace (SAP Note 3630552, report `SYCM_API_CLASSIFICATION_MANAGR`) and SAP merges it. The normalizer keeps only entries inside the file's own namespace (`/EBY/` for `objectClassifications_EBY.json`; dropped names go to `meta.files[].rejected` — one at `b59b7b98`, `//IXBX/CL_SWAG`). The layer answers only where both SAP files are silent (the sets are disjoint, namespaces included), grades by the same rule (`classicAPI` → B, `noAPI` → D, provenance `catalog`), keeps `isSapObject` false, and attaches `partnerClassification` (namespace, file, commit) to the grade, which every surface prints as "partner classification" (`lib/abap/partner-classification.ts`). The census and `/method/levels` count SAP's two files only. Before engine 3.5.8 the evidence engine does not read it; from 3.5.8 (`ENGINE_READS_358_FROM`, owner decision 13.12.2026) it does: a local `CALL FUNCTION` of, or a class reference to, an object a partner's file lists becomes an `unreleased-api` / `unreleased-class` finding (`noAPI`) or a `classic-api` finding (`classicAPI`), and the coverage answers the call with `file: 'partner'` — every sentence names the partner that owns the namespace, the file and its commit, never SAP. A namespaced table a partner's file lists is named as the partner's in the table finding's detail. The file is registered in one place, `lib/abap/partner-registration.ts`, which the engine imports itself, so the evidence does not depend on which module loaded it first. Runs of an earlier engine and their frozen digests are unchanged.

### 4.2 Clean core Level A–D, and their provenance

`abcd-classification.ts` is deliberately **dependency-free**: the panel that renders grades is a client component, and importing the catalog there would ship ~4 MB of JSON to the browser. The lookup therefore lives in `catalog-service.ts` (server-only) and the pure grading functions live in `abcd-classification.ts`.

The rule is versioned with the engine (`LevelRuleOptions`, `levelRuleFor` in `catalog-service.ts`): a run's engine version reads the rule of that engine, a surface with no run (catalog pages, `/method/levels`, the census) the release's own (`APP_VERSION`). The engine passes its rule to every lookup it makes, so a signed run keeps its levels and findings.

| SAP state | Level before engine 3.5.8 | Level from engine 3.5.8 | `provenance` |
|---|---|---|---|
| `released` | A | A | `catalog` |
| `classicAPI` | B | B | `catalog` |
| `deprecated` + successor | C | A (keeps its classification, FAQ QG3) | `catalog` |
| `deprecated` without successor | D | A | `catalog` |
| `notToBeReleased` + `classicAPI` | D | B (the classification decides, as SAP's check asks it first) | `catalog` |
| `notToBeReleased` alone | D | C (internal object not classified as classic API, Note 3578329) | `catalog` |
| `noAPI` (also beside `notToBeReleased`) | D | D | `catalog` |
| SAP object in neither file | C | C | `catalog-residual` |
| customer Z/Y object | — falls back to `gradeFromCoupling` / `gradeFromInventory` | same | `heuristic` |

From engine 3.5.8 (`ENGINE_READS_358_FROM`, owner decisions of 13.12.2026, the (c) rows of `docs/design/abcd-vs-atc.md` §8): the level of a **step or program** written in classic ABAP is at most B (`codeLevel`; SAP's rendition of Note 3761018 and the level concept FAQ QC1/QC3 — level A is decided by the ABAP language version), while each object keeps its own grade; the Level A–D overlay of the map says so in its mark ("· classic ABAP, at most B") and its note. The engine reports a deprecated object it reads as one `deprecated-api` finding (Info, no score points, "deprecated, successor X"); a class listed `notToBeReleased` + `classicAPI` is a `classic-api` finding instead of `unreleased-class`; an internal function module's `unreleased-api` finding is Medium; and the BAdI, batch input and exit findings word the technology's level by Note 3578329 (kernel-based BAdI A, batch input B through the BDC framework / C as a session, SD/LE user exits and VOFM B or D by Note 3589866).

From engine 3.5.9 (`ENGINE_READS_359_FROM`, `engine-reads-359-gate.ts`) three readings keep an uncertainty instead of reading it away: a write through a dynamic name the source does not close no longer turns an established read into "Read/Write" in the data coupling (`possibleWriteOf`/`possibleReadOf`, risk at least Medium while a write is possible); a material coverage gap (`MATERIAL_COVERAGE_GAPS` in `coverage.ts`: every gap except classic list output, which reads or writes no SAP object) caps both tracks at "Partially Compatible" and names what was not assessed; and a Public Edition target is offered no wrapper in the router's rationale or in the `classic-api`, `unreleased-api` and `unreleased-class` recommendations. Without a gate, because no signed field reads it: `hasNoReleasedApiPath` is SAP's verdict only — a curated mapping (KONV, COBK) no longer removes an object from `NO_PATH_OBJECTS`, and who names a successor stays with `primarySuccessor`.

The `catalog-residual` case is not a guess: "SAP internal objects, not classified or intended for customer use" is what the clean core level concept defines level C to be.

**The use moves the level in three places** (`gradeFromSapStatesForUse`, published as the access table on `/method/levels`, held by `tests/level-rule-page-guard.spec.ts`). The table above answers for the *name*; the analysis also knows how the code touches a data object:

| Object and use | Level |
|---|---|
| `notToBeReleased` (classic file silent), read or referenced as a type | C (before engine 3.5.8; from 3.5.8 the object is C by its name and the row moves nothing) |
| SAP object, written directly (INSERT / UPDATE / MODIFY / DELETE, `FROM TABLE`, a resolved dynamic name, ADBC) | D, whatever the object's own level (ADR-062, codex code-engine-05) |
| customer Z/Y table, read or written | B (`own-object`) |

Where the use moves the letter, `objectGrade` keeps the object's own level beside it ("written directly, which makes it D; the object on its own is C"). A `write` reaches the rule only from a direct database statement (`readTableDependencies`): EML (`MODIFY ENTITIES`) and `DELETE DATASET` are not table writes, a BAPI or class is a call graded by its name, and a possible-only dynamic target (R26) is graded by its name (`couplingUse`). The rule fingerprint (`level-rule-version.ts`) is a hash over every input the rule distinguishes, so this change moved it by itself; the demo release record carries it.

Client surfaces receive resolved grades, never the maps:

- Server components (`/catalog/[object]`, `/sap-clean-core-object-classification`) call `gradeSapObject()` / `getPublishedGradeDistribution()` directly.
- The client `AbcdClassificationPanel` posts object names to **`/api/abcd-classify`** (auth-gated, read-only, max 500 objects) and renders heuristic grades until the lookup lands, so a slow or failed call never blanks the panel.

**The grade (Level A–D) is deliberately excluded from the signed audit pack.** It is an orientation aid, not evidence; a wrong grade must never become signed material. Every surface that shows a grade repeats this.

The ATC severity per level is stored as `atcReading`. Since 13.12.2026 it has a source: SAP's rendition of Note 3761018 (v3) in SAP's clean core skills (`SAP/ai-skills-library`, row `ccs-atc-priority-levels` in `lib/sap-reference-citations.ts`) — a Classic ABAP object is level B, C or D by its worst finding of the three clean core checks (priority 3, 2, 1), and level A is decided by the ABAP language version, not by the absence of findings. Cite it as SAP's rendition of the note, not as the note.

Since 3.0.13 every catalog grade also carries what SAP's clean core ATC check ("Usage of APIs", Note 3565942) is *expected* to report for that object — `expectedAtcMessage()`, said apart from the grade ("ATC expected: classic API (CLSSIC) · priority 3 (information)", or "ATC: not determined" where no public source says; message codes, table reads and writes and deprecated objects since 13.12.2026, `docs/design/abcd-vs-atc.md` §8). It derives no grade. Where the two disagree (an object that is `notToBeReleased` and `classicAPI`: our D, ATC's classic API), `docs/design/abcd-vs-atc.md` records the research, the owner decision list for §9 No. 18 and a manual test recipe.

### 4.3 Enhancement and modification detection

The clean core level concept turns on *which extension technology* was used, which is also what SAP's ATC check "Allowed Enhancement Technologies" examines. Two evidence kinds cover it:

- `enhancement` — `ENHANCEMENT`, `ENHANCEMENT-POINT`, `ENHANCEMENT-SECTION` (level D technologies, High severity); `GET`/`CALL BADI` and `CL_EXITHANDLER=>GET_INSTANCE` (level B, Low severity — an SAP-provided extension point must not be penalised like a modification).
- `own-enhancement-point` (from engine 3.0.13) — an `ENHANCEMENT-POINT`/`-SECTION` declared in a program of the customer namespace for spots of the customer namespace: it enhances no SAP object, so it is not level D and costs no points; on-stack rework only, since ABAP Cloud has no enhancement points (`isOwnEnhancementPoint`, `lib/abap/engine-rules.ts`).
- `modification` — `*{ INSERT|REPLACE|DELETE` markers, Critical.

**Modification markers are full-line comments, which `tokenize()` drops by design** (`declaration-parser.ts`). They are matched against the raw source in a separate pass after the statement loop. Removing that pass makes the most severe clean core violation invisible to the engine — `tests/enhancement-detection.spec.ts` guards it.

---

## 5. Security & secrets

Full detail in `SECURITY.md`. Key points for day-to-day work:

- **AI keys never client-side** — model calls go through `app/api/gemini/route.ts` (`lib/gemini.ts`); the only other server-side call is the own-key check in `/api/secrets/gemini/test`.
- **Auth** — mutating API routes require a verified Firebase ID token via `lib/firebase-admin.ts` (`verifyRequestAuth`). Admin routes add `verifyAdminRequest()` — the `admin` custom claim, with a withdrawn claim stripped in `verifyRequestAuth` — and privileged actions add `assertAdminStepUp` (recent sign-in + second factor on the token).
- **Encryption** — S/4HANA creds AES-256-GCM at rest (`lib/s4-credentials.ts`, `S4_ENCRYPTION_KEY`), server-only Firestore collection `s4_credentials/{uid}` (`allow read, write: if false`). Every route that reaches a tenant asks `assertS4TenantAccess` — approval **and**, since 18.09.2026, an enrolled second factor (`s4AccessRequiresEnrolment`, `lib/mfa-gate.ts`; the admin claim does not exempt) — and `assertMfaSatisfied` for the factor on the token. The enrolment check is skipped only under the Firebase emulator, which cannot enrol TOTP; the decision is a pure function and tested without it. The own-key routes (`/api/secrets/gemini*`) require enrolment the same way via `assertMfaSatisfied(…, { requireEnrolment: byokRequiresEnrolment })`; every other MFA-gated route keeps the conditional gate (decision 18.09.2026, `tests/s4-mfa-enrolment-guard.spec.ts`). **There are no MFA backup codes** — roadmap 0.13 replaced the application-level TOTP with Firebase's own factor and deleted the codes, the pepper and `lib/mfa.ts` with it; a lost authenticator is recovered out of band via `scripts/mfa-reset.ts` (`SECURITY.md` §3.5). This line claimed peppered backup codes hashed in a module that no longer exists, and `/trust` repeated the claim to the public until 22.09.2026.
- **SSRF** — multi-layer defense on S/4 connectivity (HTTPS-only, DNS re-check, `S4_HOST_ALLOWLIST`, metadata-endpoint block, redirect validation).
- **CSP / headers** — `middleware.ts` (CSP, documented Firebase Sign-In exceptions) + `next.config.mjs` (HSTS, X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy, and a `default-src 'none'` CSP on `/api/*`). `script-src` still carries `'unsafe-inline'` (SECURITY.md §13.6). HTML sanitized via `lib/sanitize-html.ts` (dompurify).
- **Firestore rules** — `firestore.rules` freezes privileged fields (`isAdmin`, `tier`, quota counters); tested by `tests/firestore-rules.spec.ts`. Rules are deployed by hand, never by CI.
- **Erasure marker** (v3.2.0, SEC-2026-979/-980) — an ID token stays valid for up to an hour after the sign-in is deleted. The erasure (`deleteUserDataAndAccount`, `lib/firebase-admin.ts`) therefore writes `erased_accounts/{uid}` in the batch that deletes the profile; it holds only `expiresAt` (two hours, `ERASED_MARKER_MS`), and the profile's create rule refuses while it holds (`erasedRecently()`). Without a profile `accountActive()` keeps every other write shut, so the remaining token cannot bring the account back. Admin SDK only; a TTL policy on `expiresAt` removes it (`docs/DATA-RETENTION.md`).
- **Browser storage register** (v3.2.0) — `lib/storage-keys.ts` lists every `localStorage`/`sessionStorage` key the app writes, with area, purpose, lifetime, who causes it and whether privacy policy section 7 names it; `tests/storage-keys-register.spec.ts` follows every `setItem`/`removeItem` to its key and fails on an unregistered, unresolvable or unused key and on a disagreement with section 7. Before sign-in nothing is written: the stale-build reload guard (`lib/stale-build.ts`) uses session storage only in a signed-in browser and the Navigation Timing record otherwise.
- **Usage report** (v3.2.0) — the weekly snapshot in `usage_reports` holds only the figures privacy policy 1.3 names (`usageReportSnapshot`, `lib/usage-report.ts`), no per-account figure, and carries `expiresAt` 24 months after its week, for a TTL policy; mail opens and clicks are not recorded (`lib/mail-status.ts`). Details in `docs/DATA-RETENTION.md`.
- **Env vars** — template in `.env.example`; runtime secrets injected as Cloud Run env vars per environment. `run-tests` does not execute generated tests itself: it sends them to the isolated runner service (`runner/`, roadmap 8.9 — service account without roles, no secrets, internal ingress, egress through a VPC without NAT; `RUNNER_URL`), checks the file hashes the runner reports, and fails closed without a runner outside an emulator build. The execution core (esbuild + Node Permission Model, temp-dir-scoped FS, minimal env, module and network guards, time/output limits) is `lib/test-sandbox/`, shared by the runner and the emulator-only local path. Live test execution against a tenant is **locked** (`LIVE_TEST_EXECUTION` in `lib/locked-paths.ts`, gate G0:R0, SECURITY.md §7.1); behind the lock a live run goes to the live runner with a short-lived capability, and the credential proxy `/api/s4-proxy` adds the tenant credentials per request. The old switch `S4_TEST_RUNNER_EGRESS_ENFORCED` is gone.

Required secrets: `GEMINI_API_KEY`, `RESEND_API_KEY`, `S4_ENCRYPTION_KEY`, `BYOK_ENCRYPTION_KEY` (own model keys, 3.0.13 — its own versioned AES-256-GCM key in `lib/byok-key.ts`, no fallback to and no read path through `S4_ENCRYPTION_KEY`; the deploy stops when it is missing or not 32 bytes), `PILOT_APPROVAL_SECRET`, `AUDIT_SIGNING_KEY`, `S4_HOST_ALLOWLIST`, `RATE_LIMIT_PEPPER` (no fallback; every rate-limited route fails without it), `RESEND_WEBHOOK_SECRET` (the delivery webhook answers 503 without it). Optional: `AUDIT_SIGNING_PRIVATE_KEY`, `AUDIT_SIGNING_PUBLIC_KEYS_RETIRED`. The deploy job asserts only `AUDIT_SIGNING_KEY`, `S4_HOST_ALLOWLIST` and `BYOK_ENCRYPTION_KEY` (32 bytes).

`MFA_BACKUP_CODE_PEPPER` stood in that list and is **not** required: since roadmap 0.13 no file under `lib/` or `app/` reads it. Since 02.10.2026 (owner decision) it is gone from the deploy, `.env.example`, `playwright.config.ts` and the UX review's throwaway keys too, and `tests/ui-hardening-b88c77b.spec.ts` fails if any of them names it again. The value still set on an already-deployed revision is inert; removing it from the service and the repository secret is an operator step.

---

### 5.1 Two invariants that are easy to break by copy-paste

**MFA is a server-side control, and since roadmap 0.13 the factor is Firebase's.**
Firebase Auth issues no ID token before an enrolled second factor is resolved, and
the token it then issues names the factor (`firebase.sign_in_second_factor`). The
gate is `assertMfaSatisfied` on the server, which rejects a first-factor token from
an `mfaEnabled` account; the decision is the pure `lib/mfa-gate.ts`. Every route
that mints, mutates or destroys evidence must call it (or the stronger
`assertMfaStepUp` / `assertAdminStepUp`, which also want the sign-in to be recent).
Recording an enrolment (`/api/mfa/enrolled`) cannot require the factor — the session
that enrols predates it — and `tests/mfa-coverage-guard.spec.ts` lists both sides
explicitly so a new route forces a decision. What this replaced — an application-level
TOTP whose prompt was a React state change after the password had produced a session,
backed by an `mfa_session` cookie the rules never saw — is gone with its routes,
libraries and collections (SECURITY.md §3.5).

**The S/4 credential vault is all-or-nothing.** `resolveS4Connection()` in
`lib/s4-credentials.ts` owns this: if a request asks for stored credentials the
whole connection identity comes from storage and body overrides are ignored;
otherwise storage is not read at all. Merging field by field —
`url: body.url ?? stored?.url` beside `password: body.password ?? stored?.password`
— let a request keep the vault password and redirect it to a URL of its own. The
SSRF allowlist narrows that but is a config value, not a code invariant.

### 5.2 Registration is automatic; consent and status are not

There is no administrator approval on signup. A browser writes `users/{uid}` as
`status: 'pending'` — the create rule pins that value and rejects anything else —
and then calls `POST /api/account/register`, which is the only thing that can
move an account to `approved`. Automatic is not the same as client-decided: the
decision is still made by the server, so a Firestore write cannot mint an active
account.

`activateAccount()` (`lib/firebase-admin.ts`) runs once per account, in a
transaction, and refuses anything that is not `pending` or that already carries
`activatedAt`. That guard is what makes revocation stick — `adminRevokeUser`
now writes `status: 'suspended'` rather than pushing the account back to
`pending`, which self-service activation would silently have undone.

**Consent is written by the server or not at all.** `termsVersionAccepted` and
`termsAcceptedAt` used to sit in `userClientCreateKeys()`, so a browser recorded
its own Terms acceptance with its own clock and nothing behind it. Both fields
are out of that allowlist; `lib/consent.ts` is the single writer, appending to
`consent_events` (server-only, `allow read, write: if false`) and mirroring the
version onto the profile through the Admin SDK. `POST /api/consent` (re-consent)
and `POST /api/account/register` (signup) both go through it.

One consequence worth knowing: `components/UserOnboarding.tsx` must stay mounted
in `app/(app)/layout.tsx`. A first Google sign-in deliberately creates no profile
— a popup asks for nothing, so there is no agreement to record — and that modal
is where the name and both agreements are collected. It went unmounted for a
while, and the auto-provisioning branch that filled the gap produced accounts
with no consent record and no way to give one.

Registration sends exactly two mails, both built from `lib/welcome-email.ts` and
`lib/admin-signup-email.ts`: one to the new user (first-run guide + the security
answers their IT department will ask for) and one to `info@clean-core.io` that
carries no privileged action — no approve link, no token in a URL.
`tests/registration-flow-guard.spec.ts` holds all of this in place.

### 5.3 A signature that is never checked is decoration

`runs/create` hashes the run over a canonical serialisation and signs the hash.
`audit-pack/create` used to confirm that `runHash` was a non-empty string and
then sign a manifest attesting to it — it never recomputed the hash and never
verified the HMAC. A run altered after creation therefore came back out as a
validly signed pack over the altered content, the signature laundering the change
rather than catching it.

`lib/run-signature.ts` owns the canonicaliser, `computeRunHash`, `signRunHash`
and `verifyRunIntegrity`, and both routes use it. That is the point of the
module: **the verifier has to rebuild the payload the way the producer built it.**
Two implementations of "canonical" drift, and a verification that drifts is a
verification that passes.

Two rules follow, and both are guarded by `tests/run-integrity-guard.spec.ts`:

- **Evidence comes from the run, never from the project.** `worklist` and
  `extensibilityRoute` were both in the client-writable update allowlist in
  `firestore.rules` (both are server-only since: `worklist` from 3.0.6,
  `extensibilityRoute` from 3.0.7), and the pack read them from the project in preference to the
  run. The owner could delete an inconvenient finding and have the pack sign the
  edited version as bound to the immutable run. Those two were plugged first; the
  rest of the project document — target architecture, sign-off, approver, override
  reason, name — kept flowing into signed files through `{ ...projectData,
  ...runData }` until roadmap 0.12 (2026-09-16). Now `lib/audit-pack-build.ts`
  builds the signed generators' input from a named list of run fields, and the
  owner's statements go into `07-user-attested.md`: listed under `attested` in
  `manifest.json`, its **name** bound into the manifest hash
  (`lib/audit-pack-canonical.ts`, shared by issuer and web verifier). Its
  **contents** were deliberately unhashed until 17.09.2026 — and that let anyone
  holding a genuine pack rewrite the sign-off while every verifier still called
  the pack authentic (QA full review of a19945ef01dc). Manifest version 3 binds
  the file's SHA-256 as well: which self-declaration was sealed is a fact about
  the archive, and nobody vouches for whether it is true. Both verifiers show it
  as "user-attested · sealed, not confirmed" — a pack from version 2 keeps the
  older, weaker label, "not covered by the signature", because that is what its
  format supports. A pack sealed with the file and opened without it fails.
  Version 3 also binds `version` and `generatedAt`, and refuses a manifest whose
  paths carry `:` `;` or `,`: the concatenated form is only canonical if one
  string can come from one manifest, and unescaped separators in a path let two
  file lists produce the same signed bytes. That refusal applies to version-2
  packs too, so the hole is closed for packs already delivered; their canonical
  bytes are otherwise untouched and they still verify. The run's signed `worklist` holds findings only — the
  narrative's `gaps` are model text and reach the project's interactive worklist,
  not the signature. `tests/audit-pack-signed-input.spec.ts` changes every
  client-writable field and asserts that no signed byte moves.
- **`success` means authentic.** `verifyAuditPack` returned true for anything
  internally consistent, including a ZIP anyone can assemble with `signed: false`.
  Local checksum consistency is a real fact and keeps its own field,
  `integrityValid`; it is not the same claim.

### 5.4 Re-enrolment is not enrolment

MFA setup cannot require the factor it is about to create — which is why
`/api/mfa/enrolled` sits in the `MUST_NOT_GATE` half of
`tests/mfa-coverage-guard.spec.ts`. With Firebase's factor the enrolment itself
happens in the browser against Firebase Auth; the route only reads back that the
factor exists and records the flag. Removing the factor (`/api/mfa/disable`) is the
one action that needs the stronger step-up: a fresh sign-in that ran the factor.

The distinction is the factor in Firebase Auth, not the route. `/api/mfa/disable`
reads the account's factors through the Admin SDK and applies `assertMfaStepUp`
only when one exists. Two systems and no transaction: the factor is removed
first (a failure changes nothing), the flag second (a failure leaves a flag
without a factor, which every gate refuses). That over-strict state is what the
same route clears without a step-up: nothing is left that a first-factor token
could remove. No compensating write, because one that can itself fail is where
a factor with the gate off would come from. The enrolment record is idempotent for
the mirror case: the Settings page calls `/api/mfa/enrolled` again whenever
Firebase Auth shows a factor the profile does not know (SECURITY.md, section 3.5).

### 5.5 Consent is what the server knows, not what the caller says

`lib/consent.ts` is the single writer of `consent_events`, and it takes no
version and no document hash from its caller. Both used to arrive in the request
body and go straight into the append-only row, so an authenticated caller could
state acceptance of a privacy document this server never served. A consent record
whose contents the consenting party chooses is not evidence of consent. `locale`
is the one field a caller still supplies, because it describes the reader rather
than claiming what they accepted.

### 5.6 Provenance survives the trip to the screen

`MERGED_TABLE_MAP` is two layers: SAP's published release data
(`confidence: 'sap-official'`) and a hand-curated field-level mapping
(`'curated'`), with the curated layer winning. Both are useful; only one is a
lookup. `evidence-model.ts` used to flatten them into `'Catalog Match'` and stamp
SAP's catalog version alongside, and two UI sites went further and relabelled
`'Verified'` as `'Catalog Match'` on screen — so a hand-written pairing read as a
citation. `VBAK -> API_SALES_ORDER_SRV` was presented as SAP's answer when SAP's
answer is `I_SALESDOCUMENT`.

`replacementProvenance()` maps the two apart, and the catalog version rides only
on a genuine lookup. `bucketOf` accepts both as settled, because "we can point
you at a released successor" is true of both — an inference (`'Candidate'`,
`'Needs Validation'`) still is not.

### 5.7 Computed output has to look computed

The landing benefit card is the visible half of the same rule. It carries prose
and it carries figures recomputed from a file in this repository, and for a
product selling auditability a reader must be able to tell them apart without
reading every word. There is exactly one dark region on that card and it is the
evidence — numbers, bar, object roll-call in monospace. The prose stays light.
`tests/benefit-card-guard.spec.ts` fails if a second dark region appears.

The same rule, stated as a prohibition, is why the "Differential Sandbox Tester"
was deleted rather than relabelled: a screen may not report a verification it did
not perform. `tests/fabricated-verification-guard.spec.ts` additionally forbids
any `setTimeout` in the transformation view from writing to `signedOffIds` —
naming the shape, not just the string.

### 5.8 A 200 from the mailer is not a delivered mail

`POST https://api.resend.com/emails` returning 200 means the message was queued.
The platform logged that as "Sent" and learned nothing afterwards, so a welcome
mail quarantined by a corporate filter and one that reached an inbox produced
identical logs. The whole registration flow hangs on that single message, and
thirty community accounts were onboarded without anyone being able to say
whether it arrived — which is a plausible explanation for how little the
platform was used.

`POST /api/webhooks/resend` closes it. Three things about that route are
deliberate:

- **It is unauthenticated, and the signature is the authentication.** Resend
  cannot carry a Firebase token. Verification is Svix-style HMAC over
  `${svix-id}.${svix-timestamp}.${raw body}` with a five-minute replay window,
  implemented in `lib/email-events.ts` rather than pulled in as a dependency.
- **Without `RESEND_WEBHOOK_SECRET` it answers 503.** An endpoint that writes to
  Firestore on anyone's say-so is worse than no endpoint, so the missing-config
  case refuses rather than degrades.
- **It answers 2xx for payloads it does not understand.** A webhook that returns
  an error is retried, and retrying an event nobody will ever handle is noise on
  both sides. Bounces and complaints additionally get a log line of their own,
  because those are the cases somebody has to act on.

Two things follow on the sending side. The Resend message id is recorded at send
time (`recordEmailSent`) — without it a later event cannot be joined to the send.
And every outgoing mail carries a plain-text alternative and a `reply_to` that
exists: `team@` and `system@clean-core.io` are sending identities, not mailboxes
at the provider, so a reply to either bounced while the welcome mail was asking
the reader to reply.

`email_events` is server-only in `firestore.rules`, and since 3.0.21 it holds
the recipient address and the subject only as keyed hashes
(`lib/email-event-hashing.ts`). Which is why the verdict does not stay there: the welcome
mail's send record keeps the `uid`, and a delivery event mirrors its status onto
`registration_requests/{uid}`, where the admin console already reads. An account
created and never used now looks different from one whose first-run guide sat in
a quarantine. `email.sent` deliberately produces no badge — that is the state
the platform always had, and it is the one that meant nothing.

**What makes it a delivered mail.** Sending goes through Resend, which is Amazon
SES underneath in `eu-west-1`. Verified against `8.8.8.8` and against production
on 2026-09-01; re-check it the same way rather than from memory, because every
one of these is a DNS record somebody can move:

| | |
|---|---|
| SPF `clean-core.io` | `v=spf1 include:amazonses.com ~all` |
| DKIM | selector `resend._domainkey`, 1024-bit (Resend's default) |
| DMARC | `p=reject; rua=mailto:dmarc@clean-core.io; fo=1` |
| Return-Path | `send.clean-core.io`, own SPF + MX `feedback-smtp.eu-west-1.amazonses.com` → SPF alignment under relaxed DMARC |
| Inbound MX | `smtpin.rzone.de` (Strato) |

The `RESEND_API_KEY` is **send-only**: `GET /domains` answers `401
restricted_api_key`, so the provider's own domain settings cannot be read from a
script. DNS and a received message are the only evidence available, which matters
for one setting in particular — if Resend's click tracking is ever enabled for the
domain it rewrites every `href` to a tracking host, and nothing in this repository
would notice. The survey's design depends on the opposite: the URL *is* the vote.

**Bulk mail has rules transactional mail does not**, and `scripts/send-survey.ts`
plus `lib/survey/invite-email.ts` are where they are met:

- RFC 8058 — `List-Unsubscribe` *and* `List-Unsubscribe-Post`, with
  `POST /api/unsubscribe` answering `200` even on a bad token. A non-2xx there is
  read by the provider as a broken unsubscribe and costs more than the failed
  opt-out.
- A postal address in **both** parts. `lib/welcome-email.ts` always carried one and
  the survey template did not, which is the wrong way round: the welcome mail is
  transactional and the survey is bulk, and bulk is the category the rule is
  written for.
- The text part says what the HTML part says. One that quietly drops the
  unsubscribe link is worse than the HTML part for exactly the reader most likely
  to be on it, and a filter comparing the two sees a mismatch.
- **Resend allows two requests a second.** A loop that awaits one send and starts
  the next runs at four to eight from a CI runner. A `429` that is logged and
  skipped is a recipient who is never contacted while the run still reports
  success — so the send paces itself (700 ms), retries `429` and `5xx` three
  times, and exits non-zero if anyone is left behind.

**A GET must never record anything.** Corporate mail gateways pre-fetch every link
in a message. `/api/survey/vote` answers `405` to GET for that reason, and the
answer tapped in the mail is submitted by script from the landing page — a gateway
does not run scripts, so it never gets past the page. The page does stamp
`linkFetchedAt` on arrival, which is not a vote and is never counted as one: "the
link was fetched and nobody ever answered" describes a mail that reached an
organisation and stopped at its perimeter.

### 5.9 Never substitute a figure for a measurement

`|| <number>` on a value the product measured turns "we do not know" into
something a customer will quote. The delivery handover once read `|| 10` tests
and `|| 92` % coverage under a green tick. Say "not generated" / "not determined"
instead, and let the status icon follow the fact. Product defaults (the free
tier's 5 transformations) are configuration and are fine.
`tests/no-fabricated-figures.spec.ts` guards the known sites.

---

## 6. Testing

- Config: `playwright.config.ts` — chromium, `baseURL localhost:3000`, forces emulator env (`NEXT_PUBLIC_USE_FIREBASE_EMULATOR=true`, auth `127.0.0.1:9099`, firestore `127.0.0.1:8080`), suppresses real emails (`RESEND_API_KEY=''`).
- Emulators: `firebase.json` (auth 9099 + firestore 8080, UI off), rules from `firestore.rules`. Seed admin via `tests/helpers/admin-seed.ts`.
- Run: start emulators (`firebase emulators:start --only auth,firestore`), then `npx playwright test`.
- Key specs: `full-pipeline.spec.ts`, `trust-chain-e2e.spec.ts`, `evidence-engine-v118.spec.ts`, `firestore-rules.spec.ts`, `security-compliance.spec.ts`, `audit-compliance-v181.spec.ts`, `version-drift-guard.spec.ts`, `support-matrix-drift.spec.ts`. See `docs/testing.md`.

---

## 7. Build & deploy (CI/CD)

`.github/workflows/deploy.yml` ("Secure CI/CD Pipeline"), triggers on push to `dev` / `release` / `main`:

1. **validate** — lint → `npm run build` (fails on any TS/ESLint error) → type check → Playwright against emulator → QE report; **security** — `npm audit --omit=dev --audit-level=high`. Both gate everything below.
2. **deploy-runner** (only when `RUNNER_DEPLOY_ENABLED` is `true`) — one runner image, deployed as `clean-core-runner[-dev]` and `clean-core-runner-live[-dev]`: `--ingress=internal`, service account `clean-core-runner` without roles, network `runner-net` (subnets `runner-mock` / `runner-live`, no NAT), no secrets (SECURITY.md §7).
3. **deploy** — OIDC Workload Identity to GCP `cleancore-491216`, `gcloud run deploy` from source (`europe-west1`, 2 GiB / 2 CPU, service account `clean-core-run`). With `APP_VPC_SUBNET` set the app is attached to its own network (`APP_VPC_NETWORK`, today `app-net` / `app-run-egress`) with `--vpc-egress=private-ranges-only` so it can reach the internal runners; `runner-net` is refused, and without the subnet the deploy passes `--clear-network`. Guards assert the emulator flag never leaks and required secrets exist.
4. **Newest commit wins** — each push runs the pipeline on its own, so a run whose validate job is slower could reach its deploy after a newer commit shipped. As the last step before every Cloud Run deploy (both runners and the app) the job reads the branch head from the remote and deploys only if it is still its own commit; a superseded run skips the deploy with a notice and stays green, an unreadable head stops the job. There is deliberately no `concurrency:` group: GitHub keeps one pending run per group and cancels it when a later one queues — by queue time, not by commit — so an older run could cancel a newer one's waiting deploy. Rollback is `gcloud run services update-traffic` to an earlier revision, not a re-run of an old workflow run (the check refuses that). `tests/deploy-order-guard.spec.ts` pins both.
5. **smoke-production** (main only, and only when this run deployed) — `node scripts/qa/smoke.mjs --target production` checks the revision just put live with the dev smoke's checks (`scripts/qa/lib/smoke.mjs`): `/api/health` reports the pushed commit and its deep probe is ok, landing, sign-in (`/?auth=signin`) and the public pages answer with their security headers and build assets, and `/.well-known/clean-core-io-signing.json` holds one active Ed25519 key. GETs only — no sign-in, write, mail or model call. Not checked: the runner self-test (admin with step-up only) and the rendered sign-in dialog (no browser). The result is sealed (`QA_REVIEW_KEY`, artifact `prod-smoke-<sha>-<attempt>`); a failure turns the run red and the summary names the rollback below. It never rolls back itself and holds no Google credential. Details: `docs/QA-REVIEW-LOOP.md` §11.

**Rollback (production).** A decision, never automatic. Read the sealed smoke result first (`gh run download <run-id> -n prod-smoke-<sha>-<attempt> -D .qa-review/prod`, then `node scripts/qa/smoke.mjs --open .qa-review/prod/prod-smoke.enc.json`), then:

```bash
gcloud run revisions list --service=clean-core --region=europe-west1 --project=cleancore-491216 --limit=5
gcloud run services update-traffic clean-core --to-revisions=<previous>=100 --region=europe-west1 --project=cleancore-491216
```

After the fix ships, confirm traffic follows the new revision (`gcloud run services describe clean-core …`) and lift the pin with `--to-latest` if it does not. For dev, the same with `clean-core-dev`.

| Branch | Service | URL |
|--------|---------|-----|
| `main` | `clean-core` | https://clean-core.io |
| `release` | **retired 2026-08-31** | the deploy job stops with an error on this branch |
| `dev` | `clean-core-dev` | https://dev.clean-core.io — **no A record**, see below |

> **There are two environments, not three.** `clean-core-test` was deleted on
> 2026-08-31. Its serving revision dated from 2026-07-26 and `origin/release` had
> not moved since 2026-06-09, so it was a publicly reachable copy of the June
> application, missing six of the seven secrets. Deploying `release` as configured
> would have recreated it pointing at a hostname with no A record, against a
> Firestore database still in us-west1 carrying the `freeTierLimited` cap that took
> the platform down on 19 August — so the pipeline now fails that branch loudly
> rather than rebuilding three broken things. Restoring the lane means a
> europe-west1 database, a working domain mapping, and putting the service name
> back in `.github/workflows/deploy.yml`.
>
> `dev.clean-core.io` exists in the zone and points at nothing (NODATA against
> 8.8.8.8, re-checked 2026-08-31). Until the Cloud Run domain mapping and the CNAME
> at Strato are restored, reach it at
> `https://clean-core-dev-qcevuoi3uq-ew.a.run.app`. A deploy that "isn't visible on
> dev" is usually this, not the deploy.

Each env has its own `NEXT_PUBLIC_FIRESTORE_DB_ID`. `firebase.json` has **no** hosting deploy, and there is no `vercel.json` (removed 2026-09-16: it declared every route publicly cacheable and served nothing on Cloud Run). Second workflow `sync-catalog.yml` refreshes the SAP catalog.

---

## 8. Diagnostics / log runbook

CI (repo `sonnyfrenzel-rgb/clean-core.io`):
```bash
gh run list -L 10
gh run view <run-id> --log-failed     # only failed steps
gh run watch <run-id>                  # follow a live run
```

Cloud Run runtime (project `cleancore-491216`):
```bash
gcloud run services list --region=europe-west1
gcloud logging read \
  'resource.type=cloud_run_revision AND resource.labels.service_name="clean-core" AND severity>=WARNING' \
  --limit=50 --freshness=1h --format='table(timestamp,severity,textPayload)'
gcloud builds list --limit=10
```
Switch `service_name` to `clean-core-dev`, or to `clean-core-runner[-live][-dev]` for the test runners.

---

## 9. Conventions cheat-sheet

- Path alias `@/*` → repo root.
- No global state lib / no React Context — component-local state + Firestore via `getDb()` and `useUserProfile`.
- Naming: components `PascalCase.tsx`, hooks `useX.ts`, lib kebab-case, routes `route.ts`, pages `page.tsx`, stage folders lowercase verbs.
- Styling: Tailwind v4 + `clsx`/`tailwind-merge` (`lib/utils.ts`); light theme only — there is no dark mode since 1.6 (`tests/dark-mode-guard.spec.ts`); icons `lucide-react`, diagrams `mermaid`/`@xyflow/react`, charts `recharts`, animation `motion`.
- `lib/version.ts` (`APP_VERSION`, `APP_RELEASE_DATE`) drives sitemap `lastModified` and drift-guard tests — keep it in sync on release.

## 10. Public content surface (the Clean Core guide)

`/clean-core-explained` is a long-form explainer that exists to be forwarded — it
is the top of the funnel, not a product page. Three properties matter when
changing it.

**Content is data, not markup.** `lib/clean-core-guide.ts` (parts, chapters,
notes, tables, FAQ) and `lib/clean-core-capabilities.ts` (the seven stages with
benefit / effort / *where it stops*, plus Honest Scope) are the single source.
The visible text and the `Article` + `FAQPage` JSON-LD are generated from the
same objects, so a correction cannot land in one and miss the other. Edit the
data module, never the page.

**There are two renderers over that data.**

| Route | Purpose | Notes |
|---|---|---|
| `app/(app)/clean-core-explained/page.tsx` | The web version | Hero, share bar, CTAs; indexed, canonical, in the sitemap |
| `app/clean-core-explained-print/page.tsx` | The paper version | Cover, page breaks, ink-frugal; **noindex**, outside `(app)` so it inherits no shell |

The print route is a second renderer rather than a print stylesheet because the
web version leads with things that have no place in a forwarded document.

**The PDF is a committed build artefact.**

```bash
npm run build:guide-pdf              # renders the print route via Chromium → public/clean-core-explained.pdf
npm run build:guide-pdf -- --check   # no browser: is the committed PDF still current?
```

It is not generated per request: a headless Chromium in the Cloud Run image
would cost hundreds of megabytes to produce a document that changes monthly.
The price of that choice is silent drift — content edited, website current,
forwarded PDF still saying the old thing — so the generator writes a hash of its
source files to `public/clean-core-explained.pdf.sha256` and `--check` compares
against it. **After any edit to the two data modules or the print page,
regenerate the PDF and commit it.** The check is not wired into CI yet (see
`docs/BACKLOG.md`).

**Print pagination, if you touch the CSS.** Never put `break-inside: avoid` on a
`.chapter` — several are taller than an A4 text block, so the rule cannot be
honoured and the fragmenter strands the preceding page nearly blank. Keep
`avoid` for small units only (headings, notes, figures, table rows, definition
rows, capability cards) and use `break-after: avoid` to keep headings attached
to what follows. To verify a change, measure each `.part` against the 979px page
box with print media emulated; every part should either fit a page or leave a
tail above ~60%.

## 11. Gotchas

- Local Node is v20.x but the project requires ≥22.8 (CI/Cloud Run use 22). Bump local Node for parity.
- Builds fail on any TS/ESLint error (`ignoreBuildErrors: false`).
- Ignore for code work: `scratch/`, `tmp/`, `dist/` (stray gitignored build artifact — the project is web-only, no desktop/Electron app), committed `*-debug.log`.
