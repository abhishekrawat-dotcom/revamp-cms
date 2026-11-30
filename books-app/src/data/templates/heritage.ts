import type { BookElement, BookPage, BookTemplateCategory, MasterPage } from '../../types/bookstudio';
import {
  DRAWING_FRAME_NAME,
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
  makeMaster,
  makePages,
  dims,
  designSystem,
} from './kit';
import type { Box, TextOpts, PremiumSpec, PremiumPhotoKey } from './kit';

/* Premium templates: Art, Culture & Heritage (Books Phase 5, 30 Nov 2026). Five books, each its own layout system — its
   own page size, margins, grid and baseline, a Google Fonts pairing and a palette that suit its subject — and each with
   one move that makes it itself, everything else kept quiet:
     1  Artist Monograph        245 × 290  Syne + Crimson Pro          every work hangs from one line across the spread
     2  Living Heritage         205 × 255  Vollkorn + Noto Sans Deva.  a dyer's colour card opens every chapter
     3  Destination Journeys    280 × 210  Barlow Condensed + Merriw.  one marigold route line, stops as stations
     4  Exhibition Catalogue    225 × 285  Cardo + DM Mono             every object stands on a petrol-blue plinth
     5  Documentary History     190 × 260  Old Standard TT + Source S. an archivist's colour and scale strip under
                                                                       every document
   Artworks, objects, documents, maps and people are empty frames on a quiet tint ("Artwork — drop a photo here"): the
   sample photos are only ever places, rooms and installation views, never a work, an object or a person the book is
   about. Every word is template text; every chart carries round sample figures (the kit's CHART says so). */

const CATEGORY: BookTemplateCategory = 'Art, Culture & Heritage';
const WHITE = '#FFFFFF';

/* =====================================================================================================================
   1  ARTIST MONOGRAPH — 245 × 290 mm. Syne and Crimson Pro on gallery white and wall grey, with one violet accent.
      The one move: a picture rail. A hairline runs across every page 64 mm from the top, bleed to bleed, so it runs
      on across the spread; every work hangs from it whatever its proportions, its plate number in violet sits on it,
      and text hangs from it too. Headings stand above the line, everything else hangs below.
   ===================================================================================================================== */

const AM_ID = 'tpl_premium_artist_monograph';
const AM = { W: 245, H: 290 };
const M = {
  paper: '#F2F1EE',
  wall: '#E2E1DC',
  tint: '#D2D0CA',
  ink: '#171717',
  muted: '#64625D',
  violet: '#4F2FA3',
  light: '#C9C7C1',
  syne: 'Syne',
  crimson: 'Crimson Pro',
};
/* the rail: the line every work and every text block hangs from */
const RAIL = 64;
const MPX = 59.375; // a 126.25 mm plate hung on the page's centre line
const MPW = 126.25;

const mType = {
  rh: { font: M.syne, size: 7, color: M.muted, ls: 0.16, upper: true, valign: 'middle', lh: 1.2 } as TextOpts,
  folio: { font: M.syne, size: 7.5, weight: 500, color: M.ink, ls: 0.04, align: 'center', valign: 'middle', lh: 1.2 } as TextOpts,
  plateNo: { font: M.syne, size: 8, weight: 600, color: M.violet, ls: 0.06, valign: 'bottom', lh: 1.2 } as TextOpts,
  kicker: { font: M.syne, size: 7.5, weight: 500, color: M.violet, ls: 0.14, upper: true, lh: 1.3 } as TextOpts,
  heading: { font: M.syne, size: 21, weight: 600, color: M.ink, lh: 1.1, valign: 'bottom' } as TextOpts,
  body: { font: M.crimson, size: 10.5, color: M.ink, lh: 1.5 } as TextOpts,
  workTitle: { font: M.crimson, size: 11.5, italic: true, color: M.ink, lh: 1.3 } as TextOpts,
  workData: { font: M.crimson, size: 9, color: M.muted, lh: 1.45 } as TextOpts,
  label: { font: M.syne, size: 7, weight: 500, color: M.muted, ls: 0.12, upper: true, lh: 1.55 } as TextOpts,
};

const mRail = () => RULE('rail', 'Hanging line', [-3, RAIL - 0.5, AM.W + 6], M.ink, 0.2, 0.55);
const mRH = (text: string) => RH('rh', [20, 12, 150, 5], text, mType.rh);
const mFolio = () => FOLIO([107.5, 274, 30, 5], mType.folio);
const mPlateNo = (key: string, x: number, text: string, w = 47.5, y = RAIL) => RH(key, [x, y - 7.5, w, 6], text, mType.plateNo, 'Plate number');
const mPlate = (key: string, box: Box, alt: string) => EMPTY(key, 'Artwork — drop a photo here', box, M.tint, alt);
function mWork(key: string, x: number, y: number, w: number, title: string, data: string, onWall = false): BookElement[] {
  return [
    T(`${key}_title`, 'Work title and year', 'caption', [x, y, w, 8], title, mType.workTitle),
    T(`${key}_data`, 'Work details', 'caption', [x, y + 9, w, 20], data, onWall ? { ...mType.workData, color: M.ink } : mType.workData),
  ];
}
const WORK_DATA = 'Medium on support\nHeight × width in cm\nCollection name';

function mTextFrames(c: { rh: string; heading: string; byline: string; body: string }): BookElement[] {
  return [
    mRH(c.rh),
    T('heading', 'Heading', 'heading', [20, 28, 205, 30], c.heading, mType.heading),
    mRail(),
    T('byline', 'Byline', 'subheading', [20, 70, 47.5, 40], c.byline, mType.label),
    T('body', 'Body text (two columns)', 'body', [72.5, 70, 152.5, 190], c.body, { ...mType.body, cols: 2, gap: 5 }),
    mFolio(),
  ];
}

function mPlateFrames(c: { rh: string; no: string; title: string; alt: string }): BookElement[] {
  return [
    mRH(c.rh),
    mRail(),
    mPlateNo('no', MPX, c.no, 60),
    ...mPlate('plate', [MPX, RAIL, MPW, 158], c.alt),
    ...mWork('work', MPX, 228, MPW, c.title, WORK_DATA),
    mFolio(),
  ];
}

function mOpenerFrames(c: { numeral: string; title: string; intro: string; list: string; detail: string }): BookElement[] {
  return [
    T('numeral', 'Section numeral', 'display', [20, 17, 100, 42], c.numeral, { font: M.syne, size: 54, weight: 700, color: M.violet, lh: 1.0, valign: 'bottom' }),
    T('title', 'Section title', 'heading', [125, 26, 100, 32], c.title, { ...mType.heading, size: 28 }),
    mRail(),
    T('intro', 'Section introduction', 'body', [20, 72, 100, 66], c.intro, { font: M.crimson, size: 14, color: M.ink, lh: 1.42 }),
    T('list', 'Plates in this section', 'caption', [20, 144, 100, 12], c.list, { ...mType.label, color: M.ink }),
    ...mPlate('detail', [125, RAIL, 100, 134], 'A detail of one of the works in this section'),
    T('detail_cap', 'Detail caption', 'caption', [125, 202, 100, 12], c.detail, { ...mType.workData, color: M.ink }),
    mFolio(),
  ];
}

function mGridFrames(c: { rh: string; nos: string[] }): BookElement[] {
  const xs = [20, 90, 160];
  const out: BookElement[] = [mRH(c.rh), mRail()];
  c.nos.forEach((no, i) => {
    const x = xs[i % 3];
    const y = i < 3 ? RAIL : 172;
    out.push(
      mPlateNo(`no${i + 1}`, x, no, 30, y),
      ...mPlate(`w${i + 1}`, [x, y, 65, 70], `Work on paper, plate ${no}`),
      T(`w${i + 1}_title`, 'Work title and year', 'caption', [x, y + 74, 65, 7], 'Title of the work, Year', { ...mType.workTitle, size: 10 }),
      T(`w${i + 1}_data`, 'Work details', 'caption', [x, y + 82, 65, 10], 'Medium on paper, 30 × 40 cm', { ...mType.workData, size: 8.5 }),
    );
  });
  out.push(mFolio());
  return out;
}

function buildArtist(): { pages: BookPage[]; masters: MasterPage[] } {
  const essay =
    'Replace this with the essay on the artist\'s work. Begin with one work and describe it closely: its size, its surface, what it shows and what it leaves out. A reader who has not seen the work should be able to picture it before they turn to its plate, and should know why you chose to begin there.\n\n' +
    'Then widen the view. Say where the work came from: the places, materials and questions the artist has returned to, and how the work has changed over the years this book covers. Quote the artist where you can, and name the works you discuss with their plate numbers, so the reader can turn to them as they read.\n\n' +
    'Give the reader the facts they need without turning the essay into a list. Where the artist trained, who they worked beside, which exhibitions changed how the work was seen: each belongs here only if it helps the reader look. The full list of exhibitions is at the back of the book.\n\n' +
    'Look closely at how the work is made. Describe the order of the marks, the layers of paint or paper, the tools and the time it takes. Studio visits and conversations with the artist are the best source here; say when they took place.\n\n' +
    'A good essay on an artist argues something. Say what you think the work does that other work does not, and give the reader the evidence to agree or disagree. Admit what is still uncertain: a date, a title, the order in which two works were made.\n\n' +
    'Keep the language plain and the sentences short enough to read aloud; the plates carry the rest.';
  const listOfWorks =
    '01  Title of the work, Year\nOil on canvas, 120 × 90 cm\nCollection name\n\n02  Title of the work, Year\nOil on linen, 150 × 200 cm\nCollection name\n\n' +
    '03  Title of the work, Year\nAcrylic on canvas, 100 × 75 cm\nCollection of the artist\n\n04  Title of the work, Year\nOil on board, 40 × 60 cm\nPrivate collection\n\n' +
    '05  Title of the work, Year\nOil on canvas, 90 × 90 cm\nCollection name\n\n06–11  Works on paper, Year\nWatercolour and ink on paper, 30 × 40 cm each\nCollection of the artist\n\n' +
    'Dimensions are given height before width. Photographs of the works by Photographer name; installation views by Photographer name.';
  const masters = [
    makeMaster(AM_ID, 'm_text', 'A — Text page', 'two_column',
      'A heading standing on the line, a byline beside two columns of text that hang from it.', M.paper,
      mTextFrames({ rh: 'Artist name', heading: 'Heading', byline: 'Essay by\nWriter name', body: 'Two columns of text that hang from the line. Replace with your own words.' })),
    makeMaster(AM_ID, 'm_plate', 'B — Plate', 'image_led',
      'One work hung from the line on the page\'s centre, its plate number on the line, its title and details below.', M.paper,
      mPlateFrames({ rh: 'Artist name', no: 'Plate 00', title: 'Title of the work, Year', alt: 'A plate of one work' })),
    makeMaster(AM_ID, 'm_opener', 'C — Section opener', 'chapter_opener',
      'A wall-grey page: the section\'s numeral in violet and its title on the line, a detail and an introduction below.', M.wall,
      mOpenerFrames({ numeral: 'I', title: 'Section title', intro: 'Two or three sentences that introduce the works in this section.', list: 'Plates 00–00', detail: 'Detail of plate 00' })),
    makeMaster(AM_ID, 'm_grid', 'D — Six works', 'image_gallery',
      'Six smaller works in two rows, the first hung from the line, each with its number, title and details.', M.paper,
      mGridFrames({ rh: 'Artist name', nos: ['00', '00', '00', '00', '00', '00'] })),
  ];
  const [mText, mPlateM, mOpener, mGrid] = masters;

  const venues = ['Gallery name', 'Gallery name', 'Museum name', 'Gallery name', 'Art centre name', 'Gallery name', 'Museum name'];
  const exhibitionList = (kind: string) => venues.map((v) => `Year\n${kind}, ${v}, City`).join('\n\n');

  const pages = makePages(AM_ID, [
    {
      key: 'p01', label: 'Front cover', role: 'front_cover', bg: M.wall, chapterId: 'ch_front',
      els: [
        T('title', 'Book title', 'display', [20, 18, 205, 40], 'Artist name', { font: M.syne, size: 40, weight: 600, color: M.ink, lh: 1.0, valign: 'bottom' }),
        mRail(),
        IMG('photo', 'Cover photograph', [61, RAIL, 123, 165], 'sculpture', { alt: 'An installation view: a sculpture on a plinth in a quiet gallery', fx: 62, fy: 52 }),
        T('sub', 'Subtitle', 'subheading', [61, 235, 123, 14], 'Works, Year to Year', { font: M.crimson, size: 14, italic: true, color: M.ink, lh: 1.3 }),
        T('publisher', 'Publisher', 'caption', [20, 266, 205, 6], 'Publisher name', { ...mType.label, color: M.ink }),
      ],
    },
    {
      key: 'p02', label: 'Copyright', role: 'copyright', bg: M.paper, chapterId: 'ch_front',
      els: [
        mRail(),
        T('colophon', 'Copyright and colophon', 'caption', [20, 176, 126.25, 86],
          'Artist name: Works, Year to Year\nPublished by Publisher name, City\n\nWorks © the artist. Texts © the authors. Photographs of the works by Photographer name; installation views by Photographer name. All rights reserved. No part of this book may be reproduced without written permission from the publisher.\n\nSet in Syne and Crimson Pro.\nISBN to be added',
          { ...mType.workData, size: 8.5, lh: 1.55, valign: 'bottom' }),
      ],
    },
    {
      key: 'p03', label: 'Title page', role: 'title_page', bg: M.paper, chapterId: 'ch_front',
      els: [
        T('title', 'Book title', 'display', [20, 24, 205, 34], 'Artist name', { font: M.syne, size: 30, weight: 600, color: M.ink, lh: 1.05, valign: 'bottom' }),
        mRail(),
        T('sub', 'Subtitle', 'subheading', [20, 70, 152.5, 20], 'Paintings, works on paper and installations, Year to Year', { font: M.crimson, size: 15, italic: true, color: M.ink, lh: 1.3 }),
        T('editors', 'Editors and authors', 'caption', [20, 96, 152.5, 14], 'With an essay by Writer name\nEdited by Editor name', { ...mType.body, color: M.muted }),
        T('publisher', 'Publisher', 'caption', [20, 256, 205, 11], 'Publisher name\nCity', mType.label),
      ],
    },
    {
      key: 'p04', label: 'Contents', role: 'table_of_contents', bg: M.paper, chapterId: 'ch_front',
      els: [
        T('heading', 'Heading', 'heading', [20, 28, 205, 30], 'Contents', mType.heading),
        mRail(),
        T('entries', 'Contents entries', 'body', [72.5, 70, 126.25, 96],
          'Artist\'s statement\nOn the work\nI   Paintings\nII  Works on paper\nExhibitions\nList of works',
          { font: M.crimson, size: 15, color: M.ink, lh: 1.75 }),
        T('numbers', 'Contents page numbers', 'caption', [198.75, 70, 26.25, 96], '5\n6\n8\n14\n16\n17',
          { font: M.crimson, size: 15, color: M.muted, lh: 1.75, align: 'right' }),
        mFolio(),
      ],
    },
    {
      key: 'p05', label: 'Artist\'s statement', role: 'introduction', bg: M.paper, chapterId: 'ch_texts',
      els: [
        mRH('Artist name'),
        T('heading', 'Heading', 'heading', [20, 28, 205, 30], 'Artist\'s statement', mType.heading),
        mRail(),
        T('statement', 'Statement', 'body', [20, 72, 178.75, 156],
          'Replace this with the artist\'s statement, in the artist\'s own words. Say what you make, how you make it and why you keep making it: the questions that bring you back to the studio, the materials you trust and the ones you are still learning.\n\n' +
          'Say what you hope a visitor notices when they stand in front of the work, and what you would rather they find for themselves.\n\n' +
          'Keep it short and plain, as if you were speaking to one visitor standing in front of one work. A hundred and fifty words is plenty; the plates say the rest.',
          { font: M.crimson, size: 18, weight: 300, color: M.ink, lh: 1.4 }),
        T('sign', 'Signature', 'caption', [20, 234, 152.5, 12], 'Artist name\nCity, Year', mType.label),
        mFolio(),
      ],
    },
    {
      key: 'p06', label: 'Essay', role: 'two_column', bg: M.paper, chapterId: 'ch_texts', master: mText,
      els: mTextFrames({ rh: 'On the work', heading: 'On the work', byline: 'Essay by\nWriter name', body: essay }),
    },
    {
      key: 'p07', label: 'Essay with photograph', role: 'editorial_text', bg: M.paper, chapterId: 'ch_texts',
      els: [
        mRH('On the work'),
        mRail(),
        T('body', 'Body text', 'body', [20, 70, 100, 190],
          'The essay can carry over to this page in one column, beside a view of the studio or of an exhibition. Replace this with the rest of your text.\n\n' +
          'Use the photograph to show where the work is made or how it was first seen: the light in the studio, the scale of a room, the way the works were hung. Say in its caption when it was taken and by whom.\n\n' +
          'Close on a single work, or on what the artist is making now. Readers who have followed the argument this far will want to see where it leads, and the plates begin on the next spread.\n\n' +
          'Thank the people who made the essay possible: the artist, the lenders and the institutions that opened their stores and archives. Name the photographers whose work fills the plates.',
          mType.body),
        IMG('photo', 'Studio or installation photograph', [125, RAIL, 100, 134], 'interior', { alt: 'A daylit room with tall arched windows', fx: 50, fy: 62 }),
        T('caption', 'Photograph caption', 'caption', [125, 202, 100, 14], 'The studio. Replace with a photograph of the studio or an installation view, and its date.', mType.workData),
        mFolio(),
      ],
    },
    {
      key: 'p08', label: 'I Paintings', role: 'chapter_opener', bg: M.wall, chapterId: 'ch_paint', master: mOpener,
      els: mOpenerFrames({
        numeral: 'I',
        title: 'Paintings',
        intro: 'Paintings made between Year and Year, shown in the order they were made. Replace with two or three sentences on what joins them.',
        list: 'Plates 01–05',
        detail: 'Detail of plate 01',
      }),
    },
    {
      key: 'p09', label: 'Plate 01', role: 'image_led', bg: M.paper, chapterId: 'ch_paint', master: mPlateM,
      els: mPlateFrames({ rh: 'Paintings', no: 'Plate 01', title: 'Title of the work, Year', alt: 'Plate 01: a painting' }),
    },
    {
      key: 'p10', label: 'Plate 02', role: 'image_led', bg: M.paper, chapterId: 'ch_paint',
      els: [
        mRH('Paintings'),
        mRail(),
        mPlateNo('no', 20, 'Plate 02', 60),
        ...mPlate('plate', [20, RAIL, 205, 148], 'Plate 02: a wide painting'),
        ...mWork('work', 20, 218, 126.25, 'Title of the work, Year', WORK_DATA),
        mFolio(),
      ],
    },
    {
      key: 'p11', label: 'Plates 03–04', role: 'image_gallery', bg: M.paper, chapterId: 'ch_paint',
      els: [
        mRH('Paintings'),
        mRail(),
        mPlateNo('no3', 20, 'Plate 03'),
        ...mPlate('plate3', [20, RAIL, 100, 132], 'Plate 03: a tall painting'),
        mPlateNo('no4', 125, 'Plate 04'),
        ...mPlate('plate4', [125, RAIL, 100, 76], 'Plate 04: a small painting'),
        ...mWork('work3', 20, 202, 100, 'Title of the work, Year', WORK_DATA),
        ...mWork('work4', 125, 146, 100, 'Title of the work, Year', WORK_DATA),
        mFolio(),
      ],
    },
    {
      key: 'p12', label: 'Installation view', role: 'full_bleed_image', bg: M.paper, chapterId: 'ch_paint',
      els: [IMG('photo', 'Full-bleed photograph', [-3, -3, AM.W + 6, AM.H + 6], 'stair', { alt: 'A spiral stair rising to an oculus', fx: 52, fy: 40 })],
    },
    {
      key: 'p13', label: 'In the artist\'s words', role: 'quote_page', bg: M.paper, chapterId: 'ch_paint',
      els: [
        T('kicker', 'Quote label', 'subheading', [20, 51, 152.5, 6], 'In the studio', mType.kicker),
        mRail(),
        T('quote', 'Quote', 'quote', [20, 72, 178.75, 66], '“A line the artist said about the work, set large enough to stop a reader turning the page.”',
          { font: M.crimson, size: 30, italic: true, color: M.ink, lh: 1.2 }),
        T('attrib', 'Attribution', 'caption', [20, 144, 152.5, 6], 'Artist name, in conversation, Year', mType.label),
        mFolio(),
      ],
    },
    {
      key: 'p14', label: 'II Works on paper', role: 'chapter_opener', bg: M.wall, chapterId: 'ch_paper', master: mOpener,
      els: mOpenerFrames({
        numeral: 'II',
        title: 'Works on paper',
        intro: 'Drawings and watercolours made alongside the paintings, many of them studies. Replace with two or three sentences of your own.',
        list: 'Plates 06–11',
        detail: 'Detail of plate 06',
      }),
    },
    {
      key: 'p15', label: 'Plates 06–11', role: 'image_gallery', bg: M.paper, chapterId: 'ch_paper', master: mGrid,
      els: mGridFrames({ rh: 'Works on paper', nos: ['06', '07', '08', '09', '10', '11'] }),
    },
    {
      key: 'p16', label: 'Exhibitions', role: 'three_column', bg: M.paper, chapterId: 'ch_lists',
      els: [
        mRH('Exhibitions'),
        T('heading', 'Heading', 'heading', [20, 28, 205, 30], 'Exhibitions', mType.heading),
        mRail(),
        T('h1', 'Column 1 heading', 'subheading', [20, 70, 65, 6], 'Solo exhibitions', mType.kicker),
        T('l1', 'Solo exhibitions', 'body', [20, 80, 65, 176], exhibitionList('Exhibition title'), { ...mType.body, size: 9.5, lh: 1.45 }),
        T('h2', 'Column 2 heading', 'subheading', [90, 70, 65, 6], 'Group exhibitions', mType.kicker),
        T('l2', 'Group exhibitions', 'body', [90, 80, 65, 176], exhibitionList('Exhibition title'), { ...mType.body, size: 9.5, lh: 1.45 }),
        T('h3', 'Column 3 heading', 'subheading', [160, 70, 65, 6], 'Collections', mType.kicker),
        T('l3', 'Collections', 'body', [160, 80, 65, 176],
          'Museum name, City\n\nCollection name, City\n\nFoundation name, City\n\nMuseum name, City\n\nPrivate collections in City and City\n\nAwards and residencies\nYear  Name of the award\nYear  Name of the residency\nYear  Name of the fellowship\n\nPublications\nYear  Title of the catalogue, Publisher name',
          { ...mType.body, size: 9.5, lh: 1.45 }),
        mFolio(),
      ],
    },
    {
      key: 'p17', label: 'List of works', role: 'closing_page', bg: M.paper, chapterId: 'ch_lists', master: mText,
      els: mTextFrames({ rh: 'List of works', heading: 'List of works', byline: 'Every work shown, in plate order', body: listOfWorks }),
    },
    {
      key: 'p18', label: 'Back cover', role: 'back_cover', bg: M.wall, chapterId: 'ch_lists',
      els: [
        T('title', 'Book title', 'heading', [20, 36, 205, 22], 'Artist name', { ...mType.heading, size: 16 }),
        mRail(),
        T('blurb', 'Back cover text', 'body', [20, 72, 126.25, 44],
          'The first book on Artist name\'s work: paintings and works on paper from Year to Year, with the artist\'s own statement and an essay by Writer name.',
          { font: M.crimson, size: 12.5, color: M.ink, lh: 1.45 }),
        T('publisher', 'Publisher', 'caption', [20, 248, 120, 12], 'Publisher name\nWebsite address', { ...mType.label, color: M.ink }),
        RECT('barcode', 'Barcode area', [165, 232, 60, 30], WHITE),
        T('barcode_note', 'Barcode note', 'caption', [165, 244, 60, 6], 'ISBN barcode', { ...mType.workData, align: 'center' }),
      ],
    },
  ]);
  return { pages, masters };
}

