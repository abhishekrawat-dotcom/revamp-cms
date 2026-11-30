import type { BookElement, BookPage, MasterPage } from '../../types/bookstudio';
import {
  PREMIUM_PHOTOS,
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
  frame,
  makeMaster,
  makePages,
  dims,
  designSystem,
} from './kit';
import type { Box, ChartOpts, TextOpts, PremiumPhotoKey, PremiumSpec } from './kit';

/* Premium templates for places and institutions (Books Phase 5, 30 Nov 2026): four in Architecture & Interior Design
   (an interior design showcase, a real estate development book, an urban development plan, a landscape and
   infrastructure book) and one in Corporate & Institutional (an institution's anniversary volume). Each is its own layout
   system, like the Phase 3 five in premiumTemplates.ts: its own page size, margins, grid and baseline, a Google Fonts
   pairing no other template uses, a palette suited to its subject, 3–5 master pages built from the same frames as its
   pages, and one memorable move with everything else kept quiet.
     - Every word is template text ("Project name", "Institution name"); charts carry round sample figures and say so.
     - Plans, sections, site plans, maps and diagrams are empty drawing frames on a quiet tint ("Plan — drop a plan or
       section here"); people are empty portrait frames. No sample photo stands for a person the book is about.
     - Photos are the sample photos in books/samples/ (the kit's IMG gives each its true pixel size). */

const WHITE = '#FFFFFF';

/* ---------- local helpers (the kit's frames, put together for these five) ---------- */

/** two decimals: frame geometry stays readable in the editor */
const r2 = (n: number) => Math.round(n * 100) / 100;

/** an empty drawing frame on a quiet tint, named for what it waits for: "Plan — drop a plan or section here" */
function DRAW(key: string, kind: string, box: Box, tint: string, alt: string): BookElement[] {
  return EMPTY(key, `${kind} — drop a plan or section here`, box, tint, alt);
}

/** a material or colour chip with a hairline edge, so the palest one still shows on the paper */
function SWATCH(key: string, name: string, box: Box, fill: string, edge: string): BookElement {
  return frame(key, name, 'shape', box, { shape: { shapeKind: 'rectangle', fill, stroke: edge, strokeWidthMm: 0.2, cornerRadiusMm: 0 } });
}

/** an outline only: a site boundary, a ring */
function OUTLINE(key: string, name: string, box: Box, stroke: string, weightMm: number, kind: 'frame' | 'ellipse' = 'frame'): BookElement {
  return frame(key, name, 'shape', box, { shape: { shapeKind: kind, fill: 'transparent', stroke, strokeWidthMm: weightMm, cornerRadiusMm: 0 } });
}

/** a vertical hairline: [x, y, height] */
function VRULE(key: string, name: string, at: [number, number, number], color: string, weightMm = 0.25): BookElement {
  return RECT(key, name, [at[0], at[1], weightMm, at[2]], color);
}

/* =====================================================================================================================
   1  ROOMS & MATERIALS — an interior design showcase. 240 × 310 mm portrait. Prata and Manrope on limewash
      paper, with a smoke-slate accent. Each room is a spread: a typographic opener whose palette is set as four large
      material blocks, then the room's photograph. The one move: a rail of material swatches beside every room
      photograph, each named with its finish, like a designer's sample board; the materials index gathers them all.
   ===================================================================================================================== */

const IN_ID = 'tpl_premium_interior_showcase';
const IN = { W: 240, H: 310 };
const INT = {
  paper: '#F2F0EB',
  surface: '#E5E2DA',
  ink: '#23221F',
  muted: '#6F6B63',
  slate: '#3F4A5A',
  oak: '#9A8468',
  edge: '#D2CEC5',
  serif: 'Prata',
  sans: 'Manrope',
};

interface Mat {
  name: string;
  note: string;
  color: string;
}
const MAT = {
  travertine: { name: 'Travertine', note: 'Honed · Supplier name', color: '#D6C9B1' } as Mat,
  limewash: { name: 'Limewash', note: 'Walls · Supplier name', color: '#E9E5DC' } as Mat,
  linen: { name: 'Linen', note: 'Curtains · Supplier name', color: '#DCD5C6' } as Mat,
  oak: { name: 'Oak', note: 'Oiled floor · Supplier name', color: '#A3845E' } as Mat,
  bronze: { name: 'Bronze', note: 'Patinated · Supplier name', color: '#6A5536' } as Mat,
  basalt: { name: 'Basalt', note: 'Plinths · Supplier name', color: '#3B3C3D' } as Mat,
  plaster: { name: 'Plaster', note: 'Polished · Supplier name', color: '#ECEAE4' } as Mat,
  smoke: { name: 'Smoked glass', note: 'Screens · Supplier name', color: '#8D9AA4' } as Mat,
  olive: { name: 'Olive lacquer', note: 'Joinery · Supplier name', color: '#6C7354' } as Mat,
  walnut: { name: 'Walnut', note: 'Furniture · Supplier name', color: '#5E4532' } as Mat,
  wool: { name: 'Wool bouclé', note: 'Upholstery · Supplier name', color: '#E4DDD0' } as Mat,
  steel: { name: 'Blackened steel', note: 'Rails · Supplier name', color: '#4A4D50' } as Mat,
};

const iType = {
  rh: { font: INT.sans, size: 7.5, weight: 500, color: INT.muted, ls: 0.16, upper: true, lh: 1.2, valign: 'middle' } as TextOpts,
  folio: { font: INT.sans, size: 8, color: INT.muted, align: 'center', valign: 'middle', lh: 1.2 } as TextOpts,
  label: { font: INT.sans, size: 7.5, weight: 600, color: INT.slate, ls: 0.14, upper: true, lh: 1.3 } as TextOpts,
  heading: { font: INT.serif, size: 26, color: INT.ink, lh: 1.1 } as TextOpts,
  stand: { font: INT.serif, size: 12.5, color: INT.muted, lh: 1.4 } as TextOpts,
  body: { font: INT.sans, size: 9, color: INT.ink, lh: 1.6 } as TextOpts,
  caption: { font: INT.sans, size: 7.5, color: INT.muted, lh: 1.5 } as TextOpts,
  swatch: { font: INT.sans, size: 7.5, color: INT.ink, lh: 1.45 } as TextOpts,
};

const iRH = (text: string) => RH('rh', [18, 10, 204, 5], text, iType.rh);
const iFolio = () => FOLIO([110, 293, 20, 5], iType.folio);

/* the room photograph and, beside it, the rail: five swatches, each named with its finish */
function iPlateFrames(c: { rh: string; photo: PremiumPhotoKey; fx: number; fy: number; alt: string; mats: Mat[]; caption: string }): BookElement[] {
  const out: BookElement[] = [
    iRH(c.rh),
    IMG('photo', 'Room photograph', [18, 20, 168, 236], c.photo, { alt: c.alt, fx: c.fx, fy: c.fy }),
    T('rail_label', 'Materials label', 'subheading', [192, 20, 30, 5], 'Materials', iType.label),
  ];
  c.mats.forEach((m, i) => {
    const y = 28 + i * 46;
    out.push(
      SWATCH(`sw${i + 1}`, `Material swatch ${i + 1}`, [192, y, 30, 26], m.color, INT.edge),
      T(`mat${i + 1}`, `Material ${i + 1}: name and finish`, 'caption', [192, y + 28, 30, 15], `${m.name}\n${m.note}`, iType.swatch),
    );
  });
  out.push(T('caption', 'Room caption', 'caption', [18, 262, 168, 18], c.caption, iType.caption), iFolio());
  return out;
}

/* a room opens on type and its palette: the number, the name, a short introduction and four large material blocks */
function iOpenerFrames(c: { no: string; name: string; intro: string; mats: Mat[] }): BookElement[] {
  const out: BookElement[] = [
    T('no', 'Room number', 'display', [18, 20, 150, 44], c.no, { font: INT.sans, size: 96, weight: 300, color: INT.slate, lh: 1.0, ls: -0.02 }),
    T('name', 'Room name', 'heading', [18, 66, 204, 18], c.name, { font: INT.serif, size: 36, color: INT.ink, lh: 1.05 }),
    RULE('rule', 'Room rule', [18, 91, 24], INT.slate, 0.35),
    T('intro', 'Room introduction', 'body', [18, 99, 140, 62], c.intro, { font: INT.sans, size: 10, color: INT.ink, lh: 1.6 }),
    T('palette', 'Palette label', 'subheading', [18, 172, 204, 5], 'The palette', iType.label),
  ];
  c.mats.forEach((m, i) => {
    const x = 18 + i * 52;
    out.push(
      SWATCH(`sw${i + 1}`, `Palette swatch ${i + 1}`, [x, 180, 48, 78], m.color, INT.edge),
      T(`mat${i + 1}`, `Palette material ${i + 1}`, 'caption', [x, 262, 48, 16], `${m.name}\n${m.note}`, iType.swatch),
    );
  });
  out.push(iFolio());
  return out;
}

function iTextFrames(c: { rh: string; heading: string; stand: string; body: string }): BookElement[] {
  return [
    iRH(c.rh),
    T('heading', 'Heading', 'heading', [18, 24, 204, 14], c.heading, iType.heading),
    RULE('rule', 'Heading rule', [18, 41, 24], INT.slate, 0.35),
    T('stand', 'Standfirst', 'subheading', [18, 46, 160, 20], c.stand, iType.stand),
    T('body', 'Body text (two columns)', 'body', [18, 76, 204, 196], c.body, { ...iType.body, cols: 2, gap: 8 }),
    iFolio(),
  ];
}

function iFullFrames(c: { photo: PremiumPhotoKey; fx: number; fy: number; alt: string }): BookElement[] {
  return [IMG('photo', 'Full-bleed photograph', [-3, -3, 246, 316], c.photo, { alt: c.alt, fx: c.fx, fy: c.fy })];
}

/** a master frame made shorter on one page (the page's own frame is then marked as changed from the master) */
function withHeight(els: BookElement[], key: string, heightMm: number): BookElement[] {
  return els.map((el) => (el.id === key ? { ...el, heightMm } : el));
}

