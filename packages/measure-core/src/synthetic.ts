import { LM } from './landmarks.js';
import { DEG, ellipsePerimeter } from './math.js';
import type { GuideState } from './capture.js';
import type { CapturedView, Landmark, PoseFrame } from './types.js';

/**
 * Người giả lập để kiểm thử và chạy demo không cần camera.
 * Thân là chồng các mặt cắt elip theo độ cao; chân, tay, đầu là các khối elip/trụ.
 * Toạ độ thân người: bx hướng sang trái của người đó, bf hướng ra phía trước, đơn vị cm, độ cao tính từ sàn.
 */
export interface SyntheticBodyParams {
  heightCm?: number;
  chest?: number;
  waist?: number;
  hip?: number;
  thigh?: number;
  /** Tỉ lệ dày/ngang của ngực, eo, hông. */
  chestDepth?: number;
  waistDepth?: number;
  hipDepth?: number;
  /** Góc dang tay so với thân (độ). */
  armAbductionDeg?: number;
  /** Nửa khoảng cách hai bàn chân (cm). */
  footHalfGap?: number;
}

interface Level { level: number; a: number; b: number; cf: number }

export interface SyntheticBody {
  p: Required<SyntheticBodyParams>;
  torso: Level[];
  levels: { shoulder: number; chest: number; waist: number; hip: number; crotch: number; hipJoint: number; knee: number; ankle: number; chin: number };
  shoulderX: number;
  hipX: number;
  armLength: number;
}

const solveA = (C: number, k: number) => C / ellipsePerimeter(1, k);

export function createBody(params: SyntheticBodyParams = {}): SyntheticBody {
  const p: Required<SyntheticBodyParams> = {
    heightCm: 165, chest: 88, waist: 70, hip: 94, thigh: 55,
    chestDepth: 0.72, waistDepth: 0.78, hipDepth: 0.75,
    armAbductionDeg: 40, footHalfGap: 13,
    ...params,
  };
  const H = p.heightCm;
  const lv = {
    shoulder: 0.818 * H, chest: 0.72 * H, waist: 0.62 * H, hip: 0.52 * H, crotch: 0.47 * H,
    hipJoint: 0.53 * H, knee: 0.285 * H, ankle: 0.04 * H, chin: 0.87 * H,
  };
  const ca = solveA(p.chest, p.chestDepth), wa = solveA(p.waist, p.waistDepth), ha = solveA(p.hip, p.hipDepth);
  const shoulderX = 0.105 * H;
  // Bảng mặt cắt thân theo độ cao (nội suy tuyến tính). cf: tâm lệch trước/sau.
  const torso: Level[] = [
    { level: lv.crotch, a: ha * 0.93, b: ha * p.hipDepth * 0.95, cf: -1.5 },
    { level: lv.hip, a: ha, b: ha * p.hipDepth, cf: -2 },
    { level: (lv.hip + lv.waist) / 2, a: (ha + wa) / 2 * 0.99, b: (ha * p.hipDepth + wa * p.waistDepth) / 2, cf: -0.5 },
    { level: lv.waist, a: wa, b: wa * p.waistDepth, cf: 0.5 },
    { level: (lv.waist + lv.chest) / 2, a: (wa + ca) / 2 * 0.99, b: (wa * p.waistDepth + ca * p.chestDepth) / 2, cf: 1.2 },
    { level: lv.chest, a: ca, b: ca * p.chestDepth, cf: 2 },
    { level: 0.76 * H, a: ca * 0.985, b: ca * p.chestDepth * 0.96, cf: 1.2 },
    { level: lv.shoulder, a: shoulderX * 1.08, b: ca * p.chestDepth * 0.75, cf: 0 },
    { level: lv.shoulder + 0.012 * H, a: shoulderX * 0.5, b: ca * p.chestDepth * 0.55, cf: 0 },
  ];
  return { p, torso, levels: lv, shoulderX, hipX: 0.055 * H, armLength: 0.335 * H };
}

function interpTorso(body: SyntheticBody, level: number): Level | null {
  const t = body.torso;
  if (level < t[0].level || level > t[t.length - 1].level) return null;
  for (let i = 0; i < t.length - 1; i++) {
    const p = t[i], q = t[i + 1];
    if (level >= p.level && level <= q.level) {
      const u = (level - p.level) / (q.level - p.level);
      return { level, a: p.a + (q.a - p.a) * u, b: p.b + (q.b - p.b) * u, cf: p.cf + (q.cf - p.cf) * u };
    }
  }
  return null;
}

