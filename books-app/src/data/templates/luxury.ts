import type { BookElement, BookPage, MasterPage } from '../../types/bookstudio';
import {
  PREMIUM_PHOTOS,
  frame,
  T,
  RH,
  FOLIO,
  IMG,
  EMPTY,
  PORTRAIT,
  RECT,
  DOT,
  RULE,
  CHART,
  makeMaster,
  makePages,
  dims,
  designSystem,
} from './kit';
import type { Box, TextOpts, PhotoOpts, PremiumPhotoKey, PremiumSpec } from './kit';

/* Premium templates: Luxury & Premium Editorial (Books Phase 5, 30 Nov 2026). Five complete books, each its own layout
   system — page size, margins, grid, baseline, palette and a Google Fonts pairing — with one move each and everything
   else quiet:
     1  Luxury Lifestyle         240 × 320   DM Serif Display + DM Sans          chapters open on a photo in a capsule window
     2  Corporate Coffee Table   324 × 252   Urbanist + Noto Serif               a fixed horizon: photos above it, words below
     3  Minimal Editorial        196 × 256   Work Sans + EB Garamond + Plex Mono photos hung small in white; one page bleeds
     4  Brand Anniversary        264 × 264   Marcellus + Crimson Pro + Tenor     a champagne keyline frames every page
     5  Fashion & Photography    245 × 330   Italiana + Karla + Space Mono       huge look numbers straddle the photo's edge
   Every face set here is one the editor loads: fontEngine.loadGoogleFont asks Google for weights 300–700 and italics at
   400 and 600 only (Google sends the ones a family has), and DM Sans is never asked for, being preloaded by books.html
   at 400–600 with a 400 italic. So no 800s, no italics at other weights, and single-weight display faces at 400.
   Numbers that are page furniture (look, plate and chapter numbers, the anniversary numeral, key figures) are RH frames,
   so the manuscript is never poured into them. People and fashion photographs are empty frames on a quiet tint
   ("… — drop a photo here"); the sample photos stand in for places, rooms and objects only. */

const CATEGORY = 'Luxury & Premium Editorial' as const;
const WHITE = '#FFFFFF';
const B = 3;

const r2 = (n: number) => Math.round(n * 100) / 100;

/** a photo with rounded ends (corner radius half its width): a capsule, like an arched window */
function CAPSULE(key: string, name: string, box: Box, photo: PremiumPhotoKey, o: PhotoOpts): BookElement {
  const el = IMG(key, name, box, photo, o);
  el.image = { ...el.image!, borderRadiusMm: r2(Math.min(box[2], box[3]) / 2) };
  return el;
}

/** an outlined shape (no fill): a small mark */
function OUTLINE(key: string, name: string, box: Box, stroke: string, weightMm: number, radiusMm: number): BookElement {
  return frame(key, name, 'shape', box, {
    shape: { shapeKind: 'rectangle', fill: 'transparent', stroke, strokeWidthMm: weightMm, cornerRadiusMm: radiusMm },
  });
}

/**
 * One photograph run across a spread: each page's frame covers the page and its bleed, and the focal points are set so
 * the two halves meet at the gutter (cover fit, then the zoom about the frame's centre, as BookCanvas and the PDF's
 * imagePlacement place a photo). The right half's crop sits one page width (in the photo's own scale) to the right of
 * the left half's, which the crop can move only as far as the photo is wider than its frame: so the zoom is raised to
 * the least that allows it, and the spread's middle (`centre`, per cent of the photo's width) is kept where it can be.
 */
function spreadHalves(W: number, H: number, photo: PremiumPhotoKey, o: { zoom: number; centre: number; fy: number; alt: string }): [BookElement, BookElement] {
  const fw = W + 2 * B;
  const fh = H + 2 * B;
  const p = PREMIUM_PHOTOS[photo];
  const s = Math.max(fw / p.widthPx, fh / p.heightPx);
  const dw = p.widthPx * s;
  const slack = dw - fw;
  const zoom = Math.max(o.zoom, Math.ceil((W / slack) * 100) / 100);
  const shift = W / zoom;
  const ox = Math.min(slack - shift, Math.max(0, (dw * o.centre) / 100 - fw / 2 - shift / 2));
  const fx = (v: number) => Math.min(100, Math.max(0, Math.round((v / slack) * 10000) / 100));
  return [
    IMG('photo', 'Spread photograph, left half', [-B, -B, fw, fh], photo, { alt: o.alt, fx: fx(ox), fy: o.fy, zoom }),
    IMG('photo', 'Spread photograph, right half', [-B, -B, fw, fh], photo, { alt: o.alt, fx: fx(ox + shift), fy: o.fy, zoom }),
  ];
}

/* =====================================================================================================================
   1  LUXURY LIFESTYLE — 240 × 320 mm (3 : 4, the shape of a portrait photograph). DM Serif Display and DM Sans in bottle
      green and celadon on pale stone. Type is centred and quiet; the one move: the cover and every chapter open on a
      photograph framed in a tall capsule window, its ends fully rounded like an arched doorway, and a small capsule
      outline marks the title page, the quote and the back cover. Every other photo is square-cornered.
   ===================================================================================================================== */

const LL_ID = 'tpl_premium_luxury_lifestyle';
const LL = { W: 240, H: 320 };
const V = {
  paper: '#F2F1EC',
  surface: '#E3E2DA',
  ink: '#1C2620',
  muted: '#646E68',
  green: '#24432F',
  celadon: '#AFC3B4',
  mist: '#D9E1DA',
  serif: 'DM Serif Display',
  sans: 'DM Sans',
};
/* six columns of 29.17 mm with 5 mm gutters between 20 mm margins; text sits on the centred four */
const VCOL = (200 - 25) / 6;
const VX = (i: number) => r2(20 + i * (VCOL + 5));
const VS = (n: number) => r2(n * VCOL + (n - 1) * 5);

const vType = {
  rh: { font: V.sans, size: 7, weight: 500, color: V.muted, ls: 0.26, upper: true, align: 'center', valign: 'middle', lh: 1.2 } as TextOpts,
  folio: { font: V.sans, size: 7.5, color: V.muted, ls: 0.08, align: 'center', valign: 'middle', lh: 1.2 } as TextOpts,
  kicker: { font: V.sans, size: 7.5, weight: 500, color: V.green, ls: 0.24, upper: true, lh: 1.3 } as TextOpts,
  heading: { font: V.serif, size: 30, color: V.ink, lh: 1.08 } as TextOpts,
  stand: { font: V.serif, size: 14, color: V.muted, lh: 1.35 } as TextOpts,
  body: { font: V.sans, size: 9.5, color: V.ink, lh: 1.62 } as TextOpts,
  text: { font: V.sans, size: 10.5, color: V.ink, lh: 1.65 } as TextOpts,
  caption: { font: V.sans, size: 7.5, color: V.muted, lh: 1.5 } as TextOpts,
};
const C = 'center' as const;

const vRH = (text: string) => RH('rh', [20, 12, 200, 5], text, vType.rh);
const vFolio = (color = V.muted) => FOLIO([105, 300, 30, 5], { ...vType.folio, color });
const vMark = (stroke: string, y: number) => OUTLINE('mark', 'Capsule mark', [114, y, 12, 22], stroke, 0.35, 6);

function vTextFrames(c: { rh: string; kicker: string; heading: string; body: string; sign: string; signRole: string }): BookElement[] {
  return [
    vRH(c.rh),
    T('kicker', 'Section label', 'subheading', [20, 34, 200, 6], c.kicker, { ...vType.kicker, align: C }),
    T('heading', 'Heading', 'heading', [20, 43, 200, 28], c.heading, { ...vType.heading, align: C }),
    RULE('rule', 'Heading rule', [114, 73, 12], V.green, 0.35),
    T('body', 'Body text', 'body', [VX(1), 84, VS(4), 150], c.body, vType.text),
    T('sign', 'Signature', 'caption', [VX(1), 242, VS(4), 8], c.sign, { font: V.serif, size: 13, color: V.ink, lh: 1.2, align: C }),
    T('sign_role', 'Signature title', 'caption', [VX(1), 252, VS(4), 6], c.signRole, { ...vType.caption, align: C }),
    vFolio(),
  ];
}

function vOpenerFrames(c: { photo: PremiumPhotoKey; fx: number; fy: number; alt: string; kicker: string; title: string; intro: string }): BookElement[] {
  return [
    CAPSULE('photo', 'Chapter photograph (capsule window)', [45, 24, 150, 214], c.photo, { alt: c.alt, fx: c.fx, fy: c.fy }),
    T('kicker', 'Chapter number', 'subheading', [20, 247, 200, 6], c.kicker, { ...vType.kicker, align: C }),
    T('title', 'Chapter title', 'heading', [20, 255, 200, 16], c.title, { font: V.serif, size: 34, color: V.ink, lh: 1.0, align: C }),
    T('intro', 'Chapter introduction', 'body', [40, 274, 160, 18], c.intro, { font: V.sans, size: 9, color: V.muted, lh: 1.55, align: C }),
    vFolio(),
  ];
}

function vEssayFrames(c: { rh: string; kicker: string; heading: string; stand: string; body: string; quote: string }): BookElement[] {
  return [
    vRH(c.rh),
    T('kicker', 'Section label', 'subheading', [20, 30, 200, 6], c.kicker, vType.kicker),
    T('heading', 'Essay heading', 'heading', [20, 38, 170, 30], c.heading, { ...vType.heading, size: 28, lh: 1.05 }),
    T('stand', 'Standfirst', 'subheading', [20, 71, VS(4), 22], c.stand, vType.stand),
    RULE('rule', 'Essay rule', [20, 98, 200], V.ink, 0.2, 0.3),
    T('body', 'Body text (two columns)', 'body', [20, 106, 200, 132], c.body, { ...vType.body, size: 10.5, lh: 1.6, cols: 2, gap: 5 }),
    RULE('qrule', 'Pull quote rule', [20, 246, 200], V.ink, 0.2, 0.3),
    T('quote', 'Pull quote', 'quote', [20, 252, 170, 26], c.quote, { font: V.serif, size: 16, color: V.green, lh: 1.3 }),
    vFolio(),
  ];
}

function vGalleryFrames(c: {
  rh: string;
  photos: Array<{ photo: PremiumPhotoKey; fx: number; fy: number; zoom?: number; alt: string }>;
  caption: string;
}): BookElement[] {
  const [a, b, d] = c.photos;
  return [
    vRH(c.rh),
    IMG('photo1', 'Gallery photograph, tall', [20, 24, VS(4), 244], a.photo, { alt: a.alt, fx: a.fx, fy: a.fy, zoom: a.zoom }),
    IMG('photo2', 'Gallery photograph, top', [VX(4), 24, VS(2), 119.5], b.photo, { alt: b.alt, fx: b.fx, fy: b.fy, zoom: b.zoom }),
    IMG('photo3', 'Gallery photograph, bottom', [VX(4), 148.5, VS(2), 119.5], d.photo, { alt: d.alt, fx: d.fx, fy: d.fy, zoom: d.zoom }),
    T('caption', 'Gallery caption', 'caption', [20, 274, 200, 12], c.caption, vType.caption),
    vFolio(),
  ];
}

function vQuoteFrames(c: { quote: string; attribution: string }): BookElement[] {
  return [
    vMark(V.celadon, 96),
    T('quote', 'Quote', 'quote', [30, 126, 180, 72], c.quote, { font: V.serif, size: 28, color: WHITE, lh: 1.22, align: C, valign: 'middle' }),
    T('attrib', 'Attribution', 'caption', [30, 206, 180, 6], c.attribution, { ...vType.kicker, color: V.celadon, align: C }),
    vFolio(V.celadon),
  ];
}

const LL_TEXT = {
  intro:
    'This book is about living well: the rooms we come home to, the tables we gather around and the small rituals that make an ordinary day feel considered. It moves from the house to the garden and out to the places we go to rest, and it lets the photographs lead.\n\n' +
    'Replace this introduction with your own. Say who the book is for, what it sets out to show and how it came to be made: the homes and places you visited, the people who opened their doors and what you learned from them. If the book belongs to a hotel, a house or a brand, say so plainly here, in a sentence.\n\n' +
    'Keep the tone close to the photographs: calm, specific and unhurried. Name the details that matter, the light at a certain hour or a material worn smooth by hands, rather than describing luxury in general terms.\n\n' +
    'Close by telling the reader how the book is arranged: two chapters, a conversation with the host and a short note at the end. Three or four paragraphs are enough before the first chapter begins.',
  essay1:
    'Begin with a room you know well. Describe where the light comes from at the start of the day, how it moves across the floor and what it falls on by the afternoon. Readers trust a writer who notices things, and the best writing about homes is made of small, exact observations rather than adjectives.\n\n' +
    'Replace these paragraphs with your essay. A page like this holds about four hundred words in two columns; if your text runs longer, carry it on to the next page, where the column continues beside the photograph.\n\n' +
    'Say who lives here and how the house is used: where people eat, read, work and gather, and which rooms are kept quiet. Mention the materials, the stone, timber, linen and clay, and the people who made them, by name where you can. A room is easier to picture when the reader knows who sat in it this morning.\n\n' +
    'Describe one object closely rather than many in passing: a table made from a single board, a lamp that was moved from room to room until it found its place, a rug that has been mended twice. Small histories like these make a house feel lived in.\n\n' +
    'Close with a detail that stays with the reader: a chair by a window, a door left open to the garden, a table laid before the guests arrive.',
  essay2:
    'A garden is the part of a house that changes every week. Use this essay to walk the reader from the door to the far wall: what grows here, who looks after it and how the rooms open onto it in each season.\n\n' +
    'Replace these paragraphs with your own words. Describe the thresholds, the step down to the terrace, the gate, the path worn into the gravel, because that is where the house and the garden meet and where people tend to linger.\n\n' +
    'Name the plants the way the gardener does, and say why each was chosen: for shade in the hottest month, for scent by the kitchen door, for the colour it turns in the autumn. Readers who garden will look for these details; readers who do not will still enjoy them.\n\n' +
    'Follow the garden through a single day if you can: the first light on the terrace, the shade that moves across the lawn at noon, the lamps lit along the path at dusk. The photographs show the garden at one moment; the words can show it changing.\n\n' +
    'If the garden has a history, tell it plainly: who planted the oldest tree, what was here before and what the owners would still like to change. Four or five paragraphs are enough; the gallery before it does the rest.',
  imageLed:
    'The essay continues here, beside the photograph. Use this column for the last part of the story, or for a short note on the house: who designed it, when it was built and how it has changed since.\n\n' +
    'A photograph this large needs only a few words beside it. Say what the reader cannot see: the sound of the stair, the temperature of the stone, who climbs it first in the morning.\n\n' +
    'Keep the caption to the left for what the photograph shows and who took it. One or two lines are enough; the photograph does the rest.',
  closing:
    'Thank everyone who opened their homes and gardens for this book, and the photographers, writers and makers whose work fills its pages. Replace this note with your own: what you hope readers will take from these rooms, and where they can find the places and makers you visited.\n\n' +
    'Name the people behind the scenes as well: those who arranged the visits, styled the rooms, cooked for the photographs and checked every fact. A book like this is made by many hands, and most of them never appear in its pages.\n\n' +
    'If readers can visit any of the places in the book, say how: which houses open their doors, which gardens can be walked and which makers welcome visitors to their workshops.\n\n' +
    'A closing note can also look ahead, to the next season, the next house or the next book. Keep it short and warm; the last word belongs to the photographs.',
};

