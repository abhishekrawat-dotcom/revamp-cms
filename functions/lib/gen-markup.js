/* Deterministic work on markup the model wrote, done by the server so that it does not depend on the
   model having followed an instruction.

     scopeSectionCss(css, sectionId, rootInfo)  ->  the section's stylesheet, confined to that section
     sectionRootInfo(html)                      ->  { tag, id, classes } of the section's root element, or null
     rootIsStyled(scopedCss, sectionId, rootInfo) -> true when at least one rule applies to the root itself
     repeatMarks(html, sectionKind, opts)       ->  { html, lists: [{ kind, items, list? }], dropped: [{ kind, why }] }:
                                                    the lists of records the model marked in a section of its own
                                                    design, checked (below)
     ownLists(sections, existing)               ->  { sections, lists }: the lists of the event's own that the site's
                                                    sections follow, read out of them once the site is written

   WHY SCOPING IS DONE HERE. The page loader marks a section by putting data-rv-section="<id>" on the
   section's own root element. A rule the model writes as  [data-rv-section="hero"] .hero { … }  is a
   descendant selector: it can never match that root, so the root keeps no background, padding or
   positioning and anything absolutely positioned inside it escapes over the rest of the page. So every
   rule is rewritten to apply in both places it can be meant for:
       S sel          a descendant of the section        ( S = [data-rv-section="<id>"] )
       S<compound> …  the section's root itself, when the selector's first part could be the root
   and nothing in the sheet can reach outside the section: html / body / :root become the section root,
   and @keyframes and @font-face names carry the section id so two sections cannot overwrite each other's.
   One rule is added in front that makes every root the containing block for what is inside it.

   The function is idempotent — scoping an already scoped sheet gives the same sheet — so it is applied
   both when a section is stored and when a stored section is read. */

const postcss = require('postcss');
const selectorParser = require('postcss-selector-parser');
const valueParser = require('postcss-value-parser');
const { parseDocument } = require('htmlparser2');

function scopeOf(sectionId) { return '[data-rv-section="' + String(sectionId).replace(/[^A-Za-z0-9_-]/g, '') + '"]'; }

/* The containing-block rule. The navigation keeps its own stacking level above the sections that follow
   it (they are all positioned by this same rule and would otherwise paint over a fixed or sticky bar),
   and is not clipped, because menus open outside its box. */
function containmentRule(sectionId) {
  var S = scopeOf(sectionId);
  return sectionId === 'nav'
    ? S + '{position:relative;z-index:50;isolation:isolate}'
    : S + '{position:relative;isolation:isolate;overflow-x:clip}';
}

function sectionRootInfo(html) {
  var doc;
  try { doc = parseDocument(String(html == null ? '' : html)); } catch (e) { return null; }
  var root = (doc.children || []).filter(function (n) { return n.type === 'tag'; })[0];
  if (!root) return null;
  return {
    tag: String(root.name || '').toLowerCase(),
    id: String((root.attribs && root.attribs.id) || ''),
    classes: String((root.attribs && root.attribs.class) || '').split(/\s+/).filter(Boolean)
  };
}

function isScopeAttribute(node) { return node.type === 'attribute' && String(node.attribute).toLowerCase() === 'data-rv-section'; }
function isPageRoot(node) {
  return (node.type === 'tag' && /^(html|body)$/i.test(node.value)) || (node.type === 'pseudo' && /^:root$/i.test(node.value));
}

/* A selector as its compounds: [ { combinator: '' | ' ' | '>' | '+' | '~', nodes: [...] }, … ] */
function compoundsOf(selector) {
  var list = [], current = { combinator: '', nodes: [] };
  selector.each(function (node) {
    if (node.type === 'combinator') {
      list.push(current);
      current = { combinator: node.value.trim() || ' ', nodes: [] };
    } else if (node.type !== 'comment') {
      current.nodes.push(node);
    }
  });
  list.push(current);
  return list;
}

function compoundText(nodes) { return nodes.map(function (n) { return String(n).trim(); }).join(''); }

function tailText(compounds) {
  return compounds.map(function (c) {
    var text = compoundText(c.nodes);
    return c.combinator === ' ' ? ' ' + text : ' ' + c.combinator + ' ' + text;
  }).join('');
}

/* Could this compound be the section's root element? Without rootInfo: yes. With it: only when the tag and
   classes it names are the root's own (an id always may be: the page loader gives a root the section's id). */
