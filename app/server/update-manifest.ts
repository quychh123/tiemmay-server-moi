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
// Bản đang quảng cáo: VC13 (bản EAS 07/12, APP_CODE_VERSION 2026.12.07.2059).
// File APK host ở EAS artifact URL (link công khai của đúng build VC13 — đã
// kiểm: tải về khớp đúng size 55261030 + SHA-256 dưới đây). KHÔNG host file
// APK trong repo (55MB) và KHÔNG dùng máy chủ cũ 0749.
//
// Khi có bản mới (VD VC13 từ `eas build`): sửa 5 trường version / display /
// versionCode / url / size / sha256 ở đây rồi push main — Render tự deploy,
// app bấm "Cập nhật" sẽ nhận diện được ngay, KHÔNG sửa code endpoint.
export const TIEMMAY_APP_MANIFEST = {
  app: "tiemmay",
  // Stamp = APP_CODE_VERSION của bản build mới (xem app/lib/app-updates.ts).
  version: "2026.12.07.2059",
  display: "1.0.0 (VC13)",
  versionCode: 13,
  url: "https://expo.dev/artifacts/eas/J94JWPths9CeoGCJYw8KXPi-YiDtMIlyOecodQJvwvo.apk",
  size: 55261030,
  sha256: "2231facfd7e15c5454a02cce20386869b6caae6e0a842c36fad9e46dddb82b36",
  notes:
    "Bản 1.0.0 (VC13) — CÔNG NỢ CHƯA THU tính toàn thời gian (không đổi khi " +
    "chuyển tháng); sửa tràn KPI Windows 1440 (thẻ nợ đã nhìn thấy được); " +
    "tách nhãn dòng phụ thẻ nợ (nợ toàn thời gian, chi phí theo kỳ).",
} as const;

export type TiemmayAppManifest = typeof TIEMMAY_APP_MANIFEST;
