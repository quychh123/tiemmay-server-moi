import { Platform } from "react-native";
import * as Application from "expo-application";
import * as FileSystem from "expo-file-system/legacy";
import * as IntentLauncher from "expo-intent-launcher";
import * as Updates from "expo-updates";
import * as Auth from "@/lib/_core/auth";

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
// Bản đang cài (VC13, EAS 07/12) = 2026.12.07.2059.
export const APP_CODE_VERSION = "2026.12.07.2157";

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
  process.env.EXPO_PUBLIC_UPDATE_BASE_URL || "https://tiemmay-api.onrender.com";

const APK_MIME_TYPE = "application/vnd.android.package-archive";
// FLAG_GRANT_READ_URI_PERMISSION: cho trình cài đặt đọc file APK qua content:// URI.
const FLAG_GRANT_READ_URI_PERMISSION = 1;
const UPDATE_APK_FILENAME = "TiemMay-cap-nhat.apk";
const CHECK_TIMEOUT_MS = 30_000;

export interface ServerAppVersion {
  version: string;
  display?: string;
  notes?: string;
  url?: string | null;
  versionCode?: number | null;
  size?: number | null;
  sha256?: string | null;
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
    display:
      versionCode !== null
        ? `1.0.0 (VC${versionCode})`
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

export async function checkRenderAppVersion(baseUrl?: string): Promise<{
  server: ServerAppVersion | null;
  newer: boolean;
}> {
  const root = normalizeRenderUrl(baseUrl || UPDATE_API_BASE_URL);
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
    const server: ServerAppVersion = {
      version,
      display: typeof raw.display === "string" ? raw.display : version,
      notes: typeof raw.notes === "string" ? raw.notes : "",
      url: typeof raw.url === "string" ? raw.url : null,
      versionCode: typeof raw.versionCode === "number" ? raw.versionCode : null,
      size: typeof raw.size === "number" ? raw.size : null,
      sha256: typeof raw.sha256 === "string" ? raw.sha256 : null,
    };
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
 * Chuẩn bị cho app khởi động lại / cài đè bản mới theo đúng luồng app cũ:
 * bấm Cập nhật -> (tải + áp bản mới) -> app ra MÀN HÌNH MÃ PIN -> nhập PIN
 * -> thấy phiên bản mới. Màn PIN là InternalAuthGate đã có sẵn (đăng nhập
 * tài khoản + PIN 4 số) — KHÔNG viết màn PIN mới. Xóa phiên cục bộ TRƯỚC
 * khi cài/reload để lần mở sau app bắt buộc hiện màn đó.
 *
 * Đánh đổi (ghi rõ cho checker/user): sau cập nhật phải nhập LẠI cả tên
 * đăng nhập + mật khẩu + PIN (không chỉ PIN như app cũ, vì app mới không
 * có màn mở khóa chỉ-PIN). Dữ liệu không mất — dữ liệu nằm trên máy chủ,
 * đăng nhập lại là thấy đủ. Nếu hủy cài đặt giữa chừng thì cũng phải đăng
 * nhập lại.
 */
export async function prepareForUpdateRestart(): Promise<void> {
  await Auth.removeLocalSessionToken();
  await Auth.clearLocalUserInfo();
  await Auth.removeSessionToken();
  await Auth.clearUserInfo();
}

export async function applyAvailableExpoUpdate(): Promise<"updated" | "none" | "disabled"> {
  if (Platform.OS === "web" || !Updates.isEnabled) return "disabled";
  const result = await Updates.checkForUpdateAsync();
  if (!result.isAvailable) return "none";
  await Updates.fetchUpdateAsync();
  // OTA xong cũng phải qua màn PIN như luồng APK (xem prepareForUpdateRestart).
  await prepareForUpdateRestart();
  await Updates.reloadAsync();
  return "updated";
}

/**
 * Tải APK bản mới về cache rồi mở trình cài đặt Android (ACTION_VIEW +
 * content:// URI qua FileProvider của expo-file-system + FLAG_GRANT_READ_URI_
 * PERMISSION) — đúng cách Trung tâm cập nhật cũ tải qua DownloadManager rồi
 * cài qua trình cài đặt Android, chỉ khác là tải trong app thay vì qua app
 * Trung tâm riêng. Cần quyền REQUEST_INSTALL_PACKAGES (app.config.ts);
 * Android vẫn hỏi người dùng cho phép "Cài đặt từ nguồn không xác định"
 * cho app này ở lần đầu.
 */
export async function downloadAndInstallApk(
  server: ServerAppVersion,
  onProgress?: (fraction: number) => void,
): Promise<"installer-opened"> {
  if (Platform.OS !== "android") {
    throw new Error("Chỉ cài đặt APK trên Android. Trên web, dùng nút Tải APK để tải file về.");
  }
  const url = typeof server.url === "string" ? server.url.trim() : "";
  // Chỉ tải qua https — ngoại lệ duy nhất là loopback (127.0.0.1/localhost)
  // để probe/test local chạy được; bản release luôn dùng link https.
  const isLoopback = /^http:\/\/(127\.0\.0\.1|localhost)([:/]|$)/i.test(url);
  if (!/^https:\/\//i.test(url) && !isLoopback) {
    throw new Error("Máy chủ chưa cung cấp link tải APK bản mới.");
  }
  const cacheDir = FileSystem.cacheDirectory;
  if (!cacheDir) throw new Error("Không truy cập được bộ nhớ tạm để tải bản cập nhật.");
  const fileUri = `${cacheDir}${UPDATE_APK_FILENAME}`;
  let downloaded;
  try {
    const task = FileSystem.createDownloadResumable(url, fileUri, undefined, (progress) => {
      if (typeof progress.totalBytesExpectedToWrite === "number" && progress.totalBytesExpectedToWrite > 0) {
        onProgress?.(progress.totalBytesWritten / progress.totalBytesExpectedToWrite);
      }
    });
    downloaded = await task.downloadAsync();
  } catch {
    throw new Error("Không tải được file cập nhật. Kiểm tra lại mạng rồi bấm Cập nhật lại.");
  }
  if (!downloaded) {
    throw new Error("Tải file cập nhật bị hủy giữa chừng. Bấm Cập nhật lại để tải lại file.");
  }
  if (downloaded.status !== 200) {
    throw new Error(`Không tải được file cập nhật (máy chủ trả HTTP ${downloaded.status}). Thử lại sau.`);
  }
  // FileSystemDownloadResult không có số byte — kiểm size bằng getInfoAsync
  // (FileInfo.size) rồi mới so với manifest.size.
  if (typeof server.size === "number" && server.size > 0) {
    let info: { exists: boolean; size?: number };
    try {
      info = await FileSystem.getInfoAsync(fileUri);
    } catch {
      throw new Error("Không kiểm tra được file cập nhật vừa tải. Bấm Cập nhật lại để tải lại file.");
    }
    if (!info.exists || info.size !== server.size) {
      throw new Error("File tải về không đủ dung lượng (lệch với máy chủ). Xóa file lỗi rồi bấm Cập nhật lại.");
    }
  }
  // File đã đủ: xóa phiên cục bộ NGAY TRƯỚC khi mở trình cài đặt (xem
  // prepareForUpdateRestart). BẮT BUỘC đặt trước startActivityAsync: sau
  // khi cài, hệ thống kill process cũ — code đặt sau intent sẽ không bao
  // giờ chạy, app mở lại sẽ vào thẳng Dashboard mà không qua màn PIN.
  await prepareForUpdateRestart();
  let contentUri: string;
  try {
    contentUri = await FileSystem.getContentUriAsync(fileUri);
  } catch {
    throw new Error("Không mở được file cập nhật vừa tải. Bấm Cập nhật lại để tải lại file.");
  }
  try {
    await IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
      data: contentUri,
      type: APK_MIME_TYPE,
      flags: FLAG_GRANT_READ_URI_PERMISSION,
    });
  } catch {
    throw new Error("Không mở được trình cài đặt Android. Kiểm tra quyền cài đặt rồi bấm Cập nhật lại.");
  }
  return "installer-opened";
}
