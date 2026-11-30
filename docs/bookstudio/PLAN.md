# BOOKSTUDIO in EventSphere: agreed plan (26 Nov 2026)

**Source:** the owner's Google AI Studio export, `Downloads/remix-bookstudio.zip`.
- The owner's two briefs are in its `public/assets/aistudio/Paste_*` files.
- `PRD.md` is AI Studio's own handover note.

**What it becomes:** an independent product inside EventSphere at `/books`, an InDesign-style editor for coffee table books and reports.
- It uses EventSphere's sign-in, access settings, database, file storage and AI.
- **It is never linked to events.**

## Roles

Roles are fixed per person and set in Settings › Access.

| Books role | May do |
|---|---|
| **Designer** | everything |
| **Content editor** | everything except the design |
| none | Books is hidden, and the server refuses `/api/books/*` |

Rules that apply to every role:
- Admins act as Designers.
- Everyone with a Books role sees every book; books are not assigned to people.
- There is no sign-off or approval step. Both roles can export.

**Design (Designer only):**
- page setup: size, orientation, margins, gutter, bleed, safe area, binding, spine, print settings;
- master pages and page layouts;
- the design system: colours, fonts, text styles, type scale;
- templates: apply, save and edit;
- frames: create, delete, position, size, style, layers, lock and hide;
- photo effects (filters, rounded corners);
- infographic colours and fonts.

