// Xuất sao lưu trên Android: ghi file thật TRƯỚC, chỉ báo thành công sau
// khi file đã tồn tại và có nội dung, rồi share file thật bằng expo-sharing
// (13/12, báo cáo kiểm tra Tiệm Máy + anh chốt thêm expo-sharing + build APK mới).
//
// Bối cảnh: nhánh native cũ gọi thẳng `Share.share({ message: content })`
// rồi toast success — không có file thật nào. Đợt JS-only đã đổi thành ghi
// file thật + xác minh trước khi Share, nhưng RN `Share.share` trên Android
// CHỈ đọc `title` + `message` (source RN 0.88.1 `ShareModule.kt`: intent
// luôn `text/plain`, không đọc `url`, không `EXTRA_STREAM`) nên sheet Share
// vẫn chỉ gửi TEXT, file thật nằm trong thư mục riêng của app, anh chưa lấy
// ra được bằng Files.
// Luồng mới (đợt này): ghi file thật + xác minh, rồi `Sharing.shareAsync(uri)`
// để Android mở sheet chia sẻ kèm file .hqbak/.json thật. Cần build APK mới
// (expo-sharing là native module mới, không OTA được).
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";

export const BACKUP_WRITE_ERROR = "Không thể ghi tệp sao lưu trên thiết bị.";
export const BACKUP_SHARE_ERROR = "Không thể mở bảng chia sẻ tệp sao lưu.";

export async function writeBackupFile(filename: string, content: string): Promise<{ uri: string }> {
  const name = filename.trim();
  const base = FileSystem.documentDirectory;
  if (!name || !base) {
    throw new Error(BACKUP_WRITE_ERROR);
  }
  const uri = `${base}${name}`;
  try {
    await FileSystem.writeAsStringAsync(uri, content, {
      encoding: FileSystem.EncodingType.UTF8,
    });
    const info = await FileSystem.getInfoAsync(uri);
    if (!info.exists || (info.size ?? 0) <= 0) {
      throw new Error(BACKUP_WRITE_ERROR);
    }
  } catch {
    throw new Error(BACKUP_WRITE_ERROR);
  }
  return { uri };
}

export async function exportBackupNative(opts: {
  filename: string;
  content: string;
}): Promise<{ uri: string }> {
  const { uri } = await writeBackupFile(opts.filename, opts.content);
  const available = await Sharing.isAvailableAsync();
  if (!available) {
    throw new Error(BACKUP_SHARE_ERROR);
  }
  try {
    await Sharing.shareAsync(uri, {
      mimeType: "application/octet-stream",
      dialogTitle: opts.filename,
    });
  } catch {
    throw new Error(BACKUP_SHARE_ERROR);
  }
  return { uri };
}
