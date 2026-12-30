import './style.css';
import {
  bodyShape, CaptureController, isMeasureError, measureBody, recommendSize, SAMPLE_CHARTS,
  type CapturedView, type GarmentType, type Gender, type GuideState, type LevelSample, type MeasureResult, type PoseFrame, type SizeChartRow,
} from '@fitsize/measure-core';
import { COLORS, drawMaskImage, drawMeasureLines, drawOverlay, drawProfile, drawSection, updateDial } from './draw';
import { HINTS, LABELS, poseName, SHAPES, SPOKEN, WARNINGS } from './i18n';
import { PoseEngine } from './pose';
import { SimPerson } from './sim';
import { Voice } from './voice';

{
  const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
  const fmt = (v: number | null | undefined) => (v == null ? '–' : (Math.round(v * 2) / 2).toLocaleString('vi-VN'));
  const show = (id: 'setup' | 'scan' | 'result') => {
    for (const s of ['setup', 'scan', 'result']) $(s).classList.toggle('hide', s !== id);
    window.scrollTo(0, 0);
  };

  const engine = new PoseEngine();
  const voice = new Voice();
  const stage = $<HTMLCanvasElement>('stage');
  const sctx = stage.getContext('2d', { willReadFrequently: true })!;
  const video = $<HTMLVideoElement>('video');

  let controller = new CaptureController();
  let mode: 'camera' | 'sim' = 'camera';
  let sim: SimPerson | null = null;
  let stream: MediaStream | null = null;
  let running = false;
  let last: GuideState | null = null;
  let lastHint = '';
  let shots: HTMLCanvasElement[] = [];
  let result: MeasureResult | null = null;
  let views: CapturedView[] = [];

  const CHART_KEY = 'fitsize.chart.v1';
  const settings = () => ({
    heightCm: Number($<HTMLInputElement>('height').value),
    gender: $<HTMLSelectElement>('gender').value as Gender,
    garment: $<HTMLSelectElement>('garment').value as GarmentType,
  });

  // ---------- Bảng size ----------
  const chartToText = (c: SizeChartRow[]) => c.map((r) => [r.size, ...(['chest', 'waist', 'hip'] as const).map((k) => (r[k] ? r[k]!.join('-') : ''))].join(', ')).join('\n');
  function parseChart(t: string): SizeChartRow[] {
    const rows: SizeChartRow[] = [];
    for (const line of t.split('\n')) {
      const p = line.split(/[,;\t]/).map((s) => s.trim());
      if (!p[0]) continue;
      const rng = (s?: string): [number, number] | undefined => {
        const m = s?.match(/(\d+(?:[.,]\d+)?)\s*-\s*(\d+(?:[.,]\d+)?)/);
        return m ? [parseFloat(m[1].replace(',', '.')), parseFloat(m[2].replace(',', '.'))] : undefined;
      };
      rows.push({ size: p[0], chest: rng(p[1]), waist: rng(p[2]), hip: rng(p[3]) });
    }
    return rows;
  }
  function currentChart(): SizeChartRow[] {
    try {
      const saved = localStorage.getItem(CHART_KEY + '.' + settings().gender);
      if (saved) { const c = parseChart(saved); if (c.length) return c; }
    } catch { /* không có localStorage */ }
    return SAMPLE_CHARTS[settings().gender];
  }

  // ---------- Tải mô hình ----------
  const modelStatus = $('modelStatus');
  engine.init({ onProgress: (t) => { modelStatus.textContent = t; } })
    .then(() => {
      modelStatus.textContent = 'Sẵn sàng.';
      $<HTMLButtonElement>('startCam').disabled = false;
    })
    .catch((e) => {
      console.error(e);
      modelStatus.textContent = 'Không tải được mô hình nhận dạng dáng người. Bạn vẫn có thể chạy thử với người giả lập.';
    });

  // ---------- Bắt đầu ----------
  $('setupForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    voice.unlock();
    voice.enabled = $<HTMLInputElement>('voiceOn').checked;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
    } catch (err) {
      const name = (err as DOMException)?.name;
      modelStatus.textContent = name === 'NotFoundError'
        ? 'Không tìm thấy camera trên thiết bị này.'
        : 'Không mở được camera ở đây. Hãy cho phép dùng camera, hoặc mở trang trong trình duyệt Chrome, Safari.';
      return;
    }
    video.srcObject = stream;
    await video.play();
    mode = 'camera';
    stage.classList.add('mirror');
    start();
  });

  $('startSim').addEventListener('click', () => {
    voice.unlock();
    voice.enabled = $<HTMLInputElement>('voiceOn').checked;
    mode = 'sim';
    sim = new SimPerson({ heightCm: settings().heightCm });
    stage.classList.remove('mirror');
    start();
  });

  function start(): void {
    if (!(settings().heightCm >= 100 && settings().heightCm <= 230)) {
      modelStatus.textContent = 'Chiều cao cần trong khoảng 100 tới 230 cm.';
      return;
    }
    controller = new CaptureController();
    last = null; lastHint = ''; shots = []; views = [];
    $('thumbs').replaceChildren();
    show('scan');
    $('barNote').textContent = mode === 'sim' ? 'Đang chạy với người giả lập' : 'Đang quét';
    voice.say('Đứng thẳng, nhìn vào camera, dang hai tay ra', true);
    running = true;
    let prev = performance.now();
    const tick = (now: number) => {
      if (!running) return;
      const dt = Math.min(100, now - prev);
      prev = now;
      try { step(now, dt); } catch (err) { console.error(err); }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  function stopCamera(): void {
    running = false;
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    voice.stop();
  }

  let lastProc = 0;
  function step(now: number, dt: number): void {
    // Xử lý khoảng 15 khung mỗi giây để máy yếu vẫn chạy.
    if (now - lastProc < 60) return;
    const elapsed = now - lastProc;
    lastProc = now;
    let frame: PoseFrame | null = null;
    let snapshot: () => HTMLCanvasElement;
    if (mode === 'sim') {
      frame = sim!.step(Math.min(elapsed, 120), last);
      if (stage.width !== frame.width || stage.height !== frame.height) { stage.width = frame.width; stage.height = frame.height; }
      drawMaskImage(sctx, frame);
      snapshot = () => copyCanvas(stage);
    } else {
      if (video.readyState < 2 || !engine.ready) return;
      const r = engine.detect(video, video.videoWidth, video.videoHeight);
      frame = r.frame;
      const w = frame?.width ?? r.image.width, h = frame?.height ?? r.image.height;
      if (stage.width !== w || stage.height !== h) { stage.width = w; stage.height = h; }
      sctx.drawImage(r.image, 0, 0, w, h);
      snapshot = () => copyCanvas(stage);
    }
    void dt;
    const clean = snapshot();
    const state = controller.update(frame, now);
    last = state;
    drawOverlay(sctx, frame, { tint: mode === 'camera', ok: state.status === 'holding' });
    render(state);
    if (state.captured) {
      views = controller.capturedViews;
      shots.push(clean);
      const th = copyCanvas(clean);
      if (mode === 'camera') th.style.transform = 'scaleX(-1)';
      $('thumbs').append(th);
      voice.beep();
      if (state.status === 'done') finish();
      else voice.say(`Đã chụp. Tiếp theo: ${poseName(controller.opts.targets[controller.capturedViews.length])}`, true);
    }
  }

  function copyCanvas(src: HTMLCanvasElement): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = src.width; c.height = src.height;
    c.getContext('2d')!.drawImage(src, 0, 0);
    return c;
  }

  function render(s: GuideState): void {
    const targets = controller.opts.targets;
    const idx = Math.min(s.targetIndex, targets.length - 1);
    $('stepCount').textContent = `Góc ${idx + 1}/${targets.length} · ${targets[idx]}°`;
    $('poseName').textContent = poseName(targets[idx]);
    let hint = HINTS[s.hint];
    if ((s.hint === 'turn_left' || s.hint === 'turn_right') && s.deltaDeg != null) hint += ` khoảng ${Math.round(Math.abs(s.deltaDeg))}°.`;
    $('hint').textContent = hint;
    updateDial($('dial') as unknown as SVGSVGElement, targets, controller.capturedViews.length, s.targetDeg, s.yawDeg, s.progress);
    if (s.hint !== lastHint) {
      lastHint = s.hint;
      const spoken = SPOKEN[s.hint];
      if (spoken) voice.say(spoken);
    }
  }

  $('undoBtn').addEventListener('click', () => {
    controller.undo();
    shots.pop();
    $('thumbs').lastElementChild?.remove();
    views = controller.capturedViews;
  });
  $('stopBtn').addEventListener('click', () => {
    stopCamera();
    if (controller.capturedViews.length >= 2) finish();
    else { show('setup'); $('barNote').textContent = 'Đo số đo bằng camera'; }
  });
  $('againBtn').addEventListener('click', () => { show('setup'); $('barNote').textContent = 'Đo số đo bằng camera'; });

  // ---------- Kết quả ----------
  function finish(): void {
    stopCamera();
    views = controller.capturedViews;
    const r = measureBody(views, { heightCm: settings().heightCm });
    if (isMeasureError(r)) {
      $('hint').textContent = 'Không tính được số đo từ các ảnh này. Hãy quét lại.';
      return;
    }
    result = r;
    voice.say('Xong rồi. Mời bạn xem kết quả.', true);
    show('result');
    $('barNote').textContent = 'Kết quả đo';
    renderResult();
  }

  function renderResult(): void {
    if (!result) return;
    const m = result.measurements;
    const { gender, garment } = settings();
    const chart = currentChart();
    const ranked = recommendSize(m, chart, garment);
    const best = ranked[0];
    $('sizeTitle').replaceChildren(document.createTextNode('Size gợi ý: '), Object.assign(document.createElement('span'), { textContent: best ? best.size : '–' }));
    const fitWords = { tight: 'hơi chật', loose: 'hơi rộng', ok: 'vừa' } as const;
    const notes = best ? (Object.entries(best.fit) as [keyof typeof LABELS, 'tight' | 'ok' | 'loose'][])
      .filter(([, f]) => f !== 'ok')
      .map(([k, f]) => `${LABELS[k].toLowerCase()} ${fitWords[f]} ${fmt(Math.abs(best.diff[k as 'chest'] ?? 0))} cm`) : [];
    $('sizeNote').textContent = best
      ? (notes.length ? `Gần nhất với bảng size, nhưng ${notes.join(', ')}.` : 'Các số đo nằm trong khoảng của size này.')
      : 'Chưa có bảng size.';

    $('warnings').replaceChildren(...result.quality.warnings.map((w) => Object.assign(document.createElement('p'), { textContent: WARNINGS[w] ?? w })));

    const keys: (keyof typeof LABELS)[] = ['chest', 'waist', 'hip', 'thigh', 'shoulderWidth', 'armLength', 'inseam', 'outseam'];
    $('cards').replaceChildren(...keys.map((k) => {
      const d = document.createElement('div');
      d.className = 'card' + (COLORS[k] ? ' main' : '');
      if (COLORS[k]) d.style.setProperty('--c', COLORS[k]);
      const kk = document.createElement('div'); kk.className = 'k'; kk.textContent = LABELS[k];
      const v = document.createElement('div'); v.className = 'v'; v.textContent = fmt(m[k] as number | null);
      const u = document.createElement('small'); u.textContent = ' cm'; v.append(u);
      d.append(kk, v);
      return d;
    }));

    const secs = $('sections');
    secs.replaceChildren();
    for (const name of ['chest', 'waist', 'hip'] as const) {
      const sec = result.sections[name];
      if (!sec) continue;
      const fig = document.createElement('figure');
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      drawSection(svg, sec, COLORS[name]);
      const cap = document.createElement('figcaption');
      cap.textContent = `${LABELS[name]}: ${fmt(sec.circumference)} cm, ở độ cao ${fmt(sec.levelCm)} cm, ${sec.widths.length} hướng`;
      fig.append(svg, cap);
      secs.append(fig);
    }

    drawProfile($('profile') as unknown as SVGSVGElement, result.profile, (['chest', 'waist', 'hip'] as const)
      .filter((n) => result!.sections[n])
      .map((n) => ({ name: n, levelCm: result!.sections[n]!.levelCm, value: result!.sections[n]!.circumference })));

    const shape = bodyShape(m, gender);
    const sh = $('shape');
    sh.replaceChildren();
    if (shape) {
      const b = document.createElement('b'); b.textContent = SHAPES[shape.key].name;
      sh.append(b, document.createElement('br'), document.createTextNode(SHAPES[shape.key].desc));
    } else sh.textContent = 'Chưa đủ số đo để phân loại.';

    const table = $('sizeTable');
    const head = document.createElement('tr');
    for (const h of ['Size', 'Ngực', 'Eo', 'Hông']) head.append(Object.assign(document.createElement('th'), { textContent: h }));
    table.replaceChildren(head, ...chart.map((r) => {
      const tr = document.createElement('tr');
      if (best && r.size === best.size) tr.className = 'best';
      for (const v of [r.size, r.chest?.join('–') ?? '', r.waist?.join('–') ?? '', r.hip?.join('–') ?? '']) tr.append(Object.assign(document.createElement('td'), { textContent: v }));
      return tr;
    }));
    $<HTMLTextAreaElement>('chartText').value = chartToText(chart);

    // Ảnh đã chụp kèm đường đo.
    const byView = new Map<number, { name: string; s: LevelSample }[]>();
    for (const o of result.overlays) for (const s of o.samples) {
      if (!byView.has(s.viewIndex)) byView.set(s.viewIndex, []);
      byView.get(s.viewIndex)!.push({ name: o.name, s });
    }
    $('shots').replaceChildren(...shots.map((img, i) => {
      const fig = document.createElement('figure');
      const c = copyCanvas(img);
      drawMeasureLines(c.getContext('2d')!, byView.get(i) ?? []);
      if (mode === 'camera') c.style.transform = 'scaleX(-1)';
      const cap = document.createElement('figcaption');
      cap.textContent = `Góc ${views[i]?.targetDeg ?? '?'}° (đo được ${Math.round(views[i]?.angleDeg ?? 0)}°)`;
      fig.append(c, cap);
      return fig;
    }));
    updateTape();
  }

  $('chartApply').addEventListener('click', () => {
    const t = $<HTMLTextAreaElement>('chartText').value;
    if (!parseChart(t).length) return;
    try { localStorage.setItem(CHART_KEY + '.' + settings().gender, t); } catch { /* bỏ qua */ }
    renderResult();
  });

  function updateTape(): void {
    if (!result) return;
    const parts: string[] = [];
    for (const [id, k] of [['tapeChest', 'chest'], ['tapeWaist', 'waist'], ['tapeHip', 'hip']] as const) {
      const v = parseFloat($<HTMLInputElement>(id).value);
      const est = result.measurements[k];
      if (v > 0 && est != null) parts.push(`${LABELS[k]}: lệch ${est - v > 0 ? '+' : ''}${fmt(est - v)} cm (${(((est - v) / v) * 100).toFixed(1)}%)`);
    }
    $('tapeDiff').textContent = parts.join(' · ');
  }
  for (const id of ['tapeChest', 'tapeWaist', 'tapeHip']) $(id).addEventListener('input', updateTape);

  /** Mặt nạ nén kiểu RLE (độ dài các đoạn 0/1 xen kẽ, bắt đầu bằng 0). */
  function rle(data: Uint8Array): number[] {
    const out: number[] = [];
    let cur = 0, n = 0;
    for (const v of data) { if (v === cur) n++; else { out.push(n); cur = v; n = 1; } }
    out.push(n);
    return out;
  }
  function exportJson(): string {
    const s = settings();
    return JSON.stringify({
      version: 1,
      createdAt: new Date().toISOString(),
      mode,
      settings: s,
      tape: {
        chest: parseFloat($<HTMLInputElement>('tapeChest').value) || null,
        waist: parseFloat($<HTMLInputElement>('tapeWaist').value) || null,
        hip: parseFloat($<HTMLInputElement>('tapeHip').value) || null,
      },
      measurements: result?.measurements,
      quality: result?.quality,
      views: views.map((v) => ({
        angleDeg: v.angleDeg, targetDeg: v.targetDeg,
        width: v.frame.width, height: v.frame.height,
        landmarks: v.frame.landmarks, worldLandmarks: v.frame.worldLandmarks,
        maskRle: v.frame.mask ? rle(v.frame.mask.data) : null,
      })),
    });
  }
  $('copyJson').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(exportJson()); $('copyNote').textContent = 'Đã sao chép.'; }
    catch { $('copyNote').textContent = 'Trình duyệt không cho sao chép ở đây.'; }
  });
  $('saveJson').addEventListener('click', () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([exportJson()], { type: 'application/json' }));
    a.download = `fitsize-scan-${Date.now()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    $('copyNote').textContent = 'Nếu không thấy file tải về, hãy dùng nút sao chép.';
  });
}
