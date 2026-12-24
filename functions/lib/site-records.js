/* The event's records (Content) drawn into a saved site on the server, so a change made in the console reaches the
   staged copy at once and goes live through approval like any other edit (the owner, 3 Nov 2026). Before this, a
   record added in Content showed on the site only after someone opened the site editor and saved, and the live
   site never showed it until then.

     renderRecords(html, rows, opts) -> { html, changed, filled: [kind], emptied: [kind], unplaced: [kind], facts,
                                          added: [kind], notShown: [{ kind, count, why }],
                                          announcement: true when the event's announcement bar was written or taken away }
       html   a saved page (site/page.html), as the editor serialised it
       rows   the event's records by console resource, as GET /api/event/<resource> lists them (each with its id,
              in the console's order): { speakers, sessions, 'agenda-groups', faqs, partners, 'partner-tiers',
              contacts, gallery, testimonials, lists }. A resource left out means "not read": the kinds that need it are left as they are.
              lists: the event's own lists (Content › Lists; rv-records.js listItems) — a block marked
              data-rv-repeat-template="list:<id>" shows that list's rows, its data-rv-field names being the list's columns
       opts   { templateId, event, hidden } — with them, a section is added first for each kind of record the page has
              no place for (addSections below; hidden: the kinds of the sections hidden in the site editor, hiddenKinds),
              and drawn after that is what templates/_shared/rv-draw.js draws (drawOwn below): a
              real template's own record lists (template.json content.map, through editor-fill.js's own rules, run
              here on functions/lib/mini-dom.js) — a kind with no record to show leaves the page, its model card
              with it — and the event's name, date and place from Basics in every element that follows them
              (data-rv-bind; an AI-designed site's banner and top bar are marked on a page built before they
              were). An imported site shows its own copy: nothing of this is drawn on it.
       facts  how many of the event's details (Basics) were written
       filled    kinds whose lists now show their records
       emptied   kinds with no records: their place is marked data-rv-empty (the live page hides it, and the menu
                 links to it). A list of the design's own items (data-rv-repeat-keep) that no record was ever
                 drawn into is not one of them: it stays as written until the kind has a record
       added     kinds a section was added for (templates/_shared/rv-auto-sections.js: the section the site editor
                 adds for them as it opens, editor-template-ui.js ensureAutoSections — the same markup and place)
       notShown  kinds with records to show that the page does not show and no section was added for, with how many and
                 why: 'deleted' (the owner deleted its section), 'hidden' (hidden in the site editor), 'imported' (an
                 imported page, which shows its own copy)
       unplaced  kinds that have records but no list on the page (after any section was added: a hidden one's)
     markMany(html) -> html   a list of more than 12 speakers marked data-rv-many="speakers" (renderRecords does it
                 too; the publish transform calls it for a page saved before the mark existed)

   Only the editor's own list convention is drawn here — an element with data-rv-repeat-template="<kind>" is the
   model of one item, its data-rv-field descendants the item's values — which is what every AI-designed site and
   every section the editor adds for records use (a real template's own lists are drawn by the template's own rules,
   with opts: drawOwn). This is the server's copy of editor-template-ui.js's
   applyGenericRepeat, setGenericRepeatField, markEmpty and markFilled, rule for rule; the values come from the same
   translators (templates/_shared/rv-records.js), so a record looks the same whoever drew it.

   The page is changed only where it has to be: a list whose items already show exactly these records is left as
   it is, and a changed list or tag is spliced into the original text. Everything else keeps its bytes. */
'use strict';

const { parseDocument } = require('htmlparser2');
const render = require('dom-serializer').default;
const domutils = require('domutils');
/* A text node of the same kind htmlparser2 builds, taken from htmlparser2 itself: domhandler is only its own
   dependency, not one this app declares, so requiring it here could break on an install that lays it out
   differently (the deploy installs from the root package.json alone). */
const Text = parseDocument('x').children[0].constructor;
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const RR = require('../../templates/_shared/rv-records.js');
const RD = require('../../templates/_shared/rv-draw.js');
const miniDom = require('./mini-dom');
const announcement = require('./announcement');

function isEl(n) { return !!n && domutils.isTag(n); }
function has(el, name) { return isEl(el) && Object.prototype.hasOwnProperty.call(el.attribs, name); }
function attr(el, name) { return has(el, name) ? el.attribs[name] : null; }
function closest(el, test) { for (var n = el; n && isEl(n); n = n.parent) if (test(n)) return n; return null; }
function within(el, ancestor) { for (var n = el; n; n = n.parent) if (n === ancestor) return true; return false; }
function findAll(root, test) { return domutils.findAll(test, isEl(root) ? root.children : root); }
function findOne(root, test) { return domutils.findOne(test, isEl(root) ? root.children : root, true); }
function inTemplate(el) { return !!closest(el.parent, function (n) { return n.name === 'template'; }); }

/* the length of the text a visitor reads in el (what the editor measures as innerText) */
function textLength(el) {
  var out = '';
  (function walk(n) {
    if (n.type === 'text') { out += n.data; return; }
    if (!isEl(n) || /^(style|script|template|noscript)$/.test(n.name)) return;
    (n.children || []).forEach(walk);
  })(el);
  return out.replace(/\s+/g, ' ').trim().length;
}
function setText(el, value) {
  el.children.slice().forEach(function (c) { domutils.removeElement(c); });
  if (value !== '') domutils.appendChild(el, new Text(String(value)));
}

