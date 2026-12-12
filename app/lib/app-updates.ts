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
export const APP_CODE_VERSION = "2026.12.12.1604";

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

const CHECK_TIMEOUT_MS = 30_000;

export interface ServerAppVersion {
  version: string;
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

export async function applyAvailableExpoUpdate(
  onPhase?: (phase: "checking" | "downloading") => void,
): Promise<"updated" | "none" | "disabled"> {
  if (Platform.OS === "web" || !Updates.isEnabled) return "disabled";
  const result = await Updates.checkForUpdateAsync();
  if (!result.isAvailable) return "none";
  onPhase?.("downloading");
  await Updates.fetchUpdateAsync();
  // OTA xong cũng phải qua màn PIN như luồng cũ (xem prepareForUpdateRestart).
  await prepareForUpdateRestart();
  await Updates.reloadAsync();
  return "updated";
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
  | { status: "web"; newer: boolean; server: ServerAppVersion | null };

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
    // Windows (vỏ Electron): tự tải + cài lặng lẽ qua cầu hqUpdate.
    // Web thường: không có cầu, tải lại trang là có bản mới.
    if (getWindowsUpdateBridge()) return performWindowsUpdate(onPhase, onProgress);
    const checked = await checkRenderAppVersion();
    return { status: "web", newer: checked.newer, server: checked.server };
  }
  onPhase?.("checking");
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
  if (path === "up-to-date" && otaError) {
    throw new Error("Không kiểm tra được bản cập nhật mới từ máy chủ cập nhật (OTA). Kiểm tra lại mạng rồi bấm Cập nhật lại.");
  }
  return { status: "up-to-date", installed };
}
