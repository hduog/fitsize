import { LM } from './landmarks.js';
import { angleDiff, DEG, dist2d, ellipsePerimeter, median, vis, wrap360 } from './math.js';
import { cauchyPerimeter, ellipseWidth, fitEllipse, mergeDirections, type EllipseFit, type WidthSample } from './section.js';
import { levelAtRow, rowAtLevel, runAt, torsoWidthAt, viewGeometry, type Run, type ViewGeometry } from './silhouette.js';
import type { CapturedView, Measurements, QualityReport, SectionResult } from './types.js';

export interface MeasureOptions {
  heightCm: number;
  /** Bước dò theo chiều cao (cm). */
  stepCm?: number;
}

/** Một mẫu bề ngang tại một độ cao trong một ảnh (để vẽ lại lên ảnh). */
export interface LevelSample {
  viewIndex: number;
  directionDeg: number;
  widthCm: number;
  run: Run;
  /** Có cánh tay dính vào mép thân ở hàng này không. */
  armMerged: boolean;
}

export interface ProfilePoint {
  levelCm: number;
  circumference: number | null;
  directions: number;
}

export interface MeasureResult {
  measurements: Measurements;
  sections: { chest: SectionResult | null; waist: SectionResult | null; hip: SectionResult | null };
  /** Chu vi thân theo độ cao (để vẽ biểu đồ). */
  profile: ProfilePoint[];
  /** Các độ cao mốc (cm từ sàn). */
  levels: { shoulder: number; hipJoint: number; crotch: number; torso: number };
  /** Các đoạn đo đã dùng ở từng ảnh, theo tên mặt cắt. */
  overlays: { name: string; samples: LevelSample[] }[];
  quality: QualityReport;
}

interface PreparedView {
  index: number;
  view: CapturedView;
  g: ViewGeometry;
  directionDeg: number;
  torsoPx: number;
}

/** Vị trí x của tâm cánh tay ở hàng y (theo đoạn vai-khuỷu-cổ tay), nếu cánh tay đi qua hàng đó. */
function armXsAt(view: CapturedView, y: number): number[] {
  const lm = view.frame.landmarks;
  const out: number[] = [];
  for (const [s, e, w] of [[LM.leftShoulder, LM.leftElbow, LM.leftWrist], [LM.rightShoulder, LM.rightElbow, LM.rightWrist]]) {
    if (Math.min(vis(lm[e]), vis(lm[w])) < 0.3) continue;
    for (const [p, q] of [[lm[s], lm[e]], [lm[e], lm[w]]]) {
      const y0 = Math.min(p.y, q.y), y1 = Math.max(p.y, q.y);
      if (y < y0 || y > y1 || y1 - y0 < 1e-6) continue;
      const t = (y - p.y) / (q.y - p.y);
      out.push(p.x + (q.x - p.x) * t);
    }
  }
  return out;
}

function samplesAtLevel(views: PreparedView[], levelCm: number): LevelSample[] {
  const out: LevelSample[] = [];
  for (const v of views) {
    const r = torsoWidthAt(v.view.frame, v.g, levelCm);
    if (!r) continue;
    const margin = 0.12 * v.torsoPx;
    const armMerged = armXsAt(v.view, r.run.y).some((ax) => {
      const inside = ax > r.run.x0 - margin * 0.25 && ax < r.run.x1 + margin * 0.25;
      const nearEdge = Math.min(Math.abs(ax - r.run.x0), Math.abs(ax - r.run.x1)) < margin;
      return inside && nearEdge;
    });
    out.push({ viewIndex: v.index, directionDeg: v.directionDeg, widthCm: r.widthCm, run: r.run, armMerged });
  }
  return out;
}

interface SectionCalc {
  circumference: number | null;
  merged: WidthSample[];
  ellipse: EllipseFit | null;
  mismatch: number;
  corrected: number;
}

