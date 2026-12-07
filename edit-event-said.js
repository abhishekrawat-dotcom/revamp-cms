/* Two small parts of the event console (the owner, 5 Dec 2026), each typed in one place:

   CONTENT › TESTIMONIALS (route content/testimonials) — what people said about the event, typed once. It is the
   one list the event has always kept for search engines (events/<id>.settings.seo.testimonials; Settings › Search
   and sharing shows the same list, with each one's tick and rating for search engines): nothing is stored twice.
   The site's "What people say" section — added in one click from the site editor's Add section — shows this list
   and follows it, as the FAQ section follows Content › FAQ. Saved through PATCH /api/event (settings.seo), the way
   the list has always been saved; each change is saved at once and drawn into the site's saved copy.

   BASICS › ANNOUNCEMENT — the bar above the top of every page of the site ("Venue changed", "Last 50 seats",
   "Agenda is live"): the line (120 characters), an optional link (a web address, or the registration form) and the
   last day it shows (the event's last day unless another is picked). Saved on its own, as the banner video is
   (settings.announcement, functions/lib/announcement.js); empty = no bar. It reaches the site as Content does: on
   the saved copy at once, live once approved (the bar above the tab says where it is).

   The console hands this file what it needs of its own (edit-event.html, CTX.said): its dialogs and field errors,
   the picture tag, the editor's address and "this changed the site" (contentChanged). ES5, no build step. */
