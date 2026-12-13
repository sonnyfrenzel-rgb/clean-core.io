import type { DecisionRead } from '@/lib/management-overview';

export type DecisionReadAnswer = { ok: boolean; value: DecisionRead | null };

/**
 * One read of the decision route per account and project at a time: the header and a page's own way on
 * (Transformation, Testing) mount together and ask for the same step, and the second joins the read under way instead
 * of sending another. Only while it is under way: a decision recorded since is read afresh on the next page.
 *
 * Keyed by the account as well as the project (QA review of e00af4745556): the answer carries `canDecide`, which is the
 * account's own, so a read started for the owner is never handed to an invited reader signed in since — or the reverse.
 */
const READS = new Map<string, Promise<DecisionReadAnswer>>();

export function readDecisionOnce(
  projectId: string,
  uid: string,
  token: string,
  fetchImpl: typeof fetch = fetch,
): Promise<DecisionReadAnswer> {
  const key = `${uid}\u0000${projectId}`;
  const held = READS.get(key);
  if (held) return held;
  const read = fetchImpl(`/api/projects/${encodeURIComponent(projectId)}/decision`, { headers: { Authorization: `Bearer ${token}` } })
    .then(async (res) => {
      const json = (await res.json().catch(() => null)) as DecisionRead | null;
      return res.ok && json && json.draft ? { ok: true, value: json } : { ok: false, value: null };
    })
    .catch(() => ({ ok: false, value: null }))
    .finally(() => {
      READS.delete(key);
    });
  READS.set(key, read);
  return read;
}
