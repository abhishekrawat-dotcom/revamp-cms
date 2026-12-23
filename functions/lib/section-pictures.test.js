// node functions/lib/section-pictures.test.js — the kind of picture each section gets: people only where the
// section is about people, and the previous edition's own choices read section by section.
const sp = require('./section-pictures');
const gd = require('./gen-design');
const api = require('./api')._testHooks;
var passed = 0, failed = 0;
function check(name, ok, detail) { if (ok) { passed++; return; } failed++; console.error('FAIL ' + name + (detail !== undefined ? ' — ' + JSON.stringify(detail) : '')); }

/* ---------- 0. a section written without its styles is written again (it would show as bare text) ---------- */
var styled = '.x{padding:clamp(48px,5vw,72px) 0;background:var(--rv-bg)}.x h2{margin:0}';
var unstyled = api.unstyledSectionIds([{ parsed: { sections: [{ id: 'overview', html: '<section></section>', css: styled + styled }, { id: 'who-should-attend', html: '<section></section>', css: '' }] } }],
  { sections: [{ id: 'overview' }, { id: 'who-should-attend' }, { id: 'agenda' }, { id: 'previous-speakers', prebuilt: 'speakers' }] });
check('unstyled or missing sections are named, built ones never', JSON.stringify(unstyled) === '["who-should-attend","agenda"]', unstyled);

var G0 = 'https://img.etb2bimg.com/g0/';
/* ---------- 0c. a picture taken away leaves no empty box ---------- */
check('an empty picture box is caught', api.emptyPictureBox('<div class="why-join-us-media" data-rv-reveal="left"></div>', '.why-join-us-media{height:560px}'));
check('a box painted by its CSS, an overlay, a filled figure are not', !api.emptyPictureBox('<div class="cta-photo"></div>', '.cta-photo{background:url(rvimg://x) center/cover}') &&
  !api.emptyPictureBox('<div class="hero-image-overlay"></div>', '') && !api.emptyPictureBox('<figure class="f-photo"><img src="x"></figure>', ''));
check('a section with an empty picture box is written again', JSON.stringify(api.unstyledSectionIds([{ parsed: { sections: [{ id: 'why-join-us', html: '<div class="wj-media"></div><p>x</p>', css: styled + styled }] } }], { sections: [{ id: 'why-join-us' }] })) === '["why-join-us"]');
var dropped = { id: 'why-join-us', layout: 'Text/picture split: the picture on the left', image: 'a hall' };
api.dropPicture(dropped);
var plain = { id: 'themes', layout: 'A list of six themes', image: 'x' };
api.dropPicture(plain);
check('a picture taken away: the layout is told, one without a picture is left as it was', !dropped.image && /NO PICTURE/.test(dropped.layout) && plain.layout === 'A list of six themes');
var unread = [{ id: 'overview' }];
api.newStandardPictures(unread, [{ url: G0 + 'a.jpg', kind: 'unknown', wide: true }], {});
check('a photo that could not be looked at is never placed', !unread[0].imageUrl);

/* ---------- 0a. a lock-up's picture placed small by <use transform> is a corner of it, not the lock-up ---------- */
var PNG = 'data:image/png;base64,iVBORw0KGgo=';
var drawn = '<path d="M0 0h10v10z"/>';
check('a picture placed at 8% by <use> is not the main picture', api.embedsMainPicture('<svg viewBox="0 0 196 203">' + drawn + '<defs><image width="995" height="426" id="img1" href="' + PNG + '"/></defs><use href="#img1" transform="matrix(.08,0,0,.081,115,155)"/></svg>') === false);
check('a picture drawn at full size still is', api.embedsMainPicture('<svg viewBox="0 0 196 203">' + drawn + '<image width="196" height="203" href="' + PNG + '"/></svg>') === true);
check('a picture placed by a rotation is not known: taken as the main picture', api.embedsMainPicture('<svg viewBox="0 0 196 203">' + drawn + '<defs><image width="50" height="50" id="a" href="' + PNG + '"/></defs><use href="#a" transform="rotate(30)"/></svg>') === true);

