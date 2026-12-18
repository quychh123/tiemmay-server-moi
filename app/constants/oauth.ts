import * as Linking from "expo-linking";
import Constants from "expo-constants";
import * as ReactNative from "react-native";
import { getSelectedServerId, getServerBaseUrl, type ServerId } from "@/lib/server-select";

// Extract scheme from bundle ID (last segment timestamp, prefixed with "manus")
// e.g., "space.manus.my.app.t20240115103045" -> "manus20240115103045"
const bundleId = "space.manus.tiemmay.t261950802283976";
// Fallback khi EXPO_PUBLIC_API_BASE_URL chưa được set lúc build: LUÔN trỏ về
// máy chủ mới. App mới KHÔNG được phụ thuộc máy chủ cũ dưới bất kỳ hình thức nào.
const DEFAULT_NATIVE_API_BASE_URL = "https://tiemmay-api-2.onrender.com";
const timestamp = bundleId.split(".").pop()?.replace(/^t/, "") ?? "";
const schemeFromBundleId = `manus${timestamp}`;

const extra = (Constants.expoConfig?.extra ?? {}) as Record<string, string | undefined>;

const env = {
  portal: extra.oauthPortalUrl ?? process.env.EXPO_PUBLIC_OAUTH_PORTAL_URL ?? "",
  server: extra.oauthServerUrl ?? process.env.EXPO_PUBLIC_OAUTH_SERVER_URL ?? "",
  appId: extra.appId ?? process.env.EXPO_PUBLIC_APP_ID ?? "",
  ownerId: process.env.EXPO_PUBLIC_OWNER_OPEN_ID ?? "",
  ownerName: process.env.EXPO_PUBLIC_OWNER_NAME ?? "",
  apiBaseUrl: extra.apiBaseUrl ?? process.env.EXPO_PUBLIC_API_BASE_URL ?? "",
  deepLinkScheme: schemeFromBundleId,
};

export const OAUTH_PORTAL_URL = env.portal;
export const OAUTH_SERVER_URL = env.server;
export const APP_ID = env.appId;
export const OWNER_OPEN_ID = env.ownerId;
export const OWNER_NAME = env.ownerName;
export const API_BASE_URL = env.apiBaseUrl;

/**
 * Get the API base URL for one server, deriving from current hostname if
 * not set (real server, web dev only). Demo always uses its fixed entry
 * (live URL, or EXPO_PUBLIC_DEMO_API_BASE_URL when set at build time).
 * Called per call / per client creation — never cached at module load.
 */
export function getApiBaseUrlFor(serverId: ServerId): string {
  // Máy chủ demo: entry cố định (không suy hostname, không fallback thật).
  if (serverId === "demo") {
    return getServerBaseUrl("demo");
  }

  // If API_BASE_URL is set, use it
  if (API_BASE_URL) {
    return API_BASE_URL.replace(/\/$/, "");
  }

  // On web, derive from current hostname by replacing port 8081 with 3000
  if (ReactNative.Platform.OS === "web" && typeof window !== "undefined" && window.location) {
    const { protocol, hostname } = window.location;
    // Pattern: 8081-sandboxid.region.domain -> 3000-sandboxid.region.domain
    const apiHostname = hostname.replace(/^8081-/, "3000-");
    if (apiHostname !== hostname) {
      return `${protocol}//${apiHostname}`;
    }
  }

  // Native builds do not have a browser hostname. Always use the shared Render API
  // instead of producing an invalid relative URL such as `/api/trpc/...`.
  return DEFAULT_NATIVE_API_BASE_URL;
}

/**
 * Get the API base URL of the currently selected server (default "real").
 * Dynamic per call — the selected server can change at runtime.
 */
export function getApiBaseUrl(): string {
  return getApiBaseUrlFor(getSelectedServerId());
}

