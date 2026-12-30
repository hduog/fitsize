import { describe, expect, it } from 'vitest';
import { cauchyPerimeter, ellipsePerimeter, ellipseWidth, fitEllipse, mergeDirections } from '../src/index.js';

const ellipseSamples = (a: number, b: number, dirs: number[], rot = 0) =>
  dirs.map((d) => ({ directionDeg: d, widthCm: ellipseWidth({ a, b, angleDeg: rot }, d) }));

describe('cauchyPerimeter', () => {
  it('cho đúng chu vi hình tròn', () => {
    expect(cauchyPerimeter([{ directionDeg: 0, widthCm: 20 }, { directionDeg: 90, widthCm: 20 }])).toBeCloseTo(Math.PI * 20, 6);
  });

  it('sai số dưới 0.3% với elip khi có 4 hướng cách đều', () => {
    for (const [a, b] of [[17, 12], [16, 12.5], [20, 11]]) {
      const est = cauchyPerimeter(ellipseSamples(a, b, [0, 45, 90, 135]))!;
      expect(Math.abs(est / ellipsePerimeter(a, b) - 1)).toBeLessThan(0.003);
    }
  });

  it('vẫn đúng khi các hướng không cách đều và elip bị xoay', () => {
    const est = cauchyPerimeter(ellipseSamples(18, 12, [3, 40, 95, 128, 160], 20))!;
    expect(Math.abs(est / ellipsePerimeter(18, 12) - 1)).toBeLessThan(0.01);
  });
});

describe('fitEllipse', () => {
  it('khôi phục nửa trục và góc', () => {
    const e = fitEllipse(ellipseSamples(18, 11, [0, 45, 90, 135], 30))!;
    expect(e.a).toBeCloseTo(18, 4);
    expect(e.b).toBeCloseTo(11, 4);
    expect(e.angleDeg).toBeCloseTo(30, 3);
  });
});

describe('mergeDirections', () => {
  it('gộp hai góc đối nhau và lấy giá trị nhỏ khi lệch nhiều', () => {
    const { merged, maxMismatch } = mergeDirections([
      { directionDeg: 45, widthCm: 30 },
      { directionDeg: 225, widthCm: 36 },
      { directionDeg: 0, widthCm: 32 },
      { directionDeg: 180, widthCm: 32.4 },
    ]);
    expect(merged).toHaveLength(2);
    expect(merged.find((m) => m.directionDeg === 45)!.widthCm).toBe(30);
    expect(merged.find((m) => m.directionDeg === 0)!.widthCm).toBeCloseTo(32.2, 6);
    expect(maxMismatch).toBeCloseTo(0.2, 6);
  });

  it('gộp hướng gần 0 và gần 180', () => {
    const { merged } = mergeDirections([{ directionDeg: 2, widthCm: 30 }, { directionDeg: 177, widthCm: 30 }]);
    expect(merged).toHaveLength(1);
  });
});
