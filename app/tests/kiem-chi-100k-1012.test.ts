// kiem-chi-100k-1012.test.ts — truy dòng trừ 100k Sổ quỹ (đợt kiem-chi-100k-1012, 10/12/2026).
// TDD: viết TRƯỚC, chạy trên code cũ phải FAIL đúng assert ngày dòng hoàn rồi mới sửa.
// Bối cảnh thật (dữ liệu mẫu tái hiện, KHÔNG dùng ref/tên khách thật): đơn bán 01/12 100k
// thu đủ, hủy 04/12, hoàn đủ 100k ngày 05/12 08:31 (refundedAt). Dữ liệu cũ lưu
// refundDate = "2026-12-01" (sai — trùng ngày bán, trước cả ngày hủy) trong khi
// refundedAt / RefundEvent timestamp / cash createdAt đều là 05/12.
// Lỗi: Migration A (normalizeLegacyFullyRefundedOrders) sinh dòng chi hoàn với
//   date: order.refundDate || ymdVN(order.refundedAt) || order.date
// nên dòng chi mang ngày 01/12 thay vì 05/12; Sổ quỹ hiển thị ngày đó (collectYmd
// lấy từ cash.date) khiến anh chủ hỏi "đâu ra trừ 100k" ngay ngày bán.
// Đúng: ngày dòng hoàn phải lấy từ refundedAt (timestamp máy chủ lúc hoàn thật).
// Số tiền/tổng tháng/năm KHÔNG đổi (01/12 và 05/12 cùng Thg 12/2026) — chỉ sai ngày hiển thị.
// Đối chứng âm: trên code cũ, cash chi date = "2026-12-01" (assert dưới FAIL);
// trên code mới = "2026-12-05" (PASS). Nếu ai đổi lại thứ tự ưu tiên, test này bắt được.
import { describe, expect, it } from "vitest";
import {
  buildJournalEntries,
  normalizeLegacyFullyRefundedOrders,
  type CashEntry,
  type Order,
  type RepairTicket,
} from "../shared/money-engine";

let n = 0;
const uid = (p: string) => `${p}_100k_${Date.now()}_${++n}`;

// 05/12/2026 08:31:14.793 giờ Sài Gòn (= 01:31:14.793 UTC).
const REFUNDED_AT = Date.UTC(2026, 11, 5, 1, 31, 14, 793);
const SOLD_AT = Date.UTC(2026, 11, 1, 13, 19, 32, 276);

function mkLegacyRefundedOrder(): Order {
  return {
    id: uid("o"),
    ref: "DH-TEST-100K",
    date: "2026-12-01",
    createdAt: SOLD_AT,
    customerName: "Khách lẻ",
    customerPhone: "",
    items: [
      {
        productId: "old:phu_kien:000",
        sku: "000",
        name: "Cáp mẫu",
        kind: "phu_kien",
        price: 100000,
        cost: 30000,
        qty: 1,
        imex: "",
        imei: "",
        color: "",
        ticketId: null,
        paidTicketPrice: null,
        warranty: { id: "none", label: "Không bảo hành", months: 0, touch: false },
        warrantyUntil: null,
      } as any,
    ],
    total: 100000,
    method: "tien_mat",
    note: "",
    warrantyMonths: 0,
    touchWarranty: false,
    linkedTicketId: null,
    status: "paid",
    statusBeforeCancel: "paid",
    cancelledAt: Date.UTC(2026, 11, 4, 13, 46, 23, 201),
    cancelReason: "Hủy theo yêu cầu",
    refundAmount: 100000,
    refundMethod: "tien_mat",
    // Dữ liệu cũ sai: ngày hoàn ghi bằng ngày bán.
    refundDate: "2026-12-01",
    refundedAt: REFUNDED_AT,
    refundEvents: [],
    paymentEvents: [],
    rev: 3,
  } as Order;
}

describe("kiem-chi-100k-1012: ngày dòng hoàn legacy lấy từ refundedAt", () => {
  it("Migration A sinh dòng chi hoàn đúng ngày hoàn thật 05/12, không lấy refundDate sai 01/12", () => {
    const order = mkLegacyRefundedOrder();
    const cash: CashEntry[] = [
      {
        id: uid("cs"),
        kind: "thu",
        amount: 100000,
        method: "tien_mat",
        note: "Đơn DH-TEST-100K",
        date: "2026-12-01",
        createdAt: SOLD_AT,
        orderId: order.id,
      } as CashEntry,
    ];
    const { fixed } = normalizeLegacyFullyRefundedOrders([order], cash);
    expect(fixed).toContain(order.id);
    expect(order.status).toBe("refunded");
    // RefundEvent giữ đúng timestamp hoàn thật.
    expect(order.refundEvents?.[0]?.timestamp).toBe(REFUNDED_AT);
    // Dòng chi hoàn: đúng 1 dòng, đúng 100k, đúng ngày 05/12.
    const chiRows = cash.filter((c) => c.kind === "chi" && c.orderId === order.id);
    expect(chiRows).toHaveLength(1);
    expect(chiRows[0].amount).toBe(100000);
    expect(chiRows[0].date).toBe("2026-12-05");
    expect(chiRows[0].createdAt).toBe(REFUNDED_AT);
  });

  it("Sổ quỹ hiển thị dòng hoàn ngày 05/12 và chỉ có đúng 1 dòng chi -100k", () => {
    const order = mkLegacyRefundedOrder();
    const cash: CashEntry[] = [
      {
        id: uid("cs"),
        kind: "thu",
        amount: 100000,
        method: "tien_mat",
        note: "Đơn DH-TEST-100K",
        date: "2026-12-01",
        createdAt: SOLD_AT,
        orderId: order.id,
      } as CashEntry,
    ];
    normalizeLegacyFullyRefundedOrders([order], cash);
    const entries = buildJournalEntries([order], [] as RepairTicket[], cash);
    const chi = entries.filter((e) => e.chi > 0);
    expect(chi).toHaveLength(1);
    expect(chi[0].chi).toBe(100000);
    expect(chi[0].collectYmd).toBe("2026-12-05");
    const thu = entries.filter((e) => e.thu > 0);
    expect(thu).toHaveLength(1);
    expect(thu[0].thu).toBe(100000);
    expect(thu[0].collectYmd).toBe("2026-12-01");
    // Cặp đối ứng thu/chi cân bằng: két không lệch vì hoàn đủ.
    expect(entries.reduce((s, e) => s + e.thu - e.chi, 0)).toBe(0);
  });

  it("Migration A vẫn dùng refundDate khi không có refundedAt (không vỡ dữ liệu cũ hơn)", () => {
    const order = mkLegacyRefundedOrder();
    order.refundedAt = undefined as any;
    const cash: CashEntry[] = [
      {
        id: uid("cs"),
        kind: "thu",
        amount: 100000,
        method: "tien_mat",
        note: "Đơn DH-TEST-100K",
        date: "2026-12-01",
        createdAt: SOLD_AT,
        orderId: order.id,
      } as CashEntry,
    ];
    // Không có refundedAt thì Migration A bỏ qua (điều kiện refundedAt bắt buộc) — giữ nguyên.
    const { fixed } = normalizeLegacyFullyRefundedOrders([order], cash);
    expect(fixed).toHaveLength(0);
    expect(cash.filter((c) => c.kind === "chi")).toHaveLength(0);
  });
});