function buildLuxuryLifestyle(): { pages: BookPage[]; masters: MasterPage[] } {
  const { W, H } = LL;
  const masters = [
    makeMaster(LL_ID, 'm_text', 'A — Text page', 'editorial_text',
      'A centred label and heading over one column of text on the centred four columns, with a signature.', V.paper,
      vTextFrames({ rh: 'The Art of Living', kicker: 'Section label', heading: 'Heading', body: 'One column of text. Replace with your own words.\n\nA second paragraph continues here.', sign: 'Name', signRole: 'Title' })),
    makeMaster(LL_ID, 'm_opener', 'B — Chapter opener', 'chapter_opener',
      'A tall capsule window holding the chapter\'s photograph, then its number, title and a two-line introduction.', V.paper,
      vOpenerFrames({ photo: 'pavilion', fx: 42, fy: 50, alt: 'A long corridor of stone and timber', kicker: 'Chapter', title: 'Chapter title', intro: 'Two sentences on what this chapter shows. Replace with your own words.' })),
    makeMaster(LL_ID, 'm_essay', 'C — Essay', 'two_column',
      'A label, heading and standfirst, two columns of text and a pull quote in green at the foot.', V.paper,
      vEssayFrames({ rh: 'Chapter name', kicker: 'Chapter name', heading: 'Essay heading', stand: 'A standfirst of one or two sentences.', body: 'Two columns of text. Replace with your own words.', quote: '“A line from the essay.”' })),
    makeMaster(LL_ID, 'm_gallery', 'D — Gallery', 'image_gallery',
      'One tall photograph beside two stacked ones, square-cornered, with one caption line.', V.paper,
      vGalleryFrames({
        rh: 'Gallery',
        photos: [
          { photo: 'sculpture', fx: 62, fy: 52, alt: 'A stone sculpture on a plinth in a white gallery' },
          { photo: 'stair', fx: 52, fy: 30, alt: 'A spiral stair under a round skylight' },
          { photo: 'interior', fx: 46, fy: 80, zoom: 1.6, alt: 'A stone table between two curved chairs' },
        ],
        caption: 'Left: the gallery. Right, above: the stair hall; below: the salon. Replace with your own photographs.',
      })),
    makeMaster(LL_ID, 'm_quote', 'E — Quote', 'quote_page',
      'A full green page holding one line set large in white, under a small capsule mark.', V.green,
      vQuoteFrames({ quote: '“One line, set large.”', attribution: 'Name, on the subject of the quote' })),
  ];
  const [mText, mOpener, mEssay, mGallery, mQuote] = masters;

  const entry = (i: number, y: number, kicker: string, title: string, page: string): BookElement[] => [
    T(`e${i}_k`, `Entry ${i} label`, 'subheading', [20, y, 200, 5], kicker, { ...vType.kicker, size: 7, align: C }),
    T(`e${i}_t`, `Entry ${i} title`, 'heading', [20, y + 7, 200, 12], title, { font: V.serif, size: 22, color: V.ink, lh: 1.1, align: C }),
    T(`e${i}_p`, `Entry ${i} page`, 'caption', [20, y + 21, 200, 5], page, { ...vType.caption, size: 8, align: C }),
  ];
  const [spreadL, spreadR] = spreadHalves(W, H, 'alpine', { zoom: 1, centre: 50, fy: 50, alt: 'A stone house above a sea of cloud, mountains beyond' });

  const pages = makePages(LL_ID, [
    {
      key: 'p01', label: 'Front cover', role: 'front_cover', bg: V.green, chapterId: 'ch_open',
      els: [
        T('brand', 'Brand name', 'subheading', [20, 20, 200, 6], 'Brand name', { ...vType.kicker, color: V.celadon, align: C }),
        CAPSULE('photo', 'Cover photograph (capsule window)', [56, 34, 128, 204], 'interior', { alt: 'A quiet salon with tall arched windows', fx: 50, fy: 62 }),
        T('title', 'Book title', 'display', [20, 246, 200, 34], 'The Art\nof Living', { font: V.serif, size: 40, color: WHITE, lh: 0.98, align: C }),
        RULE('rule', 'Cover rule', [114, 284, 12], V.celadon, 0.35),
        T('sub', 'Subtitle', 'subheading', [20, 289, 200, 6], 'Homes, tables and quiet rituals', { ...vType.kicker, color: V.celadon, align: C }),
      ],
    },
    {
      key: 'p02', label: 'Frontispiece', role: 'full_bleed_image', bg: V.paper, chapterId: 'ch_open',
      els: [IMG('photo', 'Frontispiece photograph', [-B, -B, W + 2 * B, H + 2 * B], 'sanctuary', { alt: 'A timber pavilion in a misty forest at dawn', fx: 50, fy: 55 })],
    },
    {
      key: 'p03', label: 'Title page', role: 'title_page', bg: V.paper, chapterId: 'ch_open',
      els: [
        vMark(V.green, 88),
        T('title', 'Book title', 'display', [20, 122, 200, 18], 'The Art of Living', { font: V.serif, size: 34, color: V.ink, lh: 1.05, align: C }),
        T('sub', 'Subtitle', 'subheading', [20, 144, 200, 8], 'Homes, tables and quiet rituals', { ...vType.stand, align: C }),
        RULE('rule', 'Title rule', [114, 160, 12], V.green, 0.35),
        T('editor', 'Editor', 'caption', [20, 166, 200, 6], 'Edited by Editor name', { font: V.sans, size: 8.5, color: V.ink, lh: 1.3, align: C }),
        T('publisher', 'Publisher', 'caption', [20, 284, 200, 6], 'Brand name', { ...vType.kicker, color: V.muted, align: C }),
      ],
    },
    {
      key: 'p04', label: 'Copyright', role: 'copyright', bg: V.paper, chapterId: 'ch_open',
      els: [
        T('colophon', 'Copyright and colophon', 'caption', [20, 200, 120, 90],
          'The Art of Living\nPublished by Brand name, City\n\nText © the authors and Brand name. Photographs © Photographer name and the photographers credited. All rights reserved. No part of this book may be reproduced without written permission from the publisher.\n\nSet in DM Serif Display and DM Sans.\nISBN to be added',
          { ...vType.caption, lh: 1.6, valign: 'bottom' }),
      ],
    },
    {
      key: 'p05', label: 'Contents', role: 'table_of_contents', bg: V.paper, chapterId: 'ch_open',
      els: [
        vRH('The Art of Living'),
        T('heading', 'Heading', 'heading', [20, 34, 200, 16], 'Contents', { ...vType.heading, align: C }),
        RULE('rule', 'Heading rule', [114, 54, 12], V.green, 0.35),
        ...entry(1, 68, 'Opening', 'Introduction', 'Page 6'),
        ...entry(2, 108, 'Chapter one', 'At Home', 'Page 7'),
        ...entry(3, 148, 'Chapter two', 'Gardens & Thresholds', 'Page 12'),
        ...entry(4, 188, 'In conversation', 'Host name', 'Page 15'),
        ...entry(5, 228, 'Closing', 'A closing note', 'Page 17'),
        vFolio(),
      ],
    },
    {
      key: 'p06', label: 'Introduction', role: 'introduction', bg: V.paper, chapterId: 'ch_open', master: mText,
      els: vTextFrames({ rh: 'The Art of Living', kicker: 'Introduction', heading: 'A slower way\nof living', body: LL_TEXT.intro, sign: 'Editor name', signRole: 'Editor, The Art of Living' }),
    },
    {
      key: 'p07', label: 'Chapter one', role: 'chapter_opener', bg: V.paper, chapterId: 'ch_home', master: mOpener,
      els: vOpenerFrames({
        photo: 'pavilion', fx: 42, fy: 50, alt: 'A long corridor of stone and timber in morning light',
        kicker: 'Chapter one', title: 'At Home',
        intro: 'Rooms arranged for light, for quiet and for the people who gather in them. Replace this with two sentences on what the chapter shows.',
      }),
    },
    {
      key: 'p08', label: 'Essay', role: 'two_column', bg: V.paper, chapterId: 'ch_home', master: mEssay,
      els: vEssayFrames({
        rh: 'At Home', kicker: 'At Home', heading: 'Rooms that keep\nthe light',
        stand: 'A standfirst of one or two sentences: what this essay is about, and why it opens the chapter.',
        body: LL_TEXT.essay1,
        quote: '“Choose the line from the essay a reader should remember, and set it here.”',
      }),
    },
    {
      key: 'p09', label: 'Photograph with text', role: 'image_led', bg: V.paper, chapterId: 'ch_home',
      els: [
        IMG('photo', 'Photograph', [-B, -B, W + 2 * B, 210], 'stair', { alt: 'A spiral stair rising to a round skylight', fx: 50, fy: 42 }),
        T('caption', 'Photograph caption', 'caption', [20, 214, VS(2), 40], 'The stair hall, mid-morning. Replace with what the photograph shows. Photograph by Photographer name.', vType.caption),
        T('body', 'Body text', 'body', [VX(2), 214, VS(4), 76], LL_TEXT.imageLed, vType.text),
        vFolio(),
      ],
    },
    {
      key: 'p10', label: 'Spread, left', role: 'full_bleed_image', bg: V.paper, chapterId: 'ch_home',
      els: [spreadL],
    },
    {
      key: 'p11', label: 'Spread, right', role: 'full_bleed_image', bg: V.paper, chapterId: 'ch_home',
      els: [
        spreadR,
        T('caption', 'Spread caption', 'caption', [100, 293, 120, 6], 'A house above the clouds. Photograph by Photographer name.', { ...vType.caption, color: WHITE, align: 'right' }),
      ],
    },
    {
      key: 'p12', label: 'Chapter two', role: 'chapter_opener', bg: V.paper, chapterId: 'ch_garden', master: mOpener,
      els: vOpenerFrames({
        photo: 'doorway', fx: 50, fy: 58, alt: 'An open doorway onto a moss garden and a stepping-stone path',
        kicker: 'Chapter two', title: 'Gardens & Thresholds',
        intro: 'Where the house opens to the garden, and the paths, gates and terraces in between. Replace with two sentences of your own.',
      }),
    },
    {
      key: 'p13', label: 'Gallery', role: 'image_gallery', bg: V.paper, chapterId: 'ch_garden', master: mGallery,
      els: vGalleryFrames({
        rh: 'Gardens & Thresholds',
        photos: [
          { photo: 'sculpture', fx: 62, fy: 52, alt: 'A stone sculpture on a plinth in a white gallery' },
          { photo: 'courtyard', fx: 88, fy: 38, alt: 'An olive tree in a concrete courtyard' },
          { photo: 'interior', fx: 46, fy: 80, zoom: 1.6, alt: 'A stone table between two curved chairs' },
        ],
        caption: 'Left: the garden room. Right, above: the olive courtyard; below: the salon. Replace with your own photographs and their captions.',
      }),
    },
    {
      key: 'p14', label: 'Essay', role: 'two_column', bg: V.paper, chapterId: 'ch_garden', master: mEssay,
      els: vEssayFrames({
        rh: 'Gardens & Thresholds', kicker: 'Gardens & Thresholds', heading: 'Where the house\nmeets the garden',
        stand: 'A standfirst of one or two sentences on the garden and the people who look after it.',
        body: LL_TEXT.essay2,
        quote: '“A garden is the one room of the house that is never finished.”',
      }),
    },
    {
      key: 'p15', label: 'In conversation', role: 'interview', bg: V.paper, chapterId: 'ch_close',
      els: [
        vRH('In conversation'),
        ...PORTRAIT('portrait', [20, 26, 72, 96], V.mist, 'Portrait of the host'),
        T('kicker', 'Interview label', 'subheading', [100, 26, 120, 6], 'In conversation', vType.kicker),
        T('name', 'Host name', 'heading', [100, 34, 120, 26], 'Host name', { font: V.serif, size: 30, color: V.ink, lh: 1.0 }),
        T('role', 'Host title', 'caption', [100, 62, 120, 6], 'Founder, Brand name', { font: V.sans, size: 8.5, color: V.muted, lh: 1.3 }),
        T('intro', 'Interview introduction', 'body', [100, 74, 120, 48],
          'We spoke in the kitchen of the family house, between lunch and the evening\'s guests. Replace this with two sentences on where you met and what you wanted to ask.',
          { font: V.serif, size: 13, color: V.ink, lh: 1.4 }),
        RULE('rule', 'Interview rule', [20, 131, 200], V.ink, 0.2, 0.3),
        T('q1', 'Question 1', 'subheading', [20, 139, 200, 8], 'What makes a room feel lived in?', { font: V.serif, size: 13, color: V.green, lh: 1.2 }),
        T('a1', 'Answer 1', 'body', [20, 149, 200, 40],
          'Replace this with the host\'s own words. Keep the rhythm of speech: a short answer, an aside, the moment they stopped to think. An answer of about a hundred words reads well here, in two columns under the question. Edit lightly, so it still sounds like the person who said it, and keep the details only they could give: the room they mean, the hour of the day, the person who taught them.',
          { ...vType.body, size: 10, lh: 1.6, cols: 2, gap: 5 }),
        T('q2', 'Question 2', 'subheading', [20, 194, 200, 8], 'Which object in the house would you save first?', { font: V.serif, size: 13, color: V.green, lh: 1.2 }),
        T('a2', 'Answer 2', 'body', [20, 204, 200, 38],
          'A good answer names one real thing and the story behind it: who made it, where it came from and why it matters. Leave out brands and prices; the reader wants the reason, not the receipt. Cut anything that only repeats the question, and keep the moment the answer surprised you.',
          { ...vType.body, size: 10, lh: 1.6, cols: 2, gap: 5 }),
        T('q3', 'Question 3', 'subheading', [20, 247, 200, 8], 'How do you spend a slow Sunday?', { font: V.serif, size: 13, color: V.green, lh: 1.2 }),
        T('a3', 'Answer 3', 'body', [20, 257, 200, 30],
          'Close on an answer that looks outward: a walk, a meal, a ritual the reader could borrow. Short answers land well at the foot of the page, and a plain one is often the most memorable: what is cooked, who comes, which window is opened first.',
          { ...vType.body, size: 10, lh: 1.6, cols: 2, gap: 5 }),
        vFolio(),
      ],
    },
    {
      key: 'p16', label: 'Quote', role: 'quote_page', bg: V.green, chapterId: 'ch_close', master: mQuote,
      els: vQuoteFrames({
        quote: '“Choose one line from the conversation that holds the whole house in a sentence, and set it here.”',
        attribution: 'Host name, in conversation',
      }),
    },
    {
      key: 'p17', label: 'A closing note', role: 'closing_page', bg: V.paper, chapterId: 'ch_close', master: mText,
      els: vTextFrames({ rh: 'The Art of Living', kicker: 'Closing', heading: 'A closing note', body: LL_TEXT.closing, sign: 'Editor name', signRole: 'Editor, The Art of Living' }),
    },
    {
      key: 'p18', label: 'Back cover', role: 'back_cover', bg: V.green, chapterId: 'ch_close',
      els: [
        vMark(V.celadon, 60),
        T('title', 'Book title', 'heading', [20, 92, 200, 14], 'The Art of Living', { font: V.serif, size: 24, color: WHITE, lh: 1.1, align: C }),
        T('blurb', 'Back cover text', 'body', [50, 112, 140, 30],
          'A book about homes, gardens and the places we go to rest, and the people who make them feel like home.',
          { font: V.sans, size: 9.5, color: V.celadon, lh: 1.55, align: C }),
        T('publisher', 'Publisher', 'caption', [20, 262, 120, 12], 'Brand name\nWebsite address', { font: V.sans, size: 8, color: V.celadon, lh: 1.5 }),
        RECT('barcode', 'Barcode area', [170, 256, 50, 28], WHITE),
        T('barcode_note', 'Barcode note', 'caption', [170, 286, 50, 5], 'ISBN barcode', { ...vType.caption, color: V.celadon, align: C }),
      ],
    },
  ]);
  return { pages, masters };
}

const LUXURY_LIFESTYLE: PremiumSpec = {
  id: LL_ID,
  name: 'Luxury Lifestyle',
  category: CATEGORY,
  description:
    'A lifestyle book of homes, gardens and retreats: chapters that open on a photograph in a tall capsule window, centred essays with a pull quote, a gallery, a conversation with the host and a full-bleed spread.',
  tagline: 'Homes, gardens and retreats, each chapter opening on a photograph in an arched capsule window.',
  signature: 'The cover and every chapter open on a photograph framed in a tall capsule window, like an arched doorway.',
  tags: ['lifestyle', 'homes', 'interiors', 'hospitality', 'luxury', 'premium'],
  documentKind: 'book',
  coverImage: PREMIUM_PHOTOS.interior.url,
  dimensions: dims(LL.W, LL.H, { top: 24, bottom: 30, inner: 20, outer: 20 }, 6, 5, 5.8, 'Luxury Lifestyle 240 × 320'),
  designSystem: designSystem({
    name: 'Luxury Lifestyle',
    paper: V.paper,
    surface: V.surface,
    ink: V.ink,
    mutedInk: V.muted,
    accent: V.green,
    secondary: V.celadon,
    extra: [V.mist, WHITE],
    display: V.serif,
    heading: V.serif,
    body: V.sans,
    caption: V.sans,
    quote: V.serif,
    numerical: V.sans,
    scale: { displayPt: 40, headingPt: 30, subheadingPt: 14, bodyPt: 9.5, captionPt: 7.5, quotePt: 28, folioPt: 7.5 },
    minBodyPt: 9,
    baselineMm: 5.8,
    margins: { top: 24, bottom: 30, inner: 20, outer: 20 },
    columns: 6,
    gutterMm: 5,
  }),
  chapters: [
    { id: 'ch_open', number: 1, title: 'Opening', subtitle: 'Cover, title, contents and introduction', orderIndex: 0 },
    { id: 'ch_home', number: 2, title: 'Chapter one: At Home', orderIndex: 1 },
    { id: 'ch_garden', number: 3, title: 'Chapter two: Gardens & Thresholds', orderIndex: 2 },
    { id: 'ch_close', number: 4, title: 'In conversation and closing', orderIndex: 3 },
  ],
  print: { bindingType: 'smyth_hardcover', paperStockName: '170 gsm matt coated', coverBoardCaliperMm: 2.5, exportSpreads: true },
  showcase: [[0], [5, 6], [9, 10]],
  build: buildLuxuryLifestyle,
};

/* =====================================================================================================================
   2  CORPORATE COFFEE TABLE — 324 × 252 mm landscape. Urbanist and Noto Serif in graphite and cobalt on cool white. The
      one move: a fixed horizon. A cobalt line crosses every page at the same height, 154 mm down; photographs sit above
      it, words below it, headings and key figures stand on it, and the milestones are dots along it. Across a spread the
      two lines meet as one. Eight columns of 30.75 mm; body text in four columns of two.
   ===================================================================================================================== */

const CC_ID = 'tpl_premium_corporate_coffee_table';
const CC = { W: 324, H: 252 };
const K = {
  paper: '#F5F5F2',
  surface: '#E6E7E3',
  ink: '#1A1C21',
  muted: '#656A72',
  cobalt: '#2B44C9',
  pale: '#C9D0F1',
  urbanist: 'Urbanist',
  noto: 'Noto Serif',
};
const KX = (i: number) => r2(18 + i * 36.75);
const KS = (n: number) => r2(36.75 * n - 6);
const HZ = 154;

const kType = {
  rh: { font: K.urbanist, size: 7, weight: 500, color: K.muted, ls: 0.16, upper: true, lh: 1.2 } as TextOpts,
  folio: { font: K.urbanist, size: 7.5, weight: 500, color: K.muted, align: 'center', valign: 'middle', lh: 1.2 } as TextOpts,
  kicker: { font: K.urbanist, size: 7.5, weight: 600, color: K.cobalt, ls: 0.14, upper: true, lh: 1.3 } as TextOpts,
  heading: { font: K.urbanist, size: 30, weight: 300, color: K.ink, lh: 1.06, valign: 'bottom' } as TextOpts,
  body: { font: K.noto, size: 9.5, color: K.ink, lh: 1.5 } as TextOpts,
  stand: { font: K.noto, size: 11, italic: true, color: K.ink, lh: 1.4 } as TextOpts,
  caption: { font: K.urbanist, size: 7.5, color: K.muted, lh: 1.5 } as TextOpts,
};

