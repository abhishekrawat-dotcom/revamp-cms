/* lib/design-families.js — design families: so that the sites the generator makes stop looking like one template
   (the owner, 23 Oct 2026: "look and layout vary"; ETB2B's own section rules are kept). docs/design-families.md.

   A family is a named way of setting a site: a type pairing, a shape and spacing language, a layout for the banner
   and a layout plan for the main kinds of section. One is chosen for an event from what the event is (an award or
   not), the previous edition's type feel (serif or sans), and what its portal's recent sites were given, so two sites
   of one portal made one after the other are not of the same family. The choice is fixed per event: making the
   site again gives the same family while the portal's other sites are the same.

   What a family never changes: which sections a site has and their order (sponsors first, the agenda after the
   topics), what the banner holds (the logo unit, one line, the date and place, two buttons), the one background
   tone, the picture rules, the facts. "classic" is today's design, untouched: it adds no prompt line and no CSS.

   SWITCHED OFF BY DEFAULT. One Firestore document, config/designFamilies (DESIGN_FAMILIES_DOC for QA), read at most
   once a minute per server:  { on: true, only: ['classic', 'ledger', …] }  (only: optional, the families allowed).
   A missing document, on !== true, or a document that cannot be read means OFF: every site is made as before, and
   nothing is recorded. Nothing here writes that document. A site already made never changes by itself: its family
   is kept on its design plan (designPlan.design.family) and a plan without one is "classic".

     FAMILIES, HEROES
     byId(id)                         -> family | null
     sets(family)                     -> true when the family changes something (any but classic)
     pick(o)                          -> family; o { eventId, portal, siteMode, typeFeel, recent, only }
     record(family)                   -> { id, label, hero } for designPlan.design.family
     planLines(family, o)             -> the lines for the design plan's prompt ([] for classic); o { edition }
     applyType(design, family, o)     -> design, its fonts and corner radius set to the family's
     writerLines(record)              -> the lines for the section writer's prompt ([] for classic or none)
     heroCss(record, heroOpts)        -> CSS added after gen-design.js heroCss ('' for classic or none)
     context(fb, eventId)             -> Promise<{ on, only, portal, recent }>, never rejecting
     normalise(raw), forget()         -> the stored switch made safe to read; the cache emptied (tests) */
'use strict';

var HEROES = ['centre', 'left', 'split', 'panel', 'wide'];

