#!/usr/bin/env node
/**
 * The maintainer's end of the loop: wait for the QA run of a pushed commit,
 * fetch its sealed artifacts, open them locally and print what needs doing.
 *
 *   node scripts/qa/await.mjs [commit] [--timeout=115]          the delta review and smoke check of a push to dev
 *   node scripts/qa/await.mjs <commit> --full [--timeout=120]    the full review of a release on main
 *   node scripts/qa/await.mjs <head> --slice [--timeout=115]     a manual slice review (workflow_dispatch) ending at <head>
 *
 * Exit codes — the loop is driven by these, so they are part of the contract:
 *   0  go: no blocking finding and the smoke check passed (--full: no blocking finding and nothing unread;
 *      --slice: no blocking finding and nothing unread — a slice has no smoke check)
 *   3  work to do: blocking findings, or the smoke check did not pass (--full: findings to verify and schedule)
 *   2  no result: the run failed, was superseded, timed out, or the loop is revoked or its switch could not be
 *      read — or the review read none of its code (verdict `no_review`): a run that read nothing has no result
 *      either, however many carried findings its report lists
 *
 * The review comes first. On dev the review job finishes a minute or two after
 * the push; the smoke check behind it waits for the Cloud Run deploy, which
 * takes fourteen. This used to wait for the whole run, so findings sat in an
 * artifact for twelve minutes while nothing happened. Now the review is
 * printed as soon as its job is done: with findings, that is the result (exit
 * 3, smoke noted as pending — the push that fixes them supersedes it anyway);
 * with a clean review, the smoke check is the only thing left to decide, so
 * the wait continues for it (Sonny, 16.09.2026).
 *
 * Since 13.12.2026 the smoke check is its own workflow, qa-smoke.yml, started by the finished deploy pipeline of
 * the push (`workflow_run`). Its run belongs to the default branch, so it is found by its name `QA smoke <sha>`
 * (gh.mjs smokeRunFor); a deploy pipeline that was cancelled by a newer push means no smoke check will come, and
 * that is "superseded" like a cancelled review.
 *
 * Plaintext reports are written under .qa-review/ (git-ignored) and nowhere else.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gh, ghJson, jobsOf, killSwitch, sliceRunFor, smokeRunFor, waitForJob, waitForRun } from './lib/gh.mjs';
import { git } from './lib/git-delta.mjs';
import { isBlocking, needsAnotherRound, readNothing, renderHeader, renderText } from './lib/report.mjs';
import { SMOKE_WAIT, renderSmoke } from './lib/smoke.mjs';
import { LOCAL_DIR, loadDotEnv, sealedReports } from './lib/store.mjs';

const arg = process.argv.slice(2).find((a) => !a.startsWith('--'));
const FULL = process.argv.includes('--full');
/** A manual slice: its run belongs to the tip it was dispatched on, so it is found by its artifact's head (gh.mjs sliceRunFor). */
const SLICE = !FULL && process.argv.includes('--slice');
/** A dev push is done when its smoke check is: the deploy pipeline, then the smoke job's own limit, plus queueing. */
const timeoutMin = Number((process.argv.find((a) => a.startsWith('--timeout=')) || (FULL ? '--timeout=120' : `--timeout=${SMOKE_WAIT.pipelineMinutes + SMOKE_WAIT.jobMinutes + 15}`)).split('=')[1]);

/** 'revoked', 'on' or 'unknown' (see killSwitch); anything but 'on' stops. */
const switchState = () => killSwitch('QA_REVIEW_ENABLED');

/**
 * A review that read nothing is not a list of work: its findings are the carried register, not a judgement of
 * this commit. Only the header is printed, and what to do about it.
 */
function reportNothingRead(report, file, full) {
  console.log(`\n${renderHeader(report)}`);
  console.log(`\n${report.findings.length} carried finding(s) unchanged — full report: ${file}`);
  console.log(
    full
      ? 'Nothing of this release was read; the reasons are under NOT REVIEWED above. Fix the cause on dev — the next release gets its full review.'
      : `Nothing of this delta was read. Review it in slices that fit: gh workflow run qa-review.yml --ref dev -f base=<sha> -f head=<sha>, oldest first, the first one from base=${String(report.range?.checkpoint || report.range?.base || '<checkpoint>').slice(0, 12)}, each waited for with \`await.mjs <head> --slice\`. Complete slices that chain from the checkpoint move it for the next push (docs/QA-REVIEW-LOOP.md §8).`,
  );
}

