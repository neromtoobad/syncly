// The quality gate every service shares. The reviewers' notes are for the team, never the customer: a note goes
// back to the maker for another round, and if a note a customer would notice survives the rounds, the job is held:
// the owner looks at it and sends it as it is or runs it again before the customer sees anything.
import type { Job } from './job.ts';
import { DRY } from './config.ts';
import { PUBLIC_URL, resend } from './mail.ts';

/** Notes a customer would see at a glance: these get another round, and the owner hears about any that survive. */
const SEVERE = /cut off|cut-off|cropp|clipped|overlap|spill|overflow|off[- ]?frame|off the (frame|edge|screen)|placeholder|lorem|silhouette|blank|empty|broken|missing|not load|unreadable|illegible|hard to read|too small to read|low contrast|misspel|typo|wrong (photo|picture|image|product|logo)|doesn'?t (show|match)|does not (show|match)|not (the|their) (logo|product)|unrelated|duplicate|repeated|distort|stretched|pixelat|blurry|isn'?t in the sources|not in the sources|invented/i;

export const severe = (notes: string[]) => notes.filter((n) => SEVERE.test(n));

/** How many fix rounds a service may run before it delivers: two while a severe note is open, one for minor notes. */
export const roundsFor = (notes: string[]) => (severe(notes).length ? 2 : notes.length ? 1 : 0);

/** The customer-facing line about the visual review: what was checked, never the notes themselves. */
export function reviewLine(what: string, notes: string[]): string {
  return notes.length
    ? `- ${what} was reviewed by a vision model and revised before delivery. If anything still looks off to you, ask for a revision and say what to change.`
    : `- ${what} was reviewed by a vision model: no problems found.`;
}

/** A job with a severe note still open after the fix rounds is held: the order waits for the owner instead of
 *  reaching the customer (orders.ts), and the owner is emailed. A job run outside an order is only reported. Never throws. */
export async function alertOwner(job: Job, notes: string[]): Promise<void> {
  const bad = severe(notes);
  if (!bad.length || job.hold) return;
  job.hold = { notes: bad, at: new Date().toISOString() };
  job.log('auditor', 'flag', `${bad.length} note${bad.length === 1 ? '' : 's'} still open after the fix rounds; ${job.orderId ? 'held for the owner to look at first' : 'the owner is told'}`);
  if (!job.orderId) console.warn(`  ! QA: ${job.service ?? 'job'} ${job.id} has open notes: ${bad.join(' | ')}`);
}

const ownerTo = () => process.env.OWNER_EMAIL?.trim() || process.env.MAIL_REPLY_TO?.trim();

/** Tell the owner a job is held: what the reviewer still saw, the job link, and when it goes out by itself. Never throws. */
export async function emailHold(o: { id: string; service: string }, serviceName: string, notes: string[], releaseBy: string): Promise<void> {
  const to = ownerTo();
  const link = `${PUBLIC_URL}/job/${o.id}`;
  const when = new Date(releaseBy).toUTCString().replace(/:\d\d GMT$/, ' UTC');
  if (!to || DRY) { console.warn(`  ! held ${o.id} (${serviceName}) until ${when}: ${notes.join(' | ')}`); return; }
  try {
    const text = [`A ${serviceName} job is held: the customer hasn't seen it yet. The reviewer still had these after the fix rounds:`, '', ...notes.map((n) => `- ${n}`), '',
      `Open it (signed in to your books on this device): ${link}`, 'Send it as it is, or run it again.', '', `If you do nothing, it goes to the customer as it is at ${when}.`].join('\n');
    await resend({ to, subject: `Held for you: ${serviceName} ${o.id}`, text, html: `<pre style="font:14px/1.5 ui-monospace,monospace;white-space:pre-wrap">${text.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</pre>` });
  } catch (e: any) { console.warn(`  ! hold email not sent: ${String(e?.message ?? e).slice(0, 80)}`); }
}
