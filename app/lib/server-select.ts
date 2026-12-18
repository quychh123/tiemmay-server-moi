// Chọn máy chủ — nền tảng (ticket 02, đợt chon-may-chu-demo-1112).
//
// Đúng 2 máy chủ cố định, KHÔNG ô nhập URL, KHÔNG máy chủ thứ 3:
// - real: máy chủ thật (mặc định)
// - demo: máy chủ demo (bản kép chọn máy chủ này để tự tạo tài khoản demo)
//
// Lựa chọn lưu theo từng bản app (bản kép có bộ nhớ riêng nên chọn độc lập
// với app thật), bằng đúng cơ chế lưu trữ của app/lib/_core/auth.ts:
// SecureStore trên native, localStorage trên web.
//
// Module này KHÔNG import tĩnh expo-secure-store / react-native: import
// tĩnh đó làm vỡ vitest node (expo kéo theo `__DEV__` chưa định nghĩa) và
// mọi test import transitively qua app/constants/oauth.ts. SecureStore chỉ
// được dynamic import bên trong hàm lưu trữ (đã mock trong test); phân
// biệt web/native bằng window.localStorage thay vì Platform.OS — 2 cách
// cho cùng kết quả trong môi trường thật (web: localStorage, native:
// SecureStore). Import duy nhất từ oauth.ts là hằng key lựa chọn —
// oauth.ts cũng import lại module này (getSelectedServerId /
// getServerBaseUrl), tạo chu trình nhưng CHỈ dùng trong thân hàm (không
// dùng lúc nạp module) nên an toàn với ESM/Metro/Vite.
import { createContext, useContext } from "react";
import { SELECTED_SERVER_KEY } from "@/constants/oauth";

export type ServerId = "real" | "demo";

export const REAL_SERVER_ID: ServerId = "real";
export const DEMO_SERVER_ID: ServerId = "demo";

/** URL live của 2 máy chủ cố định. Máy chủ thật chính từ 18/12 là
 * tiemmay-api-2 (workspace Render mới, cùng DB thật, code mới nhất);
 * tiemmay-api cũ giữ làm đường lui khi api-2 lỗi mạng. */
export const REAL_SERVER_URL = "https://tiemmay-api-2.onrender.com";
export const REAL_SERVER_FALLBACK_URL = "https://tiemmay-api.onrender.com";
export const DEMO_SERVER_URL = "https://tiemmay-demo-api.onrender.com";

/**
 * URL đường lui của 1 request tới máy chủ thật chính (api-2): đổi đúng
 * host sang máy chủ cũ, giữ nguyên path/query. URL khác (demo, clone
 * local, host lạ) -> null, không bao giờ fallback sang máy chủ thật.
 */
export function fallbackApiUrl(url: string): string | null {
  return url.startsWith(`${REAL_SERVER_URL}/`) || url === REAL_SERVER_URL
    ? REAL_SERVER_FALLBACK_URL + url.slice(REAL_SERVER_URL.length)
    : null;
}

/**
 * Procedure POST an toàn lặp lại (gửi 2 lần không nhân đôi tiền/kho):
 * đăng nhập/session/unlock PIN + query đọc bị batch chung thành POST.
 */
const SAFE_REPEAT_PROCEDURES = new Set([
  "auth.login",
  "auth.switchByPin",
  "auth.setupStatus",
  "auth.meLocal",
  "auth.me",
  "auth.logout",
  "auth.listUsers",
  "tiemmay.getState",
  "tiemmay.listSnapshots",
  "bank.status",
]);

/**
 * Mutation server dedup bằng idempotencyKey (kiểm code server 19/12:
 * checkout/addOrderPayment/addTicketPayment/refundOrder/returnOrderItems/
 * updateTicketStatus đều trả kết quả cũ khi retry cùng key trong cửa sổ
 * dedup). Chỉ các procedure này mới được fallback khi body có key thật —
 * procedure khác dù body chứa chữ idempotencyKey cũng không gửi lại,
 * vì server bỏ qua key lạ (zod strip) nên không có dedup.
 */