/* ---------- the style attribute, for a picture shown as a background ---------- */
function declarations(style) {
  var out = [], cur = '', depth = 0, quote = '';
  String(style || '').split('').forEach(function (ch) {
    if (quote) { if (ch === quote) quote = ''; cur += ch; return; }
    if (ch === '"' || ch === "'") { quote = ch; cur += ch; return; }
    if (ch === '(') depth++;
    if (ch === ')') depth = Math.max(0, depth - 1);
    if (ch === ';' && !depth) { if (cur.trim()) out.push(cur.trim()); cur = ''; return; }
    cur += ch;
  });
  if (cur.trim()) out.push(cur.trim());
  return out;
}
function backgroundUrl(el) {
  var m = /background(?:-image)?\s*:[^;]*url\(\s*(["']?)([^"')]*)\1\s*\)/i.exec(attr(el, 'style') || '');
  return m ? m[2] : '';
}
/* as the browser writes el.style.backgroundImage = 'url(<value>)' — in place, or at the end; '' takes it away */
function setBackground(el, value) {
  var decls = declarations(attr(el, 'style')), done = false, out = [];
  decls.forEach(function (d) {
    if (/^background-image\s*:/i.test(d)) { if (value && !done) out.push('background-image: url("' + value.replace(/"/g, '\\"') + '")'); done = true; }
    else out.push(d);
  });
  if (value && !done) out.push('background-image: url("' + value.replace(/"/g, '\\"') + '")');
  if (out.length) el.attribs.style = out.join('; ') + ';'; else delete el.attribs.style;
}

/* ---------- one item ---------- */
/* The line holding an empty field when it holds nothing else of a record's — no other field, no picture — and no
   more words than a label: that line shows only "Speakers" or "Room" over nothing. -> it, or null */
function labelOnlyLine(fieldEl) {
  var line = fieldEl.parent;
  if (!isEl(line) || has(line, 'data-rv-repeat-template') || has(line, 'data-rv-item') || has(line, 'data-rv-section')) return null;
  var keeps = findOne(line, function (e) {
    return (has(e, 'data-rv-field') && !has(e, 'hidden')) || /^(img|picture|svg|video|button)$/.test(e.name) || (e.name === 'a' && has(e, 'href'));
  });
  if (keeps) return null;
  return domutils.textContent(line).replace(/\s+/g, ' ').trim().length <= RR.LABEL_LINE_CHARS ? line : null;
}

/* types: a row of one of the event's own lists says how each of its fields is shown (RR.listItems) */
function setField(el, field, value, kind, types) {
  var shown = RR.shows(kind, field, types), isImage = shown === 'image', isLink = shown === 'link';
  var nested = !!findOne(el, function (e) { return has(e, 'data-rv-field'); });
  if (!value) {
    /* What the record does not have is taken away, whether the model is the design's sample item or a card drawn
       from an earlier record: the sample's picture or link ("#", "#sponsors", another sponsor's logo) or the
       last record's (another speaker's LinkedIn, kept on a hidden link) is never this record's. Keeping it only
       meant the next draw took it away — a version nobody made, recorded as "1 sponsor changed" (B05 verify).
       Drawing the same records twice now changes nothing. */
    if (isLink && el.name === 'a') delete el.attribs.href;
    if (isImage) {
      if (el.name === 'img') delete el.attribs.src; else setBackground(el, '');
      return;
    }
    /* a record's text field that has nothing is cleared and hidden: the design's sample words are never the
       event's; its line goes too when all that is left in it is a label */
    if (!nested) {
      setText(el, ''); el.attribs.hidden = '';
      var line = labelOnlyLine(el);
      if (line) { line.attribs.hidden = ''; line.attribs['data-rv-empty-line'] = ''; }
    }
    return;
  }
  if (isImage) {
    if (el.name === 'img') el.attribs.src = value; else setBackground(el, value);
    return;
  }
  if (isLink) {
    if (el.name === 'a') el.attribs.href = value; else setText(el, value);
    return;
  }
  delete el.attribs.hidden;
  var hiddenLine = el.parent ? closest(el.parent, function (n) { return has(n, 'data-rv-empty-line'); }) : null;
  if (hiddenLine) { delete hiddenLine.attribs.hidden; delete hiddenLine.attribs['data-rv-empty-line']; }
  if (/^(input|textarea|select)$/.test(el.name)) return;          // the editor sets a form control's value, which is never saved
  setText(el, value);
}

/* written as the browser writes a page: hidden="", <path></path>, only & < > (and " in attributes) escaped */
var SERIALIZE = { encodeEntities: 'utf8', emptyAttrs: true, selfClosingTags: false };
function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function escAttr(s) { return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;'); }
/* A speaker's profile for the visitor's pop-up (templates/_shared/rv-popups.js), built as the editor builds it
   (editor-template-ui.js setSpeakerProfile): never drawn on the page; never the speaker's e-mail or phone. */
function setProfile(card, profile) {
  findAll(card, function (e) { return e.name === 'template' && has(e, 'data-rv-profile'); }).forEach(function (t) { domutils.removeElement(t); });
  if (!profile || !(profile.bio || profile.li || (profile.sessions && profile.sessions.length))) return;
  var html = '<template data-rv-profile="">';
  if (profile.name) html += '<span data-rv-profile-for="" hidden="">' + esc(profile.name) + '</span>';
  if (profile.bio) html += '<p data-rv-profile-bio="">' + esc(profile.bio) + '</p>';
  if (profile.li) html += '<a data-rv-profile-li="" href="' + escAttr(profile.li) + '" target="_blank" rel="noopener">LinkedIn</a>';
  if (profile.sessions && profile.sessions.length) {
    html += '<p data-rv-profile-sessions-title="">' + (profile.sessions.length > 1 ? 'Sessions' : 'Session') + '</p><ul data-rv-profile-sessions="">';
    profile.sessions.forEach(function (s) {
      html += '<li data-rv-profile-session="">' + (s.when ? '<span data-rv-profile-when="">' + esc(s.when) + '</span>' : '') +
        '<span data-rv-profile-title="">' + esc(s.title) + '</span></li>';
    });
    html += '</ul>';
  }
  html += '</template>';
  parseDocument(html).children.slice().forEach(function (n) { domutils.appendChild(card, n); });
}

function fieldsOf(card) {
  return (has(card, 'data-rv-field') ? [card] : []).concat(findAll(card, function (e) { return has(e, 'data-rv-field'); }));
}
function fillClone(clone, item, kind) {
  fieldsOf(clone).forEach(function (el) {
    var field = attr(el, 'data-rv-field');
    /* a list of the event's own shows only its own columns: any other name is not a value of the row's */
    if (item._types && !Object.prototype.hasOwnProperty.call(item._types, field)) return;
    setField(el, field, item[field], kind, item._types);
  });
  if (kind === 'speakers') setProfile(clone, item.profile);
  if (kind === 'sessions') {
    clone.attribs['data-rv-day'] = item.dayKey || '';
    if (item.dayName) clone.attribs['data-rv-day-name'] = item.dayName; else delete clone.attribs['data-rv-day-name'];
    if (item.dayDate) clone.attribs['data-rv-day-date'] = item.dayDate; else delete clone.attribs['data-rv-day-date'];
  }
  clone.attribs['data-rv-filled'] = '';
  if (item.id) clone.attribs['data-rv-id'] = item.id; else delete clone.attribs['data-rv-id'];
  /* its start, end, date and room for the page's agenda runtime (templates/_shared/rv-agenda.js), after the marks a
     card always had */
  if (kind === 'sessions') RR.markSession(item, function (name, value) { clone.attribs[name] = value; }, function (name) { delete clone.attribs[name]; });
}

/* what an item shows, to tell whether a list already shows these records (then it is not touched) */
/* timed: the agenda runtime's marks too (RR.SESSION_MARKS). They are compared only against a card that carries them:
   a card drawn before they existed shows a visitor the same without them, so an agenda nobody changed is left as it
   is (no version made for marks alone) and gets them with its next change. */
function signature(card, timed) {
  var parts = [attr(card, 'data-rv-id') || '', attr(card, 'data-rv-day') || '', attr(card, 'data-rv-day-name') || '', attr(card, 'data-rv-day-date') || ''];
  if (timed) RR.SESSION_MARKS.forEach(function (name) { parts.push(has(card, name) ? '=' + attr(card, name) : ''); });
  fieldsOf(card).forEach(function (f) {
    parts.push(attr(f, 'data-rv-field') + (has(f, 'hidden') ? '!' : '') + '=' + [attr(f, 'src') || '', attr(f, 'href') || '', backgroundUrl(f),
      domutils.textContent(f).replace(/\s+/g, ' ').trim()].join('|'));
  });
  parts.push(findAll(card, function (e) { return has(e, 'data-rv-empty-line'); }).length);
  var profile = findOne(card, function (e) { return e.name === 'template' && has(e, 'data-rv-profile'); });
  var li = profile && findOne(profile, function (e) { return has(e, 'data-rv-profile-li'); });
  parts.push(profile ? domutils.textContent(profile).replace(/\s+/g, ' ').trim() + '|' + (attr(li, 'href') || '') : '');
  return parts.join('\u0001');
}

/* ---------- where records go, and what goes when there are none ---------- */
var FORM_HOLDER = function (e) { return (e.name === 'a' && (has(e, 'data-rv-form') || has(e, 'data-register-cta'))) || has(e, 'data-rv-form-embed'); };
/* A section holding a form — one drawn in place, or a button that opens one — is not hidden as empty, as in the
   editor (holdsForm). A Register button holds it only when it is the page's only way to register: under an empty
   agenda it is one of many, and the section goes with its empty list. */
function holdsForm(doc, el) {
  return findAll(el, FORM_HOLDER).some(function (n) {
    if (!has(n, 'data-register-cta')) return true;
    return !findAll(doc, function (o) { return o.name === 'a' && has(o, 'data-register-cta') && !within(o, el) && !closest(o, function (p) { return has(p, 'data-rv-empty'); }); }).length;
  });
}
function emptyPlaceOf(listParent) {
  var sec = closest(listParent, function (n) { return has(n, 'data-rv-section'); });
  if (!sec) return listParent;
  return textLength(sec) - textLength(listParent) <= RR.EMPTY_PLACE_CHARS ? sec : listParent;
}
function inNavOrFooter(a) { return !!closest(a, function (n) { var s = attr(n, 'data-rv-section'); return s === 'nav' || s === 'footer'; }); }
function linksTo(doc, id) { return findAll(doc, function (e) { return e.name === 'a' && attr(e, 'href') === '#' + id; }); }

function marker(changedTags) {
  return {
    set: function (el, name, value) { if (attr(el, name) === value) return; el.attribs[name] = value; changedTags.push(el); },
    drop: function (el, name) { if (!has(el, name)) return; delete el.attribs[name]; changedTags.push(el); }
  };
}

function markEmpty(doc, kind, lists, mark) {
  /* a button that opens a form is never hidden with an empty section */
  findAll(doc, function (e) { return e.name === 'a' && (has(e, 'data-register-cta') || has(e, 'data-rv-form')) && has(e, 'data-rv-nav-empty'); })
    .forEach(function (a) { mark.drop(a, 'data-rv-nav-empty'); });
  lists.forEach(function (list) {
    var parent = list.parent, place = emptyPlaceOf(parent);
    if (place !== parent && holdsForm(doc, place)) place = parent;
    mark.set(place, 'data-rv-empty', kind);
    /* marked as a whole now: a mark the list itself had from an earlier rule is not needed */
    if (place !== parent && attr(parent, 'data-rv-empty') === kind) mark.drop(parent, 'data-rv-empty');
    var id = attr(place, 'id');
    if (place !== parent && id) {
      linksTo(doc, id).forEach(function (a) {
        if (!has(a, 'data-register-cta') && !has(a, 'data-rv-form') && inNavOrFooter(a)) mark.set(a, 'data-rv-nav-empty', '');
      });
    }
  });
}
function markFilled(doc, kind, mark) {
  findAll(doc, function (e) { return attr(e, 'data-rv-empty') === kind; }).forEach(function (place) {
    mark.drop(place, 'data-rv-empty');
    var id = attr(place, 'id');
    if (id) linksTo(doc, id).forEach(function (a) { mark.drop(a, 'data-rv-nav-empty'); });
  });
}
/* a section marked empty that holds a form (one may have been added since it was marked) keeps showing, and only
   its empty list is marked — the editor's keepFormSectionsShown */
function keepFormSectionsShown(doc, mark) {
  findAll(doc, function (e) { return e.name === 'a' && (has(e, 'data-rv-form') || has(e, 'data-register-cta')) && has(e, 'data-rv-nav-empty'); })
    .forEach(function (a) { mark.drop(a, 'data-rv-nav-empty'); });
  findAll(doc, function (e) { return has(e, 'data-rv-section') && has(e, 'data-rv-empty'); }).forEach(function (sec) {
    if (!holdsForm(doc, sec)) return;
    var kind = attr(sec, 'data-rv-empty');
    mark.drop(sec, 'data-rv-empty');
    findAll(sec, function (e) { return attr(e, 'data-rv-repeat-template') === kind; }).forEach(function (el) {
      if (isEl(el.parent) && el.parent !== sec) mark.set(el.parent, 'data-rv-empty', kind);
    });
    var id = attr(sec, 'id');
    if (id) linksTo(doc, id).forEach(function (a) { mark.drop(a, 'data-rv-nav-empty'); });
  });
}

/* A list written in a section of the design's own (RR.KEEP on its items, gen-markup.js repeatMarks) that no record
   was ever drawn into: with no record to show it stays as it was written (the editor's keptAsWritten). */
function keptAsWritten(list) {
  return list.standing.every(function (el) { return has(el, RR.KEEP) && !has(el, 'data-rv-filled'); });
}

/* the lists of each kind on the page: { kind: [ { parent, standing: [items] } ] }, in page order */
function listsOf(doc) {
  var out = {};
  findAll(doc, function (e) { return has(e, 'data-rv-repeat-template'); }).forEach(function (el) {
    var kind = attr(el, 'data-rv-repeat-template');
    if ((RR.KINDS.indexOf(kind) === -1 && !RR.isList(kind)) || !isEl(el.parent) || inTemplate(el)) return;
    var lists = out[kind] || (out[kind] = []);
    var list = lists.filter(function (l) { return l.parent === el.parent; })[0];
    if (list) list.standing.push(el); else lists.push({ parent: el.parent, standing: [el] });
  });
  return out;
}
/* the kinds of record an element's own marks say it shows (rv-auto-sections.js kindOfMark) */
function markedKinds(e) {
  var out = [];
  AS.MARKS.forEach(function (name) { var k = has(e, name) ? AS.kindOfMark(name, attr(e, name)) : ''; if (k && out.indexOf(k) === -1) out.push(k); });
  return out;
}
/* a kind the page shows somewhere — a section added for it, a list or an item of it, a section bound to it — or whose
   section the owner took away on purpose (editor kindPlaced) */
function placedElsewhere(doc, kind) {
  return !!findOne(doc, function (e) {
    if (e.name === 'template') return attr(e, 'data-rv-auto-off') === kind;
    return !inTemplate(e) && markedKinds(e).indexOf(kind) !== -1;
  });
}

/* the end of the start tag that opens at `from` (the offset of its "<"), quotes respected */
function startTagEnd(html, from) {
  var quote = '';
  for (var i = from + 1; i < html.length; i++) {
    var ch = html.charAt(i);
    if (quote) { if (ch === quote) quote = ''; continue; }
    if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '>') return i;
  }
  return -1;
}
function startTag(el) {
  return '<' + el.name + Object.keys(el.attribs).map(function (k) {
    var v = el.attribs[k];
    return ' ' + k + '="' + escAttr(v == null ? '' : v).replace(/</g, '&lt;').replace(/>/g, '&gt;') + '"';
  }).join('') + '>';
}

/* the items of the kinds whose records were read: [] for a kind with none to show (an Invited or Tentative speaker
   or sponsor is not on the site: rv-records.js isOnSite); a kind whose records were not read is left out */
function itemsByKind(rows) {
  var out = {};
  RR.KINDS.forEach(function (kind) {
    var lists = RR.SOURCES[kind].map(function (r) { return rows ? rows[r] : undefined; });
    if (lists.some(function (l) { return !Array.isArray(l); })) return;
    out[kind] = lists[0].length ? (RR.translate[kind].apply(null, lists) || []) : [];
  });
  /* the event's own lists (Content › Lists), each a kind of its own: "list:<id>" */
  if (rows && Array.isArray(rows.lists)) {
    rows.lists.forEach(function (list) { if (list && RR.isList(RR.listKind(list.id))) out[RR.listKind(list.id)] = RR.listItems(list); });
  }
  return out;
}

function drawLists(html, rows) {
  html = String(html || '');
  var report = { html: html, changed: false, filled: [], emptied: [], unplaced: [] };
  /* names kept as written: a saved page is the browser's own serialisation (lower-case HTML, SVG's viewBox as is) */
  var doc = parseDocument(html, { withStartIndices: true, withEndIndices: true, lowerCaseTags: false, lowerCaseAttributeNames: false });
  var items = itemsByKind(rows), lists = listsOf(doc), edits = [], tags = [], mark = marker(tags);

  /* the kinds Content keeps, then the event's own lists the page follows — when they were read: one the event does
     not have (deleted since) has no row to show */
  var listKinds = rows && Array.isArray(rows.lists) ? Object.keys(lists).filter(RR.isList) : [];
  listKinds.forEach(function (kind) { if (!(kind in items)) items[kind] = []; });
  RR.KINDS.concat(listKinds).forEach(function (kind) {
    if (!(kind in items)) return;
    var mine = lists[kind] || [];
    if (!mine.length) {
      /* a kind added by hand only (testimonials: "What people say" in Add section) never waits for a section */
      if (items[kind].length && !placedElsewhere(doc, kind) && !RR.OPTIONAL[kind]) report.unplaced.push(kind);
      return;
    }
    if (!items[kind].length) {
      var gone = mine.filter(function (list) { return !keptAsWritten(list); });
      if (gone.length) { markEmpty(doc, kind, gone, mark); report.emptied.push(kind); }
      return;
    }
    markFilled(doc, kind, mark);
    report.filled.push(kind);
    mine.forEach(function (list) {
      var model = list.standing[0];
      var clones = items[kind].map(function (item) {
        var clone = model.cloneNode(true);
        fillClone(clone, item, kind);
        return clone;
      });
      var same = clones.length === list.standing.length && clones.every(function (c, i) {
        var timed = kind === 'sessions' && has(list.standing[i], 'data-rv-start');
        return signature(c, timed) === signature(list.standing[i], timed);
      });
      if (same) return;
      /* the items go where the last of them stood; anything else between them stays, before them (as the
         editor's insertBefore(clone, last.nextSibling) leaves it) */
      var first = list.standing[0], last = list.standing[list.standing.length - 1], between = '';
      for (var n = first; n && n !== last.next; n = n.next) {
        if (list.standing.indexOf(n) === -1) between += html.slice(n.startIndex, n.endIndex + 1);
      }
      edits.push({ start: first.startIndex, end: last.endIndex + 1,
        text: between + clones.map(function (c) { return render(c, SERIALIZE); }).join('') });
    });
  });
  keepFormSectionsShown(doc, mark);

  tags.filter(function (el, i) { return tags.indexOf(el) === i; }).forEach(function (el) {
    var end = startTagEnd(html, el.startIndex);
    if (end === -1) return;
    /* never inside a list that is being drawn again (the items are drawn whole) */
    if (edits.some(function (e) { return el.startIndex >= e.start && el.startIndex < e.end; })) return;
    edits.push({ start: el.startIndex, end: end + 1, text: startTag(el) });
  });
  if (!edits.length) return report;
  edits.sort(function (a, b) { return b.start - a.start; });
  var out = html;
  edits.forEach(function (e) { out = out.slice(0, e.start) + e.text + out.slice(e.end); });
  report.html = out;
  report.changed = out !== html;
  return report;
}

/* ---------- what a page shows of the event itself: a real template's own lists, and Basics ---------- */
var ROOT = path.join(__dirname, '..', '..');
/* editor-fill.js, the rules the editor fills a real template with, run as it is: read once, in a context of its own
   (it is a browser script: window.RevampFill) */
var fillEngine = null;
function revampFill() {
  if (fillEngine) return fillEngine;
  var context = { window: { console: console } };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'editor-fill.js'), 'utf8'), context, { filename: 'editor-fill.js' });
  fillEngine = context.window.RevampFill;
  return fillEngine;
}
/* a real template's template.json; null for an AI-designed or imported site, an id that is not a real template, or a
   file that is missing or does not parse. Read again when the file changes. */
var templateCache = {};
function templateJson(templateId) {
  if (typeof templateId !== 'string' || !/^[a-z0-9][a-z0-9-]{0,80}$/.test(templateId) || /^(gen|imported)-/.test(templateId)) return null;
  try {
    var file = path.join(ROOT, 'templates', templateId, 'template.json');
    var mtime = fs.statSync(file).mtimeMs, hit = templateCache[templateId];
    if (hit && hit.mtime === mtime) return hit.json;
    var json = JSON.parse(fs.readFileSync(file, 'utf8'));
    templateCache[templateId] = { mtime: mtime, json: json && typeof json === 'object' ? json : null };
    return templateCache[templateId].json;
  } catch (e) { return null; }
}
/* its content ({ map, bind }) */
function templateContent(templateId) {
  var json = templateJson(templateId);
  return json && json.content && typeof json.content === 'object' ? json.content : null;
}
/* the neutral picture of a speaker without a photo, from the site root (the editor writes it on its own host, which a
   save makes root-relative) */
var AVATAR = '/templates/_shared/img/rv-avatar.svg';

/* -> { html, changed, filled, emptied, placed, facts }, or null when there is nothing to draw — or it failed: the page
   is then kept as it was, and the failure logged. The page is parsed once more and only the sections whose markup
   changed are written back; every other byte stays. */
function drawOwn(html, rows, opts) {
  var templateId = String(opts.templateId || '');
  if (/^imported-/.test(templateId)) return null;
  var content = templateContent(templateId);
  var map = content && Array.isArray(content.map) ? content.map : null;
  var lists = !!(map && rows && RD.mapEntries(map).length);
  var facts = !!(opts.event && typeof opts.event === 'object');
  if (!lists && !facts) return null;
  var raw = parseDocument(html, { withStartIndices: true, withEndIndices: true, lowerCaseTags: false, lowerCaseAttributeNames: false });
  /* the sections the drawing can touch: a listed kind's, the top bar and footer (the links to an emptied section),
     the banner, the ones content.bind names, and any holding an element that follows Basics (data-rv-bind, or a
     countdown or venue map block: data-rv-block, templates/_shared/rv-blocks.js). With a fixed date in Basics, every
     section: the event's date written in a line of any of them is marked to follow Basics (rv-draw.js bindDates), and
     a mark made in a section left out here was thrown away (QA 19 Dec 2026: "Doors open Sat 30 Jan 2027" typed in a
     section with nothing else that follows Basics kept the old date after the date changed) */
  var touched = Object.create(null);
  touched.nav = touched.footer = touched.hero = 1;
  var dated = facts && /^\d{4}-\d{2}-\d{2}/.test(String(opts.event.start || ''));
  if (lists) RD.mapEntries(map).forEach(function (m) { touched[m.section] = 1; });
  (content && Array.isArray(content.bind) ? content.bind : []).forEach(function (b) { if (b && b.section) touched[b.section] = 1; });
  var tops = findAll(raw, function (e) { return has(e, 'data-rv-section') && !closest(e.parent, function (p) { return has(p, 'data-rv-section'); }) && !inTemplate(e); })
    .filter(function (e) { return dated || touched[attr(e, 'data-rv-section')] || (facts && !!findOne(e, function (x) { return has(x, 'data-rv-bind') || has(x, 'data-rv-block'); })); });
  var before = tops.map(function (n) { return miniDom.render(n); });
  var doc = miniDom.wrapDocument(raw), out = { filled: [], emptied: [], placed: [], facts: 0 };
  try {
    if (lists) {
      var drawn = RD.drawMapLists(doc, map, RD.mapContent(rows), { fill: revampFill(), avatar: AVATAR });
      out.filled = drawn.filled; out.emptied = drawn.emptied; out.placed = drawn.placed;
    }
    if (facts) out.facts = RD.drawFacts(doc, opts.event, { fill: revampFill(), binds: content && content.bind, generated: /^gen-/.test(templateId), hint: 'keep' }).written;
  } catch (err) {
    console.error('site-records: the page of event "' + String((opts.event && opts.event.name) || '') + '" (' + templateId + ') could not be drawn from its records and Basics, so it is kept as it was: ' + ((err && err.stack) || err));
    return null;
  }
  var edits = [];
  tops.forEach(function (n, i) {
    var after = miniDom.render(n);
    if (after !== before[i]) edits.push({ start: n.startIndex, end: n.endIndex + 1, text: after });
  });
  edits.sort(function (a, b) { return b.start - a.start; });
  var text = html;
  edits.forEach(function (e) { text = text.slice(0, e.start) + e.text + text.slice(e.end); });
  out.html = text;
  out.changed = text !== html;
  return out;
}

/* ---------- a long list of speakers (templates/_shared/rv-draw.js markMany) ----------
   The mark a list of more than 12 speakers carries (data-rv-many="speakers"), written into the page's text: only the
   start tags whose mark changed are written again, every other byte stays. The same rule the editor runs on its
   canvas, on the same page parsed into a small DOM, so the two always agree. A page with no such list comes back as
   it came, without being parsed. -> the page */
var MANY_CARD = /data-rv-(?:repeat-template|item)="speakers"/g;
function markMany(html) {
  html = String(html || '');
  var cards = html.match(MANY_CARD);
  if ((!cards || cards.length <= RR.MANY.over) && html.indexOf(RR.MANY.attr) === -1) return html;
  try {
    var raw = parseDocument(html, { withStartIndices: true, withEndIndices: true, lowerCaseTags: false, lowerCaseAttributeNames: false });
    var edits = [];
    RD.markMany(miniDom.wrapDocument(raw)).forEach(function (w) {
      var el = miniDom.unwrap(w), end = el && el.startIndex != null ? startTagEnd(html, el.startIndex) : -1;
      if (end !== -1) edits.push({ start: el.startIndex, end: end + 1, text: startTag(el) });
    });
    edits.sort(function (a, b) { return b.start - a.start; });
    edits.forEach(function (e) { html = html.slice(0, e.start) + e.text + html.slice(e.end); });
  } catch (err) {
    console.error('site-records: a long list of speakers could not be marked, so the page is kept as it was: ' + ((err && err.stack) || err));
  }
  return html;
}

/* ---------- a section for records the page has no place for (the tester's report, 24 Dec 2026) ----------
   Records of a kind the page has nowhere to show — sessions on any of the four IP Event templates, which have no
   agenda of their own; sponsors on a design without a partners section — bring a section with them, here on the
   server, wherever Content is put on the saved site (lib/api.js stageContent, which every request for approval runs
   first) and on every save (handleSitePut). It is the section the site editor adds for them as it opens
   (templates/_shared/rv-auto-sections.js: the same markup, heading, CSS and place), so nobody has to open the site
   editor for sessions or sponsors to reach the site. Its list is then drawn like any other (drawLists below).
   Never on an imported site (one captured page, with its own copy). A kind is left alone where the page shows it
   already, where the owner took its section away (deleted: <template data-rv-auto-off>; hidden in the editor: its
   state, opts.hidden), and where a real template's content.map gives it a section the page has. */
var AS = require('../../templates/_shared/rv-auto-sections.js');

/* the kinds the sections hidden in the site editor show — hidden sections are left out of the saved page, so they are
   read from the editor's state kept beside it (snapshot.json: { nodes: [the page's sections, as html] }) */
function hiddenKinds(snapshot, templateId) {
  var out = [];
  var nodes = snapshot && Array.isArray(snapshot.nodes) ? snapshot.nodes : [];
  var map = (templateContent(templateId) || {}).map;
  nodes.forEach(function (text) {
    if (typeof text !== 'string' || !/^\s*<[^>]*\bclass="[^"]*\bis-hidden-sec\b/.test(text)) return;
    var top;
    try { top = findOne(parseDocument(text, { lowerCaseTags: false, lowerCaseAttributeNames: false }), function (e) { return has(e, 'data-rv-section'); }); } catch (e) { top = null; }
    if (!top) return;
    kindsShownBy(top, map).forEach(function (k) { if (out.indexOf(k) === -1) out.push(k); });
  });
  return out;
}
/* the kinds of record a section shows: the one it was added for, its lists', and the ones a real template's content.map
   lists in it (rv-auto-sections.js MAP_FROM), with that map's other names for it ("closing", "about") */
function kindsShownBy(sec, map, raw) {
  var out = [];
  function add(k) { if (k && out.indexOf(k) === -1) out.push(k); }
  markedKinds(sec).forEach(add);
  findAll(sec, function (e) { return !inTemplate(e); }).forEach(function (e) { markedKinds(e).forEach(add); });
  var type = attr(sec, 'data-rv-section');
  (Array.isArray(map) ? map : []).forEach(function (m) {
    if (!m || m.section !== type) return;
    var kind = AS.kindOfMap(m.from);
    if (kind) add(kind); else if (raw && m.from) add(String(m.from));
  });
  return out;
}

/* -> { html, added: [kind], notShown: [{ kind, count, why: 'deleted' | 'hidden' | 'imported' }] } */
function addSections(html, rows, opts) {
  var none = { html: html, added: [], notShown: [] };
  var templateId = String(opts.templateId || '');
  var items = itemsByKind(rows), want = AS.KINDS.filter(function (kind) { return items[kind] && items[kind].length; });
  if (!want.length) return none;
  function count(kind) { return items[kind].length; }
  if (/^imported-/.test(templateId) || /<body\b[^>]*\bid="imported"/.test(html)) {
    none.notShown = want.map(function (kind) { return { kind: kind, count: count(kind), why: 'imported' }; });
    return none;
  }
  var doc = parseDocument(html, { withStartIndices: true, withEndIndices: true, lowerCaseTags: false, lowerCaseAttributeNames: false });
  var json = templateJson(templateId), map = json && json.content ? json.content.map : null;
  var pinEnd = json && json.layout && Array.isArray(json.layout.pinEnd) ? json.layout.pinEnd : [];
  var hidden = Array.isArray(opts.hidden) ? opts.hidden : [];
  var lists = listsOf(doc), out = { html: html, added: [], notShown: [] };
  var tops = findAll(doc, function (e) { return has(e, 'data-rv-section') && !closest(e.parent, function (p) { return has(p, 'data-rv-section'); }) && !inTemplate(e); });
  /* a real template's content.map gives the kind a section, and the page has it */
  function mapPlaces(kind) {
    return (Array.isArray(map) ? map : []).some(function (m) {
      return m && AS.kindOfMap(m.from) === kind && tops.some(function (s) { return attr(s, 'data-rv-section') === m.section; });
    });
  }
  var adding = want.filter(function (kind) {
    if (lists[kind] && lists[kind].length) return false;
    if (findOne(doc, function (e) { return e.name === 'template' && attr(e, 'data-rv-auto-off') === kind; })) {
      out.notShown.push({ kind: kind, count: count(kind), why: 'deleted' });
      return false;
    }
    if (placedElsewhere(doc, kind) || mapPlaces(kind)) return false;
    if (hidden.indexOf(kind) !== -1) { out.notShown.push({ kind: kind, count: count(kind), why: 'hidden' }); return false; }
    return true;
  });
  if (!adding.length) return out;
  var secs = tops.map(function (s) {
    var type = attr(s, 'data-rv-section') || '';
    return { type: type, kinds: kindsShownBy(s, map, true), page: attr(s, 'data-rv-page') || '', end: pinEnd.indexOf(type) !== -1,
      footer: s.name === 'footer' || has(s, 'data-rv-et-footer') };
  });
  var keys = findAll(doc, function (e) { return has(e, 'data-rv-key'); }).map(function (e) { return attr(e, 'data-rv-key'); });
  var look = AS.lookOf(json);
  var lang = opts.event && opts.event.siteLanguageMain && typeof opts.event.siteLanguageMain === 'object' ? String(opts.event.siteLanguageMain.code || '') : '';
  var at = {}, order = [];
  adding.forEach(function (kind) {
    var place = AS.placeFor(kind, secs), offset;
    if (place.before !== -1) offset = tops[place.before].startIndex;
    else {
      /* after the last section and the styles that follow it (the editor's placeAfter) */
      var last = tops[tops.length - 1];
      if (!last) return;
      var end = last;
      for (var n = last.next; n && (n.type === 'text' ? !/\S/.test(n.data) : (n.name === 'style' && !has(n, 'data-rv-section'))); n = n.next) if (n.type !== 'text') end = n;
      offset = end.endIndex + 1;
    }
    var key = 'auto-' + kind, k = 1;
    while (keys.indexOf(key) !== -1) key = 'auto-' + kind + '-' + (++k);
    keys.push(key);
    var idTaken = !!findOne(doc, function (e) { return attr(e, 'id') === kind; });
    if (!(offset in at)) { at[offset] = ''; order.push(offset); }
    at[offset] += AS.sectionHtml(kind, { lang: lang, look: look, id: !idTaken, page: place.page, key: key });
    out.added.push(kind);
  });
  order.sort(function (a, b) { return b - a; });
  var text = html;
  order.forEach(function (offset) { text = text.slice(0, offset) + at[offset] + text.slice(offset); });
  out.html = text;
  return out;
}

/* What the check before Publish (and the approver's review) says about records the site does not show, so the one
   place a person is told why sessions or sponsors in Content are missing is the step that puts the site live
   (lib/api.js siteCheckOf). notShown: addSections' -> the site check's item (without its fix), or null */
function notShownItem(notShown) {
  var list = (Array.isArray(notShown) ? notShown : []).filter(function (n) { return n && AS.SECTIONS[n.kind] && RR.TABS[n.kind] && n.count > 0; });
  if (!list.length) return null;
  var lines = list.map(function (n) {
    var tab = RR.TABS[n.kind], many = n.count === 1 ? '1 ' + tab.one : n.count + ' ' + tab.many, them = n.count === 1 ? 'it is' : 'they are';
    if (n.why === 'imported') return many + ' in ' + tab.label + ': this site was imported as one finished page, so ' + them + ' not on it.';
    return many + ' in ' + tab.label + ': the “' + AS.SECTIONS[n.kind].name + '” section ' + (n.why === 'hidden' ? 'is hidden in the site editor' : 'was deleted from the site') + ', so ' + them + ' not on it.';
  });
  var editable = list.some(function (n) { return n.why !== 'imported'; });
  return { code: 'records-not-shown', level: 'warn', advisory: true, title: 'Some of what is in Content is not on the site', lines: lines,
    hint: editable ? 'To show them, show the hidden section, or add the section again from Add section in the site editor, then save.'
      : 'An imported page keeps its own copy: change it where it was made and import it again.' };
}

/* the kinds with records the page does not show and that get no section (addSections' notShown), without drawing anything */
function notShownOn(html, rows, opts) {
  try { return addSections(String(html || ''), rows, opts || {}).notShown; } catch (e) { return []; }
}

function renderRecords(html, rows, opts) {
  var report = drawRecords(html, rows, opts);
  var marked = markMany(report.html);
  if (marked !== report.html) { report.html = marked; report.changed = marked !== String(html || ''); }
  return report;
}
function drawRecords(html, rows, opts) {
  var placed = null;
  if (opts) {
    try { placed = addSections(String(html || ''), rows, opts); } catch (err) {
      console.error('site-records: a section for the records of event "' + String((opts.event && opts.event.name) || '') + '" could not be added, so the page is kept as it was: ' + ((err && err.stack) || err));
      placed = null;
    }
  }
  var report = drawLists(placed ? placed.html : html, rows);
  report.added = placed ? placed.added : [];
  report.notShown = placed ? placed.notShown : [];
  if (placed && placed.added.length) report.changed = report.html !== String(html || '');
  report.facts = 0;
  if (!opts) return report;
  var own = drawOwn(report.html, rows, opts);
  if (!own) return withAnnouncement(report, html, opts);
  /* a kind a real template lists in a section of its own is placed: the editor adds no section for it */
  report.unplaced = report.unplaced.filter(function (kind) { return own.placed.indexOf(kind) === -1; });
  own.filled.forEach(function (k) { if (report.filled.indexOf(k) === -1) report.filled.push(k); });
  own.emptied.forEach(function (k) { if (report.emptied.indexOf(k) === -1) report.emptied.push(k); });
  report.facts = own.facts;
  if (own.changed) { report.html = own.html; report.changed = report.html !== String(html || ''); }
  return withAnnouncement(report, html, opts);
}
/* the event's announcement (Basics; announcement.js), kept on the saved page as its records and facts are — on any
   kind of site, an imported one too: it is the event's, not the design's. A page of an event with none, carrying
   none, is not touched. */
function withAnnouncement(report, html, opts) {
  if (!opts.event || typeof opts.event !== 'object') return report;
  var drawn = announcement.draw(report.html, opts.event);
  if (!drawn.changed) return report;
  report.html = drawn.html;
  report.changed = report.html !== String(html || '');
  report.announcement = true;
  return report;
}

module.exports = { renderRecords: renderRecords, markMany: markMany, itemsByKind: itemsByKind, SOURCES: RR.SOURCES, templateContent: templateContent,
  hiddenKinds: hiddenKinds, notShownOn: notShownOn, notShownItem: notShownItem,
  /* a start tag written again in place (gen-markup.js repeatMarks changes a tag's marks the same way) */
  startTag: startTag, startTagEnd: startTagEnd };