/** Chu vi thật của thân tại một độ cao (bao lồi = elip). */
export function trueCircumference(body: SyntheticBody, level: number): number | null {
  const s = interpTorso(body, level);
  return s ? ellipsePerimeter(s.a, s.b) : null;
}

/** Giá trị lớn nhất/nhỏ nhất của chu vi thật trong một khoảng độ cao. */
export function trueExtreme(body: SyntheticBody, lo: number, hi: number, mode: 'max' | 'min'): number {
  let best = mode === 'max' ? -Infinity : Infinity;
  for (let L = lo; L <= hi; L += 0.25) {
    const c = trueCircumference(body, L);
    if (c == null) continue;
    best = mode === 'max' ? Math.max(best, c) : Math.min(best, c);
  }
  return best;
}

interface Blob { bx: number; bf: number; a: number; b: number }

function legAt(body: SyntheticBody, level: number): { x: number; r: number } | null {
  const lv = body.levels;
  if (level > lv.crotch || level < 0) return null;
  const thighR = body.p.thigh / (2 * Math.PI);
  const kneeR = 0.38 * body.p.thigh / (2 * Math.PI) * 1.75;
  const ankleR = 3.4;
  const xTop = Math.max(body.hipX + 0.2, thighR + 1.0), xBot = body.p.footHalfGap;
  const u = level / lv.crotch; // 0 ở sàn, 1 ở đáy chậu
  const x = xBot + (xTop - xBot) * u;
  let r: number;
  if (level >= lv.knee) r = kneeR + (thighR - kneeR) * Math.pow((level - lv.knee) / (lv.crotch - lv.knee), 0.8);
  else if (level >= lv.ankle) r = ankleR + (kneeR - ankleR) * ((level - lv.ankle) / (lv.knee - lv.ankle));
  else r = ankleR * 1.1;
  // Đầu đùi ngay dưới đáy chậu thuôn nhẹ vào hông.
  return { x, r };
}

/** Các khối cắt qua một độ cao. */
function blobsAt(body: SyntheticBody, level: number): Blob[] {
  const out: Blob[] = [];
  const H = body.p.heightCm, lv = body.levels;
  const t = interpTorso(body, level);
  if (t) out.push({ bx: 0, bf: t.cf, a: t.a, b: t.b });
  const leg = legAt(body, level);
  if (leg) { out.push({ bx: leg.x, bf: 0, a: leg.r, b: leg.r }); out.push({ bx: -leg.x, bf: 0, a: leg.r, b: leg.r }); }
  if (level < 0.025 * H) {
    // Bàn chân dài về phía trước.
    for (const s of [1, -1]) out.push({ bx: s * body.p.footHalfGap, bf: 6, a: 4.5, b: 12 });
  }
  // Cổ và đầu.
  if (level > lv.shoulder && level <= lv.chin) out.push({ bx: 0, bf: 0, a: 5.8, b: 6.2 });
  const headC = (lv.chin + H) / 2, headR = (H - lv.chin) / 2;
  if (level > lv.chin - 2 && level <= H) {
    const k = Math.sqrt(Math.max(0, 1 - ((level - headC) / headR) ** 2));
    if (k > 0) out.push({ bx: 0, bf: 0.5, a: 7.6 * k, b: 9.6 * k });
  }
  // Tay: đoạn thẳng từ khớp vai, dang ra một góc.
  const ab = body.p.armAbductionDeg * DEG;
  const top = lv.shoulder, bottom = lv.shoulder - body.armLength * Math.cos(ab);
  if (level <= top && level >= bottom - 9) {
    const u = Math.min(1, (top - level) / (top - bottom));
    const x = body.shoulderX + body.armLength * Math.sin(ab) * u + (level < bottom ? (bottom - level) * Math.tan(ab) : 0);
    const r = level < bottom ? 3.2 : 5.0 - 2.0 * u;
    for (const s of [1, -1]) out.push({ bx: s * x, bf: 0, a: r, b: level < bottom ? 1.6 : r });
  }
  return out;
}

export interface RenderOptions {
  width?: number;
  height?: number;
  /** Lệch tâm người theo chiều ngang (pixel). */
  offsetX?: number;
  /** Nhiễu mép mặt nạ (pixel). */
  edgeNoisePx?: number;
  /** Nhiễu điểm mốc (pixel). */
  landmarkNoisePx?: number;
  /** Giả lập lỗi của MediaPipe: khi quay lưng thì đổi nhãn trái/phải. */
  swapLabelsWhenBack?: boolean;
  seed?: number;
}

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

