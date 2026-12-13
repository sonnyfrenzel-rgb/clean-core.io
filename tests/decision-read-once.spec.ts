import { expect, test } from '@playwright/test';
import { ownDecisionRead, readDecisionOnce } from '../lib/decision-read-once';

/**
 * QA review of e00af4745556: the decision read under way was shared by project only, so an owner's pending read
 * (with its `canDecide`) could be handed to an invited reader signed in since in the same tab. Server-free.
 */
function fakeFetch() {
  const calls: string[] = [];
  const pending: Array<(canDecide: boolean) => void> = [];
  const impl = ((_url: string, init?: RequestInit) => {
    calls.push(String((init?.headers as Record<string, string>)?.Authorization));
    return new Promise<Response>((resolve) => {
      pending.push((canDecide) =>
        resolve(new Response(JSON.stringify({ draft: { stage: 'not-decided' }, canDecide }), { status: 200 })),
      );
    });
  }) as unknown as typeof fetch;
  return { impl, calls, pending };
}

test('two accounts reading the same project get their own read', async () => {
  const f = fakeFetch();
  const owner = readDecisionOnce('p1', 'owner-uid', 'owner-token', f.impl);
  const reader = readDecisionOnce('p1', 'reader-uid', 'reader-token', f.impl);
  expect(f.calls).toEqual(['Bearer owner-token', 'Bearer reader-token']);
  f.pending[0](true);
  f.pending[1](false);
  expect((await owner).value?.canDecide).toBe(true);
  expect((await reader).value?.canDecide).toBe(false);
});

test('the same account joins the read under way, and reads afresh once it settled', async () => {
  const f = fakeFetch();
  const a = readDecisionOnce('p2', 'u', 't', f.impl);
  const b = readDecisionOnce('p2', 'u', 't', f.impl);
  expect(a).toBe(b);
  expect(f.calls).toHaveLength(1);
  f.pending[0](true);
  await a;
  void readDecisionOnce('p2', 'u', 't', f.impl);
  expect(f.calls).toHaveLength(2);
});

test('a held read names the step only for its own project and the account signed in now', () => {
  const held = { projectId: 'p1', uid: 'owner-uid', state: 'ready' as const, value: null };
  expect(ownDecisionRead(held, 'p1', 'owner-uid')).toBe(held);
  // The owner's read, after an invited reader signed in in the same tab: not used.
  expect(ownDecisionRead(held, 'p1', 'reader-uid')).toBeNull();
  // Signed out since.
  expect(ownDecisionRead(held, 'p1', null)).toBeNull();
  // A read of the previous project.
  expect(ownDecisionRead(held, 'p2', 'owner-uid')).toBeNull();
  expect(ownDecisionRead(null, 'p1', 'owner-uid')).toBeNull();
});
