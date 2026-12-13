# QA agent — the review loop on `dev`

**as of 15.09.2026, reviewed for 3.0 on 02.10.2026 · introduced with v2.9.12 · runs from now on with every push to `dev`, until Sonny revokes it**

> **Changed on 06.10.2026 (owner decision) — this block wins over anything below that contradicts it.**
> - Pinned models again, no Auto Router: delta review `openai/gpt-6-luna`, full review `openai/gpt-6-luna-pro`,
>   both $0.10/$0.50 per M tokens (`MODELS` in `scripts/qa/lib/config.mjs`). Caps: $1 per push, $3 per full review;
>   since 13.12.2026 (owner decision) **$1.40 and 20 calls per push** (28 % of the reviews were incomplete at ten
>   calls while a review cost about $0.04; twenty worst-case calls estimate at $1.07, under 80 % of $1.40).
> - The request carries only parameters the model's endpoints support; with `require_parameters` one
>   unsupported parameter (`temperature`) left no endpoint (HTTP 404).
> - A release on `main` gets a full review only for a larger change (job `full-scope`, `scripts/qa/full-scope.mjs`,
>   `FULL_TRIGGER`): no earlier full review, a new minor/major version, 30 days, or ≥150 files / ≥15,000 lines
>   since the last full review. `await.mjs --full` reports a skipped one and exits 0.
> - A delta batch the model cannot finish is read again as two halves (`pack.mjs splitBatch`).
> Passages below that describe the Auto Router, its cost tiers and price ceilings record the week of
> 01.–06.10.2026 and no longer apply.

Every new state on `dev` gets two checks, without anyone triggering them:
a **delta review** through OpenRouter's Auto Router (since 01.10.2026; before, a pinned
model — GPT-6 Luna via OpenRouter) and a **smoke check** of the revision that the same push deployed.
Every version on `main` additionally gets a **full review of the whole code** by
the top model of the 5.6 series, GPT-5.6 Sol (§10) — until 01.10.2026; since then see below. Model choice by Sonny on
15.09.2026; until then GPT-6 Astra checked the deltas. On 22.09.2026 the
delta reviewer switched to **GPT-6 Luna** (also Sonny): same context of
1.05 M tokens, half the price.
The findings go sealed to the maintainer — Claude Code —, who checks each one,
fixes confirmed ones, files refuted ones with a reason and pushes again. `main` is
only asked for once the loop is clean.

> **Model routing since 01.10.2026 (owner decision).** No model is pinned any more. Every
> request goes to OpenRouter's Auto Router (`model: 'openrouter/auto'`), which picks the
> model per call. The agent decides only the cost band and the ceiling
> (`scripts/qa/lib/config.mjs` `ROUTER`):
>
> | Review | Cost tier | Price ceiling (`provider.max_price`, USD per M tokens) | Cap |
> |---|---|---|---|
> | Delta on `dev` | `high` | $1.50 input / $4.50 output | **$6.50** per push (was $3.80; output 96,000 tokens since 01.10.2026) |
> | Full review on `main` | `xhigh` | $3 input / $15 output | $10 per release (unchanged) |
>
> Every request also carries `provider: { data_collection: 'deny', require_parameters: true,
> allow_fallbacks: false }`. The pre-call estimate is made at the ceiling, so OpenRouter can
> serve no endpoint that costs more than the estimate; what counts against the cap is the
> actual `usage.cost`. At the delta ceiling all ten batches fit under 80 % of the cap, so
> the budget never sticks the checkpoint; the full review at `xhigh` is ended by the cap,
> not the call count (about 22 of 28 batches at the prices the router chose in the probes),
> and names what it did not read. Every sealed report records the models that answered
> (`meta.models`), and the step summary and `await.mjs` print them. A change in findings
> between two reports can now also be a change of reviewer. The model names below
> (GPT-6 Luna, GPT-5.6 Sol and their prices) describe the period before 01.10.2026.


---

## 1. Architecture

