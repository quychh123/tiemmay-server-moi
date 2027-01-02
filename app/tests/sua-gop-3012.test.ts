import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({
  Platform: { OS: "android", select: (s: Record<string, unknown>) => s.android ?? s.default },
  ActivityIndicator: () => null,
  AppState: { addEventListener: () => ({ remove: () => {} }) },
  ScrollView: () => null,
  Text: () => null,
  TextInput: () => null,
  View: () => null,
  useWindowDimensions: () => ({ width: 412, height: 880 }),
}));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock("@/components/liquid-glass", () => ({ GlassPressable: () => null }));
vi.mock("@/components/auto-update-banner", () => ({ AutoUpdateBanner: () => null }));
vi.mock("@/lib/store-provider", () => ({
  useStoreData: () => ({ refreshState: async () => {}, clearState: () => {}, showCachedDataset: async () => false }),
}));
vi.mock("@/hooks/use-colors", () => ({ useColors: () => ({ primary: "#9DC5E3", error: "#f00" }) }));
vi.mock("expo-linking", () => ({ createURL: (p: string) => `manus://test${p}`, canOpenURL: async () => true, openURL: async () => {} }));
vi.mock("expo-constants", () => ({ default: { expoConfig: undefined } }));
vi.mock("expo-secure-store", () => ({
  getItemAsync: vi.fn(async () => null),
  setItemAsync: vi.fn(async () => {}),
  deleteItemAsync: vi.fn(async () => {}),
}));
vi.mock("@react-native-async-storage/async-storage", () => {
  const store = new Map<string, string>();
  return {
    default: {
      getItem: async (k: string) => store.get(k) ?? null,
      setItem: async (k: string, v: string) => { store.set(k, v); },
      removeItem: async (k: string) => { store.delete(k); },
      getAllKeys: async () => [...store.keys()],
      multiRemove: async (ks: string[]) => { ks.forEach((k) => store.delete(k)); },
    },
  };
});
import { appRouter } from "../server/routers";
import { createContext } from "../server/_core/context";
import { getInternalPrincipal } from "../server/internal-auth";
import { classifyPinError } from "../lib/account-switch";
import { resolveMeLocalOutcome } from "../components/internal-auth-gate";
import {
  applyStoreBackup,
  exportStoreBackupPayload,
  loadStoreState,
  restoreFromSnapshotId,
  createPreRestoreSnapshot,
  upsertProduct,
} from "../server/tiemmay-store";
import {
  createHqBackupPayload,
  mergeDatasetsNonDestructive,
  normalizeBackupToDataset,
  previewBackupReconciliation,
} from "../shared/backup-codec";
import {
  computeDashboardSummary,
  type BotCartDraft,
  type BotTicketDraft,
  type CashEntry,
  type Order,
  type Product,
  type StoreDataset,
} from "../shared/money-engine";
import { parseRobotCommand, robotResultState } from "../features/ai-bot/robot-intent";

// Sửa gộp 30/12 (anh chốt 4 họ lỗi rà soát tuần 27/12):
// 1) Dashboard Lời theo tháng làm việc Android=Windows=grossProfit, chi/lời ròng nhãn riêng.
// 2) DB/server lỗi lúc mở app không xóa phiên oan.
// 3) .hqbak mang ảnh SKU + nháp Bot; backup cũ thiếu trường khôi phục an toàn.
// 4) SALES không xóa nợ/lịch sử/dữ liệu gốc; ADMIN vẫn làm đúng quy trình.
// 5) Video Robot Windows 30/12: gõ từng ký tự nhấp nháy + cảnh báo dài lặp.
// File này phải FAIL trên cây 2026.12.29.2327 và PASS trên cây đã sửa.

const SALES_CTX = {
  req: {} as never,
  res: {} as never,
  user: null,
  internalUser: { id: 302, username: "sales-3012", displayName: "Sales 3012", role: "SALES" as const },
};
const ADMIN_CTX = {
  req: {} as never,
  res: {} as never,
  user: null,
  internalUser: { id: 301, username: "admin-3012", displayName: "Admin 3012", role: "ADMIN" as const },
};
const TAG = "TEST-SUAGOP-3012";
const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");

