// node functions/lib/drawn-picture.test.js — a section whose planned picture was refused or never came still gets a
// visual: one drawn by code in the site's colours (drawn-picture.js, api-generate.js drawMissingPictures), and the
// picture prompt and the picture check say the same thing about lettering and marks.
const dp = require('./drawn-picture');
const gd = require('./gen-design');
const cp = require('./chat-picture');
const api = Object.assign({}, require('./api')._testHooks, require('./api-generate')._testHooks);
var sharp = null;
try { sharp = require('sharp'); } catch (e) { /* the pictures themselves are then not checked */ }
var passed = 0, failed = 0;
function check(name, ok, detail) { if (ok) { passed++; return; } failed++; console.error('FAIL ' + name + (detail !== undefined ? ' — ' + JSON.stringify(detail) : '')); }
function fakeFb(broken) {
  var saved = {};
  return { saved: saved, bucket: { name: 'test-bucket', file: function (p) {
    return { save: function (buf, opts) { if (broken) return Promise.reject(new Error('Storage is down')); saved[p] = { buf: buf, opts: opts }; return Promise.resolve(); }, makePublic: function () { return Promise.resolve(); } };
  } }, db: null };
}
var DARK = { mode: 'dark', themeColor: '#e11d48', accentColor: '#fbbf24', backgroundColor: '#0b0f1a', surfaceColor: '#131a2b' };
var LIGHT = { mode: 'light', themeColor: '#1d4ed8', accentColor: '#f59e0b', backgroundColor: '#ffffff', surfaceColor: '#f3f5f9' };
function lum(hex) { var n = parseInt(hex.slice(1), 16); return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255; }

/* ---------- 1. the SVG: shapes only, the site's colours, five compositions ---------- */
check('five compositions', dp.COMPOSITIONS.length === 5 && dp.COMPOSITIONS.filter(function (c, i, a) { return a.indexOf(c) === i; }).length === 5, dp.COMPOSITIONS);
var all = dp.COMPOSITIONS.map(function (c) { return dp.svg({ eventId: 'e1', sectionId: 'overview', design: DARK, shape: '16:9', composition: c }); });
check('no text node, no picture, no link in any composition: nothing can write a word or bring a logo',
  all.every(function (s) { return !/<text\b|<tspan\b|<textPath\b|<image\b|<foreignObject\b|<use\b|href=|font-/i.test(s); }));
