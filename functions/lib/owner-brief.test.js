// node functions/lib/owner-brief.test.js — the owner's ten points, read from a description and a deck.
const ob = require('./owner-brief');

var passed = 0, failed = 0;
function check(name, ok, detail) { if (ok) { passed++; return; } failed++; console.error('FAIL ' + name + (detail ? ' — ' + detail : '')); }
function eq(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

/* the template exactly as Create Event writes it, empty */
var TEMPLATE = [
  'Tagline / theme: ', 'Why attend (what sets it apart): ', 'Audience: ', 'Industry: ', 'Level (pan-India / global / regional): ',
  'Format and city (in-person / virtual / hybrid): ', 'Main action (register / request an invite / apply / nominate / become a sponsor): ',
  'Expected scale (delegates, speakers, partners): ', 'Look and tone (photos or graphics; boardroom / energetic / editorial): ', 'Must avoid: '
].join('\n');

check('an empty template says nothing', eq(ob.fromText(TEMPLATE), {}) && ob.normalise(ob.fromText(TEMPLATE)) === null);

var filled = TEMPLATE
  .replace('Tagline / theme: ', 'Tagline / theme: “Built for human decisions. Now run by agents.”')
  .replace('Why attend (what sets it apart): ', 'Why attend (what sets it apart): The only summit on rolling out AI agents at enterprise scale')
  .replace('Audience: ', 'Audience: CIOs, CTOs and heads of AI')
  .replace('Industry: ', 'Industry: BFSI, manufacturing')
  .replace('Level (pan-India / global / regional): ', 'Level (pan-India / global / regional): Pan-India')
  .replace('Format and city (in-person / virtual / hybrid): ', 'Format and city (in-person / virtual / hybrid): In-person, Mumbai')
  .replace('Main action (register / request an invite / apply / nominate / become a sponsor): ', 'Main action (register / request an invite / apply / nominate / become a sponsor): Request an invite')
  .replace('Expected scale (delegates, speakers, partners): ', 'Expected scale (delegates, speakers, partners): 300 delegates, 40 speakers')
  .replace('Look and tone (photos or graphics; boardroom / energetic / editorial): ', 'Look and tone (photos or graphics; boardroom / energetic / editorial): Photos, boardroom')
  .replace('Must avoid: ', 'Must avoid: competitor names; "largest in India"') + '\n\nA closed-door summit for 300 leaders.';
var raw = ob.fromText(filled);
check('every filled heading is read, the options in brackets never', raw.level === 'Pan-India' && raw.mainAction === 'Request an invite' && !/register \//.test(JSON.stringify(raw)));
check('free text after the headings is not taken into the last heading', raw.mustAvoid === 'competitor names; "largest in India"', raw.mustAvoid);
var o = ob.normalise(raw);
check('tagline word for word, quotes taken off', o.tagline === 'Built for human decisions. Now run by agents.', o.tagline);
check('level read', o.level === 'india');
check('format read, with the owner\'s words kept', o.format === 'in-person' && o.formatText === 'In-person, Mumbai');
check('main action read', eq(o.action, { kind: 'request-invite', label: 'Request an Invite' }), JSON.stringify(o.action));
check('look: photos and boardroom', o.pictures === 'photos' && o.tone === 'boardroom');

/* the ways people really write them */
check('heading without its brackets, value on the next line', eq(ob.fromText('Main action:\nApply now\n\nOther text'), { mainAction: 'Apply now' }));
check('a bullet before the heading', ob.fromText('- Audience: CFOs').audience === 'CFOs');
check('"TBD" and "-" are not answers', eq(ob.fromText('Tagline: TBD\nScale: -\nAudience: n/a'), {}));
check('a heading that is not one of the ten is not read', eq(ob.fromText('Venue: Taj\nTheme: Growth'), { tagline: 'Growth' }));
check('first answer wins over a repeated heading', ob.fromText('Audience: CXOs\nAudience: interns').audience === 'CXOs');

function n(k, v) { var r = {}; r[k] = v; return ob.normalise(r) || {}; }
check('level: global', n('level', 'Global, with an India focus').level === 'global');
check('level: regional', n('level', 'Regional (South)').level === 'regional');
check('level: the option list itself is no choice', !n('level', 'pan-India / global / regional').level);
check('format: hybrid from both', n('format', 'In person in Delhi, also online').format === 'hybrid');
check('format: virtual', n('format', 'Online webinar').format === 'virtual');
check('format: a place only is in person', n('format', 'Bengaluru').format === 'in-person');
check('action: nominate', n('mainAction', 'Nominations').action.kind === 'nominate');
check('action: two in order -> primary and second', (function () { var x = n('mainAction', 'Register; also become a sponsor'); return x.action.kind === 'register' && x.secondAction.kind === 'sponsor'; })());
check('action: the option list copied is no choice', !n('mainAction', 'register / request an invite / apply / nominate / become a sponsor').action);
check('action: the owner\'s own words become the button', eq(n('mainAction', 'book a 1:1 meeting').action, { kind: 'custom', label: 'Book a 1:1 meeting' }));
check('look: "no photos" is graphics', n('look', 'No photos, minimal').pictures === 'graphics' && n('look', 'No photos, minimal').tone === 'editorial');
check('look: the example copied ("photos or graphics") decides nothing about pictures', !n('look', 'Event photos or graphics').pictures);

/* merge: the owner's lines first, the deck's for the rest */
var m = ob.merge({ mainAction: 'Apply' }, { mainAction: 'Register', audience: 'Founders', tagline: 'Deck line' });
check('merge: the description wins a point both give', m.action.kind === 'apply' && m.from.mainAction === 'description');
check('merge: the deck fills the rest', m.audience === 'Founders' && m.tagline === 'Deck line' && m.from.audience === 'document');
check('merge: nothing from either is null', ob.merge({}, {}) === null && ob.merge(null, null) === null);

/* buttons */
var t = { register: 'contact-us', partner: 'sponsors' };
check('buttons: nothing said -> as before', eq(ob.buttons(null, t), { primary: { label: 'Register Now', href: '#contact-us', register: true }, secondary: { label: 'Join as Partner', href: '#sponsors' } }));
check('buttons: request an invite', ob.buttons(o, t).primary.label === 'Request an Invite' && ob.buttons(o, t).primary.register === true);
var sp = ob.buttons(ob.normalise({ mainAction: 'Become a sponsor' }), t);
check('buttons: sponsor first leads to partners, register second', sp.primary.href === '#sponsors' && sp.primary.register === false && sp.secondary.label === 'Register Now');
check('buttons: no partners section -> the register target', ob.buttons(ob.normalise({ mainAction: 'Sponsor' }), { register: 'footer' }).primary.href === '#footer');
check('buttons: no target at all -> the footer, never "#undefined"', ob.buttons(null, {}).primary.href === '#footer' && ob.buttons(null, {}).secondary.href === '#footer', JSON.stringify(ob.buttons(null, {})));

/* the banner's partner buttons, each opening a form (owner, 19 Dec 2026) */
check('partnerButtons: nothing said -> "Join as Partner"', eq(ob.partnerButtons(null), ['Join as Partner']) && eq(ob.partnerButtons({}), ['Join as Partner']));
check('partnerButtons: a main action alone -> "Join as Partner" beside it', eq(ob.partnerButtons(o), ['Join as Partner']), JSON.stringify(ob.partnerButtons(o)));
check('partnerButtons: a sponsor button first -> that one, by its words', eq(ob.partnerButtons(ob.normalise({ mainAction: 'Become a sponsor' })), [sp.primary.label]), JSON.stringify(ob.partnerButtons(ob.normalise({ mainAction: 'Become a sponsor' }))));
check('partnerButtons: two sign-up choices -> no partner button in the banner', eq(ob.partnerButtons(ob.normalise({ mainAction: 'Own a franchise, or play as a CISO' })), []));
check('partnerButtons: every one is a button the banner really has', [null, o, ob.normalise({ mainAction: 'Become a sponsor' }), ob.normalise({ mainAction: 'Request an invite or apply' })].every(function (ow) {
  var b = ob.buttons(ow, t), labels = [b.primary.label, b.secondary.label].map(ob.buttonKey);
  return ob.partnerButtons(ow).every(function (l) { return labels.indexOf(ob.buttonKey(l)) !== -1; });
}));

/* prompt lines */
var pl = ob.planLines(o).join('\n'), cl = ob.copyLines(o).join('\n');
check('plan lines carry each point', /exactly this, word for word/.test(pl) && /pan-India/.test(pl) && /Request an Invite/.test(pl) && /300 delegates/.test(pl) && /MUST AVOID/.test(pl) && /boardroom/.test(pl));
check('copy lines: an invitation event never says Register', /never "Register"/.test(cl));
check('graphics turns pictures off in the plan', /sections\[\]\.image empty/.test(ob.planLines(ob.normalise({ look: 'graphics only' })).join('\n')));
check('nothing given -> no lines', ob.planLines(null).length === 0 && ob.copyLines(null).length === 0);

/* directions, not content */
check('a scale without a number is no scale', !n('scale', 'delegates').scale && n('scale', '500 delegates').scale === '500 delegates');
check('withoutHeadings keeps only the free text', ob.withoutHeadings(filled) === 'A closed-door summit for 300 leaders.', JSON.stringify(ob.withoutHeadings(filled)));
check('withoutHeadings of only headings is empty', ob.withoutHeadings(TEMPLATE) === '' && ob.withoutHeadings('') === '' && ob.withoutHeadings(null) === '');
check('withoutHeadings drops a heading\'s next lines too', ob.withoutHeadings('Audience:\nCIOs\nCTOs\n\nA forum.') === 'A forum.', JSON.stringify(ob.withoutHeadings('Audience:\nCIOs\nCTOs\n\nA forum.')));
check('plan and copy lines say the points are never shown', /DIRECTIONS that steer your work, not content/.test(pl) && /DIRECTIONS that steer your work, not content/.test(cl) && /no "Reach", "Level", "Pan-India"/.test(pl));
check('no rule asks for a band of the points', !/include a band/i.test(pl + cl));

if (failed) { console.error('owner-brief: ' + failed + ' of ' + (passed + failed) + ' checks FAILED'); process.exit(1); }
/* owner, 10 Nov 2026: CISO Secufest Summit's buttons read "Let's Discuss (partner and engag" */
[["Let's Discuss (partner and engagement)", "Let's Discuss"], ['Book a meeting.', 'Book a meeting'], ['Talk to us [sponsors only]', 'Talk to us'],
  ['Request a private briefing with our partnerships and events team today', 'Request a private briefing'],
  ['Download the brochure and agenda and speaker list', 'Download the brochure and agenda']].forEach(function (c) {
  var got = ob.buttonWords(c[0]);
  check('a button says "' + c[1] + '" for "' + c[0] + '" (never cut inside a word)', got === c[1], got);
});
var act = ob.normalise({ mainAction: "Let's Discuss (partner and engagement)" });
check('the brief\'s own main action becomes that button', act && act.action && act.action.kind === 'custom' && act.action.label === "Let's Discuss", act && act.action);
/* owner, 17 Dec 2026: Cyber Premier League 2027's buttons read "Own a franchise, or play as" */
var two = ob.normalise({ mainAction: 'Own a franchise, or play as a CISO' });
check('two choices too long for one button become two buttons', two && two.action && two.action.label === 'Own a franchise' && two.secondAction && two.secondAction.label === 'Play as a CISO', two && JSON.stringify([two.action, two.secondAction]));
var tb = ob.buttons(two, { register: 'register' });
check('both choices lead to the register form', tb.primary.label === 'Own a franchise' && tb.secondary.label === 'Play as a CISO' && tb.primary.href === '#register' && tb.secondary.href === '#register', JSON.stringify(tb));
/* owner, 18 Dec 2026 (point 7): one form per choice — two different sign-ups each get a form of their own */
check('signUpChoices: two choices of the owner\'s own words, two forms', eq(ob.signUpChoices(two), ['Own a franchise', 'Play as a CISO']), JSON.stringify(ob.signUpChoices(two)));
check('signUpChoices: an invitation and an application, two forms', eq(ob.signUpChoices(ob.normalise({ mainAction: 'Request an invite or apply' })), ['Request an Invite', 'Apply Now']));
check('signUpChoices: Register and one other sign-up make none (Register keeps the main form)', eq(ob.signUpChoices(ob.normalise({ mainAction: 'Register or request an invite' })), []));
check('signUpChoices: one main action makes none', eq(ob.signUpChoices(ob.normalise({ mainAction: 'Request an invite' })), []) && eq(ob.signUpChoices(ob.normalise({ mainAction: 'Book a meeting' })), []));
check('signUpChoices: a partner button is not a sign-up', eq(ob.signUpChoices(ob.normalise({ mainAction: 'Apply or become a sponsor' })), []));
check('signUpChoices: no brief, or no main action, makes none', eq(ob.signUpChoices(null), []) && eq(ob.signUpChoices({}), []));
check('signUpChoices: the same words twice are one choice', eq(ob.signUpChoices({ action: { kind: 'custom', label: 'Play as a CISO' }, secondAction: { kind: 'custom', label: 'play as a  CISO!' } }), []));
check('buttonKey: case, spacing and the marks around the words do not count', ob.buttonKey('  Own a  Franchise → ') === 'own a franchise' && ob.buttonKey('Play as a CISO.') === 'play as a ciso' && ob.buttonKey("Let's Discuss!") === "let's discuss" && ob.buttonKey(null) === '');
var short = ob.normalise({ mainAction: 'Book a meeting or call us' });
check('two short choices that fit stay one button', short && short.action.label === 'Book a meeting or call us' && !short.secondAction, short && JSON.stringify([short.action, short.secondAction]));
var cutAs = ob.buttonWords('Come along to the league and play as a guest of honour');
check('a cut never ends on "as"', !/\bas$/.test(cutAs) && cutAs.length <= 32, cutAs);
/* owner, 18 Dec 2026: Cyber Premier League's record at ETB2B held another event's words, which picking the previous
   edition filled in and which then won over the PDF. A line still as filled in is ETB2B's, and comes after the document. */
var prevFill = TEMPLATE
  .replace('Tagline / theme: ', 'Tagline / theme: Big Ideas. Bold Conversations. One Unmissable Night.')
  .replace('Audience: ', 'Audience: CHROs, CTOs, policymakers')
  .replace('Industry: ', 'Industry: Cybersecurity');
var typed = prevFill.replace('Industry: Cybersecurity', 'Industry: Cybersecurity and cricket') + '\n\nA cricket league for CISOs.';
var sp = ob.splitFilled(typed, prevFill);
check('splitFilled: lines left as filled in are ETB2B\'s', sp.filled.tagline === 'Big Ideas. Bold Conversations. One Unmissable Night.' && sp.filled.audience === 'CHROs, CTOs, policymakers' && !sp.own.tagline, JSON.stringify(sp.filled));
check('splitFilled: a line the owner changed is theirs', sp.own.industry === 'Cybersecurity and cricket' && !sp.filled.industry, JSON.stringify(sp.own));
check('splitFilled: the texts split the same way, free text with the owner', /Industry: Cybersecurity and cricket/.test(sp.ownText) && /cricket league for CISOs/.test(sp.ownText) && !/Big Ideas/.test(sp.ownText) && /Big Ideas/.test(sp.filledText) && /CHROs/.test(sp.filledText) && !/cricket/.test(sp.filledText), sp.ownText + ' || ' + sp.filledText);
var m3 = ob.merge(sp.own, { tagline: 'Off the panel. Onto the pitch.', audience: 'CISOs and security leaders', industry: 'Cyber' }, sp.filled);
check('merge: the document wins over ETB2B\'s filled-in lines', m3.tagline === 'Off the panel. Onto the pitch.' && m3.audience === 'CISOs and security leaders' && m3.from.tagline === 'document', JSON.stringify(m3));
check('merge: the owner\'s own line still wins over the document', m3.industry === 'Cybersecurity and cricket' && m3.from.industry === 'description', m3.industry);
var m4 = ob.merge({}, { tagline: 'Deck line' }, { audience: 'From the record' });
check('merge: a filled-in line is used where the document says nothing', m4.audience === 'From the record' && m4.from.audience === 'previous-edition' && m4.from.tagline === 'document', JSON.stringify(m4));
var none = ob.splitFilled(typed, '');
check('splitFilled: with nothing filled in, every line is the owner\'s', !Object.keys(none.filled).length && none.own.tagline && !none.filledText, JSON.stringify(none.filled));
/* the banner logo is a choice: only the owner's plain words leave it out */
['No logo in the banner.', 'Please keep the hero without the logo', 'without the logo on the hero', 'The banner should have no logo', 'Don\'t show the event logo in the main banner',
  'do not put our logo on the hero', 'Remove the logo from the banner', 'Look: boardroom, no logo in the banner', 'hero with no logo, just the tagline', 'Must avoid: logo in the banner', 'Must avoid: stock photos, logo on the hero'].forEach(function (t) {
  check('noBannerLogo: "' + t + '"', ob.noBannerLogo(t) === true);
});
['', 'A summit for CIOs.', 'No sponsor logos in the banner', 'No ETB2B logo in the footer', 'The logo in the banner should be big', 'No logo wall for partners', 'Banner with the logo and no photo',
  'Use our new logo. No photos in the banner.', 'no logos of partners on the hero', 'Banner: no logo of any sponsor', 'Must avoid: logos of competitors'].forEach(function (t) {
  check('noBannerLogo: not "' + t + '"', ob.noBannerLogo(t) === false);
});
check('noBannerLogo: any of the texts given, and the Must avoid point by itself', ob.noBannerLogo('A summit.', '', undefined, { mustAvoid: true, text: 'logo in the banner' }) === true &&
  ob.noBannerLogo('A summit.', null, { mustAvoid: true, text: 'stock photos' }) === false && ob.noBannerLogo('A summit.', 'no logo on the banner please') === true);
if (failed) { console.error('owner-brief: ' + failed + ' of ' + (passed + failed) + ' checks FAILED'); process.exit(1); }
console.log('owner-brief: all ' + passed + ' checks passed');
