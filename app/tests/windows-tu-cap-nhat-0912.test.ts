import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Windows tự cập nhật trong app (09/12 — anh chốt "update 2 bản"):
// bấm Cập nhật trên Windows -> cầu Electron (window.hqUpdate, preload.js)
// kiểm tra manifest (cùng nguồn với OTA Android) -> có bản Windows mới
// thì vỏ tự tải Setup.exe + cài lặng lẽ (/S) + tự mở lại bản mới.
// Probe FAIL trên code cũ (không có decideWindowsUpdatePath /
// performWindowsUpdate / cầu hqUpdate), PASS trên code mới.

const platformOS = vi.hoisted(() => ({ current: "web" }));
const buildVersion = vi.hoisted(() => ({ current: "16" }));

vi.mock("react-native", () => ({
  Platform: { get OS() { return platformOS.current; } },
}));

vi.mock("expo-updates", () => ({
  isEnabled: false,
  checkForUpdateAsync: vi.fn(async () => ({ isAvailable: false })),
  fetchUpdateAsync: vi.fn(async () => {}),
  reloadAsync: vi.fn(async () => {}),
}));

vi.mock("expo-application", () => ({
  get nativeBuildVersion() { return buildVersion.current; },
}));

import {
  APP_CODE_VERSION,
  decideWindowsUpdatePath,
  getWindowsUpdateBridge,
  isWindowsElectron,
  normalizeServerVersion,
  performAutomaticUpdate,
  performWindowsUpdate,
} from "@/lib/app-updates";

const MANIFEST_WIN24 = {
  version: "2026.12.08.1346",
  display: "1.0.0 (VC16)",
  notes: "Bản Windows VC24.",
  url: "https://expo.dev/artifacts/eas/NOXV8u4wUo_YO6aysrtUmtmpTqBp0lhkgHmrYC8WNPM.apk",
  versionCode: 16,
  size: 54809318,
  sha256: "c4e844eef88587d0f3f3e0f5981ad8f65676470bb0f324a25940edde648cae73",
  windowsVersionCode: 24,
  windowsUrl: "https://github.com/quychh123/tiemmay-server-moi/releases/download/windows-vc24/TiemMay-Windows-VC24-Setup.exe",
  windowsSize: 116582156,
  windowsSha256: "0f7324b9b2589fb9acbe6aa70f05784323328f340e1c4fd2ccb0f9ae15d9ccb0",
};

function mockBridge(overrides: Record<string, unknown> = {}) {
  const bridge = {
    check: vi.fn(async () => ({ ok: true, manifest: { ...MANIFEST_WIN24 } })),
    install: vi.fn(async () => ({ ok: true })),
    cancel: vi.fn(async () => ({ ok: true })),
    getVersionCode: vi.fn(async () => ({ ok: true, versionCode: 23 })),
    onProgress: vi.fn(() => {}),
    ...overrides,
  };
  (globalThis as unknown as { window: unknown }).window = { hqUpdate: bridge };
  return bridge;
}

function mockFetchJson(status: number, body: Record<string, unknown>) {
  globalThis.fetch = vi.fn(async () => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  })) as unknown as typeof fetch;
}

beforeEach(() => {
  vi.clearAllMocks();
  platformOS.current = "web";
  buildVersion.current = "16";
});

afterEach(() => {
  delete (globalThis as unknown as { window?: unknown }).window;
});

describe("decideWindowsUpdatePath — so bằng windowsVersionCode RIÊNG, không so chéo VC Android", () => {
  const server = normalizeServerVersion(MANIFEST_WIN24 as unknown as Record<string, unknown>);
  it("windows 24 > đã cài 23 -> windows-update", () => {
    expect(decideWindowsUpdatePath({ server, installedVersionCode: 23 })).toBe("windows-update");
  });
  it("windows 24 == đã cài 24 -> up-to-date (dù versionCode Android 16 khác)", () => {
    expect(decideWindowsUpdatePath({ server, installedVersionCode: 24 })).toBe("up-to-date");
  });
  it("windows 24 < đã cài 25 -> up-to-date", () => {
    expect(decideWindowsUpdatePath({ server, installedVersionCode: 25 })).toBe("up-to-date");
  });
  it("manifest không có windowsVersionCode -> unavailable (không tự đoán)", () => {
    const noWin = normalizeServerVersion({ ...MANIFEST_WIN24, windowsVersionCode: null } as unknown as Record<string, unknown>);
    expect(decideWindowsUpdatePath({ server: noWin, installedVersionCode: 23 })).toBe("unavailable");
  });
  it("vỏ cũ không báo được VC đã cài (null) -> unavailable", () => {
    expect(decideWindowsUpdatePath({ server, installedVersionCode: null })).toBe("unavailable");
  });
  it("không có manifest -> unavailable", () => {
    expect(decideWindowsUpdatePath({ server: null, installedVersionCode: 23 })).toBe("unavailable");
  });
});

