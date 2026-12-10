import { describe, expect, it } from "vitest";
// Điểm 1 — Khóa ẩn lãi ở BACKEND/API cho SALES (10/12, kiem-truoc-dang-vc31-1012).
// Kiểm ở tầng trả dữ liệu (filterStateForRole / strip* / export / preview),
// không phải ở UI: SALES không được thấy vốn/lãi qua BẤT KỲ response nào,
// trừ đúng 2 ngoại lệ có chủ đích của luật 08/12 (ghi rõ dưới từng assert):
//   (E1) products pin/linh_kien GIỮ cost — form phiếu cần "Giá gốc lấy từ kho".
//   (E2) tickets[].parts[] GIỮ cost+sale — form phiếu tự gõ giá này; lược đi
//        thì SALES sửa phiếu sẽ ghi đè cost thật thành 0 (hỏng dữ liệu).
// Mọi đường vốn/lãi còn lại phải = 0 hoặc vắng mặt với SALES, đầy đủ với ADMIN.
// Test thuần hàm, không cần DB (export dùng store bộ nhớ — xem ghi chú cuối).
import {
  exportStoreBackupPayload,
  filterPreviewForRole,
  filterStateForRole,
  stripCostsFromOrder,
  stripCostsFromProduct,
  stripCostsFromTicket,
} from "../server/tiemmay-store";
import type { Order, Product, RepairTicket, StoreDataset } from "../shared/money-engine";
import type { BackupReconciliationPreview } from "../shared/backup-codec";

// Chạy ở chế độ bộ nhớ (không đụng DB clone): xóa DATABASE_URL trước mọi
// lần gọi store — getDb() chỉ đọc env lúc gọi lần đầu trong worker này.
delete (process.env as Record<string, string | undefined>).DATABASE_URL;

function product(over: Partial<Product> & { id: string }): Product {
  return {
    sku: `SKU-${over.id}`,
    name: over.id,
    kind: "phu_kien",
    model: "",
    brand: "",
    color: "",
    imei: "",
    cost: 245_000,
    price: 550_000,
    qty: 1,
    status: "trong_kho",
    rev: 1,
    createdAt: 1,
    ...over,
  };
}

function richState(): StoreDataset {
  return {
    rev: 39,
    storeId: "test",
    storeName: "Test",
    bank: { bin: "", account: "", name: "" },
    products: [
      product({ id: "pk1", cost: 245_000, price: 550_000, parts: [{ name: "màn", cost: 480_000 }] }),
      product({ id: "pin1", kind: "pin", cost: 145_000, price: 250_000 }),
      product({ id: "lk1", kind: "linh_kien", cost: 400_000, price: 700_000 }),
      product({ id: "ip1", kind: "may_iphone", cost: 5_500_000, price: 6_000_000 }),
    ],
    orders: [
      {
        id: "o1",
        ref: "DH-TEST1",
        date: "2026-12-10",
        createdAt: 1,
        customerName: "Khách",
        customerPhone: "",
        items: [{ productId: "pk1", sku: "SKU-pk1", name: "Phụ kiện", kind: "phu_kien", price: 550_000, cost: 245_000, qty: 1, imei: "", color: "" }],
        total: 550_000,
        costBasisTotal: 245_000,
        method: "tien_mat",
        note: "",
        warrantyMonths: 0,
        touchWarranty: false,
        status: "paid",
        paymentEvents: [{ paymentId: "pe1", orderId: "o1", amount: 550_000, paymentMethod: "tien_mat", timestamp: 1 }],
        rev: 1,
      } as Order,
    ],
    tickets: [
      {
        id: "t1",
        date: "2026-12-10",
        createdAt: 1,
        status: "da_tra",
        model: "13 Pro Max",
        imei: "",
        color: "",
        customerName: "Khách",
        customerPhone: "",
        intake: "",
        note: "",
        partsNote: "",
        unlockPassword: "",
        conditionTags: [],
        accessories: [],
        parts: [{ id: "pt1", name: "Màn", cost: 940_000, sale: 1_500_000, productId: null }],
        laborFee: 0,
        costTotal: 940_000,
        costBasisTotal: 940_000,
        price: 1_500_000,
        warrantyMonths: 0,
        warrantyTest7: false,
        warrantyUntil: null,
        returnDate: null,
        paidAt: "2026-12-10",
        method: "tien_mat",
        rev: 1,
      } as RepairTicket,
    ],
    cash: [
      { id: "c1", kind: "thu", amount: 550_000, method: "tien_mat", note: "Thu đơn", date: "2026-12-10", orderId: "o1", createdAt: 1 },
      { id: "c2", kind: "thu", amount: 1_500_000, method: "tien_mat", note: "Thu phiếu", date: "2026-12-10", ticketId: "t1", createdAt: 2 },
    ],
  };
}

