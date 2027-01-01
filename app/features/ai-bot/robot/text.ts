// Tách từ robot-intent.ts (bước 1 tái cấu trúc, không đổi logic).
// Các hàm thuần: chuẩn hóa văn bản, bóc tiền tố lệnh, đọc tiền.
import { normalizeText } from "@/shared/money-engine";

export const plain = (s: unknown) => normalizeText(s).replace(/\s+/g, " ").trim();

export function stripRobotInvisibles(text: unknown): string {
  return String(text ?? "")
    .normalize("NFKC")
    .replace(/\u2212/g, "-")
    .replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (ch) => String(ch.charCodeAt(0) - (ch.charCodeAt(0) >= 0x06f0 ? 0x06f0 : 0x0660)))
    .replace(/[\u200B-\u200D\u2060\uFEFF\u00AD\u180E\u034F\u061C\u115F\u1160\u17B4\u17B5\u2800\uFFA0\uFFF0-\uFFF8\u{E0000}-\u{E0FFF}]/gu, "")
    .replace(/[\uE100\uE101]/g, "");
}

const COMMAND_PREFIX_RE = /^\s*(?:(?:nghiệp\s*vụ|nghiep\s*vu|yêu\s*cầu|yeu\s*cau|nội\s*dung|noi\s*dung)\s*(?:[:：\-–—]\s*|$)|(?:lệnh|lenh)\s*[:：\-–—]\s*)/i;

export function stripRobotCommandPrefix(text: unknown): string {
  let out = stripRobotInvisibles(String(text ?? "")).trim();
  for (let i = 0; i < 6; i++) {
    const next = out.replace(COMMAND_PREFIX_RE, "").trim();
    if (next === out) break;
    out = next;
  }
  return out;
}

export const hasRobotCommandPrefix = (text: unknown): boolean =>
  COMMAND_PREFIX_RE.test(stripRobotInvisibles(String(text ?? "")).trim());

export function parseMoneyToken(token: string): number | null {
  if (!token) return null;
  let t = plain(token).replace(/\s+/g, "");
  const trDec = t.match(/^(\d+)[.,](\d+)tr(\d*)$/);
  if (trDec) return Math.round((Number(`${trDec[1]}.${trDec[2]}`) + (trDec[3] ? Number(`0.${"0".repeat(trDec[2].length)}${trDec[3]}`) : 0)) * 1_000_000);
  const trShort = t.match(/^(\d+)tr(\d{1,6})$/);
  if (trShort) return Number(trShort[1]) * 1_000_000 + Number(trShort[2]) * 10 ** (6 - trShort[2].length);
  let mult = 1;
  if (/(trieu|tr)$/.test(t)) { mult = 1_000_000; t = t.replace(/(trieu|tr)$/, ""); }
  else if (/k$/.test(t)) { mult = 1000; t = t.replace(/k$/, ""); }
  else if (/(vnd|dong|d)$/.test(t)) t = t.replace(/(vnd|dong|d)$/, "");
  // Số nhóm nghìn (1.500 / 550.000) là số thật: 1.500k = 1.500.000,
  // không đọc thành thập phân 1,5k. Thập phân chỉ khi phần lẻ != 3 số.
  if (/^\d{1,3}(?:[.,]\d{3})+$/.test(t)) return Number(t.replace(/[.,]/g, "")) * mult;
  if (mult > 1 && /^\d+[.,]\d+$/.test(t)) return Math.round(parseFloat(t.replace(",", ".")) * mult);
  const digits = t.replace(/[.,]/g, "");
  if (!/^\d+$/.test(digits)) return null;
  return Number(digits) * mult;
}

export const clean = (s: string) => s.replace(/\s+/g, " ").trim().replace(/^[-:;,.\s]+|[-:;,.\s]+$/g, "");
