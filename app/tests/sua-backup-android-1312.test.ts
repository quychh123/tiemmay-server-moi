import { beforeEach, describe, expect, it, vi } from "vitest";

// --- Mock native modules (vi.mock hoist -> dùng vi.hoisted) ---------------
// documentDirectory để dạng getter đọc từ fsState để test đổi được giá trị.
const fsState = vi.hoisted(() => ({
  documentDirectory: "file:///data/data/com.tiemmay/files/" as string | null,
}));
const fsMocks = vi.hoisted(() => ({
  writeAsStringAsync: vi.fn(async () => {}),
  getInfoAsync: vi.fn(async () => ({
    exists: true,
    uri: "file:///data/data/com.tiemmay/files/sao-luu-2026-12-13.hqbak",
    size: 1234,
  })),
}));
const sharingMocks = vi.hoisted(() => ({
  isAvailableAsync: vi.fn(async () => true),
  shareAsync: vi.fn(async () => {}),
}));
// Giữ mock RN Share làm rào chắn hồi quy: helper mới KHÔNG được gọi nó nữa.
const rnShareMocks = vi.hoisted(() => ({
  share: vi.fn(async () => ({ action: "sharedAction" })),
}));

vi.mock("expo-file-system/legacy", () => ({
  get documentDirectory() {
    return fsState.documentDirectory;
  },
  writeAsStringAsync: fsMocks.writeAsStringAsync,
  getInfoAsync: fsMocks.getInfoAsync,
  EncodingType: { UTF8: "utf8" },
}));
vi.mock("expo-sharing", () => ({
  isAvailableAsync: sharingMocks.isAvailableAsync,
  shareAsync: sharingMocks.shareAsync,
}));
vi.mock("react-native", () => ({
  Share: rnShareMocks,
  Platform: { OS: "android" },
}));

import {
  BACKUP_SHARE_ERROR,
  BACKUP_WRITE_ERROR,
  exportBackupNative,
  writeBackupFile,
} from "@/lib/backup-export";

const FILENAME = "sao-luu-2026-12-13.hqbak";
const CONTENT = "HQ-ENC v1 ...";
const EXPECTED_URI = `file:///data/data/com.tiemmay/files/${FILENAME}`;