const project = (bx: number, bf: number, yawDeg: number) => {
  const c = Math.cos(yawDeg * DEG), s = Math.sin(yawDeg * DEG);
  return { X: bx * c + bf * s, Z: bx * s - bf * c };
};

/** Toạ độ 3D (thân người) của 33 điểm mốc. */
function joints(body: SyntheticBody): { bx: number; bf: number; level: number }[] {
  const H = body.p.heightCm, lv = body.levels;
  const ab = body.p.armAbductionDeg * DEG;
  const armX = (u: number) => body.shoulderX + body.armLength * Math.sin(ab) * u;
  const armL = (u: number) => lv.shoulder - body.armLength * Math.cos(ab) * u;
  const legX = (level: number) => legAt(body, Math.min(level, lv.crotch))!.x;
  const j: { bx: number; bf: number; level: number }[] = new Array(33);
  const sym = (iL: number, iR: number, bx: number, bf: number, level: number) => { j[iL] = { bx, bf, level }; j[iR] = { bx: -bx, bf, level }; };
  j[LM.nose] = { bx: 0, bf: 10, level: 0.93 * H };
  sym(LM.leftEyeInner, LM.rightEyeInner, 1.6, 8.6, 0.945 * H);
  sym(LM.leftEye, LM.rightEye, 3.2, 8.4, 0.945 * H);
  sym(LM.leftEyeOuter, LM.rightEyeOuter, 4.6, 7.8, 0.945 * H);
  sym(LM.leftEar, LM.rightEar, 7.6, 0, 0.935 * H);
  sym(LM.mouthLeft, LM.mouthRight, 2.4, 8.8, 0.905 * H);
  sym(LM.leftShoulder, LM.rightShoulder, body.shoulderX, 0, lv.shoulder);
  sym(LM.leftElbow, LM.rightElbow, armX(0.52), 0, armL(0.52));
  sym(LM.leftWrist, LM.rightWrist, armX(1), 0, armL(1));
  sym(LM.leftPinky, LM.rightPinky, armX(1.12), -1, armL(1.12));
  sym(LM.leftIndex, LM.rightIndex, armX(1.14), 1, armL(1.14));
  sym(LM.leftThumb, LM.rightThumb, armX(1.06), 2, armL(1.06));
  sym(LM.leftHip, LM.rightHip, body.hipX, 0, lv.hipJoint);
  sym(LM.leftKnee, LM.rightKnee, legX(lv.knee), 0.5, lv.knee);
  sym(LM.leftAnkle, LM.rightAnkle, legX(lv.ankle), 0, lv.ankle);
  sym(LM.leftHeel, LM.rightHeel, legX(0), -3, 0.012 * H);
  sym(LM.leftFootIndex, LM.rightFootIndex, legX(0), 16, 0.003 * H);
  return j;
}

