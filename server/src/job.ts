// A job: one run of a service for an order, with its budget policy, receipt lines, a step log and
// the deliverable. Saved as data/jobs/<id>/{job.json, deliverable.md, files}. The receipt is the
// record of every tool the team bought, from whom, for how much, and why. Customers see the work and
// the Arc settlements; the amounts are for the owner's private books.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { DATA_DIR, DRY } from './config.ts';
import { publish } from './bus.ts';
import type { ReceiptLine } from './x402.ts';
import type { Role } from './wallets.ts';
import { isPrivate } from './private.ts';

// Error text from a tool (an ffmpeg command line, a server path, a network code) is for the server log, not the
// customer watching the job: in a step note it becomes one plain reason.
const TECH = /Command failed|node_modules|\/app\/|\/tmp\/|\bE[A-Z]{3,}\b|Error:|\bat \S+ \(|stderr|exit code|status code \d{3}|HTTP \d{3}|fetch failed|socket hang up|timed? ?out|\bTypeError\b|\bSyntaxError\b|Unexpected token/;
const reason = (t: string) =>
  /timed? ?out|ETIMEDOUT/i.test(t) ? 'it took too long'
  : /ECONN|EAI_AGAIN|ENOTFOUND|fetch failed|socket hang up/i.test(t) ? "couldn't reach it"
  : /\b(401|403|429)\b/.test(t) ? 'the site turned us away'
  : /Command failed|ffmpeg/i.test(t) ? "couldn't open the file"
  : "couldn't read it";
export function plainNote(note: string): string {
  if (!TECH.test(note)) return note;
  const out = note.replace(/\(([^()]*(?:\([^()]*\)[^()]*)*)\)/g, (all, inner: string) => (TECH.test(inner) ? `(${reason(inner)})` : all));
  return TECH.test(out) ? out.replace(/:?\s*(Command failed|Error:|\bE[A-Z]{3,}\b|fetch failed)[\s\S]*$/, (m) => `: ${reason(m)}`) : out;
}

export type Policy = { budgetUsd: number; allowHosts: string[] };
export type StepLog = { at: string; agent: Role; step: string; note: string };

export class Job {
  id: string;
  service: string;
  brief: string;
  policy: Policy;
  orderId?: string;
  createdAt = new Date().toISOString();
  receipt: ReceiptLine[] = [];
  steps: StepLog[] = [];
  deliverable = '';
  files: { name: string; content: string | Buffer }[] = []; // extra deliverables: CSV, images, video, a site
  qa?: { verdict: 'pass' | 'revise'; notes: string; model: string };
  hold?: { notes: string[]; at: string }; // a problem a customer would see survived the fix rounds: the owner looks first
  status: 'running' | 'delivered' | 'failed' = 'running';
  error?: string;
  quiet = !!process.env.OUTLAY_QUIET;

  constructor(service: string, brief: string, policy: Policy, orderId?: string) {
    this.id = `job_${new Date().toISOString().slice(0, 10).replace(/-/g, '')}_${randomBytes(3).toString('hex')}`;
    this.service = service;
    this.brief = brief;
    this.policy = policy;
    this.orderId = orderId;
  }

  spentUsd() {
    return this.receipt.reduce((s, r) => s + r.usd, 0);
  }
  addReceipt(r: ReceiptLine) {
    this.receipt.push(r);
    if (!this.quiet) console.log(`  💸 ${r.agent.padEnd(10)} ${r.vendor.padEnd(22)} ${r.usd.toFixed(4)} USDC  ${r.dry ? '(dry)' : r.transaction.slice(0, 18)}  · ${r.reason}`);
    publish({ type: 'purchase', orderId: this.orderId, jobId: this.id, data: { ...r, spentUsd: this.spentUsd() } });
    this.save();
  }
  log(agent: Role, step: string, note = '') {
    const s = { at: new Date().toISOString(), agent, step, note: plainNote(note) };
    this.steps.push(s);
    // the log keeps the full error; the job page gets the plain note
    if (!this.quiet) console.log(`  ▸ ${agent.padEnd(10)} ${step}${note ? ` · ${note}` : ''}`);
    publish({ type: 'step', orderId: this.orderId, jobId: this.id, data: isPrivate(this.service) ? { ...s, note: '' } : s });
    this.save();
  }

  /** A finished job read back from disk (files included), e.g. to send a held delivery after a restart. */
  static load(id: string): Job | undefined {
    const d = join(DATA_DIR, 'jobs', id), f = join(d, 'job.json');
    if (!/^job_[a-z0-9_]+$/.test(id) || !existsSync(f)) return undefined;
    const raw = JSON.parse(readFileSync(f, 'utf8'));
    const j = new Job(raw.service, raw.brief, raw.policy, raw.orderId);
    const { files, dry, spentUsd, ...rest } = raw;
    Object.assign(j, rest);
    j.deliverable = existsSync(join(d, 'deliverable.md')) ? readFileSync(join(d, 'deliverable.md'), 'utf8') : '';
    j.files = (files as string[] ?? []).filter((n) => existsSync(join(d, n))).map((n) => ({ name: n, content: readFileSync(join(d, n)) }));
    return j;
  }

  dir() {
    return join(DATA_DIR, 'jobs', this.id);
  }
  save() {
    mkdirSync(this.dir(), { recursive: true });
    const { deliverable, files, quiet, ...rest } = this;
    writeFileSync(join(this.dir(), 'job.json'), JSON.stringify({ ...rest, files: files.map((f) => f.name), dry: DRY, spentUsd: this.spentUsd() }, null, 2));
    if (deliverable) writeFileSync(join(this.dir(), 'deliverable.md'), deliverable);
    for (const f of files) writeFileSync(join(this.dir(), f.name), f.content);
  }
}