const IMAGE = {
  mimeType: "image/jpeg" as const,
  width: 800,
  height: 600,
  byteSize: 4,
  dataBase64: "/9j/2Q==",
  updatedAt: 123,
  updatedBy: "admin-3012",
};
const BOT_DRAFT: BotCartDraft = {
  id: "botdraft-3012",
  idempotencyKey: "key-3012",
  keyHistory: [{ key: "key-3012", sig: "sig" }],
  source: "bot-rieng",
  status: "open",
  items: [{ productId: "p-3012", sku: "SKU3012", name: "Ốp 3012", kind: "phu_kien", qty: 1, price: 100_000 }],
  total: 100_000,
  customerName: "Khách Bot",
  customerPhone: "0900003012",
  paid: 0,
  orderId: null,
  createdAt: 1000,
  updatedAt: 1000,
};
const BOT_TICKET: BotTicketDraft = {
  id: "botticket-3012",
  idempotencyKey: "tkey-3012",
  source: "bot-rieng",
  status: "open",
  customerName: "Khách Phiếu Bot",
  customerPhone: "0900003013",
  model: "iPhone 12",
  imei: "",
  fault: "Pin chai",
  condition: "Lưng đẹp",
  templateId: "tpl-pin",
  template: {
    id: "tpl-pin",
    label: "Thay pin",
    parts: [{ sku: "PIN12", name: "Pin iPhone 12", where: "kho", price: 400_000, productId: "p-pin" }],
    labor: 100_000,
    discount: 0,
    warranty: "6 tháng",
    test: "7 ngày",
  },
  subtotal: 500_000,
  total: 500_000,
  paid: 0,
  ticketId: null,
  createdAt: 1000,
  updatedAt: 1000,
};

function productWithImage(): Product {
  return {
    id: "p-3012", sku: "SKU3012", name: "Ốp 3012", kind: "phu_kien", model: "", brand: "",
    color: "", imei: "", cost: 40_000, price: 100_000, qty: 3, status: "trong_kho",
    image: IMAGE, rev: 1, createdAt: 1,
  };
}
function dataset(patch: Partial<StoreDataset> = {}): StoreDataset {
  return {
    rev: 1, storeId: "tiemmay", storeName: "Tiệm Máy",
    bank: { bin: "970422", account: "0901234567", name: "TIEM MAY STORE" },
    products: [productWithImage()], orders: [], tickets: [], cash: [],
    botDrafts: [BOT_DRAFT], botTicketDrafts: [BOT_TICKET], tomb: {},
    ...patch,
  };
}

