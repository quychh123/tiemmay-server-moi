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
  version: "2027.01.01.1834",
  // Stamp JS hiện tại — nguồn duy nhất để bản WEB (Windows web-OTA) so
  // "bản đang chạy" với "bản mới trên server" (12/12, Windows Web/PWA OTA).
  // `version` ở trên là version APK (đóng băng ở VC16 cho đợt JS-only) nên
  // KHÔNG dùng nó để so stamp JS (1346 < 1604 nên luôn ra "mới nhất" giả).
  // QUY TRÌNH ĐĂNG: mỗi lần phát hành stamp mới (APP_CODE_VERSION đổi) thì
  // sửa jsVersion ở đây cùng lúc với manifest (bước manifest CUỐI, sau khi
  // bundle web mới đã lên Render) — trước lúc đó web vẫn báo đúng "mới
  // nhất" vì bundle đang chạy cũng là bản cũ. Thiếu jsVersion thì app web
  // KHÔNG được báo "mới nhất" giả mà phải throw (xem checkWebJsVersion).
  jsVersion: "2027.01.01.1834",
  display: "1.0.0 (VC19)",
  versionCode: 19,
  url: "https://expo.dev/artifacts/eas/qUDbuboln3D23sETmWyAdC4Kmcl-zOFrbaPcIvWBESE.apk",
  size: 55029110,
  sha256: "968ee4aee13dbaa086b027d1f41b314ee2667c167f89728cd8e9c73041c03c33",
  notes: "Ban 2027.01.01.1834 - Robot nhap kho/Excel mapping core + phuong an A + nhan thang lam viec/tien vao ket + sap xep Linh kien (01/01): cot/cum la unknown hoi anh xa thu cong, ambiguous hoi chon, khong suy luan chu the/whitelist, khong dao Gia goc/Gia khach; thieu Gia khach vang van nhap (SKU cu giu gia, ma moi de trong), cot gia co trong file chua nhan dien do chan anh xa thu cong khong lang lay gia cu, thieu cot that SKU cu lay gia hien tai; chan Gia goc/SL/hang/SKU khong duy nhat; Ban nhap kho 9 cot chi xac nhan moi tang ton, khong Gio thanh toan/thu chi/don/no/so quy. ADMIN-only nhap kho/Excel/gia goc, SALES khong thay von. Qua OTA (APK VC19). Bot rieng Android giu nguyen.",
  // Bản Windows (Setup.exe) — dãy versionCode RIÊNG với Android ở trên
  // (VC16 Android vs VC24 Windows là 2 dãy số khác nhau; app Windows so
  // windowsVersionCode với VC vỏ đã cài, Android không dùng 4 trường này).
  // Điền sau khi build + upload Setup.exe lên GitHub release và kiểm
  // download khớp size/sha256 (skill github_release_asset_replacement:
  // manifest sửa CUỐI, sau khi file đã có). null = chưa có bản Windows
  // quảng cáo -> app Windows rơi về đường web cũ (tải lại trang).
  windowsVersionCode: 42,
  windowsUrl: "https://github.com/quychh123/tiemmay-server-moi/releases/download/windows-vc42/TiemMay-Windows-VC42-Setup.exe",
  windowsSize: 116739084,
  windowsSha256: "42194c6d1a2c205d3685153d53386e7bcd2b242f3d2e2577b1ec04ff55814d2b",
} as const;

export type TiemmayAppManifest = typeof TIEMMAY_APP_MANIFEST;

