'use client';

import React from 'react';
import { ArrowRight } from 'lucide-react';
import CcLinkButton from '@/components/cc/LinkButton';
import { shownStep, type JourneyNext } from '@/lib/journey-next';

/**
 * The one "next step" of every tool (journey review 26.11.2026, M2; release 3.5.6): a bar along the foot of the window
 * with one named action, worked out by the one rule table (`lib/next-step-rule.ts`), decision included, and handed in
 * by the header that also tags the tool row with it — one source, so the two never disagree. It is the page's way on;
 * nothing is locked by it — every tool stays one click away in the tool row.
 *
 *   - **Never the page it stands on.** Standing on the step, it says what comes *after this page*.
 *   - **A quiet line when nothing is waiting**: "Done: Retire builds nothing", "Handed over on …", "Waiting for the
 *     owner's decision", with the way to read it as a plain link — never a button that does nothing.
 *   - **No "Step n of 7"** (owner decision 03.12.2026): the tool row shows where the reader stands.
 *
 * Nothing while the way is not known yet (`way === null`), and nothing on the Decide page, which is that step.
 */
export default function NextStepBar({ way, base }: { way: JourneyNext | null; base: string }) {
  if (!way) return null;
  const shown = shownStep(way);
  if (!shown) return null;
  const caption = way.after ? 'After this page' : 'Next step';
  return (
    <div
      data-next-step-bar=""
      data-next-step-kind={shown.kind}
      data-next-step-reader={shown.reader ? '' : undefined}
      className="cc-no-print fixed inset-x-0 bottom-0 z-cc-sticky border-t border-cc-line bg-cc-surface shadow-[var(--cc-shadow-strip)]"
    >
      <div className="mx-auto flex max-w-[1536px] flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 pr-20 sm:px-6 sm:pr-24 lg:px-8 lg:pr-28">
        <span className="cc-text-label text-cc-ink-muted">{caption}</span>
        {shown.quiet ? (
          <span data-next-step-line="" className="cc-text-cell font-semibold text-cc-ink">
            {shown.line}
          </span>
        ) : null}
        {shown.path ? (
          <CcLinkButton
            href={`${base}/${shown.path}`}
            variant={shown.quiet ? 'ghost' : 'secondary'}
            data-next-step-target={shown.path}
          >
            {shown.label}
            {shown.quiet ? null : <ArrowRight size={16} aria-hidden={true} />}
          </CcLinkButton>
        ) : null}
        {!shown.quiet && shown.note ? <span className="cc-text-meta text-cc-ink-muted max-sm:hidden">{shown.note}</span> : null}
      </div>
    </div>
  );
}