var FAMILIES = [
  {
    id: 'classic', label: 'ETB2B classic', kind: 'serif', hero: 'centre', suits: ['award', 'standard', 'advanced']
    /* today's design: a centred banner, serif display headlines under numbered eyebrows, the model's own radius */
  },
  {
    id: 'ledger', label: 'Editorial ledger', kind: 'serif', hero: 'split', radius: '0', suits: ['award', 'standard', 'advanced'],
    heading: ['Fraunces', 'Newsreader', 'Libre Baskerville'], body: ['Inter', 'Source Sans 3'],
    type: 'A newspaper\'s feature pages: a text serif with character for headlines, set large and left-aligned in sentence case; a plain sans for everything else.',
    shape: 'Square corners everywhere. Structure comes from hairline rules (1px, the text colour at low opacity) and columns, not from boxes: lists are rows divided by rules, not cards; pictures are framed plates with a one-line caption under a rule. Inside a section the gaps are tight and even (24px between rows, 48px between columns).',
    banner: 'the words stand in a column on the left on a plain ground, left-aligned, and the key visual fills the right of the banner like a plate',
    headings: 'left-aligned, in sentence case, each under a hairline rule that runs the section\'s full width with a small uppercase label sitting on it at the left (the section\'s name, letter-spaced, in the brand ink) — no numbers in the label',
    sections: {
      overview: 'an asymmetric two-column spread (5 and 7 of 12): the headline and one pulled-out sentence in large serif on the narrow side, the running text in two short paragraphs on the wide side, its picture as a framed plate under the text',
      'by-the-numbers': 'one row of figures divided by vertical hairlines, each figure in the serif with its label in small uppercase under it — no boxes',
      'what-awaits': 'one plate per format the event really has, in a row, each with its title in serif and one line under a rule beneath the photo (the words under the picture, never over it)',
      'why-join-us': 'a ruled list in two columns: each reason a row with a bold short title on the left and one line on the right, a hairline between rows',
      'who-should-attend': 'a three-column index of roles in plain type under a rule per column, like a contents page',
      'key-discussion-points': 'a ruled list: each theme a row with its title in serif and a one-line gloss, its picture (when it has one) across the full width above the list',
      'closing-cta': 'the headline left-aligned over the full-width photo, the buttons under it on the left'
    },
    writer: 'Headings are left-aligned in sentence case under a full-width hairline rule that carries a small uppercase label at its left (no numbers). Corners are square. Use hairline rules and columns instead of cards: lists are ruled rows, pictures are framed plates with a caption line. Nothing is centred except the numbers row.'
  },
  {
    id: 'gallery', label: 'Quiet gallery', kind: 'serif', hero: 'panel', radius: '6', suits: ['award', 'standard', 'advanced'],
    heading: ['Cormorant Garamond', 'EB Garamond', 'Playfair Display'], body: ['Inter', 'DM Sans'],
    type: 'Understated and precise: a fine, high-contrast serif for headlines, set at a moderate size with open letter-spacing in the small labels; a quiet sans for the text.',
    shape: 'Small 6px corners. Narrow centred text columns (at most 62 characters wide) with a great deal of space around them; cards are borderless, told apart by the soft surface tint only; one thin accent line, never more than one decorative element per section. Inside a section the gaps are wide (40px between rows, 64px between columns).',
    banner: 'the words sit together on one calm panel in the middle of the banner, and the key visual is seen clear all around it',
    headings: 'centred, in the serif at a moderate size, with a short thin accent line (48px wide) centred under the heading and a small letter-spaced uppercase label above it — no numbers in the label',
    sections: {
      overview: 'one narrow centred column: the headline, the accent line, then the text; its picture, when it has one, wide and low under the text',
      'by-the-numbers': 'figures in a single centred row with generous space between them, each in the serif with a small uppercase label, no boxes and no dividers',
      'what-awaits': 'large cards in a row with a wide gap, one per format the event really has, the title and one line under each photo in a centred caption',
      'why-join-us': 'a two-by-two or three-across grid of borderless tinted tiles, each with a small line icon, a short serif title and one line',
      'who-should-attend': 'roles as centred words in the serif, three or four across, each with one line under it and no tiles',
      'key-discussion-points': 'a centred numbered list set in two columns, each theme a serif title with a one-line gloss',
      'closing-cta': 'the headline and the buttons centred on the full-width photo'
    },
    writer: 'Headings are centred in the serif at a moderate size, with — only where it adds what the heading does not say (a date, a place, a format) — a small letter-spaced label above (no numbers, never the section\'s own name), and a short thin accent line (48px) centred below. Text columns are narrow and centred with a great deal of space around them. Cards are borderless tiles on the soft surface tint with 6px corners; no shadows, no heavy rules.'
  },
  {
    id: 'signal', label: 'Bold signal', kind: 'sans', hero: 'left', radius: '6', suits: ['standard', 'advanced'],
    heading: ['Space Grotesk', 'Sora', 'Archivo'], body: ['Inter', 'DM Sans'],
    type: 'Confident and direct: a strong grotesque sans for headlines, set very large and heavy (700 to 800) with tight letter-spacing; a clean sans for the text.',
    shape: 'Small 6px corners. A strict grid, everything left-aligned to it. Cards carry a 4px bar of the brand colour along their top edge and a 1px border; figures and numerals are set huge. Inside a section the gaps are even and compact (20px between cards).',
    banner: 'the words are set large on the left of the banner, left-aligned, over the key visual, which stays clear on the right',
    headings: 'left-aligned, very large and heavy, each under a small solid tag in the brand colour (the section\'s name in uppercase on the brand fill, like a label stuck on) — no numbers in the tag',
    sections: {
      overview: 'a split: the headline very large on the left half, the text and its picture on the right half',
      'by-the-numbers': 'a grid of bordered tiles, each with a huge figure in the grotesque and a short label, a 4px brand bar on the tile\'s top edge',
      'what-awaits': 'a row of tall cards, one per format the event really has, with the title set large over the foot of each photo on a dark veil',
      'why-join-us': 'a grid of bordered cards three across, each with a large numeral (01, 02…) in the brand ink, a bold title and one line',
      'who-should-attend': 'a wall of bordered tags or tiles, four across, one role each in bold',
      'key-discussion-points': 'a two-column grid of bordered cards with a brand bar on top, each theme a bold title and a one-line gloss',
      'closing-cta': 'the headline very large on the left of the full-width photo, the buttons under it'
    },
    writer: 'Headings are left-aligned, very large and heavy (700 to 800, tight letter-spacing), each under a small solid tag: the section\'s name in uppercase on the brand fill (var(--rv-theme-fill,var(--theme-color)) with var(--rv-on-theme,#ffffff)), no numbers. Everything aligns left to one grid. Cards have a 1px border, 6px corners and a 4px brand-colour bar along the top edge; figures and numerals are set huge.'
  },
  {
    id: 'atelier', label: 'Soft atelier', kind: 'sans', hero: 'panel', radius: '20', pill: true, suits: ['standard', 'advanced'],
    heading: ['Plus Jakarta Sans', 'Outfit', 'Manrope'], body: ['Inter', 'DM Sans'],
    type: 'Warm and modern: a friendly geometric sans for headlines at a medium-heavy weight (600 to 700); a clean sans for the text.',
    shape: 'Large 20px corners on every card and picture; buttons and labels are pills. Cards sit on the soft surface tint with a gentle shadow (0 12px 32px -18px rgba(0,0,0,.25)) and no border. Plenty of breathing room: wide gaps (28px between cards) and roomy card padding (28 to 36px).',
    banner: 'the words sit together on one rounded panel in the middle of the banner, with pill buttons, and the key visual is seen clear all around it',
    headings: 'centred, with a pill-shaped label above each (the section\'s name in small type on a light tint of the brand colour) — no numbers in the label',
    sections: {
      overview: 'a rounded picture on one side and the text in a rounded card on the other, the two overlapping slightly',
      'by-the-numbers': 'a row of rounded cards, one figure each, large and in the brand ink, with its label under it',
      'what-awaits': 'a row of rounded cards, one per format the event really has, with the title and one line in the card under each photo',
      'why-join-us': 'a bento grid of rounded cards of two sizes, each with a round icon badge, a title and one line',
      'who-should-attend': 'pills in a centred, wrapping cloud — one role per pill — under the heading',
      'key-discussion-points': 'rounded cards three across, each with a round numbered badge, a title and a one-line gloss',
      'closing-cta': 'the headline and pill buttons centred in a rounded panel over the full-width photo'
    },
    writer: 'Headings are centred at a medium-heavy weight with a pill-shaped label above (the section\'s name in small type on a light tint of the brand colour, no numbers). Every card and picture has 20px corners; buttons, labels and badges are pills (border-radius: 999px). Cards sit on the soft surface tint with a gentle shadow (0 12px 32px -18px rgba(0,0,0,.25)) and no border, with roomy padding and wide gaps.'
  },
  {
    id: 'marquee', label: 'Marquee', kind: 'sans', hero: 'wide', radius: '0', suits: ['award', 'standard', 'advanced'],
    heading: ['Barlow Condensed', 'Oswald', 'Archivo Narrow'], body: ['Barlow', 'Inter'],
    type: 'A playbill: a condensed sans for headlines, in capitals, set very large with a tight line height; a plain sans for the text.',
    shape: 'Square corners. Sections run edge to edge in full-width bands; pictures are cropped hard and run to the edges of their band or card; a thin brand-colour line (2px) marks things instead of boxes. Inside a section the gaps are small (12 to 16px between cards), so rows read as one strip.',
    banner: 'the one line is set very large in condensed capitals across the width of the banner, centred, over the key visual',
    headings: 'in condensed capitals, very large, left-aligned, each with a 2px brand-colour line before a small uppercase label above it (line, then label, on one row) — no numbers in the label',
    sections: {
      overview: 'the headline in large condensed capitals across the full width, then the text in two columns under it with its picture running to the edge on one side',
      'by-the-numbers': 'one full-width strip of figures in huge condensed numerals, separated only by space, each with a small uppercase label',
      'what-awaits': 'a strip of tall cards edge to edge, one per format the event really has, with almost no gap, the title in condensed capitals over the foot of each photo on a dark veil',
      'why-join-us': 'a strip of four columns, each a condensed capital title over a 2px brand line and one line of text — no cards',
      'who-should-attend': 'roles in large condensed capitals in a wrapping row, separated by slashes or thin lines, no tiles',
      'key-discussion-points': 'a sideways carousel of wide cards, each theme a condensed capital title and a one-line gloss',
      'closing-cta': 'the headline in very large condensed capitals centred on the full-width photo, the buttons under it'
    },
    writer: 'Headings are in the condensed face in capitals (text-transform: uppercase), very large with a tight line height, left-aligned, each under a row made of a 2px brand-colour line and a small uppercase label (no numbers). Corners are square. Sections read as full-width strips: pictures run to the edges of their card or band, gaps between cards are small, and a thin brand-colour line marks things instead of boxes.'
  }
];

