/* node functions/lib/forms-builder.test.js — the registration forms builder's own rules (forms-builder.js, the
   browser component the console and the site editor share), run without a browser: what it sends the server,
   what it refuses before sending, and the preview it hands the form runtime. Exits 1 on any failure. */
const fs = require('fs'), path = require('path'), vm = require('vm');

var failures = [], checks = 0;
function ok(cond, label, detail) { checks++; if (!cond) failures.push(label + (detail ? '\n      ' + detail : '')); }

var src = fs.readFileSync(path.join(__dirname, '..', '..', 'forms-builder.js'), 'utf8');
var win = {};
vm.runInNewContext(src, { window: win, document: {}, console: console, JSON: JSON, Promise: Promise, setTimeout: setTimeout, clearTimeout: clearTimeout });
var B = win.RevampFormsBuilder;
ok(B && typeof B.mount === 'function', 'forms-builder.js defines RevampFormsBuilder.mount');
var P = B._pure;

/* the source is ES5: no arrow functions, let/const, template strings or classes in the browser code */
var code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
ok(!/=>/.test(code), 'no arrow functions');
ok(!/\b(let|const|class)\s/.test(code), 'no let / const / class');
ok(code.indexOf('`') === -1, 'no template strings');

var vip = {
  id: 'vip-delegates', name: 'VIP delegates', title: 'Request a VIP delegate invitation', intro: 'Places are limited.', purpose: 'vip',
  fields: [
    { id: 'name', type: 'text', label: 'Full name', required: true, placeholder: '', help: '' },
    { id: 'email', type: 'email', label: 'Work email', required: true, placeholder: '', help: '' },
    { id: 'interest', type: 'select', label: 'Interest', required: true, placeholder: '', help: '', options: ['A', 'B'] },
    { id: 'country', type: 'country', label: 'Country', required: false, placeholder: '', help: '' }
  ],
  submitLabel: 'Request an invitation', successMessage: 'Thank you.', countsAsRegistration: true, needsApproval: true,
  open: true, duplicates: 'reject', order: 3, template: 'vip', rev: 4, createdAt: 'x', createdBy: 'y', updatedAt: 'z', updatedBy: 'w'
};

/* formInput: exactly the FormInput keys, never the server's own */
var input = P.formInput(vip);
ok(JSON.stringify(Object.keys(input).sort()) === JSON.stringify(['countsAsRegistration', 'duplicates', 'fields', 'intro', 'name', 'needsApproval', 'open', 'purpose', 'submitLabel', 'successMessage', 'template', 'title']),
  'formInput sends the FormInput keys only', Object.keys(input).join(','));
ok(!('id' in input) && !('rev' in input) && !('order' in input) && !('updatedAt' in input), 'no id, rev, order or timestamps in the input');
ok(input.fields[2].options.join('|') === 'A|B' && !('options' in input.fields[0]) && !('options' in input.fields[3]), 'options only on select / radio / multiselect');
ok(input.fields[0].id === 'name', 'an existing field keeps its id');
var fresh = P.formInput({ name: ' New ', fields: [{ type: 'text', label: ' Label ', required: false }], submitLabel: 'Go', successMessage: 'Done' });
ok(!('id' in fresh.fields[0]) && fresh.fields[0].label === 'Label' && fresh.name === 'New', 'a new field is sent without an id, values trimmed', JSON.stringify(fresh.fields[0]));
ok(fresh.duplicates === 'reject' && fresh.open === true && fresh.template === 'blank' && fresh.purpose === 'custom', 'defaults: reject duplicates, open, blank, custom');

/* drafts and changes */
var d = P.draftOf(vip);
ok(P.sameDraft(d, vip), 'a draft of a form is the same form');
d.fields[0].label = 'Name';
ok(!P.sameDraft(d, vip), 'a relabelled field is a change');
d = P.draftOf(vip); d.fields[2].options.push('C');
ok(!P.sameDraft(d, vip) && vip.fields[2].options.length === 2, 'adding an option is a change, and does not touch the stored form');