/* ---------- 0b. the previous edition's real photos: never a performance, a close-up or a screen full of words ---------- */
var G = 'https://img.etb2bimg.com/g/';
var secs = [{ id: 'overview' }, { id: 'who-should-attend' }, { id: 'closing-cta' }];
api.newStandardPictures(secs, [
  { url: G + 'singer.jpg', kind: 'performance', wide: true }, { url: G + 'name-screen.jpg', kind: 'panel', wide: true, textHeavy: true },
  { url: G + 'face.jpg', kind: 'portrait', wide: false }, { url: G + 'hall.jpg', kind: 'hall', wide: true },
  { url: G + 'stage.jpg', kind: 'stage', wide: true }, { url: G + 'mingle.jpg', kind: 'networking', wide: true }], {});
var shown = secs.map(function (x) { return x.imageUrl || ''; });
check('real photos: no performance, close-up or text-filled shot; none twice', shown.slice(0, 2).every(function (u) { return u && !/singer|name-screen|face/.test(u); }) && shown[0] !== shown[1], shown);
/* one key visual per event (the owner, 23 Dec 2026): the closing band shows the banner's key visual, not a real photo */
check('real photos: the closing band takes none (it shows the key visual)', shown[2] === '' && !secs[2].image, shown);

/* ---------- 1. a previous edition's content pictures, each under its section ---------- */
var IMG = 'https://img.etb2bimg.com/files/';
var page = '<header><img src="' + IMG + 'site-logo.png"></header><nav><img src="' + IMG + 'menu.jpg"></nav>' +
  '<h2>Sponsors</h2><img src="' + IMG + 'acme.png">' +
  '<h2>Overview</h2><p>…</p><img src="' + IMG + 'overview-hall.jpg" alt="the hall">' +
  '<!-- <h2>Commented Out</h2> -->' +
  '<article><div class="image"><img src="' + IMG + 'tabulator.png"></div><div class="desc"><h2>Scrutiny by Expert Tabulator</h2><ul><li>…</li></ul></div></article>' +
  '<h3>Supporting Partners</h3><a href="https://x.org"><span class="logo-skeleton"> <img data-src="' + IMG + 'ernet.png" alt="ERNET"></span></a><img src="' + IMG + 'partner-2.jpg">' +
  '<h2>Video</h2><div><a href="https://cio.example.com/slikeplayer.html?videoid=1" reftype="video"><figure><img src="' + IMG + 'talk-thumb.jpg"></figure><h2 class="title">Editors Welcome Address</h2></a></div>' +
  '<h2>Why Attend</h2><img src="' + IMG + 'icons/tick.svg"><img src="' + IMG + 'why-1.jpg" width="80"><img src="' + IMG + 'why-2.webp"><img src="' + IMG + 'why-3.jpg"><img src="' + IMG + 'why-4.jpg">' +
  '<h2>Grand Jury</h2><img src="' + IMG + 'juror.jpg">' +
  '<h2>Banner</h2><img src="' + IMG + 'banner.jpg?x=1">' +
  '<footer><h2>About ETCIO</h2><img src="' + IMG + 'footer.jpg"></footer>' +
  '<h2>Some other</h2><h2>And another</h2>';
var found = sp.picturesIn(page, 'https://cio.economictimes.indiatimes.com/x', { skip: [IMG + 'banner.jpg'] });
var by = found.map(function (p) { return p.heading + ' <- ' + p.url.replace(IMG, ''); });
check('content pictures under their sections', by.indexOf('Overview <- overview-hall.jpg') !== -1 && by.indexOf('Why Attend <- why-2.webp') !== -1, by);
check('a picture just before its heading, in its card, is that heading\'s', by.indexOf('Scrutiny by Expert Tabulator <- tabulator.png') !== -1, by);
check('chrome, sponsors, partners in a logo block, juries, video thumbnails, icons, small pictures and the banner are left out',
  !found.some(function (p) { return /site-logo|menu|acme|ernet|partner-2|juror|talk-thumb|tick|why-1|banner|footer/.test(p.url); }), by);
check('at most two a section', found.filter(function (p) { return p.heading === 'Why Attend'; }).length === 2, by);
check('a commented-out heading is no section', !found.some(function (p) { return p.heading === 'Commented Out'; }), by);
check('at most six in all', sp.picturesIn(new Array(12).join('<h2>S{n}</h2><img src="' + IMG + 'p{n}.jpg">').replace(/\{n\}/g, function () { return Math.random().toString(36).slice(2); }) + '<h2>a</h2><h2>b</h2><h2>c</h2>', 'https://x.com/').length === 6);

