import type { GarmentType, Measurements } from './types.js';

export type Range = [number, number];

/** Một dòng trong bảng size của shop (cm). Bỏ trống số đo nào thì số đo đó không được tính. */
export interface SizeChartRow {
  size: string;
  chest?: Range;
  waist?: Range;
  hip?: Range;
}

export type FitNote = 'tight' | 'ok' | 'loose';

export interface SizeMatch {
  size: string;
  /** Điểm lệch có trọng số, nhỏ hơn là vừa hơn. 0 là mọi số đo nằm trong khoảng. */
  score: number;
  /** Lệch so với khoảng của size (cm): âm là số đo nhỏ hơn khoảng (rộng), dương là lớn hơn (chật). */
  diff: Partial<Record<'chest' | 'waist' | 'hip', number>>;
  fit: Partial<Record<'chest' | 'waist' | 'hip', FitNote>>;
}

export const GARMENT_WEIGHTS: Record<GarmentType, Record<'chest' | 'waist' | 'hip', number>> = {
  top: { chest: 3, waist: 1, hip: 0.5 },
  bottom: { chest: 0, waist: 3, hip: 2 },
  dress: { chest: 2, waist: 2, hip: 2 },
};

/** Xếp hạng các size trong bảng theo mức vừa với số đo. */
export function recommendSize(m: Pick<Measurements, 'chest' | 'waist' | 'hip'>, chart: SizeChartRow[], garment: GarmentType = 'top'): SizeMatch[] {
  const wt = GARMENT_WEIGHTS[garment];
  const res = chart.map((row) => {
    let score = 0;
    const diff: SizeMatch['diff'] = {}, fit: SizeMatch['fit'] = {};
    for (const k of ['chest', 'waist', 'hip'] as const) {
      const v = m[k], r = row[k];
      if (v == null || !r || !wt[k]) continue;
      const d = v < r[0] ? v - r[0] : v > r[1] ? v - r[1] : 0;
      diff[k] = d;
      fit[k] = d > 0 ? 'tight' : d < 0 ? 'loose' : 'ok';
      score += wt[k] * Math.abs(d);
    }
    return { size: row.size, score, diff, fit };
  });
  // Bằng điểm thì ưu tiên size lớn hơn (thứ tự sau trong bảng) để không bị chật.
  return res.map((r, i) => ({ r, i })).sort((a, b) => a.r.score - b.r.score || b.i - a.i).map((x) => x.r);
}

/** Bảng size mẫu để thử nghiệm (không phải bảng của shop nào). */
export const SAMPLE_CHARTS: Record<'female' | 'male', SizeChartRow[]> = {
  female: [
    { size: 'XS', chest: [76, 80], waist: [58, 62], hip: [82, 86] },
    { size: 'S', chest: [80, 84], waist: [62, 66], hip: [86, 90] },
    { size: 'M', chest: [84, 88], waist: [66, 70], hip: [90, 94] },
    { size: 'L', chest: [88, 94], waist: [70, 76], hip: [94, 100] },
    { size: 'XL', chest: [94, 100], waist: [76, 82], hip: [100, 106] },
  ],
  male: [
    { size: 'S', chest: [84, 90], waist: [70, 76], hip: [86, 92] },
    { size: 'M', chest: [90, 96], waist: [76, 82], hip: [92, 98] },
    { size: 'L', chest: [96, 102], waist: [82, 88], hip: [98, 104] },
    { size: 'XL', chest: [102, 108], waist: [88, 94], hip: [104, 110] },
    { size: 'XXL', chest: [108, 116], waist: [94, 102], hip: [110, 116] },
  ],
};
