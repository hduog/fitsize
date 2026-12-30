# fitsize

Đo số đo cơ thể và gợi ý size quần áo bằng camera điện thoại hoặc laptop, chỉ dùng MediaPipe chạy ngay trên trình duyệt (không cần GPU máy chủ, ảnh không rời khỏi máy khách).

## Cách hoạt động

1. **Chuẩn bị:** khách nhập chiều cao, dựng máy cố định cách 2 tới 3 mét, đứng thấy trọn người, hai chân rộng bằng vai, hai tay dang chếch xuống khoảng 45 độ.
2. **Xoay theo hướng dẫn:** trang yêu cầu lần lượt 8 góc cách nhau 45° (0°, 45°, …, 315°). Góc xoay được ước lượng từ MediaPipe Pose: độ lớn lấy từ bề ngang vai và hông so với lúc chính diện, chiều và nửa trước/sau lấy từ độ sâu 3D, mức nhìn thấy mặt và tính liên tục khi xoay.
3. **Tự chụp:** khi khách ở đúng góc (sai số ±12°), thấy trọn người và đứng yên khoảng 1 giây, trang tự chụp, phát tiếng bíp và đọc lời nhắc góc tiếp theo.
4. **Tính số đo:** mỗi ảnh cho bề ngang bóng người ở mỗi độ cao theo một hướng. Ghép các hướng lại thành mặt cắt và tính chu vi bằng công thức Cauchy (chu vi bao lồi = tích phân bề ngang theo góc từ 0 đến π), đúng với cách thước dây ôm quanh người. Vòng ngực là chỗ lớn nhất trong vùng ngực, eo là chỗ nhỏ nhất trong vùng eo, hông là chỗ lớn nhất trong vùng hông. Từ đó phân loại vóc dáng và gợi ý size theo bảng size của shop.

Hai ảnh đối nhau (ví dụ 0° và 180°) cho cùng một hướng, nên 8 góc cho 4 hướng khác nhau, mỗi hướng có 2 ảnh để đối chiếu. Ở các góc chéo, cánh tay có thể dính vào mép thân; thuật toán phát hiện việc này từ vị trí khuỷu và cổ tay rồi thay bề ngang đó bằng giá trị dự đoán từ các hướng sạch.

## Cấu trúc

| Thư mục | Nội dung | Trạng thái |
| --- | --- | --- |
| `packages/measure-core` | Thư viện TypeScript: ước lượng góc xoay, bộ điều khiển luồng chụp, ghép mặt cắt, số đo, vóc dáng, gợi ý size, người giả lập để kiểm thử | Đã có, kèm test |
| `apps/scan-web` | Trang khách dùng để quét (Vite + TypeScript, không framework) | Đã có |
| `apps/api` | Máy chủ cho shop: bảng size, kết quả đo, khoá API (NestJS) | Chưa làm |
| `apps/dashboard` | Trang quản trị cho shop | Chưa làm |

## Chạy trên máy

Cần Node.js 20 trở lên.

```bash
npm install
npm run setup:assets -w @fitsize/scan-web   # chép wasm MediaPipe và tải mô hình pose (~9 MB)
npm run dev                                 # mở http://localhost:5173
```

Camera chỉ chạy trên `localhost` hoặc HTTPS. Để thử trên điện thoại trong cùng mạng Wi-Fi, chạy `npm run dev` (đã mở `host`) rồi dùng một đường hầm HTTPS như `npx localtunnel --port 5173` hoặc `cloudflared`, hoặc `vite --https` với chứng chỉ tự ký.

Không có camera vẫn thử được toàn bộ luồng bằng nút **Chạy thử với người giả lập**.

Các lệnh khác:

```bash
npm test            # chạy test của measure-core
npm run typecheck   # kiểm tra kiểu cho cả hai phần
npm run build       # build measure-core (dist/) và scan-web (apps/scan-web/dist/)
```

Bản build của scan-web là thư mục tĩnh `apps/scan-web/dist`, đưa lên bất kỳ máy chủ tĩnh nào (Vercel, Netlify, S3, Nginx) là chạy.

## Độ chính xác hiện tại

Đã kiểm bằng người giả lập (thân là chồng các mặt cắt elip, có tay, chân, đầu, nhiễu mép và nhiễu điểm mốc):

- 8 góc đúng: vòng ngực, eo, hông sai dưới 1.5%.
- Khách đứng lệch góc tới ±5°: sai dưới 2.5%.
- Tay dính vào thân ở góc chéo: sai dưới 2%.
- Toàn bộ luồng (người giả lập xoay theo lời nhắc, MediaPipe nhầm trái/phải khi quay lưng): chụp đủ 8 góc trong khoảng 30 giây, sai dưới 3%.

**Chưa kiểm với người thật và MediaPipe thật.** Người thật mặc đồ, có tóc, mặt nạ người của MediaPipe có sai số mép, và việc ước lượng góc khi quay lưng có thể kém hơn giả lập. Cần thu dữ liệu quét kèm số đo thước dây (trang kết quả có sẵn ô nhập và nút xuất JSON) để hiệu chỉnh.

## Việc tiếp theo

1. Thử với người thật, thu 20 tới 30 lượt quét kèm số đo thước dây, hiệu chỉnh hệ số.
2. Thêm CI (GitHub Actions) chạy test và typecheck cho mỗi PR.
3. `apps/api`: lưu shop, bảng size, kết quả đo, khoá API cho từng shop.
4. Gói scan-web thành widget nhúng (`<script>` hoặc iframe) cho website của shop.
5. `apps/dashboard`: shop sửa bảng size, xem lượt quét và thống kê vóc dáng.
