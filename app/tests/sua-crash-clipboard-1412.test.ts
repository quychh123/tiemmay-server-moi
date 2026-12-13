import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Hồi quy crash ExpoClipboard 06:36 14/12/2026.
 *
 * Bản 0038 import thẳng "expo-clipboard" lúc nạp module; APK VC19 trên
 * máy anh chưa có native module đó nên app crash ngay khi mở
 * ("Cannot find native module 'ExpoClipboard'"). Wrapper lib/clipboard
 * nạp module trong try/catch lúc bấm nút: module vắng thì trả false
 * (màn hình hiện text để chép tay), module có thì chép như cũ.
 *
 * Test này phải FAIL trên code cũ (import thẳng — nạp module throw là
 * crash) và PASS trên code mới.
 */
describe("copyText — sửa crash ExpoClipboard 14/12", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.doUnmock("expo-clipboard");
  });

  it("APK cũ thiếu native module: nạp throw y hệt máy anh -> không throw, trả false", async () => {
    vi.doMock("expo-clipboard", () => {
      throw new Error("Cannot find native module 'ExpoClipboard'");
    });
    const { copyText } = await import("@/lib/clipboard");
    await expect(copyText("DH0120")).resolves.toBe(false);
    await expect(copyText("0901234567")).resolves.toBe(false);
  });

  it("module có mặt (web / APK VC20): chép đúng text, trả true", async () => {
    const setStringAsync = vi.fn(async (_text: string) => true);
    vi.doMock("expo-clipboard", () => ({ setStringAsync }));
    const { copyText } = await import("@/lib/clipboard");
    await expect(copyText("DH0120")).resolves.toBe(true);
    expect(setStringAsync).toHaveBeenCalledTimes(1);
    expect(setStringAsync).toHaveBeenCalledWith("DH0120");
  });

  it("module có mặt nhưng chép lỗi: trả false, không throw", async () => {
    vi.doMock("expo-clipboard", () => ({
      setStringAsync: vi.fn(async () => {
        throw new Error("clipboard unavailable");
      }),
    }));
    const { copyText } = await import("@/lib/clipboard");
    await expect(copyText("DH0120")).resolves.toBe(false);
  });
});