const kHorizon = (stroke = K.cobalt, opacity = 1) => RULE('horizon', 'The horizon', [18, HZ - 0.5, 288], stroke, 0.5, opacity);
const kRH = (text: string) => RH('rh', [18, HZ + 2.5, KS(5), 4.5], text, kType.rh);
const kFolio = (color = K.muted) => FOLIO([147, 236, 30, 5], { ...kType.folio, color });

function kTextFrames(c: { rh: string; heading: string; body: string }): BookElement[] {
  return [
    T('heading', 'Heading (on the horizon)', 'heading', [18, 60, KS(5), 90], c.heading, kType.heading),
    kHorizon(),
    kRH(c.rh),
    T('body', 'Body text (four columns)', 'body', [18, 163, 288, 63], c.body, { ...kType.body, cols: 4, gap: 6 }),
    kFolio(),
  ];
}

function kOpenerFrames(c: { photo: PremiumPhotoKey; fx: number; fy: number; alt: string; num: string; title: string; intro: string }): BookElement[] {
  return [
    IMG('photo', 'Chapter photograph (above the horizon)', [-B, -B, CC.W + 2 * B, HZ - 4 + B], c.photo, { alt: c.alt, fx: c.fx, fy: c.fy }),
    kHorizon(),
    T('num', 'Chapter number', 'subheading', [18, 163, KS(3), 6], c.num, kType.kicker),
    T('title', 'Chapter title', 'heading', [18, 171, KS(5), 32], c.title, { ...kType.heading, valign: 'top' }),
    T('intro', 'Chapter introduction', 'body', [KX(5), 163, KS(3), 40], c.intro, { font: K.noto, size: 10.5, color: K.ink, lh: 1.45 }),
    kFolio(),
  ];
}

type KPhoto = { photo: PremiumPhotoKey; fx: number; fy: number; zoom?: number; alt: string };

function kEssayFrames(c: { rh: string; photos: [KPhoto, KPhoto]; heading: string; caption: string; body: string }): BookElement[] {
  const [a, b] = c.photos;
  return [
    IMG('photo1', 'Photograph, left', [18, 16, KS(4), 134], a.photo, { alt: a.alt, fx: a.fx, fy: a.fy, zoom: a.zoom }),
    IMG('photo2', 'Photograph, right', [KX(4), 16, KS(4), 134], b.photo, { alt: b.alt, fx: b.fx, fy: b.fy, zoom: b.zoom }),
    kHorizon(),
    kRH(c.rh),
    T('heading', 'Heading', 'heading', [18, 163, KS(2), 30], c.heading, { font: K.urbanist, size: 18, weight: 300, color: K.ink, lh: 1.15 }),
    T('caption', 'Photograph captions', 'caption', [18, 198, KS(2), 28], c.caption, kType.caption),
    T('body', 'Body text (three columns)', 'body', [KX(2), 163, KS(6), 63], c.body, { ...kType.body, cols: 3, gap: 6 }),
    kFolio(),
  ];
}

function kGalleryFrames(c: { rh: string; photos: [KPhoto, KPhoto, KPhoto]; caps: [string, string, string]; heading: string }): BookElement[] {
  const [a, b, d] = c.photos;
  return [
    IMG('photo1', 'Gallery photograph, large', [18, 16, KS(4), 134], a.photo, { alt: a.alt, fx: a.fx, fy: a.fy, zoom: a.zoom }),
    IMG('photo2', 'Gallery photograph, middle', [KX(4), 16, KS(2), 134], b.photo, { alt: b.alt, fx: b.fx, fy: b.fy, zoom: b.zoom }),
    IMG('photo3', 'Gallery photograph, right', [KX(6), 16, KS(2), 134], d.photo, { alt: d.alt, fx: d.fx, fy: d.fy, zoom: d.zoom }),
    kHorizon(),
    kRH(c.rh),
    T('heading', 'Gallery heading', 'heading', [18, 163, KS(2), 40], c.heading, { font: K.urbanist, size: 18, weight: 300, color: K.ink, lh: 1.15 }),
    T('cap1', 'Caption 1', 'caption', [KX(2), 163, KS(2), 24], c.caps[0], kType.caption),
    T('cap2', 'Caption 2', 'caption', [KX(4), 163, KS(2), 24], c.caps[1], kType.caption),
    T('cap3', 'Caption 3', 'caption', [KX(6), 163, KS(2), 24], c.caps[2], kType.caption),
    kFolio(),
  ];
}

function kFiguresFrames(c: { rh: string; heading: string; stand: string; figures: Array<[string, string]> }): BookElement[] {
  const out: BookElement[] = [
    T('heading', 'Heading', 'heading', [18, 16, KS(5), 28], c.heading, { font: K.urbanist, size: 24, weight: 300, color: K.ink, lh: 1.1 }),
    T('stand', 'Introduction', 'subheading', [18, 46, KS(4), 22], c.stand, kType.stand),
  ];
  c.figures.forEach(([value], i) => {
    out.push(RH(`fig${i + 1}`, [KX(2 * i), 88, KS(2), 62], value, { font: K.urbanist, size: 54, weight: 300, color: K.cobalt, lh: 1.0, valign: 'bottom' }, `Figure ${i + 1}`));
  });
  out.push(kHorizon(), kRH(c.rh));
  c.figures.forEach(([, label], i) => {
    out.push(T(`label${i + 1}`, `Figure ${i + 1} label`, 'caption', [KX(2 * i), 163, KS(2), 24], label, { font: K.noto, size: 10, color: K.ink, lh: 1.4 }));
  });
  out.push(T('note', 'Sample note', 'caption', [18, 214, 288, 6], 'Sample figures — replace with your own data before printing.', kType.caption));
  out.push(kFolio());
  return out;
}

const CC_TEXT = {
  foreword:
    'Replace this with a message from the chair or the chief executive: why the company made this book, and what it hopes readers will take from it. A coffee table book is not an annual report; it can be personal, and it can say what the numbers leave out.\n\n' +
    'Describe the company in a few plain sentences: what it makes or does, for whom, and where. Name the places and the people the book visits, and say why they were chosen.\n\n' +
    'Thank the people who made the book possible: the teams who opened their doors, the photographers and writers, and the customers and partners who appear in its pages.\n\n' +
    'Say what has changed since the company began, and what has stayed the same. A reader who knows the company only by its name will want to know what it is like from the inside.\n\n' +
    'Close with a sentence about what comes next. The last chapter looks ahead, so this message can point to it.',
  essay:
    'Tell the story of how the company began in plain, specific sentences: who started it, where, and what they set out to make. Readers remember a name, a street and a first order far better than a mission statement.\n\n' +
    'Replace these paragraphs with your own history. Say what changed in the first years, which decisions shaped the company and who made them.\n\n' +
    'Quote the people who were there, in their own words, and say who they are the first time they speak. Where memories differ, give both.\n\n' +
    'The photographs above can show the first site, an early product or the place today. Say in the caption where and when each was taken.',
  closing:
    'End the book by looking ahead. Replace this with the company\'s plans in plain words: what it will make, where it will grow and what it wants to change in the next ten years.\n\n' +
    'Be specific where you can, and honest about what is still undecided. A short list of commitments, each with a date, is more convincing than a page of ambitions.\n\n' +
    'Say who will carry the work on: the teams, the new sites and the people joining now. A coffee table book outlives the year it was made in, so write for a reader who opens it in ten years\' time.\n\n' +
    'Thank the reader for spending time with the book, and say where they can learn more about the company, its people and its places.',
};

function buildCorporate(): { pages: BookPage[]; masters: MasterPage[] } {
  const { W, H } = CC;
  const figures: Array<[string, string]> = [
    ['120', 'Countries where our products are sold'],
    ['40', 'Sites where we make and build'],
    ['15k', 'People who work with us'],
    ['85%', 'Of our energy from renewable sources'],
  ];
  const essayPhotos: [KPhoto, KPhoto] = [
    { photo: 'doorway', fx: 50, fy: 55, alt: 'A garden doorway and a stepping-stone path' },
    { photo: 'interior', fx: 50, fy: 62, alt: 'A salon with arched windows' },
  ];
  const galleryPhotos: [KPhoto, KPhoto, KPhoto] = [
    { photo: 'sculpture', fx: 64, fy: 55, alt: 'A stone sculpture in a white gallery' },
    { photo: 'pavilion', fx: 86, fy: 50, zoom: 1.3, alt: 'Timber fins along a stone corridor' },
    { photo: 'craft', fx: 22, fy: 70, zoom: 2.2, alt: 'Glazed clay vessels on a worn workshop table' },
  ];
  const masters = [
    makeMaster(CC_ID, 'm_text', 'A — Text page', 'editorial_text',
      'A heading standing on the horizon, open space above it, and four columns of text below.', K.paper,
      kTextFrames({ rh: 'A Portrait of the Company', heading: 'Heading', body: 'Four columns of text. Replace with your own words.' })),
    makeMaster(CC_ID, 'm_opener', 'B — Chapter opener', 'chapter_opener',
      'A photograph bleeding to the top and sides down to the horizon; the chapter\'s number, title and introduction below it.', K.paper,
      kOpenerFrames({ photo: 'sanctuary', fx: 50, fy: 62, alt: 'A timber pavilion in a misty forest', num: 'Chapter', title: 'Chapter title', intro: 'Two or three sentences on what this chapter covers. Replace with your own words.' })),
    makeMaster(CC_ID, 'm_essay', 'C — Essay with photographs', 'two_column',
      'Two photographs side by side above the horizon; a heading, captions and three columns of text below.', K.paper,
      kEssayFrames({ rh: 'Chapter name', photos: essayPhotos, heading: 'Heading', caption: 'Captions for the two photographs.', body: 'Three columns of text. Replace with your own words.' })),
    makeMaster(CC_ID, 'm_gallery', 'D — Gallery', 'image_gallery',
      'One large and two narrow photographs above the horizon; a heading and a caption under each below it.', K.paper,
      kGalleryFrames({ rh: 'Gallery', photos: galleryPhotos, caps: ['Caption.', 'Caption.', 'Caption.'], heading: 'Heading' })),
    makeMaster(CC_ID, 'm_figures', 'E — Figures', 'infographic',
      'Four key figures standing on the horizon, each with its label below; a heading and a line of introduction above.', K.paper,
      kFiguresFrames({ rh: 'In figures', heading: 'Heading', stand: 'A line of introduction.', figures })),
  ];
  const [mText, mOpener, mEssay, mGallery, mFigures] = masters;

  const entry = (i: number, x: number, y: number, num: string, title: string, page: string): BookElement[] => [
    T(`e${i}_n`, `Entry ${i} number`, 'subheading', [x, y, KS(2), 5], num, kType.kicker),
    T(`e${i}_t`, `Entry ${i} title`, 'body', [x, y + 6, KS(2), 8], title, { font: K.noto, size: 11.5, color: K.ink, lh: 1.25 }),
    T(`e${i}_p`, `Entry ${i} page`, 'caption', [x, y + 16, KS(2), 5], page, kType.caption),
  ];
  const voice = (i: number, x: number, quote: string): BookElement[] => [
    ...PORTRAIT(`v${i}`, [x, 16, 92, 134], K.surface, `Portrait of colleague ${i}`),
    T(`v${i}_name`, `Colleague ${i} name`, 'heading', [x, 163, 92, 6], 'Name', { font: K.urbanist, size: 9.5, weight: 600, color: K.ink, lh: 1.2 }),
    T(`v${i}_role`, `Colleague ${i} role`, 'caption', [x, 170, 92, 6], 'Role, Site name', kType.caption),
    T(`v${i}_quote`, `Colleague ${i} words`, 'quote', [x, 179, 92, 46], quote, { font: K.noto, size: 10.5, italic: true, color: K.ink, lh: 1.45 }),
  ];
  const milestone = (i: number, year: string, title: string, text: string): BookElement[] => [
    T(`year${i}`, `Milestone ${i} year`, 'heading', [KX(2 * (i - 1)), 112, KS(2), 38], year, { font: K.urbanist, size: 30, weight: 300, color: K.cobalt, lh: 1.0, valign: 'bottom' }),
    DOT(`dot${i}`, `Milestone ${i} marker`, [KX(2 * (i - 1)), HZ - 1.5, 3, 3], K.cobalt),
    T(`title${i}`, `Milestone ${i} title`, 'subheading', [KX(2 * (i - 1)), 163, KS(2), 6], title, { font: K.urbanist, size: 8.5, weight: 600, color: K.ink, lh: 1.3 }),
    T(`text${i}`, `Milestone ${i} text`, 'body', [KX(2 * (i - 1)), 171, KS(2), 52], text, kType.body),
  ];
  const [spreadL, spreadR] = spreadHalves(W, H, 'alpine', { zoom: 1, centre: 50, fy: 52, alt: 'A stone house above a sea of cloud, mountains beyond' });
  const mtext = 'One or two sentences on the moment, who was there and why it mattered. Replace with your own milestone.';

  const pages = makePages(CC_ID, [
    {
      key: 'p01', label: 'Front cover', role: 'front_cover', bg: K.ink, chapterId: 'ch_open',
      els: [
        IMG('photo', 'Cover photograph (above the horizon)', [-B, -B, W + 2 * B, HZ - 4 + B], 'pavilion', { alt: 'Light falling along a corridor of stone and timber', fx: 50, fy: 50 }),
        kHorizon(K.pale),
        T('company', 'Company name', 'subheading', [18, 163, KS(3), 6], 'Company name', { ...kType.kicker, color: K.pale }),
        T('title', 'Book title', 'display', [18, 171, KS(5), 40], 'A Portrait of\nthe Company', { font: K.urbanist, size: 32, weight: 300, color: WHITE, lh: 1.04 }),
        T('sub', 'Subtitle', 'subheading', [KX(5), 163, KS(3), 30], 'The places, people and work that make the company what it is', { ...kType.stand, size: 12, color: K.pale }),
        T('edition', 'Edition', 'caption', [KX(5), 214, KS(3), 6], 'First edition', { ...kType.rh, color: K.pale }),
      ],
    },
    {
      key: 'p02', label: 'Frontispiece', role: 'full_bleed_image', bg: K.paper, chapterId: 'ch_open',
      els: [IMG('photo', 'Frontispiece photograph', [-B, -B, W + 2 * B, H + 2 * B], 'stair', { alt: 'A spiral concrete stair under a round skylight', fx: 50, fy: 45 })],
    },
    {
      key: 'p03', label: 'Title page', role: 'title_page', bg: K.paper, chapterId: 'ch_open',
      els: [
        T('title', 'Book title', 'display', [18, 96, KS(6), 54], 'A Portrait of\nthe Company', { ...kType.heading, size: 34 }),
        kHorizon(),
        T('sub', 'Subtitle', 'subheading', [18, 163, KS(5), 10], 'The places, people and work that make the company what it is', { ...kType.stand, color: K.muted }),
        T('publisher', 'Publisher', 'caption', [18, 214, KS(4), 6], 'Published by Company name, City', kType.caption),
      ],
    },
    {
      key: 'p04', label: 'Copyright', role: 'copyright', bg: K.paper, chapterId: 'ch_open',
      els: [
        kHorizon(K.muted, 0.4),
        T('colophon', 'Copyright and colophon', 'caption', [18, 163, KS(4), 62],
          'A Portrait of the Company, first edition\nPublished by Company name, City\n\nText © Company name and the authors. Photographs © Photographer name and the photographers credited. All rights reserved. No part of this book may be reproduced without written permission from the publisher.\n\nSet in Urbanist and Noto Serif. ISBN to be added',
          { ...kType.caption, lh: 1.55 }),
      ],
    },
    {
      key: 'p05', label: 'Contents', role: 'table_of_contents', bg: K.paper, chapterId: 'ch_open',
      els: [
        T('heading', 'Heading', 'heading', [18, 90, 288, 60], 'Contents', { ...kType.heading, size: 54, lh: 1.0 }),
        kHorizon(),
        kRH('A Portrait of the Company'),
        ...entry(1, KX(0), 165, '01', 'A message from the chair', 'Page 6'),
        ...entry(2, KX(2), 165, '02', 'Where we come from', 'Page 7'),
        ...entry(3, KX(4), 165, '03', 'In figures', 'Page 9'),
        ...entry(4, KX(6), 165, '04', 'The places we work', 'Page 12'),
        ...entry(5, KX(0), 196, '05', 'Voices and milestones', 'Page 14'),
        ...entry(6, KX(2), 196, '06', 'Looking ahead', 'Page 17'),
        kFolio(),
      ],
    },
    {
      key: 'p06', label: 'A message from the chair', role: 'foreword', bg: K.paper, chapterId: 'ch_open', master: mText,
      els: [
        ...kTextFrames({ rh: 'A message from the chair', heading: 'A message\nfrom the chair', body: CC_TEXT.foreword }),
        ...PORTRAIT('chair', [KX(6), 16, KS(2), 100], K.surface, 'Portrait of the chair'),
        T('sign_name', 'Signature name', 'heading', [KX(6), 120, KS(2), 7], 'Leader name', { font: K.urbanist, size: 9.5, weight: 600, color: K.ink, lh: 1.2 }),
        T('sign_role', 'Signature title', 'caption', [KX(6), 128, KS(2), 12], 'Chair, Company name', kType.caption),
      ],
    },
    {
      key: 'p07', label: 'Chapter one', role: 'chapter_opener', bg: K.paper, chapterId: 'ch_history', master: mOpener,
      els: kOpenerFrames({
        photo: 'sanctuary', fx: 50, fy: 62, alt: 'A timber pavilion in a misty forest',
        num: 'Chapter one', title: 'Where we\ncome from',
        intro: 'How the company began, who started it and the decisions that shaped it. Replace this with two or three sentences on what this chapter covers and the places it visits.',
      }),
    },
    {
      key: 'p08', label: 'Essay with photographs', role: 'two_column', bg: K.paper, chapterId: 'ch_history', master: mEssay,
      els: kEssayFrames({
        rh: 'Where we come from', photos: essayPhotos, heading: 'The first\nyears',
        caption: 'Left: the garden entrance. Right: the first meeting room. Replace with your own photographs and say where and when each was taken.',
        body: CC_TEXT.essay,
      }),
    },
    {
      key: 'p09', label: 'In figures', role: 'infographic', bg: K.paper, chapterId: 'ch_history', master: mFigures,
      els: kFiguresFrames({ rh: 'In figures', heading: 'The company in figures', stand: 'Four measures of the company today. Every figure on this page is a sample: replace each with your own.', figures }),
    },
    {
      key: 'p10', label: 'Spread, left', role: 'full_bleed_image', bg: K.paper, chapterId: 'ch_history',
      els: [spreadL],
    },
    {
      key: 'p11', label: 'Spread, right', role: 'full_bleed_image', bg: K.paper, chapterId: 'ch_history',
      els: [spreadR],
    },
    {
      key: 'p12', label: 'Chapter two', role: 'chapter_opener', bg: K.paper, chapterId: 'ch_places', master: mOpener,
      els: kOpenerFrames({
        photo: 'courtyard', fx: 50, fy: 56, alt: 'A concrete courtyard around a long dark pool',
        num: 'Chapter two', title: 'The places\nwe work',
        intro: 'The sites, studios and offices where the work is done, and the people who run them. Replace with two or three sentences of your own.',
      }),
    },
    {
      key: 'p13', label: 'Gallery', role: 'image_gallery', bg: K.paper, chapterId: 'ch_places', master: mGallery,
      els: kGalleryFrames({
        rh: 'The places we work', photos: galleryPhotos,
        caps: [
          '01  The gallery at the head office. Replace with what each photograph shows.',
          '02  The corridor to the studios. Photograph by Photographer name.',
          '03  Finished pieces in the workshop, waiting to be packed.',
        ],
        heading: 'Sites and\nspaces',
      }),
    },
    {
      key: 'p14', label: 'Voices', role: 'interview', bg: K.paper, chapterId: 'ch_places',
      els: [
        ...voice(1, 18, '“Replace with a sentence from someone who works here: what they do, and why it matters to them.”'),
        ...voice(2, 116, '“A second voice from another site or team. Keep each one to about thirty words, in their own words.”'),
        ...voice(3, 214, '“A third voice: a customer, a partner or a colleague who has been here from the start.”'),
        kHorizon(),
        kRH('Voices'),
        kFolio(),
      ],
    },
    {
      key: 'p15', label: 'Milestones', role: 'timeline', bg: K.paper, chapterId: 'ch_places',
      els: [
        T('heading', 'Heading', 'heading', [18, 16, KS(4), 14], 'Milestones', { font: K.urbanist, size: 26, weight: 300, color: K.ink, lh: 1.1 }),
        T('intro', 'Introduction', 'body', [18, 36, KS(4), 30], 'Four moments that shaped the company, standing on the horizon. Replace the years, titles and notes with your own.', kType.stand),
        ...EMPTY('archive', 'Archive photograph — drop a photo here', [KX(4), 16, KS(4), 88], K.surface, 'An archive photograph of the company'),
        ...milestone(1, 'Year 1', 'The first site opens', mtext),
        ...milestone(2, 'Year 12', 'A second country', mtext),
        ...milestone(3, 'Year 25', 'A new head office', mtext),
        ...milestone(4, 'Today', 'Where we are now', mtext),
        kHorizon(),
        kRH('Milestones'),
        kFolio(),
      ],
    },
    {
      key: 'p16', label: 'Quote', role: 'quote_page', bg: K.ink, chapterId: 'ch_ahead',
      els: [
        T('quote', 'Quote', 'quote', [18, 30, KS(7), 120], '“Set one line here that says what the company stands for, in the words of someone who works in it.”', {
          font: K.noto, size: 26, italic: true, color: WHITE, lh: 1.25, valign: 'bottom',
        }),
        kHorizon(K.pale),
        T('attrib', 'Attribution', 'caption', [18, 163, KS(4), 6], 'Leader name, Chair', { ...kType.kicker, color: K.pale }),
        kFolio(K.pale),
      ],
    },
    {
      key: 'p17', label: 'Looking ahead', role: 'closing_page', bg: K.paper, chapterId: 'ch_ahead', master: mText,
      els: kTextFrames({ rh: 'Looking ahead', heading: 'Looking\nahead', body: CC_TEXT.closing }),
    },
    {
      key: 'p18', label: 'Back cover', role: 'back_cover', bg: K.ink, chapterId: 'ch_ahead',
      els: [
        T('company', 'Company name', 'heading', [18, 100, KS(5), 50], 'Company name', { ...kType.heading, color: WHITE }),
        kHorizon(K.pale),
        T('blurb', 'Back cover text', 'body', [18, 163, KS(4), 30],
          'A portrait of the company in photographs and words: the places it works, the people who make it and the years ahead.',
          { font: K.noto, size: 10.5, color: K.pale, lh: 1.45 }),
        T('publisher', 'Publisher', 'caption', [18, 214, KS(3), 6], 'Website address', { ...kType.caption, color: K.pale }),
        RECT('barcode', 'Barcode area', [256, 163, 50, 28], WHITE),
        T('barcode_note', 'Barcode note', 'caption', [256, 193, 50, 5], 'ISBN barcode', { ...kType.caption, color: K.pale, align: 'center' }),
      ],
    },
  ]);
  return { pages, masters };
}

