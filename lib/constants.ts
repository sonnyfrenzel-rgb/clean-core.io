/**
 * Centralised application constants.
 * 
 * All project IDs and similar magic values that were
 * previously scattered across the codebase are now defined here.
 */

/** Firebase project ID used for Firestore REST API calls. */
export const FIREBASE_PROJECT_ID = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'cleancore-491216';

/** Firestore database ID. */
export const FIRESTORE_DB_ID = process.env.NEXT_PUBLIC_FIRESTORE_DB_ID || 'clean-core-eu';

/** Contact email shown in UI and email footers. */
export const CONTACT_EMAIL = 'info@clean-core.io';

/**
 * The one sender every mail to a *user* carries (roadmap 3.0.9).
 *
 * There were four: "Clean-Core.io Team <team@…>", "Clean-Core.io <team@…>",
 * "Felix from Clean-Core.io <info@…>" (the survey) and, for the operator,
 * "Clean-Core <system@…>". A recipient's filter learns a sender by the pair of
 * display name and address; four identities for thirty recipients means none of
 * them builds a history. Seed run 20260924-a: the survey under the personal name
 * landed in spam everywhere except Gmail, while the operator reports from the
 * same domain arrived. Mails to the operator keep their own senders — they go to
 * one watched mailbox and are sorted there by sender.
 *
 * `team@` is a sending identity, not a mailbox; replies go to CONTACT_EMAIL.
 */
export const USER_MAIL_FROM = 'Clean-Core.io <team@clean-core.io>';
export const USER_MAIL_REPLY_TO = CONTACT_EMAIL;

/**
 * Free community transformation quota granted per account (a one-time,
 * lifetime allotment — not reset daily/monthly). Single source of truth for the
 * client default and the server-side quota gate (`reserveRunQuota`).
 *
 * The metered unit is one **analysis run** — one ABAP source object taken through
 * the evidence engine — charged in `/api/runs/create`. The six downstream workflow
 * stages and the glossary chatbot are unmetered, and re-analysing the same source
 * fingerprint is free. That keeps "5 ABAP-to-Cloud transformations" and "full
 * 7-stage workflow included" (landing page, Terms §6) simultaneously true.
 *
 * Roadmap 0.9: the shipped starter examples sit outside this count altogether the
 * first time an account runs each of them, and are counted normally every time
 * after that — including past the re-analysis exemption above.
 *
 * NOTE: the Firestore users-create rule independently hardcodes
 * `transformationsLimit == 5`; if this value changes, that rule must change too.
 */
export const COMMUNITY_QUOTA = 5;

/**
 * Current Terms of Service version, recorded on the user profile at signup
 * (`termsVersionAccepted`) so a later Terms change can request re-consent and
 * the accepted version is provable. Kept in sync with the effective date on /terms.
 */
/*
 * Terms v2.3.0 (Fassung 1.1 of the legal texts, 3.0.21). The id is the release
 * date, 9 November 2026, which the owner confirmed on 06.11.2026
 * (`LEGAL_RELEASE_DATE_ISO`, `lib/legal/open-values.ts`). Until then it carried
 * the provisional id 2026-10-23, which was never published on main; the archive
 * was re-written under the new id by `scripts/legal/archive-terms.ts`, and the
 * draft address /terms/versions/2026-10-23 redirects to it (next.config.mjs).
 * `tests/legal-texts-release-gate.spec.ts` holds the two together.
 */
export const TERMS_VERSION = '2026-11-09';

/**
 * The versions under which the platform may still be used.
 *
 * § 10.3 of the Terms: somebody who does not accept a proposed amendment **may
 * carry on under the Terms as they stood before it**. So a stale acceptance is
 * not, by itself, a reason to refuse anybody — which is what the gate used to
 * do, and what would have made that clause false on the day it shipped.
 *
 * A version leaves this list only when the operator has ended the contracts
 * resting on it, which § 10.3 allows solely by giving at least 30 days' notice
 * in text form. Removing an entry here is therefore an act with a deadline
 * behind it, not a tidy-up: it locks out everybody still on that version, and
 * it must not happen before those notices have gone out and the period has run.
 *
 * The current version is always in force. New sign-ups accept `TERMS_VERSION`
 * and nothing else.
 */
