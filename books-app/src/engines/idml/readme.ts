/* README.txt: what is in the package, how to open it, and what to check (plain words for the design team; never a
   bare "ET": "ETB2B"). The warnings, in order:
     fonts that aren't installed; type that reflows (single-line composer, no hyphenation); photo filters (drawn into
     the Links copies, or dropped); charts are placed PDFs; the document is RGB; Relink to Folder when links show as
     missing; a very large package (above about 1.5 GB);
   and, when they apply: the cover's binding (a softcover wrap is for perfect binding) and anything in its glue area,
   text that doesn't fit, frames past the spine, a frame set to span the spread with no facing page, lower-case or
   first-capital type, empty photo frames, and anything that couldn't be included. */
import { formatBytes } from '../exportGate';

/** above this a package is "very large" (some unzip tools, mail and file-sharing services give up on it) */
export const LARGE_PACKAGE_BYTES = 1.5 * 1024 * 1024 * 1024;

export interface ReadmeFacts {
  bookName: string;
  idmlName: string;
  coverName: string | null;
  /** the cover file's facts (null: the book has no cover) */
  cover?: { spineMm: number; inside: boolean; binding: string | null; glue: string[] } | null;
  madeOn: Date;
  pages: number;
  spreads: number;
  masters: number;
  photos: number;
  photoFiles: number;
  charts: number;
  fonts: Array<{ family: string; styles: string[] }>;
  /** the font files in Document fonts/ (null: the package has no fonts folder) */
  fontFiles: { included: string[]; missing: string[] } | null;
  /** photos whose filters were drawn into their link copies, and those whose filters had to be dropped */
  filteredPhotos: number;
  droppedFilters: string[];
  overflowPages: number[];
  spinePages: number[];
  /** pages with a frame set to span the spread but no facing page */
  spreadAlonePages: number[];
  caseStylePages: number[];
  emptyPhotoPages: number[];
  failedPhotos: string[];
  failedCharts: string[];
  chartNotes: string[];
  sizeBytes: number;
}

/** "page 4", "pages 3 and 9", "pages 2, 5 and 11", at most 15 named */
export function pagesWords(pages: number[]): string {
  const p = Array.from(new Set(pages)).sort((a, b) => a - b);
  if (!p.length) return '';
  if (p.length === 1) return `page ${p[0]}`;
  const shown = p.slice(0, 15);
  const more = p.length - shown.length;
  if (more > 0) return `pages ${shown.join(', ')} and ${more} more`;
  return `pages ${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}`;
}

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** the warnings, one plain sentence or two each */
export function readmeWarnings(f: ReadmeFacts): string[] {
  const w: string[] = [];
  const families = f.fonts.map((x) => x.family);
  w.push(
    families.length
      ? `Fonts that aren't installed: InDesign shows any of the fonts listed above that isn't installed on your computer as missing, and sets that text in a stand-in font until you install it. ${
          f.fontFiles ? 'Install the files in the Document fonts folder first.' : 'Install them from Google Fonts (fonts.google.com) first.'
        }${f.fontFiles && f.fontFiles.missing.length ? ` These couldn't be included, so install them from Google Fonts: ${f.fontFiles.missing.join(', ')}.` : ''}`
      : "Fonts that aren't installed: this book has no text frames, so it needs no fonts."
  );
  w.push(
    'Type may reflow: InDesign breaks lines its own way. The text is set with the Adobe Single-line Composer and hyphenation off, which is closest to how the editor sets it, but line breaks can still differ. Check every page, especially text near the bottom of its frame.'
  );
  if (f.filteredPhotos || f.droppedFilters.length) {
    w.push(
      `Photo filters: ${
        f.filteredPhotos
          ? `${plural(f.filteredPhotos, 'photo has its', 'photos have their')} brightness, contrast, black-and-white or sepia filter drawn into ${f.filteredPhotos === 1 ? 'its copy' : 'their copies'} in Links (the file name ends in "-filtered"), because InDesign has no such filters.`
          : ''
      }${
        f.droppedFilters.length
          ? `${f.filteredPhotos ? ' ' : ''}The filter couldn't be drawn into ${f.droppedFilters.length === 1 ? 'this photo, so it is placed without it' : 'these photos, so they are placed without it'}: ${f.droppedFilters.join('; ')}.`
          : ''
      }`
    );
  } else {
    w.push('Photo filters: none of the photos has a filter, so every photo is placed as it is.');
  }
  w.push(
    f.charts
      ? `Charts are placed as PDF files (Links/chart-….pdf), so they can't be edited in InDesign. Change a chart in Books and export again.`
      : 'Charts: this book has none.'
  );
  w.push('The document is RGB: the swatches and photos are RGB. Convert to CMYK in InDesign, or ask your printer how they want it.');
  w.push(`If InDesign says links are missing, open the Links panel, choose Relink to Folder, and pick the Links folder next to ${f.idmlName}.`);
  if (f.cover && f.coverName) {
    if (f.cover.binding) {
      w.push(`The cover is a softcover wrap, made for perfect binding, but this book's binding is set to ${f.cover.binding}: check with your printer before you use ${f.coverName}.`);
    }
    for (const g of f.cover.glue.slice(0, 8)) w.push(`In the cover's glue area: ${/^[A-Z][a-z]/.test(g) ? g.charAt(0).toLowerCase() + g.slice(1) : g}`);
  }
  if (f.sizeBytes > LARGE_PACKAGE_BYTES) {
    w.push(
      `This package is very large (${formatBytes(f.sizeBytes)}). Some unzip tools, email and file-sharing services can't handle a file over about 1.5 GB: unzip it with your computer's own tool, and share it with a service that takes large files.`
    );
  }
  if (f.overflowPages.length) {
    w.push(`Text that doesn't fit its frame in the editor (${pagesWords(f.overflowPages)}) is overset in InDesign too: look for the red plus sign at the frame's end.`);
  }
  if (f.spinePages.length) {
    w.push(`A frame runs past the spine (${pagesWords(f.spinePages)}): the editor cuts it off at the page's edge, but InDesign shows the part past the spine on the facing page.`);
  }
  if (f.spreadAlonePages.length) {
    w.push(`A frame set to span the spread has no facing page (${pagesWords(f.spreadAlonePages)}), so it is cut to its own page and bleed, as the editor draws it.`);
  }
  if (f.caseStylePages.length) {
    w.push(`Lower-case and first-capital type styles aren't kept (${pagesWords(f.caseStylePages)}): InDesign shows those words as they were typed.`);
  }
  if (f.emptyPhotoPages.length) {
    w.push(`Empty photo frames (${pagesWords(f.emptyPhotoPages)}) are empty graphic frames, ready for a photo.`);
  }
  if (f.failedPhotos.length) {
    w.push(`These photos couldn't be loaded, so their frames are empty: ${f.failedPhotos.slice(0, 12).join('; ')}${f.failedPhotos.length > 12 ? ' and more' : ''}.`);
  }
  if (f.failedCharts.length) {
    w.push(`These charts couldn't be made, so their frames are empty: ${f.failedCharts.slice(0, 12).join('; ')}.`);
  }
  for (const n of f.chartNotes) w.push(n);
  return w;
}

