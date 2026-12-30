import { LM } from './landmarks.js';
import { mid } from './math.js';
import type { Landmark, Mask, PoseFrame } from './types.js';

export interface Run {
  x0: number;
  /** Cột ngay sau đoạn (không tính), width = x1 - x0. */
  x1: number;
  y: number;
  width: number;
}

/** Hàng trên cùng và dưới cùng có người (bỏ qua nhiễu lẻ tẻ). */
export function maskExtent(mask: Mask): { top: number; bottom: number } {
  const { width: w, height: h, data } = mask;
  let top = -1, bottom = -1;
  const minCount = Math.max(2, Math.round(w * 0.004));
  for (let y = 0; y < h; y++) {
    let c = 0;
    for (let x = 0, i = y * w; x < w; x++, i++) c += data[i];
    if (c >= minCount) {
      if (top < 0) top = y;
      bottom = y;
    }
  }
  return { top, bottom };
}

/** Đoạn liền mạch trên hàng y chứa cột x (hoặc gần x nhất trong phạm vi maxSearch). */
export function runAt(mask: Mask, y: number, x: number, maxSearch?: number): Run | null {
  const { width: w, height: h, data } = mask;
  const yi = Math.round(y), xi = Math.round(x);
  if (yi < 0 || yi >= h) return null;
  const row = yi * w;
  const maxD = maxSearch ?? Math.round(w * 0.06);
  let sx = -1;
  for (let d = 0; d <= maxD; d++) {
    if (xi - d >= 0 && xi - d < w && data[row + xi - d]) { sx = xi - d; break; }
    if (xi + d >= 0 && xi + d < w && data[row + xi + d]) { sx = xi + d; break; }
  }
  if (sx < 0) return null;
  let a = sx, b = sx;
  while (a > 0 && data[row + a - 1]) a--;
  while (b < w - 1 && data[row + b + 1]) b++;
  return { x0: a, x1: b + 1, y: yi, width: b + 1 - a };
}

/** Hình học của một ảnh: tỉ lệ cm/pixel, vị trí sàn, trục thân để dò bề ngang. */
export interface ViewGeometry {
  /** cm trên mỗi pixel. */
  scale: number;
  topY: number;
  floorY: number;
  heightPx: number;
  shoulderMid: Landmark;
  hipMid: Landmark;
  touchesTop: boolean;
  touchesBottom: boolean;
  /** Tỉ lệ chiều cao người so với chiều cao ảnh. */
  fill: number;
}

export function viewGeometry(frame: PoseFrame, heightCm: number): ViewGeometry | null {
  const mask = frame.mask;
  if (!mask) return null;
  const ext = maskExtent(mask);
  if (ext.top < 0) return null;
  const lm = frame.landmarks;
  const footY = Math.max(lm[LM.leftHeel].y, lm[LM.rightHeel].y, lm[LM.leftFootIndex].y, lm[LM.rightFootIndex].y);
  const floorY = Math.max(ext.bottom, Math.min(mask.height - 1, footY));
  const heightPx = floorY - ext.top + 1;
  return {
    scale: heightCm / heightPx,
    topY: ext.top,
    floorY,
    heightPx,
    shoulderMid: mid(lm[LM.leftShoulder], lm[LM.rightShoulder]),
    hipMid: mid(lm[LM.leftHip], lm[LM.rightHip]),
    touchesTop: ext.top <= 1,
    touchesBottom: ext.bottom >= mask.height - 2,
    fill: heightPx / mask.height,
  };
}

/** Hàng ảnh ứng với độ cao (cm tính từ sàn). */
export const rowAtLevel = (g: ViewGeometry, levelCm: number): number => g.floorY - levelCm / g.scale;
/** Độ cao (cm từ sàn) của một hàng ảnh. */
export const levelAtRow = (g: ViewGeometry, y: number): number => (g.floorY - y) * g.scale;

/** Cột của trục thân ở hàng y: nội suy giữa giữa-vai và giữa-hông. */
export function axisXAt(g: ViewGeometry, y: number): number {
  const a = g.shoulderMid, b = g.hipMid;
  if (y <= a.y) return a.x;
  if (y >= b.y) return b.x;
  const t = (y - a.y) / Math.max(1e-6, b.y - a.y);
  return a.x + (b.x - a.x) * t;
}

/** Bề ngang thân (cm) ở một độ cao, lấy trung vị 3 hàng liền nhau cho đỡ nhiễu. */
export function torsoWidthAt(frame: PoseFrame, g: ViewGeometry, levelCm: number): { widthCm: number; run: Run } | null {
  const mask = frame.mask!;
  const y = rowAtLevel(g, levelCm);
  const x = axisXAt(g, y);
  const runs: Run[] = [];
  for (const dy of [-1, 0, 1]) {
    const r = runAt(mask, y + dy, x);
    if (r) runs.push(r);
  }
  if (!runs.length) return null;
  runs.sort((p, q) => p.width - q.width);
  const r = runs[runs.length >> 1];
  return { widthCm: r.width * g.scale, run: r };
}
