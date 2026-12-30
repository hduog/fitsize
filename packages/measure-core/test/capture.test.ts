import { describe, expect, it } from 'vitest';
import { angleDiff, CaptureController, synthetic, type GuideState } from '../src/index.js';

const body = synthetic.createBody({});
const TARGETS = [0, 45, 90, 135, 180, 225, 270, 315];

/** Khách xoay từ góc này sang góc kia với tốc độ cho trước, dừng ở mỗi góc một lúc. */
function simulate(c: CaptureController, plan: { yaw: number; ms: number }[], fps = 15, opts: synthetic.RenderOptions = {}) {
  const states: GuideState[] = [];
  let t = 0, yaw = plan[0].yaw;
  for (const step of plan) {
    const n = Math.round((step.ms / 1000) * fps);
    const from = yaw;
    for (let i = 1; i <= n; i++) {
      t += 1000 / fps;
      yaw = from + (step.yaw - from) * Math.min(1, (i / n) * 3); // xoay nhanh rồi đứng
      states.push(c.update(synthetic.renderView(body, yaw, { ...opts, seed: Math.round(t) }), t));
    }
  }
  return states;
}

describe('CaptureController', () => {
  it('chụp đủ 8 góc theo thứ tự khi khách xoay và dừng ở từng góc', () => {
    const c = new CaptureController();
    const plan = TARGETS.flatMap((a) => [{ yaw: a, ms: 1800 }]);
    simulate(c, plan, 15, { swapLabelsWhenBack: true, landmarkNoisePx: 0.3 });
    expect(c.done).toBe(true);
    const views = c.capturedViews;
    expect(views.map((v) => v.targetDeg)).toEqual(TARGETS);
    for (const v of views) expect(Math.abs(angleDiff(v.angleDeg, v.targetDeg!))).toBeLessThan(5);
  });

  it('không chụp khi khách cứ xoay liên tục', () => {
    const c = new CaptureController();
    const states: GuideState[] = [];
    let t = 0;
    // Đứng chính diện đủ lâu để chụp góc đầu, sau đó xoay đều 60°/giây không dừng.
    for (let i = 0; i < 30; i++) { t += 66; states.push(c.update(synthetic.renderView(body, 0), t)); }
    expect(c.capturedViews).toHaveLength(1);
    for (let i = 0; i < 90; i++) { t += 66; states.push(c.update(synthetic.renderView(body, 4 * i), t)); }
    expect(c.capturedViews).toHaveLength(1);
  });

  it('nhắc dang tay khi tay buông sát người ở góc chính diện', () => {
    const c = new CaptureController();
    const b = synthetic.createBody({ armAbductionDeg: 4 });
    const s = c.update(synthetic.renderView(b, 0), 0);
    expect(s.hint).toBe('arms_out');
  });

  it('nhắc lùi lại khi người bị cắt khỏi khung', () => {
    const c = new CaptureController();
    const f = synthetic.renderView(body, 0);
    // Xoá phần dưới mặt nạ và đẩy điểm chân ra ngoài ảnh.
    const cut = { ...f, landmarks: f.landmarks.map((p) => ({ ...p })) };
    for (const i of [27, 28, 29, 30, 31, 32]) cut.landmarks[i].y = f.height + 20;
    expect(c.update(cut, 0).hint).toBe('show_full_body');
  });

  it('chỉ hướng xoay đúng chiều', () => {
    const c = new CaptureController();
    simulate(c, [{ yaw: 0, ms: 1500 }]);
    expect(c.capturedViews).toHaveLength(1);
    expect(c.update(synthetic.renderView(body, 10), 5000).hint).toBe('turn_left');
    expect(c.update(synthetic.renderView(body, 80), 5100).hint).toBe('turn_right');
  });

  it('undo bỏ ảnh vừa chụp', () => {
    const c = new CaptureController();
    simulate(c, [{ yaw: 0, ms: 1500 }, { yaw: 45, ms: 1800 }]);
    expect(c.capturedViews).toHaveLength(2);
    c.undo();
    expect(c.capturedViews).toHaveLength(1);
  });
});

describe('Toàn bộ luồng với người giả lập làm theo lời nhắc', () => {
  for (const heightCm of [152, 165, 181]) {
    it(`chụp đủ 8 góc và đo đúng (cao ${heightCm} cm)`, async () => {
      const { measureBody, isMeasureError } = await import('../src/index.js');
      const c = new CaptureController();
      const p = new synthetic.SimPerson({ heightCm });
      let last: GuideState | null = null, t = 0, maxErr = 0;
      while (!c.done && t < 60000) {
        t += 66;
        last = c.update(p.step(66, last), t);
        if (last.yawDeg != null && c.calibration) maxErr = Math.max(maxErr, Math.abs(angleDiff(last.yawDeg, p.yaw)));
      }
      expect(c.done).toBe(true);
      expect(t).toBeLessThan(45000);
      expect(maxErr).toBeLessThan(8);
      const r = measureBody(c.capturedViews, { heightCm });
      if (isMeasureError(r)) throw new Error(r.error);
      expect(Math.abs(r.measurements.waist! / p.body.p.waist - 1)).toBeLessThan(0.03);
      expect(Math.abs(r.measurements.hip! / p.body.p.hip - 1)).toBeLessThan(0.03);
      expect(Math.abs(r.measurements.chest! / p.body.p.chest - 1)).toBeLessThan(0.03);
    });
  }
});
