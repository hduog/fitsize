import { LM } from './landmarks.js';
import { angleDiff, clamp, DEG, mid, vis, wrap360 } from './math.js';
import type { Landmark, PoseFrame } from './types.js';

/**
 * Quy ước góc xoay (yaw), đơn vị độ:
 *  - 0   : khách nhìn thẳng vào camera.
 *  - +90 : khách đã xoay sang TRÁI của chính họ 90 độ, vai phải hướng về camera.
 *  - 180 : quay lưng về camera.
 *  - 270 (hay -90): vai trái hướng về camera.
 * Góc tăng khi khách xoay ngược chiều kim đồng hồ (nhìn từ trên xuống).
 */

/** Số liệu lấy ở tư thế chính diện, dùng làm mốc để suy ra góc xoay từ bề ngang vai/hông. */
export interface YawCalibration {
  /** Bề ngang vai (2D) chia chiều dài thân (2D) khi đứng chính diện. */
  shoulderRatio: number;
  /** Bề ngang hông (2D) chia chiều dài thân (2D) khi đứng chính diện. */
  hipRatio: number;
}

export interface TorsoMetrics {
  shoulderWidth: number;
  hipWidth: number;
  torsoHeight: number;
  shoulderMid: Landmark;
  hipMid: Landmark;
}

export interface YawEstimate {
  yawDeg: number;
  /** Góc lệch khỏi trục trước-sau, 0..90, suy từ bề ngang vai/hông. Null nếu chưa hiệu chỉnh. */
  offAxisDeg: number | null;
  /** Góc thô tính từ toạ độ 3D của MediaPipe (kém chính xác hơn khi quay lưng). */
  worldYawDeg: number | null;
  /** 0..1 */
  confidence: number;
  /** Mặt có nhìn thấy không: +1 thấy rõ, -1 không thấy. */
  faceScore: number;
  /** Dấu sin(yaw) từ độ sâu: +1 vai phải gần camera hơn, -1 vai trái gần hơn. */
  sideScore: number;
}

export function torsoMetrics(lm: Landmark[]): TorsoMetrics {
  const ls = lm[LM.leftShoulder], rs = lm[LM.rightShoulder], lh = lm[LM.leftHip], rh = lm[LM.rightHip];
  const shoulderMid = mid(ls, rs), hipMid = mid(lh, rh);
  return {
    shoulderWidth: Math.hypot(ls.x - rs.x, (ls.y - rs.y) * 0.25),
    hipWidth: Math.hypot(lh.x - rh.x, (lh.y - rh.y) * 0.25),
    torsoHeight: Math.max(1e-6, hipMid.y - shoulderMid.y),
    shoulderMid,
    hipMid,
  };
}

/** Tạo mốc hiệu chỉnh từ một (hoặc vài) khung chính diện. */
export function calibrateFront(frames: PoseFrame | PoseFrame[]): YawCalibration | null {
  const list = Array.isArray(frames) ? frames : [frames];
  const sr: number[] = [], hr: number[] = [];
  for (const f of list) {
    if (!f || !f.landmarks || f.landmarks.length < 33) continue;
    const t = torsoMetrics(f.landmarks);
    sr.push(t.shoulderWidth / t.torsoHeight);
    hr.push(t.hipWidth / t.torsoHeight);
  }
  if (!sr.length) return null;
  sr.sort((a, b) => a - b); hr.sort((a, b) => a - b);
  return { shoulderRatio: sr[sr.length >> 1], hipRatio: hr[hr.length >> 1] };
}

/** Góc thô từ vector vai và hông trong toạ độ 3D (world nếu có, nếu không dùng x/z của ảnh). */
export function worldYaw(frame: PoseFrame): { yawDeg: number; sinEst: number } | null {
  const src = frame.worldLandmarks && frame.worldLandmarks.length >= 33 ? frame.worldLandmarks : frame.landmarks;
  const ls = src[LM.leftShoulder], rs = src[LM.rightShoulder], lh = src[LM.leftHip], rh = src[LM.rightHip];
  if (ls.z == null || rs.z == null) return null;
  // Vector từ vai phải sang vai trái (và hông), trên mặt phẳng ngang x-z.
  const vx = (ls.x - rs.x) * 0.6 + (lh.x - rh.x) * 0.4;
  const vz = ((ls.z ?? 0) - (rs.z ?? 0)) * 0.6 + ((lh.z ?? 0) - (rh.z ?? 0)) * 0.4;
  const len = Math.hypot(vx, vz);
  if (len < 1e-9) return null;
  return { yawDeg: wrap360(Math.atan2(vz, vx) / DEG), sinEst: vz / len };
}

function faceScoreOf(lm: Landmark[]): number {
  const f = (vis(lm[LM.nose]) + vis(lm[LM.leftEye]) + vis(lm[LM.rightEye])) / 3;
  return clamp((f - 0.5) * 2.5, -1, 1);
}

