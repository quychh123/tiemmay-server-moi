import { beforeEach, describe, expect, it, vi } from "vitest";

// Test Windows (11/12, sửa lỗi nút "Cập nhật" Windows kẹt ở "Đang tải bản
// mới..."): timeout/%/hủy + map lỗi tiếng Việt + decideWindowsUpdatePath.
// Chạy trên cầu hqUpdate mock (Platform web + window.hqUpdate) — không cần
// Electron thật. Đối chứng âm: file này phải FAIL trên code cũ (xem
// BAO-CAO-BUILDER.md) vì code cũ (1) throw khi hủy thay vì trả status,
// (2) không gọi onProgress bao giờ, (3) map mọi lỗi tải về 1 câu chung.

const platformOS = vi.hoisted(() => ({ current: "web" }));
const buildVersion = vi.hoisted(() => ({ current: "15" }));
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
  decideWindowsUpdatePath,
  performAutomaticUpdate,
  performWindowsUpdate,
  windowsUpdateErrorMessage,
  type WindowsUpdateBridge,
} from "@/lib/app-updates";

const MANIFEST_WIN = {
  version: "2026.12.11.1512",
  display: "1.0.0 (VC16)",
  url: "https://example.com/app.apk",
  versionCode: 16,
  size: 55204354,
  sha256: "abc",
  windowsVersionCode: 37,
  windowsUrl: "https://example.com/TiemMay-Windows-VC37-Setup.exe",
  windowsSize: 116650057,
  windowsSha256: "def",
};

function mockFetchJson(status: number, body: Record<string, unknown>) {
  globalThis.fetch = vi.fn(async () => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  })) as unknown as typeof fetch;
}

type BridgeMock = WindowsUpdateBridge & {
  _listeners: Array<(p: { received: number; total: number | null }) => void>;
  _emit: (p: { received: number; total: number | null }) => void;
};

function makeBridge(overrides: Partial<WindowsUpdateBridge> = {}): BridgeMock {
  const listeners: Array<(p: { received: number; total: number | null }) => void> = [];
  const bridge = {
    check: vi.fn(async () => ({ ok: true, manifest: MANIFEST_WIN as unknown as Record<string, unknown> })),
    install: vi.fn(async () => ({ ok: true })),
    cancel: vi.fn(async () => ({ ok: true })),
    getVersionCode: vi.fn(async () => ({ ok: true, versionCode: 36 })),
    onProgress: vi.fn((cb: (p: { received: number; total: number | null }) => void) => {
      listeners.push(cb);
    }),
    offProgress: vi.fn((cb: (p: { received: number; total: number | null }) => void) => {
      const i = listeners.indexOf(cb);
      if (i >= 0) listeners.splice(i, 1);
    }),
    _listeners: listeners,
    _emit: (p: { received: number; total: number | null }) => {
      for (const cb of [...listeners]) cb(p);
    },
    ...overrides,
  } as unknown as BridgeMock;
  return bridge;
}

function setBridge(bridge: WindowsUpdateBridge) {
  (globalThis as unknown as { window: unknown }).window = { hqUpdate: bridge };
}

beforeEach(() => {
  vi.clearAllMocks();
  platformOS.current = "web";
  delete (globalThis as unknown as { window?: unknown }).window;
});

describe("decideWindowsUpdatePath — còn đủ (hồi quy, không đổi luật)", () => {
  it("windowsVersionCode lớn hơn đã cài -> windows-update", () => {
    expect(
      decideWindowsUpdatePath({
        server: { version: "2026.12.11.1512", windowsVersionCode: 37 },
        installedVersionCode: 36,
      }),
    ).toBe("windows-update");
  });
  it("bằng nhau -> up-to-date (không so versionCode Android)", () => {
    expect(
      decideWindowsUpdatePath({
        server: { version: "2026.12.11.1512", windowsVersionCode: 36 },
        installedVersionCode: 36,
      }),
    ).toBe("up-to-date");
  });
  it("thiếu windowsVersionCode -> unavailable", () => {
    expect(
      decideWindowsUpdatePath({
        server: { version: "2026.12.11.1512", windowsVersionCode: null },
        installedVersionCode: 36,
      }),
    ).toBe("unavailable");
  });
  it("vỏ cũ không báo được VC đã cài -> unavailable", () => {
    expect(
      decideWindowsUpdatePath({
        server: { version: "2026.12.11.1512", windowsVersionCode: 37 },
        installedVersionCode: null,
      }),
    ).toBe("unavailable");
  });
});