function buildInterior(): { pages: BookPage[]; masters: MasterPage[] } {
  const salonPlate = [MAT.travertine, MAT.limewash, MAT.linen, MAT.oak, MAT.bronze];
  const galleryPlate = [MAT.plaster, MAT.basalt, MAT.travertine, MAT.smoke, MAT.steel];
  const plateCaption = (room: string) =>
    `${room}. Say what the room is for, where the photograph was taken from and at what time of day. Replace with your own caption and the photographer's name.`;
  const masters = [
    makeMaster(IN_ID, 'm_plate', 'A — Room plate with material rail', 'image_led',
      'The room photograph and, beside it, a rail of five material swatches, each named with its finish.', INT.paper,
      iPlateFrames({ rh: 'Room name', photo: 'interior', fx: 50, fy: 60, alt: 'A room photograph', mats: salonPlate, caption: plateCaption('Room name') })),
    makeMaster(IN_ID, 'm_opener', 'B — Room opener', 'chapter_opener',
      'The room number and name, a short introduction and the room\'s palette as four large material blocks.', INT.paper,
      iOpenerFrames({
        no: '00',
        name: 'Room name',
        intro: 'Two or three sentences on the room: what it is for, who uses it and the light it gets.',
        mats: [MAT.travertine, MAT.limewash, MAT.linen, MAT.oak],
      })),
    makeMaster(IN_ID, 'm_text', 'C — Text page', 'two_column',
      'A heading, a short rule, a standfirst in Prata and two columns of text.', INT.paper,
      iTextFrames({ rh: 'Section name', heading: 'Heading', stand: 'A standfirst of one or two sentences.', body: 'Two columns of text. Replace with your own words.' })),
    makeMaster(IN_ID, 'm_full', 'D — Full-bleed photograph', 'full_bleed_image',
      'One photograph to the edges of the page.', INT.paper,
      iFullFrames({ photo: 'stair', fx: 42, fy: 50, alt: 'A full-bleed photograph' })),
  ];
  const [mPlate, mOpener, mText, mFull] = masters;

  const essayBody =
    'Replace this essay with your own. It can follow one idea through the whole house: how daylight moves through the rooms over a day, how the plaster was mixed and laid, why the stone was left unfilled and how it has worn where people walk most.\n\n' +
    'Name the people who made things by hand, and what each of them brought: the plasterer, the joiner, the metalworker, the weaver. Readers remember a person and a decision more readily than a list of finishes.\n\n' +
    'A third paragraph can say what the studio would do differently next time, or what the clients have changed since they moved in. Rooms go on being made after the photographs are taken, and a book that admits it reads as more honest.\n\n' +
    'Close by pointing the reader to the plans and the materials index at the back, where every finish in these pages is listed with its supplier.';
  const indexMats: Mat[] = [MAT.travertine, MAT.limewash, MAT.linen, MAT.oak, MAT.bronze, MAT.basalt, MAT.plaster, MAT.smoke, MAT.olive, MAT.walnut, MAT.wool, MAT.steel];
  const indexRooms = ['Salon', 'Salon', 'Salon', 'Salon', 'Salon', 'Gallery', 'Gallery', 'Gallery', 'Kitchen', 'Library', 'Salon', 'Stair'];
  const fiveChips = [MAT.travertine, MAT.limewash, MAT.oak, MAT.smoke, MAT.bronze];

  const pages = makePages(IN_ID, [
    {
      key: 'p01', label: 'Front cover', role: 'front_cover', bg: INT.paper, chapterId: 'ch_front',
      els: [
        IMG('photo', 'Cover photograph', [18, 18, 168, 222], 'pavilion', { alt: 'A travertine corridor with timber fins', fx: 66, fy: 50 }),
        ...fiveChips.map((m, i) => SWATCH(`sw${i + 1}`, `Cover swatch ${i + 1}`, [192, r2(18 + i * 45.2), 30, 41], m.color, INT.edge)),
        T('title', 'Book title', 'display', [18, 250, 204, 18], 'Rooms & Materials', { font: INT.serif, size: 40, color: INT.ink, lh: 1.05 }),
        T('sub', 'Subtitle', 'subheading', [18, 272, 204, 8], 'Interiors by Studio name', { font: INT.sans, size: 10, color: INT.muted, lh: 1.3 }),
      ],
    },
    {
      key: 'p02', label: 'Copyright', role: 'copyright', bg: INT.paper, chapterId: 'ch_front',
      els: [
        T('colophon', 'Copyright and colophon', 'caption', [18, 196, 130, 84],
          'Rooms & Materials\nPublished by Organisation name, City\n\nText © the authors and Studio name. Photographs © Photographer name. Plans © Studio name. All rights reserved. No part of this book may be reproduced without written permission from the publisher.\n\nMaterial colours are printed as closely as the paper allows; ask the suppliers for samples.\n\nSet in Prata and Manrope.\nISBN to be added',
          { ...iType.caption, lh: 1.6, valign: 'bottom' }),
      ],
    },
    {
      key: 'p03', label: 'Title page', role: 'title_page', bg: INT.paper, chapterId: 'ch_front',
      els: [
        T('studio', 'Studio name', 'subheading', [18, 110, 204, 5], 'Studio name', iType.label),
        T('title', 'Book title', 'display', [18, 118, 204, 16], 'Rooms & Materials', { font: INT.serif, size: 36, color: INT.ink, lh: 1.05 }),
        T('sub', 'Subtitle', 'subheading', [18, 138, 204, 8], 'Rooms, their materials and the light between them', iType.stand),
        ...fiveChips.map((m, i) => SWATCH(`sw${i + 1}`, `Title swatch ${i + 1}`, [18 + i * 11, 156, 9, 9], m.color, INT.edge)),
        T('publisher', 'Publisher', 'caption', [18, 282, 204, 6], 'Published by Organisation name', iType.caption),
      ],
    },
    {
      key: 'p04', label: 'Contents', role: 'table_of_contents', bg: INT.paper, chapterId: 'ch_front',
      els: [
        iRH('Rooms & Materials'),
        T('heading', 'Heading', 'heading', [18, 24, 204, 14], 'Contents', iType.heading),
        RULE('rule', 'Heading rule', [18, 41, 24], INT.slate, 0.35),
        T('entries', 'Contents entries', 'body', [18, 54, 150, 84],
          'A note from the studio\n01  The Salon\nLight, plaster and stone\n02  The Gallery\nPlans\nDetails\nMaterials index\nCredits',
          { font: INT.serif, size: 15, color: INT.ink, lh: 1.85 }),
        T('numbers', 'Contents page numbers', 'caption', [168, 54, 54, 84], '5\n6\n8\n10\n12\n13\n15\n16',
          { font: INT.serif, size: 15, color: INT.muted, lh: 1.85, align: 'right' }),
        IMG('photo', 'Contents photograph', [18, 168, 100, 108], 'doorway', { alt: 'A doorway onto a garden path', fx: 50, fy: 55 }),
        T('photo_cap', 'Contents photograph caption', 'caption', [124, 252, 98, 24], 'The garden door, from the hall. Replace with a photograph and caption of your own.', { ...iType.caption, valign: 'bottom' }),
        iFolio(),
      ],
    },
    {
      key: 'p05', label: 'A note from the studio', role: 'introduction', bg: INT.paper, chapterId: 'ch_front', master: mText,
      els: [
        ...iTextFrames({
          rh: 'Introduction',
          heading: 'A note from the studio',
          stand: 'Why these rooms, and what holds them together.',
          body:
            'This book walks through the rooms of one project, one room at a time, and through the materials each is made from. Replace this note with your own: who the clients are, what they asked for and what the place was like before the work began.\n\n' +
            'Say what the studio set out to do. Perhaps the brief was a quieter house, or more light in the rooms people use most, or a way to keep what was good about the old building while making it work for a family today. Name the decisions that mattered and the ones that were hard to make.\n\n' +
            'Each room opens on its palette, the four materials that give it its character, and turns to a photograph with every material named beside it. The materials index at the back gathers them all, with their finishes and suppliers, so a reader can ask for a sample of anything they see.\n\n' +
            'Use a last paragraph to thank the clients, the makers and the craftspeople whose work fills these pages.',
        }).map((el) => (el.id === 'body' ? { ...el, widthMm: 150, heightMm: 130, textStyle: { ...el.textStyle!, fontSizePt: 10, columns: 1, columnGapMm: 0 } } : el)),
        ...PORTRAIT('portrait', [18, 214, 46, 60], INT.surface, 'Portrait of the principal designer'),
        T('sign_name', 'Signature name', 'heading', [72, 250, 120, 8], 'Designer name', { font: INT.serif, size: 15, color: INT.ink, lh: 1.1 }),
        T('sign_role', 'Signature title', 'caption', [72, 260, 120, 8], 'Principal, Studio name', iType.caption),
      ],
    },
    {
      key: 'p06', label: 'Room 01: The Salon', role: 'chapter_opener', bg: INT.paper, chapterId: 'ch_salon', master: mOpener,
      els: iOpenerFrames({
        no: '01',
        name: 'The Salon',
        intro: 'A room for gathering, lit from three tall arched windows. Replace this with two or three sentences on what the room is for, who uses it and the light it gets through the day.',
        mats: [MAT.travertine, MAT.limewash, MAT.linen, MAT.oak],
      }),
    },
    {
      key: 'p07', label: 'The Salon', role: 'image_led', bg: INT.paper, chapterId: 'ch_salon', master: mPlate,
      els: iPlateFrames({ rh: 'The Salon', photo: 'interior', fx: 50, fy: 60, alt: 'A salon with arched windows and linen curtains', mats: salonPlate, caption: plateCaption('The salon, towards the arched windows') }),
    },
    {
      key: 'p08', label: 'Light, plaster and stone', role: 'two_column', bg: INT.paper, chapterId: 'ch_salon', master: mText,
      els: [
        ...withHeight(iTextFrames({
          rh: 'From the studio',
          heading: 'Light, plaster and stone',
          stand: 'An essay on the materials, and on the people who made them.',
          body: essayBody,
        }), 'body', 128),
        IMG('photo', 'Detail photograph', [18, 212, 204, 58], 'craft', { alt: 'Ceramic vessels on a workbench', fx: 30, fy: 86 }),
        T('photo_cap', 'Detail photograph caption', 'caption', [18, 273, 204, 6], 'Vessels in the maker\'s workshop. Replace with your own detail photograph.', iType.caption),
      ],
    },
    {
      key: 'p09', label: 'The stair', role: 'full_bleed_image', bg: INT.paper, chapterId: 'ch_salon', master: mFull,
      els: iFullFrames({ photo: 'stair', fx: 42, fy: 50, alt: 'A spiral concrete stair under an oculus' }),
    },
    {
      key: 'p10', label: 'Room 02: The Gallery', role: 'chapter_opener', bg: INT.paper, chapterId: 'ch_gallery', master: mOpener,
      els: iOpenerFrames({
        no: '02',
        name: 'The Gallery',
        intro: 'A long, quiet room for the clients\' collection, lit from above. Replace this with two or three sentences on the room and what it holds.',
        mats: [MAT.plaster, MAT.basalt, MAT.travertine, MAT.smoke],
      }),
    },
    {
      key: 'p11', label: 'The Gallery', role: 'image_led', bg: INT.paper, chapterId: 'ch_gallery', master: mPlate,
      els: iPlateFrames({ rh: 'The Gallery', photo: 'sculpture', fx: 62, fy: 55, alt: 'A gallery with a sculpture on a dark plinth', mats: galleryPlate, caption: plateCaption('The gallery, from the north door') }),
    },
    {
      key: 'p12', label: 'Plans', role: 'image_led', bg: INT.paper, chapterId: 'ch_gallery',
      els: [
        iRH('Plans'),
        T('heading', 'Heading', 'heading', [18, 24, 204, 14], 'Plans', iType.heading),
        ...DRAW('plan', 'Plan', [18, 44, 204, 148], INT.surface, 'Ground floor plan'),
        T('plan_cap', 'Plan caption', 'caption', [18, 195, 204, 6], 'Ground floor plan. Add the scale, the north point and the date of the drawing.', iType.caption),
        T('key', 'Room key', 'body', [18, 210, 60, 66],
          'Key\n1  Entrance hall\n2  Salon\n3  Gallery\n4  Stair\n5  Courtyard\n6  Studio',
          { font: INT.sans, size: 8.5, color: INT.ink, lh: 1.7 }),
        ...DRAW('section', 'Section', [84, 210, 138, 60], INT.surface, 'Section through the salon'),
        T('section_cap', 'Section caption', 'caption', [84, 272, 138, 8], 'Section through the salon and gallery.', iType.caption),
        iFolio(),
      ],
    },
    {
      key: 'p13', label: 'Details', role: 'image_gallery', bg: INT.paper, chapterId: 'ch_gallery',
      els: [
        iRH('Details'),
        IMG('d1', 'Detail photograph, wide', [18, 20, 204, 124], 'courtyard', { alt: 'A courtyard and pool seen from the salon', fx: 50, fy: 62 }),
        IMG('d2', 'Detail photograph, left', [18, 150, 100, 110], 'pavilion', { alt: 'Timber fins along the corridor', fx: 86, fy: 50 }),
        IMG('d3', 'Detail photograph, right', [122, 150, 100, 110], 'sanctuary', { alt: 'The garden pavilion in morning mist', fx: 50, fy: 58 }),
        T('caption', 'Details caption', 'caption', [18, 264, 204, 14],
          'Above: the courtyard, from the salon. Below: timber fins along the corridor; the garden pavilion in the morning. Replace with your own details.',
          iType.caption),
        iFolio(),
      ],
    },
    {
      key: 'p14', label: 'Quote', role: 'quote_page', bg: INT.paper, chapterId: 'ch_back',
      els: [
        iRH('Rooms & Materials'),
        T('quote', 'Quote', 'quote', [18, 84, 192, 116], '“A room is finished when every surface has something to say and none of them is shouting.”',
          { font: INT.serif, size: 28, color: INT.ink, lh: 1.25, valign: 'bottom' }),
        RULE('rule', 'Quote rule', [18, 208, 24], INT.slate, 0.35),
        T('attrib', 'Attribution', 'caption', [18, 213, 192, 8], 'Designer name, Principal, Studio name', { ...iType.caption, size: 8.5 }),
        iFolio(),
      ],
    },
    {
      key: 'p15', label: 'Materials index', role: 'closing_page', bg: INT.paper, chapterId: 'ch_back',
      els: [
        iRH('Materials index'),
        T('heading', 'Heading', 'heading', [18, 24, 204, 14], 'Materials index', iType.heading),
        T('intro', 'Introduction', 'body', [18, 42, 160, 12], 'Every material in this book, with its finish, its supplier and the room it was used in.', { ...iType.body, color: INT.muted }),
        ...indexMats.flatMap((m, i) => {
          const x = 18 + (i % 3) * 70;
          const y = 62 + Math.floor(i / 3) * 54;
          return [
            SWATCH(`sw${i + 1}`, `Index swatch ${i + 1}`, [x, y, 64, 30], m.color, INT.edge),
            T(`mat${i + 1}`, `Index material ${i + 1}`, 'caption', [x, y + 32, 64, 15], `${m.name}\n${m.note.replace(' · Supplier name', '')} · ${indexRooms[i]} · Supplier name`, iType.swatch),
          ];
        }),
        iFolio(),
      ],
    },
    {
      key: 'p16', label: 'Credits', role: 'acknowledgements', bg: INT.paper, chapterId: 'ch_back', master: mText,
      els: iTextFrames({
        rh: 'Credits',
        heading: 'Credits',
        stand: 'The people who made the rooms, and the book.',
        body:
          'Interior design\nStudio name\n\nArchitecture\nArchitect name\n\nPhotography\nPhotographer name\n\nPlaster and limewash\nMaker name\n\nJoinery\nMaker name\n\nMetalwork\nMaker name\n\nTextiles\nMaker name\n\n' +
          'Book design\nDesigner name\n\nThanks\nReplace these lines with the people who made the rooms and the book, and thank the clients for opening their doors.',
      }),
    },
    {
      key: 'p17', label: 'Back cover', role: 'back_cover', bg: INT.paper, chapterId: 'ch_back',
      els: [
        ...fiveChips.map((m, i) => SWATCH(`sw${i + 1}`, `Back cover swatch ${i + 1}`, [18 + i * 14, 26, 10, 10], m.color, INT.edge)),
        T('blurb', 'Back cover text', 'body', [18, 46, 150, 40],
          'Rooms, their materials and the light between them: an interior design studio\'s work, room by room, with every finish named.',
          { font: INT.serif, size: 15, color: INT.ink, lh: 1.35 }),
        T('publisher', 'Publisher', 'caption', [18, 266, 120, 14], 'Organisation name\nWebsite address', { ...iType.caption, valign: 'bottom' }),
        RECT('barcode', 'Barcode area', [172, 250, 50, 28], WHITE),
        T('barcode_note', 'Barcode note', 'caption', [172, 280, 50, 6], 'ISBN barcode', { ...iType.caption, align: 'center' }),
      ],
    },
  ]);
  return { pages, masters };
}

const INTERIOR: PremiumSpec = {
  id: IN_ID,
  name: 'Rooms & Materials',
  category: 'Architecture & Interior Design',
  description:
    'An interior design showcase, room by room: each room opens on its palette as large material blocks, then its photograph with every material named in a swatch rail beside it; an essay, plans, details and a materials index.',
  tagline: 'Room by room, every photograph with a rail of its named materials beside it.',
  signature: 'A rail of material swatches beside every room photograph, each named with its finish, like a designer\'s sample board.',
  tags: ['interiors', 'materials', 'rooms', 'design studio', 'premium'],
  documentKind: 'book',
  coverImage: PREMIUM_PHOTOS.pavilion.url,
  dimensions: dims(IN.W, IN.H, { top: 20, bottom: 26, inner: 18, outer: 18 }, 6, 8, 5.1, 'Rooms & Materials 240 × 310'),
  designSystem: designSystem({
    name: 'Rooms & Materials',
    paper: INT.paper,
    surface: INT.surface,
    ink: INT.ink,
    mutedInk: INT.muted,
    accent: INT.slate,
    secondary: INT.oak,
    extra: [INT.edge, ...Object.values(MAT).map((m) => m.color), WHITE],
    display: INT.serif,
    heading: INT.serif,
    body: INT.sans,
    caption: INT.sans,
    quote: INT.serif,
    numerical: INT.serif,
    scale: { displayPt: 100, headingPt: 26, subheadingPt: 13, bodyPt: 9, captionPt: 7.5, quotePt: 30, folioPt: 8 },
    minBodyPt: 8.5,
    baselineMm: 5.1,
    margins: { top: 20, bottom: 26, inner: 18, outer: 18 },
    columns: 6,
    gutterMm: 8,
  }),
  chapters: [
    { id: 'ch_front', number: 1, title: 'Front matter', subtitle: 'Cover, title, contents and the studio\'s note', orderIndex: 0 },
    { id: 'ch_salon', number: 2, title: 'Room 01: The Salon', orderIndex: 1 },
    { id: 'ch_gallery', number: 3, title: 'Room 02: The Gallery', subtitle: 'With the plans and details', orderIndex: 2 },
    { id: 'ch_back', number: 4, title: 'Materials index and credits', orderIndex: 3 },
  ],
  print: { bindingType: 'smyth_hardcover', paperStockName: '170 gsm uncoated natural', coverBoardCaliperMm: 2.5, exportSpreads: true },
  showcase: [[0], [5, 6], [13, 14]],
  build: buildInterior,
};

/* =====================================================================================================================
   2  THE RESIDENCES — a real estate development book. 297 × 210 mm landscape. Outfit and DM Sans, with IBM Plex Mono for
      figures, on cool white with midnight and champagne. The one move: every page ends in an architect's title block —
      page number, section and a small key plan of the development with the part the page is about filled in. Chapter
      openers set the key plan large in champagne on midnight.
   ===================================================================================================================== */

const RE_ID = 'tpl_premium_real_estate_development';
const RE = { W: 297, H: 210 };
const RES = {
  paper: '#F5F5F2',
  surface: '#E7E8E4',
  ink: '#141A22',
  muted: '#5E6670',
  night: '#1C2A3E',
  champagne: '#BFA372',
  pale: '#D5DBE3',
  key: '#C5CBD4',
  keyDark: '#3A4A62',
  outfit: 'Outfit',
  sans: 'DM Sans',
  mono: 'IBM Plex Mono',
};

const reType = {
  rh: { font: RES.mono, size: 7, color: RES.muted, ls: 0.04, lh: 1.2, valign: 'middle' } as TextOpts,
  folio: { font: RES.mono, size: 8, color: RES.ink, lh: 1.2, valign: 'middle' } as TextOpts,
  kicker: { font: RES.mono, size: 7.5, color: RES.night, ls: 0.06, upper: true, lh: 1.3 } as TextOpts,
  heading: { font: RES.outfit, size: 24, weight: 300, color: RES.ink, lh: 1.1 } as TextOpts,
  stand: { font: RES.sans, size: 11, color: RES.muted, lh: 1.45 } as TextOpts,
  body: { font: RES.sans, size: 9, color: RES.ink, lh: 1.55 } as TextOpts,
  caption: { font: RES.sans, size: 7.5, color: RES.muted, lh: 1.45 } as TextOpts,
  mono: { font: RES.mono, size: 7.5, color: RES.ink, lh: 1.9 } as TextOpts,
};

type KeyPart = 'a' | 'b' | 'c' | 'club' | 'garden';
const ALL_PARTS: KeyPart[] = ['a', 'b', 'c', 'club', 'garden'];
/* the development on a 33 × 15 mm key plan: three towers, the clubhouse and the gardens */
const KEY_PARTS: Array<{ part: KeyPart; name: string; box: Box }> = [
  { part: 'a', name: 'Tower A', box: [2.5, 2, 6, 7] },
  { part: 'b', name: 'Tower B', box: [10.5, 2, 6, 7] },
  { part: 'c', name: 'Tower C', box: [18.5, 2, 12, 7] },
  { part: 'club', name: 'Clubhouse', box: [2.5, 10.5, 10, 2.5] },
  { part: 'garden', name: 'Gardens', box: [14.5, 10.5, 16, 2.5] },
];

function keyPlan(prefix: string, x0: number, y0: number, s: number, on: KeyPart[], edge: string, off: string, lit: string): BookElement[] {
  return [
    OUTLINE(`${prefix}site`, 'Key plan: site boundary', [x0, y0, r2(33 * s), r2(15 * s)], edge, r2(0.2 * s)),
    ...KEY_PARTS.map((k) =>
      RECT(`${prefix}${k.part}`, `Key plan: ${k.name}`, [r2(x0 + k.box[0] * s), r2(y0 + k.box[1] * s), r2(k.box[2] * s), r2(k.box[3] * s)], on.includes(k.part) ? lit : off)),
  ];
}

/** the title block at the foot of every page: rule, page number, section, and the key plan with its label */
function reFoot(section: string, on: KeyPart[], label: string): BookElement[] {
  return [
    RULE('foot_rule', 'Title block rule', [16, 183.5, 265], RES.ink, 0.2, 0.5),
    FOLIO([16, 188, 14, 5], reType.folio),
    RH('rh', [32, 188, 100, 5], section, reType.rh),
    RH('key_label', [136, 188, 108, 5], label, { ...reType.rh, align: 'right' }, 'Key plan label'),
    ...keyPlan('key_', 248, 186, 1, on, RES.ink, RES.key, RES.night),
  ];
}

function reOpenerFrames(c: {
  no: string;
  title: string;
  intro: string;
  list: string;
  on: KeyPart[];
  keyLabel: string;
  photo: PremiumPhotoKey;
  fx: number;
  fy: number;
  alt: string;
}): BookElement[] {
  return [
    IMG('photo', 'Chapter photograph', [148.5, -3, 151.5, 216], c.photo, { alt: c.alt, fx: c.fx, fy: c.fy }),
    T('no', 'Chapter number', 'subheading', [16, 16, 124, 5], c.no, { ...reType.kicker, color: RES.champagne }),
    T('title', 'Chapter title', 'display', [16, 26, 124, 32], c.title, { font: RES.outfit, size: 40, weight: 300, color: WHITE, lh: 1.0 }),
    T('intro', 'Chapter introduction', 'body', [16, 64, 116, 40], c.intro, { font: RES.sans, size: 10.5, color: RES.pale, lh: 1.5 }),
    T('list', 'In this chapter', 'caption', [16, 108, 116, 24], c.list, { font: RES.sans, size: 8.5, color: RES.pale, lh: 1.55 }),
    ...keyPlan('bigkey_', 16, 140, 2.2, c.on, RES.pale, RES.keyDark, RES.champagne),
    RH('key_label', [16, 177, 124, 5], c.keyLabel, { ...reType.rh, color: RES.pale }, 'Key plan label'),
  ];
}

function reResidenceFrames(c: {
  type: string;
  desc: string;
  values: string;
  photo: PremiumPhotoKey;
  fx: number;
  fy: number;
  alt: string;
  caption: string;
  on: KeyPart[];
  keyLabel: string;
}): BookElement[] {
  return [
    ...DRAW('plan', 'Plan', [16, 14, 150, 160], RES.surface, `Floor plan, ${c.type}`),
    T('plan_note', 'Plan note', 'caption', [16, 176, 150, 5], 'Typical floor plan, not to scale. Replace with the architect\'s drawing.', reType.caption),
    T('kicker', 'Residence label', 'subheading', [174, 14, 107, 5], 'Residence type', reType.kicker),
    T('name', 'Residence type', 'heading', [174, 21, 107, 12], c.type, reType.heading),
    T('desc', 'Residence description', 'body', [174, 36, 107, 22], c.desc, { ...reType.body, size: 9.5, lh: 1.5 }),
    RULE('table_top', 'Table rule', [174, 59, 107], RES.ink, 0.2, 0.5),
    T('labels', 'Specification labels', 'caption', [174, 62, 55, 36], 'Bedrooms\nBathrooms\nCarpet area\nTerraces\nFloors\nHomes of this type', { ...reType.mono, color: RES.muted }),
    T('values', 'Specification figures', 'body', [229, 62, 52, 36], c.values, { ...reType.mono, align: 'right' }),
    RULE('table_foot', 'Table rule', [174, 99, 107], RES.ink, 0.2, 0.5),
    IMG('photo', 'Residence photograph', [174, 106, 107, 68], c.photo, { alt: c.alt, fx: c.fx, fy: c.fy }),
    T('caption', 'Photograph caption', 'caption', [174, 176, 107, 5], c.caption, reType.caption),
    ...reFoot('The homes', c.on, c.keyLabel),
  ];
}

