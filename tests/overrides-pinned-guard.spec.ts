import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

/**
 * Every override in package.json names one exact version (13.12.2026). A range override ("js-yaml": "^4.2.0") is
 * re-resolved by `npm ci` against the registry: when upstream published js-yaml 4.3.3 on 06.12.2026, the committed lock
 * (4.3.2) no longer satisfied it, and every `npm ci` — CI, Security CI, the weekly SAP catalog sync — failed for a week
 * without a commit. With an exact version the lock and the overrides cannot drift apart; a newer version comes in only
 * by a deliberate bump of the pin and the lock together. A direct dependency that is also overridden is pinned exactly
 * in both places, since npm refuses an override that differs from the direct spec.
 */

const EXACT = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

function leaves(node: Record<string, unknown>, at = ''): Array<[string, string]> {
  return Object.entries(node).flatMap(([k, v]) =>
    typeof v === 'string' ? [[`${at}${k}`, v] as [string, string]] : leaves(v as Record<string, unknown>, `${at}${k} > `),
  );
}

test('every override pins one exact version', () => {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as {
    overrides: Record<string, unknown>;
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  const ranged = leaves(pkg.overrides).filter(([, v]) => !EXACT.test(v));
  expect(ranged, 'pin these overrides to the version the lock resolves').toEqual([]);
  const direct = { ...pkg.dependencies, ...pkg.devDependencies };
  const mismatched = Object.entries(pkg.overrides)
    .filter(([k, v]) => typeof v === 'string' && k in direct && direct[k] !== v)
    .map(([k]) => k);
  expect(mismatched, 'an overridden direct dependency names the same exact version in both places').toEqual([]);
});

test('the lock resolves every top-level override to its pinned version', () => {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { overrides: Record<string, unknown> };
  const lock = JSON.parse(readFileSync('package-lock.json', 'utf8')) as { packages: Record<string, { version?: string }> };
  const off: string[] = [];
  for (const [name, pin] of Object.entries(pkg.overrides)) {
    if (typeof pin !== 'string') continue;
    const hoisted = lock.packages[`node_modules/${name}`];
    if (hoisted && hoisted.version !== pin) off.push(`${name}: lock ${hoisted.version}, pin ${pin}`);
  }
  expect(off).toEqual([]);
});