/* validateDraft: what the server would refuse is found first */
function keys(errs) { return errs.map(function (e) { return e.key + (e.field != null ? '@' + e.field : '') + (e.option != null ? '.' + e.option : ''); }).join(','); }
ok(P.validateDraft(P.draftOf(vip)).length === 0, 'a valid form has no problems');
d = P.draftOf(vip); d.name = '  ';
ok(keys(P.validateDraft(d)) === 'name', 'an empty name is refused', keys(P.validateDraft(d)));
d = P.draftOf(vip); d.fields[1].label = '';
ok(keys(P.validateDraft(d)) === 'label@1', 'an empty label is refused');
d = P.draftOf(vip); d.fields[2].options = [];
ok(keys(P.validateDraft(d)) === 'options@2', 'a dropdown with no options is refused');
d = P.draftOf(vip); d.fields[2].options = ['A', ' ', 'a'];
ok(keys(P.validateDraft(d)) === 'option@2.1,option@2.2', 'an empty option and a repeated one are refused', keys(P.validateDraft(d)));
ok(/Each option must be different/.test(P.validateDraft(d)[1].msg), 'the repeat is named');
d = P.draftOf(vip); d.submitLabel = ''; d.successMessage = '';
ok(keys(P.validateDraft(d)) === 'submitLabel,successMessage', 'submit label and success message are needed');
d = P.draftOf(vip); while (d.fields.length < 41) d.fields.push({ type: 'text', label: 'F' + d.fields.length, required: false });
ok(/fields/.test(keys(P.validateDraft(d, { maxFields: 40, maxOptions: 100 }))), 'more than 40 fields is refused');
d = P.draftOf(vip); d.fields[2].options = []; for (var i = 0; i < 101; i++) d.fields[2].options.push('o' + i);
ok(/options@2/.test(keys(P.validateDraft(d, { maxFields: 40, maxOptions: 100 }))), 'more than 100 options is refused');

d = P.draftOf(vip); d.name = '  vip   DELEGATES ';
ok(keys(P.validateDraft(d, null, ['Register now', 'VIP delegates'])) === 'name', 'a name another form has is refused (case and spaces aside)');
ok(/already called/.test(P.validateDraft(d, null, ['VIP delegates'])[0].msg), 'the clash is explained');
ok(P.validateDraft(d, null, ['Register now']).length === 0, 'a name no other form has is fine');

/* pasted options */
ok(P.parseOptionList('One\n two \n\nONE\nThree', ['three']).join('|') === 'One|two', 'a pasted list: trimmed, empty lines and repeats (any case) dropped', P.parseOptionList('One\n two \n\nONE\nThree', ['three']).join('|'));
ok(P.parseOptionList(new Array(200).join('x')).join('').length === 120, 'a pasted option is cut to 120 characters');

/* moving */
var list = ['a', 'b', 'c'];
ok(P.moveItem(list, 0, 2) && list.join('') === 'bca', 'moveItem moves down');
ok(!P.moveItem(list, 0, 5) && list.join('') === 'bca', 'moveItem refuses out of range');

/* the server's field names */
ok(JSON.stringify(P.serverFieldOf('fields.3.label')) === '{"field":3,"key":"label"}', 'fields.3.label');
ok(JSON.stringify(P.serverFieldOf('fields[2].options')) === '{"field":2,"key":"options"}', 'fields[2].options');
ok(JSON.stringify(P.serverFieldOf('form.submitLabel')) === '{"key":"submitLabel"}', 'form.submitLabel');

/* templates of either shape */
var t1 = P.templateForm({ id: 'vip', name: 'VIP delegates', purpose: 'vip', fields: vip.fields, needsApproval: true, countsAsRegistration: true, submitLabel: 'x', successMessage: 'y' });
var t2 = P.templateForm({ id: 'vip', form: { name: 'VIP delegates', purpose: 'vip', fields: vip.fields, needsApproval: true, countsAsRegistration: true } });
ok(t1.name === 'VIP delegates' && t1.template === 'vip' && t1.needsApproval && t2.name === 'VIP delegates' && t2.template === 'vip' && t2.countsAsRegistration, 'a template, flat or wrapped');
ok(/needs approval, counts as a registration/.test(P.describeTemplate({ id: 'vip', name: 'VIP delegates', fields: [], needsApproval: true, countsAsRegistration: true })), 'a template described by its switches');

/* the preview the runtime draws */
var pf = P.previewForm({ name: 'X', title: '', fields: [{ type: 'text', label: 'A' }, { type: 'text', label: 'B' }, { id: 'c', type: 'country', label: 'Country' }, { type: 'select', label: 'S', options: ['a', '', 'b'] }], submitLabel: '', countsAsRegistration: true }, null, ['India', 'Nepal']);
var ids = pf.fields.map(function (f) { return f.id; });
ok(ids.length === 5 && ids.every(Boolean) && new Set(ids).size === 5, 'every preview field has an id of its own', ids.join(','));
ok(ids[4] === 'consent' && pf.fields[4].type === 'consent' && pf.fields[4].required === true, 'the preview ends with the locked consent box', JSON.stringify(pf.fields[4]));
ok(pf.fields[2].options.join('|') === 'India|Nepal', 'a country field gets the country list');
ok(pf.fields[3].options.join('|') === 'a|b', 'empty options are not drawn');
ok(pf.submitLabel === 'Submit' && pf.counts === true && pf.open === true, 'preview defaults');

