import { beforeEach, describe, expect, it, vi } from "vitest";

// --- Mock native modules (vi.mock hoist -> dùng vi.hoisted) ---------------
const platformOS = vi.hoisted(() => ({ current: "android" }));
// Máy build hiện tại là VC14 (EAS autoIncrement 13 -> 14); 2 test
// checkRenderAppVersion mô hình máy VC11 đã cài thì tự gán "11" trong test.
const buildVersion = vi.hoisted(() => ({ current: "14" }));
const authMocks = vi.hoisted(() => ({
  removeLocalSessionToken: vi.fn(async () => {}),
  clearLocalUserInfo: vi.fn(async () => {}),
  removeSessionToken: vi.fn(async () => {}),
  clearUserInfo: vi.fn(async () => {}),
}));
const updatesMocks = vi.hoisted(() => ({
  isEnabled: true,
  checkForUpdateAsync: vi.fn(async () => ({ isAvailable: false })),
  fetchUpdateAsync: vi.fn(async () => {}),
  reloadAsync: vi.fn(async () => {}),
}));
const fsMocks = vi.hoisted(() => ({
  cacheDirectory: "file:///cache/",
  createDownloadResumable: vi.fn(),
  getContentUriAsync: vi.fn(async () => "content://expo-files/TiemMay-cap-nhat.apk"),
  getInfoAsync: vi.fn(async () => ({ exists: true, uri: "file:///cache/TiemMay-cap-nhat.apk", size: 55204354, isDirectory: false, modificationTime: 0 })),
}));
const intentMocks = vi.hoisted(() => ({
  startActivityAsync: vi.fn(async () => ({ resultCode: 0 })),
}));

vi.mock("react-native", () => ({
  Platform: { get OS() { return platformOS.current; } },
}));

vi.mock("@/lib/render-client", () => ({
  normalizeRenderUrl: (input: string) => String(input || "").trim().replace(/\/+$/, ""),
}));

vi.mock("@/lib/_core/auth", () => authMocks);
vi.mock("expo-updates", () => updatesMocks);
vi.mock("expo-file-system/legacy", () => fsMocks);
vi.mock("expo-intent-launcher", () => intentMocks);

vi.mock("expo-application", () => ({
  get nativeBuildVersion() { return buildVersion.current; },
}));

import {
  APP_CODE_VERSION,
  applyAvailableExpoUpdate,
  checkRenderAppVersion,
  downloadAndInstallApk,
  formatApkSize,
  getInstalledVersionInfo,
  isNewerServerVersion,
  prepareForUpdateRestart,
} from "@/lib/app-updates";

const MANIFEST_VC11 = {
  version: "2026.12.06.0755",
  display: "1.0.0 (VC11)",
  notes: "Bản VC11.",
  url: "https://expo.dev/artifacts/eas/ICxninknpAVopieag4VEFzqu-55aKK6sTmU80pkwkRw.apk",
  versionCode: 11,
  size: 55204354,
  sha256: "2bd8a5a722f9fb3f960168f506be72fb2c60db88a822ea3265dc4166f61c1af2",
};
const MANIFEST_VC12 = {
  ...MANIFEST_VC11,
  version: "2026.12.07.1200",
  display: "1.0.0 (VC12)",
  notes: "Bản VC12 test.",
  versionCode: 12,
};

function mockFetchJson(status: number, body: Record<string, unknown>) {
  globalThis.fetch = vi.fn(async () => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  })) as unknown as typeof fetch;
}

beforeEach(() => {
  vi.clearAllMocks();
  platformOS.current = "android";
  buildVersion.current = "14";
  updatesMocks.isEnabled = true;
  updatesMocks.checkForUpdateAsync.mockResolvedValue({ isAvailable: false });
});

