import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  computeDashboardSummary,
  generateShortSku,
  generateUniqueShortSku,
  isInventoryVisible,
  todayYmd,
  validateCuongLucInput,
} from "../shared/money-engine";
import {
  checkoutOrder,
  deleteProduct,
  filterStateForRole,
  loadStoreState,
  upsertProduct,
} from "../server/tiemmay-store";

// Đợt 20/12: "+ Thêm cường lực" Android + Windows.
// Regression: FAIL trên code cũ (chưa validateCuongLucInput, chưa nút/form,
// server chưa chặn trùng/SKU/SALES sửa cường lực, store-provider chưa gửi
// `type`), PASS trên code mới. Chạy không DATABASE_URL = seed in-memory;
// có DB thì phải là DB test riêng, không phải dữ liệu thật.
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const U = `CL2012${Date.now().toString(36).toUpperCase()}`;

describe("validateCuongLucInput dùng chung client/server", () => {
  const base = { name: "King Kong", model: "iPhone 13", type: "thuong", cost: 20_000, price: 80_000 };
  it("hợp lệ -> null; thiếu tên/model, loại lạ, gốc âm, khách<=0, khách<gốc -> tiếng Việt", () => {
    expect(validateCuongLucInput(base, [])).toBeNull();
    expect(validateCuongLucInput({ ...base, name: " " }, [])).toMatch(/tên cường lực/i);
    expect(validateCuongLucInput({ ...base, model: "" }, [])).toMatch(/model/i);
    expect(validateCuongLucInput({ ...base, type: "" }, [])).toMatch(/loại cường lực/i);
    expect(validateCuongLucInput({ ...base, type: "la" }, [])).toMatch(/loại cường lực/i);
    expect(validateCuongLucInput({ ...base, cost: -1 }, [])).toMatch(/giá gốc/i);
    expect(validateCuongLucInput({ ...base, price: 0 }, [])).toMatch(/giá khách/i);
    expect(validateCuongLucInput({ ...base, price: 10_000 }, [])).toMatch(/không được thấp hơn giá gốc/i);
  });
  it("trùng hệt tên+model+loại (không phân biệt hoa/dấu/khoảng trắng) -> báo rõ; sửa chính nó thì qua", () => {
    const existing = [{ id: "p1", kind: "cuong_luc" as const, name: "King Kong", model: "iPhone 13", type: "thuong" }];
    expect(validateCuongLucInput({ ...base, name: " king  kong " }, existing)).toMatch(/đã có cường lực/i);
    expect(validateCuongLucInput(base, existing, "p1")).toBeNull();
    expect(validateCuongLucInput({ ...base, type: "cnt" }, existing)).toBeNull();
  });
});

