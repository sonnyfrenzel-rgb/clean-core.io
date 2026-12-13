import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

/**
 * A deploy from `main` waits for the owner's approval (owner decision 13.12.2026). The approval itself is a setting of
 * the GitHub environment `production` (required reviewer: the owner; branch policy: main only); what the repository
 * holds is the routing, and that is pinned here: both jobs that deploy to Google Cloud run in `production` for main and
 * in `dev` for every other branch, so no path to the production service skips the environment.
 */

const SOURCE = readFileSync('.github/workflows/deploy.yml', 'utf8');
const ROUTING = "environment: ${{ github.ref_name == 'main' && 'production' || 'dev' }}";

/** The workflow's jobs, each with the text of its block (two-space job keys under `jobs:`). */
function jobs(): Map<string, string> {
  const body = SOURCE.slice(SOURCE.indexOf('\njobs:\n') + 7);
  const out = new Map<string, string>();
  const heads = [...body.matchAll(/^ {2}([a-z0-9-]+):\s*$/gm)];
  heads.forEach((m, i) => out.set(m[1], body.slice(m.index!, i + 1 < heads.length ? heads[i + 1].index : undefined)));
  return out;
}

test('both deploy jobs run in the environment their branch names', () => {
  const all = jobs();
  for (const name of ['deploy', 'deploy-runner']) {
    expect(all.get(name), `${name} exists`).toBeTruthy();
    expect(all.get(name)!, `${name} routes main to production`).toContain(ROUTING);
  }
});

test('every job that can mint a Google Cloud token runs in an environment', () => {
  const minting = [...jobs()].filter(([, block]) => /^\s+id-token:\s*write\s*$/m.test(block));
  expect(minting.length).toBeGreaterThan(0);
  for (const [name, block] of minting) expect(block, `${name} mints a token outside the environments`).toContain(ROUTING);
});