**Content (both roles):**
- add, delete or reorder pages (a new page is made from one of the book's layouts);
- text in frames;
- photos in frames: choose, replace, move and zoom inside the frame;
- infographic data, labels, titles and chart type;
- manuscript, captions, quotes and word counts;
- AI help with content.

**Text that doesn't fit:**
- For both roles, the frame gets a red outline and a "+N words don't fit" label.
- Fit is measured with the real loaded font, not an average letter width.
- The outline and label never appear in exports.
- The pre-export check lists every frame that still overflows.

## Enforcement (server side, fails closed)

- The browser never writes to the database directly; everything goes through `/api/books/*`. The server checks sign-in, the person's Books role and the request's design and content parts.
- A Content editor's request that contains any design change is refused whole, with a sentence saying why. Tests must prove this for every design field.
- **Two people editing the same frame:** each frame's content carries a revision number. A save based on an older revision is refused with the newer text, and the screen asks whether to keep yours or theirs. Nothing is lost silently.
- Each page shows who else currently has it open.
- Deleted pages can be restored from version history.

**Proposed data layout** (to be confirmed in Phase 1):
- `books/{bookId}` holds the name, status (active or archived), `createdBy`, the design part (dimensions, print settings, design system, masters and layouts) and a revision number.
- `books/{bookId}/pages/{pageId}` holds the order, the layout it was made from, the design part (frames: geometry and style) and the content part (one entry per frame, each with its own revision).
- `books/{bookId}/versions/{versionId}` holds snapshots.
- `books/{bookId}/log/{entryId}` records who changed what.
- Storage keeps uploads at `books/{bookId}/assets/…` and exports at `books/{bookId}/exports/…`. The bucket needs CORS so the browser can draw photos onto a canvas for exports.
- Each document stays under 1 MB, so large lists live in their own documents.

## What we keep and what we replace

**Keep:** the React editor and its engines (dimension, font, master page, text, infographic, preflight, auto-flow).

**Replace:**

| Part | Replaced by |
|---|---|
| `server.ts` | `functions/lib/api-books.js`, using `access-control.js` |
| `storageService.ts` and `firebase.ts` | an EventSphere API client that sends the sign-in token |
| `aiService.ts` and `gemini-4-hydrogen` | `functions/lib/claude.js` (`gemini.js` only if pictures are ever needed) |
| `exportEngine.ts` | a vector PDF: pdf-lib with fontkit, embedded fonts, TrimBox and BleedBox |
| `bookTemplates.ts` | distinct layouts (today it's one 7-page layout in 32 skins) |

**Remove:**
- `TopToolbar.tsx`;
- the shared `.bookstudio-data` file and `uploads/` folder on the server disk;
- every endpoint that is open without sign-in.

**Build:** the React bundle is built at release into `/books`. Check that App Hosting's build runs this step.

## Bugs found in the import (fix in Phase 1)

1. **Photo upload is broken.** The app sends the field `images` and reads `data.assets`; the server takes `files` and answers `files`.
2. **IDML import is broken.** The client reads `status` and `metadata`; the server answers `isNativeIndd` and `idml`.
3. **A second save of a custom template or font collection is refused.** Every save sends a new `createdAt` (`storageService.ts:399`, `:464`), and the rules require it to stay the same.
4. **Deleting a project leaves its `versions` behind.** The batch write also isn't split into chunks below 500.
5. **Every save also goes to one shared server file that anyone can read or delete.** A signed-in user with no cloud projects yet is shown that whole shared list.
6. **Overflow is estimated**, from 0.52 × the font size per letter.
7. **The PDF is JPEG pictures of the pages.** Its text isn't sharp and its fonts aren't embedded.

## Phases

Each phase is released and tested on its own.

1. **Bring in safely**
   - `/books` in the main menu, with EventSphere sign-in.
   - Books and photos stored in our database and file store.
   - AI moved to `claude.js`.
   - Bugs 1–5 fixed and the open endpoints removed.
   - *Test:* create a book from a template, design it, save it, reopen it, upload photos.
2. **Roles**
   - A Books role in Settings › Access.
   - The design and content parts split and enforced on the server.
   - Content editor view, conflict handling, who-is-here, page restore and the activity log.
3. **Content tools**
   - Manuscript import (Word, PDF, text), poured into existing frames without moving anything.
   - Word counts per page and chapter.
   - Overflow highlight measured with the real font.
   - Photo library with low-resolution warnings.
   - AI to shorten, fit and auto-flow, behind "Edit with AI | Edit myself".
4. **Print-ready PDF**
   - Vector text, embedded fonts, bleed, trim and crop marks, and spreads.
   - The pre-export check becomes a gate.
   - CMYK is marked as not supported, because a browser can't produce it.
5. **Real templates**
   - Distinct layouts with the brief's full page set (title, copyright, foreword, gallery, interview, quote, timeline, closing…), growing to 20.
   - Designers can save pages and spreads as templates.
6. **AI design help**
   - Upload a reference book (PDF, pictures or IDML); the design system it extracts goes to the Designer for approval.
   - Layout suggestions only ever apply with the Designer's yes.

## Standing rules that apply

- **QA writes to the production database and file store.** Use only qa- ids and qa collections (a books collection prefix, like `PEOPLE_COL_PREFIX`), and clean up afterwards.
- **AI is an option beside manual editing**, never a replacement ("Edit with AI | Edit myself").
- **The AI is locked to the book it's opened in.**
- **Every visible control works**, or is clearly marked as not available.
- **Wording:** never a bare "ET"; say "ETB2B".

## Phase 1: what was built (26 Nov 2026, branch books-phase1)

- **Address and sign-in**
  - `/books.html` opens the editor, signed in by `auth.js` like every page.
  - Admins see a **Books** link in the dashboard's main menu.
  - The server lets admins only into Books (`api-books.js` `booksRole`). Phase 2 replaces that with the Books role.
- **Server** (`functions/lib/api-books.js`, routed from `api.js`)
  - Every route checks the caller.
  - Books are stored as content-addressed parts, and a save is refused (409 'stale') when it is based on an old revision.
  - Photos are kept privately, with a display copy (2400 px), a print copy and a thumbnail, served from our own address.
  - Manuscripts can be Word (each paragraph a section, headings from Word's styles), RTF, CSV, text, or a PDF read in the browser by `pdf-reader.js`.
  - IDML gives the page size, columns, margins, fonts and colours (CMYK included).
  - Fonts: the whole Google Fonts list from fonts.google.com's own list, kept a day.
  - Versions are kept gzipped in the bucket; saved templates belong to the team, font collections to each person.
- **AI** (`functions/lib/books-ai.js`)
  - The export's seven steps run through `llm.js`: Claude, with Gemini as the fallback.
  - Each step has its own model profile and a per-person rate limit.
  - Every answer is cleaned before it is used: Auto-Flow keeps only frames the book has, and template picks come only from the lists sent.
  - Copy-writing steps are told never to invent facts or figures.
  - AI use is counted against the open book.
- **Editor** (`books-app/` → `books/`)
  - No Firebase client.
  - Every call goes through `services/api.ts`.
  - The dashboard reads book summaries; a book is loaded whole when opened.
  - One save at a time per book.
  - A refused save shows "Reload the latest" and "Keep mine as a copy".
  - Undo and redo are autosaved.
  - Leaving with unsaved changes asks first.
  - Exports draw each photo's print copy.
  - The sample photos give their true sizes, and the infographics no longer write a made-up source line.
- **Bugs from the export, fixed**
  1. Photo upload.
  2. IDML import, which also missed fonts and CMYK colours.
  3. Saving a template or font collection again.
  4. Deleted books' versions: books are now kept and marked deleted.
  5. The open shared file.
  6. Not fixed: overflow is still estimated. It moves to Phase 3.

  Also fixed:
  - RTF came back empty;
  - Word paragraphs were run together;
  - the full Google Fonts list was never actually loaded;
  - the sample photos were served from a path the build never made;
  - undo and redo were not saved.
- **Tests**
  - `functions/lib/api-books.test.js` (99 checks).
  - `functions/lib/books-build.test.js` (17 checks), which also fails when `books/` was not rebuilt after a source change. To rebuild, run `cd books-app && npm install && npm run build`.

## Phase 2: what was built (27 Nov 2026, branch books-phase2)

- **Roles**
  - Settings › Access gives each person a Books role: Designer, Content editor, or none (the default). Admins are always Designers.
  - The role is the member field `books` (`access-control.js`), passed through by `api-access.js`.
  - Every `/api/books/` route needs only "viewer" from EventSphere's own roles; the Books role decides.
  - The Books menu link shows to anyone with a Books role.
- **The rule** (`functions/lib/book-rules.js`, one copy for the server and the editor)
  - `designChanges(before, after)` lists every design change in plain words; anything not named as content is design.
  - A new page must share a layout's settings (a page's, or a master's) and copy the book's own frames.
  - `mergeBooks` and `resolveConflicts` do a three-way merge: an edit is never dropped silently, and the save time never asks.
- **Server**
  - Content editors use only an allow-list of routes; anything else is 403 `designer-only`.
  - A Content editor's save that changes the design is 403 `design-only` with the reasons, and nothing is written. So is a new book, or a status change.
  - New routes: `presence` (others in the book within 70 s), `trash` and `restore-page` (deleted pages kept, restored at their position), `log` (activity; a person's saves within 10 minutes fold into one line).
- **Editor**
  - Content editors get a "Content editor" tag and lose the design controls (frame tools, Elements and Masters tabs, geometry, styles, swatches, align, page setup, design system, typography, templates, IDML, Restore version).
  - A guard refuses any design change before it is applied.
  - A stale save is merged with the newest copy. With no conflicts it is saved with "Merged with …"; with conflicts a dialog asks mine or theirs for each item.
  - "Also here" chips, and initials on page thumbnails.
  - Deleted pages and Activity tabs in Version history.
  - Overflowing text gets a red dashed outline with "+N words don't fit", never in exports.
  - All text is at least 11 px.
- **Known limits**
  - Nothing yet clears old deleted pages or presence records.
  - A Content editor's merge fails when they added a page while a Designer changed that layout: the dialog offers only "Open the newest saved copy".
  - New pages are checked frame by frame: a Content editor may combine the book's own frames on a new page.

## Phase 3 and premium templates: what was built (27 Nov 2026, branch books-phase3)

- **Text measured with the real font** (`engines/textMeasure.ts`, `textEngine.ts`)
  - A hidden canvas measures with the loaded Google font. The layout matches the canvas: columns, insets, leading, paragraph gaps, letter spacing, capitals, and breaks after hyphens and dashes.
  - It is re-measured when fonts load (`useFontsVersion`).
  - Checked against Chrome on 1,200 random frames: whether text fits matched on all of them.
  - `fitTextToFrame` and `frameCapacityWords` are shared with the pour.
- **Overflow box**
  - Designers: Shrink to fit (never below the approved minimum), Tighten spacing, Make the frame taller.
  - Both roles: Continue on the next page, Shorten with ETB2B AI, Edit myself.
- **"Edit with AI | Edit myself"** on text frames
  - Shorten to fit, grammar, clearer, or a free request, from the new AI step `edit-text` (both roles).
  - Answers are suggestions: Apply is undoable, Discard drops them.
- **Word Counts panel:** pages, spreads and chapters; text that doesn't fit, empty frames, template sample words, unplaced manuscript. It never appears in exports.
- **Pour manuscript into frames** (`engines/pourEngine.ts`, no AI)
  - Fills frames in reading order, matching kinds, only up to what fits.
  - Never moves frames, and never overwrites real words unless asked.
  - Can add pages from a layout.
  - Shows a preview, then applies as one undoable step.
- **New page layout picker:** master pages and "A copy of page N" for both roles; an empty page for Designers only.
- **Photo resolution badges:** Too low under 150 ppi, Low 150–249, Fair 250–299, Good 300+. Zoom is counted, and the pre-export check agrees.
- **Charts** now fill their frame on the canvas (they showed oversized before).
- **Five Premium Editorial templates** (`data/premiumTemplates.ts`), first in the template library:
  - Awards Annual
  - Leadership Conversations
  - Legacy Monograph
  - Architecture & Place
  - Impact Report

  Each has 16–18 pages, 4–5 own master pages, its own size, type and palette. Portrait and drawing frames are placeholders. Sample figures are marked. Five more sample photos are in `books/samples/`.
- **Tests:**
  - `books-text` (68)
  - `books-pour` (49)
  - `books-templates` (224)
  - `api-books` (250)
  - `books-build` (39)
- **Later:**
  - `exportEngine.ts` still draws text its own way (no letter spacing, breaks only at spaces). Phase 4's vector PDF should draw from `textEngine`'s layout.
  - Small portrait placeholders cut their label short.

## Phase 4: what was built (27 Nov 2026, branch books-phase4)

- **Vector PDF** (`engines/pdfEngine.ts`, `engines/pdf/*`)
  - **Text:** each line comes from `textEngine.layoutTextLines`, the editor's own layout (checked against Chrome on about 2,000 random frames: within 0.24 mm per word). It is real, selectable text with kerning, letter spacing (Tc) and justified words placed one by one.
  - **Fonts:** Google fonts are embedded as subsets, from the new server route `GET /api/books/font-file`. That route serves only families in the Google Fonts list, downloads only from fonts.gstatic.com, and is cached in memory and in the bucket. The engine works around a fontkit 1.1.1 subsetting bug.
    - Print mode refuses a font it can't embed (`PdfFontError`); review mode uses Helvetica and warns.
  - **Photos:** from their print copies, placed exactly as the canvas places them (`imagePlacement`), clipped, filtered, and downsized to the target ppi.
  - **Charts:** the canvas's own SVG compiled to vectors.
  - **Page geometry:**
    - Print: MediaBox = trim + bleed + 12 mm slug; TrimBox and BleedBox set.
    - Crop and bleed marks, registration targets and a slug line ("Book · Page N · date · RGB") sit outside the bleed.
    - Review: trim only.
    - Spreads and page ranges.
  - A streaming writer keeps memory flat: a 150-page photo book exported in 20 s with a 15 MB JS heap.
- **Export dialog** (`ExportPreflightModal.tsx`, `engines/exportGate.ts`)
  - Choices: Print-ready PDF, Review PDF, page and spread images, backup.
  - **The gate:** problems block a print-ready PDF ("Fix N problems to export"): missing photos (template placeholders included), fonts that can't load, text that doesn't fit, unprintable sizes. Warnings need one tick; an odd page count is a warning. Review PDFs and images are never blocked.
  - **During and after export:** a progress bar with Cancel; a summary of pages, size, fonts, photos below the target and warnings; file names "<Book> – print-ready.pdf" / "– review.pdf". One line says the PDF is RGB.
- **Page and spread images:** text and photos drawn exactly as the screen (`layoutTextLines`, `imagePlacement`).
- **Fixes:**
  - the Word Counts drawer fits its columns;
  - "Also here" truncates instead of overlapping;
  - a book opens fitted, wide spreads included;
  - Ctrl/Cmd+E opens Export;
  - the pour treats one-word template headings as placeholders;
  - ovals are drawn as ovals.
- **Tests:**
  - `books-pdf` (78)
  - `books-export` (48)
  - `api-books` (266)
  - `books-pour` (59)
  - `books-build` (55)
- **Later:**
  - Load the PDF code only when exporting (`app.js` is 2.5 MB, about 850 KB gzipped).
  - Set fonts' optical size explicitly in the canvas and the measure.
  - Chrome breaks "2019-2020" after the hyphen, which `piecesOf` does not.

## Phase 5: what was built (30 Nov 2026, branch books-phase5)

- **20 distinct premium templates** in the brief's four groups. Each has its own size, grid, font pairing, palette and one memorable move, 16–18 pages and 4–5 master pages. The shared test checks that no two share a size, pairing, palette or grid. Every text frame fits with the real fonts (checked in Chrome).
  - **Luxury & Premium Editorial** (`data/templates/luxury.ts`):
    - Luxury Lifestyle: capsule windows
    - Corporate Coffee Table: a cobalt horizon line
    - Minimal Editorial: small photos, one bleed
    - Brand Anniversary: a champagne keyline
    - Fashion & Photography: huge cerise look numbers
  - **Architecture & Interior Design:**
    - Architecture & Place (Phase 3)
    - Rooms & Materials: material swatch rails
    - The Residences: an architect's title block on every page
    - District Plan: atlas grid squares
    - Ground Works: one ±0.00 level line
  - **Corporate & Institutional:**
    - Awards Annual, Leadership Conversations, Legacy Monograph and Impact Report (Phase 3)
    - Anniversary Volume: claret era seals
  - **Art, Culture & Heritage** (`data/templates/heritage.ts`):
    - Artist Monograph: a picture rail
    - Living Heritage: a natural-dye colour card, with Devanagari-ready labels
    - Destination Journeys: a route line
    - Exhibition Catalogue: petrol-blue plinths
    - Documentary History: archive colour and scale strips
  - **Shared kit:** `data/templates/kit.ts` holds the frame helpers, sample photos and spec type; `premiumTemplates.ts` lists the groups.
  - **Photos:** subjects the 10 sample photos don't cover (fashion, artworks, objects, documents, maps, people) use labelled, tinted placeholder frames. The craftsman photo is only ever cropped to the vessels.
- **Template library** (`TemplateLibraryModal.tsx`, `engines/templateLibrary.ts`)
  - The four groups in the brief's order, then My Templates, then the 32 basic layouts, collapsed.
  - Search, filters (category, shape and size, pages), tag chips.
  - Favourites and Recently used (8), per person, through `GET/PUT /api/books/prefs`.
  - A full-screen preview with prev/next, arrow keys and a spread strip.
- **Save as template (Designers)**
  - Page, spread or whole book (with masters, design system, size and print settings), with name, category (or a new one), description and tags. The 900 KB limit is checked.
  - My Templates: Insert (a page or spread after the current page, one undo step), Use (a new book), rename, category, duplicate, delete, and "Saved by … on …".
  - Content editors browse read-only.
- **Tests:**
  - `books-templates` (845)
  - `books-templates-luxury` (132)
  - `books-templates-place` (116)
  - `books-templates-heritage` (203)
  - `books-library` (59)
  - `api-books` (280)

## Phase 6: what was built (30 Nov 2026, branch books-phase6)

- **Match a reference design** (Layout menu, Designer; `MatchReferenceModal.tsx`, `engines/designSystemApply.ts`)
  - **Source:** the book's own approved reference, or new reference pages (JPG, PNG, PDF or IDML) read by ETB2B AI.
  - **Review** (also used when creating a new book from a reference): editable colours (picker and hex), the six type roles in their real fonts with sizes, the page size, margins, columns, gutter and baseline with a grid drawing, and the AI's notes as lists.
  - **"What will change",** a tick box per part:
    - colour pairs (text, fills, lines, backgrounds, charts);
    - font pairs by role (sizes, weights and frames kept);
    - margins and grid, and page size (off by default, using the book's resize strategy).
  - **Apply:** one undoable change that never touches words, photos or chart data. Chart bars keep their own colours, because they are content.
- **Suggest layouts for this page** (Layout menu, Designer; `LayoutSuggestionsModal.tsx`, `engines/layoutSuggest.ts`; AI step `suggest-layouts`, Designer-only on the server)
  - Up to 3 arrangements of the page's own frames (positions and sizes only), with Now and Suggested previews, a rationale, and checks: margins (by page side), the column grid within 1 mm, text still fits, no new overlaps, locked frames unmoved.
  - Apply only when a card has no problems; one undoable change.
- **Design check** (Window menu, both roles; `DesignCheckPanel.tsx`, `engines/designCheck.ts`, no AI)
  - **Checks:** fonts outside the design system, sizes a hair off the scale, body sizes that drift between pages, colours off the palette, near-miss colours (ΔE ≤ 5), edges under 2 mm off margins or columns, frames under 3 mm from their master's place, running heads and page numbers differing from their master, uneven gaps.
  - **What it leaves alone:** anything that looks intentional (covers, full-bleed, rotated or locked frames, large deliberate differences).
  - **Fixes:** each finding has "Go to"; Designers get fixes and "Fix all of this kind", each one undoable step. A 300-page book is checked in about 36 ms.
- **Tests:**
  - `books-reference` (70)
  - `books-layout` (32)
  - `books-designcheck` (118)
  - `api-books` (291)
  - `llm` (154)
  - the full suite: 254 files

## After Phase 6: page turn, Books only, reference designs up to 500 MB (30 Nov 2026)

- **Page turn** (owner: "add an effect of turning the pages"):
  - `PageTurn.tsx`, `engines/pageTurn.ts`; BookCanvas `FrameArt`/`CleanPage` draw the leaf exactly as the canvas does.
  - Spread view: a 650 ms leaf about the spine, with shading. Covers and a lone last page turn alone while the book slides to centre.
  - Jumps: one 350 ms turn. Single view: a 250 ms slide. Reduced motion: a 120 ms fade.
  - Never on edits, autosave, zoom, a view-mode or book change, or a page-order change.
  - Preview now moves between spreads with Previous / Next below the book and the keys (arrows, Page Up/Down, Space, Home, End). The editor uses Page Up/Down.
- **Books only** (owner: "after login screen should be book page directly"):
  - Role `books` (rank 0, needs Designer or Content editor), in Settings › Access.
  - The gate sends every other CMS page to /books.html. Every other /api route answers 403 `books-only`. Draft previews are closed to anyone below Viewer.
  - The Books dashboard shows a welcome, the role in a sentence, In progress and Archived counts, and "Your last edits".
- **Reference designs up to 500 MB** (owner: "should be with a max limit of 500mb"):
  - Hosting takes 32 MB per request, so nothing large goes whole.
  - A PDF over 18 MB is read in the browser in parts (pdf-reader.js `openFile`); 8 pages spread across it go to ETB2B AI as pictures.
  - A large IDML is cut down to what the server reads; an .indd sends only its first bytes.
  - At most 16 pictures (books-ai.js `MAX_REF_IMAGES`, gemini.js `MAX_IMAGES`).
- QA kit: p7-*.js (combined) and p8 (the fixes); tests books-pageturn, books-only, books-reference-large.

## Design team feedback (30 Nov): PDF reference

"PDF reference fix": a PDF of an existing book is uploaded so ETB2B AI reads its design (Import Reference Design, and Layout › Match a reference design; Designers only, as before). ETB2B AI used to guess the page size, fonts and colours from pictures, and a long PDF of 18 MB or less was sent whole, which Claude cannot take (about 100 pages a request), so the person saw "ETB2B AI could not answer".

- **Measured from the PDF itself** (`engines/pdfMeasure.ts`, run by `engines/referencePages.ts readReferencePdf` with EventSphere's PDF reader):
  - **Page size** in mm from each page's boxes: the TrimBox when the PDF sets one, else the CropBox or MediaBox, and the review says which. PDF.js does not give the TrimBox, so the page dictionaries are read from the file (also inside compressed object streams; for a file over 24 MB only where PDF.js itself read).
  - **Spreads:** pages twice as wide as the single pages, or wide pages where a portrait book is likely, are read as spreads: one page (half) is reported, with "Read as spreads: each page is half". Landscape pages that may be spreads are kept whole, with "Use half the width" in the review.
  - **Fonts:** the real names of the fonts the text is set in (subset tag taken off), how much text each sets and at which sizes, each mapped to the nearest Google font with the reason: the same family when it is a Google font (the server's whole Google Fonts list), else a known equal (Minion → Crimson Pro, Helvetica → Inter, Futura → Jost…), else the closest by style.
  - **Colours:** the main flat colours of the drawn pages (white paper, soft edges of type and photo grain left out) as #RRGGBB.
  - Best-effort: a scan, an encrypted file or a page that cannot be drawn says what was not read and never stops the upload.
- **Long PDFs are never sent whole:** a PDF of more than 20 pages, however small, is read as 8 pages spread across it. A short, small PDF still goes whole and now shows a thumbnail of its first page.
- **ETB2B AI is told the measured facts** (`books-ai.js` analyze-template): the page size and its box, the spread finding, the fonts by their PDF names with the Google font to use, and the colours, with the rule to use them and not guess. Every field is checked on the server; the answer's shape is unchanged.
- **The review** fills in the measured page size and fonts and marks them "Measured from the PDF". It also lists the fonts in the PDF (names, Google font, sizes, share, reason) and the sampled colours (with "Add to the swatches"), and offers the measured size back when it has been changed. IDML facts flow as before.
- **Out of scope:** rebuilding the reference's layouts as master pages (the master pages ETB2B AI suggests are still described in words).
- **Tests:**
  - `books-reference-measure` (65): real PDF.js on PDFs made with pdf-lib;
  - `books-reference-large` (41), `books-reference` (70), `api-books` (291), `llm` (154), `doc-pictures` (143), `readable-text` (13).

## Design team feedback (30 Nov): snap, zoom/scroll, undo (branch fb-canvas-move)

The design team (InDesign users) asked for "Smart Snap" and "Canvas zoom and scroll". Undo for canvas gestures was fixed at the same time.

- **Smart Snap** (`engines/snap.ts`, wired in `BookCanvas.tsx`)
  - **When:** while moving a frame, a selection or a group (they move and snap as one box), while resizing (only the edges being dragged), and while drawing a new frame (its corners).
  - **Targets:**
    - the margins as they fall on the page (inner and outer by left- or right-hand page, from `layoutSuggest.pageGrid`; the margin guides are now drawn from it too, so single view shows a right-hand page's margins the right way round);
    - every column edge;
    - the trim and the bleed;
    - the page's centre lines;
    - other visible frames' edges and centres, on this page and on the facing page (spread view), turned frames by their turned box;
    - equal spacing (as far from a neighbour as it is from the next, or halfway between two);
    - the baseline grid from the top margin, only with Snap to Grid on.
  - **How:** left, centre and right (top, middle, bottom) are all tried. The nearest target within 6 screen pixels wins, so the reach in mm follows the zoom. Cmd/Ctrl held while dragging places the frame freely. A press that moves under 3 px is a click and never moves a frame.
  - **Smart guides:** magenta lines spanning only the aligned frames (a few mm past the frame for a page guide), with equal gaps marked in green. Nothing crosses the whole page.
  - **Switches:** View › Smart Guides and View › Snap to Grid (ticked), the same switches as the canvas strip's.
- **Zoom and scroll** (`engines/zoom.ts`; `BookCanvas.tsx` viewport; `App.tsx` zoom state and the "Canvas keys" block; `InDesignControlBar.tsx`; `CanvasRulers.tsx`)
  - **Scale:** 100% is real size (96 px to the inch). InDesign's steps run 25–800% (range 10–800%), plus Fit Page and Fit Spread. The zoom box in the bar takes a typed percentage.
  - **Scrolling:** the canvas scrolls a stage sized to the spread plus a pasteboard. The stage is centred while it is smaller than the window and never clipped, so every part of a zoomed spread can be reached.
  - **Pan:** Space + drag, the Hand tool or the middle button all scroll the canvas, with no transform and no lag. Space does nothing in Preview (it turns the page there) or while typing.
  - **Zoom about the pointer:** Cmd/Ctrl + wheel and a trackpad pinch keep the spot under the pointer fixed, and the browser's own zoom is stopped. A plain wheel scrolls.
  - **Shortcuts** (only with Cmd/Ctrl; the View menu shows them): = zooms in, − zooms out, 0 is Fit Page, Alt + 0 is Fit Spread, 1 is Actual Size.
  - **Fitting:** opening a book still fits it. Fit Page brings the page being worked on to the middle.
  - **Pinned:** the rulers, the canvas strip and the HUD stay put while the canvas scrolls. Each page's ruler counts from its own trim, follows scroll and zoom, and the spine is numbered once.
- **Undo per gesture** (`engines/gestureHistory.ts`; `App.tsx` `commitProjectUpdate(…, false, true)` and `handleGestureEnd`; BookCanvas `onGestureEnd`)
  - Each of these is ONE undo step: a drag, a resize, a turn, moving a photo in its frame, drawing a frame, a typing session (ended by blur or Esc), and a burst of arrow-key nudges (450 ms after the keys are let go).
  - A gesture that changed nothing records nothing.
  - Undo during an unfinished burst takes the burst back. A merge rebases the gesture's base like the undo stack.
- **Tests:**
  - `books-snap` (50)
  - `books-zoom` (32)
  - `books-build` 6.13–6.14 updated for the new scale
  - `books-pageturn`, `books-text`, `books-templates`, `books-pour` and `readable-text` unchanged and passing

## Design team feedback (30 Nov): Data Flow

"Data Flow is not working properly." Fixed on branch `fb-dataflow`; the browser QA's eight findings fixed on branch `fb-dataflow2` (see "Browser QA" at the end of this section).

- **Auto-Flow Data** (toolbar, both roles; `AiAutoFlowModal.tsx`, `engines/autoFlowEngine.ts`, AI step `auto-flow-data`)
  - **By reference ("Keep my exact words", the default):** the text goes as numbered blocks (`blocks: [{ id: 'b1', kind, words, text }]`: paragraphs, with headings, subheadings, captions and quotes marked by the manuscript import's own rules; a paragraph over 180 words in parts at sentence ends, marked `cont`). ETB2B AI answers block ids only (`textUpdates: [{ pageId, elementId, blockIds }]`, a photo's `captionBlockId`, a new page's `blockIds`, `titleBlockId`) and never writes the words; the editor puts each block's own words in, exactly. Unticked, ETB2B AI may tighten or rewrite and writes the words back, about 3,000 words a pass.
  - **Photos:** by default no photo changes (it used to blank every photo, covers included). "Take out the photos it names" empties only the frames ETB2B AI named, the photo and its library link together. A caption is placed only when the text itself has one, into a free caption frame beside the photo on the same page (never a cover, title or contents page).
  - **Manuscript:** the book's sections and chapters stay. Each frame Auto-Flow fills is linked to a section made from its words, in its page's chapter. Body text that runs on across frames is one section. Sample words and running heads never become manuscript.
  - **New pages:**
    - go before the back cover and the back matter before it, two at a time in a book of facing pages;
    - are copies of the book's own plain body-text pages, the one holding most body text first (never an opener, the foreword, a timeline, a chart page, a gallery, the covers, title, copyright, contents or back matter), with their master links;
    - their running heads say the chapter they are in (the page before them), not the copied page's;
    - have every text frame filled or emptied. A heading with no heading frame opens the body text.
    - An odd count gets a quiet extra page (running head and page number only).
  - **Never sent or written:** running heads, headers, footers and page numbers.
  - **Markdown:** taken off by the server, with the cleaner edit-text uses (`plainWords`): emphasis, heading marks and "- ", "* ", "+ " list markers ("•" and numbered lists in the text stay).
  - **What is sent:** the book's frames as whole pages up to 110,000 characters, never cut into broken JSON, and the model is told when pages were left out. One pass takes about 12,000 words by reference (ended with a whole paragraph), about 3,000 when ETB2B AI may rewrite; the preview says so first.
  - **The preview, before Apply:**
    - the words given compared with the words placed ("N words not placed", kept as a "Not placed by Auto-Flow" section); by reference exactly the blocks not placed;
    - every changed text frame measured with the real fonts, overflows listed;
    - photos, new pages and charts.
  - **Apply:** one undoable change, and a Content editor's flow is checked by the shared rules first. Upload takes Word, RTF and PDF through the manuscript import, as well as text.
- **Master pages** (`engines/masterPageEngine.ts`): applying or editing a master updates only the design of its frames on each page.
  - Words, manuscript links, photos (with crop and focal point) and chart data stay, and frames keep their ids. Re-applying or changing the background never wipes or duplicates anything, for either role.
  - Changing a page's master moves its own content into the new master's frames of the same kind.
  - A frame taken off a page is not put back by a master edit.
  - Blank books' unlinked copies are matched by id.
- **Pour manuscript** (`engines/pourEngine.ts`)
  - Only the book's body is poured into: the start page, then the body pages after it. Covers, the title, copyright and contents pages, the back matter and the back cover are passed by, and so are running heads, page numbers and barcode, publisher and credit frames.
  - Heading and body frames it passes over lose their sample words.
  - A subheading takes the next free heading frame only when no free body frame comes first; otherwise it is set as its own paragraph in the body text.
  - Pages are added two at a time, after the facing page of a left-hand page but never after the back matter or the back cover, and "Page N" labels are renumbered. The layout offered for them is the plain text page holding most body text, never an opener, timeline or chart page.
- **Continue on the next page** (`engines/flowTools.ts`): one change (one Undo, one save) for both roles. The editor goes to that page with the frame selected and says "The rest (N words) now continues on page X…" in its notice.
  - The rest goes into the next page's empty frame of the same kind.
  - Otherwise a pair of pages goes in: the same frame with the rest, then an empty one, which the next continue fills.
- **Manuscript import**
  - **Word:** Title and Heading 1 → heading, Heading 2 and below → subheading, Caption → caption, list items one per line.
  - **Plain text:** captions guessed by their opening words ("Plate 4", "Fig. 2"); a short line between body paragraphs → subheading.
  - **PDF** (`engines/manuscriptText.ts`): paragraphs from the page's own line spacing and first-line indents (PDF.js's empty end-of-line items are never lines); repeated running heads and page numbers dropped; a paragraph over a page break joined.
  - The kinds and the paragraph cutting are one copy for the server and the editor: `functions/lib/book-manuscript.js` (counted in `books-app/source-hash.cjs`).
- **Put into a frame on this page:** the page open on the canvas by default, never a running head or page number, and a question before anyone's words are replaced, with a warning when the words don't fit.
- **Chart data** (`ChartDataRows.tsx`)
  - A note when a chart type draws fewer rows than it has (gauges and SWOT 4, maps 5, pillars 3).
  - Labels cut with "…".
  - Paste a table copied from a spreadsheet, or CSV. The third column is a unit only when its header says so (unit, units, measure) or every cell is a short unit ("%", "kg", "₹ cr"); otherwise a note.
  - Each row is one change, saved when the row is left.
- **Tests:**
  - `books-dataflow` (100: a real template book with fixed AI plans; the browser QA's fixes on the QA's own books)
  - `books-pour` (66, pairs; only the body)
  - `books-text` (68)
  - `books-build` (70)
  - `api-books` (291), `llm` (156)
  - the full suite: only `books-build` 1.1 fails until `books/` is rebuilt
- **Browser QA (30 Nov), branch `fb-dataflow2`:**
  - **B3 (high), Auto-Flow timed out:** 2,281 words into an 18-page Legacy Monograph, `ai-timeout` at 200 s with ETB2B AI writing every word back. Now by reference (above): the server (`books-ai.js` `flowByReferencePrompt`, `cleanByReference`) keeps only block ids it was sent and frames it listed, each block in one place (the first in reading order), a frame's blocks in the order of the text. `lib/llm.js`: `books-auto-flow` 8,000 output tokens (by reference), `books-auto-flow-text` 16,000 (rewriting); both 200 s, plain mode. Measured on the Legacy Monograph (`books-dataflow` 8.7 checks it stays under 8,000): a full answer for 12,000 words (125 blocks) is about 3,600 tokens where writing the words back was about 28,000; for 2,300 words (24 blocks) about 1,600 where it was about 6,300. The request for 12,000 words is about 108,000 characters (the text and the frames), far inside the server's 30 MB and 150,000-character text limits. A time-out says: "ETB2B AI took too long to place this much text, and nothing in the book was changed. Flow fewer words at a time…".
  - **B1 (high), the pour wrote non-body pages and added pages after the back cover:** fixed as above (`isBodyPage`, `insertionIndex` shared with Auto-Flow, `isPourableFrame`, `suggestedLayout`). The preview warns when the start page chosen is not body text; the start offered is the first body page.
  - **B2 (high), a PDF came in one line per paragraph:** fixed as above; tested with the real PDF.js on a 3-page pdf-lib PDF of 14 paragraphs.
  - **B4 (medium), captions in the wrong frames:** as above.
  - **B5 (low), a Markdown bullet survived:** list markers taken off.
  - **B6 (low), a note became a chart unit:** as above.
  - **B7 (low), the "Continue on the next page" message was never seen:** as above.
  - **B8 (low), new pages from openers and timelines, wrong running heads:** as above; "1 photo frame on them wait for photos" reads "One photo frame on them is waiting for a photo".
  - **Known gaps:** a new page's own design (an era marker drawn at the copied page's place on the timeline) stays the copied page's; the running head's words follow the chapter. The "Not placed" text is one section (its headings re-read as headings when it is flowed or imported again).

## Design team feedback (30 Nov): placeholders, layers, text editor

The design team (InDesign users) asked for three things: "no text in image placeholder", "each element can be overlap and reorder of the layers" and "text editor should appear same as preview while editing". Branch `fb-canvas-frames`.

- **Empty photo frames** (`BookCanvas.tsx` FrameArt, `PagePreview.tsx`)
  - On the page: a thin edge and a cross, as InDesign draws one. No words, no label box and no fill, so the tint under it shows, as it prints.
  - The frame's name (and its photo brief) is only in the tooltip and the Layers panel.
  - Preview (W), the turning leaf (CleanPage, FrameArt's new `preview` input), the template previews and the exports draw nothing at all.
  - A photo still drops onto it.
- **Overlap and layer order** (`engines/layerOrder.ts`)
  - Frames overlap freely. A selected frame keeps its own layer: its outline and handles are drawn in an overlay above every frame (the handles still resize and rotate), so selecting never lifts it.
  - **Arrange:** Bring to Front (Shift+Cmd/Ctrl+]), Bring Forward (Cmd/Ctrl+]), Send Backward (Cmd/Ctrl+[), Send to Back (Shift+Cmd/Ctrl+[). They are in the Object menu, the keys and a new right-click menu on a frame (`FrameContextMenu.tsx`), which also holds Edit text, Duplicate, Delete, Lock or Unlock, Hide, Group and Ungroup.
  - Arrange works on every selected frame at once. A group's frames always move as one and stay together in the order.
  - **Layers panel:** drag a row to a new place (top = front), with a gold drop line. The ▲/▼ arrows step past the next frame or group.
  - **Select behind:** Cmd/Ctrl+click selects the next frame under the pointer, round and round (for both roles: it only selects).
  - After any change the page's layers are numbered 1..N again. Each change is one undo step, and none when nothing moves.
  - Designer only: for a Content editor, Arrange and the frame actions are shown off with the reason in one line, and the drag is off. The shared rules (`book-rules.js`, "layer order") and the server refuse it anyway.
- **Typing looks like the page** (`engines/frameText.ts`, `TextFrameEditor.tsx`)
  - One way of drawing a frame's words, shared by the page, Preview, the turning leaf, the template previews and the editor: font, size, weight, style, leading, tracking, colour, alignment, columns and gap, inset, vertical alignment, text rendering and wrapping.
  - Each paragraph is a block. Every paragraph after the first opens with its empty line, drawn by the stylesheet (`index.css`, `.bs-frame-text`), plus the Paragraph Gap.
  - The editor types into that same element, in the same place (a contentEditable, no textarea). Lines break exactly where they break on the page; headless check: pixel-identical for a two-column, middle-aligned, justified, paragraph-spaced frame and for a turned italic one.
  - Words past the frame are clipped as drawn (the red outline says so), never scrolled; the browser's break-word on editable text is switched off.
  - **Keys:** Enter is a new paragraph (an empty line in the words); Shift+Enter is a line break. Paste is plain text only; bold and italic are refused. Undo and redo while typing are the browser's own, and the editor's other keys never reach the shortcuts (Save and Export still work).
  - Escape, clicking away or Tab ends the typing: one undo step, through `onGestureEnd` from the canvas undo branch.
  - **Words mapped back exactly:** words not typed over keep every character (whitespace the page does not show included); unchanged words give the identical string.
  - **Ways in:** double-click, the A tool, the T tool on a text frame (the caret goes where clicked, never a new frame over it), "Edit myself" in Properties (opens the words on the page, caret after the last word; the panel's box stays as a second way) and the right-click menu's Edit text.
  - A Content editor types words exactly as before: the words only, never a style or the master link.
- **Tests:**
  - `books-frames` (53): placeholders, layer order (single, several, groups, 1..N, no-op, the drag, the keys, Content editor refused by the shared rules), select-behind, the selection never lifting a frame, the editor's round-trip and one style builder, and the wiring.
  - `books-pageturn`, `books-text` and `books-build` source checks follow the drawing into `engines/frameText.ts`.
  - The full suite passes.

### QA fixes to the canvas work (30 Nov, branch fb-canvas2)

Browser QA of the two canvas branches found these; each is fixed and tested.

- **Words that don't fit now show exactly what the PDF prints** (`engines/frameText.ts`, `textEngine.drawnTextFill`)
  - Before: an overflowing two-column frame balanced its columns over the whole text, so column 2 started far past where column 1 ended (47 words never shown on page 12 of Legacy Monograph). A middle- or bottom-aligned overflowing frame lost its first lines at the top.
  - Now the block is the frame's height, laid from the top, its columns filled one after another (no orphan or widow rule), exactly as the fit and the PDF lay them. The lines that don't fit go to a column past the frame, which is never drawn. Text that fits is drawn as before (balanced, top, middle or bottom).
  - Vertical alignment is "safe", so a block taller than the frame always keeps its first line.
  - The same style is used while typing, in Preview, on the turning leaf and in the template previews (which now draw again once the font arrives).
  - Typing never scrolls the canvas to words that are not drawn. Zoomed in, the canvas still follows the caret through the words that are drawn.
- **Keys while typing** (`TextFrameEditor.tsx`, `layerOrder.handleArrangeKey`)
  - Cmd/Ctrl + = − 0 1 zoom the canvas while typing, as in InDesign; the browser never zooms the page.
  - Cmd/Ctrl + [ and ] do nothing while typing or in a Properties box (no Arrange), and never go Back or Forward.
- **Master pages keep the page's stacking** (`masterPageEngine.ts`)
  - Re-applying or editing a master no longer takes each frame's layer back from the master, which had undone a Bring to Front and left two frames on one layer.
  - Frames already on the page keep their order. A master frame new to the page goes where the master has it (just in front of the master frame below it). Layers are numbered 1..N.
- **Smaller fixes**
  - Ungroup with one member selected ungroups its whole group. No group of one is left after Ungroup, Group, Delete, Duplicate, Paste or a master change, and the Layers panel no longer marks a lone frame "· grp".
  - Menu keys show ⌘ ⇧ ⌥ on a Mac and Ctrl, Shift, Alt elsewhere. One helper (`engines/keyLabels.ts`) serves every menu, the frame menu and the Undo, Redo and Save tooltips.
  - A right-click on a resize or rotate handle opens the frame menu (a thin rule's handles cover its middle).
  - A spread's page captions each stay within their own page, shortened with an ellipsis, and apart at the spine.
- **Tests:**
  - `books-frames` (80, section 7): the fill decision matches the PDF's for 300 random frames; the style for words that don't fit; the keys; master re-apply and edit on Legacy Monograph's essay page; groups; key labels; handles; captions.
  - Headless (the real BookCanvas, TextFrameEditor and the review PDF made by `pdfEngine` and read back with pdf.js): the canvas and the PDF show the same words per column for top-, middle- and bottom-aligned overflowing frames, drawn and while typing, and nothing scrolls. The zoom and bracket keys report the browser default prevented. Also checked: the frame menu from a rule's handle, Mac and Windows labels, Ungroup and captions at 30–100%.
  - The full suite passes, apart from `books-build` 1.1 until `books/` is rebuilt.

### Browser re-test fixes before release (30 Nov 2026)
- **Auto-Flow by reference, measured live:** 2,281 words in 55 s (7.8k output tokens) and 8,309 words in 46 s. Every placed frame matched the source character for character.
- **Closing pages:** the back matter and the back cover are no longer offered to fill (`extractLayoutSchemaForAutoFlow`, via `insertionIndex`). Added pages go in before them, so words written there would print after the later chapters.
- **Captions:** a caption block goes only into a caption frame; otherwise it stays not placed.
- **Answer limit:** `books-auto-flow` now allows 16,000 output tokens.
- **Known, not fixed yet:**
  - The pour can leave a frame empty when a heading doesn't fit its heading frame (pourEngine ~873/949).
  - Added pages take the running head of the page before them, even when they hold later chapters.