const CORPORATE: PremiumSpec = {
  id: CC_ID,
  name: 'Corporate Coffee Table',
  category: CATEGORY,
  description:
    'A landscape coffee table book about a company: its places, people, figures and milestones, every page held on one horizon line with photographs above it and words below.',
  tagline: 'A company in photographs and words, held on one horizon: pictures above the line, words below.',
  signature: 'A cobalt horizon crosses every page at the same height: photographs sit above it, words below, figures and milestones stand on it.',
  tags: ['corporate', 'company', 'coffee table', 'landscape', 'premium'],
  documentKind: 'book',
  coverImage: PREMIUM_PHOTOS.pavilion.url,
  dimensions: dims(CC.W, CC.H, { top: 16, bottom: 22, inner: 18, outer: 18 }, 8, 6, 5.1, 'Corporate Coffee Table 324 × 252 landscape'),
  designSystem: designSystem({
    name: 'Corporate Coffee Table',
    paper: K.paper,
    surface: K.surface,
    ink: K.ink,
    mutedInk: K.muted,
    accent: K.cobalt,
    secondary: K.pale,
    extra: [WHITE],
    display: K.urbanist,
    heading: K.urbanist,
    body: K.noto,
    caption: K.urbanist,
    quote: K.noto,
    numerical: K.urbanist,
    scale: { displayPt: 54, headingPt: 30, subheadingPt: 11, bodyPt: 9, captionPt: 7.5, quotePt: 26, folioPt: 7.5 },
    minBodyPt: 8.5,
    baselineMm: 5.1,
    margins: { top: 16, bottom: 22, inner: 18, outer: 18 },
    columns: 8,
    gutterMm: 6,
  }),
  chapters: [
    { id: 'ch_open', number: 1, title: 'Opening', subtitle: 'Cover, title, contents and a message from the chair', orderIndex: 0 },
    { id: 'ch_history', number: 2, title: 'Chapter one: Where we come from', orderIndex: 1 },
    { id: 'ch_places', number: 3, title: 'Chapter two: The places we work', orderIndex: 2 },
    { id: 'ch_ahead', number: 4, title: 'Looking ahead', orderIndex: 3 },
  ],
  print: { bindingType: 'layflat', paperStockName: '170 gsm silk', coverBoardCaliperMm: 2.5, exportSpreads: true },
  showcase: [[0], [5, 6], [13, 14]],
  build: buildCorporate,
};

/* =====================================================================================================================
   3  MINIMAL EDITORIAL — 196 × 256 mm, a journal. Work Sans (light), EB Garamond and IBM Plex Mono, black on cool white
      with one vermilion for numbers only. A mono rail across the head of every page carries the section and the page
      number. The one move: photographs are hung small in wide white space, each with a mono plate line beneath, and
      only one page in the issue bleeds.
   ===================================================================================================================== */

const ME_ID = 'tpl_premium_minimal_editorial';
const ME = { W: 196, H: 256 };
const N = {
  paper: '#F6F6F3',
  surface: '#E8E8E4',
  ink: '#141414',
  muted: '#747478',
  red: '#D93A1E',
  work: 'Work Sans',
  garamond: 'EB Garamond',
  mono: 'IBM Plex Mono',
};
const NX = (i: number) => 16 + i * 28;
const NS = (n: number) => 28 * n - 4;

const nType = {
  rail: { font: N.mono, size: 7, color: N.muted, lh: 1.2, valign: 'middle' } as TextOpts,
  folio: { font: N.mono, size: 7, color: N.ink, lh: 1.2, align: 'right', valign: 'middle' } as TextOpts,
  label: { font: N.mono, size: 7, color: N.red, lh: 1.3 } as TextOpts,
  number: { font: N.work, size: 24, weight: 300, color: N.red, lh: 1.0 } as TextOpts,
  heading: { font: N.work, size: 24, weight: 300, color: N.ink, lh: 1.1 } as TextOpts,
  body: { font: N.garamond, size: 11, color: N.ink, lh: 1.42 } as TextOpts,
  stand: { font: N.garamond, size: 12.5, color: N.ink, lh: 1.35 } as TextOpts,
  plate: { font: N.mono, size: 7, color: N.muted, lh: 1.45 } as TextOpts,
};

const nRail = (text: string): BookElement[] => [
  RH('rh', [16, 10, 120, 4.5], text, nType.rail),
  RULE('rail', 'Head rule', [16, 15.5, 164], N.ink, 0.15, 0.6),
  FOLIO([156, 10, 24, 4.5], nType.folio),
];

function nTextFrames(c: { rh: string; label: string; heading: string; note: string; body: string; sign: string }): BookElement[] {
  return [
    ...nRail(c.rh),
    T('label', 'Section label', 'subheading', [16, 26, NS(2), 5], c.label, nType.label),
    T('heading', 'Heading', 'heading', [16, 34, NS(6), 28], c.heading, nType.heading),
    T('note', 'Margin note', 'caption', [16, 70, NS(2), 60], c.note, nType.plate),
    T('body', 'Body text', 'body', [NX(2), 70, NS(4), 114], c.body, nType.body),
    T('sign', 'Signature', 'caption', [NX(2), 190, NS(4), 6], c.sign, { ...nType.stand, size: 11 }),
  ];
}

function nOpenerFrames(c: {
  rh: string;
  number: string;
  photo: PremiumPhotoKey;
  fx: number;
  fy: number;
  zoom?: number;
  alt: string;
  plateLine: string;
  title: string;
  stand: string;
  byline: string;
}): BookElement[] {
  return [
    ...nRail(c.rh),
    RH('number', [16, 26, NS(2), 10], c.number, nType.number, 'Feature number'),
    IMG('plate', 'Plate photograph (hung small)', [58, 46, 80, 104], c.photo, { alt: c.alt, fx: c.fx, fy: c.fy, zoom: c.zoom }),
    T('plate_line', 'Plate line', 'caption', [58, 153, 80, 5], c.plateLine, { ...nType.plate, align: 'center' }),
    T('title', 'Feature title', 'heading', [16, 176, NS(6), 26], c.title, { ...nType.heading, size: 30, lh: 1.05 }),
    T('stand', 'Standfirst', 'subheading', [16, 205, NS(5), 20], c.stand, nType.stand),
    T('byline', 'Byline', 'caption', [16, 228, NS(6), 5], c.byline, nType.plate),
  ];
}

function nEssayFrames(c: { rh: string; body: string; quote: string }): BookElement[] {
  return [
    ...nRail(c.rh),
    T('body', 'Body text (two columns)', 'body', [16, 26, NS(6), 122], c.body, { ...nType.body, cols: 2, gap: 8 }),
    RULE('qrule', 'Pull quote rule', [NX(1), 160, 10], N.red, 0.6),
    T('quote', 'Pull quote', 'quote', [NX(1), 166, NS(5), 30], c.quote, { font: N.garamond, size: 16, color: N.ink, lh: 1.3 }),
  ];
}

function nPlateTextFrames(c: { rh: string; photo: PremiumPhotoKey; fx: number; fy: number; alt: string; plateLine: string; body: string }): BookElement[] {
  return [
    ...nRail(c.rh),
    IMG('plate', 'Plate photograph (hung small)', [16, 26, NS(2), 68], c.photo, { alt: c.alt, fx: c.fx, fy: c.fy }),
    T('plate_line', 'Plate line', 'caption', [16, 97, NS(2), 18], c.plateLine, nType.plate),
    T('body', 'Body text', 'body', [NX(2), 26, NS(4), 154], c.body, nType.body),
  ];
}

function nQuoteFrames(c: { rh: string; quote: string; attribution: string }): BookElement[] {
  return [
    ...nRail(c.rh),
    T('quote', 'Quote', 'quote', [NX(1), 60, NS(5), 108], c.quote, { font: N.garamond, size: 24, color: N.ink, lh: 1.25, valign: 'bottom' }),
    RULE('qrule', 'Quote rule', [NX(1), 174, 10], N.red, 0.6),
    T('attrib', 'Attribution', 'caption', [NX(1), 180, NS(5), 5], c.attribution, nType.plate),
  ];
}

const ME_TEXT = {
  letter:
    'Every issue of this journal starts with a question we could not stop asking. Replace this letter with your own: what the issue is about, why now, and what surprised you while you were putting it together.\n\n' +
    'Name the people and places in the pages that follow, and say in a sentence why each one belongs here. A reader who knows what to look for reads more slowly, and notices more.\n\n' +
    'Say something about how the issue was made: how long it took, who travelled where, and what you left out and why. Readers of a quiet journal like to know the choices behind it as much as the results.\n\n' +
    'Keep the letter short and plain. Three or four paragraphs are enough; the notes in the margin can carry a date, a source or a place.',
  essay:
    'Start the feature in the middle of something: a morning, a doorway, a sentence someone said. Minimal pages put all the weight on the words, so the first paragraph has to earn the reader\'s attention without help from a photograph.\n\n' +
    'Replace these paragraphs with the feature itself. This page holds about four hundred words in two columns; the next page carries the rest beside a small photograph, hung like a print on a wall.\n\n' +
    'Write about one place or one person at a time. Describe what is there before you explain what it means, and let the details do the work: the grain of a table, the hour the light comes in, the tool that has been mended twice.\n\n' +
    'Quote people in their own words, and say who they are the first time they speak. Let them disagree with you, and with each other; a feature that only agrees with itself is hard to believe.\n\n' +
    'Give the reader the facts they will want without breaking the rhythm: where the place is, when it was built, who owns it now. A sentence each is enough, placed where the reader first wonders.\n\n' +
    'Keep the paragraphs short and the sentences plain. Short paragraphs read well on a page this quiet, and the white between them gives the reader a moment to look up.',
  continued:
    'The feature continues here, beside a small photograph. Use this page for the second half of the story: what changed, what it cost and what the people in it would do differently if they started again tomorrow.\n\n' +
    'Hang the photograph small, in the left-hand columns, with its plate line beneath. The white around it is part of the design: it asks the reader to look closely, as they would at a print on a wall, and it keeps the page from shouting.\n\n' +
    'Come back to the place where the feature began. A reader who started in a doorway in the morning likes to leave by the same door in the evening, and to notice what has changed in between.\n\n' +
    'End the feature on an image rather than a conclusion. A plain last sentence, about something the reader can picture, stays longer than a summary.\n\n' +
    'If the feature runs longer than these two pages, add a page from the two-column layout, or one from this layout with another small photograph.',
  contributors:
    'Writer name\nWrites about rooms, makers and the objects people keep. Replace with a sentence or two about each contributor: what they do and where else readers can find their work.\n\n' +
    'Photographer name\nPhotographs architecture and still life, usually in the first hour of the day. Replace with a sentence about the photographer.\n\n' +
    'Writer name\nInterviewed the guest for this issue over two afternoons. Replace with a sentence about the writer.\n\n' +
    'Designer name\nArt directs the journal and chose the photographs hung in its pages. Replace with a sentence about the designer.\n\n' +
    'Editor name\nEdits the journal. Replace with a sentence about the editor.',
};

