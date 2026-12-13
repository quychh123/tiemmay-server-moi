/**
 * Wrapper an toàn duy nhất cho expo-clipboard (sửa crash 14/12/2026).
 *
 * Bản 0038 import thẳng "expo-clipboard" lúc nạp module; APK VC19 đang cài
 * trên máy anh chưa có native module ExpoClipboard (APK VC20 chưa build
 * được vì EAS hết hạn mức Free tháng 12) nên app crash ngay khi mở:
 * "Cannot find native module 'ExpoClipboard'". Probe web không bắt được
 * vì web có implementation riêng.
 *
 * Luật: JS đăng qua OTA không được hard-import native module chưa có
 * trong APK đang cài. Wrapper này nạp module động trong try/catch lúc
 * bấm nút (không nạp lúc mở app): module vắng (APK cũ) thì trả false,
 * màn hình hiện đoạn text để chép tay; module có (web + APK VC20 sau
 * này) thì chép như cũ. Mọi màn chép text đều qua đây — không import
 * thẳng expo-clipboard ở màn nào nữa (1 luật = 1 implementation).
 */

type ClipboardModule = {
  setStringAsync?: (text: string) => Promise<boolean>;
};

let cached: ClipboardModule | null | undefined;

async function loadClipboard(): Promise<ClipboardModule | null> {
  if (cached !== undefined) return cached;
  try {
    // Import động trong try: APK cũ thiếu native module thì nạp module
    // throw, bắt lại ở đây thay vì crash cả app lúc nạp màn hình.
    cached = (await import("expo-clipboard")) as ClipboardModule;
  } catch {
    cached = null;
  }
  return cached;
}

/**
 * Chép text vào clipboard. Trả true nếu chép được; false nếu bản đang
 * chạy chưa có native module (APK cũ) hoặc chép lỗi. Không bao giờ throw.
 */
export async function copyText(text: string): Promise<boolean> {
  const mod = await loadClipboard();
  if (!mod || typeof mod.setStringAsync !== "function") return false;
  try {
    await mod.setStringAsync(text);
    return true;
  } catch {
    return false;
  }
}
