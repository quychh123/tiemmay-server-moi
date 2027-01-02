// Chọn file dùng chung (01/01/2027, sửa lỗi "Chọn file Excel không
// chọn" trên Android sau BẢN 1834): APK VC19 không có
// expo-document-picker và KHÔNG thêm native module mới qua OTA (luật
// crash ExpoClipboard) — nhưng expo-file-system ~58.0.16 ĐÃ có trong
// APK (sao lưu/tải mẫu đang dùng) và bản legacy có
// StorageAccessFramework (SAF): mở bộ chọn THƯ MỤC hệ thống, liệt kê
// file trong thư mục, đọc file anh bấm. Một cơ chế cho 3 đường:
// Robot Excel, ảnh sản phẩm, khôi phục .hqbak/.json. Web/Windows giữ
// input file trình duyệt (gắn DOM + reset value + bắt cancel).
// Dynamic import trong try/catch: module/API thiếu thì trả null để
// caller báo tiếng Việt + giữ fallback cũ, không crash lúc nạp.

export interface PickedFileEntry {
  uri: string;
  name: string;
  /** Đuôi file chữ thường, không dấu chấm (vd "xlsx"). */
  ext: string;
}

export type SafListResult =
  | { status: "ok"; directoryUri: string; files: PickedFileEntry[] }
  | { status: "empty"; directoryUri: string; files: [] }
  | { status: "cancelled" }
  | { status: "error"; message: string };

/** Phần API expo-file-system/legacy mà helper dùng — tách interface để
 * test mock đúng luật thiết bị (granted/cancel/read lỗi). */
export interface SafModule {
  StorageAccessFramework: {
    requestDirectoryPermissionsAsync: (
      initialFileUrl?: string | null,
    ) => Promise<{ granted: false } | { granted: true; directoryUri: string }>;
    readDirectoryAsync: (dirUri: string) => Promise<string[]>;
  };
  readAsStringAsync: (
    fileUri: string,
    options?: { encoding?: string },
  ) => Promise<string>;
  EncodingType: { UTF8: string; Base64: string };
}

export const EXCEL_PICK_EXTENSIONS = ["xlsx", "xls", "csv"] as const;
export const EXCEL_PICK_ACCEPT =
  ".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv";
export const IMAGE_PICK_EXTENSIONS = ["jpg", "jpeg", "png", "webp"] as const;
export const IMAGE_PICK_ACCEPT = "image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp";
export const BACKUP_PICK_EXTENSIONS = ["hqbak", "json"] as const;
export const BACKUP_PICK_ACCEPT = ".hqbak,.json,application/json";

/** Tên file từ SAF content:// uri: đoạn document cuối, decode %2F/%20
 * và dấu tiếng Việt. Uri lạ/không decode được thì trả đoạn cuối thô. */
export function fileNameFromSafUri(uri: string): string {
  const raw = String(uri || "").split(/[?#]/)[0];
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    decoded = raw;
  }
  const parts = decoded.split("/").filter(Boolean);
  const last = parts[parts.length - 1] || "";
  // SAF document id dạng "primary:Download/file.xlsx" đã tách ở trên;
  // dạng "primary:file.xlsx" (gốc bộ nhớ) còn dấu hai chấm.
  const colon = last.lastIndexOf(":");
  return (colon >= 0 ? last.slice(colon + 1) : last).trim();
}

export function fileExtOf(name: string): string {
  const m = /\.([A-Za-z0-9]+)$/.exec(String(name || "").trim());
  return m ? m[1].toLowerCase() : "";
}

/** Lọc uri thư mục SAF theo đuôi cho phép: bỏ thư mục con/file không
 * đuôi/đuôi lạ (kể cả .xlsx.bak), khử trùng uri, sắp theo tên. */
export function filterPickEntries(
  uris: readonly string[],
  extensions: readonly string[],
): PickedFileEntry[] {
  const allow = new Set(extensions.map((e) => e.toLowerCase().replace(/^\./, "")));
  const seen = new Set<string>();
  const out: PickedFileEntry[] = [];
  for (const uri of uris) {
    if (!uri || seen.has(uri)) continue;
    seen.add(uri);
    const name = fileNameFromSafUri(uri);
    const ext = fileExtOf(name);
    if (!name || !allow.has(ext)) continue;
    out.push({ uri, name, ext });
  }
  out.sort((a, b) => a.name.localeCompare(b.name, "vi"));
  return out;
}

const B64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/** Base64 → bytes thuần (không dựa atob của Hermes/web): bỏ khoảng
 * trắng + tiền tố data:, sai định dạng thì throw tiếng Việt. */
export function base64ToBytes(input: string): Uint8Array {
  let s = String(input || "").trim();
  const comma = s.indexOf(",");
  if (s.startsWith("data:") && comma >= 0) s = s.slice(comma + 1);
  s = s.replace(/\s/g, "");
  if (!s) return new Uint8Array(0);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(s) || s.length % 4 === 1) {
    throw new Error("Dữ liệu file đọc về không đúng định dạng — anh chọn lại file, dữ liệu hiện tại chưa thay đổi.");
  }
  const pad = s.endsWith("==") ? 2 : s.endsWith("=") ? 1 : 0;
  const body = pad ? s.slice(0, -pad) : s;
  const out = new Uint8Array(Math.floor((body.length * 6) / 8));
  let acc = 0;
  let accBits = 0;
  let pos = 0;
  for (const ch of body) {
    acc = (acc << 6) | B64_ALPHABET.indexOf(ch);
    accBits += 6;
    if (accBits >= 8) {
      accBits -= 8;
      out[pos++] = (acc >> accBits) & 0xff;
    }
  }
  return out.subarray(0, pos);
}

