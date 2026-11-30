// Themes for customer sites. Each is a fixed personality taken from the hand-built client sites: a font pairing
// (every face checked to render the naira sign and Yoruba letters ẹ ọ ṣ ń in a real browser; Caveat only carries
// short plain notes), how headings and labels behave, corner radii, the page ground, a default accent for when the
// business's own colours are all neutral, and one framing device for photos. The model picks a theme by name; it
// never writes CSS.

export type ThemeId = 'atelier' | 'street' | 'salon' | 'studio' | 'clinic' | 'market' | 'lounge' | 'poster' | 'reel';
/** How photos are framed: a taped polaroid, the arch of a salon logo, a camera viewfinder, or a plain print. */
export type Frame = 'polaroid' | 'arch' | 'viewfinder' | 'none';
export const FRAMES: Frame[] = ['polaroid', 'arch', 'viewfinder', 'none'];

export type Theme = {
  id: ThemeId;
  mood: string; // what the model reads when choosing
  fits: string;
  fonts: string; // Google Fonts css2 query
  display: { family: string; weight: number; style?: 'italic' | 'normal'; tracking: string; leading: number; caps?: boolean; stretch?: string; accentItalic?: boolean };
  body: { family: string; weight: number; stretch?: string };
  label: 'caps' | 'mono';
  mono?: string;
  hand?: string; // a handwritten face for one short note per page
  mode: 'light' | 'warm' | 'dark';
  paper?: string; // a fixed page ground instead of the computed one
  radius: { btn: string; card: string; img: string };
  rule: boolean; // hairline rules between blocks
  /** kept for older callers; every theme now fills its main button with the accent */
  action: 'brand' | 'ink';
  accent: string; // the accent when the business's own colours are all neutral
  frame: Frame;
  btn: 'square' | 'soft' | 'pill'; // square buttons get the hard offset shadow on hover
};

const CAVEAT = 'family=Caveat:wght@600;700';

