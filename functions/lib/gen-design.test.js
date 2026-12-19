/* node functions/lib/gen-design.test.js — exits 1 on the first failure it lists. No network, no Firebase. */
const g = require('./gen-design');

var failures = [], checks = 0;
function ok(cond, label, detail) { checks++; if (!cond) failures.push(label + (detail ? '\n      ' + detail : '')); }

/* ---- markupSkeleton ---- */
var page = '<html><head><style>.a{color:red}</style></head><body class="home"><script>var x = "<div>";</script>' +
  '<header class="site-header"><img alt="Logo" src="l.png"><nav><a href="#a">Speakers</a></nav></header>' +
  '<section class="hero full" style="background-image:url(h.jpg)"><h1>A very long headline that goes on and on for quite a while indeed</h1></section>' +
  '<section id="speakers" class="grid cols-4"><div class="card"><svg><path d="M0 0"/></svg><p>Jane</p></div></section></body></html>';
var sk = g.markupSkeleton(page);
ok(sk.indexOf('var x') === -1 && sk.indexOf('color:red') === -1, 'skeleton drops scripts and styles', sk);
ok(sk.indexOf('<section class="hero full" has-background-image>') !== -1, 'skeleton keeps classes and notes a background picture', sk);
ok(sk.indexOf('<section id="speakers" class="grid cols-4">') !== -1, 'skeleton keeps ids', sk);
ok(sk.indexOf('quite a while') === -1 && sk.indexOf('A very long headline') !== -1, 'skeleton cuts long text', sk);
ok(sk.indexOf('src=') === -1 && sk.indexOf('href=') === -1 && sk.indexOf('path') === -1, 'skeleton carries no addresses or svg paths', sk);
ok(g.markupSkeleton('<body>' + new Array(5000).join('<p class="x">text</p>') + '</body>', 2000).length <= 2000, 'skeleton is bounded');
ok(g.markupSkeleton('') === '', 'skeleton of nothing is nothing');

/* ---- fontFamilies ---- */
var fam = g.fontFamilies(['var(--font-display)', 'Inter', 'inter', 'sans-serif', '"Playfair Display"', 'Font Awesome 6 Free', '-apple-system', 'Montserrat']);
ok(fam.join('|') === 'Inter|Playfair Display|Montserrat', 'only real families, once each', fam.join('|'));

/* ---- pageTone ---- */
ok(g.pageTone('body{margin:0;background:#0b1020;color:#fff}', '') === 'dark', 'dark body background');
ok(g.pageTone('html,body{background-color:#fff}', '') === 'light', 'light body background');
ok(g.pageTone('.x{background:#000}', '<body style="background:#fafafa">') === 'light', 'background from the body tag');
ok(g.pageTone('.x{background:#000}', '<body>') === '', 'no declared page background -> unknown');
ok(g.pageTone('body{background:rgb(10, 12, 20)}', '') === 'dark', 'rgb() background');

/* ---- artDirectionFor ---- */
ok(g.artDirectionFor('etcio-awards-2027').id === g.artDirectionFor('etcio-awards-2027').id, 'art direction is fixed per event');
var seen = {};
['a-summit', 'b-awards', 'c-forum', 'd-conclave', 'e-expo', 'f-meet', 'g-week', 'h-day', 'i-live', 'j-con', 'k-fest', 'l-talks'].forEach(function (id) { seen[g.artDirectionFor(id).id] = 1; });
ok(Object.keys(seen).length >= 4, 'different events get different art directions', Object.keys(seen).join(','));

/* ---- palette ---- */
var dark = g.palette({ mode: 'light', backgroundColor: '#ffffff', textColor: '#111111' }, 'dark');
ok(dark.mode === 'dark' && g.luminance(dark.backgroundColor) < 0.2, 'asked for dark: the background is dark whatever the model said', JSON.stringify(dark));
ok(g.contrast(dark.textColor, dark.backgroundColor) >= 7, 'asked for dark: text is readable', JSON.stringify(dark));
var light = g.palette({ mode: 'dark', backgroundColor: '#0b1329', textColor: '#f0f0f0' }, 'light');
ok(light.mode === 'light' && g.luminance(light.backgroundColor) > 0.5, 'asked for light: the background is light', JSON.stringify(light));
ok(g.contrast(light.textColor, light.backgroundColor) >= 7, 'asked for light: text is readable');
var auto = g.palette({ mode: 'dark', backgroundColor: '#0b1329', surfaceColor: '#141d3a', textColor: '#f4f4f6', mutedColor: '#b7bdcc' }, 'auto');
ok(auto.mode === 'dark' && auto.backgroundColor === '#0b1329' && auto.surfaceColor === '#141d3a', 'auto keeps a sound design as designed', JSON.stringify(auto));
var weak = g.palette({ mode: 'light', backgroundColor: '#ffffff', textColor: '#bbbbbb', mutedColor: '#eeeeee' }, 'auto');
ok(g.contrast(weak.textColor, weak.backgroundColor) >= 7 && g.contrast(weak.mutedColor, weak.backgroundColor) >= 4.5, 'unreadable text colours are replaced', JSON.stringify(weak));
var old = g.palette({ themeColor: '#0b2239' }, 'auto');
ok(old.mode === 'light' && old.backgroundColor === '#ffffff', 'a design with no page colours is a light page', JSON.stringify(old));
ok(g.normaliseMode('DARK') === 'dark' && g.normaliseMode('x') === 'auto' && g.normaliseMode() === 'auto', 'normaliseMode');

