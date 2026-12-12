import { beforeEach, describe, expect, it, vi } from "vitest";

// Windows Web/PWA OTA (12/12 — anh chốt Windows chạy app web từ server):
// kiểm stamp JS (jsVersion) -> hỏi -> tải trước bundle mới -> reload ->
// kiểm lại stamp sau reload. Không còn đường bộ cài NSIS.
// Đối chứng âm: các test "web-update-available" / "migration-required" /
// "thiếu jsVersion -> throw" đều FAIL trên code cũ (code cũ trả status
// "web" hoặc chạy installer qua cầu, và so version APK 1346 nên luôn ra
// "mới nhất" giả trên web).

const platformOS = vi.hoisted(() => ({ current: "web" }));
const buildVersion = vi.hoisted(() => ({ current: "16" }));
const updatesMocks = vi.hoisted(() => ({
  isEnabled: true,
  checkForUpdateAsync: vi.fn(async () => ({ isAvailable: false })),
  fetchUpdateAsync: vi.fn(async () => {}),
  reloadAsync: vi.fn(async () => {}),
}));

vi.mock("react-native", () => ({
  Platform: { get OS() { return platformOS.current; } },
}));
vi.mock("expo-updates", () => updatesMocks);
vi.mock("expo-application", () => ({
  get nativeBuildVersion() { return buildVersion.current; },
}));

import {
  APP_CODE_VERSION,
  applyWebOtaUpdate,
  checkPendingWebUpdate,
  checkWebJsVersion,
  isNewerJsVersion,
  normalizeServerVersion,
  performAutomaticUpdate,
  PENDING_WEB_UPDATE_KEY,
} from "@/lib/app-updates";

const MANIFEST_BASE = {
  version: "2026.12.08.1346",
  display: "1.0.0 (VC16)",
  url: "https://expo.dev/artifacts/eas/NOXV8u4wUo_YO6aysrtUmtmpTqBp0lhkgHmrYC8WNPM.apk",
  versionCode: 16,
  size: 54809318,
  sha256: "c4e844eef88587d0f3f3e0f5981ad8f65676470bb0f324a25940edde648cae73",
  windowsVersionCode: 42,
  windowsUrl: "https://github.com/quychh123/tiemmay-server-moi/releases/download/windows-vc42/TiemMay-Windows-VC42-Setup.exe",
  windowsSize: 116739084,
  windowsSha256: "42194c6d1a2c205d3685153d53386e7bcd2b242f3d2e2577b1ec04ff55814d2b",
};

function makeStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => {
      m.set(k, v);
    },
    removeItem: (k: string) => {
      m.delete(k);
    },
    _map: m,
  };
}

function setWindow(opts: { href?: string; storage?: ReturnType<typeof makeStorage>; hqUpdate?: unknown } = {}) {
  const storage = opts.storage ?? makeStorage();
  const reload = vi.fn();
  (globalThis as unknown as { window: unknown }).window = {
    location: {
      origin: "https://tiemmay-web.onrender.com",
      href: opts.href ?? "https://tiemmay-web.onrender.com/",
      reload,
    },
    sessionStorage: storage,
    ...(opts.hqUpdate ? { hqUpdate: opts.hqUpdate } : {}),
  };
  return { storage, reload };
}

/** Mock fetch cho endpoint version: trả manifest cho /api/tiemmay/version. */
function mockFetchVersion(manifest: Record<string, unknown>, status = 200) {
  globalThis.fetch = vi.fn(async (url: unknown) => {
    if (String(url).includes("/api/tiemmay/version")) {
      return { ok: status >= 200 && status < 300, status, json: async () => manifest };
    }
    throw new Error(`unexpected fetch: ${String(url)}`);
  }) as unknown as typeof fetch;
}

const INDEX_HTML =
  '<!DOCTYPE html><html><head>' +
  '<link rel="preload" href="/_expo/static/js/web/index-aaa111.js" as="script"/>' +
  '<link rel="preload" href="/_expo/static/js/web/__common-bbb222.js" as="script"/>' +
  '<link rel="preload" href="/_expo/static/css/web-ccc333.css" as="style"/>' +
  "</head><body></body></html>";

/** Mock fetch cho applyWebOtaUpdate: index + asset. assetOk=false để giả lỗi tải. */
function mockFetchWeb(opts: { indexHtml?: string; assetOk?: boolean; indexOk?: boolean } = {}) {
  const indexHtml = opts.indexHtml ?? INDEX_HTML;
  const assetOk = opts.assetOk ?? true;
  const indexOk = opts.indexOk ?? true;
  globalThis.fetch = vi.fn(async (url: unknown) => {
    const u = String(url);
    if (u === "https://tiemmay-web.onrender.com/") {
      return {
        ok: indexOk,
        status: indexOk ? 200 : 500,
        text: async () => indexHtml,
      };
    }
    if (u.includes("/_expo/static/")) {
      return {
        ok: assetOk,
        status: assetOk ? 200 : 404,
        arrayBuffer: async () => new ArrayBuffer(8),
      };
    }
    throw new Error(`unexpected fetch: ${u}`);
  }) as unknown as typeof fetch;
}

