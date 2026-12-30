import { DEG, ellipsePerimeter, wrap360 } from './math.js';

export interface WidthSample {
  /** Hướng chiếu (độ). Hướng 0: bề ngang trái-phải; 90: bề dày trước-sau. Lấy theo modulo 180. */
  directionDeg: number;
  widthCm: number;
}

/**
 * Gộp các mẫu cùng hướng (ví dụ ảnh 0° và 180° cho cùng một bề ngang).
 * Nếu hai giá trị lệch nhau nhiều, lấy giá trị nhỏ hơn vì phần lệch thường do tay dính vào thân.
 */
export function mergeDirections(samples: WidthSample[], toleranceDeg = 10, mismatchRatio = 0.06): { merged: WidthSample[]; maxMismatch: number } {
  const norm = samples
    .filter((s) => Number.isFinite(s.widthCm) && s.widthCm > 0)
    .map((s) => ({ directionDeg: wrap360(s.directionDeg) % 180, widthCm: s.widthCm }))
    .sort((a, b) => a.directionDeg - b.directionDeg);
  const groups: WidthSample[][] = [];
  for (const s of norm) {
    const g = groups.find((gr) => {
      const d = Math.abs(gr[0].directionDeg - s.directionDeg);
      return Math.min(d, 180 - d) <= toleranceDeg;
    });
    if (g) g.push(s); else groups.push([s]);
  }
  let maxMismatch = 0;
  const merged = groups.map((g) => {
    const ws = g.map((s) => s.widthCm);
    const lo = Math.min(...ws), hi = Math.max(...ws);
    const mm = (hi - lo) / lo;
    maxMismatch = Math.max(maxMismatch, mm);
    // Trung bình hướng theo vòng 180 độ.
    let sx = 0, sy = 0;
    for (const s of g) { sx += Math.cos(2 * s.directionDeg * DEG); sy += Math.sin(2 * s.directionDeg * DEG); }
    const dir = wrap360(Math.atan2(sy, sx) / DEG / 2) % 180;
    const widthCm = mm > mismatchRatio ? lo : ws.reduce((a, b) => a + b, 0) / ws.length;
    return { directionDeg: dir, widthCm };
  });
  merged.sort((a, b) => a.directionDeg - b.directionDeg);
  return { merged, maxMismatch };
}

/**
 * Chu vi bao lồi từ bề ngang theo nhiều hướng (công thức Cauchy: chu vi = tích phân bề ngang theo góc từ 0 đến π).
 * Đây đúng là thứ thước dây đo được: thước căng qua chỗ lõm.
 * Các mẫu phải đã gộp theo hướng (mỗi hướng một giá trị, trong [0,180)).
 */
export function cauchyPerimeter(samples: WidthSample[]): number | null {
  const s = [...samples].sort((a, b) => a.directionDeg - b.directionDeg);
  if (s.length === 0) return null;
  if (s.length === 1) return Math.PI * s[0].widthCm;
  let integral = 0;
  for (let i = 0; i < s.length; i++) {
    const a = s[i], b = s[(i + 1) % s.length];
    let gap = b.directionDeg - a.directionDeg;
    if (i === s.length - 1) gap += 180;
    integral += ((a.widthCm + b.widthCm) / 2) * gap * DEG;
  }
  return integral;
}

export interface EllipseFit {
  /** Nửa trục lớn và nhỏ (cm). */
  a: number;
  b: number;
  /** Góc của trục a, đo từ hướng 0 (độ). */
  angleDeg: number;
}

/**
 * Khớp elip với bề ngang theo hướng: (w/2)^2 = A cos^2 + B sin^2 + 2C sin cos (hàm tựa của elip).
 * Cần ít nhất 3 hướng khác nhau.
 */
export function fitEllipse(samples: WidthSample[]): EllipseFit | null {
  if (samples.length < 3) return null;
  // Bình phương tối thiểu 3 ẩn.
  const M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], v = [0, 0, 0];
  for (const s of samples) {
    const t = s.directionDeg * DEG, c = Math.cos(t), sn = Math.sin(t);
    const row = [c * c, sn * sn, 2 * sn * c];
    const y = (s.widthCm / 2) ** 2;
    for (let i = 0; i < 3; i++) {
      v[i] += row[i] * y;
      for (let j = 0; j < 3; j++) M[i][j] += row[i] * row[j];
    }
  }
  const sol = solve3(M, v);
  if (!sol) return null;
  const [A, B, C] = sol;
  const tr = A + B, det = A * B - C * C;
  const disc = Math.sqrt(Math.max(0, (tr * tr) / 4 - det));
  const l1 = tr / 2 + disc, l2 = tr / 2 - disc;
  if (l2 <= 0) return null;
  const angle = 0.5 * Math.atan2(2 * C, A - B);
  return { a: Math.sqrt(l1), b: Math.sqrt(l2), angleDeg: wrap360(angle / DEG) % 180 };
}

/** Bề ngang của elip theo hướng θ. */
export function ellipseWidth(e: EllipseFit, directionDeg: number): number {
  const t = (directionDeg - e.angleDeg) * DEG;
  return 2 * Math.sqrt(e.a ** 2 * Math.cos(t) ** 2 + e.b ** 2 * Math.sin(t) ** 2);
}

export const ellipseCircumference = (e: EllipseFit): number => ellipsePerimeter(e.a, e.b);

function solve3(M: number[][], v: number[]): number[] | null {
  const a = M.map((r, i) => [...r, v[i]]);
  for (let c = 0; c < 3; c++) {
    let p = c;
    for (let r = c + 1; r < 3; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    if (Math.abs(a[p][c]) < 1e-12) return null;
    [a[c], a[p]] = [a[p], a[c]];
    for (let r = 0; r < 3; r++) {
      if (r === c) continue;
      const f = a[r][c] / a[c][c];
      for (let k = c; k < 4; k++) a[r][k] -= f * a[c][k];
    }
  }
  return [a[0][3] / a[0][0], a[1][3] / a[1][1], a[2][3] / a[2][2]];
}