const ARTIST: PremiumSpec = {
  id: AM_ID,
  name: 'Artist Monograph',
  category: CATEGORY,
  description:
    'A book of an artist\'s work: plates of any proportion hung from one line across every spread, each with its plate number, title and details; the artist\'s statement, an essay, works on paper, exhibitions and a list of works.',
  tagline: 'Plates, a statement and an essay, every work hung from one line like a gallery wall.',
  signature: 'A picture rail runs across every spread 64 mm from the top: every work hangs from it, its plate number in violet on the line.',
  tags: ['art', 'artist', 'monograph', 'plates', 'exhibitions', 'premium'],
  documentKind: 'book',
  coverImage: PREMIUM_PHOTOS.sculpture.url,
  dimensions: dims(AM.W, AM.H, { top: 20, bottom: 26, inner: 20, outer: 20 }, 8, 5, 4.6, 'Artist Monograph 245 × 290'),
  designSystem: designSystem({
    name: 'Artist Monograph',
    paper: M.paper,
    surface: M.wall,
    ink: M.ink,
    mutedInk: M.muted,
    accent: M.violet,
    secondary: M.light,
    extra: [M.tint, WHITE],
    display: M.syne,
    heading: M.syne,
    body: M.crimson,
    caption: M.crimson,
    quote: M.crimson,
    numerical: M.syne,
    scale: { displayPt: 40, headingPt: 21, subheadingPt: 7.5, bodyPt: 10.5, captionPt: 9, quotePt: 26, folioPt: 7.5 },
    minBodyPt: 9.5,
    baselineMm: 4.6,
    margins: { top: 20, bottom: 26, inner: 20, outer: 20 },
    columns: 8,
    gutterMm: 5,
  }),
  chapters: [
    { id: 'ch_front', number: 1, title: 'Front matter', subtitle: 'Cover, title and contents', orderIndex: 0 },
    { id: 'ch_texts', number: 2, title: 'Statement and essay', orderIndex: 1 },
    { id: 'ch_paint', number: 3, title: 'I Paintings', orderIndex: 2 },
    { id: 'ch_paper', number: 4, title: 'II Works on paper', orderIndex: 3 },
    { id: 'ch_lists', number: 5, title: 'Exhibitions and list of works', orderIndex: 4 },
  ],
  print: { bindingType: 'smyth_hardcover', paperStockName: '170 gsm matt art', coverBoardCaliperMm: 2.5, exportSpreads: true },
  showcase: [[0], [7, 8], [9, 10]],
  build: buildArtist,
};

/* =====================================================================================================================
   2  LIVING HERITAGE — 205 × 255 mm. Vollkorn with Noto Sans Devanagari (its labels and glossary take words in
      Devanagari as well as Latin) on lime-washed paper, in indigo. The one move: a dyer's colour card. The cover is
      one — six natural-dye chips with their names — and every chapter opens on it with its own dye's chip raised
      above the rest; that dye then marks the chapter's running heads. Inside, quiet pages with a glossary margin.
   ===================================================================================================================== */

const LH_ID = 'tpl_premium_living_heritage';
const LHD = { W: 205, H: 255 };
const V = {
  paper: '#F3F3EF',
  surface: '#E6E5DF',
  tint: '#DAD8D0',
  ink: '#1F1E1C',
  muted: '#5F5C55',
  indigo: '#2A3B66',
  paleIndigo: '#D6DCEA',
  madder: '#A1352B',
  turmeric: '#D9A21E',
  lac: '#6E2742',
  myrobalan: '#7D7A3C',
  iron: '#2F2B27',
  vollkorn: 'Vollkorn',
  noto: 'Noto Sans Devanagari',
};
const VX = (i: number) => 18 + 29 * i;
const DYES: Array<{ name: string; color: string }> = [
  { name: 'Indigo', color: V.indigo },
  { name: 'Madder', color: V.madder },
  { name: 'Turmeric', color: V.turmeric },
  { name: 'Lac', color: V.lac },
  { name: 'Myrobalan', color: V.myrobalan },
  { name: 'Iron black', color: V.iron },
];

const vType = {
  rh: { font: V.noto, size: 7, color: V.muted, ls: 0.14, upper: true, valign: 'middle', lh: 1.2 } as TextOpts,
  folio: { font: V.noto, size: 7.5, weight: 500, color: V.ink, align: 'center', valign: 'middle', lh: 1.2 } as TextOpts,
  kicker: { font: V.noto, size: 7.5, weight: 500, color: V.indigo, ls: 0.12, upper: true, lh: 1.4 } as TextOpts,
  heading: { font: V.vollkorn, size: 22, weight: 500, color: V.ink, lh: 1.15 } as TextOpts,
  body: { font: V.vollkorn, size: 9.5, color: V.ink, lh: 1.55 } as TextOpts,
  stand: { font: V.vollkorn, size: 12, italic: true, color: V.ink, lh: 1.4 } as TextOpts,
  caption: { font: V.noto, size: 7.5, color: V.muted, lh: 1.5 } as TextOpts,
  margin: { font: V.noto, size: 7.5, color: V.ink, lh: 1.5 } as TextOpts,
  chip: { font: V.noto, size: 7, weight: 500, color: V.ink, ls: 0.06, upper: true, lh: 1.2 } as TextOpts,
};

const vRH = (text: string, dye: string): BookElement[] => [
  RECT('chip', 'Running head colour', [18, 11, 3.5, 3.5], dye),
  RH('rh', [24.5, 9.75, 140, 6], text, vType.rh),
];
const vFolio = () => FOLIO([87.5, 239, 30, 5], vType.folio);

/** the colour card on a chapter opener: six chips on the six columns, the chapter's own dye raised above the rest */
function vCard(active: number): BookElement[] {
  const out: BookElement[] = [];
  DYES.forEach((d, i) => {
    const raise = i === active ? 30 : 0;
    out.push(
      RECT(`dye${i + 1}`, `${d.name} chip`, [VX(i), 158 - raise, 24, 52 + raise], d.color),
      T(`dye${i + 1}_name`, `${d.name} chip name`, 'caption', [VX(i), 213, 24, 5], d.name, vType.chip),
    );
  });
  return out;
}

function vOpenerFrames(c: { kicker: string; title: string; intro: string; active: number; note: string }): BookElement[] {
  return [
    T('kicker', 'Chapter number', 'subheading', [18, 26, 169, 6], c.kicker, vType.kicker),
    T('title', 'Chapter title', 'display', [18, 34, 169, 42], c.title, { font: V.vollkorn, size: 40, weight: 600, color: V.ink, lh: 1.0 }),
    T('intro', 'Chapter introduction', 'subheading', [18, 82, 140, 40], c.intro, vType.stand),
    ...vCard(c.active),
    T('card_note', 'Colour card note', 'caption', [18, 222, 169, 6], c.note, vType.caption),
    vFolio(),
  ];
}

function vTextFrames(c: { rh: string; dye: string; heading: string; stand: string; body: string; margin: string }): BookElement[] {
  return [
    ...vRH(c.rh, c.dye),
    T('heading', 'Heading', 'heading', [18, 24, 169, 16], c.heading, vType.heading),
    T('stand', 'Standfirst', 'subheading', [18, 44, 140, 18], c.stand, vType.stand),
    T('body', 'Body text', 'body', [18, 68, 111, 164], c.body, vType.body),
    RULE('mrule', 'Margin rule', [134, 68, 53], V.ink, 0.2, 0.5),
    T('margin', 'Words in this chapter', 'caption', [134, 73, 53, 120], c.margin, vType.margin),
    vFolio(),
  ];
}

function vEssayPhotoFrames(c: {
  rh: string; dye: string; photo: PremiumPhotoKey; fx: number; fy: number; alt: string;
  heading: string; stand: string; caption: string; body: string;
}): BookElement[] {
  return [
    ...vRH(c.rh, c.dye),
    IMG('photo', 'Photograph', [18, 24, 82, 104], c.photo, { alt: c.alt, fx: c.fx, fy: c.fy }),
    T('heading', 'Heading', 'heading', [105, 24, 82, 34], c.heading, vType.heading),
    T('stand', 'Standfirst', 'subheading', [105, 60, 82, 46], c.stand, { ...vType.stand, size: 11.5 }),
    T('caption', 'Photograph caption', 'caption', [105, 110, 82, 18], c.caption, { ...vType.caption, valign: 'bottom' }),
    T('body', 'Body text (two columns)', 'body', [18, 138, 169, 94], c.body, { ...vType.body, cols: 2, gap: 5 }),
    vFolio(),
  ];
}

function vPlacesFrames(c: { rh: string; dye: string; heading: string; cap1: string; cap2: string; body: string }): BookElement[] {
  return [
    ...vRH(c.rh, c.dye),
    T('heading', 'Heading', 'heading', [18, 24, 169, 16], c.heading, vType.heading),
    IMG('place1', 'Place photograph, tall', [18, 46, 82, 112], 'doorway', { alt: 'A doorway opening onto a garden path', fx: 50, fy: 52 }),
    IMG('place2', 'Place photograph, upper', [105, 46, 82, 53], 'courtyard', { alt: 'A stone courtyard around a still pool', fx: 52, fy: 62 }),
    IMG('place3', 'Place photograph, lower', [105, 105, 82, 53], 'alpine', { alt: 'A stone hut on a ridge above the clouds', fx: 30, fy: 52 }),
    T('cap1', 'Caption, tall photograph', 'caption', [18, 162, 82, 14], c.cap1, vType.caption),
    T('cap2', 'Captions, right', 'caption', [105, 162, 82, 14], c.cap2, vType.caption),
    T('body', 'Notes on the places (two columns)', 'body', [18, 182, 169, 50], c.body, { ...vType.body, cols: 2, gap: 5 }),
    vFolio(),
  ];
}