beforeEach(() => {
  vi.clearAllMocks();
  platformOS.current = "web";
  buildVersion.current = "16";
  updatesMocks.isEnabled = true;
  updatesMocks.checkForUpdateAsync.mockResolvedValue({ isAvailable: false });
  delete (globalThis as unknown as { window?: unknown }).window;
  // Mặc định fetch throw để test nào quên mock thì lỗi rõ, không ra mạng thật.
  globalThis.fetch = vi.fn(async () => {
    throw new TypeError("fetch not mocked in this test");
  }) as unknown as typeof fetch;
});

describe("isNewerJsVersion — chỉ so stamp JS, không so version APK", () => {
  it("jsVersion mới hơn stamp đang chạy -> true", () => {
    expect(isNewerJsVersion("2026.12.12.1700", APP_CODE_VERSION)).toBe(true);
  });
  it("jsVersion bằng stamp đang chạy -> false", () => {
    expect(isNewerJsVersion(APP_CODE_VERSION, APP_CODE_VERSION)).toBe(false);
  });
  it("jsVersion cũ hơn -> false", () => {
    expect(isNewerJsVersion("2026.12.12.1507", APP_CODE_VERSION)).toBe(false);
  });
  it("thiếu jsVersion -> false (không tự đoán)", () => {
    expect(isNewerJsVersion(null, APP_CODE_VERSION)).toBe(false);
    expect(isNewerJsVersion("", APP_CODE_VERSION)).toBe(false);
    expect(isNewerJsVersion(undefined, APP_CODE_VERSION)).toBe(false);
  });
  it("version APK 1346 KHÔNG làm mới hơn stamp 1604 (bẫy cũ)", () => {
    expect(isNewerJsVersion("2026.12.08.1346", APP_CODE_VERSION)).toBe(false);
  });
});

describe("normalizeServerVersion — giữ jsVersion", () => {
  it("manifest có jsVersion -> giữ nguyên", () => {
    const s = normalizeServerVersion({ ...MANIFEST_BASE, jsVersion: "2026.12.12.1700" });
    expect(s.jsVersion).toBe("2026.12.12.1700");
  });
  it("manifest không có jsVersion -> null", () => {
    const s = normalizeServerVersion({ ...MANIFEST_BASE });
    expect(s.jsVersion).toBe(null);
  });
});

describe("checkWebJsVersion — kiểm stamp JS từ máy chủ", () => {
  it("jsVersion mới hơn -> {newer:true}", async () => {
    mockFetchVersion({ ...MANIFEST_BASE, jsVersion: "2026.12.12.1700" });
    const r = await checkWebJsVersion();
    expect(r.newer).toBe(true);
    expect(r.server.jsVersion).toBe("2026.12.12.1700");
  });
  it("jsVersion bằng stamp đang chạy -> {newer:false}", async () => {
    mockFetchVersion({ ...MANIFEST_BASE, jsVersion: APP_CODE_VERSION });
    const r = await checkWebJsVersion();
    expect(r.newer).toBe(false);
  });
  it("thiếu jsVersion -> THROW câu tiếng Việt (không báo sai 'mới nhất')", async () => {
    mockFetchVersion({ ...MANIFEST_BASE });
    await expect(checkWebJsVersion()).rejects.toThrow(/chưa công bố phiên bản web mới/);
  });
  it("máy chủ 503 -> throw câu tiếng Việt", async () => {
    mockFetchVersion({}, 503);
    await expect(checkWebJsVersion()).rejects.toThrow(/Máy chủ chưa có thông tin bản mới/);
  });
  it("mất mạng -> throw câu tiếng Việt, không mã thô", async () => {
    globalThis.fetch = vi.fn(async () => {
      throw new TypeError("Network request failed");
    }) as unknown as typeof fetch;
    await expect(checkWebJsVersion()).rejects.toThrow(/Không có mạng/);
  });
});

describe("performAutomaticUpdate — nhánh web-OTA", () => {
  it("web, không cầu, jsVersion mới -> 'web-update-available'", async () => {
    mockFetchVersion({ ...MANIFEST_BASE, jsVersion: "2026.12.12.1700" });
    const r = await performAutomaticUpdate();
    expect(r.status).toBe("web-update-available");
  });
  it("web, không cầu, jsVersion bằng stamp -> 'up-to-date'", async () => {
    mockFetchVersion({ ...MANIFEST_BASE, jsVersion: APP_CODE_VERSION });
    const r = await performAutomaticUpdate();
    expect(r.status).toBe("up-to-date");
  });
  it("web + cầu vỏ cũ -> 'windows-migration-required', KHÔNG gọi install/fetch", async () => {
    const bridge = {
      check: vi.fn(async () => ({ ok: true, manifest: { ...MANIFEST_BASE } })),
      install: vi.fn(async () => ({ ok: true })),
      cancel: vi.fn(async () => ({ ok: true })),
      getVersionCode: vi.fn(async () => ({ ok: true, versionCode: 42 })),
      onProgress: vi.fn(() => {}),
    };
    setWindow({ hqUpdate: bridge });
    const r = await performAutomaticUpdate();
    expect(r).toEqual({ status: "windows-migration-required" });
    expect(bridge.install).not.toHaveBeenCalled();
    expect(bridge.check).not.toHaveBeenCalled();
  });
  it("android + OTA có -> 'updated', KHÔNG gọi fetch version (Android không đổi)", async () => {
    platformOS.current = "android";
    updatesMocks.checkForUpdateAsync.mockResolvedValue({ isAvailable: true });
    const fetchSpy = globalThis.fetch;
    const r = await performAutomaticUpdate();
    expect(r).toEqual({ status: "updated" });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(updatesMocks.fetchUpdateAsync).toHaveBeenCalledTimes(1);
  });
});

