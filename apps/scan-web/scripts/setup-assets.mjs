// Chuẩn bị tài nguyên MediaPipe để chạy offline: chép wasm từ node_modules và tải mô hình pose.
// Chạy: npm run setup:assets -w @fitsize/scan-web
import { copyFile, mkdir, stat, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, '..', 'public', 'mediapipe');
const require = createRequire(import.meta.url);
// Gói không export package.json, nên tìm từ file chính rồi lùi về thư mục gói.
const pkgDir = dirname(require.resolve('@mediapipe/tasks-vision'));

const MODEL = process.env.POSE_MODEL_VARIANT || 'full'; // lite | full | heavy
const MODEL_URL = `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_${MODEL}/float16/latest/pose_landmarker_${MODEL}.task`;

await mkdir(join(out, 'wasm'), { recursive: true });
for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) {
  await copyFile(join(pkgDir, 'wasm', f), join(out, 'wasm', f));
  console.log('Đã chép', f);
}

const target = join(out, 'pose_landmarker_full.task');
const exists = await stat(target).then((s) => s.size > 1e6).catch(() => false);
if (exists && !process.env.FORCE) {
  console.log('Đã có mô hình pose, bỏ qua tải (FORCE=1 để tải lại).');
} else {
  console.log('Đang tải mô hình', MODEL_URL);
  const res = await fetch(MODEL_URL);
  if (!res.ok) throw new Error(`Tải mô hình lỗi HTTP ${res.status}`);
  await writeFile(target, Buffer.from(await res.arrayBuffer()));
  console.log('Đã lưu', target);
}