const IDEMPOTENT_PROCEDURES = new Set([
  "tiemmay.checkout",
  "tiemmay.addOrderPayment",
  "tiemmay.addTicketPayment",
  "tiemmay.updateTicketStatus",
  "tiemmay.refundOrder",
  "tiemmay.returnOrderItems",
]);

/** Đường REST POST an toàn lặp: lập/hủy phiên đăng nhập. */
const SAFE_REPEAT_PATHS = new Set(["/api/auth/session", "/api/auth/logout"]);

function hasIdempotencyKey(input: unknown): boolean {
  if (!input || typeof input !== "object") return false;
  const key = (input as { idempotencyKey?: unknown }).idempotencyKey;
  return typeof key === "string" && key.trim().length > 0;
}

/**
 * Input từng procedure trong body tRPC (superjson): batch
 * {"0":{"json":input},"1":{"json":input}}, không batch {"json":input}
 * hoặc input trần. Parse hỏng / body không phải chuỗi -> null (fail
 * closed: không fallback). Chữ "idempotencyKey" trong ghi chú không
 * tính — chỉ trường thật của input mới tính.
 */
function trpcBodyInputs(body: unknown, procedureCount: number): unknown[] | null {
  if (typeof body !== "string" || !body) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const obj = parsed as Record<string, unknown>;
  const unwrap = (v: unknown): unknown =>
    v && typeof v === "object" && "json" in (v as Record<string, unknown>)
      ? (v as Record<string, unknown>).json
      : v;
  const batchKeys = Object.keys(obj).filter((k) => /^\d+$/.test(k));
  if (batchKeys.length > 0) {
    if (batchKeys.length !== procedureCount) return null;
    return batchKeys.sort((a, b) => Number(a) - Number(b)).map((k) => unwrap(obj[k]));
  }
  return procedureCount === 1 ? [unwrap(obj)] : null;
}

/**
 * Request này gửi lại sang api cũ có an toàn không (rà độc lập 19/12):
 * lỗi mạng có thể là api-2 ĐÃ xử lý xong nhưng response mất giữa đường,
 * nên chỉ fallback khi GET/HEAD, POST an toàn lặp (đăng nhập/session/
 * setupStatus/meLocal/unlock PIN/query đọc), hoặc mọi mutation trong
 * batch đều thuộc nhóm dedup và mang idempotencyKey thật. Còn lại
 * (tạo phiếu, thu/chi tay, nhập kho...) -> KHÔNG gửi lại, ném lỗi gốc
 * để đường lỗi sẵn có hiện câu tiếng Việt.
 */
export function isApiFallbackSafe(url: string, init?: RequestInit): boolean {
  const method = (init?.method ?? "GET").toUpperCase();
  if (method === "GET" || method === "HEAD") return true;
  if (method !== "POST") return false;
  let pathname: string;
  try {
    pathname = new URL(url).pathname;
  } catch {
    return false;
  }
  if (SAFE_REPEAT_PATHS.has(pathname)) return true;
  const trpcPrefix = "/api/trpc/";
  if (!pathname.startsWith(trpcPrefix)) {
    // REST ngoài tRPC: chỉ khi body JSON mang idempotencyKey thật.
    const inputs = trpcBodyInputs(init?.body, 1);
    return inputs !== null && hasIdempotencyKey(inputs[0]);
  }
  const procedures = pathname
    .slice(trpcPrefix.length)
    .split(",")
    .map((p) => decodeURIComponent(p).trim())
    .filter(Boolean);
  if (procedures.length === 0) return false;
  if (procedures.every((p) => SAFE_REPEAT_PROCEDURES.has(p))) return true;
  const inputs = trpcBodyInputs(init?.body, procedures.length);
  if (!inputs) return false;
  return procedures.every(
    (p, i) =>
      SAFE_REPEAT_PROCEDURES.has(p) ||
      (IDEMPOTENT_PROCEDURES.has(p) && hasIdempotencyKey(inputs[i])),
  );
}

