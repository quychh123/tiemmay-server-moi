// Manifest cập nhật APK Tiệm Máy — NGUỒN DUY NHẤT cho GET /api/tiemmay/version
// và GET /api/tiemmay/apk-version (xem server/_core/index.ts).
//
// Sao đúng mẫu app cũ (server/manifest.json + /api/hq/apk-version):
//  - `version` là TRIGGER cập nhật (chuỗi stamp dạng YYYY.MM.DD.HHmm, so số
//    từng đoạn), KHÔNG phải text hiển thị — text hiển thị là `display`.
//  - `versionCode` là số build Android (so sánh chính trên native, như
//    Trung tâm cập nhật cũ so versionCode trước rồi mới fallback display).
//  - `url` phải là link https tải trực tiếp được file APK; `size` (byte) và
//    `sha256` phải khớp đúng file đó — app kiểm size sau khi tải.
//
// Bản đang quảng cáo: VC11 (bản EAS 07/12, APP_CODE_VERSION 2026.12.06.0755).
// File APK host ở EAS artifact URL (link công khai của đúng build VC11 — đã
// kiểm: tải về khớp đúng size 55204354 + SHA-256 dưới đây). KHÔNG host file
// APK trong repo (55MB) và KHÔNG dùng máy chủ cũ 0749.
//
// Khi có bản mới (VD VC12 từ `eas build`): sửa 5 trường version / display /
// versionCode / url / size / sha256 ở đây rồi push main — Render tự deploy,
// app bấm "Cập nhật" sẽ nhận diện được ngay, KHÔNG sửa code endpoint.
export const TIEMMAY_APP_MANIFEST = {
  app: "tiemmay",
  // Stamp = APP_CODE_VERSION của bản build mới (xem app/lib/app-updates.ts).
  version: "2026.12.06.0755",
  display: "1.0.0 (VC11)",
  versionCode: 11,
  url: "https://expo.dev/artifacts/eas/ICxninknpAVopieag4VEFzqu-55aKK6sTmU80pkwkRw.apk",
  size: 55204354,
  sha256: "2bd8a5a722f9fb3f960168f506be72fb2c60db88a822ea3265dc4166f61c1af2",
  notes:
    "Bản 1.0.0 (VC11) — sửa đường gọi legacy cho chạy với máy chủ cũ 0749 " +
    "(bán qua giỏ, hủy đơn/sửa phiếu/sửa hàng, trả máy ghi Sổ quỹ, sao lưu).",
} as const;

export type TiemmayAppManifest = typeof TIEMMAY_APP_MANIFEST;
