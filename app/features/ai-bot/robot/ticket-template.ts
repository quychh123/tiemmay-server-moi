// Tab Phiếu tiếp nhận (UI giữ nguyên): dựng văn bản mẫu, tính
// tổng/giá, bật/tắt từng phần. Parser câu lệnh là implementation
// HTML ROOTFIX duy nhất ở robot-intent.ts; mẫu phiếu chỉ là
// định dạng trường rõ ràng anh điền, đọc thẳng từng nhãn.
import type { RobotResult } from "../robot-intent";
import { plain, stripRobotInvisibles, parseMoneyToken, clean } from "./text";

export interface RobotTicketTemplatePart {
  enabled: boolean;
  name: string;
  request: string;
  source: "" | "trong kho" | "ngoài kho";
  sku: string;
  cost: string;
  sale: string;
  status: string;
}
export interface RobotTicketTemplateHeader {
  customer: string;
  phone: string;
  imei: string;
  device: string;
}
export const emptyRobotTicketTemplatePart = (): RobotTicketTemplatePart => ({
  enabled: true, name: "", request: "", source: "", sku: "", cost: "", sale: "", status: "",
});

export function buildRobotTicketTemplateText(
  header: RobotTicketTemplateHeader,
  parts: RobotTicketTemplatePart[],
  labor = "",
  discount = "",
): string {
  const lines = [
    "THÔNG TIN PHIẾU",
    `Khách: ${header.customer}`.trimEnd(),
    `SĐT: ${header.phone}`.trimEnd(),
    `IMEI: ${header.imei}`.trimEnd(),
    `Thiết bị: ${header.device}`.trimEnd(),
  ];
  if (labor.trim()) lines.push(`Tiền công: ${labor.trim()}`);
  if (discount.trim()) lines.push(`Giảm giá: ${discount.trim()}`);
  parts.forEach((part, i) => {
    lines.push(
      "",
      `Linh kiện ${i + 1}${part.enabled ? "" : " [TẮT]"}`,
      `Tên linh kiện: ${part.name}`.trimEnd(),
      `Yêu cầu thay: ${part.request}`.trimEnd(),
      `Nguồn: ${part.source === "trong kho" ? "Trong kho" : part.source === "ngoài kho" ? "Ngoài kho" : "[Trong kho / Ngoài kho]"}`,
      // Ngoài kho không mang mã kho/giá gốc kho cũ vào mẫu gửi phiếu.
      `Mã kho: ${part.source === "ngoài kho" ? "" : part.sku}`.trimEnd(),
      `Giá gốc: ${part.source === "ngoài kho" ? "" : part.cost}`.trimEnd(),
      `Giá khách: ${part.sale}`.trimEnd(),
      `Trạng thái: ${part.status}`.trimEnd(),
    );
  });
  lines.push("", "[+ Thêm linh kiện]");
  return lines.join("\n");
}

export const ROBOT_TICKET_TEMPLATE_TEXT = buildRobotTicketTemplateText(
  { customer: "", phone: "", imei: "", device: "" },
  [1, 2, 3, 4].map(() => emptyRobotTicketTemplatePart()),
);

/** Tiền trong ô mẫu: 550 = 550.000 (shorthand như nhãn giá), số nhóm
 * nghìn/hậu tố là số thật; trống/hỏng/âm = null. */
export function templateMoney(raw: string): number | null {
  const t = String(raw || "").trim().replace(/\s+/g, "");
  if (!t || t.startsWith("-")) return null;
  const v = parseMoneyToken(t);
  if (v == null) return null;
  return /^\d{1,3}$/.test(t) ? v * 1000 : v;
}

/** Tổng mẫu hiển thị ở tab Phiếu: chỉ khối BẬT, giá khách + công − giảm. */
export function robotTicketTemplateTotal(
  parts: RobotTicketTemplatePart[],
  labor = "",
  discount = "",
): number {
  return robotTicketTemplatePricing(parts, labor, discount).total;
}

/** Tính tiền phiếu hướng 2: thiếu giá khách thì KHÔNG bịa giá — tổng
 * chỉ là tạm tính phần đã có giá, liệt kê khối thiếu giá/thiếu nguồn
 * để UI chặn xác nhận tạo phiếu chính (vẫn lưu bản nháp được). */