function buildMinimal(): { pages: BookPage[]; masters: MasterPage[] } {
  const { W, H } = ME;
  const masters = [
    makeMaster(ME_ID, 'm_text', 'A — Text, one column', 'editorial_text',
      'A mono label, a light heading and one column of text on the right four columns, with a note in the margin.', N.paper,
      nTextFrames({ rh: 'Section', label: 'Section label', heading: 'Heading', note: 'A note in the margin.', body: 'One column of text. Replace with your own words.', sign: 'Name' })),
    makeMaster(ME_ID, 'm_opener', 'B — Feature opener', 'chapter_opener',
      'The feature\'s number, a small photograph hung in white with its plate line, then the title, standfirst and byline.', N.paper,
      nOpenerFrames({ rh: 'Feature', number: '00', photo: 'stair', fx: 42, fy: 50, alt: 'A spiral stair under a round skylight', plateLine: 'Plate 00 — Caption', title: 'Feature title', stand: 'A standfirst of one or two sentences.', byline: 'Words by Writer name' })),
    makeMaster(ME_ID, 'm_essay', 'C — Text, two columns', 'two_column',
      'Two columns of text across the page and a pull quote at the foot, marked with a short vermilion rule.', N.paper,
      nEssayFrames({ rh: 'Feature', body: 'Two columns of text. Replace with your own words.', quote: '“A line from the feature.”' })),
    makeMaster(ME_ID, 'm_plate', 'D — Text with a small plate', 'image_led',
      'A small photograph hung in the left columns with its plate line, and one column of text beside it.', N.paper,
      nPlateTextFrames({ rh: 'Feature', photo: 'pavilion', fx: 40, fy: 50, alt: 'A corridor of stone and timber', plateLine: 'Plate 00 — Caption', body: 'One column of text. Replace with your own words.' })),
    makeMaster(ME_ID, 'm_quote', 'E — Quote', 'quote_page',
      'One line set large in Garamond on an otherwise empty page, under a short vermilion rule.', N.paper,
      nQuoteFrames({ rh: 'Quote', quote: '“One line, set large.”', attribution: 'Name' })),
  ];
  const [mText, mOpener, mEssay, mPlate, mQuote] = masters;

  const entry = (i: number, y: number, num: string, title: string, by: string, page: string): BookElement[] => [
    RH(`e${i}_n`, [16, y + 1.5, NS(1), 5], num, { ...nType.label, size: 7.5 }, `Entry ${i} number`),
    T(`e${i}_t`, `Entry ${i} title`, 'subheading', [NX(1), y, NS(4), 9], title, { font: N.work, size: 15, weight: 300, color: N.ink, lh: 1.1 }),
    T(`e${i}_b`, `Entry ${i} byline`, 'caption', [NX(1), y + 10, NS(4), 6], by, { font: N.garamond, size: 10.5, color: N.muted, lh: 1.2 }),
    T(`e${i}_p`, `Entry ${i} page`, 'caption', [NX(5), y + 1.5, NS(1), 5], page, { ...nType.folio, size: 7.5 }),
  ];
  const object = (i: number, x: number, y: number, photo: PremiumPhotoKey, fx: number, fy: number, zoom: number, alt: string, line: string): BookElement[] => [
    IMG(`o${i}`, `Object ${i} photograph`, [x, y, NS(2), 66], photo, { alt, fx, fy, zoom }),
    T(`o${i}_line`, `Object ${i} plate line`, 'caption', [x, y + 68, NS(2), 12], line, nType.plate),
  ];
  const qa = (i: number, y: number, q: string, a: string): BookElement[] => [
    T(`q${i}`, `Question ${i}`, 'subheading', [NX(2), y, NS(4), 10], q, { font: N.work, size: 9, weight: 500, color: N.ink, lh: 1.3 }),
    T(`a${i}`, `Answer ${i}`, 'body', [NX(2), y + 11, NS(4), 37], a, nType.body),
  ];

  const pages = makePages(ME_ID, [
    {
      key: 'p01', label: 'Front cover', role: 'front_cover', bg: N.paper, chapterId: 'ch_front',
      els: [
        T('issue', 'Issue line', 'caption', [16, 12, NS(6), 5], 'Issue 01 — Season Year', { ...nType.rail, color: N.ink }),
        RULE('rail', 'Head rule', [16, 18.5, 164], N.ink, 0.15, 0.6),
        IMG('plate', 'Cover plate (hung small)', [70, 80, 56, 74], 'sculpture', { alt: 'A white stone sculpture on a dark plinth', fx: 66, fy: 50 }),
        T('title', 'Journal name', 'display', [16, 196, NS(6), 22], 'Journal name', { font: N.work, size: 46, weight: 300, color: N.ink, lh: 1.0, ls: -0.01 }),
        T('tagline', 'Tagline', 'subheading', [16, 221, NS(5), 14], 'On rooms, objects and the people who make them', { ...nType.stand, size: 13 }),
      ],
    },
    {
      key: 'p02', label: 'Masthead', role: 'copyright', bg: N.paper, chapterId: 'ch_front',
      els: [
        ...nRail('Masthead'),
        T('label', 'Section label', 'subheading', [16, 26, NS(2), 5], 'Masthead', nType.label),
        T('credits1', 'Masthead, left', 'caption', [NX(2), 26, NS(2), 110],
          'Editor\nEditor name\n\nArt direction\nDesigner name\n\nPhotography\nPhotographer name\n\nWords\nWriter name\nWriter name',
          { font: N.mono, size: 7.5, color: N.ink, lh: 1.55 }),
        T('credits2', 'Masthead, right', 'caption', [NX(4), 26, NS(2), 110],
          'Published by\nCompany name\nAddress line, City\n\nSubscriptions\nWebsite address\n\nPrinted by\nPrinter name, City',
          { font: N.mono, size: 7.5, color: N.ink, lh: 1.55 }),
        T('colophon', 'Colophon', 'caption', [NX(2), 176, NS(4), 52],
          'Journal name, issue 01. Text © the authors. Photographs © the photographers. All rights reserved; nothing in this issue may be reproduced without written permission.\n\nSet in Work Sans, EB Garamond and IBM Plex Mono. ISSN to be added.',
          { ...nType.plate, valign: 'bottom' }),
      ],
    },
    {
      key: 'p03', label: 'Contents', role: 'table_of_contents', bg: N.paper, chapterId: 'ch_front',
      els: [
        ...nRail('Contents'),
        T('heading', 'Heading', 'heading', [16, 26, NS(6), 12], 'Contents', nType.heading),
        ...entry(1, 52, '01', 'Editor\'s letter', 'Editor name', '04'),
        ...entry(2, 78, '02', 'Rooms that hold the light', 'Words by Writer name', '05'),
        ...entry(3, 104, '03', 'Interlude: the forest pavilion', 'Photograph by Photographer name', '08'),
        ...entry(4, 130, '04', 'In conversation', 'With Guest name', '10'),
        ...entry(5, 156, '05', 'Objects', 'Four things made by hand', '13'),
        ...entry(6, 182, '06', 'Contributors', 'The people who made this issue', '14'),
      ],
    },
    {
      key: 'p04', label: 'Editor\'s letter', role: 'foreword', bg: N.paper, chapterId: 'ch_front', master: mText,
      els: nTextFrames({
        rh: 'Editor\'s letter', label: 'Editor\'s letter', heading: 'On paying\nattention',
        note: 'A note in the margin: a date, a source or a place. Keep it to a few lines.',
        body: ME_TEXT.letter, sign: 'Editor name',
      }),
    },
    {
      key: 'p05', label: 'Feature one', role: 'chapter_opener', bg: N.paper, chapterId: 'ch_f1', master: mOpener,
      els: nOpenerFrames({
        rh: 'Rooms that hold the light', number: '01', photo: 'stair', fx: 42, fy: 50, alt: 'A spiral stair under a round skylight',
        plateLine: 'Plate 01 — The stair hall, morning', title: 'Rooms that hold\nthe light',
        stand: 'A standfirst of one or two sentences that tells the reader what the feature is about and why it is in this issue.',
        byline: 'Words by Writer name · Photographs by Photographer name',
      }),
    },
    {
      key: 'p06', label: 'Feature, two columns', role: 'two_column', bg: N.paper, chapterId: 'ch_f1', master: mEssay,
      els: nEssayFrames({ rh: 'Rooms that hold the light', body: ME_TEXT.essay, quote: '“Set one line from the feature here, where the reader pauses.”' }),
    },
    {
      key: 'p07', label: 'Feature, with a plate', role: 'editorial_text', bg: N.paper, chapterId: 'ch_f1', master: mPlate,
      els: nPlateTextFrames({
        rh: 'Rooms that hold the light', photo: 'pavilion', fx: 40, fy: 50, alt: 'A corridor of stone and timber, striped with light',
        plateLine: 'Plate 02 — The corridor at noon. Replace with what the photograph shows.', body: ME_TEXT.continued,
      }),
    },
    {
      key: 'p08', label: 'Interlude', role: 'section_divider', bg: N.paper, chapterId: 'ch_f1',
      els: [
        ...nRail('Interlude'),
        RH('number', [16, 168, NS(2), 10], '03', nType.number, 'Plate number'),
        T('text', 'Interlude text', 'body', [16, 184, NS(4), 26],
          'Once in each issue a photograph is given a whole page, edge to edge. This is that page: choose the photograph last, once the rest of the issue is in place.',
          { ...nType.stand, size: 12 }),
        T('caption', 'Plate caption', 'caption', [16, 214, NS(4), 16], 'Plate 03 — Morning at the forest pavilion. Photograph by Photographer name.', nType.plate),
      ],
    },
    {
      key: 'p09', label: 'The full-bleed plate', role: 'full_bleed_image', bg: N.paper, chapterId: 'ch_f1',
      els: [IMG('photo', 'Full-bleed photograph (the only one in the issue)', [-B, -B, W + 2 * B, H + 2 * B], 'sanctuary', { alt: 'A timber pavilion in a misty forest at dawn', fx: 50, fy: 55 })],
    },
    {
      key: 'p10', label: 'Feature two', role: 'chapter_opener', bg: N.paper, chapterId: 'ch_f2', master: mOpener,
      els: nOpenerFrames({
        rh: 'In conversation', number: '02', photo: 'courtyard', fx: 36, fy: 55, alt: 'A concrete courtyard around a dark pool',
        plateLine: 'Plate 04 — The courtyard pool', title: 'In conversation',
        stand: 'Who the guest is, where you met and what you wanted to ask, in one or two sentences.',
        byline: 'Interview by Writer name · Portrait by Photographer name',
      }),
    },
    {
      key: 'p11', label: 'Interview', role: 'interview', bg: N.paper, chapterId: 'ch_f2',
      els: [
        ...nRail('In conversation'),
        ...PORTRAIT('portrait', [16, 26, NS(2), 68], N.surface, 'Portrait of the guest'),
        T('who', 'Guest name and role', 'caption', [16, 97, NS(2), 12], 'Guest name\nRole, City', nType.plate),
        ...qa(1, 26, 'Where does a piece of work begin for you?',
          'Replace this with the guest\'s own words. Keep the rhythm of speech, the pauses and the asides, and cut only what repeats. An answer of about seventy words sits well here, under its question in the same column.'),
        ...qa(2, 76, 'What do you keep, and what do you throw away?',
          'A good answer names something real: a tool, a drawing, a habit. Ask for the story behind it, and keep the detail that only this person could have told you. If they hesitate, keep the hesitation; it is often the most honest part of the answer.'),
        ...qa(3, 126, 'Who taught you the most?',
          'Ask for a name and a moment rather than a list of influences: the person, the place, the thing they said or did that stayed. Keep the answer in the guest\'s words, even where they ramble a little.'),
        ...qa(4, 176, 'What are you working on now?',
          'Close on an answer that looks forward: the next piece, the next place, the thing they have not yet worked out. If an answer runs long, carry it to a page made from the one-column layout rather than shrinking the type.'),
      ],
    },
    {
      key: 'p12', label: 'Quote', role: 'quote_page', bg: N.paper, chapterId: 'ch_f2', master: mQuote,
      els: nQuoteFrames({ rh: 'In conversation', quote: '“A line from the conversation, set alone on the page so the reader stops.”', attribution: 'Guest name, in conversation' }),
    },
    {
      key: 'p13', label: 'Objects', role: 'image_gallery', bg: N.paper, chapterId: 'ch_back',
      els: [
        ...nRail('Objects'),
        T('heading', 'Heading', 'heading', [16, 26, NS(6), 12], 'Objects', nType.heading),
        ...object(1, NX(1), 48, 'sculpture', 72, 42, 1.9, 'A white stone sculpture', 'Plate 05 — Object name. Maker name, City.'),
        ...object(2, NX(4), 48, 'interior', 52, 74, 2, 'A stone table and a vase of dried stems', 'Plate 06 — Object name. Maker name, City.'),
        ...object(3, NX(1), 140, 'craft', 22, 70, 2.2, 'Glazed clay vessels on a worn table', 'Plate 07 — Object name. Maker name, City.'),
        ...object(4, NX(4), 140, 'doorway', 72, 52, 1.8, 'A stone lantern in a moss garden', 'Plate 08 — Object name. Maker name, City.'),
      ],
    },
    {
      key: 'p14', label: 'Contributors', role: 'acknowledgements', bg: N.paper, chapterId: 'ch_back',
      els: [
        ...nRail('Contributors'),
        T('label', 'Section label', 'subheading', [16, 26, NS(2), 5], 'This issue', nType.label),
        T('heading', 'Heading', 'heading', [16, 34, NS(6), 12], 'Contributors', nType.heading),
        T('note', 'Margin note', 'caption', [16, 70, NS(2), 40], 'Everyone who wrote, photographed, designed and edited this issue, in the order they appear.', nType.plate),
        T('body', 'Contributors', 'body', [NX(2), 70, NS(4), 154], ME_TEXT.contributors, nType.body),
      ],
    },
    {
      key: 'p15', label: 'Next issue', role: 'closing_page', bg: N.paper, chapterId: 'ch_back', master: mOpener,
      els: nOpenerFrames({
        rh: 'Next issue', number: '—', photo: 'alpine', fx: 30, fy: 50, alt: 'A stone house above a sea of cloud',
        plateLine: 'Issue 02 — Season Year', title: 'In the next issue',
        stand: 'Mountains, shelters and the people who build them. Replace with a line on what comes next.',
        byline: 'Subscriptions at Website address',
      }),
    },
    {
      key: 'p16', label: 'Back cover', role: 'back_cover', bg: N.paper, chapterId: 'ch_back',
      els: [
        T('issue', 'Issue line', 'caption', [16, 12, NS(6), 5], 'Journal name — Issue 01 — Season Year', { ...nType.rail, color: N.ink }),
        RULE('rail', 'Head rule', [16, 18.5, 164], N.ink, 0.15, 0.6),
        T('blurb', 'Back cover text', 'body', [NX(1), 100, NS(4), 30], 'A journal about rooms, objects and the people who make them, published twice a year.', { ...nType.stand, size: 15, lh: 1.3 }),
        T('publisher', 'Publisher', 'caption', [16, 226, NS(3), 5], 'Company name', nType.plate),
        RECT('barcode', 'Barcode area', [NX(4), 194, NS(2), 28], WHITE),
        T('barcode_note', 'Barcode note', 'caption', [NX(4), 226, NS(2), 5], 'ISSN barcode', nType.plate),
      ],
    },
  ]);
  return { pages, masters };
}

const MINIMAL: PremiumSpec = {
  id: ME_ID,
  name: 'Minimal Editorial',
  category: CATEGORY,
  description:
    'A quiet journal or editorial publication: a mono rail with the page number, light headings, Garamond text, small photographs hung in wide white space with plate lines, an interview, objects and contributors.',
  tagline: 'A quiet journal: photographs hung small in white, one page that bleeds, and a mono rail on every page.',
  signature: 'Photographs are hung small in wide white space with a mono plate line beneath; only one page in the issue bleeds.',
  tags: ['journal', 'minimal', 'editorial', 'magazine', 'premium'],
  documentKind: 'book',
  coverImage: PREMIUM_PHOTOS.sculpture.url,
  dimensions: dims(ME.W, ME.H, { top: 20, bottom: 22, inner: 16, outer: 16 }, 6, 4, 5.4, 'Minimal Editorial 196 × 256'),
  designSystem: designSystem({
    name: 'Minimal Editorial',
    paper: N.paper,
    surface: N.surface,
    ink: N.ink,
    mutedInk: N.muted,
    accent: N.red,
    secondary: N.muted,
    extra: [WHITE],
    display: N.work,
    heading: N.work,
    body: N.garamond,
    caption: N.mono,
    quote: N.garamond,
    numerical: N.mono,
    scale: { displayPt: 46, headingPt: 24, subheadingPt: 12.5, bodyPt: 10.5, captionPt: 7, quotePt: 24, folioPt: 7 },
    minBodyPt: 10,
    baselineMm: 5.4,
    margins: { top: 20, bottom: 22, inner: 16, outer: 16 },
    columns: 6,
    gutterMm: 4,
  }),
  chapters: [
    { id: 'ch_front', number: 1, title: 'Front of the issue', subtitle: 'Cover, masthead, contents and the editor\'s letter', orderIndex: 0 },
    { id: 'ch_f1', number: 2, title: 'Feature one: Rooms that hold the light', orderIndex: 1 },
    { id: 'ch_f2', number: 3, title: 'Feature two: In conversation', orderIndex: 2 },
    { id: 'ch_back', number: 4, title: 'Back of the issue', subtitle: 'Objects, contributors and the next issue', orderIndex: 3 },
  ],
  print: { bindingType: 'perfect', paperStockName: '120 gsm uncoated', coverBoardCaliperMm: 0, exportSpreads: false },
  showcase: [[0], [3, 4], [7, 8]],
  build: buildMinimal,
};

/* =====================================================================================================================
   4  BRAND ANNIVERSARY — 264 × 264 mm square. Marcellus, Crimson Pro and Tenor Sans in claret and champagne on pale
      stone. The one move: a champagne keyline frames every page 12 mm inside the trim, like a mount around a print; the
      running head and the page number sit in breaks in the line, photographs are mounted inside it, and it opens only
      once, where a photograph runs across a spread. Chapters open on claret with a large Roman numeral.
   ===================================================================================================================== */

const BA_ID = 'tpl_premium_brand_anniversary';
const BA = { W: 264, H: 264 };
const Q = {
  paper: '#F4F2EE',
  surface: '#E7E2DA',
  ink: '#1F1B1C',
  muted: '#6C6464',
  claret: '#6A1A2A',
  champagne: '#BC9F6A',
  cream: '#EFE3D2',
  marcellus: 'Marcellus',
  crimson: 'Crimson Pro',
  tenor: 'Tenor Sans',
};
const KL = 12;
const KLW = 0.35;

/** the keyline: one champagne line 12 mm inside the trim, with breaks for the running head and the page number */
function qKeyline(colour: string, breaks: boolean): BookElement[] {
  const a = KL - KLW / 2;
  const b = BA.W - KL - KLW / 2;
  const len = BA.W - 2 * KL;
  const line = (key: string, name: string, box: Box) => RECT(key, name, box.map(r2) as Box, colour);
  const out: BookElement[] = [line('kl_left', 'Keyline, left', [a, KL, KLW, len]), line('kl_right', 'Keyline, right', [b, KL, KLW, len])];
  if (breaks) {
    out.push(
      line('kl_top_l', 'Keyline, top left', [KL, a, 97 - KL, KLW]),
      line('kl_top_r', 'Keyline, top right', [167, a, BA.W - KL - 167, KLW]),
      line('kl_foot_l', 'Keyline, foot left', [KL, b, 122 - KL, KLW]),
      line('kl_foot_r', 'Keyline, foot right', [142, b, BA.W - KL - 142, KLW]),
    );
  } else {
    out.push(line('kl_top', 'Keyline, top', [KL, a, len, KLW]), line('kl_foot', 'Keyline, foot', [KL, b, len, KLW]));
  }
  return out;
}

