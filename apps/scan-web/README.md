# @fitsize/scan-web

Trang khách dùng để quét: nhập chiều cao, đứng trước camera, xoay lần lượt 8 góc theo vòng chỉ dẫn, trang tự chụp rồi hiện số đo, vóc dáng và size gợi ý.

## Chạy

```bash
npm run setup:assets   # chép wasm MediaPipe từ node_modules và tải mô hình pose vào public/mediapipe
npm run dev
```

Biến môi trường (xem `.env.example`):

- `VITE_MP_WASM`: thư mục wasm của `@mediapipe/tasks-vision` (mặc định `./mediapipe/wasm`). Có thể trỏ CDN jsDelivr đúng phiên bản 1.4.0.
- `VITE_POSE_MODEL`: file mô hình `.task` (mặc định `./mediapipe/pose_landmarker_full.task`). Nếu không tải được, trang thử `./mediapipe/pose_model.js` (mô hình dạng base64, dùng cho nơi không phục vụ được file `.task`).

## Màn hình

1. **Chuẩn bị:** hướng dẫn, chiều cao, giới tính, loại đồ, bật/tắt đọc lời nhắc.
2. **Quét:** ảnh camera (lật như gương) kèm bóng người và khung xương, vòng chỉ góc nhìn từ trên xuống, lời nhắc, ảnh đã chụp, nút chụp lại góc trước.
3. **Kết quả:** size gợi ý, các số đo, mặt cắt ghép từ các hướng, chu vi theo độ cao, vóc dáng, bảng size (sửa được), ảnh đã chụp kèm đường đo, ô nhập số đo thước dây và xuất JSON để hiệu chỉnh.

Nút **Chạy thử với người giả lập** chạy toàn bộ luồng không cần camera.