export const TERMS_VERSIONS_IN_FORCE: readonly string[] = [
  // v2.3.0, Fassung 1.1 (3.0.21): German and English contract versions, the
  // own Anthropic key under the Additional Agreement, no right of withdrawal
  // (section 13), the proof log.
  '2026-11-09',
  // v2.2.0 stays in force: section 10.3 of the Terms an account accepted lets it
  // carry on under them if it declines Terms v2.3.0, and ending that takes 30 days'
  // notice in text form — so the dialogue asks and takes "not now" for an answer.
  // The own Anthropic key requires Terms v2.3.0 (Additional Agreement, clause 1).
  '2026-10-03',
  // v2.1.0 (2026-09-18) and v2.0.0 (2026-07-07) are no longer in force from 3.0
  // on — Sonny, 30.09.2026: "no mails, no census — consent to the new version
  // is simply required at login with 3.0". An account holding either meets the
  // blocking Terms dialog at its next sign-in and every route that asks for the
  // Terms answers 403 until it accepts; its sign-in and its data are unchanged.
  //
  // This is the owner's decision against the rule written above, not an
  // oversight of it: § 10.3 of Terms v2.0.0/v2.1.0 lets an account that declines
  // carry on under the Terms it accepted, and ending that takes 30 days' notice
  // in text form, which this decision deliberately does without. Terms v2.0.0 was
  // kept in force on 18.09.2026 for exactly that reason; the
  // entries are removed here on purpose. To go back to "ask, do not shut out",
  // put '2026-09-18' and '2026-07-07' back and nothing else changes.
];

/** True when an account holding `accepted` may still use the platform. */
export function termsVersionInForce(accepted: string | null | undefined): boolean {
  // A profile with no accepted version at all is grandfathered elsewhere; this
  // answers only the question it is asked.
  return typeof accepted === 'string' && TERMS_VERSIONS_IN_FORCE.includes(accepted);
}

/**
 * Canonical base URL of the application (no trailing slash).
 *
 * Used instead of `request.headers.get('host')` to prevent Host-Header
 * injection attacks (CWE-644).  Reads NEXT_PUBLIC_APP_URL first, then
 * VERCEL_URL (set automatically on Vercel), falling back to localhost.
 */
export const APP_BASE_URL: string =
  process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, '') ||
  (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'http://localhost:3000');

/**
 * The Gemini model the product calls, in one place.
 *
 * It was written out at every call site instead — twelve of them across
 * `app/`, `components/`, `hooks/` and `lib/` — so the "default" parameter in
 * `lib/gemini.ts` was never the default of anything: every caller passed the
 * string. Changing the model meant editing twelve files and hoping none was
 * missed, which is how a product ends up half on one model and half on another
 * without anyone deciding it.
 *
 * Sonny, 23.09.2026: `gemini-3.8-flash`. The reason is availability before
 * quality. The previous default, `gemini-3-flash-preview`, is a preview model —
 * `app/api/gemini/route.ts` says so itself ("PREVIEW = opt-in canary (may
 * change or retire)") — and the 3-flash line never reached GA: Google shipped
 * 3.5, 3.6, 3.7 and 3.8 flash as GA and left it behind. A product whose promise
 * is a signed run cannot rest on a model that may be withdrawn.
 *
 * What a model change can and cannot move: the narrative only.
 * `app/api/runs/create/route.ts` overwrites the model's numbers with the ones
 * the server computed before it signs anything, and the provenance of the text
 * says `narrative` rather than `narrative-attested`. Historical receipts keep
 * the model they were issued under; nothing here rewrites them.
 */
export const PRODUCT_GEMINI_MODEL = 'gemini-3.8-flash';

/**
 * The model of the naming stage — the one stage that does not use the product
 * default (roadmap 17.3, Sonny 24.09.2026, option C).
 *
 * ADR-025 asks the naming stage for speed, and it is the stage with the
 * strictest validation and no contact with a signature: every name is checked
 * by `validateNamingAnswer` and carries `proposed`. Measured on the eight
 * starter examples, three passes each, with the prompt that asks for starts,
 * ends and decisions by name: `gemini-3.5-flash-lite` answered in 2.0 s median
 * (18 of 24 within 3 s) against 4.6 s (2 of 24) for the default, and named 96 %
 * of the start, end and decision nodes (default 100 %) and 66 % of all nodes
 * (default 82 %). `docs/ROADMAP.md` §17 carries the full table.
 */
export const NAMING_GEMINI_MODEL = 'gemini-3.5-flash-lite';

/**
 * The model under evaluation as the next product model (`EVALUATION_ONLY_MODELS`
 * in `app/api/gemini/route.ts`: served only when the deployment names it, never
 * on a client's request). Named here so that the one place that gives it a
 * thinking level per stage (`lib/model-thinking.ts`, study of 13.11.2026) reads
 * the name rather than spelling it a second time. Not called by the product
 * unless `GEMINI_MODEL`, `GEMINI_LARGE_PROMPT_MODEL` or `GEMINI_FALLBACK_MODEL`
 * names it (`lib/model-combination.ts`).
 */
export const EVALUATION_GEMINI_MODEL = 'gemini-4-hydrogen';

/**
 * The second model under evaluation, `gemini-helium` (released 18.12.2026; measured 23.12.2026 on learn cases,
 * `docs/design/model-combination.md` §6). Owner decision 23.12.2026: analyze, statements, design and testing run on
 * it where the deployment names it (`GEMINI_STAGE_MODELS`); documentation stays on `EVALUATION_GEMINI_MODEL` and
 * transformation on the product model. Evaluation-only like Hydrogen: a client naming it is refused.
 */
export const HELIUM_GEMINI_MODEL = 'gemini-helium';