describe("sửa luồng xuất sao lưu Android + expo-sharing (13/12)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fsState.documentDirectory = "file:///data/data/com.tiemmay/files/";
    sharingMocks.isAvailableAsync.mockImplementation(async () => true);
    fsMocks.getInfoAsync.mockImplementation(async () => ({
      exists: true,
      uri: EXPECTED_URI,
      size: 1234,
    }));
  });

  it("T1: ghi file thật vào documentDirectory + filename, encoding UTF8, rồi xác minh bằng getInfoAsync", async () => {
    const res = await writeBackupFile(FILENAME, CONTENT);
    expect(res.uri).toBe(EXPECTED_URI);
    expect(fsMocks.writeAsStringAsync).toHaveBeenCalledWith(EXPECTED_URI, CONTENT, {
      encoding: "utf8",
    });
    expect(fsMocks.getInfoAsync).toHaveBeenCalledWith(EXPECTED_URI);
  });

  it("T2: exportBackupNative ghi + xác minh file TRƯỚC khi mở share", async () => {
    await exportBackupNative({ filename: FILENAME, content: CONTENT });
    expect(fsMocks.writeAsStringAsync.mock.invocationCallOrder[0]).toBeLessThan(
      sharingMocks.shareAsync.mock.invocationCallOrder[0],
    );
    expect(fsMocks.getInfoAsync.mock.invocationCallOrder[0]).toBeLessThan(
      sharingMocks.shareAsync.mock.invocationCallOrder[0],
    );
  });

  it("T3: shareAsync nhận đúng file URI đã xác minh + mimeType octet-stream + dialogTitle là tên file", async () => {
    await exportBackupNative({ filename: FILENAME, content: CONTENT });
    expect(sharingMocks.shareAsync).toHaveBeenCalledTimes(1);
    expect(sharingMocks.shareAsync).toHaveBeenCalledWith(EXPECTED_URI, {
      mimeType: "application/octet-stream",
      dialogTitle: FILENAME,
    });
  });

  it("T4: RN Share.share KHÔNG được gọi — file không đi qua RN Share nữa", async () => {
    await exportBackupNative({ filename: FILENAME, content: CONTENT });
    expect(rnShareMocks.share).not.toHaveBeenCalled();
  });

  it("T5: ghi file lỗi -> throw lỗi tiếng Việt, KHÔNG mở share", async () => {
    fsMocks.writeAsStringAsync.mockRejectedValueOnce(new Error("EACCES"));
    await expect(exportBackupNative({ filename: FILENAME, content: CONTENT })).rejects.toThrow(
      BACKUP_WRITE_ERROR,
    );
    expect(sharingMocks.shareAsync).not.toHaveBeenCalled();
    expect(rnShareMocks.share).not.toHaveBeenCalled();
  });

  it("T6: getInfo trả exists=false -> coi như lỗi, KHÔNG mở share, KHÔNG báo thành công", async () => {
    fsMocks.getInfoAsync.mockImplementationOnce(async () => ({
      exists: false,
      uri: EXPECTED_URI,
      size: 0,
    }));
    await expect(exportBackupNative({ filename: FILENAME, content: CONTENT })).rejects.toThrow(
      BACKUP_WRITE_ERROR,
    );
    expect(sharingMocks.shareAsync).not.toHaveBeenCalled();
  });

  it("T7: file ghi ra 0 byte (size=0) -> coi như lỗi, KHÔNG mở share", async () => {
    fsMocks.getInfoAsync.mockImplementationOnce(async () => ({
      exists: true,
      uri: EXPECTED_URI,
      size: 0,
    }));
    await expect(exportBackupNative({ filename: FILENAME, content: CONTENT })).rejects.toThrow(
      BACKUP_WRITE_ERROR,
    );
    expect(sharingMocks.shareAsync).not.toHaveBeenCalled();
  });

  it("T8: không có documentDirectory -> throw lỗi tiếng Việt, không ghi, không share", async () => {
    fsState.documentDirectory = null;
    await expect(writeBackupFile(FILENAME, CONTENT)).rejects.toThrow(BACKUP_WRITE_ERROR);
    expect(fsMocks.writeAsStringAsync).not.toHaveBeenCalled();
    await expect(exportBackupNative({ filename: FILENAME, content: CONTENT })).rejects.toThrow(
      BACKUP_WRITE_ERROR,
    );
    expect(sharingMocks.shareAsync).not.toHaveBeenCalled();
  });

  it("T9: filename rỗng -> throw lỗi tiếng Việt, không ghi, không share", async () => {
    await expect(writeBackupFile("   ", CONTENT)).rejects.toThrow(BACKUP_WRITE_ERROR);
    expect(fsMocks.writeAsStringAsync).not.toHaveBeenCalled();
    expect(sharingMocks.shareAsync).not.toHaveBeenCalled();
  });

  it("T10: sharing không khả dụng (isAvailableAsync=false) -> throw lỗi tiếng Việt, KHÔNG gọi shareAsync", async () => {
    sharingMocks.isAvailableAsync.mockImplementationOnce(async () => false);
    await expect(exportBackupNative({ filename: FILENAME, content: CONTENT })).rejects.toThrow(
      BACKUP_SHARE_ERROR,
    );
    expect(sharingMocks.shareAsync).not.toHaveBeenCalled();
    expect(rnShareMocks.share).not.toHaveBeenCalled();
  });

  it("T11: shareAsync lỗi -> throw lỗi tiếng Việt (không báo thành công)", async () => {
    sharingMocks.shareAsync.mockRejectedValueOnce(new Error("No activity found"));
    await expect(exportBackupNative({ filename: FILENAME, content: CONTENT })).rejects.toThrow(
      BACKUP_SHARE_ERROR,
    );
  });

  it("T12: thành công trả về { uri } đúng file đã xác minh", async () => {
    const res = await exportBackupNative({ filename: FILENAME, content: CONTENT });
    expect(res).toEqual({ uri: EXPECTED_URI });
  });
});
