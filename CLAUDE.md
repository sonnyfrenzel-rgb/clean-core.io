# CLAUDE.md — Clean-Core.io

Guide for working in this repo. Deeper reference: `docs/ARCHITECTURE.md` (architecture + runbook). Also `README.md` (product story), `SECURITY.md` (threat model).

## What this is

**Clean-Core.io** (package name `clean-core-io`) — a **free community web app** that takes a piece of custom SAP ABAP from "not understood" to an evidence-backed decision, aligned with SAP's Clean Core Extensibility paradigm. A deterministic ABAP evidence engine runs first, then Google Gemini transforms code; every analysis is captured as an immutable, signed "Run" (HMAC, plus Ed25519 since v2.9.0) that anchors a server-authoritative trust/audit chain.

**Direction (Fassung 2.8, since 2026-09-15): `docs/ROADMAP.md`** — the only binding
roadmap. Publicly there is one jump: **3.0 is the UX rebuild along
`docs/roadmap/clean-core-mockups-v2_8.html`**, built to `DESIGN.md` (look, structure and
behaviour; decisions in `docs/design/decisions.md`), reached in phases of small steps
(v2.10–v2.20). Since 3.5.0 every project opens in Analyze — three views (Business, IT,
Management) on one tool, and the seven stages as tools in its tool bar; the workspace page
with its layers and coach marks is gone (`/project/<id>` redirects). The Business view leads: the process is reconstructed from the ABAP code as BPMN (line anchors on
every element), editable, exchanged with SAP Signavio via BPMN 2.0 XML files — no
Signavio API connection. Rules that hold everywhere:
- **Sign-up and account stay unchanged.** No handle, no field removal, no migration.
- **Management/Business/IT are views only** — never stored on an artefact, run,
  signature or audit pack. Accountability is the signed-in account (a
  self-declaration, not a mandate).
- **Sharing = read access by invitation**: a link bound to one confirmed e-mail
  address, including source code, with expiry and revocation.
Deliberately not built: tenants, SSO, guests, role mandates, a self-hosted edition,
ALM adapters, portfolio steering (owners, waves, capacity). A read-only batch run with
an aggregated portfolio view is planned (3.0.21, owner decision 11.10.2026; 3.0.18 is a quality release
without new features and the own Claude key is 3.0.19, owner decision 18.10.2026), open only to
accounts with their own model key (BYOK) — every program stays its own project and signed
run; nothing aggregated is signed. Besides `ROADMAP.md`, only `docs/roadmap/` is
active (the mockups; the Phase 0 work packages moved to `docs/archiv/roadmap-2.8/` on 2026-10-02); every earlier roadmap — 2.0, the
2.7 bundle with the acceptance catalogs and the 08.09 finding register — is in
`docs/archiv/` (index: `docs/archiv/README.md`) and loses wherever it contradicts
`ROADMAP.md`. `docs/BACKLOG.md` is the work log of what actually shipped.

Stack: **Next.js 15 (App Router) · React 19 · TypeScript (strict) · Tailwind v4 · Firebase (client + Admin SDK) · Gemini**. Node **>= 22.8** (see gotcha below).

## Commands

```bash
npm run dev          # Next dev server (localhost:3000, 4 GB heap)
npm run build        # production build — fails on any TS/ESLint error
npm start            # serve production build
npm run lint         # eslint
npx playwright test  # E2E/integration tests (need Firebase emulators running)
npm run sync:catalog # refresh SAP cloudification catalog (latest)
npm run sync:catalog:all # refresh every registry entry incl. the classification file behind Level A–D
```

Emulators for tests: `firebase emulators:start --only auth,firestore --project=cleancore-491216`
(auth :9099, firestore :8080). **The `--project` flag is not optional.** Without it —
and there is no `.firebaserc` to supply it — the CLI falls back to `demo-no-project`,
the browser mints tokens for that project, and the Admin SDK rejects every one of
them with `incorrect "aud" claim`. The symptom is a handful of auth-dependent specs
failing with "There is no user record" or "Authentication required" while everything
else passes, which reads like a code regression and is not one. CI passes the flag
(`.github/workflows/deploy.yml`).

## Layout