const qType = {
  rh: { font: Q.tenor, size: 7, color: Q.muted, ls: 0.22, upper: true, align: 'center', valign: 'middle', lh: 1.2 } as TextOpts,
  folio: { font: Q.tenor, size: 7.5, color: Q.muted, ls: 0.08, align: 'center', valign: 'middle', lh: 1.2 } as TextOpts,
  kicker: { font: Q.tenor, size: 7.5, color: Q.claret, ls: 0.24, upper: true, align: 'center', lh: 1.3 } as TextOpts,
  heading: { font: Q.marcellus, size: 22, color: Q.ink, lh: 1.12, align: 'center' } as TextOpts,
  body: { font: Q.crimson, size: 11, color: Q.ink, lh: 1.5 } as TextOpts,
  caption: { font: Q.tenor, size: 7, color: Q.muted, ls: 0.04, lh: 1.5 } as TextOpts,
};

const qRH = (text: string) => RH('rh', [99, 9.5, 66, 5], text, qType.rh);
const qFolio = () => FOLIO([117, 249.5, 30, 5], qType.folio);
const qPaper = (rh: string): BookElement[] => [...qKeyline(Q.champagne, true), qRH(rh), qFolio()];

function qTextFrames(c: { rh: string; kicker: string; heading: string; body: string; sign: string; signRole: string }): BookElement[] {
  return [
    ...qPaper(c.rh),
    T('kicker', 'Section label', 'subheading', [22, 30, 220, 6], c.kicker, qType.kicker),
    T('heading', 'Heading', 'heading', [22, 39, 220, 26], c.heading, { ...qType.heading, size: 26 }),
    RULE('rule', 'Heading rule', [124, 69, 16], Q.champagne, 0.5),
    T('body', 'Body text (one centred column)', 'body', [57, 78, 150, 114], c.body, { ...qType.body, size: 12, lh: 1.5 }),
    T('sign', 'Signature', 'caption', [22, 200, 220, 8], c.sign, { font: Q.crimson, size: 14, italic: true, color: Q.ink, lh: 1.2, align: 'center' }),
    T('sign_role', 'Signature title', 'caption', [22, 209, 220, 5], c.signRole, { ...qType.caption, ls: 0.16, upper: true, align: 'center' }),
  ];
}

function qOpenerFrames(c: { kicker: string; numeral: string; title: string; years: string; intro: string }): BookElement[] {
  return [
    ...qKeyline(Q.champagne, false),
    T('kicker', 'Chapter number', 'subheading', [22, 40, 220, 6], c.kicker, { ...qType.kicker, color: Q.cream }),
    RH('numeral', [22, 54, 220, 80], c.numeral, { font: Q.marcellus, size: 150, color: Q.champagne, lh: 1.0, align: 'center', valign: 'middle' }, 'Chapter numeral'),
    T('title', 'Chapter title', 'heading', [22, 142, 220, 16], c.title, { ...qType.heading, size: 32, color: Q.cream, lh: 1.1 }),
    T('years', 'Years covered', 'subheading', [22, 162, 220, 8], c.years, { font: Q.crimson, size: 13, italic: true, color: Q.champagne, lh: 1.2, align: 'center' }),
    RULE('rule', 'Opener rule', [124, 177, 16], Q.champagne, 0.5),
    T('intro', 'Chapter introduction', 'body', [50, 186, 164, 36], c.intro, { font: Q.crimson, size: 11.5, color: Q.cream, lh: 1.5, align: 'center' }),
  ];
}

function qEssayFrames(c: { rh: string; heading: string; photo: PremiumPhotoKey; fx: number; fy: number; alt: string; caption: string; body: string }): BookElement[] {
  return [
    ...qPaper(c.rh),
    T('heading', 'Heading', 'heading', [22, 26, 220, 12], c.heading, qType.heading),
    IMG('photo', 'Mounted photograph', [22, 44, 220, 100], c.photo, { alt: c.alt, fx: c.fx, fy: c.fy }),
    T('caption', 'Photograph caption', 'caption', [22, 147, 220, 5], c.caption, { ...qType.caption, align: 'center' }),
    T('body', 'Body text (two columns)', 'body', [22, 158, 220, 70], c.body, { ...qType.body, size: 10.5, cols: 2, gap: 8 }),
  ];
}

function qArchiveFrames(c: { rh: string; heading: string; caps: [string, string, string, string] }): BookElement[] {
  return [
    ...qPaper(c.rh),
    T('heading', 'Heading', 'heading', [22, 26, 220, 12], c.heading, qType.heading),
    IMG('a1', 'Archive photograph 1', [22, 44, 107, 82], 'doorway', { alt: 'The garden door, from the archive', fx: 50, fy: 52, gray: true }),
    ...EMPTY('a2', 'Archive photograph — drop a photo here', [135, 44, 107, 82], Q.surface, 'An archive photograph'),
    T('cap1', 'Caption 1', 'caption', [22, 128, 107, 10], c.caps[0], qType.caption),
    T('cap2', 'Caption 2', 'caption', [135, 128, 107, 10], c.caps[1], qType.caption),
    ...EMPTY('a3', 'Archive photograph — drop a photo here', [22, 142, 107, 82], Q.surface, 'An archive photograph'),
    IMG('a4', 'Archive photograph 4', [135, 142, 107, 82], 'stair', { alt: 'The stair hall, from the archive', fx: 50, fy: 40, gray: true }),
    T('cap3', 'Caption 3', 'caption', [22, 226, 107, 10], c.caps[2], qType.caption),
    T('cap4', 'Caption 4', 'caption', [135, 226, 107, 10], c.caps[3], qType.caption),
  ];
}

function qQuoteFrames(c: { quote: string; attribution: string }): BookElement[] {
  return [
    ...qKeyline(Q.champagne, false),
    T('quote', 'Quote', 'quote', [36, 50, 192, 104], c.quote, { font: Q.marcellus, size: 24, color: Q.cream, lh: 1.3, align: 'center', valign: 'bottom' }),
    RULE('rule', 'Quote rule', [124, 163, 16], Q.champagne, 0.5),
    T('attrib', 'Attribution', 'caption', [22, 170, 220, 6], c.attribution, { ...qType.kicker, color: Q.champagne }),
  ];
}

const BA_TEXT = {
  foreword:
    'Fifty years ago, Brand name began with a small workshop and a simple idea. Replace this letter with one from the chair or the family: why the anniversary matters, and what the brand has kept and changed along the way.\n\n' +
    'Name the people who made the first years possible, and the generations who carried the work on. Say what you hope readers will find in these pages: the archive, the voices and the photographs of the places today.\n\n' +
    'Say what has not changed in fifty years, and why it was worth keeping: a way of making, a material, a promise to customers. Readers will look for it on every page that follows.\n\n' +
    'Thank the customers, colleagues and partners who are part of the story. Close with a line about the next fifty years.',
  essay:
    'Tell how it started in plain, specific sentences: who founded the brand, where, and what they made first. Name the street, the first customer and the first thing that went wrong; readers remember those far better than a slogan.\n\n' +
    'Replace these paragraphs with your own history, and keep to what you can check. Where memories differ, say so, and give both. Letters, order books and old photographs are better witnesses than anyone\'s memory, including the founder\'s.\n\n' +
    'Describe the first workshop or shop as if the reader could walk into it: the size of the room, the light, the tools, the smell of the materials. Then say what changed first, and who decided it. The archive on the next page can show what the words describe.\n\n' +
    'End the chapter\'s first essay at the moment the brand became more than its founder: the first apprentice, the first shop window, the first order from a stranger.',
  closing:
    'Close the book by looking forward. Replace this with what the brand will make, protect and change in the years ahead, in the words of the people who will do it.\n\n' +
    'Name the commitments plainly: the craft you will keep, the places you will stay in and the people you will train. A promise with a date is worth more than a page of hopes.\n\n' +
    'Give the last word to the next generation if you can: a few lines from the youngest person in the workshop about what they hope to make.\n\n' +
    'Thank everyone who shared a memory, a photograph or an object for this book. Say where readers can see the archive, and invite them to the next chapter.',
};

function buildAnniversary(): { pages: BookPage[]; masters: MasterPage[] } {
  const { W, H } = BA;
  const masters = [
    makeMaster(BA_ID, 'm_text', 'A — Text page', 'editorial_text',
      'Inside the keyline: a label, a centred heading, one centred column of text and a signature.', Q.paper,
      qTextFrames({ rh: 'Fifty Years', kicker: 'Section label', heading: 'Heading', body: 'One column of text. Replace with your own words.', sign: 'Name', signRole: 'Title' })),
    makeMaster(BA_ID, 'm_opener', 'B — Chapter opener', 'chapter_opener',
      'A claret page inside a closed keyline: the chapter\'s Roman numeral set large, its title, years and an introduction.', Q.claret,
      qOpenerFrames({ kicker: 'Chapter', numeral: 'I', title: 'Chapter title', years: 'The years it covers', intro: 'Two sentences on this chapter. Replace with your own words.' })),
    makeMaster(BA_ID, 'm_essay', 'C — Essay with a mounted photograph', 'two_column',
      'A heading, a photograph mounted inside the keyline with its caption, and two columns of text.', Q.paper,
      qEssayFrames({ rh: 'Chapter name', heading: 'Heading', photo: 'pavilion', fx: 45, fy: 50, alt: 'A corridor of stone and timber', caption: 'Caption.', body: 'Two columns of text. Replace with your own words.' })),
    makeMaster(BA_ID, 'm_archive', 'D — From the archive', 'image_gallery',
      'Four photographs mounted two by two, archive prints in black and white, each with a caption.', Q.paper,
      qArchiveFrames({ rh: 'From the archive', heading: 'From the archive', caps: ['Caption.', 'Caption.', 'Caption.', 'Caption.'] })),
    makeMaster(BA_ID, 'm_quote', 'E — Quote', 'quote_page',
      'A claret page inside a closed keyline holding one line in Marcellus and its attribution.', Q.claret,
      qQuoteFrames({ quote: '“One line, set large.”', attribution: 'Name' })),
  ];
  const [mText, mOpener, mEssay, mArchive, mQuote] = masters;

  const entry = (i: number, y: number, title: string, page: string): BookElement[] => [
    T(`e${i}_t`, `Entry ${i} title`, 'body', [22, y, 220, 8], title, { font: Q.crimson, size: 15, color: Q.ink, lh: 1.2, align: 'center' }),
    T(`e${i}_p`, `Entry ${i} page`, 'caption', [22, y + 8.5, 220, 5], page, { ...qType.caption, align: 'center' }),
  ];
  const voice = (i: number, x: number, quote: string): BookElement[] => [
    ...PORTRAIT(`v${i}`, [x, 56, 69.33, 86], Q.surface, `Portrait of voice ${i}`),
    T(`v${i}_name`, `Voice ${i} name`, 'heading', [x, 146, 69.33, 8], 'Name', { font: Q.marcellus, size: 13, color: Q.ink, lh: 1.2, align: 'center' }),
    T(`v${i}_role`, `Voice ${i} role`, 'caption', [x, 155, 69.33, 10], 'Role, years with the brand', { ...qType.caption, align: 'center' }),
    T(`v${i}_quote`, `Voice ${i} words`, 'quote', [x, 168, 69.33, 66], quote, { font: Q.crimson, size: 11, italic: true, color: Q.ink, lh: 1.45, align: 'center' }),
  ];
  /* the one place the keyline opens: a photograph across the spread */
  const [spreadL, spreadR] = spreadHalves(W, H, 'alpine', { zoom: 1, centre: 50, fy: 52, alt: 'A stone house above a sea of cloud, mountains beyond' });

  const pages = makePages(BA_ID, [
    {
      key: 'p01', label: 'Front cover', role: 'front_cover', bg: Q.claret, chapterId: 'ch_front',
      els: [
        ...qKeyline(Q.champagne, false),
        T('brand', 'Brand name', 'subheading', [22, 30, 220, 6], 'Brand name', { ...qType.kicker, size: 8, color: Q.cream, ls: 0.3 }),
        RH('numeral', [22, 50, 220, 110], '50', { font: Q.marcellus, size: 220, color: Q.champagne, lh: 1.0, align: 'center', valign: 'middle' }, 'Anniversary number'),
        RULE('rule', 'Cover rule', [124, 168, 16], Q.champagne, 0.5),
        T('title', 'Book title', 'display', [22, 176, 220, 30], 'Fifty Years of\nBrand name', { ...qType.heading, size: 24, color: Q.cream, lh: 1.15 }),
        T('sub', 'Subtitle', 'subheading', [22, 214, 220, 7], 'An anniversary edition', { font: Q.crimson, size: 12.5, italic: true, color: Q.champagne, lh: 1.2, align: 'center' }),
      ],
    },
    {
      key: 'p02', label: 'Frontispiece', role: 'image_led', bg: Q.paper, chapterId: 'ch_front',
      els: [
        ...qKeyline(Q.champagne, false),
        IMG('photo', 'Mounted frontispiece photograph', [24, 24, 216, 216], 'sculpture', { alt: 'A white stone sculpture on a plinth in a quiet gallery', fx: 62, fy: 54 }),
      ],
    },
    {
      key: 'p03', label: 'Title page', role: 'title_page', bg: Q.paper, chapterId: 'ch_front',
      els: [
        ...qKeyline(Q.champagne, false),
        T('brand', 'Brand name', 'subheading', [22, 84, 220, 6], 'Brand name', qType.kicker),
        T('title', 'Book title', 'display', [22, 96, 220, 34], 'Fifty Years of\nBrand name', { ...qType.heading, size: 28 }),
        RULE('rule', 'Title rule', [124, 136, 16], Q.champagne, 0.5),
        T('sub', 'Subtitle', 'subheading', [22, 143, 220, 8], 'A history in pictures and words', { font: Q.crimson, size: 13.5, italic: true, color: Q.muted, lh: 1.2, align: 'center' }),
        T('publisher', 'Publisher', 'caption', [22, 222, 220, 6], 'Published by Company name', { ...qType.caption, size: 7.5, ls: 0.2, upper: true, align: 'center' }),
      ],
    },
    {
      key: 'p04', label: 'Copyright', role: 'copyright', bg: Q.paper, chapterId: 'ch_front',
      els: [
        ...qKeyline(Q.champagne, false),
        T('colophon', 'Copyright and colophon', 'caption', [22, 150, 140, 86],
          'Fifty Years of Brand name\nPublished by Company name, City\n\nText © Brand name and the authors. Photographs © Photographer name, the brand\'s archive and the photographers credited. All rights reserved. No part of this book may be reproduced without written permission from the publisher.\n\nSet in Marcellus, Crimson Pro and Tenor Sans.\nISBN to be added',
          { font: Q.crimson, size: 9, color: Q.muted, lh: 1.5, valign: 'bottom' }),
      ],
    },
    {
      key: 'p05', label: 'Contents', role: 'table_of_contents', bg: Q.paper, chapterId: 'ch_front',
      els: [
        ...qPaper('Fifty Years'),
        T('heading', 'Heading', 'heading', [22, 30, 220, 12], 'Contents', { ...qType.heading, size: 24 }),
        RULE('rule', 'Heading rule', [124, 46, 16], Q.champagne, 0.5),
        ...entry(1, 56, 'Foreword', 'Page 6'),
        ...entry(2, 78, 'I · The Beginning', 'Page 7'),
        ...entry(3, 100, 'From the archive', 'Page 9'),
        ...entry(4, 122, 'II · Growing Up', 'Page 12'),
        ...entry(5, 144, 'Milestones', 'Page 13'),
        ...entry(6, 166, 'Voices', 'Page 14'),
        ...entry(7, 188, 'The years in numbers', 'Page 15'),
        ...entry(8, 210, 'The next fifty years', 'Page 17'),
      ],
    },
    {
      key: 'p06', label: 'Foreword', role: 'foreword', bg: Q.paper, chapterId: 'ch_front', master: mText,
      els: qTextFrames({ rh: 'Foreword', kicker: 'Foreword', heading: 'A letter from the chair', body: BA_TEXT.foreword, sign: 'Leader name', signRole: 'Chair, Brand name' }),
    },
    {
      key: 'p07', label: 'Chapter one', role: 'chapter_opener', bg: Q.claret, chapterId: 'ch_one', master: mOpener,
      els: qOpenerFrames({
        kicker: 'Chapter one', numeral: 'I', title: 'The Beginning', years: 'From the founding to the first decade',
        intro: 'Who started it, where and why, and the first things the brand made. Replace with two sentences of your own.',
      }),
    },
    {
      key: 'p08', label: 'How it started', role: 'two_column', bg: Q.paper, chapterId: 'ch_one', master: mEssay,
      els: qEssayFrames({
        rh: 'The Beginning', heading: 'How it started', photo: 'pavilion', fx: 45, fy: 50, alt: 'Light along a corridor of stone and timber',
        caption: 'The first workshop\'s corridor. Replace with your own photograph. Photograph by Photographer name.', body: BA_TEXT.essay,
      }),
    },
    {
      key: 'p09', label: 'From the archive', role: 'image_gallery', bg: Q.paper, chapterId: 'ch_one', master: mArchive,
      els: qArchiveFrames({
        rh: 'From the archive', heading: 'From the archive',
        caps: [
          'The garden door, in an early photograph. Replace with your own.',
          'Drop in a photograph from the archive, and say what it shows.',
          'Drop in a photograph from the archive, and say what it shows.',
          'The stair hall soon after it was built. Replace with your own.',
        ],
      }),
    },
    {
      key: 'p10', label: 'Spread, left', role: 'full_bleed_image', bg: Q.paper, chapterId: 'ch_one',
      els: [spreadL],
    },
    {
      key: 'p11', label: 'Spread, right', role: 'full_bleed_image', bg: Q.paper, chapterId: 'ch_one',
      els: [spreadR],
    },
    {
      key: 'p12', label: 'Chapter two', role: 'chapter_opener', bg: Q.claret, chapterId: 'ch_two', master: mOpener,
      els: qOpenerFrames({
        kicker: 'Chapter two', numeral: 'II', title: 'Growing Up', years: 'The decades of growth',
        intro: 'New places, new people and the decisions that made the brand what it is today. Replace with two sentences of your own.',
      }),
    },
    {
      key: 'p13', label: 'Milestones', role: 'timeline', bg: Q.paper, chapterId: 'ch_two',
      els: [
        ...qPaper('Milestones'),
        T('heading', 'Heading', 'heading', [22, 26, 220, 12], 'Milestones', qType.heading),
        T('sub', 'Introduction', 'subheading', [32, 42, 200, 8], 'Six moments that shaped the brand. Replace each with your own.', { font: Q.crimson, size: 12.5, italic: true, color: Q.muted, lh: 1.2, align: 'center' }),
        CHART('chart', 'Chart: milestones', [22, 56, 220, 120], {
          id: 'premium_anniversary_milestones', variant: 'horizontal_timeline', title: 'Fifty years, six moments', subtitle: 'Replace the years and moments with your own',
          category: 'Milestones', font: Q.crimson, bg: Q.paper, ink: Q.ink, accent: Q.claret, secondary: Q.champagne,
          items: [
            { label: 'Founded', value: 1, yearOrStep: 'Year 1', description: 'Add your date' },
            { label: 'First shop', value: 8, yearOrStep: 'Year 8', description: 'Add your date' },
            { label: 'First export', value: 15, yearOrStep: 'Year 15', description: 'Add your date' },
            { label: 'New workshop', value: 24, yearOrStep: 'Year 24', description: 'Add your date' },
            { label: 'New generation', value: 37, yearOrStep: 'Year 37', description: 'Add your date' },
            { label: 'Fifty years', value: 50, yearOrStep: 'Year 50', description: 'Add your date' },
          ],
        }),
        T('body', 'Notes (two columns)', 'body', [22, 184, 220, 40],
          'Use these columns for the story behind the dates: who made each moment happen and what it changed, and what the brand would have looked like without it. A sentence or two for each milestone is enough.\n\n' +
          'Every date in the chart above is a placeholder. Check each one against the archive before printing, and say where it came from if it is in doubt. Add or remove moments in the chart itself; it keeps its spacing.',
          { ...qType.body, size: 10.5, cols: 2, gap: 8 }),
      ],
    },
    {
      key: 'p14', label: 'Voices', role: 'interview', bg: Q.paper, chapterId: 'ch_two',
      els: [
        ...qPaper('Voices'),
        T('heading', 'Heading', 'heading', [22, 26, 220, 12], 'Voices', qType.heading),
        T('sub', 'Introduction', 'subheading', [32, 42, 200, 8], 'Three people who have been part of the story, in their own words.', { font: Q.crimson, size: 12.5, italic: true, color: Q.muted, lh: 1.2, align: 'center' }),
        ...voice(1, 22, '“Replace with a memory from someone who has worked with the brand for many years: a day, a person, a piece they made.”'),
        ...voice(2, 97.33, '“A second voice, perhaps a customer or a partner. Keep each memory to about forty words, in their own words.”'),
        ...voice(3, 172.67, '“A third voice from the newest generation: what they found when they arrived, and what they would like to keep.”'),
      ],
    },
    {
      key: 'p15', label: 'The years in numbers', role: 'infographic', bg: Q.paper, chapterId: 'ch_two',
      els: [
        ...qPaper('In numbers'),
        T('heading', 'Heading', 'heading', [22, 26, 220, 12], 'The years in numbers', qType.heading),
        T('sub', 'Introduction', 'subheading', [32, 42, 200, 8], 'Six measures of fifty years. Every figure on this page is a sample.', { font: Q.crimson, size: 12.5, italic: true, color: Q.muted, lh: 1.2, align: 'center' }),
        CHART('chart', 'Chart: the years in numbers', [22, 56, 220, 178], {
          id: 'premium_anniversary_numbers', variant: 'kpi_grid', title: 'Fifty years in six figures', subtitle: 'Every figure is a sample',
          category: 'In numbers', font: Q.crimson, bg: Q.paper, ink: Q.ink, accent: Q.claret, secondary: Q.champagne,
          items: [
            { label: 'Years of making', value: 50, category: 'History', description: 'Since the founding' },
            { label: 'Shops and studios', value: 40, category: 'Places', description: 'Open today' },
            { label: 'Craftspeople', value: 300, category: 'People', description: 'Working with us today' },
            { label: 'Countries', value: 25, category: 'Reach', description: 'Where our work is sold' },
            { label: 'Pieces made', value: 100, unit: 'k', category: 'Making', description: 'Since the first workshop' },
            { label: 'Apprentices trained', value: 500, category: 'People', description: 'Over fifty years' },
          ],
        }),
      ],
    },
    {
      key: 'p16', label: 'Quote', role: 'quote_page', bg: Q.claret, chapterId: 'ch_two', master: mQuote,
      els: qQuoteFrames({
        quote: '“Set one line here that the brand has lived by for fifty years, and say who said it first.”',
        attribution: 'Founder name, in the first year',
      }),
    },
    {
      key: 'p17', label: 'The next fifty years', role: 'closing_page', bg: Q.paper, chapterId: 'ch_two', master: mText,
      els: qTextFrames({ rh: 'The next fifty years', kicker: 'Closing', heading: 'The next fifty years', body: BA_TEXT.closing, sign: 'Leader name', signRole: 'Chair, Brand name' }),
    },
    {
      key: 'p18', label: 'Back cover', role: 'back_cover', bg: Q.claret, chapterId: 'ch_two',
      els: [
        ...qKeyline(Q.champagne, false),
        RH('numeral', [22, 64, 220, 40], '50', { font: Q.marcellus, size: 72, color: Q.champagne, lh: 1.0, align: 'center', valign: 'middle' }, 'Anniversary number'),
        T('title', 'Book title', 'heading', [22, 112, 220, 10], 'Fifty Years of Brand name', { ...qType.heading, size: 18, color: Q.cream }),
        T('blurb', 'Back cover text', 'body', [52, 128, 160, 30],
          'Fifty years of making, told in photographs and in the words of the people who were there.',
          { font: Q.crimson, size: 12, color: Q.cream, lh: 1.45, align: 'center' }),
        RECT('barcode', 'Barcode area', [107, 186, 50, 28], WHITE),
        T('barcode_note', 'Barcode note', 'caption', [107, 216, 50, 5], 'ISBN barcode', { ...qType.caption, color: Q.cream, align: 'center' }),
        T('publisher', 'Publisher', 'caption', [22, 230, 220, 5], 'Company name · Website address', { ...qType.caption, color: Q.champagne, ls: 0.16, upper: true, align: 'center' }),
      ],
    },
  ]);
  return { pages, masters };
}

