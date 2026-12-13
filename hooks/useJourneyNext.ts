'use client';

import { useEffect, useMemo, useState } from 'react';
import { getAuthIfStarted } from '@/lib/firebase';
import { decisionOfRead, journeyNext, type JourneyNext } from '@/lib/journey-next';
import type { DecisionRead } from '@/lib/management-overview';
import type { RedesignDecision } from '@/lib/redesign';
import type { PhaseKey, RailStep } from '@/lib/workflow-steps';
import { useUserProfile } from '@/hooks/useUserProfile';

/**
 * One read of the decision route per project at a time: the header and a page's own way on (Transformation, Testing)
 * mount together and ask for the same step, and the second joins the read under way instead of sending another. Only
 * while it is under way: a decision recorded since is read afresh on the next page.
 */
const READS = new Map<string, Promise<{ ok: boolean; value: DecisionRead | null }>>();

function readDecision(projectId: string, token: string): Promise<{ ok: boolean; value: DecisionRead | null }> {
  const held = READS.get(projectId);
  if (held) return held;
  const read = fetch(`/api/projects/${encodeURIComponent(projectId)}/decision`, { headers: { Authorization: `Bearer ${token}` } })
    .then(async (res) => {
      const json = (await res.json().catch(() => null)) as DecisionRead | null;
      return res.ok && json && json.draft ? { ok: true, value: json } : { ok: false, value: null };
    })
    .catch(() => ({ ok: false, value: null }))
    .finally(() => {
      READS.delete(projectId);
    });
  READS.set(projectId, read);
  return read;
}

/**
 * The one next step for a tool's header (journey review 26.11.2026, M2; release 3.5.6): computed by the one rule table
 * and handed to both the tool row's "Next" tag and the next-step bar, so the two can never point to different places;
 * a page's own way on (Transformation, Testing) asks the same hook. `null` until the project and the decision are
 * read — a step worked out from a project not yet loaded said "Run the analysis first" on a signed project
 * (walk-through 26.11.2026, finding 2).
 */
export function useJourneyNext({
  steps,
  here,
  projectId,
  demo,
  loaded,
  hasSource,
  exportedAt,
}: {
  steps: readonly RailStep[] | null;
  here: PhaseKey | 'redesign' | null;
  projectId: string;
  demo: boolean;
  /** The page's project is read (always true for the demo). */
  loaded: boolean;
  /** Code is staged on the project; read from Analyze's state when not given. */
  hasSource?: boolean;
  /** `auditMetadata.auditPackExportedAt` of the project: the package was handed over. */
  exportedAt?: string | null;
}): JourneyNext | null {
  const hasRun = Boolean(steps?.some((s) => s.key === 'analyze' && s.state !== 'empty'));
  // The read is bound to the project it was made for: a read of the previous project never drives this one's way on.
  // `failed` is not "no decision": no step that depends on the decision is named from it.
  const [read, setRead] = useState<{ projectId: string; state: 'ready' | 'failed'; value: DecisionRead | null } | null>(null);
  const { profile } = useUserProfile();

  useEffect(() => {
    if (demo || !projectId || !loaded || !hasRun) return;
    let cancelled = false;
    void (async () => {
      try {
        // `getAuthIfStarted`: this hook stands in every tool's header, the public demo's too, and must never be the one
        // that starts Auth (public-no-google-before-signin-guard); on a project the shell has started it already.
        const token = await getAuthIfStarted()?.currentUser?.getIdToken();
        if (!token) {
          if (!cancelled) setRead({ projectId, state: 'failed', value: null });
          return;
        }
        const answer = await readDecision(projectId, token);
        if (!cancelled) setRead(answer.ok ? { projectId, state: 'ready', value: answer.value } : { projectId, state: 'failed', value: null });
      } catch {
        if (!cancelled) setRead({ projectId, state: 'failed', value: null });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [demo, projectId, loaded, hasRun]);

  return useMemo(() => {
    if (!steps || !loaded) return null;
    // The demo reads the way on as if its reading were signed, as its Decide page does (`DemoRedesign`).
    const ways = demo ? steps.map((s) => (s.key === 'analyze' ? { ...s, state: 'done' as const, done: true } : s)) : steps;
    const own = read && read.projectId === projectId ? read : null;
    // Not read yet for this project, or the read failed: no step that depends on the decision is named.
    if (!demo && hasRun && (!own || own.state === 'failed')) return null;
    const decision: RedesignDecision = demo || !hasRun ? { stage: 'not-decided', option: null, indicated: null } : decisionOfRead(own?.value ?? null, false);
    // An invited reader is never offered the owner's action: the route says who may decide (`canDecide`).
    const canDecide = demo || !hasRun ? true : own?.value?.canDecide === true;
    return journeyNext({ steps: ways, decision, hasSource, exportedAt: demo ? null : exportedAt ?? null, canDecide, account: profile }, here);
  }, [steps, loaded, demo, hasRun, read, projectId, here, profile, hasSource, exportedAt]);
}
