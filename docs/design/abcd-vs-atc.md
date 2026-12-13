# Clean core level A–D against what ATC reports

Roadmap 3.0.13, row "Level C/D against what ATC reports" (owner decision 14.10.2026).
Status: research done 14.10.2026 from public sources only; **not yet verified in an SAP
system**. Section 7 is the recipe for that. Section 8 (13.12.2026) adds SAP's clean core
skills — SAP's own renditions of the notes behind the login — row by row; rows marked *(8)*
below changed with it. Grades changed twice, each behind an engine-version gate: the
customer's own enhancement point (section 4, engine 3.0.13) and the four (c) rows of
section 8, adopted on the owner's decisions of 13.12.2026 ("follow SAP") from engine 3.5.8
(`lib/abap/engine-reads-358-gate.ts`, section 8 "Built in 3.5.8").

## 1. The question

Our grade (`lib/abap/abcd-classification.ts`, `docs/ARCHITECTURE.md` §4.2) merges SAP's two
Cloudification Repository files. The customer's own tool is the ABAP Test Cockpit with the
clean core check variant. Where the two disagree, a reader who runs ATC sees our "Level D"
next to an ATC information message and stops trusting either. The row asks: what does the
clean core ATC check report for each state, and where does our grade differ?

## 2. What the public sources say

