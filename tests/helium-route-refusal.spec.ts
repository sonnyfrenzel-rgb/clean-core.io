import { test, expect } from '@playwright/test';
import { NextRequest } from 'next/server';
import { initializeApp, getApps } from 'firebase/app';
import { getAuth, createUserWithEmailAndPassword } from 'firebase/auth';
import firebaseConfig from '../firebase-config.json';
import { connectAuthToEmulator } from './helpers/emulator-guard';
import { TERMS_VERSION, PRODUCT_GEMINI_MODEL } from '../lib/constants';
import { getAdminDb } from '../lib/firebase-admin';
import { POST as geminiPOST } from '../app/api/gemini/route';

/**
 * v3.7.1 (QA 886b3839edd8, d85fde3b68f9): Gemini Helium runs on the platform key only where the deployment names it
 * for a stage (`GEMINI_STAGE_MODELS`), never because a client asked for it. Executed through the real `/api/gemini`
 * handler, in this process against the Auth and Firestore emulators, with `fetch` intercepted: every call to Google
 * is recorded with the model in its URL and answered here.
 */

const STAMP = Date.now();
const EMAIL = `helium-route-${STAMP}@cleancore-test.io`;
const SIGN_IN = `spec-${process.pid}-${Math.random().toString(36).slice(2)}-Aa1!`;
const STAGE_MODELS = 'statements=gemini-helium,analyze=gemini-helium,design=gemini-helium,documentation=gemini-4-hydrogen,testing=gemini-helium';

let uid = '';
let idToken = '';
const saved: Record<string, string | undefined> = {};

test.describe.configure({ mode: 'serial' });

const app = getApps().find((a) => a.name === '[DEFAULT]') ?? initializeApp(firebaseConfig);

const geminiAnswer = (text: string) =>
  new Response(
    JSON.stringify({
      candidates: [{ content: { role: 'model', parts: [{ text }] }, finishReason: 'STOP', index: 0 }],
      usageMetadata: { promptTokenCount: 3, candidatesTokenCount: 2, totalTokenCount: 5 },
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );

/** `fetch` for one call: every Google call recorded (its URL names the model) and answered. */
async function withGoogle<T>(run: () => Promise<T>): Promise<{ result: T; googleCalls: string[] }> {
  const original = globalThis.fetch;
  const googleCalls: string[] = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url.includes('generativelanguage.googleapis.com')) {
      googleCalls.push(url);
      return geminiAnswer('{"testScenarios":[]}');
    }
    return original(input, init);
  }) as typeof fetch;
  try {
    return { result: await run(), googleCalls };
  } finally {
    globalThis.fetch = original;
  }
}

const post = (data: unknown) =>
  geminiPOST(
    new NextRequest('http://localhost:3000/api/gemini', {
      method: 'POST',
      headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),
  );

test.beforeAll(async () => {
  test.setTimeout(120 * 1000);
  expect(process.env.FIRESTORE_EMULATOR_HOST, 'no emulator host: this spec would reach a real database').toBeTruthy();
  for (const k of ['GEMINI_API_KEY', 'GEMINI_STAGE_MODELS', 'GEMINI_MODEL']) saved[k] = process.env[k];
  process.env.GEMINI_API_KEY = process.env.GEMINI_API_KEY || 'helium-route-spec-platform-key';
  process.env.GEMINI_STAGE_MODELS = STAGE_MODELS;
  delete process.env.GEMINI_MODEL;
  const auth = connectAuthToEmulator(getAuth(app));
  const cred = await createUserWithEmailAndPassword(auth, EMAIL, SIGN_IN);
  uid = cred.user.uid;
  idToken = await cred.user.getIdToken();
  const { db } = await getAdminDb();
  await db.collection('users').doc(uid).set({
    firstName: 'Helium', lastName: 'Route', email: EMAIL, tier: 'pilot', status: 'approved',
    activatedAt: new Date(), transformationsUsed: 0, transformationsLimit: 5,
    termsVersionAccepted: TERMS_VERSION, mfaEnabled: false, createdAt: new Date(),
  });
});

test.afterAll(async () => {
  for (const [k, v] of Object.entries(saved)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  const { db } = await getAdminDb();
  await db.collection('users').doc(uid).delete().catch(() => {});
});

test('a client naming gemini-helium is refused by the route before Google is called', async () => {
  const { result: res, googleCalls } = await withGoogle(() =>
    post({ prompt: 'Write two test scenarios.', stage: 'testing', model: 'gemini-helium' }),
  );
  expect(res.status).toBe(400);
  expect((await res.json()).error).toContain('Model "gemini-helium" is not permitted');
  expect(googleCalls, 'Google was called for a client-named evaluation model').toEqual([]);
});

test('a request for the product default on the testing stage runs on gemini-helium, chosen by the server', async () => {
  const { result: res, googleCalls } = await withGoogle(() =>
    post({ prompt: 'Write two test scenarios.', stage: 'testing', model: PRODUCT_GEMINI_MODEL }),
  );
  expect(res.status, await res.clone().text()).toBe(200);
  expect(googleCalls.length).toBeGreaterThan(0);
  expect(googleCalls[0]).toContain('/models/gemini-helium:');
  expect((await res.json()).answeredBy).toMatchObject({ provider: 'google-gemini', modelId: 'gemini-helium', keyOwner: 'platform' });
});
