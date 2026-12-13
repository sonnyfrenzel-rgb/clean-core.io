# Third-Party Notices

This product includes data from the **SAP Cloudification Repository**
(https://github.com/SAP/abap-atc-cr-cv-s4hc), © 2020–2026 SAP SE or an SAP
affiliate company and abap-atc-cr-cv-s4hc contributors.

Licensed under the Apache License, Version 2.0 (the "License"); you may not use
this data except in compliance with the License. A copy of the License is
available at:

    http://www.apache.org/licenses/LICENSE-2.0

## Modifications

The data has been transformed by Clean-Core.io:
- normalized from the repository's `objectReleaseInfo` schema into Clean-Core.io's
  internal catalog schema (see `lib/abap/cloudification-repo.ts`);
- merged with Clean-Core.io's own curated, field-level mappings, which take
  precedence (see `lib/abap/catalog-service.ts`).

## SAP Architecture Center (metadata and one quoted passage)

This product includes metadata (IDs, short IDs, titles, last-update dates and
archive state) of the reference architectures in the **SAP Architecture Center**
(https://github.com/SAP/architecture-center), and quotes one passage of
`docs/ref-arch/RA0001/readme.md`, © 2024 SAP SE or an SAP affiliate company and
architecture-center contributors, licensed under the Apache License, Version 2.0
(http://www.apache.org/licenses/LICENSE-2.0). Used in
`lib/generated/sap-architecture-center.json` (written by
`scripts/sync-sap-architecture-center.ts`) and `lib/sap-reference-architectures.ts`;
the mapping of Clean-Core.io targets to these reference architectures is
Clean-Core.io's own. No diagram is included — the reference architectures are
linked, not embedded. The upstream repository ships no `NOTICE` file (checked
10.10.2026; REUSE.toml carries the copyright and license per path).

## SAP documentation on GitHub (communication scenario IDs and titles)

The SAP identifier check includes the IDs and titles of SAP communication
scenarios extracted from a few documents of SAP's documentation sources on
GitHub (https://github.com/SAP-docs — `btp-cloud-platform`, `sap-datasphere`),
© SAP SE or an SAP affiliate company and contributors, licensed under the
Creative Commons Attribution 4.0 International License (CC BY 4.0,
https://creativecommons.org/licenses/by/4.0/), as each repository's
`REUSE.toml` states; the licence is checked again on every weekly sync
(`scripts/sync-sap-identifiers.ts`).

**Changes:** only the scenario ID, the title the text pairs with it and the
product the document is about are extracted; nothing else of the text is kept.
Every fact names the document and the commit it was read from
(`lib/abap/generated/sap-identifiers.json`), and exports that use such a fact
carry an attribution section. No endorsement by SAP is implied.

## DSAG ABAP-Leitfaden (adapted guidance, metadata and section hashes)

Some rules of Clean-Core.io's ABAP analysis and generated code are adapted from
the **"DSAG ABAP-Leitfaden"** by DSAG e.V. (Deutschsprachige SAP-Anwendergruppe)
and contributors (https://1dsag.github.io/ABAP-Leitfaden/authors/), published at
https://1dsag.github.io/ABAP-Leitfaden/ from the repository
https://github.com/1DSAG/ABAP-Leitfaden (reviewed at commit
`100600dfc9d98136b1992bde20e201049cbb1116`), licensed under the Creative Commons
Attribution 4.0 International License (CC BY 4.0,
https://creativecommons.org/licenses/by/4.0/).

**Changes:** translated from German, excerpted, paraphrased and corrected where
outdated or inconsistent; metadata and section hashes synced weekly. What was
taken over, corrected or declined is listed per item, with the guide section it
rests on, in `lib/dsag-citations.ts`. `lib/generated/dsag-abap-guide.json` (written
by `scripts/sync-dsag-guide.ts`) holds page titles, headings, anchors and a
SHA-256 per section — no text of the guide. No image of the guide is reused (some
of its figures are SAP's). Use of the guide does not imply that DSAG e.V. or its
authors endorse Clean-Core.io or the way it uses the guide.

## SAP reference sources on GitHub (synced weekly)

Five SAP repositories on GitHub serve as references for Clean-Core.io's ABAP
analysis and generated code. Each is © SAP SE or an SAP affiliate company and
contributors. `scripts/sync-sap-references.ts` syncs them weekly into
`lib/generated/sap-references/` — commit, licence, a SHA-256 per file and, for
Markdown, per section with its anchor. What the product takes from each source is
listed per row, with the file or section it rests on, in
`lib/sap-reference-citations.ts`. Use of these sources does not imply that SAP SE
or the contributors endorse Clean-Core.io or the way it uses them.

### ABAP cheat sheets

**SAP-samples/abap-cheat-sheets** (https://github.com/SAP-samples/abap-cheat-sheets,
reviewed at commit `d43eb13c4c7c17599f5709a0314bca257b283137`), © SAP SE or an SAP
affiliate company and abap-cheat-sheets contributors, licensed under the Apache
License, Version 2.0 (https://www.apache.org/licenses/LICENSE-2.0); REUSE.toml
declares Apache-2.0 for every file. Used as the reference for ABAP Cloud usage —
RAP, application jobs, application logs (`CL_BALI_*`), mail, XCO and released APIs.
**Changes:** structure followed, no code copied; metadata and hashes synced weekly.
The repository ships no `NOTICE` file, so Apache-2.0 §4(d) does not apply.

### ABAP RESTful Application Programming Model — flight reference scenario

**SAP-samples/abap-platform-refscen-flight**
(https://github.com/SAP-samples/abap-platform-refscen-flight, branch
`ABAP-platform-cloud`, reviewed at commit `93f769170fa0b41591c3a4d39284f353cd90799e`),
© SAP SE or an SAP affiliate company and abap-platform-refscen-flight contributors,
licensed under the Apache License, Version 2.0
(https://www.apache.org/licenses/LICENSE-2.0); REUSE.toml declares Apache-2.0 for
every file. Used as the reference RAP application — CDS, behavior definitions,
access control (DCL), authorization and draft — and as the template for the RAP
scaffold. **Changes:** structure followed, no code copied; metadata and hashes
synced weekly. The repository ships no `NOTICE` file, so Apache-2.0 §4(d) does not
apply.

### Clean ABAP (SAP style guides)

**"Clean ABAP"** in **SAP/styleguides** (https://github.com/SAP/styleguides,
reviewed at commit `6279311f42bf1f91896935c071bec8dbca97cf59`), © SAP SE or an SAP
affiliate company and styleguides contributors, licensed under the Creative Commons
Attribution 3.0 Unported License (CC BY 3.0,
https://creativecommons.org/licenses/by/3.0/); `.reuse/dep5` declares CC-BY-3.0 for
every file. Used as rules for generated ABAP. **Changes:** rules cited and partly
enabled through abaplint, paraphrased; no text of the guide is copied; metadata and
section hashes synced weekly.

### ABAP file formats

**SAP/abap-file-formats** (https://github.com/SAP/abap-file-formats, reviewed at
commit `e42c8003d8aa7b7b510b6ff4a8f1ed83a97a835b`), © SAP SE or an SAP affiliate
company and ABAP file formats contributors, licensed under the MIT License
(https://opensource.org/licenses/MIT). The JSON schemas of the object types TABL
(with its table type), DDLS, BDEF, SRVD, SRVB, CLAS, DCLS, SAJC and SAJT are used to
validate generated object files. **Changes:** schemas copied unchanged into
`lib/generated/aff-schemas/`, next to the upstream `LICENSE` with its copyright and
permission notice; metadata and hashes synced weekly.

### SAP clean core skills

**SAP/ai-skills-library**, plugin `plugins/clean-core-skills`
(https://github.com/SAP/ai-skills-library, reviewed at commit
`e2f5d450d52a7fc791ac98ee5821f7e56a095f92`), © 2026 SAP SE or an SAP affiliate company and
ai-skills-library contributors, licensed under the Apache License, Version 2.0
(https://www.apache.org/licenses/LICENSE-2.0); REUSE.toml declares Apache-2.0 for
every file. Used as SAP's renditions of SAP notes on the clean core level concept
(Notes 3578329, 3761018, 3758771, 3690029 and the level concept FAQ) and of its ATC
dashboard script: the mapping of ATC priorities to levels, the message codes of the
clean core checks and the levels of frameworks, each cited in
`lib/sap-reference-citations.ts` as "SAP's rendition of Note X vN" — never as the note
itself. **Changes:** levels, codes and priorities cited and paraphrased; no text or
code copied; the copies of Cloudification Repository files bundled in the plugin are
not used (the catalog reads SAP's own repository); metadata and section hashes synced
weekly. The repository ships no `NOTICE` file, so Apache-2.0 §4(d) does not apply.

## ABAP open-source namespaces (namespace, project, URL)

The IT view names the open-source project behind an object in a namespace SAP has
registered for open source. The list of those namespaces, with each project's
description and URL, comes from **SAP/abap-open-source-namespaces**
(https://github.com/SAP/abap-open-source-namespaces, `README.md` at commit
`d6e56a9e`), © 2024 SAP SE or an SAP affiliate company and
abap-open-source-namespaces contributors. It is licensed under the Apache License,
Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). It is used in
`lib/abap/open-source-namespaces.ts`. **Changes:** only the namespace, description
and project URL columns are taken. The development and repair keys in the same
table are left out.

## BPMN MIWG test suite (test fixtures only)

The import tests read three reference models as SAP Signavio Process Manager
19.9.0 exported them. They come from the **BPMN Model Interchange Working Group
test suite** (https://github.com/bpmn-miwg/bpmn-miwg-test-suite, commit
`4d7d9ffd33387613bf865d791c84c0c67ced03a3`) and are licensed under the Creative
Commons Attribution 3.0 Unported License
(https://creativecommons.org/licenses/by/3.0/). They sit in
`tests/fixtures/bpmn-miwg/`, unchanged, next to the upstream licence notice. They
are never served or bundled.

## Trademarks

SAP, S/4HANA, ABAP and other SAP product and service names are trademarks or
registered trademarks of SAP SE (or an SAP affiliate company). They are used on
the public catalog pages for identification and reference (nominative) purposes
only. Clean-Core.io is not affiliated with, or endorsed by, SAP SE.

## NOTICE file — verified: none present

The upstream repository does **not** ship an Apache `NOTICE` text file. Verified via:
- the repository README "Licensing" section, which references only `LICENSE` and the
  REUSE tool (no NOTICE);
- REUSE compliance (106/106 files carry per-file copyright + license headers — the REUSE
  mechanism that replaces a central NOTICE file).

Apache-2.0 §4(d) ("If the Work includes a NOTICE text file…") therefore does not apply.
The attribution above satisfies Apache-2.0 §4(a)(b)(c). No further NOTICE reproduction is
required. (Re-verify if you later pull from a different upstream release.)