```
 git push dev ──┬──────────────────────────────────────────────► deploy.yml (Build, Tests, Cloud Run)
                │                                                         │
                ▼                                                         │
   qa-review.yml ── job review ─────────────────────────┐                 │
                │   1. fetch the previous sealed report                   │
                │   2. delta since the last reviewed commit               │
                │      (no checkpoint: everything that is not on main)    │
                │   3. pre-check without tokens (risk, test signals,      │
                │      acceptance criteria, secret redaction)             │
                │   4. batches by risk, estimated cost budget             │
                │   5. Auto Router (high), strict answer, no tools        │
                │   6. seal the report → artifact qa-review-<head>        │
                │                                                         ▼
                │                          deploy.yml finished (workflow_run, since 13.12.2026)
                │                                                         │
                └─ qa-smoke.yml ── job smoke, run name "QA smoke <sha>" ◄─┘
                    default branch's scripts/qa only (sparse checkout, no npm);
                    checks /api/health (commit) and its deep probe, routes incl. sign-in,
                    security headers, build assets, the Ed25519 signing key
                    seal → artifact qa-smoke-<sha>
                    (until 13.12.2026 a job in qa-review.yml that polled up to 105 min for the
                    pipeline — a newer push cancelled the whole QA run while it waited)

 Claude Code (local) ── node scripts/qa/await.mjs <sha>
                    downloads both artifacts, unseals into .qa-review/ (git-ignored)
                    exit 0 = go · 3 = work · 2 = no result (also: nothing read)
                    → verify → fix / refute → push dev → next round

 git push main ── qa-review.yml ── job full (§10)
                    whole code of the release commit, in batches, Auto Router (xhigh)
                    seal → artifact qa-full-<sha> · gates nothing
 git push main ── deploy.yml ── job smoke-production (§11), after the deploy job
                    the same checks against https://clean-core.io
                    seal → artifact prod-smoke-<sha> · red on failure, names the rollback, never rolls back
 Claude Code (local) ── node scripts/qa/await.mjs <sha> --full → verify → step on dev
```

| Component | File | Task |
|---|---|---|
| Configuration | `scripts/qa/lib/config.mjs` | model, budgets, path filters, risk rules, smoke targets — the only place for all of that |
| Reviewable | `scripts/qa/lib/config.mjs` `REVIEWABLE`, `AGENT_PROMPTS` | code incl. `.py`, `.sh`, `.ps1` (since 13.12.2026); the agents' own prompts — `docs/qa/reviewer-brief.md`, `docs/security/ciso-brief.md`, `docs/ux/ux-brief.md`, `.claude/skills/*/SKILL.md` — are read like code and judged as agent infrastructure |
| Delta | `scripts/qa/lib/git-delta.mjs` | range, changed files, hunks with 12 lines of context, callers of changed symbols outside the delta |
| Pre-check | `scripts/qa/lib/triage.mjs` | risk tags, test-weakening signals, cited acceptance criteria, "code without test"; since 13.12.2026 `manifestFacts`: for a changed `package.json` the changed dependency/override entries, whether its `package-lock.json` changed in the same delta, and what the lock at the head resolves each changed name to — read from the files, no npm run, sent only to the batch holding `package.json` (the lock itself is never sent; a review raised a false HIGH "override not reflected in the lockfile" for a commit that held both) |
| Redaction | `scripts/qa/lib/redact.mjs` | replace key patterns before sending, report hits as a critical finding |
| Packing | `scripts/qa/lib/pack.mjs` | riskiest files first (since 13.12.2026 `lib/` outside `lib/abap` and `hooks/` carry the tag `lib`, ranked above `ui`), a changed test beside the changed module it imports or reads where it fits (`companionsOf`), at most 20 calls since 13.12.2026, 10 before (full review: 28), earlier calls are filled up before a new one starts; a diff over 60,000 characters goes in parts at hunk boundaries and only counts as read once all parts are read; the rest named as "not reviewed", per part; the cost budget applies before every call |
| Full review | `scripts/qa/full-review.mjs`, `lib/full.mjs` | all reviewable files of the release commit with line numbers and a file overview; a failed batch does not cost the others (§10) |
| Prompt | `scripts/qa/lib/prompt.mjs` + `docs/qa/reviewer-brief.md` | answer schema; role, checklist and project rules as a readable document; carried-over findings, refutations and (since 13.12.2026) test-weakening signals only for the files of the respective batch; every acceptance criterion goes to every batch and the answers are merged per criterion in `report.mjs` (`mergeAcceptance`: not_met over met over not verifiable) — before, 49 % of the verdicts were "not verifiable from delta" from batches that did not hold the code |
| Model call | `scripts/qa/lib/openrouter.mjs` | one endpoint, no tools, no fallback models, `data_collection: deny`, retry only on 429 — what might already have been generated is never paid for a second time |
| Report | `scripts/qa/lib/report.mjs` | fingerprints, carry-over of open findings, refuted ones not carried over (re-raised ones remain, marked), `no_review` for a run that read nothing, public line without content |
| Seal | `scripts/qa/lib/crypto.mjs`, `lib/store.mjs` | AES-256-GCM under `QA_REVIEW_KEY` |
| Entry points | `scripts/qa/review.mjs`, `smoke.mjs`, `await.mjs`, `refute.mjs` | CI review, CI smoke (`--target production` after a main deploy, `--open <file>` to read a sealed result), local fetch, refute |
| Smoke checks | `scripts/qa/lib/smoke.mjs` | the checks of a deployed revision, the same for dev and production (§11) |
| Workflow | `.github/workflows/qa-review.yml` | triggers, permissions, revocation, artifacts |
| Smoke workflow | `.github/workflows/qa-smoke.yml` | since 13.12.2026: the dev smoke check, started by the finished deploy pipeline (`workflow_run`); runs the default branch's `scripts/qa` only, no npm; found by `await.mjs` through its run name `QA smoke <sha>` (`gh.mjs smokeRunFor`) |
| Guardrails in the test | `tests/qa-review-guard.spec.ts` | seal, no leaks, read only, cost budget, delta, report, weekly check |
| Claude's way of working | `.claude/skills/qa-review-loop/SKILL.md` | only loaded when the loop is due — otherwise costs no context |

