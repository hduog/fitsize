import type { BodyShapeKey, GuideHint } from '@fitsize/measure-core';

/** Lời nhắc hiện trên màn hình. */
export const HINTS: Record<GuideHint, string> = {
  no_person: 'Chưa thấy người. Hãy đứng vào giữa khung hình.',
  step_back: 'Lùi ra xa thêm để thấy trọn từ đầu tới chân.',
  move_closer: 'Tiến lại gần camera thêm một chút.',
  show_full_body: 'Cần thấy cả hai bàn chân trong khung hình.',
  face_camera: 'Đứng thẳng, nhìn vào camera.',
  arms_out: 'Dang hai tay ra khỏi người, chếch xuống khoảng 45 độ.',
  turn_left: 'Xoay tiếp sang trái của bạn',
  turn_right: 'Xoay ngược lại sang phải một chút',
  hold_still: 'Đứng yên nhé.',
  holding: 'Giữ nguyên…',
  captured: 'Đã chụp!',
  done: 'Xong! Đang tính số đo…',
};

/** Câu đọc to (ngắn hơn) cho khách đứng xa màn hình. */
export const SPOKEN: Partial<Record<GuideHint, string>> = {
  no_person: 'Hãy đứng vào giữa khung hình',
  step_back: 'Lùi ra xa thêm',
  move_closer: 'Tiến lại gần thêm',
  show_full_body: 'Cần thấy cả bàn chân',
  face_camera: 'Đứng thẳng, nhìn vào camera',
  arms_out: 'Dang hai tay ra',
  turn_left: 'Xoay tiếp sang trái',
  turn_right: 'Xoay lại sang phải một chút',
  hold_still: 'Đứng yên',
};

/** Mô tả tư thế cho từng góc. */
export function poseName(deg: number): string {
  const d = ((Math.round(deg) % 360) + 360) % 360;
  const names: Record<number, string> = {
    0: 'Nhìn thẳng vào camera',
    45: 'Xoay chéo, vai phải hướng về camera',
    90: 'Đứng nghiêng, vai phải sát camera',
    135: 'Quay chéo lưng, vai phải phía trước',
    180: 'Quay lưng về camera',
    225: 'Quay chéo lưng, vai trái phía trước',
    270: 'Đứng nghiêng, vai trái sát camera',
    315: 'Xoay chéo, vai trái hướng về camera',
  };
  return names[d] ?? `Xoay tới góc ${d}°`;
}

export const WARNINGS: Record<string, string> = {
  no_front_view: 'Thiếu ảnh chính diện, các số đo chiều dài kém chính xác.',
  crotch_guessed: 'Không thấy khe giữa hai chân, chiều dài đáy quần là ước lượng. Lần sau đứng hai chân rộng bằng vai.',
  single_direction: 'Chỉ có một hướng nhìn, bề dày cơ thể được đoán theo tỉ lệ trung bình.',
  large_angle_gap: 'Các góc chụp còn thưa, chu vi kém chính xác hơn.',
  pair_mismatch: 'Hai ảnh đối nhau (ví dụ trước và sau) lệch nhau khá nhiều, có thể khách đã cử động hoặc tay dính vào người.',
  arms_touching_body: 'Ở vài góc tay chạm vào thân, phần đó đã được loại bằng ước lượng.',
  body_cut_off: 'Có ảnh bị cắt mất đầu hoặc chân.',
  distance_changed: 'Khoảng cách tới camera thay đổi giữa các ảnh.',
};

export const SHAPES: Record<BodyShapeKey, { name: string; desc: string }> = {
  hourglass: { name: 'Đồng hồ cát', desc: 'Ngực và hông cân nhau, eo thon rõ. Hợp đồ chiết eo, váy ôm, thắt lưng.' },
  apple: { name: 'Quả táo', desc: 'Phần giữa thân đầy đặn hơn. Hợp váy chữ A, cổ chữ V, áo suông dài qua hông.' },
  pear: { name: 'Quả lê', desc: 'Hông rộng hơn ngực. Hợp áo sáng màu, cổ rộng, chân váy chữ A, quần ống đứng.' },
  inverted_triangle: { name: 'Tam giác ngược', desc: 'Ngực vai rộng hơn hông. Hợp quần ống rộng, áo cổ chữ V, áo slim fit.' },
  rectangle: { name: 'Chữ nhật', desc: 'Ngực, eo, hông khá đều. Hợp đồ tạo điểm nhấn ở eo, áo có cấu trúc.' },
  oval: { name: 'Dáng tròn', desc: 'Vòng bụng xấp xỉ hoặc lớn hơn vòng ngực. Hợp áo suông, cổ chữ V, tránh áo bó bụng.' },
  triangle: { name: 'Tam giác', desc: 'Hông rộng hơn ngực. Hợp áo có cầu vai, áo khoác độn vai.' },
  trapezoid: { name: 'Hình thang', desc: 'Vai ngực hơi rộng hơn eo, cân đối. Mặc được hầu hết kiểu dáng.' },
};

export const LABELS = {
  chest: 'Vòng ngực',
  waist: 'Vòng eo',
  hip: 'Vòng hông',
  thigh: 'Vòng đùi',
  shoulderWidth: 'Ngang vai',
  armLength: 'Dài tay',
  inseam: 'Dài trong chân',
  outseam: 'Dài quần (từ eo)',
  torsoLength: 'Dài thân (vai tới hông)',
} as const;
