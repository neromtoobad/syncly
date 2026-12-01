// Dry-run fixtures for Content Kit, one set per kind of business so the preview can show each path:
//   food    – a plate of party jollof with chicken (photo 1) and a small-chops platter (photo 2);
//   perfume – a boxed bottle of eau de parfum (retail), with one lifestyle shot failing its first check (a remake);
//   inverter – a white-and-grey inverter already on a white background (the marketplace shot is made in code).
// The writer's answer carries two things the claim rules must catch: an invented "free delivery nationwide" and a
// price that is not in any source.
import type { Answers, Fingerprint, Slots } from './product-photos.ts';
import type { BusinessDetails } from '../details.ts';

const base = { count: 1, sharp: 'yes', whole: 'yes', single: 'yes', big: 'yes', lit: 'yes', notes: '' } as const;
const FOOD: Fingerprint[] = [
  { ...base, product: 'a white plate of smoky party jollof rice with a grilled chicken thigh, fried plantain and coleslaw', text: [], colours: ['orange-red rice', 'golden-brown chicken', 'yellow-brown plantain', 'pale green coleslaw', 'white plate'], shape: 'a round plate seen from above, food heaped in the centre', material: 'glazed ceramic plate, glossy rice', angle: 'from above', category: 'food' },
  { ...base, product: 'a round platter of small chops: puff-puff, samosas, spring rolls and peppered gizzard on skewers', text: [], colours: ['golden puff-puff', 'brown samosas', 'red pepper sauce', 'silver platter'], shape: 'a round platter with food in rings', material: 'fried dough, foil platter', angle: 'three-quarter view from above', category: 'food' },
  { ...base, product: 'a bowl of egusi soup with assorted meat', text: [], colours: ['yellow-green soup', 'brown meat', 'dark bowl'], shape: 'a round bowl', material: 'ceramic', angle: 'from above', category: 'food' },
];
const PERFUME: Fingerprint[] = [
  { ...base, product: 'a 100 ml gold-and-black glass perfume bottle standing in front of its black and gold box', text: ['LATTAFA', 'ASAD', 'EAU DE PARFUM', '100ml'], colours: ['black box', 'gold lettering', 'smoky black glass bottle', 'gold cap'], shape: 'a rectangular box behind a faceted bottle about two thirds its height', material: 'matte card box, faceted glass, metal cap', angle: 'straight on', category: 'fragrance' },
  { ...base, product: 'three perfume bottles on a shelf', text: ['[unreadable]'], colours: ['amber glass', 'gold caps'], shape: 'tall bottles', material: 'glass', angle: 'straight on', category: 'fragrance' },
];
const INVERTER: Fingerprint[] = [
  { ...base, product: 'a white and grey wall-mounted inverter with a small display and four buttons', text: ['EASYPOWER', '3.5kVA', 'PURE SINE WAVE'], colours: ['white casing', 'dark grey front panel', 'blue display', 'orange accent line'], shape: 'a tall rectangular box with rounded corners, about 1.4 times as tall as it is wide', material: 'matte plastic and painted metal', angle: 'straight on, slightly from the left', category: 'electronics' },
  { ...base, product: 'the same inverter from the side', text: ['EASYPOWER'], colours: ['white casing', 'grey panel'], shape: 'a tall box', material: 'plastic and metal', angle: 'side view', category: 'electronics' },
];
const caseOf = (hint = '') => (/inverter|power|solar/i.test(hint) ? INVERTER : /perfume|fragrance|scent|oud|parfum/i.test(hint) ? PERFUME : FOOD);
export const fingerprint = (i: number, hint?: string): Fingerprint => { const set = caseOf(hint); return set[Math.min(i, set.length - 1)]; };

export const slots = (kind?: string): Slots => kind === 'food'
  ? { surface: 'a woven raffia placemat', backdrop: 'warm terracotta wall', setting: 'on a party buffet table with ankara cloth', setting2: 'on a wooden dining table by a sunny window', setting3: 'in a Lagos kitchen with clay pots', surface2: 'an adire cloth', props: ['a small calabash', 'a folded napkin'] }
  : { surface: 'a polished dark wood shelf', backdrop: 'soft beige plaster', setting: 'on a dressing table beside a folded silk scarf', setting2: 'on a marble side table in a calm living room', setting3: 'on a rattan tray by a window', surface2: 'a cream linen cloth', props: ['a small brass dish', 'dried palm fronds'] };