/**
 * Fetch máy chủ thật chính; lỗi MẠNG (fetch throw: mất mạng, DNS, CORS
 * chặn preflight) thì thử lại đúng 1 lần ở máy chủ cũ, cùng init — CHỈ
 * khi request an toàn lặp (isApiFallbackSafe). Mutation không key lỗi
 * mạng thì ném lỗi gốc, KHÔNG gửi lại: api-2 có thể đã ghi xong, gửi
 * lại sang api cũ cùng DB sẽ nhân đôi tiền/kho/phiếu.
 * HTTP lỗi (4xx/5xx) là server đã trả lời -> trả nguyên, KHÔNG gửi lại
 * (tránh mutation chạy 2 lần). Cùng DB thật nên token phiên dùng chung.
 *
 * Mở app nhanh (18/12): opts.timeoutMs CHỈ áp cho request đọc (GET/HEAD)
 * lúc mở app — Render free ngủ thì request đầu treo tới lúc server dậy
 * (30-60s) và fallback không bao giờ kích hoạt vì fetch chưa throw.
 * Quá timeout thì abort -> coi như lỗi mạng -> fallback api cũ 1 lần
 * (cũng cùng timeout). Mutation (POST...) KHÔNG BAO GIỜ timeout/abort ở
 * đây: abort giữa chừng rồi gửi lại máy chủ cũ có thể chạy mutation 2
 * lần — giữ nguyên luật 2144. Caller tự abort (signal của caller) thì
 * không fallback.
 */
export async function fetchWithApiFallback(
  url: string,
  init?: RequestInit,
  fetchImpl: typeof fetch = fetch,
  opts?: { timeoutMs?: number },
): Promise<Response> {
  const method = (init?.method ?? "GET").toUpperCase();
  const timeoutMs = opts?.timeoutMs;
  if (!timeoutMs || timeoutMs <= 0 || (method !== "GET" && method !== "HEAD")) {
    try {
      return await fetchImpl(url, init);
    } catch (error) {
      if (init?.signal?.aborted) throw error;
      const fallback = fallbackApiUrl(url);
      if (!fallback || !isApiFallbackSafe(url, init)) throw error;
      return fetchImpl(fallback, init);
    }
  }
  const attempt = async (target: string): Promise<Response> => {
    const ctl = new AbortController();
    const callerSignal = init?.signal;
    const onCallerAbort = () => ctl.abort();
    if (callerSignal) {
      if (callerSignal.aborted) ctl.abort();
      else callerSignal.addEventListener("abort", onCallerAbort, { once: true });
    }
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      return await fetchImpl(target, { ...init, signal: ctl.signal });
    } finally {
      clearTimeout(timer);
      callerSignal?.removeEventListener("abort", onCallerAbort);
    }
  };
  try {
    return await attempt(url);
  } catch (error) {
    if (init?.signal?.aborted) throw error;
    const fallback = fallbackApiUrl(url);
    if (!fallback) throw error;
    return attempt(fallback);
  }
}

/**
 * Timeout hợp lý cho request lúc mở app (18/12): setupStatus/meLocal là
 * request nhỏ -> 8s (warm ~0,5-0,8s, quá 8s coi như server đang ngủ,
 * chuyển api cũ); getState tải cả dataset -> 20s; GET khác 20s;
 * mutation POST -> không timeout (undefined, giữ luật 2144).
 */
export function bootTimeoutForUrl(url: string, method?: string): number | undefined {
  const m = (method ?? "GET").toUpperCase();
  if (m !== "GET" && m !== "HEAD") return undefined;
  if (url.includes("tiemmay.getState")) return 20000;
  if (url.includes("auth.setupStatus") || url.includes("auth.meLocal")) return 8000;
  return 20000;
}

/**
 * Ping health sớm khi mở app (18/12): đánh thức Render free ngay lúc
 * gate mount, song song với việc hiện PIN/login từ local — không await
 * ở đường render, không throw. Api chính lỗi mạng thì ping luôn api cũ
 * để đường fallback cũng ấm. Demo/clone chỉ ping đúng base của nó.
 */
export async function pingApiHealth(
  baseUrl: string,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const base = baseUrl.replace(/\/$/, "");
  if (!base) return;
  try {
    await fetchWithApiFallback(`${base}/api/health`, { method: "GET" }, fetchImpl, {
      timeoutMs: 15000,
    });
  } catch {
    // Chỉ là ping đánh thức; lỗi thật sẽ hiện ở request chính.
  }
}

export type ServerEntry = { id: ServerId; label: string; url: string };