function buildHeritage(): { pages: BookPage[]; masters: MasterPage[] } {
  const glossaryMargin =
    'Word — what it means, in a line or two. Replace with the words this chapter uses.\n\nWord — the name of a tool, a material or a step in the making.\n\nWord — a word the makers use that has no plain translation.\n\n' +
    'Word — the local name of a place, with its common name.\n\nWord — a festival, a song or a dish, and when it belongs.';
  const masters = [
    makeMaster(LH_ID, 'm_text', 'A — Text page', 'editorial_text',
      'A heading and standfirst, one column of text and a margin that explains the words the chapter uses.', V.paper,
      vTextFrames({ rh: 'Living Heritage', dye: V.indigo, heading: 'Heading', stand: 'A standfirst of one or two sentences.', body: 'One column of text. Replace with your own words.', margin: glossaryMargin })),
    makeMaster(LH_ID, 'm_essay', 'B — Essay with photograph', 'two_column',
      'A tall photograph beside the heading and standfirst, then two columns of text.', V.paper,
      vEssayPhotoFrames({ rh: 'Living Heritage', dye: V.indigo, photo: 'craft', fx: 0, fy: 55, alt: 'A potter\'s table of bowls and vessels', heading: 'Heading', stand: 'A standfirst of two or three sentences.', caption: 'Caption for the photograph.', body: 'Two columns of text. Replace with your own words.' })),
    makeMaster(LH_ID, 'm_opener', 'C — Chapter opener', 'chapter_opener',
      'The chapter\'s title and introduction over a dyer\'s colour card, the chapter\'s own dye raised above the rest.', V.paper,
      vOpenerFrames({ kicker: 'Chapter', title: 'Chapter title', intro: 'Two or three sentences that open the chapter.', active: 0, note: 'This chapter\'s colour: indigo.' })),
    makeMaster(LH_ID, 'm_places', 'D — Places', 'image_gallery',
      'Three photographs of places, one tall and two wide, with captions and two columns of notes.', V.paper,
      vPlacesFrames({ rh: 'Living Heritage', dye: V.madder, heading: 'Places', cap1: 'Place name, district.', cap2: 'Above: place name. Below: place name.', body: 'Two columns of notes on the places. Replace with your own words.' })),
  ];
  const [mText, mEssay, mOpener, mPlaces] = masters;

  const step = (i: number, x: number, y: number, title: string, text: string): BookElement[] => [
    ...EMPTY(`s${i}`, 'Step — drop a photo here', [x, y, 82, 50], V.tint, `Step ${i} of the making`),
    T(`s${i}_title`, `Step ${i} title`, 'subheading', [x, y + 53, 82, 7], `${i}   ${title}`, { font: V.vollkorn, size: 11, weight: 600, color: V.ink, lh: 1.2 }),
    T(`s${i}_text`, `Step ${i} text`, 'body', [x, y + 61, 82, 26], text, { ...vType.body, size: 9, lh: 1.5 }),
  ];
  const stepText = 'Two or three sentences on this step: what is done, with which tools and how long it takes. Replace with your own.';

  const pages = makePages(LH_ID, [
    {
      key: 'p01', label: 'Front cover', role: 'front_cover', bg: V.indigo, chapterId: 'ch_front',
      els: [
        T('kicker', 'Publisher', 'subheading', [18, 18, 169, 6], 'Organisation name', { ...vType.kicker, color: V.paleIndigo, ls: 0.16 }),
        T('title', 'Book title', 'display', [18, 30, 169, 48], 'Living\nHeritage', { font: V.vollkorn, size: 42, weight: 600, color: V.paper, lh: 1.0 }),
        T('sub', 'Subtitle', 'subheading', [18, 84, 150, 22], 'Crafts, traditions and places of Region name', { ...vType.stand, size: 13, color: V.paleIndigo }),
        RECT('card', 'Colour card', [18, 120, 169, 106], V.paper),
        ...DYES.flatMap((d, i) => [
          RECT(`dye${i + 1}`, `${d.name} chip`, [23 + 27 * i, 125, 24, 70], d.color),
          T(`dye${i + 1}_name`, `${d.name} chip name`, 'caption', [23 + 27 * i, 198, 24, 5], d.name, vType.chip),
        ]),
        T('card_note', 'Colour card note', 'caption', [23, 210, 159, 10], 'A dyer\'s colour card: the six natural dyes this book returns to, one for each chapter.', vType.caption),
        T('publisher', 'Edition', 'caption', [18, 234, 169, 6], 'A Organisation name publication, Year', { ...vType.caption, color: V.paleIndigo }),
      ],
    },
    {
      key: 'p02', label: 'Copyright', role: 'copyright', bg: V.paper, chapterId: 'ch_front',
      els: [
        T('colophon', 'Copyright and colophon', 'caption', [18, 150, 111, 82],
          'Living Heritage: crafts, traditions and places of Region name\nPublished by Organisation name, City\n\nText © the authors and Organisation name. Photographs by Photographer name unless noted. The makers\' words are printed with their permission. All rights reserved.\n\nSet in Vollkorn and Noto Sans Devanagari.\nISBN to be added',
          { ...vType.caption, lh: 1.6, valign: 'bottom' }),
      ],
    },
    {
      key: 'p03', label: 'Title page', role: 'title_page', bg: V.paper, chapterId: 'ch_front',
      els: [
        T('title', 'Book title', 'display', [18, 70, 169, 20], 'Living Heritage', { font: V.vollkorn, size: 32, weight: 600, color: V.ink, lh: 1.05 }),
        T('sub', 'Subtitle', 'subheading', [18, 94, 140, 18], 'Crafts, traditions and places of Region name', { ...vType.stand, size: 13 }),
        ...DYES.map((d, i) => RECT(`mini${i + 1}`, `${d.name} mark`, [18 + 8 * i, 120, 6, 6], d.color)),
        T('editors', 'Editors and photographer', 'caption', [18, 134, 140, 14], 'Edited by Editor name\nPhotographs by Photographer name', { ...vType.caption, color: V.ink }),
        T('publisher', 'Publisher', 'caption', [18, 226, 169, 6], 'Organisation name', vType.caption),
      ],
    },
    {
      key: 'p04', label: 'Contents', role: 'table_of_contents', bg: V.paper, chapterId: 'ch_front',
      els: [
        ...vRH('Living Heritage', V.iron),
        T('heading', 'Heading', 'heading', [18, 24, 169, 16], 'Contents', vType.heading),
        T('entries', 'Contents entries', 'body', [18, 52, 135, 100],
          'Introduction\nOne: Crafts\nTwo: Traditions\nThree: Places\nGlossary\nFurther reading',
          { font: V.vollkorn, size: 14, color: V.ink, lh: 1.9 }),
        T('numbers', 'Contents page numbers', 'caption', [157, 52, 30, 100], '5\n6\n10\n14\n16\n17',
          { font: V.vollkorn, size: 14, color: V.muted, lh: 1.9, align: 'right' }),
        vFolio(),
      ],
    },
    {
      key: 'p05', label: 'Introduction', role: 'introduction', bg: V.paper, chapterId: 'ch_front', master: mText,
      els: vTextFrames({
        rh: 'Introduction', dye: V.indigo,
        heading: 'Introduction',
        stand: 'Why this book was made, and who made it with us.',
        body:
          'Replace this with the introduction. Say which crafts, traditions and places the book records, why they matter now and who keeps them alive. Name the region plainly and say how the material was gathered: by visiting, by listening, by reading the records that survive.\n\n' +
          'A heritage book is made with the people it describes. Say how the makers and the families in these pages took part, how their words were recorded and how they checked what is written about them.\n\n' +
          'Be honest about what is missing. Some crafts are now practised by only a few families; some traditions have changed beyond what older people remember. Say so, and say what is being done about it, and by whom.\n\n' +
          'Words matter in a book like this. The makers\' own names for tools, materials and steps are kept throughout, with their meanings in the margin of each page and in the glossary at the back.\n\n' +
          'Explain how the book is arranged: three chapters, each with its own colour from the dyer\'s card on the cover, and a glossary of the words the makers use at the back. Close with thanks.',
        margin: glossaryMargin,
      }),
    },
    {
      key: 'p06', label: 'One: Crafts', role: 'chapter_opener', bg: V.paper, chapterId: 'ch_crafts', master: mOpener,
      els: vOpenerFrames({
        kicker: 'Chapter one',
        title: 'Crafts',
        intro: 'How things are still made by hand here: the materials, the tools and the people who teach the next generation. Replace with your own introduction.',
        active: 0,
        note: 'This chapter\'s colour: indigo.',
      }),
    },
    {
      key: 'p07', label: 'The workshop', role: 'two_column', bg: V.paper, chapterId: 'ch_crafts', master: mEssay,
      els: vEssayPhotoFrames({
        rh: 'Crafts', dye: V.indigo,
        photo: 'craft', fx: 0, fy: 55, alt: 'A potter\'s table of bowls and vessels by a window',
        heading: 'The workshop',
        stand: 'A working room, its tools within reach. Replace with two sentences that open the essay.',
        caption: 'The workshop. Replace with your own photograph, the place and the date.',
        body:
          'Replace this with an essay on one craft. Start in the workshop: what it looks like, who works there and what they are making today. Describe the materials and where they come from.\n\n' +
          'Describe the work as it happens, in the present tense, so the reader stands beside the maker: the sound of the wheel or the loom, the smell of the dye vat, the quiet between steps.\n\n' +
          'Then tell how the craft is learned and passed on, and what has changed in a generation: a new market, a cheaper material, a tool that saves an afternoon. Say what a piece takes to make and who buys it now.\n\n' +
          'End with the maker\'s own hopes for the craft, in their words, and with the name of the next person learning it. Explain the makers\' words for things in the glossary.',
      }),
    },
    {
      key: 'p08', label: 'Making, step by step', role: 'image_gallery', bg: V.paper, chapterId: 'ch_crafts',
      els: [
        ...vRH('Crafts', V.indigo),
        T('heading', 'Heading', 'heading', [18, 24, 169, 16], 'Making, step by step', vType.heading),
        ...step(1, 18, 46, 'Preparing the material', stepText),
        ...step(2, 105, 46, 'Shaping', stepText),
        ...step(3, 18, 140, 'Colouring', stepText),
        ...step(4, 105, 140, 'Finishing', stepText),
        vFolio(),
      ],
    },
    {
      key: 'p09', label: 'In the maker\'s words', role: 'interview', bg: V.paper, chapterId: 'ch_crafts',
      els: [
        ...vRH('Crafts', V.indigo),
        ...PORTRAIT('portrait', [18, 24, 82, 104], V.tint, 'Portrait of the maker'),
        T('name', 'Maker name', 'heading', [105, 24, 82, 12], 'Maker name', { ...vType.heading, size: 20 }),
        T('role', 'Craft and place', 'caption', [105, 38, 82, 12], 'Craft, village or town\nWorking since Year', vType.caption),
        T('intro', 'Introduction', 'subheading', [105, 56, 82, 72], 'Two or three sentences on the maker: what they make, who taught them and where we met. Replace with your own.', { ...vType.stand, size: 11.5 }),
        T('kicker', 'Section label', 'subheading', [18, 138, 169, 6], 'In the maker\'s words', vType.kicker),
        T('q1', 'Question 1', 'subheading', [18, 148, 82, 10], 'Who taught you?', { font: V.noto, size: 8, weight: 600, color: V.indigo, lh: 1.4 }),
        T('a1', 'Answer 1', 'body', [18, 160, 82, 72],
          'Replace this with the maker\'s own answer, kept close to how it was said. Short sentences, the names of people and places, the moment they first held the tool.',
          vType.body),
        T('q2', 'Question 2', 'subheading', [105, 148, 82, 10], 'What will you teach next?', { font: V.noto, size: 8, weight: 600, color: V.indigo, lh: 1.4 }),
        T('a2', 'Answer 2', 'body', [105, 160, 82, 72],
          'A second answer that looks forward: who is learning now, what is hard to find and what the maker hopes will last. Edit lightly, so it still sounds like the person.',
          vType.body),
        vFolio(),
      ],
    },
    {
      key: 'p10', label: 'Two: Traditions', role: 'chapter_opener', bg: V.paper, chapterId: 'ch_trad', master: mOpener,
      els: vOpenerFrames({
        kicker: 'Chapter two',
        title: 'Traditions',
        intro: 'The festivals, songs, foods and customs that mark the year here, and how they are kept. Replace with your own introduction.',
        active: 2,
        note: 'This chapter\'s colour: turmeric.',
      }),
    },
    {
      key: 'p11', label: 'A tradition', role: 'editorial_text', bg: V.paper, chapterId: 'ch_trad', master: mText,
      els: vTextFrames({
        rh: 'Traditions', dye: V.turmeric,
        heading: 'Name of the tradition',
        stand: 'When it happens, who takes part and what it marks.',
        body:
          'Replace this with an account of one tradition. Describe it as someone who was there would: the preparations in the days before, the sounds and colours on the day, who leads and who watches.\n\n' +
          'Say where the tradition comes from as far as the people who keep it tell it, and say so when accounts differ. Note what has changed: a song shortened, a route moved, a new generation taking a part once kept for elders.\n\n' +
          'If the tradition has a calendar, give it: the month or the phase of the moon, the days of preparation, the order of the day itself.\n\n' +
          'Ask before you photograph or describe anything private, and say in the text what was left out at the request of the people who keep the tradition.\n\n' +
          'Close with what it means to the people who keep it, in their words. Explain the names of things in the margin.',
        margin: glossaryMargin,
      }),
    },
    {
      key: 'p12', label: 'Full-bleed photograph', role: 'full_bleed_image', bg: V.paper, chapterId: 'ch_trad',
      els: [IMG('photo', 'Full-bleed photograph', [-3, -3, LHD.W + 6, LHD.H + 6], 'sanctuary', { alt: 'A timber pavilion in a forest at dawn', fx: 50, fy: 55 })],
    },
    {
      key: 'p13', label: 'Quote', role: 'quote_page', bg: V.paper, chapterId: 'ch_trad',
      els: [
        RECT('mark', 'Quote mark', [18, 62, 24, 4], V.turmeric),
        T('quote', 'Quote', 'quote', [18, 74, 150, 62], '“A line from someone who keeps the tradition, about why it still matters to them.”',
          { font: V.vollkorn, size: 24, italic: true, color: V.ink, lh: 1.3 }),
        T('attrib', 'Attribution', 'caption', [18, 142, 150, 12], 'Speaker name, role, place', { ...vType.caption, ls: 0.08, upper: true }),
        vFolio(),
      ],
    },
    {
      key: 'p14', label: 'Three: Places', role: 'chapter_opener', bg: V.paper, chapterId: 'ch_places', master: mOpener,
      els: vOpenerFrames({
        kicker: 'Chapter three',
        title: 'Places',
        intro: 'The houses, courtyards, shrines and paths where the crafts and traditions in this book happen. Replace with your own introduction.',
        active: 1,
        note: 'This chapter\'s colour: madder.',
      }),
    },
    {
      key: 'p15', label: 'Places', role: 'image_gallery', bg: V.paper, chapterId: 'ch_places', master: mPlaces,
      els: vPlacesFrames({
        rh: 'Places', dye: V.madder,
        heading: 'Places',
        cap1: 'A doorway onto the garden. Replace with the place name and district.',
        cap2: 'Above: a courtyard. Below: a hut on the ridge. Replace with your own.',
        body:
          'Replace these notes with what makes each place matter: who built it, who uses it now and when it is open to visitors. Say how to reach it respectfully.\n\n' +
          'Note what a visitor must know before they go: opening days, what to wear, where photographs are not allowed and whom to ask for permission.\n\n' +
          'Give each place its local name as well as its common one, and explain the local name in the glossary.',
      }),
    },
    {
      key: 'p16', label: 'Glossary', role: 'three_column', bg: V.paper, chapterId: 'ch_back',
      els: [
        ...vRH('Glossary', V.iron),
        T('heading', 'Heading', 'heading', [18, 24, 169, 16], 'Glossary', vType.heading),
        T('stand', 'Standfirst', 'subheading', [18, 44, 140, 12], 'The words the makers use, with their meanings.', vType.stand),
        T('glossary', 'Glossary (three columns)', 'body', [18, 64, 169, 168],
          Array.from({ length: 18 }, (_, i) => `Word ${i + 1} — what it means, in one or two plain sentences, and the language it comes from.`).join('\n\n'),
          { ...vType.body, size: 8.5, lh: 1.5, cols: 3, gap: 5 }),
        vFolio(),
      ],
    },
    {
      key: 'p17', label: 'Further reading', role: 'acknowledgements', bg: V.paper, chapterId: 'ch_back', master: mText,
      els: vTextFrames({
        rh: 'Further reading', dye: V.iron,
        heading: 'Further reading',
        stand: 'Books, recordings and collections to go to next.',
        body:
          'Books\nAuthor name, Title of the book. Publisher, City, Year.\nAuthor name, Title of the book. Publisher, City, Year.\nAuthor name, Title of the book. Publisher, City, Year.\n\n' +
          'Articles\nAuthor name, Title of the article, in Title of the journal, Year.\nAuthor name, Title of the article, in Title of the journal, Year.\n\n' +
          'Collections and archives\nCollection name, Museum or archive name, City.\nCollection name, Museum or archive name, City.\n\n' +
          'Recordings\nTitle of the recording, Year.\nTitle of the recording, Year.\n\nReplace these with your own sources.',
        margin: 'Thanks to the makers, families and keepers of the traditions in this book, who gave their time and their words. Replace with your own thanks.',
      }),
    },
    {
      key: 'p18', label: 'Back cover', role: 'back_cover', bg: V.indigo, chapterId: 'ch_back',
      els: [
        T('title', 'Book title', 'heading', [18, 30, 169, 14], 'Living Heritage', { ...vType.heading, size: 18, color: V.paper }),
        T('blurb', 'Back cover text', 'body', [18, 50, 130, 34],
          'The crafts, traditions and places of Region name, recorded with the people who keep them.',
          { font: V.vollkorn, size: 11, color: V.paper, lh: 1.5 }),
        ...DYES.map((d, i) => RECT(`mini${i + 1}`, `${d.name} mark`, [18 + 8 * i, 200, 6, 6], d.color)),
        T('publisher', 'Publisher', 'caption', [18, 212, 110, 12], 'Organisation name\nWebsite address', { ...vType.caption, color: V.paleIndigo }),
        RECT('barcode', 'Barcode area', [137, 196, 50, 30], WHITE),
        T('barcode_note', 'Barcode note', 'caption', [137, 208, 50, 6], 'ISBN barcode', { ...vType.caption, align: 'center' }),
      ],
    },
  ]);
  return { pages, masters };
}

