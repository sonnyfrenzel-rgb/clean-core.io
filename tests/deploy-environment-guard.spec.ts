import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

/**
 * A deploy from `main` waits for the owner's approval (owner decision 13.12.2026). The approval itself is a setting of
 * the GitHub environment `production` (required reviewer: the owner; branch policy: main only); what the repository
 * holds is the routing, and that is pinned here: both jobs that deploy to Google Cloud run in `production` for main and
 * in `dev` for every other branch, so no path to the production service skips the environment.
 */

const SOURCE = readFileSync('.github/workflows/deploy.yml', 'utf8');
const ROUTING = "${{ github.ref_name == 'main' && 'production' || 'dev' }}";

/** The job's own `environment:` key (four spaces in, a line of its own, never a comment), or null. */
function environmentOf(block: string): string | null {
  const m = /^ {4}environment:\s*(.+?)\s*$/m.exec(block);
  return m ? m[1] : null;
}

/** The workflow's jobs, each with the text of its block (two-space job keys under `jobs:`; GitHub allows letters, digits, `_` and `-`). */
function jobs(): Map<string, string> {
  const body = SOURCE.slice(SOURCE.indexOf('\njobs:\n') + 7);
  const out = new Map<string, string>();
  const heads = [...body.matchAll(/^ {2}([A-Za-z_][A-Za-z0-9_-]*):\s*$/gm)];
  heads.forEach((m, i) => out.set(m[1], body.slice(m.index!, i + 1 < heads.length ? heads[i + 1].index : undefined)));
  return out;
}

test('both deploy jobs run in the environment their branch names', () => {
  const all = jobs();
  for (const name of ['deploy', 'deploy-runner']) {
    expect(all.get(name), `${name} exists`).toBeTruthy();
    expect(environmentOf(all.get(name)!), `${name} routes main to production`).toBe(ROUTING);
  }
});

test('every job that can mint a Google Cloud token runs in an environment', () => {
  const minting = [...jobs()].filter(([, block]) => /^\s+id-token:\s*write\s*$/m.test(block));
  expect(minting.length).toBeGreaterThan(0);
  for (const [name, block] of minting) expect(environmentOf(block), `${name} mints a token outside the environments`).toBe(ROUTING);
});