/* the standard questions: the builder's columns match the server's, and only the email is locked */
var SERVER = require('./forms.js');
ok(JSON.stringify(P.MAPPED_TYPES) === JSON.stringify(SERVER.MAPPED_TYPES), 'the builder knows the server\'s columns and their types', JSON.stringify(P.MAPPED_TYPES));
ok(JSON.stringify(Object.keys(P.LOCKED)) === JSON.stringify(SERVER.LOCKED_FIELDS), 'only the email is locked, as on the server');
ok(/Always required/.test(src), 'the email field carries an "Always required" badge');
var std = P.previewForm(SERVER.TEMPLATE_BY_ID.blank.form, null, []);
ok(std.fields.map(function (f) { return f.id + ':' + f.type + ':' + f.required; }).join() === 'email:email:true,first_name:text:true,last_name:text:true,phone:phone:true,company:text:true,designation:text:true,location:location:true,consent:consent:true', 'a new custom form previews the seven standard questions, all required, the email first, then the consent box', std.fields.map(function (f) { return f.id; }).join());
ok(!('options' in std.fields[6]) && !('options' in std.fields[3]), 'Mobile and Location fields carry no options');

/* the consent box: never one of the draft's fields, so nothing in the builder can change it */
var CONSENT = SERVER.consentFor('hr');
var stored = { id: 'register', name: 'Register now', fields: SERVER.TEMPLATE_BY_ID.register.form.fields, submitLabel: 'Register', successMessage: 'Done' };
var dr = P.draftOf(stored);
ok(dr.fields.length === 7 && dr.fields.every(function (f) { return f.type !== 'consent'; }), 'a stored form\'s draft holds its own fields only', dr.fields.map(function (f) { return f.id; }).join());
ok(P.formInput(stored).fields.every(function (f) { return f.id !== 'consent'; }), 'what is sent never carries it (the server puts it back last)');
ok(P.templateForm(SERVER.FORM_TEMPLATES[0]).fields.every(function (f) { return f.type !== 'consent'; }), 'a template\'s draft holds its own fields only');
ok(P.sameDraft(stored, Object.assign({}, stored, { fields: P.ownFields(stored.fields) })), 'a form read with the box and one without are the same draft');
var sentBack = SERVER.cleanFormInput(Object.assign(P.formInput(stored), { template: 'register' }), { creating: false, formId: 'register' });
ok(!sentBack.error && sentBack.value.fields[sentBack.value.fields.length - 1].type === 'consent', 'the server stores what the builder sends with the box last', JSON.stringify(sentBack.error || ''));
var pc = P.previewForm(dr, 'register', [], CONSENT);
ok(JSON.stringify(pc.consent) === JSON.stringify(CONSENT) && pc.fields[pc.fields.length - 1].id === 'consent', 'the preview carries the event\'s wording and links');
var row = P.consentHtml(CONSENT, 'x');
ok(/Consent \(always required\)/.test(row) && /Locked/.test(row) && row.indexOf('href="https://hr.economictimes.indiatimes.com/privacy_policy.php"') !== -1 &&
  row.indexOf('>T&amp;C</a>') !== -1 && row.indexOf('>Cookie Policy</a>') !== -1, 'the locked row: its title, the sentence with the portal\'s three links', row);
ok(!/data-fb-act|<input|<button/.test(row), 'the locked row has no control to change it');
ok(P.consentHtml({ text: 'a <b>', links: [{ label: 'a', href: 'javascript:alert(1)' }] }, 'y').indexOf('javascript:') === -1 && P.consentHtml({ text: '<b>x</b>' }, 'y').indexOf('<b>x') === -1, 'the row escapes its text and takes only https links');
ok(/Consent \(always required\)/.test(P.consentHtml(null, 'z')), 'no wording from an older server: the title and the note still show');
var loc = P.formInput({ name: 'L', fields: [{ id: 'location', type: 'location', label: 'Location', required: true, placeholder: 'Start typing your city' }], submitLabel: 'Go', successMessage: 'Done' });
ok(loc.fields[0].placeholder === 'Start typing your city', 'a Location field keeps its placeholder');