- `app/` — App Router. `app/(app)/` = authenticated product shell; public/legal pages + `api/` at top level.
- `app/(app)/project/[projectId]/page.tsx` — no page since 3.5.0: it redirects every old workspace address to Analyze (`lib/workspace-redirect.ts`, one table, `tests/workspace-redirect.spec.ts`). **Every project opens in Analyze** (`analyze/page.tsx`), whose three views are Business (`components/analyze/AnalyzeBusiness.tsx`, the map), IT (`components/analyze/AnalyzeIt.tsx`, code first) and Management; views, layers and their labels stay in `lib/workspace-model.ts` for the demo workspace and the redirect.
- `app/(app)/project/[projectId]/<stage>/` — the seven stages as tools of the workspace, one page each: `analyze` → `tco` (Economics) → `design` → `transformation` → `documentation` → `testing` → `delivery` (ADR-128). Order and per-phase state come only from `lib/workflow-steps.ts` — tool bar, rail, dashboard and delivery all read it, and none reads `project.status` (see `docs/ARCHITECTURE.md` §2).
- `app/api/*/route.ts` — ~38 route handlers (gemini proxy, runs/create, mfa, admin, export sign/verify, s4 connectivity, email, abcd-classify).
- `components/` — shared `.tsx`; feature subfolders `components/analyze/`, `components/design/`.
- `lib/` — non-UI logic. `lib/abap/` is the deterministic evidence/grounding engine (~24 files).
- `hooks/`, `scripts/`, `tests/`, `docs/`.

### Key lib modules
- Auth/DB: `lib/firebase.ts` (client, `getDb`/`getAuth`), `lib/firebase-admin.ts` (`verifyRequestAuth`, `getAdminDb`).
- Trust chain: `app/api/runs/create/route.ts` (immutable HMAC-signed runs), `lib/run-guard.ts` (`enforceActiveRun`), `lib/project-loader.ts` (`loadProjectAndHydrate`), `lib/audit-pack.ts` / `lib/audit-pack-verify.ts`.
- ABAP engine: `lib/abap/evidence-model.ts` (`buildAbapEvidence`), `code-assessment.ts`, `extensibility-router.ts`, catalog layer (`catalog-service.ts`, `sap-api-catalog.ts`).
- Clean core Level A–D: `lib/abap/abcd-classification.ts` (pure, no imports — the consuming panel is a client component), lookup via `gradeSapObject()` in `catalog-service.ts` (server-only), batch lookup for clients via `/api/abcd-classify`. Two synced SAP artifacts back it; see `docs/ARCHITECTURE.md` §4.1–4.3. The grade is **never** part of the signed audit pack.
- Crypto/secrets: `lib/s4-credentials.ts` (AES-256-GCM), `lib/mfa.ts`, `lib/approval-token.ts`, `lib/audit-signing-key.ts` (the only reader of `AUDIT_SIGNING_KEY` — **no fallback**, the signing/verify routes 500 without it in every environment; `.env.local` needs it for `npm run dev`).

## Conventions

- Path alias `@/*` → repo root (e.g. `@/lib/...`, `@/components/...`).
- **No global state library and no React Context** — component-local `useState`/`useEffect` + Firestore as source of truth via `getDb()` and the `useUserProfile` hook.
- Naming: components `PascalCase.tsx`, hooks `useX.ts`, lib modules kebab-case, route handlers always `route.ts`, pages `page.tsx`, stage folders lowercase verbs.
- Styling: Tailwind v4 + `clsx`/`tailwind-merge` (`lib/utils.ts`), light theme only (there is no dark mode since 1.6; `tests/dark-mode-guard.spec.ts`). Icons `lucide-react`, diagrams `mermaid`/`@xyflow/react`, charts `recharts`, animation `motion`.
- Security: Gemini keys **never** reach the client — always proxy through `/api/gemini`. Mutating API routes require a verified Firebase ID token. CSP is set in `middleware.ts`; HTML sanitized via `lib/sanitize-html.ts`.

## Deploy — Cloud Run via GitHub Actions

`.github/workflows/deploy.yml` ("Secure CI/CD Pipeline") triggers on push to `dev`/`release`/`main`. Job `validate` (lint → build → Playwright on emulator) then `deploy` (OIDC to GCP `cleancore-491216`, `europe-west1`):