const HERITAGE: PremiumSpec = {
  id: LH_ID,
  name: 'Living Heritage',
  category: CATEGORY,
  description:
    'A cultural heritage publication on crafts, traditions and places: chapter openers on a dyer\'s colour card, essays with a glossary margin, making step by step, a maker in their own words, places and a glossary.',
  tagline: 'Crafts, traditions and places, each chapter opened on a dyer\'s colour card.',
  signature: 'A dyer\'s colour card of six natural dyes is the cover; every chapter opens on it with its own dye raised above the rest.',
  tags: ['heritage', 'crafts', 'traditions', 'places', 'glossary', 'premium'],
  documentKind: 'book',
  coverImage: PREMIUM_PHOTOS.craft.url,
  dimensions: dims(LHD.W, LHD.H, { top: 20, bottom: 24, inner: 18, outer: 18 }, 6, 5, 4.4, 'Living Heritage 205 × 255'),
  designSystem: designSystem({
    name: 'Living Heritage',
    paper: V.paper,
    surface: V.surface,
    ink: V.ink,
    mutedInk: V.muted,
    accent: V.indigo,
    secondary: V.turmeric,
    extra: [V.paleIndigo, V.madder, V.lac, V.myrobalan, V.iron, V.tint, WHITE],
    display: V.vollkorn,
    heading: V.vollkorn,
    body: V.vollkorn,
    caption: V.noto,
    quote: V.vollkorn,
    numerical: V.noto,
    scale: { displayPt: 40, headingPt: 22, subheadingPt: 12, bodyPt: 9.5, captionPt: 7.5, quotePt: 21, folioPt: 7.5 },
    minBodyPt: 9,
    baselineMm: 4.4,
    margins: { top: 20, bottom: 24, inner: 18, outer: 18 },
    columns: 6,
    gutterMm: 5,
  }),
  chapters: [
    { id: 'ch_front', number: 1, title: 'Front matter', subtitle: 'Cover, title, contents and introduction', orderIndex: 0 },
    { id: 'ch_crafts', number: 2, title: 'One: Crafts', orderIndex: 1 },
    { id: 'ch_trad', number: 3, title: 'Two: Traditions', orderIndex: 2 },
    { id: 'ch_places', number: 4, title: 'Three: Places', orderIndex: 3 },
    { id: 'ch_back', number: 5, title: 'Glossary and further reading', orderIndex: 4 },
  ],
  print: { bindingType: 'smyth_hardcover', paperStockName: '140 gsm uncoated natural', coverBoardCaliperMm: 2.5, exportSpreads: true },
  showcase: [[0], [5, 6], [13, 14]],
  build: buildHeritage,
};

/* =====================================================================================================================
   3  DESTINATION JOURNEYS — 280 × 210 mm landscape. Barlow Condensed (the language of road and station signs) with
      Merriweather for the reading, on white with night-blue ink. The one move: one marigold route line, 140 mm down
      every route page, bleed to bleed. It crosses the cover, the title page and each journey's opener under its
      photograph; on the itinerary pages the day's stops sit on it as stations, and on facing days it runs on across
      the spread. Everything else is quiet.
   ===================================================================================================================== */

const DJ_ID = 'tpl_premium_destination_journeys';
const DJ = { W: 280, H: 210 };
const J = {
  paper: '#F8F8F5',
  surface: '#EBEDE9',
  mapTint: '#DCE3E6',
  ink: '#18222D',
  muted: '#545E69',
  route: '#E2701A',
  routeText: '#A34A0B',
  sea: '#2D6A88',
  paleSea: '#C9DCE4',
  barlow: 'Barlow Condensed',
  merri: 'Merriweather',
};
const ROUTE = 140;
const J4 = 78.667; // four of the twelve columns
const JX4 = [18, 100.667, 183.333];

const jType = {
  rh: { font: J.barlow, size: 8.5, weight: 500, color: J.muted, ls: 0.1, upper: true, valign: 'middle', lh: 1.2 } as TextOpts,
  folio: { font: J.barlow, size: 9, weight: 600, color: J.ink, align: 'center', valign: 'middle', lh: 1.2 } as TextOpts,
  kicker: { font: J.barlow, size: 9.5, weight: 600, color: J.routeText, ls: 0.08, upper: true, lh: 1.3 } as TextOpts,
  display: { font: J.barlow, size: 40, weight: 600, color: J.ink, lh: 0.95, upper: true } as TextOpts,
  heading: { font: J.barlow, size: 26, weight: 600, color: J.ink, lh: 1.0 } as TextOpts,
  stop: { font: J.barlow, size: 13, weight: 600, color: J.ink, lh: 1.05, valign: 'bottom' } as TextOpts,
  meta: { font: J.barlow, size: 8.5, weight: 500, color: J.routeText, ls: 0.06, upper: true, lh: 1.2 } as TextOpts,
  body: { font: J.merri, size: 9, weight: 300, color: J.ink, lh: 1.65 } as TextOpts,
  note: { font: J.merri, size: 7.5, weight: 300, color: J.ink, lh: 1.55 } as TextOpts,
  notes: { font: J.barlow, size: 10, weight: 500, color: J.ink, lh: 1.35 } as TextOpts,
  caption: { font: J.barlow, size: 9, weight: 500, color: J.muted, lh: 1.3 } as TextOpts,
};

const jRoute = () => RULE('route', 'Route line', [-3, ROUTE - 0.5, DJ.W + 6], J.route, 1.1);
const jStation = (key: string, x: number, centre = J.paper): BookElement[] => [
  DOT(key, 'Station', [x, ROUTE - 2.5, 5, 5], J.route),
  DOT(`${key}_c`, 'Station centre', [x + 1.4, ROUTE - 1.1, 2.2, 2.2], centre),
];
const jRH = (text: string) => RH('rh', [18, 192, 100, 5], text, jType.rh);
const jFolio = () => FOLIO([125, 192, 30, 5], jType.folio);

function jOpenerFrames(c: { photo: PremiumPhotoKey; fx: number; fy: number; alt: string; kicker: string; name: string; intro: string }): BookElement[] {
  return [
    IMG('photo', 'Opening photograph', [-3, -3, DJ.W + 6, ROUTE + 2.5], c.photo, { alt: c.alt, fx: c.fx, fy: c.fy }),
    jRoute(),
    ...jStation('st', 18),
    T('kicker', 'Journey number', 'subheading', [18, 147, 120, 6], c.kicker, jType.kicker),
    T('name', 'Destination name', 'display', [18, 154, 120, 33], c.name, jType.display),
    T('intro', 'Introduction', 'body', [142, 147, 120, 38], c.intro, { ...jType.body, size: 9 }),
    jFolio(),
  ];
}

interface Stop { meta: string; name: string; note: string }

function jDayFrames(c: { rh: string; heading: string; sub: string; intro: string; mapAlt: string; stops: Stop[] }): BookElement[] {
  const xs = [18, 80, 142, 204];
  const out: BookElement[] = [
    jRH(c.rh),
    T('heading', 'Day heading', 'heading', [18, 17, 120, 13], c.heading, jType.heading),
    T('sub', 'Route of the day', 'subheading', [18, 31, 120, 6], c.sub, jType.kicker),
    T('intro', 'The day in brief', 'body', [18, 42, 120, 66], c.intro, jType.body),
    ...EMPTY('map', 'Map — drop a photo here', [142, 17, 120, 94], J.mapTint, c.mapAlt),
    jRoute(),
  ];
  c.stops.forEach((s, i) => {
    const x = xs[i];
    out.push(
      ...jStation(`st${i + 1}`, x),
      T(`st${i + 1}_meta`, `Stop ${i + 1} time and distance`, 'caption', [x, 117.5, 58, 5], s.meta, jType.meta),
      T(`st${i + 1}_name`, `Stop ${i + 1} name`, 'subheading', [x, 123, 58, 13], s.name, jType.stop),
      T(`st${i + 1}_note`, `Stop ${i + 1} note`, 'body', [x, 146, 58, 40], s.note, jType.note),
    );
  });
  out.push(jFolio());
  return out;
}

function jTextFrames(c: { rh: string; heading: string; notes: string; body: string }): BookElement[] {
  return [
    jRH(c.rh),
    T('heading', 'Heading', 'heading', [18, 17, 244, 13], c.heading, jType.heading),
    RULE('nrule', 'Notes rule', [18, 38, 58], J.ink, 0.25, 0.6),
    T('notes', 'Good to know', 'caption', [18, 42, 58, 140], c.notes, jType.notes),
    T('body', 'Body text (two columns)', 'body', [80, 38, 182, 146], c.body, { ...jType.body, cols: 2, gap: 4 }),
    jFolio(),
  ];
}

function jPlacesFrames(c: { rh: string; heading: string; places: Array<{ photo: PremiumPhotoKey; fx: number; fy: number; alt: string; name: string; note: string }> }): BookElement[] {
  const out: BookElement[] = [jRH(c.rh), T('heading', 'Heading', 'heading', [18, 17, 244, 13], c.heading, jType.heading)];
  c.places.forEach((p, i) => {
    const x = JX4[i];
    out.push(
      IMG(`place${i + 1}`, `Place photograph ${i + 1}`, [x, 38, J4, 100], p.photo, { alt: p.alt, fx: p.fx, fy: p.fy }),
      T(`place${i + 1}_name`, `Place ${i + 1} name`, 'subheading', [x, 143, J4, 7], p.name, { ...jType.stop, valign: 'top' }),
      T(`place${i + 1}_note`, `Place ${i + 1} note`, 'body', [x, 151, J4, 34], p.note, jType.note),
    );
  });
  out.push(jFolio());
  return out;
}

