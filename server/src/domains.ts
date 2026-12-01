// A customer's own domain for their Syncly site (www.theirbusiness.com instead of hiresyncly.site/s/<slug>).
// Customer domains point at a small Vercel project ("syncly-sites", tools/syncly-sites/vercel.json) whose only job is
// to proxy every request to hiresyncly.site/h/<host>/..., where the API serves that host's site at its root. Vercel
// holds the domains and their certificates; we add and remove them through Vercel's API.
//
// A bare domain (theirbusiness.com) gets an A record and redirects to www.theirbusiness.com; www (or any subdomain
// the owner picks) gets a CNAME. If the domain was ever used in another Vercel account, Vercel also asks for a TXT
// record to prove it's theirs.
//
// Needs VERCEL_TOKEN, VERCEL_SITES_PROJECT (the project's id or name) and VERCEL_TEAM_ID.

export type DomainRecord = { type: 'A' | 'CNAME' | 'TXT'; name: string; host: string; value: string; found: boolean };
export type SiteDomain = {
  host: string;             // what visitors open, e.g. www.mamaput.com
  apex?: string;            // the bare domain, redirected to host, when the owner gave one
  status: 'pending' | 'live';
  records: DomainRecord[];
  addedAt: string; checkedAt?: string; liveAt?: string;
};

const API = process.env.VERCEL_API_URL?.trim() || 'https://api.vercel.com'; // overridable only for local tests
const TOKEN = process.env.VERCEL_TOKEN?.trim();
const PROJECT = process.env.VERCEL_SITES_PROJECT?.trim() || 'syncly-sites';
const TEAM = process.env.VERCEL_TEAM_ID?.trim();
export const domainsOn = () => !!TOKEN;

// Second-level endings people register under, so mamaput.com.ng counts as a bare domain like mamaput.com.
const SECOND_LEVEL = new Set(['com.ng', 'org.ng', 'net.ng', 'edu.ng', 'gov.ng', 'name.ng', 'mobi.ng', 'co.uk', 'org.uk', 'me.uk', 'co.za', 'org.za', 'com.gh', 'org.gh', 'co.ke', 'or.ke', 'co.tz', 'co.ug', 'com.au', 'co.nz', 'co.in', 'com.br', 'com.cy', 'com.tr']);
// Hosts that are ours or a platform's, never a customer's.
const NOT_THEIRS = /(^|\.)(hiresyncly\.site|railway\.app|railway\.com|vercel\.app|vercel\.com|netlify\.app|github\.io|localhost)$/;