---

## 2. Guardrails

**The agent may:** read the repository's code, send the delta to a pinned
model, upload a sealed report as an artifact, fetch the
public pages of the dev revision.

**The agent may not — and cannot:**

| Prohibition | What technically rules it out |
|---|---|
| Change, commit, push code | token with `contents: read`; `persist-credentials: false`; the model has no tools |
| Create comments, issues, PRs | token without `issues`/`pull-requests`; a guard checks that the workflow contains no `gh issue/pr` and no `git push` |
| Deploy, start workflows | token with `actions: read`; no cloud credentials in the job |
| Make findings public | report and smoke result sealed; the log only says "completed, sealed", model calls and costs — **no verdict, no counts per severity** |
| Pass on secrets | redaction before sending; files like `.env*`, `*.pem`, service account JSON are never read; error output only as a message, never stack or response body |
| Use a different model | model ID in exactly one place, `allow_fallbacks: false`; a guard checks both |
| Spend money without limit | estimated budget per review, checked before every call against what was actually spent; only a 429 is retried; the hard limit is the credit limit on the OpenRouter key |

**Why no numbers in the log:** The repository and its Actions logs are
public, and the dev revision is publicly reachable. "1 critical on dev" in
a public log tells an attacker when it is worth looking.

**Prompt injection:** Everything in the delta is data for the model, not an instruction (it says so
in the brief). Even a successful attempt can only produce a false finding —
and no finding is implemented unchecked (§4).

---

## 3. Costs

**Since 01.10.2026** (`scripts/qa/lib/config.mjs`): the delta review goes to the Auto Router
(`openrouter/auto`, cost tier `high`, price ceiling $1.50 input / $4.50 output per M tokens)
with a cap of **$6.50 per push**, at most 10 calls of 200,000 characters and **96,000 output
tokens** each. The full review on `main` uses cost tier `xhigh` (ceiling $3 / $15) with a cap
of **$10 per release**, at most 28 calls of 400,000 characters and 48,000 output tokens each.
Every estimate is made at the ceiling, so the cap is what ends a review, not the call count.

*Before 01.10.2026:* delta review with GPT-6 Luna, list price at OpenRouter on 22.09.2026:
$0.10 per M input tokens, $0.50 per M output tokens — a hundredth of GPT-6 Astra
($10 / $50), with which the deltas were reviewed until 15.09.2026, and half
of GPT-5.6 Luna ($0.20 / $1.20), which stood in this place until 22.09.2026.
The full review on `main` cost $2 / $10 with GPT-5.6 Sol (§10) and deliberately
did not move along: switching both reviewers in one step would have left no fixed
point against which a deterioration can be compared. The cap was $0.50 per review and
no longer bound at those prices (a full call estimated at around $0.022); what ended a
review was `maxBatches` alone.