describe("server upsertProduct cường lực: quyền + trùng + SKU", () => {
  it("ADMIN tạo được (type lưu, SKU tự sinh), SALES tạo/sửa/xóa bị chặn, trùng bị chặn", async () => {
    const name = `${U} KingKong`;
    const created = await upsertProduct(
      { name, kind: "cuong_luc", model: "iPhone 13", type: "cnt", cost: 20_000, price: 80_000, qty: 0 },
      "ADMIN",
    );
    try {
      expect(created.product.type).toBe("cnt");
      expect(created.product.sku).toBeTruthy();
      expect(created.product.status).toBe("trong_kho");
      expect(isInventoryVisible(created.product)).toBe(false);

      await expect(
        upsertProduct({ name: `${U} Sales`, kind: "cuong_luc", model: "iPhone 12", type: "thuong", cost: 1, price: 2, qty: 1 }, "SALES"),
      ).rejects.toThrow(/Chỉ ADMIN/);
      await expect(
        upsertProduct({ id: created.product.id, name, kind: "cuong_luc", model: "iPhone 13", type: "cnt", cost: 1, price: 1, qty: 1 }, "SALES"),
      ).rejects.toThrow(/Chỉ ADMIN/);
      await expect(deleteProduct({ productId: created.product.id }, "SALES")).rejects.toThrow(/Chỉ ADMIN/);

      // Trùng hệt tên+model+loại, SKU khác cũng chặn.
      await expect(
        upsertProduct({ name, kind: "cuong_luc", model: "iPhone 13", type: "cnt", sku: `${U}-DUP`, cost: 20_000, price: 80_000, qty: 1 }, "ADMIN"),
      ).rejects.toThrow(/đã có cường lực/i);
      // SKU trùng món khác, tên/model/loại khác cũng chặn.
      await expect(
        upsertProduct({ name: `${U} Khac`, kind: "cuong_luc", model: "iPhone 14", type: "thuong", sku: created.product.sku, cost: 20_000, price: 80_000, qty: 1 }, "ADMIN"),
      ).rejects.toThrow(/SKU/i);
      // Validate giá/model ở server kể cả gọi API trực tiếp.
      await expect(
        upsertProduct({ name: `${U} Loi`, kind: "cuong_luc", model: "", type: "thuong", cost: 20_000, price: 80_000, qty: 1 }, "ADMIN"),
      ).rejects.toThrow(/model/i);
      await expect(
        upsertProduct({ name: `${U} Loi2`, kind: "cuong_luc", model: "iPhone 15", type: "thuong", cost: 90_000, price: 80_000, qty: 1 }, "ADMIN"),
      ).rejects.toThrow(/không được thấp hơn giá gốc/i);

      // SALES xem dataset không thấy vốn cường lực.
      const salesState = filterStateForRole(await loadStoreState(), "SALES");
      expect(salesState.products.find((p) => p.id === created.product.id)?.cost).toBe(0);
    } finally {
      await deleteProduct({ productId: created.product.id }, "ADMIN");
    }
  });

  it("SKU tự sinh không trùng khi mã gốc đã bị chiếm", async () => {
    const name = `${U} AutoSku`;
    const baseSku = generateShortSku({ kind: "cuong_luc", name, model: "iPhone 16" });
    const blocker = await upsertProduct(
      { name: `${U} Blocker`, kind: "cuong_luc", model: "iPhone 11", type: "thuong", sku: baseSku, cost: 10_000, price: 50_000, qty: 1 },
      "ADMIN",
    );
    const created = await upsertProduct(
      { name, kind: "cuong_luc", model: "iPhone 16", type: "thuong", cost: 10_000, price: 50_000, qty: 1 },
      "ADMIN",
    );
    try {
      expect(created.product.sku).not.toBe(baseSku);
      expect(created.product.sku.startsWith(baseSku)).toBe(true);
    } finally {
      await deleteProduct({ productId: created.product.id }, "ADMIN");
      await deleteProduct({ productId: blocker.product.id }, "ADMIN");
    }
  });
});