function buildJourneys(): { pages: BookPage[]; masters: MasterPage[] } {
  const stopNote = 'One or two sentences on what to see and how long to stay. Replace with your own note.';
  const day = (stops: string[]): Stop[] =>
    stops.map((meta, i) => ({ meta, name: i === 0 ? 'Start: Place name' : i === stops.length - 1 ? 'Night: Place name' : 'Place name', note: stopNote }));
  const dayIntro =
    'A short account of the day: the road, the landscape it crosses and the one thing not to miss. Say how long the driving or walking takes, where to eat on the way and where fuel, water and a phone signal are hard to find. Replace with your own.\n\n' +
    'The day\'s stops run along the route line below, in the order you reach them.';
  const masters = [
    makeMaster(DJ_ID, 'm_text', 'A — Text page', 'two_column',
      'A heading, notes worth knowing in the left column and two columns of text.', J.paper,
      jTextFrames({ rh: 'Destination Journeys', heading: 'Heading', notes: 'Good to know: a short note.', body: 'Two columns of text. Replace with your own words.' })),
    makeMaster(DJ_ID, 'm_places', 'B — Three places', 'image_gallery',
      'Three photographs of places side by side, each with its name and a short note.', J.paper,
      jPlacesFrames({
        rh: 'Destination Journeys', heading: 'Places to stop',
        places: [
          { photo: 'doorway', fx: 50, fy: 50, alt: 'A doorway onto a garden path', name: 'Place name', note: stopNote },
          { photo: 'interior', fx: 50, fy: 62, alt: 'A room with arched windows', name: 'Place name', note: stopNote },
          { photo: 'stair', fx: 50, fy: 40, alt: 'A spiral stair under an oculus', name: 'Place name', note: stopNote },
        ],
      })),
    makeMaster(DJ_ID, 'm_opener', 'C — Journey opener', 'chapter_opener',
      'A photograph over the top of the page, the route line along its foot with the first station, the destination\'s name and an introduction.', J.paper,
      jOpenerFrames({ photo: 'courtyard', fx: 50, fy: 60, alt: 'An opening photograph', kicker: 'Journey', name: 'Destination\nname', intro: 'Two or three sentences that introduce the journey.' })),
    makeMaster(DJ_ID, 'm_day', 'D — A day on the road', 'timeline',
      'The day\'s heading and route, a short account and a map, then four stops as stations on the route line with their notes.', J.paper,
      jDayFrames({ rh: 'Journey', heading: 'Day', sub: 'From Place name to Place name', intro: dayIntro, mapAlt: 'Map of the day\'s route', stops: day(['08:00 · 0 km', '10:30 · 40 km', '13:00 · 75 km', '17:30 · 120 km']) })),
  ];
  const [mText, mPlaces, mOpener, mDay] = masters;

  const contentsStops: Array<[string, string, string]> = [
    ['Page 5', 'Introduction', 'How to use this book.'],
    ['Page 6', 'Journey one', 'Destination name: places and two days on the road.'],
    ['Page 12', 'Journey two', 'Destination name: the route, a day and the numbers.'],
    ['Page 16', 'On the road', 'A traveller\'s words.'],
    ['Page 17', 'Notes for the road', 'When to go, getting around and where to stay.'],
  ];
  const contentsX = [18, 67.5, 117, 166.5, 216];
  const noteCol = (i: number, x: number, y: number, h: number, head: string, text: string): BookElement[] => [
    T(`n${i}_head`, `Note ${i} heading`, 'subheading', [x, y, J4, 7], head, { ...jType.stop, size: 12, upper: true, ls: 0.04, valign: 'top' }),
    T(`n${i}_text`, `Note ${i} text`, 'body', [x, y + 8, J4, h], text, { ...jType.note, lh: 1.6 }),
  ];
  const noteText =
    'Two or three sentences of practical advice. Replace with your own: be specific about seasons, costs and times, name the places to ask for help, and say when you last checked. Readers will rely on this page on the road.';

  const pages = makePages(DJ_ID, [
    {
      key: 'p01', label: 'Front cover', role: 'front_cover', bg: J.paper, chapterId: 'ch_front',
      els: [
        IMG('photo', 'Cover photograph', [-3, -3, DJ.W + 6, ROUTE + 2.5], 'alpine', { alt: 'A stone hut on a ridge above the clouds', fx: 30, fy: 50 }),
        jRoute(),
        ...jStation('st1', 18),
        ...jStation('st2', 257),
        T('title', 'Book title', 'display', [18, 147, 160, 35], 'Destination\nJourneys', { ...jType.display, size: 44 }),
        T('sub', 'Subtitle', 'subheading', [182, 147, 80, 24], 'Places, routes and notes from Region name', { font: J.merri, size: 10, italic: true, color: J.ink, lh: 1.5, align: 'right' }),
        T('publisher', 'Publisher', 'caption', [182, 186, 80, 6], 'Organisation name', { ...jType.rh, align: 'right', valign: 'top' }),
      ],
    },
    {
      key: 'p02', label: 'Copyright', role: 'copyright', bg: J.paper, chapterId: 'ch_front',
      els: [
        T('colophon', 'Copyright and colophon', 'caption', [18, 112, 120, 72],
          'Destination Journeys: places, routes and notes from Region name\nPublished by Organisation name, City\n\nText © the authors. Photographs by Photographer name unless noted. Maps by Cartographer name. Distances, times and prices were checked when the book was written and will change: check before you travel.\n\nSet in Barlow Condensed and Merriweather.\nISBN to be added',
          { ...jType.note, size: 7, color: J.muted, lh: 1.6, valign: 'bottom' }),
      ],
    },
    {
      key: 'p03', label: 'Title page', role: 'title_page', bg: J.paper, chapterId: 'ch_front',
      els: [
        T('kicker', 'Publisher', 'subheading', [18, 40, 200, 6], 'Organisation name', jType.kicker),
        T('title', 'Book title', 'display', [18, 70, 220, 62], 'Destination\nJourneys', { ...jType.display, size: 52, valign: 'bottom' }),
        jRoute(),
        ...jStation('st1', 18),
        ...jStation('st2', 257),
        T('from', 'Start of the route', 'caption', [18, 147, 100, 6], 'From Place name', jType.meta),
        T('to', 'End of the route', 'caption', [162, 147, 100, 6], 'To Place name', { ...jType.meta, align: 'right' }),
        T('sub', 'Subtitle', 'subheading', [18, 160, 160, 14], 'Places, routes and notes from Region name', { font: J.merri, size: 11, italic: true, color: J.ink, lh: 1.45 }),
        T('authors', 'Authors and photographer', 'caption', [18, 178, 200, 6], 'Written by Writer name · Photographs by Photographer name', { ...jType.caption, valign: 'top' }),
      ],
    },
    {
      key: 'p04', label: 'Contents', role: 'table_of_contents', bg: J.paper, chapterId: 'ch_front',
      els: [
        jRH('Destination Journeys'),
        T('heading', 'Heading', 'heading', [18, 17, 120, 13], 'Contents', jType.heading),
        T('intro', 'Introduction', 'body', [18, 34, 120, 40],
          'Two journeys through Region name, each told as a route: where to stop, what to see and how long it takes. The contents run along the route line below. Replace with your own.',
          { ...jType.body, size: 9 }),
        ...EMPTY('map', 'Map — drop a photo here', [142, 17, 120, 94], J.mapTint, 'Map of the whole route'),
        jRoute(),
        ...contentsStops.flatMap(([meta, name, note], i) => [
          ...jStation(`st${i + 1}`, contentsX[i]),
          T(`st${i + 1}_meta`, `Entry ${i + 1} page`, 'caption', [contentsX[i], 117.5, 46, 5], meta, jType.meta),
          T(`st${i + 1}_name`, `Entry ${i + 1} title`, 'subheading', [contentsX[i], 123, 46, 13], name, jType.stop),
          T(`st${i + 1}_note`, `Entry ${i + 1} note`, 'body', [contentsX[i], 146, 46, 30], note, jType.note),
        ]),
        jFolio(),
      ],
    },
    {
      key: 'p05', label: 'Introduction', role: 'introduction', bg: J.paper, chapterId: 'ch_front', master: mText,
      els: jTextFrames({
        rh: 'Introduction',
        heading: 'Introduction',
        notes: 'Good to know\n\nBest season: Month to Month\n\nLanguages: Language, Language\n\nCurrency: Currency name\n\nTime zone: Name of the zone\n\nEmergency number: 000\n\nPermits: which places need one, and where to get it',
        body:
          'Replace this with the introduction: why these journeys, who they suit and what kind of travel they ask for. Say how fit a reader needs to be, how much of each day is spent on the road and how much on foot, and what the roads are like in the wet months.\n\n' +
          'Each journey opens with a photograph and the route line, then follows the road day by day. The stops on each day sit on the line in the order you reach them, with a time, a distance and a note. The map beside each day is yours to add: a simple drawing of the road and its stops is often clearer than a full map.\n\n' +
          'Say how the journeys were made: when you travelled, how long you took and who helped you. Name the guides, drivers and hosts who made the routes possible, with their permission.\n\n' +
          'Travel lightly on the places in this book. Many of them are homes and places of worship before they are sights.\n\n' +
          'The notes at the back cover the practical things: when to go, how to get around, where to stay and how to behave as a guest. Everything was true when it was written; check before you travel.',
      }),
    },
    {
      key: 'p06', label: 'Journey one', role: 'chapter_opener', bg: J.paper, chapterId: 'ch_j1', master: mOpener,
      els: jOpenerFrames({
        photo: 'courtyard', fx: 50, fy: 60, alt: 'A stone courtyard around a still pool',
        kicker: 'Journey one',
        name: 'Destination\nname',
        intro: 'Two days through Destination name: its old town, the valley road and the hills beyond. Replace with two or three sentences that introduce the journey.',
      }),
    },
    {
      key: 'p07', label: 'The destination', role: 'two_column', bg: J.paper, chapterId: 'ch_j1', master: mText,
      els: jTextFrames({
        rh: 'Journey one',
        heading: 'Destination name',
        notes: 'Good to know\n\nGetting there: by road or rail from City\n\nStay: two or three nights\n\nAltitude: about 0 m\n\nMarket day: Day of the week\n\nClosed: the days sites and shops close',
        body:
          'Replace this with an essay on the destination. Arrive with the reader: the first view, the sound of the place, where the road ends and walking begins. Say what the place is known for and what it is like away from that.\n\n' +
          'Give a little history, as the people who live there tell it, and say what has changed in recent years: a new road, a new hotel, a festival that now draws visitors from far away. Say what the changes mean to the people who live there.\n\n' +
          'Name a few people the reader may meet: a guide, a cook, a keeper of a shrine, with their permission. A traveller remembers a place by its people as much as by its views.\n\n' +
          'Describe the best hour of the day to be there, the food to look for and the walk that is worth the climb. Say what to skip, too: readers trust a guide that admits not everything is worth the time.\n\n' +
          'End with the one thing you would tell a friend before they go.',
      }),
    },
    {
      key: 'p08', label: 'Day one', role: 'timeline', bg: J.paper, chapterId: 'ch_j1', master: mDay,
      els: jDayFrames({
        rh: 'Journey one', heading: 'Day one', sub: 'From Place name to Place name · about 120 km',
        intro: dayIntro, mapAlt: 'Map of day one',
        stops: day(['08:00 · 0 km', '10:30 · 40 km', '13:00 · 75 km', '17:30 · 120 km']),
      }),
    },
    {
      key: 'p09', label: 'Day two', role: 'timeline', bg: J.paper, chapterId: 'ch_j1', master: mDay,
      els: jDayFrames({
        rh: 'Journey one', heading: 'Day two', sub: 'From Place name to Place name · about 90 km',
        intro: dayIntro, mapAlt: 'Map of day two',
        stops: day(['07:30 · 0 km', '09:00 · 25 km', '12:30 · 60 km', '16:00 · 90 km']),
      }),
    },
    {
      key: 'p10', label: 'Full-bleed photograph', role: 'full_bleed_image', bg: J.paper, chapterId: 'ch_j1',
      els: [IMG('photo', 'Full-bleed photograph', [-3, -3, DJ.W + 6, DJ.H + 6], 'pavilion', { alt: 'A long arcade of stone and timber in morning light', fx: 50, fy: 50 })],
    },
    {
      key: 'p11', label: 'Places to stop', role: 'image_gallery', bg: J.paper, chapterId: 'ch_j1', master: mPlaces,
      els: jPlacesFrames({
        rh: 'Journey one', heading: 'Places to stop',
        places: [
          { photo: 'doorway', fx: 50, fy: 50, alt: 'A doorway onto a garden path', name: 'A garden behind the old door', note: stopNote },
          { photo: 'interior', fx: 50, fy: 62, alt: 'A room with arched windows', name: 'Where to stay: hotel name', note: stopNote },
          { photo: 'stair', fx: 50, fy: 40, alt: 'A spiral stair under an oculus', name: 'Museum name', note: stopNote },
        ],
      }),
    },
    {
      key: 'p12', label: 'Journey two', role: 'chapter_opener', bg: J.paper, chapterId: 'ch_j2', master: mOpener,
      els: jOpenerFrames({
        photo: 'sanctuary', fx: 50, fy: 62, alt: 'A timber pavilion among tall trees',
        kicker: 'Journey two',
        name: 'Destination\nname',
        intro: 'A day in the forests of Destination name, on foot and by road. Replace with two or three sentences that introduce the journey.',
      }),
    },
    {
      key: 'p13', label: 'The route on the map', role: 'image_led', bg: J.paper, chapterId: 'ch_j2',
      els: [
        jRH('Journey two'),
        T('heading', 'Heading', 'heading', [18, 17, 160, 13], 'The route on the map', jType.heading),
        ...EMPTY('map', 'Map — drop a photo here', [18, 38, 161.333, 146], J.mapTint, 'Map of the route with each stop numbered'),
        RULE('krule', 'Key rule', [183.333, 38, J4], J.ink, 0.25, 0.6),
        T('key', 'Stops on the map', 'caption', [183.333, 42, J4, 96],
          '1   Place name\n2   Place name\n3   Place name\n4   Place name\n5   Place name\n6   Place name\n7   Place name\n8   Place name',
          { ...jType.notes, lh: 1.75 }),
        T('key_note', 'Map note', 'body', [183.333, 146, J4, 38], 'Distances are by road between numbered stops. Replace with your own map and key.', jType.note),
        jFolio(),
      ],
    },
    {
      key: 'p14', label: 'Day three', role: 'timeline', bg: J.paper, chapterId: 'ch_j2', master: mDay,
      els: jDayFrames({
        rh: 'Journey two', heading: 'Day three', sub: 'A day on foot from Place name · about 15 km',
        intro: dayIntro, mapAlt: 'Map of day three',
        stops: day(['07:00 · 0 km', '09:30 · 5 km', '12:00 · 10 km', '15:30 · 15 km']),
      }),
    },
    {
      key: 'p15', label: 'The journey in numbers', role: 'infographic', bg: J.paper, chapterId: 'ch_j2',
      els: [
        jRH('Journey two'),
        T('heading', 'Heading', 'heading', [18, 17, 244, 13], 'The journey in numbers', jType.heading),
        CHART('chart', 'Chart: the journey in numbers', [18, 36, 244, 124], {
          id: 'premium_journeys_numbers',
          variant: 'kpi_grid',
          title: 'Ten days on the road',
          subtitle: 'Sample figures for a ten-day route',
          category: 'Journey',
          font: J.barlow,
          bg: J.paper,
          ink: J.ink,
          accent: J.route,
          secondary: J.sea,
          items: [
            { label: 'Days on the road', value: 10, category: 'Time', description: 'From the first stop to the last' },
            { label: 'Distance by road', value: 850, unit: 'km', category: 'Distance', description: 'Driven between the stops' },
            { label: 'Places to stop', value: 25, category: 'Places', description: 'Towns, sites and viewpoints' },
            { label: 'Highest point', value: 3400, unit: 'm', category: 'Altitude', description: 'Above sea level' },
            { label: 'On foot', value: 60, unit: 'km', category: 'Distance', description: 'Walks and short treks' },
            { label: 'Nights in homestays', value: 5, category: 'Stays', description: 'Of ten nights in all' },
          ],
        }),
        T('note', 'What the figures show', 'body', [18, 166, 160, 18],
          'Every figure on this page is a sample. Replace each with your own, and say when and how you measured it.',
          jType.note),
        jFolio(),
      ],
    },
    {
      key: 'p16', label: 'On the road', role: 'quote_page', bg: J.paper, chapterId: 'ch_notes',
      els: [
        T('quote', 'Quote', 'quote', [18, 34, 214, 98], '“A line a traveller wrote or said on the road, the one that makes a reader want to go.”',
          { font: J.merri, size: 18, italic: true, color: J.ink, lh: 1.45, valign: 'bottom' }),
        jRoute(),
        ...jStation('st', 18),
        T('attrib', 'Attribution', 'caption', [18, 147, 200, 6], 'Traveller name, on the road to Place name', jType.meta),
        jFolio(),
      ],
    },
    {
      key: 'p17', label: 'Notes for the road', role: 'editorial_text', bg: J.paper, chapterId: 'ch_notes',
      els: [
        jRH('Notes for the road'),
        T('heading', 'Heading', 'heading', [18, 17, 244, 13], 'Notes for the road', jType.heading),
        ...noteCol(1, JX4[0], 38, 54, 'When to go', noteText),
        ...noteCol(2, JX4[1], 38, 54, 'Getting there', noteText),
        ...noteCol(3, JX4[2], 38, 54, 'Getting around', noteText),
        ...noteCol(4, JX4[0], 110, 66, 'Where to stay', noteText),
        ...noteCol(5, JX4[1], 110, 66, 'Food and water', noteText),
        ...noteCol(6, JX4[2], 110, 66, 'Being a good guest', noteText),
        jFolio(),
      ],
    },
    {
      key: 'p18', label: 'Back cover', role: 'back_cover', bg: J.ink, chapterId: 'ch_notes',
      els: [
        T('title', 'Book title', 'heading', [18, 30, 160, 12], 'Destination Journeys', { ...jType.heading, size: 22, upper: true, color: J.paper }),
        T('blurb', 'Back cover text', 'body', [18, 50, 140, 40],
          'Two journeys through Region name, day by day and stop by stop, with maps, places to stay and notes for the road.',
          { ...jType.body, size: 10, color: J.paper }),
        jRoute(),
        ...jStation('st', 18, J.ink),
        T('publisher', 'Publisher', 'caption', [18, 147, 140, 12], 'Organisation name\nWebsite address', { ...jType.rh, color: J.paleSea, valign: 'top', lh: 1.4 }),
        RECT('barcode', 'Barcode area', [212, 150, 50, 30], WHITE),
        T('barcode_note', 'Barcode note', 'caption', [212, 162, 50, 6], 'ISBN barcode', { ...jType.caption, align: 'center' }),
      ],
    },
  ]);
  return { pages, masters };
}

const JOURNEYS: PremiumSpec = {
  id: DJ_ID,
  name: 'Destination Journeys',
  category: CATEGORY,
  description:
    'A landscape travel book: journey openers, destination essays, itineraries day by day with each stop a station on a marigold route line, maps to add, places to stop, the journey in numbers and notes for the road.',
  tagline: 'Journeys told day by day, every stop a station on one marigold route line.',
  signature: 'One marigold route line runs 140 mm down every route page, bleed to bleed: each day\'s stops are stations on it, and facing days run on across the spread.',
  tags: ['travel', 'destination', 'itinerary', 'maps', 'landscape', 'premium'],
  documentKind: 'book',
  coverImage: PREMIUM_PHOTOS.alpine.url,
  dimensions: dims(DJ.W, DJ.H, { top: 16, bottom: 20, inner: 18, outer: 18 }, 12, 4, 4.3, 'Destination Journeys 280 × 210 landscape'),
  designSystem: designSystem({
    name: 'Destination Journeys',
    paper: J.paper,
    surface: J.surface,
    ink: J.ink,
    mutedInk: J.muted,
    accent: J.route,
    secondary: J.sea,
    extra: [J.routeText, J.paleSea, J.mapTint, WHITE],
    display: J.barlow,
    heading: J.barlow,
    body: J.merri,
    caption: J.barlow,
    quote: J.merri,
    numerical: J.barlow,
    scale: { displayPt: 40, headingPt: 26, subheadingPt: 13, bodyPt: 8.5, captionPt: 9, quotePt: 18, folioPt: 9 },
    minBodyPt: 7.5,
    baselineMm: 4.3,
    margins: { top: 16, bottom: 20, inner: 18, outer: 18 },
    columns: 12,
    gutterMm: 4,
  }),
  chapters: [
    { id: 'ch_front', number: 1, title: 'Front matter', subtitle: 'Cover, title, contents and introduction', orderIndex: 0 },
    { id: 'ch_j1', number: 2, title: 'Journey one: Destination name', orderIndex: 1 },
    { id: 'ch_j2', number: 3, title: 'Journey two: Destination name', orderIndex: 2 },
    { id: 'ch_notes', number: 4, title: 'Notes for the road', orderIndex: 3 },
  ],
  print: { bindingType: 'layflat', paperStockName: '150 gsm silk', coverBoardCaliperMm: 2.5, exportSpreads: true },
  showcase: [[0], [5, 6], [7, 8]],
  build: buildJourneys,
};

/* =====================================================================================================================
   4  EXHIBITION CATALOGUE — 225 × 285 mm. Cardo (a scholar's classical face) for the essays and titles, DM Mono for the
      object records, on museum white with petrol blue. The one move: every object stands on a plinth — a petrol-blue block rising from the foot
      of the page with the catalogue number cut into it in white; the object's record sits beside it in ruled rows.
      Room openers stand on a plinth band the width of the page. Page furniture lives at the head, clear of the plinths.
   ===================================================================================================================== */

const EC_ID = 'tpl_premium_exhibition_catalogue';
const EC = { W: 225, H: 285 };
const C = {
  paper: '#F5F5F3',
  surface: '#ECEAE6',
  stone: '#D9D6D0',
  ink: '#141414',
  muted: '#5F5D59',
  petrol: '#1E4B58',
  pale: '#C9DDE2',
  cardo: 'Cardo',
  mono: 'DM Mono',
};
const CRX = 115; // the record column: the right half of the six columns
const CRW = 90;

const cType = {
  rh: { font: C.mono, size: 7, color: C.muted, ls: 0.08, upper: true, valign: 'middle', lh: 1.2 } as TextOpts,
  folio: { font: C.mono, size: 7.5, color: C.ink, align: 'right', valign: 'middle', lh: 1.2 } as TextOpts,
  kicker: { font: C.mono, size: 7.5, color: C.petrol, ls: 0.1, upper: true, lh: 1.3 } as TextOpts,
  heading: { font: C.cardo, size: 26, color: C.ink, lh: 1.1 } as TextOpts,
  objTitle: { font: C.cardo, size: 17, italic: true, color: C.ink, lh: 1.2 } as TextOpts,
  meta: { font: C.mono, size: 7.5, color: C.muted, lh: 1.4 } as TextOpts,
  label: { font: C.mono, size: 7, color: C.muted, ls: 0.06, upper: true, lh: 1.2 } as TextOpts,
  value: { font: C.cardo, size: 10, color: C.ink, lh: 1.35 } as TextOpts,
  body: { font: C.cardo, size: 10.5, color: C.ink, lh: 1.5 } as TextOpts,
  caption: { font: C.mono, size: 7, weight: 300, color: C.muted, lh: 1.5 } as TextOpts,
  onPlinth: { font: C.mono, size: 7.5, color: C.pale, ls: 0.1, upper: true, lh: 1.2 } as TextOpts,
  catNo: { font: C.cardo, size: 40, color: C.paper, lh: 1.0 } as TextOpts,
};

const cRH = (text: string) => RH('rh', [20, 9, 150, 5], text, cType.rh);
const cFolio = () => FOLIO([175, 9, 30, 5], cType.folio);
const cObject = (key: string, box: Box, alt: string) => EMPTY(key, 'Object — drop a photo here', box, C.stone, alt);
function cPlinth(key: string, box: Box, no: string): BookElement[] {
  return [
    RECT(key, 'Plinth', box, C.petrol),
    T(`${key}_label`, 'Catalogue label', 'caption', [box[0] + 7, box[1] + 8, 40, 5], 'Cat.', cType.onPlinth),
    RH(`${key}_no`, [box[0] + 7, box[1] + 14, box[2] - 14, 22], no, cType.catNo, 'Catalogue number'),
  ];
}

const RECORD = ['Date', 'Medium', 'Dimensions', 'Lender', 'Inventory'];