export function robotTicketTemplatePricing(
  parts: RobotTicketTemplatePart[],
  labor = "",
  discount = "",
): {
  total: number;
  complete: boolean;
  missingPriceParts: number[];
  missingSourceParts: number[];
} {
  const missingPriceParts: number[] = [];
  const missingSourceParts: number[] = [];
  let subtotal = templateMoney(labor) ?? 0;
  parts.forEach((part, i) => {
    if (!part.enabled) return;
    const named = Boolean(part.name.trim() || part.request.trim() || part.sku.trim());
    if (!named) return;
    const sale = templateMoney(part.sale);
    if (sale == null) missingPriceParts.push(i + 1);
    else subtotal += sale;
    if (!part.source) missingSourceParts.push(i + 1);
  });
  const total = Math.max(0, subtotal - Math.min(templateMoney(discount) ?? 0, subtotal));
  return {
    total,
    complete: missingPriceParts.length === 0 && missingSourceParts.length === 0,
    missingPriceParts,
    missingSourceParts,
  };
}

/** Robot 3 trạng thái (Manus hướng 2): chắc chắn / cần kiểm tra /
 * chưa rõ. Chỉ là nhãn hiển thị suy từ kết quả parser hiện tại,
 * không đổi logic fail-safe/nháp. */
export type RobotResultStateKey = "sure" | "check" | "blocked";
export function robotResultState(result: RobotResult): {
  key: RobotResultStateKey;
  label: string;
  detail: string;
} {
  // Nhãn preview prompt 30/12: Đã nhận diện / Cần kiểm tra / Chưa rõ
  // — hỏi lại / Chưa khớp mã kho. Cảnh báo thông tin (món đã có,
  // nhập thêm vào SKU cũ) không hạ nhãn; cảnh báo thiếu/chưa khớp/
  // vượt tồn/lỗ mới là Cần kiểm tra.
  const warnText = result.warnings.join(" ");
  if (/chưa khớp mã kho|chờ khớp mã kho/i.test(warnText + " " + result.answer)
    && (result.draft?.type === "ticket" || !result.draft)) {
    return {
      key: "check",
      label: "Chưa khớp mã kho",
      detail: "Chọn đúng mã trong kho hoặc ghi rõ ngoài kho — chưa ghi sổ / chưa trừ kho.",
    };
  }
  if (!result.draft && !result.navigate) {
    if (result.ok && result.answer && result.warnings.length === 0) {
      return { key: "sure", label: "Đã nhận diện", detail: "Đã trả lời rõ, không tạo nháp." };
    }
    return {
      key: "blocked",
      label: "Chưa rõ — hỏi lại",
      detail: "Chưa tạo nháp, anh nói rõ lại một ý.",
    };
  }
  if (!result.draft && result.navigate && result.ok) {
    return { key: "sure", label: "Đã nhận diện", detail: "Preview/điều hướng — chưa ghi sổ / chưa trừ kho." };
  }
  const serious = /thiếu|chưa rõ phương thức|chưa có giá|vẫn có thể nhập kho|chưa ghi|chưa chọn|hết hàng|vượt|âm|lỗ|chặn|không hợp lệ|sai hậu tố|mâu thuẫn/i.test(warnText);
  if (result.ok && !serious) {
    return {
      key: "sure",
      label: "Đã nhận diện",
      detail: "Có nháp — anh kiểm rồi xác nhận mới ghi thật. Chưa ghi sổ / chưa trừ kho.",
    };
  }
  return {
    key: "check",
    label: "Cần kiểm tra",
    detail: "Có nháp, còn cảnh báo — kiểm kỹ trước khi xác nhận.",
  };
}

export function isRobotTicketTemplateText(text: string): boolean {
  const p = plain(stripRobotInvisibles(text));
  return p.includes("thong tin phieu")
    || (/\blinh kien\s*1\b/.test(p) && p.includes("ten linh kien") && p.includes("yeu cau thay"));
}

interface RawTemplateBlock {
  n: number;
  enabled: boolean;
  fields: Record<string, string>;
}
const TEMPLATE_HEADER_LABELS: Record<string, string> = {
  "khach": "customer", "khach hang": "customer", "ten khach": "customer",
  "sdt": "phone", "so dien thoai": "phone",
  "imei": "imei",
  "thiet bi": "device", "model": "device", "may": "device",
  "tien cong": "labor", "cong sua": "labor", "cong": "labor",
  "giam gia": "discount", "giam": "discount",
  "tra truoc": "paidBefore", "da thu": "paidBefore",
  "ghi chu": "note", "tinh trang": "condition", "loi": "fault",
};
const TEMPLATE_PART_LABELS: Record<string, string> = {
  "ten linh kien": "name", "ten": "name",
  "yeu cau thay": "request", "yeu cau": "request",
  "nguon": "source",
  "ma kho": "sku", "ma sku": "sku", "sku": "sku", "ma": "sku",
  "gia goc": "cost", "goc": "cost", "von": "cost",
  "gia khach": "sale", "gia ban": "sale", "gia thay": "sale", "khach": "sale", "gia": "sale",
  "trang thai": "status",
};

