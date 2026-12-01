// Contact details hidden from the public job pages. A job page (/job/<id>) is open to anyone with the link and the
// "Real work" section links them, so emails, phone and WhatsApp numbers and bank account numbers typed into an order
// are masked there. The order on disk, and the brief the agents work from, keep them in full.

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)*\.[A-Z]{2,}/gi;
// wa.me/2348012345678, api.whatsapp.com/send?phone=..., tel:+234...
const DIAL_LINK = /\b(wa\.me\/|whatsapp\.com\/send\/?\?phone=|tel:)\+?[\d -]{6,}\d/gi;
// a run of 7 to 15 digits, with the spaces, dots, dashes and brackets people write numbers with; not inside a word,
// a URL path, a hex string or a colour, and not right after a currency sign (an unformatted price)
const NUMBER = /(?<![\w/#.=:@-])(?<![₦$€£]\s?)\+?\(?\d[\d ().-]{5,}\d(?![\w@])/g;
const DATE = /^\d{4}-\d{1,2}-\d{1,2}|^\d{1,2}[./-]\d{1,2}[./-]\d{2,4}$/;

const maskEmail = (e: string) => e.replace(/^(.)[^@]*(@.*)$/, '$1•••$2');
const maskDigits = (d: string) => `•••${d.slice(-2)}`;

/** The text with emails, phone/WhatsApp numbers and account numbers masked. */
export function hideContacts(text: string): string {
  return text
    .replace(EMAIL, maskEmail)
    .replace(DIAL_LINK, (m, pre: string) => `${pre}${maskDigits(m.replace(/\D/g, ''))}`)
    .replace(NUMBER, (m) => {
      const digits = m.replace(/\D/g, '');
      if (digits.length < 7 || digits.length > 15 || DATE.test(m)) return m;
      return maskDigits(digits);
    });
}

/** Every string inside x (objects and arrays walked) with contacts masked. */
export function hideContactsDeep<T>(x: T): T {
  if (typeof x === 'string') return hideContacts(x) as T;
  if (Array.isArray(x)) return x.map(hideContactsDeep) as T;
  if (!x || typeof x !== 'object') return x;
  return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, hideContactsDeep(v)])) as T;
}

// Fields whose whole value is a contact: masked even when written in a shape the patterns above miss.
const WHOLE = (v: unknown) => (typeof v === 'string' && v ? maskDigits(v.replace(/\D/g, '')) : v);

/** An order form's business details as a public page shows them. */
export function hideDetails<T>(d: T): T {
  if (!d || typeof d !== 'object') return d;
  const x: any = hideContactsDeep(d);
  if (typeof x.email === 'string' && x.email) x.email = maskEmail(String((d as any).email));
  if (x.phone) x.phone = WHOLE((d as any).phone);
  if (x.whatsapp) x.whatsapp = WHOLE((d as any).whatsapp);
  if (x.bank && typeof x.bank === 'object') x.bank = { ...x.bank, accountNumber: WHOLE((d as any).bank.accountNumber) };
  return x;
}

/** A job event (a step, an order change) as the public stream shows it: notes and briefs masked. */
export function hideEventText<T extends { data?: Record<string, unknown> }>(e: T): T {
  if (!e.data) return e;
  const data = { ...e.data };
  for (const k of ['note', 'notes', 'brief'] as const) if (k in data) data[k] = hideContactsDeep(data[k]);
  return { ...e, data };
}