function reDataFrames(c: { heading: string; stand: string; chart: ChartOpts; note: string; section: string; on: KeyPart[]; keyLabel: string }): BookElement[] {
  return [
    T('heading', 'Heading', 'heading', [16, 14, 190, 11], c.heading, reType.heading),
    T('stand', 'Standfirst', 'subheading', [16, 28, 190, 12], c.stand, reType.stand),
    CHART('chart', 'Chart', [16, 44, 190, 134], c.chart),
    T('note', 'What the figures show', 'body', [212, 44, 69, 134], c.note, reType.body),
    ...reFoot(c.section, c.on, c.keyLabel),
  ];
}

function reFullFrames(c: { photo: PremiumPhotoKey; fx: number; fy: number; alt: string }): BookElement[] {
  return [IMG('photo', 'Full-bleed photograph', [-3, -3, 303, 216], c.photo, { alt: c.alt, fx: c.fx, fy: c.fy })];
}

function buildResidences(): { pages: BookPage[]; masters: MasterPage[] } {
  const chartBase = { font: RES.sans, bg: RES.paper, ink: RES.ink, accent: RES.night, secondary: RES.champagne };
  const dataNote =
    'Say where the figures come from and when they were measured: by car at a weekday morning, on foot at a steady pace.\n\n' +
    'Every figure on this page is a sample. Replace each one with your own before printing.';
  const masters = [
    makeMaster(RE_ID, 'm_opener', 'A — Chapter opener', 'chapter_opener',
      'Midnight on the left with the chapter number, title and introduction, the key plan set large; a photograph to the edge on the right.', RES.night,
      reOpenerFrames({ no: 'Chapter 00', title: 'Chapter title', intro: 'Two or three sentences that introduce the chapter.', list: 'In this chapter\nTopic\nTopic', on: ALL_PARTS, keyLabel: 'Key plan — the whole site', photo: 'alpine', fx: 30, fy: 55, alt: 'A chapter photograph' })),
    makeMaster(RE_ID, 'm_residence', 'B — Residence type', 'image_led',
      'A floor plan, the residence type with its description and a table of figures, a photograph, and the title block.', RES.paper,
      reResidenceFrames({ type: 'Type name', desc: 'One or two sentences on the home.', values: '0\n0\n000 sq m\n00 sq m\n00 to 00\n00', photo: 'interior', fx: 40, fy: 70, alt: 'A residence photograph', caption: 'Caption for the photograph.', on: ['a'], keyLabel: 'Key plan — Tower A' })),
    makeMaster(RE_ID, 'm_data', 'C — Data page', 'infographic',
      'A heading and standfirst, a live chart, a column on what the figures show, and the title block.', RES.paper,
      reDataFrames({
        heading: 'Heading',
        stand: 'One sentence on what the chart shows.',
        chart: { ...chartBase, id: 'premium_residences_data', variant: 'horizontal_bars', title: 'Chart title', subtitle: 'What is measured', category: 'Location',
          items: [{ label: 'Item one', value: 40, color: RES.night }, { label: 'Item two', value: 30, color: RES.night }, { label: 'Item three', value: 20, color: RES.night }] },
        note: dataNote,
        section: 'Location',
        on: ALL_PARTS,
        keyLabel: 'Key plan — the whole site',
      })),
    makeMaster(RE_ID, 'm_full', 'D — Full-bleed photograph', 'full_bleed_image',
      'One photograph to the edges of the page, with no title block.', RES.paper,
      reFullFrames({ photo: 'pavilion', fx: 50, fy: 55, alt: 'A full-bleed photograph' })),
  ];
  const [mOpener, mResidence, mData, mFull] = masters;

  const facts: Array<[string, string]> = [['000', 'Homes'], ['00', 'Floors in each tower'], ['0.0', 'Hectares of gardens'], ['Year', 'Homes handed over']];

  const pages = makePages(RE_ID, [
    {
      key: 'p01', label: 'Front cover', role: 'front_cover', bg: RES.night, chapterId: 'ch_front',
      els: [
        IMG('photo', 'Cover photograph', [120, -3, 180, 216], 'courtyard', { alt: 'A courtyard with a long pool and an olive tree', fx: 56, fy: 60 }),
        T('kicker', 'Developer', 'subheading', [16, 16, 96, 5], 'Developer name presents', { ...reType.kicker, color: RES.champagne }),
        T('title', 'Project name', 'display', [16, 108, 98, 40], 'Project\nname', { font: RES.outfit, size: 44, weight: 300, color: WHITE, lh: 1.0, valign: 'bottom' }),
        RULE('rule', 'Cover rule', [16, 154, 20], RES.champagne, 0.5),
        T('sub', 'Subtitle', 'subheading', [16, 159, 96, 12], 'Residences in City name', { font: RES.sans, size: 11, color: RES.pale, lh: 1.4 }),
        ...keyPlan('key_', 16, 180, 1.2, ALL_PARTS, RES.pale, RES.keyDark, RES.champagne),
      ],
    },
    {
      key: 'p02', label: 'Copyright and notice', role: 'copyright', bg: RES.paper, chapterId: 'ch_front',
      els: [
        T('colophon', 'Copyright, colophon and notice', 'caption', [16, 96, 160, 84],
          'The Residences\nPublished by Developer name, City name\n\nThis book is for information only. It is not an offer or a contract. Photographs, plans and drawings are illustrations, and areas, specifications and amenities may change. Replace this notice with the wording your legal team approves.\n\nText © Developer name. Photographs © Photographer name. Drawings © Architect name. All rights reserved.\n\nSet in Outfit, DM Sans and IBM Plex Mono.',
          { ...reType.caption, lh: 1.6, valign: 'bottom' }),
      ],
    },
    {
      key: 'p03', label: 'Title page', role: 'title_page', bg: RES.paper, chapterId: 'ch_front',
      els: [
        T('kicker', 'Developer', 'subheading', [16, 72, 265, 5], 'Developer name', reType.kicker),
        T('title', 'Book title', 'display', [16, 80, 265, 18], 'The Residences', { font: RES.outfit, size: 38, weight: 300, color: RES.ink, lh: 1.05 }),
        T('sub', 'Subtitle', 'subheading', [16, 101, 265, 8], 'Project name, City name', reType.stand),
        ...keyPlan('key_', 16, 116, 1.2, ALL_PARTS, RES.ink, RES.key, RES.night),
        T('team', 'Project team', 'caption', [16, 186, 265, 6], 'Architect name · Landscape architect name · Interior designer name', reType.caption),
      ],
    },
    {
      key: 'p04', label: 'Contents', role: 'table_of_contents', bg: RES.paper, chapterId: 'ch_front',
      els: [
        T('heading', 'Heading', 'heading', [16, 14, 190, 11], 'Contents', reType.heading),
        T('entries', 'Contents entries', 'body', [16, 36, 140, 100], 'The project\nLocation\nThe homes\nAmenities\nSite plan\nSpecifications',
          { font: RES.outfit, size: 17, weight: 300, color: RES.ink, lh: 1.75 }),
        T('numbers', 'Contents page numbers', 'caption', [156, 36, 40, 100], '5\n7\n10\n13\n15\n16',
          { font: RES.outfit, size: 17, weight: 300, color: RES.muted, lh: 1.75, align: 'right' }),
        T('how', 'How to read the key plan', 'body', [212, 38, 69, 40],
          'The key plan at the foot of each page shows the development from above. The part a page is about is filled in.',
          { ...reType.body, color: RES.muted }),
        ...reFoot('Contents', [], 'Key plan — nothing selected'),
      ],
    },
    {
      key: 'p05', label: 'The project', role: 'introduction', bg: RES.paper, chapterId: 'ch_project',
      els: [
        T('heading', 'Heading', 'heading', [16, 14, 190, 11], 'The project', reType.heading),
        T('stand', 'Standfirst', 'subheading', [16, 28, 190, 12], 'Three towers around a garden, a short walk from the centre of City name.', reType.stand),
        T('body', 'Body text (two columns)', 'body', [16, 46, 150, 92],
          'Replace this with an introduction to the project: where it is, who is building it and why. Say what the site was before, how many homes it will hold and what kind of life the architects had in mind for the people who will live there.\n\n' +
          'A second paragraph can describe the plan in plain words: the three towers, the gardens between them, the clubhouse and how residents arrive. Point the reader to the site plan and the specifications at the back.\n\n' +
          'Keep every claim to what the project will deliver, and say when. Readers of a development book notice when the words promise more than the drawings show.',
          { ...reType.body, cols: 2, gap: 8 }),
        ...keyPlan('plan_', 178, 50, 3.1, ALL_PARTS, RES.ink, RES.key, RES.night),
        T('plan_note', 'Key plan note', 'caption', [178, 102, 103, 30],
          'The development from above: three towers, the clubhouse and the gardens. The same plan sits small at the foot of every page, with the part the page is about filled in.',
          reType.caption),
        ...facts.flatMap(([v, label], i) => [
          T(`fact${i + 1}`, `Key figure ${i + 1}`, 'display', [16 + i * 67, 146, 62, 14], v, { font: RES.outfit, size: 30, weight: 300, color: RES.night, lh: 1.0 }),
          T(`fact${i + 1}_label`, `Key figure ${i + 1} label`, 'caption', [16 + i * 67, 162, 62, 10], label, { ...reType.rh, size: 7.5, lh: 1.3, valign: 'top' }),
        ]),
        ...reFoot('The project', ALL_PARTS, 'Key plan — the whole site'),
      ],
    },
    {
      key: 'p06', label: 'Arrival', role: 'full_bleed_image', bg: RES.paper, chapterId: 'ch_project', master: mFull,
      els: reFullFrames({ photo: 'pavilion', fx: 50, fy: 55, alt: 'An arrival corridor of travertine and timber' }),
    },
    {
      key: 'p07', label: 'Chapter: Location', role: 'chapter_opener', bg: RES.night, chapterId: 'ch_location', master: mOpener,
      els: reOpenerFrames({
        no: 'Chapter 01',
        title: 'Location',
        intro: 'Where the site is, what surrounds it and how long it takes to reach what matters. Replace with your own introduction.',
        list: 'In this chapter\nThe neighbourhood\nTravel times',
        on: ALL_PARTS,
        keyLabel: 'Key plan — the whole site',
        photo: 'alpine', fx: 30, fy: 55, alt: 'Mountains above the clouds',
      }),
    },
    {
      key: 'p08', label: 'The neighbourhood', role: 'image_led', bg: RES.paper, chapterId: 'ch_location',
      els: [
        ...DRAW('map', 'Map', [16, 14, 172, 164], RES.surface, 'Map of the neighbourhood'),
        T('heading', 'Heading', 'heading', [196, 14, 85, 11], 'The neighbourhood', { ...reType.heading, size: 20 }),
        T('stand', 'Standfirst', 'subheading', [196, 28, 85, 24], 'What is close by, and how long it takes to get there.', { ...reType.stand, size: 10 }),
        T('places', 'Places and travel times', 'body', [196, 56, 85, 120],
          'Business district\n00 min by car\n\nInternational airport\n00 min by car\n\nRailway station\n00 min by car\n\nSchools\n00 min on foot\n\nHospital\n00 min by car\n\nReplace with the places that matter to your buyers.',
          { ...reType.body, lh: 1.5 }),
        ...reFoot('Location', ALL_PARTS, 'Key plan — the whole site'),
      ],
    },
    {
      key: 'p09', label: 'Travel times', role: 'infographic', bg: RES.paper, chapterId: 'ch_location', master: mData,
      els: reDataFrames({
        heading: 'Travel times',
        stand: 'Minutes from the main entrance, by car at a weekday morning. Sample figures.',
        chart: {
          ...chartBase, id: 'premium_residences_travel', variant: 'horizontal_bars', title: 'Minutes from the site', subtitle: 'By car, weekday morning, sample figures', category: 'Location',
          items: [
            { label: 'International airport', value: 40, unit: ' min', color: RES.night },
            { label: 'Business district', value: 25, unit: ' min', color: RES.night },
            { label: 'Railway station', value: 15, unit: ' min', color: RES.night },
            { label: 'Hospital', value: 10, unit: ' min', color: RES.night },
            { label: 'Schools', value: 5, unit: ' min', color: RES.night },
          ],
        },
        note: dataNote,
        section: 'Location',
        on: ALL_PARTS,
        keyLabel: 'Key plan — the whole site',
      }),
    },
    {
      key: 'p10', label: 'Chapter: The homes', role: 'chapter_opener', bg: RES.night, chapterId: 'ch_homes', master: mOpener,
      els: reOpenerFrames({
        no: 'Chapter 02',
        title: 'The homes',
        intro: 'Two residence types across three towers, each with its own terrace. Replace with your own introduction.',
        list: 'In this chapter\nResidence type A\nResidence type B',
        on: ['a', 'b', 'c'],
        keyLabel: 'Key plan — the three towers',
        photo: 'stair', fx: 40, fy: 45, alt: 'A spiral stair under a round skylight',
      }),
    },
    {
      key: 'p11', label: 'Residence type A', role: 'image_led', bg: RES.paper, chapterId: 'ch_homes', master: mResidence,
      els: reResidenceFrames({
        type: 'Type A',
        desc: 'Three bedrooms, a study and a terrace on two sides. Replace with your own description.',
        values: '3\n3\n000 sq m\n00 sq m\n02 to 12\n00',
        photo: 'interior', fx: 40, fy: 70, alt: 'A living room with arched windows',
        caption: 'The living room. An illustration; replace with your own.',
        on: ['a'],
        keyLabel: 'Key plan — Tower A',
      }),
    },
    {
      key: 'p12', label: 'Residence type B', role: 'image_led', bg: RES.paper, chapterId: 'ch_homes', master: mResidence,
      els: reResidenceFrames({
        type: 'Type B',
        desc: 'Four bedrooms over two floors, with a private garden. Replace with your own description.',
        values: '4\n4\n000 sq m\n00 sq m\n01 to 02\n00',
        photo: 'doorway', fx: 50, fy: 62, alt: 'A garden seen through an open door',
        caption: 'The garden from the ground floor. An illustration; replace with your own.',
        on: ['b', 'c'],
        keyLabel: 'Key plan — Towers B and C',
      }),
    },
    {
      key: 'p13', label: 'Chapter: Amenities', role: 'chapter_opener', bg: RES.night, chapterId: 'ch_amenities', master: mOpener,
      els: reOpenerFrames({
        no: 'Chapter 03',
        title: 'Amenities',
        intro: 'The clubhouse, the pool and the gardens that every resident shares. Replace with your own introduction.',
        list: 'In this chapter\nAmenities\nSite plan\nSpecifications',
        on: ['club', 'garden'],
        keyLabel: 'Key plan — the clubhouse and gardens',
        photo: 'sculpture', fx: 62, fy: 55, alt: 'A gallery with a sculpture on a plinth',
      }),
    },
    {
      key: 'p14', label: 'Amenities', role: 'image_gallery', bg: RES.paper, chapterId: 'ch_amenities',
      els: [
        IMG('g1', 'Amenity photograph, large', [16, 14, 150, 128], 'courtyard', { alt: 'The pool courtyard', fx: 30, fy: 62 }),
        IMG('g2', 'Amenity photograph, top', [172, 14, 109, 62], 'sanctuary', { alt: 'The garden pavilion', fx: 50, fy: 62 }),
        IMG('g3', 'Amenity photograph, bottom', [172, 80, 109, 62], 'pavilion', { alt: 'The corridor to the spa', fx: 84, fy: 50 }),
        T('list', 'Amenities list (two columns)', 'body', [16, 148, 150, 30],
          '1  Pool and courtyard\n2  Garden pavilion\n3  Spa and treatment rooms\n4  Gym\n5  Children\'s play\n6  Library lounge',
          { ...reType.mono, size: 7.5, lh: 1.75, cols: 2, gap: 6 }),
        T('caption', 'Photograph captions', 'caption', [172, 148, 109, 30],
          'Left: the pool courtyard. Right, from the top: the garden pavilion; the corridor to the spa. Illustrations; replace with your own.',
          reType.caption),
        ...reFoot('Amenities', ['club', 'garden'], 'Key plan — the clubhouse and gardens'),
      ],
    },
    {
      key: 'p15', label: 'Site plan', role: 'image_led', bg: RES.paper, chapterId: 'ch_amenities',
      els: [
        ...DRAW('site', 'Site plan', [16, 14, 190, 164], RES.surface, 'Site plan of the development'),
        T('heading', 'Heading', 'heading', [214, 14, 67, 11], 'Site plan', { ...reType.heading, size: 20 }),
        T('legend', 'Site plan key', 'body', [214, 30, 67, 100],
          '1   Main entrance\n2   Arrival court\n3   Tower A\n4   Tower B\n5   Tower C\n6   Clubhouse\n7   Pool\n8   Gardens\n9   Children\'s play\n10  Visitor parking',
          reType.mono),
        T('north', 'Site plan note', 'caption', [214, 158, 67, 20], 'North is up. Add the scale bar from the architect\'s drawing.', { ...reType.caption, valign: 'bottom' }),
        ...reFoot('Site plan', ALL_PARTS, 'Key plan — the whole site'),
      ],
    },
    {
      key: 'p16', label: 'Specifications', role: 'three_column', bg: RES.paper, chapterId: 'ch_amenities',
      els: [
        T('heading', 'Heading', 'heading', [16, 14, 190, 11], 'Specifications', reType.heading),
        T('stand', 'Standfirst', 'subheading', [16, 28, 190, 12], 'What every home is built and finished with. Replace with the architect\'s specification.', reType.stand),
        T('body', 'Specifications (three columns)', 'body', [16, 46, 265, 132],
          'Structure\nThe frame, walls and floors, and the standard they are built to.\n\nFlooring\nThe floor in each room: living rooms, bedrooms, kitchens and terraces.\n\nKitchen\nWorktops, cabinets, appliances and where the services run.\n\nBathrooms\nFittings, tiles, glass and how hot water is supplied.\n\n' +
          'Doors and windows\nThe main door, inner doors, window frames and glazing.\n\nElectrical\nPoints in each room, back-up power and car charging.\n\nSecurity\nHow residents and visitors are let in, and who watches the gates.\n\nSustainability\nRainwater, solar power, waste and the standard the building is rated to.',
          { ...reType.body, size: 8.5, lh: 1.5, cols: 3, gap: 8 }),
        ...reFoot('Specifications', ['a', 'b', 'c'], 'Key plan — the three towers'),
      ],
    },
    {
      key: 'p17', label: 'Back cover', role: 'back_cover', bg: RES.night, chapterId: 'ch_amenities',
      els: [
        T('title', 'Project name', 'heading', [16, 16, 140, 12], 'Project name', { font: RES.outfit, size: 26, weight: 300, color: WHITE, lh: 1.1 }),
        ...keyPlan('key_', 16, 44, 2.2, ALL_PARTS, RES.pale, RES.keyDark, RES.champagne),
        T('sales', 'Sales office', 'body', [16, 118, 120, 40], 'Sales office\nAddress line\nCity name, postcode\nTelephone number\nWebsite address', { font: RES.sans, size: 9.5, color: RES.pale, lh: 1.55 }),
        T('notice', 'Registration and notice', 'caption', [16, 166, 160, 16], 'Registration number to be added. Illustrations only; not an offer or a contract. Replace with the notices your project must carry.', { ...reType.caption, color: RES.pale }),
        RECT('qr', 'QR code area', [241, 150, 40, 40], WHITE),
        T('qr_note', 'QR code note', 'caption', [229, 192, 52, 5], 'QR code to the website', { ...reType.caption, color: RES.pale, align: 'right' }),
      ],
    },
  ]);
  return { pages, masters };
}