/* ---- clampFontSizes ---- */
var css = '.a{font-size:11px}.b{font-size: 0.75rem;color:red}.c{font-size:18px}.d{font-size:clamp(0.7rem, 2vw, 1rem)}.e{font-size:.8em}.f{font-size:12px!important}.g{font-size:clamp(2rem,4vw,3rem)}';
var out = g.clampFontSizes(css);
ok(out.indexOf('.a{font-size:14px}') !== -1, '11px -> 14px', out);
ok(out.indexOf('.b{font-size: 0.875rem;color:red}') !== -1, '0.75rem -> 0.875rem', out);
ok(out.indexOf('.c{font-size:18px}') !== -1, '18px untouched', out);
ok(out.indexOf('.d{font-size:clamp(0.875rem, 2vw, 1rem)}') !== -1, 'the minimum of a clamp is raised', out);
ok(out.indexOf('.e{font-size:.8em}') !== -1, 'em left alone', out);
ok(out.indexOf('.f{font-size:14px!important}') !== -1, '!important kept', out);
ok(out.indexOf('.g{font-size:clamp(2rem,4vw,3rem)}') !== -1, 'a large clamp untouched', out);
ok(g.clampFontSizes('') === '' && g.clampFontSizes(null) === '', 'empty css');

/* ---- capHeadingSizes: section headings held to the site's type scale ---- */
var S = '[data-rv-section="overview"] ';
var loud = S + '.overview-title{font-family:var(--heading-font-family);font-size:clamp(2rem,4.2vw,3.25rem);line-height:1.1}' +
  S + '.overview-h2{font-size:56px}' + S + 'h2{font-size: 3rem !important;color:red}' +
  S + '.overview-sub{font-size:clamp(1.6rem, 3vw, 2.25rem)}' + S + '.overview-card-title{font-size:1.75rem}' +
  S + '.overview-num{font-size:clamp(2.6rem,5vw,4rem)}' + S + '.overview-stat-value{font-size:4rem}' + S + '.overview-big-figure{font-size:72px}' +
  S + 'h2.overview-count{font-size:4rem}' + S + '.overview-kicker{font-size:0.875rem}' + S + '.overview-lede{font-size:1.125rem}' + S + '.overview-quote{font-size:3rem}' +
  S + '.overview-title::before{font-size:6rem}' + S + '.overview-title span{font-size:3rem}' +
  '@media (max-width:820px){' + S + '.overview-title{font-size:2.75rem}}' + S + '.overview-title{font-size:2rem}';
var html = '<section id="overview"><h2 class="overview-title">About</h2><h3 class="overview-sub">Why</h3><p class="overview-lede">x</p></section>';
var calm = g.capHeadingSizes(loud, html);
ok(calm.indexOf('.overview-title{font-family:var(--heading-font-family);font-size:clamp(1.75rem, 3.069vw, 2.375rem);line-height:1.1}') !== -1, 'a clamp is scaled down as a whole: 38px at most, a 28px floor on a phone', calm);
ok(calm.indexOf('.overview-h2{font-size:38px}') !== -1, 'px: 56px -> 38px', calm);
ok(calm.indexOf('h2{font-size: 2.375rem !important;color:red}') !== -1, 'rem, by tag: 3rem -> 2.375rem, !important kept', calm);
ok(calm.indexOf('.overview-sub{font-size:clamp(1.25rem, 2.167vw, 1.625rem)}') !== -1, 'a class used on an h3 is a sub-heading: 26px at most', calm);
ok(calm.indexOf('.overview-card-title{font-size:1.625rem}') !== -1, 'a card title is a sub-heading by its name', calm);
ok(calm.indexOf('@media (max-width:820px){' + S + '.overview-title{font-size:2.375rem}}') !== -1, 'rules inside @media too', calm);
ok(calm.indexOf(S + '.overview-title{font-size:2rem}') !== -1, 'a heading within the scale is left as it is', calm);
['.overview-num{font-size:clamp(2.6rem,5vw,4rem)}', '.overview-stat-value{font-size:4rem}', '.overview-big-figure{font-size:72px}', 'h2.overview-count{font-size:4rem}']
  .forEach(function (r) { ok(calm.indexOf(r) !== -1, 'big numerals in a stats band are left alone: ' + r, calm); });
