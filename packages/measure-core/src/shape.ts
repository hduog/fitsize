import type { Gender, Measurements } from './types.js';

export type BodyShapeKey = 'hourglass' | 'apple' | 'pear' | 'inverted_triangle' | 'rectangle' | 'oval' | 'triangle' | 'trapezoid';

export interface BodyShape {
  key: BodyShapeKey;
}

/** Phân loại vóc dáng từ vòng ngực, eo, hông. Tên và lời khuyên hiển thị do app tự dịch theo key. */
export function bodyShape(m: Pick<Measurements, 'chest' | 'waist' | 'hip'>, gender: Gender): BodyShape | null {
  const B = m.chest, W = m.waist, H = m.hip;
  if (!B || !W || !H) return null;
  if (gender === 'male') {
    const drop = B - W;
    if (W >= B * 0.98) return { key: 'oval' };
    if (H > B * 1.05) return { key: 'triangle' };
    if (drop >= 15) return { key: 'inverted_triangle' };
    if (drop >= 8) return { key: 'trapezoid' };
    return { key: 'rectangle' };
  }
  const big = Math.max(B, H), small = Math.min(B, H);
  if ((big - small) / big <= 0.05 && W <= small * 0.75) return { key: 'hourglass' };
  if (W >= B * 0.9 && W >= H * 0.85) return { key: 'apple' };
  if (H > B * 1.05) return { key: 'pear' };
  if (B > H * 1.05) return { key: 'inverted_triangle' };
  return { key: 'rectangle' };
}
