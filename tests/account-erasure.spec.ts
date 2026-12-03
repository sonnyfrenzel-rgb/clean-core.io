import { test, expect, type APIRequestContext } from '@playwright/test';
import { initializeApp, getApps } from 'firebase/app';
import { getAuth, connectAuthEmulator, createUserWithEmailAndPassword } from 'firebase/auth';
import { initializeApp as initAdmin, getApps as adminApps } from 'firebase-admin/app';
import { getFirestore as adminFirestore } from 'firebase-admin/firestore';
import type { Firestore } from 'firebase-admin/firestore';
import type { Auth } from 'firebase-admin/auth';
import firebaseConfig from '../firebase-config.json';
import { FIRESTORE_DB_ID, TERMS_VERSION } from '../lib/constants';
import { adminSetDoc } from './helpers/admin-seed';
import { deleteUserDataAndAccount, withoutWithdrawnAdminClaim } from '../lib/firebase-admin';
import { suppressionId } from '../lib/unsubscribe-token';
import { accountHashOf } from '../lib/pseudonym';
import { ADMIN_SIGNUP_MAIL_KIND, buildAdminSignupSubject, legacyAdminSignupSubject } from '../lib/admin-signup-email';
import fs from 'fs';
import path from 'path';

/**
 * Account erasure is complete or it has not happened (QA review of
 * 1c5a5c920b77 and 19054f8f195f).
 *
 * Two halves, because neither alone proves it:
 *
 *  - The **partial** case runs the cascade in this process against a database
 *    whose `s4_credentials` deletes reject. Nothing can make the emulator
 *    refuse a delete on request, and the claim is precisely about what happens
 *    when one does. The Auth client is a stand-in that records its calls —
 *    which is the sharper assertion anyway: the finding is that the account was
 *    deleted *before* the data was gone, and "deleteUser was never called" says
 *    that directly. It also keeps the Admin Auth module out of the spec, which
 *    Playwright's CommonJS transform cannot load (ESM-only `jose` via
 *    `jwks-rsa`); the cascade only resolves that client at its last step, so
 *    an erasure that stops early never reaches it.
 *
 *  - The **whole** case goes through POST /api/account/delete against the real
 *    emulator: the real Auth account, the real cascade, nothing stood in for.
 *    That is where the survey answers and the sign-in are actually observed to
 *    be gone.
 */
const PASSWORD = 'Erasure-Spec-Pass-123!';
const AUTH_EMULATOR_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
const CAMPAIGN = 'erasure-spec';

function adminDb(): Firestore {
  const app = adminApps()[0] ?? initAdmin({ projectId: firebaseConfig.projectId });
  return adminFirestore(app, FIRESTORE_DB_ID);
}

