/**
 * windows-demo-1412.test.ts — hồi quy đợt áp nguyên demo Windows mới 14/12.
 * Số hub/Chi tiền lẻ kiểm bằng fixture tổng hợp qua lõi thật; bố cục khóa
 * ở mức source (probe Chrome kiểm render/bấm thật). Đối chứng âm: helper
 * summarizeTransactionsHub + chiTienLe + bảng demo không có trên code cũ.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  computeCashbookSummary,
  summarizeTransactionsHub,
  type CashEntry,
  type Order,
  type PeriodFilter,
  type RepairTicket,
} from "../shared/money-engine";

const TS = 1796774400000;
const DEC: PeriodFilter = { year: 2026, month: 12 };
const NOV: PeriodFilter = { year: 2026, month: 11 };

function mkOrder(id: string, date: string, price: number, status: Order["status"] = "partial"): Order {
  return {
    id,
    ref: id.toUpperCase(),
    date,
    createdAt: TS,
    customerName: "Khách mẫu",
    customerPhone: "0900000001",
    items: [{ productId: `p_${id}`, sku: id, name: "Món mẫu", kind: "may_iphone", price, cost: price / 2, qty: 1, imei: "", color: "" }], // may_iphone: phụ kiện không bán nợ (10/12)
    total: price,
    method: "tien_mat",
    note: "",
    warrantyMonths: 0,
    touchWarranty: false,
    status,
    rev: 1,
  };
}

function mkTicket(): RepairTicket {
  return {
    id: "tk_dec",
    date: "2026-12-05",
    createdAt: TS,
    status: "da_tra",
    model: "iPhone 12",
    imei: "",
    color: "",
    customerName: "Khách phiếu",
    customerPhone: "0900000002",
    intake: "",
    note: "",
    partsNote: "",
    unlockPassword: "",
    conditionTags: [],
    accessories: [],
    parts: [{ id: "tp1", name: "Pin", cost: 100_000, sale: 400_000, productId: null, src: "manual" }],
    laborFee: 0,
    costTotal: 100_000,
    price: 400_000,
    warrantyMonths: 0,
    warrantyTest7: false,
    warrantyUntil: null,
    returnDate: "2026-12-05",
    paidAt: null,
    method: "tien_mat",
    rev: 1,
  };
}

function mkCash(id: string, kind: "thu" | "chi", amount: number, date: string, extra: Partial<CashEntry> = {}): CashEntry {
  return { id, kind, amount, method: "tien_mat", note: id, date, createdAt: TS, ...extra };
}

const orders = [
  mkOrder("o_dec", "2026-12-03", 500_000),
  mkOrder("o_cancel", "2026-12-04", 900_000, "cancelled"),
  mkOrder("o_nov", "2026-11-03", 300_000, "paid"),
];
const tickets = [mkTicket()];
const cash = [
  mkCash("c_order_dec", "thu", 200_000, "2026-12-03", { orderId: "o_dec" }),
  mkCash("c_ticket_dec", "thu", 100_000, "2026-12-05", { ticketId: "tk_dec", ticketPaymentId: "tp_dec" }),
  mkCash("c_manual_chi_1", "chi", 70_000, "2026-12-06", { category: "operating" }),
  mkCash("c_manual_chi_2", "chi", 30_000, "2026-12-07", { category: "operating" }),
  mkCash("c_manual_thu", "thu", 50_000, "2026-12-08", { category: "operating" }),
  mkCash("c_order_nov", "thu", 300_000, "2026-11-03", { orderId: "o_nov" }),
];

describe("Windows demo mới — số hub Giao dịch + Chi tiền lẻ", () => {
  it("hub T12 khớp tập dòng Đơn hàng: đơn sống + phiếu không đơn, bỏ hủy", () => {
    const hub = summarizeTransactionsHub(orders, tickets, cash, DEC, "collect");
    expect(hub.orderCount).toBe(2);
    expect(hub.total).toBe(900_000);
    expect(hub.paid).toBe(300_000);
    expect(hub.debt).toBe(600_000);
    expect(hub.cashCount).toBe(5);
    expect(hub.rows.map((r) => r.ref).sort()).toEqual(["O_DEC", "Phiếu · iPhone 12"]);
  });

  it("đổi kỳ T12 → T11 số hub đổi đúng", () => {
    const hub = summarizeTransactionsHub(orders, tickets, cash, NOV, "collect");
    expect(hub.orderCount).toBe(1);
    expect(hub.total).toBe(300_000);
    expect(hub.paid).toBe(300_000);
    expect(hub.debt).toBe(0);
    expect(hub.cashCount).toBe(1);
  });

  it("Chi tiền lẻ = tổng chi ghi tay trong kỳ, đổi kỳ số đổi, 2 chế độ tháng cùng định nghĩa", () => {
    expect(computeCashbookSummary(orders, tickets, cash, DEC, "collect").chiTienLe).toBe(100_000);
    expect(computeCashbookSummary(orders, tickets, cash, DEC, "order").chiTienLe).toBe(100_000);
    expect(computeCashbookSummary(orders, tickets, cash, NOV, "collect").chiTienLe).toBe(0);
    // Chi tiền lẻ là một phần của tổng chi, không gồm thu tay.
    const dec = computeCashbookSummary(orders, tickets, cash, DEC, "collect");
    expect(dec.chiCash).toBe(100_000);
    expect(dec.thu).toBe(350_000);
  });
});

describe("Windows demo mới — khóa bố cục, gỡ bố cục cũ", () => {
  const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");
  const shell = read("../components/windows-main-tabs.tsx");
  const inventory = read("../app/(tabs)/inventory.tsx");
  const customers = read("../app/(tabs)/customers.tsx");
  const transactions = read("../app/(tabs)/transactions.tsx");
  const cashbook = read("../app/(tabs)/cashbook.tsx");
  const accounts = read("../app/(tabs)/accounts.tsx");
  const backup = read("../app/(tabs)/backup.tsx");

  it("khung Vitrea top pill 7 mục + lọc kỳ, năm từ availableFilterYears (2026+)", () => {
    for (const label of ["windows-top-nav", "windows-nav-lens", "windows-rail", "Kỳ dữ liệu", "Đổi kỳ", "Cả năm", "Tất cả tuần", "Quầy sửa chữa &amp; bán lẻ"]) {
      expect(shell).toContain(label);
    }
    expect(shell).toContain("availableFilterYears");
    expect(shell).toContain("weeksOfMonth");
    expect(shell).not.toContain("2025");
    expect(shell).not.toContain("Báo cáo tài chính");
    expect(shell).not.toContain("quickTab");
    expect(shell).not.toContain("onAction");
  });

  it("Kho bảng đúng cột demo, không Ẩn Tồn 0, không nút −1/+1", () => {
    for (const label of ["SẢN PHẨM / MÃ", "DANH MỤC", "GIÁ GỐC", "GIÁ BÁN", "LÃI DỰ KIẾN", "TỒN KHO", "THAO TÁC", "+ Nhập hàng (Tự điền SKU)", "Tổng vốn tồn kho", "Giá trị bán dự kiến", "Mặt hàng hiển thị"]) {
      expect(inventory).toContain(label);
    }
    expect(inventory).not.toContain("Ẩn Tồn 0");
    expect(inventory).not.toContain(">−1<");
    expect(inventory).not.toContain(">+1<");
  });

  it("Khách bảng đúng cột demo + Thu nợ thật", () => {
    for (const label of ["KHÁCH HÀNG", "GIAO DỊCH", "TỔNG CHI", "CÒN NỢ", "THAO TÁC", "+ Thêm khách", "Thu nợ"]) {
      expect(customers).toContain(label);
    }
    expect(customers).toContain("addOrderPayment({");
    expect(customers).toContain("addTicketPayment({");
  });

  it("Giao dịch/Sổ quỹ có Chi tiền lẻ; Sao lưu/Tài khoản giữ chức năng thật + STK", () => {
    expect(transactions).toContain("Chi tiền lẻ");
    expect(cashbook).toContain("CHI TIỀN LẺ");
    expect(cashbook).toContain("summary.chiTienLe");
    expect(accounts).toContain("STK nhận chuyển khoản (VietQR)");
    expect(accounts).toContain("updateBank");
    expect(backup).toContain("Sao lưu & Khôi phục");
    expect(backup).toContain("exportBackup");
  });

  it("không hard-import native module mới trong các file bố cục", () => {
    for (const src of [shell, inventory, customers, transactions]) {
      expect(src).not.toContain("expo-clipboard");
      expect(src).not.toContain("expo-sharing");
    }
  });
});
