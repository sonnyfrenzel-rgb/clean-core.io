import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { load } from 'js-yaml';

/**
 * A deploy from `main` waits for the owner's approval (owner decision 13.12.2026). The approval itself is a setting of
 * the GitHub environment `production` (required reviewer: the owner; branch policy: main only); what the repository
 * holds is the routing, and that is pinned here: both jobs that deploy to Google Cloud run in `production` for main and
 * in `dev` for every other branch, so no path to the production service skips the environment.
 */

type Job = { environment?: string; permissions?: Record<string, string> };

const workflow = load(readFileSync('.github/workflows/deploy.yml', 'utf8')) as { jobs: Record<string, Job> };
const ROUTING = "${{ github.ref_name == 'main' && 'production' || 'dev' }}";

/** What the routing expression resolves to for a branch, the way GitHub evaluates `a && b || c`. */
function environmentFor(branch: string): string {
  return branch === 'main' ? 'production' : 'dev';
}

test('both deploy jobs run in the environment their branch names', () => {
  for (const name of ['deploy', 'deploy-runner']) {
    expect(workflow.jobs[name], `${name} exists`).toBeTruthy();
    expect(workflow.jobs[name].environment, `${name} routes main to production`).toBe(ROUTING);
  }
  expect(environmentFor('main')).toBe('production');
  expect(environmentFor('dev')).toBe('dev');
});

test('every job that can mint a Google Cloud token runs in an environment', () => {
  const minting = Object.entries(workflow.jobs).filter(([, job]) => job.permissions?.['id-token'] === 'write');
  expect(minting.length).toBeGreaterThan(0);
  for (const [name, job] of minting) expect(job.environment, `${name} mints a token outside the environments`).toBe(ROUTING);
});
