import { LM } from './landmarks.js';
import { angleDiff, circularMean, vis } from './math.js';
import { maskExtent } from './silhouette.js';
import type { CapturedView, PoseFrame } from './types.js';
import { calibrateFront, estimateYaw, torsoMetrics, worldYaw, type YawCalibration } from './yaw.js';

export interface CaptureOptions {
  /** Các góc cần chụp theo thứ tự (độ). Mặc định 8 góc cách nhau 45°. Góc đầu tiên phải là 0. */
  targets?: number[];
  /** Sai số góc cho phép (độ). */
  toleranceDeg?: number;
  /** Phải đứng yên bao lâu thì chụp (ms). */
  holdMs?: number;
  /** Mức xê dịch tối đa của các điểm thân trong lúc giữ yên, tính theo chiều dài thân. */
  stillness?: number;
  /** Chiều cao người tối thiểu so với chiều cao ảnh. */
  minFill?: number;
  /** Kiểm tra hai tay dang ra khỏi thân ở các góc chính diện và quay lưng. */
  checkArms?: boolean;
}

export type GuideHint =
  | 'no_person'
  | 'step_back'
  | 'move_closer'
  | 'show_full_body'
  | 'face_camera'
  | 'arms_out'
  | 'turn_left'
  | 'turn_right'
  | 'hold_still'
  | 'holding'
  | 'captured'
  | 'done';

export type GuideStatus = 'aligning' | 'holding' | 'captured' | 'done';

export interface GuideState {
  status: GuideStatus;
  hint: GuideHint;
  targetIndex: number;
  targetDeg: number | null;
  /** Góc ước lượng hiện tại. */
  yawDeg: number | null;
  /** Còn phải xoay thêm bao nhiêu độ (dương: xoay sang trái của khách). */
  deltaDeg: number | null;
  /** Tiến độ giữ yên, 0..1. */
  progress: number;
  /** Ảnh vừa chụp ở lần cập nhật này (nếu có). */
  captured?: CapturedView;
  views: CapturedView[];
  calibration: YawCalibration | null;
}

interface Sample {
  t: number;
  yaw: number;
  pts: number[];
  frame: PoseFrame;
}

const DEFAULTS: Required<CaptureOptions> = {
  targets: [0, 45, 90, 135, 180, 225, 270, 315],
  toleranceDeg: 12,
  holdMs: 1000,
  stillness: 0.03,
  minFill: 0.45,
  checkArms: true,
};

const KEY_POINTS = [LM.nose, LM.leftShoulder, LM.rightShoulder, LM.leftHip, LM.rightHip, LM.leftAnkle, LM.rightAnkle];

/**
 * Bộ điều khiển luồng chụp: nhận từng khung hình (kết quả MediaPipe), trả về gợi ý cho khách
 * và tự chụp khi khách đứng đúng góc, trọn người trong khung và đứng yên đủ lâu.
 * Không phụ thuộc trình duyệt, nên kiểm thử được bằng dữ liệu giả lập.
 */
export class CaptureController {
  readonly opts: Required<CaptureOptions>;
  private idx = 0;
  private views: CapturedView[] = [];
  private calib: YawCalibration | null = null;
  private window: Sample[] = [];
  private holdStart: number | null = null;
  private lastYaw: number | null = null;
  private lastSeen = -Infinity;
  /** Tốc độ xoay (độ/ms), làm mượt, để dự đoán góc ở khung sau. */
  private velocity = 0;

  constructor(opts: CaptureOptions = {}) {
    this.opts = { ...DEFAULTS, ...opts };
    if (this.opts.targets[0] !== 0) throw new Error('Góc đầu tiên phải là 0 (chính diện) để hiệu chỉnh.');
  }

  get done(): boolean { return this.idx >= this.opts.targets.length; }
  get capturedViews(): CapturedView[] { return [...this.views]; }
  get calibration(): YawCalibration | null { return this.calib; }

  reset(): void {
    this.idx = 0; this.views = []; this.calib = null; this.window = []; this.holdStart = null; this.lastYaw = null; this.lastSeen = -Infinity; this.velocity = 0;
  }

  /** Bỏ ảnh cuối và quay lại góc đó. */
  undo(): void {
    if (!this.views.length) return;
    this.views.pop();
    this.idx = this.views.length;
    if (this.idx === 0) this.calib = null;
    this.window = []; this.holdStart = null;
  }

