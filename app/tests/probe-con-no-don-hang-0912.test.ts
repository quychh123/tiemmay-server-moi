import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import {
  buildTicketOnlyOrderRows,
  formatVnd,
  ORDER_STATUS_LABELS,
  summarizeOrderPayment,
  type CashEntry,
  type Order,
  type RepairTicket,
} from "../shared/money-engine";

// Probe "Còn nợ" đơn hàng (09/12, anh báo): đơn trả 1 phần thì trạng thái
// phải hiện "Còn nợ" + số nợ còn lại, và "Đã thu" phải hiện đúng số đã thu
// thật — KHÔNG dùng "Trả 1 phần"/"Trả một phần" làm nhãn trạng thái.
// Ca anh cho: (A) tổng 5.500.000đ / đã thu 2.000.000đ / còn nợ 3.500.000đ;
// (B) tổng 6.000.000đ / đã thu 3.000.000đ / còn nợ 3.000.000đ.
// Probe này PHẢI FAIL trên code cũ (nhãn "Trả một phần", thẻ đơn trả 1 phần
// không có dòng "Đã thu") và PASS trên code mới. Chạy trên money-engine thật
// + đọc source orders.tsx thật (không mock UI).

function order(total: number, status: Order["status"] = "partial"): Order {
  return {
    id: "o-probe",
    ref: "DH-PROBE",
    customerName: "Khách probe",
    customerPhone: "",
    items: [{ id: "it1", name: "Máy probe", qty: 1, price: total }],
    total,
    status,
    createdAt: 1765240000000,
  } as unknown as Order;
}

function thu(id: string, orderId: string, amount: number): CashEntry {
  return { id, kind: "thu", amount, method: "tien_mat", date: "2026-12-09", orderId, createdAt: 1 } as CashEntry;
}

function ticket(price: number, paid: number): { t: RepairTicket; cash: CashEntry[] } {
  const t = {
    id: "tk-probe",
    customerName: "Khách probe",
    model: "iPhone probe",
    price,
    status: "da_tra",
    // paymentModel "debt" = trả máy theo công nợ (vd Ron): phiếu chưa thu
    // đồng nào thì KHÔNG được suy diễn legacy "đã thu đủ" (money-engine
    // chỉ suy diễn thu đủ khi paymentModel !== "debt").
    paymentModel: "debt",
    createdAt: 1765240000000,
  } as unknown as RepairTicket;
  const cash: CashEntry[] =
    paid > 0
      ? [{ id: "c-tk", kind: "thu", amount: paid, method: "tien_mat", date: "2026-12-09", ticketId: "tk-probe", ticketPaymentId: "tp1", createdAt: 1 } as CashEntry]
      : [];
  return { t, cash };
}