describe("KAL-1: filterStateForRole — SALES không thấy vốn/lãi (trừ 2 ngoại lệ 08/12)", () => {
  it("đơn: items[].cost + costBasisTotal → 0", () => {
    const s = filterStateForRole(richState(), "SALES");
    expect(s.orders[0].items[0].cost).toBe(0);
    expect(s.orders[0].costBasisTotal).toBe(0);
    // Tiền thu/nợ vẫn thấy (SALES cần bán + thu nợ) — chỉ vốn bị lược.
    expect(s.orders[0].total).toBe(550_000);
    expect(s.orders[0].paymentEvents?.length).toBe(1);
  });
  it("phiếu: costTotal + costBasisTotal → 0; parts[].cost GIỮ (ngoại lệ E2)", () => {
    const s = filterStateForRole(richState(), "SALES");
    expect(s.tickets[0].costTotal).toBe(0);
    expect(s.tickets[0].costBasisTotal).toBe(0);
    expect(s.tickets[0].parts[0].cost).toBe(940_000); // E2 có chủ đích
    expect(s.tickets[0].parts[0].sale).toBe(1_500_000);
    expect(s.tickets[0].price).toBe(1_500_000);
  });
  it("sản phẩm: phu_kien/may cost → 0; pin/linh_kien GIỮ (ngoại lệ E1); parts máy chỉ còn tên", () => {
    const s = filterStateForRole(richState(), "SALES");
    const byId = Object.fromEntries(s.products.map((p) => [p.id, p]));
    expect(byId.pk1.cost).toBe(0);
    expect(byId.ip1.cost).toBe(0);
    expect(byId.pin1.cost).toBe(145_000); // E1 có chủ đích
    expect(byId.lk1.cost).toBe(400_000); // E1 có chủ đích
    expect(byId.pk1.parts).toEqual([{ name: "màn" }]);
    expect(byId.pk1.parts?.[0]).not.toHaveProperty("cost");
  });
  it("dòng tiền (cash) không mang vốn/lãi nên giữ nguyên — SALES vẫn thấy tiền thu", () => {
    const s = filterStateForRole(richState(), "SALES");
    expect(s.cash).toHaveLength(2);
    expect(s.cash[0].amount).toBe(550_000);
  });
  it("role lạ/undefined fail-closed như SALES; ADMIN nguyên vẹn", () => {
    const st = richState();
    expect(filterStateForRole(st, undefined).orders[0].items[0].cost).toBe(0);
    expect(filterStateForRole(st, undefined).products[0].cost).toBe(0);
    const admin = filterStateForRole(st, "ADMIN");
    expect(admin).toBe(st);
    expect(admin.orders[0].items[0].cost).toBe(245_000);
    expect(admin.tickets[0].costTotal).toBe(940_000);
    expect(admin.products[0].cost).toBe(245_000);
  });
});

