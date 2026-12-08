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
// Bản đang quảng cáo: VC14 (bản EAS 07/12, APP_CODE_VERSION 2026.12.07.2157).
// File APK host ở EAS artifact URL (link công khai của đúng build VC14 — đã
// kiểm: tải về khớp đúng size 54826190 + SHA-256 dưới đây). KHÔNG host file
// APK trong repo (55MB) và KHÔNG dùng máy chủ cũ 0749.
//
// Khi có bản mới (VD VC14 từ `eas build`): sửa 5 trường version / display /
// versionCode / url / size / sha256 ở đây rồi push main — Render tự deploy,
// app bấm "Cập nhật" sẽ nhận diện được ngay, KHÔNG sửa code endpoint.
export const TIEMMAY_APP_MANIFEST = {
  app: "tiemmay",
  // Stamp = APP_CODE_VERSION của bản build mới (xem app/lib/app-updates.ts).
  version: "2026.12.08.0804",
  display: "1.0.0 (VC14)",
  versionCode: 15,
  url: "https://expo.dev/artifacts/eas/zrW1Llvf1z7qD67Z1Ik7mtvBNGDvzToRAHITnHSvqHk.apk",
  size: 54800746,
  sha256: "8fe50af39e862bb5e1f9dcc258d805692709273d94c1f97eb5a2f2121d7c7c0e",
  notes:
    "Bản 1.0.0 (VC14) — port fix legacy sang app mới (chạy máy chủ mới): " +
    "trả 1 phần tạo đơn liên kết (N5b), nợ toàn thời gian, tràn KPI Windows, " +
    "tách nhãn thẻ nợ, nút Cập nhật tải APK, sửa ngày tiếp nhận.",
} as const;

export type TiemmayAppManifest = typeof TIEMMAY_APP_MANIFEST;