/* every piece of form data reaches the page escaped (no raw data in innerHTML) */
ok(/function esc\(/.test(src) && !/innerHTML\s*=\s*[^;]*\b(f|form|field|d)\.(name|label|title|intro)\b(?![^;]*esc\()/.test(src), 'labels and names go through esc()');

/* a Long text field's word limit and a field required only sometimes (an award's nomination form) survive a
   round trip through the builder; a condition that no longer holds is dropped, never sent broken */
var nomination = {
  id: 'nomination', name: 'Nomination', title: 'Submit a nomination', intro: '', purpose: 'nomination',
  fields: [
    { id: 'category', type: 'select', label: 'Category', required: true, placeholder: '', help: '', options: ['Tech › AI', 'People › CHRO'] },
    { id: 'nominee_type', type: 'radio', label: 'Nominee type', required: true, placeholder: '', help: '', options: ['Individual', 'Organisation'] },
    { id: 'designation', type: 'text', label: 'Nominee designation', required: false, placeholder: '', help: '', requiredWhen: { field: 'nominee_type', equals: 'Individual' } },
    { id: 'email', type: 'email', label: 'Official email', required: true, placeholder: '', help: '' },
    { id: 'entry_summary', type: 'textarea', label: 'Entry summary', required: true, placeholder: '', help: '', maxWords: 300 },
    { id: 'consent', type: 'consent', label: 'Consent', required: true, placeholder: '', help: '' }
  ],
  submitLabel: 'Submit nomination', successMessage: 'Thanks.', countsAsRegistration: false, needsApproval: false, open: true, duplicates: 'allow', template: 'nomination', rev: 1
};
var ni = P.formInput(nomination);
ok(ni.fields[4].maxWords === 300 && JSON.stringify(ni.fields[2].requiredWhen) === '{"field":"nominee_type","equals":"Individual"}', 'the word limit and the condition are sent back as they were', JSON.stringify(ni.fields));
ok(ni.template === 'nomination' && ni.purpose === 'nomination', 'a nomination form stays one');
ok(P.sameDraft(P.draftOf(nomination), nomination), 'a draft of it is the same form');
ok(P.validateDraft(P.draftOf(nomination)).length === 0, 'it has no problems', JSON.stringify(P.validateDraft(P.draftOf(nomination))));
var dn = P.draftOf(nomination); dn.fields.splice(1, 1);
ok(!('requiredWhen' in P.formInput(dn).fields[1]), 'the question it depends on deleted: the condition is dropped');
dn = P.draftOf(nomination); dn.fields[1].options = ['Person', 'Organisation'];
ok(!('requiredWhen' in P.formInput(dn).fields[2]), 'its option renamed: the condition is dropped');
dn = P.draftOf(nomination); P.moveItem(dn.fields, 2, 0);
ok(!('requiredWhen' in P.formInput(dn).fields[0]), 'moved above the question it depends on: the condition is dropped');
dn = P.draftOf(nomination); dn.fields[2].required = true;
ok(!('requiredWhen' in P.formInput(dn).fields[2]), 'made required for everyone: no condition');
dn = P.draftOf(nomination); dn.fields[4].maxWords = 5;
ok(JSON.stringify(P.validateDraft(dn).map(function (e) { return e.key + '@' + e.field; })) === '["maxWords@4"]', 'a word limit under 10 is caught before sending');
dn = P.draftOf(nomination); dn.fields[4].maxWords = null;
ok(!('maxWords' in P.formInput(dn).fields[4]) && P.validateDraft(dn).length === 0, 'an empty word limit is no limit');
dn = P.draftOf(nomination); dn.fields[4].type = 'text';
ok(!('maxWords' in P.formInput(dn).fields[4]), 'a field that is no longer Long text sends no word limit');
var pv = P.previewForm(P.draftOf(nomination), 'nomination', [], null);
ok(pv.fields[4].maxWords === 300 && pv.fields[2].requiredWhen && pv.fields[2].requiredWhen.equals === 'Individual', 'the preview draws the word count and the condition');
ok(/nomination: 'Award nomination'/.test(src), 'a nomination form\'s purpose has words in the builder');
ok(/data-fb-k="maxWords"/.test(src) && /data-fb-k="requiredWhen"/.test(src), 'the field editor has a Word limit and the condition');

/* ---------- a File upload field: one choice (what visitors can attach), documents by default ---------- */
var SF = require('./forms');
var withFile = { name: 'Nomination', fields: [{ id: 'email', type: 'email', label: 'Email', required: true }, { type: 'file', label: 'Supporting document', required: true }], submitLabel: 'Send', successMessage: 'Thanks.' };
var fin = P.formInput(withFile);
ok(fin.fields[1].type === 'file' && fin.fields[1].accept === 'documents' && !('accept' in fin.fields[0]), 'a File upload field is sent with what it accepts, documents unless chosen; no other type sends one', JSON.stringify(fin.fields));
ok(!SF.cleanFormInput(fin, { creating: true }).error, 'the server stores what the builder sends for it', JSON.stringify(SF.cleanFormInput(fin, { creating: true })));
var dfile = P.draftOf(Object.assign({}, withFile, { fields: [withFile.fields[0], { id: 'doc', type: 'file', label: 'Doc', required: false, accept: 'pictures' }] }));
ok(dfile.fields[1].accept === 'pictures' && P.formInput(dfile).fields[1].accept === 'pictures', 'a stored choice is kept while the form is edited');
dfile.fields[1].accept = 'both';
ok(!P.sameDraft(dfile, { name: 'Nomination', fields: [withFile.fields[0], { id: 'doc', type: 'file', label: 'Doc', required: false, accept: 'pictures' }], submitLabel: 'Send', successMessage: 'Thanks.' }), 'changing the choice is a change to save');
dfile.fields[1].accept = 'zip files';
ok(P.formInput(dfile).fields[1].accept === 'documents', 'anything else is documents');
dfile.fields[1].type = 'text';
ok(!('accept' in P.formInput(dfile).fields[1]), 'a field that is no longer a File upload sends no choice');
var pvFile = P.previewForm(P.draftOf(Object.assign({}, withFile, { fields: [withFile.fields[0], { id: 'doc', type: 'file', label: 'Doc', accept: 'both' }] })), 'nominate', [], null);
ok(pvFile.fields[1].type === 'file' && pvFile.fields[1].accept === 'both', 'the preview draws it with its choice');
var bAccepts = /var FILE_ACCEPTS = (\[\[[\s\S]*?\]\]);/.exec(src), bHints = /var FILE_HINTS = (\{[^}]*\});/.exec(src);
var bA = bAccepts ? (new Function('return ' + bAccepts[1]))() : [], bH = bHints ? (new Function('return ' + bHints[1]))() : {};
ok(JSON.stringify(bA.map(function (a) { return a[0]; })) === JSON.stringify(SF.FILE_ACCEPTS) && bA.every(function (a) { return a[1] === SF.FILE_ACCEPT_LABELS[a[0]]; }), 'the builder offers the server\'s three choices, in its words, documents first', JSON.stringify(bA));
ok(JSON.stringify(bH) === JSON.stringify(SF.FILE_HINTS), 'and says what visitors will read under the field, as the server has it', JSON.stringify(bH));
ok(/data-fb-k="accept"/.test(src) && /Visitors can attach/.test(src) && /One file, up to 10 MB\./.test(src), 'the field editor has the one choice, and says the fixed limits');
ok((src.match(/data-fb-k="accept"/g) || []).length === 1 && !/data-fb-k="(maxSize|maxFiles|multiple)"/.test(src), 'and no other setting for it');
ok(/k === 'accept'\) \{ f\.accept = acceptOf\(\{ accept: t\.value \}\); return afterEdit\(true\); \}/.test(src) && /if \(f\.type === 'file'\) f\.accept = acceptOf\(f\); else delete f\.accept;/.test(src) && /if \(f\.type === 'file'\) f\.accept = acceptOf\(field\);/.test(src),
  'choosing it, changing a field to or from File upload, and adding one all keep the draft right');
ok(SF.FIELD_TYPES.indexOf('file') !== -1 && SF.FIELD_TYPE_LABELS.file === 'File upload' && SF.FIELD_PRESETS.some(function (p) { return p.presetId === 'blank-file' && p.label === 'File upload'; }),
  'the server offers "File upload" in the builder\'s "Add field" and Type lists (GET /api/event/forms fieldTypes, presets)');
ok(!/placeholder/.test(String(Object.keys({ text: 1 }))) && !/file: 1/.test((/var TEXT_LIKE = \{[^}]*\}/.exec(src) || [''])[0]), 'a File upload has no placeholder box');
var edSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'editor-forms.js'), 'utf8');
ok(/if \(x\.type === 'file'\) o\.accept = x\.accept \|\| 'documents';/.test(edSrc), 'the site editor\'s previews draw it with its choice too');

if (failures.length) {
  console.error('forms-builder.test.js: ' + failures.length + ' of ' + checks + ' checks failed:\n  - ' + failures.join('\n  - '));
  process.exit(1);
}
console.log('forms-builder.test.js: all ' + checks + ' checks passed');
