import { createTRPCReact } from "@trpc/react-query";
import { httpBatchLink } from "@trpc/client";
import superjson from "superjson";
import type { AppRouter } from "@/server/routers";
import { getApiBaseUrlFor } from "@/constants/oauth";
import { bootTimeoutForUrl, fetchWithApiFallback, getSelectedServerId, type ServerId } from "@/lib/server-select";
import * as Auth from "@/lib/_core/auth";

/**
 * tRPC React client for type-safe API calls.
 *
 * IMPORTANT (tRPC v11): The `transformer` must be inside `httpBatchLink`,
 * NOT at the root createClient level. This ensures client and server
 * use the same serialization format (superjson).
 */
export const trpc = createTRPCReact<AppRouter>();

/**
 * Creates the tRPC client with proper configuration.
 * Call this once in your app's root layout — and again whenever the
 * selected server changes (the layout recreates the client per server,
 * so the URL is never baked once for both servers). The header reads the
 * session token per request, from the key of the selected server.
 */
export function createTRPCClient(serverId: ServerId = getSelectedServerId()) {
  return trpc.createClient({
    links: [
      httpBatchLink({
        url: `${getApiBaseUrlFor(serverId)}/api/trpc`,
        // tRPC v11: transformer MUST be inside httpBatchLink, not at root
        transformer: superjson,
        async headers() {
          const token = await Auth.getLocalSessionToken();
          return token ? { Authorization: `Bearer ${token}` } : {};
        },
        // Custom fetch to include credentials for cookie-based auth
        fetch(url, options) {
          // api-2 lỗi mạng -> thử lại 1 lần ở api cũ (cùng DB/token).
          // Mở app nhanh 18/12: request đọc lúc mở app có timeout
          // (setupStatus/meLocal 8s, getState 20s) để server ngủ không
          // treo vô hạn; mutation POST không timeout, không gửi lại.
          const target = String(url);
          return fetchWithApiFallback(
            target,
            { ...options, credentials: "include" },
            fetch,
            { timeoutMs: bootTimeoutForUrl(target, options?.method) },
          );
        },
      }),
    ],
  });
}