| Branch | Cloud Run service | URL |
|---|---|---|
| `main` | `clean-core` | https://clean-core.io |
| `release` | **retired 2026-08-31** | the pipeline stops with an error on this branch |
| `dev` | `clean-core-dev` | https://dev.clean-core.io — no A record |

**Two environments, not three.** `clean-core-test` was deleted on 2026-08-31: its
serving revision was from 26 July, `release` had not moved since 9 June, and it was
a publicly reachable copy of the June app missing six of the seven secrets. A push
to `release` now fails the deploy job with an explanation instead of silently
rebuilding it against a dead hostname and a us-west1 database.

**`dev.clean-core.io` resolves to nothing** (NODATA against 8.8.8.8, re-checked
2026-08-31): the name is in the zone, the domain mapping/CNAME is not. Use
`https://clean-core-dev-qcevuoi3uq-ew.a.run.app`. A change that "isn't on dev" is
usually this and not the deploy.

There is **no** Firebase Hosting deploy; `firebase.json` is only rules + emulators. There is no `vercel.json` either: the one that used to sit here declared every route, `/api/**` included, publicly cacheable for 60 s — inert on Cloud Run, a shared-cache leak the day someone connects Vercel, and gone since 2026-09-16.

## QA agent — always on for `dev` (since 2026-09-15, until Sonny revokes it)

**Since 2026-10-06 every agent pins its model again — no Auto Router** (`openai/gpt-6-luna` for the QA delta;
`openai/gpt-6-luna-pro` for the QA full review, security and, since 22.11.2026, UX — all $0.10/$0.50 per M tokens). Five days
of the router cost $82.81, failed on rate limits and output limits, and hid the security cost. Requests must
carry only parameters the model's endpoints support (`require_parameters`): `temperature` gave HTTP 404.

Every push to `dev` triggers `.github/workflows/qa-review.yml` (and, after the deploy pipeline, `qa-smoke.yml`): a sealed delta review (cap $1.40, up to 20 batches)
plus a sealed smoke check of the deployed revision, which runs in `qa-smoke.yml` once the deploy pipeline has
finished (since 13.12.2026). A release on `main` gets a sealed review of the whole code base (cap $3)
**only for a larger change**, which the agent decides itself (`scripts/qa/full-scope.mjs`: no earlier full review,
a new minor/major version, 30 days, or ≥150 files / ≥15,000 lines since the last full review); otherwise
`node scripts/qa/await.mjs <sha> --full` says no full review was needed. It gates nothing — verify its findings
and fix confirmed ones on `dev` as a roadmap step. A `medium` finding in the agents' own machinery
(`AGENT_INFRASTRUCTURE` in `scripts/qa/lib/config.mjs`) is reported but does not keep the loop open.
After **every** push to `dev`, use the `qa-review-loop` skill (the post-push hook in
`.claude/settings.json` reminds you): `node scripts/qa/await.mjs <sha>` in the background,
verify each finding, fix confirmed ones, refute wrong ones with evidence, push again — at
most three rounds — and ask for `main` only after a clean round. The agent only reads;
reports never appear in public logs. Weekly it also checks every workflow and bot
branch (`qa-weekly-health.yml`; at session start `scripts/qa/health.mjs --brief`) —
handle what it reports per the skill, section 7. Runbook: `docs/QA-REVIEW-LOOP.md`.
Revoke: `gh variable set QA_REVIEW_ENABLED --body false`.

## Security agent — delta audit of every release on `main` (since 2026-09-15; delta since 2026-10-06)

`.github/workflows/security-audit.yml`: a CISO and five consultants (`openai/gpt-6-luna-pro`, a pipeline of
model calls without tools, budget 6 USD) audit **what changed since the last successful audit, plus the paths that audit left unread** (its base record)
(`scripts/security/scope.mjs`; the whole inventory only without a usable base; no model call when nothing in
scope changed). It waits for the QA full review of the same release (not at all when the release gets none; at most
160 minutes), so the agents do not hit the key at once. The German report is mailed to Sonny, sealed with `docs/security/audit-public-key.pem`. After a
push to `main`, or when the session start reports untriaged findings, use the
`security-audit-intake` skill: `node scripts/security/inbox.mjs <sha>`, verify each finding,
decide with `scripts/security/register.mjs` (sealed register), schedule confirmed ones into
`docs/ROADMAP.md` §12 — **IDs only, never details of an unfixed finding in a public file**.
Runbook: `docs/SECURITY-AUDIT-AGENT.md`. Revoke: `gh variable set SECURITY_AUDIT_ENABLED --body false`.

