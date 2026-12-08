import { describe, expect, it } from "vitest";
import { filterStateForRole, stripCostsFromOrder } from "../server/tiemmay-store";
import {
  computeDashboardSummary,
  type Order,
  type Product,
  type RepairTicket,
  type StoreDataset,
} from "../shared/money-engine";

function product(over: Partial<Product> & { id: string }): Product {
  return {
    sku: `SKU-${over.id}`,
    name: over.id,
    kind: "phu_kien",
    model: "",
    brand: "",
    color: "",
    imei: "",
    cost: 100_000,
    price: 200_000,
    qty: 1,
    status: "trong_kho",
    rev: 1,
    createdAt: 1,
    ...over,
  };
}

describe("TỔNG THỂ 08/12 — Lọc giá vốn theo role + đếm mã quản tồn", () => {
  it("SALES: getState không còn giá vốn nhưng giữ giá bán/số tiền", () => {
    const state = {
      products: [
        product({ id: "p1", cost: 245_000, price: 550_000, parts: [{ name: "màn", cost: 50_000 }] }),
      ],
      orders: [
        {
          id: "o1",
          ref: "DH1",
          date: "2026-12-01",
          createdAt: 1,
          customerName: "Khách",
          customerPhone: "",
          items: [{ productId: "p1", sku: "SKU-p1", name: "HB", kind: "phu_kien", price: 550_000, cost: 245_000, qty: 1, imei: "", color: "" }],
          total: 550_000,
          costBasisTotal: 245_000,
          method: "tien_mat",
          note: "",
          warrantyMonths: 0,
          touchWarranty: false,
          status: "paid",
          rev: 1,
        } as Order,
      ],
      tickets: [
        {
          id: "t1",
          date: "2026-12-01",
          createdAt: 1,
          status: "da_tra",
          model: "Iphone 12",
          imei: "",
          color: "",
          customerName: "Bé nhung",
          customerPhone: "",
          intake: "",
          note: "",
          partsNote: "",
          unlockPassword: "",
          conditionTags: [],
          accessories: [],
          parts: [{ name: "màn hình", cost: 700_000, sale: 1_700_000, productId: null }],
          laborFee: 0,
          costTotal: 700_000,
          costBasisTotal: 700_000,
          price: 1_700_000,
          warrantyMonths: 3,
          warrantyTest7: false,
          warrantyUntil: null,
          returnDate: null,
          paidAt: null,
          method: "tien_mat",
          rev: 1,
        } as RepairTicket,
      ],
      cash: [],
      bank: { bin: "970422", account: "0901234567", name: "TIEM MAY STORE" },
      rev: 1,
      storeId: "tiemmay_default",
      storeName: "Tiệm Máy",
      tomb: [],
    } as unknown as StoreDataset;

    const sales = filterStateForRole(state, "SALES");
    expect(sales.products[0].cost).toBe(0);
    expect(sales.products[0].price).toBe(550_000); // giá bán giữ nguyên
    expect(sales.products[0].parts?.[0].cost).toBe(0);
    expect(sales.orders[0].costBasisTotal).toBe(0);
    expect(sales.orders[0].items[0].cost).toBe(0);
    expect(sales.orders[0].items[0].price).toBe(550_000);
    expect(sales.orders[0].total).toBe(550_000);
    expect(sales.tickets[0].costTotal).toBe(0);
    expect(sales.tickets[0].costBasisTotal).toBe(0);
    expect(sales.tickets[0].parts[0].cost).toBe(0);
    expect(sales.tickets[0].parts[0].sale).toBe(1_700_000);
    expect(sales.tickets[0].price).toBe(1_700_000);

    // ADMIN không lọc gì (trả đúng object gốc).
    expect(filterStateForRole(state, "ADMIN")).toBe(state);
    // Role lạ/không có cũng lọc như SALES (fail-closed).
    expect(filterStateForRole(state, undefined).products[0].cost).toBe(0);

    // Đơn lẻ từ checkout/addOrderPayment cũng lọc cost.
    const stripped = stripCostsFromOrder(state.orders[0], "SALES");
    expect(stripped.costBasisTotal).toBe(0);
    expect(stripped.items[0].cost).toBe(0);
    expect(stripped.items[0].price).toBe(550_000);
    expect(stripCostsFromOrder(state.orders[0], "ADMIN")).toBe(state.orders[0]);
  });

  it("Dashboard: 'Mã quản tồn' đếm đúng tập tính tiền (trừ cường lực + SIM), không đếm SIM", () => {
    // Cường lực + SIM là dịch vụ, không quản tồn: tiền Vốn/Giá trị bán đã
    // trừ cả 2 (isStockCounted), nên số mã trên cùng panel phải trừ cả 2.
    // Code cũ chỉ trừ cường lực nên đếm thừa 1 mã SIM (35 thay vì 33 live).
    const products = [
      product({ id: "cl1", kind: "cuong_luc", cost: 10_000, price: 50_000, qty: 5 }),
      product({ id: "cl2", kind: "cuong_luc", cost: 10_000, price: 50_000, qty: 5 }),
      product({ id: "sim1", kind: "sim", cost: 80_000, price: 150_000, qty: 2 }),
      product({ id: "pin1", kind: "pin", cost: 100_000, price: 200_000, qty: 0 }),
      product({ id: "pk1", kind: "phu_kien", cost: 100_000, price: 200_000, qty: 3 }),
    ];
    const dash = computeDashboardSummary(products, [], [], [], { year: 2026, month: 12 });
    expect(dash.itemCount).toBe(2); // chỉ pin + phụ kiện là mã quản tồn
    expect(dash.outOfStockCount).toBe(1); // pin hết tồn (SIM/cường lực không tính)
    expect(dash.stockValue).toBe(300_000); // chỉ phụ kiện còn tồn (pin qty 0)
    expect(dash.potentialValue).toBe(600_000);
  });
});
