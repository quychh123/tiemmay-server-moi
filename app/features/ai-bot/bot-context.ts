/** Bot chỉ chạy Android; Windows giữ nguyên giao diện/code, không Bot UI.
 * Dữ liệu Bot ghi qua app chính/dataset chung nên Windows + APK nhận diện. */
export function botEnabledOnPlatform(os: string): boolean {
  return os === "android";
}