describe("isWindowsElectron / getWindowsUpdateBridge — chỉ có cầu trong vỏ Electron", () => {
  it("web thường (không có window.hqUpdate) -> false", () => {
    expect(getWindowsUpdateBridge()).toBeNull();
    expect(isWindowsElectron()).toBe(false);
  });
  it("web + window.hqUpdate đủ check/install -> true", () => {
    mockBridge();
    expect(getWindowsUpdateBridge()).not.toBeNull();
    expect(isWindowsElectron()).toBe(true);
  });
  it("android + có cầu -> false (cầu chỉ có nghĩa trên web/Electron)", () => {
    platformOS.current = "android";
    mockBridge();
    expect(isWindowsElectron()).toBe(false);
  });
});

describe("performWindowsUpdate — tự tải + cài lặng lẽ qua cầu", () => {
  it("VC23 đã cài + manifest Windows VC24 -> install(url, size, sha256) + 'windows-updating'", async () => {
    const bridge = mockBridge();
    const phases: string[] = [];
    const r = await performWindowsUpdate((p) => phases.push(p));
    expect(r.status).toBe("windows-updating");
    expect(bridge.check).toHaveBeenCalledTimes(1);
    expect(bridge.getVersionCode).toHaveBeenCalledTimes(1);
    expect(bridge.install).toHaveBeenCalledTimes(1);
    expect(bridge.install).toHaveBeenCalledWith(
      MANIFEST_WIN24.windowsUrl,
      MANIFEST_WIN24.windowsSize,
      MANIFEST_WIN24.windowsSha256,
    );
    expect(phases).toEqual(["checking", "downloading"]);
  });
  it("VC24 đã cài + manifest Windows VC24 -> 'up-to-date', KHÔNG gọi install", async () => {
    const bridge = mockBridge({ getVersionCode: vi.fn(async () => ({ ok: true, versionCode: 24 })) });
    const r = await performWindowsUpdate();
    expect(r.status).toBe("up-to-date");
    expect(bridge.install).not.toHaveBeenCalled();
  });
  it("cầu check lỗi -> throw câu tiếng Việt, không báo sai 'mới nhất'", async () => {
    mockBridge({ check: vi.fn(async () => ({ ok: false, reason: "unreachable" })) });
    await expect(performWindowsUpdate()).rejects.toThrow(/Không kiểm tra được bản cập nhật Windows/);
  });
  it("manifest không có windowsUrl -> rơi về đường web (fetch manifest, không install)", async () => {
    const bridge = mockBridge({
      check: vi.fn(async () => ({
        ok: true,
        manifest: { ...MANIFEST_WIN24, windowsVersionCode: 24, windowsUrl: null },
      })),
      getVersionCode: vi.fn(async () => ({ ok: true, versionCode: 23 })),
    });
    mockFetchJson(200, { ...MANIFEST_WIN24, version: "2026.12.09.0800" });
    const r = await performWindowsUpdate();
    expect(r.status).toBe("web");
    expect(bridge.install).not.toHaveBeenCalled();
  });
  it("install lỗi (download) -> throw câu tiếng Việt", async () => {
    mockBridge({ install: vi.fn(async () => ({ ok: false, reason: "download" })) });
    await expect(performWindowsUpdate()).rejects.toThrow(/Không tải được bản cập nhật Windows/);
  });
});

describe("performAutomaticUpdate — nhánh web KHÔNG đi qua cầu Windows nữa (Web-OTA 12/12)", () => {
  it("web + cầu (vỏ cũ) -> 'windows-migration-required', KHÔNG gọi install (không cài lại bản cũ)", async () => {
    const bridge = mockBridge();
    const r = await performAutomaticUpdate();
    expect(r.status).toBe("windows-migration-required");
    expect(bridge.install).not.toHaveBeenCalled();
    expect(bridge.check).not.toHaveBeenCalled();
  });
  it("web thường (không cầu) + jsVersion mới -> 'web-update-available'", async () => {
    mockFetchJson(200, { ...MANIFEST_WIN24, jsVersion: "2099.01.01.0000" });
    const r = await performAutomaticUpdate();
    expect(r.status).toBe("web-update-available");
    if (r.status === "web-update-available") expect(r.server.jsVersion).toBe("2099.01.01.0000");
  });
  it("web thường (không cầu) + jsVersion bằng stamp đang chạy -> 'up-to-date'", async () => {
    mockFetchJson(200, { ...MANIFEST_WIN24, jsVersion: APP_CODE_VERSION });
    const r = await performAutomaticUpdate();
    expect(r.status).toBe("up-to-date");
  });
});