describe("applyWebOtaUpdate — tải trước bundle mới rồi reload", () => {
  it("index + asset tải được -> ghi cờ chờ + reload 1 lần", async () => {
    const { storage, reload } = setWindow();
    mockFetchWeb();
    const server = normalizeServerVersion({ ...MANIFEST_BASE, jsVersion: "2026.12.12.1700" });
    const r = await applyWebOtaUpdate(server);
    expect(r).toBe("reloading");
    expect(reload).toHaveBeenCalledTimes(1);
    const flag = JSON.parse(storage._map.get(PENDING_WEB_UPDATE_KEY) ?? "{}") as { target?: unknown };
    expect(flag.target).toBe("2026.12.12.1700");
  });
  it("index tải lỗi -> throw, KHÔNG reload, KHÔNG ghi cờ (giữ nguyên bản đang chạy)", async () => {
    const { storage, reload } = setWindow();
    mockFetchWeb({ indexOk: false });
    const server = normalizeServerVersion({ ...MANIFEST_BASE, jsVersion: "2026.12.12.1700" });
    await expect(applyWebOtaUpdate(server)).rejects.toThrow(/HTTP 500/);
    expect(reload).not.toHaveBeenCalled();
    expect(storage._map.has(PENDING_WEB_UPDATE_KEY)).toBe(false);
  });
  it("1 asset tải lỗi -> throw, KHÔNG reload, KHÔNG ghi cờ", async () => {
    const { storage, reload } = setWindow();
    mockFetchWeb({ assetOk: false });
    const server = normalizeServerVersion({ ...MANIFEST_BASE, jsVersion: "2026.12.12.1700" });
    await expect(applyWebOtaUpdate(server)).rejects.toThrow(/HTTP 404/);
    expect(reload).not.toHaveBeenCalled();
    expect(storage._map.has(PENDING_WEB_UPDATE_KEY)).toBe(false);
  });
  it("index không có asset nào -> throw, KHÔNG reload", async () => {
    const { reload } = setWindow();
    mockFetchWeb({ indexHtml: "<!DOCTYPE html><html><head></head><body></body></html>" });
    const server = normalizeServerVersion({ ...MANIFEST_BASE, jsVersion: "2026.12.12.1700" });
    await expect(applyWebOtaUpdate(server)).rejects.toThrow(/Không đọc được danh sách file bản mới/);
    expect(reload).not.toHaveBeenCalled();
  });
  it("thiếu jsVersion -> throw trước khi fetch, KHÔNG reload", async () => {
    const { reload } = setWindow();
    const fetchSpy = vi.fn(async () => {
      throw new Error("must not fetch");
    });
    globalThis.fetch = fetchSpy as unknown as typeof fetch;
    const server = normalizeServerVersion({ ...MANIFEST_BASE });
    await expect(applyWebOtaUpdate(server)).rejects.toThrow(/không có số phiên bản web/);
    expect(reload).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe("checkPendingWebUpdate — kiểm lại sau reload", () => {
  it("cờ chờ + stamp đang chạy == đích -> 'updated', cờ bị xóa (chỉ báo 1 lần)", async () => {
    const { storage } = setWindow();
    storage.setItem(PENDING_WEB_UPDATE_KEY, JSON.stringify({ target: APP_CODE_VERSION, at: Date.now() }));
    expect(checkPendingWebUpdate()).toEqual({ status: "updated", version: APP_CODE_VERSION });
    expect(checkPendingWebUpdate()).toEqual({ status: "none" });
    expect(storage._map.has(PENDING_WEB_UPDATE_KEY)).toBe(false);
  });
  it("cờ chờ + stamp đang chạy cũ hơn đích -> 'not-applied'", async () => {
    const { storage } = setWindow();
    storage.setItem(PENDING_WEB_UPDATE_KEY, JSON.stringify({ target: "2026.12.12.9999", at: Date.now() }));
    expect(checkPendingWebUpdate()).toEqual({ status: "not-applied", version: "2026.12.12.9999" });
  });
  it("không có cờ -> 'none'", async () => {
    setWindow();
    expect(checkPendingWebUpdate()).toEqual({ status: "none" });
  });
  it("cờ hỏng (JSON sai) -> 'none', không throw", async () => {
    const { storage } = setWindow();
    storage.setItem(PENDING_WEB_UPDATE_KEY, "not-json{{{");
    expect(checkPendingWebUpdate()).toEqual({ status: "none" });
  });
});
