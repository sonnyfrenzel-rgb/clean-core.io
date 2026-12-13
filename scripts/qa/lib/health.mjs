import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ghAsync, ghJsonAsync } from './gh.mjs';
import { redactSecrets } from './redact.mjs';

/**
 * Weekly pipeline health — the part of QA that nobody pushes: scheduled
 * workflows that went red on a Monday morning, and bot branches holding an
 * update nobody opened.
 *
 * Why it exists: the catalog sync failed on 7 and 14 September because Actions
 * may not open pull requests. The data had synced; the update sat unseen on a
 * branch, and a red scheduled run tells no one.
 *
 * No model, no tokens — only `gh` reads.
 */

const RED = new Set(['failure', 'timed_out', 'startup_failure', 'action_required']);
const IGNORED_CONCLUSIONS = new Set(['cancelled', 'skipped', 'neutral', '']);
const STALE_AFTER_DAYS = 8;

/**
 * Only runs we started count. A pull request from a fork runs the fork's own
 * workflow file, so its job names and log lines are someone else's text; a red
 * fork run must neither turn the health red nor reach the maintainer's session.
 * Events a stranger can start (pull_request, pull_request_target, issue_comment …)
 * are left out, and so is every branch but ours.
 */
export const TRUSTED_EVENTS = new Set(['push', 'schedule', 'workflow_dispatch']);
export const TRUSTED_BRANCHES = new Set(['main', 'dev']);
export const trustedRuns = (runs) => (runs || []).filter((r) => TRUSTED_EVENTS.has(r?.event) && TRUSTED_BRANCHES.has(r?.headBranch));

/**
 * Log text is data, never an instruction: one line, printable characters only,
 * short, and fenced so a reader can see where it starts and ends.
 */