const ANNIVERSARY: PremiumSpec = {
  id: BA_ID,
  name: 'Brand Anniversary',
  category: CATEGORY,
  description:
    'A square anniversary book for a brand: every page framed by a champagne keyline, claret chapter openers with Roman numerals, mounted photographs, the archive, milestones, voices and the years in numbers.',
  tagline: 'Fifty years of a brand inside a champagne keyline, with claret chapters, the archive and the years in numbers.',
  signature: 'A champagne keyline frames every page like a mount around a print, opening only where a photograph runs across a spread.',
  tags: ['anniversary', 'brand', 'heritage', 'history', 'square', 'premium'],
  documentKind: 'book',
  coverImage: PREMIUM_PHOTOS.sculpture.url,
  dimensions: dims(BA.W, BA.H, { top: 22, bottom: 24, inner: 22, outer: 22 }, 4, 6, 5.7, 'Brand Anniversary 264 × 264 square'),
  designSystem: designSystem({
    name: 'Brand Anniversary',
    paper: Q.paper,
    surface: Q.surface,
    ink: Q.ink,
    mutedInk: Q.muted,
    accent: Q.claret,
    secondary: Q.champagne,
    extra: [Q.cream, WHITE],
    display: Q.marcellus,
    heading: Q.marcellus,
    body: Q.crimson,
    caption: Q.tenor,
    quote: Q.marcellus,
    numerical: Q.marcellus,
    scale: { displayPt: 150, headingPt: 22, subheadingPt: 12.5, bodyPt: 11, captionPt: 7, quotePt: 24, folioPt: 7.5 },
    minBodyPt: 10,
    baselineMm: 5.7,
    margins: { top: 22, bottom: 24, inner: 22, outer: 22 },
    columns: 4,
    gutterMm: 6,
  }),
  chapters: [
    { id: 'ch_front', number: 1, title: 'Front matter', subtitle: 'Cover, title, contents and foreword', orderIndex: 0 },
    { id: 'ch_one', number: 2, title: 'Chapter one: The Beginning', orderIndex: 1 },
    { id: 'ch_two', number: 3, title: 'Chapter two: Growing Up', subtitle: 'Milestones, voices, numbers and the next fifty years', orderIndex: 2 },
  ],
  print: { bindingType: 'smyth_hardcover', paperStockName: '150 gsm uncoated natural', coverBoardCaliperMm: 3, exportSpreads: true },
  showcase: [[0], [5, 6], [11, 12]],
  build: buildAnniversary,
};

/* =====================================================================================================================
   5  FASHION & PHOTOGRAPHY — 245 × 330 mm, tall. Italiana, Karla and Space Mono, black on white with one cerise. Looks
      are empty frames ("Fashion photograph — drop a photo here"); the sample photos are the locations. The one move:
      each look's number is set huge in cerise Italiana across the edge of its photograph, half on the picture and half
      on the paper; the cover title does the same. Twelve narrow columns; credits in mono.
   ===================================================================================================================== */

const FP_ID = 'tpl_premium_fashion_photography';
const FP = { W: 245, H: 330 };
const F = {
  paper: '#F7F7F5',
  surface: '#E3E1DD',
  ink: '#0E0E0E',
  muted: '#6F6F6F',
  cerise: '#B0164F',
  rose: '#E8C3CF',
  italiana: 'Italiana',
  karla: 'Karla',
  mono: 'Space Mono',
};
const FCOL = (217 - 44) / 12;
const FX = (i: number) => r2(14 + i * (FCOL + 4));
const FS = (n: number) => r2(n * FCOL + (n - 1) * 4);

const fType = {
  rh: { font: F.mono, size: 7, color: F.muted, ls: 0.1, upper: true, lh: 1.2, valign: 'middle' } as TextOpts,
  folio: { font: F.mono, size: 7.5, color: F.ink, align: 'center', valign: 'middle', lh: 1.2 } as TextOpts,
  credit: { font: F.mono, size: 7, color: F.ink, lh: 1.55 } as TextOpts,
  heading: { font: F.italiana, size: 44, color: F.ink, lh: 1.0 } as TextOpts,
  body: { font: F.karla, size: 9.5, color: F.ink, lh: 1.55 } as TextOpts,
  stand: { font: F.karla, size: 12.5, italic: true, color: F.muted, lh: 1.4 } as TextOpts,
  number: { font: F.italiana, size: 150, color: F.cerise, lh: 0.9 } as TextOpts,
};
const FASHION = 'Fashion photograph — drop a photo here';

const fRH = (text: string) => RH('rh', [14, 9, 150, 4.5], text, fType.rh);
const fFolio = (color = F.ink) => FOLIO([107.5, 316, 30, 4.5], { ...fType.folio, color });

function fLookFrames(c: { rh: string; number: string; credits: string }): BookElement[] {
  return [
    fRH(c.rh),
    ...EMPTY('look', FASHION, [14, 18, FS(9), 290], F.surface, 'A look from the collection'),
    /* centred on the photograph's right edge (14 + FS(9) = 175.75 mm): half on the picture, half on the paper */
    RH('number', [r2(14 + FS(9) - 45), 226, 90, 70], c.number, { ...fType.number, align: 'center', valign: 'bottom' }, 'Look number'),
    T('credits', 'Look credits', 'caption', [FX(9), 18, FS(3), 96], c.credits, fType.credit),
    fFolio(),
  ];
}

function fOpenerFrames(c: { photo: PremiumPhotoKey; fx: number; fy: number; alt: string; kicker: string; title: string }): BookElement[] {
  return [
    IMG('photo', 'Story photograph (location)', [-B, -B, FP.W + 2 * B, FP.H + 2 * B], c.photo, { alt: c.alt, fx: c.fx, fy: c.fy }),
    T('kicker', 'Story number and photographer', 'subheading', [14, 266, FS(12), 5], c.kicker, { ...fType.rh, color: WHITE, size: 7.5, ls: 0.14 }),
    T('title', 'Story title', 'display', [14, 274, FS(12), 34], c.title, { font: F.italiana, size: 72, color: WHITE, lh: 0.95 }),
  ];
}

function fDiptychFrames(c: { rh: string; numbers: [string, string]; credits: [string, string] }): BookElement[] {
  return [
    fRH(c.rh),
    ...EMPTY('look_a', FASHION, [14, 18, FS(6), 226], F.surface, 'A look from the collection'),
    ...EMPTY('look_b', FASHION, [FX(6), 18, FS(6), 226], F.surface, 'A look from the collection'),
    RH('number_a', [14, 214, FS(6), 62], c.numbers[0], { ...fType.number, size: 110, valign: 'middle' }, 'Look number'),
    RH('number_b', [FX(6), 214, FS(6), 62], c.numbers[1], { ...fType.number, size: 110, valign: 'middle' }, 'Look number'),
    T('credits_a', 'Look credits, left', 'caption', [14, 282, FS(6), 24], c.credits[0], fType.credit),
    T('credits_b', 'Look credits, right', 'caption', [FX(6), 282, FS(6), 24], c.credits[1], fType.credit),
    fFolio(),
  ];
}

function fEssayFrames(c: { rh: string; heading: string; stand: string; body: string; photo: PremiumPhotoKey; fx: number; fy: number; alt: string; caption: string }): BookElement[] {
  return [
    fRH(c.rh),
    T('heading', 'Heading', 'heading', [14, 22, FS(10), 40], c.heading, fType.heading),
    T('stand', 'Standfirst', 'subheading', [14, 66, FS(8), 24], c.stand, fType.stand),
    T('body', 'Body text (two columns)', 'body', [14, 96, FS(12), 84], c.body, { ...fType.body, size: 10, cols: 2, gap: 6 }),
    IMG('photo', 'Location photograph', [14, 188, FS(12), 112], c.photo, { alt: c.alt, fx: c.fx, fy: c.fy }),
    T('caption', 'Photograph caption', 'caption', [14, 302.5, FS(9), 5], c.caption, { ...fType.credit, color: F.muted }),
    fFolio(),
  ];
}

function fQuoteFrames(c: { quote: string; attribution: string }): BookElement[] {
  return [
    T('quote', 'Quote', 'quote', [24, 60, 197, 150], c.quote, { font: F.italiana, size: 40, color: WHITE, lh: 1.15, align: 'center', valign: 'bottom' }),
    T('attrib', 'Attribution', 'caption', [24, 220, 197, 5], c.attribution, { ...fType.rh, size: 7.5, color: F.rose, align: 'center', ls: 0.12 }),
    fFolio(F.rose),
  ];
}

const lookCredits = (n: string) => `Look ${n}\n\nCoat — Designer name\nTrousers — Designer name\nShoes — Designer name\n\nOne line on the fabric, colour or cut.`;
const pairCredits = (n: string) => `Look ${n}\nDress — Designer name\nEarrings — Designer name`;

const FP_TEXT = {
  intro:
    'This collection began with a place, not a garment: a stair, a courtyard and a corridor of light. Replace this note with the designer\'s own: where the idea came from, what the collection is made of and who it is for.\n\n' +
    'Say how the pieces were made and by whom, and name the fabrics, the mills and the workshops. Readers of a book like this want the story behind the clothes, told plainly, more than they want adjectives.\n\n' +
    'Describe one piece closely: the cloth it is cut from, the detail that took longest to get right, the fitting where it finally worked. One garment described well tells the reader more about the collection than a list of every look.\n\n' +
    'Say why the photographs were taken where they were, and what the places share with the clothes: the stone, the light, the quiet. Three or four paragraphs are enough. The photographs carry the rest, and the index at the back lists every look and every piece.',
};

