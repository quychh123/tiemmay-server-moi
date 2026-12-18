import { beforeEach, describe, expect, it, vi } from "vitest";

// Android tự kiểm tra/nhận OTA như Windows (18/12): mở app sau PIN +
// quay lại foreground thì tự check EAS Updates nền, có bản mới tự tải,
// tải xong hiện banner tiếng Việt có nút Khởi động lại / Để sau —
// KHÔNG tự reload cắt giỏ/phiếu/PIN. Lỗi mạng/không update: im lặng.
// Mock cầu expo-updates NGHIÊM như thiết bị thật (luật 02/12): method
// gọi tách khỏi object cầu (this !== object mock) là throw, như
// WebView/Hermes native bridge — code phải gọi Updates.xxx() trên
// chính object, không destructure.
const platformOS = vi.hoisted(() => ({ current: "android" }));
const updatesMocks = vi.hoisted(() => {
  const m: Record<string, unknown> = {
    isEnabled: true,
    checkForUpdateAsync: vi.fn(async function (this: unknown) {
      if (this !== m) throw new Error("bridge method detached");
      return { isAvailable: false };
    }),
    fetchUpdateAsync: vi.fn(async function (this: unknown) {
      if (this !== m) throw new Error("bridge method detached");
      return { isNew: true };
    }),
    reloadAsync: vi.fn(async function (this: unknown) {
      if (this !== m) throw new Error("bridge method detached");
    }),
  };
  return m as {
    isEnabled: boolean;
    checkForUpdateAsync: ReturnType<typeof vi.fn>;
    fetchUpdateAsync: ReturnType<typeof vi.fn>;
    reloadAsync: ReturnType<typeof vi.fn>;
  };
});

vi.mock("react-native", () => ({
  Platform: { get OS() { return platformOS.current; } },
}));
vi.mock("expo-updates", () => updatesMocks);
vi.mock("expo-application", () => ({ nativeBuildVersion: "19" }));

import {
  AUTO_UPDATE_MIN_INTERVAL_MS,
  downloadAvailableExpoUpdate,
  hasPendingDownloadedUpdate,
  performAutomaticUpdate,
  reloadDownloadedExpoUpdate,
  resetAutoUpdateStateForTests,
  runAutoUpdateCheck,
} from "@/lib/app-updates";

function mockManifest(body: Record<string, unknown>) {
  globalThis.fetch = vi.fn(async () => ({
    ok: true,
    status: 200,
    json: async () => body,
  })) as unknown as typeof fetch;
}
const MANIFEST_SAME_VC = {
  version: "2026.12.18.1019",
  display: "1.0.0 (VC19)",
  versionCode: 19,
  jsVersion: "2026.12.18.1019",
};

beforeEach(() => {
  vi.clearAllMocks();
  platformOS.current = "android";
  updatesMocks.isEnabled = true;
  updatesMocks.checkForUpdateAsync.mockResolvedValue({ isAvailable: false });
  updatesMocks.fetchUpdateAsync.mockResolvedValue({ isNew: true });
  updatesMocks.reloadAsync.mockResolvedValue(undefined);
  resetAutoUpdateStateForTests();
});

