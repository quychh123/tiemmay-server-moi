import { Platform } from "react-native";
import * as Application from "expo-application";
import * as Updates from "expo-updates";

// normalizeRenderUrl: hàm thuần chuẩn hóa URL, dùng cho
// checkRenderAppVersion. Cây mới không có lib/render-client (đường REST
// legacy đã cắt) nên giữ lại bản inline đã có sẵn trong cây mới.
function normalizeRenderUrl(input: string): string {
  let u = String(input || "").trim();
  if (!u) return "";
  if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
  return u.replace(/\/+$/, "");
}

// Phải tăng cùng manifest /api/tiemmay/version khi phát hành bản mới.
// Bản baseline VC17 (08/12, đợt đổi tài khoản + khóa PIN + OTA-trước)
// = 2026.12.08.1459. Đợt này (08/12, sửa lỗi đăng nhập tài khoản mới
// tạo — trim mật khẩu/PIN + tự kiểm sau khi tạo + khóa autoCapitalize
// ô mật khẩu form tạo) = 2026.12.08.1853. Đợt xóa món VC21 = 1959.
// Đợt này (08/12, 6 việc 1–6: pill giỏ không lỗi — không sửa; phiếu
// chỉ pin+linh kiện; cường lực hiện model/loại; ngoài kho không bắt
// giá vốn; phụ kiện xếp theo nhóm tên; bank chỉ kiểm tay) = 2026.12.08.2228.
// Sửa V1 (08/12, CHK-V1-01): `type` cường lực giữ qua import (adaptRawProduct
// + upsertProduct) nên nhãn Thường/Chống nhìn trộm hiện trên dữ liệu thật.
// Manifest GIỮ version 2026.12.08.1346 / VC16 (đợt này JS-only, user VC16
// nhận qua OTA) nên stamp này khác version manifest — như mọi đợt trước
// (VC15: 0804 vs manifest 2157/1346).
// Đợt này (09/12, sửa OTA 2228 không đổi thứ tự phụ kiện + Windows tự
// cập nhật): sort phụ kiện giữ vị trí (sortAccessoriesInPlace), hiện BẢN
// trên Android, OTA lỗi không báo sai "mới nhất", Windows tự tải + cài
// lặng lẽ qua cầu Electron (window.hqUpdate) = 2026.12.09.0727.
// Đợt V45 full Windows + cầu hqApp (16/12): stamp chung Android+Windows.
export const APP_CODE_VERSION = "2026.12.26.1204";

// Manifest cập nhật nằm trên MÁY CHỦ MỚI (tiemmay-api), KHÔNG phải máy chủ
// dữ liệu (renderConfig.baseUrl = máy chủ cũ 0749). Endpoint
// /api/tiemmay/version ở máy chủ cũ trả 200 nhưng là SỐ PHIÊN BẢN WEB
// (2026.12.05.0749, stamp của bundle web) — so với APP_CODE_VERSION của
// app native (2026.12.06.0755) thì luôn ra "cũ hơn" nên code cũ kết luận
// sai "đang dùng bản mới nhất", lại không có url/versionCode/size để tải
// APK. (Bản sao live-check không có mục tiemmay nên trả 503 — cũng bị code
// cũ nuốt thành newer:false.) Manifest mới dùng đúng 1 dòng version cho
// app native, có đủ url/versionCode/size/sha256.
export const UPDATE_API_BASE_URL =
  process.env.EXPO_PUBLIC_UPDATE_BASE_URL || "https://tiemmay-api-2.onrender.com";
// Đường lui kiểm phiên bản khi api-2 lỗi mạng/HTTP: máy chủ cũ (manifest
// bên đó có thể cũ hơn, chỉ dùng khi chính không trả lời được).
export const UPDATE_API_FALLBACK_URL = "https://tiemmay-api.onrender.com";

const CHECK_TIMEOUT_MS = 30_000;

export interface ServerAppVersion {
  version: string;
  /** Stamp JS hiện tại trên server (12/12, Windows Web/PWA OTA) — bản web
   * so với APP_CODE_VERSION đang chạy. `version` là version APK, không
   * dùng để so stamp JS. null/thiếu = máy chủ chưa công bố stamp web. */
  jsVersion?: string | null;
  display?: string;
  notes?: string;
  url?: string | null;
  versionCode?: number | null;
  size?: number | null;
  sha256?: string | null;
  /** Bản Windows (Setup.exe) — riêng với versionCode Android ở trên. */
  windowsVersionCode?: number | null;
  windowsUrl?: string | null;
  windowsSize?: number | null;
  windowsSha256?: string | null;
}

/**
 * Cầu tự cập nhật của vỏ Windows (Electron main process) — preload.js chỉ
 * expose đúng 5 hàm này qua `window.hqUpdate`. Vỏ VC23 trở xuống KHÔNG
 * có getVersionCode và app web KHÔNG gọi cầu này nên bấm Cập nhật trên
 * Windows chỉ hiện "tải lại trang" (không đổi gì) — đó là lỗi đợt này
 * sửa: từ VC24, web gọi cầu này để tự tải + cài lặng lẽ + mở lại bản mới.
 */
/** 1 tiến độ tải do main gửi (mỗi ≥ 200 ms) — cancelled/error là cờ phụ. */
export interface WindowsUpdateProgress {
  received: number;
  total: number | null;
  cancelled?: boolean;
  error?: boolean;
}

export interface WindowsUpdateBridge {
  check: () => Promise<{
    ok: boolean;
    manifest?: Record<string, unknown>;
    reason?: string;
  }>;
  install: (
    url: string,
    size?: number | null,
    sha256?: string | null,
  ) => Promise<{ ok: boolean; reason?: string }>;
  cancel: () => Promise<{ ok: boolean }>;
  getVersionCode: () => Promise<{ ok: boolean; versionCode?: number | null }>;
  onProgress: (cb: (p: WindowsUpdateProgress) => void) => void;
  /** Gỡ listener tiến độ (vỏ mới có; vỏ cũ không có thì bỏ qua). */
  offProgress?: (cb: (p: WindowsUpdateProgress) => void) => void;
}

