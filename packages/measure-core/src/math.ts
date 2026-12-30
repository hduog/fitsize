import type { Landmark } from './types.js';

export const DEG = Math.PI / 180;

export const vis = (p: Landmark | undefined): number => (p && p.visibility != null ? p.visibility : 1);
export const mid = (a: Landmark, b: Landmark): Landmark => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: ((a.z ?? 0) + (b.z ?? 0)) / 2 });
export const dist2d = (a: Landmark, b: Landmark): number => Math.hypot(a.x - b.x, a.y - b.y);
export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

export function median(values: (number | null | undefined)[]): number | null {
  const a = values.filter((v): v is number => v != null && Number.isFinite(v)).sort((p, q) => p - q);
  if (!a.length) return null;
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

/** Đưa góc về khoảng [0, 360). */
export const wrap360 = (deg: number): number => ((deg % 360) + 360) % 360;
/** Hiệu hai góc, kết quả trong (-180, 180]. */
export function angleDiff(a: number, b: number): number {
  let d = wrap360(a - b);
  if (d > 180) d -= 360;
  return d;
}

/** Chu vi elip theo Ramanujan (nửa trục a, b). */
export function ellipsePerimeter(a: number, b: number): number {
  return Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));
}

/** Trung bình theo góc (độ), dùng vector đơn vị. */
export function circularMean(degs: number[]): number {
  let s = 0, c = 0;
  for (const d of degs) { s += Math.sin(d * DEG); c += Math.cos(d * DEG); }
  return wrap360(Math.atan2(s, c) / DEG);
}
