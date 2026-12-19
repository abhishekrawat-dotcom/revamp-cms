# Lists in Content: sections of an event's own that follow Content

Status: **built** (19 Dec 2026), steps 1 to 4 of the build order below, unit-tested; the browser pass is still to do. Differences from this plan: the writer names a list in the markup itself (`data-rv-list-name`, keys of its own) instead of in the design plan; the editor side panel does not hold lists yet (the pill links to Content › Lists); there is no "New list" button.

## Where we are (built)

A section ETB2B AI designs itself — an order of play, a strip of partner names, a row of photographs — now follows
Content when its repeating block shows a kind Content already keeps (agenda, sponsors, gallery, speakers, FAQs):

- the writer marks every item of the block (`data-rv-repeat-template="<kind>"`, `data-rv-field` on its values);
- `functions/lib/gen-markup.js repeatMarks` checks the marks before the site is kept, drops a list whose items would
  lose words, and puts `data-rv-repeat-keep` on the items of a list that holds;
- the server (`functions/lib/site-records.js`) and the editor (`editor-template-ui.js applyGenericRepeat`) draw it
  like any list. The one difference (`keptAsWritten`): while the kind has no record and none was ever drawn in, the
  AI's own items stay on the page.

What is still typed: a repeating block of something Content has no kind for — a league's teams, fixtures, results,
a points table, prize slabs. That is Part 2.

## What the owner gets

Content shows **Lists** only when the event has one. A list has a name ("Teams"), up to 8 named columns
("Team", "Captain", "Points") and rows. Changing a row changes every block on the site that follows that list, at
once on the staged copy and live through approval, exactly like an FAQ. Nobody has to make a list: ETB2B AI makes one
when it designs a block of that sort, filled with the rows it wrote; the owner only ever edits a table.

No new step anywhere: no list, no tab; Create Event asks nothing new.

## Data

`events/{eventId}/lists/{listId}` — one document per list, rows inside it (a list is small and is always read and
drawn whole; rows as a sub-collection would cost a read per row and a second save path):

```
{ name: 'Teams', order: 1,
  fields: [ { key: 'team', label: 'Team', type: 'text' }, { key: 'logo', label: 'Logo', type: 'image' }, … ],   // ≤ 8
  rows:   [ { id: 'r1', team: 'Red Hawks', logo: 'https://…' }, … ],                                             // ≤ 200
  createdBy, updatedAt }
```

- `listId` and `key`: `[a-z0-9-]{1,40}`, made from the name by the server, never changed afterwards (the page's
  marks name them). Renaming changes `name` / `label` only.
- `type`: `text` | `image` | `link` — the three ways a field is shown today (`rv-records.js isImageField`,
  `isLinkField`). Values: text ≤ 500 characters; image and link through the address checks other records use.

## API

`RESOURCES.lists` in `functions/lib/api.js`, beside `faqs`. `subcollectionRoutes` validates flat fields only, so the
list needs its own `sanitize` (fields array, rows array, the limits above) but the same routes, the same activity-log
area (`content`), and the same answer shapes: `GET/POST/PUT/DELETE /api/event/lists`.

- Access: `'/api/event/lists': ['content']` in `access-control.js WRITE_SECTIONS`; reading as for every Content
  resource.
- `RECORD_RESOURCES` gets `lists`, so `readRecordRows` hands them to `renderRecords`, and a save calls the staging
  step (`POST /api/event/site/records`) as the other Content tabs do (`edit-event-core.js stageSiteContent`).
- Deleting a list that a block on the site follows: the block's place is marked empty (hidden), as for any kind with
  no records; the console says which sections follow it before deleting (`site-outline.js` already lists sections by kind).

## Drawing — the same rules, one more kind

The mark is `data-rv-repeat-template="list:<listId>"`, the fields `data-rv-field="<key>"`. Everything else is the
existing convention; the work is letting a kind be dynamic where today `RR.KINDS` is a fixed array:

| Place | Today | Change |
| --- | --- | --- |
| `templates/_shared/rv-records.js` | `KINDS`, `SOURCES`, `FIELDS`, `TABS`, `translate` by fixed kind | `isList(kind)`, `listId(kind)`; `itemsOfList(listDoc)` → rows as items (`id` + keys); `fieldType(kind, field, lists)` behind `isImageField` / `isLinkField`; `tabOf(kind, lists)` → `{ route: 'content/lists/<id>', label: 'Content › <name>', one: 'row', many: 'rows' }` |
| `functions/lib/site-records.js` | `listsOf` skips a kind not in `KINDS`; `itemsByKind` loops `KINDS` | accept `list:<id>` kinds; items from `rows.lists`; a list id Content does not have → left exactly as it is (never emptied: "could not tell" is not "none") |
| `editor-template-ui.js` | `GENERIC_REPEAT_SOURCES`, `findRepeatKindsInDom`, `recordOf`, `recordPill` keyed by `KINDS` / `TABS` | the same four, through `isList` / `tabOf`; one fetch of `lists` when the page has a `list:` mark |
| `functions/lib/gen-markup.js repeatMarks` | unknown kind → marks dropped | `list:<id>` is valid when the plan defines that list and every field is one of its keys |
| `functions/lib/page-diff.js`, `site-outline.js`, `edit-event-site-notes.js` | name records by fixed kind | "Teams: 1 row changed" from the list's name; first text column names a row |

`keptAsWritten` needs no change: a generated list is saved with the AI's rows, so the block is drawn from records from
the first save.

## The writer (ETB2B AI)

- Design plan (`designPlanSchema`): optional `lists: [{ id, name, fields: [{ key, label, type }] }]`, at most 4,
  only for repeating facts of the event that the owner will keep changing (teams, fixtures, results, standings,
  prize slabs) — never for steps, reasons to attend or tracks, which are copy.
- Section code: for a block that shows one, the same rule as Part 1 with `data-rv-repeat-template="list:<id>"` and the
  list's keys; the items it writes are the list's first rows.
- After generation, deterministically: `repeatMarks` validates; the rows are read out of the items (field → value)
  and written to `events/{id}/lists/{id}` only when that list does not exist yet (a regenerate never overwrites the
  owner's rows). A list with no block that survived validation is not created.

## Console

A **Lists** tab in Content (`edit-event-dashboard.js`, the Testimonials tab is the nearest pattern: a simple
resource with its own small form), shown only when `GET /api/event/lists` returns one or more:

- one table per list: a column per field, a row per row, inline cells, "Add row", drag to reorder, delete a row;
- image cells use the existing upload control; link cells a plain address box;
- "Rename" for the list and its columns; "Add column" / "Remove column" behind a "Change columns" button (removing a
  column the site shows warns first);
- no "New list" button in the first release: lists come with a section. (Second release: Add section → "A list of
  your own" makes the list and the section together.)

The editor's side panel (`editor-content.js`) opens the same table for a clicked item ("From Content › Teams").

## Build order and tests

1. `rv-records.js` dynamic kinds + `site-records.js` — unit tests in `site-records.test.js` (drawn, unchanged twice,
   unknown list untouched, emptied when the list has no rows).
2. `RESOURCES.lists`, access, staging — route tests beside the FAQ ones (validation limits, viewer cannot write,
   a save stages a version "Teams: 1 row added").
3. Editor (`applyGenericRepeat` path, pill, side panel) and console tab — browser pass.
4. Writer: plan schema, prompt, rows read out — `gen-markup.test.js`.

Each step is safe to ship alone: until step 4 nothing makes a list, so nothing changes for any site.

## Rules that stay

- An imported site (`imported-…`) shows its own copy and is never drawn from Content.
- A site changes only where it carries a mark; no existing site gets one by itself.
- One copy of the drawing rules: the server and the editor both read `rv-records.js`.
