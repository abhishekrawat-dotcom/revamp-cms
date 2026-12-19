// node functions/lib/own-sections.test.js — an event's own repeating facts (a league's teams and their owners, its
// order of play) get sections of their own on a Standard site, and never go into sponsors, agenda or speakers
// (the owner, Cyber Premier League; a league made as a Standard site on 19 Dec 2026 lost its teams that way).
const gen = require('./api-generate')._testHooks;
const gd = require('./gen-design');
const etNav = require('./et-nav');
const so = require('./section-order');

var passed = 0, failed = 0;
function check(name, ok, detail) { if (ok) { passed++; return; } failed++; console.error('FAIL ' + name + (detail ? ' — ' + detail : '')); }
function ids(list) { return list.map(function (s) { return s.id; }).join(','); }
function sec(id, name, kind, more) { return Object.assign({ id: id, name: name || '', kind: kind || 'custom', purpose: 'p', layout: 'l', image: '', imageKind: 'subject' }, more || {}); }
function plan(list, mode) { return gen.sanitizeDesignPlanSections({ sections: list }, mode || 'standard'); }

/* ---- the plan, after the server has read it ---- */
var league = plan([sec('overview'), sec('teams', 'Teams', 'custom', { purpose: 'The six franchise teams, each with its owner.' }), sec('order-of-play', 'Order of Play'),
  sec('why-join-us'), sec('sponsors', '', 'partners'), sec('faqs', '', 'faq'), sec('contact-us', '', 'contact')]);
check('a standard plan keeps "teams" and "order-of-play", where the plan put them', ids(league) === 'overview,teams,order-of-play,why-join-us,sponsors,faqs,contact-us', ids(league));
var teams = league.filter(function (s) { return s.id === 'teams'; })[0], play = league.filter(function (s) { return s.id === 'order-of-play'; })[0];
check('they are custom sections, marked as the event\'s own, under their own names', teams.kind === 'custom' && teams.own === true && teams.name === 'Teams' && play.own === true && play.name === 'Order of Play' && teams.purpose === 'The six franchise teams, each with its owner.');
check('the standard sections beside them are untouched', league.filter(function (s) { return !s.own; }).every(function (s) { return s.name && !('own' in s); }) &&
  league.filter(function (s) { return s.id === 'sponsors'; })[0].kind === 'partners' && league.filter(function (s) { return s.id === 'faqs'; })[0].kind === 'faq');

var four = plan([sec('overview'), sec('teams', 'Teams'), sec('order-of-play', 'Order of Play'), sec('prize-pool', 'Prize Pool'), sec('standings', 'Standings'), sec('agenda', '', 'sessions')]);
check('at most three sections of the event\'s own; a fourth is left out, the standard ones stay', ids(four) === 'overview,teams,order-of-play,prize-pool,agenda' && gen.MAX_OWN_SECTIONS === 3, ids(four));

var noOverview = plan([sec('teams', 'Teams'), sec('order-of-play', 'Order of Play'), sec('faqs', '', 'faq')]);
check('own sections never replace the overview: it is still put first', ids(noOverview) === 'overview,teams,order-of-play,faqs' && !noOverview[0].own, ids(noOverview));

check('a section that is not standard and has no name of its own is still left out', ids(plan([sec('overview'), sec('random-thoughts'), sec('faqs', '', 'faq')])) === 'overview,faqs');
check('a named section of a record kind is not an own section: left out', ids(plan([sec('overview'), sec('team-owners', 'Owners', 'speakers')])) === 'overview');
check('a standard id keeps its standard name whatever name the plan gave', plan([sec('overview', 'About the League')])[0].name === 'Overview' && !plan([sec('overview', 'About the League')])[0].own);

/* an id that only resembles a standard section */
var like = plan([sec('overview'), sec('match-schedule', 'Fixtures'), sec('team-partners', 'Team Owners'), sec('why-attend', 'Why Attend')]);
check('named facts whose id resembles a RECORD section (schedule, partners) stay the event\'s own — never agenda or sponsors', ids(like) === 'overview,match-schedule,team-partners,why-join-us' &&
  like[1].own && like[1].kind === 'custom' && like[2].own && !like.some(function (s) { return s.id === 'agenda' || s.id === 'sponsors'; }), ids(like));
check('a named editorial section under another name is still its standard section', like[3].id === 'why-join-us' && like[3].name === 'Why Join Us' && !like[3].own);
var tracks = plan([sec('overview'), sec('key-discussion-points'), sec('tracks', 'Tracks')]);
check('"tracks" beside the discussion points the plan already has: a section of its own', ids(tracks) === 'overview,key-discussion-points,tracks' && tracks[2].own, ids(tracks));
check('"tracks" alone is the discussion points', ids(plan([sec('overview'), sec('tracks', 'Tracks')])) === 'overview,key-discussion-points');