/** Vẽ bóng người và điểm mốc ở một góc xoay (chiếu song song). */
export function renderView(body: SyntheticBody, yawDeg: number, opts: RenderOptions = {}): PoseFrame {
  const W = opts.width ?? 480, Hpx = opts.height ?? 640;
  const H = body.p.heightCm;
  const ppc = (0.8 * Hpx) / H; // pixel mỗi cm
  const floorY = 0.9 * Hpx;
  const cx = W / 2 + (opts.offsetX ?? 0);
  const rand = rng(opts.seed ?? Math.round(yawDeg * 7919 + 13));
  const data = new Uint8Array(W * Hpx);
  const noise = opts.edgeNoisePx ?? 0;
  for (let y = 0; y < Hpx; y++) {
    const level = (floorY - (y + 0.5)) / ppc;
    if (level < 0 || level > H) continue;
    for (const b of blobsAt(body, level)) {
      const c = project(b.bx, b.bf, yawDeg);
      const half = Math.sqrt((b.a * Math.cos(yawDeg * DEG)) ** 2 + (b.b * Math.sin(yawDeg * DEG)) ** 2);
      let x0 = cx + (c.X - half) * ppc, x1 = cx + (c.X + half) * ppc;
      if (noise) { x0 += (rand() * 2 - 1) * noise; x1 += (rand() * 2 - 1) * noise; }
      const i0 = Math.max(0, Math.round(x0)), i1 = Math.min(W, Math.round(x1));
      for (let x = i0; x < i1; x++) data[y * W + x] = 1;
    }
  }
  const lnoise = opts.landmarkNoisePx ?? 0;
  const cosY = Math.cos(yawDeg * DEG);
  const faceVis = Math.max(0.05, Math.min(0.99, 0.5 + 0.7 * cosY));
  const hipLevel = body.levels.hipJoint;
  const js = joints(body);
  const landmarks: Landmark[] = [], world: Landmark[] = [];
  js.forEach((jt, i) => {
    const pr = project(jt.bx, jt.bf, yawDeg);
    const face = i <= 10;
    const v = face ? (i === LM.leftEar || i === LM.rightEar ? 0.6 : faceVis) : 0.95;
    landmarks.push({
      x: cx + pr.X * ppc + (rand() * 2 - 1) * lnoise,
      y: floorY - jt.level * ppc + (rand() * 2 - 1) * lnoise,
      z: pr.Z * ppc,
      visibility: v,
    });
    world.push({ x: pr.X / 100, y: -(jt.level - hipLevel) / 100, z: pr.Z / 100, visibility: v });
  });
  if (opts.swapLabelsWhenBack && cosY < -0.2) {
    for (const [a, b] of [[1, 4], [2, 5], [3, 6], [7, 8], [9, 10], [11, 12], [13, 14], [15, 16], [17, 18], [19, 20], [21, 22], [23, 24], [25, 26], [27, 28], [29, 30], [31, 32]]) {
      [landmarks[a], landmarks[b]] = [landmarks[b], landmarks[a]];
      [world[a], world[b]] = [world[b], world[a]];
    }
    // MediaPipe tưởng người đang nhìn thẳng, nên độ sâu cũng bị lật.
    for (const p of [...landmarks, ...world]) p.z = -(p.z ?? 0);
  }
  return { landmarks, worldLandmarks: world, mask: { width: W, height: Hpx, data }, width: W, height: Hpx };
}

/** Bộ ảnh chụp ở các góc cho trước. */
export function renderViews(body: SyntheticBody, angles: number[], opts: RenderOptions & { angleNoiseDeg?: number } = {}): CapturedView[] {
  const rand = rng((opts.seed ?? 1) * 31 + 7);
  return angles.map((a, i) => {
    const err = opts.angleNoiseDeg ? (rand() * 2 - 1) * opts.angleNoiseDeg : 0;
    return { angleDeg: a, targetDeg: a, frame: renderView(body, a + err, { ...opts, seed: (opts.seed ?? 1) + i * 101 }) };
  });
}

/**
 * Người giả lập làm theo lời nhắc: xoay khi được bảo xoay, đứng yên khi đang giữ.
 * Dùng để thử toàn bộ luồng mà không cần camera.
 */
export class SimPerson {
  yaw = 0;
  private sway = 0;
  private pause = 0;
  private t = 0;
  readonly body: SyntheticBody;

  constructor(params: SyntheticBodyParams = {}) {
    this.body = createBody({ armAbductionDeg: 40, ...params });
  }

  step(dtMs: number, last: Pick<GuideState, 'captured' | 'hint' | 'deltaDeg'> | null): PoseFrame {
    this.t += dtMs;
    const dt = dtMs / 1000;
    if (last?.captured) this.pause = 700;
    if (this.pause > 0) this.pause -= dtMs;
    else if (last && last.deltaDeg != null && last.hint !== 'hold_still' && (last.hint === 'turn_left' || last.hint === 'turn_right' || Math.abs(last.deltaDeg) > 5)) {
      // Xoay nhanh khi còn xa, chậm lại khi gần đúng góc (như người thật nhìn vòng chỉ dẫn).
      const speed = Math.abs(last.deltaDeg) > 20 ? 75 : 20;
      this.yaw += Math.sign(last.deltaDeg) * Math.min(Math.abs(last.deltaDeg), speed * dt);
    }
    // Lắc nhẹ như người thật.
    this.sway = Math.sin(this.t / 700) * 1.2;
    return renderView(this.body, this.yaw + this.sway, {
      width: 360, height: 480,
      edgeNoisePx: 0.6, landmarkNoisePx: 0.4,
      swapLabelsWhenBack: true,
      offsetX: Math.sin(this.t / 1900) * 3,
      seed: Math.round(this.t),
    });
  }
}