check('each composition is a different drawing', all.filter(function (s, i, a) { return a.indexOf(s) === i; }).length === 5);
check('the SVG is the size of its shape', /width="1600" height="900"/.test(all[0]) && /width="1680" height="720"/.test(dp.svg({ eventId: 'e', sectionId: 's', shape: '21:9' })) && /width="1600" height="1200"/.test(dp.svg({ eventId: 'e', sectionId: 's', shape: 'odd' })));
var pd = dp.palette(DARK), pl = dp.palette(LIGHT);
check('a dark site gets a dark ground, a light site a light one', pd.dark && lum(pd.ground) < 0.3 && !pl.dark && lum(pl.ground) > 0.7, { dark: pd.ground, light: pl.ground });
check('the accent is the site\'s own, and the tones run from the ground to the theme colour', pd.accent === '#fbbf24' && pl.accent === '#f59e0b' && lum(pl.tone1) > lum(pl.tone2) && lum(pl.tone2) > lum(pl.tone3));
check('only the palette\'s colours are in the drawing', all.every(function (s) {
  var own = Object.keys(pd).map(function (k) { return pd[k]; });
  return (s.match(/#[0-9a-f]{6}/g) || []).every(function (c) { return own.indexOf(c) !== -1; });
}));
check('a design with no colours still draws', /<svg/.test(dp.svg({ eventId: 'e', sectionId: 's', design: {} })) && /<svg/.test(dp.svg({})));

/* ---------- 2. which composition: the same for the same section, never a neighbour's ---------- */
check('the same section always gets the same composition', dp.pick('e1', 'overview') === dp.pick('e1', 'overview'));
var spread = ['overview', 'what-awaits-you', 'why-attend', 'themes', 'who-should-attend', 'closing-cta', 'a', 'b', 'c', 'd', 'e', 'f'].map(function (id) { return dp.pick('e1', id); });
check('sections spread over the compositions', spread.filter(function (c, i, a) { return a.indexOf(c) === i; }).length >= 3, spread);
check('one already taken beside it is never chosen', dp.COMPOSITIONS.every(function (c) { return dp.pick('e1', 'overview', [c]) !== c; }) &&
  dp.pick('e1', 'overview', dp.COMPOSITIONS.slice(0, 4)) === dp.COMPOSITIONS[4]);
check('with all five taken it still answers one', dp.COMPOSITIONS.indexOf(dp.pick('e1', 'overview', dp.COMPOSITIONS)) !== -1);

/* ---------- 3. the prompts: what the picture model is told matches what the check refuses ---------- */
var league = gd.imagePrompt('two teams in jerseys under a scoreboard, a trophy on the pitch', DARK, { kind: 'subject' });
check('a scene naming jerseys, a scoreboard and a trophy is told they are plain and unmarked', /Unmarked: the clothing and kit, the screens and boards and the trophies and podiums in this picture are plain and unmarked/.test(league) && /no numbers, names, letters, crests, emblems or sponsor marks/.test(league), league.slice(-700));
check('a scene naming none of them gets no such line', gd.unmarkedLine('a calm Alpine town in snow at dusk') === '' && !/Unmarked:/.test(gd.imagePrompt('a calm Alpine town in snow at dusk', LIGHT, { kind: 'place' })));
check('the banner keeps its own words', !/Unmarked:/.test(gd.imagePrompt('a trophy on a stage', DARK, { hero: true })));
check('the picture rules no longer allow blurred writing (the check refuses it)', !/blank, blurred or abstract light/.test(league) && /never blurred, partial or made-up writing/.test(league) && /No readable text, letters or numbers anywhere/.test(league) && /no logos, no brand names, no watermarks, no flags/.test(league));
var chk = cp.checkPrompt('distant');
check('the check still refuses any writing and any mark', /text: true if any letters, words, numbers or writing/.test(chk) && /even blurred, partial or made-up lettering, or glyphs that look like writing/.test(chk) && /logos: true if any logo, brand mark, company or team emblem, crest, badge, flag or watermark/.test(chk));
check('… and no longer takes lights, texture or a blank surface for writing', /Only what can be made out as characters counts/.test(chk) && /a blank screen, sign, page or surface has none/.test(chk));
check('… nor a plain trophy, jersey or shape for a logo', /a plain trophy, cup, medal, shield, jersey, lanyard, name badge or ball with no emblem or mark drawn on it/.test(chk) && /are not logos/.test(chk));
check('the second try says what the first had', /had words or letters and a logo in it/.test(cp.againLine(['text', 'logos'])) && /not one letter, word, number or glyph anywhere/.test(cp.againLine(['text'])));

/* the check is exact about what does not count, and site generation's check says what it saw (19 Dec 2026) */
check('tiny far-away figures pass a place or subject picture; any human shape still fails a graphic', /players far across a field, walkers far down a street or across a square[^]*do not count/.test(chk) && !/players far across a field/.test(cp.checkPrompt('none')) && /however small, distant, faceless/.test(cp.checkPrompt('none')));
check('marks too small to be characters are not writing; writing a visitor would notice always is', /marks too small to be told apart as characters at the size a web page shows the picture/.test(chk) && /Writing a visitor would notice[^]*always counts/.test(chk));
var chkSeen = cp.checkPrompt('distant', { seen: true });
check('asked to, the check names what it saw; every other caller\'s check is as it was', /First fill "seen"/.test(chkSeen) && !/"seen"/.test(chk) && cp.checkPrompt('distant', {}) === chk && cp.CHECK_SCHEMA_SEEN.required.join() === 'seen,people,text,logos' && cp.CHECK_SCHEMA.required.join() === 'people,text,logos' && Object.keys(cp.CHECK_SCHEMA_SEEN.properties)[0] === 'seen');
check('what it saw is one plain line, and nothing is nothing', cp.seenText(' a menu of words\non the "laptop" screen; ') === 'a menu of words on the laptop screen' && cp.seenText('Nothing.') === '' && cp.seenText(null) === '' && cp.seenText(new Array(200).join('word ')).length <= 240);
var again = cp.againLine(['text'], 'a menu of words on the laptop screen');
check('the next try is told the very things the check saw', /What was wrong in it: a menu of words on the laptop screen\. In this one, each of those things is either left out of the view or shown bare/.test(again) && again.indexOf(cp.againLine(['text'])) === 0 && cp.againLine(['text'], 'nothing') === cp.againLine(['text']) && !/What was wrong/.test(cp.againLine(['text'])));

/* ---------- 4. a refused picture ends with a drawn one ---------- */
var realCheck = cp.checkPicture, PX = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
(async function () {
  if (!sharp) { console.log('drawn-picture: sharp is not on this machine; the pictures themselves are not checked here'); return; }
  /* the drawing itself, in every shape a section picture takes */
  var shapes = Object.keys(dp.SIZES);
  for (var i = 0; i < shapes.length; i++) {
    var d = await dp.draw({ eventId: 'e1', sectionId: 'overview', design: i % 2 ? LIGHT : DARK, shape: shapes[i], composition: dp.COMPOSITIONS[i % 5] });
    var m = await sharp(d.bytes).metadata();
    check('drawn ' + shapes[i] + ': a JPEG of exactly that size', m.format === 'jpeg' && m.width === dp.SIZES[shapes[i]][0] && m.height === dp.SIZES[shapes[i]][1] && d.width === m.width && d.height === m.height && d.type === 'image/jpeg', [m.format, m.width, m.height]);
    var st = await sharp(d.bytes).stats();
    check('drawn ' + shapes[i] + ': a real picture, not one flat colour', st.channels.some(function (c) { return c.stdev > 8; }), st.channels.map(function (c) { return Math.round(c.stdev); }));
  }
  var dark = await sharp((await dp.draw({ eventId: 'e1', sectionId: 'x', design: DARK, composition: 'band' })).bytes).stats();
  var light = await sharp((await dp.draw({ eventId: 'e1', sectionId: 'x', design: LIGHT, composition: 'band' })).bytes).stats();
  check('a dark site\'s drawing is dark and a light site\'s light', dark.channels[1].mean < 90 && light.channels[1].mean > 150, [dark.channels[1].mean, light.channels[1].mean]);

  /* the picture check refuses the made picture three times … */
  cp.checkPicture = function () { return Promise.resolve({ text: true, logos: true }); };
  var got = await api.checkedPicture(null, 'qa-league', function () { return Promise.resolve({ bytes: PX }); }, 'PHOTO', 'distant', 0, 'the picture for "why-attend"', 'GRAPHIC');
  var gotPeople = await api.checkedPicture(null, 'qa-league', function () { return Promise.resolve({ bytes: PX }); }, 'PHOTO', 'allowed', 0, 'the picture for "who-should-attend"', 'GRAPHIC');
  cp.checkPicture = realCheck;
  check('the made picture is refused to the end', /three times, the last as an illustration/.test(got.error || '') && /twice/.test(gotPeople.error || ''), [got.error, gotPeople.error]);
  /* … and each of those sections gets a drawn one */
  var sections = [
    { id: 'overview', kind: 'custom', layout: 'picture left, text right', image: 'a stadium at dusk', imageKind: 'place' },
    { id: 'why-attend', kind: 'custom', layout: 'A full-width lead photo above four cards', image: 'a trophy beside a scoreboard', imageKind: 'subject' },
    { id: 'who-should-attend', kind: 'custom', layout: 'Text/picture split: the picture on the right', image: 'Indian women and men in conversation', imageKind: 'people' },
    { id: 'agenda', kind: 'sessions', layout: 'a timeline', image: '', imageKind: '' },
    { id: 'themes', kind: 'custom', layout: 'A band of picture across the section, cards under it', image: 'a server hall', imageKind: 'subject' },
    { id: 'closing-cta', kind: 'custom', layout: 'A full-width photo behind the words', image: 'a lit pitch', imageKind: 'place' },
    { id: 'tracks', kind: 'custom', layout: 'Centred heading, a picture above three columns of cards', image: 'a circuit board', imageKind: 'subject' }
  ];
  var before = {}; sections.forEach(function (s) { before[s.id] = s.layout; });
  var fb = fakeFb();
  var missing = sections.filter(function (s) { return s.image; }).map(function (s) { return { section: s, why: s.imageKind === 'people' ? gotPeople.error : got.error }; });
  await api.drawMissingPictures(fb, 'qa-league', sections, missing, DARK, '20261219000000');
  var pictured = sections.filter(function (s) { return s.imageUrl; });
  check('every section whose picture was refused has a picture', pictured.length === 6 && pictured.length === missing.length && pictured.every(function (s) {
    return s.imageUrl === 'https://storage.googleapis.com/test-bucket/events/qa-league/generated/20261219000000-' + s.id + '-drawn.jpg';
  }), sections.map(function (s) { return s.imageUrl; }));
  check('the plan says each is code-drawn, why the made one was lost, and what was first asked', pictured.every(function (s) {
    return s.pictureDrawn === true && dp.COMPOSITIONS.indexOf(s.pictureDrawnAs) !== -1 && /in it (twice|three times)/.test(s.pictureTaken) && s.imageWanted && s.image === api.DRAWN_PICTURE_SHOWS && s.imageKind === 'graphic';
  }), pictured.map(function (s) { return [s.pictureDrawn, s.pictureDrawnAs, s.pictureTaken, s.imageWanted, s.imageKind]; }));
  check('the layout stays a picture layout (it is not told NO PICTURE)', pictured.every(function (s) { return !/NO PICTURE/.test(s.layout); }));
  check('a people section falls back to it too, as a picture with no people', sections[2].pictureDrawn === true && sections[2].imageKind === 'graphic' && !/women|men|people \w/.test(sections[2].image));
  check('a section that planned none is left alone', !sections[3].imageUrl && !sections[3].pictureDrawn);
  var order = pictured.map(function (s) { return s.pictureDrawnAs; });
  check('neighbouring sections get different compositions', order.every(function (c, i) { return i === 0 || c !== order[i - 1]; }) && order.filter(function (c, i, a) { return a.indexOf(c) === i; }).length >= 4, order);
  /* owner, 19 Dec 2026: a drawn picture across the page or alone above the cards looked like a placeholder — it is
     always a framed 4:3 picture beside the words, and the layout says so */
  var ps = require('./picture-shape');
  check('none is wider than 4:3, whatever its slot was', pictured.every(function (s) { return s.imageShape === '4:3'; }), pictured.map(function (s) { return s.imageShape; }));
  var turned = ['why-attend', 'themes', 'closing-cta', 'tracks'], kept = ['overview', 'who-should-attend'];
  check('a slot across, a band, behind the words or alone above the content: the layout is told it is a split', turned.every(function (id) {
    var s = sections.filter(function (x) { return x.id === id; })[0];
    return s.layout.indexOf(before[id].replace(/[.\s]*$/, '')) === 0 && s.layout.indexOf(api.DRAWN_SPLIT) !== -1 && /beside the words in a framed 4:3 box/.test(s.layout) && /never across the full width, never a band, never behind the words and never alone above the content/.test(s.layout) && s.layoutWanted === before[id];
  }), turned.map(function (id) { return sections.filter(function (x) { return x.id === id; })[0].layout; }));
  check('… and every layout now reads as a picture beside the words, in 4:3', pictured.every(function (s) { return (s.layout.indexOf(api.DRAWN_SPLIT) !== -1 || ps.besideWords(s.layout)) && ps.shapeForLayout(s.layout) === '4:3'; }));
  check('the rewritten layout fits what a stored plan keeps (700 characters)', pictured.every(function (s) { return s.layout.length <= 700; }), pictured.map(function (s) { return s.layout.length; }));
  check('a layout that was a split already is left as written', kept.every(function (id) { var s = sections.filter(function (x) { return x.id === id; })[0]; return s.layout === before[id] && s.layoutWanted === undefined; }));
  var again = { id: 'x', layout: sections[1].layout }; api.splitForDrawn(again);
  check('told once, never twice', again.layout === sections[1].layout);
  check('besideWords: only a picture beside the words', ps.besideWords('picture left, text right') && ps.besideWords('Two-column: copy left, image right') && !ps.besideWords('A full-width lead photo above four cards') &&
    !ps.besideWords('A picture above three columns of cards') && !ps.besideWords('A band of picture across the section') && !ps.besideWords('Centred heading, an image, then five cards') && !ps.besideWords(''));
  /* the section code is asked for a split: the drawn picture's own line, not "full-width bands" */
  var prompt = api.buildSectionCodePrompt({ eventMeta: { name: 'QA League 2027' }, brief: {}, sources: [], designPlan: { design: DARK, sections: sections }, write: sections.map(function (s) { return s.id; }) });
  var drawnLines = prompt.split('\n').filter(function (l) { return /already made: an abstract illustration/.test(l); });
  check('the section code prompt has a line for each drawn picture: a framed 4:3 split, never across', drawnLines.length === 6 && drawnLines.every(function (l) {
    return /in a SPLIT/.test(l) && /aspect-ratio: 4 \/ 3/.test(l) && /NEVER across the full container or page, never a band/.test(l) && !/full container width \(or the full width of the page\) as a plate or band/.test(l);
  }), drawnLines.length);
  check('… and the layouts it is given say the same', prompt.indexOf(api.DRAWN_SPLIT) !== -1 && /An abstract illustration is always the framed split/.test(prompt));
  var want = { 'overview': [1600, 1200], 'why-attend': [1600, 1200], 'who-should-attend': [1600, 1200], 'themes': [1600, 1200], 'closing-cta': [1600, 1200], 'tracks': [1600, 1200] };
  for (var k = 0; k < pictured.length; k++) {
    var s = pictured[k], saved = fb.saved['events/qa-league/generated/20261219000000-' + s.id + '-drawn.jpg'];
    var meta = saved ? await sharp(saved.buf).metadata() : {};
    check('"' + s.id + '": stored as a JPEG in its frame\'s shape (' + s.imageShape + ')', saved && saved.opts.metadata.contentType === 'image/jpeg' && meta.format === 'jpeg' && meta.width === want[s.id][0] && meta.height === want[s.id][1], [s.imageShape, meta.width, meta.height]);
  }
  /* one that cannot be stored loses its picture as before, with the reason kept */
  var lost = [{ id: 'why-attend', kind: 'custom', layout: 'Text/picture split: the picture on the left', image: 'a trophy', imageKind: 'subject' }];
  await api.drawMissingPictures(fakeFb(true), 'qa-league', lost, [{ section: lost[0], why: got.error }], DARK, '20261219000000');
  check('a drawing that cannot be stored: the section is laid out without a picture, the reason kept', !lost[0].imageUrl && !lost[0].image && !lost[0].pictureDrawn && /NO PICTURE/.test(lost[0].layout) && /three times/.test(lost[0].pictureTaken), lost[0]);
})().then(function () {
  cp.checkPicture = realCheck;
  if (failed) { console.error('drawn-picture: ' + failed + ' of ' + (passed + failed) + ' checks FAILED'); process.exit(1); }
  console.log('drawn-picture: all ' + passed + ' checks passed');
}, function (err) { cp.checkPicture = realCheck; console.error('drawn-picture: crashed — ' + (err && err.stack)); process.exit(1); });