const RESIDENCES: PremiumSpec = {
  id: RE_ID,
  name: 'The Residences',
  category: 'Architecture & Interior Design',
  description:
    'A real estate development book: the project and its key figures, the location with a map and travel times, residence types with plans and specification tables, amenities, the site plan and specifications.',
  tagline: 'A development, its homes and plans, each page keyed to the site plan.',
  signature: 'Every page ends in an architect\'s title block with a small key plan of the development, the part the page is about filled in.',
  tags: ['real estate', 'development', 'residences', 'plans', 'premium'],
  documentKind: 'book',
  coverImage: PREMIUM_PHOTOS.courtyard.url,
  dimensions: dims(RE.W, RE.H, { top: 14, bottom: 26, inner: 16, outer: 16 }, 12, 4, 4.2, 'The Residences 297 × 210 landscape'),
  designSystem: designSystem({
    name: 'The Residences',
    paper: RES.paper,
    surface: RES.surface,
    ink: RES.ink,
    mutedInk: RES.muted,
    accent: RES.night,
    secondary: RES.champagne,
    extra: [RES.pale, RES.key, RES.keyDark, WHITE],
    display: RES.outfit,
    heading: RES.outfit,
    body: RES.sans,
    caption: RES.sans,
    quote: RES.outfit,
    numerical: RES.mono,
    scale: { displayPt: 44, headingPt: 24, subheadingPt: 11, bodyPt: 9, captionPt: 7.5, quotePt: 24, folioPt: 8 },
    minBodyPt: 8.5,
    baselineMm: 4.2,
    margins: { top: 14, bottom: 26, inner: 16, outer: 16 },
    columns: 12,
    gutterMm: 4,
  }),
  chapters: [
    { id: 'ch_front', number: 1, title: 'Front matter', orderIndex: 0 },
    { id: 'ch_project', number: 2, title: 'The project', orderIndex: 1 },
    { id: 'ch_location', number: 3, title: 'Location', orderIndex: 2 },
    { id: 'ch_homes', number: 4, title: 'The homes', orderIndex: 3 },
    { id: 'ch_amenities', number: 5, title: 'Amenities, site plan and specifications', orderIndex: 4 },
  ],
  print: { bindingType: 'layflat', paperStockName: '170 gsm silk coated', coverBoardCaliperMm: 2.5, exportSpreads: true },
  showcase: [[0], [9, 10], [13, 14]],
  build: buildResidences,
};

/* =====================================================================================================================
   3  DISTRICT PLAN — an urban development publication. 210 × 297 mm (A4) portrait. Antonio and Public Sans on cool
      white with planning blue, and the zoning colours kept for maps and charts. The one move: every page is set out
      like an atlas sheet — grid letters across the head and numbers down the side, on the same 29 × 32 mm squares the
      maps use — so any map, diagram or paragraph can be found by its square ("see C4").
   ===================================================================================================================== */

const UR_ID = 'tpl_premium_urban_development';
const UR = { W: 210, H: 297 };
const URB = {
  paper: '#F6F7F4',
  surface: '#E5E8E4',
  ink: '#11161C',
  muted: '#59626B',
  blue: '#2340B0',
  green: '#2E8B57',
  yellow: '#E9C046',
  red: '#D2553F',
  water: '#9DB4DA',
  paleBlue: '#DCE2F4',
  paleGreen: '#DCEBE0',
  display: 'Antonio',
  sans: 'Public Sans',
};
/* the sheet: six columns of 29 mm (A–F) from x 22, eight rows of 32 mm (1–8) from y 22 */
const UX0 = 22;
const UCOL = 29;
const UY0 = 22;
const UROW = 32;

const uType = {
  ref: { font: URB.display, size: 8, weight: 600, color: URB.blue, align: 'center', valign: 'middle', lh: 1.2 } as TextOpts,
  folio: { font: URB.display, size: 9, weight: 600, color: URB.ink, lh: 1.2, valign: 'middle' } as TextOpts,
  rh: { font: URB.sans, size: 7.5, color: URB.muted, lh: 1.2, align: 'right', valign: 'middle' } as TextOpts,
  kicker: { font: URB.sans, size: 7.5, weight: 600, color: URB.blue, ls: 0.12, upper: true, lh: 1.3 } as TextOpts,
  heading: { font: URB.display, size: 30, weight: 600, color: URB.ink, lh: 1.05 } as TextOpts,
  stand: { font: URB.sans, size: 11, color: URB.ink, lh: 1.45 } as TextOpts,
  body: { font: URB.sans, size: 8.5, color: URB.ink, lh: 1.55 } as TextOpts,
  caption: { font: URB.sans, size: 7.5, color: URB.muted, lh: 1.45 } as TextOpts,
};

/** the atlas sheet: letters across the head, numbers down the side, and the two edges they sit on */
function uSheet(color: string = URB.blue): BookElement[] {
  const out: BookElement[] = [];
  'ABCDEF'.split('').forEach((l, i) => out.push(RH(`gx_${l}`, [UX0 + i * UCOL, 9.5, UCOL, 5], l, { ...uType.ref, color }, `Grid column ${l}`)));
  for (let i = 0; i < 8; i++) out.push(RH(`gy_${i + 1}`, [9, UY0 + i * UROW + 13.5, 7, 5], String(i + 1), { ...uType.ref, color }, `Grid row ${i + 1}`));
  out.push(RULE('gtop', 'Sheet edge, top', [UX0, 16, 174], color, 0.2), VRULE('gleft', 'Sheet edge, left', [18, UY0, 256], color, 0.2));
  return out;
}
function uFoot(rh: string): BookElement[] {
  return [FOLIO([22, 283, 20, 5], uType.folio), RH('rh', [62, 283, 134, 5], rh, uType.rh)];
}

function uEssayFrames(c: { kicker: string; heading: string; stand: string; body: string; photo: PremiumPhotoKey; fx: number; fy: number; alt: string; caption: string; rh: string }): BookElement[] {
  return [
    ...uSheet(),
    T('kicker', 'Section label', 'subheading', [22, 22, 174, 5], c.kicker, uType.kicker),
    T('heading', 'Heading', 'heading', [22, 29, 174, 24], c.heading, uType.heading),
    T('stand', 'Standfirst', 'subheading', [22, 56, 116, 26], c.stand, uType.stand),
    T('body', 'Body text (three columns)', 'body', [22, 88, 174, 72], c.body, { ...uType.body, cols: 3, gap: 5 }),
    IMG('photo', 'Photograph', [22, 166, 174, 104], c.photo, { alt: c.alt, fx: c.fx, fy: c.fy }),
    T('caption', 'Photograph caption', 'caption', [22, 272, 174, 5], c.caption, uType.caption),
    ...uFoot(c.rh),
  ];
}

function uOpenerFrames(c: { no: string; title: string; intro: string; list: string; mapAlt: string; caption: string; rh: string }): BookElement[] {
  return [
    ...uSheet(),
    T('no', 'Section number', 'display', [22, 22, 80, 60], c.no, { font: URB.display, size: 140, weight: 700, color: URB.blue, lh: 1.0 }),
    T('title', 'Section title', 'heading', [22, 86, 174, 28], c.title, { font: URB.display, size: 36, weight: 600, color: URB.ink, lh: 1.05 }),
    T('intro', 'Section introduction', 'body', [22, 118, 112, 36], c.intro, { font: URB.sans, size: 10, color: URB.ink, lh: 1.5 }),
    T('list', 'In this section', 'caption', [142, 118, 54, 36], c.list, { font: URB.sans, size: 8, color: URB.muted, lh: 1.55 }),
    ...DRAW('map', 'Map', [22, 160, 174, 110], URB.paleBlue, c.mapAlt),
    T('caption', 'Map caption', 'caption', [22, 272, 174, 5], c.caption, uType.caption),
    ...uFoot(c.rh),
  ];
}

function uDataFrames(c: { kicker: string; heading: string; stand: string; chart: ChartOpts; note: string; rh: string }): BookElement[] {
  return [
    ...uSheet(),
    T('kicker', 'Section label', 'subheading', [22, 22, 174, 5], c.kicker, uType.kicker),
    T('heading', 'Heading', 'heading', [22, 29, 174, 13], c.heading, uType.heading),
    T('stand', 'Standfirst', 'subheading', [22, 44, 150, 12], c.stand, { ...uType.stand, size: 10, color: URB.muted }),
    CHART('chart', 'Chart', [22, 60, 174, 140], c.chart),
    T('note', 'What the figures show (two columns)', 'body', [22, 208, 174, 64], c.note, { ...uType.body, cols: 2, gap: 5 }),
    ...uFoot(c.rh),
  ];
}

const ZONES: Array<{ name: string; color: string }> = [
  { name: 'Homes', color: URB.yellow },
  { name: 'Workplaces', color: URB.red },
  { name: 'Parks', color: URB.green },
  { name: 'Civic', color: URB.blue },
  { name: 'Water', color: URB.water },
];

function uMapFrames(c: { kicker: string; heading: string; mapAlt: string; caption: string; rh: string }): BookElement[] {
  return [
    ...uSheet(),
    T('kicker', 'Section label', 'subheading', [22, 22, 174, 5], c.kicker, uType.kicker),
    T('heading', 'Heading', 'heading', [22, 29, 174, 13], c.heading, uType.heading),
    ...DRAW('map', 'Map', [22, 46, 174, 196], URB.paleBlue, c.mapAlt),
    ...ZONES.flatMap((z, i) => [
      SWATCH(`zone${i + 1}`, `Legend colour: ${z.name}`, [22 + i * 35, 248, 5, 5], z.color, URB.surface),
      T(`zone${i + 1}_label`, `Legend: ${z.name}`, 'caption', [29 + i * 35, 247.5, 27, 6], z.name, { ...uType.caption, color: URB.ink, valign: 'middle' }),
    ]),
    RECT('scale1', 'Scale bar, first half', [22, 262, 15, 1.5], URB.ink),
    RECT('scale2', 'Scale bar, second half', [37, 262, 15, 1.5], URB.muted),
    T('scale_0', 'Scale: 0', 'caption', [19.5, 264.5, 5, 4], '0', { ...uType.caption, align: 'center', lh: 1.2 }),
    T('scale_1', 'Scale: middle', 'caption', [32, 264.5, 10, 4], '250', { ...uType.caption, align: 'center', lh: 1.2 }),
    T('scale_2', 'Scale: end', 'caption', [45, 264.5, 14, 4], '500 m', { ...uType.caption, align: 'center', lh: 1.2 }),
    VRULE('north_line', 'North point', [64, 258, 10], URB.ink, 0.35),
    T('north', 'North', 'caption', [61, 268, 6, 4], 'N', { ...uType.caption, color: URB.ink, weight: 600, align: 'center', lh: 1.2 }),
    T('caption', 'Map caption', 'caption', [76, 258, 120, 16], c.caption, { ...uType.caption, align: 'right' }),
    ...uFoot(c.rh),
  ];
}