var CLASSIC = FAMILIES[0];

function byId(id) {
  id = String(id || '').trim().toLowerCase();
  return FAMILIES.filter(function (f) { return f.id === id; })[0] || null;
}
function sets(family) { return !!(family && family.id && family.id !== 'classic' && byId(family.id)); }

function hashOf(text) {
  var h = 2166136261;
  String(text || '').split('').forEach(function (ch) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); });
  return h >>> 0;
}

/* The family of an event. o.eventId fixes it; o.siteMode 'award' keeps to the families that suit a ceremony;
   o.typeFeel 'serif' | 'sans' (the previous edition's headings) keeps to that kind of type, so the site is still
   inspired by it; o.recent: the families of the portal's latest sites, newest first — none of those is chosen while
   another is left (the oldest of them when every one was used); o.only: the families allowed by the switch. */
function pick(o) {
  o = o || {};
  var mode = o.siteMode === 'award' ? 'award' : o.siteMode === 'standard' ? 'standard' : 'advanced';
  var only = (Array.isArray(o.only) ? o.only : []).map(String).filter(byId);
  var list = FAMILIES.filter(function (f) { return f.suits.indexOf(mode) !== -1 && (!only.length || only.indexOf(f.id) !== -1); });
  if (!list.length) return CLASSIC;
  var feel = o.typeFeel === 'serif' || o.typeFeel === 'sans' ? o.typeFeel : '';
  var ofFeel = feel ? list.filter(function (f) { return f.kind === feel; }) : [];
  if (ofFeel.length) list = ofFeel;
  var seed = String(o.portal || '') + '|' + String(o.eventId || '');
  list = list.map(function (f) { return { f: f, n: hashOf(seed + '|' + f.id) }; })
    .sort(function (a, b) { return a.n - b.n || (a.f.id < b.f.id ? -1 : 1); }).map(function (x) { return x.f; });
  var recent = [];
  (Array.isArray(o.recent) ? o.recent : []).forEach(function (id) {
    id = String(id || '');
    if (recent.indexOf(id) === -1 && list.some(function (f) { return f.id === id; })) recent.push(id);
  });
  var fresh = list.filter(function (f) { return recent.indexOf(f.id) === -1; });
  if (fresh.length) return fresh[0];
  /* every family was used lately: the one used longest ago */
  return byId(recent[recent.length - 1]) || list[0];
}

