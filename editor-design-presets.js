/* The Design panel's choices by picture — the site editor (custom_editor.html #panel-design), ETB2B EventSphere.

   The owner, 12 Dec 2026: "not easy for a no-code user… no options to add section, design". The panel that was
   "Theme" opened on single colours with their hex codes and a row of pickers. It now opens on pictures to click:
   the ready-made themes, then colour palettes, font pairs and button shapes. One click changes the whole site,
   live, as one Undo step; the exact settings (each colour with its code, each font, the sizes…) are all still
   there, under "Fine-tune" at the bottom.

   Nothing here is a new kind of setting. A palette is the brand colour, the page background and the text colour
   set together; a font pair is the heading font and the text font; a shape is the corner roundness — the settings
   the panel always had (editor-canvas.js canvas.design), so a choice is saved with the site, and reaches the
   preview and the published page, exactly as those do. editor-template-ui.js offers only what the page supports
   (designPresets) and applies a choice (applyPalette, applyFontPair, applyShape).

     PALETTES                    the ready palettes: { id, label, mode, theme, bg, text }
     FONT_PAIRS                  { id, label, heading, body } — families the editor already offers (FONT_KINDS)
     SHAPES                      { id, label, radius } — values of the 'radius' setting
     palette(def)                -> PALETTE: the whole colour set of one, with its text held readable
     palettes(opts)              -> [PALETTE] to offer. opts.own: the site's own designed colours
                                    { theme, accent, bg, surface, text, muted, mode } (first, when given);
                                    opts.portal: { name, colour } the event portal's brand colour, when the code
                                    knows one; opts.mode + opts.sameModeOnly: only palettes of the page's own mode
     MIN_TEXT                    4.5 — body text on the page background and on its panels (WCAG AA), held in
                                    palette() and pinned in functions/lib/editor-design-presets.test.js
     draw(host, ui)              the three groups drawn into the panel (browser only)

   PALETTE = { id, label, mode: 'light'|'dark', theme, accent, bg, surface, text, muted }  (all #rrggbb)

   The red square of the ETB2B and portal logos is a picture, not a page colour: no palette touches it (the logos
   only swap between their two inks for the ground they stand on, editor-template-ui.js syncEtLogos). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./templates/_shared/rv-theme.js'));
  else root.RevampDesignPresets = factory(root.RevampTheme);
})(typeof self !== 'undefined' ? self : this, function (T) {
  'use strict';

  var MIN_TEXT = 4.5;

  /* Light ones and dark ones; each a brand colour that carries a button, a calm ground and near-black or
     near-white words. The brand colours of the dark ones are light, so they stand out on the dark ground. */
  var PALETTES = [
    { id: 'ink-blue', label: 'Ink blue', mode: 'light', theme: '#1d4ed8', bg: '#ffffff', text: '#14161b' },
    { id: 'crimson', label: 'Crimson', mode: 'light', theme: '#b91c1c', bg: '#ffffff', text: '#1a1a1a' },
    { id: 'forest', label: 'Forest', mode: 'light', theme: '#1f6e43', bg: '#f6f8f4', text: '#14201a' },
    { id: 'plum', label: 'Plum', mode: 'light', theme: '#6d28d9', bg: '#faf8ff', text: '#1b1530' },
    { id: 'sand', label: 'Sand', mode: 'light', theme: '#b45309', bg: '#f7f3ec', text: '#1d1a16' },
    { id: 'midnight', label: 'Midnight', mode: 'dark', theme: '#60a5fa', bg: '#0b1220', text: '#f1f5f9' },
    { id: 'charcoal-gold', label: 'Charcoal and gold', mode: 'dark', theme: '#f5b301', bg: '#121212', text: '#f5f5f4' },
    { id: 'deep-forest', label: 'Deep forest', mode: 'dark', theme: '#34d399', bg: '#0b1a14', text: '#ecfdf5' },
    { id: 'wine', label: 'Wine', mode: 'dark', theme: '#fb7185', bg: '#1a0b12', text: '#fdf2f4' }
  ];

  /* heading + text. Every family is one the editor's font pickers offer (editor-template-ui.js FONT_KINDS). */
  var FONT_PAIRS = [
    { id: 'modern', label: 'Modern', heading: 'Montserrat', body: 'Inter' },
    { id: 'friendly', label: 'Friendly', heading: 'Poppins', body: 'Inter' },
    { id: 'clean', label: 'Clean', heading: 'Manrope', body: 'Manrope' },
    { id: 'editorial', label: 'Editorial', heading: 'Playfair Display', body: 'Inter' },
    { id: 'warm', label: 'Warm', heading: 'Fraunces', body: 'Manrope' },
    { id: 'classic', label: 'Classic', heading: 'Merriweather', body: 'Inter' },
    { id: 'literary', label: 'Literary', heading: 'Lora', body: 'Lora' },
    { id: 'news', label: 'News', heading: 'Noticia Text', body: 'Poppins' },
    { id: 'technical', label: 'Technical', heading: 'IBM Plex Mono', body: 'Inter' }
  ];
  var FONT_PAIR_LIMIT = 8;      // with the site's own pair first, the last ready one makes way

  /* the 'radius' setting's values (the Fine-tune row "Corner roundness" names the same ones) */
  var SHAPES = [
    { id: 'square', label: 'Square', radius: '2px' },
    { id: 'soft', label: 'Soft', radius: '10px' },
    { id: 'round', label: 'Round', radius: '18px' },
    { id: 'pill', label: 'Pill', radius: '100px' }
  ];

  function hex(v) { return T.hex(v, ''); }

  /* The whole colour set of a palette. The panels' ground is the page's, a shade off (towards the brand colour on
     a light page, lighter on a dark one); the words are the palette's own where they read on both grounds at
     MIN_TEXT, else taken towards black or white until they do; the quiet text the same; the brand colour stands
     out on the ground (3:1, what a button's edge needs). Values given whole (the site's own colours) are kept. */
  function palette(def) {
    def = def || {};
    var dark = def.mode === 'dark' || (!def.mode && T.lum(hex(def.bg) || '#ffffff') < 0.2);
    var bg = hex(def.bg) || (dark ? '#0c0d11' : '#ffffff');
    var surface = hex(def.surface) || (dark ? T.mix(bg, '#ffffff', 0.07) : T.mix(T.mix(bg, '#000000', 0.035), hex(def.theme) || bg, 0.03));
    var text = T.readableOn(hex(def.text) || (dark ? '#f3f4f6' : '#14161b'), [bg, surface], MIN_TEXT);
    var muted = T.readableOn(hex(def.muted) || T.mix(text, bg, 0.36), [bg, surface], MIN_TEXT);
    var theme = T.readableOn(hex(def.theme) || '#186bf9', [bg], 3);
    var accent = T.readableOn(hex(def.accent) || theme, [bg], 3);
    return { id: String(def.id || ''), label: String(def.label || ''), mode: dark ? 'dark' : 'light',
      theme: theme, accent: accent, bg: bg, surface: surface, text: text, muted: muted };
  }

  function same(a, b) { return a.theme === b.theme && a.bg === b.bg && a.text === b.text; }

  function palettes(opts) {
    opts = opts || {};
    var list = [];
    if (opts.own && hex(opts.own.theme)) {
      var o = opts.own;
      list.push(palette({ id: 'own', label: 'Your site’s colours', mode: o.mode, theme: o.theme, accent: o.accent, bg: o.bg, surface: o.surface, text: o.text, muted: o.muted }));
    }
    /* the event portal's brand colour, on white: only when the code knows one */
    if (opts.portal && hex(opts.portal.colour)) {
      list.push(palette({ id: 'portal', label: (opts.portal.name ? opts.portal.name + ' ' : 'Portal ') + 'brand colour', mode: 'light', theme: opts.portal.colour, bg: '#ffffff', text: '#14161b' }));
    }
    PALETTES.forEach(function (def) { list.push(palette(def)); });
    return list.filter(function (p, i) {
      if (p.id !== 'own' && opts.sameModeOnly && opts.mode && p.mode !== opts.mode) return false;
      for (var k = 0; k < i; k++) if (same(list[k], p)) return false;      // the site's own may be one of the ready ones
      return true;
    });
  }

  /* the pairs to offer: the site's own designed pair first (when it is not one of the ready ones), then the ready
     ones, FONT_PAIR_LIMIT in all. own = { heading, body } */
  function fontPairs(own) {
    var list = [];
    function key(p) { return (p.heading + '|' + p.body).toLowerCase(); }
    if (own && own.heading && own.body && !FONT_PAIRS.some(function (p) { return key(p) === key(own); })) {
      list.push({ id: 'own', label: 'Your site’s fonts', heading: String(own.heading), body: String(own.body) });
    }
    return list.concat(FONT_PAIRS).slice(0, FONT_PAIR_LIMIT);
  }

  /* ---------- the panel (browser only) ----------
     host: the element the groups are drawn into; ui: window.RevampTemplateUI. Drawn again whenever the design
     changes (custom_editor.html syncDesignPanel), from what the page shows now: the choice in use is marked. A
     group the page has nothing for says why in one line and offers nothing. */
  var fontsAsked = {};
  /* the samples are shown in their own fonts: the editor's page asks for those families once (the site's page
     loads its own, editor-canvas.js) */
  function askFonts(doc, pairs) {
    var need = [];
    pairs.forEach(function (p) {
      [p.heading, p.body].forEach(function (f) {
        var name = String(f || '').replace(/[^A-Za-z0-9 ]/g, '').trim();
        if (name && !fontsAsked[name]) { fontsAsked[name] = 1; need.push('family=' + name.replace(/ /g, '+') + ':wght@400;700'); }
      });
    });
    if (!need.length) return;
    var link = doc.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?' + need.join('&') + '&display=swap';
    doc.head.appendChild(link);
  }
  function el(doc, tag, cls, text) {
    var n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function choice(doc, cls, attr, id, on, name) {
    var b = el(doc, 'button', 'dp-pick ' + cls + (on ? ' on' : ''));
    b.type = 'button';
    b.setAttribute(attr, id);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.setAttribute('aria-label', name + (on ? ' (in use)' : ''));
    b.title = name + (on ? ' (in use)' : '');
    return b;
  }
  function group(doc, host, id, title, why) {
    var box = el(doc, 'div', 'field dp-group');
    box.id = id;
    box.appendChild(el(doc, 'span', 'dp-section-title', title));
    if (why) box.appendChild(el(doc, 'span', 'dp-na', why));
    host.appendChild(box);
    return box;
  }

  function draw(host, ui) {
    var doc = host.ownerDocument, info = ui.designPresets && ui.designPresets();
    /* a choice being clicked keeps the keyboard's place: the same choice is focused again once drawn */
    var active = doc.activeElement && host.contains(doc.activeElement) ? doc.activeElement : null;
    var focusAttr = active && ['data-dp-palette', 'data-dp-fonts', 'data-dp-shape'].filter(function (a) { return active.hasAttribute(a); })[0];
    var focusId = focusAttr ? active.getAttribute(focusAttr) : '';
    host.textContent = '';
    if (!info) return;

    /* colours: one strip per palette — the ground, with the words on it and the brand colour as a button */
    var colours = group(doc, host, 'dp-palettes', 'Colours', info.palettes.length ? '' : info.why.palettes);
    if (info.palettes.length) {
      var grid = el(doc, 'div', 'dp-pal-grid');
      grid.setAttribute('role', 'group'); grid.setAttribute('aria-label', 'Colour palettes');
      info.palettes.forEach(function (p) {
        var b = choice(doc, 'dp-pal', 'data-dp-palette', p.id, p.on, p.label);
        var strip = el(doc, 'span', 'dp-pal-strip');
        strip.setAttribute('aria-hidden', 'true');
        strip.style.background = p.bg; strip.style.color = p.text; strip.style.borderColor = p.surface;
        var aa = el(doc, 'b', '', 'Aa');
        var soft = el(doc, 'i', 'dp-pal-soft'); soft.style.background = p.surface;
        var btn = el(doc, 'i', 'dp-pal-btn'); btn.style.background = T.fillFor(p.theme) || p.theme;
        strip.appendChild(aa); strip.appendChild(soft); strip.appendChild(btn);
        b.appendChild(strip);
        b.appendChild(el(doc, 'span', 'dp-pick-name', p.label));
        grid.appendChild(b);
      });
      colours.appendChild(grid);
      if (info.brandOnly) colours.appendChild(el(doc, 'span', 'hint', 'On this design a palette changes the brand colour: buttons, links and accents.'));
    }

    /* fonts: a real sample of each pair, in its own fonts */
    var fonts = group(doc, host, 'dp-fontpairs', 'Fonts', info.fontPairs.length ? '' : info.why.fontPairs);
    if (info.fontPairs.length) {
      askFonts(doc, info.fontPairs);
      var list = el(doc, 'div', 'dp-font-grid');
      list.setAttribute('role', 'group'); list.setAttribute('aria-label', 'Font pairs');
      info.fontPairs.forEach(function (p) {
        var name = p.label + ': ' + p.heading + (p.bodyApplies && p.body !== p.heading ? ' with ' + p.body : '');
        var b = choice(doc, 'dp-font', 'data-dp-fonts', p.id, p.on, name);
        var aa = el(doc, 'span', 'dp-font-aa', 'Aa'); aa.setAttribute('aria-hidden', 'true');
        aa.style.fontFamily = T.stack(p.heading);
        var words = el(doc, 'span', 'dp-font-words');
        var h = el(doc, 'strong', '', p.label); h.style.fontFamily = T.stack(p.heading);
        var t = el(doc, 'small', '', p.heading + (p.bodyApplies && p.body !== p.heading ? ' headings, ' + p.body + ' text' : p.bodyApplies ? ' for headings and text' : ' headings'));
        t.style.fontFamily = T.stack(p.bodyApplies ? p.body : p.heading);
        words.appendChild(h); words.appendChild(t);
        b.appendChild(aa); b.appendChild(words);
        list.appendChild(b);
      });
      fonts.appendChild(list);
    }

    /* buttons and corners: each shape drawn as a little button */
    var shapes = group(doc, host, 'dp-shapes', 'Buttons and corners', info.shapes.length ? '' : info.why.shapes);
    if (info.shapes.length) {
      var row = el(doc, 'div', 'dp-shape-grid');
      row.setAttribute('role', 'group'); row.setAttribute('aria-label', 'Button shapes');
      info.shapes.forEach(function (s) {
        var b = choice(doc, 'dp-shape', 'data-dp-shape', s.id, s.on, s.label);
        var pic = el(doc, 'i', 'dp-shape-btn'); pic.setAttribute('aria-hidden', 'true');
        pic.style.borderRadius = parseInt(s.radius, 10) > 40 ? '999px' : s.radius;
        pic.style.background = info.brand ? (T.fillFor(info.brand) || info.brand) : '';
        b.appendChild(pic);
        b.appendChild(el(doc, 'span', 'dp-pick-name', s.label));
        row.appendChild(b);
      });
      shapes.appendChild(row);
    }

    if (focusId) {
      var again = host.querySelector('[' + focusAttr + '="' + focusId + '"]');
      if (again) again.focus();
    }
  }

  /* one click, one choice: applied to the whole site and said with Undo (the choice in use does nothing) */
  function wire(host, ui) {
    host.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.dp-pick') : null;
      if (!b || !host.contains(b) || b.classList.contains('on')) return;
      var ok = false, said = '';
      if (b.hasAttribute('data-dp-palette')) { ok = ui.applyPalette(b.getAttribute('data-dp-palette')); said = 'Colours changed across the whole site.'; }
      else if (b.hasAttribute('data-dp-fonts')) { ok = ui.applyFontPair(b.getAttribute('data-dp-fonts')); said = 'Fonts changed across the whole site.'; }
      else if (b.hasAttribute('data-dp-shape')) { ok = ui.applyShape(b.getAttribute('data-dp-shape')); said = 'Buttons and corners changed across the whole site.'; }
      if (ok && ui.offerUndo) ui.offerUndo(said);
    });
  }

  return { MIN_TEXT: MIN_TEXT, PALETTES: PALETTES, FONT_PAIRS: FONT_PAIRS, FONT_PAIR_LIMIT: FONT_PAIR_LIMIT, SHAPES: SHAPES,
    palette: palette, palettes: palettes, fontPairs: fontPairs, draw: draw, wire: wire };
});
