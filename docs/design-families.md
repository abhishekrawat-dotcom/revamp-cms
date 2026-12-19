# Design families

So that the sites the generator makes stop looking like one template (the owner, 23 Oct 2026: look and layout vary; ETB2B's own section rules are kept).

**State: built, switched off.** Until the switch is turned on, every site is made exactly as before and nothing is recorded. It has unit tests and a test through the real routes; it has not yet been looked at in a browser or made with the real models. Turn it on for a test event first.

## What a family is

A named way of setting a site. Each one has:

- a **type pairing** (two or three heading faces and two body faces, all on Google Fonts);
- a **shape and spacing language** (corner radius, rules or cards, how tight the gaps are);
- a **banner layout**;
- a **layout plan** for the main kinds of section: overview, numbers, what awaits, why join, who should attend, discussion points, the closing call to act;
- a way of setting **section headings** (the label over each heading).

| Family | Banner | Type | Corners | Character |
|---|---|---|---|---|
| `classic` ETB2B classic | centred | serif display (Playfair Display and its kind) | the model's choice | today's design, untouched |
| `ledger` Editorial ledger | words in a plain column on the left, the picture on the right | Fraunces, Newsreader, Libre Baskerville + Inter, Source Sans 3 | 0 | hairline rules and columns, ruled lists, framed plates |
| `gallery` Quiet gallery | words on one calm panel, the picture clear around it | Cormorant Garamond, EB Garamond, Playfair Display + Inter, DM Sans | 6 | narrow centred columns, a lot of space, borderless tiles |
| `signal` Bold signal | words large on the left over the picture | Space Grotesk, Sora, Archivo + Inter, DM Sans | 6 | heavy headlines, brand tags, bordered cards with a brand bar |
| `atelier` Soft atelier | words on a rounded panel, pill buttons | Plus Jakarta Sans, Outfit, Manrope + Inter, DM Sans | 20 | rounded cards, soft shadows, pills |
| `marquee` Marquee | the line in large condensed capitals across the banner | Barlow Condensed, Oswald, Archivo Narrow + Barlow, Inter | 0 | full-width strips, edge-to-edge pictures, thin brand lines |

## What a family never changes

- Which sections a site has and their order: sponsors first after the banner, the agenda after the topics, the award page set.
- What the banner holds: the logo unit, one line, the date and place, two buttons. Only its layout changes, and only on screens wider than 820px; on a phone every banner is the centred one.
- One background tone down the page, the picture rules, the logo rules, the facts.
- Sections the server builds itself (sponsors, the previous edition's lists, the award blocks) keep their own design.

## How one is chosen

`designFamilies.pick` in `functions/lib/design-families.js`, in this order:

1. **The kind of event.** An award site keeps to the families that suit a ceremony (`classic`, `ledger`, `gallery`, `marquee`).
2. **The previous edition's look.** When a previous edition is given, its heading type feel is kept: a serif edition gets a serif family, a sans edition a sans one. A heading face of that kind already chosen in the edition's feel stands; the edition's own face is never used.
3. **The portal.** The families of the portal's four latest generated sites are left out, so sites made one after the other for one portal differ. When every family was used, the one used longest ago is taken.
4. **The event.** Among what is left, the event's id (with its portal) fixes the choice, so making the site again gives the same family.

No family is chosen, and the site is made as before, when:

- the brief is a designed presentation (it gives the look, followed or not);
- the site is modelled on a page other than a previous edition (a competitor's page, the current edition's page).

The owner's own instructions about the look always win: the prompt says so, and when their words speak of colour or type the fonts and corners are not forced.

## Turning it on

One Firestore document, `config/designFamilies` (the environment variable `DESIGN_FAMILIES_DOC` names another one for QA):

```json
{ "on": true, "only": ["classic", "ledger", "gallery", "signal", "atelier", "marquee"] }
```

`only` is optional: it limits the families. The document is read at most once a minute per server. Missing, `on` not `true`, or unreadable means off. Nothing in the product writes this document.

A site already made never changes by itself. Its family is kept at `designPlan.design.family` (`{ id, label, hero }`); a plan without one is `classic`.

## Where it is in the code

- `functions/lib/design-families.js`: the families, the choice, the prompt lines, the banner CSS, the switch.
- `functions/lib/api-generate.js`, six small call sites:
  - `handlePlanStructure`: `designFamilies.context` read beside the event; `designFamilies.pick` after the reference is known; `applyType` where the serif was forced before; `design.family` recorded.
  - `buildDesignPlanPrompt`: `designFamilies.planLines`, just before "Ground every section…".
  - `buildSectionCodePrompt`: `designFamilies.writerLines`, among the shared rules.
  - generate-content, after the banner is built: `designFamilies.heroCss` added after `genDesign.heroCss`.
- `gen-design.js` and `templates/_shared/gen-base.css` are not changed: the banner's layout is CSS added after the banner's own, with the same selectors.
- Tests: `functions/lib/design-families.test.js` (on its own) and `functions/lib/deck-follow.test.js` part 8 (through the real routes).

## Before it is turned on for everyone

1. Make one test site per family and look at each at desktop and phone width, light and dark theme: the banner (with and without a picture, with a lock-up on a plate), and whether the sections follow the family's layout plan.
2. Check an award site in `ledger`, `gallery` and `marquee`.
3. Check a site with a previous edition: the family must still read as inspired by it.

## Not built yet

- The sections the server builds from the previous edition (`prev-sections.js`) still have one design each.
- The order of sections has no freedom beyond what the plan already allows.
- The site editor does not show or change a site's family.
- The art direction (`gen-design.js` `ART_DIRECTIONS`) still gives the mood when there is no reference; the family wins over it on type, shapes and layout.