function record(family) {
  var f = family && byId(family.id);
  return f ? { id: f.id, label: f.label, hero: f.hero } : null;
}

function listOf(names) { return names.slice(0, -1).join(', ') + (names.length > 1 ? ' or ' : '') + names[names.length - 1]; }

/* The family, for the model that plans the design (api-generate.js buildDesignPlanPrompt). o.edition: the site is
   inspired by its previous edition, whose feel stands. */
function planLines(family, o) {
  var f = family && byId(family.id);
  if (!sets(f)) return [];
  o = o || {};
  var S = f.sections;
  return [
    '',
    'THIS SITE\'S DESIGN FAMILY — "' + f.label + '". It was chosen for this event so that ETB2B\'s event sites do not all look alike; a visitor never reads its name. The family sets the type, the shapes and spacing, the banner\'s layout and how the main sections are laid out. ETB2B\'s own rules stay exactly as written below: which sections there are and their order, what the banner holds, one background tone, the rules for pictures. Where the family differs from "HOW ETB2B\'S OWN SITES ARE BUILT" below on the heading typeface or on a section\'s layout, the FAMILY wins; the owner\'s own instructions win over both.' +
      (o.edition
        ? ' The previous edition above still gives the section order and the feel; the family is how this edition is freshly laid out.'
        : ' Where it differs from the art direction above, the family wins on type, shapes and layout; the art direction keeps the mood and the character of the pictures.'),
    '- Type: ' + f.type + ' design.headingFont is ' + listOf(f.heading) + '; design.bodyFont is ' + listOf(f.body) + '.' + (o.edition ? ' (When the previous edition\'s type feel asks for another family of the same kind — ' + f.kind + ' — choose that.)' : ''),
    '- Shapes and spacing: design.cornerRadius is "' + f.radius + '". ' + f.shape,
    '- The banner holds what every ETB2B banner holds (below), laid out this way: ' + f.banner + '. The server builds it; say so in design.layout.',
    '- Section headings: ' + f.headings + '.',
    '- The main sections, where this site has them (write each into that section\'s sections[].layout, in your own words, with what the section really holds): ' +
      Object.keys(S).map(function (id) { return (id === 'why-join-us' ? 'why-join-us (or why-enter)' : id === 'who-should-attend' ? 'who-should-attend (or who-should-enter)' : id) + ' — ' + S[id]; }).join('; ') +
      '. Every other section gets a layout of its own in the same language. A section the server builds itself keeps its own design. A layout here that speaks of photos, plates or a picture has them only when that section carries a picture (one key visual per event: most sections have none) — without one, the same layout is set in type, figures and colour, never with empty frames; and its number of items is the number the material gives.'
  ];
}

