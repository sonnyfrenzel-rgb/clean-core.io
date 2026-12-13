import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * A red scheduled run reaches the admin the same day (13.12.2026): the SAP syncs and Security CI were red for a week
 * from 07.12.2026 and nobody heard of it. `scheduled-watch.yml` mails on every failed scheduled run of the workflows
 * it names — so every workflow with a schedule must be named there, and the watch itself must not depend on anything
 * that can fail with the run it reports (no checkout, no npm, no repository code).
 */

const DIR = '.github/workflows';
const WATCH = 'scheduled-watch.yml';

function nameOf(src: string): string {
  const m = /^name:\s*(.+)$/m.exec(src);
  return m ? m[1].trim().replace(/^['"]|['"]$/g, '') : '';
}

test('every scheduled workflow is watched', () => {
  const watch = readFileSync(join(DIR, WATCH), 'utf8');
  const block = /workflow_run:\s*\n\s*workflows:\s*\n((?:\s*-\s*.+\n)+)/.exec(watch);
  expect(block, 'scheduled-watch.yml lists its workflows under workflow_run').not.toBeNull();
  const watched = new Set([...block![1].matchAll(/-\s*(.+)/g)].map((m) => m[1].trim()));
  const scheduled = readdirSync(DIR)
    .filter((f) => /\.ya?ml$/.test(f) && f !== WATCH)
    .map((f) => readFileSync(join(DIR, f), 'utf8'))
    .filter((src) => /^\s*schedule:/m.test(src))
    .map(nameOf);
  expect(scheduled.length).toBeGreaterThan(5);
  expect(scheduled.filter((n) => !watched.has(n)), 'add these workflow names to scheduled-watch.yml').toEqual([]);
});

test('the watch shares no failure with what it reports', () => {
  // The YAML without its comment lines: the header explains why there is no `npm ci`, and must be allowed to say so.
  const watch = readFileSync(join(DIR, WATCH), 'utf8')
    .split('\n')
    .filter((line) => !/^\s*#/.test(line))
    .join('\n');
  expect(watch).not.toMatch(/actions\/checkout|setup-node|npm (ci|install)|npx |tsx /);
  expect(watch).toContain("github.event.workflow_run.event == 'schedule'");
  expect(watch).toContain("github.event.workflow_run.head_branch == 'main'");
  expect(watch).toContain('permissions: {}');
  // The repository is public: neither the recipient nor the mail is printed.
  expect(watch).not.toMatch(/console\.log\([^)]*(to|text|subject)\b/);
});

/**
 * The alert itself, executed (QA review of d3cbe5cdb07d): the inline script is taken from the workflow as it stands and
 * run under Node with `fetch` replaced, so a later edit that drops the request, sends it elsewhere or swallows a
 * refusal fails here instead of leaving a red scheduled run unheard.
 */
function alertScript(): string {
  const src = readFileSync(join(DIR, WATCH), 'utf8');
  const m = /node --input-type=module -e '\n([\s\S]*?)\n\s*'\s*$/m.exec(src);
  expect(m, 'the alert is one inline node script').not.toBeNull();
  return m![1];
}

function runAlert(status: number) {
  const dir = mkdtempSync(join(tmpdir(), 'watch-'));
  const record = join(dir, 'request.json');
  const preload = join(dir, 'mock.mjs');
  writeFileSync(
    preload,
    `import { appendFileSync } from 'node:fs';
     globalThis.fetch = async (url, init) => {
       appendFileSync(${JSON.stringify(record)}, JSON.stringify({ url, init }) + '\\n');
       return { ok: ${status} < 300, status: ${status}, json: async () => ({ id: 'x' }), text: async () => '' };
     };`,
  );
  const script = join(dir, 'alert.mjs');
  writeFileSync(script, alertScript());
  const out = spawnSync(process.execPath, ['--import', pathToFileURL(preload).href, script], {
    env: {
      PATH: process.env.PATH,
      RESEND_API_KEY: 're_test',
      REPORT_RECIPIENT: 'admin@example.invalid',
      WORKFLOW_NAME: 'Sync SAP Cloudification Repository',
      FAILED_RUN_URL: 'https://github.com/o/r/actions/runs/1',
      STARTED_AT: '2026-12-07T06:23:56Z',
      TEST_ALERT: 'false',
      NODE_ENV: 'test',
    },
    encoding: 'utf8',
  });
  type Request = { url: string; init: { method: string; headers: Record<string, string>; body: string } };
  let requests: Request[] = [];
  try {
    requests = readFileSync(record, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line) as Request);
  } catch {
    requests = [];
  }
  return { status: out.status, stdout: out.stdout, stderr: out.stderr, requests, request: requests[0] ?? null };
}

test('a failed scheduled run sends one mail to the recipient, naming the workflow and the run, and prints neither', () => {
  const r = runAlert(200);
  expect(r.status, r.stderr).toBe(0);
  expect(r.requests, 'exactly one mail per failed run').toHaveLength(1);
  expect(r.request?.url).toBe('https://api.resend.com/emails');
  expect(r.request?.init.method).toBe('POST');
  expect(r.request?.init.headers.Authorization).toBe('Bearer re_test');
  const body = JSON.parse(r.request!.init.body) as { to: string[]; subject: string; text: string };
  expect(body.to).toEqual(['admin@example.invalid']);
  expect(body.subject).toBe('Scheduled run failed: Sync SAP Cloudification Repository');
  expect(body.text).toContain('https://github.com/o/r/actions/runs/1');
  expect(r.stdout).not.toContain('admin@example.invalid');
  expect(r.stdout).not.toContain('Sync SAP Cloudification Repository');
});

test('a refused mail fails the job, so the silence is at least a red run', () => {
  const r = runAlert(422);
  expect(r.request, 'the request was made').not.toBeNull();
  expect(r.status).not.toBe(0);
});