function buildDistrict(): { pages: BookPage[]; masters: MasterPage[] } {
  const chartBase = { font: URB.sans, bg: URB.paper, ink: URB.ink, accent: URB.blue, secondary: URB.green };
  const note =
    'Say what the figures show, where they come from and the year they describe. Name the boundary they were counted inside, and any change in how they were measured since the last plan.\n\n' +
    'Every figure on this page is a sample. Replace each one with your own data, and give the source in the notes at the back.';
  const essayBody =
    'Replace this with the section\'s argument. Begin with what a visitor sees today: the streets, the buildings, the open spaces and the gaps between them. Say who lives and works in the district, and what they told you about it.\n\n' +
    'Then say what is not working, plainly and with evidence: where streets are hard to cross, where homes are crowded, where there is too little shade or too few places to sit. Point to the maps by their squares, so a reader can find each place, for example the market square in C4.\n\n' +
    'Close with the choices the plan makes, and the ones it leaves to later. Three columns keep the lines short; keep paragraphs short too, so the page stays easy to read in a meeting or on a screen.';
  const masters = [
    makeMaster(UR_ID, 'm_essay', 'A — Essay page', 'three_column',
      'The atlas sheet, a section label, a heading and standfirst, three columns of text and a photograph band.', URB.paper,
      uEssayFrames({ kicker: 'Section', heading: 'Heading', stand: 'A standfirst of one or two sentences.', body: 'Three columns of text. Replace with your own words.', photo: 'pavilion', fx: 50, fy: 55, alt: 'A photograph', caption: 'Caption, with the grid square of the place shown.', rh: 'District Plan' })),
    makeMaster(UR_ID, 'm_opener', 'B — Section opener', 'section_divider',
      'The atlas sheet, the section number set huge in planning blue, its title and introduction, and a map frame.', URB.paper,
      uOpenerFrames({ no: '0', title: 'Section title', intro: 'Two or three sentences that introduce the section.', list: 'In this section\nTopic\nTopic', mapAlt: 'A map of the section', caption: 'Map caption.', rh: 'District Plan' })),
    makeMaster(UR_ID, 'm_data', 'C — Data page', 'infographic',
      'The atlas sheet, a heading and standfirst, a live chart and two columns on what the figures show.', URB.paper,
      uDataFrames({
        kicker: 'Section', heading: 'Heading', stand: 'One sentence on what the chart shows.', note, rh: 'District Plan',
        chart: { ...chartBase, id: 'premium_district_data', variant: 'vertical_bars', title: 'Chart title', subtitle: 'What is measured', category: 'District',
          items: [{ label: 'Item one', value: 40, color: URB.blue }, { label: 'Item two', value: 30, color: URB.blue }, { label: 'Item three', value: 20, color: URB.blue }] },
      })),
    makeMaster(UR_ID, 'm_map', 'D — Map sheet', 'image_led',
      'The atlas sheet, a heading and a large map frame, with the land-use legend, a scale bar and the north point.', URB.paper,
      uMapFrames({ kicker: 'Section', heading: 'Map title', mapAlt: 'A map', caption: 'Map caption and source.', rh: 'District Plan' })),
  ];
  const [mEssay, mOpener, mData, mMap] = masters;

  const diagram = (i: number, x: number, y: number, h: number, title: string, cap: string): BookElement[] => [
    ...DRAW(`d${i}`, 'Diagram', [x, y, 84.5, h], URB.surface, `${title} diagram`),
    T(`d${i}_cap`, `Diagram ${i} caption`, 'caption', [x, y + h + 2, 84.5, 12], `${title}. ${cap}`, uType.caption),
  ];

  const pages = makePages(UR_ID, [
    {
      key: 'p01', label: 'Front cover', role: 'front_cover', bg: URB.blue, chapterId: 'ch_front',
      els: [
        ...uSheet(URB.paleBlue),
        T('kicker', 'Planning authority', 'subheading', [22, 22, 174, 5], 'Planning authority name', { ...uType.kicker, color: URB.paleBlue }),
        T('title', 'Plan title', 'display', [22, 31, 174, 65], 'District\nPlan', { font: URB.display, size: 84, weight: 700, color: WHITE, lh: 0.92 }),
        T('sub', 'Subtitle', 'subheading', [22, 100, 140, 22], 'A plan for District name, City name, for the years Year to Year', { font: URB.sans, size: 12, color: WHITE, lh: 1.4 }),
        IMG('photo', 'Cover photograph', [22, 150, 174, 120], 'courtyard', { alt: 'A public square with a long pool and an olive tree', fx: 50, fy: 60 }),
        T('caption', 'Cover caption', 'caption', [22, 272, 174, 5], 'Cover: the public square, A5 to F8.', { ...uType.caption, color: URB.paleBlue }),
      ],
    },
    {
      key: 'p02', label: 'Copyright', role: 'copyright', bg: URB.paper, chapterId: 'ch_front',
      els: [
        ...uSheet(),
        T('colophon', 'Copyright and colophon', 'caption', [22, 186, 120, 88],
          'District Plan\nPublished by Planning authority name, City name\n\nMaps are based on the survey authority\'s base map, used with permission; replace this line with your own licence. Text © Planning authority name. Photographs © Photographer name. All rights reserved.\n\nThis plan is available in other formats and languages on request.\n\nSet in Antonio and Public Sans.',
          { ...uType.caption, lh: 1.6, valign: 'bottom' }),
      ],
    },
    {
      key: 'p03', label: 'Title page', role: 'title_page', bg: URB.paper, chapterId: 'ch_front',
      els: [
        ...uSheet(),
        T('kicker', 'Planning authority', 'subheading', [22, 88, 174, 5], 'Planning authority name', uType.kicker),
        T('title', 'Plan title', 'display', [22, 95, 174, 22], 'District Plan', { font: URB.display, size: 48, weight: 700, color: URB.ink, lh: 1.0 }),
        T('sub', 'Subtitle', 'subheading', [22, 120, 140, 16], 'A plan for District name, City name, for the years Year to Year', uType.stand),
        T('publisher', 'Status', 'caption', [22, 268, 174, 6], 'Draft for consultation · Version and date', uType.caption),
      ],
    },
    {
      key: 'p04', label: 'Contents', role: 'table_of_contents', bg: URB.paper, chapterId: 'ch_front',
      els: [
        ...uSheet(),
        T('heading', 'Heading', 'heading', [22, 22, 174, 13], 'Contents', uType.heading),
        T('entries', 'Contents entries', 'body', [22, 46, 130, 80], 'Foreword\n1  The district today\n2  The plan\n3  Delivery\nWhat people told us',
          { font: URB.display, size: 20, weight: 500, color: URB.ink, lh: 1.5 }),
        T('numbers', 'Contents page numbers', 'caption', [152, 46, 44, 80], '5\n6\n10\n14\n16',
          { font: URB.display, size: 20, weight: 500, color: URB.blue, lh: 1.5, align: 'right' }),
        T('how_heading', 'How to read this plan', 'subheading', [22, 150, 116, 5], 'How to read this plan', uType.kicker),
        T('how', 'How to read this plan, text', 'body', [22, 158, 116, 48],
          'Every page is set out like a map sheet. The letters across the top and the numbers down the side name each square, so a place on any map, or in any paragraph, can be found by its reference, such as C4.',
          { ...uType.body, size: 9.5 }),
        IMG('photo', 'Contents photograph', [22, 214, 174, 56], 'stair', { alt: 'The stair of a civic building', fx: 45, fy: 45 }),
        T('photo_cap', 'Contents photograph caption', 'caption', [22, 272, 174, 5], 'The stair of the town hall, D2. Replace with your own photograph.', uType.caption),
        ...uFoot('Contents'),
      ],
    },
    {
      key: 'p05', label: 'Foreword', role: 'foreword', bg: URB.paper, chapterId: 'ch_front',
      els: [
        ...uSheet(),
        T('kicker', 'Section label', 'subheading', [22, 22, 174, 5], 'Foreword', uType.kicker),
        T('heading', 'Heading', 'heading', [22, 29, 174, 13], 'A plan for the next generation', uType.heading),
        ...PORTRAIT('portrait', [22, 54, 53, 70], URB.paleBlue, 'Portrait of the chair of the planning authority'),
        T('name', 'Signature name', 'heading', [22, 128, 53, 7], 'Chair name', { font: URB.display, size: 13, weight: 600, color: URB.ink, lh: 1.1 }),
        T('role', 'Signature title', 'caption', [22, 136, 53, 14], 'Chair, Planning authority name', uType.caption),
        IMG('photo', 'Foreword photograph', [22, 160, 53, 104], 'doorway', { alt: 'A garden seen through an old doorway', fx: 50, fy: 55 }),
        T('photo_cap', 'Foreword photograph caption', 'caption', [22, 266, 53, 10], 'A garden doorway in the old town, A6.', uType.caption),
        T('body', 'Foreword text', 'body', [83, 54, 113, 210],
          'Replace this with a foreword from the chair of the planning authority or the mayor. Say why the district needs a plan now, what it is for and who it serves.\n\n' +
          'Be plain about the trade-offs. A plan decides where homes, workplaces, schools and parks go, and some people will lose something they value. Say how those choices were made and who was asked.\n\n' +
          'Explain how the document is organised: the district as it is today, the plan itself, and how and when it will be delivered. The atlas squares on every page let readers find any place quickly.\n\n' +
          'Say what has changed since the last plan: who has moved in and who has left, what was built and what was not, and what the authority has learned from it. Name the people and groups who helped shape this draft, and thank them.\n\n' +
          'Set out what happens next: when the consultation closes, when the final plan will be adopted and how progress will be reported each year, in this format, so that residents can hold the authority to it.\n\n' +
          'Close by inviting readers to respond, and say how their views will change the final plan.',
          { font: URB.sans, size: 9.5, color: URB.ink, lh: 1.6 }),
        ...uFoot('Foreword'),
      ],
    },
    {
      key: 'p06', label: '1 The district today', role: 'section_divider', bg: URB.paper, chapterId: 'ch_today', master: mOpener,
      els: uOpenerFrames({
        no: '1',
        title: 'The district today',
        intro: 'Who lives and works here, how the streets and open spaces are used, and what people want to change. Replace with your own introduction.',
        list: 'In this section\nThe district in numbers\nWhere it stands today\nLand use today',
        mapAlt: 'A map of the district boundary',
        caption: 'The district boundary and its neighbours. Replace with your own map.',
        rh: '1 The district today',
      }),
    },
    {
      key: 'p07', label: 'The district in numbers', role: 'infographic', bg: URB.paper, chapterId: 'ch_today', master: mData,
      els: uDataFrames({
        kicker: '1 The district today',
        heading: 'The district in numbers',
        stand: 'Six measures the plan will track. Sample figures.',
        note,
        rh: '1 The district today',
        chart: {
          ...chartBase, id: 'premium_district_kpis', variant: 'kpi_grid', title: 'The district today', subtitle: 'Six measures, sample figures', category: 'District',
          items: [
            { label: 'Residents', value: 45, unit: 'k', category: 'People', description: 'People living here', color: URB.blue },
            { label: 'Homes', value: 20, unit: 'k', category: 'Homes', description: 'Dwellings of all kinds', color: URB.blue },
            { label: 'Jobs', value: 30, unit: 'k', category: 'Work', description: 'Jobs inside the boundary', color: URB.red },
            { label: 'Open space', value: 15, unit: '%', category: 'Parks', description: 'Share of the land', color: URB.green },
            { label: 'Schools', value: 10, category: 'Education', description: 'Primary and secondary', color: URB.blue },
            { label: 'Transit stops', value: 25, category: 'Movement', description: 'Bus and rail stops', color: URB.green },
          ],
        },
      }),
    },
    {
      key: 'p08', label: 'Where the district stands', role: 'three_column', bg: URB.paper, chapterId: 'ch_today', master: mEssay,
      els: uEssayFrames({
        kicker: '1 The district today',
        heading: 'Where the district stands today',
        stand: 'Busy streets, too little shade and a high street that empties at six.',
        body: essayBody,
        photo: 'pavilion', fx: 50, fy: 55, alt: 'A colonnade of stone and timber',
        caption: 'The colonnade on the high street, C3. Replace with your own photograph.',
        rh: '1 The district today',
      }),
    },
    {
      key: 'p09', label: 'Land use today', role: 'image_led', bg: URB.paper, chapterId: 'ch_today', master: mMap,
      els: uMapFrames({
        kicker: '1 The district today',
        heading: 'Land use today',
        mapAlt: 'A land-use map of the district',
        caption: 'Land use today. Base map © Survey authority name. Replace with your own map and source.',
        rh: '1 The district today',
      }),
    },
    {
      key: 'p10', label: '2 The plan', role: 'section_divider', bg: URB.paper, chapterId: 'ch_plan', master: mOpener,
      els: uOpenerFrames({
        no: '2',
        title: 'The plan',
        intro: 'Where new homes, workplaces, schools and parks will go, and how people will move between them. Replace with your own introduction.',
        list: 'In this section\nThe plan in four diagrams\nLand use in the plan\nThe new park',
        mapAlt: 'A map of the plan',
        caption: 'The plan. Replace with your own map.',
        rh: '2 The plan',
      }),
    },
    {
      key: 'p11', label: 'The plan in four diagrams', role: 'image_gallery', bg: URB.paper, chapterId: 'ch_plan',
      els: [
        ...uSheet(),
        T('kicker', 'Section label', 'subheading', [22, 22, 174, 5], '2 The plan', uType.kicker),
        T('heading', 'Heading', 'heading', [22, 29, 174, 13], 'The plan in four diagrams', uType.heading),
        ...diagram(1, 22, 46, 98, 'Movement', 'Streets, paths and transit stops.'),
        ...diagram(2, 111.5, 46, 98, 'Open space', 'Parks, squares and street trees.'),
        ...diagram(3, 22, 164, 96, 'Density', 'Where new homes and jobs go.'),
        ...diagram(4, 111.5, 164, 96, 'Heritage', 'Buildings and views kept.'),
        ...uFoot('2 The plan'),
      ],
    },
    {
      key: 'p12', label: 'Land use in the plan', role: 'infographic', bg: URB.paper, chapterId: 'ch_plan', master: mData,
      els: uDataFrames({
        kicker: '2 The plan',
        heading: 'Land use in the plan',
        stand: 'How the district\'s land is shared out once the plan is built. Sample figures.',
        note,
        rh: '2 The plan',
        chart: {
          ...chartBase, id: 'premium_district_land_use', variant: 'donut_ring', title: 'Land use in the plan', subtitle: 'Share of all land, sample figures', category: 'Land use',
          items: [
            { label: 'Homes', value: 40, unit: '%', color: URB.yellow },
            { label: 'Parks and open space', value: 25, unit: '%', color: URB.green },
            { label: 'Workplaces', value: 20, unit: '%', color: URB.red },
            { label: 'Schools and civic', value: 10, unit: '%', color: URB.blue },
            { label: 'Streets', value: 5, unit: '%', color: URB.muted },
          ],
        },
      }),
    },
    {
      key: 'p13', label: 'The new park', role: 'full_bleed_image', bg: URB.paper, chapterId: 'ch_plan',
      els: [IMG('photo', 'Full-bleed photograph', [-3, -3, UR.W + 6, UR.H + 6], 'sanctuary', { alt: 'A pavilion among trees in morning mist', fx: 50, fy: 58 })],
    },
    {
      key: 'p14', label: '3 Delivery', role: 'section_divider', bg: URB.paper, chapterId: 'ch_delivery', master: mOpener,
      els: uOpenerFrames({
        no: '3',
        title: 'Delivery',
        intro: 'What will be built first, who will pay for it and how progress will be reported. Replace with your own introduction.',
        list: 'In this section\nPhases and dates\nWhat people told us',
        mapAlt: 'A map of the phases',
        caption: 'The four phases. Replace with your own map.',
        rh: '3 Delivery',
      }),
    },
    {
      key: 'p15', label: 'Phases and dates', role: 'timeline', bg: URB.paper, chapterId: 'ch_delivery', master: mData,
      els: uDataFrames({
        kicker: '3 Delivery',
        heading: 'Phases and dates',
        stand: 'What is built in each phase, and by when. Sample dates.',
        note: 'Say what each phase depends on: funding, land, a decision by another body. Say what happens if a phase slips, and how residents will be told.\n\nEvery date on this page is a sample. Replace each one with your own before printing.',
        rh: '3 Delivery',
        chart: {
          ...chartBase, id: 'premium_district_phases', variant: 'roadmap_tracks', title: 'Phases and dates', subtitle: 'Sample dates', category: 'Delivery',
          items: [
            { label: 'Streets and the new park', value: 25, yearOrStep: '2028', description: 'Phase one: the frame for everything after', color: URB.green },
            { label: 'First homes and the school', value: 50, yearOrStep: '2031', description: 'Phase two: homes around the park', color: URB.yellow },
            { label: 'The high street', value: 75, yearOrStep: '2035', description: 'Phase three: shops, workplaces and the square', color: URB.red },
            { label: 'The last homes', value: 100, yearOrStep: '2040', description: 'Phase four: the district complete', color: URB.blue },
          ],
        },
      }),
    },
    {
      key: 'p16', label: 'What people told us', role: 'quote_page', bg: URB.paper, chapterId: 'ch_delivery',
      els: [
        ...uSheet(),
        T('kicker', 'Section label', 'subheading', [22, 22, 174, 5], 'What people told us', uType.kicker),
        T('quote', 'Quote', 'quote', [22, 30, 174, 96], '“Give us shade, somewhere to sit and a bus that comes when it says it will.”',
          { font: URB.display, size: 34, weight: 500, color: URB.blue, lh: 1.08, valign: 'bottom' }),
        T('attrib', 'Attribution', 'caption', [22, 130, 174, 6], 'A resident, at the consultation in Place name', { ...uType.caption, size: 8.5 }),
        CHART('chart', 'Chart', [22, 146, 174, 126], {
          ...chartBase, id: 'premium_district_survey', variant: 'survey_bars', title: 'Share who agreed', subtitle: 'Consultation responses, sample figures', category: 'Consultation',
          items: [
            { label: 'More green space', value: 80, unit: '%', color: URB.blue },
            { label: 'Safer streets', value: 75, unit: '%', color: URB.blue },
            { label: 'Homes people can afford', value: 70, unit: '%', color: URB.blue },
            { label: 'Better buses', value: 60, unit: '%', color: URB.blue },
            { label: 'More places to work', value: 45, unit: '%', color: URB.blue },
          ],
        }),
        ...uFoot('3 Delivery'),
      ],
    },
    {
      key: 'p17', label: 'Back cover', role: 'back_cover', bg: URB.blue, chapterId: 'ch_delivery',
      els: [
        ...uSheet(URB.paleBlue),
        T('title', 'Plan title', 'heading', [22, 22, 174, 13], 'District Plan', { font: URB.display, size: 28, weight: 700, color: WHITE, lh: 1.05 }),
        T('contact', 'Contact', 'body', [22, 200, 120, 34], 'Planning authority name\nAddress line\nCity name, postcode\nWebsite address', { font: URB.sans, size: 9.5, color: WHITE, lh: 1.55 }),
        T('consult', 'Consultation note', 'caption', [22, 246, 150, 20], 'Have your say by Date. Replace this with how and where people can respond to the plan.', { ...uType.caption, color: URB.paleBlue, size: 8.5 }),
      ],
    },
  ]);
  return { pages, masters };
}

const DISTRICT: PremiumSpec = {
  id: UR_ID,
  name: 'District Plan',
  category: 'Architecture & Interior Design',
  description:
    'An urban development publication: the district today, the plan and its delivery, with section openers, map sheets with a land-use legend and scale bar, diagrams, live data pages, phasing and what people said in consultation.',
  tagline: 'A city or district plan set out as an atlas, maps and data on a lettered grid.',
  signature: 'Every page is an atlas sheet: grid letters across the head and numbers down the side, so any place can be found by its square.',
  tags: ['urban', 'planning', 'masterplan', 'maps', 'premium'],
  documentKind: 'report',
  coverImage: PREMIUM_PHOTOS.courtyard.url,
  dimensions: dims(UR.W, UR.H, { top: 22, bottom: 19, inner: 22, outer: 14 }, 6, 5, 4.6, 'District Plan 210 × 297 (A4)'),
  designSystem: designSystem({
    name: 'District Plan',
    paper: URB.paper,
    surface: URB.surface,
    ink: URB.ink,
    mutedInk: URB.muted,
    accent: URB.blue,
    secondary: URB.green,
    extra: [URB.yellow, URB.red, URB.water, URB.paleBlue, URB.paleGreen, WHITE],
    display: URB.display,
    heading: URB.display,
    body: URB.sans,
    caption: URB.sans,
    quote: URB.display,
    numerical: URB.display,
    scale: { displayPt: 160, headingPt: 30, subheadingPt: 11, bodyPt: 8.5, captionPt: 7.5, quotePt: 34, folioPt: 9 },
    minBodyPt: 8.5,
    baselineMm: 4.6,
    margins: { top: 22, bottom: 19, inner: 22, outer: 14 },
    columns: 6,
    gutterMm: 5,
  }),
  chapters: [
    { id: 'ch_front', number: 1, title: 'Front matter', subtitle: 'Cover, contents and foreword', orderIndex: 0 },
    { id: 'ch_today', number: 2, title: '1 The district today', orderIndex: 1 },
    { id: 'ch_plan', number: 3, title: '2 The plan', orderIndex: 2 },
    { id: 'ch_delivery', number: 4, title: '3 Delivery', orderIndex: 3 },
  ],
  print: { bindingType: 'perfect', paperStockName: '130 gsm recycled silk', coverBoardCaliperMm: 0, exportSpreads: false },
  showcase: [[0], [5, 6], [7, 8]],
  build: buildDistrict,
};

/* =====================================================================================================================
   4  GROUND WORKS — a landscape and infrastructure book. 320 × 230 mm landscape. Lora and Karla, with Space Mono for
      levels and figures, on lichen paper with moss and basalt. Three 90 mm columns. The one move: the datum — one
      line crosses every page at the same height, labelled ±0.00 like a section drawing; photographs and drawings
      stand on it, and captions and text hang from it.
   ===================================================================================================================== */

const LS_ID = 'tpl_premium_landscape_infrastructure';
const LS = { W: 320, H: 230 };
const LND = {
  paper: '#EDEFE9',
  surface: '#DCE1D6',
  ink: '#1B231E',
  muted: '#5D685F',
  moss: '#4A5E3A',
  basalt: '#4E6472',
  sage: '#B7C2AA',
  water: '#93A7B2',
  serif: 'Lora',
  karla: 'Karla',
  mono: 'Space Mono',
};
/* the datum's height on every page, and the three columns */
const DATUM = 150;
const LX = [18, 115, 212];
const LCOL = 90;