/* ---------- 2. one reading of them all; what is none of the kinds is dropped ---------- */
var withImages = found.map(function (p) { return Object.assign({}, p, { image: { mimeType: 'image/jpeg', data: 'AA==' } }); });
var asked = null;
sp.classify(withImages, function (prompt, schema, images) {
  asked = { prompt: prompt, images: images.length, kinds: schema.properties.pictures.items.properties.kind.enum };
  return Promise.resolve({ parsed: { pictures: [{ n: 1, kind: 'place', about: 'A conference hall.' }, { n: 2, kind: 'graphic', about: 'Line art.' }, { n: 3, kind: 'other', about: 'A logo.' }, { n: 9, kind: 'people', about: 'x' }] } });
}).then(function (kinds) {
  check('one reading, every picture in it, each named by its section', asked && asked.images === withImages.length && /1\. in the section headed "Overview"/.test(asked.prompt) && asked.kinds.join() === 'people,place,subject,graphic,other', asked);
  check('the kinds come back by section; "other" and unknown numbers dropped', kinds.length === 2 && kinds[0].heading === found[0].heading && kinds[0].kind === 'place' && kinds[1].kind === 'graphic', kinds);
  return sp.classify(withImages, function () { return Promise.reject(new Error('down')); });
}).then(function (kinds) {
  check('a reading that fails: nothing known, nothing thrown', Array.isArray(kinds) && !kinds.length);
  return sp.classify([], function () { throw new Error('never asked'); });
}).then(function (kinds) {
  check('no pictures: no reading', kinds.length === 0);

  /* ---------- 3. the picture prompt follows the kind ---------- */
  var design = { mode: 'light', themeColor: '#123456', imageStyle: 'editorial' };
  var people = gd.imagePrompt('delegates over coffee', design, { kind: 'people' });
  var place = gd.imagePrompt('the venue', design, { kind: 'place' });
  var subject = gd.imagePrompt('a battery module', design, { kind: 'subject', context: 'About EV batteries.' });
  var graphic = gd.imagePrompt('line art of a car', design, { kind: 'graphic', context: 'Networking with decision makers.' });
  check('people: the people rules', /PEOPLE: the people are Indian/.test(people) && !/NO PEOPLE/.test(people));
  check('place and subject: photographs with no people', /photograph of a PLACE/.test(place) && /NO PEOPLE/.test(place) && !/PEOPLE: the people are Indian/.test(place) &&
    /photograph of the SUBJECT/.test(subject) && /NO PEOPLE/.test(subject) && /About EV batteries/.test(subject));
  check('graphic: an illustration, nothing labelled, and not told the section\'s words (they came back as labels)',
    /graphic illustration/.test(graphic) && /nothing in it is labelled/.test(graphic) && /no labels, captions/.test(graphic) && !/Networking/.test(graphic) && !/PEOPLE: the people/.test(graphic));
  check('no kind given: as before (people)', /PEOPLE: the people are Indian/.test(gd.imagePrompt('x', design, {})));
  check('the hero is a key visual whatever the kind: no people', /KEY VISUAL/.test(gd.imagePrompt('a hall', design, { hero: true, kind: 'people' })) && !/PEOPLE: the people are Indian/.test(gd.imagePrompt('a hall', design, { hero: true, kind: 'people' })));

  /* ---------- 4. the plan: at most two people pictures, never side by side ---------- */
  function sec(id, kind, purpose) { return { id: id, kind: 'custom', purpose: purpose || id, layout: 'split', image: 'a picture for ' + id, imageKind: kind }; }
  /* the people cap on its own (the plan keeps at most MAX_SECTION_IMAGES pictures before it) */
  var out = api.fewerPeoplePictures([sec('overview', 'people'), sec('themes', 'people'), sec('why-attend', 'people'), sec('networking', 'people'),
    sec('venue', 'place'), sec('who-should-attend', 'people'), sec('numbers', 'subject')]);
  var kinds = {}; out.forEach(function (s) { kinds[s.id] = s.imageKind; });
  check('the sections about people keep theirs; the rest become the subject', kinds.networking === 'people' && kinds['who-should-attend'] === 'people' &&
    kinds.overview === 'subject' && kinds.themes === 'subject' && kinds['why-attend'] === 'subject' && kinds.venue === 'place', kinds);
  check('a section turned away from people gets a scene without them', /with no people/.test(out.filter(function (s) { return s.id === 'themes'; })[0].image));
  check('an unknown kind: the subject', kinds.numbers === 'subject', kinds);
  out = api.fewerPeoplePictures([sec('networking', 'people'), sec('who-attends', 'people'), sec('x', 'graphic')]);
  check('never two people pictures side by side', out[0].imageKind === 'people' && out[1].imageKind === 'subject', out.map(function (s) { return s.imageKind; }));
  check('the plan asks for a kind for every section', api.DESIGN_PLAN_SCHEMA.properties.sections.items.required.indexOf('imageKind') !== -1);

  /* ---------- 5. the plan prompt carries the previous edition's choices ---------- */
  var prompt = api.buildDesignPlanPrompt({ eventMeta: { name: 'X Summit 2027' }, sources: [{ type: 'previousEdition', url: 'https://x', extractedSections: [],
    sectionPictures: [{ heading: 'Overview', kind: 'place', about: 'The venue at dusk.' }] }], themeInfo: {}, artDirection: gd.ART_DIRECTIONS[0], siteMode: 'standard' });
  check('the previous edition\'s pictures, by section and kind, are in the plan prompt', /THE PICTURES THE PREVIOUS EDITION PUT IN ITS SECTIONS/.test(prompt) && /"Overview": place — The venue at dusk\./.test(prompt));
  check('the plan prompt no longer puts people in every picture', !/People belong in them/.test(prompt) && /PICTURE KINDS/.test(prompt) && /at most 2 sections with "people" pictures/.test(prompt));

  /* the newer hooks, straight from the file that holds them (api.js hands on a fixed list) */
  var gen = Object.assign({}, api, require('./api-generate')._testHooks);
  /* ---------- 6. about half of the sections carry a picture (the owner, 19 Dec 2026) ---------- */
  function planned(id, kind, k, name) { return { id: id, name: name || '', kind: k || 'custom', purpose: 'About ' + id + '.', layout: 'picture and text side by side', image: 'a scene of machines for ' + id, imageKind: kind }; }
  function standardSite() {
    return [planned('overview', 'subject'), planned('by-the-numbers', 'graphic'), planned('what-awaits', 'people'), planned('speakers', '', 'speakers'), planned('agenda', '', 'sessions'),
      planned('key-discussion-points', 'people'), planned('who-should-attend', 'people'), planned('why-join-us', 'people'), planned('sponsors', '', 'partners'), planned('resources', 'subject'),
      planned('about-vertical', 'subject'), planned('past-edition-glimpses', '', 'glimpses'), planned('faqs', '', 'faq'), planned('contact-us', '', 'contact'), planned('closing-cta', 'people')];
  }
  var PEOPLE_OK = ['what-awaits', 'who-should-attend', 'why-join-us'];
  function pictured(list) { return list.filter(function (s) { return s.image || s.imageUrl; }).map(function (s) { return s.id; }); }
  function peopleRule(list, name) {
    var ppl = list.filter(function (s) { return s.imageKind === 'people'; }).map(function (s) { return s.id; });
    check(name + ': people only in people sections', ppl.every(function (id) { return PEOPLE_OK.indexOf(id) !== -1; }), ppl);
    check(name + ': at most two people pictures', ppl.length <= gen.MAX_PEOPLE_PICTURES, ppl);
    check(name + ': never two people pictures side by side', !list.some(function (s, i) { return s.imageKind === 'people' && list[i + 1] && list[i + 1].imageKind === 'people'; }), list.map(function (s) { return s.imageKind; }));
    check(name + ': a picture not of people has no people in its scene', list.every(function (s) { return !s.image || s.imageKind === 'people' || gen.sceneSays(s.image) !== 'people'; }));
  }
  /* ---------- one key visual per event (the owner, 23 Dec 2026, reversing 19 Dec's "about half") ---------- */
  check('at most two made section pictures, three pictured sections in all; the plan may name six', gen.MAX_SECTION_IMAGES === 2 && gen.MAX_PICTURED_SECTIONS === 3 && gen.MAX_PLANNED_IMAGES === 6);
  /* no previous-edition photos: the two sections first in the roles' order keep a made picture, nothing else does */
  var bare = gen.newStandardPictures(standardSite(), [], {});
  check('no previous photos: what awaits and the audience carry a made picture, the others none', JSON.stringify(pictured(bare)) === JSON.stringify(['what-awaits', 'who-should-attend']), pictured(bare));
  check('FAQs, contact, agenda, resources, the numbers and the data-bound sections stay without one', ['by-the-numbers', 'speakers', 'agenda', 'sponsors', 'resources', 'about-vertical', 'past-edition-glimpses', 'faqs', 'contact-us'].every(function (id) { return pictured(bare).indexOf(id) === -1; }));
  peopleRule(bare, 'no previous photos');
  var kindOf = {}; bare.forEach(function (s) { kindOf[s.id] = s.imageKind; });
  check('the closing band has no picture of its own (it shows the key visual); the themes, why join and the overview give theirs up', !kindOf['closing-cta'] && !kindOf['key-discussion-points'] && !kindOf['why-join-us'] && !kindOf.overview, kindOf);
  function takenOf(id) { return bare.filter(function (s) { return s.id === id; })[0].pictureTaken || ''; }
  check('a picture taken away is noted on the section, for the next trace', takenOf('resources') && /one key visual per event/.test(takenOf('why-join-us')) && !takenOf('what-awaits'), [takenOf('resources'), takenOf('why-join-us')]);
  var gl = bare.filter(function (s) { return s.id === 'past-edition-glimpses'; })[0];
  var glim = { id: 'past-edition-glimpses', kind: 'glimpses', layout: 'a carousel of photographs', image: '' };
  gen.dropPicture(glim);
  check('a data-bound section\'s layout is never told NO PICTURE', !/NO PICTURE/.test(glim.layout) && !/NO PICTURE/.test(gl.layout));
  var ph = { id: 'venue', kind: 'custom', layout: 'A large photograph beside the address', image: 'x' };
  gen.dropPicture(ph, 'test');
  check('"photograph" in a layout is told NO PICTURE too', /NO PICTURE/.test(ph.layout) && ph.pictureTaken === 'test');
  /* the previous edition's kinds are followed where the role allows them */
  var follow = gen.newStandardPictures([planned('overview', 'place'), planned('key-discussion-points', 'graphic'), planned('closing-cta', 'graphic')], [], {});
  check('the plan\'s kind (the previous edition\'s) is kept where the section allows it', follow.map(function (s) { return s.imageKind; }).join() === 'place,graphic,', follow.map(function (s) { return s.imageKind; }));
  /* with real previous-edition photos: four real-photo places, and made pictures without people beside them */
  var P = 'https://img.etb2bimg.com/p/';
  var photos = [{ url: P + 'hall.jpg', kind: 'hall', wide: true }, { url: P + 'stage.jpg', kind: 'stage', wide: true }, { url: P + 'panel.jpg', kind: 'panel', wide: true },
    { url: P + 'expo.jpg', kind: 'expo', wide: true }, { url: P + 'net.jpg', kind: 'networking', wide: true }, { url: P + 'award.jpg', kind: 'award', wide: true }, { url: P + 'hall2.jpg', kind: 'hall', wide: true }];
  var withReal = gen.newStandardPictures(standardSite(), photos, {});
  var realAt = withReal.filter(function (s) { return s.imageSource === 'previous-edition'; }).map(function (s) { return s.id; });
  check('real photos: the three real-photo places (the closing band shows the key visual)', realAt.join() === 'overview,what-awaits,who-should-attend', realAt);
  check('real photos: three sections pictured in all, so no made picture beside them', JSON.stringify(pictured(withReal)) === JSON.stringify(['overview', 'what-awaits', 'who-should-attend']) &&
    !withReal.some(function (s) { return s.image; }), withReal.map(function (s) { return s.id + ':' + s.imageKind; }));
  check('real photos: no made picture of people anywhere beside them', !withReal.some(function (s) { return s.imageKind === 'people'; }));
  /* one real photo only: the places it does not reach fall back to their made picture, never to nothing */
  var oneReal = gen.newStandardPictures(standardSite(), [{ url: P + 'hall.jpg', kind: 'hall', wide: true }], {});
  check('a real-photo place with no fitting photo keeps its made picture', JSON.stringify(pictured(oneReal)) === JSON.stringify(['overview', 'what-awaits', 'who-should-attend']) && oneReal.filter(function (s) { return s.imageSource === 'previous-edition'; }).length === 1 &&
    !oneReal.some(function (s) { return s.imageKind === 'people'; }), oneReal.map(function (s) { return s.id + ':' + s.imageKind; }));
  /* freely named sections (an Advanced site): matched by role on id and name */
  var free = gen.newStandardPictures([planned('the-big-idea', 'people', 'custom', 'About the Summit'), planned('inside-the-day', 'people', 'custom', 'What to expect'), planned('conversations', 'people', 'custom', 'Themes'),
    planned('in-the-room', 'people', 'custom', 'Who will attend'), planned('reasons-to-come', 'people', 'custom', 'Why attend'), planned('the-venue', 'place', 'custom', 'Venue'),
    planned('questions', 'subject', 'custom', 'Frequently asked'), planned('reach-us', 'subject', 'custom', 'Contact the team'), planned('last-word', 'people', 'custom', 'Closing call to action')], [], {});
  check('free names: the first two roles carry a picture; the venue, questions, contact and the closing band do not', pictured(free).join() === 'inside-the-day,in-the-room', pictured(free));
  var fk = {}; free.forEach(function (s) { fk[s.id] = s.imageKind; });
  check('free names: people only in the people roles, at most two, never side by side', !fk.conversations && !fk['last-word'] &&
    free.filter(function (s) { return s.imageKind === 'people'; }).length <= 2 && !free.some(function (s, i) { return s.imageKind === 'people' && free[i + 1] && free[i + 1].imageKind === 'people'; }), fk);
  check('"About the Summit" under a free id is the overview', gen.pictureRoleOf({ id: 'about-the-summit', name: 'About the Summit' }).role === 'overview' && gen.pictureRoleOf({ id: 'faqs', kind: 'faq' }) === null && gen.pictureRoleOf({ id: 'why-sponsor', name: 'Why partner' }) === null);
  /* the whole plan step: seven asked for, six kept, then the rules */
  var san = gen.sanitizeDesignPlanSections({ sections: standardSite().map(function (s) { return { id: s.id, kind: s.kind, purpose: s.purpose, layout: s.layout, image: s.image, imageKind: s.imageKind }; }) }, 'standard');
  var whole = gen.newStandardPictures(san, [], {});
  check('plan then rules: a standard site carries two section pictures, by rule', JSON.stringify(pictured(whole)) === JSON.stringify(['what-awaits', 'who-should-attend']), pictured(whole));
  peopleRule(whole, 'plan then rules');

  /* ---------- 7. the plan prompt names the same sections ---------- */
  var pp = gen.buildDesignPlanPrompt({ eventMeta: { name: 'X Summit 2027' }, sources: [], themeInfo: {}, artDirection: gd.ART_DIRECTIONS[0], siteMode: 'standard' });
  check('the plan prompt asks for one key visual and at most two section pictures', /ONE KEY VISUAL PER EVENT/.test(pp) && /at most 2 carry a picture of their own/.test(pp) && /write no picture \(sections\[\]\.image\) for the closing call to act/.test(pp) && !/ABOUT HALF OF THE SECTIONS/.test(pp));
  check('the plan prompt names the picture sections in order, and keeps data-bound sections without one', /what awaits you \/ the experience/.test(pp) && /who should attend/.test(pp) && /the themes/.test(pp) && /why attend/.test(pp) && /the overview/.test(pp) && /EVERY OTHER SECTION HAS NO PICTURE/.test(pp) &&
    /Data-bound sections \(speakers, sessions, partners, glimpses, faq, contact\) show real records and get no generated picture/.test(pp));
  check('the plan prompt keeps people to the people sections and the cap', /"people": a photograph whose subject is people — ONLY for what awaits you \/ the experience, who should attend, and why attend/.test(pp) && /at most 2 sections with "people" pictures, never two "people" sections next to each other/.test(pp) && /No text or logos in any picture/.test(pp));

  /* ---------- 8. the picture check: refused twice, a picture without people is made once more as an illustration ---------- */
  var cp = require('./chat-picture'), realCheck = cp.checkPicture, PX = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
  function run(findings, rule, graphicPrompt, deadlineAt) {
    var made = [], rules = [];
    cp.checkPicture = function (bytes, type, r) { rules.push(r); return Promise.resolve(findings[rules.length - 1] || {}); };
    return gen.checkedPicture(null, 'e1', function (text) { made.push(text); return Promise.resolve({ bytes: PX }); }, 'PHOTO', rule, deadlineAt, 'the picture', graphicPrompt)
      .then(function (got) { return { got: got, made: made, rules: rules }; });
  }
  var WORDS = { text: true }, CLEAN = {};
  return run([WORDS, WORDS, CLEAN], 'distant', 'GRAPHIC').then(function (r) {
    check('refused twice: made a third time as an illustration, checked as one with no people, and kept', r.made.length === 3 && /^GRAPHIC SECOND TRY/.test(r.made[2]) && r.rules.join() === 'distant,distant,none' && r.got.bytes && r.got.asGraphic === true && !r.got.error, { made: r.made.length, rules: r.rules, got: Object.keys(r.got) });
    return run([WORDS, WORDS, WORDS, CLEAN], 'distant', 'GRAPHIC');
  }).then(function (r) {
    check('an illustration still refused is not used, and there is never a fourth try', r.made.length === 3 && r.got.error && /three times/.test(r.got.error) && !r.got.bytes, r.got);
    return run([WORDS, WORDS, CLEAN], 'allowed', 'GRAPHIC');
  }).then(function (r) {
    check('a people picture refused twice is dropped as before, never redrawn', r.made.length === 2 && r.got.error && /twice/.test(r.got.error), r.got);
    return run([WORDS, WORDS, CLEAN], 'distant', '');
  }).then(function (r) {
    check('without an illustration prompt (the banner, other callers): as before', r.made.length === 2 && /twice/.test(r.got.error || ''), r.got);
    return run([WORDS, CLEAN], 'distant', 'GRAPHIC');
  }).then(function (r) {
    check('clean on the second try: the photograph is kept, no illustration', r.made.length === 2 && r.got.bytes && !r.got.asGraphic, r.got);
    return run([{ people: true, seen: 'two players near the rope' }, { text: true, seen: 'a menu of words on the laptop screen' }, CLEAN], 'distant', 'GRAPHIC');
  }).then(function (r) {
    check('the second try is told what the check saw in the first', r.made[1] === 'PHOTO ' + cp.againLine(['people'], 'two players near the rope') && /What was wrong in it: two players near the rope\./.test(r.made[1]), r.made[1]);
    check('the illustration is told everything the two tries had, and what the check saw last', r.made[2] === 'GRAPHIC ' + cp.againLine(['people', 'text'], 'a menu of words on the laptop screen') && /had people and words or letters in it/.test(r.made[2]), r.made[2]);
    var opts = [];
    cp.checkPicture = function (bytes, type, rule, o) { opts.push(o); return Promise.resolve({ text: true, seen: 'a number on the board' }); };
    return gen.checkedPicture(null, 'e1', function () { return Promise.resolve({ bytes: PX }); }, 'PHOTO', 'allowed', 0, 'the picture', '').then(function (got) {
      check('site generation asks the check what it saw, and a refusal carries it', opts.length === 2 && opts.every(function (o) { return o.seen === true; }) && got.seen === 'a number on the board' && /twice/.test(got.error), [opts.length, got]);
    });
  }).then(function () {
    var n = 0, realNow = Date.now, t0 = realNow.call(Date);
    /* time runs out after the second try: no third */
    cp.checkPicture = function () { n++; if (n === 2) Date.now = function () { return t0 + 200000; }; return Promise.resolve(WORDS); };
    var made = 0;
    return gen.checkedPicture(null, 'e1', function () { made++; return Promise.resolve({ bytes: PX }); }, 'PHOTO', 'distant', t0 + 220000, 'the picture', 'GRAPHIC').then(function (got) {
      Date.now = realNow;
      check('no time left on the clock: no third try', made === 2 && got.error && /no time/.test(got.error), got);
    });
  }).then(function () { cp.checkPicture = realCheck; }, function (e) { cp.checkPicture = realCheck; throw e; });
}).then(function () {
  if (failed) { console.error('section-pictures: ' + failed + ' of ' + (passed + failed) + ' checks FAILED'); process.exit(1); }
  console.log('section-pictures: all ' + passed + ' checks passed');
}, function (err) { console.error('section-pictures: crashed — ' + (err && err.stack)); process.exit(1); });
