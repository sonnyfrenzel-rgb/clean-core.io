/**
 * The catalog sync failed on 14.12.2026 with HTTP 403 from api.github.com: unauthenticated calls share the runners'
 * IP limit of 60 an hour. The sync step now carries the job's read-only token, and the script sends it there.
 */
import { test, expect } from '@playwright/test';
import { githubApiHeaders } from '../scripts/sync-cloudification-repo';

test('the catalog sync sends the token where one is set, and nothing where none is', () => {
  const base = { Accept: 'application/vnd.github.sha', 'User-Agent': 'catalog-sync' };
  expect(githubApiHeaders(base, { GITHUB_TOKEN: 'abc' } as NodeJS.ProcessEnv)).toEqual({ ...base, Authorization: 'Bearer abc' });
  expect(githubApiHeaders(base, {} as NodeJS.ProcessEnv)).toEqual(base);
  expect(githubApiHeaders(base, { GITHUB_TOKEN: '  ' } as NodeJS.ProcessEnv)).toEqual(base);
});
