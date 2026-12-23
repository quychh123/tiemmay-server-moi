import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { appRouter } from "../server/routers";
import {
  checkoutOrder,
  deleteOrder,
  deleteProduct,
  loadStoreState,
  upsertProduct,
} from "../server/tiemmay-store";
import { stripTestRecords } from "./strip-test-records";

// Xóa hẳn món hàng (08/12, đợt xóa món test "TEST SP SALES 0812").
// Món test do đội kiểm tạo lúc rà tài khoản phụ SALES 08/12 rồi không xóa
// được vì app mới CHƯA CÓ chức năng xóa món (deleteProduct không tồn tại).
//
// Luật xóa theo code cũ DELETE /api/products/:id (server.js:3292-3314):
//  - chỉ app Kho (requireKho) -> 403 với scope ban; ở app mới là
//    ADMIN-only (internalAdminProcedure -> SALES 403 FORBIDDEN).
//  - không tìm thấy món -> 404, câu tiếng Việt.
//  - KHÔNG chặn món còn trong đơn/phiếu sống (Nhẹ 20, 23/11, quyết có lý
//    do): đơn/phiếu giữ snapshot tên/giá/vốn nên xóa món không mất dữ
//    liệu; chặn cứng từng vỡ 2 luồng thật (P0 #12, Nhẹ 16).
//  - tombstone `deleted_product:<id>` theo mẫu deleteOrder/deleteRepairTicket.
// Mọi bản ghi test mang tiền tố TEST-XMH-0812 và được xóa hẳn cuối mỗi test.
//
// PHẢI FAIL trên code cũ (main fc0868d7 / local af5a996e):
//  - XMH-0: không có deleteProduct trong routers.ts / tiemmay-store.ts,
//    không có nút xóa + ConfirmModal trong inventory.tsx.
//  - XMH-1..5: router không có procedure deleteProduct (caller báo
//    "No procedure found"), store không export deleteProduct.

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const routersSrc = readFileSync(join(root, "server/routers.ts"), "utf8");
const storeSrc = readFileSync(join(root, "server/tiemmay-store.ts"), "utf8");
const inventorySrc = readFileSync(join(root, "app/(tabs)/inventory.tsx"), "utf8");
const providerSrc = readFileSync(join(root, "lib/store-provider.tsx"), "utf8");

const SALES_CTX = {
  req: {} as never,
  res: {} as never,
  user: null,
  internalUser: { id: 92, username: "sales-test", displayName: "Sales Test", role: "SALES" as const },
};
const ADMIN_CTX = {
  req: {} as never,
  res: {} as never,
  user: null,
  internalUser: { id: 91, username: "admin-test", displayName: "Admin Test", role: "ADMIN" as const },
};

const TAG = "TEST-XMH-0812";

async function seedTestProduct(name: string) {
  return (
    await upsertProduct({ name, kind: "phu_kien", cost: 50_000, price: 120_000, qty: 5 })
  ).product;
}

describe("XMH khoa tinh: co duong xoa mon hang", () => {
  it("XMH-0a: router co deleteProduct ADMIN-only", () => {
    expect(routersSrc).toContain("deleteProduct: internalAdminProcedure");
    expect(routersSrc).toContain("deleteProduct(input, ctx.internalUser?.role)");
  });

  it("XMH-0b: store co ham deleteProduct + tombstone deleted_product:", () => {
    expect(storeSrc).toContain("export async function deleteProduct(");
    expect(storeSrc).toContain("deleted_product:${product.id}");
    expect(storeSrc).toContain("Không tìm thấy món hàng.");
    expect(storeSrc).toContain("Chỉ ADMIN được xóa món hàng.");
  });

  it("XMH-0c: store-provider noi deleteProduct", () => {
    expect(providerSrc).toContain("deleteProduct: (input: { productId: string }) => Promise<void>;");
    expect(providerSrc).toContain("trpc.tiemmay.deleteProduct.useMutation()");
  });

  it("XMH-0d: man Kho co nut Xoa mon + ConfirmModal xoa han, khong khoi phuc", () => {
    expect(inventorySrc).toContain("ConfirmModal");
    expect(inventorySrc).toContain("deleteProduct({ productId: deleteTarget.id })");
    expect(inventorySrc).toContain("Xóa hẳn món");
    expect(inventorySrc).toContain("không khôi phục được");
    expect(inventorySrc).toContain("Xóa món");
  });

  it("XMH-0e: man Kho van la AdminOnlyGate — SALES khong thay nut", () => {
    expect(inventorySrc).toContain("<AdminOnlyGate>");
  });
});