export interface EstimateYawOptions {
  /** Góc dự kiến (góc ở khung trước, hoặc góc mục tiêu khi mới bắt đầu). */
  priorDeg?: number | null;
  /** Độ lệch chuẩn của "prior" (độ). Nhỏ thì bám prior chặt hơn. */
  priorSigmaDeg?: number;
  /** Hướng khách được yêu cầu xoay tới (góc mục tiêu): ưu tiên nhẹ phía này khi còn mơ hồ. */
  biasTowardDeg?: number | null;
  /**
   * Góc đã chụp gần nhất. Khách được hướng dẫn xoay một chiều (sang trái, góc tăng), nên góc
   * nằm lùi sau góc này là ít khả năng. Giúp phân biệt 85° với 95° khi đứng nghiêng.
   */
  forwardFromDeg?: number | null;
}

/**
 * Ước lượng góc xoay của người trong khung hình.
 *
 * Độ lớn góc lệch (|cos yaw|) lấy từ tỉ lệ bề ngang vai, hông so với lúc chính diện, vì chiều dài
 * thân 2D không đổi khi xoay. Dấu và nửa trước/sau lấy từ độ sâu 3D, mức nhìn thấy mặt và góc dự kiến
 * (khách xoay liên tục nên góc ở khung trước là gợi ý mạnh). Khi quay lưng, MediaPipe hay nhầm trái/phải,
 * nên ở các góc phía sau ta dựa nhiều vào tính liên tục.
 */
export function estimateYaw(frame: PoseFrame, calib: YawCalibration | null, opts: EstimateYawOptions = {}): YawEstimate | null {
  const lm = frame.landmarks;
  if (!lm || lm.length < 33) return null;
  const t = torsoMetrics(lm);
  const w = worldYaw(frame);
  const faceScore = faceScoreOf(lm);
  const sideScore = w ? clamp(w.sinEst / 0.5, -1, 1) : 0;
  const bodyVis = Math.min(vis(lm[LM.leftShoulder]), vis(lm[LM.rightShoulder]), vis(lm[LM.leftHip]), vis(lm[LM.rightHip]));
  const prior = opts.priorDeg;
  const sigma = opts.priorSigmaDeg ?? 35;

  if (!calib) {
    if (!w) return null;
    return { yawDeg: w.yawDeg, offAxisDeg: null, worldYawDeg: w.yawDeg, confidence: 0.4 * bodyVis, faceScore, sideScore };
  }

  const rs = t.shoulderWidth / t.torsoHeight / calib.shoulderRatio;
  const rh = t.hipWidth / t.torsoHeight / calib.hipRatio;
  const c = clamp(rs * 0.6 + rh * 0.4, 0, 1);
  // Gần chính diện/quay lưng thì |cos| ít nhạy, nên ghép thêm |sin| từ độ sâu 3D (nếu có).
  const alpha = w ? Math.atan2(Math.abs(w.sinEst), c) / DEG : Math.acos(c) / DEG; // 0..90

  const cands = [alpha, -alpha, 180 - alpha, 180 + alpha].map(wrap360);
  let best = cands[0], bestCost = Infinity, second = Infinity;
  for (const cand of cands) {
    const cosS = Math.cos(cand * DEG), sinS = Math.sin(cand * DEG);
    let cost = 0;
    // Chặn trên để tín hiệu mạnh (mặt, độ sâu) vẫn kéo lại được khi lỡ bám sai nhánh.
    if (prior != null) cost += Math.min(2, (angleDiff(cand, prior) / sigma) ** 2);
    if (opts.forwardFromDeg != null) {
      const back = -angleDiff(cand, opts.forwardFromDeg) - 3;
      if (back > 0) cost += 0.8 * Math.min(1, back / 10);
    }
    if (opts.biasTowardDeg != null) cost += 0.15 * (Math.abs(angleDiff(cand, opts.biasTowardDeg)) / 180);
    // Mặt nhìn thấy -> nửa trước; không thấy -> nửa sau.
    cost += 0.8 * Math.max(0, -faceScore * Math.sign(cosS)) * Math.min(1, Math.abs(cosS) * 3);
    // Bên nào gần camera hơn.
    cost += 1.0 * Math.max(0, -sideScore * Math.sign(sinS)) * Math.min(1, Math.abs(sinS) * 3);
    if (cost < bestCost - 1e-9) { second = bestCost; bestCost = cost; best = cand; }
    else if (Math.abs(angleDiff(cand, best)) > 1 && cost < second) second = cost;
  }
  const margin = Number.isFinite(second) ? clamp(second - bestCost, 0, 1) : 1;
  const confidence = clamp(bodyVis * (0.5 + 0.5 * margin), 0, 1);
  return { yawDeg: best, offAxisDeg: alpha, worldYawDeg: w ? w.yawDeg : null, confidence, faceScore, sideScore };
}
