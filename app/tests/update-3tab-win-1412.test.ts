/**
 * update-3tab-win-1412.test.ts — hồi quy đợt Windows 3 tab chính 14/12.
 *
 * Hai lỗi Nặng phải FAIL trên code cũ, PASS trên code mới:
 *  (a) checkout nhận giá đè từ client cho món kho (gửi price: 1 vẫn bán 1đ);
 *  (b) giỏ bán lẻ bấm lại cùng idempotencyKey tạo đơn trùng + trừ kho 2 lần
 *      (trước đây server chỉ replay cho checkout phiếu).
 * Kèm: nhập thêm cộng dồn + giữ SKU/ghi chú, ghi thu/chi tay ngày lùi,
 * và khóa trigger SKU/thu nợ màn Khách/chip Hoàn tiền ở tầng UI.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  addManualCashEntry,
  checkoutOrder,
  loadStoreState,
  upsertProduct,
} from "../server/tiemmay-store";
import { stripTestRecords } from "./strip-test-records";

const stamp = Date.now().toString(36);

async function mkProduct(name: string, price: number, qty: number, note?: string) {
  const res = await upsertProduct({
    name,
    kind: "phu_kien",
    cost: Math.round(price / 2),
    price,
    qty,
    note,
  });
  return res.product;
}

describe("update-3tab-win-1412 — 2 lỗi Nặng + nhập thêm", () => {
  it("Nặng (a): client gửi price: 1 cho món kho 500.000đ vẫn tính giá kho server", async () => {
    const p = await mkProduct(`TEST-3TAB-GIA-${stamp}`, 500_000, 5);
    const res = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ productId: p.id, qty: 1, price: 1 }],
      method: "tien_mat",
      paidAmount: 500_000,
      idempotencyKey: `3tab-gia-${stamp}`,
      operator: "hq6393",
    });
    expect(res.order.total).toBe(500_000);
    expect(res.order.items[0].price).toBe(500_000);
    const rows = res.state.cash.filter((c) => c.orderId === res.order.id && c.kind === "thu");
    expect(rows).toHaveLength(1);
    expect(rows[0].amount).toBe(500_000);
    expect(res.state.products.find((x) => x.id === p.id)?.qty).toBe(4);
    await stripTestRecords({ productIds: [p.id], orderIds: [res.order.id] });
  });

  it("Nặng (b): retry checkout giỏ bán lẻ cùng key trả đơn cũ, không nhân đôi/trừ kho 2 lần", async () => {
    const p = await mkProduct(`TEST-3TAB-TRUNG-${stamp}`, 300_000, 5);
    const key = `3tab-trung-${stamp}`;
    const first = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ productId: p.id, qty: 2 }],
      method: "tien_mat",
      paidAmount: 600_000,
      idempotencyKey: key,
      operator: "hq6393",
    });
    const retry = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ productId: p.id, qty: 2 }],
      method: "tien_mat",
      paidAmount: 600_000,
      idempotencyKey: key,
      operator: "hq6393",
    });
    expect(retry.order.id).toBe(first.order.id);
    expect(retry.state.orders.filter((o) => o.checkoutIdemKey === key)).toHaveLength(1);
    expect(retry.state.products.find((x) => x.id === p.id)?.qty).toBe(3);
    const rows = retry.state.cash.filter((c) => c.orderId === first.order.id && c.kind === "thu");
    expect(rows).toHaveLength(1);
    expect(rows[0].amount).toBe(600_000);
    await stripTestRecords({ productIds: [p.id], orderIds: [first.order.id] });
  });

  it("Nhập thêm cộng dồn: tồn 5 + nhập 3 = 8, giữ nguyên SKU và ghi chú khi không gửi note", async () => {
    const p = await mkProduct(`TEST-3TAB-NHAP-${stamp}`, 200_000, 5, "ghi chú gốc");
    expect(p.sku).toMatch(/^PK-/);
    const res = await upsertProduct({
      id: p.id,
      name: p.name,
      kind: p.kind,
      sku: p.sku,
      cost: p.cost,
      price: p.price,
      qty: 5 + 3,
      // note bỏ trống (undefined) như form nhập thêm không đụng ghi chú
    });
    expect(res.product.qty).toBe(8);
    expect(res.product.sku).toBe(p.sku);
    expect(res.product.note).toBe("ghi chú gốc");
    await stripTestRecords({ productIds: [p.id] });
  });

  it("Ghi thu/chi tay ngày lùi: server giữ đúng ngày gửi lên", async () => {
    const res = await addManualCashEntry({
      kind: "chi",
      amount: 123_000,
      method: "tien_mat",
      category: "operating",
      note: `TEST-3TAB-NGAYLUI-${stamp}`,
      date: "2026-12-01",
    });
    expect(res.entry.date).toBe("2026-12-01");
    const state = await loadStoreState();
    expect(state.cash.find((c) => c.id === res.entry.id)?.date).toBe("2026-12-01");
    await stripTestRecords({ cashIds: [res.entry.id] });
  });
});

describe("update-3tab-win-1412 — khóa UI (trigger SKU / thu nợ / chip Hoàn tiền)", () => {
  const inventory = readFileSync(new URL("../app/(tabs)/inventory.tsx", import.meta.url), "utf8");
  const sales = readFileSync(new URL("../app/(tabs)/sales.tsx", import.meta.url), "utf8");
  const customers = readFileSync(new URL("../app/(tabs)/customers.tsx", import.meta.url), "utf8");
  const cashbook = readFileSync(new URL("../app/(tabs)/cashbook.tsx", import.meta.url), "utf8");

  it("SKU: focus ô SKU tự điền (nhập mới) + nút Tự điền lại SKU + nhập thêm khóa SKU", () => {
    expect(inventory).toContain("onFocus");
    expect(inventory).toContain("refreshAutoSku({ kind, name, model })");
    expect(inventory).toContain("Tự điền lại SKU");
    expect(inventory).toContain('editable={editorMode !== "restock"}');
    expect(inventory).toContain("Đã nhập +${qtyNum}");
    expect(inventory).toContain("(current?.qty ?? 0) + qtyNum");
  });

  it("Giỏ bán lẻ: idemKey ổn định theo chữ ký giỏ, lỗi giữ key để retry", () => {
    expect(sales).toContain("checkoutKeyRef");
    expect(sales).toContain("idempotencyKey: checkoutKeyRef.current.key");
  });

  it("Khách: lọc khách quen ≥3 + thu nợ qua addOrderPayment/addTicketPayment", () => {
    expect(customers).toContain("purchaseCount >= 3");
    expect(customers).toContain("addOrderPayment({");
    expect(customers).toContain("addTicketPayment({");
    expect(customers).not.toContain("addManualCash");
  });

  it("Sổ quỹ: chip Hoàn tiền riêng + ô ngày lùi trong modal ghi tay", () => {
    expect(cashbook).toContain('label: isPhone ? `Hoàn (${hoanCount})` : "Hoàn tiền"');
    expect(cashbook).toContain('testID="manual-cash-date"');
    expect(cashbook).toContain("addManualCash({ kind, amount, method, category, note, date })");
  });
});