/**
 * Build-time override chỉ để probe (mặc định = URL live trên):
 * EXPO_PUBLIC_DEMO_API_BASE_URL ghi đè entry demo. Entry thật giữ
 * EXPO_PUBLIC_API_BASE_URL như cũ (oauth.ts vẫn là nơi quyết URL thật
 * lúc chạy, kể cả suy từ hostname web khi dev — xem getApiBaseUrl()).
 */
function demoEntryUrl(): string {
  const override = (process.env.EXPO_PUBLIC_DEMO_API_BASE_URL ?? "").trim();
  return (override || DEMO_SERVER_URL).replace(/\/$/, "");
}

function realEntryUrl(): string {
  const override = (process.env.EXPO_PUBLIC_API_BASE_URL ?? "").trim();
  return (override || REAL_SERVER_URL).replace(/\/$/, "");
}

export function getServerEntries(): ServerEntry[] {
  return [
    { id: "real", label: "Máy chủ thật", url: realEntryUrl() },
    { id: "demo", label: "Máy chủ demo", url: demoEntryUrl() },
  ];
}

/** URL của 1 entry (đã qua build-time override nếu có). */
export function getServerBaseUrl(serverId: ServerId): string {
  return serverId === "demo" ? demoEntryUrl() : realEntryUrl();
}

/** Giá trị lạ / thiếu -> "real" (mặc định máy chủ thật). */
export function normalizeSelectedServer(value: unknown): ServerId {
  return value === "demo" ? "demo" : "real";
}

// ---------- Lựa chọn trong bộ nhớ (đồng bộ, để auth/oauth đọc được) ----------
// Nạp từ storage ở boot gate (_layout) trước khi tạo client; mọi lần đọc
// key phiên / URL sau đó đều bám giá trị này, không đọc storage lại.
let currentServerId: ServerId = "real";

export function getSelectedServerId(): ServerId {
  return currentServerId;
}

// ---------- Lưu trữ (cùng cơ chế với app/lib/_core/auth.ts) ----------
function isWebStorage(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.localStorage !== "undefined" &&
    window.localStorage !== null
  );
}

async function storageGet(key: string): Promise<string | null> {
  if (isWebStorage()) {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  }
  try {
    const SecureStore = await import("expo-secure-store");
    return await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

async function storageSet(key: string, value: string): Promise<void> {
  if (isWebStorage()) {
    window.localStorage.setItem(key, value);
    return;
  }
  const SecureStore = await import("expo-secure-store");
  await SecureStore.setItemAsync(key, value);
}

/** Nạp lựa chọn đã lưu; chưa có / giá trị lạ -> "real". Luôn cập nhật bộ nhớ. */
export async function loadSelectedServer(): Promise<ServerId> {
  const stored = await storageGet(SELECTED_SERVER_KEY);
  currentServerId = normalizeSelectedServer(stored);
  return currentServerId;
}

/** Lưu lựa chọn (giá trị lạ được chuẩn hoá về "real") + cập nhật bộ nhớ. */
export async function saveSelectedServer(serverId: ServerId): Promise<ServerId> {
  const next = normalizeSelectedServer(serverId);
  await storageSet(SELECTED_SERVER_KEY, next);
  currentServerId = next;
  return next;
}

// ---------- Key phiên/tài khoản theo máy chủ ----------
// Máy chủ thật GIỮ NGUYÊN key cũ (phiên + tài khoản đã lưu không mất,
// không migration). Máy chủ demo dùng đúng key đó + hậu tố ":demo".
export function serverScopedKey(baseKey: string, serverId: ServerId = getSelectedServerId()): string {
  return serverId === "demo" ? `${baseKey}:demo` : baseKey;
}

// ---------- Context cho cửa (ticket 03 sẽ dùng; ticket này chỉ cung cấp) ----------
export type ServerSelectContextValue = {
  selectedServer: ServerId;
  serverReady: boolean;
  setSelectedServer: (serverId: ServerId) => Promise<ServerId>;
};

export const ServerSelectContext = createContext<ServerSelectContextValue>({
  selectedServer: "real",
  serverReady: false,
  setSelectedServer: async () => "real",
});

export function useServerSelect(): ServerSelectContextValue {
  return useContext(ServerSelectContext);
}
