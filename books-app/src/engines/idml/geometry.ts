/* Where things sit in IDML (IDML File Format Specification 8.0, §10.3.3 "Geometry in IDML"):
     - points, 72 to the inch; y grows downwards;
     - a spread's origin is at its centre: the binding (the spine, for facing pages) and the pages' vertical centre.
       A left page's top-left is at (−W, −H/2), a right page's (and a page alone on its spread) at (0, −H/2), each by
       its own size (Page ItemTransform "1 0 0 1 x y", GeometricBounds "0 0 H W");
     - a page item is drawn in its own inner coordinates, from (0,0) to (w,h), and placed on its spread by its
       ItemTransform [a b c d e f] (x' = a·x + c·y + e, y' = b·x + d·y + f): [cos sin −sin cos tx ty] turns it by the
       editor's rotation (CSS rotate(): clockwise on the page) about its centre, as BookCanvas turns it;
     - a placed picture is drawn in its own coordinates (its pixels at 72 ppi: one pixel, one point) and placed in its
       frame by its own ItemTransform.
   Everything here is pure, so functions/lib/books-idml.test.js inverts each transform back to millimetres. */
import { matrixNums, num, pt } from './xml';

/** a transformation matrix [a b c d e f] */
export type Matrix = [number, number, number, number, number, number];

/** which side of its spread a page is on */
export type PageSide = 'left' | 'right' | 'single';

/** a page's top-left on its spread, in points (a left page's right edge is the spine at x 0) */
export function pageOriginPt(side: PageSide, widthMm: number, heightMm: number): { x: number; y: number } {
  return { x: side === 'left' ? -pt(widthMm) : 0, y: -pt(heightMm) / 2 };
}

/** a page's own ItemTransform on its spread */
export function pageTransform(side: PageSide, widthMm: number, heightMm: number): Matrix {
  const o = pageOriginPt(side, widthMm, heightMm);
  return [1, 0, 0, 1, o.x, o.y];
}

/** a box on a page (mm from the page's trim top-left, turned `rotation` degrees clockwise about its centre) as an
    ItemTransform on the spread, for a path drawn from (0,0) to (w,h) points */
export function frameTransform(
  box: { xMm: number; yMm: number; widthMm: number; heightMm: number; rotation?: number },
  origin: { x: number; y: number }
): Matrix {
  const w = pt(box.widthMm);
  const h = pt(box.heightMm);
  const cx = origin.x + pt(box.xMm) + w / 2;
  const cy = origin.y + pt(box.yMm) + h / 2;
  const deg = Number(box.rotation) || 0;
  const r = (deg * Math.PI) / 180;
  /* exact at the quarter turns (no 6e-17 left in a matrix of a frame turned 90°) */
  const quarter = Math.abs(deg % 90) < 1e-9;
  const cos = quarter ? Math.round(Math.cos(r)) : Math.cos(r);
  const sin = quarter ? Math.round(Math.sin(r)) : Math.sin(r);
  const a = cos;
  const b = sin;
  const c = -sin;
  const d = cos;
  return [a, b, c, d, cx - (a * w) / 2 - (c * h) / 2, cy - (b * w) / 2 - (d * h) / 2];
}

/** a transform back to the editor's box: mm from the page's top-left and degrees clockwise (the inverse of
    frameTransform, for a path from (0,0) to (wPt,hPt)) */
export function boxFromTransform(
  m: Matrix,
  wPt: number,
  hPt: number,
  origin: { x: number; y: number }
): { xMm: number; yMm: number; widthMm: number; heightMm: number; rotation: number } {
  const [a, b, c, d, e, f] = m;
  const cx = a * (wPt / 2) + c * (hPt / 2) + e;
  const cy = b * (wPt / 2) + d * (hPt / 2) + f;
  const k = 25.4 / 72;
  const wMm = wPt * k;
  const hMm = hPt * k;
  let rotation = (Math.atan2(b, a) * 180) / Math.PI;
  if (Math.abs(rotation) < 1e-9) rotation = 0;
  return { xMm: (cx - origin.x) * k - wMm / 2, yMm: (cy - origin.y) * k - hMm / 2, widthMm: wMm, heightMm: hMm, rotation };
}

export function matrixAttr(m: Matrix): string {
  return matrixNums(m);
}

/* ---------- paths: <PathGeometry> in a page item's own coordinates ---------- */

interface PathPoint {
  anchor: [number, number];
  left?: [number, number];
  right?: [number, number];
}

function pointXml(p: PathPoint): string {
  const a = `${num(p.anchor[0])} ${num(p.anchor[1])}`;
  const l = p.left ? `${num(p.left[0])} ${num(p.left[1])}` : a;
  const r = p.right ? `${num(p.right[0])} ${num(p.right[1])}` : a;
  return `<PathPointType Anchor="${a}" LeftDirection="${l}" RightDirection="${r}"/>`;
}

function pathXml(points: PathPoint[], open: boolean): string {
  return (
    `<Properties><PathGeometry><GeometryPathType PathOpen="${open ? 'true' : 'false'}"><PathPointArray>` +
    points.map(pointXml).join('') +
    `</PathPointArray></GeometryPathType></PathGeometry></Properties>`
  );
}

/** a rectangle from (x0,0) to (x1,h) points (x0 0 and x1 w: the whole frame), its corners in InDesign's own order
    (top-left, bottom-left, bottom-right, top-right) */
export function rectPathXml(wPt: number, hPt: number, x0 = 0, x1 = wPt): string {
  return pathXml(
    [{ anchor: [x0, 0] }, { anchor: [x0, hPt] }, { anchor: [x1, hPt] }, { anchor: [x1, 0] }],
    false
  );
}

/* a quarter circle's control points, as a fraction of the radius */
const KAPPA = 0.5522847498307936;

/** an oval filling (0,0)–(w,h) points: four Bézier anchors at the sides' middles */
export function ovalPathXml(wPt: number, hPt: number): string {
  const rx = wPt / 2;
  const ry = hPt / 2;
  const kx = KAPPA * rx;
  const ky = KAPPA * ry;
  return pathXml(
    [
      { anchor: [0, ry], left: [0, ry + ky], right: [0, ry - ky] },
      { anchor: [rx, 0], left: [rx - kx, 0], right: [rx + kx, 0] },
      { anchor: [wPt, ry], left: [wPt, ry - ky], right: [wPt, ry + ky] },
      { anchor: [rx, hPt], left: [rx + kx, hPt], right: [rx - kx, hPt] },
    ],
    false
  );
}

/** a triangle in (0,0)–(w,h) points, point up (as the PDF draws a triangle shape) */
export function trianglePathXml(wPt: number, hPt: number): string {
  return pathXml([{ anchor: [wPt / 2, 0] }, { anchor: [wPt, hPt] }, { anchor: [0, hPt] }], false);
}

/** a line across the middle of (0,0)–(w,h) points, from x0 to x1 (a rule: BookCanvas draws a line or rule frame
    that way) */
export function midLinePathXml(wPt: number, hPt: number, x0 = 0, x1 = wPt): string {
  return pathXml([{ anchor: [x0, hPt / 2] }, { anchor: [x1, hPt / 2] }], true);
}