/**
 * Cầu vỏ Windows mới (16/12, ota-fix-1612): preload expose
 * `window.hqApp.checkUpdate/updateStatus` — vỏ tự kiểm manifest GitHub
 * + tải zip + nạp bản mới (reload) ngay trong vỏ. Trả
 * {ok,status,remoteVersion,activeVersion,...}; status của ota-core:
 * up-to-date | downloaded | already-downloaded | busy | error.
 * Vỏ cũ/Android/web thường không có cầu này → fallback đường cũ
 * (hqUpdate migration / Render jsVersion / EAS OTA) không vỡ.
 */
export interface HqAppBridge {
  checkUpdate: () => Promise<{
    ok: boolean;
    status?: string;
    remoteVersion?: string;
    activeVersion?: string;
    stage?: string;
    detail?: string;
  }>;
  updateStatus?: () => Promise<{
    ok: boolean;
    activeVersion?: string;
    source?: string;
    bundledVersion?: string;
    shellRev?: string;
    lastStatus?: { status?: string; remoteVersion?: string } | null;
  }>;
  retry?: () => Promise<{ ok: boolean }>;
}

export function getHqAppBridge(): HqAppBridge | null {
  if (typeof window === "undefined") return null;
  const b = (window as unknown as { hqApp?: HqAppBridge }).hqApp;
  if (!b || typeof b.checkUpdate !== "function") return null;
  return b;
}

/** Câu tiếng Việt cho lỗi cầu hqApp — không hiện mã thô stage/detail. */
export function hqAppUpdateErrorMessage(stage?: string): string {
  switch (stage) {
    case "manifest":
      return "Không kết nối được máy chủ cập nhật Windows. Kiểm tra lại mạng rồi bấm Cập nhật lại.";
    case "download":
      return "Mạng chậm hoặc bị ngắt khi tải bản mới. Kiểm tra lại mạng rồi bấm Cập nhật lại.";
    case "size":
      return "File tải về không đúng dung lượng. Kiểm tra lại mạng rồi bấm Cập nhật lại.";
    case "sha256":
      return "File tải về bị lỗi (không khớp mã kiểm tra). Kiểm tra lại mạng rồi bấm Cập nhật lại.";
    default:
      return "Không cập nhật được bản Windows. Kiểm tra lại mạng rồi bấm Cập nhật lại.";
  }
}

export function getWindowsUpdateBridge(): WindowsUpdateBridge | null {
  if (typeof window === "undefined") return null;
  const b = (window as unknown as { hqUpdate?: WindowsUpdateBridge }).hqUpdate;
  if (!b || typeof b.check !== "function" || typeof b.install !== "function") return null;
  return b;
}

/** Đang chạy trong vỏ Windows (Electron) — khác web thường ở chỗ có cầu hqUpdate. */
export function isWindowsElectron(): boolean {
  return Platform.OS === "web" && getWindowsUpdateBridge() !== null;
}

export interface InstalledVersionInfo {
  /** Stamp JS (APP_CODE_VERSION) — thứ so với manifest.version. */
  codeVersion: string;
  /** Số build Android (nativeBuildVersion) — null trên web. */
  versionCode: number | null;
  /** Chuỗi hiện cho người dùng, VD "1.0.0 (VC11)" / "2026.12.06.0755". */
  display: string;
}

function compareVersions(a: string, b: string): number {
  const aa = String(a || "").split(/[.\-_]/).map((x) => Number(x) || 0);
  const bb = String(b || "").split(/[.\-_]/).map((x) => Number(x) || 0);
  for (let i = 0; i < Math.max(aa.length, bb.length); i += 1) {
    if ((aa[i] || 0) !== (bb[i] || 0)) return (aa[i] || 0) > (bb[i] || 0) ? 1 : -1;
  }
  return 0;
}

/**
 * So bản mới như Trung tâm cập nhật app cũ: ưu tiên versionCode (số build
 * Android), fallback so chuỗi version khi thiếu 1 bên.
 */
export function isNewerServerVersion(
  server: ServerAppVersion,
  installed: { version: string; versionCode?: number | null },
): boolean {
  const sCode = typeof server.versionCode === "number" ? server.versionCode : null;
  const iCode = typeof installed.versionCode === "number" ? installed.versionCode : null;
  if (sCode !== null && iCode !== null) return sCode > iCode;
  return compareVersions(server.version, installed.version) > 0;
}