describe("isNewerServerVersion — đúng luật so versionCode của app cũ", () => {
  it("versionCode lớn hơn -> có bản mới", () => {
    expect(isNewerServerVersion(MANIFEST_VC12, { version: "2026.12.06.0755", versionCode: 11 })).toBe(true);
  });
  it("versionCode bằng nhau -> không có bản mới (dù chuỗi version khác)", () => {
    expect(isNewerServerVersion({ ...MANIFEST_VC11, version: "2026.12.07.1200" }, { version: "2026.12.06.0755", versionCode: 11 })).toBe(false);
  });
  it("versionCode đã cài mới hơn -> không có bản mới", () => {
    expect(isNewerServerVersion(MANIFEST_VC11, { version: "2026.12.06.0755", versionCode: 12 })).toBe(false);
  });
  it("thiếu versionCode 1 bên -> fallback so chuỗi version", () => {
    expect(isNewerServerVersion(MANIFEST_VC12, { version: "2026.12.06.0755", versionCode: null })).toBe(true);
    expect(isNewerServerVersion(MANIFEST_VC11, { version: "2026.12.06.0755", versionCode: null })).toBe(false);
  });
});

describe("checkRenderAppVersion — gọi manifest máy chủ MỚI", () => {
  it("VC11 đã cài + manifest VC11 -> newer=false (đã là bản mới nhất)", async () => {
    buildVersion.current = "11"; // mô hình máy VC11 đã cài
    mockFetchJson(200, MANIFEST_VC11);
    const r = await checkRenderAppVersion("https://tiemmay-api.onrender.com");
    expect(r.newer).toBe(false);
    expect(r.server?.versionCode).toBe(11);
    expect(r.server?.size).toBe(55204354);
    expect(r.server?.url).toContain("expo.dev/artifacts/eas/");
    const url = String((globalThis.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0]);
    expect(url).toBe("https://tiemmay-api.onrender.com/api/tiemmay/version");
  });
  it("manifest VC12 + máy VC11 -> newer=true, đủ version/notes/size", async () => {
    buildVersion.current = "11"; // mô hình máy VC11 đã cài
    mockFetchJson(200, MANIFEST_VC12);
    const r = await checkRenderAppVersion("https://tiemmay-api.onrender.com");
    expect(r.newer).toBe(true);
    expect(r.server?.display).toBe("1.0.0 (VC12)");
    expect(r.server?.notes).toBe("Bản VC12 test.");
  });
  it("HỒI QUY 07/12: HTTP lỗi KHÔNG được nuốt thành 'bản mới nhất' nữa — phải throw tiếng Việt (bản sao live-check trả 503 khi thiếu mục tiemmay)", async () => {
    mockFetchJson(503, { error: "TIEMMAY_VERSION_UNAVAILABLE", message: "Chưa có manifest riêng cho Tiệm Máy" });
    await expect(checkRenderAppVersion("https://hq-apple-server.onrender.com")).rejects.toThrow(/Chưa có manifest/);
  });
  it("mất mạng -> throw câu tiếng Việt, không mã thô, không treo", async () => {
    globalThis.fetch = vi.fn(async () => { throw new TypeError("Network request failed"); }) as unknown as typeof fetch;
    await expect(checkRenderAppVersion("https://tiemmay-api.onrender.com")).rejects.toThrow(/Không có mạng/);
  });
  it("404 -> throw, không trả newer=false giả", async () => {
    mockFetchJson(404, {});
    await expect(checkRenderAppVersion("https://tiemmay-api.onrender.com")).rejects.toThrow(/HTTP 404/);
  });
});

describe("getInstalledVersionInfo / formatApkSize", () => {
  it("Android VC14 hiện '1.0.0 (VC14)'", () => {
    expect(APP_CODE_VERSION).toBe("2026.12.07.2157");
    expect(getInstalledVersionInfo()).toEqual({
      codeVersion: "2026.12.07.2157",
      versionCode: 14,
      display: "1.0.0 (VC14)",
    });
  });
  it("52,6 MB như app cũ", () => {
    expect(formatApkSize(55204354)).toBe("52,6 MB");
    expect(formatApkSize(null)).toBe("—");
  });
});

describe("prepareForUpdateRestart — ra màn PIN sau cập nhật", () => {
  it("xóa đủ 4 khóa phiên cục bộ để InternalAuthGate hiện màn đăng nhập + PIN", async () => {
    await prepareForUpdateRestart();
    expect(authMocks.removeLocalSessionToken).toHaveBeenCalledTimes(1);
    expect(authMocks.clearLocalUserInfo).toHaveBeenCalledTimes(1);
    expect(authMocks.removeSessionToken).toHaveBeenCalledTimes(1);
    expect(authMocks.clearUserInfo).toHaveBeenCalledTimes(1);
  });
});