function couldBeRoot(nodes, rootInfo) {
  if (!rootInfo) return true;
  return nodes.every(function (n) {
    if (n.type === 'tag') return n.value.toLowerCase() === rootInfo.tag;
    if (n.type === 'class') return rootInfo.classes.indexOf(n.value) !== -1;
    return true;
  });
}

/* One selector -> the scoped selectors that replace it.
     .x                  S .x  and  S.x     (a descendant, or the root itself)
     S .x  (the model's)  the same two       (what it wrote could not match the root)
     S.x, section S      itself             (it names the root already)
     body, html, :root   S                  (the page is not the section's to style) */
function scopeSelector(selector, S, rootInfo) {
  var compounds = compoundsOf(selector);
  var namesRoot = false;

  while (compounds.length) {
    var first = compounds[0];
    var own = first.nodes.filter(function (n) { return !isScopeAttribute(n); });
    if (first.nodes.some(isPageRoot)) own = [];
    else if (own.length === first.nodes.length) break;                       // nothing to take off
    else if (own.length) { first.nodes = own; namesRoot = true; break; }     // a scope written inside a compound
    compounds.shift();
    if (compounds.length && compounds[0].combinator === ' ') compounds[0].combinator = '';
  }
  if (!compounds.length) return [S];

  var head = compounds[0], rest = compounds.slice(1);
  /* "> .x" straight after the scope: the scope was the left-hand side */
  if (head.combinator) return [S + ' ' + head.combinator + ' ' + compoundText(head.nodes) + tailText(rest)];

  /* the compound form: a type selector has to stay in front of the attribute, "*" adds nothing */
  var tag = head.nodes[0].type === 'tag' ? String(head.nodes[0]).trim() : '';
  var others = head.nodes.filter(function (n, i) { return !(i === 0 && (n.type === 'tag' || n.type === 'universal')); });
  var onRoot = tag + S + compoundText(others) + tailText(rest);
  if (namesRoot) return [onRoot];

  /* a compound that begins with a pseudo ("::before", ":hover") means "any element" */
  var anyElement = head.nodes[0].type === 'pseudo' ? '*' : '';
  var inside = S + ' ' + anyElement + compoundText(head.nodes) + tailText(rest);
  return couldBeRoot(head.nodes, rootInfo) ? [inside, onRoot] : [inside];
}

function scopeSelectorList(selectorText, S, rootInfo) {
  var out = [];
  selectorParser(function (root) {
    root.each(function (selector) {
      scopeSelector(selector, S, rootInfo).forEach(function (s) { if (out.indexOf(s) === -1) out.push(s); });
    });
  }).processSync(selectorText, { lossless: false });
  return out.join(',');
}