function cEntryFrames(c: { rh: string; no: string; alt: string; title: string; maker: string; values: string[]; text: string }): BookElement[] {
  const out: BookElement[] = [
    cRH(c.rh),
    ...cObject('object', [28, 60, 74, 128], c.alt),
    ...cPlinth('plinth', [20, 188, 90, EC.H + 3 - 188], c.no),
    T('title', 'Object title', 'heading', [CRX, 60, CRW, 22], c.title, cType.objTitle),
    T('maker', 'Maker and place', 'subheading', [CRX, 84, CRW, 6], c.maker, cType.meta),
  ];
  RECORD.forEach((label, i) => {
    const y = 96 + 13 * i;
    out.push(
      RULE(`r${i + 1}`, 'Record rule', [CRX, y, CRW], C.ink, 0.15, 0.45),
      T(`r${i + 1}_label`, `${label} label`, 'caption', [CRX, y + 3, 28, 5], label, cType.label),
      T(`r${i + 1}_value`, label, 'caption', [CRX + 30, y + 2.2, CRW - 30, 10], c.values[i], cType.value),
    );
  });
  out.push(
    RULE('r_end', 'Record rule', [CRX, 96 + 13 * RECORD.length, CRW], C.ink, 0.15, 0.45),
    T('text', 'Catalogue entry', 'body', [CRX, 170, CRW, 96], c.text, { ...cType.body, size: 10 }),
    cFolio(),
  );
  return out;
}

function cOpenerFrames(c: { rh: string; kicker: string; title: string; wall: string; objects: string }): BookElement[] {
  return [
    cRH(c.rh),
    T('kicker', 'Room number', 'subheading', [20, 34, 121.667, 6], c.kicker, cType.kicker),
    T('title', 'Room title', 'display', [20, 42, 185, 42], c.title, { font: C.cardo, size: 34, color: C.ink, lh: 1.05 }),
    T('wall', 'Wall text', 'body', [20, 92, 121.667, 70], c.wall, { font: C.cardo, size: 14.5, color: C.ink, lh: 1.4 }),
    ...EMPTY('plan', 'Room plan — drop a plan or section here', [146.667, 92, 58.333, 70], C.stone, 'Plan of the room'),
    T('plan_cap', 'Room plan caption', 'caption', [146.667, 165, 58.333, 10], 'Plan of the room. Add the scale and the entrance.', cType.caption),
    RECT('band', 'Plinth band', [-3, 190, EC.W + 6, EC.H + 3 - 190], C.petrol),
    T('objects_label', 'Objects label', 'caption', [20, 200, 121.667, 5], 'In this room', cType.onPlinth),
    T('objects', 'Objects in this room', 'caption', [20, 208, 121.667, 56], c.objects, { font: C.mono, size: 7.5, color: C.paper, lh: 1.7 }),
    cFolio(),
  ];
}

function cTextFrames(c: { rh: string; heading: string; author: string; body: string }): BookElement[] {
  return [
    cRH(c.rh),
    T('heading', 'Heading', 'heading', [20, 24, 185, 26], c.heading, cType.heading),
    T('author', 'Author', 'subheading', [20, 52, 121.667, 6], c.author, cType.kicker),
    RULE('rule', 'Heading rule', [20, 62, 185], C.ink, 0.2, 0.5),
    T('body', 'Body text (two columns)', 'body', [20, 68, 185, 196], c.body, { ...cType.body, cols: 2, gap: 5 }),
    cFolio(),
  ];
}

function cPairFrames(c: { rh: string; nos: [string, string]; titles: [string, string]; details: [string, string]; note: string }): BookElement[] {
  return [
    cRH(c.rh),
    T('t1', 'Object title, left', 'heading', [20, 24, 85, 16], c.titles[0], { ...cType.objTitle, size: 14 }),
    T('d1', 'Object details, left', 'caption', [20, 42, 85, 24], c.details[0], { ...cType.meta, lh: 1.55 }),
    ...cObject('o1', [27, 70, 71, 112], 'An object in the catalogue'),
    ...cPlinth('plinth1', [20, 182, 85, EC.H + 3 - 182], c.nos[0]),
    T('t2', 'Object title, right', 'heading', [120, 24, 85, 16], c.titles[1], { ...cType.objTitle, size: 14 }),
    T('d2', 'Object details, right', 'caption', [120, 42, 85, 24], c.details[1], { ...cType.meta, lh: 1.55 }),
    T('note', 'Note on the pair', 'body', [120, 70, 85, 40], c.note, { ...cType.body, size: 9.5 }),
    ...cObject('o2', [127, 116, 71, 88], 'An object in the catalogue'),
    ...cPlinth('plinth2', [120, 204, 85, EC.H + 3 - 204], c.nos[1]),
    cFolio(),
  ];
}

function buildCatalogue(): { pages: BookPage[]; masters: MasterPage[] } {
  const entryText =
    'Replace this with the catalogue entry: what the object is, who made it and for whom, and how it reached the lender. Describe one detail a visitor might miss.\n\n' +
    'Say why it is in this exhibition and what it shares with the objects around it. Note its condition and any repairs, and what they tell us about how it was used.\n\n' +
    'Cite your sources in the notes.\n\nAuthor initials';
  const values = ['Year or period', 'Material and technique', 'H × W × D in cm', 'Lent by Lender name', 'Inventory number'];
  const essay =
    'Replace this with the catalogue essay. Begin with the question the exhibition asks, and with one object that asks it well. Describe that object closely before widening out.\n\n' +
    'Then tell the story the rooms tell, in their order: where the objects came from, who made and used them, and how they were collected. Refer to objects by their catalogue numbers, so the reader can turn to them.\n\n' +
    'Say how the objects were chosen, and what was left out and why. A catalogue outlives its exhibition; readers years from now will want to know what the curators knew and what they could not borrow.\n\n' +
    'Set the objects in their time. Who could afford them, who made them and under what conditions, how they travelled, and how their meaning changed as they passed from one owner to the next. Draw on letters, inventories and sale records where they survive.\n\n' +
    'Say what is new: an attribution, a date, a connection between two collections that has not been made before, and the evidence for it. Say plainly where the evidence is thin.\n\n' +
    'Look again at the objects as things that were used: handled, worn, mended, carried. Wear and repair are evidence too, and a catalogue is often the only place they are recorded.\n\n' +
    'Say what the exhibition could not show: the objects too fragile to travel, the ones lost, the ones still to be found. A catalogue can hold what a room cannot.\n\n' +
    'End on the object you would send a visitor back to see again, and say why. Thank the lenders and the colleagues whose research the essay draws on, and give your sources in the notes.';
  const masters = [
    makeMaster(EC_ID, 'm_text', 'A — Essay page', 'two_column',
      'A heading, the author and a rule, then two columns of text.', C.paper,
      cTextFrames({ rh: 'Exhibition title', heading: 'Heading', author: 'Essay by Author name', body: 'Two columns of text. Replace with your own words.' })),
    makeMaster(EC_ID, 'm_entry', 'B — Catalogue entry', 'image_led',
      'One object standing on a petrol-blue plinth with its catalogue number, its record in ruled rows and the entry beside it.', C.paper,
      cEntryFrames({ rh: 'Exhibition title', no: '00', alt: 'An object in the catalogue', title: 'Object title', maker: 'Maker or culture, place', values, text: entryText })),
    makeMaster(EC_ID, 'm_room', 'C — Room opener', 'chapter_opener',
      'The room\'s number and title, its wall text and plan, standing on a plinth band that lists the objects in the room.', C.paper,
      cOpenerFrames({ rh: 'Exhibition title', kicker: 'Room', title: 'Room title', wall: 'The wall text for the room, in two or three sentences.', objects: 'Cat. 00  Object title' })),
    makeMaster(EC_ID, 'm_pair', 'D — Two objects', 'image_gallery',
      'Two objects on plinths of different heights, each with its title and details, and a note on the pair.', C.paper,
      cPairFrames({ rh: 'Exhibition title', nos: ['00', '00'], titles: ['Object title', 'Object title'], details: ['Maker, Year\nMedium\nH × W cm · Lent by Lender name', 'Maker, Year\nMedium\nH × W cm · Lent by Lender name'], note: 'A note on why the two are shown together.' })),
  ];
  const [mText, mEntry, mRoom, mPair] = masters;

  const checklist = Array.from({ length: 12 }, (_, i) =>
    `${String(i + 1).padStart(2, '0')}  Object title\nMaker or culture, Year\nMedium · H × W × D cm\nLent by Lender name`).join('\n\n');

  const pages = makePages(EC_ID, [
    {
      key: 'p01', label: 'Front cover', role: 'front_cover', bg: C.paper, chapterId: 'ch_front',
      els: [
        IMG('photo', 'Cover photograph', [-3, -3, EC.W + 6, 163], 'sculpture', { alt: 'A sculpture on a dark plinth in a white gallery', fx: 58, fy: 60 }),
        RECT('plinth', 'Plinth band', [-3, 160, EC.W + 6, EC.H + 3 - 160], C.petrol),
        T('kicker', 'Museum', 'subheading', [20, 172, 185, 6], 'An exhibition at Museum name', cType.onPlinth),
        T('title', 'Exhibition title', 'display', [20, 182, 185, 46], 'Exhibition\nTitle', { font: C.cardo, size: 40, color: C.paper, lh: 1.02 }),
        T('sub', 'Subtitle', 'subheading', [20, 232, 150, 14], 'Objects from Collection name', { font: C.cardo, size: 14, italic: true, color: C.pale, lh: 1.3 }),
        T('dates', 'Venue and dates', 'caption', [20, 260, 185, 6], 'City · Opening date – Closing date', cType.onPlinth),
      ],
    },
    {
      key: 'p02', label: 'Copyright', role: 'copyright', bg: C.paper, chapterId: 'ch_front',
      els: [
        T('colophon', 'Copyright and colophon', 'caption', [20, 176, 121.667, 90],
          'Exhibition Title: objects from Collection name\nPublished by Museum name on the occasion of the exhibition, City, Opening date – Closing date\n\nTexts © the authors. Photographs of the objects by Photographer name, courtesy of the lenders. All rights reserved.\n\nSet in Cardo and DM Mono.\nISBN to be added',
          { ...cType.caption, lh: 1.6, valign: 'bottom' }),
      ],
    },
    {
      key: 'p03', label: 'Title page', role: 'title_page', bg: C.paper, chapterId: 'ch_front',
      els: [
        T('kicker', 'Museum', 'subheading', [20, 80, 185, 6], 'Museum name', cType.kicker),
        T('title', 'Exhibition title', 'display', [20, 90, 185, 42], 'Exhibition Title', { font: C.cardo, size: 34, color: C.ink, lh: 1.05 }),
        T('sub', 'Subtitle', 'subheading', [20, 134, 150, 12], 'Objects from Collection name', { ...cType.objTitle, size: 14 }),
        T('editors', 'Editors', 'caption', [20, 154, 150, 12], 'Edited by Editor name\nWith essays by Author name and Author name', cType.meta),
        RECT('plinth', 'Plinth mark', [20, 230, 26.667, EC.H + 3 - 230], C.petrol),
      ],
    },
    {
      key: 'p04', label: 'Contents', role: 'table_of_contents', bg: C.paper, chapterId: 'ch_front',
      els: [
        cRH('Exhibition title'),
        T('heading', 'Heading', 'heading', [20, 24, 185, 26], 'Contents', cType.heading),
        RULE('rule', 'Heading rule', [20, 62, 185], C.ink, 0.2, 0.5),
        T('entries', 'Contents entries', 'body', [20, 70, 121.667, 110],
          'Foreword\nEssay title\nIn their words\nThe exhibition rooms\nRoom 1: Room title\nRoom 2: Room title\nChecklist of the exhibition\nLenders and acknowledgements',
          { font: C.cardo, size: 14, color: C.ink, lh: 1.8 }),
        T('numbers', 'Contents page numbers', 'caption', [146.667, 70, 58.333, 110], '5\n6\n7\n8\n9\n14\n16\n17',
          { font: C.cardo, size: 14, color: C.muted, lh: 1.8, align: 'right' }),
        T('note', 'Note on numbering', 'caption', [20, 190, 121.667, 12], 'Objects are numbered as in the exhibition. Dimensions are height before width before depth.', cType.caption),
        cFolio(),
      ],
    },
    {
      key: 'p05', label: 'Foreword', role: 'foreword', bg: C.paper, chapterId: 'ch_front', master: mText,
      els: cTextFrames({
        rh: 'Foreword',
        heading: 'Foreword',
        author: 'Director name, Director, Museum name',
        body:
          'Replace this with the director\'s foreword. Say why the museum is showing these objects now, what visitors will see that they could not see before and who made it possible.\n\n' +
          'Say a word about how the exhibition began: a question from a curator, a gift to the collection, a loan that made the rest possible. Readers like to know how an exhibition came to be.\n\n' +
          'Thank the lenders by name, first and most warmly: without them there is no exhibition. Then thank the curators, the conservators who prepared the objects, the registrars who moved them safely, the designers of the rooms and the funders.\n\n' +
          'A foreword is mostly thanks; keep the argument for the essay that follows. If the exhibition travels, name the other venues and their dates.\n\n' +
          'Say who the exhibition is for. If there are rooms or tours for children, for schools, for visitors who cannot see or hear well, say so here.\n\n' +
          'Close with an invitation: to the exhibition, to the talks and events around it, and to the collection itself, much of which can be seen all year.',
      }),
    },
    {
      key: 'p06', label: 'Essay', role: 'two_column', bg: C.paper, chapterId: 'ch_essays', master: mText,
      els: cTextFrames({ rh: 'Essay', heading: 'Essay title', author: 'Essay by Author name', body: essay }),
    },
    {
      key: 'p07', label: 'In their words', role: 'quote_page', bg: C.paper, chapterId: 'ch_essays',
      els: [
        cRH('Essay'),
        IMG('photo', 'Installation photograph', [20, 24, 185, 120], 'pavilion', { alt: 'A long gallery of stone and timber', fx: 45, fy: 50 }),
        T('caption', 'Photograph caption', 'caption', [20, 147, 121.667, 10], 'Installation view. Replace with a view of the rooms and its date.', cType.caption),
        T('quote', 'Quote', 'quote', [20, 166, 160, 50], '“A line from a maker, a lender or a curator about one object in the exhibition, set large.”',
          { font: C.cardo, size: 24, italic: true, color: C.ink, lh: 1.25 }),
        RULE('qrule', 'Quote rule', [20, 221, 24], C.petrol, 0.4),
        T('attrib', 'Attribution', 'caption', [20, 225, 121.667, 6], 'Name, on Cat. 01', cType.kicker),
        cFolio(),
      ],
    },
    {
      key: 'p08', label: 'The exhibition rooms', role: 'image_led', bg: C.paper, chapterId: 'ch_essays',
      els: [
        cRH('The exhibition'),
        T('heading', 'Heading', 'heading', [20, 24, 185, 26], 'The exhibition rooms', cType.heading),
        ...EMPTY('plan', DRAWING_FRAME_NAME, [20, 56, 185, 146], C.stone, 'Plan of the exhibition rooms'),
        T('key', 'Key to the rooms (three columns)', 'caption', [20, 208, 185, 48],
          'Room 1  Room title\nCat. 01–04\n\nRoom 2  Room title\nCat. 05–08\n\nEntrance and exit\nShop, café, lifts',
          { ...cType.meta, cols: 3, gap: 5, lh: 1.55 }),
        cFolio(),
      ],
    },
    {
      key: 'p09', label: 'Room 1', role: 'chapter_opener', bg: C.paper, chapterId: 'ch_room1', master: mRoom,
      els: cOpenerFrames({
        rh: 'Room 1',
        kicker: 'Room 1',
        title: 'Room title',
        wall: 'The wall text for the first room: what the visitor is looking at and why it is here. Keep it to the length a visitor reads standing, three or four sentences, and to words a visitor of any age can follow. Replace with your own.',
        objects: 'Cat. 01  Object title\nCat. 02  Object title\nCat. 03  Object title\nCat. 04  Object title',
      }),
    },
    {
      key: 'p10', label: 'Cat. 01', role: 'image_led', bg: C.paper, chapterId: 'ch_room1', master: mEntry,
      els: cEntryFrames({ rh: 'Room 1', no: '01', alt: 'Catalogue 01: an object', title: 'Object title', maker: 'Maker or culture, place', values, text: entryText }),
    },
    {
      key: 'p11', label: 'Cat. 02', role: 'image_led', bg: C.paper, chapterId: 'ch_room1', master: mEntry,
      els: cEntryFrames({ rh: 'Room 1', no: '02', alt: 'Catalogue 02: an object', title: 'Object title', maker: 'Maker or culture, place', values, text: entryText }),
    },
    {
      key: 'p12', label: 'Cat. 03–04', role: 'image_gallery', bg: C.paper, chapterId: 'ch_room1', master: mPair,
      els: cPairFrames({
        rh: 'Room 1', nos: ['03', '04'], titles: ['Object title', 'Object title'],
        details: ['Maker, Year\nMedium\nH × W cm · Lent by Lender name', 'Maker, Year\nMedium\nH × W cm · Lent by Lender name'],
        note: 'A short note on why these two objects are shown side by side. Replace with your own.',
      }),
    },
    {
      key: 'p13', label: 'Installation view', role: 'full_bleed_image', bg: C.paper, chapterId: 'ch_room1',
      els: [IMG('photo', 'Full-bleed photograph', [-3, -3, EC.W + 6, EC.H + 6], 'interior', { alt: 'A room with tall arched windows and soft daylight', fx: 50, fy: 60 })],
    },
    {
      key: 'p14', label: 'Room 2', role: 'chapter_opener', bg: C.paper, chapterId: 'ch_room2', master: mRoom,
      els: cOpenerFrames({
        rh: 'Room 2',
        kicker: 'Room 2',
        title: 'Room title',
        wall: 'The wall text for the second room. Say what changes from the first room: a new century, a new maker, a new use for the same kind of object. Point to the one thing the visitor should look for. Replace with your own.',
        objects: 'Cat. 05  Object title\nCat. 06  Object title\nCat. 07  Object title\nCat. 08  Object title',
      }),
    },
    {
      key: 'p15', label: 'Cat. 05', role: 'image_led', bg: C.paper, chapterId: 'ch_room2', master: mEntry,
      els: cEntryFrames({ rh: 'Room 2', no: '05', alt: 'Catalogue 05: an object', title: 'Object title', maker: 'Maker or culture, place', values, text: entryText }),
    },
    {
      key: 'p16', label: 'Checklist', role: 'three_column', bg: C.paper, chapterId: 'ch_back',
      els: [
        cRH('Checklist'),
        T('heading', 'Heading', 'heading', [20, 24, 185, 26], 'Checklist of the exhibition', cType.heading),
        RULE('rule', 'Heading rule', [20, 62, 185], C.ink, 0.2, 0.5),
        T('list', 'Checklist (two columns)', 'caption', [20, 68, 185, 196], checklist, { font: C.mono, size: 7.5, color: C.ink, lh: 1.6, cols: 2, gap: 5 }),
        cFolio(),
      ],
    },
    {
      key: 'p17', label: 'Lenders and acknowledgements', role: 'acknowledgements', bg: C.paper, chapterId: 'ch_back',
      els: [
        cRH('Lenders'),
        T('heading', 'Heading', 'heading', [20, 24, 185, 26], 'Lenders and acknowledgements', cType.heading),
        RULE('rule', 'Heading rule', [20, 62, 185], C.ink, 0.2, 0.5),
        T('lenders_label', 'Lenders label', 'subheading', [20, 68, 90, 6], 'Lenders', cType.kicker),
        T('lenders', 'Lenders', 'body', [20, 76, 90, 150],
          'Lender name, City\nLender name, City\nLender name, City\nMuseum name, City\nMuseum name, City\nCollection name, City\nCollection name, City\nFoundation name, City\nLibrary or archive name, City\nPrivate collections, and lenders who wish to remain anonymous',
          { ...cType.body, lh: 1.7 }),
        T('thanks_label', 'Acknowledgements label', 'subheading', [CRX, 68, CRW, 6], 'Acknowledgements', cType.kicker),
        T('thanks', 'Acknowledgements', 'body', [CRX, 76, CRW, 150],
          'Replace this with thanks to everyone who made the exhibition: the curators and researchers; the conservators who prepared the objects; the registrars and couriers who moved them safely; the designers of the rooms, the graphics and this catalogue; the technicians who built and lit the rooms; and the visitor team who will welcome everyone through the doors.\n\n' +
          'Thank the funders and partners who supported the exhibition and its programme of talks and events, and the colleagues at other museums who shared their research and their stores.\n\n' +
          'Name the people, not only their departments, wherever they agree to it.',
          { ...cType.body, size: 10 }),
        T('credits', 'Photo credits', 'caption', [20, 236, 185, 24], 'Photographs of the objects by Photographer name, courtesy of the lenders. Installation views by Photographer name.', cType.caption),
        cFolio(),
      ],
    },
    {
      key: 'p18', label: 'Back cover', role: 'back_cover', bg: C.paper, chapterId: 'ch_back',
      els: [
        T('title', 'Exhibition title', 'heading', [20, 36, 185, 14], 'Exhibition Title', { ...cType.heading, size: 18 }),
        T('blurb', 'Back cover text', 'body', [20, 56, 121.667, 40],
          'The catalogue of the exhibition at Museum name: every object with its full record, essays by Author name and Author name, and the plans of the rooms.',
          { ...cType.body, size: 12 }),
        RECT('plinth', 'Plinth band', [-3, 200, EC.W + 6, EC.H + 3 - 200], C.petrol),
        T('museum', 'Museum and address', 'caption', [20, 212, 120, 20], 'Museum name\nAddress line, City\nWebsite address', { ...cType.onPlinth, lh: 1.6 }),
        RECT('barcode', 'Barcode area', [155, 230, 50, 28], WHITE),
        T('barcode_note', 'Barcode note', 'caption', [155, 241, 50, 6], 'ISBN barcode', { ...cType.caption, align: 'center' }),
      ],
    },
  ]);
  return { pages, masters };
}