['.overview-kicker{font-size:0.875rem}', '.overview-lede{font-size:1.125rem}', '.overview-quote{font-size:3rem}', '.overview-title::before{font-size:6rem}', '.overview-title span{font-size:3rem}']
  .forEach(function (r) { ok(calm.indexOf(r) !== -1, 'not a heading, left alone: ' + r, calm); });
ok(g.capHeadingSizes(calm, html) === calm, 'idempotent: capping again changes nothing');
/* sizes that are someone's choice: where the cap is never applied */
ok(g.keepsOwnSizes('<h2 class="why rv-big">') && g.keepsOwnSizes('<style data-rv-own-sizes>') && !g.keepsOwnSizes('<h2 class="rv-bigger">') && !g.keepsOwnSizes('.big-num{}'), 'keepsOwnSizes reads rv-big and data-rv-own-sizes only');
ok(g.capsPage({ templateId: 'gen-x' }) && g.capsPage({ templateId: 'gen-x', savedAt: '2026-10-01T00:00:00Z' }), 'an AI-designed page never saved, or saved before the scale, is brought to it');
ok(!g.capsPage({ templateId: 'gen-x', savedAt: '2026-12-18T00:00:00Z' }) && !g.capsPage({ templateId: 'imported-x' }) && !g.capsPage({ templateId: 'tech500' }), 'a page saved since, an imported design and a template are never capped');
var own = g.ownSizedSections('<style data-rv-style="a">.a-title{font-size:60px}</style><section data-rv-section="a"><h2 class="a-title">A</h2></section><style data-rv-style="b">.rv-big{font-size:80px}</style><section data-rv-section="b"><h2 class="rv-big">B</h2></section>');
ok(!own.a && own.b, 'ownSizedSections: only the section that holds the mark, not the one before its stylesheet', JSON.stringify(own));
var bare = g.capHeadingSizes(loud);
ok(bare === g.capHeadingSizes(loud, {}) && bare.indexOf('.overview-title{font-family:var(--heading-font-family);font-size:clamp(1.75rem, 3.069vw, 2.375rem)') !== -1 && bare.indexOf('.overview-sub{font-size:clamp(1.6rem, 3vw, 2.25rem)}') !== -1,
  'without the markup, tags and heading-like names are what count (a plain "-sub" class is then not a heading)', bare);
ok(g.capHeadingSizes('.a-title{font-size:clamp(2rem,calc(1rem + 3vw),64px)}') === '.a-title{font-size:clamp(1.75rem, calc(0.594rem + 1.781vw), 38px)}', 'a calc() preferred value is scaled with it', g.capHeadingSizes('.a-title{font-size:clamp(2rem,calc(1rem + 3vw),64px)}'));
ok(g.capHeadingSizes('.a-title{font-size:5vw}.b-title{font-size:2.4em}.c-title{font-size:var(--x)}.d-title{font-size:min(4rem,6vw)}') === '.a-title{font-size:5vw}.b-title{font-size:2.4em}.c-title{font-size:var(--x)}.d-title{font-size:min(4rem,6vw)}', 'sizes that cannot be read are left as they are');
ok(g.capHeadingSizes('.a-title, .a-num{font-size:4rem}') === '.a-title, .a-num{font-size:4rem}', 'a rule shared with a numeral is left alone');
ok(g.capHeadingSizes('.key-metrics-heading{font-size:3.25rem}.key-metrics-num{font-size:4rem}') === '.key-metrics-heading{font-size:2.375rem}.key-metrics-num{font-size:4rem}', 'the heading of a metrics section is a heading; its numerals are not');
ok(g.capHeadingSizes('') === '' && g.capHeadingSizes(null) === '', 'empty css');
ok(/clamp\(1\.75rem, 3vw, 2\.375rem\)/.test(g.HEADING_SCALE.section) && g.HEADING_SCALE.sectionMaxPx === 38, 'the scale the prompts ask for tops out at 38px');
ok(g.capHeadingSizes('.x-title{font-size:' + g.HEADING_SCALE.section + '}') === '.x-title{font-size:' + g.HEADING_SCALE.section + '}', 'the scale the prompts ask for passes the cap untouched');

/* ---- ensureLogo ---- */
var URL_ = 'https://storage.googleapis.com/b/events/x/logo/l.png';
var nav = '<nav id="nav" class="nav"><div class="nav-inner"><span class="brand">My Event</span><a href="#a">A</a></div></nav>';
var withLogo = g.ensureLogo(nav, URL_, 'My "Event"');
ok(withLogo.indexOf('<div class="nav-inner"><a href="#top" data-rv-logo-link><img data-rv-logo') !== -1, 'a missing logo goes first inside the bar', withLogo);
ok(withLogo.indexOf('alt="My &quot;Event&quot;"') !== -1, 'the name is escaped', withLogo);
var has = '<nav><a href="#hero"><img class="l" src="' + URL_ + '" alt=""></a></nav>';
var kept = g.ensureLogo(has, URL_, 'E');
ok((kept.match(/<img/g) || []).length === 1 && kept.indexOf('<img data-rv-logo class="l"') !== -1, 'a logo already there is kept, and marked', kept);
ok(g.ensureLogo(nav, '', 'E') === nav, 'no logo, no change');