/**
 * The artifacts of exactly this run and attempt, downloaded fresh. Called once
 * when the review job is done, and once more when the whole run is — the smoke
 * artifact does not exist the first time.
 */
function collect(run, short) {
  const jobs = jobsOf(run.databaseId);
  const attempt = String(ghJson(['run', 'view', String(run.databaseId), '--json', 'attempt'])?.attempt ?? '');
  // A fresh directory for exactly this run: artifacts left from an earlier run of
  // the same commit must never stand in for a newer run that produced none.
  const dir = join(LOCAL_DIR, 'runs', `${short}-${run.databaseId}-${attempt}`);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  try {
    gh(['run', 'download', String(run.databaseId), '-D', dir]);
  } catch {
    /* an artifact may be missing when its job failed or has not run yet; reported below */
  }
  // A result counts only when it belongs to this commit and this attempt, and its
  // job in this attempt succeeded. A re-run keeps the run id and the artifacts of
  // earlier attempts (QA reviews of 221f2d11768c and 2f9b128bafd4).
  const succeeded = (prefix) => jobs.some((j) => j.name.startsWith(prefix) && j.conclusion === 'success');
  const current = (meta) => !attempt || String(meta?.attempt ?? '') === attempt;
  return { jobs, dir, succeeded, current };
}