const CATALOGUE: PremiumSpec = {
  id: EC_ID,
  name: 'Exhibition Catalogue',
  category: CATEGORY,
  description:
    'A museum or exhibition catalogue: numbered entries with each object on a petrol-blue plinth and its full record (date, medium, dimensions, lender), essays, room openers with wall text and plans, a checklist and lenders.',
  tagline: 'Numbered entries, every object standing on a petrol-blue plinth beside its record.',
  signature: 'Every object stands on a plinth: a petrol-blue block rising from the foot of the page with its catalogue number cut into it in white.',
  tags: ['museum', 'exhibition', 'catalogue', 'objects', 'collection', 'premium'],
  documentKind: 'book',
  coverImage: PREMIUM_PHOTOS.sculpture.url,
  dimensions: dims(EC.W, EC.H, { top: 18, bottom: 22, inner: 20, outer: 20 }, 6, 5, 4.8, 'Exhibition Catalogue 225 × 285'),
  designSystem: designSystem({
    name: 'Exhibition Catalogue',
    paper: C.paper,
    surface: C.surface,
    ink: C.ink,
    mutedInk: C.muted,
    accent: C.petrol,
    secondary: C.stone,
    extra: [C.pale, WHITE],
    display: C.cardo,
    heading: C.cardo,
    body: C.cardo,
    caption: C.mono,
    quote: C.cardo,
    numerical: C.mono,
    scale: { displayPt: 40, headingPt: 26, subheadingPt: 7.5, bodyPt: 10.5, captionPt: 7, quotePt: 22, folioPt: 7.5 },
    minBodyPt: 9.5,
    baselineMm: 4.8,
    margins: { top: 18, bottom: 22, inner: 20, outer: 20 },
    columns: 6,
    gutterMm: 5,
  }),
  chapters: [
    { id: 'ch_front', number: 1, title: 'Front matter', subtitle: 'Cover, title, contents and foreword', orderIndex: 0 },
    { id: 'ch_essays', number: 2, title: 'Essay and the rooms', orderIndex: 1 },
    { id: 'ch_room1', number: 3, title: 'Room 1: Room title', orderIndex: 2 },
    { id: 'ch_room2', number: 4, title: 'Room 2: Room title', orderIndex: 3 },
    { id: 'ch_back', number: 5, title: 'Checklist and lenders', orderIndex: 4 },
  ],
  print: { bindingType: 'perfect', paperStockName: '150 gsm silk', coverBoardCaliperMm: 0, exportSpreads: true },
  showcase: [[0], [9, 10], [11, 12]],
  build: buildCatalogue,
};

/* =====================================================================================================================
   5  DOCUMENTARY HISTORY — 190 × 260 mm. Old Standard TT (the face of printed records and gazettes) for the text,
      Source Sans 3 for the apparatus, Inconsolata for archive references, on cool paper with red-tape red. The one
      move: every document and archive photograph carries an archivist's colour and scale strip beneath it — grey and
      colour patches and a five-centimetre scale bar — as records are photographed for an archive. Sidenotes sit
      beside the text; notes and the index close the book.
   ===================================================================================================================== */

const DH_ID = 'tpl_premium_documentary_history';
const DH = { W: 190, H: 260 };
const H = {
  paper: '#F4F4F1',
  surface: '#E4E5E1',
  board: '#C8CDD0',
  ink: '#1D1C1A',
  muted: '#5F5E59',
  red: '#A6322B',
  night: '#26304A',
  pale: '#D9DCE3',
  old: 'Old Standard TT',
  sans: 'Source Sans 3',
  mono: 'Inconsolata',
};
const HMAIN = 106.6; // seven of the ten columns
const HSIDE_X = 128.6; // the sidenote column: the last three
const HSIDE = 43.4;
const PATCHES = ['#FFFFFF', '#C9C9C9', '#939393', '#5C5C5C', '#262626', '#B3392F', '#E0B43C', '#4E7B4C', '#2F5C8A', '#7B5A8E'];

const hType = {
  rh: { font: H.sans, size: 7.5, color: H.muted, ls: 0.1, upper: true, valign: 'middle', lh: 1.2 } as TextOpts,
  folio: { font: H.old, size: 9, color: H.ink, align: 'center', valign: 'middle', lh: 1.2 } as TextOpts,
  kicker: { font: H.sans, size: 7.5, weight: 600, color: H.red, ls: 0.1, upper: true, lh: 1.3 } as TextOpts,
  heading: { font: H.old, size: 22, color: H.ink, lh: 1.15 } as TextOpts,
  body: { font: H.old, size: 9.5, color: H.ink, lh: 1.55 } as TextOpts,
  side: { font: H.sans, size: 7.5, color: H.muted, lh: 1.45 } as TextOpts,
  caption: { font: H.sans, size: 7.5, color: H.muted, lh: 1.45 } as TextOpts,
  ref: { font: H.mono, size: 8, color: H.ink, lh: 1.5 } as TextOpts,
  label: { font: H.sans, size: 7, weight: 600, color: H.muted, ls: 0.1, upper: true, lh: 1.2 } as TextOpts,
};

const hRH = (text: string) => RH('rh', [18, 9, 120, 5], text, hType.rh);
const hFolio = () => FOLIO([80, 243, 30, 5], hType.folio);

/** an archivist's colour and scale strip: ten patches the width of the document, a 5 cm bar and its note */
function hStrip(key: string, x: number, y: number, w: number, noteColor = H.muted): BookElement[] {
  const pw = w / PATCHES.length;
  const out: BookElement[] = [RECT(`${key}_edge`, 'Colour reference edge', [x - 0.3, y - 0.3, w + 0.6, 5.6], H.ink)];
  PATCHES.forEach((c, i) => out.push(RECT(`${key}_p${i + 1}`, `Colour reference patch ${i + 1}`, [x + i * pw, y, pw, 5], c)));
  out.push(RECT(`${key}_bar`, 'Scale bar', [x, y + 7, 50, 1.8], H.ink));
  [1, 3].forEach((k) => out.push(RECT(`${key}_bar${k}`, 'Scale bar segment', [x + k * 10 + 0.25, y + 7.25, 9.5, 1.3], H.paper)));
  out.push(T(`${key}_note`, 'Scale note', 'caption', [x + 52.5, y + 5.8, 14, 4.4], '0–5 cm', { font: H.mono, size: 7, color: noteColor, lh: 1.1, valign: 'middle' }));
  return out;
}

function hTextFrames(c: { rh: string; heading: string; body: string; side: string }): BookElement[] {
  return [
    hRH(c.rh),
    T('heading', 'Heading', 'heading', [18, 22, HMAIN, 24], c.heading, hType.heading),
    T('body', 'Body text', 'body', [18, 52, HMAIN, 178], c.body, hType.body),
    RULE('srule', 'Sidenote rule', [HSIDE_X, 52, HSIDE], H.red, 0.3),
    T('side', 'Sidenotes', 'caption', [HSIDE_X, 56, HSIDE, 150], c.side, hType.side),
    hFolio(),
  ];
}

function hDocFrames(c: { rh: string; label: string; title: string; ref: string; transcript: string; alt: string }): BookElement[] {
  return [
    hRH(c.rh),
    ...EMPTY('doc', 'Document — drop a photo here', [18, 22, HMAIN, 138], H.board, c.alt),
    ...hStrip('scale', 18, 164, HMAIN),
    T('label', 'Document number', 'subheading', [HSIDE_X, 22, HSIDE, 6], c.label, hType.kicker),
    T('title', 'Document title', 'heading', [HSIDE_X, 30, HSIDE, 36], c.title, { font: H.old, size: 12, italic: true, color: H.ink, lh: 1.3 }),
    RULE('refrule', 'Reference rule', [HSIDE_X, 70, HSIDE], H.ink, 0.2, 0.5),
    T('ref', 'Archive reference', 'caption', [HSIDE_X, 74, HSIDE, 56], c.ref, hType.ref),
    T('tlabel', 'Transcription label', 'subheading', [18, 182, 60, 5], 'Transcription', hType.label),
    T('transcript', 'Transcription (two columns)', 'body', [18, 189, 154, 41], c.transcript, { font: H.old, size: 9, color: H.ink, lh: 1.5, cols: 2, gap: 4 }),
    hFolio(),
  ];
}

function hOpenerFrames(c: { photo: PremiumPhotoKey; fx: number; fy: number; alt: string; kicker: string; title: string; years: string; intro: string }): BookElement[] {
  return [
    IMG('photo', 'Archive photograph', [-3, -3, DH.W + 6, 130], c.photo, { alt: c.alt, fx: c.fx, fy: c.fy, gray: true }),
    ...hStrip('scale', 18, 131, 100),
    T('kicker', 'Part number', 'subheading', [18, 148, 154, 6], c.kicker, hType.kicker),
    T('title', 'Part title', 'display', [18, 156, 154, 30], c.title, { font: H.old, size: 30, color: H.ink, lh: 1.05 }),
    T('years', 'Years covered', 'subheading', [18, 188, 154, 8], c.years, { font: H.old, size: 13, italic: true, color: H.muted, lh: 1.2 }),
    T('intro', 'Part introduction', 'body', [18, 200, HMAIN, 30], c.intro, hType.body),
    hFolio(),
  ];
}

function hArchiveFrames(c: { rh: string; heading: string; cap1: string; cap2: string; note: string }): BookElement[] {
  return [
    hRH(c.rh),
    T('heading', 'Heading', 'heading', [18, 22, 154, 14], c.heading, hType.heading),
    IMG('a1', 'Archive photograph 1', [18, 40, 90.8, 116], 'stair', { alt: 'A spiral stair under an oculus', fx: 50, fy: 40, gray: true }),
    IMG('a2', 'Archive photograph 2', [112.8, 40, 59.2, 76], 'pavilion', { alt: 'Light through timber slats', fx: 80, fy: 50, gray: true }),
    ...hStrip('scale2', 112.8, 119, 59.2),
    T('cap2', 'Caption, photograph 2', 'caption', [112.8, 132, 59.2, 24], c.cap2, { ...hType.caption, valign: 'bottom' }),
    ...hStrip('scale', 18, 159, 90.8),
    T('cap1', 'Caption, photograph 1', 'caption', [18, 172, 154, 14], c.cap1, hType.caption),
    T('note', 'About the photographs', 'body', [18, 194, HMAIN, 36], c.note, hType.body),
    hFolio(),
  ];
}

function hColumnsFrames(c: { rh: string; heading: string; intro: string; text: string }): BookElement[] {
  return [
    hRH(c.rh),
    T('heading', 'Heading', 'heading', [18, 22, 154, 14], c.heading, hType.heading),
    T('intro', 'Introduction', 'subheading', [18, 40, HMAIN, 12], c.intro, { font: H.old, size: 10.5, italic: true, color: H.ink, lh: 1.4 }),
    T('text', 'Notes or index (three columns)', 'body', [18, 58, 154, 172], c.text, { font: H.sans, size: 7.5, color: H.ink, lh: 1.5, cols: 3, gap: 4 }),
    hFolio(),
  ];
}