How the research was done: web search snippets, SAP's GitHub repositories
([SAP/abap-atc-cr-cv-s4hc](https://github.com/SAP/abap-atc-cr-cv-s4hc),
[SAP/project-kernseife](https://github.com/SAP/project-kernseife)) and public blogs. SAP Help,
the SAP API Business Hub and the Fiori apps library were **not** fetched (their terms forbid
automated access); SAP notes are behind a login and were not read — what is said about Note
3565942 comes from secondary sources. Certainty: **high** = SAP's own public artifact says it;
**medium** = two or more independent secondary sources agree; **low** = one secondary source or
an inference.

| Topic | Finding | Certainty | Source |
|---|---|---|---|
| The check | SAP Note 3565942 brings the clean core checks "Usage of APIs" and "Allowed Enhancement Technologies" (check object `SYCM_USAGE_OF_APIS`, class `CL_YCM_CC_CHECK_API_USAGE`); they read `objectClassifications_SAP.json`. *(8)* A third check counts toward the level: "Critical Statements" (`CL_CI_TEST_CRITICAL_STATEMENTS`). | high | repository README of SAP/abap-atc-cr-cv-s4hc; Kernseife source (subclass of `CL_YCM_CC_CHECK_API_USAGE`); SAP's rendition of Note 3761018 v3 and SAP's ATC dashboard script (`IN_SCOPE_CHECKS`) @e2f5d450 |
| Variant | The variant is `ABAP_CLEAN_CORE_DEVELOPMENT`; shipped on SAP BTP ABAP environment and S/4HANA 2025 FPS01+, by note on 2023. A further note analyser (3627152) is recommended on 2023. | medium | [saptechnicalguru.com](https://www.saptechnicalguru.com/abap-clean-core-development/), [SAP PRESS blog](https://blog.sap-press.com/configuring-the-abap-test-cockpit-and-transport-gate-in-sap-s4hana) |
| Level ↔ priority | The level of an object is the highest ATC priority it triggers: priority 3 (information) = B, priority 2 (warning) = C, priority 1 (error) = D. *(8)* **No finding is not A**: a Classic ABAP object without findings is level B; level A is decided by the ABAP language version (ABAP for Cloud Development, ABAP for Key Users). | high *(8)* | SAP's rendition of Note 3761018 v3 and of the level concept FAQ (QC1, QC3) @e2f5d450; before: SAP Learning course snippet, [community member blog](https://community.sap.com/t5/technology-blog-posts-by-members/clean-core-levels-a-d-how-to-classify-your-custom-abap-and-what-to-do-with/ba-p/14437956) |
| States of the classification file | `classicAPI`, `noAPI`, and — in the schema, not yet in the data — `internalAPI`. Labels `remote-enabled`, `transactional-consistent`. | high | [`schema/classicAPI-schema.json`](https://github.com/SAP/abap-atc-cr-cv-s4hc/blob/main/schema/classicAPI-schema.json) |
| Classification first | The check asks the classification file first; the release file (`objectReleaseInfo…`) only answers *released* (no message) and *deprecated*. Everything else falls through. | medium | Kernseife's override of `evaluate_message_code` mirrors that order (inference from SAP-authored code, not SAP's own class) |
| Unclassified SAP object | Reported as **"Usage of internal API"** (message code `INTRNL` *(8)*), which makes the object level **C**. | medium → high *(8)* | GitHub issue [#90](https://github.com/SAP/abap-atc-cr-cv-s4hc/issues/90) (a classic API wrongly reported as internal API "rates … Level C instead of … Level B"); SAP KBA 3707815 snippet names the message "Usage of Internal API" |
| Classic API | Reported as information (priority 3) → B (message code `CLSSIC` *(8)*); a "transactional-consistent classic API" message exists. Classic BAdI interfaces are reported as classic API (title of Note 3637929). | medium → high *(8)* | level ↔ priority mapping above; KBA 3707815 snippet |
| noAPI | Error (priority 1) → D. | medium | software-heroes.com level article; level ↔ priority mapping |
| Deprecated | A message code `deprecated` exists in the check. *(8)* Its priority is **information (priority 3)** after Note 3638292 "Set Finding Priority of Deprecated APIs to Information" (a title in the prerequisite list of Note 3758771 — not the note itself); the code with a successor is `DPRCTD_SUC`, and SAP's dashboard leaves it out of the debt score. SAP's level concept FAQ (QG3): a deprecated released object keeps its classification. | medium *(8)*; before: low (one community post: priority 2) | Kernseife source (`message_codes-deprecated`); community thread snippet |
| Tables | The check has separate message codes for reading an SAP table (`SELECT`), updating it (`UPDATE`), and using it in a CDS view (`DB_TAB_CDS`); a table used only as a type falls through to the classification. *(8)* SAP's ATC dashboard reads `SELECT` and `DB_TAB_CDS` as warnings (priority 2) and `UPDATE` as an error (priority 1). Type use: still **not determined**. Kernseife's own matrix rates read C, update D, type use B. | medium *(8)*; type use low | Kernseife `evaluate_tabl_message_code`, `defaultSetup.json` |
| Object types | The standard check skips data elements (`get_allowed_usage_object_types`); Kernseife adds `PROG`, which suggests the standard list may not cover programs. *(8)* SAP's ATC dashboard names a message code `SBMT_PROG` ("SUBMIT program"), so `SUBMIT` of an SAP program can draw a message; its priority is **not determined**. | low | community snippet; Kernseife source |
| Enhancements | "Allowed Enhancement Technologies" accepts only BAdIs at present; enhancement implementations and modifications are reported. Whether an `ENHANCEMENT-POINT` declared in the customer's own program is reported: **not found**. | medium / not found | software-heroes.com; no source on own points |

## 3. Our grade next to the expected ATC message, state by state

The column "Our level" is the rule before engine 3.5.8; where engine 3.5.8 changed it, the
new level follows the arrow (section 8, "Built in 3.5.8").

| State (release file / classification file) | Our level | ATC expected | Agree? |
|---|---|---|---|
| released / — | A | no finding | yes |
| released / classicAPI (158 objects) | A | no finding (released is asked first) | yes |
| — / classicAPI | B | classic API (`CLSSIC`) · priority 3 | yes |
| — / noAPI | D | noAPI · priority 1 | yes |
| SAP object in neither file (incl. `REUSE_ALV_GRID_DISPLAY`) | C (residual) | internal API (`INTRNL`) · priority 2 | yes |
| **notToBeReleased / classicAPI** (31 in `latest`, 21 in `pce-latest`; e.g. `CL_HTTP_UTILITY`, `CL_BCS`) | **D** → **B** from 3.5.8 | classic API · priority 3 → **B** | from 3.5.8 yes |
| **notToBeReleased / —**, called or named (not a table use) | **D** → **C** from 3.5.8 | internal API · priority 2 → **C** | from 3.5.8 yes |
| notToBeReleased / —, table read | C (since 2.11) | *(8)* `SELECT` (or `INTRNL` for a view) · priority 2 | **yes** |
| notToBeReleased / —, type use | C (since 2.11) | not determined | open |
| SAP object written directly (internal: notToBeReleased or in neither file) | D | *(8)* `UPDATE` · priority 1 | **yes** |
| released or classic SAP table written directly | D | not determined | open |
| deprecated with successor / — | C → A from 3.5.8 (keeps its classification, FAQ QG3) | *(8)* deprecated (`DPRCTD_SUC`) · priority 3 | from 3.5.8 the object's grade follows QG3; code using it is at most B as classic ABAP |
| deprecated without successor / — | D → A from 3.5.8 | *(8)* deprecated · priority 3 | as above |
| deprecated / classicAPI (1: `IF_AUNIT_CONSTANTS`) | C → A from 3.5.8 | classic API · priority 3 → B (classification first) | as above |
| `notToBeReleasedStable` (262 in the PCE files) | **not determined** (state not mapped) | not determined | open — see decision 5 |
| SAP program in `SUBMIT` (no file lists programs) | C (residual) | *(8)* `SBMT_PROG` exists; priority not determined | open |

Two further answers the row asked for:

- **Forms.** `SSF_FUNCTION_MODULE_NAME`, `OPEN_FORM`, `WRITE_FORM`, `CLOSE_FORM`,
  `FP_JOB_OPEN` and `FP_FUNCTION_MODULE_NAME` are **in** the classification file as
  `classicAPI` (level B) — the row's premise that they are absent and graded C by the
  residual rule is wrong for them. Only `REUSE_ALV_GRID_DISPLAY` (and the other `REUSE_ALV_*`
  modules) is absent and residual C; `CL_SALV_TABLE` and `CL_GUI_ALV_GRID` are classicAPI.
- **C1 vs C2.** The release file we sync carries only the state, no release contract; its
  *released* means usable in ABAP Cloud on the same system (C1). Remote use (C2) is a separate
  contract the file does not state; the classification file's `remote-enabled` label means
  RFC-enabled, which is classic. A text search of `lib/` found no place that reads *released*
  as remotely usable.
- **User and customer exits.** Neither file lists exits (no `CMOD`/`SMOD` objects, no user exit
  forms); a user exit is code inside an SAP include, which "Allowed Enhancement Technologies"
  would see as a modification-type enhancement (inference). Since 3.0.13 the engine reports how
  much logic stands in each exit (`hook-implementation`, section 5).

## 4. Implemented now (3.0.13)

1. **The expected ATC message stands next to every catalog grade** —
   `expectedAtcMessage()` in `lib/abap/abcd-classification.ts`, shown in the per-object table
   of the analysis ("ATC expected: classic API · priority 3 (information)" or
   "ATC: not determined") and on every `/catalog/<object>` page. It derives nothing; the level
   rule's fingerprint does not move. Where section 2 has no source, it says "not determined".
2. **The customer's own enhancement point is no longer level D** (suspected defect,
   confirmed by reading the code: every `ENHANCEMENT-POINT`/`-SECTION` became an `enhancement`
   finding, level D, 12 score points, whatever program it stood in). From engine 3.0.13
   (`PRECISION_FIXES_FROM`) a point declared in a program of the customer namespace, for spots
   that are all in the customer namespace, is `own-enhancement-point`: Low, no score points,
   on-stack rework only (ABAP Cloud has no enhancement points). A point for an SAP spot, in an
   SAP program, or in a source that does not name its program stays level D. Signed runs keep
   theirs. Benchmark: no case has one (no change).

No grade of section 3 was changed.

## 5. The four small engine rules (roadmap row "Four small engine rules")

All from engine 3.0.13, none costs score points or chooses the route (`lib/abap/engine-rules.ts`,
`tests/engine-rules-3013.spec.ts`): `system-time` (sy-datum/sy-uzeit compared, used for a
deadline, stored, or `JOB_CLOSE` with a start date), `hook-implementation` (statements in the
hook, delegated to a class yes/no — also in the route rationale), `form-output` (SAPscript,
Smart Forms, Adobe Forms; output management as an optional item), `abap-proxy` (regenerated,
not transported; the retire question).

## 6. Decisions for the owner (§9 No. 18, put again)

Each is a grade change, engine-version gated if taken; signed runs keep their grade.
**Decisions 1–4 were taken on 13.12.2026 ("follow SAP") and are built from engine 3.5.8**
(section 8, "Built in 3.5.8"); for decision 3 SAP's FAQ QG3 settled the alternative: a
deprecated object keeps its classification (A), not B. 5–7 stay open.

| # | Case | Today | Proposal | Why |
|---|---|---|---|---|
| 1 | notToBeReleased + classicAPI (31/21 objects) | D | **B**, with the ABAP Cloud successor shown beside it | ATC is expected to report classic API (priority 3); D contradicts the customer's tool. The cloud view keeps saying "not for ABAP Cloud". *(8)* SAP's rendition of Note 3578329 keeps D for not-recommended technologies and calls "internal SAP objects not classified as classic API" C — a classic API is not D there. |
| 2 | notToBeReleased alone, called or named | D | **C** | ATC is expected to report internal API (priority 2). Reads and type uses are already C. *(8)* Same rendition: internal objects are C. |
| 3 | deprecated with / without successor | C / D | *(8)* **B for both** (a deprecated released object keeps its classification), or keep until verified | *(8)* SAP's FAQ (QG3): a deprecated released object keeps its classification; Note 3638292's title: deprecated findings at priority 3. D for "deprecated without successor" contradicts both. |
| 4 | deprecated + classicAPI (1 object) | C | B if decision 1 is B | same precedence as decision 1. |
| 5 | `notToBeReleasedStable` (PCE files, 262 objects) | not determined | **C** ("stable" internal object) — or keep not determined until SAP documents the state | the state is unmapped today, so a Private Edition target shows "not determined" for 262 objects. |
| 6 | SAP table used only as a type | C | **B** after verification | Kernseife (SAP-authored) rates type use B; ATC priority not found. |
| 7 | `SUBMIT` of an SAP program no file lists | C (residual) | keep C, ATC line "not determined" | *(8)* the check has a `SUBMIT` message code (`SBMT_PROG`); its priority is still unknown. |
| 8 | Legend text "D · Priority 1 · error" | per level | keep, it is the documented level ↔ priority mapping; the per-object line now says what ATC is expected to report for that object | — |

## 7. Manual test recipe (SAP BTP ABAP environment trial, release 2608)

**What the trial can and cannot settle.** The trial is an ABAP Cloud system: objects are
written in the language version *ABAP for Cloud Development*, where a reference to an object
that is not released is a **syntax error**, not a clean core message. The trial also has no
application tables (no KNA1, VBAK). So it settles the check's **configuration** (messages and
priorities) and the behaviour for BASIS objects; the object-by-object classic behaviour needs a
classic system (S/4HANA 2023 with Note 3565942, or 2025 FPS01+). Record "not in system" where
an object does not exist.

**Step 1 — read the variant (settles section 2 directly).**
1. ADT, the trial project → `Ctrl+Shift+A` → type *CHKV* → open `ABAP_CLEAN_CORE_DEVELOPMENT`
   (also open `ABAP_CLOUD_DEVELOPMENT_DEFAULT` for comparison).
2. Record the list of checks in it.
3. For "Usage of APIs" and "Allowed Enhancement Technologies": open the check's message list
   (*Messages* / priorities tab). Record **every message code, its text and its priority** —
   in particular the ones for classic API, internal API, noAPI, deprecated (with / without
   successor), database read, database update, database table in CDS, type use.
4. Record the check's parameters (e.g. which object types it covers — is `PROG` among them?).

**Step 2 — a probe class.** Package: a new package under `ZLOCAL` (if the ATC run on it returns
nothing at all, note that — some systems skip local packages; then use a transportable package
if the trial offers one). Class `ZCL_CC_ATC_PROBE`, one method per case so each finding has its
own line:

| Method | Statement | State |
|---|---|---|
| `m_released` | `DATA(d) = cl_abap_context_info=>get_system_date( ).` | released |
| `m_ntbr_classic_succ` | `DATA o TYPE REF TO cl_http_utility.` | notToBeReleased + classicAPI, successor `CL_WEB_HTTP_UTILITY` |
| `m_ntbr_classic` | `DATA o TYPE REF TO cl_http_client.` | notToBeReleased + classicAPI, no successor |
| `m_ntbr_table_read` | `SELECT SINGLE obj_name FROM tadir INTO @DATA(n).` | notToBeReleased, table read |
| `m_ntbr_table_type` | `DATA r TYPE dd04t.` | notToBeReleased, type use only |
| `m_dep_succ` | `DATA o TYPE REF TO cl_aunit_assert.` | deprecated, successor `CL_ABAP_UNIT_ASSERT` |
| `m_dep_nosucc` | `DATA o TYPE REF TO cl_apj_scp_tools.` | deprecated, no successor |
| `m_dep_classic` | `DATA c TYPE REF TO if_aunit_constants.` | deprecated + classicAPI |
| `m_classic` | `CALL FUNCTION 'POPUP_TO_CONFIRM' ...` (or `JOB_OPEN`) | classicAPI only |
| `m_noapi` | `CALL FUNCTION 'RFC_READ_TABLE' ...` | noAPI |
| `m_unlisted` | `CALL FUNCTION 'REUSE_ALV_GRID_DISPLAY' ...` | in neither file |

Run ATC with `ABAP_CLEAN_CORE_DEVELOPMENT` on the class (ADT: *Run As → ABAP Test Cockpit
With…*), then with `ABAP_CLOUD_DEVELOPMENT_DEFAULT`.

**Step 3 — record, per method:** the check that reported, the message code and text, the
priority, whether a successor is named, and whether the line is a syntax error instead (then
the classic behaviour stays open). One table row per method, like section 3; send it back and
section 3's "ATC expected" column becomes "ATC reports (verified 2608)".

**Step 4 — enhancement points.** Not testable in the trial (ABAP Cloud has no
`ENHANCEMENT-POINT`). On a classic system: a report `ZCC_EP_PROBE` with
`ENHANCEMENT-POINT zep_probe SPOTS zes_probe.` (create the spot `ZES_PROBE` first), run the
variant, record whether "Allowed Enhancement Technologies" reports it and at which priority.

## 8. SAP's clean core skills (owner decision 13.12.2026)

**Source.** [`SAP/ai-skills-library`](https://github.com/SAP/ai-skills-library), plugin
`plugins/clean-core-skills`, pinned at commit `e2f5d450d52a7fc791ac98ee5821f7e56a095f92`
(11.12.2026), Apache-2.0 per `REUSE.toml`. Read through the GitHub API and
raw.githubusercontent.com only; no SAP website was opened. The files are SAP's own
renditions of SAP notes that sit behind a login — Note 3578329 v21 (frameworks), 3761018
v3 (KPI object types, priority ↔ level), 3758771 v8 (changelog), 3690029 v8 (integration),
the level concept FAQ — and SAP's ATC dashboard script (`generate_dashboard.py`). Synced
weekly with the other SAP references (`scripts/sync-sap-references.ts`, key
`clean-core-skills`); each adopted row is a `ccs-*` row in `lib/sap-reference-citations.ts`
and is cited in code as `// SAP clean core skills@e2f5d450 <path> — SAP's rendition of
Note X vN`. The copies of the Cloudification Repository files bundled in the plugin are not
used: the catalog reads SAP's own repository.

**Which source wins.** SAP's Cloudification Repository files win over any summary for one
object's state. A rendition of a note wins over our own reading or a community snippet. A
row the rendition marks as inference, or that rests on `LINK_NOT_FOUND`, is skipped.

**Row by row** — (a) confirms what the engine says today, (b) answers a row that was open,
"not determined" or of medium/low certainty, (c) contradicts what the engine says, (d)
inference or unresolved link, skipped; (–) the engine has no counterpart, nothing to compare.

| Source row | Engine / this note today | Class | What changed |
|---|---|---|---|
| 3761018: priority 3/2/1 = level B/C/D | `atcReading` "our reading, no SAP source" | (b) | `atcReading` cited; §2 row certainty high |
| 3761018 + FAQ QC1/QC3: level A only by language version; a Classic ABAP object without findings is B | §2 said "no finding = A"; the Level A–D overlay letter grades the SAP objects a step uses and says A for released ones | (c) **adopted 3.5.8** | §2 corrected; from engine 3.5.8 a step of classic ABAP reads at most B (`codeLevel`), the overlay note says why |
| 3761018: the third check "Critical Statements" | §2 named two checks | (b) | §2 row |
| 3761018: ten focus object types, FUNC counted alone | no counterpart | (–) | not adopted (`ccs-kpi-object-types`) |
| Dashboard: codes `CLSSIC`, `INTRNL` | ATC line without codes | (b) | codes in `expectedAtcMessage()` |
| Dashboard: `SELECT`/`DB_TAB_CDS` = priority 2, `UPDATE` = priority 1 | "not determined" for every table use | (b) | read/write of an internal SAP table now named; grades C/D unchanged and now agree with the check |
| Dashboard: `SBMT_PROG` exists | "SUBMIT possibly no message" | (b) | §2/§3/§6 row 7; no code change (priority unknown) |
| Dashboard: `ENHINVALD` (enhancement not allowed) | enhancement findings level D | (a) | — |
| Dashboard: debt weights 10/5/1, `DPRCTD_SUC` out of the score | own score | (–) | not adopted |
| 3758771: deletions 2023→2025 reported as warnings = level C | `ABCD_META.C` "conditionally clean via the changelog" | (a) | — |
| 3758771: B objects may move to C after activation | — | (d) | marked inference by the rendition; skipped |
| 3758771 prerequisite: Note 3638292 "Set Finding Priority of Deprecated APIs to Information" | ATC line "not determined" for deprecated | (b) | ATC line priority 3 for a deprecated object |
| FAQ QG3: a deprecated released object keeps its classification | grade C (successor) / D (none) | (c) **adopted 3.5.8** | from engine 3.5.8 grade A, plus a `deprecated-api` information finding naming the successor |
| FAQ QB2: a deleted object is not noAPI (changelog instead) | — | (a) | — |
| 3578329 summary: internal SAP objects not classified as classic API = C; D = not-recommended technologies | notToBeReleased called or named = D; + classicAPI = D | (c) **adopted 3.5.8** | from engine 3.5.8 notToBeReleased + classicAPI = B, alone = C; a class in the first group is a `classic-api` finding |
| 3578329: classic BAdI B; customer exits B | hook finding "a BAdI is level B" | (a) | — |
| 3578329: kernel-based BAdI A | BAdI finding "level B … do not reach level A" | (c) **adopted 3.5.8** | from engine 3.5.8 the `GET BADI` / `CALL BADI` finding says kernel-based BAdI = level A, cited |
| 3578329: explicit enhancement points/sections D; implicit enhancements D | enhancement findings D | (a) | — |
| 3578329: explicit enhancement options D — does it cover an option declared in the customer's own program? | `own-enhancement-point`, no level (3.0.13) | (b) not settled | the rendition speaks of SAP's options; no change |
| 3578329: batch input B via BDC FMs, C as a session on an SAP transaction | BDC finding names no level | (b) **built 3.5.8** | from engine 3.5.8 the `bdc` and `batch-input` findings name both rows, cited |
| 3578329: SD/LE user exits & VOFM B/D (Note 3589866) | hook finding names no level | (b) **built 3.5.8** | from engine 3.5.8 the hook finding names B or D with Note 3589866; CC-053's open question stays open (B or D depends on the exit) |
| 3578329: ALE & IDoc B; OData via SEGW B; BOPF B; BAPI framework B | same levels in findings | (a) | — |
| 3578329: ALV display B, standard dialogs B, Dynpro/SAP GUI B | same (3.0.12) | (a) | — |
| 3578329: ALV edit functionality C | not detected | (–) | — |
| 3578329: logical databases C, SAP Query C | LDB reads graded C as table reads; SAP Query not detected | (a) / (–) | — |
| 3578329: SAPscript, Smart Forms B; Adobe Forms A/B | `form-output`: "no clean core violation in itself" | (a) | — |
| 3578329: application jobs A/B, classic batch jobs B, application log A/B, BRF+ A/B, workflow B, PPF B, … (≈45 further rows) | no level stated | (–) | — |
| 3578329: ODP framework RFC APIs D | not detected | (–) | — |
| 3690029: integration levels (OData A, IDoc via RFC C, AIF events C, flat file/FTP D, …) | the level is the extensibility level (FAQ QG4) | (–) | not adopted (`ccs-integration-levels`) |
| 3690029: rows on `LINK_NOT_FOUND` (BAPIs/IDocs in Public Edition, ODP documentation) | — | (d) | skipped |

Counts: (a) 9, (b) 9, (c) 4, (d) 2, (–) 6 groups (≈55 single framework rows with no
engine counterpart).

**Built (display only, no engine-version gate needed).** `expectedAtcMessage()` is shown
beside a grade and derives none; it is not signed, and the level rule's fingerprint does
not move. Tests: `tests/clean-core-skills.spec.ts` (fixture ABAP → grade → ATC line).

**Built in 3.5.8 — the owner's decisions of 13.12.2026 ("follow SAP").** One engine-version
gate for all of them, `ENGINE_READS_358_FROM = '3.5.8'` (`lib/abap/engine-reads-358-gate.ts`);
runs of an earlier engine reproduce byte for byte (`tests/engine-frozen-digests.spec.ts`),
and the level rule a display shows follows the run's engine, or the release's own where
there is no run (`levelRuleFor`). Repro spec: `tests/engine-358-sap-levels.spec.ts`.
1. Level A only by language version: the level of a step or program in classic ABAP is at
   most B (`codeLevel`); the overlay mark adds "· classic ABAP, at most B" and its note says
   that the letter grades the SAP objects a step uses and that SAP counts classic ABAP at
   most B (3761018, FAQ QC1/QC3). The per-object grade stays (released = A).
2. Deprecated (decision 3): grade A, the classification it keeps (FAQ QG3) — not B, the
   alternative put in section 6; the engine adds a `deprecated-api` finding per object
   (Info, no points, "deprecated, successor X"), and a read of a deprecated released view is
   no table-read finding any more.
3. Internal objects (decisions 1, 2, 4): notToBeReleased + classicAPI → B, alone → C, D
   for noAPI. A class of the first group is a `classic-api` finding (it was `unreleased-class`,
   High); an internal function module's `unreleased-api` finding is Medium.
4. Finding prose by 3578329: kernel-based BAdI A (the statement names the BAdI reference and
   the release file lists no BAdI definitions, so no claim about the particular BAdI is made);
   batch input B through the BDC framework, C as a session on an individual transaction;
   SD/LE user exits and VOFM B or D by Note 3589866.
5. Partner classifications in the engine (`docs/ARCHITECTURE.md` §4.1): a partner's
   `noAPI` object is an `unreleased-api` / `unreleased-class` finding, a `classicAPI` function
   module a `classic-api` finding, always worded as the partner's statement with file and
   commit; SAP's files win any overlap; the census and `/method/levels` count SAP's files only.

The level rule's fingerprint moves with the edition (`getLevelRuleVersion(engineVersion)`);
Level A–D stays out of every signed field — findings carry SAP's or the partner's state and
the note's technology level in prose, never the grade the rule derives.
