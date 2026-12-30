# @fitsize/measure-core

Thuật toán đo cơ thể từ nhiều ảnh chụp quanh người, dùng kết quả MediaPipe Pose (33 điểm mốc, toạ độ 3D, mặt nạ người). Thư viện không phụ thuộc trình duyệt nên chạy được cả ở Node để kiểm thử hoặc xử lý lại dữ liệu.

## Dùng

```ts
import { CaptureController, measureBody, recommendSize, bodyShape, SAMPLE_CHARTS } from '@fitsize/measure-core';

const controller = new CaptureController(); // 8 góc cách 45°, sai số ±12°, đứng yên 1 giây

// Mỗi khung hình từ camera, sau khi chạy MediaPipe:
const state = controller.update(frame, performance.now());
// state.hint: 'turn_left' | 'hold_still' | 'arms_out' | ... để hiển thị và đọc to
// state.captured: có giá trị khi vừa chụp một góc
// state.yawDeg, state.deltaDeg, state.progress: để vẽ vòng chỉ dẫn

if (controller.done) {
  const result = measureBody(controller.capturedViews, { heightCm: 165 });
  if (!('error' in result)) {
    const m = result.measurements;            // chest, waist, hip, thigh, inseam, ...
    const sizes = recommendSize(m, SAMPLE_CHARTS.female, 'dress');
    const shape = bodyShape(m, 'female');
  }
}
```

`PoseFrame` là kết quả MediaPipe đã đổi sang pixel: `landmarks` (33 điểm, x/y theo pixel của mặt nạ), `worldLandmarks` (mét), `mask` (`Uint8Array` 0/1).

## Quy ước góc

0° là nhìn thẳng camera; góc tăng khi khách xoay sang trái của chính họ (ngược chiều kim đồng hồ nhìn từ trên xuống); 90° là vai phải hướng về camera; 180° là quay lưng.

## Các phần

- `yaw.ts`: ước lượng góc xoay (tỉ lệ bề ngang vai/hông so với lúc chính diện, độ sâu 3D, mức thấy mặt, góc dự kiến và chiều xoay).
- `capture.ts`: bộ điều khiển luồng chụp (đúng góc, trọn người, dang tay, đứng yên, tự chụp, quay lại góc trước).
- `silhouette.ts`: đọc bề ngang bóng người theo độ cao.
- `section.ts`: gộp hai góc đối nhau, chu vi Cauchy, khớp elip.
- `measure.ts`: tìm ngực, eo, hông theo hồ sơ chu vi; đùi; chiều dài; cảnh báo chất lượng.
- `shape.ts`, `size.ts`: vóc dáng và gợi ý size.
- `synthetic.ts`: người giả lập (bóng người và điểm mốc ở góc bất kỳ, kể cả lỗi nhầm trái/phải khi quay lưng của MediaPipe) và `SimPerson` làm theo lời nhắc.

## Test

```bash
npm test -w @fitsize/measure-core
```