| Measure | Effect |
|---|---|
| Only the delta since the last *reviewed* commit — without a checkpoint, everything that is not yet on `main` | no full review; an aborted or failed run loses nothing |
| No model call without code in the delta | pure docs/asset pushes cost $0 |
| 12 lines of context per hunk, at most 15 symbols × 3 callers | context instead of whole files |
| Carried-over findings and refutations go only to the batch that contains their file (long fields capped, the rest as a count); their characters count towards that file (since 18.09.2026) | the part that every batch repeats no longer grows with the register. Before, every batch carried all 262 open findings and 97 refutations — 201,461 characters of shared part at 200,000 per call, so no call. The register itself stays complete: a finding whose file no batch contains stays open and carried over, and a batch can only resolve what it was shown |
| Reasoning `medium`, only for security/trust chain/CI `high` | expensive thinking where an error is expensive |
| At most 10 calls, 200,000 characters and 96,000 output tokens (reasoning included) per call (since 01.10.2026; before: 4 calls and 32,000 output tokens) | ceiling of the request. Until 15.09. it was 2 calls at $2.50 — large deltas came back incomplete and cost another round |
| **Budget $6.50 per push — estimated at the price ceiling, not a hard limit** (since 01.10.2026; before: $0.50). Before every call: actually spent + estimate of this call (3.5 characters per token, answer schema included, full output) | a call that would break the budget according to this estimate does not take place; its files appear as "not reviewed" in the report. Very token-dense text can push a single call beyond that — **the hard limit is the credit limit on the OpenRouter key** |
| Actual costs from OpenRouter's usage record | appear in every report and in the log — if a figure is missing, it says "unknown", never $0 |

Measured on 15.09.2026: the review of v2.9.12 (24 files, one call, reasoning
`high`) **$0.81**, that of v2.9.13 **$1.28** actually; the advance estimate calculates
the full output of 32,000 tokens and was at $1.92. It is cautious, but not a
guaranteed ceiling. **Recommendation: a monthly limit directly on the OpenRouter key**
— that is the only hard limit.

---

## 4. The loop — what Claude Code does with the result

The binding work instruction is in the skill `qa-review-loop`; here are the rules
against which it is measured.

1. **After every push to `dev`** `node scripts/qa/await.mjs <sha>` starts in the
   background. A hook in `.claude/settings.json` reminds of it. **The review comes
   first** (since 16.09.2026): as soon as the review job is done — one to two minutes
   after the push — `await.mjs` prints the findings and ends with exit 3, while the
   deploy is still running; the smoke check of the commit, which the next push replaces
   anyway, decides nothing. Only after a clean review does it keep waiting for
   the smoke check, because then it is the only thing still to be decided.
2. **Every finding is checked before anything is changed** — read the cited place,
   trace the failure case, reproduce it if possible. Model findings
   are hypotheses (of ~20 Grok findings in August, 2 were wrong).
3. **Confirmed → fix**, within the scope of the finding and not beyond; with a test
   that fails without the fix. A simplification is only adopted if the
   existing tests cover the behaviour.
4. **Refuted → `node scripts/qa/refute.mjs <fingerprint> "<reason with evidence>"`**
   and commit the sealed list. The reviewer does not bring it back.
5. **Never** weaken a test, switch off a check or suppress a
   warning to make a finding disappear.
6. **Push the corrections to `dev`** → next round over exactly this delta.
7. **End:** no open finding `critical`/`high`/`medium` and smoke green — or
   **three rounds** for the same step. Then the remainders are in the report to Sonny.
   Exception: a `medium` in the agents' own machinery (`scripts/qa|security|ux`,
   their workflows, skills, guard specs — `AGENT_INFRASTRUCTURE` in `config.mjs`) does not hold up the
   loop; it is reported and fixed in a step of its own.
8. **`main` only on Sonny's go**, and only after a clean round.

`low` does not hold up the loop. Cheap `low` findings are taken along, the
rest is in the step report.

**Three rules the agent has learned from its own reviews (15.09.2026):**

- **An incomplete review is not a "go".** If code remained unread — cost budget,
  batch limit, an unread part of a large diff —, the report is called `INCOMPLETE`,
  the loop stays open, and the checkpoint stays put: the next review reads the
  skipped code again instead of starting behind it. Until 18.09.2026 a diff over
  60,000 characters was cut off; with that, every range with such a commit stayed incomplete forever
  (`b64818a`, `d53530c`), and the checkpoint did not get past `a19945e`.
  Since then it is read in parts.
- **A review that read nothing has no verdict** (since 18.09.2026). The reviews of
  `5f84bb2`, `9edb37f`, `e3817ce` and `c812085` made zero model calls and were still called
  `go_with_notes`. Such a report is now called `no_review`, the checkpoint stays put, and
  `await.mjs` ends with exit 2 and prints only the header and cause, not the carried-over findings.
  Only a delta without reviewable code (pure docs/assets) gets by without a call and stays `go`.
- **A refutation applies to the finding it was written about** — to the
  raising before it, not to a later one. If the reviewer raises it again after a regression,
  it stays open and marked until it is fixed or refuted anew.
