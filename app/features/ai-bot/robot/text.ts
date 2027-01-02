// Parser Robot — implementation DUY NHẤT chuyển từ HTML chuẩn
// ROOTFIX-OUTSIDE (plainVi / cleanRobotCommand / parseVndToken).
// Code parser cũ đã xóa, không sửa đè cũ + mới.

/** plainVi trong HTML: bỏ dấu, đ→d, thường hóa, gộp khoảng trắng. */
export function plainVi(str: unknown): string {
  return String(str ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}
export const plain = plainVi;

/** Bỏ ký tự vô hình lẫn trong câu dán vào (không đổi nội dung). */
export function stripRobotInvisibles(text: unknown): string {
  return String(text ?? "")
    .normalize("NFKC")
    .replace(/\u2212/g, "-")
    .replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (ch) =>
      String(ch.charCodeAt(0) - (ch.charCodeAt(0) >= 0x06f0 ? 0x06f0 : 0x0660)))
    .replace(/[\u200B-\u200D\u2060\uFEFF\u00AD\u180E\u034F\u061C\u115F\u1160\u17B4\u17B5\u2800\uFFA0\uFFF0-\uFFF8\u{E0000}-\u{E0FFF}]/gu, "");
}

const COMMAND_PREFIX_RE =
  /^\s*(?:nghiệp\s*vụ|nghiep\s*vu|lệnh|lenh|yêu\s*cầu|yeu\s*cau|nội\s*dung|noi\s*dung)\s*:\s*/i;

/** cleanRobotCommand trong HTML: bỏ nhãn bao quanh câu lệnh. */
export function cleanRobotCommand(raw: unknown): string {
  return stripRobotInvisibles(raw).replace(COMMAND_PREFIX_RE, "").trim();
}
export const stripRobotCommandPrefix = cleanRobotCommand;
export const hasRobotCommandPrefix = (text: unknown): boolean =>
  COMMAND_PREFIX_RE.test(stripRobotInvisibles(text));

/** parseVndToken trong HTML: 325k / 1tr5 / 1,5tr / 550.000 / 1600k. */
export function parseVndToken(tok: string): number | null {
  if (!tok) return null;
  let t = plainVi(tok).replace(/\s+/g, "");
  const trShort = t.match(/^(\d+)tr(\d{1,6})$/);
  if (trShort) return Number(trShort[1]) * 1000000 + Number(trShort[2]) * Math.pow(10, 6 - trShort[2].length);
  const trDec = t.match(/^(\d+)[.,](\d+)tr(\d*)$/);
  if (trDec) return Math.round(Number(trDec[1] + "." + trDec[2]) * 1000000);
  let mult = 1;
  if (/(trieu|tr)$/.test(t)) { mult = 1000000; t = t.replace(/(trieu|tr)$/, ""); }
  else if (/(nghin|k)$/.test(t)) { mult = 1000; t = t.replace(/(nghin|k)$/, ""); }
  else if (/(vnd|dong|d)$/.test(t)) t = t.replace(/(vnd|dong|d)$/, "");
  if (mult > 1 && /^\d+[.,]\d+$/.test(t)) return Math.round(parseFloat(t.replace(",", ".")) * mult);
  const digits = t.replace(/[.,]/g, "");
  if (!/^\d+$/.test(digits)) return null;
  return Number(digits) * mult;
}
export const parseMoneyToken = parseVndToken;

export const clean = (s: string) =>
  String(s || "").replace(/\s+/g, " ").trim().replace(/^[-:;,. ]+|[-:;,. ]+$/g, "");
