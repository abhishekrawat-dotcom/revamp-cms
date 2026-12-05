/* A long list of speakers on a published or previewed site: the first 12, "View all", and a search.

   WHY. An event with 40 or 60 speakers was one long scroll: a visitor looking for one person, or for the agenda
   below, had to pass every card. Now a list of MORE THAN 12 people shows its first 12 (the event's own order), a
   button that opens the rest in place ("View all 60 speakers", then "Show fewer"), and a search box that looks
   through all of them as the visitor types, by name, role or company. A list of 12 or fewer is never touched: its
   page does not even load this file (lib/api.js publishTransform adds it only where a list is marked).

   The mark is written where the page is drawn (templates/_shared/rv-draw.js markMany, by the editor and the server
   alike): data-rv-many="speakers" on the element holding the cards. Every card stays in the page's HTML — for search
   engines, and for a browser without scripts, where everyone shows as before. In the site editor nothing is hidden
   (the list is being edited); its live view gets a small note instead.

   Cards: an AI-designed list's [data-rv-repeat-template="speakers"], a real template's [data-rv-item="speakers"].
   Groups: when the cards sit in blocks marked data-rv-speaker-group, the first 12 are the first rows of each block in
   turn (four at a time), and a block with nobody to show is hidden with its heading.
   An awards site's people are its jury (body[data-rv-awards]): the words say "jury members".

   Plain ES5, no dependencies. window.RevampSpeakers = { init(root), SHOWN } (init is run once when the page is ready;
   calling it again takes up any list drawn since). */
