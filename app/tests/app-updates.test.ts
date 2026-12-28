import { beforeEach, describe, expect, it, vi } from "vitest";

// --- Mock native modules (vi.mock hoist -> dùng vi.hoisted) ---------------
// Port từ cây legacy 07/12 (đợt OTA): bỏ mock expo-file-system /
// expo-intent-launcher vì luồng tải APK đã xóa hẳn; cây mới không có
// lib/render-client nên cũng bỏ mock đó (normalizeRenderUrl inline).
const platformOS = vi.hoisted(() => ({ current: "android" }));
// Máy build hiện tại là VC15 (EAS autoIncrement 14 -> 15); 2 test
// checkRenderAppVersion mô hình máy VC11 đã cài thì tự gán "11" trong test.
const buildVersion = vi.hoisted(() => ({ current: "15" }));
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

vi.mock("react-native", () => ({
  Platform: { get OS() { return platformOS.current; } },
}));

vi.mock("@/lib/_core/auth", () => authMocks);
vi.mock("expo-updates", () => updatesMocks);

vi.mock("expo-application", () => ({
  get nativeBuildVersion() { return buildVersion.current; },
}));

import {
  APP_CODE_VERSION,
  applyAvailableExpoUpdate,
  checkRenderAppVersion,
  decideUpdatePath,
  formatApkSize,
  getInstalledVersionInfo,
  isNewerServerVersion,
  performAutomaticUpdate,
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
// Manifest live hiện tại: VC14 = 2026.12.07.2157 (chưa lên VC15 —
// manifest cập nhật sau khi checker GO, theo quy trình).
const MANIFEST_VC14 = {
  ...MANIFEST_VC11,
  version: "2026.12.07.2157",
  display: "1.0.0 (VC14)",
  notes: "Bản VC14.",
  versionCode: 14,
  size: 55261030,
};
// Bản native giả định sau này (đổi code native -> OTA không chở được).
const MANIFEST_VC16 = {
  ...MANIFEST_VC11,
  version: "2026.12.08.1200",
  display: "1.0.0 (VC16)",
  notes: "Bản VC16.",
  versionCode: 16,
  size: 55261030,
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
  buildVersion.current = "15";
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
  it("Android VC15 + stamp OTA đang chạy hiện '1.0.0 (VC15) · BẢN <stamp>'", () => {
    // Không ghim stamp cứng: stamp đổi mỗi lần đăng, test chỉ kiểm dạng
    // stamp + display ghép đúng APP_CODE_VERSION đang chạy.
    expect(APP_CODE_VERSION).toMatch(/^\d{4}\.\d{2}\.\d{2}\.\d{4}$/);
    expect(getInstalledVersionInfo()).toEqual({
      codeVersion: APP_CODE_VERSION,
      versionCode: 15,
      display: `1.0.0 (VC15) · BẢN ${APP_CODE_VERSION}`,
    });
  });
  it("52,6 MB như app cũ", () => {
    expect(formatApkSize(55204354)).toBe("52,6 MB");
    expect(formatApkSize(null)).toBe("—");
  });
});

describe("prepareForUpdateRestart — ra màn PIN sau cập nhật (GIỮ PHIÊN, sửa 08/12)", () => {
  it("GIỮ phiên: không xóa token/user info — reload xong gate mặc định khóa nên về màn PIN chỉ-nhập-PIN, không phải đăng nhập lại đầy đủ", async () => {
    await prepareForUpdateRestart();
    expect(authMocks.removeLocalSessionToken).not.toHaveBeenCalled();
    expect(authMocks.clearLocalUserInfo).not.toHaveBeenCalled();
    expect(authMocks.removeSessionToken).not.toHaveBeenCalled();
    expect(authMocks.clearUserInfo).not.toHaveBeenCalled();
  });
});

describe("decideUpdatePath — 1 luật chọn đường cập nhật (08/12, đợt VC17)", () => {
  const installedVC15 = { version: "2026.12.08.1459", versionCode: 15 };
  it("có OTA -> đi OTA, không nhìn manifest nữa (kể cả khi manifest báo VC mới)", () => {
    expect(decideUpdatePath({ otaAvailable: true, server: MANIFEST_VC16, installed: installedVC15 })).toBe("ota");
  });
  it("không OTA + versionCode manifest mới hơn -> mới hiện link tải", () => {
    expect(decideUpdatePath({ otaAvailable: false, server: MANIFEST_VC16, installed: installedVC15 })).toBe("native-required");
  });
  it("không OTA + cùng versionCode -> báo đã mới nhất, KHÔNG hiện link (thay đổi chỉ-JS đang chờ OTA, kể cả khi chuỗi version khác)", () => {
    expect(decideUpdatePath({ otaAvailable: false, server: { ...MANIFEST_VC16, versionCode: 15 }, installed: installedVC15 })).toBe("up-to-date");
    expect(decideUpdatePath({ otaAvailable: false, server: MANIFEST_VC14, installed: installedVC15 })).toBe("up-to-date");
  });
  it("không OTA + không có manifest -> đã mới nhất", () => {
    expect(decideUpdatePath({ otaAvailable: false, server: null, installed: installedVC15 })).toBe("up-to-date");
  });
});