describe("runAutoUpdateCheck — tự kiểm tra nền (R1/R2/R3/R5)", () => {
  it("có bản mới -> tự tải nền, KHÔNG tự reload, đánh dấu chờ khởi động lại", async () => {
    updatesMocks.checkForUpdateAsync.mockResolvedValue({ isAvailable: true });
    const r = await runAutoUpdateCheck({ now: 1_000_000 });
    expect(r.status).toBe("downloaded");
    expect(updatesMocks.checkForUpdateAsync).toHaveBeenCalledTimes(1);
    expect(updatesMocks.fetchUpdateAsync).toHaveBeenCalledTimes(1);
    expect(updatesMocks.reloadAsync).not.toHaveBeenCalled();
    expect(hasPendingDownloadedUpdate()).toBe(true);
  });

  it("đã tải xong rồi -> lần check sau báo downloaded ngay, không check/tải lại", async () => {
    updatesMocks.checkForUpdateAsync.mockResolvedValue({ isAvailable: true });
    await runAutoUpdateCheck({ now: 1_000_000 });
    const r = await runAutoUpdateCheck({ now: 1_000_000 + AUTO_UPDATE_MIN_INTERVAL_MS + 1 });
    expect(r.status).toBe("downloaded");
    expect(updatesMocks.checkForUpdateAsync).toHaveBeenCalledTimes(1);
    expect(updatesMocks.fetchUpdateAsync).toHaveBeenCalledTimes(1);
  });

  it("không có bản mới -> 'none' im lặng, không tải, không reload", async () => {
    const r = await runAutoUpdateCheck({ now: 1_000_000 });
    expect(r.status).toBe("none");
    expect(updatesMocks.fetchUpdateAsync).not.toHaveBeenCalled();
    expect(updatesMocks.reloadAsync).not.toHaveBeenCalled();
    expect(hasPendingDownloadedUpdate()).toBe(false);
  });

  it("lỗi mạng khi check -> 'error' im lặng (không throw), giữ bản cũ", async () => {
    updatesMocks.checkForUpdateAsync.mockRejectedValue(new Error("Network request failed"));
    const r = await runAutoUpdateCheck({ now: 1_000_000 });
    expect(r.status).toBe("error");
    expect(updatesMocks.fetchUpdateAsync).not.toHaveBeenCalled();
    expect(updatesMocks.reloadAsync).not.toHaveBeenCalled();
  });

  it("lỗi khi tải bản mới -> 'error' im lặng, không reload, không đánh dấu chờ", async () => {
    updatesMocks.checkForUpdateAsync.mockResolvedValue({ isAvailable: true });
    updatesMocks.fetchUpdateAsync.mockRejectedValue(new Error("Network request failed"));
    const r = await runAutoUpdateCheck({ now: 1_000_000 });
    expect(r.status).toBe("error");
    expect(updatesMocks.reloadAsync).not.toHaveBeenCalled();
    expect(hasPendingDownloadedUpdate()).toBe(false);
  });

  it("throttle foreground: check lại trong vài phút -> 'throttled', không gọi mạng; qua ngưỡng thì check lại", async () => {
    await runAutoUpdateCheck({ now: 1_000_000 });
    const r2 = await runAutoUpdateCheck({ now: 1_000_000 + 60_000 });
    expect(r2.status).toBe("throttled");
    expect(updatesMocks.checkForUpdateAsync).toHaveBeenCalledTimes(1);
    const r3 = await runAutoUpdateCheck({ now: 1_000_000 + AUTO_UPDATE_MIN_INTERVAL_MS + 1 });
    expect(r3.status).toBe("none");
    expect(updatesMocks.checkForUpdateAsync).toHaveBeenCalledTimes(2);
  });

  it("in-flight guard: 2 lần gọi chồng nhau chỉ check 1 lần, cùng kết quả", async () => {
    let resolveCheck: (v: { isAvailable: boolean }) => void = () => {};
    updatesMocks.checkForUpdateAsync.mockImplementation(
      () => new Promise((res) => { resolveCheck = res; }),
    );
    const p1 = runAutoUpdateCheck({ now: 1_000_000 });
    const p2 = runAutoUpdateCheck({ now: 1_000_000 + AUTO_UPDATE_MIN_INTERVAL_MS + 1 });
    resolveCheck({ isAvailable: false });
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1.status).toBe("none");
    expect(r2.status).toBe("none");
    expect(updatesMocks.checkForUpdateAsync).toHaveBeenCalledTimes(1);
  });

  it("web -> 'disabled' no-op an toàn, không gọi Updates (Windows giữ nguyên)", async () => {
    platformOS.current = "web";
    const r = await runAutoUpdateCheck({ now: 1_000_000 });
    expect(r.status).toBe("disabled");
    expect(updatesMocks.checkForUpdateAsync).not.toHaveBeenCalled();
  });

  it("Updates tắt/không khả dụng (isEnabled=false) -> 'disabled' im lặng, không throw", async () => {
    updatesMocks.isEnabled = false;
    const r = await runAutoUpdateCheck({ now: 1_000_000 });
    expect(r.status).toBe("disabled");
    expect(updatesMocks.checkForUpdateAsync).not.toHaveBeenCalled();
  });

  it("check trả kết quả lạ (không có isAvailable, không throw) -> 'error' im lặng, không báo mới nhất giả", async () => {
    updatesMocks.checkForUpdateAsync.mockResolvedValue(undefined);
    const r = await runAutoUpdateCheck({ now: 1_000_000 });
    expect(r.status).toBe("error");
    expect(updatesMocks.fetchUpdateAsync).not.toHaveBeenCalled();
  });
});