function buildFashion(): { pages: BookPage[]; masters: MasterPage[] } {
  const { W, H } = FP;
  const masters = [
    makeMaster(FP_ID, 'm_look', 'A — Look', 'image_led',
      'One tall look photograph with its number set huge in cerise across the photograph\'s edge, and its credits in mono.', F.paper,
      fLookFrames({ rh: 'Story name', number: '00', credits: lookCredits('00') })),
    makeMaster(FP_ID, 'm_opener', 'B — Story opener', 'chapter_opener',
      'A full-bleed location photograph with the story\'s number, photographer and title in white at the foot.', F.paper,
      fOpenerFrames({ photo: 'stair', fx: 45, fy: 55, alt: 'A spiral concrete stair under a round skylight', kicker: 'Story — Photographed by Photographer name', title: 'Story name' })),
    makeMaster(FP_ID, 'm_diptych', 'C — Two looks', 'image_gallery',
      'Two looks side by side, their numbers across the foot of each photograph, credits beneath.', F.paper,
      fDiptychFrames({ rh: 'Story name', numbers: ['00', '00'], credits: [pairCredits('00'), pairCredits('00')] })),
    makeMaster(FP_ID, 'm_essay', 'D — Text with a location photograph', 'editorial_text',
      'A large Italiana heading, a standfirst, two columns of text and a wide location photograph at the foot.', F.paper,
      fEssayFrames({ rh: 'Section', heading: 'Heading', stand: 'A standfirst of one or two sentences.', body: 'Two columns of text. Replace with your own words.', photo: 'alpine', fx: 40, fy: 46, alt: 'A stone house above a sea of cloud', caption: 'Caption.' })),
    makeMaster(FP_ID, 'm_quote', 'E — Quote', 'quote_page',
      'A black page holding one line in white Italiana, its attribution in rose.', F.ink,
      fQuoteFrames({ quote: '“One line, set large.”', attribution: 'Name' })),
  ];
  const [mLook, mOpener, mDiptych, mEssay, mQuote] = masters;

  const entry = (i: number, y: number, page: string, title: string): BookElement[] => [
    RH(`e${i}_n`, [14, y + 2.5, 30, 5], page, { ...fType.credit, size: 7.5, color: F.cerise }, `Entry ${i} page`),
    T(`e${i}_t`, `Entry ${i} title`, 'subheading', [FX(2), y, FS(10), 12], title, { font: F.italiana, size: 26, color: F.ink, lh: 1.0 }),
  ];
  const qa = (i: number, y: number, q: string, a: string, h: number): BookElement[] => [
    T(`q${i}`, `Question ${i}`, 'subheading', [14, y, FS(12), 8], q, { font: F.karla, size: 10, weight: 600, color: F.ink, lh: 1.3 }),
    T(`a${i}`, `Answer ${i}`, 'body', [14, y + 10, FS(12), h], a, { ...fType.body, size: 10.5, cols: 2, gap: 6 }),
  ];
  const indexEntry = (i: number, x: number, y: number, number: string, pieces: string): BookElement[] => [
    ...EMPTY(`ix${i}`, FASHION, [x, y, 58, 82], F.surface, `Look ${number}, small`),
    RH(`ix${i}_n`, [x + 64, y - 3, 42.5, 22.5], number, { ...fType.number, size: 48, lh: 1.0 }, 'Look number'),
    T(`ix${i}_c`, `Look ${number} pieces`, 'caption', [x + 64, y + 20, 42.5, 62], pieces, fType.credit),
  ];
  const cell = (i: number, col: number, row: number, photo: PremiumPhotoKey | null, label: string, fx = 50, fy = 50): BookElement[] => {
    const box: Box = [FX(col * 4), 34 + row * 90, FS(4), 78];
    const out = photo
      ? [IMG(`c${i}`, `Contact frame ${i} (location)`, box, photo, { alt: 'A location photograph', fx, fy, gray: true })]
      : EMPTY(`c${i}`, FASHION, box, F.surface, 'A frame from the shoot');
    out.push(T(`c${i}_label`, `Contact frame ${i} label`, 'caption', [box[0], box[1] + 80, FS(4), 5], label, { ...fType.credit, color: F.muted }));
    return out;
  };
  const [spreadL, spreadR] = spreadHalves(W, H, 'pavilion', { zoom: 1.3, centre: 56, fy: 50, alt: 'A long corridor of stone and timber fins, striped with sunlight' });

  const pages = makePages(FP_ID, [
    {
      key: 'p01', label: 'Front cover', role: 'front_cover', bg: F.paper, chapterId: 'ch_open',
      els: [
        T('brand', 'Brand and season', 'subheading', [14, 9, FS(12), 5], 'Brand name — Season Year', { ...fType.rh, size: 7.5, color: F.ink, ls: 0.14 }),
        ...EMPTY('cover', 'Cover photograph — drop a photo here', [14, 18, FS(12), 262], F.surface, 'The cover photograph'),
        T('title', 'Book title', 'display', [14, 250, FS(12), 71], 'Collection\nname', { font: F.italiana, size: 96, color: F.ink, lh: 0.86 }),
      ],
    },
    {
      key: 'p02', label: 'Frontispiece', role: 'full_bleed_image', bg: F.paper, chapterId: 'ch_open',
      els: [IMG('photo', 'Frontispiece photograph (location)', [-B, -B, W + 2 * B, H + 2 * B], 'sculpture', { alt: 'A white gallery with a stone sculpture on a plinth', fx: 55, fy: 50 })],
    },
    {
      key: 'p03', label: 'Title page', role: 'title_page', bg: F.paper, chapterId: 'ch_open',
      els: [
        T('title', 'Book title', 'display', [14, 124, FS(12), 24], 'Collection name', { font: F.italiana, size: 52, color: F.ink, lh: 1.0, align: 'center' }),
        RULE('rule', 'Title rule', [112.5, 156, 20], F.cerise, 0.5),
        T('season', 'Brand and season', 'subheading', [14, 163, FS(12), 5], 'Brand name — Season Year', { ...fType.rh, size: 7.5, color: F.ink, align: 'center', ls: 0.14 }),
        T('credit', 'Photographer', 'caption', [14, 171, FS(12), 5], 'Photographed by Photographer name', { ...fType.credit, color: F.muted, align: 'center' }),
      ],
    },
    {
      key: 'p04', label: 'Credits', role: 'copyright', bg: F.paper, chapterId: 'ch_open',
      els: [
        fRH('Credits'),
        T('heading', 'Heading', 'heading', [14, 22, FS(6), 16], 'Credits', { ...fType.heading, size: 36 }),
        T('credits1', 'Credits, left', 'caption', [14, 60, FS(4), 120],
          'Creative direction\nName\n\nPhotography\nPhotographer name\n\nStyling\nName\n\nHair and make-up\nName',
          fType.credit),
        T('credits2', 'Credits, right', 'caption', [FX(4), 60, FS(4), 120],
          'Models\nName, Agency name\nName, Agency name\n\nCasting\nName\n\nLocations\nPlace name, City\n\nProduction\nCompany name',
          fType.credit),
        T('colophon', 'Colophon', 'caption', [FX(8), 196, FS(4), 112],
          'Collection name\nPublished by Brand name, City\n\nPhotographs © Photographer name. Text © Brand name. All rights reserved. No part of this book may be reproduced without written permission.\n\nSet in Italiana, Karla and Space Mono.\nISBN to be added',
          { ...fType.credit, color: F.muted, valign: 'bottom' }),
      ],
    },
    {
      key: 'p05', label: 'Contents', role: 'table_of_contents', bg: F.paper, chapterId: 'ch_open',
      els: [
        fRH('Contents'),
        T('heading', 'Heading', 'heading', [14, 22, FS(12), 16], 'Contents', { ...fType.heading, size: 36 }),
        ...entry(1, 62, '06', 'A note from the designer'),
        ...entry(2, 96, '07', 'Story one: Story name'),
        ...entry(3, 130, '10', 'On location'),
        ...entry(4, 164, '12', 'Story two: Story name'),
        ...entry(5, 198, '14', 'In conversation'),
        ...entry(6, 232, '15', 'Selects'),
        ...entry(7, 266, '17', 'Index of looks'),
        fFolio(),
      ],
    },
    {
      key: 'p06', label: 'A note from the designer', role: 'introduction', bg: F.paper, chapterId: 'ch_open', master: mEssay,
      els: fEssayFrames({
        rh: 'A note from the designer', heading: 'A note from\nthe designer',
        stand: 'Where the collection began, what it is made of and who it is for, in a sentence or two.',
        body: FP_TEXT.intro, photo: 'alpine', fx: 40, fy: 46, alt: 'A stone house above a sea of cloud',
        caption: 'The first location. Photograph by Photographer name.',
      }),
    },
    {
      key: 'p07', label: 'Story one', role: 'chapter_opener', bg: F.paper, chapterId: 'ch_story1', master: mOpener,
      els: fOpenerFrames({ photo: 'stair', fx: 45, fy: 55, alt: 'A spiral concrete stair under a round skylight', kicker: 'Story one — Photographed by Photographer name', title: 'Story name' }),
    },
    {
      key: 'p08', label: 'Look 01', role: 'image_led', bg: F.paper, chapterId: 'ch_story1', master: mLook,
      els: fLookFrames({ rh: 'Story one', number: '01', credits: lookCredits('01') }),
    },
    {
      key: 'p09', label: 'Looks 02 and 03', role: 'image_gallery', bg: F.paper, chapterId: 'ch_story1', master: mDiptych,
      els: fDiptychFrames({ rh: 'Story one', numbers: ['02', '03'], credits: [pairCredits('02'), pairCredits('03')] }),
    },
    {
      key: 'p10', label: 'On location, left', role: 'full_bleed_image', bg: F.paper, chapterId: 'ch_story1',
      els: [spreadL],
    },
    {
      key: 'p11', label: 'On location, right', role: 'full_bleed_image', bg: F.paper, chapterId: 'ch_story1',
      els: [
        spreadR,
        T('caption', 'Spread caption', 'caption', [FX(4), 314, FS(8), 5], 'On location. Photograph by Photographer name.', { ...fType.credit, align: 'right' }),
      ],
    },
    {
      key: 'p12', label: 'Story two', role: 'chapter_opener', bg: F.paper, chapterId: 'ch_story2', master: mOpener,
      els: fOpenerFrames({ photo: 'courtyard', fx: 34, fy: 60, alt: 'A concrete courtyard around a long dark pool', kicker: 'Story two — Photographed by Photographer name', title: 'Story name' }),
    },
    {
      key: 'p13', label: 'Look 04', role: 'image_led', bg: F.paper, chapterId: 'ch_story2', master: mLook,
      els: fLookFrames({ rh: 'Story two', number: '04', credits: lookCredits('04') }),
    },
    {
      key: 'p14', label: 'In conversation', role: 'interview', bg: F.paper, chapterId: 'ch_story2',
      els: [
        fRH('In conversation'),
        ...PORTRAIT('portrait', [14, 18, FS(5), 120], F.surface, 'Portrait of the photographer'),
        T('kicker', 'Interview label', 'subheading', [FX(5), 18, FS(7), 5], 'In conversation', { ...fType.rh, size: 7.5, color: F.cerise, ls: 0.14 }),
        T('name', 'Photographer name', 'heading', [FX(5), 27, FS(7), 36], 'Photographer\nname', { ...fType.heading, size: 40 }),
        T('intro', 'Interview introduction', 'body', [FX(5), 66, FS(7), 64],
          'We met the photographer between two days of shooting. Replace this with two or three sentences on who they are, how they work and what you wanted to ask.',
          { ...fType.stand, size: 11.5, lh: 1.45 }),
        ...qa(1, 160, 'How do you choose a location?',
          'Replace this with the photographer\'s own words. Keep the rhythm of speech, the asides and the pauses, and cut only what repeats. An answer of about a hundred words sits well here, in two columns under its question. Ask for the practical side as well as the idea: how many places they saw before choosing, what time of day they shot, and what the place did to the clothes that a studio could not.',
          34),
        ...qa(2, 210, 'What makes a photograph of clothes more than a catalogue?',
          'A good answer names a real picture from the shoot and says what happened just before it was taken. Ask about light, about waiting, about the moment a model stopped posing and the clothes started to move. Keep the answer to the photograph the reader can see, not the shoot in general.',
          32),
        ...qa(3, 258, 'Which frame would you keep if you could keep only one?',
          'Close on an answer that points to a photograph in the book, so the reader can turn back to it and look again. Short answers land well at the foot of the page; a frame number from the selects opposite makes a good last word. Thank the photographer by name, and say where readers can see more of the work.',
          30),
        fFolio(),
      ],
    },
    {
      key: 'p15', label: 'Selects', role: 'image_gallery', bg: F.paper, chapterId: 'ch_story2',
      els: [
        fRH('Selects'),
        T('heading', 'Heading', 'heading', [14, 15, FS(8), 17], 'Selects', { ...fType.heading, size: 36 }),
        ...cell(1, 0, 0, null, 'Frame 01 — Look 02'),
        ...cell(2, 1, 0, 'doorway', 'Frame 02 — Location', 50, 50),
        ...cell(3, 2, 0, null, 'Frame 03 — Look 03'),
        ...cell(4, 0, 1, 'interior', 'Frame 04 — Location', 40, 30),
        ...cell(5, 1, 1, null, 'Frame 05 — Look 01'),
        ...cell(6, 2, 1, 'pavilion', 'Frame 06 — Location', 82, 50),
        ...cell(7, 0, 2, null, 'Frame 07 — Look 04'),
        ...cell(8, 1, 2, 'sanctuary', 'Frame 08 — Location', 50, 60),
        ...cell(9, 2, 2, null, 'Frame 09 — Look 04'),
        fFolio(),
      ],
    },
    {
      key: 'p16', label: 'Quote', role: 'quote_page', bg: F.ink, chapterId: 'ch_close', master: mQuote,
      els: fQuoteFrames({
        quote: '“Set one line from the photographer or the designer here, large enough to stop the page.”',
        attribution: 'Photographer name, in conversation',
      }),
    },
    {
      key: 'p17', label: 'Index of looks', role: 'closing_page', bg: F.paper, chapterId: 'ch_close',
      els: [
        fRH('Index of looks'),
        T('heading', 'Heading', 'heading', [14, 22, FS(12), 16], 'Index of looks', { ...fType.heading, size: 36 }),
        ...indexEntry(1, 14, 54, '01', 'Coat — Designer name\nTrousers — Designer name\nShoes — Designer name\nPage 08'),
        ...indexEntry(2, FX(6), 54, '02', 'Dress — Designer name\nEarrings — Designer name\nPage 09'),
        ...indexEntry(3, 14, 150, '03', 'Dress — Designer name\nEarrings — Designer name\nPage 09'),
        ...indexEntry(4, FX(6), 150, '04', 'Coat — Designer name\nTrousers — Designer name\nShoes — Designer name\nPage 13'),
        RULE('rule', 'Index rule', [14, 278, FS(12)], F.ink, 0.2, 0.3),
        T('note', 'Index note', 'caption', [14, 284, FS(6), 20],
          'Replace each entry with the pieces in the look, their designers and the page it appears on. Add a row for every look in the book.',
          { ...fType.credit, color: F.muted }),
        T('thanks', 'Thanks', 'body', [FX(6), 284, FS(6), 26],
          'With thanks to everyone on set and in the workshops, and to the places that let us in. Replace with your own thanks.',
          { ...fType.stand, size: 11.5, lh: 1.45 }),
        fFolio(),
      ],
    },
    {
      key: 'p18', label: 'Back cover', role: 'back_cover', bg: F.ink, chapterId: 'ch_close',
      els: [
        T('title', 'Book title', 'heading', [14, 140, FS(12), 22], 'Collection name', { font: F.italiana, size: 44, color: WHITE, lh: 1.0, align: 'center' }),
        T('season', 'Brand and season', 'caption', [14, 168, FS(12), 5], 'Brand name — Season Year', { ...fType.rh, size: 7.5, color: F.rose, align: 'center', ls: 0.14 }),
        RECT('barcode', 'Barcode area', [181, 272, 50, 28], WHITE),
        T('barcode_note', 'Barcode note', 'caption', [181, 302, 50, 5], 'ISBN barcode', { ...fType.credit, color: F.rose, align: 'center' }),
        T('publisher', 'Publisher', 'caption', [14, 302, 140, 5], 'Company name · Website address', { ...fType.credit, color: F.rose }),
      ],
    },
  ]);
  return { pages, masters };
}

const FASHION_BOOK: PremiumSpec = {
  id: FP_ID,
  name: 'Fashion & Photography',
  category: CATEGORY,
  description:
    'A tall fashion and photography book: story openers on location photographs, look pages with the look number set huge across the picture\'s edge, mono credits, a contact sheet of selects, an interview and an index of looks.',
  tagline: 'Looks, locations and the photographer, with huge cerise look numbers across each picture\'s edge.',
  signature: 'Each look\'s number is set huge in cerise Italiana across the edge of its photograph, half on the picture and half on the paper.',
  tags: ['fashion', 'photography', 'lookbook', 'collection', 'premium'],
  documentKind: 'book',
  coverImage: PREMIUM_PHOTOS.stair.url,
  dimensions: dims(FP.W, FP.H, { top: 16, bottom: 20, inner: 14, outer: 14 }, 12, 4, 4.9, 'Fashion & Photography 245 × 330'),
  designSystem: designSystem({
    name: 'Fashion & Photography',
    paper: F.paper,
    surface: F.surface,
    ink: F.ink,
    mutedInk: F.muted,
    accent: F.cerise,
    secondary: F.rose,
    extra: [WHITE],
    display: F.italiana,
    heading: F.italiana,
    body: F.karla,
    caption: F.mono,
    quote: F.italiana,
    numerical: F.italiana,
    scale: { displayPt: 150, headingPt: 44, subheadingPt: 12.5, bodyPt: 9.5, captionPt: 7, quotePt: 40, folioPt: 7.5 },
    minBodyPt: 9,
    baselineMm: 4.9,
    margins: { top: 16, bottom: 20, inner: 14, outer: 14 },
    columns: 12,
    gutterMm: 4,
  }),
  chapters: [
    { id: 'ch_open', number: 1, title: 'Opening', subtitle: 'Cover, credits, contents and a note from the designer', orderIndex: 0 },
    { id: 'ch_story1', number: 2, title: 'Story one', orderIndex: 1 },
    { id: 'ch_story2', number: 3, title: 'Story two', subtitle: 'With the conversation and the selects', orderIndex: 2 },
    { id: 'ch_close', number: 4, title: 'Closing', subtitle: 'Quote and index of looks', orderIndex: 3 },
  ],
  print: { bindingType: 'layflat', paperStockName: '170 gsm gloss art', coverBoardCaliperMm: 2.5, exportSpreads: true },
  showcase: [[0], [5, 6], [7, 8]],
  build: buildFashion,
};

export const LUXURY_SPECS: PremiumSpec[] = [LUXURY_LIFESTYLE, CORPORATE, MINIMAL, ANNIVERSARY, FASHION_BOOK];