const lType = {
  level: { font: LND.mono, size: 7, color: LND.moss, lh: 1.2, align: 'right', valign: 'middle' } as TextOpts,
  rh: { font: LND.karla, size: 7.5, weight: 500, color: LND.muted, ls: 0.14, upper: true, lh: 1.2, valign: 'middle' } as TextOpts,
  folio: { font: LND.mono, size: 8, color: LND.ink, lh: 1.2, valign: 'middle' } as TextOpts,
  kicker: { font: LND.mono, size: 7.5, color: LND.moss, ls: 0.08, upper: true, lh: 1.3 } as TextOpts,
  heading: { font: LND.serif, size: 30, color: LND.ink, lh: 1.08 } as TextOpts,
  stand: { font: LND.serif, size: 13, italic: true, color: LND.ink, lh: 1.35 } as TextOpts,
  body: { font: LND.karla, size: 9, color: LND.ink, lh: 1.55 } as TextOpts,
  caption: { font: LND.karla, size: 7.5, color: LND.muted, lh: 1.45 } as TextOpts,
  fact: { font: LND.mono, size: 7.5, color: LND.ink, lh: 1.6 } as TextOpts,
};

/** the datum: one line at the same height on every page, its level below its right end */
function lDatum(full = false, color: string = LND.moss): BookElement[] {
  return [
    RULE('datum', 'Datum line', full ? [-3, DATUM - 0.5, LS.W + 6] : [18, DATUM - 0.5, 284], color, 0.3),
    RH('level', [262, DATUM + 1.5, 40, 4], '±0.00', { ...lType.level, color }, 'Datum level'),
  ];
}
const lRH = (text: string) => RH('rh', [18, 9, 200, 4.5], text, lType.rh);
const lFolio = () => FOLIO([18, 215, 20, 4.5], lType.folio);

function lEssayFrames(c: { rh: string; heading: string; stand: string; body: string; photo: PremiumPhotoKey; fx: number; fy: number; alt: string; caption: string }): BookElement[] {
  return [
    lRH(c.rh),
    T('heading', 'Heading', 'heading', [LX[0], 72, 187, 44], c.heading, { ...lType.heading, valign: 'bottom' }),
    T('stand', 'Standfirst', 'subheading', [LX[0], 121, 187, 25], c.stand, lType.stand),
    IMG('photo', 'Photograph, standing on the datum', [LX[2], 16, LCOL, 134], c.photo, { alt: c.alt, fx: c.fx, fy: c.fy }),
    ...lDatum(),
    T('body', 'Body text (two columns)', 'body', [LX[0], 157, 187, 53], c.body, { ...lType.body, cols: 2, gap: 7 }),
    T('caption', 'Photograph caption', 'caption', [LX[2], 157, LCOL, 20], c.caption, lType.caption),
    lFolio(),
  ];
}

function lOpenerFrames(c: { kicker: string; title: string; intro: string; photo: PremiumPhotoKey; fx: number; fy: number; alt: string }): BookElement[] {
  return [
    IMG('photo', 'Chapter photograph, standing on the datum', [-3, -3, LS.W + 6, DATUM + 3], c.photo, { alt: c.alt, fx: c.fx, fy: c.fy }),
    ...lDatum(true, LND.ink),
    T('kicker', 'Part number', 'subheading', [LX[0], 157, 187, 5], c.kicker, lType.kicker),
    T('title', 'Part title', 'display', [LX[0], 164, 187, 32], c.title, { font: LND.serif, size: 40, color: LND.ink, lh: 1.05 }),
    T('intro', 'Part introduction', 'body', [LX[2], 157, LCOL, 52], c.intro, { ...lType.body, size: 9.5 }),
    lFolio(),
  ];
}

function lProjectFrames(c: { rh: string; name: string; desc: string; facts: [string, string, string, string]; photo: PremiumPhotoKey; fx: number; fy: number; alt: string; zoom?: number }): BookElement[] {
  const fx = [LX[2], LX[2] + 47];
  return [
    lRH(c.rh),
    IMG('photo', 'Project photograph, standing on the datum', [LX[0], 16, 284, 134], c.photo, { alt: c.alt, fx: c.fx, fy: c.fy, zoom: c.zoom }),
    ...lDatum(),
    T('name', 'Project name', 'heading', [LX[0], 157, 187, 11], c.name, { ...lType.heading, size: 22 }),
    T('desc', 'Project description (two columns)', 'body', [LX[0], 171, 187, 39], c.desc, { ...lType.body, cols: 2, gap: 7 }),
    T('fact1', 'Fact: location', 'caption', [fx[0], 158, 43, 18], c.facts[0], lType.fact),
    T('fact2', 'Fact: area', 'caption', [fx[1], 158, 43, 18], c.facts[1], lType.fact),
    T('fact3', 'Fact: completed', 'caption', [fx[0], 182, 43, 18], c.facts[2], lType.fact),
    T('fact4', 'Fact: client', 'caption', [fx[1], 182, 43, 18], c.facts[3], lType.fact),
    lFolio(),
  ];
}

function lDrawingFrames(c: { rh: string; heading: string; cap1: string; cap2: string; notes: string }): BookElement[] {
  return [
    lRH(c.rh),
    T('heading', 'Heading', 'heading', [LX[0], 16, 187, 11], c.heading, { ...lType.heading, size: 22 }),
    ...DRAW('drawing1', 'Section', [LX[0], 32, 284, 54], LND.surface, 'Long section'),
    ...DRAW('drawing2', 'Section', [LX[0], 92, 284, 58], LND.surface, 'Cross section, standing on the datum'),
    ...lDatum(),
    T('cap1', 'Drawing 1 caption', 'caption', [LX[0], 157, LCOL, 26], c.cap1, lType.caption),
    T('cap2', 'Drawing 2 caption', 'caption', [LX[1], 157, LCOL, 26], c.cap2, lType.caption),
    T('notes', 'Notes', 'body', [LX[2], 157, LCOL, 52], c.notes, lType.body),
    lFolio(),
  ];
}

function buildGroundWorks(): { pages: BookPage[]; masters: MasterPage[] } {
  const chartBase = { font: LND.karla, bg: LND.paper, ink: LND.ink, accent: LND.moss, secondary: LND.basalt };
  const projectDesc =
    'Replace this with two short paragraphs on the project: the ground it started from, what the brief asked for and the moves the design made, from the first earthworks to the last planting.\n\n' +
    'Then say how it is cared for now, who uses it and what has grown, silted or settled since it opened. Name the engineers, growers and builders with their permission.';
  const masters = [
    makeMaster(LS_ID, 'm_essay', 'A — Essay page', 'editorial_text',
      'A heading and standfirst above the datum, a photograph standing on it, two columns of text and a caption hanging from it.', LND.paper,
      lEssayFrames({ rh: 'Section name', heading: 'Heading', stand: 'A standfirst of one or two sentences.', body: 'Two columns of text. Replace with your own words.', photo: 'doorway', fx: 50, fy: 60, alt: 'A photograph', caption: 'Caption for the photograph.' })),
    makeMaster(LS_ID, 'm_opener', 'B — Part opener', 'chapter_opener',
      'A photograph to the top edge standing on the datum, the part number and title hanging below it, and an introduction.', LND.paper,
      lOpenerFrames({ kicker: 'Part', title: 'Part title', intro: 'Two or three sentences that introduce the part.', photo: 'sanctuary', fx: 50, fy: 72, alt: 'A chapter photograph' })),
    makeMaster(LS_ID, 'm_project', 'C — Project page', 'case_study',
      'A wide photograph standing on the datum; the project name, two columns of description and four facts hanging from it.', LND.paper,
      lProjectFrames({ rh: 'Project', name: 'Project name', desc: projectDesc, facts: ['Location\nCity name', 'Area\n00 hectares', 'Completed\nYear', 'Client\nOrganisation name'], photo: 'courtyard', fx: 50, fy: 62, alt: 'A project photograph' })),
    makeMaster(LS_ID, 'm_drawing', 'D — Sections', 'image_led',
      'Two section drawings stacked to stand on the datum, with captions and notes hanging from it.', LND.paper,
      lDrawingFrames({ rh: 'Drawings', heading: 'Sections', cap1: 'Long section. Add the scale and the date.', cap2: 'Cross section. Add the scale and the date.', notes: 'Notes on the drawings.' })),
  ];
  const [mEssay, mOpener, mProject, mDrawing] = masters;

  const skyline: Array<{ key: string; box: Box; photo: PremiumPhotoKey; fx: number; fy: number; alt: string; cap: string }> = [
    { key: 's1', box: [LX[0], 40, LCOL, 110], photo: 'stair', fx: 42, fy: 45, alt: 'A spiral stair in the visitor centre', cap: 'The stair in the visitor centre. Replace with your own photograph and caption.' },
    { key: 's2', box: [LX[1], 78, LCOL, 72], photo: 'doorway', fx: 50, fy: 82, alt: 'Stepping stones through moss', cap: 'Stepping stones laid through the moss garden.' },
    { key: 's3', box: [LX[2], 16, LCOL, 134], photo: 'courtyard', fx: 84, fy: 55, alt: 'An olive tree in a stone court', cap: 'The olive tree in the upper court, planted in the first year.' },
  ];

  const pages = makePages(LS_ID, [
    {
      key: 'p01', label: 'Front cover', role: 'front_cover', bg: LND.paper, chapterId: 'ch_front',
      els: [
        IMG('photo', 'Cover photograph', [-3, -3, LS.W + 6, DATUM + 3], 'alpine', { alt: 'A stone hut on a ridge above the clouds', fx: 30, fy: 55 }),
        ...lDatum(true, LND.ink),
        T('title', 'Book title', 'display', [LX[0], 157, 240, 23], 'Ground Works', { font: LND.serif, size: 48, color: LND.ink, lh: 1.05 }),
        T('sub', 'Subtitle', 'subheading', [LX[0], 183, 240, 8], 'Landscape and infrastructure by Practice name', { font: LND.karla, size: 11, color: LND.muted, lh: 1.3 }),
      ],
    },
    {
      key: 'p02', label: 'Copyright', role: 'copyright', bg: LND.paper, chapterId: 'ch_front',
      els: [
        ...lDatum(),
        T('colophon', 'Copyright and colophon', 'caption', [LX[0], 157, 160, 56],
          'Ground Works\nPublished by Organisation name, City\n\nText © the authors and Practice name. Photographs © Photographer name. Drawings © Practice name. All rights reserved.\n\nSet in Lora, Karla and Space Mono.\nISBN to be added',
          { ...lType.caption, lh: 1.55 }),
      ],
    },
    {
      key: 'p03', label: 'Title page', role: 'title_page', bg: LND.paper, chapterId: 'ch_front',
      els: [
        T('title', 'Book title', 'display', [LX[0], 104, 284, 42], 'Ground Works', { font: LND.serif, size: 44, color: LND.ink, lh: 1.05, valign: 'bottom' }),
        ...lDatum(),
        T('sub', 'Subtitle', 'subheading', [LX[0], 157, 240, 8], 'Landscapes, structures and the ground between them', lType.stand),
        T('publisher', 'Publisher', 'caption', [LX[0], 205, 240, 6], 'Practice name · Organisation name', lType.caption),
      ],
    },
    {
      key: 'p04', label: 'Contents', role: 'table_of_contents', bg: LND.paper, chapterId: 'ch_front',
      els: [
        lRH('Ground Works'),
        T('heading', 'Heading', 'heading', [LX[0], 100, 187, 46], 'Contents', { ...lType.heading, valign: 'bottom' }),
        ...lDatum(),
        T('entries', 'Contents entries', 'body', [LX[0], 157, 150, 54],
          'Introduction\nPart one: Ground\nSections\nThe site in numbers\nPart two: Water\nOn the ground\nFrom survey to planting\nCredits',
          { font: LND.serif, size: 12, color: LND.ink, lh: 1.5 }),
        T('numbers', 'Contents page numbers', 'caption', [170, 157, 35, 54], '5\n6\n8\n9\n10\n13\n14\n16',
          { font: LND.serif, size: 12, color: LND.moss, lh: 1.5, align: 'right' }),
        T('how', 'How the book is set out', 'caption', [LX[2], 157, LCOL, 30],
          'One line, the datum, crosses every page at the same height. Photographs and drawings stand on it; words hang from it.',
          lType.caption),
        lFolio(),
      ],
    },
    {
      key: 'p05', label: 'Introduction', role: 'introduction', bg: LND.paper, chapterId: 'ch_front', master: mEssay,
      els: lEssayFrames({
        rh: 'Introduction',
        heading: 'Working with the ground',
        stand: 'Why the practice starts every project with the soil, the water and the levels.',
        body:
          'Replace this with an introduction to the work. Say what kind of places the practice makes: parks and gardens, streets and squares, embankments, bridges and the paths between them, and who they are made for.\n\n' +
          'A second paragraph can explain how the book is arranged. Each part opens on a photograph, then turns to projects, sections and the figures that matter: what was planted, what was kept, how much water the ground now holds.\n\n' +
          'Thank the clients, engineers and growers whose work these places are.',
        photo: 'doorway', fx: 50, fy: 60, alt: 'A garden path seen through an open door',
        caption: 'The garden door, looking out. Replace with your own photograph and caption.',
      }),
    },
    {
      key: 'p06', label: 'Part one: Ground', role: 'chapter_opener', bg: LND.paper, chapterId: 'ch_ground', master: mOpener,
      els: lOpenerFrames({
        kicker: 'Part one',
        title: 'Ground',
        intro: 'Landform, soil and planting: how each site was shaped, and what was kept. Replace with your own introduction.',
        photo: 'sanctuary', fx: 50, fy: 72, alt: 'A timber pavilion among pines in mist',
      }),
    },
    {
      key: 'p07', label: 'Project: the ridge shelter', role: 'case_study', bg: LND.paper, chapterId: 'ch_ground', master: mProject,
      els: lProjectFrames({
        rh: 'Part one: Ground',
        name: 'Project name',
        desc: projectDesc,
        facts: ['Location\nCity name', 'Area\n00 hectares', 'Completed\nYear', 'Client\nOrganisation name'],
        photo: 'alpine', fx: 28, fy: 50, zoom: 1.25, alt: 'A stone shelter on a ridge path',
      }),
    },
    {
      key: 'p08', label: 'Sections', role: 'image_led', bg: LND.paper, chapterId: 'ch_ground', master: mDrawing,
      els: lDrawingFrames({
        rh: 'Part one: Ground',
        heading: 'Sections',
        cap1: 'Above: long section through the valley, 1:500. Add the scale and the date of the drawing.',
        cap2: 'Below: cross section at the shelter, 1:100. Both drawings stand on the same datum.',
        notes: 'Say what the sections show that a photograph cannot: the cut and fill, the levels of water, the depth of soil, and where the structure meets the ground.',
      }),
    },
    {
      key: 'p09', label: 'The site in numbers', role: 'infographic', bg: LND.paper, chapterId: 'ch_ground',
      els: [
        lRH('Part one: Ground'),
        CHART('chart1', 'Chart: trees planted', [LX[0], 16, 187, 134], {
          ...chartBase, id: 'premium_groundworks_trees', variant: 'vertical_bars', title: 'Trees planted, by year', subtitle: 'Sample figures', category: 'Planting',
          items: [
            { label: 'Year one', value: 500, color: LND.moss },
            { label: 'Year two', value: 1500, color: LND.moss },
            { label: 'Year three', value: 2500, color: LND.moss },
            { label: 'Year four', value: 3000, color: LND.moss },
            { label: 'Year five', value: 4000, color: LND.moss },
          ],
        }),
        CHART('chart2', 'Chart: the ground', [LX[2], 16, LCOL, 134], {
          ...chartBase, id: 'premium_groundworks_ground', variant: 'kpi_grid', title: 'The ground', subtitle: 'Sample figures', category: 'Site',
          items: [
            { label: 'Canopy', value: 30, unit: '%', category: 'Canopy', description: 'Ground in shade', color: LND.moss },
            { label: 'Permeable', value: 60, unit: '%', category: 'Permeable', description: 'Soaks up rain', color: LND.basalt },
            { label: 'Rain kept', value: 75, unit: '%', category: 'Water', description: 'Held on site', color: LND.basalt },
            { label: 'Native', value: 90, unit: '%', category: 'Species', description: 'Native planting', color: LND.moss },
          ],
        }),
        ...lDatum(),
        T('note', 'What the figures show (two columns)', 'body', [LX[0], 157, 187, 53],
          'Say what the figures show and over what period: trees planted each year since the work began, and how much of the ground is shaded, soaks up rain or holds water.\n\n' +
          'Every figure on this page is a sample. Replace each one with your own data before printing, and say who measured it.',
          { ...lType.body, cols: 2, gap: 7 }),
        lFolio(),
      ],
    },
    {
      key: 'p10', label: 'Part two: Water', role: 'chapter_opener', bg: LND.paper, chapterId: 'ch_water', master: mOpener,
      els: lOpenerFrames({
        kicker: 'Part two',
        title: 'Water',
        intro: 'Pools, channels and the rain the ground now keeps. Replace with your own introduction.',
        photo: 'courtyard', fx: 40, fy: 72, alt: 'A long still pool in a stone court',
      }),
    },
    {
      key: 'p11', label: 'Project: the covered walk', role: 'case_study', bg: LND.paper, chapterId: 'ch_water', master: mProject,
      els: lProjectFrames({
        rh: 'Part two: Water',
        name: 'Project name',
        desc: projectDesc,
        facts: ['Location\nCity name', 'Length\n000 metres', 'Completed\nYear', 'Client\nOrganisation name'],
        photo: 'pavilion', fx: 50, fy: 55, alt: 'A covered walk of stone and timber',
      }),
    },
    {
      key: 'p12a', label: 'Pines above the water', role: 'full_bleed_image', bg: LND.paper, chapterId: 'ch_water',
      els: [
        IMG('photo', 'Full-bleed photograph', [-3, -3, LS.W + 6, LS.H + 6], 'sanctuary', { alt: 'A timber pavilion among pines in morning mist', fx: 50, fy: 52 }),
        ...lDatum(true, WHITE),
      ],
    },
    {
      key: 'p12', label: 'On the ground', role: 'image_gallery', bg: LND.paper, chapterId: 'ch_water',
      els: [
        lRH('Part two: Water'),
        T('heading', 'Heading', 'heading', [LX[1], 16, LCOL, 11], 'On the ground', { ...lType.heading, size: 22 }),
        T('intro', 'Introduction', 'body', [LX[1], 30, LCOL, 42], 'Three views at three heights, all standing on the same datum. Replace them with your own.', { ...lType.body, color: LND.muted }),
        ...skyline.map((s, i) => IMG(s.key, `Gallery photograph ${i + 1}, standing on the datum`, s.box, s.photo, { alt: s.alt, fx: s.fx, fy: s.fy })),
        ...lDatum(),
        ...skyline.map((s, i) => T(`${s.key}_cap`, `Caption ${i + 1}`, 'caption', [LX[i], 157, LCOL, 20], s.cap, lType.caption)),
        lFolio(),
      ],
    },
    {
      key: 'p13', label: 'From survey to planting', role: 'timeline', bg: LND.paper, chapterId: 'ch_water',
      els: [
        lRH('Part two: Water'),
        T('heading', 'Heading', 'heading', [LX[0], 16, 187, 11], 'From survey to planting', { ...lType.heading, size: 22 }),
        CHART('chart', 'Timeline', [LX[0], 32, 284, 118], {
          ...chartBase, id: 'premium_groundworks_timeline', variant: 'horizontal_timeline', title: 'Six stages', subtitle: 'Sample programme', category: 'Programme',
          items: [
            { label: 'Survey', value: 1, yearOrStep: 'Year 1', description: 'Ground and water' },
            { label: 'Design', value: 2, yearOrStep: 'Year 2', description: 'Plans and sections' },
            { label: 'Earthworks', value: 3, yearOrStep: 'Year 3', description: 'Shaping the land' },
            { label: 'Structures', value: 4, yearOrStep: 'Year 4', description: 'Walls and bridges' },
            { label: 'Planting', value: 5, yearOrStep: 'Year 5', description: 'Trees and meadow' },
            { label: 'Opening', value: 6, yearOrStep: 'Year 6', description: 'Open to everyone' },
          ],
        }),
        ...lDatum(),
        T('body', 'Programme text (three columns)', 'body', [LX[0], 157, 284, 53],
          'Say how long each stage took and why: the seasons that planting had to wait for, the ground that needed a year to settle, the permissions that came late.\n\n' +
          'Name the people who led each stage, from the first survey to the day the gates opened. Every year on this page is a sample; replace each one with your own.',
          { ...lType.body, cols: 3, gap: 7 }),
        lFolio(),
      ],
    },
    {
      key: 'p14', label: 'Quote', role: 'quote_page', bg: LND.paper, chapterId: 'ch_back',
      els: [
        lRH('Ground Works'),
        T('quote', 'Quote', 'quote', [LX[0], 30, 250, 114], '“Start with the water. Everything else is a way of deciding where it goes.”',
          { font: LND.serif, size: 32, italic: true, color: LND.ink, lh: 1.2, valign: 'bottom' }),
        ...lDatum(),
        T('attrib', 'Attribution', 'caption', [LX[0], 157, 187, 8], 'Name, Practice name', { ...lType.caption, size: 8.5 }),
        lFolio(),
      ],
    },
    {
      key: 'p15', label: 'Credits', role: 'closing_page', bg: LND.paper, chapterId: 'ch_back',
      els: [
        lRH('Credits'),
        T('heading', 'Heading', 'heading', [LX[0], 100, 187, 46], 'Credits', { ...lType.heading, valign: 'bottom' }),
        ...lDatum(),
        T('body', 'Credits (three columns)', 'body', [LX[0], 157, 284, 53],
          'Landscape architecture\nPractice name\n\nEngineering\nOrganisation name\n\nPhotography\nPhotographer name\n\nDrawings\nPractice name\n\nPlanting\nGrower name\n\nBook design\nDesigner name\n\nThanks\nReplace these lines with the people who made the places and the book.',
          { ...lType.body, cols: 3, gap: 7 }),
        lFolio(),
      ],
    },
    {
      key: 'p16', label: 'Back cover', role: 'back_cover', bg: LND.moss, chapterId: 'ch_back',
      els: [
        T('blurb', 'Back cover text', 'body', [LX[0], 96, 187, 50], 'Parks, streets, embankments and bridges, and the ground they stand on: a practice\'s work in photographs, sections and figures.',
          { font: LND.serif, size: 15, color: WHITE, lh: 1.35, valign: 'bottom' }),
        ...lDatum(false, LND.sage),
        T('publisher', 'Publisher', 'caption', [LX[0], 157, 187, 12], 'Organisation name\nWebsite address', { ...lType.caption, color: LND.sage }),
        RECT('barcode', 'Barcode area', [252, 172, 50, 30], WHITE),
        T('barcode_note', 'Barcode note', 'caption', [252, 204, 50, 5], 'ISBN barcode', { ...lType.caption, color: LND.sage, align: 'center' }),
      ],
    },
  ]);
  return { pages, masters };
}

