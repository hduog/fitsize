import { describe, expect, it } from 'vitest';
import { bodyShape, recommendSize, SAMPLE_CHARTS } from '../src/index.js';

describe('recommendSize', () => {
  it('chọn size có khoảng chứa số đo', () => {
    const r = recommendSize({ chest: 86, waist: 68, hip: 92 }, SAMPLE_CHARTS.female, 'dress');
    expect(r[0].size).toBe('M');
    expect(r[0].score).toBe(0);
  });

  it('quần chỉ tính eo và hông', () => {
    const r = recommendSize({ chest: 110, waist: 64, hip: 88 }, SAMPLE_CHARTS.female, 'bottom');
    expect(r[0].size).toBe('S');
  });

  it('ghi chú chật/rộng', () => {
    const r = recommendSize({ chest: 90, waist: 68, hip: 92 }, SAMPLE_CHARTS.female, 'top');
    const m = r.find((x) => x.size === 'M')!;
    expect(m.fit.chest).toBe('tight');
    expect(m.diff.chest).toBe(2);
  });
});

describe('bodyShape', () => {
  it('phân loại cơ bản', () => {
    expect(bodyShape({ chest: 90, waist: 64, hip: 92 }, 'female')!.key).toBe('hourglass');
    expect(bodyShape({ chest: 84, waist: 70, hip: 98 }, 'female')!.key).toBe('pear');
    expect(bodyShape({ chest: 100, waist: 80, hip: 96 }, 'male')!.key).toBe('inverted_triangle');
    expect(bodyShape({ chest: 96, waist: 98, hip: 100 }, 'male')!.key).toBe('oval');
  });
});