export function getInstalledVersionCode(): number | null {
  if (Platform.OS !== "android") return null;
  const raw = Application.nativeBuildVersion;
  if (raw === null || raw === undefined) return null;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export function getInstalledVersionInfo(): InstalledVersionInfo {
  const versionCode = getInstalledVersionCode();
  return {
    codeVersion: APP_CODE_VERSION,
    versionCode,
    // Sửa 09/12 (OTA 2228 không đổi thứ tự): trên Android trước đây chỉ
    // hiện "1.0.0 (VC16)" — stamp JS (2228) KHÔNG hiện ở đâu nên anh
    // không có cách nào biết OTA đã áp hay chưa, chỉ đoán qua thứ tự
    // phụ kiện. Từ nay hiện cả BẢN JS để đối chiếu được sau 1 lần làm mới.
    display:
      versionCode !== null
        ? `1.0.0 (VC${versionCode}) · BẢN ${APP_CODE_VERSION}`
        : APP_CODE_VERSION,
  };
}

/** "55204354" -> "52,6 MB" (cùng cách hiện của Trung tâm cập nhật cũ). */
export function formatApkSize(bytes: number | null | undefined): string {
  if (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes <= 0) return "—";
  return `${(bytes / 1048576).toFixed(1).replace(".", ",")} MB`;
}

function vietnameseFetchError(error: unknown): Error {
  if (error instanceof Error) {
    if (error.name === "AbortError" || /aborted|timeout/i.test(error.message)) {
      return new Error("Hết thời gian chờ máy chủ. Kiểm tra lại mạng rồi bấm Cập nhật lại.");
    }
    if (/network|failed to fetch|load failed|không có mạng/i.test(error.message)) {
      return new Error("Không có mạng hoặc không kết nối được máy chủ. Kiểm tra lại mạng rồi bấm Cập nhật lại.");
    }
    return error;
  }
  return new Error("Không kiểm tra được phiên bản. Kiểm tra lại mạng rồi bấm Cập nhật lại.");
}

/** Chuẩn hóa JSON manifest thô (từ fetch hoặc từ cầu Electron) về ServerAppVersion. */
export function normalizeServerVersion(raw: Record<string, unknown>): ServerAppVersion {
  return {
    version: String(raw.version || "").trim(),
    jsVersion: typeof raw.jsVersion === "string" ? raw.jsVersion : null,
    display: typeof raw.display === "string" ? raw.display : String(raw.version || "").trim(),
    notes: typeof raw.notes === "string" ? raw.notes : "",
    url: typeof raw.url === "string" ? raw.url : null,
    versionCode: typeof raw.versionCode === "number" ? raw.versionCode : null,
    size: typeof raw.size === "number" ? raw.size : null,
    sha256: typeof raw.sha256 === "string" ? raw.sha256 : null,
    windowsVersionCode: typeof raw.windowsVersionCode === "number" ? raw.windowsVersionCode : null,
    windowsUrl: typeof raw.windowsUrl === "string" ? raw.windowsUrl : null,
    windowsSize: typeof raw.windowsSize === "number" ? raw.windowsSize : null,
    windowsSha256: typeof raw.windowsSha256 === "string" ? raw.windowsSha256 : null,
  };
}

export async function checkRenderAppVersion(baseUrl?: string): Promise<{
  server: ServerAppVersion | null;
  newer: boolean;
}> {
  // Không chỉ định base: chính api-2, lỗi thì thử api cũ đúng 1 lần.
  // Có chỉ định (test/clone): chỉ gọi đúng base đó như cũ.
  if (!baseUrl && !process.env.EXPO_PUBLIC_UPDATE_BASE_URL) {
    try {
      return await checkRenderAppVersionAt(UPDATE_API_BASE_URL);
    } catch {
      return checkRenderAppVersionAt(UPDATE_API_FALLBACK_URL);
    }
  }
  return checkRenderAppVersionAt(baseUrl || UPDATE_API_BASE_URL);
}

async function checkRenderAppVersionAt(baseUrl: string): Promise<{
  server: ServerAppVersion | null;
  newer: boolean;
}> {
  const root = normalizeRenderUrl(baseUrl);
  if (!root) throw new Error("Chưa cấu hình địa chỉ máy chủ cập nhật.");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CHECK_TIMEOUT_MS);
  try {
    const res = await fetch(`${root}/api/tiemmay/version`, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    const raw = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      // LỖI CŨ (07/12): HTTP lỗi bị nuốt thành newer:false -> báo sai "đang
      // dùng bản mới nhất" (bản sao live-check trả 503 khi thiếu mục
      // tiemmay). Từ nay mọi HTTP lỗi đều throw câu tiếng Việt.
      const msg = String(raw.message || raw.error || "");
      if (res.status === 503) {
        throw new Error(msg || "Máy chủ chưa có thông tin bản mới. Thử lại sau.");
      }
      throw new Error(msg || `Không kiểm tra được phiên bản (HTTP ${res.status}).`);
    }
    const version = String(raw.version || "").trim();
    if (!version) throw new Error("Máy chủ trả về bản cập nhật không có số phiên bản.");
    const server = normalizeServerVersion(raw);
    const installed = getInstalledVersionInfo();
    return {
      server,
      newer: isNewerServerVersion(server, {
        version: installed.codeVersion,
        versionCode: installed.versionCode,
      }),
    };
  } catch (error) {
    if (error instanceof Error && /Máy chủ|phiên bản|mạng|thời gian chờ/.test(error.message)) throw error;
    throw vietnameseFetchError(error);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Windows Web/PWA OTA (12/12 — anh chốt "Windows chạy app web từ server,
 * bấm Cập nhật thì tải bundle mới và reload", thay cho bộ cài NSIS).
 *
 * Luật: chỉ so STAMP JS (`server.jsVersion` với `APP_CODE_VERSION` đang
 * chạy). `version` trong manifest là version APK (đóng băng VC16 cho đợt
 * JS-only) nên KHÔNG dùng để so — so nó sẽ luôn ra "mới nhất" giả
 * (1346 < 1604). Máy chủ chưa có jsVersion thì THROW câu tiếng Việt,
 * không báo "mới nhất" giả (bài học 07/12: lỗi kiểm tra bị nuốt thành
 * newer:false).
 */
export function isNewerJsVersion(
  serverJsVersion: string | null | undefined,
  installedCodeVersion: string,
): boolean {
  const s = String(serverJsVersion || "").trim();
  if (!s) return false;
  return compareVersions(s, installedCodeVersion) > 0;
}

/**
 * Kiểm tra stamp JS mới cho bản web (Windows shell mới + web thường).
 * Trả {server, newer}. Thiếu jsVersion hoặc lỗi mạng/HTTP đều throw câu
 * tiếng Việt — người gọi hiện lỗi, KHÔNG báo "mới nhất" giả.
 */
export async function checkWebJsVersion(): Promise<{
  server: ServerAppVersion;
  newer: boolean;
}> {
  const checked = await checkRenderAppVersion();
  const server = checked.server;
  if (!server) throw new Error("Máy chủ chưa có thông tin bản mới. Thử lại sau.");
  const jsVersion = String(server.jsVersion || "").trim();
  if (!jsVersion) {
    throw new Error("Máy chủ chưa công bố phiên bản web mới. Thử lại sau khi có bản phát hành mới.");
  }
  const installed = getInstalledVersionInfo();
  return { server, newer: isNewerJsVersion(jsVersion, installed.codeVersion) };
}

/**
 * Vong 4 D4 — banner cap nhat Windows trong app (demo V45
 * .update-banner): kiem tra nen co ban moi chua ma KHONG tai/ap ngay
 * (vo hqApp checkUpdate tai+reload ngay, khong co che do chi-hoi).
 * So stamp JS manifest (jsVersion, dang cung dot Android+Windows OTA)
 * voi APP_CODE_VERSION dang chay — cung luat checkWebJsVersion.
 * Thieu jsVersion/loi mang: nem loi nhu checkWebJsVersion de banner
 * tu im lang giu ban cu (khong bao moi nhat gia, khong hien banner gia).
 * Bam "Khoi dong lai de cap nhat" moi goi performAutomaticUpdate()
 * (duong windows-ota that: cau hqApp cua vo, hoac web-update-available
 * -> applyWebOtaUpdate) — khong pha vo OTA, khong tu reload cat ngang.
 */
export async function checkWindowsUpdateAvailable(): Promise<{
  available: boolean;
  version: string | null;
  server: ServerAppVersion;
}> {
  const checked = await checkRenderAppVersion();
  const server = checked.server;
  if (!server) throw new Error("Máy chủ chưa có thông tin bản mới. Thử lại sau.");
  const jsVersion = String(server.jsVersion || "").trim();
  if (!jsVersion) {
    throw new Error("Máy chủ chưa công bố phiên bản web mới. Thử lại sau khi có bản phát hành mới.");
  }
  return {
    available: isNewerJsVersion(server.jsVersion, APP_CODE_VERSION),
    version: jsVersion,
    server,
  };
}

/** Khóa sessionStorage ghi trước khi reload để nhận bản mới (xem dưới). */
export const PENDING_WEB_UPDATE_KEY = "tiemmay.pendingWebUpdate";

/**
 * Áp bản web mới đã kiểm: tải trước bundle mới để XÁC NHẬN tải được rồi
 * mới reload — KHÔNG làm kiểu chỉ fetch('/api/state') + reload (chỉ tải
 * lại dữ liệu, không đảm bảo code mới). Tải lỗi thì throw câu tiếng Việt,
 * giữ nguyên bản đang chạy (không reload, không ghi cờ). KHÔNG xóa dữ
 * liệu khi cập nhật (phiên đăng nhập giữ nguyên — reload về màn PIN, xem
 * prepareForUpdateRestart).
 *
 * Cách tải trước: fetch index.html mới (`cache:"no-store"` để qua mặt
 * cache trình duyệt) → lấy các URL JS/CSS kèm hash trong đó → fetch từng
 * file (cache mặc định để trình duyệt giữ lại, reload dùng luôn). Tên file
 * kèm hash nên file mới là URL mới, không bao giờ bị trả lại bundle cũ do
 * cache (index.html cũng `max-age=0`). Sau reload, cờ chờ + stamp đang
 * chạy được kiểm lại ở checkPendingWebUpdate() — KHÔNG báo thành công
 * trước khi app khởi động lại bằng bundle mới.
 */
export async function applyWebOtaUpdate(
  server: ServerAppVersion,
  onPhase?: (phase: "checking" | "downloading") => void,
): Promise<"reloading"> {
  const target = String(server.jsVersion || "").trim();
  if (!target) throw new Error("Máy chủ trả về bản cập nhật không có số phiên bản web.");
  if (typeof window === "undefined" || typeof window.location === "undefined") {
    throw new Error("Không tải lại được trang web để nhận bản mới.");
  }
  onPhase?.("downloading");
  // 1. Index mới (không cache) — nếu CDN còn giữ index cũ ≤5 phút thì
  // index này vẫn trỏ bundle cũ; khi đó bước 3 không tải được bundle mới
  // và bước kiểm sau reload sẽ báo "chưa nhận được bản mới" (trung thực).
  let indexHtml: string;
  try {
    const res = await fetch(new URL("/", window.location.href).toString(), {
      method: "GET",
      headers: { Accept: "text/html" },
      cache: "no-store",
      signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    indexHtml = await res.text();
  } catch (error) {
    if (error instanceof Error && /Máy chủ|phiên bản|mạng|thời gian chờ|HTTP/.test(error.message)) throw error;
    throw vietnameseFetchError(error);
  }
  // 2. Tải trước mọi asset JS/CSS kèm hash trong index mới. Lỗi 1 file
  // là dừng, giữ nguyên bản đang chạy.
  const assetUrls = Array.from(
    new Set(
      Array.from(indexHtml.matchAll(/\/_expo\/static\/[^\s"'<>]+\.(?:js|css)/g)).map((m) => m[0]),
    ),
  );
  if (assetUrls.length === 0) {
    throw new Error("Không đọc được danh sách file bản mới từ máy chủ. Kiểm tra lại mạng rồi bấm Cập nhật lại.");
  }
  try {
    for (const rel of assetUrls) {
      const res = await fetch(new URL(rel, window.location.href).toString(), {
        method: "GET",
        signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await res.arrayBuffer();
    }
  } catch (error) {
    if (error instanceof Error && /Máy chủ|phiên bản|mạng|thời gian chờ|HTTP/.test(error.message)) throw error;
    throw vietnameseFetchError(error);
  }
  // 3. Ghi cờ chờ rồi reload. Chỉ tới được đây khi bundle mới tải được.
  try {
    window.sessionStorage?.setItem(PENDING_WEB_UPDATE_KEY, JSON.stringify({ target, at: Date.now() }));
  } catch {
    // sessionStorage không ghi được (chế độ ẩn danh chặt...) — vẫn reload,
    // chỉ mất thông báo "đã cập nhật thành công" sau đó, không mất bản mới.
  }
  window.location.reload();
  return "reloading";
}

/**
 * Kiểm lại sau reload (gọi 1 lần lúc mount nút Cập nhật): cờ chờ còn thì
 * so stamp đang chạy với stamp đích — khớp thì bản mới đã nhận ("updated"),
 * chưa khớp thì bundle mới chưa về ("not-applied", VD CDN còn giữ index
 * cũ). Cờ đọc xong là xóa (chỉ báo 1 lần). Không có cờ → "none".
 */
export function checkPendingWebUpdate(): (
  | { status: "updated"; version: string }
  | { status: "not-applied"; version: string }
  | { status: "none" }
) {
  try {
    if (typeof window === "undefined" || !window.sessionStorage) return { status: "none" };
    const raw = window.sessionStorage.getItem(PENDING_WEB_UPDATE_KEY);
    if (!raw) return { status: "none" };
    window.sessionStorage.removeItem(PENDING_WEB_UPDATE_KEY);
    const parsed = JSON.parse(raw) as { target?: unknown };
    const target = typeof parsed.target === "string" ? parsed.target : "";
    if (!target) return { status: "none" };
    return compareVersions(APP_CODE_VERSION, target) >= 0
      ? { status: "updated", version: target }
      : { status: "not-applied", version: target };
  } catch {
    return { status: "none" };
  }
}

/**
 * Chuẩn bị cho app khởi động lại / áp bản mới theo đúng luồng app cũ:
 * bấm Cập nhật -> (tải + áp bản mới) -> app ra MÀN HÌNH MÃ PIN -> nhập PIN
 * -> thấy phiên bản mới.
 *
 * GIỮ PHIÊN (sửa 08/12, đợt VC17 — cùng đợt khóa PIN): KHÔNG xóa token /
 * user info nữa. InternalAuthGate mặc định khóa (locked=true) mỗi lần
 * mount có phiên hợp lệ nên reload xong app tự về màn PIN chỉ-nhập-PIN,
 * token vẫn còn nên mở khóa xong không cần nhập lại username/mật khẩu.
 * Bản cũ xóa sạch 4 khóa phiên nên reload xong phải đăng nhập lại đầy đủ
 * (username + mật khẩu + PIN) — trái lời hứa "về màn PIN → thấy bản mới"
 * và là 1 trong 2 nguyên nhân anh nói "nói 1 đường làm 1 đường khác".
 * Hàm giữ lại để applyAvailableExpoUpdate không đổi chữ ký.
 */
export async function prepareForUpdateRestart(): Promise<void> {
  return Promise.resolve();
}

/**
 * expo-updates có dùng được không (18/12, Android tự OTA): web/dev/
 * APK thiếu runtime thì Updates.isEnabled=false hoặc method không có,
 * truy cập còn có thể throw trên Hermes — mọi trường hợp đều coi là
 * "disabled" để auto-check im lặng, không crash. Method cầu native
 * LUÔN gọi trên chính object Updates (không destructure/tách hàm —
 * luật bridge 02/12).
 */
function expoUpdatesUsable(): boolean {
  try {
    return (
      Platform.OS !== "web" &&
      Updates.isEnabled === true &&
      typeof Updates.checkForUpdateAsync === "function" &&
      typeof Updates.fetchUpdateAsync === "function"
    );
  } catch {
    return false;
  }
}

/** Bản mới đã tải nền xong, đang chờ anh bấm Khởi động lại (18/12). */
let pendingDownloadedUpdate = false;

export function hasPendingDownloadedUpdate(): boolean {
  return pendingDownloadedUpdate;
}

/**
 * Helper CHUNG duy nhất check + tải OTA (auto nền lẫn nút thủ công
 * Hệ thống→Cập nhật đều qua đây — một implementation, 18/12). Chỉ
 * check + tải, KHÔNG reload: reload là quyết định riêng của anh
 * (nút Khởi động lại trên banner, hoặc bấm Cập nhật thủ công).
 * - "downloaded": đã tải xong, chờ khởi động lại.
 * - "none": không có bản mới.
 * - "disabled": web/dev/Updates không khả dụng.
 * Lỗi mạng/server thì throw (auto-check nuốt thành im lặng, nút thủ
 * công hiện câu tiếng Việt). Kết quả check lạ (không có isAvailable
 * mà cũng không throw — lỗ hổng đã biết) cũng throw, không bao giờ
 * bị hiểu thành "đang dùng bản mới nhất".
 */
let downloadInFlight: Promise<"downloaded" | "none" | "disabled"> | null = null;

export function downloadAvailableExpoUpdate(
  onPhase?: (phase: "checking" | "downloading") => void,
): Promise<"downloaded" | "none" | "disabled"> {
  // In-flight guard ở helper chung: auto-check nền và nút Cập nhật
  // thủ công bấm chồng nhau chỉ check/tải 1 lần, cùng kết quả.
  if (downloadInFlight) return downloadInFlight;
  const promise = (async (): Promise<"downloaded" | "none" | "disabled"> => {
    if (!expoUpdatesUsable()) return "disabled";
    const result = await Updates.checkForUpdateAsync();
    if (!result || typeof result.isAvailable !== "boolean") {
      throw new Error("Máy chủ cập nhật (OTA) trả về kết quả không đọc được.");
    }
    if (!result.isAvailable) return "none";
    onPhase?.("downloading");
    await Updates.fetchUpdateAsync();
    pendingDownloadedUpdate = true;
    return "downloaded";
  })();
  downloadInFlight = promise;
  // Xóa cờ sau khi gán xong mới đăng ký: nhánh "disabled" hoàn thành
  // đồng bộ, finally trong thân async sẽ chạy TRƯỚC phép gán và cờ
  // kẹt vĩnh viễn ở promise đã resolved (bắt được bằng test cũ).
  const clear = () => {
    if (downloadInFlight === promise) downloadInFlight = null;
  };
  promise.then(clear, clear);
  return promise;
}

/**
 * Khởi động lại để áp bản đã tải — CHỈ gọi khi anh bấm nút (banner
 * "Khởi động lại" hoặc Cập nhật thủ công). Reload xong về màn PIN
 * như luồng cũ (prepareForUpdateRestart giữ phiên).
 */
export async function reloadDownloadedExpoUpdate(): Promise<void> {
  if (!expoUpdatesUsable() || typeof Updates.reloadAsync !== "function") {
    throw new Error("Không khởi động lại được để áp bản mới. Bấm Hệ thống → Cập nhật để thử lại.");
  }
  await prepareForUpdateRestart();
  await Updates.reloadAsync();
  // Trên máy thật reload không trả về (app khởi động lại bản mới);
  // dòng này chỉ chạy khi reload bị mock/trả về — xóa cờ chờ để
  // không kẹt trạng thái "đã tải" sang lần check sau.
  pendingDownloadedUpdate = false;
}

export async function applyAvailableExpoUpdate(
  onPhase?: (phase: "checking" | "downloading") => void,
): Promise<"updated" | "none" | "disabled"> {
  const downloaded = await downloadAvailableExpoUpdate(onPhase);
  if (downloaded !== "downloaded") return downloaded;
  await reloadDownloadedExpoUpdate();
  return "updated";
}

/**
 * Android TỰ kiểm tra OTA nền như Windows (18/12 — anh chốt "Android
 * tự kiểm tra và nhận update như Windows"): mở app sau PIN + quay lại
 * foreground thì check nền qua EAS Updates (channel production-moi,
 * runtime 1.0.0 như APK VC19 đã cấu hình sẵn; checkAutomatically giữ
 * NEVER để native không tự áp bản mới lén trước PIN — JS kiểm soát
 * toàn bộ: tải nền xong chỉ hiện banner, anh bấm mới reload).
 * - Throttle: tối thiểu 3 phút/lần (lần đầu sau mở app luôn check).
 * - In-flight guard: đang check dở thì gọi chồng trả cùng promise.
 * - Đã tải xong: trả "downloaded" ngay, không check/tải lại.
 * - Lỗi mạng/server/kết quả lạ: "error" IM LẶNG, giữ bản cũ chạy
 *   bình thường, không toast lỗi, không crash (R5).
 * - Web/Windows/dev: "disabled" no-op (Windows tự OTA qua vỏ riêng).
 */
export const AUTO_UPDATE_MIN_INTERVAL_MS = 3 * 60_000;

export type AutoUpdateCheckResult = {
  status: "downloaded" | "none" | "disabled" | "error" | "throttled";
};

let autoUpdateInFlight: Promise<AutoUpdateCheckResult> | null = null;
let autoUpdateLastCheckAt: number | null = null;

/** Chỉ cho test: xóa trạng thái throttle/in-flight/đã-tải giữa các ca. */
export function resetAutoUpdateStateForTests(): void {
  autoUpdateInFlight = null;
  autoUpdateLastCheckAt = null;
  downloadInFlight = null;
  pendingDownloadedUpdate = false;
}

export function runAutoUpdateCheck(options?: {
  now?: number;
  force?: boolean;
}): Promise<AutoUpdateCheckResult> {
  if (pendingDownloadedUpdate) return Promise.resolve({ status: "downloaded" });
  if (autoUpdateInFlight) return autoUpdateInFlight;
  if (!expoUpdatesUsable()) return Promise.resolve({ status: "disabled" });
  const now = options?.now ?? Date.now();
  if (
    !options?.force &&
    autoUpdateLastCheckAt !== null &&
    now - autoUpdateLastCheckAt < AUTO_UPDATE_MIN_INTERVAL_MS
  ) {
    return Promise.resolve({ status: "throttled" });
  }
  autoUpdateLastCheckAt = now;
  autoUpdateInFlight = (async (): Promise<AutoUpdateCheckResult> => {
    try {
      const result = await downloadAvailableExpoUpdate();
      return { status: result };
    } catch {
      // Im lặng giữ bản cũ (R5): không toast, không crash. Throttle
      // vẫn tính từ lần này nên mạng chập chờn không spam check.
      return { status: "error" };
    } finally {
      autoUpdateInFlight = null;
    }
  })();
  return autoUpdateInFlight;
}

/** 1 luật duy nhất chọn đường cập nhật Windows (09/12, Windows tự cập nhật). */
export type WindowsUpdatePath = "windows-update" | "up-to-date" | "unavailable";

/**
 * Windows so bằng windowsVersionCode RIÊNG (dãy VC Windows), không dùng
 * versionCode Android trong cùng manifest (VC16 Android vs VC23 Windows
 * là 2 dãy số khác nhau — so chéo sẽ báo sai).
 */
export function decideWindowsUpdatePath(input: {
  server: ServerAppVersion | null;
  installedVersionCode: number | null;
}): WindowsUpdatePath {
  const w = input.server?.windowsVersionCode;
  if (typeof w !== "number" || input.installedVersionCode === null) return "unavailable";
  return w > input.installedVersionCode ? "windows-update" : "up-to-date";
}

/**
 * Lý do lỗi từ vỏ Windows -> câu tiếng Việt hiện Alert (11/12, sửa lỗi
 * nút Cập nhật Windows: không hiện mã thô như "timeout"/"sha256").
 * "cancelled" KHÔNG có ở đây — hủy là hành động của user, không phải lỗi
 * (performWindowsUpdate trả status "windows-cancelled", không throw).
 */
export function windowsUpdateErrorMessage(reason?: string): string {
  switch (reason) {
    case "timeout":
      return "Mạng chậm hoặc bị ngắt khi tải bản mới. Kiểm tra lại mạng rồi bấm Cập nhật lại.";
    case "size":
      return "File tải về không đúng dung lượng. Kiểm tra lại mạng rồi bấm Cập nhật lại.";
    case "sha256":
      return "File tải về bị lỗi (không khớp mã kiểm tra). Kiểm tra lại mạng rồi bấm Cập nhật lại.";
    case "launch":
      return "Không chạy được bộ cài đặt Windows. Bấm Cập nhật lại để tải lại bản mới.";
    default:
      return "Không tải được bản cập nhật Windows. Kiểm tra lại mạng rồi bấm Cập nhật lại.";
  }
}

/**
 * Luồng cập nhật Windows TỰ ĐỘNG trong app (09/12 — anh chốt "update 2 bản"):
 *  bấm Cập nhật -> cầu Electron kiểm tra manifest (cùng nguồn với OTA
 *  Android) -> có bản Windows mới thì TỰ tải Setup.exe -> vỏ cài lặng lẽ
 *  (/S, không bấm Next) -> tự mở lại app bản mới. Không mở link, không
 *  tải tay, không cài tay.
 *
 *  GIỚI HẠN (báo rõ, không giấu): bản Windows ĐANG CÀI trên máy anh
 *  (VC23 trở xuống) KHÔNG gọi cầu này nên KHÔNG tự lên được — anh phải
 *  cài tay 1 lần bản VC24 này; từ đó về sau bấm Cập nhật là tự động.
 */
export async function performWindowsUpdate(
  onPhase?: (phase: "checking" | "downloading") => void,
  onProgress?: (p: WindowsUpdateProgress) => void,
): Promise<AutomaticUpdateResult> {
  const bridge = getWindowsUpdateBridge();
  if (!bridge) {
    const checked = await checkRenderAppVersion();
    return { status: "web", newer: checked.newer, server: checked.server };
  }
  onPhase?.("checking");
  const checked = await bridge.check();
  if (!checked.ok || !checked.manifest) {
    if (checked.reason === "timeout") {
      throw new Error("Hết thời gian chờ máy chủ khi kiểm tra bản cập nhật Windows. Kiểm tra lại mạng rồi bấm Cập nhật lại.");
    }
    throw new Error("Không kiểm tra được bản cập nhật Windows. Kiểm tra lại mạng rồi bấm Cập nhật lại.");
  }
  const server = normalizeServerVersion(checked.manifest);
  if (!server.version) {
    throw new Error("Máy chủ trả về bản cập nhật không có số phiên bản.");
  }
  const installed = await bridge.getVersionCode().catch(() => ({ ok: false as const }));
  const installedCode =
    installed.ok && typeof installed.versionCode === "number" ? installed.versionCode : null;
  const path = decideWindowsUpdatePath({ server, installedVersionCode: installedCode });
  if (path === "up-to-date") {
    return { status: "up-to-date", installed: getInstalledVersionInfo() };
  }
  if (path === "unavailable" || !server.windowsUrl) {
    // Manifest chưa có thông tin bản Windows (hoặc vỏ cũ không báo được
    // VC đã cài): không tự đoán — rơi về đường web cũ (tải lại trang).
    const webChecked = await checkRenderAppVersion();
    return { status: "web", newer: webChecked.newer, server: webChecked.server };
  }
  onPhase?.("downloading");
  // Hiện %/MB lúc tải (11/12): main đã gửi tiến độ mỗi ≥ 200 ms từ trước
  // nhưng performWindowsUpdate chưa bao giờ đăng ký nhận. Gỡ listener sau
  // khi xong (vỏ cũ không có offProgress thì bỏ qua, không crash).
  const progressCb = (p: WindowsUpdateProgress) => {
    if (!p.cancelled && !p.error) onProgress?.(p);
  };
  if (onProgress) bridge.onProgress(progressCb);
  try {
    const res = await bridge.install(server.windowsUrl, server.windowsSize ?? null, server.windowsSha256 ?? null);
    if (!res.ok) {
      // Hủy là hành động của user, KHÔNG phải lỗi: trả status riêng để nút
      // chỉ về "Cập nhật", không hiện Alert lỗi.
      if (res.reason === "cancelled") return { status: "windows-cancelled" };
      throw new Error(windowsUpdateErrorMessage(res.reason));
    }
  } finally {
    if (onProgress) bridge.offProgress?.(progressCb);
  }
  // Vỏ đã chạy bộ cài lặng lẽ + sẽ tự tắt app; dòng này chỉ tới được
  // trong test khi app.quit bị mock.
  return { status: "windows-updating", server };
}

export type AutomaticUpdateResult =
  | { status: "updated" }
  | { status: "up-to-date"; installed: InstalledVersionInfo }
  | { status: "native-required"; server: ServerAppVersion }
  | { status: "windows-updating"; server: ServerAppVersion }
  | { status: "windows-cancelled" }
  | { status: "web"; newer: boolean; server: ServerAppVersion | null }
  /** Web-OTA (12/12): có stamp JS mới, UI hỏi rồi gọi applyWebOtaUpdate. */
  | { status: "web-update-available"; server: ServerAppVersion }
  /** Vỏ Windows cũ còn cầu hqUpdate: cần cài tay 1 lần bản migration. */
  | { status: "windows-migration-required" }
  /** Vỏ Windows mới (hqApp): đã tải + nạp bản mới, app đang reload. */
  | { status: "windows-ota-applied"; remoteVersion?: string }
  /** Vỏ Windows mới đang kiểm/tải dở (bấm chồng) — không phải lỗi. */
  | { status: "windows-ota-busy" };

/** 1 luật duy nhất chọn đường cập nhật (08/12, đợt VC17). */
export type UpdatePath = "ota" | "native-required" | "up-to-date";

/**
 * Chọn đường cập nhật — OTA được kiểm tra TRƯỚC và ưu tiên; link tải APK
 * chỉ hiện khi có thay đổi NATIVE thật (versionCode mới) VÀ không có OTA
 * nào chở được:
 * - OTA có -> đi OTA, không nhìn manifest nữa.
 * - Không OTA + versionCode manifest mới hơn versionCode đã cài -> link tải.
 * - Không OTA + cùng versionCode (kể cả chuỗi version/stamp khác — tức
 *   thay đổi chỉ-JS đang chờ OTA) -> báo đã mới nhất, KHÔNG hiện link.
 * Đây là chỗ chặn lỗi các đợt vừa rồi: bump versionCode manifest cho thay
 * đổi chỉ-JS biến mọi bản JS mới thành "bản native mới" rồi đẩy user ra
 * link tải, trong khi OTA chưa được publish bản đó.
 */
export function decideUpdatePath(input: {
  otaAvailable: boolean;
  server: ServerAppVersion | null;
  installed: { version: string; versionCode?: number | null };
}): UpdatePath {
  if (input.otaAvailable) return "ota";
  if (!input.server) return "up-to-date";
  return isNewerServerVersion(input.server, input.installed) ? "native-required" : "up-to-date";
}

/**
 * Luồng cập nhật TỰ ĐỘNG (như app cũ — bấm nút làm mới là tự update):
 *  bấm Cập nhật -> kiểm tra OTA (EAS Updates) -> có bản mới thì TỰ tải JS
 *  bundle mới -> xóa phiên cục bộ -> reload -> app ra MÀN HÌNH MÃ PIN
 *  (đăng nhập + PIN 4 số, màn InternalAuthGate đã có sẵn) -> nhập PIN ->
 *  thấy version mới. KHÔNG tải APK, KHÔNG mở trình cài đặt Android, KHÔNG
 *  bắt người dùng bấm "Cài đặt".
 *
 *  OTA chỉ đổi được code JS. Khi manifest báo versionCode native mới hơn
 *  (đổi code native / SDK — hiếm, chỉ khi build APK mới), kết quả là
 *  "native-required": lúc đó mới cần 1 lần cài gói APK mới, và app chỉ hiện
 *  link tải chứ không tự tải/cài trong app nữa. Trên web thì tải lại trang
 *  là có bản mới (kết quả "web"). Trên Windows (vỏ Electron, 09/12):
 *  kết quả "windows-updating" — vỏ tự tải Setup.exe + cài lặng lẽ + tự
 *  mở lại app bản mới, không mở link, không cài tay.
 *
 *  LƯU Ý (07/12): OTA chỉ chạy khi APK đã cài có chứa expo-updates runtime.
 *  VC13 đã có sẵn (plugin expo-updates trong app.config.ts từ bản gốc,
 *  channel production-moi (tách khỏi channel production của cây legacy từ
 *  VC15), runtimeVersion 1.0.0) nên KHÔNG cần cài lại APK để
 *  nhận bản OTA này — bấm Cập nhật trên VC13 trở lên là tự update. Từ bản OTA này
 *  trở đi, mọi cập nhật JS sau đều tự động theo cùng đường này.
 */
export async function performAutomaticUpdate(
  onPhase?: (phase: "checking" | "downloading") => void,
  onProgress?: (p: WindowsUpdateProgress) => void,
): Promise<AutomaticUpdateResult> {
  if (Platform.OS === "web") {
    // Vỏ Windows mới (16/12): cầu hqApp.checkUpdate ép vỏ kiểm manifest
    // GitHub + tải + nạp bản mới ngay. Ưu tiên trước mọi đường web cũ;
    // vỏ tự reload khi có bản mới nên "downloaded" chỉ tới được trong
    // test. Lỗi vỏ trả rõ stage → câu tiếng Việt, không báo mới nhất giả.
    const hqApp = getHqAppBridge();
    if (hqApp) {
      onPhase?.("checking");
      let res: Awaited<ReturnType<HqAppBridge["checkUpdate"]>>;
      try {
        res = await hqApp.checkUpdate();
      } catch {
        throw new Error(hqAppUpdateErrorMessage("manifest"));
      }
      if (res.status === "busy") return { status: "windows-ota-busy" };
      if (!res.ok || res.status === "error") {
        throw new Error(hqAppUpdateErrorMessage(res.stage));
      }
      if (res.status === "downloaded" || res.status === "already-downloaded") {
        onPhase?.("downloading");
        return { status: "windows-ota-applied", remoteVersion: res.remoteVersion };
      }
      // up-to-date: vỏ xác nhận manifest GitHub không có bản mới hơn
      // bản đang chạy — mới nhất thật, không cần hỏi Render nữa.
      return { status: "up-to-date", installed: getInstalledVersionInfo() };
    }
    // Web-OTA (12/12 — anh chốt Windows chạy app web từ server): vỏ
    // Electron mới + web thường đều kiểm stamp JS rồi tải bundle mới +
    // reload — KHÔNG còn đường bộ cài NSIS.
    // Vỏ cũ còn cầu hqUpdate thì KHÔNG chạy installer cũ nữa (bẫy cài
    // lại VC42, shell vẫn cũ) — báo cần cài tay 1 lần bản migration.
    if (getWindowsUpdateBridge()) return { status: "windows-migration-required" };
    const checked = await checkWebJsVersion();
    if (!checked.newer) return { status: "up-to-date", installed: getInstalledVersionInfo() };
    return { status: "web-update-available", server: checked.server };
  }
  onPhase?.("checking");
  // Đã tải nền xong từ auto-check và anh bấm "Để sau" (18/12): bấm
  // Cập nhật thủ công là khởi động lại áp luôn bản đã tải, không
  // check/tải lại (check lại lúc này có thể trả isAvailable=false vì
  // bản mới đã nằm sẵn trên máy).
  if (pendingDownloadedUpdate) {
    onPhase?.("downloading");
    await reloadDownloadedExpoUpdate();
    return { status: "updated" };
  }
  // OTA lỗi (VD mất mạng, server OTA không tới được) thì GHI NHẬN lỗi
  // thay vì nuốt lặng (sửa 09/12 — lỗi OTA 2228): trước đây catch nuốt
  // thành ota="none" rồi manifest VC16 so với VC đã cài (16/17) ra
  // "up-to-date" nên app báo sai "bạn đang dùng bản mới nhất" trong khi
  // OTA mới vẫn nằm đó chưa áp — đúng triệu chứng anh báo. Từ nay OTA
  // lỗi + manifest báo up-to-date thì THROW câu tiếng Việt (xem dưới),
  // không báo "mới nhất" giả.
  let ota: "updated" | "none" | "disabled" = "none";
  let otaError: Error | null = null;
  try {
    ota = await applyAvailableExpoUpdate(onPhase);
  } catch (error) {
    ota = "none";
    otaError = error instanceof Error ? error : new Error(String(error));
  }
  // Có OTA thì applyAvailableExpoUpdate đã reload app (reloadAsync không
  // trả về trên máy thật) nên dòng này chỉ tới được khi KHÔNG có OTA, OTA
  // tắt, hoặc OTA lỗi — hoặc trong test khi reload bị mock.
  if (ota === "updated") return { status: "updated" };
  const checked = await checkRenderAppVersion();
  const installed = getInstalledVersionInfo();
  const path = decideUpdatePath({
    otaAvailable: false,
    server: checked.server,
    installed: { version: installed.codeVersion, versionCode: installed.versionCode },
  });
  if (path === "native-required" && checked.server) {
    return { status: "native-required", server: checked.server };
  }
  // Lỗ hổng đã biết (sửa 18/12): Updates không khả dụng mà không
  // throw (isEnabled=false/method thiếu -> ota="disabled") trước đây
  // rơi xuống "up-to-date" giả y như OTA lỗi. Chưa kiểm được OTA thì
  // không được kết luận mới nhất — throw câu tiếng Việt như otaError.
  // Manifest báo native-required ở trên vẫn ưu tiên hiện link tải.
  if (path === "up-to-date" && (otaError || ota === "disabled")) {
    throw new Error("Không kiểm tra được bản cập nhật mới từ máy chủ cập nhật (OTA). Kiểm tra lại mạng rồi bấm Cập nhật lại.");
  }
  return { status: "up-to-date", installed };
}