function isKeyframes(node) { return node && node.type === 'atrule' && /keyframes$/i.test(node.name); }
function unquote(s) { return String(s).trim().replace(/^(["'])([\s\S]*)\1$/, '$2'); }

/* @keyframes spin -> @keyframes rv-<id>-spin, and every animation that names it. */
function prefixKeyframes(root, prefix) {
  var renamed = {};
  root.walkAtRules(function (at) {
    if (!isKeyframes(at)) return;
    var name = unquote(at.params);
    if (!name || name.indexOf(prefix) === 0) return;
    renamed[name] = prefix + name;
    at.params = prefix + name;
  });
  if (!Object.keys(renamed).length) return;
  root.walkDecls(/^(?:-webkit-|-moz-)?animation(?:-name)?$/i, function (decl) {
    var parsed = valueParser(decl.value);
    parsed.walk(function (node) {
      if ((node.type === 'word' || node.type === 'string') && Object.prototype.hasOwnProperty.call(renamed, node.value)) node.value = renamed[node.value];
    });
    decl.value = parsed.toString();
  });
}

/* @font-face { font-family: "X" } -> "rv-<id>-X", and every font-family / font that names it. */
function prefixFontFaces(root, prefix) {
  var renamed = {};
  root.walkAtRules(/^font-face$/i, function (at) {
    at.walkDecls(/^font-family$/i, function (decl) {
      var name = unquote(decl.value);
      if (!name || name.indexOf(prefix) === 0) return;
      renamed[name.toLowerCase()] = prefix + name;
      decl.value = '"' + prefix + name + '"';
    });
  });
  if (!Object.keys(renamed).length) return;
  root.walkDecls(/^font(?:-family)?$/i, function (decl) {
    if (decl.parent && decl.parent.type === 'atrule' && /^font-face$/i.test(decl.parent.name)) return;
    /* family names are the comma-separated parts; in the `font` shorthand the first part also carries the
       size and style, so only its quoted name can be recognised */
    var parts = postcss.list.comma(decl.value);
    decl.value = parts.map(function (part) {
      var key = unquote(part).toLowerCase();
      if (Object.prototype.hasOwnProperty.call(renamed, key)) return '"' + renamed[key] + '"';
      return part.replace(/(["'])([^"']+)\1/g, function (all, q, name) {
        return Object.prototype.hasOwnProperty.call(renamed, name.toLowerCase()) ? '"' + renamed[name.toLowerCase()] + '"' : all;
      });
    }).join(', ');
  });
}

function parseCss(css) {
  var text = String(css == null ? '' : css);
  /* a sheet that was cut off inside a block is still worth having: close what was left open */
  for (var i = 0; i < 4; i++) {
    try { return postcss.parse(text); } catch (e) { text += '}'; }
  }
  return null;
}

function scopeSectionCss(css, sectionId, rootInfo) {
  var id = String(sectionId == null ? '' : sectionId).replace(/[^A-Za-z0-9_-]/g, '');
  if (!id) return '';
  var S = scopeOf(id), containment = containmentRule(id);
  var root = parseCss(css);
  if (!root) return containment;

  var prefix = 'rv-' + id + '-';
  prefixKeyframes(root, prefix);
  prefixFontFaces(root, prefix);

  root.walkRules(function (rule) {
    if (isKeyframes(rule.parent)) return;                      // "from", "to", "50%"
    try { rule.selector = scopeSelectorList(rule.selector, S, rootInfo || null); }
    catch (e) { rule.remove(); }                               // a selector that cannot be read cannot be confined
  });

  /* the containment rule exactly once, in front, so a rule of the section's own always wins over it */
  root.each(function (node) {
    if (node.type === 'rule' && node.toString().replace(/\s+/g, '').replace(/;}$/, '}') === containment) node.remove();
  });
  var body = root.toString().trim();
  return containment + (body ? '\n' + body : '');
}

/* ---------- holding a section to a phone's width ----------
   mobileSafeCss(css) -> the section's stylesheet with the two things that most often push a model's section past
   the edge of a 360px screen made safe, whatever breakpoints the model wrote:
     · a box given a fixed width (or min-width, or flex-basis) of WIDE_PX or more may not be wider than its place:
       width: 420px  ->  width: min(420px, 100%). Below that width nothing changes, so a desktop is untouched.
       Not a box placed out of the flow (position absolute or fixed, a ::before): a decorative glow keeps its shape.
     · the cells of a grid may shrink below their content's widest word (CSS gives every grid cell min-width:auto,
       so one long word or a wide picture widens its whole column past the screen): a rule
       :where(<the grid's selectors>) > *{min-width:0}, which every rule of the section's own outweighs.
     · text set white-space:nowrap wraps under 640px (one @media block at the end; see below for what is spared).
   Idempotent: a value already in min() is left alone, and the grid and wrap rules are made once, even when the
   sheet has been re-scoped since (scopeSectionCss) and its marks lost. A sheet that cannot be read comes back as
   it was. */
var WIDE_PX = 240;
var GRID_MARK = '/*rv-grid-cells*/';
var WRAP_MARK = '/*rv-phone-wrap*/';

function mobileSafeCss(css) {
  var text = String(css == null ? '' : css);
  if (!text.trim()) return text;
  var root;
  try { root = postcss.parse(text); } catch (e) { return text; }
  var changed = false;
  function flat(s) { return String(s).replace(/\s+/g, ' ').trim(); }
  function only(node, prop, value) {
    return !!node.nodes && node.nodes.length === 1 && node.nodes[0].type === 'decl' && node.nodes[0].prop.toLowerCase() === prop &&
      String(node.nodes[0].value).replace(/\s+/g, '') === value;
  }

  /* a box placed out of the flow (a decorative glow, a ::before) is left as drawn: it pushes nothing past the
     screen (the section clips it), and held to 100% a round glow would turn oval on a phone */
  function outOfFlow(rule) {
    if (!rule || rule.type !== 'rule') return false;
    if (/::|:(before|after)\b/i.test(rule.selector)) return true;
    var out = false;
    rule.each(function (n) { if (n.type === 'decl' && /^position$/i.test(n.prop) && /^\s*(absolute|fixed)\s*$/i.test(n.value)) out = true; });
    return out;
  }
  root.walkDecls(/^(width|min-width|flex-basis|flex)$/i, function (decl) {
    if (isKeyframes(decl.parent && decl.parent.parent) || /^@?font-face$/i.test((decl.parent && decl.parent.name) || '')) return;
    if (outOfFlow(decl.parent)) return;
    var prop = decl.prop.toLowerCase(), value = decl.value;
    var fixed;
    if (prop === 'flex') {
      /* flex: <grow> <shrink> <basis> — only the basis */
      var parts = value.trim().split(/\s+/);
      if (parts.length !== 3 || !/^\d+(\.\d+)?px$/i.test(parts[2]) || parseFloat(parts[2]) < WIDE_PX) return;
      parts[2] = 'min(' + parts[2] + ', 100%)';
      fixed = parts.join(' ');
    } else {
      var m = /^\s*(\d+(?:\.\d+)?)px\s*$/i.exec(value);
      if (!m || +m[1] < WIDE_PX) return;
      fixed = 'min(' + m[1] + 'px, 100%)';
    }
    decl.value = fixed;
    changed = true;
  });

  /* What the sheet needs: the grids (every selector of a rule that makes one, in the same @media as that rule)
     and the one-line text. Text kept on one line (white-space:nowrap) wraps on a phone, where a line of 40
     capitals runs past the edge — not the top bar's (its links scroll sideways on one line), nor a box that
     scrolls or clips its own content, nor a flex row (the setting is for the words, not the row). */
  var grids = [], gridSel = {}, wraps = [], wrapSel = {};
  root.walkRules(function (rule) {
    if (isKeyframes(rule.parent) || !rule.nodes || /::|:(before|after)\b/i.test(rule.selector)) return;
    var isGrid = false, nowrap = false, keeps = false;
    rule.each(function (n) {
      if (n.type !== 'decl') return;
      var p = n.prop.toLowerCase(), v = String(n.value).toLowerCase();
      if (p === 'display' && /^\s*(inline-)?grid\s*$/.test(v)) isGrid = true;
      if (p === 'white-space' && /^\s*nowrap\s*$/.test(v)) nowrap = true;
      if ((p === 'overflow' || p === 'overflow-x') && /(auto|scroll|hidden|clip)/.test(v)) keeps = true;
      if (p === 'text-overflow' || /^animation/.test(p)) keeps = true;
      if (p === 'display' && /flex|grid/.test(v)) keeps = true;
    });
    if (isGrid) { grids.push(rule); gridSel[flat(rule.selector)] = true; }
    if (nowrap && !keeps && !/data-rv-section="nav"/.test(rule.selector)) {
      wraps.push(flat(rule.selector));
      rule.selectors.forEach(function (s) { wrapSel[flat(s)] = true; });
    }
  });

  /* What an earlier run added comes out and is made again below, so a sheet that went round once more —
     re-scoped after the AI was shown it and wrote it back (api.js, remaking a section) — still carries each rule
     once. Found by their marks, and by their shape when the marks were lost; a rule of the section's own is
     taken out only where the same rule is made again: ":where(<a grid of this sheet>) > *{min-width:0}", and a
     640px block that only sets white-space:normal on text this sheet keeps on one line. */
  root.walkComments(function (c) {
    var mark = '/*' + c.text + '*/';
    if (mark === GRID_MARK || mark === WRAP_MARK) { c.remove(); changed = true; }
  });
  root.walkRules(function (rule) {
    if (!only(rule, 'min-width', '0')) return;
    var mine = rule.selectors.every(function (s) {
      var m = /:where\(([\s\S]*)\)\s*>\s*\*\s*$/.exec(s);
      return !!m && gridSel[flat(m[1])] === true;
    });
    if (mine) { rule.remove(); changed = true; }
  });
  root.walkAtRules(/^media$/i, function (at) {
    if (!/^\(\s*max-width\s*:\s*640px\s*\)$/i.test(String(at.params).trim()) || !at.nodes || at.nodes.length !== 1) return;
    var r = at.nodes[0];
    if (r.type !== 'rule' || !only(r, 'white-space', 'normal')) return;
    if (r.selectors.every(function (s) { return wrapSel[flat(s)] === true; })) { at.remove(); changed = true; }
  });

  var have = {};
  grids.forEach(function (rule) {
    var sel = ':where(' + flat(rule.selector) + ') > *';
    if (have[sel]) return;
    have[sel] = true;
    var cells = postcss.rule({ selector: sel });
    cells.append(postcss.decl({ prop: 'min-width', value: '0' }));
    rule.after(cells);
    rule.after(postcss.comment({ text: GRID_MARK.slice(2, -2) }));
    changed = true;
  });
  /* one @media block at the end of the sheet */
  if (wraps.length) {
    var phone = postcss.atRule({ name: 'media', params: '(max-width:640px)' });
    var w = postcss.rule({ selector: wraps.join(',') });
    w.append(postcss.decl({ prop: 'white-space', value: 'normal' }));
    phone.append(w);
    root.append(postcss.comment({ text: WRAP_MARK.slice(2, -2) }));
    root.append(phone);
    changed = true;
  }
  if (!changed) return text;
  /* a sheet this has been through already comes back as it was, byte for byte */
  var result = root.toString();
  return result.replace(/\s+/g, '') === text.replace(/\s+/g, '') ? text : result;
}

/* After scoping: does any rule apply to the root itself (and give it at least one declaration)? */
function rootIsStyled(scopedCss, sectionId, rootInfo) {
  var S = scopeOf(String(sectionId).replace(/[^A-Za-z0-9_-]/g, '')), containment = containmentRule(sectionId);
  var root = parseCss(scopedCss);
  if (!root || !rootInfo) return false;
  var styled = false;
  root.walkRules(function (rule) {
    if (styled || isKeyframes(rule.parent) || !rule.nodes || !rule.nodes.some(function (n) { return n.type === 'decl'; })) return;
    if (rule.toString().replace(/\s+/g, '').replace(/;}$/, '}') === containment) return;
    try {
      selectorParser(function (list) {
        list.each(function (selector) {
          var compounds = compoundsOf(selector);
          if (compounds.length !== 1) return;
          var nodes = compounds[0].nodes;
          if (!nodes.some(isScopeAttribute)) return;
          var own = nodes.filter(function (n) { return !isScopeAttribute(n); });
          if (own.some(function (n) { return n.type === 'pseudo' || n.type === 'attribute'; })) return;
          if (couldBeRoot(own, rootInfo)) styled = true;
        });
      }).processSync(rule.selector, { lossless: false });
    } catch (e) { /* not a selector we can read: it does not count */ }
  });
  return styled;
}

/* ---------- lists that follow Content, in a section of the model's own design ----------
   A section the model designs itself (an order-of-play timeline, a strip of partner names, a row of photographs)
   may show records the event keeps in Content. The model is told to mark each item of such a block as a standard
   section's item is marked — data-rv-repeat-template="<kind>" on the item, data-rv-field on its values
   (templates/_shared/rv-records.js KINDS, FIELDS) — so the server and the editor draw it from Content like any other
   list (functions/lib/site-records.js, editor-template-ui.js applyGenericRepeat): only the items repeat, the
   section keeps its design. Whether it did is checked here, since a wrong mark costs words on the page:

     - a list of the section's own kind (the one item of a "speakers" section) is the standard convention: left
       exactly as it is, less a keep mark that does not belong on a placeholder;
     - any other marked item must be of a known kind, not the section's root, not inside another item, and hold at
       least one field of its kind; a field name the kind does not have loses its mark (drawn, it would be emptied);
     - the items of one list are drawn from the first of them, so whatever an item says outside its fields must be
       what the first says there: an item with words or a picture of its own that no field carries would lose them;
     - a list that fails is not a list: its marks are taken off and it stays the typed block it was written as
       (dropped: why). Nothing but marks is ever changed;
     - a list that passes gets the keep mark on every item (RR.KEEP): they are the model's own writing from the
       event's material, and stay on the page as written until Content has a record of the kind.

   A LIST OF THE EVENT'S OWN (Content › Lists; rv-records.js listItems). Facts no Content tab keeps — a league's teams,
   fixtures, results — are marked the same way under a kind of the model's own, "list:<id>", with field names of its
   choosing; the items' container may name the list (data-rv-list-name). Checked as above, and besides:
     - the id and the field names are ones a page and a record can carry (LIST_ID, LIST_KEY; never "id"), with at
       most LIST_MAX.fields fields and LIST_MAX.rows items;
     - a field is words, a picture (on an <img>) or a link's address (on an <a>), the same in every item;
     - opts.lists { id: { fields: [{ key, type }] } }: the lists already known (the event's own, or one an earlier
       section of this site defined). A block may show only columns its list has, each as the list keeps it;
     - opts.final (the site as it will be stored, its pictures real addresses): a value must be one the record
       accepts — words of at most LIST_MAX.value characters, a picture or link that is a web address.
   Such a list is reported with what it holds: list { id, name, fields: [{ key, label, type }], rows: [{ id, … }] }
   — the items the model wrote are the list's first rows (ownLists; api-generate.js keeps them).

   A SECTION OF THE EVENT'S OWN FACTS (opts.own { id, name }: the plan's own section — a league's order of play, its
   teams, a price table; api-generate.js ownFactsLines). What it lists is never the event's agenda, sponsors or
   speakers, whatever the writer marked it as (the owner, 19 Dec 2026: an "Order of Play" of eight rows was marked
   "sessions" — it drew as typed, could be edited nowhere in Content, and the first real session added to Content ›
   Agenda would have replaced it). So a block marked with a record kind there is made a list of the event's own
   before it is checked: "list:<the section's id>" (a second such block: "<id>-<kind>"), its field names said in plain
   words (OWN_KEYS: a session's time and title stay "time" and "title", a speaker's n/r/c become name/role/company),
   and its container named after the section when it has no name.

   sectionKind: the planned section's kind ('custom', 'sessions'…). Idempotent. */
var LIST_ID = /^[a-z0-9][a-z0-9-]{0,39}$/, LIST_KEY = /^[a-z0-9][a-z0-9-]{0,39}$/;
var LIST_MAX = { fields: 8, rows: 200, value: 300, label: 60 };        // functions/lib/api.js LIST_LIMITS
function wordsOfKey(key) { var w = String(key).replace(/-+/g, ' ').trim(); return (w.charAt(0).toUpperCase() + w.slice(1)).slice(0, LIST_MAX.label); }
var OWN_KEYS = { n: 'name', r: 'role', c: 'company', li: 'linkedin', desc: 'details', url: 'link', imageUrl: 'picture', t: 'question', d: 'answer' };
function repeatMarks(html, sectionKind, opts) {
  opts = opts || {};
  html = String(html == null ? '' : html);
  var report = { html: html, lists: [], dropped: [] };
  if (html.indexOf('data-rv-repeat-template') === -1) return report;
  var RR = require('../../templates/_shared/rv-records.js'), tags = require('./site-records');
  var doc;
  try { doc = parseDocument(html, { withStartIndices: true, withEndIndices: true, lowerCaseTags: false, lowerCaseAttributeNames: false }); } catch (e) { return report; }
  var REPEAT = 'data-rv-repeat-template', FIELD = 'data-rv-field';
  function isEl(n) { return !!n && (n.type === 'tag' || n.type === 'script' || n.type === 'style'); }
  function has(el, name) { return Object.prototype.hasOwnProperty.call(el.attribs || {}, name); }
  function walk(nodes, fn) { (nodes || []).forEach(function (n) { if (isEl(n) && fn(n) !== false) walk(n.children, fn); }); }
  function within(el, test) { for (var n = el.parent; n && isEl(n); n = n.parent) if (test(n)) return true; return false; }
  var changed = [];
  function drop(el, name) { if (has(el, name)) { delete el.attribs[name]; if (changed.indexOf(el) === -1) changed.push(el); } }
  function set(el, name) { if (!has(el, name)) { el.attribs[name] = ''; if (changed.indexOf(el) === -1) changed.push(el); } }
  function put(el, name, value) { if (el.attribs[name] !== value) { el.attribs[name] = value; if (changed.indexOf(el) === -1) changed.push(el); } }
  function fieldsOf(item) { var out = has(item, FIELD) ? [item] : []; walk(item.children, function (e) { if (has(e, FIELD)) out.push(e); }); return out; }
  /* what an item says outside its fields: its words, and the pictures and links no field sets */
  function ownWords(item) {
    var out = [];
    (function read(n) {
      if (n.type === 'text') { var t = n.data.replace(/\s+/g, ' ').trim(); if (t) out.push(t); return; }
      if (!isEl(n) || has(n, FIELD)) return;
      if (n.name === 'img' && n.attribs.src) out.push('img ' + n.attribs.src);
      if (n.name === 'a' && n.attribs.href) out.push('a ' + n.attribs.href);
      (n.children || []).forEach(read);
    })(item);
    return out.join('\u0001');
  }
  function unmark(items) {
    items.forEach(function (item) {
      fieldsOf(item).forEach(function (f) { drop(f, FIELD); });
      drop(item, REPEAT); drop(item, RR.KEEP);
    });
  }
  function textOf(n) { var out = ''; (function read(x) { if (x.type === 'text') out += x.data; else (x.children || []).forEach(read); })(n); return out.replace(/\s+/g, ' ').trim(); }
  function typeOf(el) { return el.name === 'img' ? 'image' : el.name === 'a' ? 'link' : 'text'; }
  function valueOf(el) { var t = typeOf(el); return t === 'image' ? String(el.attribs.src || '').trim() : t === 'link' ? String(el.attribs.href || '').trim() : textOf(el); }
  var firstOf = {};
  /* a list of the event's own: -> { why } or { list } */
  function ownList(kind, parent, items) {
    var id = RR.listId(kind), known = opts.lists && Object.prototype.hasOwnProperty.call(opts.lists, id) ? opts.lists[id] : (firstOf[id] || null);
    if (!LIST_ID.test(id)) return { why: 'not a name a list can have' };
    if (items.length > LIST_MAX.rows) return { why: 'more items than a list holds' };
    items.forEach(function (item) {
      fieldsOf(item).forEach(function (f) { if (!LIST_KEY.test(f.attribs[FIELD]) || f.attribs[FIELD] === 'id') drop(f, FIELD); });
    });
    var fields = [], typeAt = {}, rows = [], why = '';
    fieldsOf(items[0]).forEach(function (f) {
      var key = f.attribs[FIELD];
      if (typeAt[key]) { if (typeAt[key] !== typeOf(f)) why = 'a field shown in two ways'; return; }
      typeAt[key] = typeOf(f);
      fields.push({ key: key, label: wordsOfKey(key), type: typeAt[key] });
    });
    if (!fields.length) return { why: 'an item with no field' };
    if (fields.length > LIST_MAX.fields) return { why: 'more fields than a list has columns' };
    if (known) {
      var kept = {};
      (known.fields || []).forEach(function (f) { kept[f.key] = f.type; });
      if (fields.some(function (f) { return kept[f.key] !== f.type; })) return { why: 'a field its list does not have' };
    }
    items.forEach(function (item, i) {
      var row = { id: 'r' + (i + 1) }, seen = {};
      fieldsOf(item).forEach(function (f) {
        var key = f.attribs[FIELD], value = valueOf(f);
        if (typeAt[key] !== typeOf(f)) { why = why || 'items that are not alike'; return; }
        if (seen[key]) { if (row[key] !== value) why = why || 'a field written twice in one item'; return; }
        seen[key] = 1;
        if (typeAt[key] === 'link' && /^#/.test(value)) value = '';
        if (opts.final && typeAt[key] === 'text' && value.length > LIST_MAX.value) why = why || 'a value longer than a list keeps';
        if (opts.final && typeAt[key] !== 'text' && value && !/^https?:\/\/[^\s"'<>\\]+$/i.test(value)) why = why || 'a picture or link that is not a web address';
        row[key] = value;
      });
      if (Object.keys(seen).length !== fields.length) why = why || 'items that are not alike';
      rows.push(row);
    });
    if (why) return { why: why };
    /* a second block of the same list in this section must fit the first */
    if (!firstOf[id]) firstOf[id] = { fields: fields };
    var name = String((isEl(parent) && parent.attribs['data-rv-list-name']) || '').replace(/\s+/g, ' ').trim().slice(0, LIST_MAX.label) || wordsOfKey(id);
    return { list: { id: id, name: name, fields: fields, rows: rows } };
  }

  var lists = [];
  walk(doc.children, function (el) {
    if (el.name === 'template') return false;
    if (!has(el, REPEAT)) return;
    var list = lists.filter(function (l) { return l.parent === el.parent && l.kind === el.attribs[REPEAT]; })[0];
    if (list) list.items.push(el); else lists.push({ parent: el.parent, kind: el.attribs[REPEAT], items: [el] });
  });
  /* a section of the event's own facts: a block marked as a kind of record is the event's own list */
  var ownId = opts.own && sectionKind === 'custom' ? String(opts.own.id || '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+/, '').slice(0, 28).replace(/-+$/, '') : '';
  if (ownId) {
    var taken = {};
    lists.forEach(function (l) { if (RR.isList(l.kind)) taken[RR.listId(l.kind)] = 1; });
    lists.forEach(function (l) {
      if (RR.KINDS.indexOf(l.kind) === -1) return;
      var id = taken[ownId] ? ownId + '-' + l.kind : ownId;
      /* blocks of the same kind in two containers are the same list, as they were the same records */
      var again = lists.filter(function (x) { return x.was === l.kind; })[0];
      if (again) id = RR.listId(again.kind); else if (taken[id]) return;
      taken[id] = 1;
      l.was = l.kind; l.kind = 'list:' + id;
      l.items.forEach(function (item) {
        put(item, REPEAT, l.kind);
        fieldsOf(item).forEach(function (f) { var k = f.attribs[FIELD]; if (Object.prototype.hasOwnProperty.call(OWN_KEYS, k)) put(f, FIELD, OWN_KEYS[k]); });
      });
      var name = String(opts.own.name || '').replace(/\s+/g, ' ').trim().slice(0, LIST_MAX.label);
      if (name && !again && id === ownId && isEl(l.parent) && !String(l.parent.attribs['data-rv-list-name'] || '').trim()) put(l.parent, 'data-rv-list-name', name);
    });
  }
  /* an item inside another is settled first: what it leaves behind are the outer item's own words */
  function depth(n) { var d = 0; for (n = n.parent; n; n = n.parent) d++; return d; }
  lists.sort(function (a, b) { return depth(b.items[0]) - depth(a.items[0]); });
  lists.forEach(function (list) {
    var kind = list.kind, items = list.items, why = '';
    if (kind === sectionKind && RR.KINDS.indexOf(kind) !== -1) { items.forEach(function (item) { drop(item, RR.KEEP); }); return; }
    var own = RR.isList(kind);
    if (RR.KINDS.indexOf(kind) === -1 && !own) why = 'not a kind of record';
    else if (!isEl(list.parent)) why = 'the item is the section itself';
    else if (items.some(function (item) { return within(item, function (n) { return has(n, REPEAT); }); })) why = 'inside another item';
    var found = null;
    if (!why && own) {
      found = ownList(kind, list.parent, items);
      why = found.why || '';
    } else if (!why) {
      items.forEach(function (item) {
        fieldsOf(item).forEach(function (f) { if (RR.FIELDS[kind].indexOf(f.attribs[FIELD]) === -1) drop(f, FIELD); });
      });
      if (items.some(function (item) { return !fieldsOf(item).length; })) why = 'an item with no field of its kind';
    }
    if (!why && items.some(function (item) { return ownWords(item) !== ownWords(items[0]); })) why = 'an item says something no field carries';
    if (why) { unmark(items); report.dropped.push({ kind: kind, why: why }); return; }
    items.forEach(function (item) { set(item, RR.KEEP); });
    report.lists.push(found ? { kind: kind, items: items.length, list: found.list } : { kind: kind, items: items.length });
  });
  if (!changed.length) return report;
  var out = html;
  changed.sort(function (a, b) { return b.startIndex - a.startIndex; }).forEach(function (el) {
    var end = tags.startTagEnd(out, el.startIndex);
    if (end !== -1) out = out.slice(0, el.startIndex) + tags.startTag(el) + out.slice(end + 1);
  });
  report.html = out;
  return report;
}

/* The lists of the event's own that a written site follows, read out of its sections as they will be stored:
     sections  [{ id, kind, html, … }] — the site, in page order (the top bar, banner and footer are the server's)
     existing  the event's lists as Content keeps them now [{ id, fields }] — a block that follows one of them must fit
               it (a site written again never changes the owner's table), and is not made again
   -> { sections (a block that does not hold is left typed), lists: the new ones [{ id, name, fields, rows }],
        dropped: [{ section, kind, why }] }
   A list two sections follow is defined by the first; the second must fit it. */
function ownLists(sections, existing) {
  var RR = require('../../templates/_shared/rv-records.js');
  var known = {}, made = [], dropped = [];
  (existing || []).forEach(function (l) { if (l && l.id) known[l.id] = { fields: Array.isArray(l.fields) ? l.fields : [], kept: true }; });
  var out = (sections || []).map(function (sec) {
    if (!sec || typeof sec.html !== 'string' || /^(nav|hero|footer)$/.test(sec.id) || sec.html.indexOf('data-rv-repeat-template="list:') === -1) return sec;
    var m = repeatMarks(sec.html, sec.kind, { lists: known, final: true });
    m.dropped.forEach(function (d) { if (RR.isList(d.kind)) dropped.push({ section: sec.id, kind: d.kind, why: d.why }); });
    m.lists.forEach(function (l) {
      if (!l.list || known[l.list.id]) return;
      known[l.list.id] = { fields: l.list.fields };
      made.push(l.list);
    });
    return m.html === sec.html ? sec : Object.assign({}, sec, { html: m.html });
  });
  return { sections: out, lists: made, dropped: dropped };
}

module.exports = { scopeSectionCss, sectionRootInfo, rootIsStyled, mobileSafeCss, repeatMarks, ownLists };
