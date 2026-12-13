/**
 * repairs-form-summary.ts — Helper thuần cho phần tổng tiền của form phiếu
 * tiếp nhận Android (13/12 fix cuộn §5: ẩn dòng tổng = 0đ).
 *
 * File thuần TypeScript, KHÔNG import react-native — để test Vitest import
 * được trực tiếp (test của repo không import file .tsx component).
 * Công thức tiền/lời/vốn vẫn nằm ở helper shared (money-engine); đây chỉ
 * là luật HIỂN THỊ: dòng nào khác 0đ thì hiện, dòng nào = 0đ thì ẩn.
 * Dòng tổng (TỔNG TIỀN MÁY NÀY / TỔNG GIÁ TRỊ PHIẾU / LỜI DỰ KIẾN) luôn hiện,
 * component render riêng, không qua helper này.
 *
 * 13/12 fix lưu phiếu: thêm `validateTicketDraft` — luật validation của
 * `handleSaveTicket` tách ra thành hàm thuần để test được (SĐT khách KHÔNG
 * bắt buộc; tên khách + model từng máy + ngày tiếp nhận/slipDate vẫn bắt).
 */
import { isYmd, todayYmd, validateIntakeDate } from "../shared/money-engine";

export interface SummaryRow {
  key: string;
  label: string;
  value: number;
  profit?: boolean;
}

/** Dòng chi tiết của "Tổng tiền máy này" — chỉ dòng khác 0đ. */
export function machineSummaryDetailRows(t: {
  partsCost: number;
  partsSale: number;
  laborFee: number;
  total: number;
}): SummaryRow[] {
  const rows: SummaryRow[] = [];
  if (t.partsCost !== 0) rows.push({ key: "partsCost", label: "Tổng giá gốc linh kiện:", value: t.partsCost });
  if (t.partsSale !== 0) rows.push({ key: "partsSale", label: "Tổng giá thay linh kiện:", value: t.partsSale });
  if (t.laborFee !== 0) rows.push({ key: "laborFee", label: "Tiền công thợ:", value: t.laborFee });
  const profit = t.total - t.partsCost;
  if (profit !== 0) rows.push({ key: "profit", label: "Lời máy này:", value: profit, profit: true });
  return rows;
}

/** Dòng chi tiết của "Tổng hợp toàn phiếu" — chỉ dòng khác 0đ. */
export function grandSummaryDetailRows(g: {
  partsCost: number;
  partsSale: number;
  laborFee: number;
}): SummaryRow[] {
  const rows: SummaryRow[] = [];
  if (g.partsCost !== 0) rows.push({ key: "partsCost", label: "Tổng giá gốc linh kiện:", value: g.partsCost });
  if (g.partsSale !== 0) rows.push({ key: "partsSale", label: "Tổng giá thay linh kiện:", value: g.partsSale });
  if (g.laborFee !== 0) rows.push({ key: "laborFee", label: "Tiền công thợ:", value: g.laborFee });
  return rows;
}

/**
 * Luật validation của `handleSaveTicket` (repairs.tsx), tách ra thành hàm thuần
 * để test được — câu lỗi giữ nguyên từng chữ như code cũ, chỉ khác: SĐT khách
 * KHÔNG bắt buộc nữa (13/12, anh chốt), nên không còn nhánh check SĐT.
 * IMEI cũng không bắt buộc ở bất cứ đâu (client/server/schema đều optional).
 * Trả về câu lỗi đầu tiên gặp, hoặc null khi hợp lệ.
 */
export interface TicketDraftMachineInput {
  model: string;
  intakeDate: string;
  slipDate: string;
}

export function validateTicketDraft(
  input: { customerName: string; machines: TicketDraftMachineInput[] },
  today: string = todayYmd(),
): string | null {
  if (!input.customerName.trim()) return "Vui lòng nhập tên khách hàng.";
  for (let i = 0; i < input.machines.length; i++) {
    const m = input.machines[i];
    if (!m.model.trim()) return `Máy số ${i + 1}: vui lòng nhập đời máy.`;
    // Ngày tiếp nhận từng máy: để trống thì lấy hôm nay (như server mặc
    // định); ngày tương lai / sai định dạng thì chặn ngay trên giao diện.
    const intakeDateYmd = m.intakeDate.trim() || today;
    const intakeDateError = validateIntakeDate(intakeDateYmd, today);
    if (intakeDateError) return `Máy số ${i + 1}: ${intakeDateError}`;
    // Ngày tiếp nhận trên phiếu (13/12, Android): trống thì lấy ngày
    // tiếp nhận; sai định dạng / tương lai thì chặn như ngày tiếp nhận.
    const slipDateYmd = m.slipDate.trim() || intakeDateYmd;
    if (!isYmd(slipDateYmd)) {
      return `Máy số ${i + 1}: Ngày tiếp nhận trên phiếu không đúng định dạng YYYY-MM-DD.`;
    }
    if (slipDateYmd > today) {
      return `Máy số ${i + 1}: Ngày tiếp nhận trên phiếu không được là ngày tương lai.`;
    }
  }
  return null;
}