describe("applyAvailableExpoUpdate — OTA cũng qua màn PIN", () => {
  it("không có OTA -> 'none', không xóa phiên", async () => {
    expect(await applyAvailableExpoUpdate()).toBe("none");
    expect(authMocks.removeLocalSessionToken).not.toHaveBeenCalled();
  });
  it("có OTA -> fetch + GIỮ phiên + reload (về màn PIN chỉ-nhập-PIN, không đăng nhập lại)", async () => {
    updatesMocks.checkForUpdateAsync.mockResolvedValue({ isAvailable: true });
    expect(await applyAvailableExpoUpdate()).toBe("updated");
    expect(updatesMocks.fetchUpdateAsync).toHaveBeenCalledTimes(1);
    expect(authMocks.removeLocalSessionToken).not.toHaveBeenCalled();
    expect(authMocks.clearLocalUserInfo).not.toHaveBeenCalled();
    expect(updatesMocks.reloadAsync).toHaveBeenCalledTimes(1);
  });
  it("có OTA -> báo phase 'downloading' trước khi fetch", async () => {
    updatesMocks.checkForUpdateAsync.mockResolvedValue({ isAvailable: true });
    const onPhase = vi.fn();
    await applyAvailableExpoUpdate(onPhase);
    expect(onPhase).toHaveBeenCalledWith("downloading");
  });
  it("web -> 'disabled'", async () => {
    platformOS.current = "web";
    expect(await applyAvailableExpoUpdate()).toBe("disabled");
  });
});