/* ---- imagePrompt ---- */
var ip = g.imagePrompt('server halls', { mode: 'dark', themeColor: '#123456', accentColor: '#abcdef', imageStyle: 'long exposure' }, { hero: true, keyVisual: false });
/* the banner by default: a designed key visual as on ET's own sites — no people, no words, the centre calm */
var kv = g.imagePrompt('battery packs and ADAS sensors', { mode: 'dark', themeColor: '#123456', accentColor: '#abcdef', imageStyle: 'long exposure', place: { city: 'Bengaluru' } }, { hero: true });
ok(/KEY VISUAL/.test(kv) && /not a photograph of an event/.test(kv) && /no people and no faces/.test(kv) && !/Indian \(South Asian\)/.test(kv) && /centre is calm/.test(kv) && /work its landmarks/.test(kv) && !/long exposure/.test(kv), 'the banner is a key visual of the field and the city: no people, no words, calm centre', kv);
ok(/never a real, famous or named person/.test(ip) && /No readable text/.test(ip) && /16:9/.test(ip) && /Scene: server halls/.test(ip) && /long exposure/.test(ip), 'image prompt carries the scene, the style and the rules', ip);
ok(!/no people/i.test(ip) && /Indian \(South Asian\) professionals/.test(ip) && /Women and men in about equal numbers/.test(ip) && /women clearly present in leading roles/.test(ip), 'people are Indian, women as much as men, never anyone real', ip);
var ipGlobal = g.imagePrompt('a panel on stage', {}, { level: 'global' });
ok(/GLOBAL event: the people are an international mix/.test(ipGlobal) && !/Indian \(South Asian\)/.test(ipGlobal) && /Women and men in about equal numbers/.test(ipGlobal), 'an owner\'s global event shows an international mix, women included', ipGlobal);
var ipGraphic = g.imagePrompt('nodes and lines', { mode: 'light' }, { hero: true, graphic: true });
ok(/graphic composition \(not a photograph\)/.test(ipGraphic) && /no people, no faces/.test(ipGraphic) && !/PEOPLE:/.test(ipGraphic), 'graphics, not photographs: no people in the picture', ipGraphic);
var heroSponsor = g.heroHtml({ unit: '', tagline: 't', primary: { label: 'Become a Partner', href: '#sponsors', register: false }, secondary: { label: 'Register Now', href: '#contact' } });
ok(!/data-register-cta[^>]*>Become a Partner/.test(heroSponsor) && /Become a Partner/.test(heroSponsor), 'a partner button is not marked as registration', heroSponsor.slice(0, 300));
var heroDefault = g.heroHtml({ unit: '', tagline: 't', primary: { label: 'Register Now', href: '#contact' } });
ok(/data-register-cta/.test(heroDefault), 'a register button is marked as registration');
/* one form per choice (owner's point 7, 18 Dec 2026): Cyber Premier League 2027's two buttons each open their own */
var CHOICE_IDS = { 'own a franchise': 'own-a-franchise', 'play as a ciso': 'play-as-a-ciso' };
var ownBtn = g.withActionForm({ label: 'Own a franchise', href: '#contact', register: true }, CHOICE_IDS);
var playBtn = g.withActionForm({ label: 'Play as a CISO', href: '#contact' }, CHOICE_IDS);
ok(ownBtn.formId === 'own-a-franchise' && ownBtn.href === '#rv-form-own-a-franchise' && playBtn.formId === 'play-as-a-ciso', 'each choice gets its own form and address', JSON.stringify([ownBtn, playBtn]));
var partnerBtn = { label: 'Join as Partner', href: '#partners' };
ok(g.withActionForm(partnerBtn, CHOICE_IDS) === partnerBtn && g.withActionForm(ownBtn, {}) === ownBtn && g.withActionForm(null, CHOICE_IDS) === null, 'any other button is left as it is');
ok(g.ctaAttrs(ownBtn) === ' data-register-cta data-rv-form="own-a-franchise"' && g.ctaAttrs({ label: 'x', formId: 'a-form', register: false }) === ' data-register-cta data-rv-form="a-form"', 'a button with its own form names it', g.ctaAttrs(ownBtn));
ok(g.ctaAttrs({ label: 'x', formId: 'Not an id"' }) === ' data-register-cta' && g.ctaAttrs({ label: 'x', register: false }) === '', 'a bad form id is never written; without one, as before');
var heroTwo = g.heroHtml({ unit: '', tagline: 't', primary: ownBtn, secondary: playBtn });
ok(/<a class="hero-btn hero-btn-primary" data-register-cta data-rv-form="own-a-franchise" href="#rv-form-own-a-franchise">Own a franchise<\/a>/.test(heroTwo) &&
  /<a class="hero-btn hero-btn-secondary" data-register-cta data-rv-form="play-as-a-ciso" href="#rv-form-play-as-a-ciso">Play as a CISO<\/a>/.test(heroTwo), 'the hero\'s two buttons each open their own form', heroTwo);