/** Số byte thật của chuỗi base64 (kiểm giới hạn ảnh trước khi gửi). */
export function base64ByteLength(input: string): number {
  const s = String(input || "").replace(/\s/g, "");
  if (!s) return 0;
  const pad = s.endsWith("==") ? 2 : s.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((s.length * 3) / 4) - pad);
}

// Nhớ thư mục đã chọn TRONG PHIÊN (không lưu đĩa): lần sau liệt kê
// nhanh nếu còn quyền; mất quyền thì tự mở lại bộ chọn hệ thống.
const rememberedDirs = new Map<string, string>();
export function rememberPickDirectory(key: string, directoryUri: string): void {
  if (key && directoryUri) rememberedDirs.set(key, directoryUri);
}
export function recallPickDirectory(key: string): string | null {
  return rememberedDirs.get(key) ?? null;
}
export function forgetPickDirectory(key: string): void {
  rememberedDirs.delete(key);
}

/** Nạp expo-file-system/legacy có guard. Module/API SAF thiếu (APK cũ
 * hơn, web) → null, caller báo tiếng Việt + fallback, không crash. */
export async function loadSafModule(): Promise<SafModule | null> {
  try {
    const mod: any = await import("expo-file-system/legacy");
    const saf = mod?.StorageAccessFramework;
    if (
      !saf ||
      typeof saf.requestDirectoryPermissionsAsync !== "function" ||
      typeof saf.readDirectoryAsync !== "function" ||
      typeof mod.readAsStringAsync !== "function"
    ) {
      return null;
    }
    return mod as SafModule;
  } catch {
    return null;
  }
}

/**
 * Liệt kê file theo đuôi trong thư mục anh chọn bằng SAF.
 * - Có thư mục nhớ + không forcePick: thử liệt kê ngay; đọc lỗi (mất
 *   quyền) thì rơi xuống mở bộ chọn hệ thống, không báo lỗi đỏ.
 * - Anh hủy/không cấp quyền: {status:"cancelled"} — caller báo nhẹ,
 *   giữ nguyên nháp/preview hiện tại.
 * - Thư mục không có file hợp lệ: {status:"empty"} để caller báo rõ
 *   + cho chọn thư mục khác.
 */
