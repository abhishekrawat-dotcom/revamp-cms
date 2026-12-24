/* window.RevampLanguages (ES5; loaded before editor-template-ui.js) — the site editor's "Languages…": a site in more
   than one language (functions/lib/site-lang.js, api-lang.js). The whole feature is behind the server's one switch:
   GET /api/event/site says `languagesOn: true` while it is on, and only then does the editor show the entry (More ›
   Languages…) or ask the server anything about languages (isOn; custom_editor.html calls ready()).

     More › Languages…        this site's languages: Hindi — 12 of 140 texts need translating — Live
                              "Add a language": the short list as buttons, "Other…" takes a name
     pick one                 ETB2B AI translates the saved site; the language then opens with every text
     a language               every text of the site, section by section: the words as written, and a box with the
                              translation, which a person can always change. A text whose words changed since it was
                              translated (or that was never translated) says "Needs translating". What is typed is
                              saved by itself. "Translate what changed" asks ETB2B AI for the rest; "See the site in
                              Hindi" opens the preview; "Send for approval" (or "Publish") puts it live as the site
                              itself goes live; "Remove this language" asks first.
     ETB2B AI did not answer  the server's own plain sentence is shown, and the person stays where they can type the
                              words; a language ETB2B AI could not start is offered "Add it anyway and type the words
                              myself" ({ byHand: true }).

   ?lang=<code> on the editor's address opens that language straight away (the check before Publish links there).
   The words (needWords, stateWords, sectionName, rowsOf, listHtml, unitHtml, sayErr) need nothing but what they are
   given, so functions/lib/editor-languages.test.js runs them in node. */
