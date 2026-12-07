import crypto from "node:crypto";
import {
  HQ_ENC_FORMAT,
  HQ_ENC_ITERATIONS,
  hqBackupPayloadSchema,
  hqEncEnvelopeSchema,
  type HqBackupPayload,
  type HqEncEnvelope,
} from "../shared/backup-codec";

export const MIN_BACKUP_PASSWORD_LENGTH = 4;

/**
 * Mã hóa payload HQ-BACKUP v1 sang chuẩn HQ-ENC v1 (.hqbak),
 * tương thích hoàn toàn với thuật toán PBKDF2-SHA256 (600.000 vòng) + AES-256-GCM.
 */
export function encryptHqBackupNode(payload: HqBackupPayload, password: string): HqEncEnvelope {
  if (!password || password.length < MIN_BACKUP_PASSWORD_LENGTH) {
    throw new Error(`Mật khẩu sao lưu cần tối thiểu ${MIN_BACKUP_PASSWORD_LENGTH} ký tự.`);
  }
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.pbkdf2Sync(password, salt, HQ_ENC_ITERATIONS, 32, "sha256");

  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const plainBytes = Buffer.from(JSON.stringify(payload), "utf8");
  const encrypted = Buffer.concat([cipher.update(plainBytes), cipher.final()]);
  const authTag = cipher.getAuthTag();
  const combined = Buffer.concat([encrypted, authTag]);

  return {
    format: HQ_ENC_FORMAT,
    version: 1,
    kdf: "PBKDF2-SHA256",
    iter: HQ_ENC_ITERATIONS,
    salt: salt.toString("base64"),
    iv: iv.toString("base64"),
    data: combined.toString("base64"),
  };
}

/**
 * Giải mã tệp sao lưu `.hqbak` (HQ-ENC v1) hoặc JSON thuần `HQ-BACKUP` v1.
 */
export function decodeOrDecryptHqBackupNode(rawText: string, password?: string): HqBackupPayload {
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    throw new Error("Tệp sao lưu không phải JSON / .hqbak hợp lệ.");
  }

  // 1) Trường hợp JSON chưa mã hóa chuẩn HQ-BACKUP v1
  const plainAttempt = hqBackupPayloadSchema.safeParse(parsedJson);
  if (plainAttempt.success) {
    return plainAttempt.data;
  }

  // 2) Trường hợp mã hóa HQ-ENC v1 (.hqbak)
  const encAttempt = hqEncEnvelopeSchema.safeParse(parsedJson);
  if (!encAttempt.success) {
    const fmt =
      parsedJson && typeof parsedJson === "object" && "format" in parsedJson
        ? String((parsedJson as Record<string, unknown>).format)
        : "không rõ";
    if (fmt === "hq-apple-unified-backup") {
      throw new Error(
        "Định dạng file cũ (hq-apple-unified-backup) không chứa đủ snapshot sổ quỹ. Vui lòng xuất file chuẩn .hqbak (HQ-BACKUP v1).",
      );
    }
    throw new Error(`Định dạng tệp sao lưu không được hỗ trợ (${fmt}).`);
  }

  if (!password || password.length < MIN_BACKUP_PASSWORD_LENGTH) {
    throw new Error("Vui lòng nhập mật khẩu giải mã tệp .hqbak.");
  }

  const env = encAttempt.data;
  try {
    const salt = Buffer.from(env.salt, "base64");
    const iv = Buffer.from(env.iv, "base64");
    const ctAndTag = Buffer.from(env.data, "base64");
    if (ctAndTag.length < 17) {
      throw new Error("Dữ liệu mã hóa bị hỏng.");
    }
    const tag = ctAndTag.subarray(ctAndTag.length - 16);
    const ciphertext = ctAndTag.subarray(0, ctAndTag.length - 16);
    const key = crypto.pbkdf2Sync(password, salt, env.iter, 32, "sha256");

    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
    const decoded = JSON.parse(plain);
    const valid = hqBackupPayloadSchema.safeParse(decoded);
    if (!valid.success) {
      throw new Error("Nội dung giải mã không đúng chuẩn HQ-BACKUP v1.");
    }
    return valid.data;
  } catch (err) {
    if (err instanceof Error && err.message.includes("HQ-BACKUP")) throw err;
    throw new Error("Sai mật khẩu hoặc tệp sao lưu .hqbak đã bị hỏng.");
  }
}