describe("1) Dashboard lợi nhuận thực hiện = gross, chi/lời ròng nhãn riêng", () => {
  it("số: doanh thu 1.700.000, gross 870.000, chi vận hành 120.000, net 750.000, breakdown=doanh thu", () => {
    const order: Order = {
      id: "o-3012", ref: "DH3012", date: "2026-12-10", createdAt: Date.UTC(2026, 11, 10),
      customerName: TAG, customerPhone: "",
      items: [{ productId: "p-x", ticketId: null, sku: "X", name: "Máy", kind: "may_iphone", price: 1_700_000, cost: 830_000, qty: 1, imei: "", color: "" }],
      total: 1_700_000, method: "tien_mat", note: "", warrantyMonths: 0, touchWarranty: false,
      status: "paid", rev: 1,
      paymentEvents: [{ paymentId: "pe-3012", orderId: "o-3012", amount: 1_700_000, paymentMethod: "tien_mat", timestamp: Date.UTC(2026, 11, 10) }],
    };
    const cash: CashEntry[] = [
      { id: "c-thu", kind: "thu", amount: 1_700_000, method: "tien_mat", note: "Thu", date: "2026-12-10", orderId: "o-3012", orderPaymentId: "pe-3012", idemKey: "pe:pe-3012", createdAt: Date.UTC(2026, 11, 10) },
      { id: "c-chi", kind: "chi", amount: 120_000, method: "tien_mat", note: "Chi vận hành", date: "2026-12-11", category: "operating", createdAt: Date.UTC(2026, 11, 11) },
    ];
    const dash = computeDashboardSummary([], [order], [], cash, { year: 2026, month: 12 });
    expect(dash.realizedRevenue).toBe(1_700_000);
    expect(dash.grossProfit).toBe(870_000);
    expect(dash.expenses).toBe(120_000);
    expect(dash.netProfit).toBe(750_000);
    expect(dash.revenueBreakdown.total).toBe(1_700_000);
    expect(dash.revenueBreakdown.device + dash.revenueBreakdown.repair + dash.revenueBreakdown.accessory).toBe(1_700_000);
  });

  it("UI Windows dùng grossProfit (không netProfit) dưới nhãn Lời theo tháng làm việc; cả hai nền tảng hiện chi + lời ròng nhãn riêng; breakdown ghi doanh thu", () => {
    const web = read("components/dashboard-web.tsx");
    const android = read("components/dashboard-android.tsx");
    expect(web).toContain("dash?.grossProfit");
    expect(web).not.toContain("value={dash?.netProfit");
    expect(web).toContain("Doanh thu theo tháng làm việc theo nhóm");
    expect(web).toContain("Chi vận hành");
    expect(web).toContain("Lời ròng sau chi");
    expect(android).toContain("dash.grossProfit");
    expect(android).toContain("Chi vận hành");
    expect(android).toContain("Lời ròng sau chi");
  });
});

describe("2) DB/server lỗi không xóa phiên oan", () => {
  it("không token = null (hết hạn thật); có token mà DB không sẵn sàng = lỗi máy chủ, không phải null", async () => {
    delete (process.env as Record<string, string | undefined>).DATABASE_URL;
    await expect(getInternalPrincipal(null)).resolves.toBeNull();
    await expect(getInternalPrincipal("token-that-3012")).rejects.toThrow(/máy chủ đang lỗi|vẫn được giữ/i);
  });

  it("meLocal khi DB lỗi: trả lỗi tiếng Việt (client keep-local), không trả null; internalProcedure không trả UNAUTHORIZED", async () => {
    delete (process.env as Record<string, string | undefined>).DATABASE_URL;
    const ctx = await createContext({
      req: { headers: { authorization: "Bearer token-that-3012" } },
      res: {},
    } as never);
    const caller = appRouter.createCaller(ctx as never);
    await expect(caller.auth.meLocal()).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR" });
    await expect(caller.auth.meLocal()).rejects.toThrow(/vẫn được giữ/i);
    await expect(caller.tiemmay.getState()).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR" });
    // Client: lỗi -> giữ phiên; chỉ null không lỗi mới là hết hạn thật.
    expect(resolveMeLocalOutcome(null, new Error("Máy chủ đang lỗi"))).toBe("keep-local");
    expect(resolveMeLocalOutcome(null, null)).toBe("invalid");
    expect(classifyPinError(Object.assign(new Error("Máy chủ đang lỗi, chưa kiểm tra được phiên. Phiên đăng nhập vẫn được giữ, thử lại sau."), { data: { code: "INTERNAL_SERVER_ERROR" } }))).toBe("server");
    // UI có báo + nút Thử lại, không xóa token ở nhánh keep-local.
    const gate = read("components/internal-auth-gate.tsx");
    expect(gate).toContain("session-check-retry");
    expect(gate).toContain("Phiên đăng nhập vẫn được giữ");
  });
});