function buildDocumentary(): { pages: BookPage[]; masters: MasterPage[] } {
  const side =
    '1  A sidenote sits beside the line it explains: the source of a quotation, a date, a name.\n\n2  Give the archive reference in full, as in the notes at the back.\n\n3  Keep each note to two or three lines.\n\n' +
    '4  Use a sidenote to point to a document reproduced elsewhere in the book, by its number.\n\n5  Longer notes belong in the sources and notes at the back.';
  const ref = 'Ref. Collection / Series / Item\nDate: Day Month Year\nForm: letter, 2 pages\nLanguage: Language\nArchive name, City';
  const transcript =
    'Replace this with a transcription of the document, line for line, keeping its spelling and punctuation. Mark words you cannot read [illegible] and your own additions in square brackets.\n\n' +
    'Give a translation after it if the document is in another language, and say who made it.';
  const notes = Array.from({ length: 24 }, (_, i) =>
    `${i + 1}  Author name, Title of the source (Publisher or archive, Year), page. Archive reference where there is one.`).join('\n\n');
  /* a sample index: generic headwords grouped by letter, each with sample page numbers */
  const indexHeads = [
    ['Archive', 'Assembly'], ['Bridge', 'Building'], ['Canal', 'Census', 'City'], ['Court'], ['Document', 'District'], ['Estate', 'Event'],
    ['Family', 'Ferry', 'Fort'], ['Garden', 'Guild'], ['Harbour', 'House'], ['Institution'], ['Journal'], ['Lake', 'Letter', 'Library'],
    ['Map', 'Market', 'Mill'], ['Office', 'Organisation'], ['Palace', 'Person', 'Photograph', 'Place'], ['Railway', 'Record', 'Region', 'River', 'Road'],
    ['School', 'Street', 'Subject', 'Survey'], ['Testimony', 'Town'], ['Village'],
  ];
  let n = 0;
  const index = indexHeads
    .map((group) => group.map((head) => { n += 1; return `${head} name, ${5 + (n * 7) % 12}, ${8 + (n * 5) % 10}`; }).join('\n'))
    .join('\n\n');
  const masters = [
    makeMaster(DH_ID, 'm_text', 'A — Text with sidenotes', 'editorial_text',
      'A heading and one column of text, its sidenotes beside it in the outer column under a red rule.', H.paper,
      hTextFrames({ rh: 'Documentary History', heading: 'Heading', body: 'One column of text. Replace with your own words.', side })),
    makeMaster(DH_ID, 'm_document', 'B — Document', 'image_led',
      'A document on archive board with the colour and scale strip beneath it, its number, title and reference beside it, and its transcription below.', H.paper,
      hDocFrames({ rh: 'Documentary History', label: 'Document', title: 'Title or first line of the document', ref, transcript, alt: 'A document from the archive' })),
    makeMaster(DH_ID, 'm_part', 'C — Part opener', 'chapter_opener',
      'An archive photograph across the top with its colour and scale strip, then the part\'s number, title, years and introduction.', H.paper,
      hOpenerFrames({ photo: 'courtyard', fx: 50, fy: 60, alt: 'An archive photograph', kicker: 'Part', title: 'Part title', years: 'Year to Year', intro: 'Two or three sentences that introduce the part.' })),
    makeMaster(DH_ID, 'm_archive', 'D — Archive photographs', 'image_gallery',
      'Two archive photographs in black and white, the strip under the larger, captions and a note on the photographs.', H.paper,
      hArchiveFrames({ rh: 'Documentary History', heading: 'From the archive', cap1: 'Caption with the date and the archive reference.', cap2: 'Caption with the date and the archive reference.', note: 'A note on the photographs.' })),
    makeMaster(DH_ID, 'm_columns', 'E — Notes and index', 'three_column',
      'A heading and a line of introduction over three columns of notes, sources or index entries.', H.paper,
      hColumnsFrames({ rh: 'Documentary History', heading: 'Heading', intro: 'A line of introduction.', text: notes })),
  ];
  const [mText, mDoc, mPart, mArchive, mColumns] = masters;

  const timelineRows: Array<[string, string]> = [
    ['Year', 'The earliest record'], ['Year', 'A first settlement'], ['Year', 'The first map'], ['Year', 'A change of rule'],
    ['Year', 'A flood, a fire or a war'], ['Year', 'The new road'], ['Year', 'A new beginning'], ['Year', 'This book'],
  ];
  const docPair = (i: number, x: number, n: string): BookElement[] => [
    ...EMPTY(`doc${i}`, 'Document — drop a photo here', [x, 22, 75, 100], H.board, `Document ${n} from the archive`),
    ...hStrip(`scale${i}`, x, 126, 75),
    T(`doc${i}_label`, `Document ${n} number`, 'subheading', [x, 140, 75, 6], `Document ${n}`, hType.kicker),
    T(`doc${i}_title`, `Document ${n} title`, 'heading', [x, 147, 75, 14], 'Title or first line of the document', { font: H.old, size: 11, italic: true, color: H.ink, lh: 1.3 }),
    T(`doc${i}_ref`, `Document ${n} reference`, 'caption', [x, 163, 75, 16], 'Ref. Collection / Series / Item\nDay Month Year', hType.ref),
  ];

  const pages = makePages(DH_ID, [
    {
      key: 'p01', label: 'Front cover', role: 'front_cover', bg: H.night, chapterId: 'ch_front',
      els: [
        T('kicker', 'Publisher', 'subheading', [18, 14, 154, 6], 'Organisation name', { ...hType.kicker, color: H.pale }),
        IMG('photo', 'Cover archive photograph', [30, 28, 130, 150], 'doorway', { alt: 'An open doorway onto a garden, in black and white', fx: 50, fy: 48, gray: true }),
        ...hStrip('scale', 30, 182, 100, H.pale),
        T('title', 'Book title', 'display', [18, 200, 154, 16], 'The Record', { font: H.old, size: 32, color: H.paper, lh: 1.05 }),
        T('sub', 'Subtitle', 'subheading', [18, 219, 154, 16], 'A documentary history of Subject name, Year to Year', { font: H.old, size: 12, italic: true, color: H.pale, lh: 1.35 }),
      ],
    },
    {
      key: 'p02', label: 'Copyright', role: 'copyright', bg: H.paper, chapterId: 'ch_front',
      els: [
        T('colophon', 'Copyright and colophon', 'caption', [18, 164, HMAIN, 66],
          'The Record: a documentary history of Subject name, Year to Year\nPublished by Organisation name, City\n\nText © the authors. Documents and photographs from the archive of Organisation name and the archives named in the notes; new photography by Photographer name. All rights reserved.\n\nSet in Old Standard TT, Source Sans 3 and Inconsolata.\nISBN to be added',
          { ...hType.caption, size: 7, lh: 1.6, valign: 'bottom' }),
      ],
    },
    {
      key: 'p03', label: 'Title page', role: 'title_page', bg: H.paper, chapterId: 'ch_front',
      els: [
        T('kicker', 'Publisher', 'subheading', [18, 60, 154, 6], 'Organisation name', hType.kicker),
        T('title', 'Book title', 'display', [18, 70, 154, 20], 'The Record', { font: H.old, size: 36, color: H.ink, lh: 1.05 }),
        T('sub', 'Subtitle', 'subheading', [18, 94, 154, 16], 'A documentary history of Subject name, Year to Year', { font: H.old, size: 13, italic: true, color: H.ink, lh: 1.35 }),
        ...hStrip('scale', 18, 118, 60),
        T('editors', 'Authors', 'caption', [18, 140, 154, 12], 'Written and edited by Author name\nWith documents from Archive name', { ...hType.caption, color: H.ink }),
      ],
    },
    {
      key: 'p04', label: 'Contents', role: 'table_of_contents', bg: H.paper, chapterId: 'ch_front',
      els: [
        hRH('Documentary History'),
        T('heading', 'Heading', 'heading', [18, 22, 154, 14], 'Contents', hType.heading),
        T('entries', 'Contents entries', 'body', [18, 46, 120, 110],
          'Introduction\nA timeline\nPart one: Part title\nThe first documents\nFrom the archive\nPart two: Part title\nTestimony\nSources and notes\nIndex',
          { font: H.old, size: 12, color: H.ink, lh: 1.9 }),
        T('numbers', 'Contents page numbers', 'caption', [138, 46, 34, 110], '5\n6\n7\n9\n10\n12\n14\n16\n17',
          { font: H.old, size: 12, color: H.red, lh: 1.9, align: 'right' }),
        hFolio(),
      ],
    },
    {
      key: 'p05', label: 'Introduction', role: 'introduction', bg: H.paper, chapterId: 'ch_front', master: mText,
      els: hTextFrames({
        rh: 'Introduction',
        heading: 'Introduction',
        body:
          'Replace this with the introduction. Say what this history covers, which years and places, and why it is told through documents: what the records can show that memory alone cannot, and what they leave out [1].\n\n' +
          'Describe the archives you worked in and the people who helped you read them. Say how the documents were chosen, how they are reproduced and how the transcriptions were made [2].\n\n' +
          'A documentary history is only as good as its sources. Say which archives were closed to you, which records were lost and which survive only in copies, so the reader knows the shape of the gaps [4].\n\n' +
          'Every document in the book is shown with an archivist\'s colour and scale strip beneath it, as it would be photographed for the archive, so the reader can judge its size and its colour.\n\n' +
          'Close with what you hope readers will do with the record: question it, add to it, and look after the papers that survive [3].',
        side,
      }),
    },
    {
      key: 'p06', label: 'A timeline', role: 'timeline', bg: H.paper, chapterId: 'ch_front',
      els: [
        hRH('A timeline'),
        T('heading', 'Heading', 'heading', [18, 22, 154, 14], 'A timeline', hType.heading),
        T('stand', 'Standfirst', 'subheading', [18, 40, 140, 10], 'The dates the documents in this book turn on. Replace each with your own.', { font: H.old, size: 10.5, italic: true, color: H.ink, lh: 1.4 }),
        ...timelineRows.flatMap(([year, title], i) => {
          const y = 56 + 21 * i;
          return [
            RULE(`row${i + 1}`, 'Timeline rule', [18, y, 154], H.ink, 0.2, 0.45),
            T(`year${i + 1}`, `Date ${i + 1}`, 'heading', [18, y + 3, 30, 8], year, { font: H.old, size: 15, color: H.red, lh: 1.1 }),
            T(`event${i + 1}`, `Event ${i + 1}`, 'subheading', [52, y + 3, 120, 6], title, { font: H.sans, size: 8.5, weight: 600, color: H.ink, lh: 1.3 }),
            T(`text${i + 1}`, `Event ${i + 1} text`, 'body', [52, y + 9.5, 120, 10], 'One sentence on what happened and which document records it.', { ...hType.body, size: 9, lh: 1.4 }),
          ];
        }),
        hFolio(),
      ],
    },
    {
      key: 'p07', label: 'Part one', role: 'chapter_opener', bg: H.paper, chapterId: 'ch_part1', master: mPart,
      els: hOpenerFrames({
        photo: 'courtyard', fx: 50, fy: 60, alt: 'A stone courtyard and pool, in black and white',
        kicker: 'Part one',
        title: 'Part title',
        years: 'Year to Year',
        intro: 'The years this part covers and the documents that tell them. Replace with two or three sentences of your own.',
      }),
    },
    {
      key: 'p08', label: 'Document 1', role: 'image_led', bg: H.paper, chapterId: 'ch_part1', master: mDoc,
      els: hDocFrames({ rh: 'Part one', label: 'Document 1', title: 'Title or first line of the document', ref, transcript, alt: 'Document 1 from the archive' }),
    },
    {
      key: 'p09', label: 'The first documents', role: 'two_column', bg: H.paper, chapterId: 'ch_part1', master: mText,
      els: hTextFrames({
        rh: 'Part one',
        heading: 'The first documents',
        body:
          'Replace this with the chapter. Begin with the document on the facing page: who wrote it, to whom and why, and what it tells us that nothing else does [1].\n\n' +
          'Set it beside the other records of the same years: registers, maps, letters, photographs. Say where they agree and where they do not, and which you trust more [2].\n\n' +
          'Describe the document as an object too: its paper, its seals and stamps, the hands that wrote on it, the folds that show how it was kept. The colour and scale strip beneath each reproduction lets the reader judge its size [4].\n\n' +
          'Quote the documents in their own words, and give every quotation its reference in the sidenotes. Where a record is missing, say so, and say what might have happened to it [3].\n\n' +
          'Close the chapter on what the documents leave unsaid, and on how the next part picks up the story [5].',
        side,
      }),
    },
    {
      key: 'p10', label: 'From the archive', role: 'image_gallery', bg: H.paper, chapterId: 'ch_part1', master: mArchive,
      els: hArchiveFrames({
        rh: 'Part one',
        heading: 'From the archive',
        cap1: 'The stair hall, about Year. Archive name, Ref. Collection / Series / Item. Replace with your own photograph and reference.',
        cap2: 'Light through the slats, Year. Archive name, Ref. Collection / Series / Item.',
        note: 'Say who took these photographs, for what purpose and how they reached the archive. Note anything that has been retouched.',
      }),
    },
    {
      key: 'p11', label: 'Full-bleed archive photograph', role: 'full_bleed_image', bg: H.paper, chapterId: 'ch_part1',
      els: [IMG('photo', 'Full-bleed archive photograph', [-3, -3, DH.W + 6, DH.H + 6], 'alpine', { alt: 'A stone hut on a ridge above the clouds, in black and white', fx: 30, fy: 50, gray: true })],
    },
    {
      key: 'p12', label: 'Part two', role: 'chapter_opener', bg: H.paper, chapterId: 'ch_part2', master: mPart,
      els: hOpenerFrames({
        photo: 'sanctuary', fx: 50, fy: 58, alt: 'A pavilion among tall trees, in black and white',
        kicker: 'Part two',
        title: 'Part title',
        years: 'Year to Year',
        intro: 'The years this part covers and the documents that tell them. Replace with two or three sentences of your own.',
      }),
    },
    {
      key: 'p13', label: 'Documents 2 and 3', role: 'image_gallery', bg: H.paper, chapterId: 'ch_part2',
      els: [
        hRH('Part two'),
        ...docPair(2, 18, '2'),
        ...docPair(3, 97, '3'),
        T('text', 'Note on the documents (two columns)', 'body', [18, 186, 154, 44],
          'Say why these two documents are shown together: a letter and its reply, a plan and the building as built, two accounts of one day. Point out where they agree and where they do not, and which detail the reader should look for in each. Replace with your own note, and give both archive references in full in the notes.',
          { ...hType.body, size: 9, cols: 2, gap: 4 }),
        hFolio(),
      ],
    },
    {
      key: 'p14', label: 'Testimony', role: 'quote_page', bg: H.paper, chapterId: 'ch_part2',
      els: [
        hRH('Testimony'),
        T('quote', 'Quote', 'quote', [18, 36, 140, 92], '“A sentence from someone who was there, in their own words, as it was recorded.”',
          { font: H.old, size: 20, italic: true, color: H.ink, lh: 1.35, valign: 'bottom' }),
        RULE('rule', 'Quote rule', [18, 134, 24], H.red, 0.4),
        T('attrib', 'Attribution', 'caption', [18, 138, 140, 14], 'Speaker name, recorded Day Month Year\nOral history, Ref. Collection / Item', { ...hType.ref, color: H.muted }),
        hFolio(),
      ],
    },
    {
      key: 'p15', label: 'Document 4', role: 'image_led', bg: H.paper, chapterId: 'ch_part2', master: mDoc,
      els: hDocFrames({ rh: 'Part two', label: 'Document 4', title: 'Title or first line of the document', ref, transcript, alt: 'Document 4 from the archive' }),
    },
    {
      key: 'p16', label: 'Sources and notes', role: 'three_column', bg: H.paper, chapterId: 'ch_back', master: mColumns,
      els: hColumnsFrames({ rh: 'Sources and notes', heading: 'Sources and notes', intro: 'Archives, collections and published sources, by note number.', text: notes }),
    },
    {
      key: 'p17', label: 'Index', role: 'closing_page', bg: H.paper, chapterId: 'ch_back', master: mColumns,
      els: hColumnsFrames({ rh: 'Index', heading: 'Index', intro: 'Names, places, documents and subjects, by page.', text: index }),
    },
    {
      key: 'p18', label: 'Back cover', role: 'back_cover', bg: H.night, chapterId: 'ch_back',
      els: [
        T('title', 'Book title', 'heading', [18, 30, 154, 12], 'The Record', { ...hType.heading, size: 18, color: H.paper }),
        T('blurb', 'Back cover text', 'body', [18, 48, 120, 40],
          'A history of Subject name told through its documents, photographs and testimony, each shown as the archive keeps it.',
          { ...hType.body, size: 11, color: H.paper }),
        ...hStrip('scale', 18, 190, 60, H.pale),
        T('publisher', 'Publisher', 'caption', [18, 210, 100, 12], 'Organisation name\nWebsite address', { ...hType.caption, color: H.pale }),
        RECT('barcode', 'Barcode area', [122, 196, 50, 30], WHITE),
        T('barcode_note', 'Barcode note', 'caption', [122, 208, 50, 6], 'ISBN barcode', { ...hType.caption, align: 'center' }),
      ],
    },
  ]);
  return { pages, masters };
}

const DOCUMENTARY: PremiumSpec = {
  id: DH_ID,
  name: 'Documentary History',
  category: CATEGORY,
  description:
    'A historical documentation book: documents and archive photographs each shown with an archivist\'s colour and scale strip, transcriptions and archive references, a timeline, text with sidenotes, testimony, sources and notes, and an index.',
  tagline: 'Documents, archive photographs and testimony, each shown as the archive keeps it.',
  signature: 'Every document and archive photograph carries an archivist\'s colour and scale strip beneath it, as records are photographed for an archive.',
  tags: ['history', 'archive', 'documents', 'timeline', 'index', 'premium'],
  documentKind: 'book',
  coverImage: PREMIUM_PHOTOS.doorway.url,
  dimensions: dims(DH.W, DH.H, { top: 18, bottom: 24, inner: 18, outer: 18 }, 10, 4, 4, 'Documentary History 190 × 260'),
  designSystem: designSystem({
    name: 'Documentary History',
    paper: H.paper,
    surface: H.surface,
    ink: H.ink,
    mutedInk: H.muted,
    accent: H.red,
    secondary: H.board,
    extra: [H.night, H.pale, WHITE],
    display: H.old,
    heading: H.old,
    body: H.old,
    caption: H.sans,
    quote: H.old,
    numerical: H.mono,
    scale: { displayPt: 32, headingPt: 22, subheadingPt: 8.5, bodyPt: 9.5, captionPt: 7.5, quotePt: 19, folioPt: 9 },
    minBodyPt: 9,
    baselineMm: 4,
    margins: { top: 18, bottom: 24, inner: 18, outer: 18 },
    columns: 10,
    gutterMm: 4,
  }),
  chapters: [
    { id: 'ch_front', number: 1, title: 'Front matter', subtitle: 'Cover, title, contents, introduction and timeline', orderIndex: 0 },
    { id: 'ch_part1', number: 2, title: 'Part one: Part title', orderIndex: 1 },
    { id: 'ch_part2', number: 3, title: 'Part two: Part title', orderIndex: 2 },
    { id: 'ch_back', number: 4, title: 'Sources, notes and index', orderIndex: 3 },
  ],
  print: { bindingType: 'smyth_hardcover', paperStockName: '120 gsm uncoated white', coverBoardCaliperMm: 2.5, exportSpreads: true },
  showcase: [[0], [5, 6], [7, 8]],
  build: buildDocumentary,
};

export const HERITAGE_SPECS: PremiumSpec[] = [ARTIST, HERITAGE, JOURNEYS, CATALOGUE, DOCUMENTARY];