/** Gộp các mẫu của một độ cao thành chu vi. Mẫu có tay dính vào thân được thay bằng giá trị elip dự đoán. */
function sectionFromSamples(samples: LevelSample[], depthRatioFallback: number): SectionCalc {
  const clean = samples.filter((s) => !s.armMerged);
  const dirty = samples.filter((s) => s.armMerged);
  const cleanMerged = mergeDirections(clean.map((s) => ({ directionDeg: s.directionDeg, widthCm: s.widthCm })));
  let base = cleanMerged.merged;
  let ellipse = base.length >= 3 ? fitEllipse(base) : null;
  if (!ellipse && base.length === 2) {
    // Hai hướng: giả sử trục elip trùng hai hướng đó nếu chúng gần vuông góc.
    const [p, q] = base;
    const d = Math.abs(p.directionDeg - q.directionDeg);
    if (Math.min(d, 180 - d) > 60) ellipse = { a: p.widthCm / 2, b: q.widthCm / 2, angleDeg: p.directionDeg };
  }
  let corrected = 0;
  if (ellipse) {
    // Hướng có tay dính: dùng min(đo được, elip dự đoán).
    const extra = dirty.map((s) => {
      const pred = ellipseWidth(ellipse!, s.directionDeg);
      if (s.widthCm > pred) corrected++;
      return { directionDeg: s.directionDeg, widthCm: Math.min(s.widthCm, pred) };
    });
    base = mergeDirections([...base, ...extra]).merged;
  } else if (!base.length && dirty.length) {
    base = mergeDirections(dirty.map((s) => ({ directionDeg: s.directionDeg, widthCm: s.widthCm }))).merged;
  }
  let circumference: number | null = null;
  if (base.length === 1) {
    // Chỉ có một hướng: dùng tỉ lệ dày/ngang mặc định (kém chính xác).
    const w = base[0].widthCm;
    circumference = ellipsePerimeter(w / 2, (w / 2) * depthRatioFallback);
  } else if (base.length >= 2) {
    const maxGap = largestGap(base.map((s) => s.directionDeg));
    if (maxGap > 100 && ellipse) circumference = ellipsePerimeter(ellipse.a, ellipse.b);
    else circumference = cauchyPerimeter(base);
  }
  if (base.length >= 3) ellipse = fitEllipse(base) ?? ellipse;
  return { circumference, merged: base, ellipse, mismatch: cleanMerged.maxMismatch, corrected };
}

function largestGap(dirs: number[]): number {
  const d = [...dirs].sort((a, b) => a - b);
  if (d.length < 2) return 180;
  let g = 0;
  for (let i = 0; i < d.length; i++) {
    const next = i === d.length - 1 ? d[0] + 180 : d[i + 1];
    g = Math.max(g, next - d[i]);
  }
  return g;
}

const DEPTH_RATIO = { chest: 0.72, waist: 0.78, hip: 0.75, thigh: 0.95 };

/**
 * Tính số đo từ nhiều ảnh chụp ở các góc xoay khác nhau.
 *
 * Mỗi ảnh cho bề ngang bóng người tại mỗi độ cao theo một hướng (hướng = góc xoay, modulo 180).
 * Ghép các hướng lại cho ra mặt cắt; chu vi tính bằng công thức Cauchy (chu vi bao lồi = ∫ bề ngang dθ),
 * đúng với cách thước dây ôm quanh người. Vòng ngực lấy chỗ lớn nhất trong vùng ngực, eo chỗ nhỏ nhất
 * trong vùng eo, hông chỗ lớn nhất trong vùng hông.
 */
