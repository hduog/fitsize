import { describe, expect, it } from 'vitest';
import { isMeasureError, measureBody, synthetic, type MeasureResult } from '../src/index.js';

const EIGHT = [0, 45, 90, 135, 180, 225, 270, 315];

function run(params: synthetic.SyntheticBodyParams, angles: number[], opts: synthetic.RenderOptions & { angleNoiseDeg?: number } = {}) {
  const body = synthetic.createBody(params);
  const views = synthetic.renderViews(body, angles, opts);
  const r = measureBody(views, { heightCm: body.p.heightCm });
  if (isMeasureError(r)) throw new Error(r.error);
  return { body, r };
}

/** Chu vi thật lớn/nhỏ nhất trong đúng các vùng mà thuật toán tìm. */
function truth(body: synthetic.SyntheticBody, r: MeasureResult) {
  const { shoulder, torso: T, crotch } = r.levels;
  return {
    chest: synthetic.trueExtreme(body, shoulder - 0.4 * T, shoulder - 0.16 * T, 'max'),
    waist: synthetic.trueExtreme(body, shoulder - 0.84 * T, shoulder - 0.48 * T, 'min'),
    hip: synthetic.trueExtreme(body, Math.max(crotch + 1, shoulder - 1.22 * T), shoulder - 0.86 * T, 'max'),
  };
}

const rel = (a: number | null, b: number) => Math.abs((a ?? NaN) / b - 1);

describe('measureBody với người giả lập', () => {
  it('8 góc, tay dang 40°: ngực, eo, hông sai dưới 1.5%', () => {
    const { body, r } = run({}, EIGHT, { edgeNoisePx: 0.5 });
    const t = truth(body, r);
    expect(rel(r.measurements.chest, t.chest)).toBeLessThan(0.015);
    expect(rel(r.measurements.waist, t.waist)).toBeLessThan(0.015);
    expect(rel(r.measurements.hip, t.hip)).toBeLessThan(0.015);
    // Vị trí tìm được gần vị trí thật.
    expect(Math.abs(r.sections.waist!.levelCm - body.levels.waist)).toBeLessThan(3);
    expect(Math.abs(r.sections.hip!.levelCm - body.levels.hip)).toBeLessThan(3);
    expect(r.quality.directions).toBe(4);
    expect(r.quality.warnings).toEqual([]);
  });

  it('khớp với số đo khai báo của người giả lập', () => {
    const { body, r } = run({ chest: 96, waist: 82, hip: 98, heightCm: 172 }, EIGHT);
    expect(rel(r.measurements.chest, body.p.chest)).toBeLessThan(0.02);
    expect(rel(r.measurements.waist, body.p.waist)).toBeLessThan(0.02);
    expect(rel(r.measurements.hip, body.p.hip)).toBeLessThan(0.02);
    expect(rel(r.measurements.thigh, body.p.thigh)).toBeLessThan(0.08);
    expect(Math.abs(r.measurements.inseam! - body.levels.crotch)).toBeLessThan(2);
  });

  it('tay dang hẹp (20°) dính vào thân ở góc 45°: vẫn sai dưới 2% nhờ loại phần tay', () => {
    const { body, r } = run({ armAbductionDeg: 20 }, EIGHT, { edgeNoisePx: 0.5 });
    const t = truth(body, r);
    expect(rel(r.measurements.chest, t.chest)).toBeLessThan(0.02);
    expect(rel(r.measurements.waist, t.waist)).toBeLessThan(0.02);
    expect(rel(r.measurements.hip, t.hip)).toBeLessThan(0.02);
    expect(r.quality.warnings).toContain('arms_touching_body');
  });

  it('khách đứng lệch góc tới ±5° so với góc mục tiêu: sai dưới 2.5%', () => {
    const { body, r } = run({}, EIGHT, { angleNoiseDeg: 5, edgeNoisePx: 0.5, landmarkNoisePx: 1, seed: 3 });
    const t = truth(body, r);
    expect(rel(r.measurements.chest, t.chest)).toBeLessThan(0.025);
    expect(rel(r.measurements.waist, t.waist)).toBeLessThan(0.025);
    expect(rel(r.measurements.hip, t.hip)).toBeLessThan(0.025);
  });

  it('khách đứng xê dịch ngang giữa các ảnh không ảnh hưởng', () => {
    const body = synthetic.createBody({});
    const views = EIGHT.map((a, i) => ({ angleDeg: a, frame: synthetic.renderView(body, a, { offsetX: (i % 3 - 1) * 25 }) }));
    const r = measureBody(views, { heightCm: 165 });
    if (isMeasureError(r)) throw new Error(r.error);
    const t = truth(body, r);
    expect(rel(r.measurements.waist, t.waist)).toBeLessThan(0.015);
  });

  it('chỉ có chính diện và nghiêng: vẫn ra số, sai dưới 3%', () => {
    const { body, r } = run({}, [0, 90]);
    const t = truth(body, r);
    expect(rel(r.measurements.chest, t.chest)).toBeLessThan(0.03);
    expect(rel(r.measurements.waist, t.waist)).toBeLessThan(0.03);
    expect(r.quality.warnings).toContain('large_angle_gap');
  });

  it('chỉ có chính diện: dùng tỉ lệ mặc định và cảnh báo', () => {
    const { r } = run({}, [0]);
    expect(r.measurements.waist).not.toBeNull();
    expect(r.quality.warnings).toContain('single_direction');
  });

  it('báo lỗi khi không có ảnh hợp lệ', () => {
    expect(measureBody([], { heightCm: 165 })).toEqual({ error: 'no_valid_view' });
  });
});