ok(/<a class="hero-btn hero-btn-secondary" href="#sponsors">/.test(g.heroHtml({ primary: { label: 'Register Now', href: '#contact' }, secondary: { label: 'Join as Partner', href: '#sponsors' } })), 'a second button without a form of its own stays a plain link');
/* the banner's partner button always opens a form (owner, 19 Dec 2026: "Join as Partner" only jumped to the footer) */
var PARTNER_IDS = { 'join as partner': 'join-as-partner' }, PARTNER_KEYS = ['join as partner'];
var joinBtn = g.withActionForm({ label: 'Join as Partner', href: '#footer' }, PARTNER_IDS);
ok(joinBtn.formId === 'join-as-partner' && joinBtn.href === '#rv-form-join-as-partner' && g.withPartnerForm(joinBtn, PARTNER_KEYS) === joinBtn, 'a partner button with a form of its own opens it', JSON.stringify(joinBtn));
var heroJoin = g.heroHtml({ unit: '', tagline: 't', primary: { label: 'Register Now', href: '#footer', register: true }, secondary: joinBtn });
ok(/<a class="hero-btn hero-btn-secondary" data-register-cta data-rv-form="join-as-partner" href="#rv-form-join-as-partner">Join as Partner<\/a>/.test(heroJoin) && !/href="#footer"[^>]*>Join as Partner/.test(heroJoin), 'the banner\'s "Join as Partner" opens its form, not the footer', heroJoin.slice(heroJoin.indexOf('hero-btn-secondary') - 20, heroJoin.indexOf('hero-btn-secondary') + 200));
var F_ENQ = require('./forms').ENQUIRIES.partner;
var bare = g.withPartnerForm({ label: 'Join as Partner', href: '#footer' }, PARTNER_KEYS);
ok(bare.href === '#register' && bare.enquiry === F_ENQ && !bare.formId, 'without a form of its own it opens the main form as a partner enquiry', JSON.stringify(bare));
ok(g.ctaAttrs(bare) === ' data-register-cta data-rv-form-title="Partner with us" data-rv-form-note="' + F_ENQ.note + '" data-rv-form-source="partner-enquiry"', 'the enquiry button says what the form is for and what it is recorded as', g.ctaAttrs(bare));
var heroBare = g.heroHtml({ unit: '', tagline: 't', primary: { label: 'Register Now', href: '#footer', register: true }, secondary: bare });
ok(/<a class="hero-btn hero-btn-secondary" data-register-cta data-rv-form-title="Partner with us" data-rv-form-note="[^"]+" data-rv-form-source="partner-enquiry" href="#register">Join as Partner<\/a>/.test(heroBare), 'the banner writes it so: never a plain link', heroBare.slice(heroBare.indexOf('hero-btn-secondary') - 20, heroBare.indexOf('hero-btn-secondary') + 300));
var firstPartner = g.withPartnerForm({ label: 'Become a Partner', href: '#sponsors', register: false }, ['become a partner']);
ok(/<a class="hero-btn hero-btn-primary" data-register-cta data-rv-form-title="Partner with us"[^>]* href="#register">Become a Partner<\/a>/.test(g.heroHtml({ unit: '', tagline: 't', primary: firstPartner, secondary: { label: 'Register Now', href: '#contact' } })), 'a partner button first in the banner: the same');
var regBtn = { label: 'Register Now', href: '#contact', register: true }, pageBtn = { label: 'Join as Partner', href: 'partners', page: 'partners' }, awardBtn = { label: 'Join as Partner', href: '#hero', award: {} };
ok(g.withPartnerForm(regBtn, PARTNER_KEYS) === regBtn && g.withPartnerForm(pageBtn, PARTNER_KEYS) === pageBtn && g.withPartnerForm(awardBtn, PARTNER_KEYS) === awardBtn && g.withPartnerForm(null, PARTNER_KEYS) === null &&
  g.withPartnerForm(partnerBtn, []) === partnerBtn && g.withPartnerForm(partnerBtn) === partnerBtn, 'any other button, a page link and an award button are left as they are');
