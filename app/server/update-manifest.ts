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
// Bản đang quảng cáo: VC15 (bản EAS 08/12, APP_CODE_VERSION 2026.12.08.0804).
// File APK host ở EAS artifact URL (link công khai của đúng build VC15 — đã
// kiểm: tải về khớp đúng size 54800746 + SHA-256 dưới đây). KHÔNG host file
// APK trong repo (55MB) và KHÔNG dùng máy chủ cũ 0749.
//
// Khi có bản mới (VD VC16 từ `eas build`): sửa 5 trường version / display /
// versionCode / url / size / sha256 ở đây rồi push main — Render tự deploy,
// app bấm "Cập nhật" sẽ nhận diện được ngay, KHÔNG sửa code endpoint.
export const TIEMMAY_APP_MANIFEST = {
  app: "tiemmay",
  // Stamp = APP_CODE_VERSION của bản build mới (xem app/lib/app-updates.ts).
  version: "2026.12.08.1346",
  display: "1.0.0 (VC16)",
  versionCode: 16,
  url: "https://expo.dev/artifacts/eas/NOXV8u4wUo_YO6aysrtUmtmpTqBp0lhkgHmrYC8WNPM.apk",
  size: 54809318,
  sha256: "c4e844eef88587d0f3f3e0f5981ad8f65676470bb0f324a25940edde648cae73",
  notes:
    "Bản 1.0.0 (VC15) — chạy máy chủ mới: " +
    "fix nút Xóa/Hủy phiếu, fix nút Đăng xuất bị cắt lệch, " +
    "Bank Open API tạo VietQR + kiểm tra tiền về tay, tách kênh OTA production-moi.",
  // Bản Windows (Setup.exe) — dãy versionCode RIÊNG với Android ở trên
  // (VC16 Android vs VC24 Windows là 2 dãy số khác nhau; app Windows so
  // windowsVersionCode với VC vỏ đã cài, Android không dùng 4 trường này).
  // Điền sau khi build + upload Setup.exe lên GitHub release và kiểm
  // download khớp size/sha256 (skill github_release_asset_replacement:
  // manifest sửa CUỐI, sau khi file đã có). null = chưa có bản Windows
  // quảng cáo -> app Windows rơi về đường web cũ (tải lại trang).
  windowsVersionCode: 37,
  windowsUrl: "https://github.com/quychh123/tiemmay-server-moi/releases/download/windows-vc37/TiemMay-Windows-VC37-Setup.exe",
  windowsSize: 116743388,
  windowsSha256: "a277bd0634526c340875c46a95813b3761031c1f5c6fd1da03ee4eb47b0cf9d5",
} as const;

export type TiemmayAppManifest = typeof TIEMMAY_APP_MANIFEST;

