import { createHash, randomBytes } from 'crypto';
import { FIRESTORE_DB_ID, COMMUNITY_QUOTA, termsVersionInForce } from '@/lib/constants';
import { verifyApprovalToken } from '@/lib/approval-token';
import { byokAllowed, BYOK_NOT_AVAILABLE_MESSAGE } from './byok-eligibility';
import { sealByokSecret, openByokSecret, recordHoldsKey, ByokKeyUnreadableError, OwnModelKeyMissingError, OwnModelKeyBlockedError } from './byok-key';
import { ownKeyCounts } from './run-quota-rule';
import { byokAddendumSha256, type ByokAddendumAcceptance, type ByokAgreementEnding, type ByokAgreementEvent } from './byok-addendum';
import { MODEL_KEY_PROVIDERS, ownKeyProviderOf, storedKeyProviderOf, type ModelKeyProvider } from './model-providers';
import { logger, providerErrorShape } from './logger';
import { hasSecondFactor as tokenHasSecondFactor, mfaSatisfied, mfaSteppedUp, ownKeySaveRefusal, s4AccessRequiresEnrolment } from './mfa-gate';
import { starterExampleForFingerprint } from './starter-example-fingerprints';
import { INVITATION_COLLECTION, PROJECT_READERS_FIELD, normaliseInvitedEmail } from './invitations';
import { suppressionId } from './unsubscribe-token';
import { withoutAccount } from './usage-snapshot-scrub';
import { CAPABILITY_COLLECTION } from './s4-proxy-capability-store';
import { erasePortfolioOf } from './portfolio/erasure';
import { ADMIN_SIGNUP_MAIL_KIND, legacyAdminSignupSubject } from './admin-signup-email';
import { quotaSpentSentence } from './run-quota-rule';
import { isRecentLogin } from './recent-login';
import { retainProofsOfErasedAccount, type ProofLogDb } from './proof-log-erasure';
import { PROOF_LOG_RETENTION, PseudonymPepperMissingError, type ContractEnding } from './proof-log';
import { pseudonymPepperConfigured, subjectHashOf } from './pseudonym';
import { auditRowErasureUpdate, auditRowNamesActorEmail, erasedAccountPseudonym } from './audit-pseudonymisation';
import { INVITATION_DELIVERY_RECORDS } from './invitation-delivery-record';
// Types only — erased at compile time, so the modules themselves still load
// lazily below: Firestore through `getAdminDb`, Auth through `ensureAuthModule`.
import type { Auth } from 'firebase-admin/auth';
import type { DocumentReference, DocumentSnapshot, Firestore, Transaction, WriteBatch } from 'firebase-admin/firestore';

let adminAppModule: any = null;
let adminAuthModule: any = null;
let adminFirestoreModule: any = null;

async function ensureInitialized() {
  if (!adminAppModule) {
    adminAppModule = await import('firebase-admin/app');
  }

  // Connect Admin SDK to Auth emulator in test/dev mode
  const isEmulatorMode = process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATOR === 'true';
  if (isEmulatorMode) {
    if (!process.env.FIREBASE_AUTH_EMULATOR_HOST) {
      process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
    }
    if (!process.env.FIRESTORE_EMULATOR_HOST) {
      process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
    }
  }


  if (adminAppModule.getApps().length > 0) return;

  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_KEY;

  if (serviceAccountJson && !isEmulatorMode) {
    try {
      const serviceAccount = JSON.parse(serviceAccountJson);
      adminAppModule.initializeApp({ credential: adminAppModule.cert(serviceAccount) });
      return;
    } catch {
      console.warn('[firebase-admin] Failed to parse FIREBASE_SERVICE_ACCOUNT_KEY, falling back to ADC.');
    }
  }

  if (isEmulatorMode) {
    // In emulator mode without service account (CI), init with just projectId
    adminAppModule.initializeApp({ projectId: 'cleancore-491216' });
    return;
  }

  // Fallback: Application Default Credentials (gcloud auth)
  // Always pass projectId so ADC doesn't pick up the wrong gcloud default project.
  adminAppModule.initializeApp({ projectId: 'cleancore-491216' });
}

/**
 * The Admin Auth module, loaded where authentication is actually used rather
 * than beside the app module.
 *
 * `firebase-admin/auth` pulls in `jwks-rsa`, which reaches ESM-only `jose`.
 * Next and webpack handle that; a Playwright spec, transpiled to CommonJS and
 * run on the Node this project pins, cannot `require` it. Loading it from
 * `ensureInitialized` therefore made every Firestore-only entry point here —
 * `getAdminDb`, the quota transactions, the secret deletions — unreachable
 * from a spec, which is why the erasure and BYOK fixes had no runnable proof.
 * The production paths are unchanged: every caller that needs Auth still loads
 * the same module on first use, after the same app initialisation.
 */
async function ensureAuthModule() {
  await ensureInitialized();
  if (!adminAuthModule) {
    adminAuthModule = await import('firebase-admin/auth');
  }
  return adminAuthModule;
}

/** The Admin Auth client, initialised like everything else here. */
export async function getAdminAuth() {
  return (await ensureAuthModule()).getAuth();
}

/**
 * Verify a Firebase ID token from the client.
 * Returns the decoded token or throws.
 *
 * A token that carries the `admin` claim is additionally checked against the
 * account's revocation time. Custom claims travel inside the ID token, so an
 * administrator whose claim was withdrawn keeps a token that still says
 * `admin: true` until it expires — up to an hour — which is why `setAdminClaim`
 * revokes the refresh tokens on withdrawal. That revocation is only seen by a
 * verifier that asks for it (`checkRevoked`), and asking costs one Auth lookup
 * per request. Paying it for every token would add a lookup to every business
 * route for a privilege almost no caller has; paying it only for tokens that
 * claim the privilege covers every place the claim is trusted — the admin
 * routes and the `isAdminClaim` exemptions — at the price of one lookup per
 * request from a handful of accounts.
 */
export async function verifyIdToken(idToken: string, checkRevoked = false) {
  const auth = (await ensureAuthModule()).getAuth();
  if (checkRevoked) return auth.verifyIdToken(idToken, true);
  const decoded = await auth.verifyIdToken(idToken);
  if (decoded.admin === true) {
    return auth.verifyIdToken(idToken, true);
  }
  return decoded;
}

/**
 * The withdrawal mirror, applied to every token that claims the privilege —
 * not only to the admin routes.
 *
 * `users/{uid}.isAdmin` grants nothing; it denies, and that is what makes a
 * withdrawal durable when `revokeRefreshTokens` does not get through (the
 * claim lives in the ID token and nothing rewrites a JWT). That deny gate sat
 * inside `verifyAdminRequest`, so it covered `/api/admin/*` and nothing else —
 * while the claim is also trusted well outside those routes, as
 * `isAdminClaim` on `assertS4TenantAccess` and `assertAccountActive`. A
 * withdrawal whose token revocation failed therefore still opened the live
 * S/4 endpoints and still waived the approval and Terms gates, for as long as
 * the old token lived.
 *
 * The claim is dropped from the decoded token rather than the token refused:
 * the person is still a signed-in user, they are simply no longer an
 * administrator, so every consumer sees exactly that without a special case.
 * An unreadable mirror drops it too — a withdrawal that cannot be ruled out is
 * treated as one. Absent is not a denial: the mirror is a record of
 * withdrawal, and an account that has never had one has never had its rights
 * taken away.
 *
 * Costs one Firestore read per request, and only for tokens that carry
 * `admin: true` — the same bargain `verifyIdToken` already makes above for the
 * revocation lookup.
 */
export async function withoutWithdrawnAdminClaim<T extends { uid: string }>(decoded: T): Promise<T> {
  if ((decoded as { admin?: unknown }).admin !== true) return decoded;

  let withdrawn: boolean;
  try {
    const { db } = await getAdminDb();
    const snap = await db.collection('users').doc(decoded.uid).get();
    if (snap.exists) {
      withdrawn = snap.data()?.isAdmin === false;
    } else {
      // No profile: an account that never had one keeps its claim, but an erased one does not. The erasure writes
      // `erased_accounts/{uid}` in the batch that deletes the profile, and its ID token outlives that by up to an
      // hour; while the marker holds, the token is no administrator's.
      const marker = await db.collection('erased_accounts').doc(decoded.uid).get();
      const expiresAt = marker.exists ? marker.data()?.expiresAt : null;
      const until = expiresAt && typeof expiresAt.toMillis === 'function' ? expiresAt.toMillis() : expiresAt instanceof Date ? expiresAt.getTime() : null;
      withdrawn = marker.exists && (until === null || until > Date.now());
    }
  } catch (err) {
    console.error('verifyRequestAuth: admin mirror unreadable, dropping the admin claim:', err);
    withdrawn = true;
  }
  if (!withdrawn) return decoded;

  const { admin: _withdrawn, ...rest } = decoded as T & { admin?: unknown };
  return rest as T;
}

/**
 * Extract and verify the Bearer token from request headers.
 * Returns the decoded token or null if missing/invalid.
 *
 * A token that still claims `admin` after the claim was withdrawn comes back
 * without it — see `withoutWithdrawnAdminClaim`.
 */
export async function verifyRequestAuth(
  req: Request,
  /**
   * `checkRevoked: true` asks Firebase Auth whether the account still exists,
   * is enabled and has not revoked its tokens (one Auth lookup). For the doors
   * into an account — registration and consent (L-01): an ID token outlives
   * the erasure of its account by up to an hour, and those routes would
   * otherwise write a profile back for an account that no longer exists.
   */
  opts: { checkRevoked?: boolean } = {},
) {
  const authHeader = req.headers.get('Authorization') || req.headers.get('authorization');
  if (!authHeader?.startsWith('Bearer ')) return null;

  const token = authHeader.slice(7);
  if (!token) return null;

  try {
    return await withoutWithdrawnAdminClaim(await verifyIdToken(token, opts.checkRevoked === true));
  } catch (err) {
    logRejectedToken(err);
    return null;
  }
}

/**
 * The codes with which Firebase refuses a token the caller sent: malformed,
 * expired, revoked, signed for another project, or of a disabled or deleted
 * account. That is the caller's doing, and anyone can send as many as they
 * like — so these are counted and summarised, not logged one line each.
 * Anything else (the certificate fetch failed, the SDK broke) is ours and is
 * still logged in full, every time.
 */
const REJECTED_TOKEN_CODES = new Set([
  'auth/argument-error',
  'auth/id-token-expired',
  'auth/id-token-revoked',
  'auth/invalid-id-token',
  'auth/user-disabled',
  'auth/user-not-found',
]);

/** One summary line per minute at most, with the codes counted since the last. */
const REJECTED_TOKEN_LOG_INTERVAL_MS = 60_000;
const rejectedTokens = { lastLoggedAt: Number.NEGATIVE_INFINITY, counts: new Map<string, number>() };

function logRejectedToken(err: unknown): void {
  const code = (err as { code?: unknown } | null)?.code;
  if (typeof code !== 'string' || !REJECTED_TOKEN_CODES.has(code)) {
    console.error('verifyRequestAuth error:', err);
    return;
  }
  rejectedTokens.counts.set(code, (rejectedTokens.counts.get(code) ?? 0) + 1);
  const now = Date.now();
  if (now - rejectedTokens.lastLoggedAt < REJECTED_TOKEN_LOG_INTERVAL_MS) return;
  logger.warn('verifyRequestAuth rejected tokens', { counts: Object.fromEntries(rejectedTokens.counts) });
  rejectedTokens.lastLoggedAt = now;
  rejectedTokens.counts.clear();
}

// ─────────────────────────────────────────────────────────────────────────────
// F-04: Admin-gated route verification
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Verify that the request comes from an authenticated admin user.
 * Checks: valid, unrevoked Firebase token + admin custom claim.
 * Returns the decoded token or null.
 *
 * The claim grants. The `users/{uid}.isAdmin` mirror that `setAdminClaim`
 * writes grants nothing — there used to be an emulator-only fallback to it,
 * which left a second path to admin open — but it does deny, and that is what
 * makes a withdrawal durable.
 *
 * A withdrawal removes the claim and revokes the refresh tokens; only the
 * revocation invalidates the ID token the administrator is holding, because
 * nothing rewrites a JWT. If that last call fails — a transient Firebase error
 * — the route reports it, and until then the old token still says
 * `admin: true` and Firebase has no revocation time to check it against. The
 * mirror is written *before* the
 * claim is removed and is therefore already `false` in exactly that window.
 *
 * That check no longer lives here. It moved into `verifyRequestAuth`
 * (`withoutWithdrawnAdminClaim`), because the claim is trusted in more places
 * than the admin routes and a withdrawal has to hold in all of them; a
 * withdrawn token arrives here already stripped of `admin`, so the one line
 * below is the whole gate.
 */
export async function verifyAdminRequest(req: Request) {
  const decoded = await verifyRequestAuth(req);
  if (!decoded) return null;
  if ((decoded as any).admin !== true) return null;
  return decoded;
}

export function assertRecentAuth(decodedToken: any, maxAgeSeconds = 300): void {
  if (!isRecentLogin(decodedToken, maxAgeSeconds)) {
    throw new QuotaError('Security timeout. Please re-authenticate and try again.', 403);
  }
}