check('its name is plain words, at most 40 letters', plan([sec('overview'), sec('teams', '  <b>The   "Teams"</b> ' + 'x'.repeat(80))])[1].name.length <= 40 && !/[<>"]/.test(plan([sec('overview'), sec('teams', '<b>The "Teams"</b>')])[1].name));
check('twice the same own id: once', ids(plan([sec('overview'), sec('teams', 'Teams'), sec('teams', 'Teams again'), sec('fixtures', 'Fixtures')])) === 'overview,teams,fixtures');
check('nav, hero and footer are never own sections', ids(plan([sec('overview'), sec('hero', 'Hero'), sec('footer', 'Footer')])) === 'overview');
check('an own section may carry a picture, within the page\'s limit', plan([sec('overview'), sec('teams', 'Teams', 'custom', { image: 'six team pennants on a wall', imageKind: 'graphic' })])[1].image === 'six team pennants on a wall');
check('the picture rules do not take it for a standard picture section', gen.pictureRoleOf(teams) === null && gen.pictureRoleOf(play) === null);

var adv = plan([sec('teams', 'Teams'), sec('agenda-day-one', '', 'sessions')], 'advanced');
check('an advanced site is as before: free ids, no own mark', ids(adv) === 'teams,agenda-day-one' && !adv[0].own && adv[0].name === '');

/* ---- the top bar and the page order ---- */
var links = etNav.linksOf(league, 'cio');
check('the top bar links a custom section under its own name', links.filter(function (l) { return l.id === 'teams'; })[0].label === 'Teams' && links.filter(function (l) { return l.id === 'order-of-play'; })[0].label === 'Order of Play', JSON.stringify(links));
check('sponsors first still holds, the own sections keep their place after the overview', ids(so.sponsorsFirst(league)) === 'sponsors,overview,teams,order-of-play,why-join-us,faqs,contact-us', ids(so.sponsorsFirst(league)));

/* ---- what the plan is told ---- */
var base = { eventMeta: { name: 'Cyber Premier League 2027' }, sources: [], themeInfo: {}, artDirection: gd.ART_DIRECTIONS[0] };
var pp = gen.buildDesignPlanPrompt(Object.assign({ siteMode: 'standard' }, base));
check('the standard plan is told of sections for the event\'s own facts', /THE EVENT'S OWN FACTS — the one exception to the list above/.test(pp) && /add a section OF ITS OWN for each such set of facts/.test(pp) && /at most 3 of them/.test(pp) && /kind "custom"/.test(pp) && /"teams", "order-of-play"/.test(pp) && /sections\[\]\.name/.test(pp));
check('…and what such facts are', /teams and their owners/.test(pp) && /order of play/.test(pp) && /prize slabs/.test(pp) && /results, standings or a scorecard/.test(pp));
check('…and that they never go into sponsors, agenda or speakers', /NEVER planned into sponsors\/partners, agenda\/sessions or speakers/.test(pp) && /a team is not a sponsor/.test(pp) && /an order of play or a fixture list is not an agenda/.test(pp) && /a record section with no records of its kind is hidden/.test(pp));
check('the list of standard sections says there is that one exception', /no section that is not on it \(but for the event's own facts, below\)/.test(pp));
check('the own-facts rule stands after the list and before the pictures rule', pp.indexOf('THIS IS A STANDARD SITE') < pp.indexOf('THE EVENT\'S OWN FACTS —') && pp.indexOf('THE EVENT\'S OWN FACTS —') < pp.indexOf('PICTURES — ABOUT HALF'));
var pa = gen.buildDesignPlanPrompt(Object.assign({ siteMode: 'advanced' }, base));
check('an advanced plan is told the same ban, and to give the facts a section of their own', /NEVER planned into sponsors\/partners, agenda\/sessions or speakers/.test(pa) && /Give each such set of facts a "custom" section of its own/.test(pa) && !/the one exception to the list above/.test(pa));
var pw = gen.buildDesignPlanPrompt(Object.assign({ siteMode: 'award' }, base));
check('an award plan is as before', !/THE EVENT'S OWN FACTS/.test(pw));
var item = gen.DESIGN_PLAN_SCHEMA.properties.sections.items;
check('the plan\'s answer has a name for each section', item.properties.name && item.properties.name.type === 'STRING' && item.required.indexOf('name') !== -1 && /empty string for every other section/i.test(item.properties.name.description));
check('…with a followed deck too', gen.designPlanSchema(true).properties.sections.items.required.indexOf('name') !== -1);

/* ---- what the section writer is told ---- */
var design = { mode: 'light', themeColor: '#123456', accentColor: '#654321', backgroundColor: '#ffffff', surfaceColor: '#f4f4f4', textColor: '#111111', mutedColor: '#555555', headingFont: 'Fraunces', bodyFont: 'Inter', cornerRadius: '6' };
var wp = gen.buildSectionCodePrompt({ eventMeta: { name: 'Cyber Premier League 2027' }, designPlan: { design: design, sections: league }, sources: [], themeInfo: {} });
check('the writer is told which sections hold the event\'s own facts, with their names', /SECTIONS OF THE EVENT'S OWN FACTS: "teams" \(Teams\), "order-of-play" \(Order of Play\)/.test(wp) && /EVERY item the material gives/.test(wp) && /data-rv-repeat-template="list:<id>"/.test(wp) && /never in the sponsors, agenda or speakers sections/.test(wp), (/SECTIONS OF THE EVENT[^\n]{0,200}/.exec(wp) || ['(no such line)'])[0]);
check('…and still has the list rule itself', /A BLOCK OF FACTS THE EVENT KEEPS IN A TABLE OF ITS OWN/.test(wp));
var w0 = gen.buildSectionCodePrompt({ eventMeta: { name: 'X Summit 2027' }, designPlan: { design: design, sections: plan([sec('overview'), sec('faqs', '', 'faq')]) }, sources: [], themeInfo: {} });
check('a site with no such section: no such line', !/SECTIONS OF THE EVENT'S OWN FACTS/.test(w0));

console.log('own-sections: ' + passed + ' passed, ' + failed + ' failed');
if (failed) process.exit(1);