(function (root) {
  'use strict';

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function q(v) { return encodeURIComponent(String(v == null ? '' : v)); }
  function texts(n) { return n + (n === 1 ? ' text' : ' texts'); }

  /* the switch, as the saved site's answer carries it: anything but `languagesOn: true` is off */
  function isOn(site) { return !!site && site.languagesOn === true; }

  /* "12 of 140 texts need translating" | "All 140 texts are translated" | '' while it is not known */
  function needWords(l) {
    if (!l || l.total == null) return '';
    var total = +l.total || 0, need = +l.changed || 0;
    if (!total) return 'The site has no text to translate yet';
    if (!need) return total === 1 ? 'Its one text is translated' : 'All ' + total + ' texts are translated';
    return need + ' of ' + texts(total) + (need === 1 ? ' needs translating' : ' need translating');
  }
  /* -> { kind: 'live' | 'pending' | 'off', text } */
  function stateWords(l) {
    if (l && l.pending) return { kind: 'pending', text: 'Waiting for approval' };
    if (l && l.published) return (+l.version || 0) > (+l.publishedVersion || 0) ? { kind: 'live', text: 'Live · newer words not live yet' } : { kind: 'live', text: 'Live' };
    return { kind: 'off', text: 'Not live' };
  }
  /* a section as a person names it: "award-categories" -> "Award categories"; the head's texts keep the server's name */
  function sectionName(s) {
    s = String(s == null ? '' : s).replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!s) return 'Other texts';
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  var MARK_RE = /<\/?\d{1,3}\/?>/;
  var MARK_LINE = 'Some texts carry marks such as <1> and </1>. Keep them around the same words: they are the page’s formatting (bold, a link, an icon).';
  var LEAD = 'Every text of the site, as written and in this language. Change any box: what you type is saved by itself. Empty a box to show the words as written.';
  var LIST_LEAD = 'Your site can be read in more than one language. The design, pictures and sections stay the same in each: only the words change.';
  var UNSAVED_LINE = 'You have changes that are not saved yet. A language is made from the saved site: press Save to bring your latest words in.';
  var BUSY_ADD = 'ETB2B AI is translating the site… this can take a minute.';
  var BY_HAND = 'Add it anyway and type the words myself';

  /* the texts in page order, in groups of one section each: [{ name, units: [unit] }] */
  function rowsOf(units) {
    var groups = [], by = {};
    (units || []).forEach(function (u) {
      var name = sectionName(u.section);
      if (!by[name]) { by[name] = { name: name, units: [] }; groups.push(by[name]); }
      by[name].units.push(u);
    });
    return groups;
  }
  /* what to tell the person about a failed request: a refusal the server explains (and ETB2B AI's own failures, which
     the server words plainly) is said as it is; anything else the way the rest of the editor says it */
  function sayErr(err, core) {
    var said = (err && err.message) || '', status = err && typeof err.status === 'number' ? err.status : 0;
    var code = String((err && err.code) || '');
    if (said && status && (status < 500 || /^ai-|^translate-|^rate-limited$/.test(code))) return said;
    return core && core.errText ? core.errText(err) : (said || 'That could not be done. Please try again.');
  }
  /* true when adding failed because ETB2B AI could not translate (not because the request itself was wrong) */
  function aiFailed(err) {
    var status = err && typeof err.status === 'number' ? err.status : 0, code = String((err && err.code) || '');
    return /^ai-|^translate-|^rate-limited$/.test(code) || status === 429 || status >= 500 || status === 0;
  }

  function langRowHtml(l) {
    var st = stateWords(l), need = needWords(l);
    return '<li class="lang-row" data-lang-row="' + esc(l.code) + '">' +
      '<div class="lang-main"><div class="lang-top"><strong>' + esc(l.name) + '</strong>' + (l.native && l.native !== l.name ? '<span class="lang-native" lang="' + esc(l.code) + '">' + esc(l.native) + '</span>' : '') +
        '<span class="lang-mark lang-mark-' + st.kind + '">' + esc(st.text) + '</span></div>' +
        (need ? '<div class="lang-meta">' + esc(need) + '</div>' : '') + '</div>' +
      '<div class="lang-acts"><button type="button" class="btn btn-secondary btn-sm" data-lang-open="' + esc(l.code) + '">Open</button></div></li>';
  }
  /* d: GET /api/event/site/languages; o: { dirty } */
  function listHtml(d, o) {
    d = d || {}; o = o || {};
    var langs = d.languages || [], choices = d.choices || [];
    var html = '<p class="lang-lead">' + esc(LIST_LEAD) + '</p>';
    if (d.siteSaved === false) return html + '<p class="lang-note" role="status">Save the site first: a language is made from the saved site.</p>';
    if (o.dirty) html += '<p class="lang-note" role="status">' + esc(UNSAVED_LINE) + '</p>';
    html += langs.length ? '<ol class="lang-list">' + langs.map(langRowHtml).join('') + '</ol>'
      : '<p class="lang-empty">The site is in ' + esc((d.main && d.main.name) || 'one language') + ' only so far.</p>';
    html += '<div class="lang-add"><h4>Add a language</h4><div class="lang-choices">' +
      choices.map(function (c) {
        return '<button type="button" class="btn btn-secondary btn-sm" data-lang-add="' + esc(c.code) + '" data-lang-name="' + esc(c.name) + '">' + esc(c.name) +
          (c.native && c.native !== c.name ? ' <span lang="' + esc(c.code) + '">' + esc(c.native) + '</span>' : '') + '</button>';
      }).join('') + '</div>' +
      '<form class="lang-other" data-lang-other><label for="lang-other-name">Other…</label><input id="lang-other-name" type="text" maxlength="40" autocomplete="off" placeholder="Type a language, for example French">' +
      '<button type="submit" class="btn btn-secondary btn-sm">Add</button></form>' +
      '<p class="lang-hint">ETB2B AI translates the site; names of people, companies and the event stay as they are. You can change every word afterwards.</p></div>' +
      '<p class="lang-status" data-lang-status role="status" hidden></p>';
    return html;
  }
  /* one text: the words as written, and its box. l: { code, dir, name } */
  function unitHtml(u, i, l) {
    var need = u.state === 'changed' || !u.text;
    return '<li class="lang-unit' + (need ? ' is-need' : '') + '" data-lang-unit="' + i + '">' +
      '<div class="lang-src"><div class="lang-src-text">' + esc(u.key) + '</div>' +
        '<div class="lang-tags">' + (u.what ? '<span class="lang-tag">' + esc(u.what) + '</span>' : '') +
          (u.count > 1 ? '<span class="lang-tag">On the site ' + (+u.count) + ' times</span>' : '') +
          '<span class="lang-tag lang-tag-need" data-lang-need' + (need ? '' : ' hidden') + '>Needs translating</span>' +
          '<span class="lang-tag lang-tag-own" data-lang-own' + (!need && u.by === 'person' ? '' : ' hidden') + '>Your words</span></div></div>' +
      '<div class="lang-box"><textarea rows="2" maxlength="6000" lang="' + esc(l.code) + '" dir="' + (l.dir === 'rtl' ? 'rtl' : 'ltr') + '" aria-label="' + esc((l.name || 'Translation') + ' for: ' + String(u.key).replace(/<\/?\d{1,3}\/?>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120)) + '"' +
        ' placeholder="' + esc('Type the ' + (l.name || 'translated') + ' words') + '">' + esc(u.text || '') + '</textarea>' +
        '<div class="lang-row-msg" data-lang-row-msg role="status" hidden></div></div></li>';
  }
  function unitsHtml(units, l) {
    var at = {};
    (units || []).forEach(function (u, i) { at[u.key] = i; });
    return rowsOf(units).map(function (g) {
      return '<section class="lang-group" data-lang-group><h4>' + esc(g.name) + '</h4><ol class="lang-units">' +
        g.units.map(function (u) { return unitHtml(u, at[u.key], l); }).join('') + '</ol></section>';
    }).join('');
  }
  function previewUrl(eventId, code) { return '/preview/' + q(eventId) + '?lang=' + q(code); }

  /* ---------- the requests (asked only once the switch is known to be on) ---------- */
  function call(core, method, url, body) {
    var opts = { method: method };
    if (body !== undefined) { opts.body = JSON.stringify(body); opts.headers = { 'Content-Type': 'application/json' }; }
    return core.authedFetch(url, opts).then(function (res) {
      return res.text().then(function (t) {
        var d = null;
        try { d = t ? JSON.parse(t) : {}; } catch (e) { d = null; }
        if (res.ok && d) return d;
        var err = new Error((d && (d.error || d.message)) || '');
        err.status = res.status;
        if (d && typeof d === 'object') for (var k in d) if (Object.prototype.hasOwnProperty.call(d, k) && k !== 'error' && k !== 'message' && k !== 'status') err[k] = d[k];
        throw err;
      });
    }, function (err) {
      if (err && typeof err.status === 'number') throw err;
      var e = new Error(''); e.status = 0; if (err && err.code) e.code = err.code;
      throw e;
    });
  }

  /* o: { eventId, core: RevampCore, host: { openDialog, showToast }, state() -> { dirty } } */
  var ctx = null;
  function usable(o) { return !!(o && o.eventId && o.core && o.core.authedFetch && o.host && o.host.openDialog); }

  /* ---------- the list ---------- */
  function open(o) {
    o = o || ctx;
    if (!usable(o)) return null;
    var handle = o.host.openDialog({ title: 'Languages', bodyHtml: '<p class="lang-status" role="status">Loading the languages…</p>', actions: [{ label: 'Close', kind: 'secondary' }] });
    if (!handle || !handle.el) return handle || null;
    var el = handle.el, body = el.querySelector('.ed-dialog-body') || el, busy = false;
    el.classList.add('lang-dialog');
    function say(text, extraHtml) {
      var s = el.querySelector('[data-lang-status]');
      if (!s) return;
      s.textContent = text || '';
      if (extraHtml) s.insertAdjacentHTML('beforeend', ' ' + extraHtml);
      s.hidden = !text;
    }
    function lock(on) {
      busy = on;
      Array.prototype.forEach.call(el.querySelectorAll('[data-lang-add], [data-lang-open], [data-lang-other] button, [data-lang-other] input'), function (b) { b.disabled = on; });
    }
    function load() {
      call(o.core, 'GET', '/api/event/site/languages?eventId=' + q(o.eventId)).then(function (d) {
        if (!document.contains(el)) return;
        var s = (o.state && o.state()) || {};
        body.innerHTML = listHtml(d, { dirty: !!s.dirty });
      }, function (err) {
        if (!document.contains(el)) return;
        body.innerHTML = '<p class="lang-status" role="status">The languages could not be loaded — ' + esc(sayErr(err, o.core)) + ' <button type="button" class="btn btn-secondary btn-sm" data-lang-retry>Try again</button></p>';
      });
    }
    function add(lang, name, byHand) {
      if (busy || !lang) return;
      lock(true);
      say(byHand ? 'Adding ' + name + '…' : BUSY_ADD);
      var payload = { eventId: o.eventId, lang: lang };
      if (byHand) payload.byHand = true;
      call(o.core, 'POST', '/api/event/site/language', payload).then(function (out) {
        handle.close();
        openLanguage(o, out.lang || lang, out.message || '');
      }, function (err) {
        if (!document.contains(el)) return;
        lock(false);
        /* it is there already: open it */
        if (err && err.code === 'language-exists' && err.lang) { handle.close(); openLanguage(o, err.lang, ''); return; }
        if (!byHand && aiFailed(err)) {
          say(sayErr(err, o.core) + ' ' + name + ' was not added.', '<button type="button" class="btn btn-secondary btn-sm" data-lang-byhand="' + esc(lang) + '" data-lang-name="' + esc(name) + '">' + esc(BY_HAND) + '</button>');
        } else say(sayErr(err, o.core));
      });
    }
    el.addEventListener('click', function (e) {
      var t = e.target && e.target.closest ? e.target.closest('[data-lang-add], [data-lang-open], [data-lang-retry], [data-lang-byhand]') : null;
      if (!t) return;
      if (t.hasAttribute('data-lang-retry')) { body.innerHTML = '<p class="lang-status" role="status">Loading the languages…</p>'; load(); return; }
      if (t.hasAttribute('data-lang-open')) { handle.close(); openLanguage(o, t.getAttribute('data-lang-open'), ''); return; }
      if (t.hasAttribute('data-lang-byhand')) { add(t.getAttribute('data-lang-byhand'), t.getAttribute('data-lang-name') || 'The language', true); return; }
      add(t.getAttribute('data-lang-add'), t.getAttribute('data-lang-name') || 'The language', false);
    });
    el.addEventListener('submit', function (e) {
      if (!e.target || !e.target.hasAttribute || !e.target.hasAttribute('data-lang-other')) return;
      e.preventDefault();
      var input = e.target.querySelector('input'), name = String(input.value || '').replace(/\s+/g, ' ').trim();
      if (!name) { say('Type the language’s name, for example French.'); input.focus(); return; }
      add(name, name, false);
    });
    load();
    return handle;
  }

  /* ---------- one language: every text and its translation ---------- */
  function openLanguage(o, code, firstMessage) {
    o = o || ctx;
    if (!usable(o) || !code) return null;
    var removing = false, data = null, pending = {}, timer = null, saving = null, closed = false;
    var handle = o.host.openDialog({
      title: 'Languages', modal: true,
      bodyHtml: '<p class="lang-status" data-lang-status role="status">Loading the texts…</p><div data-lang-body></div>',
      actions: [
        { label: 'Remove this language', kind: 'ghost', aside: true, onClick: function () { askRemove(); return false; } },
        { label: 'All languages', kind: 'secondary', onClick: function () { leave(function () { open(o); }); return false; } },
        { label: 'Send for approval', kind: 'primary', onClick: function () { publish(); return false; } },
        { label: 'Done', kind: 'secondary', onClick: function () { leave(null); return false; } }
      ],
      onClose: function () { closed = true; }
    });
    if (!handle || !handle.el) return handle || null;
    var el = handle.el, status = el.querySelector('[data-lang-status]'), bodyEl = el.querySelector('[data-lang-body]');
    el.classList.add('lang-dialog', 'lang-dialog-wide');
    var foot = el.querySelectorAll('.modal-foot button'), removeBtn = foot[0], publishBtn = foot[2];
    publishBtn.hidden = true; removeBtn.hidden = true;

    function say(text, html) {
      status.textContent = text || '';
      if (html) status.insertAdjacentHTML('beforeend', (text ? ' ' : '') + html);
      status.hidden = !text && !html;
    }
    function langOf() { return { code: code, dir: data && data.dir, name: data && data.name }; }
    function needing() { return data.units.filter(function (u) { return !u.text; }).length; }
    function paintHead() {
      var head = el.querySelector('[data-lang-head]');
      if (!head) return;
      var need = needing(), st = stateWords(data);
      data.changed = need;
      head.innerHTML = '<span class="lang-mark lang-mark-' + st.kind + '">' + esc(st.text) + '</span> <span data-lang-count>' + esc(needWords({ total: data.units.length, changed: need })) + '</span>' +
        (data.pending && data.pending.reviewPath ? ' · <a href="' + esc(data.pending.reviewPath) + '" target="_blank" rel="noopener">Open the request</a>' : '') +
        (data.published && data.livePath ? ' · <a href="' + esc(data.livePath) + '" target="_blank" rel="noopener">Open the live ' + esc(data.name) + ' site</a>' : '');
      var tr = el.querySelector('[data-lang-translate]');
      if (tr) tr.disabled = !need;
      var same = data.published && (+data.version || 0) === (+data.publishedVersion || 0);
      publishBtn.hidden = false; removeBtn.hidden = false;
      publishBtn.textContent = same ? 'Live as it is' : data.approvalRequired === false ? 'Publish ' + data.name : data.pending ? 'Send again for approval' : 'Send for approval';
      publishBtn.disabled = !!same || !(+data.version || 0);
    }
    function render() {
      var h3 = el.querySelector('h3');
      if (h3) h3.textContent = data.name + (data.native && data.native !== data.name ? ' · ' + data.native : '');
      var marks = data.units.some(function (u) { return MARK_RE.test(u.key); });
      bodyEl.innerHTML =
        '<p class="lang-lead">' + esc(LEAD) + '</p>' + (marks ? '<p class="lang-hint">' + esc(MARK_LINE) + '</p>' : '') +
        '<div class="lang-bar"><span class="lang-head" data-lang-head></span><span class="lang-sp"></span>' +
          '<label class="lang-filter"><input type="checkbox" data-lang-filter> Only what needs translating</label>' +
          '<button type="button" class="btn btn-secondary btn-sm" data-lang-translate title="ETB2B AI translates the texts that have no translation. Your own words are never changed.">Translate what changed</button>' +
          '<a class="btn btn-ghost btn-sm" data-lang-preview href="' + esc(previewUrl(o.eventId, code)) + '" target="rv-lang-preview-' + esc(code) + '">See the site in ' + esc(data.name) + '</a></div>' +
        '<div class="lang-cols" aria-hidden="true"><span>' + esc((data.main && data.main.name) || 'As written') + '</span><span>' + esc(data.name) + '</span></div>' +
        (data.units.length ? '<div class="lang-all" data-lang-all>' + unitsHtml(data.units, langOf()) + '</div>' : '<p class="lang-empty">The saved site has no text to translate yet.</p>') +
        '<p class="lang-empty" data-lang-none hidden>Nothing needs translating.</p>';
      paintHead();
    }
    function load(message) {
      return call(o.core, 'GET', '/api/event/site/language?eventId=' + q(o.eventId) + '&lang=' + q(code)).then(function (d) {
        if (closed) return;
        data = d; data.units = d.units || [];
        var filterOn = !!(el.querySelector('[data-lang-filter]') || {}).checked;
        render();
        if (filterOn) { el.querySelector('[data-lang-filter]').checked = true; filter(); }
        var s = (o.state && o.state()) || {};
        say(message || (s.dirty ? UNSAVED_LINE : ''));
      }, function (err) {
        if (closed) return;
        if (data) { say(sayErr(err, o.core)); return; }
        say('The texts could not be loaded — ' + sayErr(err, o.core), err && err.code === 'language-not-found' ? '' : '<button type="button" class="btn btn-secondary btn-sm" data-lang-reload>Try again</button>');
      });
    }
    function filter() {
      var only = !!el.querySelector('[data-lang-filter]').checked, shown = 0;
      Array.prototype.forEach.call(el.querySelectorAll('[data-lang-group]'), function (g) {
        var any = false;
        Array.prototype.forEach.call(g.querySelectorAll('[data-lang-unit]'), function (li) {
          var hide = only && !li.classList.contains('is-need');
          li.hidden = hide; if (!hide) { any = true; shown++; }
        });
        g.hidden = !any;
      });
      var none = el.querySelector('[data-lang-none]');
      if (none) none.hidden = !(only && !shown);
    }

    /* what is typed is saved by itself: a moment after a box is left, or before anything that reads the saved words */
    function rowOf(i) { return el.querySelector('[data-lang-unit="' + i + '"]'); }
    function rowSay(i, text) {
      var li = rowOf(i), m = li && li.querySelector('[data-lang-row-msg]');
      if (m) { m.textContent = text || ''; m.hidden = !text; }
    }
    function queue(i) {
      var u = data.units[i], li = rowOf(i);
      if (!u || !li) return;
      var text = String(li.querySelector('textarea').value || '').replace(/[ \t\r\n\f]+/g, ' ').trim();
      if (text === (u.text || '')) { delete pending[i]; return; }
      pending[i] = text;
      rowSay(i, '');
      clearTimeout(timer);
      timer = setTimeout(flush, 700);
    }
    function took(i, text) {
      var u = data.units[i], li = rowOf(i);
      u.text = text; u.by = text ? 'person' : ''; u.state = text ? 'ok' : 'changed';
      if (!li) return;
      li.classList.toggle('is-need', !text);
      li.querySelector('[data-lang-need]').hidden = !!text;
      li.querySelector('[data-lang-own]').hidden = !text;
    }
    /* -> Promise<true when nothing is left unsaved> */
    function flush() {
      clearTimeout(timer);
      if (saving) return saving.then(flush);
      var ids = Object.keys(pending);
      if (!ids.length || !data) return Promise.resolve(true);
      var batch = ids.map(function (i) { return { i: +i, key: data.units[i].key, text: pending[i] }; });
      pending = {};
      say('Saving…');
      saving = call(o.core, 'PUT', '/api/event/site/language', { eventId: o.eventId, lang: code, changes: batch.map(function (c) { return { key: c.key, text: c.text }; }) }).then(function (out) {
        saving = null;
        batch.forEach(function (c) { took(c.i, c.text); });
        if (out && out.version) data.version = out.version;
        paintHead();
        if (!closed) say('Saved.');
        return Object.keys(pending).length ? flush() : true;
      }, function (err) {
        saving = null;
        /* one translation the server could not keep (a mark used wrongly): said on its own row; the others are sent again */
        var bad = err && err.code === 'translation-refused' && err.key != null ? batch.filter(function (c) { return c.key === err.key; })[0] : null;
        if (bad) {
          rowSay(bad.i, 'This one could not be saved: check the marks (such as <1> and </1>) are as in the words on the left, then change it again.');
          batch.forEach(function (c) { if (c !== bad && pending[c.i] === undefined) pending[c.i] = c.text; });
          return flush().then(function () { if (!closed) say('One text could not be saved. It is marked below.'); return false; });
        }
        batch.forEach(function (c) { if (pending[c.i] === undefined) pending[c.i] = c.text; });
        if (!closed) say('Your words are not saved yet — ' + sayErr(err, o.core), '<button type="button" class="btn btn-secondary btn-sm" data-lang-save>Save again</button>');
        return false;
      });
      return saving;
    }
    function lock(on) {
      Array.prototype.forEach.call(el.querySelectorAll('.modal-foot button, [data-lang-translate]'), function (b) { b.disabled = on; });
      if (!on && data) paintHead();
    }
    function translate() {
      flush().then(function (ok) {
        if (!ok) return;
        lock(true);
        say('ETB2B AI is translating what changed… this can take a minute.');
        call(o.core, 'POST', '/api/event/site/language/translate', { eventId: o.eventId, lang: code }).then(function (out) {
          return load(out.message || 'Translated.');
        }, function (err) {
          say(sayErr(err, o.core) + ' You can type the words yourself in any box below.');
        }).then(function () { lock(false); });
      });
    }
    function publish() {
      flush().then(function (ok) {
        if (!ok) return;
        lock(true);
        say(data.approvalRequired === false ? 'Publishing ' + data.name + '…' : 'Sending ' + data.name + ' for approval…');
        call(o.core, 'POST', '/api/event/site/language/request', { eventId: o.eventId, lang: code, origin: root.location ? root.location.origin : '' }).then(function (out) {
          return load('').then(function () {
            if (out.status === 'published') say(data.name + ' is live. Visitors see it within about a minute.', out.publishedPath ? '<a href="' + esc(out.publishedPath) + '" target="_blank" rel="noopener">Open it</a>' : '');
            else say(data.name + ' was sent for approval. It goes live once an approver approves it.', out.reviewPath ? '<a href="' + esc(out.reviewPath) + '" target="_blank" rel="noopener">Open the request</a>' : '');
          });
        }, function (err) {
          say(sayErr(err, o.core));
        }).then(function () { lock(false); });
      });
    }
    function askRemove() {
      if (removing || !data) return;
      var live = !!data.published;
      say('', '<span class="lang-ask" role="alertdialog"><b>Remove ' + esc(data.name) + ' from the site?</b> ' +
        (live ? 'Within about a minute, its address leads to the ' + esc((data.main && data.main.name) || 'main') + ' site. ' : '') +
        'Its words are kept: add ' + esc(data.name) + ' again and they come back. ' +
        '<button type="button" class="btn btn-secondary btn-sm" data-lang-keep>Keep ' + esc(data.name) + '</button> ' +
        '<button type="button" class="btn btn-danger btn-sm" data-lang-remove>Remove ' + esc(data.name) + '</button></span>');
      var keep = el.querySelector('[data-lang-keep]');
      if (keep) keep.focus();
    }
    function remove() {
      removing = true;
      clearTimeout(timer); pending = {};
      say('Removing ' + data.name + '…');
      call(o.core, 'POST', '/api/event/site/language/remove', { eventId: o.eventId, lang: code }).then(function () {
        var name = data.name;
        handle.close();
        if (o.host.showToast) o.host.showToast(name + ' was removed from the site.');
        open(o);
      }, function (err) { removing = false; say(sayErr(err, o.core)); });
    }
    /* closing waits for what was typed to be saved; words that cannot be saved keep the language open */
    function leave(then) {
      var boxes = el.querySelectorAll('[data-lang-unit] textarea');
      Array.prototype.forEach.call(boxes, function (t) { var li = t.closest('[data-lang-unit]'); if (li && data) queue(+li.getAttribute('data-lang-unit')); });
      flush().then(function (ok) {
        if (!ok && Object.keys(pending).length) return;
        handle.close();
        if (then) then();
      });
    }

    el.addEventListener('change', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      if (t.hasAttribute('data-lang-filter')) { filter(); return; }
      var li = t.tagName === 'TEXTAREA' ? t.closest('[data-lang-unit]') : null;
      if (li && data) queue(+li.getAttribute('data-lang-unit'));
    });
    el.addEventListener('click', function (e) {
      var t = e.target && e.target.closest ? e.target.closest('[data-lang-translate], [data-lang-preview], [data-lang-reload], [data-lang-save], [data-lang-keep], [data-lang-remove]') : null;
      if (!t) return;
      if (t.hasAttribute('data-lang-translate')) return translate();
      if (t.hasAttribute('data-lang-reload')) { say('Loading the texts…'); return load(''); }
      if (t.hasAttribute('data-lang-save')) return flush();
      if (t.hasAttribute('data-lang-keep')) return say('');
      if (t.hasAttribute('data-lang-remove')) return remove();
      /* the preview shows the saved words: what was typed is saved first, then the same tab is shown again */
      e.preventDefault();
      var href = t.getAttribute('href'), name = t.getAttribute('target');
      var boxNow = document.activeElement && document.activeElement.closest ? document.activeElement.closest('[data-lang-unit]') : null;
      if (boxNow) queue(+boxNow.getAttribute('data-lang-unit'));
      var win = root.open ? root.open('about:blank', name) : null;
      flush().then(function () { if (win) win.location.replace(href + '&t=' + Date.now()); else if (root.location) root.location.href = href; });
    });
    load(firstMessage || '');
    return handle;
  }

  /* ---------- the editor's side (custom_editor.html) ---------- */
  function on() {
    var ui = root.RevampTemplateUI;
    return !!(ui && typeof ui.languagesOn === 'function' && ui.languagesOn() === true);
  }
  /* shows or hides More › Languages… as the switch says (called as More opens, and once the site is open) */
  function syncEntry() {
    var b = root.document && root.document.getElementById('rail-more-languages');
    if (b) b.hidden = !on();
    return on();
  }
  /* o: { eventId, core, host, state } — kept for the menu entry; ?lang=<code> opens that language */
  function ready(o) {
    ctx = o || null;
    if (!syncEntry() || !usable(ctx)) return false;
    var m = /[?&]lang=([a-z]{2,3})(?:&|$)/.exec(String(root.location && root.location.search || ''));
    if (m) openLanguage(ctx, m[1], '');
    return true;
  }
  function openFromMenu() { return on() && usable(ctx) ? open(ctx) : null; }

  var api = {
    isOn: isOn, on: on, ready: ready, syncEntry: syncEntry, open: open, openLanguage: openLanguage, openFromMenu: openFromMenu,
    needWords: needWords, stateWords: stateWords, sectionName: sectionName, rowsOf: rowsOf, listHtml: listHtml, unitHtml: unitHtml, unitsHtml: unitsHtml,
    sayErr: sayErr, aiFailed: aiFailed, previewUrl: previewUrl,
    LEAD: LEAD, LIST_LEAD: LIST_LEAD, MARK_LINE: MARK_LINE, UNSAVED_LINE: UNSAVED_LINE, BUSY_ADD: BUSY_ADD, BY_HAND: BY_HAND
  };
  root.RevampLanguages = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : this);