export async function assertAdminStepUp(req: Request, decodedAdmin: any): Promise<void> {
  assertRecentAuth(decodedAdmin, 300);
  // F-06: admin actions require an actually-enrolled second factor. Fail closed if
  // the admin never enabled MFA, instead of silently skipping the step-up
  // (assertMfaStepUp returns early when mfaEnabled !== true). Skipped under the
  // Firebase emulator so CI/E2E and local dev — which cannot complete a real TOTP
  // step-up — still exercise the admin flows; production always enforces it.
  if (process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATOR !== 'true') {
    const { db } = await getAdminDb();
    const snap = await db.collection('users').doc(decodedAdmin.uid).get();
    if (!snap.exists || snap.data()?.mfaEnabled !== true) {
      throw new QuotaError('Admin actions require multi-factor authentication. Enable MFA in your settings first.', 403);
    }
  }
  await assertMfaStepUp(req, decodedAdmin);
}

// ─────────────────────────────────────────────────────────────────────────────
// F-06: Server-authoritative, atomic transformation quota
// ─────────────────────────────────────────────────────────────────────────────

/** Lazily initialised Admin-Firestore handle for the named database. */
export async function getAdminDb() {
  await ensureInitialized();
  if (!adminFirestoreModule) {
    adminFirestoreModule = await import('firebase-admin/firestore');
  }
  const app = adminAppModule.getApps()[0];
  return {
    db: adminFirestoreModule.getFirestore(app, FIRESTORE_DB_ID),
    FieldValue: adminFirestoreModule.FieldValue,
  };
}

/** Typed quota error carrying the HTTP status the route should return. */
export class QuotaError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'QuotaError';
    this.status = status;
  }
}

/**
 * What a route may tell the caller when its MFA gate throws.
 *
 * The gate's own refusal (`QuotaError`) is written for the account and is
 * passed on, with its status. Anything else — a failed profile read, an
 * infrastructure error — is logged here and the caller gets an empty object,
 * so its own generic sentence (`q.message || '…'`) and status (`q.status || 403`)
 * apply and no internal error text leaves the server.
 */
export function mfaRefusal(err: unknown): { message?: string; status?: number } {
  if (err instanceof QuotaError) return { message: err.message, status: err.status };
  logger.error('mfa gate failed', { error: providerErrorShape(err) });
  return {};
}

/** Outcome of a run-quota reservation — see `reserveRunQuota`. */
export interface RunQuotaResult {
  /** true only when a unit was actually deducted (and must be refunded on failure). */
  charged: boolean;
  reason: 'charged' | 'reanalysis' | 'byok' | 'enterprise' | 'starter-example' | 'target-change';
  used: number;
  limit: number;
  /**
   * Set only for `reason: 'starter-example'`: the name of the shipped example this
   * account has just spent its one free run of, so a failed run can give it back.
   */
  starterExample?: string;
}

/**
 * Atomically verifies the community quota AND reserves one *analysis run*.
 *
 * v2.3 — the metered unit is one analysis run (one ABAP object taken through the
 * evidence engine), NOT one AI call. Before this, every `/api/gemini` request was
 * charged, so a single object cost 6–7 units across the seven stages and the free
 * tier could not complete one project — which contradicted the "5 ABAP-to-Cloud
 * transformations" and "full 7-stage workflow included" claims on the landing page
 * and in Terms §6. Downstream stages (design, transformation, documentation,
 * testing) and the glossary chatbot are now unmetered.
 *
 * Charging is **idempotent per input fingerprint**: re-analysing the same ABAP
 * source (a retry, a tweaked prompt, the same object in a second project) is free.
 * The set of already-paid-for fingerprints lives on `users/{uid}.chargedInputs`,
 * which the Firestore rules keep out of the client's reach (`userClientUpdateKeys`),
 * so it cannot be forged to mint free runs.
 *
 * v2.11 / roadmap 0.9 — the shipped starter examples are the exception in both
 * directions. The first run of one, recognised by the fingerprint of its
 * unchanged source, costs nothing at all: getting a new account to a first result
 * must not eat the five runs it has to spend on its own code. Every *further* run
 * of the same example is a normal analysis and is charged — including against the
 * re-analysis rule above, which would otherwise make example number two, three
 * and four free forever. What has already been had for free is recorded in
 * `users/{uid}.starterExamplesUsed`, keyed by the example's object name; like
 * `chargedInputs` it is written only here, and `userClientUpdateKeys` keeps the
 * client out of it.
 *
 * Owner decision 06.10.2026 — changing the target of a starter example is free,
 * also repeatedly. A run of an unchanged example whose first free run is spent
 * passes as `'target-change'` instead of being charged, but only when the
 * caller established `targetChange`: the project already has a signed run over
 * exactly this source and the requested edition or release differs from the
 * project's (`isTargetChange` in `lib/target-change.ts`). Own code is free by
 * the fingerprint rule above; where that run was never charged (own key),
 * the target change passes as `'target-change'` too, so the dialog's "free"
 * holds on every path.
 * Nothing is reserved for it, so there is nothing to refund.
 *
 * - `tier === 'enterprise'` and BYOK accounts are unmetered (Terms §6).
 * - Otherwise: status must be 'approved', and used < limit for anything charged.
 *
 * @param inputHash SHA-256 of the analysed source (hex, so a safe Firestore map key).
 */