describe("XMH hanh vi: quyen + 404 + xoa han", () => {
  it("XMH-1: SALES goi deleteProduct qua router -> 403 FORBIDDEN", async () => {
    const p = await seedTestProduct(`${TAG}-SALES`);
    const sales = appRouter.createCaller(SALES_CTX);
    await expect(
      sales.tiemmay.deleteProduct({ productId: p.id }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    // Món còn nguyên sau lần gọi bị chặn.
    const st = await loadStoreState();
    expect(st.products.some((x) => x.id === p.id)).toBe(true);
    await deleteProduct({ productId: p.id }, "ADMIN");
  });

  it("XMH-2: ADMIN xoa mon khong ton tai -> 404, cau tieng Viet", async () => {
    const admin = appRouter.createCaller(ADMIN_CTX);
    await expect(
      admin.tiemmay.deleteProduct({ productId: "prd_khong_co_0812" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", message: "Không tìm thấy món hàng." });
    // Đường store trực tiếp cũng 404.
    await expect(deleteProduct({ productId: "prd_khong_co_0812" }, "ADMIN")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("XMH-3: ADMIN xoa mon test giong mon that (120k/50k/ton 5) -> bien mat, tombstone co, so mon ve dung", async () => {
    const before = await loadStoreState();
    const nBefore = before.products.length;
    const p = await seedTestProduct(`${TAG}-DEL`);
    expect((await loadStoreState()).products.length).toBe(nBefore + 1);
    const admin = appRouter.createCaller(ADMIN_CTX);
    const res = await admin.tiemmay.deleteProduct({ productId: p.id });
    expect(res.productId).toBe(p.id);
    const after = await loadStoreState();
    expect(after.products.length).toBe(nBefore);
    expect(after.products.some((x) => x.id === p.id)).toBe(false);
    expect(after.products.some((x) => x.name === `${TAG}-DEL`)).toBe(false);
    const tomb = JSON.parse(after.tomb![`deleted_product:${p.id}`] as string) as {
      name: string;
      sku: string;
    };
    expect(tomb.name).toBe(`${TAG}-DEL`);
    expect(tomb.sku).toBe(p.sku);
    // Xóa lần 2 -> 404.
    await expect(
      admin.tiemmay.deleteProduct({ productId: p.id }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("XMH-4: mon trong don song (luat cu: KHONG chan) -> xoa duoc, don giu snapshot, tien khong doi", async () => {
    const p = await seedTestProduct(`${TAG}-LIVE`);
    const cashBefore = (await loadStoreState()).cash.length;
    const ordersBefore = (await loadStoreState()).orders.length;
    const co = await checkoutOrder({
      customerName: "Khách mẫu",
      items: [{ productId: p.id, qty: 2 }],
      method: "tien_mat",
      paidAmount: 240_000,
    });
    const orderId = co.order.id;
    const admin = appRouter.createCaller(ADMIN_CTX);
    // Luật cũ Nhẹ 20: xóa món trong đơn sống KHÔNG bị chặn.
    const res = await admin.tiemmay.deleteProduct({ productId: p.id });
    expect(res.productId).toBe(p.id);
    const after = await loadStoreState();
    expect(after.products.some((x) => x.id === p.id)).toBe(false);
    // Đơn còn nguyên, giữ snapshot tên/giá/số lượng/vốn.
    const order = after.orders.find((o) => o.id === orderId);
    expect(order).toBeDefined();
    expect(order!.items).toHaveLength(1);
    expect(order!.items[0].name).toBe(`${TAG}-LIVE`);
    expect(order!.items[0].price).toBe(120_000);
    expect(order!.items[0].qty).toBe(2);
    expect(order!.items[0].cost).toBe(50_000);
    // Số đơn + số dòng tiền không đổi (xóa món không đụng tiền).
    expect(after.orders.length).toBe(ordersBefore + 1);
    expect(after.cash.length).toBe(cashBefore + 1);
    // Dọn (luật mới 10/12: đơn đã thu tiền không xóa hẳn được — chặn 409
    // rồi gỡ trực tiếp bản ghi test).
    await expect(deleteOrder({ orderId })).rejects.toThrow("giao dịch tiền");
    const cleaned = await stripTestRecords({ orderIds: [orderId] });
    expect(cleaned.orders.some((o) => o.id === orderId)).toBe(false);
    expect(cleaned.cash.length).toBe(cashBefore);
  });

  it("XMH-5: SALES goi truc tiep store co role -> 403; khong role (duong noi bo cu) van xoa duoc", async () => {
    const p = await seedTestProduct(`${TAG}-ROLE`);
    await expect(deleteProduct({ productId: p.id }, "SALES")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect((await loadStoreState()).products.some((x) => x.id === p.id)).toBe(true);
    const res = await deleteProduct({ productId: p.id });
    expect(res.productId).toBe(p.id);
    expect((await loadStoreState()).products.some((x) => x.id === p.id)).toBe(false);
  });
});