describe("probe con-no don-hang 0912: nhan trang thai + so da thu / con no", () => {
  it("nhan trang thai don tra 1 phan la 'Còn nợ' (khong phai 'Trả một phần')", () => {
    expect(ORDER_STATUS_LABELS.partial).toBe("Còn nợ");
    expect(ORDER_STATUS_LABELS.paid).toBe("Đã thanh toán");
    expect(ORDER_STATUS_LABELS.cancelled).toBe("Đã hủy");
    expect(ORDER_STATUS_LABELS.refunded).toBe("Đã hoàn đủ"); // v6 (09/12): "Đã hoàn tiền" → "Đã hoàn đủ"
  });

  it("ca A cua anh: tong 5.500.000 / da thu 2.000.000 / con no 3.500.000", () => {
    const sum = summarizeOrderPayment(order(5_500_000), [thu("c1", "o-probe", 2_000_000)]);
    expect(sum.paidTotal).toBe(2_000_000);
    expect(sum.balanceDue).toBe(3_500_000);
    expect(sum.paymentStatus).toBe("partial");
    expect(formatVnd(sum.paidTotal)).toBe("2.000.000đ");
    expect(formatVnd(sum.balanceDue)).toBe("3.500.000đ");
  });

  it("ca B cua anh: tong 6.000.000 / da thu 3.000.000 / con no 3.000.000", () => {
    const sum = summarizeOrderPayment(order(6_000_000), [thu("c1", "o-probe", 3_000_000)]);
    expect(sum.paidTotal).toBe(3_000_000);
    expect(sum.balanceDue).toBe(3_000_000);
    expect(sum.paymentStatus).toBe("partial");
    expect(formatVnd(sum.paidTotal)).toBe("3.000.000đ");
    expect(formatVnd(sum.balanceDue)).toBe("3.000.000đ");
  });

  it("ca bien: tra nhieu lan van cong dung so da thu that", () => {
    const sum = summarizeOrderPayment(order(5_500_000), [
      thu("c1", "o-probe", 1_000_000),
      thu("c2", "o-probe", 1_000_000),
    ]);
    expect(sum.paidTotal).toBe(2_000_000);
    expect(sum.balanceDue).toBe(3_500_000);
  });

  it("ca bien: tra du -> khong con no (khong hien 'Còn nợ')", () => {
    const sum = summarizeOrderPayment(order(5_500_000, "paid"), [thu("c1", "o-probe", 5_500_000)]);
    expect(sum.paidTotal).toBe(5_500_000);
    expect(sum.balanceDue).toBe(0);
    expect(sum.paymentStatus).toBe("paid");
  });

  it("ca bien: chua tra dong nao -> no du tong (dong phieu khong don, vd Ron)", () => {
    const { t, cash } = ticket(1_500_000, 0);
    const rows = buildTicketOnlyOrderRows([], [t], cash);
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("partial");
    expect(rows[0].paidTotal).toBe(0);
    expect(rows[0].balanceDue).toBe(1_500_000);
    expect(ORDER_STATUS_LABELS[rows[0].status]).toBe("Còn nợ");
  });

  it("ca bien: dong phieu tra 1 phan cung hien 'Còn nợ' + dung so", () => {
    const { t, cash } = ticket(5_500_000, 2_000_000);
    const rows = buildTicketOnlyOrderRows([], [t], cash);
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("partial");
    expect(rows[0].paidTotal).toBe(2_000_000);
    expect(rows[0].balanceDue).toBe(3_500_000);
  });

  it("ca bien: don da huy / da hoan khong con no", () => {
    const cancelled = summarizeOrderPayment(order(5_500_000, "cancelled"), [thu("c1", "o-probe", 2_000_000)]);
    expect(cancelled.balanceDue).toBe(0);
    expect(cancelled.paymentStatus).toBe("not_due");
    const refunded = summarizeOrderPayment(order(5_500_000, "refunded"), [thu("c1", "o-probe", 2_000_000)]);
    expect(refunded.balanceDue).toBe(0);
    expect(refunded.paymentStatus).toBe("not_due");
  });

  it("man Don hang: chip loc + the don + hop thoai khoi phuc dung 'Còn nợ', co ca 2 dong 'Đã thu' va 'Còn nợ'", () => {
    const src = fs.readFileSync(path.join(__dirname, "../app/(tabs)/orders.tsx"), "utf8");
    // Chip loc: "Còn nợ (N)" — khong con "Trả 1 phần" lam nhan loc trang thai.
    expect(src).toContain("Còn nợ (${counts.partial})");
    expect(src).not.toContain("Trả 1 phần (${counts.partial})");
    // v6 (09/12): 2 hang chip tach rieng thanh toan / hoan-huy; the don co 2 o
    // "Đã thu" + "Còn nợ" (moneyBox) + thanh tien do + nut "+ Thu thêm tiền".
    expect(src).toContain("Đã thu đủ (${counts.paid})");
    expect(src).toContain("Hoàn 1 phần (${counts.partialRefund})");
    expect(src).toContain("Đã hoàn đủ (${counts.refunded})");
    expect(src).toContain("THANH TOÁN");
    expect(src).toContain("HOÀN / HỦY ĐƠN");
    expect(src).toContain(">Đã thu</Text>");
    expect(src).toContain("{formatVnd(row.paidTotal)}");
    expect(src).toContain(">Còn nợ</Text>");
    expect(src).toContain("{formatVnd(row.balanceDue)}");
    expect(src).toContain("+ Thu thêm tiền");
    // Hop thoai khoi phuc don da hoan: nhan trang thai cu cung la "Còn nợ".
    expect(src).toContain('Đưa đơn trở lại trạng thái "${unrefundTarget?.statusBeforeCancel === "partial" ? "Còn nợ"');
    // Khong con "Trả 1 phần" / "Trả một phần" nao dung lam nhan trang thai trong man nay.
    expect(src).not.toContain("Trả 1 phần");
    expect(src).not.toContain("Trả một phần");
  });

  it("GIU NGUYEN: 'Trả một phần' chi con la nhan HANH DONG o man Ban hang (nut khach tra 1 phan / ghi no)", () => {
    const sales = fs.readFileSync(path.join(__dirname, "../app/(tabs)/sales.tsx"), "utf8");
    expect(sales).toContain("Khách trả một phần / ghi nợ");
  });
});