export async function reserveRunQuota(
  uid: string,
  inputHash: string,
  opts: { targetChange?: boolean } = {},
): Promise<RunQuotaResult> {
  const { db, FieldValue } = await getAdminDb();
  const ref = db.collection('users').doc(uid);
  // Resolved before the transaction opens: it reads files, and a transaction body
  // may be retried.
  const starterExample = await starterExampleForFingerprint(inputHash);

  return db.runTransaction(async (tx: any) => {
    const snap = await tx.get(ref);
    const data = snap.exists ? snap.data() : {};

    const tier = data.tier || 'pilot';
    const status = data.status || 'pending';
    const used = typeof data.transformationsUsed === 'number' ? data.transformationsUsed : 0;
    const limit = typeof data.transformationsLimit === 'number' ? data.transformationsLimit : COMMUNITY_QUOTA;

    if (tier === 'enterprise') {
      return { charged: false, reason: 'enterprise' as const, used, limit };
    }
    if (ownKeyCounts(data)) {
      // BYOK runs are on the user's own Gemini key — "unlimited" per Terms §6.
      // 3.0.21: only a key that passed its test counts (`ownKeyCounts`); a key
      // that was merely stored lifts nothing.
      return { charged: false, reason: 'byok' as const, used, limit };
    }

    if (status !== 'approved') {
      throw new QuotaError('Your account is not active. If you have only just signed up, reload the page to finish setting it up; if it was suspended, contact support.', 403);
    }

    if (starterExample) {
      // One of the eight shipped examples, unchanged. The first run of it is free
      // and is not measured against the limit — there is nothing to measure, it
      // costs no unit. Every run after it drops through to the metered path below,
      // deliberately past the re-analysis exemption.
      if (data.starterExamplesUsed?.[starterExample] !== true) {
        tx.set(
          ref,
          {
            starterExamplesUsed: { [starterExample]: true },
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        );
        return { charged: false, reason: 'starter-example' as const, used, limit, starterExample };
      }
      if (opts.targetChange === true) {
        // The free run is spent, and this run only moves the example to another
        // target: not charged, and not recorded in `chargedInputs`, so it opens
        // no re-analysis exemption for a later start of the example.
        return { charged: false, reason: 'target-change' as const, used, limit };
      }
    } else if (data.chargedInputs && data.chargedInputs[inputHash] === true) {
      // Already paid for this exact source — a re-analysis, not a new transformation.
      return { charged: false, reason: 'reanalysis' as const, used, limit };
    } else if (opts.targetChange === true) {
      // Own code whose signed run was never charged (made under the account's
      // own key, or before chargedInputs existed): the target change still
      // re-reads exactly the source that run signed, so it is the same
      // re-analysis — and the dialog already said "free". Not recorded in
      // `chargedInputs`, so it opens no exemption for anything else.
      return { charged: false, reason: 'target-change' as const, used, limit };
    }

    if (used >= limit) {
      // The quota's one name, roadmap 3.0.21 (2): the same sentence the screens show.
      throw new QuotaError(quotaSpentSentence(limit), 403);
    }

    tx.set(
      ref,
      {
        transformationsUsed: FieldValue.increment(1),
        chargedInputs: { [inputHash]: true },
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );

    return { charged: true, reason: 'charged' as const, used: used + 1, limit };
  });
}

/**
 * Best-effort release of whatever `reserveRunQuota` put aside, for a run that
 * never completed. This is what makes "the unit is spent once the analysis
 * completes, never on an abort or an error" (roadmap 0.9) true: the reservation
 * is taken atomically up front, so five parallel requests cannot become six runs,
 * and anything that fails on the way gives it straight back.
 *
 * A charged reservation: the unit returns (never below 0) and the fingerprint is
 * dropped, so the next attempt is charged normally instead of passing as a free
 * re-analysis. A free starter-example reservation: no unit was taken, so nothing
 * is decremented — the example's one free run is handed back instead, which is
 * why the caller passes the reservation rather than letting this guess.
 */
export async function refundRunQuota(
  uid: string,
  inputHash: string,
  reservation?: RunQuotaResult,
): Promise<void> {
  try {
    const { db, FieldValue } = await getAdminDb();
    const ref = db.collection('users').doc(uid);
    await db.runTransaction(async (tx: any) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return;
      const data = snap.data();
      if (reservation?.reason === 'starter-example') {
        const name = reservation.starterExample;
        // Example names are [A-Z0-9_] (lib/starter-examples.ts), so the dotted
        // path below cannot be steered anywhere else.
        if (!name || !/^[A-Za-z0-9_]+$/.test(name)) return;
        tx.update(ref, { [`starterExamplesUsed.${name}`]: FieldValue.delete() });
        return;
      }
      const used = typeof data.transformationsUsed === 'number' ? data.transformationsUsed : 0;
      const updates: Record<string, any> = { [`chargedInputs.${inputHash}`]: FieldValue.delete() };
      if (used > 0) updates.transformationsUsed = FieldValue.increment(-1);
      tx.update(ref, updates);
    });
  } catch (err) {
    // Best-effort for the request — a run that already failed is not also
    // failed by its refund — but not silent: an unrefunded reservation keeps a
    // unit and a fingerprint charged, and this line is how an operator finds
    // the account to put right. The account is
    // named by accountLogRef(uid), not by its uid, and the error by its code
    // or class, because a Firestore error message can carry the document path.
    const code = (err as { code?: unknown } | null)?.code;
    console.error(
      'refundRunQuota: refund failed, the reservation stays charged for account:',
      accountLogRef(uid),
      code !== undefined ? String(code) : err instanceof Error ? err.name : 'unknown error',
    );
  }
}

/**
 * A pseudonymous reference to an account for server logs: the first 16 hex
 * characters of the SHA-256 of its uid. An operator who holds the uid list can
 * match it (`accountLogRef(uid)` for each); the log line alone does not carry
 * the uid.
 */
export function accountLogRef(uid: string): string {
  return 'acct_' + createHash('sha256').update(String(uid)).digest('hex').slice(0, 16);
}

/**
 * F-02: Central account-state gate used by every business API so that a
 * `pending`, `suspended` or `deleted` account — or a stale-Terms account — gets a
 * consistent 403, INCLUDING the BYOK path (which previously skipped the
 * quota-based approval check). Admins and enterprise accounts are exempt from the
 * approval gate. Pass the caller's `admin` custom claim via `isAdminClaim` —
 * the claim is the only admin signal here. `users.isAdmin` is the display
 * mirror `setAdminClaim` writes for the UI; it used to count as well, so a
 * withdrawn claim whose mirror write had failed kept the exemptions.
 */
export async function assertAccountActive(
  uid: string,
  opts: {
    requireApproved?: boolean;
    requireCurrentTerms?: boolean;
    isAdminClaim?: boolean;
    /**
     * `users/{uid}` as the caller has already read it in this request, so the
     * gate does not read the same document again (`/api/gemini` reads it once
     * for the MFA gate, this gate and the stage switch). It must be this
     * account's profile; absent, the gate reads it itself.
     */
    profile?: DocumentSnapshot;
  } = {},
): Promise<void> {
  const snap = opts.profile ?? await (await getAdminDb()).db.collection('users').doc(uid).get();
  if (!snap.exists) {
    throw new QuotaError('User profile not found. Please complete registration.', 403);
  }
  const data = snap.data() || {};
  const isAdmin = opts.isAdminClaim === true;
  const status = data.status || 'pending';

  if (status === 'suspended' || status === 'deleted' || data.disabled === true) {
    throw new QuotaError('This account has been suspended. Please contact support.', 403);
  }

  const isEnterprise = data.tier === 'enterprise';
  if (opts.requireApproved && !isAdmin && !isEnterprise && status !== 'approved') {
    throw new QuotaError('Your account is not active. If you have only just signed up, reload the page to finish setting it up; if it was suspended, contact support.', 403);
  }

  // Terms: block only when the accepted version is no longer in force.
  //
  // This used to refuse anything that was not the *current* version, which was
  // right while the Terms said continued use was acceptance. § 10.3 of the
  // rewrite says the opposite: somebody who declines an amendment may carry on
  // under the Terms they accepted, and the operator's remedy is to terminate
  // with 30 days' notice — not to lock the door. Refusing a stale-but-in-force
  // acceptance would have made that clause false from the day it shipped.
  //
  // What still refuses: a version the operator has ended (removed from
  // `TERMS_VERSIONS_IN_FORCE` after those notices ran). The client cannot forge
  // or remove the field (see firestore.rules).
  //
  // And, since roadmap 3.0.13 (f), **no recorded acceptance at all**. A missing
  // acceptance used to be grandfathered — read as "accepted" — so an account
  // with no `consent_events` row behind it passed every gate that asks for the
  // Terms. § 10.3 is about somebody who accepted an *earlier* version; an
  // account that accepted none has no Terms to carry on under. It is not
  // locked out: `components/TermsReacceptGate.tsx` shows the same account a
  // blocking dialogue whose one action records the acceptance
  // (`POST /api/consent`, which asks for no Terms itself), and the account,
  // its sign-in and its data are untouched. Admins stay exempt, as before.
  if (opts.requireCurrentTerms && !isAdmin) {
    const accepted = typeof data.termsVersionAccepted === 'string' && data.termsVersionAccepted ? data.termsVersionAccepted : null;
    if (accepted === null) {
      throw new QuotaError('Your account has no recorded acceptance of the Terms of Service. Please accept the Terms in the app to continue.', 403);
    }
    if (!termsVersionInForce(accepted)) {
      throw new QuotaError('The version of the Terms of Service your account accepted is no longer in force. Please accept the current Terms in the app to continue.', 403);
    }
  }
}

/**
 * Roadmap 3.0.13 (c): the BYOK tier rule, held on the server.
 *
 * The same function the settings screen uses to decide whether to draw the
 * card (`lib/byok-eligibility.ts`), so the page and the routes cannot drift.
 * The admin signal is the verified claim, never the profile mirror. Used by
 * the routes that store and test a key; not by the one that deletes it.
 */
export async function assertByokAllowed(uid: string, isAdminClaim: boolean): Promise<void> {
  const { db } = await getAdminDb();
  const snap = await db.collection('users').doc(uid).get();
  const tier = snap.exists ? (snap.data() || {}).tier : undefined;
  if (!byokAllowed({ isAdmin: isAdminClaim === true, tier })) {
    throw new QuotaError(BYOK_NOT_AVAILABLE_MESSAGE, 403);
  }
}

/**
 * Writes that must not outlive an erasure.
 *
 * `deleteUserDataAndAccount` deletes the profile in its last Firestore step. A
 * request that verified its token before that step and writes afterwards used
 * `set(..., { merge: true })`, which creates the document it merges into — the
 * erased profile came back with whatever the request carried. These two refuse
 * instead: an `update()` fails on a missing document, and a write to another
 * document keyed by the account happens in a transaction that reads the profile
 * and so cannot commit once the profile is gone. The erasure deletes the
 * profile and `registration_requests/{uid}` in one batch, so a write that
 * committed just before is taken with it.
 */
const PROFILE_GONE = 'User profile not found. Please complete registration.';

const isNotFoundError = (e: unknown) => {
  const err = e as { code?: unknown; message?: unknown } | null;
  return err?.code === 5 || err?.code === 'not-found' || /NOT_FOUND/i.test(String(err?.message || ''));
};

/** `update()` the account's profile; a missing profile is a 404, never a new document. */
export async function updateExistingProfile(
  uid: string,
  data: Record<string, unknown>,
  deps: { db?: Firestore } = {},
): Promise<void> {
  const db = deps.db ?? (await getAdminDb()).db;
  try {
    await db.collection('users').doc(uid).update(data);
  } catch (e: unknown) {
    if (isNotFoundError(e)) throw new QuotaError(PROFILE_GONE, 404);
    throw e;
  }
}

/** Merge `data` into `ref` only while the account's profile still exists, in one transaction. */
export async function mergeWhileProfileExists(
  uid: string,
  ref: DocumentReference,
  data: Record<string, unknown>,
  deps: { db?: Firestore } = {},
): Promise<void> {
  const db = deps.db ?? (await getAdminDb()).db;
  const profileRef: DocumentReference = db.collection('users').doc(uid);
  await db.runTransaction(async (tx: Transaction) => {
    const profile = await tx.get(profileRef);
    if (!profile.exists) throw new QuotaError(PROFILE_GONE, 404);
    tx.set(ref, data, { merge: true });
  });
}

/**
 * Activates a freshly registered account.
 *
 * This is what replaced the administrator approval gate. Every new profile is
 * still *created* by the browser as `pending` — the Firestore rules pin it there
 * and a client cannot write any other value — and this transaction, reachable
 * only through POST /api/account/register, is the single thing that moves it to
 * `approved`. Status therefore stays server-authoritative even though nobody
 * approves anything by hand any more.
 *
 * Three states must never be activated:
 *  - anything that is not `pending` — a `suspended` account calling the endpoint
 *    again would otherwise reinstate itself;
 *  - a profile that already carries `activatedAt`, so a retry is a no-op rather
 *    than a second welcome mail; and
 *  - a `pending` profile whose `transformationsLimit` is 0.
 *
 * That last one is the pre-v2.4.2 shape of a revoked account: `adminRevokeUser`
 * used to write `status: 'pending'` with the limit zeroed, which is
 * indistinguishable from a fresh signup by status alone — and those accounts
 * predate `activatedAt`, so the marker cannot catch them either. A profile the
 * client just created always carries a limit of 5 (the Firestore create rule
 * hardcodes it), so a zero here can only mean an administrator withdrew access.
 * For the same reason the limit is never "repaired" upwards.
 *
 * @returns whether this call performed the activation — the caller uses it to
 *          decide whether to send the welcome mail, so a retry cannot spam.
 */
export async function activateAccount(uid: string): Promise<{ activated: boolean; status: string }> {
  const { db, FieldValue } = await getAdminDb();
  const ref = db.collection('users').doc(uid);

  return db.runTransaction(async (tx: any) => {
    const snap = await tx.get(ref);
    if (!snap.exists) {
      throw new QuotaError('User profile not found. Please complete registration.', 404);
    }
    const data = snap.data() || {};
    const status = data.status || 'pending';
    const revokedUnderTheOldScheme = data.transformationsLimit === 0;

    if (status !== 'pending' || data.activatedAt || revokedUnderTheOldScheme) {
      return { activated: false, status: revokedUnderTheOldScheme ? 'suspended' : status };
    }

    const updates: Record<string, any> = {
      status: 'approved',
      activatedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    };
    if (!data.tier) updates.tier = 'pilot';
    if (typeof data.transformationsLimit !== 'number') {
      updates.transformationsLimit = COMMUNITY_QUOTA;
    }

    tx.set(ref, updates, { merge: true });

    return { activated: true, status: 'approved' };
  });
}

/**
 * Sets or revokes the `admin` custom claim on a user and mirrors the boolean to
 * users/{uid}.isAdmin (for UI display). Existing custom claims are preserved.
 *
 * The claim is the authorization; the mirror is what the UI shows and what
 * denies a withdrawal (see `withoutWithdrawnAdminClaim`). Either write failing
 * throws, so the route reports the failure instead of an `ok` for a
 * half-applied change — but a throw does not undo the write that went through,
 * so the *order* decides what a half-applied change leaves behind. Both
 * directions write the mirror first, and both therefore fail closed:
 *
 *  - a grant whose mirror write fails never writes the claim, so nothing is
 *    granted;
 *  - a grant whose claim write fails leaves a mirror saying `true`, which
 *    grants nothing at all — the admin console renders and every admin route
 *    answers 403;
 *  - a withdrawal whose claim removal or token revocation fails leaves a
 *    mirror saying `false`, which is a denial on every route.
 *
 * It used to be the other way round for a grant — claim first, mirror second —
 * so that the mirror never showed more than the claim granted. The cost of
 * that was the opposite half-state: a successful claim write followed by a
 * failed mirror write reported failure to the operator and handed the account
 * working administrator rights on its next token refresh, because an absent
 * mirror is not a denial. A
 * console that shows a button it may not press is a cosmetic fault; a grant
 * that was reported as failed and works is not.
 *
 * A withdrawal also revokes the account's refresh tokens. The claim lives in
 * the ID token, so without that the withdrawn administrator kept a working
 * `admin: true` token until it expired, up to an hour later. With it, every
 * token issued before the withdrawal is refused by `verifyIdToken` and the
 * next sign-in mints one without the claim.
 */
export async function setAdminClaim(uid: string, isAdmin: boolean, actorUid: string): Promise<void> {
  const auth = (await ensureAuthModule()).getAuth();
  const { db, FieldValue } = await getAdminDb();

  const writeClaim = async () => {
    const user = await auth.getUser(uid);
    const claims = { ...(user.customClaims || {}) };
    if (isAdmin) claims.admin = true; else delete claims.admin;
    await auth.setCustomUserClaims(uid, claims);
  };
  // The mirror and the `audit_events` row in one batch, like the four console
  // actions below (owner decision 02.10.2026): granting or withdrawing
  // administrator rights is the most privileged act the console has, and it
  // was the one that left no record of who did it. Committed before the claim,
  // so a claim change never exists without its row; a failed claim write after
  // it leaves a row for an attempt whose mirror denies, which is the honest
  // half-state.
  const auditRow = await auditEventRecord(db, actorUid, isAdmin ? 'GRANT_ADMIN' : 'REVOKE_ADMIN', uid);
  const writeMirror = async () => {
    const batch = db.batch();
    batch.set(
      db.collection('users').doc(uid),
      { isAdmin, updatedAt: FieldValue.serverTimestamp() },
      { merge: true },
    );
    batch.set(db.collection('audit_events').doc(), auditRow);
    await batch.commit();
  };

  await writeMirror();
  await writeClaim();
  if (!isAdmin) await auth.revokeRefreshTokens(uid);
}

/**
 * Assert that the user has permission to access S/4HANA live tenant endpoints.
 * - Super-admins (hardcoded emails) are allowed.
 * - Custom claim `admin === true` is allowed (passed in as `isAdminClaim`; the
 *   `users.isAdmin` mirror is display only and grants nothing here — see
 *   `assertAccountActive`).
 * - User documents with `s4TenantAccessAllowed === true` are allowed.
 * Throws a QuotaError if access is denied.
 */
export async function assertS4TenantAccess(
  uid: string,
  opts?: { isAdminClaim?: boolean },
): Promise<void> {
  const { db } = await getAdminDb();
  const ref = db.collection('users').doc(uid);
  const snap = await ref.get();

  if (!snap.exists) {
    throw new QuotaError('User profile does not exist.', 404);
  }

  const data = snap.data();

  // A suspended account reaches no tenant, whatever else its profile says.
  //
  // This gate used to read the profile and then decide from `isAdminClaim` or
  // `s4TenantAccessAllowed` alone, and `adminRevokeUser` changes neither of
  // them — it writes `status: 'suspended'`. So an account that had been
  // approved for S/4 and was then suspended went on sending authenticated
  // requests to the stored tenant with the stored credentials: the four S/4
  // routes call this function and not `assertAccountActive`, so the suspension
  // was never asked about on the one path that talks to somebody else's
  // production system. Same conditions as `assertAccountActive`, on the
  // document this function has already read — no second lookup.
  const status = data.status || 'pending';
  if (status === 'suspended' || status === 'deleted' || data.disabled === true) {
    throw new QuotaError('This account has been suspended. Please contact support.', 403);
  }

  const isAdminUser = opts?.isAdminClaim === true;
  const s4TenantAccessAllowed = data.s4TenantAccessAllowed === true;

  if (!isAdminUser && !s4TenantAccessAllowed) {
    throw new QuotaError('Access to S/4HANA live tenant endpoints is restricted to admin-approved accounts or administrators. Please request access in settings.', 403);
  }

  // A second factor has to be *enrolled*, not merely honoured when present
  // (Sonny, 18.09.2026: MFA mandatory for S/4 access). Every S/4 route also calls
  // `assertMfaSatisfied`, which for an enrolled account demands the factor on
  // the token; for an account that never enrolled it demands nothing, and that
  // gap was the finding both audits described. This closes it on the one path
  // that reaches a customer's tenant with stored credentials. The admin claim
  // is not an exemption here - it exempts from the *approval*, not from the
  // factor.
  //
  // Skipped under the Firebase emulator, exactly as `assertAdminStepUp` is and
  // for the same reason: the Auth emulator cannot enrol a TOTP factor, so the
  // E2E fixtures cannot satisfy this, and refusing them would remove every S/4
  // route from the test suite. The decision itself is a pure function and is
  // tested without the emulator (`lib/mfa-gate.ts`,
  // `tests/s4-mfa-enrolment-guard.spec.ts`); production always enforces it.
  // Measured before shipping: exactly one production account held S/4 access
  // without a factor.
  if (process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATOR !== 'true') {
    const refusal = s4AccessRequiresEnrolment(data.mfaEnabled === true);
    if (refusal) throw new QuotaError(refusal.message, refusal.status);
  }
}

/**
 * The Admin SDK is reached through a dynamic import, so its handles arrive
 * untyped — the same shape `app/api/projects/[projectId]/readers/route.ts`
 * names for the same reason. Only the two members the erasure below uses are
 * declared.
 */
interface ErasableDoc {
  ref: unknown;
  data: () => Record<string, unknown> | undefined;
}

/** Writes per batch; Firestore refuses a batch of more than 500. */
const BATCH_WRITE_LIMIT = 400;

/**
 * Applies `writes` in batches of at most BATCH_WRITE_LIMIT, one batch after the
 * other. A failed commit throws; the batches before it stay committed, which
 * for the idempotent deletes and updates of the erasure below is what a retry
 * continues from.
 */
async function commitInChunks(db: Firestore, writes: Array<(batch: WriteBatch) => void>): Promise<void> {
  for (let i = 0; i < writes.length; i += BATCH_WRITE_LIMIT) {
    const batch = db.batch();
    for (const write of writes.slice(i, i + BATCH_WRITE_LIMIT)) write(batch);
    await batch.commit();
  }
}

/**
 * Permanently erases all user data from Firestore collections and deletes the Firebase Auth account.
 * Implements GDPR Right to Erasure (Art. 17 GDPR) server-side to prevent orphaned data.
 *
 * Order matters. Everything the account owns is erased first; the profile and
 * the Auth account go only once all of it is gone. It used to be the other way
 * round: a refused delete of `s4_credentials` or `mfa_secrets` was collected,
 * the profile and the Auth user were deleted regardless, and the error was
 * thrown last. The route did report the failure — to a person who no longer
 * had an account. POST /api/account/delete requires a recent sign-in, so the
 * retry that would have finished the erasure could never be made, and the
 * encrypted credentials stayed behind under a uid nobody could act for. Now a
 * partial erasure keeps the profile and the sign-in, the error names what is
 * still there, and the retry is one more click.
 *
 * `deps` exists so a test can make one step fail; callers pass the uid alone.
 */
/** How long the erasure marker holds: twice the life of a Firebase ID token. */
export const ERASED_MARKER_MS = 2 * 60 * 60 * 1000;

/** Whether Firebase Auth holds the account's address as confirmed. Never throws: a failed lookup is "not confirmed". */
async function accountAddressConfirmed(uid: string, auth?: Auth): Promise<boolean> {
  try {
    const client = auth ?? (await getAdminAuth());
    return (await client.getUser(uid)).emailVerified === true;
  } catch {
    return false;
  }
}

export async function deleteUserDataAndAccount(
  uid: string,
  deps: { db?: Firestore; auth?: Auth; ending?: ContractEnding } = {},
): Promise<void> {
  await ensureInitialized();
  const db = deps.db ?? (await getAdminDb()).db;

  // Helper for batch deletion of documents owned by the account (limit 400 per
  // batch). `ownerField` is `userId` almost everywhere; survey_responses keys
  // its owner as `uid`.
  const deleteCollectionByUid = async (colName: string, ownerField = 'userId') => {
    const q = db.collection(colName).where(ownerField, '==', uid).limit(400);
    let snapshot = await q.get();
    while (snapshot.size > 0) {
      const batch = db.batch();
      snapshot.docs.forEach((doc: any) => {
        batch.delete(doc.ref);
      });
      await batch.commit();
      snapshot = await q.get();
    }
  };

  // 1. Projects — recursiveDelete so the immutable `runs/{runId}` subcollection
  //    (which holds the analysis narrative/evidence) is purged too. A plain doc
  //    delete would orphan the subcollection.
  //
  //    Steps 1 and 2a are what a still-open browser of the account can create
  //    by itself (firestore.rules: projects, abap_examples, support_tickets,
  //    files — each behind `accountActive()`, which holds while the profile
  //    exists). So they run again in step 5b, once the profile is gone and no
  //    such create can commit any more: a project saved in a tab while this
  //    erasure was between here and step 5 is erased too, instead of outliving
  // an erasure that reported success.
  const sweepClientCreatable = async () => {
    const q = db.collection('projects').where('userId', '==', uid).limit(200);
    let snapshot = await q.get();
    while (snapshot.size > 0) {
      for (const projectDoc of snapshot.docs) {
        await db.recursiveDelete(projectDoc.ref);
      }
      snapshot = await q.get();
    }
    // 2a. The user-owned top-level collections a browser writes itself.
    await deleteCollectionByUid('abap_examples');
    await deleteCollectionByUid('support_tickets');
    await deleteCollectionByUid('files');
  };
  await sweepClientCreatable();

  // 2. Other user-owned top-level collections.
  //    Not the proof log (`consent_events`, `byok_agreement_events`) and not
  //    the delivery records (`email_events`): since 3.0.21 (T05/T06) they are
  //    kept, pseudonymised, with their own deletion date — step 3c,
  //    `retainProofsOfErasedAccount` (privacy policy section 5, Terms 1.3, C7).
  //    Survey answers and the free-text comment beside them: one document per
  //    campaign, `${campaign}__${uid}`, written by /api/survey/vote with the
  //    owner in `uid`. It was missing from this list, so an erased account's
  //    answers and comment went on being read into the daily digest.
  await deleteCollectionByUid('survey_responses', 'uid');
  //    The bulk-mail outbox (`lib/survey/outbox.ts`): one record per recipient
  //    and campaign, `${campaign}__${uid}`, holding the address beside the uid.
  //    It exists so nobody is mailed twice; an erased account is mailed never.
  await deleteCollectionByUid('email_sends', 'uid');
  //    Proxy capabilities of the account's live test runs (`lib/s4-proxy-
  //    capability-store.ts`): project id, uid, tenant host, run id. A run deletes
  //    its own when it returns; one a crashed run left behind waits for the TTL
  //    on `expiresAt`. Erasure does not wait for either (owner decision
  //    02.10.2026) — and a capability whose document is gone admits nothing, so
  //    a run still in flight for an erased account loses its tenant access too.
  await deleteCollectionByUid(CAPABILITY_COLLECTION, 'uid');

  // 3. Delete single documents keyed by uid. F-07: do NOT silently swallow
  //    failures — tolerate an idempotent "not found" but collect any real error
  //    so a *partial* erasure can never be reported to the caller as success.
  const erasureErrors: string[] = [];
  const isNotFound = (e: any) =>
    e?.code === 5 || e?.code === 'not-found' || /NOT_FOUND/i.test(String(e?.message || ''));
  const tryDelete = async (label: string, op: () => Promise<any>) => {
    try { await op(); }
    catch (e: any) { if (!isNotFound(e)) erasureErrors.push(`${label}: ${e?.message || e}`); }
  };

  //    The name the signup notification was sent under, read before step 3
  //    deletes the registration record that holds it. That notification goes
  //    to the operator's mailbox, so its delivery record matches neither the
  //    account's uid (earlier records carried none) nor its
  //    address; its subject names the account. See step 3c.
  let signupName: string | null = null;
  try {
    const registration = await db.collection('registration_requests').doc(uid).get();
    const stored = (registration.data() || {}).name;
    signupName = typeof stored === 'string' && stored.trim() ? stored : null;
  } catch (e: any) {
    erasureErrors.push(`email_events: the signup name could not be read: ${e?.message || e}`);
  }

  //    user_secrets uses recursiveDelete to purge the BYOK `providers/*`
  //    subcollection (encrypted Gemini API keys) — a plain delete would leave it.
  await tryDelete('user_secrets', () => db.recursiveDelete(db.collection('user_secrets').doc(uid)));
  await tryDelete('registration_requests', () => db.collection('registration_requests').doc(uid).delete());
  await tryDelete('tenant_access_requests', () => db.collection('tenant_access_requests').doc(uid).delete());
  await tryDelete(TENANT_APPROVAL_NONCES, () => db.collection(TENANT_APPROVAL_NONCES).doc(uid).delete());
  await tryDelete('s4_credentials', () => db.collection('s4_credentials').doc(uid).delete());
  await tryDelete('mfa_secrets', () => db.collection('mfa_secrets').doc(uid).delete());
  await tryDelete('mfa_pending', () => db.collection('mfa_pending').doc(uid).delete());
  //    The per-account write ceiling (`lib/write-ceiling.ts`): counts and the
  //    ids of the last created project and ticket.
  await tryDelete('write_ceilings', () => db.collection('write_ceilings').doc(uid).delete());
  //    The account's test-run slot and its runner seconds of the day (`lib/test-run-lock.ts`).
  await tryDelete('test_run_locks', () => db.collection('test_run_locks').doc(uid).delete());
  // Note: rate_limits docs are pseudonymised (HMAC ids) and self-expire via a
  // Firestore TTL on `expiresAt`; they hold no durable PII and are left to age out.

  // 3b. Backstop (F-03): purge immutable runs that were orphaned by an earlier
  //     client-side project delete. The query runs on the collection-group index
  //     on `runs.userId` (database clean-core-eu, created 30.09.2026). A failure is
  //     collected like every other step: the erasure stops before the profile and
  //     the sign-in go, and a retry finishes the job — rather than reporting an
  //     account erased while runs that name it are still stored.
  try {
    const q = db.collectionGroup('runs').where('userId', '==', uid).limit(400);
    let s = await q.get();
    while (!s.empty) {
      const batch = db.batch();
      s.docs.forEach((d: any) => batch.delete(d.ref));
      await batch.commit();
      s = await q.get();
    }
  } catch (e: any) {
    erasureErrors.push(`orphan runs: ${e?.message || e}`);
  }

  // 3c. What the account left behind in *other people's* projects.
  //
  //     Steps 1 and 2 erase what the account owns, and `recursiveDelete` on an
  //     owned project takes its invitations with it. An account that was only
  //     ever an invited reader (roadmap phase 5) owns none of that, and two
  //     traces of it sit in documents this cascade otherwise never looks at:
  //     its uid in `projects/{id}.readers`, and every invitation addressed to
  //     it under `projects/{id}/invitations`. Both are its personal data inside
  //     somebody else's project, so neither goes away with the owner's project.
  //
  //     `FieldValue` comes from the real handle rather than from `db`: it is a
  //     module-level sentinel and not bound to an instance, and `deps.db` may be
  //     a stand-in that only proxies reads and writes.
  const { FieldValue } = await getAdminDb();

  {
    const q = db.collection('projects').where(PROJECT_READERS_FIELD, 'array-contains', uid).limit(400);
    await tryDelete('project-readers', async () => {
      let snapshot = await q.get();
      while (snapshot.size > 0) {
        const batch = db.batch();
        snapshot.docs.forEach((projectDoc: ErasableDoc) => {
          batch.update(projectDoc.ref, { [PROJECT_READERS_FIELD]: FieldValue.arrayRemove(uid) });
        });
        await batch.commit();
        // The same query again. `arrayRemove` takes the uid out of the field the
        // query matches on, so a project just written no longer comes back and
        // the paging terminates by itself.
        snapshot = await q.get();
      }
    });
  }

  //     Roadmap 3.0.21: the account's portfolio batches and named selections,
  //     and its uid among the readers of selections shared with it
  //     (`lib/portfolio/erasure.ts`). Invitations addressed to it there go with
  //     the collection-group sweep of `invitations` below.
  await tryDelete('portfolio', () => erasePortfolioOf(db, FieldValue, uid));

  //     The invitations are **deleted, not withdrawn**. A withdrawal writes
  //     `status: 'revoked'` and leaves `email` in place — the address of the
  //     person who asked to be erased, still sitting in another owner's
  //     subcollection, which is a record of them rather than of a permission.
  //     Art. 17 asks for the data to be gone. What the owner loses is a row
  //     naming an account that no longer exists.
  //
  //     Unlike the orphan-runs backstop above, a failure here is collected
  //     instead of logged: that one sweeps up documents that should not exist,
  //     this one is the erasure itself, and an address left behind under a green
  //     "account deleted" is precisely what step 4 exists to prevent. Note that
  //     `collectionGroup` needs a collection-group-scoped index on
  //     `invitations.email` in production — Firestore creates single-field
  //     indexes for a collection, not for a collection group — and that without
  //     it this step fails rather than passing quietly.
  let invitedAddress: string | null = null;
  let profileAddress: string | null = null;
  try {
    const profileSnap = await db.collection('users').doc(uid).get();
    // The profile, not the Auth user: the Auth module is deliberately not loaded
    // until the last step, and this document is still here — it goes in step 5.
    const profile = (profileSnap.data() || {}) as { email?: unknown; emailVerified?: unknown };
    const stored = profile.email;
    // Invitations are other owners' records. They are deleted for this account's address only when the address
    // is confirmed: a password sign-up does not confirm it, and an erasure must not delete what other people hold
    // for an address the account merely typed (an Auth lookup that fails counts as unconfirmed). An unconfirmed
    // account cannot have accepted one either — acceptance needs a confirmed address. The proof records below
    // are pseudonymised, never deleted, so they still follow the profile address.
    const confirmed = profile.emailVerified === true || (await accountAddressConfirmed(uid, deps.auth));
    invitedAddress = confirmed ? normaliseInvitedEmail(stored) : null;
    profileAddress = typeof stored === 'string' && stored.trim() ? stored.trim() : null;
  } catch (e: any) {
    erasureErrors.push(`invitations: the account address could not be read: ${e?.message || e}`);
  }

  if (invitedAddress) {
    // The address is stored normalised by the route that writes an invitation,
    // and the same normalisation is applied here, so one equality match covers
    // every spelling the owner typed.
    const q = db.collectionGroup(INVITATION_COLLECTION).where('email', '==', invitedAddress).limit(400);
    await tryDelete('invitations', async () => {
      let snapshot = await q.get();
      while (snapshot.size > 0) {
        const batch = db.batch();
        snapshot.docs.forEach((inviteDoc: ErasableDoc) => batch.delete(inviteDoc.ref));
        await batch.commit();
        snapshot = await q.get();
      }
    });
  }

  //     "Proofs, not data" (privacy policy section 5, Terms 1.3, C7; T05/T06):
  //     the acceptance and ending records, the delivery records of mails to the
  //     account (by uid and by address, both spellings) and an opt-out of
  //     community mail stay — with the keyed hash of the address in place of
  //     account and address and their own deletion date — plus the record of
  //     the end of the contract and the deletion note. `lib/proof-log-erasure.ts`.
  //
  //     Without `PSEUDONYM_PEPPER` no keyed hash can be made. Then the records
  //     are deleted as before 3.0.21 rather than kept with the address: an
  //     erasure that cannot complete is worse than a proof the operator loses,
  //     and the critical log says the deployment lacks the secret.
  const proofAddresses = [profileAddress, invitedAddress].filter((a): a is string => !!a);
  await tryDelete('proof-log', async () => {
    try {
      await retainProofsOfErasedAccount(db as unknown as ProofLogDb, () => FieldValue.delete(), {
        uid,
        addresses: proofAddresses,
        endedAt: new Date(),
        ending: deps.ending ?? 'account-deletion',
      });
    } catch (e) {
      if (!(e instanceof PseudonymPepperMissingError)) throw e;
      logger.critical('account erasure: PSEUDONYM_PEPPER is not set — proof records deleted instead of pseudonymised', { code: e.code });
      await deleteCollectionByUid('consent_events');
      await deleteCollectionByUid(BYOK_AGREEMENT_EVENTS);
      await deleteCollectionByUid('email_events', 'uid');
      await deleteCollectionByUid(INVITATION_DELIVERY_RECORDS, 'inviterUid');
      for (const address of new Set(proofAddresses)) {
        const rows = await db.collection('email_events').where('to', 'array-contains', address).get();
        await commitInChunks(db, rows.docs.map((row: ErasableDoc) => (batch: WriteBatch) => batch.delete(row.ref as DocumentReference)));
      }
      const legacy = [...new Set(proofAddresses)].map((a) => db.collection('email_suppressions').doc(suppressionId(a)));
      await commitInChunks(db, legacy.map((ref) => (batch: WriteBatch) => batch.delete(ref)));
    }
  });

  //     The security log keeps its rows for the retention period
  //     (`docs/DATA-RETENTION.md`), pseudonymised (legal review of 05.11.2026):
  //     every row in which this account is the actor or the subject keeps its
  //     action and time, its uid is replaced by the keyed hash the proof log
  //     names the account by, and no address of it stays
  //     (`auditRowErasureUpdate`, `lib/audit-pseudonymisation.ts`). Another
  //     administrator's uid and address in the same row stay — they attribute
  //     a privileged act on this account to whoever made it.
  //
  //     Without `PSEUDONYM_PEPPER` no keyed hash can be made; the rows naming
  //     the account are then deleted, as the proof records are above, rather
  //     than kept with its uid.
  await tryDelete('audit_events', async () => {
    const named = new Map<unknown, ErasableDoc>();
    for (const field of ['actorUid', 'targetUid']) {
      for (const row of (await db.collection('audit_events').where(field, '==', uid).get()).docs) named.set(row.ref, row);
    }
    let pseudonym: string | null = null;
    try {
      pseudonym = erasedAccountPseudonym(uid, proofAddresses);
    } catch (e) {
      if (!(e instanceof PseudonymPepperMissingError)) throw e;
      logger.critical('account erasure: PSEUDONYM_PEPPER is not set — security log rows of the account deleted instead of pseudonymised', { code: e.code });
    }
    const writes: Array<(batch: WriteBatch) => void> = [];
    for (const row of named.values()) {
      const ref = row.ref as DocumentReference;
      if (pseudonym === null) {
        writes.push((batch) => batch.delete(ref));
        continue;
      }
      const update = auditRowErasureUpdate(row.data() || {}, uid, pseudonym, FieldValue.delete());
      if (update) writes.push((batch) => batch.update(ref, update));
    }
    await commitInChunks(db, writes);
  });

  //     The operator's signup notification about this account, written before
  //     it carried the account's uid: found by its subject, which is built from
  //     the name the registration record kept. Only that kind of record is
  //     touched; another account registered under the identical name loses its
  //     notification record too, which names nobody but that name.
  //     Since 3.0.21 the record holds the keyed hash of the subject, not the
  //     subject (`lib/email-events.ts`); one written before holds the subject
  //     until the owner's one-off rewrite (`scripts/hash-email-events.ts`).
  if (signupName) {
    const subject = legacyAdminSignupSubject(signupName);
    const queries = [db.collection('email_events').where('subject', '==', subject)];
    if (pseudonymPepperConfigured()) queries.push(db.collection('email_events').where('subjectHash', '==', subjectHashOf(subject)));
    await tryDelete('email_events', async () => {
      const refs = new Map<string, unknown>();
      for (const q of queries) {
        for (const eventDoc of (await q.get()).docs as ErasableDoc[]) {
          if ((eventDoc.data() || {}).kind === ADMIN_SIGNUP_MAIL_KIND) refs.set((eventDoc.ref as DocumentReference).path, eventDoc.ref);
        }
      }
      await commitInChunks(db, [...refs.values()].map((ref: unknown) => (batch: WriteBatch) => batch.delete(ref as DocumentReference)));
    });
  }

  //     The opt-out list (`app/api/unsubscribe/route.ts`) is kept, as the keyed
  //     hash only, without end (privacy policy sections 2 and 5, C7): the
  //     proof-log step above turned an entry with the address in clear into
  //     one without it. Owner decision of 30.09.2026 ("removed on erasure")
  //     superseded by the legal texts of Fassung 1.1.
  const addresses = [...new Set([profileAddress, invitedAddress].filter((a): a is string => !!a))];

  //     Weekly-report snapshots (`usage_reports`) written before 30.09.2026
  //     listed accounts by name and address; snapshots since hold figures only
  //     (`usageReportSnapshot`). The account's entries are taken out of the old
  //     ones and everybody else's are left as they were — the one-off
  //     `scripts/scrub-usage-report-snapshots.ts` is what turns the rest into
  //     figures. One document a week, so the collection is read whole.
  if (addresses.length > 0) {
    await tryDelete('usage_reports', async () => {
      const reports = await db.collection('usage_reports').get();
      const writes: Array<(batch: WriteBatch) => void> = [];
      reports.docs.forEach((reportDoc: ErasableDoc) => {
        const change = withoutAccount(reportDoc.data() || {}, addresses);
        if (!change) return;
        writes.push((batch) => batch.update(reportDoc.ref as DocumentReference, {
          ...change.update,
          ...(change.deleteRecipient ? { recipient: FieldValue.delete() } : {}),
        }));
      });
      await commitInChunks(db, writes);
    });
  }

  // 4. Stop here while anything of the account's data is left. The profile and
  //    the sign-in stay, so the person can retry and the error can say what is
  //    still stored; deleting them first is what made the retry impossible.
  if (erasureErrors.length > 0) {
    throw new Error(
      `Account erasure incomplete for ${uid}; profile and sign-in kept so it can be retried: ${erasureErrors.join(' | ')}`,
    );
  }

  // 5. The profile — nothing else remains that it could be needed for. The
  //    registration record goes in the same batch: `/api/account/register`
  //    writes it only in a transaction that reads this profile
  //    (`mergeWhileProfileExists`), so one that committed after step 3 is
  //    deleted here, and one that did not can no longer commit.
  //    The BYOK secret goes in it too, for the same reason: `saveOwnModelKey`
  //    writes it in a transaction that reads this profile.
  //    With the profile goes a short-lived marker `erased_accounts/{uid}`: an ID
  //    token of this account stays valid for up to an hour after the sign-in is
  //    deleted, and the profile's create rule refuses while the marker holds, so
  //    that token cannot bring the profile back. It carries nothing but its
  //    expiry, and a TTL policy on `expiresAt` removes it.
  await tryDelete('users', () => {
    const batch = db.batch();
    // Without an expiry until the sign-in is gone (step 6 sets it): a marker that could run out while the sign-in
    // and its administrator claim survive a failed step 6 would hand the claim back.
    batch.set(db.collection('erased_accounts').doc(uid), { erasureStartedAt: new Date() });
    batch.delete(db.collection('registration_requests').doc(uid));
    for (const provider of MODEL_KEY_PROVIDERS) batch.delete(db.collection('user_secrets').doc(uid).collection('providers').doc(provider));
    // The S/4 vault goes again here: `saveS4Credentials` writes it in a batch that updates this profile, so a save
    // that committed after step 2 deleted it is removed with the profile, and one after this batch cannot commit.
    batch.delete(db.collection('s4_credentials').doc(uid));
    batch.delete(db.collection('users').doc(uid));
    return batch.commit();
  });
  // 5b. The client-creatable collections once more, now that no browser of
  //     this account passes `accountActive()` (see step 1), and the write
  //     ceiling such a create counts on. A failure here keeps the sign-in, so
  //     the retry is still possible.
  if (erasureErrors.length === 0) {
    try {
      await sweepClientCreatable();
    } catch (e) {
      erasureErrors.push(`second sweep: ${e instanceof Error ? e.message : String(e)}`);
    }
    await tryDelete('write_ceilings', () => db.collection('write_ceilings').doc(uid).delete());
    await tryDelete('test_run_locks', () => db.collection('test_run_locks').doc(uid).delete());
  }
  if (erasureErrors.length > 0) {
    throw new Error(`Account erasure incomplete for ${uid}: ${erasureErrors.join(' | ')}`);
  }

  // 6. The Firebase Auth user, last (idempotent — tolerate an already-deleted
  //    account). If this fails the data is gone and the sign-in remains, which
  //    is the one partial state a retry can still finish from. The Auth client
  //    is resolved here rather than at the top, so an erasure that stops at
  //    step 4 never needs the module at all.
  const auth = deps.auth ?? (await ensureAuthModule()).getAuth();
  try {
    await auth.deleteUser(uid);
  } catch (e: any) {
    if (e?.code !== 'auth/user-not-found') {
      // The sign-in stays until a retry. The marker of step 5 has no expiry, so it withdraws any administrator claim
      // until then (the admin check reads it as withdrawn, the rules as erased, the TTL policy leaves it). The claim
      // itself goes too and the tokens are revoked, each on its own, best effort — the erasure reports itself
      // incomplete either way.
      const steps: Array<[string, () => Promise<unknown>]> = [
        ['claims', () => auth.setCustomUserClaims(uid, null)],
        ['revoke', () => auth.revokeRefreshTokens(uid)],
      ];
      for (const [step, run] of steps) {
        try {
          await run();
        } catch (stepErr: any) {
          console.error(`[erasure] ${step} for ${uid} failed after the sign-in could not be deleted:`, stepErr?.code || stepErr?.message || stepErr);
        }
      }
      throw new Error(`Account erasure incomplete for ${uid}: auth-user: ${e?.message || e}`);
    }
  }
  // The sign-in is gone: the marker may now run out. It still has to hold for the hour an ID token outlives the
  // sign-in. If this write fails, the marker simply stays without an expiry — the uid is erased either way.
  await db
    .collection('erased_accounts')
    .doc(uid)
    .set({ expiresAt: new Date(Date.now() + ERASED_MARKER_MS) }, { merge: true })
    .catch((err: unknown) => console.error(`[erasure] marker expiry for ${uid} not set:`, err instanceof Error ? err.message : err));
}

// `approveUserWithToken` lived here. It backed two HMAC-signed links in the
// administrator's signup mail that approved or deleted an account with one click
// from a mailbox. Accounts now activate on registration, so the links, the page
// behind them and this function all went with the approval gate — a privileged
// action that travelled by email is not worth keeping for a decision nobody
// makes any more. Account state is changed in the admin console instead
// (`adminApproveUser` / `adminRevokeUser`, both behind admin step-up).
// Tenant access is a separate, still-manual approval and keeps its token flow.

/**
 * Where the one-time nonce of a tenant access request lives (UX-152). No rule in
 * `firestore.rules` matches it, so no browser reads or writes it; only the Admin
 * SDK does — the same shape as `projects/{id}/invitations`.
 */
export const TENANT_APPROVAL_NONCES = 'tenant_access_nonces';

/**
 * A fresh nonce for the approve and reject links of one request. Issuing a new
 * one replaces the previous, so every link of an earlier request stops working
 * the moment the user asks again.
 */
export async function issueTenantApprovalNonce(uid: string): Promise<string> {
  await ensureInitialized();
  const nonce = randomBytes(16).toString('hex');
  const { db } = await getAdminDb();
  await db.collection(TENANT_APPROVAL_NONCES).doc(uid).set({ nonce, issuedAt: new Date().toISOString() });
  return nonce;
}

/**
 * Server-side cryptographic token validation and tenant connection approval.
 */
export async function approveTenantWithToken(
  adminUid: string,
  uid: string,
  token: string,
  action: 'approve' | 'reject'
): Promise<void> {
  await ensureInitialized();

  // Audit P2: action/type-bound, expiring, timing-safe, fail-closed.
  const { nonce } = verifyApprovalToken(token, { uid, requestType: 'tenant', action });

  const { db } = await getAdminDb();

  // The decision and its `audit_events` row commit in the same transaction
  // (owner decision 02.10.2026). The console's grant and revoke always wrote
  // one; the same decision made through the mailed link wrote none, so the
  // record of who gave an account tenant access depended on which button was
  // pressed. Resolved before the transaction: the actor's address is a read of
  // another document and has no business inside the retry loop.
  const auditRow = await auditEventRecord(
    db,
    adminUid,
    action === 'approve' ? 'GRANT_S4_LINK' : 'REJECT_S4_LINK',
    uid,
  );

  // UX-152 (Sonny, 24.09.2026, option B): one use per request, for both links.
  //
  // The token carries the nonce `/api/request-tenant-access` stored for this
  // request in `tenant_access_nonces/{uid}`, a collection no rule opens to a
  // browser. Using either link consumes it, in the same transaction as the
  // decision — so the second link of the same mail, a replay of the first, and
  // every link minted for an earlier request of the same user are refused. Until
  // this step the reject link checked nothing at all: used days later it
  // revoked access the administrator had granted in the meantime, and an
  // approve link from a previous request approved the next one unread.
  // A token without a nonce (minted before this step) is refused outright.
  const nonceRef: DocumentReference = db.collection(TENANT_APPROVAL_NONCES).doc(uid);
  const consumeNonce = async (tx: Transaction) => {
    const snap = await tx.get(nonceRef);
    const stored = snap.exists ? (snap.data()?.nonce as string | undefined) : undefined;
    if (!nonce || !stored || stored !== nonce) {
      throw new Error('Invalid verification token: This approval link has already been used or belongs to an earlier request.');
    }
    return () => tx.delete(nonceRef);
  };

  if (action === 'approve') {
    // The request has to still be open as well as the nonce unused.
    //
    // Until UX-152 `lib/approval-token.ts` signed `uid.requestType.action.exp`
    // and nothing else — no nonce, no server state, seven days of validity. A
    // rejection deleted the request document (below) but could not invalidate
    // the approve token minted beside it, so an approve link for a rejected
    // request still worked for the rest of that week.
    // The token now signs the request's nonce too
    // (`uid.requestType.action.exp.nonce`, `createApprovalToken`), and this
    // check stays as the second condition.
    //
    // Reaching this line already needs an admin claim and fresh step-up MFA
    // (`app/api/admin/approve-tenant/route.ts:8,15`), so this is not the last
    // line of defence; it is the one that makes a second use of the same link a
    // no-op instead of an approval. Read and written in one transaction, so two
    // arriving together cannot both find it pending.
    const requestRef: DocumentReference = db.collection('tenant_access_requests').doc(uid);
    await db.runTransaction(async (tx: Transaction) => {
      const consume = await consumeNonce(tx);
      const snapshot = await tx.get(requestRef);
      const status = snapshot.exists ? (snapshot.data()?.status as string | undefined) : undefined;
      if (!snapshot.exists) throw new Error('This tenant access request no longer exists.');
      if (status && status !== 'pending') throw new Error(`This tenant access request is already ${status}.`);

      tx.set(db.collection('users').doc(uid), {
        s4TenantAccessAllowed: true,
        s4TenantAccessRequested: false
      }, { merge: true });
      tx.set(requestRef, { status: 'approved' }, { merge: true });
      tx.set(db.collection('audit_events').doc(), auditRow);
      consume();
    });
  } else if (action === 'reject') {
    // The same condition as the approval: a request that is still open. A
    // manual grant in the admin console resolves the request as well, and a
    // reject link used afterwards must not reverse it
    // — the grant also retires the nonce (`adminGrantS4`), this
    // is the second door.
    const requestRef: DocumentReference = db.collection('tenant_access_requests').doc(uid);
    await db.runTransaction(async (tx: Transaction) => {
      const consume = await consumeNonce(tx);
      const snapshot = await tx.get(requestRef);
      const status = snapshot.exists ? (snapshot.data()?.status as string | undefined) : undefined;
      if (!snapshot.exists) throw new Error('This tenant access request no longer exists.');
      if (status && status !== 'pending') throw new Error(`This tenant access request is already ${status}.`);
      // Clean request status on user document
      tx.set(db.collection('users').doc(uid), {
        s4TenantAccessRequested: false,
        s4TenantAccessAllowed: false
      }, { merge: true });
      // Delete tenant access request document
      tx.delete(requestRef);
      tx.set(db.collection('audit_events').doc(), auditRow);
      consume();
    });
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// MFA Session Validation & Step-Up Helpers
// ─────────────────────────────────────────────────────────────────────────────

/** Re-exported for the routes; the decision itself lives in lib/mfa-gate.ts. */
export const hasSecondFactor = tokenHasSecondFactor;

/**
 * The gate every route that mints, mutates or destroys evidence passes through.
 *
 * Roadmap 0.13 (Sonny, 16.09.2026, "Variante 2"): the second factor is
 * Firebase's own TOTP multi-factor, and the proof is the ID token — see
 * lib/mfa-gate.ts for the decision and for what this replaced.
 */
export async function assertMfaSatisfied(
  req: Request,
  decodedToken: any,
  opts?: {
    /**
     * A route that requires the factor to be *enrolled*, not merely honoured
     * when present, passes its pure decision here (`byokRequiresEnrolment`
     * for the own-key routes; the S/4 routes ask theirs inside
     * `assertS4TenantAccess`). Skipped under the Firebase emulator, which
     * cannot enrol TOTP - the same shape as `assertAdminStepUp`; the decision
     * is tested without it. Everything else keeps the conditional gate.
     */
    requireEnrolment?: (mfaEnabled: boolean) => { status: number; message: string } | null;
    /**
     * `users/{uid}` as the caller has already read it in this request (see
     * `assertAccountActive`). It must be this account's profile; absent, the
     * gate reads it itself.
     */
    profile?: DocumentSnapshot;
  },
) {
  void req;
  const uid = decodedToken.uid;

  const userDoc = opts?.profile ?? await (await getAdminDb()).db.collection('users').doc(uid).get();
  if (!userDoc.exists) {
    // No profile means no enrolment on record. For the conditional gate that
    // is "nothing to require" and the caller decides what a missing profile
    // means; for a route that requires enrolment it is a refusal - returning
    // here let a verified Auth account without a Firestore document past the
    // own-key requirement.
    if (opts?.requireEnrolment && process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATOR !== 'true') {
      throw new QuotaError('This account has no profile on record, so multi-factor authentication cannot be verified. Sign in again; if this persists, contact support.', 403);
    }
    return;
  }

  const mfaEnabled = userDoc.data()?.mfaEnabled === true;
  if (opts?.requireEnrolment && process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATOR !== 'true') {
    const enrolment = opts.requireEnrolment(mfaEnabled);
    if (enrolment) throw new QuotaError(enrolment.message, enrolment.status);
  }

  const refusal = mfaSatisfied(mfaEnabled, decodedToken);
  if (refusal) throw new QuotaError(refusal.message, refusal.status);
}

/**
 * Step-up for the sensitive actions: the factor on the token, and the sign-in
 * that produced it within five minutes. Re-authenticating an enrolled account
 * runs the factor again, so both facts arrive on one token.
 */
export async function assertMfaStepUp(req: Request, decodedToken: any, opts?: { factorEnrolled?: boolean }) {
  void req;
  // A caller that has read the factor from Firebase Auth itself decides on
  // that, not on the profile flag, which mirrors it and can lag behind.
  if (opts?.factorEnrolled) {
    const refusal = mfaSteppedUp(true, decodedToken, Math.floor(Date.now() / 1000));
    if (refusal) throw new QuotaError(refusal.message, refusal.status);
    return;
  }
  const uid = decodedToken.uid;
  const { db } = await getAdminDb();

  const userDoc = await db.collection('users').doc(uid).get();
  if (!userDoc.exists) return;

  const refusal = mfaSteppedUp(userDoc.data()?.mfaEnabled === true, decodedToken, Math.floor(Date.now() / 1000));
  if (refusal) throw new QuotaError(refusal.message, refusal.status);
}

// ─────────────────────────────────────────────────────────────────────────────
// Admin Governance Helpers with Audit Event Logging
// ─────────────────────────────────────────────────────────────────────────────

/**
 * The address to record beside an administrative action.
 *
 * Split out of `logAuditEvent` so a caller that has to commit the journal entry
 * together with the change it describes can resolve the actor first and then
 * write both in one batch (`app/api/projects/[projectId]/commands/route.ts`).
 * Falls back rather than throwing: a missing profile must not stop the record.
 */
export async function auditActorEmail(db: any, actorUid: string): Promise<string> {
  try {
    const actorDoc = await db.collection('users').doc(actorUid).get();
    if (actorDoc.exists) return actorDoc.data()?.email || 'system-admin';
  } catch {}
  return 'system-admin';
}

/**
 * Whether a row for `action` records the actor's address (PRV-01): only the
 * administrative actions do; an account acting on its own key, projects or
 * readers is recorded by its uid alone. The set and the erasure rule live in
 * `lib/audit-pseudonymisation.ts` (pure, shared with the legacy backfill).
 * Re-exported for the tests.
 */
export { auditRowNamesActorEmail };

/** The `audit_events` row for one action, ready for `add()` or for a batch. */
async function auditEventRecord(db: any, actorUid: string, action: string, targetUid: string) {
  return {
    actorUid,
    ...(auditRowNamesActorEmail(action) ? { actorEmail: await auditActorEmail(db, actorUid) } : {}),
    action,
    targetUid,
    timestamp: new Date(),
  };
}

export async function logAuditEvent(db: any, actorUid: string, action: string, targetUid: string) {
  await db.collection('audit_events').add(await auditEventRecord(db, actorUid, action, targetUid));
}

/**
 * The record of one runner self-test (roadmap 8.9; owner decision 02.10.2026).
 *
 * The self-test changes no state, but it makes the app send code to the
 * isolated runners and asks them to probe their network — an administrator's
 * act on infrastructure, and until now the one admin route that left no row.
 * The row says who ran it and what it concluded (`held`, `not-held` or
 * `incomplete`, from `combineSelftest`); the probe details stay in the response
 * and the log. The target is the administrator's own uid, as for the owner's
 * commands: there is no account on the other end.
 */
export async function recordRunnerSelftest(adminUid: string, status: string): Promise<void> {
  const { db } = await getAdminDb();
  const outcome = /^[a-z-]{1,20}$/.test(status) ? status : 'unknown';
  await logAuditEvent(db, adminUid, `RUNNER_SELFTEST:${outcome}`, adminUid);
}

// The four governance actions below write their Firestore state and their
// `audit_events` row in one batch: written one
// after the other, a failed audit write left a suspension or an S/4 grant in
// force with no record of who made it, while the route reported an error. The
// Auth half of approve and revoke still follows the batch — it is not a
// Firestore write and cannot join it — so the record exists before it runs.

/**
 * Reinstates a suspended account.
 *
 * Signup no longer routes through here — accounts activate themselves via
 * `activateAccount`. What is left is the other direction: undoing a suspension.
 * It therefore does NOT reset `transformationsUsed`; a reinstated account keeps
 * the quota it already spent, which is not what a first approval used to do.
 */
/**
 * The entitlement fields a reinstatement writes. An enterprise account keeps its
 * tier: `adminRevokeUser` never touches the tier, so writing `pilot` here turned
 * a suspension and its undo into a silent downgrade to the metered community
 * quota. Every other account is reinstated as a
 * pilot, as before.
 */
export function reinstatedEntitlements(profile: { tier?: unknown } | undefined): {
  status: 'approved';
  transformationsLimit: number;
  tier?: 'pilot';
} {
  return profile?.tier === 'enterprise'
    ? { status: 'approved', transformationsLimit: COMMUNITY_QUOTA }
    : { status: 'approved', tier: 'pilot', transformationsLimit: COMMUNITY_QUOTA };
}

export async function adminApproveUser(adminUid: string, targetUid: string) {
  await ensureInitialized();
  const { db, FieldValue } = await getAdminDb();
  const current = await db.collection('users').doc(targetUid).get();
  const batch = db.batch();
  batch.set(db.collection('users').doc(targetUid), {
    ...reinstatedEntitlements(current.exists ? current.data() : undefined),
    activatedAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  batch.set(db.collection('registration_requests').doc(targetUid), {
    status: 'approved',
  }, { merge: true });
  batch.set(db.collection('audit_events').doc(), await auditEventRecord(db, adminUid, 'APPROVE_USER', targetUid));
  await batch.commit();

  // The other half of `adminRevokeUser`, which disables the sign-in. Without
  // this line a revoked account could be approved again in the console, read
  // `status: 'approved'` everywhere, and still fail to sign in — a lockout with
  // no symptom an admin could see, because every screen would say the account is
  // fine. Re-enabling is idempotent for an account that was never disabled.
  const auth = await getAdminAuth();
  await auth.updateUser(targetUid, { disabled: false });
}

/**
 * Suspends an account.
 *
 * This used to push the account back to `pending`, which was indistinguishable
 * from a brand-new signup. With self-service activation that ambiguity would let
 * a revoked user reinstate themselves by re-running registration, so a revoked
 * account is now explicitly `suspended` — a state `assertAccountActive` already
 * refuses outright, and `activateAccount` will not touch.
 */
export async function adminRevokeUser(adminUid: string, targetUid: string) {
  await ensureInitialized();
  const { db, FieldValue } = await getAdminDb();
  const batch = db.batch();
  batch.set(db.collection('users').doc(targetUid), {
    status: 'suspended',
    transformationsLimit: 0,
    // A suspension withdraws administrator rights as well. `isAdmin()` in
    // firestore.rules honours this mirror at once, while the `admin` claim in
    // an ID token minted before the suspension lives up to an hour; without
    // it a suspended administrator kept every admin branch of the rules for
    // that hour — other profiles, uploads, tickets, and an unrestricted update
    // of their own profile back to `approved`. The server
    // drops the claim on the same mirror (`withoutWithdrawnAdminClaim`).
    // Reinstating an administrator is an explicit grant (`setAdminClaim`).
    isAdmin: false,
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  batch.set(db.collection('registration_requests').doc(targetUid), {
    status: 'suspended',
  }, { merge: true });
  batch.set(db.collection('audit_events').doc(), await auditEventRecord(db, adminUid, 'REVOKE_USER', targetUid));
  await batch.commit();

  // Suspending an account has to end its sessions, not only mark it.
  //
  // `status: 'suspended'` is read by `assertAccountActive`, which every mutating
  // API route passes through — so the server half closed immediately. The client
  // half did not: the browser keeps a refresh token, renews its ID token for as
  // long as it likes, and `firestore.rules` asks only `userId == request.auth.uid`
  // for the account's own projects. A revoked account therefore kept direct read
  // and write access to its own data through the client SDK, indefinitely.
  //
  // `setAdminClaim` has revoked tokens on withdrawal since it was written
  // (`auth.revokeRefreshTokens` above); this is the same act for the account
  // itself. Disabling the sign-in as well means a new sign-in cannot mint a fresh
  // token either — without it, revocation only costs the holder one login.
  //
  // What these two lines do **not** do: end a session at once. An ID token
  // already in the browser stays valid until it expires, up to an hour. That
  // hour is closed by the rules, not here: `accountActive()` in firestore.rules
  // (roadmap 3.0.12) reads the `status` written above and refuses owner and
  // invited-reader access to projects, runs and the profile for a suspended,
  // deleted or disabled account with the same still-valid token — tested by
  // tests/firestore-rules-suspended.spec.ts, live since the rules deploy
  // recorded in `docs/registers/rules-deployment.json`. An earlier version of
  // this comment said no rule consults `status`; that stopped being true with
  // 3.0.12.
  const auth = await getAdminAuth();
  // The `admin` claim goes with the mirror: an approval later reinstates the account, never its administrator
  // rights — those are an explicit grant (`setAdminClaim`).
  const claims = { ...((await auth.getUser(targetUid)).customClaims ?? {}) } as Record<string, unknown>;
  if ('admin' in claims) {
    delete claims.admin;
    await auth.setCustomUserClaims(targetUid, claims);
  }
  await auth.revokeRefreshTokens(targetUid);
  await auth.updateUser(targetUid, { disabled: true });
}

/**
 * A decision made in the admin console answers the open request as well, so the
 * approve and reject links mailed for it stop working: their nonce is removed
 * first, before the decision is written. Otherwise a reject link used after a
 * manual grant took the access away again, and an approve link used after a
 * manual revocation — which puts the request back to `pending` — granted it
 * again.
 */
async function retireTenantApprovalLinks(db: Firestore, targetUid: string): Promise<void> {
  await db.collection(TENANT_APPROVAL_NONCES).doc(targetUid).delete();
}

export async function adminGrantS4(adminUid: string, targetUid: string) {
  await ensureInitialized();
  const { db } = await getAdminDb();
  await retireTenantApprovalLinks(db, targetUid);
  const regRef = db.collection('tenant_access_requests').doc(targetUid);
  const regSnap = await regRef.get();
  const batch = db.batch();
  batch.set(db.collection('users').doc(targetUid), {
    s4TenantAccessAllowed: true,
    s4TenantAccessRequested: false
  }, { merge: true });
  if (regSnap.exists) {
    batch.set(regRef, { status: 'approved' }, { merge: true });
  }
  batch.set(db.collection('audit_events').doc(), await auditEventRecord(db, adminUid, 'GRANT_S4', targetUid));
  await batch.commit();
}

export async function adminRevokeS4(adminUid: string, targetUid: string) {
  await ensureInitialized();
  const { db } = await getAdminDb();
  await retireTenantApprovalLinks(db, targetUid);
  const regRef = db.collection('tenant_access_requests').doc(targetUid);
  const regSnap = await regRef.get();
  const batch = db.batch();
  batch.set(db.collection('users').doc(targetUid), {
    s4TenantAccessAllowed: false,
    s4TenantAccessRequested: false
  }, { merge: true });
  if (regSnap.exists) {
    batch.set(regRef, { status: 'pending' }, { merge: true });
  }
  batch.set(db.collection('audit_events').doc(), await auditEventRecord(db, adminUid, 'REVOKE_S4', targetUid));
  await batch.commit();
}

/**
 * An account's objection to the weekly usage report (Art. 21 GDPR; privacy
 * policy section 9). The account objects by e-mail; the operator records it
 * here, and from the next report on `buildUsageReport` (lib/usage-report.ts)
 * leaves the account out of every figure — its account, runs, projects and
 * mails. Clearing it counts the account again.
 *
 * Server-written only: `usageReportObjectionAt` is in neither client
 * allowlist of firestore.rules (`userClientCreateKeys`, `userClientUpdateKeys`),
 * so no browser can set or remove it. It goes with the profile when the
 * account is erased. False when there is no such account: the marker never
 * creates a profile.
 */
export async function adminSetUsageReportObjection(adminUid: string, targetUid: string, on: boolean): Promise<boolean> {
  await ensureInitialized();
  const { db, FieldValue } = await getAdminDb();
  const userRef = db.collection('users').doc(targetUid);
  if (!(await userRef.get()).exists) return false;
  const batch = db.batch();
  batch.update(userRef, {
    usageReportObjectionAt: on ? FieldValue.serverTimestamp() : FieldValue.delete(),
  });
  batch.set(db.collection('audit_events').doc(), await auditEventRecord(db, adminUid, on ? 'USAGE_REPORT_OBJECTION_ON' : 'USAGE_REPORT_OBJECTION_OFF', targetUid));
  await batch.commit();
  return true;
}

export async function adminDeleteUser(adminUid: string, targetUid: string) {
  await ensureInitialized();
  const { db } = await getAdminDb();
  // GDPR Art. 17: run the SAME full erasure cascade as self-service deletion.
  // Previously this only removed registration_requests + users, which orphaned
  // projects, immutable runs, BYOK/S4 secrets, MFA data and the Firebase Auth account.
  // The address is read before the cascade removes the profile, so the row
  // written after it names the erased account by the same keyed hash the
  // cascade put into its other rows — not by the uid it just pseudonymised
  // everywhere else (legal review of 05.11.2026). Without the pepper the row
  // names no account at all.
  let address: string | null = null;
  try {
    const stored = ((await db.collection('users').doc(targetUid).get()).data() || {}).email;
    address = typeof stored === 'string' && stored.trim() ? stored : null;
  } catch {
    /* named by the hash of the uid */
  }
  await deleteUserDataAndAccount(targetUid);
  let subject = 'erased-account';
  try {
    subject = erasedAccountPseudonym(targetUid, [address]);
  } catch (e) {
    if (!(e instanceof PseudonymPepperMissingError)) throw e;
  }
  await logAuditEvent(db, adminUid, 'DELETE_USER_CASCADE', subject);
}

/**
 * Saves the account's own model key securely — one own key per account, of one
 * provider (roadmap 3.0.15: Gemini or Anthropic):
 * 1. Seals the key with AES-256-GCM under `BYOK_ENCRYPTION_KEY`, recording the
 *    key version in the record (`lib/byok-key.ts`, roadmap 3.0.13 g) and the
 *    provider in the GCM additional data. Without a usable key this throws
 *    `ByokKeyUnavailableError` before anything is written — there is no
 *    fallback to the S/4 key.
 * 2. Saves it in the server-only user_secrets collection, at
 *    `providers/{provider}`, with the provider on the record; the other
 *    provider's record goes in the same transaction, so an account never holds
 *    two own keys and the proxy never has to choose between them.
 * 3. Updates the user profile with BYOK metadata (configured status, provider,
 *    last 4 chars, timestamp) and deletes the legacy cleartext key.
 */
export async function saveOwnModelKey(
  uid: string,
  apiKey: string,
  provider: ModelKeyProvider,
  /**
   * 3.0.21 — the acceptance of the Additional Agreement on Own Model Keys that
   * an Anthropic key is stored with (`lib/byok-addendum.ts`). The route refuses
   * an Anthropic save without one; it is recorded in the same transaction as
   * the key, so a key never stands without its acceptance on record.
   */
  opts: {
    addendum?: ByokAddendumAcceptance | null;
    /**
     * 3.0.21 — the caller tested the key with the provider and it passed
     * (`lib/own-key-test.ts`). An own key counts as configured only after a
     * successful test, so nothing is stored without one.
     */
    tested?: boolean;
  } = {},
): Promise<any> {
  // Refused before anything is opened or written (3.0.21).
  if (opts.tested !== true) throw new Error('An own model key is stored only after a successful key test.');
  const addendum = provider === 'anthropic' ? opts.addendum ?? null : null;
  if (provider === 'anthropic' && !addendum) throw new Error('An Anthropic key is stored only with the Additional Agreement accepted.');
  await ensureInitialized();
  const { db, FieldValue } = await getAdminDb();
  const sealed = sealByokSecret(apiKey, { uid, provider });
  const last4 = apiKey.length > 4 ? apiKey.slice(-4) : apiKey;

  // The secret and the profile's metadata in one transaction that reads the
  // profile. Two separate writes could leave a key
  // `loadOwnModelKey` serves while the save reported failure; and a merge-set
  // recreated the profile of an account erased while the save was in flight.
  // Now both commit or neither does, a missing profile refuses the save, and
  // the erasure deletes this secret again in the batch that deletes the
  // profile, so a save that committed in between goes with it.
  const profileRef: DocumentReference = db.collection('users').doc(uid);
  const secrets = db.collection('user_secrets').doc(uid).collection('providers');
  const secretRef: DocumentReference = secrets.doc(provider);
  let agreementReplaced = false;
  await db.runTransaction(async (tx: Transaction) => {
    const profile = await tx.get(profileRef);
    if (!profile.exists) throw new QuotaError(PROFILE_GONE, 404);
    // The factor is checked again here, on the profile this transaction holds: the route's gate ran before the
    // provider test, and POST /api/mfa/disable may have reserved or finished a removal since (lib/mfa-gate.ts,
    // MFA_REMOVAL_MARKER). Firebase Auth is read inside the transaction, after the profile.
    const factorEnrolled = process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATOR === 'true'
      ? 'unchecked'
      : ((await (await getAdminAuth()).getUser(uid)).multiFactor?.enrolledFactors ?? []).length > 0;
    const mfaRefusal = ownKeySaveRefusal(profile.data(), factorEnrolled, Date.now());
    if (mfaRefusal) throw new QuotaError(mfaRefusal.message, mfaRefusal.status);
    const before = ownKeyProviderOf(profile.data() as { byokConfigured?: unknown; byokProvider?: unknown });
    agreementReplaced = before === 'anthropic' && provider !== 'anthropic';
    // A new record, whole: a new key starts with automatic steps off (3.0.21,
    // owner decision B6 — recorded per key) and unblocked.
    tx.set(secretRef, {
      encryptedApiKey: sealed.encryptedApiKey,
      keyVersion: sealed.keyVersion,
      provider,
      last4,
      rotatedAt: FieldValue.serverTimestamp(),
      testedAt: FieldValue.serverTimestamp(),
      ...(addendum ? { addendum: { version: addendum.version, language: addendum.language, acceptedAt: FieldValue.serverTimestamp() } } : {}),
    });
    // One own key per account: the other provider's record goes with this save.
    for (const other of MODEL_KEY_PROVIDERS) if (other !== provider) tx.delete(secrets.doc(other));
    // The proof log (clause 12): an Anthropic key replaced by a Gemini key ends
    // the agreement; every Anthropic save accepts the version then in force.
    if (agreementReplaced) byokAgreementEventWrite(tx, db, FieldValue, uid, { kind: 'ended', ending: 'replaced' });
    if (addendum) byokAgreementEventWrite(tx, db, FieldValue, uid, { kind: 'accepted', version: addendum.version, language: addendum.language });
    // Mirror metadata to the user profile and remove legacy key
    tx.update(profileRef, {
      byokConfigured: true,
      byokProvider: provider,
      byokLast4: last4,
      byokRotatedAt: FieldValue.serverTimestamp(),
      byokTestedAt: FieldValue.serverTimestamp(),
      byokAutoSteps: FieldValue.delete(),
      byokBlocked: FieldValue.delete(),
      byokAddendum: addendum
        ? { version: addendum.version, language: addendum.language, acceptedAt: FieldValue.serverTimestamp() }
        : FieldValue.delete(),
      geminiApiKey: FieldValue.delete(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  });

  return {
    byokConfigured: true,
    byokProvider: provider,
    byokLast4: last4,
    /** Whether this save ended an agreement on an Anthropic key (replaced by a Gemini key). */
    agreementReplaced,
  };
}

/** The account's own key, opened, and the provider it belongs to. */
export interface OwnModelKey {
  provider: ModelKeyProvider;
  apiKey: string;
  /**
   * 3.0.21 — whether the steps the product starts by itself when a project is
   * opened may run on this key (owner decision B6: a switch per key, off by
   * default). Recorded on the key's own record, so a new key starts off.
   */
  autoSteps: boolean;
  /**
   * 23.12.2026 — the version of the Additional Agreement this key was stored
   * with (`addendum.version` on its record), or null when the record names
   * none. Read by the proxy before a Claude call (`addendumOutdatedRefusal`).
   */
  addendumVersion?: string | null;
}

/**
 * Loads and decrypts the account's own model key.
 *
 * Returns null only when the account has no own key: the profile names none
 * and no record is stored. Everything else that is not a usable key throws, so
 * no caller can read it as "no key" and serve the call with the platform key
 * (roadmap 3.0.15, data sovereignty):
 *
 *   - a stored key that cannot be opened — no version or one outside the key
 *     ring, its version's key missing here, it does not decrypt, or its record
 *     names another provider — throws `ByokKeyUnreadableError` (3.0.13 g),
 *     logged below with its reason. It used to return null there too, and null
 *     reads as "no key": `/api/gemini` then served the call with the community
 *     key, unmetered, because the profile still said BYOK;
 *   - a profile that says an own key is configured (or names a provider) while
 *     its record is gone, or names a provider this code does not know, throws
 *     `OwnModelKeyMissingError`.
 *
 * Read bridge: a profile without `byokProvider` and a record without
 * `provider` are keys from before 3.0.15 and read as Gemini. Nothing is
 * migrated.
 *
 * `profile` is the `users/{uid}` data when the caller has read it already
 * (`/api/gemini` has); otherwise it is read here.
 */
export async function loadOwnModelKey(
  uid: string,
  opts: { profile?: { byokConfigured?: unknown; byokProvider?: unknown } | null } = {},
): Promise<OwnModelKey | null> {
  await ensureInitialized();
  const { db } = await getAdminDb();
  const profile =
    opts.profile !== undefined ? opts.profile : ((await db.collection('users').doc(uid).get()).data() ?? null);
  const named = ownKeyProviderOf(profile);
  if (named === 'unknown') throw new OwnModelKeyMissingError();
  const provider: ModelKeyProvider = named ?? 'gemini';
  const snap = await db.collection('user_secrets').doc(uid).collection('providers').doc(provider).get();
  const data = snap.exists ? snap.data() : null;
  if (!data || !data.encryptedApiKey) {
    // The profile says there is an own key and there is none: stop, never the platform key.
    if (named !== null) throw new OwnModelKeyMissingError();
    return null;
  }

  try {
    if (storedKeyProviderOf(data, provider) === null) {
      throw new ByokKeyUnreadableError(typeof data.keyVersion === 'number' ? data.keyVersion : null, 'wrong-provider');
    }
    const apiKey = openByokSecret(data as { encryptedApiKey: string; keyVersion?: unknown }, { uid, provider });
    // Blocked by the operator after an ending in text form (clause 11):
    // refused like a missing key, never served with the platform key.
    if (data.blockedAt) throw new OwnModelKeyBlockedError();
    // Automatic steps only on a key that passed its test (3.0.21).
    const addendumVersion = typeof data.addendum?.version === 'string' ? data.addendum.version : null;
    return { provider, apiKey, autoSteps: data.autoSteps === true && !!data.testedAt, addendumVersion };
  } catch (err) {
    if (err instanceof OwnModelKeyBlockedError) throw err;
    // A code, never the error object (3.0.13 e).
    logger.error('byok key decrypt failed', {
      error: providerErrorShape(err),
      keyVersion: err instanceof ByokKeyUnreadableError ? err.keyVersion : null,
      reason: err instanceof ByokKeyUnreadableError ? err.reason : null,
    });
    throw err;
  }
}

/**
 * Deletes the account's own model key: the encrypted secret of every provider
 * (roadmap 3.0.15) and the profile fields that say one is configured.
 *
 * Both writes used to end in `.catch(() => {})`. A delete the database refused
 * left the key in place while the route answered `ok`, and when only the first
 * write failed the profile stopped claiming a key that was still stored. The
 * errors propagate now — the route reports success only when the delete went
 * through.
 *
 * One transaction that reads the profile, the way `saveOwnModelKey` writes.
 * It was two writes — the secret deleted, then the profile
 * merge-set — and the merge-set onto a profile erased in between created it
 * again, holding nothing but these fields; a save committing between the two
 * writes was also left with a profile that denied the key it had just stored.
 * Now the secret and the profile change together or not at all, and a missing
 * profile is updated never: the secret still goes, the profile stays gone.
 */
export async function deleteOwnModelKey(
  uid: string,
  /**
   * 3.0.21 — how an Additional Agreement on an Anthropic key ends with this
   * delete: in Settings (the default) or by the operator after a declaration
   * in text form (clause 11). Recorded in the proof log when the deleted key
   * was Anthropic's. Returns whether an agreement ended.
   */
  opts: { ending?: Extract<ByokAgreementEnding, 'settings' | 'text-form'> } = {},
): Promise<{ agreementEnded: boolean }> {
  await ensureInitialized();
  const { db, FieldValue } = await getAdminDb();
  const profileRef: DocumentReference = db.collection('users').doc(uid);
  const secrets = db.collection('user_secrets').doc(uid).collection('providers');
  return db.runTransaction(async (tx: Transaction) => {
    const profile = await tx.get(profileRef);
    const anthropicRecord = await tx.get(secrets.doc('anthropic') as DocumentReference);
    const agreementEnded = anthropicRecord.exists;
    for (const provider of MODEL_KEY_PROVIDERS) tx.delete(secrets.doc(provider));
    if (agreementEnded) byokAgreementEventWrite(tx, db, FieldValue, uid, { kind: 'ended', ending: opts.ending ?? 'settings' });
    if (!profile.exists) return { agreementEnded };
    tx.update(profileRef, {
      byokConfigured: FieldValue.delete(),
      byokProvider: FieldValue.delete(),
      byokLast4: FieldValue.delete(),
      byokRotatedAt: FieldValue.delete(),
      byokTestedAt: FieldValue.delete(),
      byokAutoSteps: FieldValue.delete(),
      byokBlocked: FieldValue.delete(),
      byokAddendum: FieldValue.delete(),
      geminiApiKey: FieldValue.delete(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { agreementEnded };
  });
}

/**
 * The collection of the proof log of the Additional Agreement on Own Model
 * Keys (its clause 12): append-only, Admin SDK only — no rule names it, so
 * every client read and write is refused by Firestore's default — and purged
 * with the account (`userId`), like `consent_events`.
 */
export const BYOK_AGREEMENT_EVENTS = 'byok_agreement_events';

/** One proof-log row, written inside the caller's transaction. */
function byokAgreementEventWrite(
  tx: Transaction,
  db: Firestore,
  FieldValue: { serverTimestamp: () => unknown },
  uid: string,
  event: ByokAgreementEvent,
): void {
  tx.create(db.collection(BYOK_AGREEMENT_EVENTS).doc(), {
    uid,
    userId: uid,
    provider: 'anthropic',
    kind: event.kind,
    ...(event.kind === 'accepted'
      ? {
          version: event.version,
          // The language version of the wording accepted — not the interface locale.
          language: event.language,
          // Derived here from what is recorded, never taken from a request (lib/consent.ts).
          contentSha256: byokAddendumSha256(event.version, event.language),
        }
      : {}),
    ...(event.kind === 'ended' ? { ending: event.ending } : {}),
    createdAt: FieldValue.serverTimestamp(),
    // The proof log (T05/T06): the record's own deletion date, set with the
    // keyed hash when the contract ends (`lib/proof-log.ts`).
    retention: PROOF_LOG_RETENTION,
    expiresAt: null,
  });
}

/**
 * 3.0.21 — switches the automatic steps on or off for the account's stored own
 * key (owner decision B6). Written on the key's record and mirrored on the
 * profile (`byokAutoSteps`) for Settings; both through the Admin SDK only — the
 * profile field is not in the client allowlist of `firestore.rules`, so no
 * rules change. Throws `QuotaError(…, 409)` when no own key is stored.
 */
export async function setOwnKeyAutoSteps(uid: string, on: boolean): Promise<{ provider: ModelKeyProvider; autoSteps: boolean }> {
  await ensureInitialized();
  const { db, FieldValue } = await getAdminDb();
  const profileRef: DocumentReference = db.collection('users').doc(uid);
  const secrets = db.collection('user_secrets').doc(uid).collection('providers');
  // The audit row commits with the switch, so a changed switch never stands without it.
  const audit = await auditEventRecord(db, uid, on ? 'BYOK_AUTO_STEPS_ON' : 'BYOK_AUTO_STEPS_OFF', uid);
  return db.runTransaction(async (tx: Transaction) => {
    const profile = await tx.get(profileRef);
    if (!profile.exists) throw new QuotaError(PROFILE_GONE, 404);
    const named = ownKeyProviderOf(profile.data() as { byokConfigured?: unknown; byokProvider?: unknown });
    if (named === null || named === 'unknown') throw new QuotaError(NO_OWN_KEY_STORED, 409);
    const record = await tx.get(secrets.doc(named) as DocumentReference);
    if (!record.exists) throw new QuotaError(NO_OWN_KEY_STORED, 409);
    // Only a key that passed its test counts (3.0.21) — switching on is refused
    // for any other; switching off is always allowed.
    if (on && !ownKeyCounts(profile.data() as { byokConfigured?: boolean; byokTestedAt?: unknown })) {
      throw new QuotaError('Test your key first: automatic steps can be switched on only for a key that passed its test.', 409);
    }
    tx.update(record.ref, { autoSteps: on, autoStepsAt: FieldValue.serverTimestamp() });
    tx.update(profileRef, { byokAutoSteps: on, updatedAt: FieldValue.serverTimestamp() });
    tx.set(db.collection('audit_events').doc(), audit);
    return { provider: named, autoSteps: on };
  });
}

const NO_OWN_KEY_STORED = 'No own model key is stored for this account.';

/**
 * 3.0.21 — the result of testing the **stored** key again: a pass stamps
 * `byokTestedAt` (a key saved before the rule counts from its first passed
 * test); a refusal takes it away and switches the automatic steps off, so a
 * key that no longer works lifts nothing. Best effort for an erased profile:
 * nothing is recreated. `testedKey` is the key the test sent: a key saved in
 * the meantime is not touched by the result of testing the one before it.
 */
export async function recordOwnKeyTest(uid: string, provider: ModelKeyProvider, passed: boolean, testedKey: string): Promise<void> {
  await ensureInitialized();
  const { db, FieldValue } = await getAdminDb();
  const profileRef: DocumentReference = db.collection('users').doc(uid);
  const recordRef: DocumentReference = db.collection('user_secrets').doc(uid).collection('providers').doc(provider);
  await db.runTransaction(async (tx: Transaction) => {
    const profile = await tx.get(profileRef);
    const record = await tx.get(recordRef);
    if (!profile.exists || !record.exists) return;
    if (!recordHoldsKey(record.data(), testedKey, { uid, provider })) return;
    if (passed) {
      tx.update(recordRef, { testedAt: FieldValue.serverTimestamp() });
      tx.update(profileRef, { byokTestedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    } else {
      tx.update(recordRef, { testedAt: FieldValue.delete(), autoSteps: false });
      tx.update(profileRef, { byokTestedAt: FieldValue.delete(), byokAutoSteps: false, updatedAt: FieldValue.serverTimestamp() });
    }
  });
}

/**
 * 3.0.21 — the operator blocks an account's own key after the account ended
 * the Additional Agreement in text form (clause 11): from now on no call goes
 * out on it (`loadOwnModelKey` throws `OwnModelKeyBlockedError`), until the
 * key is deleted. Recorded in the proof log and the audit log.
 */
export async function adminBlockOwnModelKey(adminUid: string, uid: string): Promise<{ blocked: boolean }> {
  await ensureInitialized();
  const { db, FieldValue } = await getAdminDb();
  const profileRef: DocumentReference = db.collection('users').doc(uid);
  const secrets = db.collection('user_secrets').doc(uid).collection('providers');
  const blocked = await db.runTransaction(async (tx: Transaction) => {
    const profile = await tx.get(profileRef);
    const records = await Promise.all(MODEL_KEY_PROVIDERS.map((p) => tx.get(secrets.doc(p) as DocumentReference)));
    const stored = records.filter((r) => r.exists);
    if (stored.length === 0) return false;
    for (const r of stored) tx.update(r.ref, { blockedAt: FieldValue.serverTimestamp() });
    if (stored.some((r) => r.id === 'anthropic')) byokAgreementEventWrite(tx, db, FieldValue, uid, { kind: 'blocked' });
    if (profile.exists) tx.update(profileRef, { byokBlocked: true, updatedAt: FieldValue.serverTimestamp() });
    return true;
  });
  await logAuditEvent(db, adminUid, 'BYOK_BLOCK', uid);
  return { blocked };
}

/** 3.0.21 — the operator deletes the key after an ending in text form (clause 11). */
export async function adminEndByokAgreement(adminUid: string, uid: string): Promise<{ agreementEnded: boolean }> {
  const out = await deleteOwnModelKey(uid, { ending: 'text-form' });
  const { db } = await getAdminDb();
  await logAuditEvent(db, adminUid, 'BYOK_DELETE_TEXT_FORM', uid);
  return out;
}


