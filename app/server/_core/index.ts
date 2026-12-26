import "dotenv/config";
import express from "express";
import { createServer } from "http";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerOAuthRoutes } from "./oauth";
import { registerStorageProxy } from "./storageProxy";
import { appRouter } from "../routers";
import { TIEMMAY_APP_MANIFEST } from "../update-manifest";
import { createContext } from "./context";
import { createCorsMiddleware } from "./cors";
import { clearLegacySessionCookie } from "./cookies";
import { registerBotPublicRoutes } from "../bot-public";

async function startServer() {
  const app = express();
  const server = createServer(app);

  app.use(createCorsMiddleware());
  app.use(clearLegacySessionCookie());

  // Endpoint khách Bot riêng đăng ký TRƯỚC parser 50MB toàn cục: route Bot
  // tự rate-limit rồi mới parse body tối đa 32KB (checker N1 26/12), body
  // khách công khai không bao giờ đi qua parser 50MB của app chính.
  registerBotPublicRoutes(app);

  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));

  registerStorageProxy(app);
  registerOAuthRoutes(app);

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, timestamp: Date.now() });
  });

  // Cập nhật app (công khai, không cần đăng nhập) — mẫu app cũ
  // (server/manifest.json + GET /api/hq/apk-version): manifest là nguồn duy
  // nhất, `version` là trigger cập nhật, `versionCode` là số build Android
  // để app so sánh, `url`/`size`/`sha256` là file APK thật. Nội dung manifest
  // ở server/update-manifest.ts — có bản mới chỉ sửa file đó, không sửa code.
  // KHÔNG serve file tĩnh: file APK host ở EAS artifact URL (xem manifest).
  const tiemmayVersion = () => ({
    app: TIEMMAY_APP_MANIFEST.app,
    version: TIEMMAY_APP_MANIFEST.version,
    jsVersion: TIEMMAY_APP_MANIFEST.jsVersion,
    display: TIEMMAY_APP_MANIFEST.display,
    notes: TIEMMAY_APP_MANIFEST.notes,
    url: TIEMMAY_APP_MANIFEST.url,
    versionCode: TIEMMAY_APP_MANIFEST.versionCode,
    size: TIEMMAY_APP_MANIFEST.size,
    sha256: TIEMMAY_APP_MANIFEST.sha256,
    windowsVersionCode: TIEMMAY_APP_MANIFEST.windowsVersionCode,
    windowsUrl: TIEMMAY_APP_MANIFEST.windowsUrl,
    windowsSize: TIEMMAY_APP_MANIFEST.windowsSize,
    windowsSha256: TIEMMAY_APP_MANIFEST.windowsSha256,
  });
  app.get("/api/tiemmay/version", (_req, res) => {
    res.json(tiemmayVersion());
  });
  // Alias đúng shape /api/hq/apk-version của máy chủ cũ (version, display,
  // url, versionCode, size, notes, sha256) để client nào dùng mẫu cũ cũng đọc được.
  app.get("/api/tiemmay/apk-version", (_req, res) => {
    res.json(tiemmayVersion());
  });

  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    }),
  );

  const port = parseInt(process.env.PORT || "3000");
  server.listen(port, () => {
    console.log("[api] server listening");
  });
}

startServer().catch(() => {
  console.error("[api] server failed to start");
});