(function () {
  'use strict';
  var w = window, d = document;
  var SHOWN = 12, ROW = 4, CARD = '[data-rv-repeat-template="speakers"], [data-rv-item="speakers"]';
  var uid = 0;

  function each(list, fn) { Array.prototype.forEach.call(list || [], fn); }
  function el(tag, cls, text) {
    var n = d.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  /* what is compared: lower case, accents taken off ("José" is found by "jose"), spaces evened out */
  function plain(s) {
    s = String(s == null ? '' : s).toLowerCase();
    try { s = s.normalize('NFD').replace(/[̀-ͯ]/g, ''); } catch (e) { /* an old browser: as typed */ }
    return s.replace(/\s+/g, ' ').trim();
  }
  function wordsOf(card) {
    var parts = [];
    each(card.querySelectorAll('[data-rv-field="n"], [data-rv-field="r"], [data-rv-field="c"]'), function (f) { parts.push(f.textContent); });
    if (card.getAttribute('data-rv-field')) parts.push(card.textContent);
    /* a real template's card has no named fields: its words (a profile kept in a <template> is not among them) */
    return plain(parts.length ? parts.join(' ') : card.textContent);
  }
  function editing() {
    var r = d.documentElement;
    return r.hasAttribute('data-rv-editing') || r.hasAttribute('data-rv-editor-mode');
  }
  function nouns() {
    return d.body && d.body.hasAttribute('data-rv-awards')
      ? { one: 'jury member', many: 'jury members', ask: 'Search the jury by name or company' }
      : { one: 'speaker', many: 'speakers', ask: 'Search speakers by name or company' };
  }
  function count(n, noun) { return n + ' ' + (n === 1 ? noun.one : noun.many); }

  /* the first 12: the list's own order; with groups, a row of each group in turn */
  function firstOnes(cards, groupOf) {
    var groups = [], rows = [], out = [];
    cards.forEach(function (c) {
      var g = groupOf(c), at = groups.indexOf(g);
      if (at === -1) { groups.push(g); rows.push([c]); } else rows[at].push(c);
    });
    if (groups.length < 2) return cards.slice(0, SHOWN);
    var taken = rows.map(function () { return 0; }), moved = true;
    while (out.length < SHOWN && moved) {
      moved = false;
      for (var i = 0; i < rows.length && out.length < SHOWN; i++) {
        var take = rows[i].slice(taken[i], taken[i] + Math.min(ROW, SHOWN - out.length));
        if (take.length) { out = out.concat(take); taken[i] += take.length; moved = true; }
      }
    }
    return out;
  }

  function setup(list) {
    if (list.hasAttribute('data-rv-many-ready')) return;
    var cards = [];
    each(list.querySelectorAll(CARD), function (c) { if (c.closest('[data-rv-many]') === list) cards.push(c); });
    if (cards.length <= SHOWN) return;
    list.setAttribute('data-rv-many-ready', '');
    var noun = nouns();

    if (editing()) {
      /* the editor's live view: everyone shows, and a line says what a visitor gets (the editor's own: never saved) */
      var note = el('p', 'rv-sp-note', 'Visitors see the first ' + SHOWN + ' with View all and a search.');
      note.setAttribute('data-rv-editor', '');
      list.parentNode.insertBefore(note, list);
      return;
    }

    function groupOf(c) { return c.closest('[data-rv-speaker-group]'); }
    var first = firstOnes(cards, groupOf), text = cards.map(wordsOf);
    var state = { open: false, query: '' };
    var id = 'rv-sp-' + (++uid);
    if (!list.id) list.id = id + '-list';

    /* ---- the search box, above the list ---- */
    var bar = el('div', 'rv-sp-bar');
    bar.setAttribute('role', 'search');
    var label = el('label', 'rv-sp-sr', noun.ask);
    label.setAttribute('for', id + '-q');
    var field = el('div', 'rv-sp-field');
    var input = el('input', 'rv-sp-input');
    input.type = 'search'; input.id = id + '-q';
    input.setAttribute('placeholder', noun.ask);
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('spellcheck', 'false');
    input.setAttribute('enterkeyhint', 'search');
    input.setAttribute('aria-controls', list.id);
    var clear = el('button', 'rv-sp-clear', '×');
    clear.type = 'button';
    clear.setAttribute('aria-label', 'Clear search');
    clear.hidden = true;
    field.appendChild(input); field.appendChild(clear);
    var status = el('p', 'rv-sp-count');
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    bar.appendChild(label); bar.appendChild(field); bar.appendChild(status);
    list.parentNode.insertBefore(bar, list);

    /* ---- under the list: nobody found, and View all / Show fewer ---- */
    var none = el('p', 'rv-sp-none');
    none.hidden = true;
    var noneText = el('span', ''), noneClear = el('button', 'rv-sp-link', 'Clear search');
    noneClear.type = 'button';
    none.appendChild(noneText); none.appendChild(d.createTextNode(' ')); none.appendChild(noneClear);
    var more = el('div', 'rv-sp-more');
    var toggle = el('button', 'rv-sp-toggle');
    toggle.type = 'button';
    toggle.setAttribute('aria-controls', list.id);
    more.appendChild(toggle);
    var after = list.nextSibling;
    list.parentNode.insertBefore(none, after);
    list.parentNode.insertBefore(more, after);

    function show(card, yes) {
      if (yes) { if (card.hasAttribute('data-rv-sp-off')) { card.removeAttribute('data-rv-sp-off'); card.hidden = false; } }
      else if (!card.hasAttribute('data-rv-sp-off')) { card.setAttribute('data-rv-sp-off', ''); card.hidden = true; }
    }
    /* -> the cards that were hidden before and show now */
    function draw() {
      var q = plain(state.query), tokens = q ? q.split(' ') : [], shown = 0, fresh = [];
      cards.forEach(function (card, i) {
        var yes = tokens.length
          ? tokens.every(function (t) { return text[i].indexOf(t) !== -1; })
          : state.open || first.indexOf(card) !== -1;
        if (yes) { shown++; if (card.hasAttribute('data-rv-sp-off')) fresh.push(card); }
        show(card, yes);
      });
      each(list.querySelectorAll('[data-rv-speaker-group]'), function (g) {
        var any = false;
        each(g.querySelectorAll(CARD), function (c) { if (!c.hasAttribute('data-rv-sp-off')) any = true; });
        show(g, any);
      });
      clear.hidden = !state.query;
      none.hidden = !(tokens.length && !shown);
      if (!none.hidden) noneText.textContent = 'No ' + noun.many + ' match “' + String(state.query).trim() + '”.';
      more.hidden = !!tokens.length;
      toggle.textContent = state.open ? 'Show fewer' : 'View all ' + count(cards.length, noun);
      toggle.setAttribute('aria-expanded', state.open ? 'true' : 'false');
      status.textContent = tokens.length ? count(shown, noun)
        : state.open ? count(cards.length, noun) : shown + ' of ' + count(cards.length, noun);
      return fresh;
    }
    function resetSearch(focus) {
      state.query = ''; input.value = '';
      draw();
      if (focus) input.focus();
    }

    input.addEventListener('input', function () { state.query = input.value; draw(); });
    input.addEventListener('keydown', function (e) {
      if ((e.key === 'Escape' || e.key === 'Esc') && state.query) { e.preventDefault(); resetSearch(false); }
    });
    clear.addEventListener('click', function () { resetSearch(true); });
    noneClear.addEventListener('click', function () { resetSearch(true); });
    toggle.addEventListener('click', function () {
      state.open = !state.open;
      var fresh = draw();
      if (state.open && fresh.length) {
        /* the keyboard and a screen reader go on from the first person just shown */
        var target = fresh[0];
        if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
        try { target.focus({ preventScroll: false }); } catch (e) { try { target.focus(); } catch (e2) { /* stays on the button */ } }
      } else if (!state.open) {
        /* the list is short again: the button stays in sight, under it, without any gliding */
        try { toggle.scrollIntoView({ block: 'nearest' }); } catch (e) { /* an old browser */ }
      }
    });
    draw();
  }

  function init(root) {
    each((root && root.querySelectorAll ? root : d).querySelectorAll('[data-rv-many="speakers"]'), function (list) {
      try { setup(list); } catch (err) { if (w.console) w.console.error('[revamp] the speakers list could not be shortened:', err); }
    });
  }

  w.RevampSpeakers = { init: init, SHOWN: SHOWN };
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', function () { init(d); });
  else init(d);
})();
