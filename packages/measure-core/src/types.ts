/** Một điểm mốc cơ thể. Ảnh: toạ độ pixel. Thế giới (world): mét, gốc ở giữa hai hông. */
export interface Landmark {
  x: number;
  y: number;
  /** Độ sâu, giá trị nhỏ hơn là gần camera hơn (quy ước của MediaPipe). */
  z?: number;
  /** Độ tin cậy điểm có nhìn thấy, 0..1. */
  visibility?: number;
}

/** Mặt nạ người: 1 là người, 0 là nền. Kích thước trùng với hệ toạ độ của `landmarks`. */
export interface Mask {
  width: number;
  height: number;
  data: Uint8Array;
}

/** Kết quả MediaPipe Pose cho một khung hình. */
export interface PoseFrame {
  /** 33 điểm theo pixel của ảnh (cùng kích thước với mask nếu có mask). */
  landmarks: Landmark[];
  /** 33 điểm theo mét (pose_world_landmarks), có thể thiếu. */
  worldLandmarks?: Landmark[];
  mask?: Mask;
  width: number;
  height: number;
}

/** Một ảnh đã chụp ở một góc xoay. */
export interface CapturedView {
  /** Góc xoay đo được (độ). 0: nhìn thẳng camera, 90: vai phải hướng về camera, 180: quay lưng. */
  angleDeg: number;
  /** Góc mục tiêu mà app yêu cầu, nếu có. */
  targetDeg?: number;
  frame: PoseFrame;
}

export type Gender = 'male' | 'female';
export type GarmentType = 'top' | 'bottom' | 'dress';

export interface Measurements {
  /** Chu vi (cm). */
  chest: number | null;
  waist: number | null;
  hip: number | null;
  thigh: number | null;
  /** Chiều dài (cm). */
  shoulderWidth: number | null;
  armLength: number | null;
  inseam: number | null;
  outseam: number | null;
  torsoLength: number | null;
  heightCm: number;
}

export interface SectionResult {
  /** Tên mặt cắt: chest, waist, hip. */
  name: string;
  /** Độ cao tính từ sàn (cm). */
  levelCm: number;
  /** Chu vi theo công thức Cauchy (chu vi bao lồi, giống thước dây). */
  circumference: number;
  /** Bề ngang đo được theo từng hướng nhìn (0..180 độ). */
  widths: { directionDeg: number; widthCm: number }[];
  /** Elip khớp với các bề ngang (nửa trục, cm; góc trục a so với hướng ngang khi đứng thẳng). */
  ellipse: { a: number; b: number; angleDeg: number } | null;
}

export interface QualityReport {
  /** Số hướng nhìn khác nhau (sau khi gộp hai góc đối nhau). */
  directions: number;
  /** Khoảng hở lớn nhất giữa hai hướng liền kề (độ). Càng nhỏ càng tốt. */
  maxGapDeg: number;
  /** Chênh lệch tương đối lớn nhất giữa hai ảnh đối nhau (θ và θ+180) tại các mặt cắt. */
  maxPairMismatch: number;
  warnings: string[];
}