  update(frame: PoseFrame | null, tMs: number): GuideState {
    const o = this.opts;
    const base = (status: GuideStatus, hint: GuideHint, extra: Partial<GuideState> = {}): GuideState => ({
      status, hint,
      targetIndex: this.idx,
      targetDeg: this.done ? null : o.targets[this.idx],
      yawDeg: null, deltaDeg: null, progress: 0,
      views: this.views, calibration: this.calib,
      ...extra,
    });
    if (this.done) return base('done', 'done');
    const target = o.targets[this.idx];
    const lm = frame?.landmarks;
    if (!frame || !lm || lm.length < 33 || vis(lm[LM.leftShoulder]) < 0.3 && vis(lm[LM.rightShoulder]) < 0.3) {
      this.resetHold();
      return base('aligning', 'no_person');
    }

    // Góc xoay: bám theo góc ở khung trước nếu vừa thấy người, nếu không lấy góc mục tiêu.
    const recent = this.lastYaw != null && tMs - this.lastSeen < 600;
    if (!recent) this.velocity = 0;
    const dt = recent ? tMs - this.lastSeen : 0;
    const prior = recent ? this.lastYaw! + this.velocity * dt : target;
    let yaw: number | null = null;
    if (this.calib) {
      yaw = estimateYaw(frame, this.calib, {
        priorDeg: prior,
        biasTowardDeg: target,
        forwardFromDeg: this.views.length ? this.views[this.views.length - 1].angleDeg : null,
      })?.yawDeg ?? null;
    } else {
      yaw = worldYaw(frame)?.yawDeg ?? null;
    }
    if (yaw != null) {
      if (recent && dt > 0) {
        const v = Math.max(-0.25, Math.min(0.25, angleDiff(yaw, this.lastYaw!) / dt));
        this.velocity = this.velocity * 0.6 + v * 0.4;
      }
      this.lastYaw = yaw; this.lastSeen = tMs;
    }
    const delta = yaw != null ? angleDiff(target, yaw) : null;

    // Trọn người trong khung?
    const t = torsoMetrics(lm);
    const fullHint = this.framingHint(frame);
    if (fullHint) {
      this.resetHold();
      return base('aligning', fullHint, { yawDeg: yaw, deltaDeg: delta });
    }
    if (this.idx === 0) {
      // Chính diện: mặt phải nhìn thấy rõ.
      const face = Math.min(vis(lm[LM.nose]), vis(lm[LM.leftEye]), vis(lm[LM.rightEye]));
      if (face < 0.5 || lm[LM.leftShoulder].x <= lm[LM.rightShoulder].x) {
        this.resetHold();
        return base('aligning', 'face_camera', { yawDeg: yaw, deltaDeg: delta });
      }
    }
    if (delta == null || Math.abs(delta) > o.toleranceDeg) {
      this.resetHold();
      return base('aligning', delta == null ? 'face_camera' : delta > 0 ? 'turn_left' : 'turn_right', { yawDeg: yaw, deltaDeg: delta });
    }
    if (o.checkArms && Math.abs(Math.cos(target * Math.PI / 180)) > 0.9 && !this.armsOut(frame)) {
      this.resetHold();
      return base('aligning', 'arms_out', { yawDeg: yaw, deltaDeg: delta });
    }

    // Đứng yên?
    const pts: number[] = [];
    for (const k of KEY_POINTS) { pts.push(lm[k].x / t.torsoHeight, lm[k].y / t.torsoHeight); }
    this.window.push({ t: tMs, yaw: yaw!, pts, frame });
    while (this.window.length && tMs - this.window[0].t > o.holdMs) this.window.shift();
    if (this.holdStart == null) this.holdStart = tMs;
    const moving = this.movement() > o.stillness;
    if (moving) {
      this.holdStart = tMs;
      this.window = this.window.slice(-1);
      return base('holding', 'hold_still', { yawDeg: yaw, deltaDeg: delta, progress: 0 });
    }
    const progress = Math.min(1, (tMs - this.holdStart) / o.holdMs);
    if (progress < 1) return base('holding', 'holding', { yawDeg: yaw, deltaDeg: delta, progress });

    // Chụp.
    const windowFrames = this.window.map((s) => s.frame);
    if (this.idx === 0) this.calib = calibrateFront(windowFrames);
    const angle = this.idx === 0 ? 0 : circularMean(this.window.map((s) => s.yaw));
    const view: CapturedView = { angleDeg: angle, targetDeg: target, frame };
    this.views.push(view);
    this.idx++;
    this.resetHold();
    return { ...base(this.done ? 'done' : 'captured', this.done ? 'done' : 'captured', { yawDeg: yaw, deltaDeg: delta, progress: 1 }), captured: view, targetIndex: this.idx - 1, targetDeg: target };
  }

  private resetHold(): void { this.holdStart = null; this.window = []; }

  private movement(): number {
    const w = this.window;
    if (w.length < 2) return 0;
    const n = w[0].pts.length;
    let max = 0;
    for (let i = 0; i < n; i++) {
      let mn = Infinity, mx = -Infinity;
      for (const s of w) { mn = Math.min(mn, s.pts[i]); mx = Math.max(mx, s.pts[i]); }
      max = Math.max(max, mx - mn);
    }
    return max;
  }

  private framingHint(frame: PoseFrame): GuideHint | null {
    const lm = frame.landmarks;
    const feet = Math.max(vis(lm[LM.leftAnkle]), vis(lm[LM.rightAnkle]), vis(lm[LM.leftHeel]), vis(lm[LM.rightHeel]));
    const inFrame = (p: { x: number; y: number }) => p.x >= 0 && p.y >= 0 && p.x < frame.width && p.y < frame.height;
    if (feet < 0.4 || !inFrame(lm[LM.leftAnkle]) || !inFrame(lm[LM.rightAnkle])) return 'show_full_body';
    if (frame.mask) {
      const ext = maskExtent(frame.mask);
      if (ext.top < 0) return 'no_person';
      if (ext.top <= 1 || ext.bottom >= frame.mask.height - 2) return 'step_back';
      if ((ext.bottom - ext.top) / frame.mask.height < this.opts.minFill) return 'move_closer';
    } else {
      const top = lm[LM.nose].y, bottom = Math.max(lm[LM.leftHeel].y, lm[LM.rightHeel].y);
      if (top < frame.height * 0.06 || bottom > frame.height * 0.98) return 'step_back';
      if ((bottom - top) / frame.height < this.opts.minFill * 0.9) return 'move_closer';
    }
    return null;
  }

  /** Hai cổ tay nằm ngoài hông một khoảng. */
  private armsOut(frame: PoseFrame): boolean {
    const lm = frame.landmarks;
    const t = torsoMetrics(lm);
    const hipHalf = Math.abs(lm[LM.leftHip].x - lm[LM.rightHip].x) / 2;
    const need = hipHalf + 0.35 * t.torsoHeight;
    const cx = t.hipMid.x;
    return Math.abs(lm[LM.leftWrist].x - cx) > need && Math.abs(lm[LM.rightWrist].x - cx) > need;
  }
}
