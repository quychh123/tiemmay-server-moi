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
import { isYmd, todayYmd, toIntVnd, validateIntakeDate } from "../shared/money-engine";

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
  // 14/12 sửa NO-GO checker: kiểm linh kiện/tiền công tại ĐIỂM LƯU, không
  // chỉ ở nút "+ LK ngoài" — lưu thẳng phần đang gõ dở hoặc sửa giá linh
  // kiện đã thêm đều phải qua cùng một luật. Trường optional để test cũ
  // (chỉ model/ngày) giữ nguyên ý nghĩa.
  parts?: Array<{ src?: string; name?: string; cost?: number; sale?: number }>;
  extName?: string;
  extCost?: number;
  extSale?: number;
  laborFee?: number;
  selectedProdId?: string | null;
}

export function validateTicketDraft(
  input: { customerName: string; machines: TicketDraftMachineInput[] },
  today: string = todayYmd(),
  // Form phone nhap dd/mm/yyyy (21/12 demo), web Windows giu YYYY-MM-DD:
  // cau loi ngay phai dung dinh dang nguoi dung dang thay.
  dateFormat: "dmy" | "iso" = "iso",
): string | null {
  if (!input.customerName.trim()) return "Vui lòng nhập tên khách hàng.";
  for (let i = 0; i < input.machines.length; i++) {
    const m = input.machines[i];
    if (!m.model.trim()) return `Máy số ${i + 1}: vui lòng nhập tên/mã máy.`;
    // Ngày tiếp nhận từng máy: để trống thì lấy hôm nay (như server mặc
    // định); ngày tương lai / sai định dạng thì chặn ngay trên giao diện.
    const intakeDateYmd = m.intakeDate.trim() || today;
    const intakeDateError = validateIntakeDate(intakeDateYmd, today);
    if (intakeDateError) {
      return `Máy số ${i + 1}: ${dateFormat === "dmy" ? intakeDateError.replace("YYYY-MM-DD", "dd/mm/yyyy") : intakeDateError}`;
    }
    // Ngày tiếp nhận trên phiếu (13/12, Android): trống thì lấy ngày
    // tiếp nhận; sai định dạng / tương lai thì chặn như ngày tiếp nhận.
    const slipDateYmd = m.slipDate.trim() || intakeDateYmd;
    if (!isYmd(slipDateYmd)) {
      return `Máy số ${i + 1}: Ngày trên phiếu không đúng định dạng ${dateFormat === "dmy" ? "dd/mm/yyyy" : "YYYY-MM-DD"}.`;
    }
    if (slipDateYmd > today) {
      return `Máy số ${i + 1}: Ngày tiếp nhận trên phiếu không được là ngày tương lai.`;
    }
    // Tiền công: ô nhập đã kẹp ≥ 0, trống = 0đ là hợp lệ; âm (nếu lọt
    // qua đường khác) thì chặn, không lưu số sai.
    if (toIntVnd(m.laborFee) < 0) {
      return `Máy số ${i + 1}: Tiền công không được âm.`;
    }
    // Linh kiện NGOÀI KHO đã thêm (kể cả vừa sửa giá gốc/giá thay trong
    // form, kể cả phiếu cũ mở ra sửa): giá tính bắt buộc > 0 và không
    // thấp hơn giá vốn — cùng luật nút "+ LK ngoài" + server.
    for (const p of m.parts ?? []) {
      if (p.src === "cho_khop") {
        const partName = String(p.name || "").trim() || "linh kiện";
        return `Máy số ${i + 1}: Linh kiện "${partName}" đang Chờ khớp mã kho — chọn mã trong kho hoặc bấm Xác nhận ngoài kho trước khi lưu phiếu.`;
      }
      if (p.src !== "ngoai") continue;
      const partName = String(p.name || "").trim() || "linh kiện ngoài kho";
      if (Math.max(0, toIntVnd(p.sale)) <= 0) {
        return `Máy số ${i + 1}: Thiếu giá thay của linh kiện ngoài kho "${partName}" — vui lòng nhập giá tính khách.`;
      }
      if (toIntVnd(p.sale) < toIntVnd(p.cost)) {
        return `Máy số ${i + 1}: Giá tính không được thấp hơn giá vốn linh kiện ngoài kho "${partName}".`;
      }
    }
    // Linh kiện ngoài kho đang gõ dở chưa bấm "+ LK ngoài": handleSaveTicket
    // tự gom vào phiếu (giữ hành vi cũ), nhưng phải qua đúng luật trên —
    // đây là đường vòng checker tái hiện (vốn 100k, giá tính 50k, bấm
    // thẳng Lưu phiếu). Có giá mà chưa có tên cũng chặn, không mất lặng.
    const extName = String(m.extName || "").trim();
    if (extName || toIntVnd(m.extCost) > 0 || toIntVnd(m.extSale) > 0) {
      if (!extName) {
        return `Máy số ${i + 1}: Vui lòng nhập tên linh kiện ngoài kho đang nhập dở, hoặc xóa giá đã nhập.`;
      }
      if (Math.max(0, toIntVnd(m.extSale)) <= 0) {
        return `Máy số ${i + 1}: Vui lòng nhập giá thay (giá tính khách) cho linh kiện ngoài kho.`;
      }
      if (toIntVnd(m.extSale) < toIntVnd(m.extCost)) {
        return `Máy số ${i + 1}: Giá tính không được thấp hơn giá vốn linh kiện ngoài kho.`;
      }
    }
    // Linh kiện KHO đang chọn mà chưa bấm "+ LK kho": trước đây lưu thẳng
    // là mất lặng lựa chọn. Chặn lưu, chỉ rõ cách thêm hoặc bỏ chọn
    // (bấm lại món đang chọn để bỏ — handleSelectWarehouseProduct).
    if (m.selectedProdId) {
      return `Máy số ${i + 1}: Đang chọn linh kiện trong kho chưa thêm vào phiếu — bấm + LK kho để thêm, hoặc bấm lại món đang chọn để bỏ chọn.`;
    }
  }
  return null;
}