export const THEMES: Record<ThemeId, Theme> = {
  poster: {
    id: 'poster', mood: 'a street-food poster: tall condensed capitals, a charcoal ground, loud red and yellow blocks, taped polaroids and one handwritten note',
    fits: 'street food, home cooks, caterers, grills, small chops, food vendors, bakers with a loud brand',
    fonts: `family=Anton&family=Barlow:wght@400;500;600;700&${CAVEAT}`,
    display: { family: "'Anton', Impact, sans-serif", weight: 400, tracking: '0.005em', leading: 0.92, caps: true },
    body: { family: "'Barlow', system-ui, sans-serif", weight: 400 },
    label: 'caps', hand: "'Caveat', cursive", mode: 'dark', radius: { btn: '2px', card: '4px', img: '0px' }, rule: false, action: 'brand',
    accent: '#E03A1E', frame: 'polaroid', btn: 'square',
  },
  reel: {
    id: 'reel', mood: 'a photographer\'s booking site: tall condensed capitals, white paper, gold accents, the photos are the page',
    fits: 'photographers, wedding and portrait studios, videographers, make-up artists, stylists, models',
    fonts: 'family=Big+Shoulders+Display:wght@700;800;900&family=Inter+Tight:wght@400;500;600;700',
    display: { family: "'Big Shoulders Display', Impact, sans-serif", weight: 800, tracking: '0em', leading: 0.9, caps: true },
    body: { family: "'Inter Tight', system-ui, sans-serif", weight: 400 },
    label: 'caps', mode: 'light', paper: '#ffffff', radius: { btn: '10px', card: '20px', img: '14px' }, rule: false, action: 'brand',
    accent: '#C39A35', frame: 'none', btn: 'soft',
  },
  atelier: {
    id: 'atelier', mood: 'editorial and warm: a soft serif with real character, cream paper, taped polaroid photos, a coloured accent',
    fits: 'bakeries, cafés, restaurants, florists, makers, craft brands',
    fonts: `family=Fraunces:ital,opsz,wght@0,9..144,400..800;1,9..144,400..700&family=Work+Sans:wght@400;500;600&${CAVEAT}`,
    display: { family: "'Fraunces', Georgia, serif", weight: 560, tracking: '-0.03em', leading: 0.96 },
    body: { family: "'Work Sans', system-ui, sans-serif", weight: 400 },
    label: 'caps', hand: "'Caveat', cursive", mode: 'warm', radius: { btn: '999px', card: '6px', img: '4px' }, rule: true, action: 'brand',
    accent: '#C4552B', frame: 'polaroid', btn: 'pill',
  },
  street: {
    id: 'street', mood: 'bold and loud: a condensed heavy grotesk in capitals, big blocks of colour, confident and youthful',
    fits: 'barbers, sneaker and fashion shops, gyms, event brands, streetwear',
    fonts: 'family=Archivo:wdth,wght@62..125,400..900&family=Plus+Jakarta+Sans:wght@400;500;600;700',
    display: { family: "'Archivo', system-ui, sans-serif", weight: 850, tracking: '-0.01em', leading: 0.9, caps: true, stretch: '72%' },
    body: { family: "'Plus Jakarta Sans', system-ui, sans-serif", weight: 450 },
    label: 'caps', mode: 'light', radius: { btn: '4px', card: '10px', img: '8px' }, rule: false, action: 'brand',
    accent: '#E8452C', frame: 'none', btn: 'square',
  },
  salon: {
    id: 'salon', mood: 'elegant and airy: a fine high-contrast serif, light text, lots of space, photos in an arch',
    fits: 'hair and beauty salons, spas, nail studios, bridal, fashion designers, wedding planners',
    fonts: 'family=Cormorant+Garamond:ital,wght@0,400;0,500;0,600;1,400;1,500&family=Epilogue:wght@300;400;500;600',
    display: { family: "'Cormorant Garamond', Georgia, serif", weight: 500, tracking: '-0.015em', leading: 0.95, accentItalic: true },
    body: { family: "'Epilogue', system-ui, sans-serif", weight: 300 },
    label: 'caps', mode: 'light', radius: { btn: '999px', card: '24px', img: '28px' }, rule: false, action: 'brand',
    accent: '#A23B5A', frame: 'arch', btn: 'pill',
  },
  studio: {
    id: 'studio', mood: 'a filmmaker\'s studio: condensed capitals, monospace labels, grey studio paper, red accents, photos in a camera viewfinder',
    fits: 'videographers, filmmakers, designers, architects, galleries, creative studios, makers of handmade goods',
    fonts: 'family=Archivo:wdth,wght@62..125,400..900&family=IBM+Plex+Mono:wght@400;500',
    display: { family: "'Archivo', system-ui, sans-serif", weight: 700, tracking: '-0.012em', leading: 0.92, caps: true, stretch: '72%' },
    body: { family: "'Archivo', system-ui, sans-serif", weight: 400, stretch: '100%' },
    label: 'mono', mono: "'IBM Plex Mono', ui-monospace, monospace", mode: 'light', paper: '#E9E7E2', radius: { btn: '999px', card: '8px', img: '8px' }, rule: true, action: 'brand',
    accent: '#C8321F', frame: 'viewfinder', btn: 'pill',
  },
  clinic: {
    id: 'clinic', mood: 'calm and trustworthy: a readable serif for headings, a very legible sans, clean panels, nothing flashy',
    fits: 'clinics, pharmacies, dentists, labs, law and accounting firms, schools, consultants',
    fonts: 'family=Literata:ital,opsz,wght@0,7..72,400..800;1,7..72,400..600&family=Lexend:wght@300;400;500;600',
    display: { family: "'Literata', Georgia, serif", weight: 600, tracking: '-0.025em', leading: 1.0 },
    body: { family: "'Lexend', system-ui, sans-serif", weight: 350 },
    label: 'caps', mode: 'light', radius: { btn: '10px', card: '14px', img: '12px' }, rule: false, action: 'brand',
    accent: '#1F7A6A', frame: 'none', btn: 'soft',
  },
  market: {
    id: 'market', mood: 'playful and bright: a round chunky display face, friendly colour, rounded everything',
    fits: 'kids and family businesses, snacks and drinks, phone and gadget shops, laundries, delivery services',
    fonts: 'family=Unbounded:wght@500;700;800&family=Plus+Jakarta+Sans:wght@400;500;600;700',
    display: { family: "'Unbounded', system-ui, sans-serif", weight: 700, tracking: '-0.04em', leading: 0.95 },
    body: { family: "'Plus Jakarta Sans', system-ui, sans-serif", weight: 450 },
    label: 'caps', mode: 'light', radius: { btn: '999px', card: '26px', img: '22px' }, rule: false, action: 'brand',
    accent: '#F2542D', frame: 'arch', btn: 'pill',
  },
  lounge: {
    id: 'lounge', mood: 'dark and luxurious: a deep ground, a refined serif with italics, gold highlights, night-time energy',
    fits: 'lounges, bars, fine dining, luxury fashion, perfume, nightlife, premium barbers, personal brands',
    fonts: 'family=Fraunces:ital,opsz,wght@0,9..144,300..700;1,9..144,300..600&family=Epilogue:wght@300;400;500;600',
    display: { family: "'Fraunces', Georgia, serif", weight: 400, tracking: '-0.035em', leading: 0.95 },
    body: { family: "'Epilogue', system-ui, sans-serif", weight: 300 },
    label: 'caps', mode: 'dark', radius: { btn: '2px', card: '2px', img: '2px' }, rule: true, action: 'brand',
    accent: '#C9A45C', frame: 'none', btn: 'square',
  },
};

/** One line per theme, for the model to choose from. */
export const themeMenu = () => Object.values(THEMES).map((t) => `- ${t.id}: ${t.mood}. Fits ${t.fits}.`).join('\n');