async function main() {
  const state = switchState();
  if (state === 'revoked') {
    console.log('QA loop revoked (repository variable QA_REVIEW_ENABLED=false). Nothing to wait for.');
    return 2;
  }
  if (state !== 'on') {
    // No result, not work to do: exit 2, as the header says (until 13.12.2026 this returned 3).
    console.log('The repository variable QA_REVIEW_ENABLED could not be read (gh login or network). Stopping; run again once gh works.');
    return 2;
  }
  const secret = process.env.QA_REVIEW_KEY || loadDotEnv().QA_REVIEW_KEY;
  if (!secret) throw new Error('QA_REVIEW_KEY is not in the environment or .env.local.');

  const sha = git(['rev-parse', arg || 'HEAD']);
  const short = sha.slice(0, 12);
  const deadline = Date.now() + timeoutMin * 60_000;
  console.log(`Waiting for the QA run of ${short} (up to ${timeoutMin} min)…`);

  // A release on main is one job; a push to dev is two, and the review is not
  // made to wait for the smoke check.
  const wait = FULL ? waitForRun : (workflow, commit, opts) => waitForJob(workflow, commit, 'Delta review', opts);
  const run = await wait('qa-review.yml', sha, { timeoutMs: deadline - Date.now(), branch: FULL ? 'main' : 'dev', ...(SLICE ? { find: sliceRunFor } : {}) });
  if (!run) {
    console.log(
      SLICE
        ? `No finished slice review of ${short} on dev within ${timeoutMin} min (artifact qa-review-${sha}-<attempt>). Was it dispatched with head=${short}?`
        : `No QA run exists for ${short} on ${FULL ? 'main' : 'dev'}. Was it pushed there? A manual slice ending there: add --slice.`,
    );
    return 2;
  }
  if (run.timedOut) {
    console.log(`QA run ${run.databaseId} for ${short} has not finished after ${timeoutMin} min.`);
    return 2;
  }
  if (run.conclusion === 'cancelled') {
    console.log(`QA run for ${short} was superseded by a newer push. Await the newer head — its review covers this delta too.`);
    return 2;
  }

  let { jobs, dir, succeeded, current } = collect(run, short);
  if (FULL) {
    // A release on main has no smoke check here and gates nothing: the full review is read, verified and scheduled.
    // Since 06.10.2026 only a larger change gets one (scripts/qa/full-scope.mjs): a skipped full review on a run
    // whose decision job succeeded is nothing to do, not a missing report.
    if (jobs.some((j) => j.name.startsWith('Full review needed') && j.conclusion === 'success') && jobs.some((j) => j.name.startsWith('Full review of') && j.conclusion === 'skipped')) {
      console.log(`No full review for ${short}: the change since the last fully reviewed release is under the thresholds (see the run summary). Every push in it had its delta review on dev.`);
      return 0;
    }
    const full = succeeded('Full review of') ? sealedReports(dir, secret, 'qa-full.enc.json').find((r) => r.range?.head === sha && current(r.meta?.run)) || null : null;
    if (!full) {
      console.log(`QA run ${run.databaseId} produced no readable full review. Jobs: ${jobs.map((j) => `${j.name}=${j.conclusion}`).join(', ')}`);
      console.log(`Log (failed steps only): gh run view ${run.databaseId} --log-failed`);
      return 2;
    }
    writeFileSync(join(LOCAL_DIR, `${short}.full.json`), JSON.stringify(full, null, 2));
    if (readNothing(full)) {
      reportNothingRead(full, join(LOCAL_DIR, `${short}.full.json`), true);
      return 2;
    }
    console.log(`\n${renderText(full)}`);
    return isBlocking(full) || full.incomplete ? 3 : 0;
  }

  const review = succeeded('Delta review') ? sealedReports(dir, secret).find((r) => r.range?.head === sha && current(r.meta?.run)) || null : null;
  if (!review) {
    console.log(`QA run ${run.databaseId} produced no readable report. Jobs: ${jobs.map((j) => `${j.name}=${j.conclusion}`).join(', ')}`);
    console.log(`Log (failed steps only): gh run view ${run.databaseId} --log-failed`);
    return 2;
  }
  writeFileSync(join(LOCAL_DIR, `${short}.review.json`), JSON.stringify(review, null, 2));

  // Nothing read, nothing decided: not a go, and not a list of findings to work through either.
  if (readNothing(review)) {
    reportNothingRead(review, join(LOCAL_DIR, `${short}.review.json`), false);
    return 2;
  }

  // A slice has no smoke check: its review is the whole result. A complete one also moves the push checkpoint
  // when it starts exactly there (checkpoint.mjs).
  if (SLICE) {
    console.log(`\n${renderText(review)}\n\nSlice ${String(review.range.base || '').slice(0, 12)}..${short} — no smoke check for a manual run.`);
    return needsAnotherRound(review) ? 3 : 0;
  }

  // Findings first: the smoke check of a commit about to be superseded decides nothing.
  if (needsAnotherRound(review)) {
    console.log(`\n${renderText(review)}\n\nSmoke: not awaited — the findings above come first; the push that fixes them gets its own smoke check (qa-smoke.yml).`);
    return 3;
  }

  // A clean review: the smoke check is what remains to decide. It runs in qa-smoke.yml once the deploy pipeline of
  // this commit has finished, and is found by its run name (gh.mjs smokeRunFor).
  console.log(`\n${renderText(review)}\n\nReview clean — waiting for the smoke check of ${short} (qa-smoke.yml, after the deploy pipeline)…`);
  const done = await waitForRun('qa-smoke.yml', sha, { timeoutMs: deadline - Date.now(), find: smokeRunFor });
  if (!done || done.timedOut) {
    console.log(`Smoke check of ${short} has not finished after ${timeoutMin} min.`);
    return 2;
  }
  if (done.conclusion === 'cancelled') {
    console.log(done.pipelineSuperseded ? `The deploy pipeline of ${short} was superseded by a newer push, so it has no smoke check. Await the newer head.` : `The smoke check of ${short} was cancelled. Await the newer head, or re-run it.`);
    return 2;
  }
  ({ jobs, dir, succeeded, current } = collect(done, short));
  const smoke = succeeded('Smoke check') ? sealedReports(dir, secret, 'qa-smoke.enc.json').find((s) => s.head === sha && current(s.run)) || null : null;
  if (smoke) writeFileSync(join(LOCAL_DIR, `${short}.smoke.json`), JSON.stringify(smoke, null, 2));

  console.log(`\n${renderText(review)}\n\n${renderSmoke(smoke)}`);
  return needsAnotherRound(review) || !smoke?.ok ? 3 : 0;
}

main()
  .then((code) => process.exit(code))
  .catch((err) => {
    console.error(`QA await failed: ${err?.message || err}`);
    process.exit(2);
  });