(function (global) {
  'use strict';

  var C = global.RevampCore;
  var MAX_LIST = 30, MAX_TEXT = 1500, MAX_LINE = 120;
  function $(id) { return document.getElementById(id); }
  function line(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); }
  function errText(err) { return (err && err.message) || 'Please try again.'; }
  function uid() { return 't' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36); }

  /* ================= Testimonials ================= */
  function listOf(ev) {
    var seo = ev && ev.settings && ev.settings.seo;
    return seo && Array.isArray(seo.testimonials) ? seo.testimonials : [];
  }
  var busy = false;
  /* the whole list, as the event keeps it: the fields this tab does not show (rating, headline, the tick for search
     engines, where it came from) stay as they are */
  function saveList(ctx, next) {
    var ev = ctx.EV;
    busy = true;
    return C.updateEvent(ev.id, { settings: { seo: { testimonials: next } } }).then(function (res) {
      busy = false;
      ev.settings = ev.settings || {};
      ev.settings.seo = Object.assign({}, ev.settings.seo || {}, { testimonials: next });
      if (res && res.updatedAt) { ev.updatedAt = res.updatedAt; ev.detailsUpdatedAt = res.updatedAt; }
      /* Search and sharing shows the same list: it reads it again (anything typed there is kept) */
      if (global.EditEventSEO && global.EditEventSEO._state && global.EditEventSEO._state.data) global.EditEventSEO.reload();
      ctx.said.contentChanged();
    }, function (err) { busy = false; throw err; });
  }

  function view(ctx) {
    var esc = ctx.esc, svg = ctx.svg, IC = ctx.IC, items = listOf(ctx.EV), n = items.length;
    var add = n < MAX_LIST ? '<button class="btn btn-primary btn-sm" type="button" id="tm2-add">' + svg(IC.plus, 13) + ' Add a testimonial</button>' : '';
    var rows = items.map(function (t, i) {
      var who = [t.role, t.company].filter(Boolean).join(', ');
      return '<div class="sec-row" data-tm2="' + i + '" style="align-items:flex-start">' +
        '<span class="sn"><b>' + esc(t.name || 'No name') + '</b>' + (who ? ' <span style="color:var(--text-muted)">' + esc(who) + '</span>' : '') +
        '<span style="display:block;margin-top:3px;line-height:1.55">“' + esc(t.text || '') + '”</span></span>' +
        '<button class="btn btn-ghost btn-icon" type="button" data-tm2-up="' + i + '" title="Move up" aria-label="Move ' + esc(t.name) + '’s testimonial up"' + (i === 0 ? ' disabled' : '') + '>' + svg(IC.up, 14) + '</button>' +
        '<button class="btn btn-ghost btn-icon" type="button" data-tm2-down="' + i + '" title="Move down" aria-label="Move ' + esc(t.name) + '’s testimonial down"' + (i === n - 1 ? ' disabled' : '') + '>' + svg(IC.down, 14) + '</button>' +
        '<button class="btn btn-ghost btn-icon" type="button" data-tm2-edit="' + i + '" title="Edit" aria-label="Edit ' + esc(t.name) + '’s testimonial">' + svg(IC.edit, 15) + '</button>' +
      '</div>';
    }).join('');
    var body = n ? '<div>' + rows + '</div>'
      : ctx.emptyState(IC.help, 'No testimonials yet', 'Add what people who were there said, in their own words.', add);
    /* where they show: said once, with the one click it takes */
    var where = '<p class="hint" style="margin:0 0 14px">To show them on the site, open the ' +
      '<a href="' + esc(ctx.said.editorUrl()) + '">site editor</a>, choose Add section, then “What people say”. ' +
      'It is added once and follows this list by itself. Search engines read the same list (Settings › Search and sharing).</p>';
    return ctx.vhead('Testimonials', 'What people said about the event, typed once: for the site and for search engines.', n ? add : '') +
      where + ctx.panelFlush('Testimonials', n ? n + (n === 1 ? ' testimonial' : ' testimonials') + (n >= MAX_LIST ? ' (the most there can be)' : '') : '', body);
  }

  function dialog(ctx, i) {
    var M = ctx.said, esc = ctx.esc, ev = ctx.EV, items = listOf(ev), editing = i != null;
    var t = editing ? items[i] : { id: uid(), name: '', role: '', company: '', title: '', text: '', rating: null, photoUrl: '', from: 'team' };
    if (!t) return;
    var photo = t.photoUrl || '', pristine = '';
    function typed() { return JSON.stringify(['tm2-text', 'tm2-name', 'tm2-role', 'tm2-company'].map(function (x) { return ($(x) || {}).value; }).concat([photo])); }
    var req = ' <span class="pill-req">Required</span>';
    var m = M.openModal('<div class="modal-head"><h3>' + (editing ? 'Edit the testimonial' : 'Add a testimonial') + '</h3>' + M.closeBtn() + '</div>' +
      '<form class="modal-form" novalidate><div class="modal-body"><div class="frow">' +
      '<div class="field c12"><div class="flabel-row"><label for="tm2-text">What they said' + req + '</label></div>' +
        '<textarea class="inp" id="tm2-text" maxlength="' + MAX_TEXT + '" rows="4" aria-describedby="tm2-text-hint">' + esc(t.text) + '</textarea>' +
        '<p class="hint" id="tm2-text-hint">In their own words, as they said or wrote it.</p></div>' +
      '<div class="field c12"><div class="flabel-row"><label for="tm2-name">Name' + req + '</label></div><input class="inp" id="tm2-name" maxlength="120" value="' + esc(t.name) + '"></div>' +
      '<div class="field c6"><label for="tm2-role">Role</label><input class="inp" id="tm2-role" maxlength="120" value="' + esc(t.role || '') + '" placeholder="e.g. CHRO"></div>' +
      '<div class="field c6"><label for="tm2-company">Company</label><input class="inp" id="tm2-company" maxlength="120" value="' + esc(t.company || '') + '"></div>' +
      '<div class="field c12"><span class="flabel">Photo</span><div class="seo2-photo"><span class="seo2-photo-pic" id="tm2-photo-prev"></span>' +
        '<span class="seo2-photo-state" id="tm2-photo-state"></span>' +
        '<button class="btn btn-secondary btn-sm" type="button" id="tm2-photo-btn"></button>' +
        '<button class="btn btn-ghost btn-sm" type="button" id="tm2-photo-x">Remove</button></div></div>' +
      '</div></div><div class="modal-foot">' +
      (editing ? '<button class="btn btn-danger" type="button" id="tm2-del">Remove testimonial</button>' : '') +
      '<span class="modal-err" id="tm2-err" role="alert"></span><button class="btn btn-secondary" type="button" data-close>Cancel</button>' +
      '<button class="btn btn-primary" type="submit" id="tm2-save">' + (editing ? 'Save changes' : 'Add testimonial') + '</button></div></form>',
      { style: 'width:min(600px,100%)', initialFocus: '#tm2-text', isDirty: function () { return typed() !== pristine; }, onSubmit: done });
    function showPhoto() {
      $('tm2-photo-prev').innerHTML = M.imgTag(photo) || ctx.svg(ctx.IC.image, 18);
      $('tm2-photo-state').textContent = photo ? 'Their photo.' : 'Optional.';
      $('tm2-photo-btn').textContent = photo ? 'Replace' : 'Upload';
      $('tm2-photo-x').hidden = !photo;
    }
    showPhoto();
    pristine = typed();
    $('tm2-photo-btn').onclick = function () {
      var inp = document.createElement('input');
      inp.type = 'file'; inp.accept = 'image/jpeg,image/png,image/webp';
      inp.onchange = function () {
        var file = inp.files && inp.files[0];
        if (!file) return;
        $('tm2-photo-state').textContent = 'Uploading…';
        C.uploadImage(ev.id, 'media', file).then(function (up) { photo = up.url; showPhoto(); },
          function (err) { showPhoto(); $('tm2-err').textContent = 'The photo was not uploaded: ' + errText(err); });
      };
      inp.click();
    };
    $('tm2-photo-x').onclick = function () { photo = ''; showPhoto(); };
    function send(next, saidDone, btn, failed) {
      m.busy(true, btn);
      saveList(ctx, next).then(function () { m.close(); ctx.render(); ctx.toast(saidDone); }, function (err) {
        m.busy(false, btn);
        $('tm2-err').textContent = failed + ' ' + errText(err);
      });
    }
    if (editing) {
      /* a second click removes it: the first says so on the button, for a few seconds */
      var armed = 0;
      $('tm2-del').onclick = function () {
        var b = $('tm2-del');
        if (!armed) {
          b.textContent = 'Click again to remove';
          armed = setTimeout(function () { armed = 0; if ($('tm2-del')) $('tm2-del').textContent = 'Remove testimonial'; }, 4000);
          return;
        }
        clearTimeout(armed); armed = 0;
        send(listOf(ev).filter(function (x) { return x.id !== t.id; }), 'Testimonial removed', b, 'The testimonial was not removed.');
      };
    }
    function done() {
      var text = String($('tm2-text').value || '').trim(), name = line($('tm2-name').value), errs = [];
      if (!text) errs.push(['tm2-text', 'Enter what they said.']);
      if (!name) errs.push(['tm2-name', 'Enter the person’s name.']);
      if (errs.length) { M.showFieldErrors(errs); return; }
      var next = Object.assign({}, t, { name: name, role: line($('tm2-role').value), company: line($('tm2-company').value), text: text, photoUrl: photo || '' });
      if (!next.from) next.from = 'team';
      var now = listOf(ev), at = -1;
      now.forEach(function (x, n) { if (x.id === t.id) at = n; });
      var list = now.slice();
      if (at === -1) list.push(next); else list[at] = next;
      send(list, editing ? 'Testimonial updated' : 'Testimonial added', $('tm2-save'), editing ? 'Your changes were not saved.' : 'The testimonial was not saved.');
    }
  }

  function move(ctx, i, dir) {
    var list = listOf(ctx.EV).slice(), j = i + dir;
    if (busy || j < 0 || j >= list.length) return;
    var x = list[i]; list[i] = list[j]; list[j] = x;
    /* shown at once; put back if it was not stored */
    var was = listOf(ctx.EV);
    ctx.EV.settings.seo.testimonials = list;
    ctx.render();
    var back = document.querySelector('[data-tm2-' + (dir < 0 ? 'up' : 'down') + '="' + j + '"]') || document.querySelector('[data-tm2-edit="' + j + '"]');
    if (back && !back.disabled) back.focus();
    saveList(ctx, list).then(null, function (err) {
      ctx.EV.settings.seo.testimonials = was;
      ctx.render();
      ctx.toastError('The new order was not saved. ' + errText(err));
    });
  }

  function wire(ctx) {
    var add = $('tm2-add');
    if (add) add.onclick = function () { dialog(ctx, null); };
    Array.prototype.forEach.call(document.querySelectorAll('[data-tm2-edit]'), function (b) { b.onclick = function () { dialog(ctx, +b.getAttribute('data-tm2-edit')); }; });
    Array.prototype.forEach.call(document.querySelectorAll('[data-tm2-up]'), function (b) { b.onclick = function () { move(ctx, +b.getAttribute('data-tm2-up'), -1); }; });
    Array.prototype.forEach.call(document.querySelectorAll('[data-tm2-down]'), function (b) { b.onclick = function () { move(ctx, +b.getAttribute('data-tm2-down'), 1); }; });
  }

  /* ================= Announcement ================= */
  function validDay(v) { return /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')); }
  /* the event's last day: what "Show until" offers */
  function lastDay(ev) {
    return [ev && ev.end, ev && ev.start].map(function (v) { return String(v || '').slice(0, 10); }).filter(validDay)[0] || '';
  }
  function stored(ev) {
    var a = (ev && ev.settings && ev.settings.announcement) || {};
    return { text: line(a.text), link: String(a.link || ''), until: validDay(a.until) ? a.until : '' };
  }
  /* what the three boxes say now, as it would be saved */
  function typedNow(ev) {
    var text = line($('an-text').value), kind = $('an-link-kind').value;
    var link = kind === 'register' ? 'register' : kind === 'web' ? String($('an-link').value || '').trim() : '';
    if (link && link !== 'register' && !/^[a-z][a-z0-9+.-]*:/i.test(link)) link = 'https://' + link;
    return text ? { text: text, link: link, until: $('an-until').value || '' } : { text: '', link: '', until: '' };
  }
  function announcementHtml(ctx) {
    var esc = ctx.esc, ev = ctx.EV, a = stored(ev), kind = a.link === 'register' ? 'register' : a.link ? 'web' : '';
    function opt(v, label) { return '<option value="' + v + '"' + (kind === v ? ' selected' : '') + '>' + label + '</option>'; }
    return '<div class="frow">' +
      '<div class="field c12"><div class="flabel-row"><label for="an-text">Announcement</label><span class="ctr" id="an-count"></span></div>' +
        '<input class="inp" id="an-text" maxlength="' + MAX_LINE + '" value="' + esc(a.text) + '" placeholder="e.g. Venue changed to Taj Lands End, Mumbai" aria-describedby="an-hint">' +
        '<p class="hint" id="an-hint">One line above the top of every page of the site. Leave it empty for no bar.</p></div>' +
      '<div class="field c4"><label for="an-link-kind">Link</label><select class="inp" id="an-link-kind">' +
        opt('', 'No link') + opt('register', 'Open the registration form') + opt('web', 'A web address') + '</select></div>' +
      '<div class="field c4" id="an-link-box"' + (kind === 'web' ? '' : ' hidden') + '><label for="an-link">Web address</label>' +
        '<input class="inp" id="an-link" type="url" inputmode="url" maxlength="500" value="' + esc(kind === 'web' ? a.link : '') + '" placeholder="https://"></div>' +
      '<div class="field c4"><label for="an-until">Show until</label>' +
        '<input class="inp" id="an-until" type="date" value="' + esc(a.until || lastDay(ev)) + '" aria-describedby="an-until-hint">' +
        '<p class="hint" id="an-until-hint">Its last day (India time). Empty: until you take it down.</p></div>' +
      '<div class="field c12" style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">' +
        '<button class="btn btn-primary btn-sm" type="button" id="an-save" disabled>Save announcement</button>' +
        '<button class="btn btn-ghost btn-sm" type="button" id="an-off"' + (a.text ? '' : ' hidden') + '>Take it down</button>' +
        '<span class="modal-err" id="an-err" role="alert"></span>' +
        '<span class="hint" id="an-state" role="status" style="margin:0"></span></div>' +
      '</div>';
  }
  function announcementPanel(ctx) {
    return ctx.panel('Announcement', '“Venue changed”, “Last 50 seats”, “Agenda is live”: one line above the top of the site', announcementHtml(ctx));
  }
  function wireAnnouncement(ctx) {
    if (!$('an-text')) return;
    var ev = ctx.EV, saving = false;
    function same(a, b) { return a.text === b.text && a.link === b.link && (a.until === b.until || !a.text); }
    function changed() {
      var now = typedNow(ev), was = stored(ev);
      /* the offered last day is not a change of its own: an empty line with a date is still no announcement */
      return !same(now, was);
    }
    function paint() {
      var n = Array.from(line($('an-text').value)).length;
      $('an-count').textContent = n + ' / ' + MAX_LINE;
      $('an-link-box').hidden = $('an-link-kind').value !== 'web';
      $('an-save').disabled = saving || !changed();
      $('an-off').hidden = !stored(ev).text;
      var a = stored(ev);
      $('an-state').textContent = a.text ? 'Saved. The note at the top of this page says when visitors see it.' : '';
    }
    function save(value, said) {
      if (saving) return;
      saving = true; $('an-err').textContent = ''; paint();
      C.updateEvent(ev.id, { settings: { announcement: value } }).then(function (res) {
        saving = false;
        ev.settings = ev.settings || {};
        ev.settings.announcement = value;
        if (res && res.updatedAt) { ev.updatedAt = res.updatedAt; ev.detailsUpdatedAt = res.updatedAt; }
        if (!value.text) { $('an-text').value = ''; $('an-link-kind').value = ''; $('an-link').value = ''; $('an-until').value = lastDay(ev); }
        else if (value.link && value.link !== 'register') $('an-link').value = value.link;
        paint();
        ctx.toast(said);
        ctx.said.contentChanged(true);
      }, function (err) {
        saving = false; paint();
        $('an-err').textContent = 'The announcement was not saved. ' + errText(err);
        var at = err && err.field === 'settings.announcement.link' ? 'an-link' : err && err.field === 'settings.announcement.until' ? 'an-until' : 'an-text';
        if ($(at) && !$(at).closest('[hidden]')) $(at).focus();
      });
    }
    ['an-text', 'an-link', 'an-until'].forEach(function (id) { $(id).addEventListener('input', paint); });
    $('an-link-kind').addEventListener('change', function () { paint(); if ($('an-link-kind').value === 'web') $('an-link').focus(); });
    $('an-text').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); if (!$('an-save').disabled) $('an-save').click(); } });
    $('an-save').onclick = function () {
      var v = typedNow(ev);
      if ($('an-link-kind').value === 'web' && v.text && !/^https?:\/\/[^\s"'<>\\]+\.[^\s"'<>\\]+/i.test(v.link)) {
        $('an-err').textContent = 'Enter the web address the announcement leads to, or choose “No link”.';
        $('an-link').focus();
        return;
      }
      save(v, v.text ? 'Announcement saved and added to your site.' : 'Announcement taken down.');
    };
    $('an-off').onclick = function () { save({ text: '', link: '', until: '' }, 'Announcement taken down.'); };
    paint();
  }

  global.EditEventSaid = {
    testimonials: { view: view, wire: wire, count: function (ev) { return listOf(ev).length; } },
    announcement: { panel: announcementPanel, wire: wireAnnouncement, _stored: stored, _lastDay: lastDay }
  };
})(window);
