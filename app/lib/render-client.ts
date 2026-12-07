import {
  adaptRawCash,
  adaptRawOrder,
  adaptRawProduct,
  adaptRawTicket,
} from "@/shared/backup-codec";
import type { StoreDataset } from "@/shared/money-engine";

export interface RenderServerConfig {
  enabled: boolean;
  serverName: string;
  baseUrl: string; // VD: https://tiemmay-hq.onrender.com
  username: string;
  token: string | null;
}

const COLD_START_TIMEOUT_MS = 90_000;

export function normalizeRenderUrl(input: string): string {
  let u = String(input || "").trim();
  if (!u) return "";
  if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
  return u.replace(/\/+$/, "");
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = COLD_START_TIMEOUT_MS,
): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error(
        "Máy chủ Render đang khởi động (cold-start) quá 90 giây. Vui lòng thử lại sau vài giây.",
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function renderLogin(
  baseUrl: string,
  username: string,
  password: string,
): Promise<{ token: string; user: { username: string; roles: string[] } }> {
  const root = normalizeRenderUrl(baseUrl);
  if (!root) throw new Error("Vui lòng nhập địa chỉ máy chủ Render (https://...onrender.com).");
  if (/dashboard\.render\.com/i.test(root)) {
    throw new Error(
      "Đây là link trang quản trị Render (Dashboard), không phải link API. Hãy mở trang đó và copy link công khai dạng https://ten-server.onrender.com ở góc trên bên trái.",
    );
  }

  const res = await fetchWithTimeout(`${root}/api/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: username.trim(), password, app: "tiemmay" }),
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const serverMessage = data.error || data.message || data.detail;
    throw new Error(
      String(serverMessage || `Đăng nhập thất bại (HTTP ${res.status}). Kiểm tra URL, tài khoản và mật khẩu.`),
    );
  }

  const token = String(data.token || "");
  if (!token) throw new Error("Máy chủ Render không trả về mã phiên (token).");

  // Render server cũ trả user ở cấp ngoài: { username, name, roles, token }.
  // Một số bản mới trả { user: { username, roles }, token }; hỗ trợ cả hai.
  const nestedUser = (data.user as Record<string, unknown>) || {};
  const userObj = Object.keys(nestedUser).length > 0 ? nestedUser : data;
  return {
    token,
    user: {
      username: String(userObj.username || username),
      roles: Array.isArray(userObj.roles) ? userObj.roles.map(String) : ["kho"],
    },
  };
}

export async function renderFetchState(baseUrl: string, token: string): Promise<StoreDataset> {
  const root = normalizeRenderUrl(baseUrl);
  const res = await fetchWithTimeout(`${root}/api/state`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
    },
  });
  const raw = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(String(raw.error || raw.message || `Không tải được /api/state (HTTP ${res.status}).`));
  }

  const bankRaw = (raw.bank as Record<string, unknown>) || {};
  return {
    rev: Number(raw.rev) || 1,
    storeId: String(raw.storeId || "render_hq"),
    storeName: String(raw.storeName || "Tiệm Máy HQ (Render)"),
    bank: {
      bin: String(bankRaw.bin || "970422"),
      account: String(bankRaw.account || ""),
      name: String(bankRaw.name || "TIEM MAY"),
    },
    products: (Array.isArray(raw.products) ? raw.products : [])
      .map((x) => adaptRawProduct(x as Record<string, unknown>))
      .filter((x): x is NonNullable<typeof x> => x !== null),
    orders: (Array.isArray(raw.orders) ? raw.orders : [])
      .map((x) => adaptRawOrder(x as Record<string, unknown>))
      .filter((x): x is NonNullable<typeof x> => x !== null),
    tickets: (Array.isArray(raw.tickets) ? raw.tickets : [])
      .map((x) => adaptRawTicket(x as Record<string, unknown>))
      .filter((x): x is NonNullable<typeof x> => x !== null),
    cash: (Array.isArray(raw.cash) ? raw.cash : [])
      .map((x) => adaptRawCash(x as Record<string, unknown>))
      .filter((x): x is NonNullable<typeof x> => x !== null),
    tomb: (raw.tomb as Record<string, number | string>) || {},
  };
}

export async function renderCallJson<T = unknown>(
  baseUrl: string,
  token: string,
  path: string,
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
  body?: unknown,
): Promise<T> {
  const root = normalizeRenderUrl(baseUrl);
  const res = await fetchWithTimeout(`${root}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const raw = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(String(raw.error || raw.message || `Lỗi máy chủ Render (HTTP ${res.status}).`));
  }
  return raw as T;
}