## UX agent — started by hand only (since 2026-10-06; on every release from 2026-09-15)

`gh workflow run ux-review.yml --ref main -f mode=delta`. `.github/workflows/ux-review.yml`: `openai/gpt-6-luna-pro` (reads images) reviews
what a release changed for users — source, a deterministic design scan of the whole
product, and screenshots from `tests/capture-screens.spec.ts` (seeded demo project,
desktop/phone/dark, plus the 3.0 mockups). Until a complete full review exists, every automatic run reviews the whole product,
area by area, with an end-to-end synthesis. UX only; read-only; the job with the model key
runs no `npm ci`; the report is sealed with `UX_REVIEW_KEY`. After a run Sonny asked for, or when
the session start reports undecided UX findings, use the `ux-review-intake` skill:
`node scripts/ux/inbox.mjs <sha>`, verify each finding against the cited line and
screenshot, decide with `scripts/ux/register.mjs`, schedule accepted ones into
`docs/ROADMAP.md` §13. Runbook: `docs/UX-REVIEW-AGENT.md`. Revoke:
`gh variable set UX_REVIEW_ENABLED --body false`.

## Diagnostics / logs (both CLIs are installed & authenticated)

GitHub Actions — repo `sonnyfrenzel-rgb/clean-core.io`:
```bash
gh run list -L 10                 # recent CI runs
gh run view <run-id> --log        # full log of a run
gh run view <run-id> --log-failed # only failed steps
```

Cloud Run logs — GCP project `cleancore-491216`:
```bash
gcloud run services list --region=europe-west1
gcloud logging read \
  'resource.type=cloud_run_revision AND resource.labels.service_name="clean-core"' \
  --limit=50 --freshness=1h --format='table(timestamp,severity,textPayload)'
gcloud builds list --limit=10     # Cloud Build history
```

## Skills available (user-level `~/.claude/skills/`)

- **SEO/GEO:** `seo-audit` (diagnostic report), `seo-geo-optimizer` (SEO+GEO+AEO, stdlib-only Python scripts — run with `python`, not `python3`), `indexing-issue-auditor` (crawl/index/sitemap audit). The app has a large SEO surface: `app/robots.ts` (AI-crawler allowlist: GPTBot/PerplexityBot/ClaudeBot/…), `app/sitemap.ts`, per-page `metadata` + `alternates.canonical`, JSON-LD `@graph` in landing pages (`app/page.tsx`), ISR `revalidate = 300`.
- **Firebase:** `firebase-basics`, `firebase-auth-basics`, `firebase-security-rules-auditor`, `firebase-ai-logic-basics`, `firebase-app-hosting-basics`.
- Native (no skill needed): Jupyter via the `NotebookEdit` tool; charts via the `dataviz` skill.

## Landing page — one style, enforced

`app/page.tsx` must not write a section header of its own. Every one comes from
`components/SectionHeader.tsx`, which owns the eyebrow pill, the `h2` scale and
the lead. Three knobs and no more: `align` (`center` | `left`), `tone` (`light` |
`dark`), `titleId`.

Why it is a component rather than a convention: the page had drifted to three
eyebrow variants, four heading scales, an emoji on one section, an `h3` where an
`h2` belonged, and one section with no header at all. Nobody decided any of that
— every section carried its own copy of the classes and nothing compared them.

`tests/landing-style-guard.spec.ts` holds the line, and the rendered half is the
half that matters: it reads the live page and compares the computed font, weight,
letter-spacing, size and colour of every `[data-section-heading]` against the
first. A source guard can be satisfied by a component that quietly accepts a
`className` override; computed style cannot.