describe("bán cường lực mới: không tồn, thu đủ, lãi đúng một lần", () => {
  it("thêm -> bán 2 lần qty 0 không trừ tồn; đơn/Sổ quỹ/Dashboard lãi = khách-gốc; nợ bị chặn", async () => {
    const created = await upsertProduct(
      { name: `${U} BanThu`, kind: "cuong_luc", model: "iPhone 13", type: "thuong", cost: 20_000, price: 80_000, qty: 1 },
      "ADMIN",
    );
    const pid = created.product.id;
    // Đưa qty về 0 như dữ liệu cũ: vẫn bán được, không quản tồn.
    await upsertProduct(
      { id: pid, name: created.product.name, kind: "cuong_luc", model: "iPhone 13", type: "thuong", sku: created.product.sku, cost: 20_000, price: 80_000, qty: 0 },
      "ADMIN",
    );
    const now = todayYmd();
    const period = { year: Number(now.slice(0, 4)), month: Number(now.slice(5, 7)) };
    const beforeState = await loadStoreState();
    const before = computeDashboardSummary(beforeState.products, beforeState.orders, beforeState.tickets, beforeState.cash, period);
    const cashBefore = beforeState.cash.length;

    // Chỉ cường lực mà trả thiếu = nợ -> chặn.
    await expect(
      checkoutOrder({
      customerName: "Khách mẫu", items: [{ productId: pid, qty: 1 }], method: "tien_mat", paidAmount: 10_000 }),
    ).rejects.toThrow(/thanh toán đủ|không ghi công nợ/i);

    const sale1 = await checkoutOrder({
      customerName: "Khách mẫu", items: [{ productId: pid, qty: 1 }], method: "tien_mat", paidAmount: 80_000 });
    expect(sale1.order.total).toBe(80_000);
    expect(sale1.order.status).toBe("paid");
    expect(sale1.order.dueDate ?? null).toBeNull();
    const after1 = sale1.state.products.find((p) => p.id === pid);
    expect(after1?.qty).toBe(0);

    const mid = computeDashboardSummary(sale1.state.products, sale1.state.orders, sale1.state.tickets, sale1.state.cash, period);
    expect(mid.grossProfit - before.grossProfit).toBe(60_000);
    expect(mid.stockValue).toBe(before.stockValue);
    const newCash = sale1.state.cash.slice(cashBefore);
    expect(newCash).toHaveLength(1);
    expect(newCash[0].amount).toBe(80_000);

    // Bán lần 2 vẫn được (không chặn tồn 0), lãi cộng thêm đúng 1 lần nữa.
    const sale2 = await checkoutOrder({
      customerName: "Khách mẫu", items: [{ productId: pid, qty: 1 }], method: "chuyen_khoan", paidAmount: 80_000 });
    expect(sale2.state.products.find((p) => p.id === pid)?.qty).toBe(0);
    const after2 = computeDashboardSummary(sale2.state.products, sale2.state.orders, sale2.state.tickets, sale2.state.cash, period);
    expect(after2.grossProfit - before.grossProfit).toBe(120_000);

    // Giỏ hỗn hợp máy + cường lực: trả 0 bị chặn (phần cường lực thu đủ),
    // trả đúng phần cường lực thì chỉ máy được nợ.
    const phone = await upsertProduct(
      { name: `${U} May`, kind: "may_iphone", model: "iPhone 13", imei: U, cost: 4_000_000, price: 5_000_000, qty: 1 },
      "ADMIN",
    );
    try {
      await expect(
        checkoutOrder({
      customerName: "Khách mẫu", items: [{ productId: phone.product.id, qty: 1 }, { productId: pid, qty: 1 }], method: "tien_mat", paidAmount: 0 }),
      ).rejects.toThrow(/thanh toán đủ/i);
      const mixed = await checkoutOrder({
      customerName: "Khách mẫu",
        items: [{ productId: phone.product.id, qty: 1 }, { productId: pid, qty: 1 }],
        method: "tien_mat",
        paidAmount: 80_000,
      });
      expect(mixed.order.total).toBe(5_080_000);
      expect(mixed.order.status).toBe("partial");
    } finally {
      await deleteProduct({ productId: phone.product.id }, "ADMIN");
      await deleteProduct({ productId: pid }, "ADMIN");
    }
    // Xóa món đã bán: đơn giữ snapshot, lịch sử không mất.
    const state = await loadStoreState();
    expect(state.orders.some((o) => o.id === sale1.order.id && o.items[0].name.includes("BanThu"))).toBe(true);
  });
});

