/**
 * giam-gia-gio-hang-1112.test.ts — 18 test bắt buộc của prompt
 * "THÊM GIẢM GIÁ TRONG GIỎ HÀNG, KHÔNG ẢNH HƯỞNG LÕI TIỀN" (11/12).
 *
 * Toàn bộ dữ liệu mẫu là giả: tên TEST-GG-*, SĐT 0900000000, IMEI rỗng —
 * không dùng dữ liệu thật / tên thật / SĐT thật / IMEI thật.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import {
  INITIAL_CART_DISCOUNT_UI_STATE,
  resolveCartDiscount,
  type CartDiscountUiState,
} from "../app/(tabs)/sales";
import {
  cancelOrder,
  checkoutOrder,
  createRepairTicket,
  filterStateForRole,
  loadStoreState,
  refundOrder,
  stripCostsFromOrder,
  upsertProduct,
} from "../server/tiemmay-store";
import {
  calcCartDiscount,
  calcPhoneDiscount,
  computeOrderPaymentState,
  summarizeTicketPayment,
} from "../shared/money-engine";
import {
  createHqBackupPayload,
  normalizeBackupToDataset,
} from "../shared/backup-codec";
import { stripTestRecords } from "./strip-test-records";

// sales.tsx là màn React Native — mock mọi import UI/hook, chỉ giữ
// money-engine thật (helper thuần cần kiểm nằm cùng file màn).
// Đối chứng âm: code cũ không export INITIAL_CART_DISCOUNT_UI_STATE /
// resolveCartDiscount → import fail → test 19 FAIL.
vi.mock("expo-router", () => ({ useRouter: () => ({}) }));
vi.mock("react-native", () => ({
  Modal: () => null,
  // N1-fix (pha 1): sales.tsx import @/constants/theme → lib/_core/theme.ts
  // gọi Platform.select ở top-level; mock phải có Platform đúng API thật
  // (chọn theo OS, fallback default) — như 3 test pha 1 đã bổ sung.
  Platform: { OS: "android", select: (spec: Record<string, unknown>) => spec.android ?? spec.default },
  Pressable: () => null,
  ScrollView: () => null,
  StyleSheet: { create: (s: unknown) => s },
  Text: () => null,
  TextInput: () => null,
  useWindowDimensions: () => ({ width: 390, height: 844 }),
  View: () => null,
}));
vi.mock("@/components/product-iso-icon", () => ({ ProductIsoIcon: () => null }));
vi.mock("@/components/squircle-icon", () => ({ SquircleIcon: () => null }));
vi.mock("@/components/lumelle-ui", () => ({ LumelleChip: () => null, LumelleHead: () => null }));
vi.mock("@/components/money-input", () => ({ MoneyInput: () => null }));
vi.mock("@/components/period-bar", () => ({ ToastBanner: () => null }));
vi.mock("@/components/refresh-latest-button", () => ({
  RefreshLatestButton: () => null,
}));
vi.mock("@/components/screen-container", () => ({
  ScreenContainer: () => null,
}));
vi.mock("@/components/ui/icon-symbol", () => ({ IconSymbol: () => null }));
vi.mock("@/components/vietqr-modal", () => ({ VietQrModal: () => null }));
vi.mock("@/hooks/use-bank-payment-qr", () => ({
  useBankPaymentQr: () => ({}),
}));
vi.mock("@/hooks/use-colors", () => ({ useColors: () => ({}) }));
vi.mock("@/hooks/use-is-admin", () => ({
  useIsAdmin: () => ({ isAdmin: true }),
}));
vi.mock("@/lib/store-provider", () => ({ useStore: () => ({}) }));

let seq = 0;
function tag(): string {
  seq += 1;
  return `TEST-GG-${Date.now()}-${seq}`;
}

const created = {
  products: new Set<string>(),
  orders: new Set<string>(),
  tickets: new Set<string>(),
};
afterEach(async () => {
  await stripTestRecords({
    productIds: [...created.products],
    orderIds: [...created.orders],
    ticketIds: [...created.tickets],
  });
  created.products.clear();
  created.orders.clear();
  created.tickets.clear();
});

async function mkAccessory(price: number, cost: number, qty = 5) {
  const res = await upsertProduct({
    name: tag(),
    kind: "phu_kien",
    cost,
    price,
    qty,
  });
  created.products.add(res.product.id);
  return res.product;
}

async function mkPhone(price: number, cost: number) {
  const res = await upsertProduct({
    name: tag(),
    kind: "may_iphone",
    cost,
    price,
    qty: 1,
  });
  created.products.add(res.product.id);
  return res.product;
}

describe("giảm giá giỏ hàng — công thức chung (calcCartDiscount / calcPhoneDiscount)", () => {
  it("1. Không giảm giá: tổng tiền giữ nguyên", () => {
    expect(calcCartDiscount("money", 0, 500_000)).toBeUndefined();
    expect(calcCartDiscount("percent", 0, 500_000)).toBeUndefined();
    expect(calcPhoneDiscount("money", 0, 10_000_000)).toBeUndefined();
    const subtotal = 10_000_000;
    expect(Math.max(0, subtotal - 0)).toBe(10_000_000);
  });

  it("2. Giảm theo số tiền cho đơn điện thoại", () => {
    const d = calcCartDiscount("money", 500_000, 10_000_000);
    expect(d).toEqual({
      mode: "money",
      input: 500_000,
      amount: 500_000,
      phoneSubtotal: 10_000_000,
    });
    expect(Math.max(0, 10_000_000 - (d?.amount ?? 0))).toBe(9_500_000);
  });

  it("3. Giảm theo phần trăm cho đơn điện thoại", () => {
    const d = calcCartDiscount("percent", 10, 10_000_000);
    expect(d).toEqual({
      mode: "percent",
      input: 10,
      amount: 1_000_000,
      phoneSubtotal: 10_000_000,
    });
    expect(Math.max(0, 10_000_000 - (d?.amount ?? 0))).toBe(9_000_000);
  });

  it("4. Giảm không vượt quá tổng tiền (cap theo cơ sở, % cap 100)", () => {
    expect(calcCartDiscount("money", 15_000_000, 10_000_000)?.amount).toBe(
      10_000_000,
    );
    expect(calcCartDiscount("percent", 150, 10_000_000)?.amount).toBe(
      10_000_000,
    );
    // calcPhoneDiscount cũ delegate về hàm chung, hành vi không đổi.
    expect(calcPhoneDiscount("money", 15_000_000, 10_000_000)?.amount).toBe(
      10_000_000,
    );
    expect(calcPhoneDiscount("percent", 150, 10_000_000)?.amount).toBe(
      10_000_000,
    );
  });

  it("5. Giảm 100% cho đơn điện thoại: tổng tiền bằng 0, không âm", () => {
    const d = calcCartDiscount("percent", 100, 10_000_000);
    expect(d?.amount).toBe(10_000_000);
    const total = Math.max(0, 10_000_000 - (d?.amount ?? 0));
    expect(total).toBe(0);
    expect(total).toBeGreaterThanOrEqual(0);
  });
});

describe("giảm giá giỏ hàng — checkoutOrder (store)", () => {
  it("6. Giảm theo số tiền cho giỏ phụ kiện/dịch vụ: 500.000đ − 50.000đ = 450.000đ", async () => {
    const prod = await mkAccessory(500_000, 300_000);
    const res = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ productId: prod.id, qty: 1 }],
      method: "tien_mat",
      discountMode: "money",
      discountInput: 50_000,
    });
    created.orders.add(res.order.id);
    expect(res.order.total).toBe(450_000);
    expect(res.order.discount).toEqual({
      mode: "money",
      input: 50_000,
      amount: 50_000,
      phoneSubtotal: 500_000,
    });
    expect(res.order.status).toBe("paid");
  });

  it("7. Giảm theo phần trăm cho giỏ phụ kiện/dịch vụ: 500.000đ − 10% = 450.000đ", async () => {
    const prod = await mkAccessory(500_000, 300_000);
    const res = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ productId: prod.id, qty: 1 }],
      method: "tien_mat",
      discountMode: "percent",
      discountInput: 10,
    });
    created.orders.add(res.order.id);
    expect(res.order.total).toBe(450_000);
    expect(res.order.discount).toEqual({
      mode: "percent",
      input: 10,
      amount: 50_000,
      phoneSubtotal: 500_000,
    });
    expect(res.order.status).toBe("paid");
  });

  it("8. Giỏ phụ kiện/dịch vụ sau giảm vẫn bắt buộc thanh toán đủ (trả đủ 450.000đ → không nợ)", async () => {
    const prod = await mkAccessory(500_000, 300_000);
    const res = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ productId: prod.id, qty: 1 }],
      method: "tien_mat",
      discountMode: "money",
      discountInput: 50_000,
      paidAmount: 450_000,
    });
    created.orders.add(res.order.id);
    expect(res.order.status).toBe("paid");
    expect(computeOrderPaymentState(res.order, []).debtAmount).toBe(0);
  });

  it("9. Giỏ phụ kiện/dịch vụ trả thiếu bị backend từ chối đúng câu prompt, tồn kho không đổi", async () => {
    const prod = await mkAccessory(500_000, 300_000);
    await expect(
      checkoutOrder({
      customerName: "Khách mẫu",
        items: [{ productId: prod.id, qty: 1 }],
        method: "tien_mat",
        discountMode: "money",
        discountInput: 50_000,
        paidAmount: 400_000,
      }),
    ).rejects.toThrow(
      "Phụ kiện/dịch vụ phải thanh toán đủ sau khi giảm giá, không ghi công nợ.",
    );
    await expect(
      checkoutOrder({
      customerName: "Khách mẫu",
        items: [{ productId: prod.id, qty: 1 }],
        method: "tien_mat",
        discountMode: "money",
        discountInput: 50_000,
        paidAmount: 0,
      }),
    ).rejects.toThrow(
      "Phụ kiện/dịch vụ phải thanh toán đủ sau khi giảm giá, không ghi công nợ.",
    );
    const after = await loadStoreState();
    expect(after.products.find((p) => p.id === prod.id)?.qty).toBe(5);
    expect(
      after.orders.some((o) => o.items.some((it) => it.productId === prod.id)),
    ).toBe(false);
  });

  it("10. Giỏ điện thoại trả trước một phần vẫn tính công nợ đúng (10.000.000đ − 1.000.000đ, trả 5.000.000đ → nợ 4.000.000đ)", async () => {
    const prod = await mkPhone(10_000_000, 3_000_000);
    const res = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ productId: prod.id, qty: 1 }],
      method: "tien_mat",
      discountMode: "money",
      discountInput: 1_000_000,
      paidAmount: 5_000_000,
    });
    created.orders.add(res.order.id);
    expect(res.order.total).toBe(9_000_000);
    expect(res.order.discount?.amount).toBe(1_000_000);
    expect(res.order.status).toBe("partial");
    expect(computeOrderPaymentState(res.order, []).debtAmount).toBe(4_000_000);
  });

  it("11. Giá vốn không thay đổi sau khi giảm giá (máy vốn 3.000.000đ vẫn 3.000.000đ)", async () => {
    const prod = await mkPhone(10_000_000, 3_000_000);
    const res = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ productId: prod.id, qty: 1 }],
      method: "tien_mat",
      discountMode: "money",
      discountInput: 1_000_000,
      paidAmount: 9_000_000,
    });
    created.orders.add(res.order.id);
    expect(res.order.items[0].cost).toBe(3_000_000);
    expect(res.order.total).toBe(9_000_000);
    const after = await loadStoreState();
    expect(after.products.find((p) => p.id === prod.id)?.cost).toBe(3_000_000);
  });

  it("12. Tồn kho không thay đổi sai sau khi giảm giá (phụ kiện 5 → 4, máy 1 → 0/đã bán)", async () => {
    const acc = await mkAccessory(500_000, 300_000, 5);
    const phone = await mkPhone(10_000_000, 3_000_000);
    const res = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [
        { productId: acc.id, qty: 1 },
        { productId: phone.id, qty: 1 },
      ],
      method: "tien_mat",
      discountMode: "money",
      discountInput: 1_000_000,
      paidAmount: 9_500_000,
    });
    created.orders.add(res.order.id);
    expect(res.order.total).toBe(9_500_000);
    const after = await loadStoreState();
    expect(after.products.find((p) => p.id === acc.id)?.qty).toBe(4);
    expect(after.products.find((p) => p.id === phone.id)?.qty).toBe(0);
    expect(after.products.find((p) => p.id === phone.id)?.status).toBe(
      "da_ban",
    );
  });

  it("13. Payment chỉ ghi đúng số tiền khách trả thật (450.000đ sau giảm)", async () => {
    const prod = await mkAccessory(500_000, 300_000);
    const res = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ productId: prod.id, qty: 1 }],
      method: "tien_mat",
      discountMode: "money",
      discountInput: 50_000,
      paidAmount: 450_000,
    });
    created.orders.add(res.order.id);
    expect(res.order.paymentEvents).toHaveLength(1);
    expect(res.order.paymentEvents?.[0].amount).toBe(450_000);
    const cash = res.state.cash.filter((c) => c.orderId === res.order.id);
    expect(cash).toHaveLength(1);
    expect(cash[0].amount).toBe(450_000);
  });

  it("14. Không tạo dòng chi sổ quỹ cho giảm giá (chỉ 1 dòng thu 450.000đ, không dòng chi)", async () => {
    const prod = await mkAccessory(500_000, 300_000);
    const res = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ productId: prod.id, qty: 1 }],
      method: "tien_mat",
      discountMode: "money",
      discountInput: 50_000,
      paidAmount: 450_000,
    });
    created.orders.add(res.order.id);
    const cash = res.state.cash.filter((c) => c.orderId === res.order.id);
    expect(cash.filter((c) => c.kind === "chi")).toHaveLength(0);
    expect(cash.filter((c) => c.kind === "thu")).toHaveLength(1);
    expect(cash.some((c) => c.amount === 50_000)).toBe(false);
  });

  it("15. Hủy/hoàn đơn sau giảm giá tính đúng số tiền đã thu thật (hoàn đủ 9.000.000đ → tiệm giữ 0đ)", async () => {
    const prod = await mkPhone(10_000_000, 3_000_000);
    const res = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ productId: prod.id, qty: 1 }],
      method: "tien_mat",
      discountMode: "money",
      discountInput: 1_000_000,
      paidAmount: 9_000_000,
    });
    created.orders.add(res.order.id);
    await cancelOrder({
      orderId: res.order.id,
      reason: "Test hủy sau giảm giá",
    });
    const refunded = await refundOrder({
      orderId: res.order.id,
      amount: 9_000_000,
      method: "tien_mat",
    });
    expect(refunded.order.status).toBe("refunded");
    expect(refunded.order.refundAmount).toBe(9_000_000);
    expect(refunded.order.refundEvents).toHaveLength(1);
    const st = computeOrderPaymentState(refunded.order, []);
    expect(st.netCashHeld).toBe(0);
    expect(st.realizedRevenue).toBe(0);
  });

  it("16. Đơn có phiếu liên kết không đếm trùng Payment/nợ: phiếu 1.500.000đ giảm 100.000đ, trả 0đ vẫn được nợ, nợ đúng 1.400.000đ một lần", async () => {
    const t = await createRepairTicket({ model: tag(), price: 1_500_000 });
    created.tickets.add(t.ticket.id);
    const res = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ ticketId: t.ticket.id, qty: 1 }],
      method: "tien_mat",
      discountMode: "money",
      discountInput: 100_000,
      paidAmount: 0,
    });
    created.orders.add(res.order.id);
    expect(res.order.total).toBe(1_400_000);
    expect(res.order.discount).toEqual({
      mode: "money",
      input: 100_000,
      amount: 100_000,
      phoneSubtotal: 1_500_000,
    });
    expect(res.order.status).toBe("partial");
    expect(res.order.linkedTicketId).toBe(t.ticket.id);
    expect(res.order.paymentEvents ?? []).toHaveLength(0);
    expect(
      res.state.cash.filter((c) => c.orderId === res.order.id),
    ).toHaveLength(0);
    expect(computeOrderPaymentState(res.order, []).debtAmount).toBe(1_400_000);
    const after = await loadStoreState();
    const ticketAfter = after.tickets.find((x) => x.id === t.ticket.id)!;
    expect(ticketAfter.status).toBe("da_tra");
    const tSum = summarizeTicketPayment(ticketAfter, after.orders, after.cash);
    expect(tSum.paidTotal).toBe(0);
  });

  it("17. Backup/restore giữ nguyên thông tin giảm giá", async () => {
    const prod = await mkAccessory(500_000, 300_000);
    const res = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ productId: prod.id, qty: 1 }],
      method: "tien_mat",
      discountMode: "percent",
      discountInput: 10,
      paidAmount: 450_000,
    });
    created.orders.add(res.order.id);
    const payload = createHqBackupPayload(res.state, "kho");
    const restored = normalizeBackupToDataset(payload);
    const back = restored.orders.find((o) => o.id === res.order.id);
    expect(back).toBeDefined();
    expect(back?.discount).toEqual({
      mode: "percent",
      input: 10,
      amount: 50_000,
      phoneSubtotal: 500_000,
    });
    expect(back?.total).toBe(450_000);
  });

  it("18. SALES không nhận được giá vốn/lợi nhuận từ backend/API (filter + strip về 0, tiền thu vẫn đủ)", async () => {
    const prod = await mkPhone(10_000_000, 3_000_000);
    const res = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ productId: prod.id, qty: 1 }],
      method: "tien_mat",
      discountMode: "money",
      discountInput: 1_000_000,
      paidAmount: 9_000_000,
    });
    created.orders.add(res.order.id);
    expect(res.order.items[0].cost).toBe(3_000_000);
    const filtered = filterStateForRole(res.state, "SALES");
    const fOrder = filtered.orders.find((o) => o.id === res.order.id)!;
    expect(fOrder.items[0].cost).toBe(0);
    expect(fOrder.costBasisTotal).toBe(0);
    expect(fOrder.total).toBe(9_000_000);
    expect(filtered.products.find((p) => p.id === prod.id)?.cost).toBe(0);
    const stripped = stripCostsFromOrder(res.order, "SALES");
    expect(stripped.items[0].cost).toBe(0);
    expect(stripped.costBasisTotal).toBe(0);
    const admin = filterStateForRole(res.state, "ADMIN");
    expect(admin.orders.find((o) => o.id === res.order.id)?.items[0].cost).toBe(
      3_000_000,
    );
  });
});

describe("giảm giá giỏ hàng — O1: Xóa giỏ reset giảm giá (fix L1+O1 11/12)", () => {
  it("19. Xóa giỏ reset giảm giá về 'Không giảm', số giảm = 0", () => {
    // Trạng thái giỏ B trước khi xóa: "Theo % 10%" trên phần máy 3.000.000đ
    // (kế thừa từ giỏ A — đúng lỗi O1: giỏ mới mang giảm giá giỏ cũ).
    const before: CartDiscountUiState = {
      noDiscount: false,
      discountMode: "percent",
      discountMoney: 300_000,
      discountPercentText: "10",
    };
    expect(resolveCartDiscount(before, 3_000_000)?.amount).toBe(300_000);

    // Trạng thái sau khi xóa giỏ: đúng trạng thái mặc định của giỏ mới.
    expect(INITIAL_CART_DISCOUNT_UI_STATE).toEqual({
      noDiscount: true,
      discountMode: "money",
      discountMoney: 0,
      discountPercentText: "",
    });
    // Số giảm suy ra = 0 (không còn discount) ở cả giỏ máy lẫn giỏ phụ kiện.
    expect(resolveCartDiscount(INITIAL_CART_DISCOUNT_UI_STATE, 3_000_000)).toBeUndefined();
    expect(resolveCartDiscount(INITIAL_CART_DISCOUNT_UI_STATE, 120_000)).toBeUndefined();

    // Nối dây: nút "Xóa giỏ" trong sales.tsx gọi handleClearCart, và
    // handleClearCart reset đúng về INITIAL_CART_DISCOUNT_UI_STATE.
    const salesSrc = fs.readFileSync(
      path.join(__dirname, "..", "app", "(tabs)", "sales.tsx"),
      "utf8",
    );
    expect(salesSrc).toContain("Xóa giỏ");
    expect(salesSrc).toContain("onPress={handleClearCart}");
    expect(salesSrc).toContain(
      "setNoDiscount(INITIAL_CART_DISCOUNT_UI_STATE.noDiscount)",
    );
    expect(salesSrc).toContain(
      "setDiscountMode(INITIAL_CART_DISCOUNT_UI_STATE.discountMode)",
    );
    expect(salesSrc).toContain(
      "setDiscountMoney(INITIAL_CART_DISCOUNT_UI_STATE.discountMoney)",
    );
    expect(salesSrc).toContain(
      "setDiscountPercentText(INITIAL_CART_DISCOUNT_UI_STATE.discountPercentText)",
    );
  });
});