export function readmeText(f: ReadmeFacts): string {
  const day = f.madeOn.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const lines: string[] = [];
  lines.push(`${f.bookName}: InDesign package`);
  lines.push(`Made with ETB2B EventSphere Books on ${day}, for Adobe InDesign 2024 or newer.`);
  lines.push('');
  lines.push('What is in this package');
  lines.push(
    `- ${f.idmlName}: the book's ${plural(f.pages, 'page')} on ${plural(f.spreads, 'spread')}${f.masters ? `, with ${plural(f.masters, 'master page')}` : ''}, a text style for each type role, and the colour swatches.`
  );
  if (f.coverName) {
    const spine = f.cover ? ` ${(Math.round(f.cover.spineMm * 10) / 10).toFixed(1)} mm` : '';
    lines.push(
      `- ${f.coverName}: the cover. Page 1 is the outside wrap (back, spine${spine} and front) with guides at the folds and the hinge scores${
        f.cover && f.cover.inside ? '; page 2 is the inside of the cover' : ''
      }.`
    );
  }
  lines.push(
    `- Links: ${plural(f.photoFiles, 'photo')} (full-size ${f.photoFiles === 1 ? 'copy' : 'copies'}, as printed)${f.charts ? ` and ${plural(f.charts, 'chart')} (PDF)` : ''}.`
  );
  if (f.fontFiles) lines.push(`- Document fonts: ${plural(f.fontFiles.included.length, 'font file')} for the text (Google Fonts, free to share).`);
  lines.push('- README.txt: this file.');
  lines.push('');
  lines.push('How to open it');
  lines.push('1. Unzip the package and keep its files together in one folder.');
  lines.push(`2. Install the fonts listed below${f.fontFiles ? ' (the files are in the Document fonts folder)' : ' (from Google Fonts)'}.`);
  lines.push(`3. In InDesign, choose File › Open and open ${f.idmlName}. Save it as an InDesign document (.indd) in the same folder.`);
  lines.push('');
  lines.push('Fonts');
  if (f.fonts.length) for (const ft of f.fonts) lines.push(`- ${ft.family}: ${ft.styles.join(', ')}`);
  else lines.push('- None');
  lines.push('');
  lines.push('Check these before you print');
  for (const w of readmeWarnings(f)) lines.push(`- ${w}`);
  lines.push('');
  return lines.join('\r\n');
}