export const SESSION_TOKEN_KEY = "app_session_token";
export const USER_INFO_KEY = "manus-runtime-user-info";
export const LOCAL_SESSION_TOKEN_KEY = "tiemmay_local_session_token";
export const LOCAL_USER_INFO_KEY = "tiemmay_local_user_info";
// Chọn máy chủ (11/12, đợt chon-may-chu-demo-1112): giá trị "real" | "demo",
// mặc định "real" khi chưa có / giá trị lạ. Lưu bằng đúng cơ chế của
// app/lib/_core/auth.ts (SecureStore native / localStorage web) qua
// app/lib/server-select.ts — bản kép có bộ nhớ riêng nên chọn độc lập.
export const SELECTED_SERVER_KEY = "tiemmay_selected_server";
// Đổi tài khoản 2 chiều bằng PIN (08/12, đợt VC17): danh sách tài khoản đã
// đăng nhập trên máy này (chỉ username/displayName/role — KHÔNG mật khẩu,
// KHÔNG PIN) + map token giữ riêng theo từng tài khoản. Token trong map
// KHÔNG BAO GIỜ được kích hoạt trực tiếp — mọi lần đổi đều phải qua
// auth.switchByPin (PIN kiểm tra qua server) rồi mới ghi token mới đè lên.
export const LOCAL_SAVED_ACCOUNTS_KEY = "tiemmay_saved_accounts";
export const LOCAL_SAVED_TOKENS_KEY = "tiemmay_saved_tokens";
// Khóa PIN khi mở lại app (08/12): khóa tạm sau 5 lần sai PIN + mốc thời
// gian app chạy nền (chỉ timestamp, không PIN/token).
export const LOCAL_PIN_LOCK_KEY = "tiemmay_pin_lock";
export const LOCAL_BACKGROUND_AT_KEY = "tiemmay_background_at";

const encodeState = (value: string) => {
  if (typeof globalThis.btoa === "function") {
    return globalThis.btoa(value);
  }
  const BufferImpl = (globalThis as Record<string, any>).Buffer;
  if (BufferImpl) {
    return BufferImpl.from(value, "utf-8").toString("base64");
  }
  return value;
};

/**
 * Get the redirect URI for OAuth callback.
 * - Web: uses API server callback endpoint
 * - Native: uses deep link scheme
 */
export const getRedirectUri = () => {
  if (ReactNative.Platform.OS === "web") {
    return `${getApiBaseUrl()}/api/oauth/callback`;
  } else {
    return Linking.createURL("/oauth/callback", {
      scheme: env.deepLinkScheme,
    });
  }
};

export const getLoginUrl = () => {
  if (!OAUTH_PORTAL_URL || !APP_ID) {
    throw new Error("Manus login configuration is unavailable");
  }
  const redirectUri = getRedirectUri();
  const state = encodeState(redirectUri);

  const url = new URL(`${OAUTH_PORTAL_URL}/app-auth`);
  url.searchParams.set("appId", APP_ID);
  url.searchParams.set("redirectUri", redirectUri);
  url.searchParams.set("state", state);
  url.searchParams.set("type", "signIn");

  return url.toString();
};

/**
 * Start OAuth login flow.
 *
 * On native platforms (iOS/Android), open the system browser directly so
 * the OAuth callback returns via deep link to the app.
 *
 * On web, this simply redirects to the login URL.
 *
 * @returns Always null, the callback is handled via deep link.
 */
export async function startOAuthLogin(): Promise<string | null> {
  const loginUrl = getLoginUrl();

  if (ReactNative.Platform.OS === "web") {
    // On web, just redirect
    if (typeof window !== "undefined") {
      window.location.href = loginUrl;
    }
    return null;
  }

  const supported = await Linking.canOpenURL(loginUrl);
  if (!supported) {
    console.warn("[OAuth] Cannot open login URL: URL scheme not supported");
    // 可考虑抛出错误或返回错误状态，让调用方处理
    return null;
  }

  try {
    await Linking.openURL(loginUrl);
  } catch {
    console.error("[OAuth] Failed to open login URL");
    // 可考虑抛出错误让调用方处理
  }

  // The OAuth callback will reopen the app via deep link.
  return null;
}
