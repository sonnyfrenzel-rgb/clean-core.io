/**
 * Mails the admin when a scheduled Security CI run fails.
 *
 * Called by the `alert-admin` job in .github/workflows/security-ci.yml. Needs
 * nothing but the Resend key: no Firestore, no Google Cloud — and since
 * 13.12.2026 no npm either. The job used to run `npm ci` and `npx tsx` first,
 * and on 07.12.2026 it died on the very lockfile error it was meant to report
 * (run 47760777185). Now it is plain Node: built-in `fetch`, and the two
 * TypeScript modules it needs (both import nothing outside `node:`) loaded with
 * Node's own type stripping. The run context arrives as environment variables,
 * never as interpolated shell text.
 *
 * Usage (Node >= 22.6):
 *   node --experimental-strip-types scripts/send-security-alert.mjs            # dry run: prints the mail
 *   node --experimental-strip-types scripts/send-security-alert.mjs --apply    # send
 *
 * Environment: RESEND_API_KEY, REPORT_RECIPIENT, NEEDS_JSON (the workflow's
 * `needs` context as JSON), RUN_URL, TEST_ALERT ('true' for a manual test of
 * the path).
 */

import { renderSecurityAlert, failedJobsFrom } from '../lib/security-alert-email.ts';
import { reportRecipient } from './lib/report-recipient.ts';

// The same admin address and sender as the weekly usage report.
// The address is no longer written down here — see scripts/lib/report-recipient.ts.
const RECIPIENT = reportRecipient();
const FROM = 'Clean-Core.io Security <info@clean-core.io>';

async function main() {
  const failedJobs = failedJobsFrom(process.env.NEEDS_JSON);
  const mail = renderSecurityAlert({
    failedJobs,
    runUrl: process.env.RUN_URL || '(no run URL)',
    runStartedAt: new Date().toISOString(),
    test: process.env.TEST_ALERT === 'true',
  });

  // Same gate as the other senders (`scripts/send-usage-report.ts`,
  // `send-survey-digest.ts`): the repository is public, so every line printed
  // here is readable by anyone. This script was missed by the 23.09.2026 sweep
  // because it was assumed to print nothing. It printed the recipient *and the
  // whole alert body*, which names the failed jobs of a security run.
  const local = !process.env.CI && !process.env.GITHUB_ACTIONS;
  if (local) {
    console.log(`to      : ${RECIPIENT}`);
    console.log(`subject : ${mail.subject}`);
    console.log('');
    console.log(mail.text);
  } else {
    console.log(`security alert built for ${failedJobs.length} failed job(s) (recipient and body withheld: public log)`);
  }

  if (!process.argv.includes('--apply')) {
    console.log('\nDRY RUN — nothing sent. Re-run with --apply.');
    return;
  }

  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error('RESEND_API_KEY is not set');

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: FROM, to: [RECIPIENT], subject: mail.subject, text: mail.text, html: mail.html }),
  });
  // A failed send has to fail the job: an alert that could not be delivered is
  // exactly the silence this exists to end, and a red job is at least visible.
  // Only the status: the response body could echo the recipient into a public log.
  if (!res.ok) throw new Error(`Resend rejected the alert: ${res.status}`);
  const { id } = await res.json();
  console.log(`\nsent (${id})`);
}

main().catch((error) => {
  console.error(String(error?.message || error));
  process.exit(1);
});