describe("3) Sao lưu/khôi phục mang ảnh SKU + nháp Bot", () => {
  it("payload mới có botDrafts/botTicketDrafts; normalize giữ ảnh + nháp; preview đếm nháp", () => {
    const payload = createHqBackupPayload(dataset(), "kho");
    expect((payload.data as Record<string, unknown>).botDrafts).toEqual([BOT_DRAFT]);
    expect((payload.data as Record<string, unknown>).botTicketDrafts).toEqual([BOT_TICKET]);
    const incoming = normalizeBackupToDataset(payload);
    expect(incoming.products[0].image).toEqual(IMAGE);
    expect(incoming.botDrafts).toEqual([BOT_DRAFT]);
    expect(incoming.botTicketDrafts).toEqual([BOT_TICKET]);
    const preview = previewBackupReconciliation(dataset({ products: [], botDrafts: [], botTicketDrafts: [] }), payload);
    expect(preview.diffs.botDrafts.incomingCount).toBe(1);
    expect(preview.diffs.botTicketDrafts.incomingCount).toBe(1);
    expect(preview.diffs.botDrafts.toAddCount).toBe(1);
  });

  it("backup cũ thiếu botDrafts/image: normalize phân biệt thiếu trường; merge giữ ảnh/nháp hiện tại và bổ sung ảnh thiếu", () => {
    const oldPayload = createHqBackupPayload(dataset(), "kho") as unknown as Record<string, any>;
    delete oldPayload.data.botDrafts;
    delete oldPayload.data.botTicketDrafts;
    delete oldPayload.data.products[0].image;
    const incoming = normalizeBackupToDataset(oldPayload as never);
    expect(incoming.botDrafts).toBeUndefined();
    expect(incoming.botTicketDrafts).toBeUndefined();
    expect(incoming.products[0].image).toBeUndefined();

    const current = dataset();
    const merged = mergeDatasetsNonDestructive(current, incoming);
    expect(merged.botDrafts).toEqual([BOT_DRAFT]);
    expect(merged.botTicketDrafts).toEqual([BOT_TICKET]);
    expect(merged.products[0].image).toEqual(IMAGE);

    // Merge file mới vào máy chưa có ảnh/nháp: bổ sung, không đè dữ liệu khác.
    const empty = dataset({ products: [{ ...productWithImage(), image: null }], botDrafts: [], botTicketDrafts: [] });
    const filled = mergeDatasetsNonDestructive(empty, normalizeBackupToDataset(createHqBackupPayload(dataset(), "kho")));
    expect(filled.products[0].image).toEqual(IMAGE);
    expect(filled.botDrafts).toEqual([BOT_DRAFT]);
    expect(filled.botTicketDrafts).toEqual([BOT_TICKET]);
  });

  it("apply replace file mới giữ ảnh/nháp; replace file cũ thiếu trường không mất ảnh/nháp hiện tại; snapshot cũ cũng vậy", async () => {
    const before = await exportStoreBackupPayload("ADMIN");
    try {
      // Đưa ảnh + nháp vào state hiện tại qua replace file dựng từ state hiện tại + thêm.
      const cur = await loadStoreState();
      const withExtras = createHqBackupPayload({
        ...cur,
        products: cur.products.map((p, i) => (i === 0 ? { ...p, image: IMAGE } : p)),
        botDrafts: [BOT_DRAFT],
        botTicketDrafts: [BOT_TICKET],
      }, "kho");
      const replaced = await applyStoreBackup({ payload: withExtras, mode: "replace", forceReplace: true });
      expect(replaced.state.botDrafts?.some((d) => d.id === BOT_DRAFT.id)).toBe(true);
      expect(replaced.state.botTicketDrafts?.some((d) => d.id === BOT_TICKET.id)).toBe(true);
      expect(replaced.state.products[0]?.image).toEqual(IMAGE);

      // File cũ: xóa botDrafts/botTicketDrafts + image khỏi payload rồi replace.
      const oldPayload = JSON.parse(JSON.stringify(withExtras)) as Record<string, any>;
      delete oldPayload.data.botDrafts;
      delete oldPayload.data.botTicketDrafts;
      for (const p of oldPayload.data.products) delete p.image;
      const replacedOld = await applyStoreBackup({ payload: oldPayload as never, mode: "replace", forceReplace: true });
      expect(replacedOld.state.botDrafts?.some((d) => d.id === BOT_DRAFT.id)).toBe(true);
      expect(replacedOld.state.botTicketDrafts?.some((d) => d.id === BOT_TICKET.id)).toBe(true);
      expect(replacedOld.state.products[0]?.image).toEqual(IMAGE);

      // Snapshot chụp từ state có ảnh/nháp -> hoàn tác vẫn còn.
      const snap = await createPreRestoreSnapshot(await loadStoreState(), `${TAG} snapshot`);
      const restored = await restoreFromSnapshotId(snap.id);
      expect(restored.botDrafts?.some((d) => d.id === BOT_DRAFT.id)).toBe(true);
      expect(restored.products[0]?.image).toEqual(IMAGE);
    } finally {
      await applyStoreBackup({ payload: before, mode: "replace", forceReplace: true });
    }
  });
});