describe("downloadAvailableExpoUpdate / reloadDownloadedExpoUpdate — helper chung auto + thủ công (R3/R6)", () => {
  it("có bản mới -> tải xong trả 'downloaded', chưa reload; reload chỉ khi gọi riêng", async () => {
    updatesMocks.checkForUpdateAsync.mockResolvedValue({ isAvailable: true });
    expect(await downloadAvailableExpoUpdate()).toBe("downloaded");
    expect(updatesMocks.reloadAsync).not.toHaveBeenCalled();
    await reloadDownloadedExpoUpdate();
    expect(updatesMocks.reloadAsync).toHaveBeenCalledTimes(1);
  });

  it("in-flight guard ở helper chung: auto + thủ công gọi chồng chỉ check/tải 1 lần", async () => {
    let resolveCheck: (v: { isAvailable: boolean }) => void = () => {};
    updatesMocks.checkForUpdateAsync.mockImplementation(
      () => new Promise((res) => { resolveCheck = res; }),
    );
    const p1 = downloadAvailableExpoUpdate();
    const p2 = downloadAvailableExpoUpdate();
    resolveCheck({ isAvailable: true });
    expect(await p1).toBe("downloaded");
    expect(await p2).toBe("downloaded");
    expect(updatesMocks.checkForUpdateAsync).toHaveBeenCalledTimes(1);
    expect(updatesMocks.fetchUpdateAsync).toHaveBeenCalledTimes(1);
  });

  it("sau 'disabled' đồng bộ, lần gọi sau vẫn check thật (in-flight không kẹt)", async () => {
    platformOS.current = "web";
    expect(await downloadAvailableExpoUpdate()).toBe("disabled");
    platformOS.current = "android";
    updatesMocks.checkForUpdateAsync.mockResolvedValue({ isAvailable: true });
    expect(await downloadAvailableExpoUpdate()).toBe("downloaded");
    expect(updatesMocks.checkForUpdateAsync).toHaveBeenCalledTimes(1);
  });

  it("không bản mới -> 'none'; web/tắt -> 'disabled'", async () => {
    expect(await downloadAvailableExpoUpdate()).toBe("none");
    platformOS.current = "web";
    expect(await downloadAvailableExpoUpdate()).toBe("disabled");
    platformOS.current = "android";
    updatesMocks.isEnabled = false;
    expect(await downloadAvailableExpoUpdate()).toBe("disabled");
  });
});

