/* window.RevampVersions (ES5; loaded before editor-template-ui.js) — the site editor's "Earlier versions" (the owner,
   5 Dec 2026). Every Save keeps a numbered version of the page; this is where a person sees them, newest first, looks
   at one, and brings one back, without asking an approver or digging in the console.

     More › Earlier versions      one list in the editor's own dialog (custom_editor.html openDialog), 30 at a time,
                                  "Show older" for more:
                                    Version 24 — today 3:10 pm — Asha Verma — 2 sections edited (Banner, Agenda)
                                  an automatic version says "updated automatically" in place of a name, the live one
                                  is marked "Live now", the one in the editor "You are here"
     Look at it                   that version, read-only, in the preview that exists (/preview/<id>?version=N), new tab
     Go back to this version      brings its page into the editor as UNSAVED work (editor-template-ui.js
                                  bringBackVersion). Saving it makes a NEW version: nothing is deleted, the history
                                  only grows. No question is asked unless there are unsaved changes, and then it is the
                                  editor's own unsaved-changes question.

   The words (whenWords, personName, rowWords, backLine, listHtml) need nothing but what they are given, so
   functions/lib/site-versions.test.js runs them in node. */
(function (root) {
  'use strict';

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  /* how a moment is read: on this computer's clock, as the rest of the editor writes times (RevampCore.fmtDate) */
  var LOCAL = {
    parts: function (iso) {
      var d = new Date(iso);
      return isNaN(d) ? null : { y: d.getFullYear(), m: d.getMonth(), d: d.getDate(), hh: d.getHours(), mm: d.getMinutes() };
    }
  };
  function clock(p) { return (p.hh % 12 || 12) + ':' + (p.mm < 10 ? '0' : '') + p.mm + ' ' + (p.hh < 12 ? 'am' : 'pm'); }
  function dayNumber(p) { return Math.round(Date.UTC(p.y, p.m, p.d) / 86400000); }
  /* "today 3:10 pm", "yesterday 9:02 am", "3 Dec, 3:10 pm", and with its year when that is not this one
     ("28 Dec 2025, 3:10 pm"); '' for no moment. now: the moment it is read at; zone: how moments are read (LOCAL) */
  function whenWords(iso, now, zone) {
    zone = zone || LOCAL;
    var p = iso ? zone.parts(iso) : null, n = zone.parts(now || new Date().toISOString());
    if (!p) return '';
    if (!n) n = p;
    var days = dayNumber(n) - dayNumber(p);
    if (days === 0) return 'today ' + clock(p);
    if (days === 1) return 'yesterday ' + clock(p);
    return p.d + ' ' + MON[p.m] + (p.y !== n.y ? ' ' + p.y : '') + ', ' + clock(p);
  }

  /* A person as the logs name them (activity-words.js personName): their name, read from their company address
     ("asha.verma@…" -> "Asha Verma"). Anything that is not an address is shown as it is. */
  function personName(by) {
    var b = String(by == null ? '' : by).trim(), at = b.indexOf('@');
    if (!b || b === 'system' || b === 'platform') return 'ETB2B EventSphere';
    if (at <= 0) return b;
    var parts = b.slice(0, at).split(/[._+-]+/).filter(function (x) { return /[a-z]/i.test(x); });
    if (!parts.length) return b;
    return parts.map(function (x) { return x.charAt(0).toUpperCase() + x.slice(1).toLowerCase(); }).join(' ');
  }

  var WHY = {
    'not-kept': 'Saved before versions could be brought back. You can still look at it.',
    'designed-again': 'The site was designed again after this version, so it cannot be brought back. You can still look at it.',
    'other-design': 'Made on another design, so it cannot be brought back. You can still look at it.'
  };

  /* The words of one row. row: a version as GET /api/event/site/versions lists it; ctx: { here: the version in the
     editor, dirty: the editor holds unsaved changes, now, zone }
     -> { title, when, who, what, marks: [{ kind, text }], line, note, canBringBack } */
  function rowWords(row, ctx) {
    ctx = ctx || {};
    var v = +row.version;
    var when = whenWords(row.at, ctx.now, ctx.zone);
    var who = row.automatic ? 'updated automatically' : personName(row.by);
    var what = String(row.summary || '').trim() || 'saved';
    var names = (row.sections || []).filter(Boolean);
    if (names.length && !row.first) what += ' (' + names.join(', ') + (row.moreSections > 0 ? ' and ' + row.moreSections + ' more' : '') + ')';
    var marks = [];
    if (row.live) marks.push({ kind: 'live', text: 'Live now' });
    var here = ctx.here === v;
    if (here) marks.push({ kind: 'here', text: 'You are here' });
    /* the version in the editor has nothing to go back to, unless unsaved changes sit on top of it */
    var can = !!row.canBringBack && (!here || !!ctx.dirty);
    return {
      title: 'Version ' + v, when: when, who: who, what: what, marks: marks,
      line: ['Version ' + v, when, who, what].filter(Boolean).join(' — '),
      note: row.canBringBack ? '' : (WHY[row.why] || WHY['not-kept']),
      canBringBack: can
    };
  }

  /* said before (the button's own line) and after (the editor's toast) */
  function backLine(version) { return 'This brings version ' + version + ' back as your working copy. Save to keep it; nothing is lost.'; }
  function backDoneLine(version) { return 'Version ' + version + ' is back as your working copy. Save to keep it; nothing is lost.'; }
  var LEAD = 'Every Save keeps a version. Going back to one brings it into the editor as your working copy: save to keep it, and nothing is lost.';
  var EMPTY = 'Nothing has been saved yet. Every Save keeps a version you can come back to.';

  /* that version, read-only, in the preview (no editing tools on it; its ribbon says which version it is) */
  function lookUrl(eventId, version) { return '/preview/' + encodeURIComponent(eventId) + '?version=' + encodeURIComponent(version); }

  function rowHtml(row, ctx) {
    var w = rowWords(row, ctx), v = +row.version;
    return '<li class="ver-row' + (ctx && ctx.here === v ? ' is-here' : '') + '" data-ver="' + v + '" aria-label="' + esc(w.line) + '">' +
      '<div class="ver-main">' +
        '<div class="ver-top"><strong>' + esc(w.title) + '</strong>' +
          w.marks.map(function (m) { return '<span class="ver-mark ver-mark-' + m.kind + '">' + esc(m.text) + '</span>'; }).join('') + '</div>' +
        '<div class="ver-meta">' + esc([w.when, w.who].filter(Boolean).join(' — ')) + '</div>' +
        '<div class="ver-what">' + esc(w.what) + '</div>' +
        (w.note ? '<div class="ver-note">' + esc(w.note) + '</div>' : '') +
      '</div>' +
      '<div class="ver-acts">' +
        '<a class="btn btn-ghost btn-sm" data-ver-look href="' + esc(lookUrl(ctx.eventId, v)) + '" target="_blank" rel="noopener" title="Opens version ' + v + ' in a new tab. Nothing changes.">Look at it</a>' +
        (w.canBringBack ? '<button type="button" class="btn btn-secondary btn-sm" data-ver-back="' + v + '" title="' + esc(backLine(v)) + '">Go back to this version</button>' : '') +
      '</div>' +
    '</li>';
  }
  /* rows: versions newest first; ctx: rowWords' plus eventId -> the rows' markup */
  function listHtml(rows, ctx) {
    return (rows || []).map(function (r) { return rowHtml(r, ctx || {}); }).join('');
  }

  /* Opens the list. o: { eventId, core: RevampCore (fetchSiteVersions), host (openDialog), state() -> { here, dirty },
     bringBack(version) } -> the dialog's handle, or null when it cannot open */
  function open(o) {
    if (!o || !o.eventId || !o.host || !o.host.openDialog || !o.core || !o.core.fetchSiteVersions) return null;
    var handle = o.host.openDialog({
      title: 'Earlier versions',
      bodyHtml: '<p class="ver-lead">' + esc(LEAD) + '</p>' +
        '<ol class="ver-list" data-ver-list></ol>' +
        '<p class="ver-status" data-ver-status role="status">Loading the versions…</p>' +
        '<p class="ver-more" data-ver-more hidden><button type="button" class="btn btn-secondary btn-sm" data-ver-older>Show older</button></p>',
      actions: [{ label: 'Close', kind: 'secondary' }]
    });
    if (!handle || !handle.el) return handle || null;
    var el = handle.el;
    el.classList.add('ver-dialog');
    var list = el.querySelector('[data-ver-list]'), status = el.querySelector('[data-ver-status]'), more = el.querySelector('[data-ver-more]');
    var next = null, loading = false, shown = 0;
    function ctx() {
      var s = (o.state && o.state()) || {};
      return { eventId: o.eventId, here: s.here, dirty: !!s.dirty };
    }
    function say(text, retry) {
      status.textContent = text || '';
      status.hidden = !text;
      if (retry) {
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'btn btn-secondary btn-sm'; b.textContent = 'Try again';
        b.addEventListener('click', function () { load(next); });
        status.appendChild(document.createTextNode(' '));
        status.appendChild(b);
      }
    }
    function load(before) {
      if (loading) return;
      loading = true;
      more.hidden = true;
      say(shown ? 'Loading older versions…' : 'Loading the versions…');
      o.core.fetchSiteVersions(o.eventId, before).then(function (out) {
        loading = false;
        if (!document.contains(el)) return;
        var rows = (out && out.versions) || [];
        list.insertAdjacentHTML('beforeend', listHtml(rows, ctx()));
        shown += rows.length;
        next = out && out.older ? out.next : null;
        more.hidden = !next;
        say(shown ? '' : EMPTY);
      }, function (err) {
        loading = false;
        if (!document.contains(el)) return;
        next = before || null;
        say('The versions could not be loaded' + (o.core.errText ? ' — ' + o.core.errText(err) : '.'), true);
      });
    }
    el.addEventListener('click', function (e) {
      var t = e.target && e.target.closest ? e.target.closest('[data-ver-back], [data-ver-older]') : null;
      if (!t) return;
      if (t.hasAttribute('data-ver-older')) { load(next); return; }
      var version = parseInt(t.getAttribute('data-ver-back'), 10);
      if (!(version > 0)) return;
      handle.close();
      if (o.bringBack) o.bringBack(version);
    });
    load(null);
    return handle;
  }

  root.RevampVersions = {
    open: open, whenWords: whenWords, personName: personName, rowWords: rowWords, listHtml: listHtml,
    backLine: backLine, backDoneLine: backDoneLine, lookUrl: lookUrl, LEAD: LEAD, EMPTY: EMPTY, WHY: WHY
  };
})(typeof window !== 'undefined' ? window : this);
