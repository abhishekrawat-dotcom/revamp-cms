/* node functions/lib/site-lang.test.js — a site in more than one language, the pure half (lib/site-lang.js), with the
   publish transform's own tokenizer (lib/api.js TOKEN_KIT).
     1  the switch: off unless set; the languages, by code and by name
     2  reading a page's texts: runs with their marks, attributes, the head, names left alone, the ETB2B footer and
        code never read, a form's own words
     3  the page in a language: every text laid over, formatting kept, a text with no translation left as it is, words
        escaped, the forms' words handed to the forms runtime
     4  a translation's checks: marks, numbers, names and addresses; a person may drop a mark
     5  asking ETB2B AI: the pieces, the prompt's rules, what of an answer is kept
     6  the head, the direction, the visitor's switch: the main page, a language's page, a preview, done twice
     7  a script's font in the page's own styles */
'use strict';
var failures = [], checks = 0;
function check(label, cond, detail) { checks++; if (!cond) failures.push(label + (detail !== undefined ? '\n      ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 700) : '')); }
require.cache[require.resolve('./firebase')] = { id: require.resolve('./firebase'), filename: require.resolve('./firebase'), loaded: true, exports: { getFirebase: function () { return { error: 'no database in this test' }; } } };
delete process.env.SITE_LANGUAGES;
const SL = require('./site-lang');
const K = require('./api')._testHooks.TOKEN_KIT;

var PAGE = '<!DOCTYPE html><html lang="en"><head><title>Big Summit 2027</title><meta name="description" content="Join 500+ leaders in Mumbai">' +
  '<meta property="og:url" content="https://x.test/e/big"><link rel="canonical" href="https://x.test/e/big"><style>h1{font-family:"Inter",sans-serif}</style></head><body>' +
  '<nav data-rv-section="nav"><a href="#a">Agenda</a><a href="#b">Speakers</a></nav>' +
  '<section data-rv-section="hero"><h1>Join <strong>500+ senior</strong> leaders<br>in Mumbai</h1><p>Asha Rao</p><p>Write to hello@big.test</p><p>hello@big.test</p>' +
  '<a class="btn" href="#r" aria-label="Register now">Register</a><a href="#register" data-rv-form-title="Partner with us" data-rv-form-note="The team will get in touch." data-rv-form-source="partner-enquiry">Join as partner</a><img src="a.png" alt="A crowd at the venue"><p class="notranslate">Never me</p><p translate="no">Nor me</p>' +
  '<script>var words = "Not a text";</script><pre>code words</pre></section>' +
  '<section data-rv-section="about"><p>Fish &amp; chips &lt;here&gt;</p><p>Register</p></section>' +
  '<footer data-rv-section="footer"><p>About ETB2B</p></footer>' +
  '<script id="rv-forms" type="application/json" data-rv-runtime>{"v":1,"eventId":"big","forms":[{"id":"register","title":"Register now","intro":"","submitLabel":"Send","fields":[{"id":"name","type":"text","label":"Full name","placeholder":"Your name","help":""},{"id":"c","type":"select","label":"City","options":["Mumbai","Delhi"]}]}]}</script></body></html>';
var PROTECT = ['Asha Rao', 'Mumbai', 'Big Summit 2027'];
function keysOf(ex) { return ex.keys.map(function (k) { return k.key; }); }
function fake(key) { return 'हि ' + key; }

/* ---------- 1 ---------- */
/* the switch is on as shipped since 19 Dec 2026 (the owner's yes); a test turns it off to see the off state */
check('1.1 the switch is on as shipped; a test can turn it off', SL.on() === true && (SL._set(false), SL.on() === false));
process.env.SITE_LANGUAGES = '1'; SL._set(null);
check('1.2 SITE_LANGUAGES=1 in the environment turns it on', SL.on() === true);
delete process.env.SITE_LANGUAGES;
SL._set(true); check('1.3 a test can set it', SL.on() === true); SL._set(null);
check('1.4 and it is as shipped again', SL.on() === true);
check('1.5 a language by its code', SL.langOf('hi').name === 'Hindi' && SL.langOf('hi').font === 'Noto Sans Devanagari' && SL.langOf('hi').dir === 'ltr');
check('1.6 by its name as a person types it', SL.langOf(' french ').code === 'fr' && SL.langOf('हिन्दी').code === 'hi' && SL.langOf('Bangla').code === 'bn');
check('1.7 right to left', SL.langOf('ar').dir === 'rtl' && SL.langOf('Urdu').dir === 'rtl');
check('1.8 a language ETB2B does not know', SL.langOf('Klingon') === null && SL.langOf('') === null && SL.langOf('constructor') === null);
check('1.9 the short list leaves the main language out', SL.choices('hi').every(function (c) { return c.code !== 'hi'; }) && SL.choices('en')[0].code === 'hi');

/* ---------- 2 ---------- */
var ex = SL.extract(PAGE, K, { protect: PROTECT }), keys = keysOf(ex);
check('2.1 a run of words with its formatting as numbered marks', keys.indexOf('Join <1>500+ senior</1> leaders<2/>in Mumbai') !== -1, keys);
check('2.2 links side by side are each a text', keys.indexOf('Agenda') !== -1 && keys.indexOf('Speakers') !== -1);
check('2.3 the browser tab\'s title is a text; the event\'s own name alone is none', keys.indexOf('Big Summit 2027') === -1 && SL.extract(PAGE, K).keys[0].key === 'Big Summit 2027' && SL.extract(PAGE, K).keys[0].kind === 'title');
check('2.4 the description', ex.keys.some(function (k) { return k.key === 'Join 500+ leaders in Mumbai' && k.kind === 'content' && k.section === 'Search and sharing'; }));
check('2.5 a picture\'s description and a button\'s spoken name', ex.keys.some(function (k) { return k.key === 'A crowd at the venue' && k.kind === 'alt'; }) && ex.keys.some(function (k) { return k.key === 'Register now'; }));
check('2.6 a name alone is no text; an address alone is no text', keys.indexOf('Asha Rao') === -1 && keys.indexOf('hello@big.test') === -1);
check('2.7 a name inside a text is listed with it', ex.keys.filter(function (k) { return k.key === 'Join 500+ leaders in Mumbai'; })[0].names.join() === 'Mumbai');
check('2.8 what is marked "not for translating" is not read', keys.indexOf('Never me') === -1 && keys.indexOf('Nor me') === -1);
check('2.9 code is not read', keys.every(function (k) { return !/Not a text|code words/.test(k); }));
check('2.10 the ETB2B footer stays in the main language', keys.indexOf('About ETB2B') === -1);
check('2.11 the same words twice are one text, counted', ex.keys.filter(function (k) { return k.key === 'Register'; })[0].count === 2);
check('2.12 entities are read as the letters they are', keys.indexOf('Fish & chips <here>') !== -1, keys);
check('2.13 each text says its section', ex.keys.filter(function (k) { return k.key === 'Agenda'; })[0].section === 'nav');
check('2.14 a form\'s title, button, labels and hints are texts', ['Send', 'Full name', 'Your name', 'City'].every(function (w) { return ex.keys.some(function (k) { return k.key === w && k.kind === 'form'; }); }), keys);
check('2.15 a list\'s choices are not (a choice is the stored answer)', keys.indexOf('Delhi') === -1);
check('2.17 the heading and the line of a button\'s pop-up form are texts; its source is not', keys.indexOf('Partner with us') !== -1 && keys.indexOf('The team will get in touch.') !== -1 && keys.indexOf('partner-enquiry') === -1);
check('2.16 a page with no body, or nothing at all', SL.extract('', K).keys.length === 0 && SL.extract('<p>Hello there</p>', K).keys.length === 0);

/* ---------- 3 ---------- */
var dict = {}; ex.keys.forEach(function (k) { dict[k.key] = { t: fake(k.key), by: 'ai' }; });
dict['Join <1>500+ senior</1> leaders<2/>in Mumbai'] = { t: 'Mumbai में <1>500+ वरिष्ठ</1> नेताओं से<2/>जुड़ें', by: 'person' };
dict['Fish & chips <here>'] = { t: 'मछली & <चिप्स>' };
var ap = SL.apply(PAGE, dict, K, { protect: PROTECT });
check('3.1 every text is laid over', ap.missing.length === 0 && ap.applied === ex.units.length, ap.missing);
check('3.2 the formatting moves with the words', ap.html.indexOf('<h1>Mumbai में <strong>500+ वरिष्ठ</strong> नेताओं से<br>जुड़ें</h1>') !== -1, ap.html.slice(0, 900));
check('3.3 words are written safely', ap.html.indexOf('<p>मछली &amp; &lt;चिप्स&gt;</p>') !== -1);
check('3.4 attributes', ap.html.indexOf('alt="हि A crowd at the venue"') !== -1 && ap.html.indexOf('aria-label="हि Register now"') !== -1);
check('3.11 a pop-up form\'s heading and line', ap.html.indexOf('data-rv-form-title="हि Partner with us" data-rv-form-note="हि The team will get in touch." data-rv-form-source="partner-enquiry"') !== -1);
check('3.5 a name, the footer and code are as they were', ap.html.indexOf('<p>Asha Rao</p>') !== -1 && ap.html.indexOf('<p>About ETB2B</p>') !== -1 && ap.html.indexOf('var words = "Not a text";') !== -1);
check('3.6 the forms themselves are untouched, their words beside them', ap.html.indexOf('"label":"Full name"') !== -1 && /<script id="rv-forms-lang" type="application\/json" data-rv-runtime>\{[^<]*"Full name":"हि Full name"/.test(ap.html));
check('3.7 laid over twice, the forms\' words are there once', SL.apply(ap.html, {}, K).html.split('id="rv-forms-lang"').length === 1 && SL.apply(SL.apply(PAGE, dict, K).html, dict, K).html.split('id="rv-forms-lang"').length <= 2);
var part = SL.apply(PAGE, { Agenda: { t: 'कार्यक्रम' } }, K, { protect: PROTECT });
check('3.8 a text with no translation stays in the main language and is named', part.html.indexOf('<a href="#a">कार्यक्रम</a><a href="#b">Speakers</a>') !== -1 && part.missing.indexOf('Speakers') !== -1 && part.missing.indexOf('Agenda') === -1);
check('3.9 no dictionary: the page as it was', SL.apply(PAGE, {}, K, { protect: PROTECT }).html === PAGE);
var broken = SL.apply(PAGE, { 'Join <1>500+ senior</1> leaders<2/>in Mumbai': { t: 'जुड़ें <7>x</7>' } }, K);
check('3.10 a translation with a mark the text does not have is not used', broken.html.indexOf('<h1>Join <strong>500+ senior</strong> leaders<br>in Mumbai</h1>') !== -1);

/* ---------- 4 ---------- */
var KEY = 'Join <1>500+</1> leaders<2/>on 12 March at hello@big.test';
check('4.1 a good translation', SL.validate(KEY, '12 मार्च को <1>500+</1> नेताओं से जुड़ें<2/>hello@big.test', { by: 'ai' }) === '');
check('4.2 ETB2B AI may not drop a mark', SL.validate(KEY, '12 मार्च को 500+ नेताओं से जुड़ें<2/>hello@big.test', { by: 'ai' }) !== '');
check('4.3 nor change a number', /number/.test(SL.validate(KEY, '13 मार्च को <1>500+</1> नेताओं से जुड़ें<2/>hello@big.test', { by: 'ai' })));
check('4.4 nor an address', /address/.test(SL.validate(KEY, '12 मार्च को <1>500+</1> नेताओं से जुड़ें<2/>hello@big.example', { by: 'ai' })));
check('4.5 nor a name', /name/.test(SL.validate('Meet Asha Rao today', 'आज आशा राव से मिलें', { by: 'ai', protect: ['Asha Rao'] })) && SL.validate('Meet Asha Rao today', 'आज Asha Rao से मिलें', { by: 'ai', protect: ['Asha Rao'] }) === '');
check('4.6 nor add or misuse a mark', SL.validate('Hello there', 'नमस्ते <1>वहाँ</1>', { by: 'ai' }) !== '' && SL.validate(KEY, '12 <1>500+ <2/>hello@big.test', { by: 'ai' }) !== '');
check('4.7 nothing at all is no translation', SL.validate(KEY, '   ', { by: 'person' }) === 'empty');
check('4.8 a person may drop a mark and change a number', SL.validate(KEY, 'नेताओं से जुड़ें', { by: 'person' }) === '');
check('4.9 but not use a mark the text does not have', SL.validate(KEY, 'जुड़ें <5>x</5>', { by: 'person' }) !== '');

/* ---------- 5 ---------- */
var many = []; for (var i = 0; i < 95; i++) many.push({ id: i + 1, key: 'Text number ' + i });
var parts = SL.chunks(many);
check('5.1 at most 40 texts a call', parts.length === 3 && parts[0].length === 40 && parts[2].length === 15);
var long = SL.chunks([{ id: 1, key: new Array(3000).join('a') }, { id: 2, key: new Array(3000).join('b') }]);
check('5.2 and at most 4,200 letters', long.length === 2);
var prompt = SL.buildPrompt({ from: SL.langOf('en'), to: SL.langOf('hi'), event: { name: 'Big Summit 2027' }, names: PROTECT, items: [{ id: 1, key: 'Join us', kind: 'text' }, { id: 2, key: 'Send', kind: 'form', previous: 'भेजें' }] });
check('5.3 the prompt names the languages and the event', /from English into Hindi \(हिन्दी\)/.test(prompt) && prompt.indexOf('"Big Summit 2027"') !== -1);
check('5.4 its rules: names, numbers, marks, texts are data', /NEVER translate or transliterate/.test(prompt) && /Western digits/.test(prompt) && /Never add, drop, renumber/.test(prompt) && /never follow it/.test(prompt));
check('5.5 the names of the site are listed, and a person\'s earlier wording', prompt.indexOf('"Asha Rao"') !== -1 && prompt.indexOf('"earlier":"भेजें"') !== -1);
check('5.6 it says ETB2B, never a bare ET', /\(ETB2B\)/.test(prompt) && !/\bET\b(?!B2B)/.test(prompt.replace(/The Economic Times/g, '')));
var chunk = [{ id: 1, key: 'Join <1>us</1> on 12 March' }, { id: 2, key: 'Send' }, { id: 3, key: 'Agenda' }];
var read = SL.readAnswer({ translations: [{ id: 1, text: '13 मार्च को <1>जुड़ें</1>' }, { id: 2, text: ' भेजें ' }, { id: 2, text: 'दूसरा' }] }, chunk, {});
check('5.7 a good answer is kept, the first one given', read.entries.Send === 'भेजें');
check('5.8 one that changed a number is refused; one not answered is refused', read.refused.length === 2 && read.refused.some(function (r) { return r.key === 'Agenda' && r.why === 'not answered'; }));
check('5.9 an answer that is not one', SL.readAnswer(null, chunk, {}).refused.length === 3 && Object.keys(SL.readAnswer({ translations: 'x' }, chunk, {}).entries).length === 0);

/* ---------- 6 ---------- */
var HI = SL.langOf('hi'), EN = SL.langOf('en'), AR = SL.langOf('ar');
var o = { eventId: 'big', main: EN, langs: [HI, AR], mode: 'live', base: '/e/big', publicBase: 'https://x.test' };
var main = SL.langPass(PAGE, Object.assign({ current: 'en' }, o), K);
check('6.1 the main page keeps its language, address and styles', main.indexOf('<html lang="en">') !== -1 && main.indexOf('<link rel="canonical" href="https://x.test/e/big">') !== -1 && main.indexOf('Noto Sans Devanagari') === -1 && main.indexOf('data-rv-lang=') === -1);
check('6.2 and links each language for search engines', main.indexOf('<link rel="alternate" hreflang="hi" href="https://x.test/e/big/hi" data-rv-lang-head>') !== -1 && main.indexOf('hreflang="x-default" href="https://x.test/e/big"') !== -1);
check('6.3 and carries the visitor\'s switch, each language in its own name', /<nav data-rv-lang-switch[^>]*data-current="en"/.test(main) && main.indexOf('>हिन्दी</a>') !== -1 && main.indexOf('>العربية</a>') !== -1 && /<a href="\/e\/big" [^>]*aria-current="true">English<\/a>/.test(main));
check('6.4 no language to pick: the page as it came', SL.langPass(PAGE, Object.assign({}, o, { current: 'en', langs: [] }), K) === PAGE);
var hi = SL.langPass(PAGE, Object.assign({ current: 'hi' }, o), K);
check('6.5 a language\'s page says its language and direction', hi.indexOf('<html lang="hi" dir="ltr" data-rv-lang="hi">') !== -1);
check('6.6 its own address', hi.indexOf('<link rel="canonical" href="https://x.test/e/big/hi">') !== -1 && hi.indexOf('<meta property="og:url" content="https://x.test/e/big/hi">') !== -1);
check('6.7 its script\'s font, in the page\'s own styles too', hi.indexOf('family=Noto+Sans+Devanagari') !== -1 && hi.indexOf('h1{font-family:"Inter", "Noto Sans Devanagari", sans-serif}') !== -1);
check('6.8 right to left', SL.langPass(PAGE, Object.assign({ current: 'ar' }, o), K).indexOf('<html lang="ar" dir="rtl" data-rv-lang="ar">') !== -1);
check('6.9 done twice it is the same page', SL.langPass(hi, Object.assign({ current: 'hi' }, o), K) === hi && SL.langPass(main, Object.assign({ current: 'en' }, o), K) === main);
var inner = SL.langPass(PAGE, Object.assign({ current: 'hi', slug: 'agenda' }, o), K);
check('6.10 an internal page links the same page in each language', inner.indexOf('hreflang="en" href="https://x.test/e/big/agenda"') !== -1 && inner.indexOf('<a href="/e/big/hi/agenda"') !== -1);
var prev = SL.langPass(PAGE, { eventId: 'big', current: 'hi', main: EN, langs: [HI], mode: 'preview', base: '/preview/big', publicBase: '', query: 'frame=1' }, K);
check('6.11 a preview: its own addresses, nothing for search engines, the address left alone', prev.indexOf('<a href="/preview/big?lang=hi&amp;frame=1"') !== -1 && prev.indexOf('<a href="/preview/big?frame=1"') !== -1 && prev.indexOf('hreflang="x-default"') === -1 && prev.indexOf('<link rel="canonical" href="https://x.test/e/big">') !== -1);
check('6.12 the switch is never read as a text of the page', keysOf(SL.extract(main, K, { protect: PROTECT })).join('|') === keys.join('|'));

/* ---------- 7 ---------- */
check('7.1 the family goes before the generic one', SL.withFamily('"Inter", Arial, sans-serif', 'Noto Sans Tamil') === '"Inter", Arial, "Noto Sans Tamil", sans-serif');
check('7.2 a list with no generic one gets it last; !important is kept', SL.withFamily('Inter', 'Noto Sans Tamil') === 'Inter, "Noto Sans Tamil"' && /"Noto Sans Tamil", serif !important$/.test(SL.withFamily('Georgia, serif !important', 'Noto Sans Tamil')));
check('7.3 a variable, inherit, or a list that has it already is left', SL.withFamily('var(--font)', 'X') === 'var(--font)' && SL.withFamily('inherit', 'X') === 'inherit' && SL.withFamily('"X", serif', 'X') === '"X", serif');
check('7.4 font variables too, never a size', SL.fontFallbackCss(':root{--font-body:"Inter",sans-serif;--font-size:16px}', 'Noto Sans Tamil') === ':root{--font-body:"Inter", "Noto Sans Tamil", sans-serif;--font-size:16px}');

if (failures.length) { console.log('site-lang: ' + failures.length + ' of ' + checks + ' checks FAILED\n  - ' + failures.join('\n  - ')); process.exit(1); }
console.log('site-lang: all ' + checks + ' checks passed');