describe("performAutomaticUpdate — luồng TỰ ĐỘNG, không còn tải APK + cài thủ công", () => {
  it("có OTA -> 'updated': fetch + GIỮ phiên + reload, KHÔNG gọi manifest", async () => {
    updatesMocks.checkForUpdateAsync.mockResolvedValue({ isAvailable: true });
    const phases: string[] = [];
    const r = await performAutomaticUpdate((p) => phases.push(p));
    expect(r).toEqual({ status: "updated" });
    expect(updatesMocks.fetchUpdateAsync).toHaveBeenCalledTimes(1);
    expect(authMocks.removeLocalSessionToken).not.toHaveBeenCalled();
    expect(updatesMocks.reloadAsync).toHaveBeenCalledTimes(1);
    expect(phases).toEqual(["checking", "downloading"]);
    expect(updatesMocks.checkForUpdateAsync).toHaveBeenCalledTimes(1);
  });
  it("không OTA + manifest VC14 (cũ hơn bản đang cài VC15) -> 'up-to-date'", async () => {
    mockFetchJson(200, MANIFEST_VC14);
    const r = await performAutomaticUpdate();
    expect(r.status).toBe("up-to-date");
    if (r.status === "up-to-date") expect(r.installed.display).toBe(`1.0.0 (VC15) · BẢN ${APP_CODE_VERSION}`);
    expect(updatesMocks.fetchUpdateAsync).not.toHaveBeenCalled();
    expect(authMocks.removeLocalSessionToken).not.toHaveBeenCalled();
  });
  it("không OTA + manifest VC16 (native mới) -> 'native-required', KHÔNG fetch OTA thêm, KHÔNG xóa phiên", async () => {
    mockFetchJson(200, MANIFEST_VC16);
    const r = await performAutomaticUpdate();
    expect(r.status).toBe("native-required");
    if (r.status === "native-required") expect(r.server.versionCode).toBe(16);
    expect(updatesMocks.fetchUpdateAsync).not.toHaveBeenCalled();
    expect(authMocks.removeLocalSessionToken).not.toHaveBeenCalled();
  });
  it("HỒI QUY 09/12 (OTA 2228 không tới được máy anh): OTA lỗi mạng + manifest báo up-to-date -> THROW câu tiếng Việt, KHÔNG được báo sai 'bản mới nhất'", async () => {
    updatesMocks.checkForUpdateAsync.mockRejectedValue(new Error("Network request failed"));
    mockFetchJson(200, MANIFEST_VC14);
    await expect(performAutomaticUpdate()).rejects.toThrow(/Không kiểm tra được bản cập nhật mới/);
    expect(authMocks.removeLocalSessionToken).not.toHaveBeenCalled();
  });
  it("OTA tắt (isEnabled=false) + manifest VC16 -> 'native-required'", async () => {
    updatesMocks.isEnabled = false;
    mockFetchJson(200, MANIFEST_VC16);
    const r = await performAutomaticUpdate();
    expect(r.status).toBe("native-required");
    expect(updatesMocks.checkForUpdateAsync).not.toHaveBeenCalled();
  });
  it("OTA lỗi + manifest lỗi -> throw câu tiếng Việt (không báo sai 'bản mới nhất')", async () => {
    updatesMocks.checkForUpdateAsync.mockRejectedValue(new Error("Network request failed"));
    globalThis.fetch = vi.fn(async () => { throw new TypeError("Network request failed"); }) as unknown as typeof fetch;
    await expect(performAutomaticUpdate()).rejects.toThrow(/Không có mạng/);
  });
  it("web + jsVersion mới hơn stamp đang chạy -> {status:'web-update-available'} (không gọi OTA Android)", async () => {
    platformOS.current = "web";
    mockFetchJson(200, { ...MANIFEST_VC16, jsVersion: "2099.01.01.0000" });
    const r = await performAutomaticUpdate();
    expect(r.status).toBe("web-update-available");
    if (r.status === "web-update-available") expect(r.server.jsVersion).toBe("2099.01.01.0000");
    expect(updatesMocks.checkForUpdateAsync).not.toHaveBeenCalled();
  });
  it("web + jsVersion bằng stamp đang chạy -> 'up-to-date'", async () => {
    platformOS.current = "web";
    mockFetchJson(200, { ...MANIFEST_VC16, jsVersion: APP_CODE_VERSION });
    const r = await performAutomaticUpdate();
    expect(r.status).toBe("up-to-date");
    if (r.status === "up-to-date") expect(r.installed.display).toBe(APP_CODE_VERSION);
  });
  it("web + manifest KHÔNG có jsVersion -> THROW (không báo sai 'mới nhất')", async () => {
    platformOS.current = "web";
    mockFetchJson(200, { ...MANIFEST_VC16, version: "2026.12.08.1346" });
    await expect(performAutomaticUpdate()).rejects.toThrow(/chưa công bố phiên bản web mới/);
  });
});

// HỒI QUY 07/12 (xóa luồng tải APK + cài thủ công): hàm downloadAndInstallApk
// đã xóa hẳn khỏi lib/app-updates.ts — module này không còn import
// expo-file-system / expo-intent-launcher, nút Cập nhật không còn mở trình
// cài đặt Android. Hai assert nguồn dưới đây bắt lại nếu ai đó vô tình
// khôi phục luồng cũ.
describe("KHÔNG còn luồng tải APK + cài thủ công (assert trên mã nguồn)", () => {
  it("lib/app-updates.ts + refresh-latest-button.tsx không chứa đường cài APK", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const libSrc = fs.readFileSync(path.resolve(__dirname, "../lib/app-updates.ts"), "utf8");
    const btnSrc = fs.readFileSync(path.resolve(__dirname, "../components/refresh-latest-button.tsx"), "utf8");
    for (const src of [libSrc, btnSrc]) {
      expect(src).not.toContain("downloadAndInstallApk");
      expect(src).not.toContain("startActivityAsync");
      expect(src).not.toContain("expo-intent-launcher");
      expect(src).not.toContain("expo-file-system");
      expect(src).not.toContain("Tải & cài đặt");
      expect(src).not.toContain("Đã mở trình cài đặt");
    }
    expect(libSrc).toContain("performAutomaticUpdate");
    expect(libSrc).toContain("applyAvailableExpoUpdate");
    expect(btnSrc).toContain("performAutomaticUpdate");
    expect(btnSrc).toContain("native-required");
  });
  it("app.config.ts không còn quyền REQUEST_INSTALL_PACKAGES", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const cfg = fs.readFileSync(path.resolve(__dirname, "../app.config.ts"), "utf8");
    expect(cfg).not.toContain("REQUEST_INSTALL_PACKAGES");
    expect(cfg).toContain("expo-updates");
  });
});