describe("UI Bán nhanh: nút + form dùng chung, chỉ ADMIN", () => {
  const sales = readFileSync(join(root, "app/(tabs)/sales.tsx"), "utf8");
  const provider = readFileSync(join(root, "lib/store-provider.tsx"), "utf8");
  it("Android chip Cường lực + Windows cạnh Dịch vụ nhanh có nút, gate ADMIN/showCost", () => {
    expect(sales).toContain('testID="mobile-add-cuong-luc"');
    expect(sales).toContain('testID="windows-add-cuong-luc"');
    expect(sales).toContain("+ Thêm cường lực");
    expect(sales).toMatch(/canManageCuongLuc[\s\S]{0,200}isAdmin/);
  });
  it("form đủ 5 trường + lỗi trong form + sửa/xóa", () => {
    expect(sales).toContain('testID="cuong-luc-form"');
    expect(sales).toContain('testID="cuong-luc-name"');
    expect(sales).toContain('testID="cuong-luc-model"');
    expect(sales).toContain("Chống nhìn trộm");
    expect(sales).toContain('label="Giá gốc (vốn)"');
    expect(sales).toContain('label="Giá khách (thu)"');
    expect(sales).toContain('testID="cuong-luc-form-error"');
    expect(sales).toContain('testID="cuong-luc-save"');
    expect(sales).toContain("validateCuongLucInput");
    expect(sales).toContain("generateUniqueShortSku");
    expect(sales).toMatch(/edit-cuong-luc-/);
    expect(sales).toContain("deleteProduct");
  });
  it("store-provider gửi được type cường lực", () => {
    expect(provider).toMatch(/upsertProduct: \(input: \{[\s\S]{0,400}type\?: string/);
  });
});

// ── Vòng 2 (checker NO-GO 4/8: 2 Vừa + 6 Nhẹ) ──────────────────────────
// Mỗi ca dưới đây FAIL trên code vòng 1, PASS vòng 2. Đối chứng âm:
// git stash phần sửa vòng 2 (giữ test) rồi chạy file này.
describe("vòng 2: trùng món cũ thiếu type + giá lẻ + SKU hoa/thường", () => {
  const base = { name: "King Kong", model: "iPhone 13", type: "thuong", cost: 20_000, price: 80_000 };
  it("Vừa1: món cũ thiếu type trùng tên+model chặn cả Thường lẫn Chống nhìn trộm; sửa chính nó/backfill qua", () => {
    const legacy = [{ id: "old1", kind: "cuong_luc" as const, name: "King Kong", model: "iPhone 13", type: undefined }];
    expect(validateCuongLucInput(base, legacy)).toMatch(/chưa ghi loại|bổ sung loại/i);
    expect(validateCuongLucInput({ ...base, type: "cnt" }, legacy)).toMatch(/chưa ghi loại|bổ sung loại/i);
    expect(validateCuongLucInput({ ...base, name: " king  kong " }, legacy)).toMatch(/đã có cường lực/i);
    // Sửa chính món cũ đó (backfill type + sửa giá) không bị chặn ngược.
    expect(validateCuongLucInput({ ...base, type: "cnt", price: 90_000 }, legacy, "old1")).toBeNull();
    // Khác model thì không trùng.
    expect(validateCuongLucInput({ ...base, model: "iPhone 14" }, legacy)).toBeNull();
    // Món cũ CÓ type: khác loại vẫn thêm được như vòng 1.
    const typed = [{ id: "p1", kind: "cuong_luc" as const, name: "King Kong", model: "iPhone 13", type: "thuong" }];
    expect(validateCuongLucInput({ ...base, type: "cnt" }, typed)).toBeNull();
  });
  it("Nhẹ7: giá lẻ không phải số nguyên đồng bị chặn (0.9 không thành món 0đ)", () => {
    expect(validateCuongLucInput({ ...base, price: 0.9, cost: 0 }, [])).toMatch(/số nguyên/i);
    expect(validateCuongLucInput({ ...base, price: 80_000.5 }, [])).toMatch(/số nguyên/i);
    expect(validateCuongLucInput({ ...base, cost: 19_999.5 }, [])).toMatch(/số nguyên/i);
  });
  it("Nhẹ3: SKU tự sinh không phân biệt hoa thường, nhảy hậu tố", () => {
    const name = `${U} AutoCase`;
    const baseSku = generateShortSku({ kind: "cuong_luc", name, model: "iPhone 16" });
    expect(generateUniqueShortSku({ kind: "cuong_luc", name, model: "iPhone 16" }, [baseSku.toLowerCase()])).toBe(`${baseSku}-2`);
    expect(
      generateUniqueShortSku({ kind: "cuong_luc", name, model: "iPhone 16" }, [baseSku, `${baseSku}-2`.toLowerCase()]),
    ).toBe(`${baseSku}-3`);
  });
});

describe("vòng 2 server: món cũ thiếu type, đường cũ không type thu hẹp, giá lẻ", () => {
  it("thêm trùng món cũ thiếu type bị chặn; sửa giá/backfill hợp lệ qua; khách<gốc/lẻ/0 và đổi tên trùng bị chặn", async () => {
    const name = `${U} LegacyNoType`;
    const created = await upsertProduct(
      { name, kind: "cuong_luc", model: "iPhone 13", type: "thuong", cost: 20_000, price: 80_000, qty: 1 },
      "ADMIN",
    );
    const pid = created.product.id;
    // Giả lập món cũ 25 món thật thiếu type: gửi rỗng xóa type (đường cũ).
    const cleared = await upsertProduct(
      { id: pid, name, kind: "cuong_luc", model: "iPhone 13", type: "", sku: created.product.sku, cost: 20_000, price: 80_000, qty: 1 },
      "ADMIN",
    );
    expect(cleared.product.type).toBeUndefined();
    const other = await upsertProduct(
      // Cùng loại cnt với món legacy sau backfill: đổi tên/model trùng
      // hệt món này mà không gửi type phải bị chặn (Nhẹ8).
      { name: `${U} OtherV2`, kind: "cuong_luc", model: "iPhone 14", type: "cnt", cost: 10_000, price: 50_000, qty: 1 },
      "ADMIN",
    );
    try {
      // Vừa1 server: thêm trùng hệt món thiếu type, cả 2 loại đều chặn.
      for (const t of ["thuong", "cnt"]) {
        await expect(
          upsertProduct({ name, kind: "cuong_luc", model: "iPhone 13", type: t, cost: 20_000, price: 80_000, qty: 1 }, "ADMIN"),
        ).rejects.toThrow(/chưa ghi loại|bổ sung loại/i);
      }
      // Nhẹ7 server: giá lẻ 0.9 không tạo món 0đ.
      await expect(
        upsertProduct({ name: `${U} GiaLe`, kind: "cuong_luc", model: "iPhone 15", type: "thuong", cost: 0, price: 0.9, qty: 1 }, "ADMIN"),
      ).rejects.toThrow(/số nguyên/i);
      expect((await loadStoreState()).products.some((p) => p.name === `${U} GiaLe`)).toBe(false);
      // Không chặn ngược: sửa giá không gửi type, tên/model không đổi -> qua, type vẫn trống.
      const repriced = await upsertProduct(
        { id: pid, name, kind: "cuong_luc", model: "iPhone 13", sku: created.product.sku, cost: 20_000, price: 90_000, qty: 1 },
        "ADMIN",
      );
      expect(repriced.product.price).toBe(90_000);
      expect(repriced.product.type).toBeUndefined();
      // Nhẹ8 thu hẹp: đường không type vẫn kiểm khách>0, khách>=gốc, số nguyên.
      await expect(
        upsertProduct({ id: pid, name, kind: "cuong_luc", model: "iPhone 13", sku: created.product.sku, cost: 20_000, price: 10_000, qty: 1 }, "ADMIN"),
      ).rejects.toThrow(/không được thấp hơn giá gốc/i);
      await expect(
        upsertProduct({ id: pid, name, kind: "cuong_luc", model: "iPhone 13", sku: created.product.sku, cost: 100_000, price: 90_000, qty: 1 }, "ADMIN"),
      ).rejects.toThrow(/không được thấp hơn giá gốc/i);
      await expect(
        upsertProduct({ id: pid, name, kind: "cuong_luc", model: "iPhone 13", sku: created.product.sku, cost: 0, price: 0, qty: 1 }, "ADMIN"),
      ).rejects.toThrow(/giá khách/i);
      await expect(
        upsertProduct({ id: pid, name, kind: "cuong_luc", model: "iPhone 13", sku: created.product.sku, cost: 0, price: 0.9, qty: 1 }, "ADMIN"),
      ).rejects.toThrow(/số nguyên/i);
      // Backfill type cho chính món cũ -> qua.
      const backfilled = await upsertProduct(
        { id: pid, name, kind: "cuong_luc", model: "iPhone 13", type: "cnt", sku: created.product.sku, cost: 20_000, price: 90_000, qty: 1 },
        "ADMIN",
      );
      expect(backfilled.product.type).toBe("cnt");
      // Nhẹ8: đổi tên/model thành trùng món khác mà không gửi type -> chặn.
      await expect(
        upsertProduct(
          { id: pid, name: `${U} OtherV2`, kind: "cuong_luc", model: "iPhone 14", sku: created.product.sku, cost: 20_000, price: 90_000, qty: 1 },
          "ADMIN",
        ),
      ).rejects.toThrow(/đã có cường lực/i);
      // Đổi tên hợp lệ không gửi type (món đã có type) -> qua, giữ type cũ.
      const renamed = await upsertProduct(
        { id: pid, name: `${name} Renamed`, kind: "cuong_luc", model: "iPhone 13", sku: created.product.sku, cost: 20_000, price: 90_000, qty: 1 },
        "ADMIN",
      );
      expect(renamed.product.type).toBe("cnt");
    } finally {
      await deleteProduct({ productId: pid }, "ADMIN");
      await deleteProduct({ productId: other.product.id }, "ADMIN");
    }
  });

  it("Nhẹ3 server: SKU gốc bị chiếm dạng chữ thường thì tự sinh nhảy hậu tố, không kẹt trùng", async () => {
    const name = `${U} SkuCaseSrv`;
    const baseSku = generateShortSku({ kind: "cuong_luc", name, model: "iPhone 16" });
    const blocker = await upsertProduct(
      { name: `${U} SkuCaseBlock`, kind: "cuong_luc", model: "iPhone 11", type: "thuong", sku: baseSku.toLowerCase(), cost: 10_000, price: 50_000, qty: 1 },
      "ADMIN",
    );
    const created = await upsertProduct(
      { name, kind: "cuong_luc", model: "iPhone 16", type: "thuong", cost: 10_000, price: 50_000, qty: 1 },
      "ADMIN",
    );
    try {
      expect(created.product.sku.toLowerCase()).not.toBe(baseSku.toLowerCase());
      expect(created.product.sku).toBe(`${baseSku}-2`);
    } finally {
      await deleteProduct({ productId: created.product.id }, "ADMIN");
      await deleteProduct({ productId: blocker.product.id }, "ADMIN");
    }
  });
});

describe("vòng 2 UI nguồn: giỏ ma, chip Windows, type trống, SALES sửa giá", () => {
  const sales = readFileSync(join(root, "app/(tabs)/sales.tsx"), "utf8");
  it("Vừa2: xóa cường lực gỡ dòng giỏ tương ứng + reset khi giỏ trống", () => {
    const del = sales.slice(sales.indexOf("async function deleteCuongLuc"), sales.indexOf("function addQuickServiceToCart"));
    expect(del).toMatch(/setCart\(/);
    expect(del).toMatch(/l\.product\?\.id !==/);
    expect(del).toMatch(/resetCartExtras\(\)/);
  });
  it("Nhẹ4: nút Windows chỉ hiện khi chip Dịch vụ (đúng SPEC R1)", () => {
    expect(sales).toMatch(/canManageCuongLuc && kindFilter === "dich_vu"[\s\S]{0,300}windows-add-cuong-luc/);
  });
  it("Nhẹ5: sửa món cũ thiếu type giữ trống + bắt chọn rõ, không tự ghi Thường", () => {
    expect(sales).toMatch(/useState<"thuong" \| "cnt" \| "">/);
    expect(sales).toContain('testID="cuong-luc-type-missing"');
    expect(sales).not.toContain('setClType(product?.type === "cnt" ? "cnt" : "thuong")');
  });
  it("Nhẹ6: SALES bấm cường lực chưa giá không mở modal sửa giá; ADMIN modal cũ kiểm khách>=gốc", () => {
    const open = sales.slice(sales.indexOf("const openPriceEdit"), sales.indexOf("const handleMobileProductPress"));
    expect(open).toMatch(/cuong_luc/);
    expect(open).toMatch(/Chỉ ADMIN được sửa giá cường lực/);
    // Windows dùng chung openPriceEdit, không mở modal inline bỏ qua gate.
    expect(sales).not.toContain("setPriceEditTarget(p);");
    expect(sales).toMatch(/priceEditValue < priceEditTarget\.cost/);
    expect(sales).toMatch(/Giá khách cường lực không được thấp hơn giá gốc/);
  });
});