function sameFont(a, b) { return String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase(); }
function inList(name, list) { return list.some(function (x) { return sameFont(x, name); }); }
function firstFree(list, seed, avoid) {
  var at = seed % list.length;
  for (var i = 0; i < list.length; i++) {
    var c = list[(at + i) % list.length];
    if (!inList(c, avoid)) return c;
  }
  return list[at];
}

/* The family's type and corners are not left to the model to remember. o.eventId seeds the choice among the
   family's faces; o.categoryOf(name) -> 'serif' | 'sans' | '' (google-fonts.js); o.edition: the fonts were already
   set in the previous edition's feel (edition-look.js inspiredDesign) — a heading face of the family's kind stands,
   and the body is left alone; o.avoid: families never used (the previous edition's own); o.ownerSets: the owner's
   own words speak of the look — nothing is changed. */
function applyType(design, family, o) {
  var f = family && byId(family.id);
  o = o || {};
  if (!design || !sets(f) || o.ownerSets) return design;
  var seed = hashOf(o.eventId), avoid = (o.avoid || []).filter(Boolean);
  var kindOf = typeof o.categoryOf === 'function' ? o.categoryOf : function () { return ''; };
  var keepHeading = o.edition ? kindOf(design.headingFont) === f.kind && !inList(design.headingFont, avoid) : inList(design.headingFont, f.heading);
  if (!keepHeading) design.headingFont = firstFree(f.heading, seed, avoid);
  if (!o.edition && !inList(design.bodyFont, f.body)) design.bodyFont = firstFree(f.body, seed >>> 3, avoid.concat([design.headingFont]));
  design.cornerRadius = f.radius;
  return design;
}

/* The family, for the model that writes the sections (api-generate.js buildSectionCodePrompt): one shared rule. */
function writerLines(rec) {
  var f = rec && byId(rec.id);
  if (!sets(f)) return [];
  return ['- DESIGN FAMILY "' + f.label + '" — every section is written in it, so the page reads as one piece: ' + f.writer +
    ' Where this differs from how headings, eyebrows or cards are described elsewhere in these rules, this wins (never write the family\'s name on the site); the facts, the picture rules, the one background tone and the section spacing stay as they are.'];
}