describe("KAL-2: strip* — đơn/phiếu/sản phẩm lẻ trả về từ mutation cũng lọc như getState", () => {
  it("stripCostsFromOrder lược items[].cost + costBasisTotal cho SALES, giữ cho ADMIN", () => {
    const st = richState();
    expect(stripCostsFromOrder(st.orders[0], "SALES").items[0].cost).toBe(0);
    expect(stripCostsFromOrder(st.orders[0], "SALES").costBasisTotal).toBe(0);
    expect(stripCostsFromOrder(st.orders[0], "ADMIN").items[0].cost).toBe(245_000);
  });
  it("stripCostsFromTicket lược costTotal, GIỮ parts[].cost (E2)", () => {
    const st = richState();
    const sales = stripCostsFromTicket(st.tickets[0], "SALES");
    expect(sales.costTotal).toBe(0);
    expect(sales.parts?.[0].cost).toBe(940_000);
    expect(stripCostsFromTicket(st.tickets[0], "ADMIN").costTotal).toBe(940_000);
  });
  it("stripCostsFromProduct lược cost phu_kien, GIỮ cost pin (E1)", () => {
    const st = richState();
    expect(stripCostsFromProduct(st.products[0], "SALES").cost).toBe(0);
    expect(stripCostsFromProduct(st.products[1], "SALES").cost).toBe(145_000);
    expect(stripCostsFromProduct(st.products[0], "ADMIN").cost).toBe(245_000);
  });
});

describe("KAL-3: sao lưu + xem trước — SALES không lọt vốn/lãi qua file/preview", () => {
  it("exportStoreBackupPayload SALES: scope ban, vốn đã lược như getState", async () => {
    const payload = await exportStoreBackupPayload("SALES");
    expect(payload.scope).toBe("ban");
    // File SALES tự xuất: cost từng món đã lược theo cùng luật (pin/linh_kien giữ).
    // (Dataset ở đây là seed bộ nhớ, không phải richState() trên — chỉ khóa
    // luật lọc, không khóa nội dung seed.)
    expect((payload.data.orders as Array<{ items: Array<{ cost: number }> }>).every((o) => o.items.every((i) => i.cost === 0))).toBe(true);
    expect((payload.data.tickets as Array<{ costTotal: number }>).every((t) => t.costTotal === 0)).toBe(true);
    const admin = await exportStoreBackupPayload("ADMIN");
    expect(admin.scope).toBe("kho");
  });
  it("filterPreviewForRole SALES: ẩn lời/vốn/tồn, giữ doanh thu + công nợ", () => {
    const preview = {
      incomingFinancials: { year: 2026, revenue: 17_340_000, grossProfit: 11_409_200, netProfit: 11_409_200, thu: 17_440_000, chiCash: 100_000, vonBan: 5_930_800, allTimeBalance: 17_340_000, debtTotal: 9_700_000, stockValue: 6_674_000, reconciled: true, refundedOrderCount: 1, partialOrderCount: 2 },
      mergedFinancials: { year: 2026, revenue: 17_340_000, grossProfit: 11_409_200, netProfit: 11_409_200, allTimeBalance: 17_340_000, debtTotal: 9_700_000, stockValue: 6_674_000, reconciled: true },
      diffs: {},
    } as unknown as BackupReconciliationPreview;
    const s = filterPreviewForRole(preview, "SALES");
    expect(s.incomingFinancials.grossProfit).toBe(0);
    expect(s.incomingFinancials.netProfit).toBe(0);
    expect(s.incomingFinancials.vonBan).toBe(0);
    expect(s.incomingFinancials.stockValue).toBe(0);
    expect(s.mergedFinancials.grossProfit).toBe(0);
    expect(s.mergedFinancials.stockValue).toBe(0);
    expect(s.incomingFinancials.revenue).toBe(17_340_000);
    expect(s.incomingFinancials.debtTotal).toBe(9_700_000);
    const a = filterPreviewForRole(preview, "ADMIN");
    expect(a.incomingFinancials.grossProfit).toBe(11_409_200);
  });
});