const GROUNDWORKS: PremiumSpec = {
  id: LS_ID,
  name: 'Ground Works',
  category: 'Architecture & Interior Design',
  description:
    'A landscape and infrastructure book: part openers, project pages with facts, long and cross sections, live charts, a programme timeline and a gallery, all set on one datum line that crosses every page.',
  tagline: 'Landscape and infrastructure on one datum line: pictures stand on it, words hang from it.',
  signature: 'One datum line crosses every page at the same height, labelled ±0.00 like a section drawing; photographs stand on it and text hangs from it.',
  tags: ['landscape', 'infrastructure', 'sections', 'public realm', 'premium'],
  documentKind: 'book',
  coverImage: PREMIUM_PHOTOS.alpine.url,
  dimensions: dims(LS.W, LS.H, { top: 16, bottom: 20, inner: 18, outer: 18 }, 3, 7, 4.6, 'Ground Works 320 × 230 landscape'),
  designSystem: designSystem({
    name: 'Ground Works',
    paper: LND.paper,
    surface: LND.surface,
    ink: LND.ink,
    mutedInk: LND.muted,
    accent: LND.moss,
    secondary: LND.basalt,
    extra: [LND.sage, LND.water, WHITE],
    display: LND.serif,
    heading: LND.serif,
    body: LND.karla,
    caption: LND.karla,
    quote: LND.serif,
    numerical: LND.mono,
    scale: { displayPt: 48, headingPt: 30, subheadingPt: 13, bodyPt: 9, captionPt: 7.5, quotePt: 32, folioPt: 8 },
    minBodyPt: 8.5,
    baselineMm: 4.6,
    margins: { top: 16, bottom: 20, inner: 18, outer: 18 },
    columns: 3,
    gutterMm: 7,
  }),
  chapters: [
    { id: 'ch_front', number: 1, title: 'Front matter', subtitle: 'Cover, contents and introduction', orderIndex: 0 },
    { id: 'ch_ground', number: 2, title: 'Part one: Ground', orderIndex: 1 },
    { id: 'ch_water', number: 3, title: 'Part two: Water', orderIndex: 2 },
    { id: 'ch_back', number: 4, title: 'Quote and credits', orderIndex: 3 },
  ],
  print: { bindingType: 'smyth_hardcover', paperStockName: '150 gsm matt art', coverBoardCaliperMm: 2.5, exportSpreads: true },
  showcase: [[0], [5, 6], [11, 12]],
  build: buildGroundWorks,
};

/* =====================================================================================================================
   5  ANNIVERSARY VOLUME — an institution's milestone book (a university, a hospital, a public body). 232 × 290 mm.
      Libre Baskerville and Work Sans on cool white with claret and ink blue. The one move: the seal — a claret roundel,
      like a commemorative medal, opens each era with its years set inside it, and stamps every page of that era beside
      the page number with the era's numeral.
   ===================================================================================================================== */

const IV_ID = 'tpl_premium_institutional_milestone';
const IV = { W: 232, H: 290 };
const INS = {
  paper: '#F4F3F0',
  surface: '#E6E3DE',
  ink: '#1B1B22',
  muted: '#67656D',
  claret: '#7A1F2E',
  blue: '#2F3C64',
  paleClaret: '#EBDADC',
  paleBlue: '#D6DAE6',
  serif: 'Libre Baskerville',
  work: 'Work Sans',
};

const vType = {
  rh: { font: INS.work, size: 7.5, weight: 500, color: INS.muted, ls: 0.16, upper: true, align: 'center', valign: 'middle', lh: 1.2 } as TextOpts,
  folio: { font: INS.serif, size: 9, color: INS.ink, align: 'center', valign: 'middle', lh: 1.2 } as TextOpts,
  seal: { font: INS.serif, size: 8, weight: 700, color: WHITE, align: 'center', valign: 'middle', lh: 1.0 } as TextOpts,
  kicker: { font: INS.work, size: 7.5, weight: 600, color: INS.claret, ls: 0.16, upper: true, lh: 1.3 } as TextOpts,
  heading: { font: INS.serif, size: 26, color: INS.ink, lh: 1.12 } as TextOpts,
  stand: { font: INS.serif, size: 13, italic: true, color: INS.ink, lh: 1.4 } as TextOpts,
  body: { font: INS.work, size: 9, color: INS.ink, lh: 1.6 } as TextOpts,
  caption: { font: INS.work, size: 7.5, color: INS.muted, lh: 1.5 } as TextOpts,
};

type Era = 'I' | 'II' | 'III';
const vRH = (text: string) => RH('rh', [20, 11, 192, 5], text, vType.rh);
/** the foot of a page: the era's small seal with its numeral (when the page belongs to an era) above the page number */
function vFoot(era: Era | null): BookElement[] {
  const out: BookElement[] = [];
  if (era) out.push(DOT('seal', 'Era seal', [111.5, 261, 9, 9], INS.claret), RH('seal_no', [111.5, 261, 9, 9], era, vType.seal, 'Era numeral'));
  out.push(FOLIO([101, 273, 30, 5], vType.folio));
  return out;
}

function vEssayFrames(c: { rh: string; era: Era; heading: string; stand: string; body: string; photo: PremiumPhotoKey; fx: number; fy: number; alt: string; gray: boolean; caption: string }): BookElement[] {
  return [
    vRH(c.rh),
    T('heading', 'Heading', 'heading', [20, 26, 192, 14], c.heading, vType.heading),
    RULE('rule', 'Heading rule', [20, 43, 24], INS.claret, 0.4),
    T('stand', 'Standfirst', 'subheading', [20, 48, 160, 21], c.stand, vType.stand),
    T('body', 'Body text (two columns)', 'body', [20, 76, 192, 84], c.body, { ...vType.body, cols: 2, gap: 7 }),
    IMG('photo', 'Photograph', [20, 168, 192, 78], c.photo, { alt: c.alt, fx: c.fx, fy: c.fy, gray: c.gray }),
    T('caption', 'Photograph caption', 'caption', [20, 248, 192, 6], c.caption, vType.caption),
    ...vFoot(c.era),
  ];
}

function vOpenerFrames(c: { era: Era; years: string; title: string; intro: string }): BookElement[] {
  return [
    DOT('seal', 'Era seal', [46, 30, 140, 140], INS.claret),
    OUTLINE('ring', 'Era seal ring', [52, 36, 128, 128], INS.paleClaret, 0.3, 'ellipse'),
    T('era', 'Era number', 'subheading', [66, 72, 100, 6], `Era ${c.era}`, { ...vType.kicker, color: INS.paleClaret, align: 'center' }),
    T('years', 'Years of the era', 'display', [56, 82, 120, 40], c.years, { font: INS.serif, size: 34, color: WHITE, lh: 1.1, align: 'center', valign: 'middle' }),
    T('title', 'Era title', 'heading', [20, 182, 192, 15], c.title, { font: INS.serif, size: 30, color: INS.ink, lh: 1.1, align: 'center' }),
    RULE('rule', 'Title rule', [104, 202, 24], INS.claret, 0.4),
    T('intro', 'Era introduction', 'body', [40, 209, 152, 42], c.intro, { font: INS.work, size: 10, color: INS.ink, lh: 1.6, align: 'center' }),
    ...vFoot(null),
  ];
}

function vMilestoneFrames(c: { rh: string; era: Era; heading: string; items: Array<{ year: string; title: string; text: string }> }): BookElement[] {
  const out: BookElement[] = [
    vRH(c.rh),
    T('heading', 'Heading', 'heading', [20, 26, 192, 14], c.heading, vType.heading),
    VRULE('line', 'Milestone line', [60.85, 52, 186], INS.claret, 0.3),
  ];
  c.items.forEach((it, i) => {
    const y = 50 + i * 50;
    out.push(
      DOT(`dot${i + 1}`, `Milestone ${i + 1} marker`, [59, y + 2.5, 4, 4], INS.claret),
      T(`year${i + 1}`, `Milestone ${i + 1} year`, 'heading', [20, y, 34, 10], it.year, { font: INS.serif, size: 20, color: INS.claret, lh: 1.1, align: 'right' }),
      T(`title${i + 1}`, `Milestone ${i + 1} title`, 'subheading', [70, y, 142, 7], it.title, { font: INS.work, size: 10.5, weight: 600, color: INS.ink, lh: 1.3 }),
      T(`text${i + 1}`, `Milestone ${i + 1} text`, 'body', [70, y + 9, 142, 30], it.text, vType.body),
    );
  });
  out.push(...vFoot(c.era));
  return out;
}

function vDataFrames(c: { rh: string; era: Era | null; heading: string; stand: string; chart: ChartOpts; note: string }): BookElement[] {
  return [
    vRH(c.rh),
    T('heading', 'Heading', 'heading', [20, 26, 192, 14], c.heading, vType.heading),
    T('stand', 'Standfirst', 'subheading', [20, 44, 170, 14], c.stand, { font: INS.work, size: 10.5, color: INS.muted, lh: 1.45 }),
    CHART('chart', 'Chart', [20, 62, 192, 140], c.chart),
    T('note', 'What the figures show (two columns)', 'body', [20, 210, 192, 44], c.note, { ...vType.body, cols: 2, gap: 7 }),
    ...vFoot(c.era),
  ];
}