export async function listSafFiles(
  mod: SafModule,
  extensions: readonly string[],
  opts: { directoryUri?: string | null; forcePick?: boolean } = {},
): Promise<SafListResult> {
  const saf = mod.StorageAccessFramework;
  if (opts.directoryUri && !opts.forcePick) {
    try {
      const uris = await saf.readDirectoryAsync(opts.directoryUri);
      const files = filterPickEntries(uris, extensions);
      return files.length
        ? { status: "ok", directoryUri: opts.directoryUri, files }
        : { status: "empty", directoryUri: opts.directoryUri, files: [] };
    } catch {
      // Quyền thư mục cũ đã mất — mở lại bộ chọn hệ thống bên dưới.
    }
  }
  let perm: { granted: false } | { granted: true; directoryUri: string };
  try {
    perm = await saf.requestDirectoryPermissionsAsync(opts.directoryUri ?? null);
  } catch {
    return {
      status: "error",
      message: "Chưa mở được bộ chọn thư mục của Android — anh thử lại, dữ liệu hiện tại chưa thay đổi.",
    };
  }
  if (!perm.granted || !perm.directoryUri) return { status: "cancelled" };
  try {
    const uris = await saf.readDirectoryAsync(perm.directoryUri);
    const files = filterPickEntries(uris, extensions);
    return files.length
      ? { status: "ok", directoryUri: perm.directoryUri, files }
      : { status: "empty", directoryUri: perm.directoryUri, files: [] };
  } catch {
    return {
      status: "error",
      message: "Chưa đọc được thư mục anh vừa chọn — anh chọn thư mục khác hoặc thử lại, dữ liệu hiện tại chưa thay đổi.",
    };
  }
}

/** Đọc file SAF thành bytes (Excel). Rỗng/lỗi → throw tiếng Việt. */
export async function readSafFileBytes(mod: SafModule, entry: PickedFileEntry): Promise<Uint8Array> {
  let base64: string;
  try {
    base64 = await mod.readAsStringAsync(entry.uri, { encoding: mod.EncodingType.Base64 });
  } catch {
    throw new Error(`Chưa đọc được file ${entry.name} — anh chọn lại file, dữ liệu hiện tại chưa thay đổi.`);
  }
  const bytes = base64ToBytes(base64);
  if (!bytes.length) {
    throw new Error(`File ${entry.name} trống — không có dữ liệu, anh chọn file khác.`);
  }
  return bytes;
}

/** Đọc file SAF thành text UTF-8 (sao lưu .hqbak/.json). */
export async function readSafFileText(mod: SafModule, entry: PickedFileEntry): Promise<string> {
  let text: string;
  try {
    text = await mod.readAsStringAsync(entry.uri, { encoding: mod.EncodingType.UTF8 });
  } catch {
    throw new Error(`Chưa đọc được tệp ${entry.name} — anh chọn lại tệp, dữ liệu hiện tại chưa thay đổi.`);
  }
  if (!text.trim()) {
    throw new Error(`Tệp ${entry.name} trống — anh chọn tệp sao lưu khác.`);
  }
  return text;
}

/** Đọc file SAF thành base64 (ảnh sản phẩm, gửi đúng luồng hiện có). */
export async function readSafFileBase64(mod: SafModule, entry: PickedFileEntry): Promise<string> {
  let base64: string;
  try {
    base64 = await mod.readAsStringAsync(entry.uri, { encoding: mod.EncodingType.Base64 });
  } catch {
    throw new Error(`Chưa đọc được ảnh ${entry.name} — anh chọn lại ảnh, ảnh hiện tại chưa thay đổi.`);
  }
  const clean = String(base64 || "").replace(/\s/g, "");
  if (!clean) throw new Error(`Ảnh ${entry.name} trống — anh chọn ảnh khác.`);
  return clean;
}

/**
 * Chọn file web/Windows: input gắn vào DOM (một số trình duyệt không
 * mở hộp chọn nếu input chưa gắn), reset value trước khi bấm để chọn
 * lại đúng file cũ vẫn phát change, bắt cancel → resolve null (không
 * lỗi, không mất preview). Chọn xong resolve File, caller tự đọc.
 */
export function pickWebFile(opts: {
  accept: string;
  testId?: string;
  capture?: string;
}): Promise<File | null> {
  return new Promise((resolve) => {
    if (typeof document === "undefined") {
      resolve(null);
      return;
    }
    const input = document.createElement("input");
    input.type = "file";
    input.accept = opts.accept;
    if (opts.testId) input.setAttribute("data-testid", opts.testId);
    if (opts.capture) input.setAttribute("capture", opts.capture);
    input.style.display = "none";
    let done = false;
    const finish = (file: File | null) => {
      if (done) return;
      done = true;
      input.remove();
      resolve(file);
    };
    input.onchange = () => finish(input.files?.[0] ?? null);
    input.oncancel = () => finish(null);
    document.body.appendChild(input);
    input.value = "";
    input.click();
  });
}