ok(/data-register-cta data-rv-form="join-as-partner" href="#rv-form-join-as-partner"/.test(g.linkActionForms('<section><a class="b" href="#footer">Join as Partner →</a></section>', PARTNER_IDS)), 'a written section\'s "Join as Partner" opens the same form');
var written = '<section id="join"><a class="btn" href="#contact" data-register-cta data-rv-form-title="T">Own a Franchise &rarr;</a> <a href="#about">About the league</a>' +
  '<button type="button" class="cta" data-register-cta="">Play as a CISO!</button><a hreflang="en" href="https://example.com/x" target="_blank"><span>Play&nbsp;as a  CISO</span></a>' +
  '<a href="#contact" data-register-cta>Join the league</a><a href="#teams">Own a franchise team</a></section>';
var linked = g.linkActionForms(written, CHOICE_IDS);
ok(/<a class="btn" data-rv-form-title="T" data-register-cta data-rv-form="own-a-franchise" href="#rv-form-own-a-franchise">Own a Franchise &rarr;<\/a>/.test(linked), 'a section\'s button with the same words opens that form (case, arrow aside; its own pop-up title kept)', linked);
ok(/<button type="button" class="cta" data-register-cta data-rv-form="play-as-a-ciso">Play as a CISO!<\/button>/.test(linked), 'a <button> too, with no address added', linked);
ok(/<a hreflang="en" target="_blank" data-register-cta data-rv-form="play-as-a-ciso" href="#rv-form-play-as-a-ciso"><span>Play&nbsp;as a  CISO<\/span><\/a>/.test(linked), 'words inside a span and spaces of any kind count; hreflang is not an href', linked);
ok(/<a href="#about">About the league<\/a>/.test(linked) && /<a href="#contact" data-register-cta>Join the league<\/a>/.test(linked) && /<a href="#teams">Own a franchise team<\/a>/.test(linked), 'other words — and longer ones — are left as they are', linked);
ok(g.linkActionForms(linked, CHOICE_IDS) === linked && g.linkActionForms(written, {}) === written, 'doing it again changes nothing; with no choices, nothing');
var navEt = g.ensureEtLogo('<nav class="n"><div class="w"><ul><li>Overview</li></ul></div></nav>', 'dark', 'nav');
ok(/<div class="w"><a href="#hero" data-rv-et-logo-link[^>]*><img data-rv-et-logo src="\/templates\/_shared\/img\/et-business-verticals-on-dark\.svg"/.test(navEt), 'the ET logo opens the nav bar, the dark-background version on a dark site', navEt);
ok(g.ensureEtLogo(navEt, 'light', 'nav') === navEt, 'the ET logo is never added twice');
ok(/on-light\.svg/.test(g.ensureEtLogo('<footer><p>x</p></footer>', 'light', 'footer')) && /margin:0 0 18px/.test(g.ensureEtLogo('<footer><p>x</p></footer>', 'light', 'footer')), 'the footer opens with the light-background version on a light site');
ok(!/data-rv-logo[^-]/.test(navEt), 'it is not taken for the event\'s own logo (data-rv-logo)');
var swapped = g.ensureEtLogo('<nav><div><a href="#hero"><img data-rv-logo src="https://x/logo.png" alt="Event"></a><ul></ul></div></nav>', 'dark', 'nav');
ok(!/data-rv-logo[^-]/.test(swapped) && (swapped.match(/data-rv-et-logo\b/g) || []).length === 1 && /on-dark\.svg/.test(swapped) && !/logo\.png/.test(swapped), 'an event logo the model put in the nav becomes the ET logo, in its place', swapped);
var navMany = '<nav><a href="#hero"><img data-rv-et-logo src="x"></a><a href="#overview">Overview</a><a href="#key-discussion-points">Themes</a><a href="#speakers">Speakers</a><a href="#why-join-us">Why Attend</a><a href="#who-should-attend">Who Attends</a><a href="#past-edition-glimpses">Glimpses</a><a href="#contact-us">Contact</a><a href="#about-vertical" class="nav-btn">Register Now</a></nav>';
var capped = g.capNavLinks(navMany);
ok(/Overview/.test(capped) && /Themes/.test(capped) && /Speakers/.test(capped) && /Why Attend/.test(capped) && /Contact/.test(capped) && !/Glimpses/.test(capped) && !/Who Attends/.test(capped) && /Register Now/.test(capped) && /data-rv-et-logo/.test(capped), 'the nav keeps five links (gallery and who-should-attend go first), the button and the logo', capped);
ok(g.capNavLinks(capped) === capped, 'a nav of five is left as it is');
var mv = [{ id: 'hero', html: '' }, { id: 'key-topics', html: '<div data-rv-carousel="auto"></div>' }, { id: 'previous-speakers', html: '<div data-rv-carousel="auto"></div>' },
  { id: 'previous-sponsors', html: '<div data-rv-carousel="auto"></div><div data-rv-carousel="auto"></div>' }, { id: 'previous-glimpses', html: "<div data-rv-carousel='auto'></div>" }, { id: 'faq', html: '' }];
