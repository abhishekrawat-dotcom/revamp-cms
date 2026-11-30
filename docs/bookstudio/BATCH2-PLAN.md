# Books: batch 2 plan (cover section, spread photos, IDML export)

These three builds come from design-team feedback on 30 Nov 2026. The owner chose:
- a softcover (paperback) wrap;
- "image overlap in spread" means one photo across both pages;
- IDML export.

The plan was designed read-only against books-phase6 at d080945. File and line numbers are approximate and must be checked before use.

## Key findings

1. **Existing books keep every page on its side.**
   - Migration puts a blank page 1 where the front cover was (index 0).
   - When needed, it adds a blank page in the back cover's place to keep the count even.
   - Every inner page keeps its index, its side, its folio and the spine count.
   - All the code that works out spreads from index parity stays correct:
     - App.tsx `visiblePages` (~1378);
     - pageTurn.ts `spreadIndexOf` / `handOf` (~64);
     - pdfEngine `planSheets` (~202);
     - textEngine (~994);
     - pourEngine (~527).
2. **Six places draw a page straight from `page.elements`:**
   - the BookCanvas page loop;
   - `CleanPage` (used by PageTurn's `renderCleanPage`);
   - PagePreview and SpreadPreview;
   - exportEngine `renderPageToCanvas`;
   - the pdfEngine sheet loop.

   With one function, `drawnPage(project, ref)`, the cover and spread-photo work can each add their part without touching the other's.

## Phase 0: shared seams (one agent, no behaviour change; merges before A and B)

1. **types/bookstudio.ts:** every new field at once:
   - `BookCover { kind:'softcover'; outside: BookPage; insideFront?; insideBack?; layoutSpineMm; spineOverrideMm?; hingeMm?; glueMm? }`;
   - `BookProject.cover?`, `formatVersion?`;
   - PageRole `inside_back_cover`;
   - `ProjectVersion.snapshot.cover?`;
   - `BookElement.spread?: true`;
   - `PrintSettings.crossoverMm?` and `spreadOverlapMm?`.
2. **engines/pageFaces.ts (new):**
   - `PageRef`;
   - `DrawnFrame { el, ownerPageId, dxMm, ghost }`;
   - `DrawnPage { ref, page, dim, number, readingIndex, side, frames }`;
   - `drawnPage()`, `readingSequence()`, `findPage()`, `mapPage()`.

   These call stubs in coverWrap.ts and spreadFrames.ts that return each page's own frames.
3. **Every page drawer goes through `drawnPage`:**
   - the BookCanvas loop, whose handlers take `(ownerPageId, dxMm)`;
   - a `frames` prop on CleanPage;
   - `readingIndex` on PageTurn's VisiblePage;
   - the previews and `renderPageToCanvas`;
   - pdfEngine: `PlacedPage.frames`; export `drawSheet()`, `createJob()` and `drawChart()`; add `Sheet.folds`.
4. **App.tsx:** the element handlers and updates by page id go through `mapPage` / `findPage`.
5. **book-rules.js:**
   - pull out `pageChanges()` and `mergePage()`;
   - add `pagesOf(book)` for `resolveConflicts`.
6. **functions/lib/book-cover.js (new, shared CommonJS bundled into the editor like book-rules.js):**
   - `spineWidthMm`, moved from dimensionEngine.ts, which keeps a wrapper;
   - `coverGeometry`;
   - `migrateBook` as a no-op stub, already wired into api-books `assemble()` and `saveBook()` and into the client load paths.
7. **Extension points:**
   - an `extraLines` option in snap.ts;
   - a list of extra check modules in designCheck.ts and preflightEngine.ts.

Phase 0 is done when all existing books-*.test.js suites pass, plus a test for the seams.

## A: softcover cover section

**Model**
- The cover is ONE outside wrap page (back | spine | front), in mm from the back panel's trim-left.
- It has optional inside front and inside back pages (W×H).
- Folds, safe zones, the hinge and the glue area are worked out from the size, never stored.

**The spine width is never stored as positions.**
- The spine comes from the number of inner pages and PrintSettings.
- Adding pages is content, so a spine change must not count as a design change.
- `layoutSpineMm` records the spine width the cover was laid out for.
- Drawing moves each frame edge with its panel: back 0, spine ΔS/2, front ΔS. A photo across the whole wrap stretches.
- When a Designer edits the cover, the editor writes the current positions back and updates `layoutSpineMm`.

**Rights**
- **Design:** the cover kind, `layoutSpineMm`, the spine override, the hinge, turning the inside pages on or off, backgrounds, and frame geometry and style.
- **Content:** text, photos with crop, and chart data in cover frames.
- **Neither:** the spine width, which is always calculated.

**Migration** (`migrateBook`; only when `cover === undefined`; changes nothing when run twice; ids are fixed and predictable)
- `pages[0]` with role front_cover becomes the front panel (x += W+S).
- A last page with role back_cover becomes the back panel.
- An inside_front_cover page at index 1 becomes `insideFront`.
- Blank pages keep the parity.
- `contentSections.assignedPageId` is updated to the new ids.
- A book with no front cover at index 0 gets `cover: null`, and a Designer can choose "Add a cover".
- It runs on the server in `assemble()` and at the start of `saveBook()`. On the client it runs on backups, templates and version restores.

**Pieces**
- coverWrap.ts (the drawn page and the reading sequence).
- **Preview reading order:** front cover, inside front cover, page 1…, inside back cover, back cover, with today's parity.
- App.tsx: a Cover section in navigation.
- CoverGuides.tsx: folds, spine band, safe zones, hinge, glue, and "Spine 14.2 mm · 160 pages".
- BottomPageNavigator: a Cover group.
- **coverPdf.ts:**
  - sheet 1 is the outside wrap with bleed, crop marks and fold marks;
  - sheet 2 is the inside wrap, with a warning for anything in the glue area;
  - the inner PDF starts at page 1 on a right-hand page;
  - Export offers "Inner pages / Cover / Both".
- textEngine: a page-number frame on the cover draws nothing.
- book-rules: a cover branch.
- api-books:
  - a `cover` part in `splitBook` / `assemble`;
  - `pageCount` counts inner pages;
  - the activity log names cover edits.
- **Checks:**
  - preflight cover checks: no cover, binding not perfect, spine text taller than the spine, frames in the glue or fold zones;
  - a designCheck cover module.
- Pour and Auto-Flow never write into the cover. Auto-Flow gets an opt-in "Also fill the cover text".
- **Templates:** each function that makes a book from a template runs `migrateBook`, then coverKit.ts `dressTemplateCover`. It adds a spine background and a spine title, and makes the blank page 1 a half-title. The template page files stay as they are.

**Tests:** books-cover.test.js
- parity, side and folio kept for every template;
- migration gives the same result when run twice;
- an old stored book compared with the migrated copy gives `designChanges` = [];
- a Content editor adding pages makes no design change, and the spine grows;
- moving frames to a new spine;
- the cover PDF's boxes and fold marks;
- the inner PDF starts at page 1;
- preflight counts inner pages;
- merges and conflicts on cover frames;
- reading indexes agree with `handOf`.

## B: one photo across a spread

**Model**
- A true spread frame, stored on the left-hand page as `el.spread = true`.
- Its `xMm` is measured from the left page's trim-left, so it can run to 2W + bleed.
- Only photo, shape and line frames can span.
- The right page draws the left page's spread frames at x−W (in `drawnPage`).
- A right-page frame dragged across the spine moves to the left page.

**Editor**
- Handlers take the owner page and offset.
- The move and draw limits widen to 2W + bleed.
- Selection handles sit in one layer for the whole spread.
- **The bleed is shown:** in the editor the clip is the bleed box on the outer edges, never at the spine when a facing page is shown, with a veil over the bleed strip. Preview clips to the trim. "Show bleed" goes in the View menu.

**PDF and checks**
- In pdfEngine `drawPhoto`, each page gets its half plus bleed at the gutter, the crossover shift and the overlap.
- snap.ts: the spine and the spread frame's edges become snap targets.
- Controls: "Span the spread" in the frame menu and in Properties.
- **Design Check:**
  - an ordinary frame crossing the spine;
  - a spread frame with no facing page;
  - "Make one spread photo", which joins two halves keeping exactly the visible pixels.

**Templates:** in luxury.ts, `spreadHalves` becomes a kit helper `SPREAD_IMG`.

**Tests:** books-spread.test.js
- the copy on the right page;
- the PDF halves and the crossover;
- the luxury pixels;
- rights;
- snapping;
- the join.

## C: IDML export

**What it makes:** built in the browser (engines/idml/*, JSZip), as the export choice "InDesign package (IDML)". `Name-InDesign.zip` holds:
- `Name.idml` (inner pages);
- `Name-cover.idml` ((2W+S)×H, guides at the folds, the inside covers as page 2);
- `Links/` (print copies; each chart as a one-page PDF);
- optional `Document fonts/`;
- `README.txt` with the warnings.

**Parts**
- `mimetype`: first, stored, uncompressed.
- `META-INF/container.xml` and `metadata.xml`.
- `designmap.xml` (the aid processing instruction, Document, idPkg links, Layer, Section).
- `Resources/Graphic.xml`: Black, Paper, Registration and None, plus design-system swatches.
- `Resources/Fonts.xml`: FontFamily and Font, with Google weights turned into InDesign style names.
- `Resources/Styles.xml`: root groups, one ParagraphStyle per type role, local overrides.
- `Resources/Preferences.xml`: DocumentPreference (pt, FacingPages, bleed), MarginPreference, GridPreference, ViewPreference in mm.
- `MasterSpreads`: one two-page master spread per master.
- `Spreads`: page 1 alone (`BindingLocation="0"`), then pairs. A spread photo is one Rectangle across both pages.
- `Stories`:
  - ParagraphStyleRange / CharacterStyleRange / Content;
  - `<Br/>` between paragraphs, U+2028 for line breaks inside a paragraph;
  - a page-number frame gets `<?ACE 18?>`.
- `XML/BackingStory.xml` and `XML/Tags.xml`.

**Coordinates** (pt = mm × 72/25.4)
- A spread's origin is at the spine and the vertical centre of the pages.
- Page placement: left page `1 0 0 1 −W −H/2`; right or lone page `1 0 0 1 0 −H/2`.
- Frames are children of the Spread, with path points from (0,0) to (w,h).
- `ItemTransform` is [cos sin −sin cos tx ty].
- A photo's Image transform comes from `imagePlacement`.
- Links are written at 72 ppi, with EXIF rotation applied to the pixels.

**Mapping**
- Leading = line height × size; Tracking = em × 1000; AllCaps; drop caps.
- TextFramePreference: columns, gutter, inset, vertical alignment.
- Opacity becomes TransparencySetting; groups become Group; stacking order is item order.
- Unchanged master copies are left out (InDesign shows them from the master).

**Warnings**
- Fonts that aren't installed.
- Type reflow: the export sets the single-line composer with hyphenation off.
- Photo filters are applied to the Links copies or dropped.
- Charts are placed PDFs and can't be edited.
- The document is RGB.
- Relink to Folder if links show as missing.
- Very large packages (above about 1.5 GB).

**Validation:** books-idml.test.js
- the zip: first entry `mimetype`, stored;
- well-formed XML (fast-xml-parser);
- references: unique `Self` ids; every src, story, style, swatch, font and layer exists; the Section length;
- ItemTransforms inverted back to mm (within 0.01 mm) for turned, left, right and lone pages, spread photos and the wrap;
- text comes back the same;
- images match `imagePlacement`;
- our own `parseIdml` reads the package back;
- optional RelaxNG with Adobe's schema (`IDML_SCHEMA=`).

Then the design team opens one package in InDesign before release.

## Owners and merge order

**Owners after phase 0**
- **A:**
  - book-cover.js, coverWrap.ts, coverPdf.ts, CoverGuides.tsx, coverKit.ts and the cover checks;
  - App.tsx: the cover navigation block; BottomPageNavigator;
  - PageDimensionsModal: the Cover section; ExportPreflightModal: the print option;
  - book-rules: the cover branch; api-books: split, assemble and summary;
  - pour and Auto-Flow; the template application functions.
- **B:**
  - spreadFrames.ts and the spread checks;
  - BookCanvas: interactions, bleed display, the selection layer;
  - pdfEngine `drawPhoto`; snapping; the menu and Properties toggles;
  - PageDimensionsModal: the crossover row;
  - luxury.ts, kit.ts and the luxury test.
- **C:**
  - engines/idml/*, IdmlExportPanel.tsx, books-idml.test.js;
  - ExportPreflightModal: one entry in KINDS; exportGate: the IDML rule.
  - C reads the cover and spread photos only through `coverGeometry`, `drawnPage` and `el.spread`.

**Merge order:** phase 0, then B, then A (rebased onto B), then C. Rebuild books/ once after each merge, never on the branches.

## Decisions (owner)

**Answered 30 Nov 2026:**
- (1) a blank page 1 for existing books, plus a blank at the end when needed;
- (2) InDesign 2024 or newer, so write the current IDML DOMVersion for InDesign 2024 (19.x); the design team opens the first test package;
- (3) gutter creep defaults to 0, adjustable in print settings.


1. **Existing books:** a blank page 1 in the cover's place (recommended), plus a blank at the end when needed.
2. **The designers' oldest InDesign version** (DOMVersion), and who opens the first test package.
3. **Gutter creep** for spread photos in perfect binding: default 0, adjustable in print settings.