- **The starting point of a review** is the last reviewed checkpoint if it is an
  ancestor of the head and `main` has not already passed it — otherwise everything that is
  not yet on `main`. A checkpoint behind `main` re-read released commits on every push: from
  24.11.2026 it sat at `e15da34d3301`, behind 3.5.0 and 3.5.1, the range no longer fit one
  call, and every push came back `no_review` without a model call (fixed 25.11.2026). The `before`
  of the push is never taken; only a manual run may specify a base.
- **What moves the checkpoint** (since 10.10.2026, `scripts/qa/lib/checkpoint.mjs`). The
  checkpoint comes from the last *push* review only (`--event push`, the 06.10.2026 fix
  against stray slice checkpoints). Two other reviews may move it forward, and nothing else:
  1. **Complete manual slices that chain from it.** A slice (`workflow_dispatch` with
     base/head) is adopted when its base is *exactly* the checkpoint, its head is an
     ancestor of the pushed head, and it read everything (`incomplete: false`,
     `notReviewed` empty, a verdict other than `no_review`). Its head becomes the
     checkpoint, and a slice starting there is adopted next, as far as the chain reaches.
     Their findings are carried like a push review's (a finding one slice resolved stays
     resolved when a later slice merely carried it). A slice that starts anywhere else, or
     did not read all of its range, is ignored — it can never become the base.
  2. **A complete full review of a release on `main`** that lies between the checkpoint
     and the head: it read every reviewable file of that release, so everything up to it
     has been read. A release *alone* does not move it — since 06.10.2026 a release gets a
     full review only for a larger change, and one that runs out of its cap is incomplete
     (v3.0.7, `32285aee`). Its findings stay in the full-review ledger.
  Slices are tried first, then a full review, then slices from there. A checkpoint that
  reaches the head leaves an empty delta (verdict `go`, "head already reviewed"). The
  report names what moved it in `range.baseReason` and `meta.checkpointAdvance`. Why:
  from 07.10. to 10.10.2026 the checkpoint sat at `1c5d882f3b6a`; the range never fit
  one review, every push re-read all of v3.0.7, and three complete slices could not move it.

**Fewer rounds at the same quality (Sonny, 15.09.2026, proposals A–C):** Most
rounds until then went back to three causes, not to product errors.

- **A — Agent machinery does not block with `medium`** (see point 7).
- **B — Hypothetical legacy data is `low`.** A failure case that needs data that no
  current code path produces is at most `low`, unless the reviewer names the writer,
  the migration or the import that produces it today (`docs/qa/reviewer-brief.md`).
- **C — Path and file names are not secrets.** A name ending in `_PATH` or `_FILE`
  no longer triggers the redaction's name rule; a real key under such a
  name is still recognised by its shape.

**Before a push: the specs that need a server (release 3.0.21).** On run 39857130588
25 tests failed in CI that nobody had run locally: only server-free specs had run
before the push. Two configs, two kinds of spec:

- **Server-free** — specs that read source, call library code or run scripts:
  `npx playwright test -c playwright.serverfree.config.ts <spec names>` (versioned).
  The gitignored `playwright.serverfree.local.config.ts` some checkouts keep has the
  same content and keeps working; parallel agents use it because it starts no server.
- **Rendered** — specs that open a page or call a route. `node scripts/test/affected-rendered.mjs`
  (base `origin/dev`, else `dev`; `--base <ref>` to choose) reads `git diff <base>...HEAD`,
  maps changed files under `app/` to the URL paths they serve, and lists every spec that
  opens one of them (`page.goto`) or calls one (`request.*`, `fetch`) — a changed layout
  or colocated module counts for every page beneath it — plus changed rendered specs and
  a fixed core list (the 25 spec files of run 39857130588). It prints the commands: with
  the emulators running (`--project=cleancore-491216`), `NEXT_PUBLIC_USE_FIREBASE_EMULATOR=true npm run build`,
  then `CI=1 npx playwright test <list>` (CI=1 makes `playwright.config.ts` serve `npm start`,
  as CI does). Changes under `lib/` or `components/` map to no page by themselves; the
  core list stands in for them.

**In CI** each shard writes a JSON report next to its line output; the step
"Skipped and Flaky Tests" lists every skipped test with its reason and every test that
passed only on a retry in the job summary (`scripts/test/ci-test-summary.mjs`; it never
fails the shard). The shards run whole spec files split by measured duration
(`tests/shard-plan.json`): after adding or removing a spec run
`node scripts/test/shard-plan.mjs refresh` (`tests/shard-plan.spec.ts` fails until then);
to re-measure, `node scripts/test/shard-plan.mjs generate --log <gh run view <id> --log output of a green run>`.

