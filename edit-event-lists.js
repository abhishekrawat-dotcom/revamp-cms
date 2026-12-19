/* CONTENT › LISTS (route content/lists; the owner, 19 Dec 2026) — the lists an event keeps of its own: a league's
   teams, fixtures and results, a prize table. Each is one table: a column per thing a row says (words, a picture or a
   link), a row per item. A section of the site follows a list (templates/_shared/rv-records.js listItems: the block
   marked data-rv-repeat-template="list:<id>"), so a row changed here changes the site as a changed FAQ does: on the
   saved copy at once, live once approved (the bar above the tab says where it is).

   The tab is in Content only when the event has a list (edit-event.html tabsHTML asks has()): a list comes with the
   section that shows it — ETB2B AI makes both when it designs the site — so nobody is asked to make one, and an event
   without one sees nothing new.

   Stored whole, one record a list (GET/POST/PATCH/DELETE /api/event/lists; functions/lib/api.js RESOURCES.lists):
   { id, name, fields: [{ key, label, type }], rows: [{ id, <key>: value }] }. A cell is saved when it is left; a row
   added, moved or removed is saved at once; columns and the list's name are changed in one dialog. A column's key and
   a row's id never change: the site's block and the approval page's "1 row changed" go by them.

   The console hands this file what it needs of its own (edit-event.html, CTX.lists): its dialogs, the picture tag,
   "this changed the site" (contentChanged) and the tab strip drawn again (refreshTabs). ES5, no build step. */