describe("applyAvailableExpoUpdate — OTA cũng qua màn PIN", () => {
  it("không có OTA -> 'none', không xóa phiên", async () => {
    expect(await applyAvailableExpoUpdate()).toBe("none");
    expect(authMocks.removeLocalSessionToken).not.toHaveBeenCalled();
  });
  it("có OTA -> fetch + xóa phiên + reload", async () => {
    updatesMocks.checkForUpdateAsync.mockResolvedValue({ isAvailable: true });
    expect(await applyAvailableExpoUpdate()).toBe("updated");
    expect(updatesMocks.fetchUpdateAsync).toHaveBeenCalledTimes(1);
    expect(authMocks.removeLocalSessionToken).toHaveBeenCalledTimes(1);
    expect(updatesMocks.reloadAsync).toHaveBeenCalledTimes(1);
  });
  it("web -> 'disabled'", async () => {
    platformOS.current = "web";
    expect(await applyAvailableExpoUpdate()).toBe("disabled");
  });
});

describe("downloadAndInstallApk — tải + mở trình cài đặt Android", () => {
  function mockDownloadOk(sizeOnDisk = 55204354, status = 200) {
    fsMocks.createDownloadResumable.mockReturnValue({
      downloadAsync: async () => ({ uri: "file:///cache/TiemMay-cap-nhat.apk", status }),
    });
    fsMocks.getInfoAsync.mockResolvedValue({ exists: true, uri: "file:///cache/TiemMay-cap-nhat.apk", size: sizeOnDisk, isDirectory: false, modificationTime: 0 });
  }

  it("tải đủ size -> xóa phiên TRƯỚC khi mở intent VIEW apk", async () => {
    mockDownloadOk();
    const order: string[] = [];
    authMocks.removeLocalSessionToken.mockImplementationOnce(async () => { order.push("clear-session"); });
    intentMocks.startActivityAsync.mockImplementationOnce(async () => { order.push("intent"); return { resultCode: 0 }; });
    const r = await downloadAndInstallApk(MANIFEST_VC12);
    expect(r).toBe("installer-opened");
    expect(order).toEqual(["clear-session", "intent"]);
    expect(intentMocks.startActivityAsync).toHaveBeenCalledWith("android.intent.action.VIEW", {
      data: "content://expo-files/TiemMay-cap-nhat.apk",
      type: "application/vnd.android.package-archive",
      flags: 1,
    });
    expect(fsMocks.createDownloadResumable).toHaveBeenCalledWith(
      MANIFEST_VC12.url,
      "file:///cache/TiemMay-cap-nhat.apk",
      undefined,
      expect.any(Function),
    );
  });
  it("size lệch -> throw tiếng Việt, KHÔNG mở intent, KHÔNG xóa phiên", async () => {
    mockDownloadOk(1000);
    await expect(downloadAndInstallApk(MANIFEST_VC12)).rejects.toThrow(/không đủ dung lượng/);
    expect(intentMocks.startActivityAsync).not.toHaveBeenCalled();
    expect(authMocks.removeLocalSessionToken).not.toHaveBeenCalled();
  });
  it("HTTP != 200 -> throw tiếng Việt", async () => {
    mockDownloadOk(0, 404);
    await expect(downloadAndInstallApk(MANIFEST_VC12)).rejects.toThrow(/HTTP 404/);
    expect(intentMocks.startActivityAsync).not.toHaveBeenCalled();
  });
  it("tải lỗi mạng -> throw tiếng Việt", async () => {
    fsMocks.createDownloadResumable.mockReturnValue({
      downloadAsync: async () => { throw new Error("boom"); },
    });
    await expect(downloadAndInstallApk(MANIFEST_VC12)).rejects.toThrow(/Không tải được file cập nhật/);
  });
  it("không có link https -> throw, không tải", async () => {
    await expect(downloadAndInstallApk({ ...MANIFEST_VC12, url: null })).rejects.toThrow(/chưa cung cấp link tải/);
    expect(fsMocks.createDownloadResumable).not.toHaveBeenCalled();
  });
  it("web -> throw (không cài APK trên web)", async () => {
    platformOS.current = "web";
    await expect(downloadAndInstallApk(MANIFEST_VC12)).rejects.toThrow(/Chỉ cài đặt APK trên Android/);
  });
});