var keptMv = g.motionBudget(mv);
ok(JSON.stringify(keptMv) === '["previous-sponsors","key-topics"]', 'two moving rows at most, the logos first, never neighbours', JSON.stringify(keptMv));
ok(/data-rv-carousel="auto"/.test(mv[3].html) && (mv[3].html.match(/="auto"/g) || []).length === 1, 'one moving row in a section');
ok(!/auto/.test(mv[2].html) && /data-rv-carousel>/.test(mv[2].html) && !/auto/.test(mv[4].html), 'the others stay carousels the visitor moves');
var ipAbout = g.imagePrompt('a panel on stage', {}, { about: 'MarTech Summit 2027, marketing technology, Gurugram' });
ok(/The event: MarTech Summit 2027, marketing technology, Gurugram\./.test(ipAbout) && /4:3/.test(ipAbout), 'a picture is told which event it belongs to', ipAbout);

/* ---- the logo unit as one picture ---- */
var lu = g.logoUnitImageHtml({ url: 'https://storage.googleapis.com/b/events/e/generated/1-logo-unit.svg', alt: 'A & B "Summit" 2027', width: 404.4, height: 308, mode: 'dark' });
ok(/^<div class="rv-lu rv-lu-pic rv-lu-on-dark" data-rv-logo-unit><img class="rv-lu-img" src="https:\/\/storage[^"]+\.svg" alt="A &amp; B &quot;Summit&quot; 2027" width="404" height="308" decoding="async"><\/div>$/.test(lu), 'the unit is one picture, sized, with the name as its alt text', lu);
ok(g.logoUnitImageHtml({ url: '' }) === '' && g.logoUnitImageHtml({}) === '' && g.logoUnitImageHtml() === '', 'no picture, no unit: the caller sets it in type');
ok(g.logoUnitImageHtml({ url: 'javascript:alert(1)' }) === '' && g.logoUnitImageHtml({ url: 'http://x.example/a.png' }) === '' && g.logoUnitImageHtml({ url: '/templates/x.svg' }) === '', 'only an https address is a picture');
var noted = g.logoUnitImageHtml({ url: 'https://x.example/u.png', mode: 'light', plate: 'dark', note: 'It still shows 2026 "as drawn" <b>' });
ok(noted.indexOf('data-rv-logo-note="It still shows 2026 &quot;as drawn&quot; &lt;b&gt;"') !== -1 && noted.indexOf('<span class="rv-lu-plate rv-lu-plate-dark"><img') !== -1 && noted.indexOf('rv-lu-on-light') !== -1 && !/width=/.test(noted), 'the note travels on the unit, escaped; a plate when asked; no size when none is known', noted);
ok(g.logoUnitImageHtml({ url: 'https://x.example/u.png', plate: 'purple' }).indexOf('rv-lu-plate') === -1, 'an unknown plate is no plate');

/* a dark banner's second button under the Light theme: the banner's foot fades into a light page behind it, so the
   button carries its own ground, on which its white words hold 4.5:1 even over white (19 Dec 2026) */