/** Turns what an owner typed ("https://MamaPut.com/menu", "mamaput.com.ng") into the host we connect. */
export function parseDomain(input: string): { host: string; apex?: string } {
  let raw = String(input ?? '').trim().toLowerCase();
  if (!raw) throw new Error('Type your domain, like www.yourbusiness.com.');
  if (raw.includes('@')) throw new Error('That looks like an email address. Type the domain only, like www.yourbusiness.com.');
  if (!/^[a-z]+:\/\//.test(raw)) raw = `http://${raw}`;
  let host: string;
  try { host = new URL(raw).hostname.replace(/\.$/, ''); } catch { throw new Error('That doesn’t look like a domain. Type it like www.yourbusiness.com.'); }
  const labels = host.split('.');
  if (labels.length < 2 || !labels.every((l) => /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(l)) || !/^[a-z]{2,24}$|^xn--[a-z0-9-]+$/.test(labels.at(-1)!) || host.length > 200)
    throw new Error('That doesn’t look like a domain. Type it like www.yourbusiness.com.');
  if (NOT_THEIRS.test(host)) throw new Error('Use a domain you bought yourself, like www.yourbusiness.com.');
  const tail = labels.slice(-2).join('.');
  const apexLen = SECOND_LEVEL.has(tail) ? 3 : 2;
  if (labels.length < apexLen) throw new Error('Type the whole domain, like yourbusiness.com.ng.');
  const apex = labels.slice(-apexLen).join('.');
  if (host === apex) return { host: `www.${apex}`, apex };
  if (host === `www.${apex}`) return { host, apex };
  return { host }; // a subdomain the owner picked, like shop.yourbusiness.com: nothing to redirect
}

async function vercel<T = any>(method: 'GET' | 'POST' | 'DELETE', path: string, body?: unknown, ok404 = false): Promise<T> {
  if (!TOKEN) throw new Error('Connecting your own domain isn’t switched on yet. Reply to your delivery email and we’ll do it for you.');
  const url = `${API}${path}${path.includes('?') ? '&' : '?'}${TEAM ? `teamId=${TEAM}` : ''}`;
  const r = await fetch(url, { method, headers: { authorization: `Bearer ${TOKEN}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(20_000) });
  const j: any = await r.json().catch(() => ({}));
  if (r.ok || (ok404 && r.status === 404)) return j as T;
  const code = String(j?.error?.code ?? ''), msg = String(j?.error?.message ?? `HTTP ${r.status}`);
  console.error(`[domains] vercel ${method} ${path}: ${r.status} ${code} ${msg}`);
  if (code === 'domain_already_in_use' || /already (in use|assigned)/i.test(msg)) throw new Error('That domain is connected to another website already. Remove it there first (or reply to your delivery email and we’ll help), then try again.');
  if (/limit/i.test(code + msg)) throw new Error('We can’t add new domains right now. Reply to your delivery email and we’ll sort it out today.');
  if (code === 'invalid_domain' || r.status === 400) throw new Error('That domain can’t be used. Check the spelling and try again.');
  throw new Error('We couldn’t reach our host to add your domain. Try again in a minute.');
}

type ProjectDomain = { name: string; apexName: string; verified: boolean; redirect?: string | null; verification?: { type: string; domain: string; value: string }[] };
type Config = { misconfigured: boolean; recommendedIPv4?: { rank: number; value: string[] }[]; recommendedCNAME?: { rank: number; value: string }[] };

const best = <T extends { rank: number }>(xs?: T[]) => [...(xs ?? [])].sort((a, b) => a.rank - b.rank)[0];
const label = (name: string, apex: string) => (name === apex ? '@' : name.slice(0, -(apex.length + 1)));

/** The records to add for one name, and whether Vercel can see them yet. */
async function recordsFor(name: string): Promise<{ records: DomainRecord[]; ok: boolean }> {
  const [pd, cfg] = await Promise.all([
    vercel<ProjectDomain>('GET', `/v9/projects/${encodeURIComponent(PROJECT)}/domains/${name}`),
    vercel<Config>('GET', `/v6/domains/${name}/config?projectIdOrName=${encodeURIComponent(PROJECT)}`),
  ]);
  const apex = pd.apexName || name, out: DomainRecord[] = [];
  if (name === apex) out.push({ type: 'A', name: '@', host: name, value: best(cfg.recommendedIPv4)?.value?.[0] ?? '76.76.21.21', found: !cfg.misconfigured });
  else out.push({ type: 'CNAME', name: label(name, apex), host: name, value: (best(cfg.recommendedCNAME)?.value ?? 'cname.vercel-dns.com').replace(/\.$/, ''), found: !cfg.misconfigured });
  for (const v of pd.verified ? [] : pd.verification ?? []) {
    if (v.type !== 'TXT') continue;
    out.push({ type: 'TXT', name: label(v.domain, apex), host: v.domain, value: v.value, found: false });
  }
  if (!pd.verified) await vercel('POST', `/v9/projects/${encodeURIComponent(PROJECT)}/domains/${name}/verify`).catch(() => undefined); // nudges Vercel to look again
  return { records: out, ok: pd.verified && !cfg.misconfigured };
}

/** Does https://host answer with a page? (Vercel issues the certificate a little after the records are found.) */
async function answers(host: string): Promise<boolean> {
  try { const r = await fetch(`https://${host}/`, { method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(8000) }); return r.status < 500; } catch { return false; }
}

/** Ask Vercel how the records are doing, and mark the domain live once the site answers on it. */
export async function checkDomain(dom: SiteDomain): Promise<SiteDomain> {
  const names = [dom.host, ...(dom.apex ? [dom.apex] : [])];
  const parts = await Promise.all(names.map(recordsFor));
  const now = new Date().toISOString();
  const live = parts[0].ok && (await answers(dom.host));
  return { ...dom, status: live ? 'live' : 'pending', records: parts.flatMap((p) => p.records), checkedAt: now, liveAt: live ? dom.liveAt ?? now : undefined };
}

/** Add the host (and the bare domain, redirecting to it) to the sites project. */
export async function addDomain(input: string): Promise<SiteDomain> {
  const { host, apex } = parseDomain(input);
  const p = encodeURIComponent(PROJECT);
  await vercel('POST', `/v10/projects/${p}/domains`, { name: host });
  if (apex) await vercel('POST', `/v10/projects/${p}/domains`, { name: apex, redirect: host, redirectStatusCode: 308 }).catch(async (e) => { await vercel('DELETE', `/v9/projects/${p}/domains/${host}`, undefined, true).catch(() => undefined); throw e; });
  return checkDomain({ host, apex, status: 'pending', records: [], addedAt: new Date().toISOString() });
}

export async function dropDomain(dom: SiteDomain): Promise<void> {
  const p = encodeURIComponent(PROJECT);
  for (const name of [...(dom.apex ? [dom.apex] : []), dom.host]) await vercel('DELETE', `/v9/projects/${p}/domains/${name}`, undefined, true);
}