/* ---------- the banner ----------
   Added after gen-design.js heroCss (same selectors, later in the same style block), for screens wider than a
   phone or small tablet: below 821px the banner stays the centred one every site has (gen-base.css). A banner built
   for a light ground that a dark theme turns dark (gen-base.css: .hero-on-light:has(.rv-lu-dark)) gets the family's
   veil in its dark form too. o: what heroCss was given { mode, image, cornerRadius }. */
var PANEL_RADIUS = { '0': '0', '6': '10px', '12': '18px', '20': '28px' };
function veilOf(hero, dark) {
  var c = dark ? '8,10,16' : '255,255,255';
  function a(v) { return 'rgba(' + c + ',' + v + ')'; }
  if (hero === 'left') return 'linear-gradient(90deg,' + a(dark ? '.86' : '.92') + ' 0%,' + a(dark ? '.66' : '.74') + ' 46%,' + a('.14') + ' 100%)';
  if (hero === 'split') return 'linear-gradient(90deg,' + a('1') + ' 0%,' + a('1') + ' 42%,' + a('0') + ' 66%)';
  if (hero === 'panel') return 'linear-gradient(' + a('.2') + ',' + a('.2') + ')';
  if (hero === 'wide') return 'linear-gradient(to bottom,' + a(dark ? '.5' : '.6') + ' 0%,' + a(dark ? '.7' : '.8') + ' 55%,' + a(dark ? '.84' : '.9') + ' 100%)';
  return '';
}
function panelGround(dark) { return dark ? 'rgba(8,10,16,.84)' : 'rgba(255,255,255,.9)'; }

function heroCss(rec, o) {
  var f = rec && byId(rec.id);
  if (!sets(f) || HEROES.indexOf(f.hero) === -1 || f.hero === 'centre') return '';
  o = o || {};
  var dark = o.mode === 'dark', hero = f.hero, rules = [];
  /* the dark theme is named INSIDE :is(), on the banner itself: this CSS is confined to its section (gen-markup.js
     scopeSectionCss), which takes a leading "body[…]" off a selector — the rule then held on every light site, and
     the panel went dark under dark words (QA, 19 Dec 2026: QA Cloud Summit 2027, "Quiet gallery") */
  var flipped = '.hero-root.hero-on-light:is(body[data-rv-mode="dark"] .hero-root):has(.rv-lu-dark)';
  if (hero === 'left' || hero === 'split') {
    rules.push(
      '.hero-root{justify-content:flex-start;text-align:left;padding-left:clamp(32px,7vw,120px);padding-right:clamp(32px,7vw,120px)' + (hero === 'split' && o.image ? ';background-position:right center' : '') + '}',
      '.hero-root .hero-inner{align-items:flex-start;margin:0;max-width:' + (hero === 'split' ? 'min(44%,600px)' : '760px') + '}',
      '.hero-root .rv-lu{text-align:left}',
      '.hero-root .rv-lu-et,.hero-root .rv-lu-img{margin-left:0;margin-right:auto}',
      '.hero-root .hero-facts,.hero-root .hero-actions{justify-content:flex-start}',
      '.hero-root .hero-tagline{max-width:24ch}'
    );
  } else if (hero === 'panel') {
    rules.push(
      '.hero-root .hero-inner{max-width:780px;padding:clamp(28px,4vw,56px) clamp(24px,4vw,56px);border-radius:' + (PANEL_RADIUS[String(o.cornerRadius)] || '18px') + ';background:' + panelGround(dark) + ';box-shadow:0 30px 80px -34px rgba(0,0,0,.55);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px)}',
      '.hero-root .hero-actions{margin-bottom:0}'
    );
    if (!dark) rules.push(flipped + ' .hero-inner{background:' + panelGround(true) + '}');
  } else if (hero === 'wide') {
    rules.push(
      '.hero-root .hero-inner{max-width:1180px}',
      '.hero-root .hero-tagline{font-size:clamp(2rem,4.6vw,4rem);line-height:1.04;letter-spacing:.01em;text-transform:uppercase;max-width:26ch}'
    );
  }
  if (f.pill) rules.push('.hero-root .hero-btn{border-radius:999px}');
  if (o.image) {
    rules.push('.hero-root .hero-veil{background:' + veilOf(hero, dark) + '}');
    if (!dark) rules.push(flipped + ' .hero-veil{background:' + veilOf(hero, true) + '}');
  }
  return '@media (min-width:821px){' + rules.join(' ') + '}';
}

