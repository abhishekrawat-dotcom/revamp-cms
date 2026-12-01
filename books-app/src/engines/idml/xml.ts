/* The small pieces every IDML part is written with (Books batch 2, C: IDML export; docs/bookstudio/BATCH2-PLAN.md):
   units (IDML is always in points, 72 to the inch), numbers written plainly (never an exponent, never "-0"), XML
   escaping (attribute values and text; characters XML 1.0 can't hold are left out), and the unique Self ids. */

/** points in a millimetre (IDML measures in points: pt = mm × 72 / 25.4) */
export const PT_PER_MM = 72 / 25.4;

/** millimetres to points */
export function pt(mm: number): number {
  return (Number(mm) || 0) * PT_PER_MM;
}

/** a number as IDML writes it: up to 6 decimals (or `places`), trailing zeros dropped, no exponent, no "-0" */
export function num(n: number, places = 6): string {
  const v = Number(n);
  if (!Number.isFinite(v)) return '0';
  const s = v.toFixed(places).replace(/\.?0+$/, '');
  return s === '-0' || s === '' ? '0' : s;
}

/** a transformation matrix: its turn and scale to 10 decimals (a 2000-point frame stays within a millionth of a
    millimetre), its translation to 6 */
export function matrixNums(m: number[]): string {
  return m.map((v, i) => num(v, i < 4 ? 10 : 6)).join(' ');
}

/** numbers joined by spaces ("1 0 0 1 12.5 -340") */
export function nums(list: number[]): string {
  return list.map((v) => num(v)).join(' ');
}

/* characters XML 1.0 can't hold (C0 controls but tab, line feed and return; lone surrogates; U+FFFE and U+FFFF) */
// eslint-disable-next-line no-control-regex
const NOT_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

/** the characters an XML document may hold */
export function xmlSafe(s: string): string {
  return String(s ?? '').replace(NOT_XML, '');
}

/** text content: &, < and > escaped */
export function escText(s: string): string {
  return xmlSafe(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** an attribute value: &, <, >, " escaped, and tab, line feed and return written as character references (an XML
    parser turns a raw one into a space) */
export function escAttr(s: string): string {
  return xmlSafe(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/\t/g, '&#x9;')
    .replace(/\n/g, '&#xA;')
    .replace(/\r/g, '&#xD;');
}

/** attributes from a record, in its order; undefined and null values left out */
export function attrs(a: Record<string, string | number | boolean | undefined | null>): string {
  let out = '';
  for (const k of Object.keys(a)) {
    const v = a[k];
    if (v === undefined || v === null) continue;
    out += ` ${k}="${typeof v === 'number' ? num(v) : escAttr(String(v))}"`;
  }
  return out;
}

/** the XML declaration every part starts with */
export const XML_DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

/** the packaging namespace of every part's root element */
export const IDPKG_NS = 'http://ns.adobe.com/AdobeInDesign/idml/1.0/packaging';

/** InDesign 2024 (19.x): the design team's oldest InDesign (owner, 30 Nov 2026) */
export const DOM_VERSION = '19.0';

/** a part file: the XML declaration, then its idPkg root around `body` */
export function partFile(root: string, body: string): string {
  return `${XML_DECL}\n<idPkg:${root} xmlns:idPkg="${IDPKG_NS}" DOMVersion="${DOM_VERSION}">\n${body}</idPkg:${root}>\n`;
}

/** Self ids, unique in a package: "u" and a hexadecimal number, as InDesign writes them */
export class Ids {
  private n: number;
  constructor(start = 0x100) {
    this.n = start;
  }
  next(): string {
    const id = `u${this.n.toString(16)}`;
    this.n += 1;
    return id;
  }
}

/** a name for a file inside the package: plain ASCII letters, digits and hyphens (any language's words become
    hyphens; never empty) */
export function fileSlug(s: string, max = 40): string {
  const slug = String(s || '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
    .slice(0, max)
    .replace(/-+$/, '');
  return slug || 'file';
}

/** a short, stable hexadecimal hash of a string (FNV-1a, 32 bits) */
export function hash8(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  return h.toString(16).padStart(8, '0');
}
