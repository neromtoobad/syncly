// The quality gate every service shares. The reviewers' notes are for the team, never the customer: a note goes
// back to the maker for another round, and if a note a customer would notice survives the rounds, the owner is
// emailed straight away so they can redo the job before the customer decides.
import type { Job } from './job.ts';
import { DRY } from './config.ts';
import { PUBLIC_URL, resend } from './mail.ts';

/** Notes a customer would see at a glance: these get another round, and the owner hears about any that survive. */
const SEVERE = /cut off|cut-off|cropp|clipped|overlap|spill|overflow|off[- ]?frame|off the (frame|edge|screen)|placeholder|lorem|silhouette|blank|empty|broken|missing|not load|unreadable|illegible|hard to read|too small to read|low contrast|misspel|typo|wrong (photo|picture|image|product|logo)|doesn'?t (show|match)|does not (show|match)|not (the|their) (logo|product)|unrelated|duplicate|repeated|distort|stretched|pixelat|blurry/i;

export const severe = (notes: string[]) => notes.filter((n) => SEVERE.test(n));

/** How many fix rounds a service may run before it delivers: two while a severe note is open, one for minor notes. */
export const roundsFor = (notes: string[]) => (severe(notes).length ? 2 : notes.length ? 1 : 0);

/** The customer-facing line about the visual review: what was checked, never the notes themselves. */
export function reviewLine(what: string, notes: string[]): string {
  return notes.length
    ? `- ${what} was reviewed by a vision model and revised before delivery. If anything still looks off to you, ask for a revision and say what to change.`
    : `- ${what} was reviewed by a vision model: no problems found.`;
}

/** Email the owner about a job delivered with a severe note still open (once per job). Never throws. */
export async function alertOwner(job: Job, notes: string[]): Promise<void> {
  const bad = severe(notes);
  if (!bad.length || (job as any).ownerAlerted) return;
  const to = process.env.OWNER_EMAIL?.trim() || process.env.MAIL_REPLY_TO?.trim();
  const link = `${PUBLIC_URL}/job/${job.orderId ?? job.id}`;
  job.log('auditor', 'flag', `${bad.length} note${bad.length === 1 ? '' : 's'} still open after the fix rounds; the owner is told`);
  (job as any).ownerAlerted = true;
  if (!to || DRY) { console.warn(`  ! QA: ${job.service ?? 'job'} ${job.orderId ?? job.id} delivered with open notes: ${bad.join(' | ')}`); return; }
  try {
    const text = [`A ${job.service ?? ''} job was delivered with notes the reviewer still had after the fix rounds:`, '', ...bad.map((n) => `- ${n}`), '', `Look at it and redo it on the house if a customer would notice: ${link}`].join('\n');
    await resend({ to, subject: `Check before the customer does: ${job.service ?? 'job'} ${job.orderId ?? job.id}`, text, html: `<pre style="font:14px/1.5 ui-monospace,monospace;white-space:pre-wrap">${text.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</pre>` });
  } catch (e: any) { console.warn(`  ! QA alert not sent: ${String(e?.message ?? e).slice(0, 80)}`); }
}