describe("windowsUpdateErrorMessage — mọi lỗi thành câu tiếng Việt, không mã thô", () => {
  it.each([
    ["timeout", /Mạng chậm hoặc bị ngắt/],
    ["size", /không đúng dung lượng/],
    ["sha256", /không khớp mã kiểm tra/],
    ["launch", /Không chạy được bộ cài đặt/],
    ["download", /Không tải được bản cập nhật Windows/],
    ["bad-url", /Không tải được bản cập nhật Windows/],
    [undefined, /Không tải được bản cập nhật Windows/],
  ])("reason %s -> câu tiếng Việt", (reason, re) => {
    const msg = windowsUpdateErrorMessage(reason);
    expect(msg).toMatch(re);
    expect(msg).not.toMatch(/timeout|sha256|bad-url/i);
  });
});

describe("performWindowsUpdate — cầu hqUpdate mock", () => {
  it("có bản mới + install ok -> windows-updating, phase checking -> downloading", async () => {
    const bridge = makeBridge();
    setBridge(bridge);
    const phases: string[] = [];
    const r = await performWindowsUpdate((p) => phases.push(p));
    expect(r.status).toBe("windows-updating");
    expect(phases).toEqual(["checking", "downloading"]);
    expect(bridge.install).toHaveBeenCalledWith(
      "https://example.com/TiemMay-Windows-VC37-Setup.exe",
      116650057,
      "def",
    );
  });

  it("đã mới nhất -> up-to-date, không gọi install", async () => {
    const bridge = makeBridge({
      getVersionCode: vi.fn(async () => ({ ok: true, versionCode: 37 })),
    });
    setBridge(bridge);
    const r = await performWindowsUpdate();
    expect(r.status).toBe("up-to-date");
    expect(bridge.install).not.toHaveBeenCalled();
  });

  it("check timeout -> throw câu tiếng Việt về hết thời gian chờ (không mã thô)", async () => {
    const bridge = makeBridge({
      check: vi.fn(async () => ({ ok: false, reason: "timeout" })),
    });
    setBridge(bridge);
    await expect(performWindowsUpdate()).rejects.toThrow(/Hết thời gian chờ máy chủ khi kiểm tra/);
    expect(bridge.install).not.toHaveBeenCalled();
  });

  it("check unreachable -> throw câu chung kiểm tra, không mã thô", async () => {
    const bridge = makeBridge({
      check: vi.fn(async () => ({ ok: false, reason: "unreachable" })),
    });
    setBridge(bridge);
    await expect(performWindowsUpdate()).rejects.toThrow(/Không kiểm tra được bản cập nhật Windows/);
  });

  it("install timeout -> throw 'Mạng chậm hoặc bị ngắt...', nút về được Cập nhật", async () => {
    const bridge = makeBridge({
      install: vi.fn(async () => ({ ok: false, reason: "timeout" })),
    });
    setBridge(bridge);
    await expect(performWindowsUpdate()).rejects.toThrow(/Mạng chậm hoặc bị ngắt khi tải bản mới/);
  });

  it("install size/sha256/launch/download -> throw đúng câu tiếng Việt từng loại", async () => {
    for (const [reason, re] of [
      ["size", /không đúng dung lượng/],
      ["sha256", /không khớp mã kiểm tra/],
      ["launch", /Không chạy được bộ cài đặt/],
      ["download", /Không tải được bản cập nhật Windows/],
    ] as const) {
      const bridge = makeBridge({
        install: vi.fn(async () => ({ ok: false, reason })),
      });
      setBridge(bridge);
      await expect(performWindowsUpdate()).rejects.toThrow(re);
    }
  });

  it("HỦY LÀ HÀNH ĐỘNG CỦA USER, KHÔNG PHẢI LỖI: install cancelled -> {status:'windows-cancelled'}, KHÔNG throw", async () => {
    const bridge = makeBridge({
      install: vi.fn(async () => ({ ok: false, reason: "cancelled" })),
    });
    setBridge(bridge);
    const r = await performWindowsUpdate();
    expect(r).toEqual({ status: "windows-cancelled" });
  });

  it("HIỆN %/MB: đăng ký onProgress trước install, nhận tiến độ, gỡ listener sau khi xong", async () => {
    const bridge = makeBridge({
      install: vi.fn(async () => {
        bridge._emit({ received: 52428800, total: 116650057 });
        bridge._emit({ received: 116650057, total: 116650057 });
        return { ok: true };
      }),
    });
    setBridge(bridge);
    const seen: Array<{ received: number; total: number | null }> = [];
    const r = await performWindowsUpdate(undefined, (p) => seen.push(p));
    expect(r.status).toBe("windows-updating");
    expect(bridge.onProgress).toHaveBeenCalledTimes(1);
    expect(seen).toEqual([
      { received: 52428800, total: 116650057 },
      { received: 116650057, total: 116650057 },
    ]);
    // Listener đã gỡ: emit thêm không tới được onProgress nữa.
    expect(bridge.offProgress).toHaveBeenCalledTimes(1);
    expect(bridge._listeners).toHaveLength(0);
    bridge._emit({ received: 1, total: 116650057 });
    expect(seen).toHaveLength(2);
  });

  it("gỡ listener cả khi install lỗi (finally), không rò listener qua nhiều lần bấm", async () => {
    const bridge = makeBridge({
      install: vi.fn(async () => ({ ok: false, reason: "download" })),
    });
    setBridge(bridge);
    await expect(performWindowsUpdate(undefined, () => {})).rejects.toThrow();
    expect(bridge.offProgress).toHaveBeenCalledTimes(1);
    expect(bridge._listeners).toHaveLength(0);
  });

  it("vỏ cũ không có offProgress -> không crash (optional)", async () => {
    const bridge = makeBridge();
    delete (bridge as unknown as { offProgress?: unknown }).offProgress;
    setBridge(bridge);
    const r = await performWindowsUpdate(undefined, () => {});
    expect(r.status).toBe("windows-updating");
  });

  it("manifest không có windowsUrl -> rơi về đường web (không đoán)", async () => {
    const bridge = makeBridge({
      check: vi.fn(async () => ({
        ok: true,
        manifest: { ...MANIFEST_WIN, windowsUrl: null } as unknown as Record<string, unknown>,
      })),
    });
    setBridge(bridge);
    mockFetchJson(200, { ...MANIFEST_WIN, version: "2026.12.12.0800" });
    const r = await performWindowsUpdate();
    expect(r.status).toBe("web");
    expect(bridge.install).not.toHaveBeenCalled();
  });
});

describe("performAutomaticUpdate — web + cầu Windows cũ: KHÔNG chạy installer nữa (Web-OTA 12/12)", () => {
  it("vỏ cũ còn cầu hqUpdate -> {status:'windows-migration-required'}, KHÔNG gọi install (không cài lại VC42)", async () => {
    const bridge = makeBridge({
      install: vi.fn(async () => ({ ok: false, reason: "cancelled" })),
    });
    setBridge(bridge);
    const r = await performAutomaticUpdate();
    expect(r).toEqual({ status: "windows-migration-required" });
    expect(bridge.install).not.toHaveBeenCalled();
    expect(bridge.check).not.toHaveBeenCalled();
  });
});
