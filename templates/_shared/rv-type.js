/* The type scale of an AI-designed site's section headings, and the cap that holds a section to it. Shared by
   the server (functions/lib/gen-design.js: written into the prompts, applied to every section's CSS when it is
   stored and when it is served, and to the saved page on its way to the preview and the live site,
   functions/lib/api.js publishTransform) and the editor (editor-template-ui.js: a site saved before the scale
   was calmed is put right when it is opened).

   The scale, for a page whose paragraphs are 18px:
     section heading (h2)       clamp(1.75rem, 3vw, 2.375rem)    28px on a phone, at most 38px — about twice the
                                                                 text, where the 52px headings before it, set in
                                                                 capitals at weight 800-900, shouted over it
     sub-heading, card title    1.125rem to 1.375rem             18-22px; never more than 26px
     eyebrow, label             0.875rem                         unchanged
   The hero banner has its own type (gen-design.js heroCss) and is never capped: it is the one place a display
   size belongs. Big numerals in a stats band are deliberate and are left alone too.

     capHeadingSizes(css, headings)  -> css   every heading's font-size brought within the scale
         headings: the section's (or the page's) HTML, or a { className: level } map from headingClasses(); the
         classes it puts on h1-h6 count as headings at that level (optional: without it, tags and class names
         such as "-title", "-heading", "-h2" are what tell a heading)
     headingClasses(html)            -> { className: 1-6 }
     SECTION_HEADING, SUB_HEADING     the sizes the prompts ask for (CSS values)
     keepsOwnSizes, capsPage, ownSizedSections   where the cap is never applied (sizes that are someone's choice)

   Only sizes over the cap change, and they come down to the cap exactly, so the cap is idempotent. A clamp() is
   scaled as a whole (its preferred value too, so it reaches the cap at the same width); its minimum is kept at
   a readable floor. A size in em, %, vw alone, var(), calc() or min()/max() is left as it is. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RevampType = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var SECTION_MAX_PX = 38, SECTION_MIN_PX = 28;     // h1 outside the hero, h2, and heading-like class names
  var SUB_MAX_PX = 26, SUB_MIN_PX = 20;             // h3-h6, card and item titles
  var SECTION_HEADING = 'clamp(1.75rem, 3vw, 2.375rem)';
  var SUB_HEADING = '1.125rem to 1.375rem';

  /* a class name that says "heading" — and one that says "a number, a stat, an eyebrow": never capped, unless
     the name ends as a heading's does ("delegation-metrics-heading" is the heading of a metrics section) */
  var HEADING_NAME = /(^|[-_])(title|titles|heading|headings|headline|head|h[1-6])($|[-_])/i;
  var HEADING_END = /(^|[-_])(title|heading|headline|h[1-6])$/i;
  var SUB_NAME = /(^|[-_])(card|item|tile|sub|subtitle|h[3-6]|ctitle|stitle)($|[-_])|(card|item|sub)title/i;
  var LEFT_ALONE = /(^|[-_])(stat|stats|num|nums|number|numbers|numeral|numerals|figure|figures|count|counts|counter|counters|big|metric|metrics|kpi|kpis|digit|digits|eyebrow|kicker|label|tag|badge)($|[-_])/i;

  function headingClasses(html) {
    var map = Object.create(null), re = /<h([1-6])\b[^<>]*?\sclass\s*=\s*("([^"]*)"|'([^']*)')/gi, m;
    while ((m = re.exec(String(html || '')))) {
      var level = +m[1];
      String(m[3] != null ? m[3] : m[4] || '').split(/\s+/).forEach(function (c) {
        if (c && (!map[c] || level < map[c])) map[c] = level;
      });
    }
    return map;
  }

  /* split on the commas that are not inside brackets: a selector list, or a function's arguments */
  function splitTop(s) {
    var out = [], depth = 0, start = 0;
    for (var i = 0; i < s.length; i++) {
      var c = s.charAt(i);
      if (c === '(' || c === '[') depth++;
      else if (c === ')' || c === ']') depth--;
      else if (c === ',' && depth === 0) { out.push(s.slice(start, i)); start = i + 1; }
    }
    out.push(s.slice(start));
    return out;
  }

  /* the last compound of one selector — the element the rule sizes — with [attribute] parts taken out */
  function subjectOf(sel) {
    var s = sel.replace(/\[[^\]]*\]/g, '[]').replace(/\([^()]*\)/g, '()').trim();
    var parts = s.split(/[\s>+~]+/).filter(Boolean);
    return parts[parts.length - 1] || '';
  }

  /* 'section' | 'sub' | 'skip' (a numeral, an eyebrow, a pseudo-element: never capped) | '' (not a heading) */
  function kindOf(subject, classes) {
    if (/::?(before|after|first-letter|first-line|marker|placeholder)/i.test(subject)) return 'skip';
    var names = (subject.match(/\.[A-Za-z0-9_-]+/g) || []).map(function (c) { return c.slice(1); });
    if (names.some(function (c) { return LEFT_ALONE.test(c) && !HEADING_END.test(c); })) return 'skip';
    var tag = /^[A-Za-z][A-Za-z0-9-]*/.exec(subject), level = 0;
    if (tag && /^h[1-6]$/i.test(tag[0])) level = +tag[0].charAt(1);
    names.forEach(function (c) { if (Object.prototype.hasOwnProperty.call(classes, c) && classes[c] && (!level || classes[c] < level)) level = classes[c]; });
    if (level) return level <= 2 ? 'section' : 'sub';
    var named = names.filter(function (c) { return HEADING_NAME.test(c); });
    if (!named.length) return '';
    return named.every(function (c) { return SUB_NAME.test(c); }) ? 'sub' : 'section';
  }

  function num(n) { return String(Math.round(n * 1000) / 1000); }
  function px(v) {
    var m = /^\s*(\d*\.?\d+)(px|rem)\s*$/i.exec(v);
    return m ? +m[1] * (m[2].toLowerCase() === 'rem' ? 16 : 1) : null;
  }
  /* a size in px written in the unit `like` was written in */
  function inUnit(p, like) { return /rem\s*$/i.test(like) ? num(p / 16) + 'rem' : num(p) + 'px'; }

  /* one font-size value within [floor, cap]; the value itself when it is within it or cannot be read */
  function capValue(value, cap, floor) {
    var v = value.trim(), p = px(v), m;
    if (p != null) return p > cap + 0.01 ? inUnit(cap, v) : value;
    if (!(m = /^clamp\(([\s\S]*)\)$/i.exec(v))) return value;
    var args = splitTop(m[1]);
    if (args.length !== 3) return value;
    var hi = px(args[2]);
    if (hi == null || hi <= cap + 0.01) return value;
    var f = cap / hi, lo = px(args[0]);
    var low = lo == null ? args[0].trim() : inUnit(Math.min(cap, Math.max(lo * f, Math.min(lo, floor))), args[0]);
    var mid = args[1].trim().replace(/(\d*\.?\d+)(vw|vh|vmin|vmax|svw|lvw|dvw|rem|px)\b/gi, function (all, n, unit) { return num(+n * f) + unit; });
    return 'clamp(' + low + ', ' + mid + ', ' + inUnit(cap, args[2]) + ')';
  }

  function capHeadingSizes(css, headings) {
    css = String(css || '');
    if (!css || !/font-size/i.test(css)) return css;
    var classes = typeof headings === 'string' ? headingClasses(headings) : (headings || Object.create(null));
    /* rule by rule (an @media block's rules too: the innermost braces hold the declarations). Only the block is
       matched, its selector read back from the text before it: a selector-and-block pattern takes quadratic time
       on a long run with a brace that never closes, and this runs on every preview and publish */
    return css.replace(/\{([^{}]*)\}/g, function (all, decls, at, whole) {
      var prelude = whole.slice(Math.max(whole.lastIndexOf('{', at - 1), whole.lastIndexOf('}', at - 1)) + 1, at);
      if (!/font-size/i.test(decls) || /^\s*@/.test(prelude)) return all;
      var kinds = splitTop(prelude.replace(/\/\*[\s\S]*?\*\//g, '')).map(function (sel) { return kindOf(subjectOf(sel), classes); });
      if (kinds.indexOf('skip') !== -1) return all;
      var kind = kinds.indexOf('section') !== -1 ? 'section' : kinds.indexOf('sub') !== -1 ? 'sub' : '';
      if (!kind) return all;
      var cap = kind === 'section' ? SECTION_MAX_PX : SUB_MAX_PX, floor = kind === 'section' ? SECTION_MIN_PX : SUB_MIN_PX;
      var fixed = decls.replace(/(^|;)(\s*font-size\s*:\s*)([^;!]*[^;!\s])/gi, function (d, sep, head, value) {
        var calm = capValue(value, cap, floor);
        return calm === value ? d : sep + head + calm;
      });
      return fixed === decls ? all : '{' + fixed + '}';
    });
  }

  /* ---------- one text's own size, on a phone ----------
     The editor's "Aa" gives one text or button a size of its own, written on the element (important, so it holds
     against the site-wide heading rules). Written as plain pixels it was the same on every screen: 52px set at a desk
     was 52px on a 390px phone, where a heading that size runs off the page (user test, 5 Dec 2026). It is now written
     so that it is exactly that size on every screen wider than a phone (over 640px the last term grows by 100px
     for each pixel of width, so the smaller of the two is the size itself), and on a phone at most 9% of the screen's width (35px at 390px, the
     site-wide heading size's own share), never under 22px. A size of 22px or less is the same everywhere and stays
     plain pixels. The value stands by itself: no stylesheet has to be on the page for it to hold.
       phoneSafeSize(px)   -> the CSS value to write ('' for no size)
       ownSizePx(value)    -> the size in pixels such a value (or plain pixels) was set to, 0 for anything else
     et-runtime.js writes sizes saved before this the same way as a live page opens (PHONE_SIZE there is this
     value: rv-type.test.js holds the two together); the editor does when it opens the site. */
  var PHONE_SIZE_FLOOR_PX = 22;
  var PHONE_SIZE_TAIL = 'max(22px, 9vw, (100vw - 640px) * 100)';
  function phoneSafeSize(px) {
    px = Math.round(parseFloat(px));
    if (!(px > 0)) return '';
    return px <= PHONE_SIZE_FLOOR_PX ? px + 'px' : 'min(' + px + 'px, ' + PHONE_SIZE_TAIL + ')';
  }
  function ownSizePx(value) {
    var v = String(value == null ? '' : value).trim().toLowerCase();
    /* as written here, or as a browser writes it back from an element's style ("max(22px, 9vw, -64000px + 10000vw)") */
    var m = /^(\d+(?:\.\d+)?)px$/.exec(v) || /^min\(\s*(\d+(?:\.\d+)?)px\s*,\s*max\(\s*22px\s*,\s*9vw\s*,[^;]*\)\s*\)$/.exec(v);
    return m ? +m[1] : 0;
  }

  /* ---------- sizes that are someone's choice (19 Dec 2026) ----------
     The cap is for what the AI writes: a section as it is made or reworked, and a page saved before the scale was
     calmed (15 Oct 2026), brought to it once. A size the owner or the owner's own design chose is never brought down
     (Cyber Premier League 2027, 18 Dec: a page ported from the owner's own HTML file had its display headings shrunk):
       - an imported design ("imported-…") or a ready-made template: never capped, only an AI-designed site ("gen-")
       - a section that holds the class rv-big or the attribute data-rv-own-sizes (a section taken over from a design
         file or the owner's HTML) keeps its sizes
       - a page saved since the scale shipped was calmed by the editor when it was opened for that save: a size over
         the scale on it is one the owner put there since, and it stays
     keepsOwnSizes(text)                    -> true when a section's HTML or CSS holds the mark
     capsPage({ templateId, savedAt })      -> true when a saved page is still to be brought to the scale (once)
     ownSizedSections(pageHtml)             -> { sectionId: true } for the sections of a page that hold the mark */
  var CALMED_SINCE = Date.parse('2026-10-16T00:00:00Z');
  var OWN_SIZES = /\brv-big\b|\bdata-rv-own-sizes\b/;
  function keepsOwnSizes(text) { return OWN_SIZES.test(String(text || '')); }
  function capsPage(info) {
    info = info || {};
    if (!/^gen-/.test(String(info.templateId || ''))) return false;
    var at = typeof info.savedAt === 'number' ? info.savedAt : Date.parse(info.savedAt || '');
    return !(at >= CALMED_SINCE);
  }
  function ownSizedSections(html) {
    var out = Object.create(null), re = /\sdata-rv-section\s*=\s*["']([^"']+)["']/g, marks = [], m;
    html = String(html || '');
    if (!OWN_SIZES.test(html)) return out;
    while ((m = re.exec(html))) marks.push({ id: m[1], at: m.index });
    marks.forEach(function (x, i) {
      /* a section's part of the page runs from its opening tag to the next section's; the next one's stylesheet,
         written before it, is not this section's (a sheet is read by the caller as the sheet of its own id) */
      var from = html.lastIndexOf('<', x.at), to = i + 1 < marks.length ? html.lastIndexOf('<', marks[i + 1].at) : html.length;
      if (OWN_SIZES.test(html.slice(from, to).replace(/<style\b[\s\S]*?<\/style>/gi, ''))) out[x.id] = true;
    });
    return out;
  }

  return {
    keepsOwnSizes: keepsOwnSizes, capsPage: capsPage, ownSizedSections: ownSizedSections, CALMED_SINCE: CALMED_SINCE,
    phoneSafeSize: phoneSafeSize, ownSizePx: ownSizePx, PHONE_SIZE_TAIL: PHONE_SIZE_TAIL, PHONE_SIZE_FLOOR_PX: PHONE_SIZE_FLOOR_PX,
    capHeadingSizes: capHeadingSizes, headingClasses: headingClasses,
    SECTION_HEADING: SECTION_HEADING, SUB_HEADING: SUB_HEADING,
    SECTION_MAX_PX: SECTION_MAX_PX, SECTION_MIN_PX: SECTION_MIN_PX, SUB_MAX_PX: SUB_MAX_PX, SUB_MIN_PX: SUB_MIN_PX
  };
});