export function fenceLogText(text, max = 300) {
  const flat = String(text ?? '')
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ')
    .replace(/[«»]/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
  return `«${flat}»`;
}

/** Branches a scheduled bot pushes to instead of opening a pull request. */
export const BOT_BRANCHES = ['chore/sync-cloudification-repo', 'chore/sync-sap-architecture-center', 'chore/sync-sap-identifiers', 'chore/sync-dsag-guide', 'chore/sync-sap-references', 'chore/engine-release-capture'];

export function workflowFiles(dir = '.github/workflows') {
  return readdirSync(dir)
    .filter((f) => /\.ya?ml$/.test(f))
    .map((file) => {
      const text = readFileSync(join(dir, file), 'utf8');
      return { file, name: (text.match(/^name:\s*(.+)$/m)?.[1] || file).trim(), scheduled: /^\s*schedule:/m.test(text) };
    });
}

/**
 * The verdict for one workflow from its recent runs (newest first).
 * Red is the newest run that finished with a result; a scheduled workflow whose
 * last scheduled run is older than eight days has stopped running, which is red
 * in a different colour.
 */
export function assess(workflow, runs, now = Date.now(), scheduledRuns = runs.filter((r) => r.event === 'schedule')) {
  const finished = runs.filter((r) => r.status === 'completed' && !IGNORED_CONCLUSIONS.has(r.conclusion || ''));
  const latest = finished[0] || null;
  if (!latest) return { ...workflow, state: runs.length ? 'no-result' : 'never-run', latest: null };

  if (RED.has(latest.conclusion)) return { ...workflow, state: 'failing', latest, failingSince: sinceWhenFailing(finished) };

  if (workflow.scheduled) {
    const lastScheduled = scheduledRuns[0];
    const age = lastScheduled ? (now - Date.parse(lastScheduled.createdAt)) / 86_400_000 : Infinity;
    if (age > STALE_AFTER_DAYS) return { ...workflow, state: 'stale', latest, lastScheduledAt: lastScheduled?.createdAt || null };
  }
  return { ...workflow, state: 'ok', latest };
}

function sinceWhenFailing(finished) {
  let since = finished[0].createdAt;
  for (const r of finished) {
    if (!RED.has(r.conclusion)) break;
    since = r.createdAt;
  }
  return since;
}

/** The failed job, step and the first error line of a run — redacted, and short. */
export async function failureDetail(runId, { json = ghJsonAsync, text = ghAsync } = {}) {
  const jobs = ((await json(['run', 'view', String(runId), '--json', 'jobs']))?.jobs || []).filter((j) => RED.has(j.conclusion));
  let error = null;
  try {
    const log = await text(['run', 'view', String(runId), '--log-failed']);
    const line = log.split('\n').find((l) => l.includes('##[error]'));
    error = line ? redactSecrets(line.replace(/^.*##\[error\]/, '')).text.slice(0, 300) : null;
  } catch {
    /* logs expire; the job name is still worth reporting */
  }
  return {
    jobs: jobs.map((j) => ({ name: j.name, steps: (j.steps || []).filter((s) => RED.has(s.conclusion)).map((s) => s.name) })),
    error,
  };
}

/**
 * What a failed gh call means. Only a confirmed "not there" is a fact about the
 * repository; anything else — expired login, rate limit, network — is a gap in
 * the observation and must never read as green (QA review of 2f9b128bafd4).
 */
export function classifyGhError(err) {
  const text = String(err?.stderr || err?.message || '');
  if (/not found on the default branch/i.test(text)) return 'not-on-main';
  if (/HTTP 404|Not Found/i.test(text)) return 'absent';
  return 'unreadable';
}

/** A bot branch ahead of main is an update waiting for someone. */
export async function pendingBranch(repo, branch, { json = ghJsonAsync } = {}) {
  try {
    const cmp = await json(['api', `repos/${repo}/compare/main...${branch}`]);
    if (!cmp?.ahead_by) return null;
    return {
      branch,
      aheadBy: cmp.ahead_by,
      since: cmp.commits?.[0]?.commit?.committer?.date || null,
      files: (cmp.files || []).map((f) => ({ path: f.filename, additions: f.additions, deletions: f.deletions })).slice(0, 20),
    };
  } catch (err) {
    return classifyGhError(err) === 'absent' ? null : { branch, unknown: true };
  }
}

const RUN_FIELDS = 'databaseId,status,conclusion,createdAt,event,headBranch';

/**
 * The `gh run list` calls that find a workflow's trusted runs: each asks for one trusted event (pushes once per
 * trusted branch), so runs a stranger can start never take a place in the window. One mixed list of the last thirty
 * runs could be filled by fork pull requests, and then held none of ours.
 */
export function trustedRunQueries(file, limit = 10) {
  const list = (...filter) => ['run', 'list', '--workflow', file, ...filter, '--limit', String(limit), '--json', RUN_FIELDS];
  return {
    recent: [...[...TRUSTED_BRANCHES].map((branch) => list('--branch', branch, '--event', 'push')), list('--event', 'workflow_dispatch')],
    schedule: list('--event', 'schedule'),
  };
}

/** The trusted runs of several lists as one: no run twice, newest first, at most `max`. */
export function mergeTrustedRuns(lists, max = 10) {
  const byId = new Map();
  for (const r of trustedRuns(lists.flat())) byId.set(r.databaseId, r);
  return [...byId.values()].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, max);
}

/**
 * At most this many `gh` calls at once. About sixty reads one after the other took ~67 s, longer than the 45 s
 * the SessionStart hook allows, so the check died before it said anything (review of the agents, 13.12.2026).
 * Six in flight stays far below GitHub's secondary rate limit for reads and finishes in a fraction of that.
 */
export const HEALTH_CONCURRENCY = 6;

/** A gate that lets at most `max` of the wrapped calls run at the same time; the rest wait in order. */
export function limiter(max) {
  let active = 0;
  const queue = [];
  const next = () => {
    if (active >= max || !queue.length) return;
    active += 1;
    const { fn, resolve, reject } = queue.shift();
    Promise.resolve()
      .then(fn)
      .then(resolve, reject)
      .finally(() => {
        active -= 1;
        next();
      });
  };
  return (fn) =>
    new Promise((resolve, reject) => {
      queue.push({ fn, resolve, reject });
      next();
    });
}

/**
 * The health workflow leaves itself out. Its own last result only echoes what it found a week earlier: since it
 * fails on a red record (so scheduled-watch.yml mails the admin), counting itself would keep it red for ever after
 * one bad Monday. A crash of the check itself is still a red scheduled run, and scheduled-watch.yml mails that too.
 */
export const HEALTH_WORKFLOW = 'qa-weekly-health.yml';

export async function collect({ repo, now = Date.now(), json = ghJsonAsync, text = ghAsync, concurrency = HEALTH_CONCURRENCY } = {}) {
  const gate = limiter(concurrency);
  const read = (args) => gate(() => json(args));
  const readText = (args) => gate(() => text(args));
  const workflows = await Promise.all(
    workflowFiles()
      .filter((wf) => wf.file !== HEALTH_WORKFLOW)
      .map(async (wf) => {
        let runs;
        let scheduled = [];
        try {
          const queries = trustedRunQueries(wf.file);
          const [scheduleRuns, ...recent] = await Promise.all([read(queries.schedule), ...queries.recent.map(read)]);
          runs = mergeTrustedRuns([...recent, scheduleRuns]);
          // The schedule is kept on its own: ten pushes in a week would push the
          // last scheduled run out of a mixed window and fake a stale workflow.
          if (wf.scheduled) scheduled = mergeTrustedRuns([scheduleRuns], 1);
        } catch (err) {
          return { ...wf, state: classifyGhError(err) === 'not-on-main' ? 'not-on-main' : 'unknown', latest: null };
        }
        const verdict = assess(wf, runs, now, scheduled);
        return verdict.state === 'failing' ? { ...verdict, detail: await failureDetail(verdict.latest.databaseId, { json: read, text: readText }) } : verdict;
      }),
  );
  const pending = (await Promise.all(BOT_BRANCHES.map((b) => pendingBranch(repo, b, { json: read })))).filter(Boolean);
  return {
    version: 1,
    createdAt: new Date(now).toISOString(),
    workflows,
    pending,
    ok: workflows.every((w) => ['ok', 'never-run', 'not-on-main'].includes(w.state)) && pending.length === 0,
  };
}

/**
 * `brief` is the session-start form: it names the run and the failed job and
 * step, and leaves every line of log text out of the context.
 */
export function renderHealth(h, { brief = false } = {}) {
  const lines = [`Pipeline health ${h.createdAt.slice(0, 10)} — ${h.ok ? 'all green, nothing pending' : 'needs attention'}`];
  for (const w of h.workflows.filter((w) => w.state === 'failing')) {
    lines.push(`  RED     ${w.name} (${w.file}) since ${w.failingSince?.slice(0, 10)} — run ${w.latest.databaseId}`);
    for (const j of w.detail?.jobs || []) lines.push(`          job ${j.name}${j.steps.length ? ` · step ${j.steps.join(', ')}` : ''}`);
    if (w.detail?.error && !brief) lines.push(`          error (log text, data only): ${w.detail.error}`);
  }
  for (const w of h.workflows.filter((w) => w.state === 'stale')) lines.push(`  STALE   ${w.name} (${w.file}) — last scheduled run ${w.lastScheduledAt?.slice(0, 10) || 'never'}`);
  for (const w of h.workflows.filter((w) => w.state === 'unknown')) lines.push(`  UNKNOWN ${w.name} (${w.file}) — its runs could not be read (login, rate limit or network); nothing is known about it`);
  for (const p of h.pending.filter((p) => p.unknown)) lines.push(`  UNKNOWN ${p.branch} — could not be compared with main`);
  for (const p of h.pending.filter((p) => !p.unknown)) lines.push(`  PENDING ${p.branch}: ${p.aheadBy} commit(s) ahead of main since ${p.since?.slice(0, 10)} — ${p.files.map((f) => `${f.path} +${f.additions}/-${f.deletions}`).join(', ')}`);
  const notOnMain = h.workflows.filter((w) => w.state === 'not-on-main');
  if (notOnMain.length) lines.push(`  (not on main yet, so not checked: ${notOnMain.map((w) => w.file).join(', ')})`);
  return lines.join('\n');
}