function buildAnniversary(): { pages: BookPage[]; masters: MasterPage[] } {
  const chartBase = { font: INS.work, bg: INS.paper, ink: INS.ink, accent: INS.claret, secondary: INS.blue };
  const note =
    'Say what the figures show, where they come from and the years they cover. Where records from the early years are incomplete, say so.\n\n' +
    'Every figure on this page is a sample. Replace each one with your own data before printing.';
  const essayBody =
    'Replace this with the story of the era. Begin with a scene: the first building, the first intake, the first patients or the first meeting of the board. Say who was in the room and what they set out to do.\n\n' +
    'Say where the institution stood: the street, the town, the people it was meant for and the people who doubted it. A photograph from the archive, a plan of the first building or a page of the first register can do much of that work.\n\n' +
    'Then tell what changed, and what it cost. Quote from minutes, letters and the memories of people who were there, and name your sources in the notes at the back. A history is more convincing when it admits the difficult years as well as the proud ones.\n\n' +
    'A third paragraph can follow one person through the era: a founder, a long-serving teacher, nurse or clerk, someone the institution served who came back to serve it. Readers remember people more readily than dates.\n\n' +
    'Close the era with the people it handed on to, and the questions it left for the next.';
  const milestoneItems = [
    { year: 'Year', title: 'The institution is founded', text: 'One or two sentences on the moment, who made it happen and why it mattered. Replace with your own milestone.' },
    { year: 'Year', title: 'The first building opens', text: 'One or two sentences on the moment, who made it happen and why it mattered. Replace with your own milestone.' },
    { year: 'Year', title: 'The first hundred graduates', text: 'One or two sentences on the moment, who made it happen and why it mattered. Replace with your own milestone.' },
    { year: 'Year', title: 'A charter of its own', text: 'One or two sentences on the moment, who made it happen and why it mattered. Replace with your own milestone.' },
  ];
  const masters = [
    makeMaster(IV_ID, 'm_essay', 'A — Essay page', 'editorial_text',
      'A heading and standfirst, two columns of text, a photograph band and, at the foot, the era\'s seal above the page number.', INS.paper,
      vEssayFrames({ rh: 'Era name', era: 'I', heading: 'Heading', stand: 'A standfirst of one or two sentences.', body: 'Two columns of text. Replace with your own words.', photo: 'courtyard', fx: 50, fy: 60, alt: 'A photograph', gray: true, caption: 'Caption, with the date and the archive reference.' })),
    makeMaster(IV_ID, 'm_opener', 'B — Era opener', 'chapter_opener',
      'A large claret seal with the era\'s number and years inside it, then the era\'s title and introduction.', INS.paper,
      vOpenerFrames({ era: 'I', years: 'Year –\nYear', title: 'Era title', intro: 'Two or three sentences that introduce the era.' })),
    makeMaster(IV_ID, 'm_milestones', 'C — Milestones', 'timeline',
      'Four milestones down a claret line, each with its year, a title and a short text.', INS.paper,
      vMilestoneFrames({ rh: 'Era name', era: 'I', heading: 'Milestones', items: milestoneItems })),
    makeMaster(IV_ID, 'm_data', 'D — Data page', 'infographic',
      'A heading and standfirst, a live chart and two columns on what the figures show.', INS.paper,
      vDataFrames({
        rh: 'Section name', era: null, heading: 'Heading', stand: 'One sentence on what the chart shows.', note,
        chart: { ...chartBase, id: 'premium_anniversary_data', variant: 'vertical_bars', title: 'Chart title', subtitle: 'What is measured', category: 'Institution',
          items: [{ label: 'Item one', value: 40, color: INS.claret }, { label: 'Item two', value: 30, color: INS.claret }, { label: 'Item three', value: 20, color: INS.claret }] },
      })),
  ];
  const [mEssay, mOpener, mMilestones, mData] = masters;

  const leader = (i: number, x: number, y: number): BookElement[] => [
    ...PORTRAIT(`l${i}`, [x, y, 61, 74], INS.surface, `Portrait of a past head of the institution (${i})`),
    T(`l${i}_name`, `Leader ${i} name`, 'heading', [x, y + 77, 61, 7], 'Leader name', { font: INS.serif, size: 12, color: INS.ink, lh: 1.15 }),
    T(`l${i}_years`, `Leader ${i} years`, 'caption', [x, y + 85, 61, 6], 'Title, Year – Year', vType.caption),
  ];

  const pages = makePages(IV_ID, [
    {
      key: 'p01', label: 'Front cover', role: 'front_cover', bg: INS.claret, chapterId: 'ch_front',
      els: [
        IMG('photo', 'Cover photograph', [-3, -3, IV.W + 6, 176], 'stair', { alt: 'A spiral stair under a round skylight', fx: 50, fy: 32 }),
        DOT('seal', 'Cover seal', [81, 136, 70, 70], INS.paper),
        OUTLINE('ring', 'Cover seal ring', [85, 140, 62, 62], INS.claret, 0.3, 'ellipse'),
        T('seal_label', 'Seal label', 'subheading', [91, 160, 50, 5], 'Anniversary', { ...vType.kicker, align: 'center' }),
        T('seal_years', 'Seal years', 'display', [86, 167, 60, 10], 'Year – Year', { font: INS.serif, size: 17, color: INS.claret, lh: 1.1, align: 'center' }),
        T('title', 'Institution name', 'display', [20, 218, 192, 15], 'Institution name', { font: INS.serif, size: 34, color: WHITE, lh: 1.1, align: 'center' }),
        T('sub', 'Subtitle', 'subheading', [20, 238, 192, 8], 'An anniversary history', { font: INS.work, size: 10, color: INS.paleClaret, lh: 1.3, align: 'center' }),
      ],
    },
    {
      key: 'p02', label: 'Copyright', role: 'copyright', bg: INS.paper, chapterId: 'ch_front',
      els: [
        T('colophon', 'Copyright and colophon', 'caption', [20, 176, 130, 80],
          'Anniversary Volume\nPublished by Institution name, City, for its anniversary\n\nText © Institution name and the authors. Archive photographs © Institution name unless noted. Portraits © Photographer name. All rights reserved.\n\nSet in Libre Baskerville and Work Sans.\nISBN to be added',
          { ...vType.caption, lh: 1.6, valign: 'bottom' }),
      ],
    },
    {
      key: 'p03', label: 'Title page', role: 'title_page', bg: INS.paper, chapterId: 'ch_front',
      els: [
        DOT('seal', 'Title seal', [104, 56, 24, 24], INS.claret),
        T('seal_text', 'Seal text', 'caption', [104, 56, 24, 24], 'Est.\nYear', { font: INS.serif, size: 8, color: WHITE, lh: 1.15, align: 'center', valign: 'middle' }),
        T('title', 'Institution name', 'display', [20, 96, 192, 32], 'Institution name', { font: INS.serif, size: 36, color: INS.ink, lh: 1.1, align: 'center' }),
        T('sub', 'Subtitle', 'subheading', [20, 130, 192, 8], 'An anniversary history', { ...vType.stand, size: 14, align: 'center' }),
        RULE('rule', 'Title rule', [104, 146, 24], INS.claret, 0.4),
        T('years', 'Years', 'caption', [20, 152, 192, 6], 'Year – Year', { ...vType.caption, size: 9, align: 'center' }),
        T('publisher', 'Publisher', 'caption', [20, 254, 192, 6], 'Published by Organisation name, City', { ...vType.caption, align: 'center' }),
      ],
    },
    {
      key: 'p04', label: 'Contents', role: 'table_of_contents', bg: INS.paper, chapterId: 'ch_front',
      els: [
        vRH('Anniversary Volume'),
        T('heading', 'Heading', 'heading', [20, 26, 192, 14], 'Contents', vType.heading),
        T('entries', 'Contents entries', 'body', [20, 52, 150, 120],
          'A message from the head\nThe years at a glance\nI  The founding years\nII  Growth\nThose who led it\nIII  Today and tomorrow\nThe next chapter',
          { font: INS.serif, size: 14, color: INS.ink, lh: 1.9 }),
        T('numbers', 'Contents page numbers', 'caption', [170, 52, 42, 120], '5\n6\n7\n10\n11\n13\n16',
          { font: INS.serif, size: 14, color: INS.claret, lh: 1.9, align: 'right' }),
        DOT('how_seal', 'Example of the era seal', [20, 136, 9, 9], INS.claret),
        RH('how_no', [20, 136, 9, 9], 'I', vType.seal, 'Example era numeral'),
        T('how', 'About the seal', 'caption', [34, 135.5, 120, 10], 'The seal at the foot of a page carries the numeral of the era the page belongs to.', { ...vType.caption, valign: 'middle' }),
        IMG('photo', 'Contents photograph', [20, 160, 192, 86], 'pavilion', { alt: 'A long corridor of stone and timber', fx: 50, fy: 55 }),
        T('photo_cap', 'Contents photograph caption', 'caption', [20, 248, 192, 6], 'The east corridor of the first building. Replace with a photograph of your own.', vType.caption),
        ...vFoot(null),
      ],
    },
    {
      key: 'p05', label: 'A message from the head', role: 'foreword', bg: INS.paper, chapterId: 'ch_front',
      els: [
        vRH('Foreword'),
        T('heading', 'Heading', 'heading', [20, 26, 192, 14], 'A message from the head', vType.heading),
        ...PORTRAIT('portrait', [20, 50, 62, 80], INS.surface, 'Portrait of the head of the institution'),
        T('name', 'Signature name', 'heading', [20, 134, 62, 8], 'Name', { font: INS.serif, size: 13, color: INS.ink, lh: 1.15 }),
        T('role', 'Signature title', 'caption', [20, 143, 62, 12], 'Title, Institution name', vType.caption),
        T('body', 'Message', 'body', [90, 50, 122, 200],
          'Replace this with a message from the head of the institution, written for the anniversary. Say why the book was made now, who it is for and what the institution hopes readers will take from its history.\n\n' +
          'A message can be personal: a first memory of the place, a person who shaped it, a lesson that has lasted. It need not repeat the history; the eras that follow tell it in full.\n\n' +
          'Thank the people who opened the archives, gave interviews and checked the facts, and remember those who are no longer here to read it.\n\n' +
          'Close with what the institution will do in the years ahead, and with an invitation to everyone it serves to be part of the next chapter.',
          { font: INS.serif, size: 10.5, color: INS.ink, lh: 1.7 }),
        ...vFoot(null),
      ],
    },
    {
      key: 'p06', label: 'The years at a glance', role: 'timeline', bg: INS.paper, chapterId: 'ch_front', master: mData,
      els: vDataFrames({
        rh: 'The years at a glance',
        era: null,
        heading: 'The years at a glance',
        stand: 'Six moments from the institution\'s history, each told in full in the eras that follow.',
        note: 'Choose moments every reader will recognise, and say in a line why each mattered. The eras that follow tell each one in full.\n\nEvery year on this page is a sample. Replace each one with your own.',
        chart: {
          ...chartBase, id: 'premium_anniversary_glance', variant: 'vertical_timeline', title: 'Six moments', subtitle: 'From the founding to today', category: 'History',
          items: [
            { label: 'The institution is founded', value: 1, yearOrStep: 'Year 1', description: 'One line on the founding and who made it happen' },
            { label: 'The first building opens', value: 2, yearOrStep: 'Year 5', description: 'One line on the building and who it served' },
            { label: 'A second site', value: 3, yearOrStep: 'Year 20', description: 'One line on why the institution grew' },
            { label: 'A charter of its own', value: 4, yearOrStep: 'Year 40', description: 'One line on what the charter changed' },
            { label: 'A new campus', value: 5, yearOrStep: 'Year 60', description: 'One line on the move and what it made possible' },
            { label: 'The anniversary', value: 6, yearOrStep: 'Today', description: 'One line on where the institution stands now' },
          ],
        },
      }),
    },
    {
      key: 'p07', label: 'Era I: The founding years', role: 'chapter_opener', bg: INS.paper, chapterId: 'ch_era1', master: mOpener,
      els: vOpenerFrames({ era: 'I', years: 'Year –\nYear', title: 'The founding years', intro: 'How the institution began, who started it and what they set out to do. Replace with your own introduction.' }),
    },
    {
      key: 'p08', label: 'The founding years', role: 'editorial_text', bg: INS.paper, chapterId: 'ch_era1', master: mEssay,
      els: vEssayFrames({
        rh: 'Era I · The founding years',
        era: 'I',
        heading: 'A beginning in one building',
        stand: 'The first years, the first people and the first building.',
        body: essayBody,
        photo: 'courtyard', fx: 50, fy: 62, gray: true, alt: 'An early courtyard and pool',
        caption: 'The first courtyard, in an early photograph. Replace with your own, with its date and archive reference.',
      }),
    },
    {
      key: 'p09', label: 'Milestones: the founding years', role: 'timeline', bg: INS.paper, chapterId: 'ch_era1', master: mMilestones,
      els: vMilestoneFrames({ rh: 'Era I · The founding years', era: 'I', heading: 'Milestones of the founding years', items: milestoneItems }),
    },
    {
      key: 'p10', label: 'Era II: Growth', role: 'chapter_opener', bg: INS.paper, chapterId: 'ch_era2', master: mOpener,
      els: vOpenerFrames({ era: 'II', years: 'Year –\nYear', title: 'Growth', intro: 'The decades in which the institution grew: new sites, new people and new purposes. Replace with your own introduction.' }),
    },
    {
      key: 'p11', label: 'Those who led it', role: 'image_gallery', bg: INS.paper, chapterId: 'ch_era2',
      els: [
        vRH('Era II · Growth'),
        T('heading', 'Heading', 'heading', [20, 26, 192, 14], 'Those who led it', vType.heading),
        T('stand', 'Standfirst', 'subheading', [20, 44, 192, 10], 'The heads of the institution since its founding.', { font: INS.work, size: 10, color: INS.muted, lh: 1.4 }),
        ...leader(1, 20, 60), ...leader(2, 85.5, 60), ...leader(3, 151, 60),
        ...leader(4, 20, 158), ...leader(5, 85.5, 158), ...leader(6, 151, 158),
        ...vFoot('II'),
      ],
    },
    {
      key: 'p12', label: 'The great hall', role: 'full_bleed_image', bg: INS.paper, chapterId: 'ch_era2',
      els: [IMG('photo', 'Full-bleed photograph', [-3, -3, IV.W + 6, IV.H + 6], 'interior', { alt: 'A hall with tall arched windows', fx: 50, fy: 55 })],
    },
    {
      key: 'p13', label: 'Era III: Today and tomorrow', role: 'chapter_opener', bg: INS.paper, chapterId: 'ch_era3', master: mOpener,
      els: vOpenerFrames({ era: 'III', years: 'Year –\nToday', title: 'Today and tomorrow', intro: 'The institution as it stands at its anniversary, and what it means to do next. Replace with your own introduction.' }),
    },
    {
      key: 'p14', label: 'The institution in numbers', role: 'infographic', bg: INS.paper, chapterId: 'ch_era3', master: mData,
      els: vDataFrames({
        rh: 'Era III · Today and tomorrow',
        era: 'III',
        heading: 'People served, decade by decade',
        stand: 'How many people the institution served each year, at the end of each decade. Sample figures.',
        note,
        chart: {
          ...chartBase, id: 'premium_anniversary_served', variant: 'vertical_bars', title: 'People served each year', subtitle: 'Thousands, sample figures', category: 'Institution',
          items: [
            { label: 'Decade one', value: 10, unit: 'k', color: INS.claret },
            { label: 'Decade two', value: 20, unit: 'k', color: INS.claret },
            { label: 'Decade three', value: 35, unit: 'k', color: INS.claret },
            { label: 'Decade four', value: 50, unit: 'k', color: INS.claret },
            { label: 'Decade five', value: 70, unit: 'k', color: INS.claret },
            { label: 'Today', value: 90, unit: 'k', color: INS.claret },
          ],
        },
      }),
    },
    {
      key: 'p15', label: 'Quote', role: 'quote_page', bg: INS.claret, chapterId: 'ch_era3',
      els: [
        T('quote', 'Quote', 'quote', [30, 60, 172, 130], '“We were founded to serve the people who needed us most. That has not changed, and it must not.”',
          { font: INS.serif, size: 28, italic: true, color: WHITE, lh: 1.25, valign: 'bottom' }),
        RULE('rule', 'Quote rule', [30, 198, 24], INS.paleClaret, 0.4),
        T('attrib', 'Attribution', 'caption', [30, 204, 172, 12], 'Name, Title, Institution name', { font: INS.work, size: 9, color: INS.paleClaret, lh: 1.4 }),
        FOLIO([101, 273, 30, 5], { ...vType.folio, color: INS.paleClaret }),
      ],
    },
    {
      key: 'p16', label: 'The next chapter', role: 'closing_page', bg: INS.paper, chapterId: 'ch_era3', master: mEssay,
      els: vEssayFrames({
        rh: 'Era III · Today and tomorrow',
        era: 'III',
        heading: 'The next chapter',
        stand: 'What the institution means to do in the years after its anniversary.',
        body:
          'Replace this with a closing essay. Say what the institution has learned from its history and what it will carry forward: the people it serves, the places it works from and the promises it means to keep.\n\n' +
          'Say how the institution has changed in the last decade: the people it serves now, the work it does that its founders could not have imagined, and what it has stopped doing.\n\n' +
          'Name the plans already under way and the questions still open. A closing chapter is more convincing when it is specific about the next few years than when it is grand about the next century.\n\n' +
          'End with thanks to everyone who has worked, studied or been cared for here, and to those who will.',
        photo: 'doorway', fx: 50, fy: 58, gray: false, alt: 'A doorway onto a garden path',
        caption: 'A doorway onto the garden. Replace with a photograph of the institution today.',
      }),
    },
    {
      key: 'p17', label: 'Back cover', role: 'back_cover', bg: INS.claret, chapterId: 'ch_era3',
      els: [
        DOT('seal', 'Back cover seal', [104, 40, 24, 24], INS.paper),
        T('seal_text', 'Seal text', 'caption', [104, 40, 24, 24], 'Est.\nYear', { font: INS.serif, size: 8, color: INS.claret, lh: 1.15, align: 'center', valign: 'middle' }),
        T('title', 'Institution name', 'heading', [20, 72, 192, 10], 'Institution name', { font: INS.serif, size: 18, color: WHITE, lh: 1.1, align: 'center' }),
        T('blurb', 'Back cover text', 'body', [46, 92, 140, 30], 'The story of an institution and the people who made it, from its founding to its anniversary.',
          { font: INS.serif, size: 13, italic: true, color: WHITE, lh: 1.4, align: 'center' }),
        T('address', 'Address', 'body', [20, 210, 192, 18], 'Institution name · Address line, City\nWebsite address', { font: INS.work, size: 8.5, color: INS.paleClaret, lh: 1.6, align: 'center' }),
        RECT('barcode', 'Barcode area', [96, 236, 40, 22], WHITE),
        T('barcode_note', 'Barcode note', 'caption', [96, 260, 40, 5], 'ISBN barcode', { ...vType.caption, color: INS.paleClaret, align: 'center' }),
      ],
    },
  ]);
  return { pages, masters };
}

const ANNIVERSARY: PremiumSpec = {
  id: IV_ID,
  name: 'Anniversary Volume',
  category: 'Corporate & Institutional',
  description:
    'An institution\'s anniversary book, for a university, hospital or public body: a message from its head, the years at a glance, eras opened by a claret seal, essays, milestones, the people who led it and the institution in numbers.',
  tagline: 'An institution\'s history in eras, each opened and stamped by a claret seal.',
  signature: 'A claret seal opens each era with its years set inside it, and stamps every page of that era beside the page number.',
  tags: ['anniversary', 'institution', 'history', 'milestones', 'premium'],
  documentKind: 'book',
  coverImage: PREMIUM_PHOTOS.stair.url,
  dimensions: dims(IV.W, IV.H, { top: 22, bottom: 30, inner: 20, outer: 20 }, 6, 5, 5.2, 'Anniversary Volume 232 × 290'),
  designSystem: designSystem({
    name: 'Anniversary Volume',
    paper: INS.paper,
    surface: INS.surface,
    ink: INS.ink,
    mutedInk: INS.muted,
    accent: INS.claret,
    secondary: INS.blue,
    extra: [INS.paleClaret, INS.paleBlue, WHITE],
    display: INS.serif,
    heading: INS.serif,
    body: INS.work,
    caption: INS.work,
    quote: INS.serif,
    numerical: INS.serif,
    scale: { displayPt: 34, headingPt: 26, subheadingPt: 13, bodyPt: 9, captionPt: 7.5, quotePt: 28, folioPt: 9 },
    minBodyPt: 8.5,
    baselineMm: 5.2,
    margins: { top: 22, bottom: 30, inner: 20, outer: 20 },
    columns: 6,
    gutterMm: 5,
  }),
  chapters: [
    { id: 'ch_front', number: 1, title: 'Front matter', subtitle: 'Cover, contents, message and the years at a glance', orderIndex: 0 },
    { id: 'ch_era1', number: 2, title: 'Era I: The founding years', orderIndex: 1 },
    { id: 'ch_era2', number: 3, title: 'Era II: Growth', orderIndex: 2 },
    { id: 'ch_era3', number: 4, title: 'Era III: Today and tomorrow', orderIndex: 3 },
  ],
  print: { bindingType: 'smyth_hardcover', paperStockName: '135 gsm uncoated white', coverBoardCaliperMm: 2.5, exportSpreads: true },
  showcase: [[0], [5, 6], [9, 10]],
  build: buildAnniversary,
};

/* ---------- the group ---------- */

export const PLACE_SPECS: PremiumSpec[] = [INTERIOR, RESIDENCES, DISTRICT, GROUNDWORKS, ANNIVERSARY];