export function parseTemplateRaw(text: string): { header: Record<string, string>; blocks: RawTemplateBlock[] } {
  const header: Record<string, string> = {};
  const blocks: RawTemplateBlock[] = [];
  let current: RawTemplateBlock | null = null;
  for (const rawLine of String(text || "").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || /^\[\+\s*thêm linh kiện\]$/i.test(line) || plain(line) === "[+ them linh kien]") continue;
    const blockHead = plain(line).match(/^linh kien\s*(\d+)\b(.*)$/);
    if (blockHead) {
      current = {
        n: Number(blockHead[1]),
        enabled: !/\b(tat|off)\b/.test(blockHead[2] || ""),
        fields: {},
      };
      blocks.push(current);
      continue;
    }
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const label = plain(line.slice(0, colon));
    const value = line.slice(colon + 1).trim();
    if (current) {
      const key = TEMPLATE_PART_LABELS[label];
      if (key) current.fields[key] = value;
    } else {
      const key = TEMPLATE_HEADER_LABELS[label];
      if (key) header[key] = value;
    }
  }
  return { header, blocks };
}

export function templateBlockIsEmpty(block: RawTemplateBlock): boolean {
  const f = block.fields;
  const source = plain(f.source || "").replace(/[\[\]]/g, "").trim();
  return !clean(f.name || "") && !clean(f.request || "") && !clean(f.sku || "")
    && !clean(f.cost || "") && !clean(f.sale || "") && !clean(f.status || "")
    && (!source || source === "trong kho / ngoai kho");
}

/** Bật/tắt một khối trong mẫu text: chỉ đổi dấu [TẮT] ở tiêu đề khối,
 * nội dung đã điền giữ nguyên để mở lại. */
export function toggleRobotTicketTemplatePart(text: string, partNumber: number): string {
  return String(text || "").split(/\r?\n/).map((line) => {
    const m = plain(line).match(/^linh kien\s*(\d+)\b/);
    if (!m || Number(m[1]) !== partNumber) return line;
    return /\[\s*TẮT\s*\]/i.test(line) || /\btắt\b/i.test(line)
      ? line.replace(/\s*\[\s*TẮT\s*\]/i, "").replace(/\s*\(tắt\)/i, "")
      : `${line.trimEnd()} [TẮT]`;
  }).join("\n");
}

/** [+ Thêm linh kiện]: thêm khối trống số tiếp theo trước dòng nút. */
export function appendRobotTicketTemplatePart(text: string): string {
  const { blocks } = parseTemplateRaw(text);
  const next = (blocks.length ? Math.max(...blocks.map((b) => b.n)) : 0) + 1;
  const block = [
    `Linh kiện ${next}`,
    "Tên linh kiện:", "Yêu cầu thay:", "Nguồn: [Trong kho / Ngoài kho]",
    "Mã kho:", "Giá gốc:", "Giá khách:", "Trạng thái:",
  ].join("\n");
  const body = String(text || "").replace(/\n?\[\+\s*Thêm linh kiện\]\s*$/i, "").trimEnd();
  return `${body}\n\n${block}\n\n[+ Thêm linh kiện]`;
}

/** Bớt khối trống/thừa: bỏ khối chưa điền gì (giữ tối thiểu 1 khối),
 * khối đã điền/tắt giữ nguyên nội dung, đánh số lại theo thứ tự. */
export function removeEmptyRobotTicketTemplateParts(text: string): string {
  const { header, blocks } = parseTemplateRaw(text);
  const kept = blocks.filter((b) => !templateBlockIsEmpty(b));
  const use = kept.length ? kept : blocks.slice(0, 1);
  const parts: RobotTicketTemplatePart[] = use.map((b) => ({
    enabled: b.enabled,
    name: b.fields.name || "",
    request: b.fields.request || "",
    source: plain(b.fields.source || "").includes("ngoai kho") && !plain(b.fields.source || "").includes("trong kho")
      ? "ngoài kho"
      : plain(b.fields.source || "").trim() === "trong kho" ? "trong kho" : "",
    sku: b.fields.sku || "",
    cost: b.fields.cost || "",
    sale: b.fields.sale || "",
    status: b.fields.status || "",
  }));
  return buildRobotTicketTemplateText(
    { customer: header.customer || "", phone: header.phone || "", imei: header.imei || "", device: header.device || "" },
    parts.length ? parts : [emptyRobotTicketTemplatePart()],
    header.labor || "",
    header.discount || "",
  );
}