describe("4) Phân quyền SALES không xóa nợ/lịch sử, ADMIN vẫn làm được", () => {
  it("SALES không xóa đơn nợ chưa thu/phiếu chưa thu/dòng quỹ tay, không ghi quỹ tay; ADMIN xóa đúng quy trình; SALES tạo đơn + thu tiền thật + xem nợ vẫn được, vốn khóa", async () => {
    const sales = appRouter.createCaller(SALES_CTX);
    const admin = appRouter.createCaller(ADMIN_CTX);

    const phone = (await upsertProduct({ name: `${TAG}-PHONE`, kind: "may_iphone", sku: `${TAG}-P`, cost: 3_000_000, price: 5_000_000, qty: 1 })).product;
    // SALES tạo đơn nợ (chưa thu đồng nào).
    const debt = await sales.tiemmay.checkout({
      items: [{ productId: phone.id, qty: 1 }],
      customerName: TAG, customerPhone: "0900003012",
      method: "tien_mat", paidAmount: 0, dueDate: "2026-12-31",
    });
    expect(debt.order.total).toBe(5_000_000);
    // Vốn khóa với SALES.
    expect(debt.order.items[0].cost).toBe(0);
    // SALES xóa đơn nợ -> FORBIDDEN, đơn còn nguyên.
    await expect(sales.tiemmay.deleteOrder({ orderId: debt.order.id })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect((await loadStoreState()).orders.some((o) => o.id === debt.order.id)).toBe(true);
    // SALES ghi nhận tiền khách trả thật + xem nợ.
    const paid = await sales.tiemmay.addOrderPayment({ orderId: debt.order.id, amount: 1_000_000, method: "tien_mat" });
    expect(paid.order.status).toBe("partial");
    const salesState = await sales.tiemmay.getState();
    expect(salesState.orders.find((o) => o.id === debt.order.id)?.items[0].cost).toBe(0);

    // Đơn nợ chưa thu khác: ADMIN xóa hẳn được (chưa có giao dịch tiền).
    const phone2 = (await upsertProduct({ name: `${TAG}-PHONE2`, kind: "may_iphone", sku: `${TAG}-P2`, cost: 3_000_000, price: 5_000_000, qty: 1 })).product;
    const debt2 = await sales.tiemmay.checkout({
      items: [{ productId: phone2.id, qty: 1 }],
      customerName: TAG, method: "tien_mat", paidAmount: 0,
    });
    const adminDeleted = await admin.tiemmay.deleteOrder({ orderId: debt2.order.id });
    expect(adminDeleted.state.orders.some((o) => o.id === debt2.order.id)).toBe(false);

    // Phiếu chưa thu: SALES không xóa, ADMIN xóa.
    const ticket = await sales.tiemmay.createTicket({ model: `${TAG} IP12`, customerName: TAG, price: 500_000 });
    await expect(sales.tiemmay.deleteTicket({ ticketId: ticket.ticket.id })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect((await loadStoreState()).tickets.some((t) => t.id === ticket.ticket.id)).toBe(true);
    const adminDelTicket = await admin.tiemmay.deleteTicket({ ticketId: ticket.ticket.id });
    expect(adminDelTicket.state.tickets.some((t) => t.id === ticket.ticket.id)).toBe(false);

    // Dòng quỹ tay: SALES không ghi, không xóa; ADMIN ghi + xóa.
    await expect(sales.tiemmay.addManualCash({ kind: "chi", amount: 10_000, method: "tien_mat", category: "operating", note: TAG })).rejects.toMatchObject({ code: "FORBIDDEN" });
    const manual = await admin.tiemmay.addManualCash({ kind: "chi", amount: 10_000, method: "tien_mat", category: "operating", note: TAG });
    await expect(sales.tiemmay.deleteManualCash({ cashId: manual.entry.id })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect((await loadStoreState()).cash.some((c) => c.id === manual.entry.id)).toBe(true);
    const afterAdminDelete = await admin.tiemmay.deleteManualCash({ cashId: manual.entry.id });
    expect(afterAdminDelete.cash.some((c) => c.id === manual.entry.id)).toBe(false);

    // Đường xóa/sửa lịch sử tương đương đã ADMIN-only, giữ nguyên.
    await expect(sales.tiemmay.cancelOrder({ orderId: debt.order.id })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(sales.tiemmay.refundOrder({ orderId: debt.order.id, amount: 1, method: "tien_mat" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(sales.tiemmay.deleteProduct({ productId: phone.id })).rejects.toMatchObject({ code: "FORBIDDEN" });

    // UI: nút Xóa hẳn/Xóa phiếu chỉ ADMIN.
    expect(read("app/(tabs)/orders.tsx")).toContain("isAdmin && !hasOrderMoneyTransaction");
    expect(read("app/(tabs)/repairs.tsx")).toMatch(/canDeleteTicket =\s*\n?\s*isAdmin &&/);
  });

  it("5) Robot Windows gõ nhập kho câu chưa rõ: fail-safe giữ, cảnh báo ngắn không lặp, preview không unmount khi gõ", () => {
    const dataset: StoreDataset = {
      rev: 1, storeId: "clone", storeName: "Clone",
      bank: { bin: "", account: "", name: "" },
      products: [], orders: [], tickets: [], cash: [], botDrafts: [], botTicketDrafts: [],
    };
    const now = new Date();
    const ctx = { dataset, isAdmin: true, period: { year: now.getFullYear(), month: now.getMonth() + 1 } };
    // Câu đúng trong video anh gõ dần.
    for (const cmd of ["nhập vào kho tôi đ sdd", "nhập vào kho tôi sdd", "nhập kho sdd"]) {
      const r = parseRobotCommand(cmd, ctx);
      expect(r.draft, cmd).toBeNull();
      expect(r.navigate, cmd).toBeNull();
      expect(r.ok, cmd).toBe(false);
      // Cảnh báo ngắn: answer 1 câu, không warnings lặp, không SKU/giá vốn của nháp đã chặn.
      expect(r.answer.length, cmd).toBeLessThanOrEqual(170);
      expect(r.answer, cmd).toMatch(/chưa tạo nháp|Thiếu/);
      expect(`${r.answer} ${r.warnings.join(' ')}`, cmd).toMatch(/chưa tạo nháp|Thiếu/); // UI preview chặn chỉ hiện answer ngắn
      const st = robotResultState(r);
      expect(st.key).toBe("blocked");
      expect(`${st.label} — ${st.detail}`.length).toBeLessThanOrEqual(70);
    }
    // Nhập kho rõ vẫn ra nháp (không chặn oan sau khi rút chữ).
    const ok = parseRobotCommand("nhập kho 5 dây sạc vốn 60k", ctx);
    expect(ok.draft).not.toBeNull();
    // 5b) Họ nhập kho tự nhiên/lộn xộn/viết tắt/không dấu/đảo thứ tự,
    // mọi loại máy/phụ kiện/linh kiện/cường lực/SIM (anh báo thêm).
    const prod = (over: Partial<Product>): Product => ({
      id: "p_x", sku: "SKU-X", name: "Món", kind: "phu_kien", model: "", brand: "", color: "",
      imei: "", cost: 100000, price: 200000, qty: 5, status: "trong_kho", rev: 1, createdAt: 1, ...over,
    });
    const ds2: StoreDataset = { ...dataset, products: [
      prod({ id: "p_cap", sku: "CAP-TEST", name: "Dây sạc Type-C", cost: 60000, price: 150000, qty: 10 }),
      prod({ id: "p_pin13", sku: "PIN-IP13", name: "Pin iPhone 13", kind: "pin", model: "iPhone 13", cost: 400000, price: 700000, qty: 2 }),
      prod({ id: "p_cl13", sku: "CL-IP13", name: "Cường lực iPhone 13", kind: "cuong_luc", model: "iPhone 13", cost: 40000, price: 90000, qty: 0 }),
      prod({ id: "p_sim", sku: "SIM-4G", name: "SIM 4G", kind: "sim", cost: 30000, price: 80000, qty: 0 }),
    ] };
    const ctx2 = { ...ctx, dataset: ds2 };
    const importCases: Array<[string, string, number, number, number | null]> = [
      // [câu, kind, qty, cost, price]
      ["nhập kho 5 dây sạc vốn 60k giá bán 150k", "phu_kien", 5, 60000, 150000],
      ["nhap kho 5 day sac von 60k ban 150k", "phu_kien", 5, 60000, 150000],
      ["vốn 60k nhập 5 dây sạc bán 150k", "phu_kien", 5, 60000, 150000],
      ["5 dây sạc nhập kho vốn 60k", "phu_kien", 5, 60000, null],
      ["cho vào kho 5 dây sạc vốn 60k", "phu_kien", 5, 60000, null],
      ["thêm vào kho 5 dây sạc vốn 60k", "phu_kien", 5, 60000, null],
      ["hàng về 5 dây sạc vốn 60k", "phu_kien", 5, 60000, null],
      ["mua về 5 dây sạc vốn 60k bán 150k", "phu_kien", 5, 60000, 150000],
      ["mua 5 dây sạc 60k/cái về bán 150k", "phu_kien", 5, 60000, 150000],
      ["lấy thêm 5 dây sạc về kho vốn 60k", "phu_kien", 5, 60000, null],
      ["bổ sung kho 5 dây sạc vốn 60k", "phu_kien", 5, 60000, null],
      ["nạp kho 5 dây sạc vốn 60k", "phu_kien", 5, 60000, null],
      ["nk 5 dây sạc vốn 60k", "phu_kien", 5, 60000, null],
      ["dây sạc x5 nhập vốn 60k", "phu_kien", 5, 60000, null],
      ["nhập kho 5 dây sạc mỗi cái 60k", "phu_kien", 5, 60000, null],
      ["nhập kho 5 dây sạc tổng 300k", "phu_kien", 5, 60000, null],
      ["nhập kho dây sạc 5 chiếc giá gốc 60 nghìn bán ra 150 nghìn", "phu_kien", 5, 60000, 150000],
      ["nhập kho iPhone 14 imei 353456789012400 vốn 12tr bán 14tr", "may_iphone", 1, 12000000, 14000000],
      ["imei 353456789012400 nhập iPhone 14 vốn 12tr", "may_iphone", 1, 12000000, null],
      ["nhập samsung s23 vốn 10tr imei 353456789012401 bán 12tr", "may_android", 1, 10000000, 12000000],
      ["nhập pin iPhone 13 3 viên vốn 400k bán 700k", "pin", 3, 400000, 700000],
      ["pin ip13 nhập 3 vốn 400k", "pin", 3, 400000, null],
      ["vào kho 3 pin ip13 vốn 400k", "pin", 3, 400000, null],
      ["nhập 10 cường lực iPhone 13 vốn 40k bán 90k", "cuong_luc", 10, 40000, 90000],
      ["cl ip13 nhập 10 vốn 40k", "cuong_luc", 10, 40000, null],
      ["nhập 20 sim 4g vốn 30k bán 80k", "sim", 20, 30000, 80000],
      ["sim viettel nhập 20 cái vốn 30k", "sim", 20, 30000, null],
      ["nhập màn hình iPhone 13 vốn 2tr bán 3tr sl 2", "linh_kien", 2, 2000000, 3000000],
      ["nhập ốp lưng iPhone 13 10 cái vốn 30k bán 80k", "phu_kien", 10, 30000, 80000],
      ["nhập sạc dự phòng 10000mah 3 cục vốn 250k", "phu_kien", 3, 250000, null],
    ];
    for (const [cmd, kind, qty, cost, price] of importCases) {
      const r = parseRobotCommand(cmd, ctx2);
      expect(r.intent, cmd).toBe("import");
      if (r.draft?.type !== "import") throw new Error(`không phải nháp nhập: ${cmd} -> ${r.answer} ${r.warnings.join(";")}`);
      expect(r.draft.kind, cmd).toBe(kind);
      expect(r.draft.qty, cmd).toBe(qty);
      expect(r.draft.cost, cmd).toBe(cost);
      expect(r.draft.price, cmd).toBe(price);
      expect(r.answer, cmd).toContain("Chưa tăng tồn");
    }
    // Thiếu trường: hỏi đúng trường, không chặn chung, không nháp rác.
    const missName = parseRobotCommand("nhập vào kho tôi đ sdd", ctx2);
    expect(missName.draft).toBeNull();
    expect(missName.answer).toContain("Thiếu tên món/máy, số lượng, giá vốn");
    expect(parseRobotCommand("nhập kho vốn 60k", ctx2).answer).toContain("Thiếu tên món/máy");
    const missCost = parseRobotCommand("nhập kho 5 dây sạc", ctx2);
    expect(missCost.warnings.join(" ")).toContain("Thiếu giá vốn");
    // 01/01/2027 anh chốt bỏ cảnh báo thừa: không ghi SL thì nháp
    // ghi rõ nhập 1; thiếu Giá khách chỉ vàng "Thiếu giá khách —
    // vẫn có thể nhập kho" một lần, không "Chưa ghi giá bán".
    const missQty = parseRobotCommand("nhập kho dây sạc vốn 60k", ctx2);
    expect(missQty.warnings.join(" ")).not.toContain("Chưa ghi số lượng");
    expect(missQty.answer).toContain("nhập 1");
    const missPrice = parseRobotCommand("nhập ốp lưng iPhone 13 10 cái vốn 30k", ctx2);
    expect(missPrice.warnings.join(" ")).not.toContain("Chưa ghi giá bán");
    expect(missPrice.warnings.join(" ")).toContain("Thiếu giá khách");
    const missImei = parseRobotCommand("nhập kho iPhone 14 vốn 12tr bán 14tr", ctx2);
    expect(missImei.ok).toBe(false);
    expect(missImei.warnings.join(" ")).toContain("thiếu IMEI");
    const missSku = parseRobotCommand("nhập ốp lưng iPhone 13 10 cái vốn 30k bán 80k", ctx2);
    expect(missSku.warnings.join(" ")).toContain("Chưa có mã SKU");
    // Ý thứ hai thật vẫn fail-safe, không nuốt thành nhập kho.
    for (const cmd of ["nhập dây sạc vốn 60k rồi bán dây sạc", "nhập kho 5 dây sạc vốn 60k bán cho anh Hùng", "nhập kho 5 dây sạc vốn 60k ghi chi 300k"]) {
      const r = parseRobotCommand(cmd, ctx2);
      expect(r.draft, cmd).toBeNull();
    }
    // SALES không nhập kho qua câu tự nhiên.
    const salesImport = parseRobotCommand("cho vào kho 5 dây sạc vốn 60k", { ...ctx2, isAdmin: false });
    expect(salesImport.draft).toBeNull();
    expect(salesImport.warnings.join(" ")).toContain("chỉ ADMIN");
    // UI: gõ không xóa preview (nguyên nhân modal co/giãn nhấp nháy),
    // khung preview chiều cao tối thiểu cố định + placeholder tại chỗ.
    const ui = read("components/robot-internal.tsx");
    const updateBlock = ui.slice(ui.indexOf("const updateCommand"), ui.indexOf("const changeForce"));
    expect(updateBlock).not.toMatch(/setPreview\(null\);\s*\n\s*setCommand/);
    expect(updateBlock).toContain("setPreviewStale(true)");
    expect(ui).toContain('testID="robot-preview-pending"');
    expect(ui).toMatch(/preview: \{[^}]*minHeight: 104/);
    expect(ui).not.toContain("Preview chưa ghi gì — bấm Thực hiện mới điền form/đưa giỏ.");
  });
});