export function measureBody(views: CapturedView[], opts: MeasureOptions): MeasureResult | { error: string } {
  const heightCm = opts.heightCm;
  const step = opts.stepCm ?? 0.5;
  const prepared: PreparedView[] = [];
  views.forEach((view, index) => {
    if (!view.frame.mask || !view.frame.landmarks || view.frame.landmarks.length < 33) return;
    const g = viewGeometry(view.frame, heightCm);
    if (!g) return;
    prepared.push({ index, view, g, directionDeg: wrap360(view.angleDeg) % 180, torsoPx: Math.max(1, g.hipMid.y - g.shoulderMid.y) });
  });
  if (!prepared.length) return { error: 'no_valid_view' };
  const warnings: string[] = [];

  // Mốc độ cao: trung vị qua các ảnh.
  const shoulder = median(prepared.map((v) => levelAtRow(v.g, v.g.shoulderMid.y)))!;
  const hipJoint = median(prepared.map((v) => levelAtRow(v.g, v.g.hipMid.y)))!;
  const T = shoulder - hipJoint;

  // Ảnh chính diện (gần 0° nhất) dùng cho chiều dài và đáy chậu.
  const front = [...prepared].sort((a, b) => Math.abs(angleDiff(a.view.angleDeg, 0)) - Math.abs(angleDiff(b.view.angleDeg, 0)))[0];
  const frontOk = Math.abs(angleDiff(front.view.angleDeg, 0)) <= 25 || Math.abs(angleDiff(front.view.angleDeg, 180)) <= 25;
  if (!frontOk) warnings.push('no_front_view');

  // Đáy chậu: từ hông dò xuống ở trục giữa tới khi giữa hai chân hở ra.
  const fm = front.view.frame.mask!;
  const fx = Math.round(front.g.hipMid.x);
  let crotchY: number | null = null;
  for (let y = Math.round(front.g.hipMid.y); y < front.g.floorY; y++) {
    if (!fm.data[y * fm.width + fx]) { crotchY = y; break; }
  }
  let crotch: number;
  if (crotchY != null && levelAtRow(front.g, crotchY) > hipJoint - 0.6 * T) crotch = levelAtRow(front.g, crotchY);
  else { crotch = hipJoint - 0.15 * T; warnings.push('crotch_guessed'); }

  // Hồ sơ chu vi thân theo độ cao.
  const lo = Math.max(crotch + 1, hipJoint - 0.3 * T), hi = shoulder - 0.12 * T;
  const profile: ProfilePoint[] = [];
  const calcs = new Map<number, { calc: SectionCalc; samples: LevelSample[] }>();
  let maxMismatch = 0, armCorrections = 0;
  for (let L = lo; L <= hi; L += step) {
    const samples = samplesAtLevel(prepared, L);
    const calc = sectionFromSamples(samples, 0.75);
    profile.push({ levelCm: L, circumference: calc.circumference, directions: calc.merged.length });
    calcs.set(profile.length - 1, { calc, samples });
  }
  // Làm mượt bằng trung vị 5 điểm.
  const smooth = profile.map((p, i) => median(profile.slice(Math.max(0, i - 2), i + 3).map((q) => q.circumference)));

  const pick = (name: 'chest' | 'waist' | 'hip', a: number, b: number, mode: 'max' | 'min'): { sec: SectionResult; samples: LevelSample[] } | null => {
    let bi = -1;
    for (let i = 0; i < profile.length; i++) {
      const L = profile[i].levelCm, c = smooth[i];
      if (L < a || L > b || c == null) continue;
      if (bi < 0 || (mode === 'max' ? c > smooth[bi]! : c < smooth[bi]!)) bi = i;
    }
    if (bi < 0) return null;
    const { calc, samples } = calcs.get(bi)!;
    maxMismatch = Math.max(maxMismatch, calc.mismatch);
    armCorrections += calc.corrected;
    return {
      sec: {
        name,
        levelCm: profile[bi].levelCm,
        circumference: smooth[bi]!,
        widths: calc.merged.map((s) => ({ directionDeg: s.directionDeg, widthCm: s.widthCm })),
        ellipse: calc.ellipse,
      },
      samples,
    };
  };

  const chest = pick('chest', shoulder - 0.4 * T, shoulder - 0.16 * T, 'max');
  const waist = pick('waist', shoulder - 0.84 * T, shoulder - 0.48 * T, 'min');
  const hip = pick('hip', Math.max(crotch + 1, shoulder - 1.22 * T), shoulder - 0.86 * T, 'max');

  // Đùi: ngay dưới đáy chậu. Bề ngang từ ảnh chính diện (một chân), bề dày từ ảnh nghiêng (hai chân chồng nhau).
  const thighLevel = crotch - 0.08 * T;
  let thigh: number | null = null;
  const thighSamples: LevelSample[] = [];
  {
    const lm = front.view.frame.landmarks;
    const legHip = vis(lm[LM.leftHip]) >= vis(lm[LM.rightHip]) ? lm[LM.leftHip] : lm[LM.rightHip];
    const ty = rowAtLevel(front.g, thighLevel);
    const r = runAt(front.view.frame.mask!, ty, legHip.x);
    const hipW = hip ? hip.sec.widths.find((w) => w.directionDeg < 15 || w.directionDeg > 165)?.widthCm : null;
    if (r && (!hipW || r.width * front.g.scale < hipW * 0.75)) {
      const w = r.width * front.g.scale;
      thighSamples.push({ viewIndex: front.index, directionDeg: 0, widthCm: w, run: r, armMerged: false });
      const sides = prepared.filter((v) => Math.abs(Math.sin(v.view.angleDeg * DEG)) > 0.9);
      const depths: number[] = [];
      for (const s of sides) {
        const rr = runAt(s.view.frame.mask!, rowAtLevel(s.g, thighLevel), s.g.hipMid.x);
        if (rr) { depths.push(rr.width * s.g.scale); thighSamples.push({ viewIndex: s.index, directionDeg: 90, widthCm: rr.width * s.g.scale, run: rr, armMerged: false }); }
      }
      const d = median(depths);
      // Hai chân có thể lệch nhau trong ảnh nghiêng, nên chặn bề dày không quá 1.3 lần bề ngang.
      const depth = d != null ? Math.min(d, w * 1.3) : w * DEPTH_RATIO.thigh;
      thigh = ellipsePerimeter(w / 2, depth / 2);
    }
  }

  // Chiều dài từ ảnh chính diện.
  const lm = front.view.frame.landmarks, s = front.g.scale;
  const shoulderJoint = dist2d(lm[LM.leftShoulder], lm[LM.rightShoulder]);
  const shRun = runAt(front.view.frame.mask!, front.g.shoulderMid.y + 0.04 * front.torsoPx, front.g.shoulderMid.x);
  const shoulderPx = shRun && shRun.width < shoulderJoint * 1.4 ? shRun.width * 0.95 : shoulderJoint * 1.2;
  const armL = dist2d(lm[LM.leftShoulder], lm[LM.leftElbow]) + dist2d(lm[LM.leftElbow], lm[LM.leftWrist]);
  const armR = dist2d(lm[LM.rightShoulder], lm[LM.rightElbow]) + dist2d(lm[LM.rightElbow], lm[LM.rightWrist]);
  const armVisible = Math.max(Math.min(vis(lm[LM.leftElbow]), vis(lm[LM.leftWrist])), Math.min(vis(lm[LM.rightElbow]), vis(lm[LM.rightWrist]))) > 0.5;

  const measurements: Measurements = {
    chest: chest?.sec.circumference ?? null,
    waist: waist?.sec.circumference ?? null,
    hip: hip?.sec.circumference ?? null,
    thigh,
    shoulderWidth: frontOk ? shoulderPx * s : null,
    armLength: frontOk && armVisible ? Math.max(armL, armR) * s : null,
    inseam: crotch,
    outseam: waist ? waist.sec.levelCm : null,
    torsoLength: T,
    heightCm,
  };

  const dirs = mergeDirections(prepared.map((v) => ({ directionDeg: v.directionDeg, widthCm: 1 })), 10).merged.map((d) => d.directionDeg);
  const maxGapDeg = largestGap(dirs);
  if (dirs.length < 2) warnings.push('single_direction');
  else if (maxGapDeg > 60) warnings.push('large_angle_gap');
  if (maxMismatch > 0.12) warnings.push('pair_mismatch');
  if (armCorrections > 0) warnings.push('arms_touching_body');
  if (prepared.some((v) => v.g.touchesTop || v.g.touchesBottom)) warnings.push('body_cut_off');
  const scales = prepared.map((v) => v.g.heightPx);
  if (Math.max(...scales) / Math.min(...scales) > 1.15) warnings.push('distance_changed');

  return {
    measurements,
    sections: { chest: chest?.sec ?? null, waist: waist?.sec ?? null, hip: hip?.sec ?? null },
    profile,
    levels: { shoulder, hipJoint, crotch, torso: T },
    overlays: [
      ...(chest ? [{ name: 'chest', samples: chest.samples }] : []),
      ...(waist ? [{ name: 'waist', samples: waist.samples }] : []),
      ...(hip ? [{ name: 'hip', samples: hip.samples }] : []),
      ...(thighSamples.length ? [{ name: 'thigh', samples: thighSamples }] : []),
    ],
    quality: { directions: dirs.length, maxGapDeg, maxPairMismatch: maxMismatch, warnings },
  };
}

export function isMeasureError(r: MeasureResult | { error: string }): r is { error: string } {
  return 'error' in r;
}