**Colour shades must be declared.** `app/globals.css` has an `@theme` block with
56 half-step shades — `slate-650`, `gray-955`, `green-150`, `emerald-505` and the
rest — because Tailwind emits *nothing* for a shade it does not know, and the
element then silently inherits its colour. 131 usages across the app were doing
exactly that: they looked close enough, and two headings side by side were not two
shades apart but one styled and one not. Inventing a shade is fine; inventing it
silently is not, and the same spec fails the suite on any colour class naming an
undeclared shade.

## Stage tools — one style, enforced

Same rule as the landing page, one layer down. No stage writes its own title;
they all come from `components/StageHeader.tsx` (`title`, `eyebrow`, `icon`,
`actions`, `align`, and the lead as children). The ink is `gray-950`, matching
`SectionHeader`, so both halves of the product agree.

What it replaced, measured: three font weights, four size scales, two inks, two
letter cases, and two stages with no responsive step at all — the title jumped
size, weight and colour as the reader moved from one tool to the next, which is
what makes seven tools of one workspace feel like seven different products.

`tests/workflow-style-guard.spec.ts` seeds one populated project, walks all six
project stages signed in, and compares the computed size, weight, family,
spacing, case and colour of every `[data-stage-title]`. Empty states are avoided
on purpose: an empty stage has a different header and the comparison would be
vacuous.

The `h1` overrides inside the markdown renderers (`{...props}`) are for generated
*content*, not stage titles, and are exempt.

## Gotchas

- **Node version:** Node 22 LTS everywhere since 13.12.2026: `engines.node` is `22.x`, `.nvmrc` is `22`, and every `actions/setup-node` reads `.nvmrc` (`tests/node-pin-guard.spec.ts`). The Cloud Run buildpack resolves `engines.node` as a range to the newest match (`>=22.8` built production on Node 26.13), so never write an open range there. The local machine runs Node 24; use `npx --yes --package=node@22 -- …` for parity. Production installs with the npm bundled with Node 22 (npm 10): the lock must pass `npm ci --dry-run` with npm 10 and 11 — `lock-canary.yml` checks both daily, and every override is exact (`tests/overrides-pinned-guard.spec.ts`).
- **Never regenerate `package-lock.json` on local Node 20.** npm 10.5 resolves the `overrides` block differently from the npm 11 in the Cloud Run buildpack: it silently drops nested entries (e.g. `@apidevtools/json-schema-ref-parser/node_modules/js-yaml`), CI's `npm ci` still passes, and the deploy then dies in Cloud Build with `npm ci can only install packages when your package.json and package-lock.json are in sync`. Use the matching toolchain — `npx --yes --package=node@22 --package=npm@11 -- npm install --package-lock-only` — and validate with the same prefix plus `npm ci --dry-run` before pushing.
- **A test that waits for a window will be green here and red in CI.** The local
  dev server compiles as it goes; CI runs `npm start` on a production build and is
  several times faster. A spec that samples for a state which exists only *during*
  a request — a reservation between its two writes, say — passes against `npm run
  dev` and then misses the whole request in CI. Two specs did exactly that on
  2026-09-16. Either make the window unnecessary (keep changing the thing you are
  racing, so the value at commit differs from the value at read, whenever the read
  happened), or sample in a tight loop that **stops when the request settles**, so
  a miss ends in a clear assertion instead of a twenty-second timeout — and pick
  input big enough that there is a window at all (`buildAbapEvidence` on the 37 kB
  example, not on 40 lines). To check a spec the way CI will, build with
  `NEXT_PUBLIC_USE_FIREBASE_EMULATOR=true` **set for the build** and then `npm
  start`; without it the browser bundle talks to real Firebase and every
  signed-in page test fails for a reason that is not in your change.
- **Run `grep -rl <file> tests/` before pushing a moved or renamed module.** Source-level
  guards in unrelated specs assert on file paths and call counts; three CI reds in one
  day came from a module moving under a guard that named it.
- Ignore for code work: `scratch/`, `tmp/`, `dist/` (stray build artifact — gitignored; the project is web-only, there is no desktop/Electron app), and committed `*-debug.log` files.
- Builds fail on any TS or ESLint error (`next.config.mjs` sets `ignoreBuildErrors: false`) — keep the tree clean before committing.