describe("performAutomaticUpdate — nút thủ công Hệ thống→Cập nhật vẫn còn, chung logic (R6)", () => {
  it("đã tải nền + bấm Để sau, sau đó bấm Cập nhật thủ công -> reload áp bản đã tải, không check lại", async () => {
    updatesMocks.checkForUpdateAsync.mockResolvedValue({ isAvailable: true });
    await runAutoUpdateCheck({ now: 1_000_000 });
    expect(updatesMocks.reloadAsync).not.toHaveBeenCalled();
    const r = await performAutomaticUpdate();
    expect(r.status).toBe("updated");
    expect(updatesMocks.checkForUpdateAsync).toHaveBeenCalledTimes(1);
    expect(updatesMocks.reloadAsync).toHaveBeenCalledTimes(1);
  });

  it("LỖ HỔNG CŨ: Updates không khả dụng (isEnabled=false, không throw) + manifest cùng VC -> THROW tiếng Việt, không báo 'mới nhất' giả", async () => {
    updatesMocks.isEnabled = false;
    mockManifest(MANIFEST_SAME_VC);
    await expect(performAutomaticUpdate()).rejects.toThrow(/Không kiểm tra được bản cập nhật/);
  });

  it("check trả kết quả lạ + manifest cùng VC -> THROW tiếng Việt, không báo 'mới nhất' giả", async () => {
    updatesMocks.checkForUpdateAsync.mockResolvedValue(undefined);
    mockManifest(MANIFEST_SAME_VC);
    await expect(performAutomaticUpdate()).rejects.toThrow(/Không kiểm tra được bản cập nhật/);
  });

  it("không OTA + manifest cùng VC -> 'up-to-date' như cũ", async () => {
    mockManifest(MANIFEST_SAME_VC);
    const r = await performAutomaticUpdate();
    expect(r.status).toBe("up-to-date");
  });
});

describe("giao diện banner + điểm mount an toàn (R1/R2/R4, assert mã nguồn)", () => {
  it("banner: mount sau PIN (trong gate nhánh app), foreground AppState, nút Khởi động lại/Để sau, không Alert chặn, không tự reload", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const banner = fs.readFileSync(path.resolve(__dirname, "../components/auto-update-banner.tsx"), "utf8");
    const gate = fs.readFileSync(path.resolve(__dirname, "../components/internal-auth-gate.tsx"), "utf8");
    expect(banner).toContain("runAutoUpdateCheck");
    expect(banner).toContain("AppState");
    expect(banner).toContain("Đã có bản cập nhật mới");
    expect(banner).toContain("Khởi động lại");
    expect(banner).toContain("Để sau");
    expect(banner).toContain("reloadDownloadedExpoUpdate");
    expect(banner).not.toContain("Alert.alert");
    expect(banner).not.toContain("<Modal");
    expect(banner).not.toMatch(/import\s*\{[^}]*\b(Alert|Modal)\b[^}]*\}\s*from\s*"react-native"/);
    // Mount trong nhánh đã mở khóa của gate (sau PIN), không mount ở layout/PIN.
    const appBranch = gate.indexOf('user && !locked && view === "app"');
    const mount = gate.indexOf("<AutoUpdateBanner");
    expect(appBranch).toBeGreaterThan(-1);
    expect(mount).toBeGreaterThan(appBranch);
  });

  it("không native module mới: chỉ expo-updates đã có sẵn; checkAutomatically giữ NEVER (JS tự check có kiểm soát, native không áp lén trước PIN)", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../package.json"), "utf8"));
    expect(pkg.dependencies["expo-updates"]).toBeTruthy();
    const cfg = fs.readFileSync(path.resolve(__dirname, "../app.config.ts"), "utf8");
    expect(cfg).toContain('"expo-updates"');
    expect(cfg).toContain('checkAutomatically: "NEVER"');
    const lib = fs.readFileSync(path.resolve(__dirname, "../lib/app-updates.ts"), "utf8");
    // Không destructure method cầu native (luật bridge 02/12).
    expect(lib).not.toMatch(/const\s*\{[^}]*\}\s*=\s*Updates/);
    expect(lib).toContain("Updates.checkForUpdateAsync()");
    expect(lib).toContain("Updates.fetchUpdateAsync()");
    expect(lib).toContain("Updates.reloadAsync()");
  });
});