/* ---------- the switch, and what the portal's recent sites were given ---------- */

var CACHE_MS = 60000, RECENT_READ = 40, RECENT_KEPT = 4;
function docPath() { return String(process.env.DESIGN_FAMILIES_DOC || 'config/designFamilies'); }
function normalise(raw) {
  raw = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  return { on: raw.on === true, only: (Array.isArray(raw.only) ? raw.only : []).map(String).filter(byId) };
}
var cache = { db: null, sw: null, at: 0 };
function forget() { cache = { db: null, sw: null, at: 0 }; }
function readSwitch(fb) {
  var now = Date.now();
  if (cache.db !== fb.db) cache = { db: fb.db, sw: null, at: 0 };
  if (cache.sw && now - cache.at < CACHE_MS) return Promise.resolve(cache.sw);
  return Promise.resolve().then(function () { var p = docPath().split('/'); return fb.db.collection(p[0]).doc(p[1]).get(); }).then(function (snap) {
    var sw = normalise(snap && snap.exists ? snap.data() : null);
    cache = { db: fb.db, sw: sw, at: now };
    return sw;
  }, function (err) {
    /* unreadable: off, and not kept, so the next request tries again */
    console.error('design-families: ' + docPath() + ' could not be read — ' + (err && err.message) + '; sites are made as before');
    return normalise(null);
  });
}

/* the families of the portal's latest generated sites, newest first (this event's own left out) */
function recentOf(fb, portal, eventId) {
  if (!portal) return Promise.resolve([]);
  return Promise.resolve().then(function () {
    var q = fb.db.collection('events').where('portal', '==', portal).limit(RECENT_READ);
    if (typeof q.select === 'function') q = q.select('designPlan.design.family', 'designPlan.generatedAt');
    return q.get();
  }).then(function (snap) {
    var rows = [];
    ((snap && snap.docs) || []).forEach(function (d) {
      if (d.id === eventId) return;
      var plan = (d.data() || {}).designPlan;
      if (!plan || !plan.generatedAt) return;
      var fam = plan.design && plan.design.family;
      /* a site made before families, or with the switch off, is today's design */
      rows.push({ at: String(plan.generatedAt), id: fam && byId(fam.id) ? fam.id : 'classic' });
    });
    rows.sort(function (a, b) { return a.at < b.at ? 1 : a.at > b.at ? -1 : 0; });
    return rows.slice(0, RECENT_KEPT).map(function (r) { return r.id; });
  }).then(null, function (err) {
    console.error('design-families: the recent sites of ' + portal + ' could not be read — ' + (err && err.message) + '; chosen without them');
    return [];
  });
}

/* What choosing needs, read beside the event (api-generate.js handlePlanStructure). Off: { on: false } and nothing
   else is read. Never rejects. */
function context(fb, eventId) {
  var OFF = { on: false, only: [], portal: '', recent: [] };
  if (!fb || !fb.db) return Promise.resolve(OFF);
  return readSwitch(fb).then(function (sw) {
    if (!sw.on) return OFF;
    return Promise.resolve().then(function () { return fb.db.collection('events').doc(eventId).get(); }).then(function (snap) {
      var portal = snap && snap.exists ? String((snap.data() || {}).portal || '').trim().slice(0, 60) : '';
      return recentOf(fb, portal, eventId).then(function (recent) { return { on: true, only: sw.only, portal: portal, recent: recent }; });
    });
  }).then(null, function (err) {
    console.error('design-families: ' + eventId + ' — ' + (err && err.message) + '; made as before');
    return OFF;
  });
}

module.exports = {
  FAMILIES: FAMILIES, HEROES: HEROES, CLASSIC: CLASSIC,
  byId: byId, sets: sets, pick: pick, record: record, planLines: planLines, applyType: applyType, writerLines: writerLines, heroCss: heroCss,
  context: context, normalise: normalise, forget: forget, docPath: docPath, _recentOf: recentOf
};
