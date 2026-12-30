import { describe, expect, it } from 'vitest';
import { angleDiff, calibrateFront, estimateYaw, synthetic, worldYaw } from '../src/index.js';

const body = synthetic.createBody({});
const calib = calibrateFront(synthetic.renderView(body, 0))!;

describe('estimateYaw', () => {
  it('worldYaw đúng quy ước góc', () => {
    expect(worldYaw(synthetic.renderView(body, 0))!.yawDeg).toBeCloseTo(0, 3);
    expect(worldYaw(synthetic.renderView(body, 90))!.yawDeg).toBeCloseTo(90, 3);
    expect(worldYaw(synthetic.renderView(body, 270))!.yawDeg).toBeCloseTo(270, 3);
  });

  it('sai dưới 3° ở mọi góc khi có góc dự kiến gần đúng', () => {
    for (let a = 0; a < 360; a += 15) {
      const f = synthetic.renderView(body, a, { landmarkNoisePx: 0.5, seed: a + 1 });
      const est = estimateYaw(f, calib, { priorDeg: a + 10 })!;
      expect(Math.abs(angleDiff(est.yawDeg, a))).toBeLessThan(3);
    }
  });

  it('phân biệt xoay sai chiều ở góc 45° dù góc dự kiến là +45', () => {
    const f = synthetic.renderView(body, -45);
    const est = estimateYaw(f, calib, { priorDeg: 0 })!;
    expect(Math.abs(angleDiff(est.yawDeg, -45))).toBeLessThan(3);
  });

  it('bám liên tục khi MediaPipe nhầm trái/phải lúc quay lưng', () => {
    let prev = 0;
    for (let a = 0; a <= 345; a += 5) {
      const f = synthetic.renderView(body, a, { swapLabelsWhenBack: true, landmarkNoisePx: 0.5, seed: a + 5 });
      const est = estimateYaw(f, calib, { priorDeg: prev })!;
      expect(Math.abs(angleDiff(est.yawDeg, a))).toBeLessThan(4);
      prev = est.yawDeg;
    }
  });
});
