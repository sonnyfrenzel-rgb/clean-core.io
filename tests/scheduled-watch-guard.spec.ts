import { test, expect } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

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