(function (global) {
  'use strict';

  var C = global.RevampCore;
  /* the server's limits (functions/lib/api.js LIST_LIMITS) */
  var MAX_ROWS = 200, MAX_FIELDS = 8, MAX_VALUE = 300, MAX_LABEL = 60;
  var TYPES = [['text', 'Words'], ['image', 'Picture'], ['link', 'Link']];
  function $(id) { return document.getElementById(id); }
  function line(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); }
  function errText(err) { return (err && err.message) || 'Please try again.'; }
  function uid() { return 'r' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36); }
  function all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  /* ---------- what the event has ---------- */
  var LISTS = null;            // null: not read yet
  var reading = null, failed = '';
  function byOrder(a, b) {
    return ((+a.order || 0) - (+b.order || 0)) || String(a.createdAt || '').localeCompare(String(b.createdAt || '')) || String(a.id).localeCompare(String(b.id));
  }
  function load(ctx) {
    if (LISTS) return Promise.resolve(LISTS);
    if (!reading) {
      reading = C.fetchSub('lists', ctx.EV.id).then(function (items) {
        reading = null; failed = '';
        LISTS = (items || []).filter(function (l) { return l && l.id && Array.isArray(l.fields); }).sort(byOrder);
        LISTS.forEach(function (l) { if (!Array.isArray(l.rows)) l.rows = []; });
        return LISTS;
      }, function (err) { reading = null; failed = errText(err); throw err; });
    }
    return reading;
  }
  function has() { return !!(LISTS && LISTS.length); }
  function count() { return LISTS ? LISTS.length : null; }
  function listOf(id) { return (LISTS || []).filter(function (l) { return l.id === id; })[0] || null; }

  /* ---------- pure rules (functions/lib/content-lists.test.js) ---------- */
  /* a new column's key, from its name: small letters, digits and hyphens, never "id", never one already taken */
  function keyFor(label, taken) {
    var base = line(label).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32) || 'column';
    if (base === 'id') base = 'id-column';
    var key = base, n = 2;
    while ((taken || []).indexOf(key) !== -1) key = base + '-' + (n++);
    return key;
  }
  /* the rows as they are sent: each with its id and the list's own columns only, every value text */
  function rowsFor(fields, rows) {
    return (rows || []).map(function (row) {
      var out = { id: String(row.id) };
      fields.forEach(function (f) { out[f.key] = row[f.key] == null ? '' : String(row[f.key]); });
      return out;
    });
  }
  /* what is wrong with a cell's value, in words — '' when nothing is */
  function cellProblem(field, value) {
    if (value.length > MAX_VALUE) return '“' + field.label + '” holds at most ' + MAX_VALUE + ' characters.';
    if (field.type === 'link' && value && !/^https?:\/\/\S+$/i.test(value)) return 'A link is a web address that starts with https://';
    return '';
  }
  /* the columns a dialog was left with -> { fields } or { error, at }. Each: { key ('' when new), label, type } */
  function columnsFrom(typed) {
    var taken = typed.map(function (c) { return c.key; }).filter(Boolean), fields = [];
    if (!typed.length) return { error: 'A list needs at least one column.', at: 0 };
    if (typed.length > MAX_FIELDS) return { error: 'A list has at most ' + MAX_FIELDS + ' columns.', at: MAX_FIELDS };
    for (var i = 0; i < typed.length; i++) {
      var label = line(typed[i].label).slice(0, MAX_LABEL);
      if (!label) return { error: 'Give every column a name.', at: i };
      var type = TYPES.some(function (t) { return t[0] === typed[i].type; }) ? typed[i].type : 'text';
      var key = typed[i].key || keyFor(label, taken);
      if (!typed[i].key) taken.push(key);
      fields.push({ key: key, label: label, type: type });
    }
    return { fields: fields };
  }

  /* ---------- saving ---------- */
  /* One write of a list at a time, the latest state last: a cell left while the one before is still on its way waits
     for it. A write that fails puts the server's lists back on screen, so nothing shown is unsaved. */
  var chain = {};
  function save(ctx, list, patch, said) {
    state(list.id, 'Saving…');
    var run = function () { return C.updateSub('lists', ctx.EV.id, list.id, patch); };
    var mine = chain[list.id] = (chain[list.id] || Promise.resolve()).then(run, run);
    return mine.then(function (res) {
      if (res && res.updatedAt) list.updatedAt = res.updatedAt;
      if (chain[list.id] === mine) { delete chain[list.id]; state(list.id, said || 'Saved'); }
      ctx.lists.contentChanged();
    }, function (err) {
      if (chain[list.id] === mine) delete chain[list.id];
      ctx.toastError('“' + list.name + '” was not saved. ' + errText(err));
      LISTS = null;
      return load(ctx).then(function () { ctx.render(); }, function () { ctx.render(); });
    });
  }
  function state(id, words) {
    var el = document.querySelector('[data-ls-state="' + id + '"]');
    if (el) el.textContent = words;
  }
  function saveRows(ctx, list, said) { return save(ctx, list, { rows: rowsFor(list.fields, list.rows) }, said); }

  /* ---------- the view ---------- */
  function cellHtml(ctx, list, row, f, n) {
    var esc = ctx.esc, v = row[f.key] == null ? '' : String(row[f.key]), name = esc(f.label) + ', row ' + n;
    if (f.type === 'image') {
      return '<span class="ls-pic">' + (ctx.lists.imgTag(v) || ctx.svg(ctx.IC.image, 16)) + '</span>' +
        '<button class="btn btn-secondary btn-sm" type="button" data-ls-pic="' + esc(f.key) + '" aria-label="' + (v ? 'Change' : 'Add') + ' the picture: ' + name + '">' + (v ? 'Change' : 'Add picture') + '</button>' +
        (v ? '<button class="btn btn-ghost btn-sm" type="button" data-ls-pic-x="' + esc(f.key) + '" aria-label="Remove the picture: ' + name + '">Remove</button>' : '');
    }
    return '<input class="inp" data-ls-cell="' + esc(f.key) + '" value="' + esc(v) + '" maxlength="' + MAX_VALUE + '" aria-label="' + name + '"' +
      (f.type === 'link' ? ' type="url" inputmode="url" placeholder="https://…"' : '') + '>';
  }
  function tableHtml(ctx, list) {
    var esc = ctx.esc, svg = ctx.svg, IC = ctx.IC, n = list.rows.length;
    var head = list.fields.map(function (f) { return '<th scope="col">' + esc(f.label) + '</th>'; }).join('') + '<th scope="col" aria-label="Move or remove"></th>';
    var body = list.rows.map(function (row, i) {
      var what = 'row ' + (i + 1);
      return '<tr data-ls-row="' + esc(row.id) + '">' + list.fields.map(function (f) { return '<td>' + cellHtml(ctx, list, row, f, i + 1) + '</td>'; }).join('') +
        '<td class="ls-acts">' +
        '<button class="btn btn-ghost btn-icon" type="button" data-ls-up title="Move up" aria-label="Move ' + what + ' up"' + (i === 0 ? ' disabled' : '') + '>' + svg(IC.up, 14) + '</button>' +
        '<button class="btn btn-ghost btn-icon" type="button" data-ls-down title="Move down" aria-label="Move ' + what + ' down"' + (i === n - 1 ? ' disabled' : '') + '>' + svg(IC.down, 14) + '</button>' +
        '<button class="btn btn-ghost btn-sm" type="button" data-ls-del aria-label="Remove ' + what + '">Remove</button></td></tr>';
    }).join('');
    return '<div class="ls-list" data-ls="' + esc(list.id) + '">' +
      (n ? '<div class="tbl-wrap"><table class="tbl ls-tbl"><thead><tr>' + head + '</tr></thead><tbody>' + body + '</tbody></table></div>'
        : '<p class="ls-none">No rows yet. The section that follows this list stays off the site until it has one.</p>') +
      '<div class="ls-foot">' +
      (n < MAX_ROWS ? '<button class="btn btn-primary btn-sm" type="button" data-ls-add>' + svg(IC.plus, 13) + ' Add a row</button>' : '<span class="hint">' + MAX_ROWS + ' rows: the most a list holds.</span>') +
      '<button class="btn btn-secondary btn-sm" type="button" data-ls-cols>Change columns or name</button>' +
      '<span class="ls-state" role="status" aria-live="polite" data-ls-state="' + esc(list.id) + '"></span></div></div>';
  }
  function view(ctx) {
    var IC = ctx.IC, sub = 'Tables of your own that sections of the site follow: change a row here and the site shows it.';
    if (!LISTS) {
      return ctx.vhead('Lists', sub, '') + ctx.panel('Lists', '', failed
        ? '<p class="seo-lead">The lists could not be loaded: ' + ctx.esc(failed) + '</p><button class="btn btn-secondary btn-sm" type="button" id="ls-retry">Try again</button>'
        : '<p class="seo-lead"><span class="spin"></span> Loading the lists…</p>');
    }
    if (!LISTS.length) {
      return ctx.vhead('Lists', sub, '') + ctx.panel('Lists', '', ctx.emptyState(IC.layers, 'This event has no lists',
        'A list comes with the section that shows it: when ETB2B AI designs a section for teams, fixtures, results or a table of your own, its rows are kept here for you to change.', ''));
    }
    return ctx.vhead('Lists', sub, '') + LISTS.map(function (list) {
      var n = list.rows.length;
      return ctx.panelFlush(list.name, n + (n === 1 ? ' row' : ' rows'), tableHtml(ctx, list));
    }).join('');
  }

  /* ---------- columns and name ---------- */
  function columnsDialog(ctx, list) {
    var M = ctx.lists, esc = ctx.esc;
    var cols = list.fields.map(function (f) { return { key: f.key, label: f.label, type: f.type }; });
    function typeSelect(c, i) {
      /* a column that holds values keeps its kind: words read as a link's address would be refused */
      return '<select class="inp" data-lc-type="' + i + '" aria-label="What column ' + (i + 1) + ' holds"' + (c.key ? ' disabled' : '') + '>' +
        TYPES.map(function (t) { return '<option value="' + t[0] + '"' + (c.type === t[0] ? ' selected' : '') + '>' + t[1] + '</option>'; }).join('') + '</select>';
    }
    function colsHtml() {
      return cols.map(function (c, i) {
        return '<div class="ls-col"><input class="inp" data-lc-label="' + i + '" maxlength="' + MAX_LABEL + '" value="' + esc(c.label) + '" placeholder="Column name" aria-label="Name of column ' + (i + 1) + '">' +
          typeSelect(c, i) +
          '<button class="btn btn-ghost btn-sm" type="button" data-lc-x="' + i + '"' + (cols.length === 1 ? ' disabled' : '') + ' aria-label="Remove column ' + (i + 1) + '">Remove</button></div>';
      }).join('') + (cols.length < MAX_FIELDS ? '<button class="btn btn-secondary btn-sm" type="button" id="lc-add">Add a column</button>' : '');
    }
    var m = M.openModal('<div class="modal-head"><h3>Change “' + esc(list.name) + '”</h3>' + M.closeBtn() + '</div>' +
      '<form class="modal-form" novalidate><div class="modal-body"><div class="frow">' +
      '<div class="field c12"><label for="lc-name">Name of the list</label><input class="inp" id="lc-name" maxlength="' + MAX_LABEL + '" value="' + esc(list.name) + '"></div>' +
      '<div class="field c12"><span class="flabel">Columns</span><div id="lc-cols"></div>' +
      '<p class="hint">A column you remove leaves the site with its values. A new column shows on the site once the section is designed to show it (ask ETB2B AI in the site editor).</p></div>' +
      '</div></div><div class="modal-foot">' +
      '<button class="btn btn-danger" type="button" id="lc-del">Delete this list</button>' +
      '<span class="modal-err" id="lc-err" role="alert"></span><button class="btn btn-secondary" type="button" data-close>Cancel</button>' +
      '<button class="btn btn-primary" type="submit" id="lc-save">Save changes</button></div></form>',
      { style: 'width:min(640px,100%)', initialFocus: '#lc-name', isDirty: function () { return typed() !== pristine; }, onSubmit: done });
    function read() {
      all('[data-lc-label]').forEach(function (inp) { cols[+inp.getAttribute('data-lc-label')].label = inp.value; });
      all('[data-lc-type]').forEach(function (sel) { cols[+sel.getAttribute('data-lc-type')].type = sel.value; });
    }
    function typed() { read(); return JSON.stringify([($('lc-name') || {}).value, cols]); }
    function paint() {
      $('lc-cols').innerHTML = colsHtml();
      all('[data-lc-x]').forEach(function (b) { b.onclick = function () { read(); cols.splice(+b.getAttribute('data-lc-x'), 1); paint(); }; });
      if ($('lc-add')) $('lc-add').onclick = function () { read(); cols.push({ key: '', label: '', type: 'text' }); paint(); var last = all('[data-lc-label]').pop(); if (last) last.focus(); };
    }
    paint();
    var pristine = typed();
    var armed = 0;
    $('lc-del').onclick = function () {
      var b = $('lc-del');
      if (!armed) {
        b.textContent = 'Delete it and its ' + list.rows.length + (list.rows.length === 1 ? ' row?' : ' rows?');
        armed = setTimeout(function () { armed = 0; if ($('lc-del')) $('lc-del').textContent = 'Delete this list'; }, 4000);
        return;
      }
      clearTimeout(armed);
      b.disabled = true;
      C.deleteSub('lists', ctx.EV.id, list.id).then(function () {
        LISTS = (LISTS || []).filter(function (l) { return l.id !== list.id; });
        m.close();
        ctx.lists.contentChanged();
        ctx.lists.refreshTabs();
        ctx.render();
        ctx.toast('“' + list.name + '” deleted. The section that followed it is off the site.');
      }, function (err) { b.disabled = false; $('lc-err').textContent = 'The list was not deleted. ' + errText(err); });
    };
    function done() {
      read();
      var name = line($('lc-name').value).slice(0, MAX_LABEL), out = columnsFrom(cols);
      if (!name) { $('lc-err').textContent = 'Give the list a name.'; $('lc-name').focus(); return; }
      if (out.error) { $('lc-err').textContent = out.error; var at = all('[data-lc-label]')[out.at]; if (at) at.focus(); return; }
      var btn = $('lc-save');
      btn.disabled = true;
      var rows = rowsFor(out.fields, list.rows);
      C.updateSub('lists', ctx.EV.id, list.id, { name: name, fields: out.fields, rows: rows }).then(function (res) {
        list.name = name; list.fields = out.fields; list.rows = rows;
        if (res && res.updatedAt) list.updatedAt = res.updatedAt;
        m.close();
        ctx.lists.contentChanged();
        ctx.render();
        ctx.toast('“' + name + '” saved');
      }, function (err) { btn.disabled = false; $('lc-err').textContent = 'The changes were not saved. ' + errText(err); });
    }
  }

  /* ---------- the table's own wiring ---------- */
  function wireList(ctx, box) {
    var list = listOf(box.getAttribute('data-ls'));
    if (!list) return;
    function rowOf(el) { var tr = el.closest('[data-ls-row]'), id = tr && tr.getAttribute('data-ls-row'); return list.rows.filter(function (r) { return String(r.id) === id; })[0] || null; }
    function fieldOf(key) { return list.fields.filter(function (f) { return f.key === key; })[0] || null; }
    all('[data-ls-cell]', box).forEach(function (inp) {
      inp.addEventListener('change', function () {
        var row = rowOf(inp), f = fieldOf(inp.getAttribute('data-ls-cell'));
        if (!row || !f) return;
        var value = f.type === 'link' ? inp.value.trim() : line(inp.value), was = row[f.key] == null ? '' : String(row[f.key]);
        var problem = cellProblem(f, value);
        if (problem) { ctx.toastError(problem); inp.value = was; return; }
        inp.value = value;
        if (value === was) return;
        row[f.key] = value;
        saveRows(ctx, list);
      });
      /* Enter keeps the cell and goes to the one below it, as in any table */
      inp.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        var tr = inp.closest('tr'), next = tr && tr.nextElementSibling;
        var below = next && next.querySelector('[data-ls-cell="' + inp.getAttribute('data-ls-cell') + '"]');
        if (below) below.focus(); else inp.blur();
      });
    });
    all('[data-ls-pic]', box).forEach(function (b) {
      b.onclick = function () {
        var row = rowOf(b), key = b.getAttribute('data-ls-pic'), pick = document.createElement('input');
        if (!row) return;
        pick.type = 'file'; pick.accept = 'image/*';
        pick.onchange = function () {
          var file = pick.files && pick.files[0];
          if (!file) return;
          b.disabled = true; b.textContent = 'Uploading…';
          C.uploadImage(ctx.EV.id, 'media', file).then(function (up) {
            row[key] = up.url;
            ctx.render();
            saveRows(ctx, list);
          }, function (err) { ctx.render(); ctx.toastError('The picture was not uploaded. ' + errText(err)); });
        };
        pick.click();
      };
    });
    all('[data-ls-pic-x]', box).forEach(function (b) {
      b.onclick = function () { var row = rowOf(b); if (!row) return; row[b.getAttribute('data-ls-pic-x')] = ''; ctx.render(); saveRows(ctx, list); };
    });
    function move(el, dir) {
      var row = rowOf(el), i = list.rows.indexOf(row), j = i + dir;
      if (!row || j < 0 || j >= list.rows.length) return;
      list.rows.splice(i, 1); list.rows.splice(j, 0, row);
      ctx.render();
      var again = document.querySelector('[data-ls="' + list.id + '"] [data-ls-row="' + row.id + '"] [data-ls-' + (dir < 0 ? 'up' : 'down') + ']');
      if (again && !again.disabled) again.focus();
      saveRows(ctx, list, 'Order saved');
    }
    all('[data-ls-up]', box).forEach(function (b) { b.onclick = function () { move(b, -1); }; });
    all('[data-ls-down]', box).forEach(function (b) { b.onclick = function () { move(b, 1); }; });
    all('[data-ls-del]', box).forEach(function (b) {
      var armed = 0;
      b.onclick = function () {
        if (!armed) {
          b.textContent = 'Remove it?';
          armed = setTimeout(function () { armed = 0; b.textContent = 'Remove'; }, 4000);
          return;
        }
        clearTimeout(armed);
        var row = rowOf(b);
        if (!row) return;
        list.rows.splice(list.rows.indexOf(row), 1);
        ctx.render();
        saveRows(ctx, list, 'Row removed');
      };
    });
    var add = box.querySelector('[data-ls-add]');
    if (add) add.onclick = function () {
      if (list.rows.length >= MAX_ROWS) return;
      var row = { id: uid() };
      list.fields.forEach(function (f) { row[f.key] = ''; });
      list.rows.push(row);
      ctx.render();
      /* an empty row is not on the site (rv-records.js listItems): it is saved with the first thing typed into it */
      var first = document.querySelector('[data-ls="' + list.id + '"] [data-ls-row="' + row.id + '"] [data-ls-cell], [data-ls="' + list.id + '"] [data-ls-row="' + row.id + '"] [data-ls-pic]');
      if (first) first.focus();
      saveRows(ctx, list, 'Row added');
    };
    var colsBtn = box.querySelector('[data-ls-cols]');
    if (colsBtn) colsBtn.onclick = function () { columnsDialog(ctx, list); };
  }
  function wire(ctx) {
    if (!LISTS) {
      if ($('ls-retry')) $('ls-retry').onclick = function () { failed = ''; ctx.render(); };
      if (!failed) load(ctx).then(function () { ctx.lists.refreshTabs(); ctx.render(); }, function () { ctx.render(); });
      return;
    }
    all('[data-ls]').forEach(function (box) { wireList(ctx, box); });
  }

  global.EditEventLists = {
    load: load, has: has, count: count, view: view, wire: wire,
    /* its rules, for the tests */
    _rules: { keyFor: keyFor, rowsFor: rowsFor, cellProblem: cellProblem, columnsFrom: columnsFrom, set: function (lists) { LISTS = lists; } }
  };
})(typeof window !== 'undefined' ? window : this);