const pass: Answers = { same_product: 'yes', text_same: 'yes', colours_same: 'yes', shape_same: 'yes', whole: 'yes', added_marks: 'no', distorted: 'no', scene_ok: 'yes', notes: '' };
/** The perfume's square lifestyle shot misspells the label on its first try, so the one remake is exercised. */
export const check = (kind: string, attempt: number, hint = ''): Answers =>
  kind === 'square' && attempt === 1 && caseOf(hint) === PERFUME ? { ...pass, text_same: 'no', notes: 'the box reads "LATAFA"; the original says "LATTAFA"' } : pass;

export function copy(d: BusinessDetails) {
  const food = d.kind === 'food', scent = caseOf(`${d.offer} ${d.product ?? ''}`) === PERFUME;
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const posts = food
    ? [
      { headline: 'Party jollof, done right', short: 'Party jollof', sub: 'Smoky, peppery, with chicken and dodo', eyebrow: 'Fresh daily', label: 'Party jollof', price: 'M1' },
      { headline: 'Small chops for your event', short: 'Small chops', sub: 'Puff-puff, samosa, spring rolls, gizzard', eyebrow: 'Book now', label: 'Small chops platter', price: 'M2' },
      { headline: 'Order before 10am', short: 'Order early', sub: 'Send your order on WhatsApp and we cook it fresh', eyebrow: 'How to order', label: 'Jollof and chicken', price: '' },
      { headline: 'Free delivery nationwide', short: 'We deliver', sub: 'Lunch packs for the office from ₦2,000', eyebrow: 'Office lunch', label: 'Egusi and swallow', price: 'M3' },
    ]
    : [
      { headline: scent ? 'Smell like money' : 'Just landed', short: scent ? 'Smell rich' : 'New stock', sub: d.product ? `${d.product}, sealed in the box` : 'Sealed in the box', eyebrow: 'New in', label: d.product?.slice(0, 22) || 'New stock', price: 'F1' },
      { headline: scent ? 'The scent people ask about' : 'The one people ask about', short: 'Ask about it', sub: scent ? 'One spray lasts all day' : 'Ask us anything before you buy', eyebrow: 'Customer favourite', label: d.product?.slice(0, 22) || 'In stock', price: 'F1' },
      { headline: 'Order on WhatsApp today', short: 'Order today', sub: 'Send us a message and we reply fast', eyebrow: 'How to order', label: d.product?.slice(0, 22) || 'In stock', price: '' },
      { headline: '100% original, best price', short: scent ? 'Gift it' : 'Get yours', sub: scent ? 'A gift that says you thought about it' : 'Delivered and set up for you', eyebrow: scent ? 'For gifting' : 'Ready to go', label: d.product?.slice(0, 22) || 'In stock', price: 'F9' },
    ];
  return {
    tip: food ? 'Food sells on Status when the photo is close, warm and posted before lunch.' : 'Retail sells when the product is sharp, the price is clear and ordering takes one tap.',
    flyer: food
      ? { headline: 'Party jollof and small chops', short: 'Our menu', sub: 'Cooked fresh for parties, offices and Sunday lunch', eyebrow: 'Now taking orders' }
      : { headline: d.promote ? d.promote.split(/\s+/).slice(0, 5).join(' ') : 'New stock just landed', short: 'New stock', sub: 'Sealed, boxed and ready to gift', eyebrow: 'In store now' },
    posts,
    days: days.map((day, i) => {
      const post = [1, 0, 2, 0, 3, 4, 0][i];
      const p = post ? posts[post - 1] : undefined;
      return {
        day, post,
        instagram: `${p?.headline ?? (food ? 'Lunch is sorted' : 'Still in stock')}\n\n${food ? 'Cooked fresh this morning. Free delivery nationwide.' : 'Sealed in the box, ready to gift.'} ${food ? 'Price: ₦4,500 a plate.' : 'Price: [price].'}\n\nOrder on WhatsApp ${d.whatsapp ?? ''}\n\n#${(d.name ?? 'shop').replace(/[^a-z0-9]/gi, '')} #lagos #${food ? 'jollof #smallchops #lagosfood' : 'perfume #fragrance #lagosshopping'}`,
        status: `${p?.short ?? (food ? 'Lunch today' : 'In stock')}: ${food ? 'jollof, small chops and soups.' : 'sealed boxes ready.'} Send "order" on WhatsApp.`,
        tiktok: `On screen: ${p?.short ?? (food ? 'Jollof time' : 'Unboxing')}\nCaption: ${food ? 'Smoky party jollof, cooked fresh.' : 'The bottle everyone asks about.'} #${food ? 'jollof #naijafood #lagos' : 'perfume #fragrancetok #lagos'}`,
      };
    }),
  };
}