(function () {
  function lum(c) { var v = c.map(function (x) { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; }
  function worst(css) {   /* white words on the button's ground laid over a white page */
    var m = /\.hero-btn-secondary\{background(?:-color)?:rgba\((\d+),(\d+),(\d+),(\.\d+)\)/.exec(css);
    if (!m) return 0;
    var a = +m[4], over = [1, 2, 3].map(function (i) { return a * +m[i] + (1 - a) * 255; });
    return 1.05 / (lum(over) + 0.05);
  }
  var darkCss = g.heroCss({ mode: 'dark', image: 'https://x.example/h.jpg', themeColor: '#186bf9' });
  var lightCss = g.heroCss({ mode: 'light', image: 'https://x.example/h.jpg', themeColor: '#186bf9' });
  ok(worst(darkCss) >= 4.5 && /\.hero-btn-secondary\{[^}]*border-color:#ffffff;color:#ffffff\}/.test(darkCss), 'a dark banner\'s second button has a ground that keeps its white words at 4.5:1 on a light page', String(worst(darkCss)));
  ok(/\.hero-btn-secondary\{background:rgba\(255,255,255,\.7\);border-color:#14161b;color:#14161b\}/.test(lightCss), 'a light banner\'s second button is as it was');
  ok(/\.hero-btn-primary\{background:var\(--rv-theme-fill,var\(--theme-color\)\);border-color:var\(--rv-theme-fill,var\(--theme-color\)\);color:var\(--rv-on-theme,/.test(darkCss), 'the Register button is not changed');
  var base = require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'templates', '_shared', 'gen-base.css'), 'utf8');
  var rule = (/\.hero-root\.hero-on-dark \.hero-btn(\.hero-btn-secondary\{background-color:rgba\([^)]+\))\}/.exec(base) || [])[1] || '';
  ok(worst(rule) >= 4.5, 'gen-base.css gives the same ground to dark banners built before, on the banner itself (no leading body[…])', rule);
})();

/* a light hero carries its logo's copy for a dark ground, for a dark theme (gen-base.css; the owner, 28 Oct 2026) */
var withDark = g.logoUnitImageHtml({ url: 'https://x.example/u.png', darkUrl: 'https://x.example/u-on-dark.png', width: 400, height: 200, mode: 'light' });
ok(/^<div class="rv-lu rv-lu-pic rv-lu-on-light"[^>]*><img class="rv-lu-img" src="https:\/\/x\.example\/u\.png"[^>]*><img class="rv-lu-img rv-lu-dark" src="https:\/\/x\.example\/u-on-dark\.png" alt="" aria-hidden="true" width="400" height="200"/.test(withDark),
  'a light hero: the unit\'s own picture first, its dark-ground copy after it', withDark);
ok(g.logoUnitImageHtml({ url: 'https://x.example/u.png', darkUrl: 'https://x.example/d.png', mode: 'dark' }).indexOf('rv-lu-dark') === -1 &&
  g.logoUnitImageHtml({ url: 'https://x.example/u.png', darkUrl: 'https://x.example/d.png', mode: 'light', plate: 'dark' }).indexOf('rv-lu-dark') === -1 &&
  g.logoUnitImageHtml({ url: 'https://x.example/u.png', darkUrl: 'javascript:x', mode: 'light' }).indexOf('rv-lu-dark') === -1,
  'no copy on a dark hero, on a plate, or from an address that is not https');
var typedLight = g.logoUnitHtml({ keyword: 'Summit' }, 'light'), typedDark = g.logoUnitHtml({ keyword: 'Summit' }, 'dark');
ok(/rv-lu-et rv-lu-dark" src="\/templates\/_shared\/img\/et-business-verticals-on-dark\.svg"/.test(typedLight) && typedDark.indexOf('rv-lu-dark') === -1,
  'a unit set in type on a light hero carries ET\'s logo for a dark ground too; on a dark one it has only that one');

/* the phone rules the prompts carry: what gen-base.css's "Phones" floor relies on (buttons named -btn, one column) */
ok(typeof g.MOBILE_RULES === 'string' && /360px/.test(g.MOBILE_RULES) && /-btn/.test(g.MOBILE_RULES) && /ONE column/.test(g.MOBILE_RULES) && /min-width:0/.test(g.MOBILE_RULES), 'the phone rules name the checked width, the button class, one column and shrinkable cells');

/* the banner logo is a choice: noLogo leaves the unit out and marks the banner */
var heroNoLogo = g.heroHtml({ unit: '<div class="rv-lu" data-rv-logo-unit><img class="rv-lu-img" src="https://x/u.png"></div>', tagline: 't', noLogo: true });
var heroWithLogo = g.heroHtml({ unit: '<div class="rv-lu" data-rv-logo-unit><img class="rv-lu-img" src="https://x/u.png"></div>', tagline: 't' });
ok(heroNoLogo.indexOf('data-rv-logo-unit') === -1 && /<section id="hero" class="hero-root hero-on-light" data-rv-no-logo="1">/.test(heroNoLogo) && /hero-tagline/.test(heroNoLogo), 'heroHtml noLogo: no logo unit, the banner marked, the rest as always', heroNoLogo);
ok(heroWithLogo.indexOf('data-rv-logo-unit') !== -1 && heroWithLogo.indexOf('data-rv-no-logo') === -1, 'heroHtml: the logo unit in the banner unless asked otherwise, and no mark', heroWithLogo);

/* easing in never takes away a block's own transform: the reveal rules move a block with translate / scale only, so a
   panel its section centres with transform:translate(-50%,-50%) stays where the section put it (19 Dec 2026) */
(function () {
  var base = require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'templates', '_shared', 'gen-base.css'), 'utf8');
  var reveal = base.split('\n').filter(function (l) { return /^html\.rv-motion[^{]*\[data-rv-reveal/.test(l); });
  ok(reveal.length === 6, 'gen-base.css: the six easing-in rules are there', String(reveal.length));
  ok(reveal.every(function (l) { return !/[{;]\s*transform\s*:/.test(l) && !/transition:[^;}]*\btransform\b/.test(l); }), 'gen-base.css: no easing-in rule sets or animates transform (it would undo a section\'s own placing)', reveal.filter(function (l) { return /transform/.test(l); }).join(' | '));
  ok(/\[data-rv-reveal\]\{opacity:0;translate:0 26px;/.test(base) && /\[data-rv-reveal="zoom"\]\{translate:none;scale:\.94\}/.test(base) && /\[data-rv-reveal\]\.rv-in\{opacity:1;translate:none;scale:none\}/.test(base), 'gen-base.css: a block rises, zooms and comes to rest with translate and scale');
})();

if (failures.length) {
  console.log(failures.length + ' of ' + checks + ' checks FAILED:\n\n  - ' + failures.join('\n  - '));
  process.exit(1);
}
console.log('gen-design: all ' + checks + ' checks passed');
