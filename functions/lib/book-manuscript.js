/* Books: how a manuscript's text is cut into paragraphs and what kind each one is. ONE copy, used by the server
   (lib/api-books.js: a manuscript file read into sections) and by the editor (books-app/src/engines/manuscriptText.ts:
   the numbered blocks Auto-Flow sends ETB2B AI), so the two never read the same text two ways. Plain CommonJS with no
   dependencies, so the editor's bundle takes it too (books-app/source-hash.cjs counts it).

     paragraphsOf(text)            -> [string]  the paragraphs: cut at empty lines; a block whose lines are themselves
                                                paragraphs (one of them is long) is cut at each line; a block of short
                                                lines (a list, a poem, an address) stays whole, its lines kept
     guessKind(block, prev, first) -> 'heading' | 'subheading' | 'body' | 'caption' | 'quote'  (plain text, RTF, CSV,
                                                a PDF's text: the file does not say)
     styledKind(text, kind)        -> the kind of a Word paragraph: its style's kind, and a body paragraph in quotation
                                                marks is a quote, one that opens like a caption a caption
     KINDS, CAPTION_START, CHAPTER_LINE */
'use strict';

var KINDS = ['heading', 'subheading', 'body', 'caption', 'quote'];

/* a caption by its opening words: "Plate 4", "Fig. 2", "Photo:", "Above:", "Courtesy", "©" */
var CAPTION_START = /^(?:fig(?:ure)?\.?\s*\d|plate\s+[\divxlc]+\b|photo(?:graph)?(?:\s+by)?\s*[:—–-]|image\s*[:—–-]|illustration\s*[:—–-]|map\s+\d|(?:above|below|left|right|opposite|overleaf|top|bottom|top left|top right)\s*[:—–,]|source\s*:|courtesy\b|credit\s*:|©)/i;
/* a chapter's own line: always a heading, never a subheading */
var CHAPTER_LINE = /^(?:chapter|part|book|section|prologue|epilogue|introduction|foreword|preface|afterword|appendix|acknowledg)/i;

/* a line that is a paragraph of its own: more words than any heading, list item or line of verse has */
var PARAGRAPH_LINE_WORDS = 20;
function wordsOf(t) { t = String(t || '').trim(); return t ? t.split(/\s+/).length : 0; }

function paragraphsOf(text) {
  var out = [];
  String(text || '').replace(/\r\n?/g, '\n').split(/\n[ \t ]*\n+/).forEach(function (block) {
    var b = block.replace(/^\s+|\s+$/g, '');
    if (!b) return;
    var lines = b.split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
    if (lines.length > 1 && lines.some(function (l) { return wordsOf(l) > PARAGRAPH_LINE_WORDS; })) out.push.apply(out, lines);
    else out.push(b);
  });
  return out;
}

/* a block's kind when the file does not say: a caption by its opening words; a block in quotation marks is a quote; a
   short line without a full stop is a heading, or a subheading when it comes between two paragraphs of body text (not
   a chapter's own line: "Chapter 3", "Part II", a line in capitals); the rest is body */
function guessKind(block, prevKind, isFirst) {
  block = String(block || '');
  if (CAPTION_START.test(block) && block.length < 400) return 'caption';
  if (/^["“]/.test(block)) return 'quote';
  var words = block.split(/\s+/).length;
  var headingLike = block.length < 75 && words <= 12 && !/[.!?:;,]$/.test(block) && /\p{L}/u.test(block) && block.indexOf('\n') === -1;
  if (!headingLike) return 'body';
  var caps = block === block.toUpperCase() && /\p{Lu}/u.test(block);
  if (isFirst || CHAPTER_LINE.test(block) || caps) return 'heading';
  return prevKind === 'body' ? 'subheading' : 'heading';
}

/* a Word paragraph's kind: its style says headings, subheadings and captions (never guessed); a body paragraph in
   quotation marks is a quote, and one that opens like a caption is a caption */
function styledKind(text, kind) {
  text = String(text || '');
  if (kind === 'body' && text.indexOf('\n') === -1) return /^["“]/.test(text) ? 'quote' : CAPTION_START.test(text) && text.length < 400 ? 'caption' : 'body';
  return KINDS.indexOf(kind) !== -1 ? kind : 'body';
}

module.exports = { KINDS: KINDS, CAPTION_START: CAPTION_START, CHAPTER_LINE: CHAPTER_LINE, PARAGRAPH_LINE_WORDS: PARAGRAPH_LINE_WORDS,
  paragraphsOf: paragraphsOf, guessKind: guessKind, styledKind: styledKind };
