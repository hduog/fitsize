import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import type { Landmark, PoseFrame } from '@fitsize/measure-core';

/** Kích thước cạnh dài nhất của ảnh đưa vào MediaPipe. */
const MAX_DIM = 640;

export interface PoseEngineOptions {
  wasmBase?: string;
  modelUrl?: string;
  onProgress?: (text: string) => void;
}

async function fetchBytes(url: string, onProg?: (got: number, total: number) => void): Promise<Uint8Array> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
  const total = Number(res.headers.get('content-length')) || 0;
  if (!res.body) return new Uint8Array(await res.arrayBuffer());
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    got += value.length;
    onProg?.(got, total);
  }
  const out = new Uint8Array(got);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

/** Đọc mô hình. Hỗ trợ file .task và file .js chứa base64 (dùng khi máy chủ không phục vụ .task). */
async function loadModel(url: string, onProg?: (got: number, total: number) => void): Promise<Uint8Array> {
  const raw = await fetchBytes(url, onProg);
  if (!url.endsWith('.js')) return raw;
  const txt = new TextDecoder().decode(raw);
  const b64 = txt.slice(txt.indexOf('"') + 1, txt.lastIndexOf('"'));
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export class PoseEngine {
  private landmarker: PoseLandmarker | null = null;
  private canvas = document.createElement('canvas');
  private ctx = this.canvas.getContext('2d', { willReadFrequently: true })!;
  private ts = 0;

  async init(opts: PoseEngineOptions = {}): Promise<void> {
    const env = import.meta.env;
    const wasmBase = new URL(opts.wasmBase ?? env.VITE_MP_WASM ?? './mediapipe/wasm', document.baseURI).href.replace(/\/$/, '');
    const modelCandidates = [opts.modelUrl ?? env.VITE_POSE_MODEL ?? './mediapipe/pose_landmarker_full.task', './mediapipe/pose_model.js'];
    let model: Uint8Array | null = null;
    let lastErr: unknown = null;
    for (const m of modelCandidates) {
      try {
        const url = new URL(m, document.baseURI).href;
        model = await loadModel(url, (g, t) => opts.onProgress?.(`Đang tải mô hình nhận dạng dáng người: ${(g / 1048576).toFixed(1)}${t ? ' / ' + (t / 1048576).toFixed(1) : ''} MB`));
        break;
      } catch (e) { lastErr = e; }
    }
    if (!model) throw lastErr ?? new Error('Không tải được mô hình');
    opts.onProgress?.('Đang khởi động bộ xử lý…');
    const fileset = await FilesetResolver.forVisionTasks(wasmBase);
    const make = (delegate: 'GPU' | 'CPU') => PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetBuffer: model!, delegate },
      runningMode: 'VIDEO',
      numPoses: 1,
      outputSegmentationMasks: true,
      minPoseDetectionConfidence: 0.5,
      minPosePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    try { this.landmarker = await make('GPU'); } catch { this.landmarker = await make('CPU'); }
  }

  get ready(): boolean { return !!this.landmarker; }

  /**
   * Chạy MediaPipe trên một khung hình. Trả về điểm mốc theo pixel của mặt nạ,
   * mặt nạ người (0/1) và ảnh đã thu nhỏ (để lưu làm ảnh chụp).
   */
  detect(src: CanvasImageSource, srcW: number, srcH: number): { frame: PoseFrame | null; image: HTMLCanvasElement } {
    const k = Math.min(1, MAX_DIM / Math.max(srcW, srcH));
    const w = Math.max(2, Math.round(srcW * k)), h = Math.max(2, Math.round(srcH * k));
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    this.ctx.drawImage(src, 0, 0, w, h);
    this.ts += 33;
    const res = this.landmarker!.detectForVideo(this.canvas, this.ts);
    let frame: PoseFrame | null = null;
    try {
      if (res.landmarks && res.landmarks[0]) {
        const mk = res.segmentationMasks?.[0];
        const mw = mk ? mk.width : w, mh = mk ? mk.height : h;
        const landmarks: Landmark[] = res.landmarks[0].map((p) => ({ x: p.x * mw, y: p.y * mh, z: p.z * mw, visibility: p.visibility ?? 1 }));
        const worldLandmarks: Landmark[] | undefined = res.worldLandmarks?.[0]?.map((p) => ({ x: p.x, y: p.y, z: p.z, visibility: p.visibility ?? 1 }));
        let mask;
        if (mk) {
          const f = mk.getAsFloat32Array();
          const data = new Uint8Array(f.length);
          for (let i = 0; i < f.length; i++) data[i] = f[i] > 0.5 ? 1 : 0;
          mask = { width: mw, height: mh, data };
        }
        frame = { landmarks, worldLandmarks, mask, width: mw, height: mh };
      }
    } finally {
      res.segmentationMasks?.forEach((m) => m.close());
    }
    return { frame, image: this.canvas };
  }
}
