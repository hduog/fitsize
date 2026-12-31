import { SKELETON_EDGES, type LevelSample, type PoseFrame, type SectionResult } from '@fitsize/measure-core';

export const COLORS: Record<string, string> = { chest: '#e4407a', waist: '#2f5bea', hip: '#c08a2e', thigh: '#2f8f6b' };

/** Tô mặt nạ người lên ảnh (dùng cho người giả lập: vẽ bóng xám). */
export function drawMaskImage(ctx: CanvasRenderingContext2D, frame: PoseFrame): void {
  const m = frame.mask!;
  const img = ctx.createImageData(m.width, m.height);
  for (let i = 0; i < m.data.length; i++) {
    const on = m.data[i];
    const y = (i / m.width) | 0;
    const bg = 222 - (y / m.height) * 30;
    img.data[i * 4] = on ? 70 : bg;
    img.data[i * 4 + 1] = on ? 74 : bg;
    img.data[i * 4 + 2] = on ? 82 : bg + 4;
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}

/** Viền mặt nạ và khung xương lên trên ảnh camera. */
export function drawOverlay(ctx: CanvasRenderingContext2D, frame: PoseFrame | null, opts: { tint?: boolean; ok?: boolean } = {}): void {
  if (!frame) return;
  if (opts.tint && frame.mask) {
    const m = frame.mask;
    const img = ctx.getImageData(0, 0, m.width, m.height);
    const [r, g, b] = opts.ok ? [47, 143, 107] : [228, 64, 122];
    for (let i = 0; i < m.data.length; i++) {
      if (!m.data[i]) continue;
      img.data[i * 4] = img.data[i * 4] * 0.72 + r * 0.28;
      img.data[i * 4 + 1] = img.data[i * 4 + 1] * 0.72 + g * 0.28;
      img.data[i * 4 + 2] = img.data[i * 4 + 2] * 0.72 + b * 0.28;
    }
    ctx.putImageData(img, 0, 0);
  }
  const lm = frame.landmarks;
  ctx.lineWidth = Math.max(2, frame.width / 220);
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath();
  for (const [a, b] of SKELETON_EDGES) {
    if ((lm[a].visibility ?? 1) < 0.3 || (lm[b].visibility ?? 1) < 0.3) continue;
    ctx.moveTo(lm[a].x, lm[a].y);
    ctx.lineTo(lm[b].x, lm[b].y);
  }
  ctx.stroke();
  ctx.fillStyle = '#e4407a';
  for (const i of [0, 11, 12, 23, 24, 27, 28]) {
    ctx.beginPath();
    ctx.arc(lm[i].x, lm[i].y, ctx.lineWidth * 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Vẽ các đoạn đo lên ảnh đã chụp. */
export function drawMeasureLines(ctx: CanvasRenderingContext2D, samples: { name: string; s: LevelSample }[]): void {
  ctx.lineWidth = 3;
  for (const { name, s } of samples) {
    ctx.strokeStyle = COLORS[name] ?? '#fff';
    ctx.beginPath();
    ctx.moveTo(s.run.x0, s.run.y + 0.5);
    ctx.lineTo(s.run.x1, s.run.y + 0.5);
    ctx.stroke();
  }
}

const svgNS = 'http://www.w3.org/2000/svg';
function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const e = document.createElementNS(svgNS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}

/**
 * Vòng chỉ góc nhìn từ trên xuống: camera ở dưới, mũi tên là hướng mặt của khách.
 * Góc dương (xoay sang trái của khách) quay mũi tên ngược chiều kim đồng hồ.
 */
export function updateDial(svg: SVGSVGElement, targets: number[], doneCount: number, targetDeg: number | null, yawDeg: number | null, progress: number): void {
  svg.replaceChildren();
  svg.setAttribute('viewBox', '-60 -60 120 128');
  const dir = (deg: number, r: number) => ({ x: Math.sin((deg * Math.PI) / 180) * r, y: Math.cos((deg * Math.PI) / 180) * r });
  svg.append(el('circle', { cx: 0, cy: 0, r: 48, class: 'dial-ring' }));
  targets.forEach((t, i) => {
    const p = dir(t, 48);
    svg.append(el('circle', { cx: p.x, cy: p.y, r: i === doneCount ? 6 : 4, class: i < doneCount ? 'dial-done' : i === doneCount ? 'dial-target' : 'dial-todo' }));
  });
  if (targetDeg != null && progress > 0) {
    const len = 2 * Math.PI * 54;
    svg.append(el('circle', { cx: 0, cy: 0, r: 54, class: 'dial-progress', 'stroke-dasharray': `${len * progress} ${len}`, transform: 'rotate(-90)' }));
  }
  // Thân người (elip) xoay theo góc hiện tại.
  if (yawDeg != null) {
    const g = el('g', { transform: `rotate(${-yawDeg})` });
    g.append(el('ellipse', { cx: 0, cy: 0, rx: 20, ry: 13, class: 'dial-body' }));
    g.append(el('path', { d: 'M -7 12 L 0 28 L 7 12 Z', class: 'dial-nose' }));
    svg.append(g);
  }
  const cam = el('text', { x: 0, y: 66, 'text-anchor': 'middle', class: 'dial-cam' });
  cam.textContent = 'camera';
  svg.append(cam);
}

/** Mặt cắt: elip khớp được và các cặp đường song song ứng với bề ngang mỗi hướng. */
export function drawSection(svg: SVGSVGElement, sec: SectionResult, color: string): void {
  svg.replaceChildren();
  const R = Math.max(...sec.widths.map((w) => w.widthCm / 2), sec.ellipse ? sec.ellipse.a : 10) * 1.25;
  svg.setAttribute('viewBox', `${-R} ${-R} ${2 * R} ${2 * R}`);
  const sw = R / 60;
  for (const w of sec.widths) {
    const t = (w.directionDeg * Math.PI) / 180;
    const nx = Math.cos(t), ny = Math.sin(t);
    for (const s of [-1, 1]) {
      const cx = nx * (w.widthCm / 2) * s, cy = ny * (w.widthCm / 2) * s;
      svg.append(el('line', { x1: cx - ny * R, y1: cy + nx * R, x2: cx + ny * R, y2: cy - nx * R, stroke: 'currentColor', 'stroke-opacity': 0.35, 'stroke-width': sw }));
    }
  }
  if (sec.ellipse) {
    svg.append(el('ellipse', { cx: 0, cy: 0, rx: sec.ellipse.a, ry: sec.ellipse.b, transform: `rotate(${sec.ellipse.angleDeg})`, fill: color, 'fill-opacity': 0.18, stroke: color, 'stroke-width': sw * 2.5 }));
  }
  const front = el('text', { x: 0, y: R * 0.92, 'text-anchor': 'middle', 'font-size': R / 7, fill: 'currentColor', 'fill-opacity': 0.7 });
  front.textContent = 'phía trước';
  svg.append(front);
}

/** Biểu đồ chu vi thân theo độ cao. */
export function drawProfile(svg: SVGSVGElement, profile: { levelCm: number; circumference: number | null }[], marks: { name: string; levelCm: number; value: number }[]): void {
  svg.replaceChildren();
  const pts = profile.filter((p) => p.circumference != null) as { levelCm: number; circumference: number }[];
  if (pts.length < 2) return;
  const W = 300, H = 220, pad = 34;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const cMin = Math.min(...pts.map((p) => p.circumference)) - 5, cMax = Math.max(...pts.map((p) => p.circumference)) + 5;
  const lMin = pts[0].levelCm, lMax = pts[pts.length - 1].levelCm;
  const X = (c: number) => pad + ((c - cMin) / (cMax - cMin)) * (W - pad - 10);
  const Y = (l: number) => H - 20 - ((l - lMin) / (lMax - lMin)) * (H - 30);
  svg.append(el('path', { d: pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.circumference).toFixed(1)} ${Y(p.levelCm).toFixed(1)}`).join(' '), fill: 'none', stroke: 'currentColor', 'stroke-width': 2 }));
  for (const m of marks) {
    svg.append(el('circle', { cx: X(m.value), cy: Y(m.levelCm), r: 5, fill: COLORS[m.name] }));
  }
  for (const l of [Math.ceil(lMin / 10) * 10, Math.floor(lMax / 10) * 10]) {
    const t = el('text', { x: 2, y: Y(l) + 4, 'font-size': 11, fill: 'currentColor', 'fill-opacity': 0.6 });
    t.textContent = `${l} cm`;
    svg.append(t);
  }
  const ax = el('text', { x: W - 4, y: H - 4, 'text-anchor': 'end', 'font-size': 11, fill: 'currentColor', 'fill-opacity': 0.6 });
  ax.textContent = 'chu vi (cm) →';
  svg.append(ax);
}
