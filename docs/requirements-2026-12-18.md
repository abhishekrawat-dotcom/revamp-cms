# Requirements from the issues of 17–18 Dec 2026

Each issue the owner met on 17–18 Dec, the platform-wide requirement it gives, and how it is checked. Every fix
goes into the creation process or the site runtime, so the next event does not meet the same issue.

| # | Issue the owner met | Requirement (for every event) | Checked by |
|---|---|---|---|
| R1 | CPL 2029: the site said "Big Ideas. Bold Conversations. One Unmissable Night." and listed CHROs. ETB2B's record of the previous edition held another event's text, Create Event filled it into "Describe the event", and the AI was told that box wins over the PDF. | Lines that Create Event filled in from ETB2B's records, and the owner did not change, never win over an attached document. They are passed as "ETB2B's records of the previous edition", used only where the document says nothing. Lines the owner typed or changed still win. | owner-brief.test.js: a filled-in line loses to the document; a changed line wins |
| R2 | CPL 2027 and Wingify: a sign-up box with names but no boxes to type in, a red button that did nothing, and register buttons that scrolled to that dead box (an AI block carried `id="register"`). | (a) The site check finds dead controls on any site: a submit button outside a form, a label with no field, a link to a part of the page that does not exist, a section that takes the platform's own ids (`register`, `rv-form-…`). It offers a one-click repair. (b) Sections written by the AI or brought in never keep those reserved ids. | site-checks.test.js cases; gen-markup / sanitize test |
| R3 | CPL 2027: the footer kept the old date and time after the date was changed in Basics. | The footer's date line is drawn from Basics on every page load, like the hero's date. | et-footer / rv-draw test |
| R4 | CPL 2027: the owner gave a downloaded HTML file. Only a link could be imported, so it was ported by hand, section by section, and the first port kept the old header and backgrounds. | Create Event takes a design file (the .html file and its pictures) the same way it takes a link: the whole page comes across in one go, through the same copier, so buttons, tabs, motion and the look check work as for a link. Pictures the file names but that were not given are listed. | import-design test; a real file imported on QA |
| R5 | The import dialog still says "Import from Lovable", and the look check speaks of "the original Lovable site", though Google AI Studio links work too. | The words name what is really taken: a link to a published design (Lovable, Google AI Studio) or a design file. | read on screen |
| R6 | CIO: after the copier was improved, re-importing needed a developer, a safety override and then the owner's Save and Preview. | The owner re-imports an imported event from the event console themselves. The saved page is kept first and can be put back in one click, and the preview shows the new import at once. | api test; on QA |
| R7 | CPL: nobody could confirm outside the signed-in preview that register buttons open a form. | The release smoke check opens a live event's register button and checks a form opens. | tools/release-check.js smoke |

Not in this round (kept on the list): heading sizes kept as designed (calmHeadings), one server call that changes a
section everywhere (saved page, editor state, versions), owner-defined lists in Content, the banner logo as a choice.