/** The real database, except that deleting any document of `collectionName` is refused. */
function withRefusedDelete(db: Firestore, collectionName: string): Firestore {
  return new Proxy(db, {
    get(target, prop) {
      if (prop === 'collection') {
        return (name: string) => {
          if (name !== collectionName) return target.collection(name);
          return {
            doc: () => ({
              delete: () => Promise.reject(new Error(`simulated outage while deleting ${collectionName}`)),
            }),
          };
        };
      }
      const value = Reflect.get(target, prop, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  }) as Firestore;
}

/** An Auth client that deletes nothing and remembers whether it was asked to. */
function recordingAuth() {
  const deleted: string[] = [];
  return {
    deleted,
    client: { deleteUser: async (uid: string) => { deleted.push(uid); }, getUser: async () => ({ emailVerified: true }) } as unknown as Auth,
  };
}

async function seedOwnedData(uid: string, email: string) {
  const db = adminDb();
  // With the consent to community mail on the profile (owner decision
  // 30.09.2026): it lives in the profile and has to go with it — the tests
  // below assert the profile is gone once the erasure completes.
  await db.collection('users').doc(uid).set({
    email, status: 'approved', tier: 'pilot',
    communityMail: { optIn: true, consentedAt: new Date(), source: 'settings' },
  });
  await db.collection('s4_credentials').doc(uid).set({ url: 'https://s4.example.com', secretEnc: 'ciphertext' });
  await db.collection('mfa_secrets').doc(uid).set({ secret: 'ciphertext' });
  await db.collection('survey_responses').doc(`${CAMPAIGN}__${uid}`).set({
    campaign: CAMPAIGN,
    uid,
    email,
    answers: { q1: 'weekly' },
    comment: 'a comment that must not outlive the account',
  });
  // An opt-out from community mail, and somebody else's, which has to stay.
  await db.collection('email_suppressions').doc(suppressionId(email)).set({ email, list: 'community-updates', source: 'one-click' });
  await db.collection('email_suppressions').doc(suppressionId(otherAddress(uid))).set({
    email: otherAddress(uid), list: 'community-updates', source: 'one-click',
  });
}

/** Somebody who is not the account being erased. */
const otherAddress = (uid: string) => `${uid}-someone-else@cleancore-test.io`;

async function expectOptOutsSorted(email: string, uid: string) {
  const db = adminDb();
  // Since 3.0.21 (privacy policy sections 2 and 5, C7) the opt-out outlives the
  // account — as the keyed hash only: the entry with the address in clear goes,
  // a keyed one without address or uid stays.
  expect(
    (await db.collection('email_suppressions').doc(suppressionId(email)).get()).exists,
    'the opt-out with the address in clear outlived the account',
  ).toBe(false);
  const keyed = await db.collection('email_suppressions').doc(accountHashOf(email)).get();
  expect(keyed.exists, 'the opt-out did not outlive the account as its keyed hash').toBe(true);
  expect(keyed.data()?.email, 'the kept opt-out still names the address').toBeUndefined();
  expect(keyed.data()?.uid).toBeUndefined();
  expect(
    (await db.collection('email_suppressions').doc(suppressionId(otherAddress(uid))).get()).exists,
    'somebody else\'s opt-out went with the account',
  ).toBe(true);
}

async function cleanUp(uid: string, email?: string) {
  const db = adminDb();
  for (const address of [email, otherAddress(uid)]) {
    if (address) await db.collection('email_suppressions').doc(suppressionId(address)).delete().catch(() => {});
    if (address) await db.collection('email_suppressions').doc(accountHashOf(address)).delete().catch(() => {});
  }
  for (const col of ['users', 's4_credentials', 'mfa_secrets']) {
    await db.collection(col).doc(uid).delete().catch(() => {});
  }
  await db.collection('survey_responses').doc(`${CAMPAIGN}__${uid}`).delete().catch(() => {});
  await fetch(`http://${AUTH_EMULATOR_HOST}/emulator/v1/projects/${firebaseConfig.projectId}/accounts/${uid}`, {
    method: 'DELETE',
    headers: { Authorization: 'Bearer owner' },
  }).catch(() => {});
}

async function authAccountExists(uid: string): Promise<boolean> {
  const res = await fetch(
    `http://${AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/projects/${firebaseConfig.projectId}/accounts:lookup`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
      body: JSON.stringify({ localId: [uid] }),
    },
  );
  return ((await res.json()).users?.length ?? 0) > 0;
}

test('a refused step keeps the profile and the sign-in, and names what is still stored', async () => {
  const db = adminDb();
  const uid = `erasure-partial-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const email = `${uid}@cleancore-test.io`;
  try {
    await seedOwnedData(uid, email);
    const auth = recordingAuth();

    await expect(
      deleteUserDataAndAccount(uid, { db: withRefusedDelete(db, 's4_credentials'), auth: auth.client }),
    ).rejects.toThrow(/s4_credentials/);

    // What could be erased is erased ...
    expect((await db.collection('mfa_secrets').doc(uid).get()).exists).toBe(false);
    expect((await db.collection('survey_responses').where('uid', '==', uid).get()).size).toBe(0);
    // ... what could not is still there, and so are the two things a retry
    // needs. Deleting those first left the credentials behind under a uid
    // nobody could sign in as: /api/account/delete wants a recent sign-in.
    expect((await db.collection('s4_credentials').doc(uid).get()).exists).toBe(true);
    expect(
      (await db.collection('users').doc(uid).get()).exists,
      'the profile was deleted before the erasure was complete',
    ).toBe(true);
    expect(auth.deleted, 'the account was deleted before the erasure was complete').toEqual([]);

    // The retry, with the database back, finishes the job.
    const retry = recordingAuth();
    await expect(deleteUserDataAndAccount(uid, { db, auth: retry.client })).resolves.toBeUndefined();
    expect((await db.collection('s4_credentials').doc(uid).get()).exists).toBe(false);
    expect((await db.collection('users').doc(uid).get()).exists).toBe(false);
    expect(retry.deleted, 'the account was not deleted once everything else was gone').toEqual([uid]);
    await expectOptOutsSorted(email, uid);
  } finally {
    await cleanUp(uid, email);
  }
});

test('the erasure keeps the security log rows and names the account in them by the keyed hash only (legal review of 05.11.2026)', async () => {
  const db = adminDb();
  const uid = `erasure-audit-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const email = `${uid}@cleancore-test.io`;
  const rows = [db.collection('audit_events').doc(), db.collection('audit_events').doc(), db.collection('audit_events').doc(), db.collection('audit_events').doc()];
  try {
    await seedOwnedData(uid, email);
    await rows[0].set({ actorUid: uid, actorEmail: email, action: 'BYOK_SAVE', targetUid: uid, timestamp: new Date() });
    await rows[1].set({ actorUid: uid, action: 'BYOK_DELETE', targetUid: uid, timestamp: new Date() });
    await rows[2].set({ actorUid: `${uid}-admin`, actorEmail: 'admin@cleancore-test.io', action: 'APPROVE_USER', targetUid: uid, timestamp: new Date() });
    await rows[3].set({ actorUid: 'script:mfa-reset', actorEmail: 'operator@cleancore-test.io', action: 'mfa.reset', targetUid: uid, targetEmail: email, timestamp: new Date() });

    await deleteUserDataAndAccount(uid, { db, auth: recordingAuth().client });

    const hash = accountHashOf(email);
    const own = (await rows[0].get()).data()!;
    expect(own.actorUid, 'the row still names the erased uid').toBe(hash);
    expect(own.targetUid).toBe(hash);
    expect(own.action).toBe('BYOK_SAVE');
    expect(own.actorEmail, 'the erased account\'s address survived in the log').toBeUndefined();
    expect((await rows[1].get()).data()).toMatchObject({ actorUid: hash, targetUid: hash, action: 'BYOK_DELETE' });
    expect((await rows[1].get()).data()!.actorEmail, 'a row without an address gained one').toBeUndefined();
    // The administrator who acted on the account stays named; only the account is pseudonymised.
    expect((await rows[2].get()).data()).toMatchObject({ actorUid: `${uid}-admin`, actorEmail: 'admin@cleancore-test.io', targetUid: hash });
    const reset = (await rows[3].get()).data()!;
    expect(reset).toMatchObject({ actorEmail: 'operator@cleancore-test.io', targetUid: hash });
    expect(reset.targetEmail, 'the subject\'s address survived in the log').toBeUndefined();
  } finally {
    await Promise.all(rows.map((r) => r.delete().catch(() => {})));
    await cleanUp(uid, email);
  }
});

test('another owner\'s invitation to the address goes only when the account\'s address is confirmed', async () => {
  const db = adminDb();
  for (const confirmed of [false, true]) {
    const uid = `erasure-invite-${confirmed}-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
    const email = `${uid}@cleancore-test.io`;
    const invite = db.collection('projects').doc(`${uid}-other-owner`).collection('invitations').doc('inv1');
    try {
      await db.collection('users').doc(uid).set({ email, status: 'approved', tier: 'pilot' });
      await invite.set({ email, status: 'pending', invitedBy: 'someone-else' });
      const auth = { deleteUser: async () => {}, getUser: async () => ({ emailVerified: confirmed }) } as unknown as Auth;
      await deleteUserDataAndAccount(uid, { db, auth });
      expect((await invite.get()).exists, `confirmed: ${confirmed}`).toBe(!confirmed);
    } finally {
      await invite.delete().catch(() => {});
      await cleanUp(uid, email);
    }
  }
});

test('the whole erasure, through the route: the survey answers and the sign-in go too', async ({ request }: { request: APIRequestContext }) => {
  const app = getApps().find((a) => a.name === '[DEFAULT]') ?? initializeApp(firebaseConfig);
  const clientAuth = getAuth(app);
  try {
    connectAuthEmulator(clientAuth, `http://${AUTH_EMULATOR_HOST}`, { disableWarnings: true });
  } catch { /* already connected */ }

  const email = `erasure-whole-${Date.now()}-${Math.floor(Math.random() * 1e6)}@cleancore-test.io`;
  const cred = await createUserWithEmailAndPassword(clientAuth, email, PASSWORD);
  const uid = cred.user.uid;
  const db = adminDb();
  try {
    await seedOwnedData(uid, email);
    // The profile the account gate and the step-up read; the seed above is the
    // erasure's target, this is what lets the request through the door.
    await adminSetDoc('users', uid, {
      firstName: 'Erasure', lastName: 'Whole', email, tier: 'pilot', status: 'approved',
      activatedAt: new Date(), transformationsUsed: 0, transformationsLimit: 5,
      termsVersionAccepted: TERMS_VERSION, mfaEnabled: false, createdAt: new Date(),
    });

    const res = await request.post('/api/account/delete', {
      headers: { Authorization: `Bearer ${await cred.user.getIdToken(true)}` },
    });
    expect(res.status(), await res.text()).toBe(200);

    expect(
      (await db.collection('survey_responses').where('uid', '==', uid).get()).size,
      'the erased account still has survey responses',
    ).toBe(0);
    expect((await db.collection('s4_credentials').doc(uid).get()).exists).toBe(false);
    expect((await db.collection('mfa_secrets').doc(uid).get()).exists).toBe(false);
    expect((await db.collection('users').doc(uid).get()).exists).toBe(false);
    expect(await authAccountExists(uid), 'the Firebase Auth account outlived the erasure').toBe(false);
    await expectOptOutsSorted(email, uid);
  } finally {
    await cleanUp(uid, email);
  }
});

/**
 * The operator's notification about a signup names the account in its subject
 * and is addressed to the operator, so neither the uid query nor the address
 * query of the cascade used to match its delivery record (codex code-mail-02).
 * Both spellings are seeded: the record as the register route writes it now
 * (with the uid) and as it wrote it before (without), and one about somebody
 * else, which has to stay.
 */
test('a sign-in that could not be deleted keeps no administrator\'s right: the claim goes and its tokens are revoked', async () => {
  const db = adminDb();
  const uid = `erasure-admin-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const email = `${uid}@cleancore-test.io`;
  const calls: string[] = [];
  const auth = {
    deleteUser: async () => { calls.push('deleteUser'); throw Object.assign(new Error('simulated Auth outage'), { code: 'auth/internal-error' }); },
    setCustomUserClaims: async (u: string, claims: unknown) => { calls.push(`claims:${u}:${JSON.stringify(claims)}`); },
    revokeRefreshTokens: async (u: string) => { calls.push(`revoke:${u}`); },
    getUser: async () => ({ emailVerified: true }),
  } as unknown as Auth;
  try {
    await seedOwnedData(uid, email);
    await expect(deleteUserDataAndAccount(uid, { db, auth })).rejects.toThrow(/auth-user/);
    // Without it, the erasure marker withdrew the claim only until it ran out; after that the surviving sign-in's
    // fresh token passed as an administrator's.
    expect(calls).toEqual(['deleteUser', `claims:${uid}:null`, `revoke:${uid}`]);
    // And the marker does not run out: it was written without an expiry and keeps none while the sign-in survives.
    const marker = (await db.collection('erased_accounts').doc(uid).get()).data();
    expect(marker?.expiresAt, 'the marker runs out while the sign-in survives').toBeUndefined();
    expect(marker?.erasureStartedAt).toBeTruthy();
    // The admin check itself, on the stored marker: the surviving sign-in's token is no administrator's.
    const checked = await withoutWithdrawnAdminClaim({ uid, admin: true });
    expect((checked as { admin?: unknown }).admin, 'an erased administrator kept the claim').toBeUndefined();
  } finally {
    await db.collection('erased_accounts').doc(uid).delete().catch(() => {});
    await cleanUp(uid, email);
  }
});

test('a completed erasure gives the marker its expiry, so it runs out after the sign-in is gone', async () => {
  const db = adminDb();
  const uid = `erasure-expiry-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const email = `${uid}@cleancore-test.io`;
  try {
    await seedOwnedData(uid, email);
    await deleteUserDataAndAccount(uid, { db, auth: recordingAuth().client });
    const marker = (await db.collection('erased_accounts').doc(uid).get()).data();
    expect(marker?.erasureStartedAt).toBeTruthy();
    expect(marker?.expiresAt?.toDate().getTime()).toBeGreaterThan(Date.now());
  } finally {
    await db.collection('erased_accounts').doc(uid).delete().catch(() => {});
    await cleanUp(uid, email);
  }
});

test('when the claim cannot be removed either, the marker without an expiry still withdraws it, and the tokens are revoked', async () => {
  const db = adminDb();
  const uid = `erasure-admin2-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const email = `${uid}@cleancore-test.io`;
  const calls: string[] = [];
  const auth = {
    deleteUser: async () => { throw Object.assign(new Error('simulated Auth outage'), { code: 'auth/internal-error' }); },
    setCustomUserClaims: async () => { calls.push('claims'); throw new Error('simulated claims outage'); },
    revokeRefreshTokens: async () => { calls.push('revoke'); },
    getUser: async () => ({ emailVerified: true }),
  } as unknown as Auth;
  try {
    await seedOwnedData(uid, email);
    await expect(deleteUserDataAndAccount(uid, { db, auth })).rejects.toThrow(/auth-user/);
    expect(calls, 'a failed claim removal skipped the revocation').toEqual(['claims', 'revoke']);
    const marker = (await db.collection('erased_accounts').doc(uid).get()).data();
    expect(marker).toBeTruthy();
    expect(marker?.expiresAt).toBeUndefined();
    const checked = await withoutWithdrawnAdminClaim({ uid, admin: true });
    expect((checked as { admin?: unknown }).admin, 'an erased administrator kept the claim').toBeUndefined();
    // Even a long time later: nothing about the marker runs out.
    expect(marker?.erasureStartedAt).toBeTruthy();
  } finally {
    await db.collection('erased_accounts').doc(uid).delete().catch(() => {});
    await cleanUp(uid, email);
  }
});

test('the operator notification about the signup goes with the account, in both record shapes', async () => {
  const db = adminDb();
  const uid = `erasure-signup-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const email = `${uid}@cleancore-test.io`;
  const name = `Erasure Signup ${uid}`;
  const ids = { current: `${uid}-current`, legacy: `${uid}-legacy`, other: `${uid}-other` };
  const operator = 'info@clean-core.io';
  try {
    await seedOwnedData(uid, email);
    await db.collection('registration_requests').doc(uid).set({ email, name, status: 'approved' });
    await db.collection('email_events').doc(ids.current).set({
      messageId: ids.current, to: [operator], subject: buildAdminSignupSubject(uid), kind: ADMIN_SIGNUP_MAIL_KIND, uid, status: 'email.delivered',
    });
    await db.collection('email_events').doc(ids.legacy).set({
      messageId: ids.legacy, to: [operator], subject: legacyAdminSignupSubject(name), kind: ADMIN_SIGNUP_MAIL_KIND, uid: null, status: 'email.delivered',
    });
    await db.collection('email_events').doc(ids.other).set({
      messageId: ids.other, to: [operator], subject: legacyAdminSignupSubject(`Somebody Else ${uid}`), kind: ADMIN_SIGNUP_MAIL_KIND, uid: null, status: 'email.delivered',
    });

    const auth = recordingAuth();
    await expect(deleteUserDataAndAccount(uid, { db, auth: auth.client })).resolves.toBeUndefined();

    expect((await db.collection('email_events').doc(ids.current).get()).exists, 'the notification written with the uid survived').toBe(false);
    expect((await db.collection('email_events').doc(ids.legacy).get()).exists, 'the notification written before the uid survived').toBe(false);
    expect((await db.collection('email_events').doc(ids.other).get()).exists, 'somebody else\'s notification went too').toBe(true);
    expect((await db.collection('registration_requests').doc(uid).get()).exists).toBe(false);
  } finally {
    for (const id of Object.values(ids)) await db.collection('email_events').doc(id).delete().catch(() => {});
    await db.collection('registration_requests').doc(uid).delete().catch(() => {});
    await cleanUp(uid, email);
  }
});

/** The register route passes the uid with the operator notification, so new records match the uid query. */
test('the register route sends the operator notification with the account uid', () => {
  const src = fs.readFileSync(path.resolve(__dirname, '..', 'app', 'api', 'account', 'register', 'route.ts'), 'utf8');
  const call = src.slice(src.indexOf('label: ADMIN_SIGNUP_MAIL_KIND'));
  expect(call.slice(0, call.indexOf('});')), 'the operator notification is recorded without the uid').toMatch(/\n\s*uid,/);
});

/** A Firestore whose first delete of `s4_credentials/{uid}` is followed by a save of the vault — a concurrent
 * `saveS4Credentials` that commits after the erasure's early step deleted it. */
function withVaultSavedAfterDelete(db: Firestore, uid: string): Firestore {
  let saved = false;
  return new Proxy(db, {
    get(target, prop) {
      if (prop === 'collection') {
        return (name: string) => {
          const col = target.collection(name);
          if (name !== 's4_credentials') return col;
          return new Proxy(col, {
            get(c, p) {
              if (p !== 'doc') { const v = Reflect.get(c, p, c); return typeof v === 'function' ? v.bind(c) : v; }
              return (id: string) => {
                const ref = c.doc(id);
                if (id !== uid) return ref;
                return new Proxy(ref, {
                  get(r, q) {
                    if (q === 'delete') {
                      return async () => {
                        const out = await r.delete();
                        if (!saved) { saved = true; await r.set({ url: 'https://s4.example.com', secretEnc: 'saved-during-erasure' }); }
                        return out;
                      };
                    }
                    const v = Reflect.get(r, q, r);
                    return typeof v === 'function' ? v.bind(r) : v;
                  },
                });
              };
            },
          });
        };
      }
      const value = Reflect.get(target, prop, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  }) as Firestore;
}

test('S/4 credentials saved while the erasure runs go with the profile ', async () => {
  const db = adminDb();
  const uid = `erasure-vault-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const email = `${uid}@cleancore-test.io`;
  try {
    await seedOwnedData(uid, email);
    await deleteUserDataAndAccount(uid, { db: withVaultSavedAfterDelete(db, uid), auth: recordingAuth().client });
    expect((await db.collection('s4_credentials').doc(uid).get()).exists, 'a vault saved during the erasure outlived it').toBe(false);
    expect((await db.collection('users').doc(uid).get()).exists).toBe(false);
  } finally {
    await db.collection('erased_accounts').doc(uid).delete().catch(() => {});
    await cleanUp(uid, email);
  }
});