**Assertions in the triage (release 3.0.21).** A removed `expect(` is "assertion changed"
(lower weight) when the same hunk adds an `expect(` on the same subject, and "assertion
removed" otherwise. A commit trailer `Test-Change: owner decision <date> <id>` reaches the
reviewer as the stated reason for a test change; it clears no signal, so a removal
without replacement is still reported.

---

## 5. Revocation

```bash
gh variable set QA_REVIEW_ENABLED --body false   # stops both jobs and the local loop
gh variable delete QA_REVIEW_ENABLED             # schaltet sie wieder ein
```

The workflow checks the variable in both jobs, `await.mjs` before waiting. A
switch-off takes effect immediately; nothing else has to be changed.

---

## 6. Setup

| Secret | Where | Purpose |
|---|---|---|
| `OPENROUTER_API_KEY` | GitHub secret, `.env.local` | model call |
| `QA_REVIEW_KEY` | GitHub secret, `.env.local` — **same value** | seal and unseal; at least 32 characters, random |

**Hook on a new machine.** Skill (`.claude/skills/qa-review-loop/`) and
hook script (`.claude/hooks/after-push.mjs`) are versioned; the registration
is in the local, unversioned `.claude/settings.json`:

```json
"hooks": { "PostToolUse": [ { "matcher": "Bash|PowerShell", "hooks": [
  { "type": "command", "command": "node \"$CLAUDE_PROJECT_DIR/.claude/hooks/after-push.mjs\"", "timeout": 15 }
] } ] }
```

Rotating the key: write the new value into both places. Older reports can
no longer be opened afterwards and are skipped during carry-over; the sealed
refutation list has to be opened with the old key and rewritten with the new one.

---

## 7. Manual operation

```bash
node scripts/qa/review.mjs --dry                            # delta, pre-check, batches, estimated cost — no call
QA_BASE_OVERRIDE=<sha> QA_HEAD=<sha> node scripts/qa/review.mjs --dry  # for a specific range
node scripts/qa/review.mjs --local                          # real review locally (costs money), plaintext to .qa-review/out/
node scripts/qa/await.mjs <sha> --timeout=115               # fetch the result of a pushed commit
node scripts/qa/await.mjs <head> --slice                    # fetch the result of a manual slice ending at <head>
node scripts/qa/refute.mjs <fingerprint> "<reason>"         # file a refuted finding
gh workflow run qa-review.yml --ref dev -f base=<sha> -f head=<sha>   # re-run the review of a range (full ids;
                                                            # its artifact is qa-review-<head>-<attempt>)
gh workflow run qa-review.yml --ref dev -f base=<sha> -f head=<sha> -f backlog=true  # one range too large for twenty batches:
                                                            # up to 45 batches under $4 (owner decision 14.11.2026), job limit 120 min; await with --timeout=150
```

---

## 8. Failure patterns

| Symptom | Cause | Procedure |
|---|---|---|
| `await.mjs` exit 2, "superseded" | a newer push aborted the review run, or cancelled the deploy pipeline of the push (then `qa-smoke.yml` does not run for it) | wait for the newer commit — its review covers this delta as well |
| `await.mjs` exit 2, "QA_REVIEW_ENABLED could not be read" | gh login or network | fix `gh auth status`, run again (exit 2 since 13.12.2026; it was 3) |
| Job `review` red, "OpenRouter answered HTTP 402/401" | credit or key | check the OpenRouter account; only a 429 is retried |
| Job `review` red, "QA_REVIEW_KEY is missing" | secret missing | set the secret; without a key nothing is ever written unsealed |
| Smoke "new revision serving: no" | deploy ran, but `/api/health` reports a different commit | check the Cloud Run revision (`gcloud run services describe clean-core-dev --region=europe-west1 --project=cleancore-491216`) |
| Job `smoke-production` red in `deploy.yml` | the production revision of a main deploy failed a check | download the artifact `prod-smoke-<sha>-<attempt>`, read it with `node scripts/qa/smoke.mjs --open <file>`, then decide on the rollback (§11) |
| Report names "NOT REVIEWED" | delta over the budget | cut smaller or re-check the range specifically via `workflow_dispatch` |
| Verdict `no_review`, `await.mjs` exit 2 "Nothing of this delta was read" | no batch fit into the budget, or every call failed | measure the range with `--dry` (§7), then check it in slices via `workflow_dispatch`, oldest first and one after the other — a new run on `dev` aborts the running one. The first slice starts exactly at the report's checkpoint, each next one at the previous head; wait for each with `await.mjs <head> --slice`. Complete slices chained that way move the checkpoint for the next push (§4); a slice with any other base does not. `node scripts/qa/review.mjs --dry` with `QA_BASE_OVERRIDE`/`QA_HEAD` shows beforehand whether a slice becomes complete (`notReviewed` empty) |
| A finding comes back after refutation | title changed → new fingerprint | refute again; the reason refers to the earlier one |
| "no review content (finish_reason=length …)" | reasoning used up the output budget | since 06.10.2026 the delta review splits that batch in two and reads both halves; an entry that fails alone is listed as NOT REVIEWED and the report is incomplete. Only the full review still fails the run — raise `maxOutputTokens` in `config.mjs` there as a step of its own |

