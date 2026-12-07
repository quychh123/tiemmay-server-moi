import { Platform } from "react-native";
import * as Updates from "expo-updates";

// Chuyển nguyên từ file lib cũ (đã xóa): hàm thuần chuẩn hóa URL,
// dùng cho checkRenderAppVersion. Không còn liên quan tới máy chủ cũ.
function normalizeRenderUrl(input: string): string {
  let u = String(input || "").trim();
  if (!u) return "";
  if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
  return u.replace(/\/+$/, "");
}

// Phải tăng cùng manifest /api/tiemmay/version khi phát hành bản JavaScript mới.
export const APP_CODE_VERSION = "2026.12.06.0755";

export interface ServerAppVersion {
  version: string;
  display?: string;
  notes?: string;
  url?: string | null;
}

function compareVersions(a: string, b: string): number {
  const aa = String(a || "").split(/[.\-_]/).map((x) => Number(x) || 0);
  const bb = String(b || "").split(/[.\-_]/).map((x) => Number(x) || 0);
  for (let i = 0; i < Math.max(aa.length, bb.length); i += 1) {
    if ((aa[i] || 0) !== (bb[i] || 0)) return (aa[i] || 0) > (bb[i] || 0) ? 1 : -1;
  }
  return 0;
}

export async function checkRenderAppVersion(baseUrl: string): Promise<{
  server: ServerAppVersion | null;
  newer: boolean;
}> {
  const root = normalizeRenderUrl(baseUrl);
  if (!root) return { server: null, newer: false };
  const res = await fetch(`${root}/api/tiemmay/version`, {
    method: "GET",
    headers: { Accept: "application/json" },
  });
  const raw = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    if (res.status === 503) return { server: null, newer: false };
    throw new Error(String(raw.error || raw.message || `Không kiểm tra được phiên bản (HTTP ${res.status}).`));
  }
  const version = String(raw.version || "").trim();
  if (!version) return { server: null, newer: false };
  const server = {
    version,
    display: typeof raw.display === "string" ? raw.display : version,
    notes: typeof raw.notes === "string" ? raw.notes : "",
    url: typeof raw.url === "string" ? raw.url : null,
  };
  return { server, newer: compareVersions(version, APP_CODE_VERSION) > 0 };
}

export async function applyAvailableExpoUpdate(): Promise<"updated" | "none" | "disabled"> {
  if (Platform.OS === "web" || !Updates.isEnabled) return "disabled";
  const result = await Updates.checkForUpdateAsync();
  if (!result.isAvailable) return "none";
  await Updates.fetchUpdateAsync();
  await Updates.reloadAsync();
  return "updated";
}