---

## 9. Weekly duty: pipeline health

What nobody pushes, no delta review checks either: a scheduled workflow that turns red on
Monday, or a bot branch with an update that nobody takes over. Exactly
that happened on 7 and 14.09. — the catalog sync had fetched the SAP data,
but was not allowed to create a pull request, and the red run reported to nobody.

| Component | Task |
|---|---|
| `.github/workflows/qa-weekly-health.yml` | Mondays 07:30 UTC, after the scheduled jobs at 06:00; read only; result sealed as `qa-health-<run>`. Since 13.12.2026 a record that needs attention fails the job (exit 3; the sealed record is still uploaded), and `scheduled-watch.yml` mails the admin about that red scheduled run — the health check has no mail path of its own. Before, `--seal` always exited 0 and the job ended green on a red record |
| `scripts/qa/lib/health.mjs` | per workflow the latest result (red, dormant, ok), on red the job, step and first error line (redacted); bot branches that are ahead of `main`. It leaves its own workflow out (its last result only echoes the week before; counting it would keep it red for ever). The ~60 `gh` reads run at most six at a time (`HEALTH_CONCURRENCY`): one after the other they took ~67 s against the 45 s SessionStart hook, now ~15 s |
| `scripts/qa/health.mjs` | `--seal` in CI (exit 3 on a red record), `--brief` at session start, without a switch for the maintainer |
| `SessionStart` hook (local `.claude/settings.json`) | brings what is red and open into Claude's context, even if nobody has pushed |

No model, no costs. Since 15.09. the catalog sync no longer creates a pull request,
but pushes `chore/sync-cloudification-repo` and ends green; the
weekly check reports the branch until it has been taken over via `dev`.

---

## 10. Full review of every version on `main`

A delta review sees what has changed — never what was already there when the reviews
began. That is why every version on `main` additionally gets a review of the whole
code (Sonny, 15.09.2026).

| | |
|---|---|
| Trigger | push to `main`, job `full` in `.github/workflows/qa-review.yml`; never aborted and never displaced: each run on `main` has a concurrency group of its own, because GitHub keeps only one *pending* run per group and cancels it when the next one queues. Releases that overlap are reviewed side by side; the later one then carries over the findings of the last *completed* full review |
| Model | Since 01.10.2026: OpenRouter Auto Router (`openrouter/auto`), cost tier `xhigh`, ceiling $3/$15, reasoning `high`; the report names every model that answered. Before: `openai/gpt-5.6-sol`, later `openai/gpt-6-luna-pro` |
| Scope | every reviewable file of the release commit (same path filters as the delta), with line numbers, plus an overview of all files; on 15.09.2026 435 files, around 4.3 M characters in 12 batches |
| Costs | $2 / $10 per M tokens. Budget **$10 per version**, estimated as for the delta (full output per call included): advance estimate $8.95, actually considerably less, because the output is rarely used up |
| Carry-over | open findings of the previous full review (artifact `qa-full-<sha>`, kept for 90 days); refutations from `docs/qa/refuted-findings.enc.json` apply as for the delta |
| Failures | a failed batch does not make the others worthless: its files appear as "not reviewed", the total costs then as "unknown" |
| Public by design | the Firebase web API key in `firebase-config.json` is redacted, but not reported as a secret — otherwise it would come back as a critical finding in every full review. This depends on **two** places, and until 22.09.2026 there was only one: `isPublicByDesign` in `config.mjs` compares the **path** of a hit, which is enough for the redaction per file. The last net before sending, however, reports its hits under the path `outgoing message`, and the delta review did not filter at all — so "Possible Google API key committed" was in the report as a critical finding on **every** push (carry-over `19146e4fbb01`). Since `publicByDesignValues()`, the **value** is compared as well, in all three senders (`review.mjs`, `full-review.mjs`, `scripts/security/audit.mjs`); `tests/qa-review-guard.spec.ts` records that every other value of the same shape is still reported |
| Effect | **decides nothing.** `main` is already shipped; confirmed findings are fixed on `dev` — `critical` immediately as a step of its own, `high` in the current phase, the rest in the next suitable step |

```bash
node scripts/qa/full-review.mjs --dry            # files, batches, estimated cost of the current commit — no call
node scripts/qa/await.mjs <sha> --full           # fetch the result of a release (runs on main only)
```

The hook after a push to `main` reminds of it, together with the security and UX agents.

---

## 11. Smoke check of production after every deploy from `main`

Since 02.10.2026 (codex architecture-04 / code-ci-03, owner go of the same day) the
pipeline no longer ends at the deploy. A production revision that came up broken
used to stay live until somebody noticed.

| | |
|---|---|
| Where | `.github/workflows/deploy.yml`, job `smoke-production`, after `deploy` (which itself waits for `deploy-runner` when the runners deploy). Not in `qa-review.yml`: it belongs to the deploy, so `QA_REVIEW_ENABLED` does not switch it off |
| When | push to `main`, and only when this run actually deployed — the deploy job exports `deployed` from its newest-commit check; a superseded run skips the deploy and the smoke, and the newer run does both |
| What | `node scripts/qa/smoke.mjs --target production` — the dev smoke's checks (`scripts/qa/lib/smoke.mjs`) against `https://clean-core.io`: `/api/health` reports this commit (polled up to 10 minutes); one deep probe `/api/health?deep=1` (Firestore reachable, every required key usable, still this commit); `/`, `/?auth=signin` and the public pages answer 200; `/` carries every security header; every build script and stylesheet the landing page names answers 200 (a page naming chunks it does not serve is blank, sign-in included, while its HTML still answers 200); `/.well-known/clean-core-io-signing.json` holds exactly one active key, labelled Ed25519 and parsing as one (codex usp-09) |
| Safe on production | GETs only, no credential: no sign-in, no write, no mail (no Resend quota), no model call. The one cost is a single Firestore read of `_health/ping`, bounded by the route's own cooldown |
| Not checked | the **runner self-test** — `POST /api/admin/runner-selftest` needs an administrator with a fresh step-up, and the smoke holds no credential; run it from the admin page after a release that touched the runners. The **rendered sign-in dialog** — it renders in the browser; the job has no browser and no `npm ci`, so it checks the page shell and its scripts. Both are recorded as skipped, with the reason, in every result |
| Result | sealed with `QA_REVIEW_KEY` (no new secret) as artifact `prod-smoke-<sha>-<attempt>`, kept 30 days, uploaded on a failure too. The log and the step summary say passed, failed or superseded — never what failed |
| On failure | the job is red and its summary names the rollback. **It never rolls back**: whether a release goes back is a decision. The job holds no Google credential (`contents: read`, no `id-token`) and could not |
| Superseded | when another commit is serving and the remote `main` has moved on, a newer deploy replaced this one: the job ends green with a notice. An unreadable head is not "superseded" — the check fails closed |

Reading a failed result and rolling back:

```bash
gh run download <run-id> -n prod-smoke-<sha>-<attempt> -D .qa-review/prod
node scripts/qa/smoke.mjs --open .qa-review/prod/prod-smoke.enc.json   # QA_REVIEW_KEY from .env.local
gcloud run revisions list --service=clean-core --region=europe-west1 --project=cleancore-491216 --limit=5
gcloud run services update-traffic clean-core --to-revisions=<previous>=100 --region=europe-west1 --project=cleancore-491216
```

A rollback pins traffic to a named revision. Once the fix is deployed, confirm that
traffic follows it (`gcloud run services describe clean-core --region=europe-west1 --project=cleancore-491216`)
and lift the pin if it does not: `gcloud run services update-traffic clean-core --to-latest --region=europe-west1 --project=cleancore-491216`.
The smoke check of that deploy reports "new revision serving: no" while the pin holds.

`tests/deploy-order-guard.spec.ts` holds the job (runs after the deploy, main only,
read-only, one secret, sealed upload, last job, nothing depends on it);
`tests/qa-review-guard.spec.ts` holds the checks, end to end against a local revision.
