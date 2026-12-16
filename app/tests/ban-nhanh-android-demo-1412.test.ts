import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  buildMobileSalesCatalog,
  matchesMobileSalesPill,
  mobileSalesBadges,
  resolveMobileSalesFilter,
} from "@/components/sales-mobile-catalog";
import { PRODUCT_KIND_LABELS, type Product } from "@/shared/money-engine";

let seq = 0;
function product(partial: Partial<Product>): Product {
  seq += 1;
  return {
    id: `p${seq}`,
    sku: `SKU-${seq}`,
    name: `Món ${seq}`,
    kind: "phu_kien",
    model: "",
    brand: "",
    color: "",
    imei: "",
    cost: 10_000,
    price: 50_000,
    qty: 10,
    status: "trong_kho",
    rev: 1,
    createdAt: seq,
    ...partial,
  };
}

const catalogFixture = () => [
  product({ id: "part", kind: "linh_kien", name: "Màn hình JK", qty: 1, price: 900_000 }),
  product({ id: "service", kind: "dich_vu", name: "Vệ sinh máy", qty: 0, price: 80_000 }),
  product({
    id: "phone",
    kind: "may_iphone",
    name: "iPhone 13 128GB",
    model: "iPhone 13",
    imei: "356789012345678",
    qty: 1,
    price: 9_500_000,
  }),
  product({ id: "sim", kind: "sim", name: "SIM Viettel", qty: 0, price: 50_000 }),
  product({ id: "charger", kind: "phu_kien", name: "Củ sạc nhanh 20W", qty: 4, price: 120_000 }),
  product({ id: "cable", kind: "phu_kien", name: "Dây sạc Type-C", qty: 9, price: 60_000 }),
  product({
    id: "glass13",
    kind: "cuong_luc",
    name: "Cường lực BAKO iPhone 13",
    model: "iPhone 13",
    brand: "BAKO",
    qty: 0,
    price: 50_000,
  }),
  product({
    id: "glass11",
    kind: "cuong_luc",
    name: "Cường lực ESD iPhone 11",
    model: "iPhone 11",
    qty: 0,
    price: 40_000,
  }),
  product({ id: "zero", kind: "phu_kien", name: "Tai nghe chưa giá", price: 0, qty: 2 }),
  product({ id: "pin", kind: "pin", name: "Pin iPhone", price: 300_000, qty: 3 }),
];

const build = (
  tab: "all" | "cuong_luc" | "phu_kien" | "sim" = "all",
  pill: Parameters<typeof buildMobileSalesCatalog>[1]["pill"] = "all",
  query = "",
) =>
  buildMobileSalesCatalog(catalogFixture(), { tab, pill, query }, (kind) =>
    PRODUCT_KIND_LABELS[kind],
  );

describe("Bán nhanh Android demo 6.67 — mapping catalog thật", () => {
  it("Tất cả xếp Cường lực → Phụ kiện → SIM → Máy → Dịch vụ → Linh kiện, pin không lọt", () => {
    const result = build();
    expect(result.groups.map((g) => g.key)).toEqual([
      "cuong_luc",
      "phu_kien",
      "sim",
      "may",
      "dich_vu",
      "linh_kien",
    ]);
    expect(result.base.map((p) => p.id)).not.toContain("pin");
    expect(result.tabCounts).toEqual({ all: 9, cuong_luc: 2, phu_kien: 3, sim: 1 });
  });

  it("giữ thứ tự cường lực theo model và phụ kiện dây trước củ sạc", () => {
    const result = build();
    expect(result.groups[0].products.map((p) => p.id)).toEqual(["glass11", "glass13"]);
    expect(result.groups[1].products.map((p) => p.id)).toEqual(["cable", "charger", "zero"]);
  });

  it("tab SIM chỉ hiện SIM; món giá 0 vẫn đếm trong Phụ kiện để sửa giá", () => {
    expect(build("sim").visible.map((p) => p.id)).toEqual(["sim"]);
    expect(build("phu_kien").visible.map((p) => p.id)).toContain("zero");
  });

  it("pill đời máy/hãng/giá lọc đúng dữ liệu thật, giá 0 không vào Giá ≤ 60k", () => {
    expect(build("cuong_luc", "iphone-x-11").visible.map((p) => p.id)).toEqual(["glass11"]);
    expect(build("cuong_luc", "bako-glass").visible.map((p) => p.id)).toEqual(["glass13"]);
    expect(build("cuong_luc", "esd").visible.map((p) => p.id)).toEqual(["glass11"]);
    expect(build("all", "price-under-60k").visible.map((p) => p.id)).not.toContain("zero");
    expect(build("all", "price-under-60k").visible.map((p) => p.id)).toContain("cable");
  });

  it("pill Máy/Dịch vụ/Linh kiện giữ đủ chức năng POS thật", () => {
    expect(build("all", "may").visible.map((p) => p.id)).toEqual(["phone"]);
    expect(build("all", "dich_vu").visible.map((p) => p.id)).toEqual(["service"]);
    expect(build("all", "linh_kien").visible.map((p) => p.id)).toEqual(["part"]);
  });

  it("tương tác tab/pill không tạo bộ lọc đá nhau", () => {
    expect(resolveMobileSalesFilter({ tab: "sim", pill: "all" }, { pill: "may" })).toEqual({
      tab: "all",
      pill: "may",
    });
    expect(
      resolveMobileSalesFilter({ tab: "phu_kien", pill: "all" }, { pill: "iphone-12-13" }),
    ).toEqual({ tab: "cuong_luc", pill: "iphone-12-13" });
    expect(
      resolveMobileSalesFilter({ tab: "all", pill: "may" }, { tab: "sim" }),
    ).toEqual({ tab: "sim", pill: "all" });
    expect(
      resolveMobileSalesFilter({ tab: "cuong_luc", pill: "esd" }, { tab: "phu_kien" }),
    ).toEqual({ tab: "phu_kien", pill: "all" });
    expect(
      resolveMobileSalesFilter({ tab: "sim", pill: "all" }, { pill: "price-under-60k" }),
    ).toEqual({ tab: "sim", pill: "price-under-60k" });
  });

  it("tìm không dấu theo tên/SKU/IMEI/model/màu/loại", () => {
    expect(build("all", "all", "cu sac").visible.map((p) => p.id)).toEqual(["charger"]);
    expect(build("all", "all", "345678").visible.map((p) => p.id)).toEqual(["phone"]);
    expect(build("all", "all", "BAKO").visible.map((p) => p.id)).toEqual(["glass13"]);
    expect(build("all", "all", "khong co mon nay").visible).toEqual([]);
  });

  it("model pill không nhận nhầm số trong SKU thành đời máy", () => {
    const p = product({ kind: "cuong_luc", name: "Cường lực thường", sku: "CL-110", model: "" });
    expect(matchesMobileSalesPill(p, "iphone-x-11")).toBe(false);
  });

  it("badge lấy từ dữ liệu thật: tồn, còn 1, IMEI rút gọn, SIM, dịch vụ, giá 0", () => {
    const byId = Object.fromEntries(catalogFixture().map((p) => [p.id, p]));
    expect(mobileSalesBadges(byId.charger)).toEqual([{ label: "Tồn 4", tone: "low" }]);
    expect(mobileSalesBadges(byId.part)).toEqual([{ label: "Tồn 1", tone: "one" }]);
    expect(mobileSalesBadges(byId.phone)).toEqual([
      { label: "IMEI •••345678", tone: "neutral" },
    ]);
    expect(mobileSalesBadges(byId.sim)).toEqual([{ label: "SIM", tone: "neutral" }]);
    expect(mobileSalesBadges(byId.service)).toEqual([{ label: "Dịch vụ", tone: "neutral" }]);
    expect(mobileSalesBadges(byId.zero)).toEqual([
      { label: "Chưa có giá · Sửa giá", tone: "warn" },
    ]);
  });
});

describe("Bán nhanh Android demo 6.67 — áo mới, luật cũ", () => {
  const sales = readFileSync(new URL("../app/(tabs)/sales.tsx", import.meta.url), "utf8");

  it("bỏ step/panel/thanh giỏ trắng cũ trên màn hẹp, không chồng cũ+mới", () => {
    expect(sales).not.toContain("1. Chọn hàng");
    expect(sales).not.toContain("2. Giỏ (");
    expect(sales).not.toMatch(/\bmobileStep\b|setMobileStep/);
    expect(sales).toContain("mobileSalesBlock");
    expect(sales).toContain("mobileCartSheet");
  });

  it("đúng nhãn/kích cỡ/màu demo và thanh giỏ luôn hiện kể cả 0 món", () => {
    for (const marker of [
      '6.67\\" FHD+ · 20:9',
      "Tìm đời máy, BAKO, IMEI, dây, sạc, SIM...",
      "0 món đã chọn · Nhấn xem đơn",
      "Chi tiết đơn tạm tính ({cartQtyCount} món)",
      "Đặt lại tất cả bộ lọc",
      "+ Dịch vụ nhanh",
      'backgroundColor: "rgba(255,255,255,0.13)"',
      'backgroundColor: "#0F766E"',
      'backgroundColor: "rgba(94,234,212,0.16)"',
      'color: "#93C5FD"',
      "borderRadius: 14",
      "height: 42",
      "height: 40",
      "minHeight: 58",
      "width: 40,\n    height: 40",
      'backgroundColor: "rgba(30,38,48,0.92)"',
      "borderTopLeftRadius: 20",
    ]) {
      expect(sales).toContain(marker);
    }
    expect(sales).not.toContain("!isWide && cartQtyCount > 0");
  });

  it("Windows rộng vẫn catalog + cart cũ; narrow mới dùng sheet", () => {
    expect(sales).toContain("{catalogBlock}");
    expect(sales).toContain("{cartBlock}");
    expect(sales).toContain("mobileSalesBlock");
    expect(sales).toContain("visible={!isWide && cartSheetOpen}");
    expect(sales).toContain("visible={!isWide && serviceOpen}");
  });

  it("giữ checkout/idempotency/giảm giá/VietQR/SALES showCost và QR động chỉ khi configured", () => {
    expect(sales).toContain("idempotencyKey: checkoutKeyRef.current.key");
    expect(sales).toContain("const discountBase = phoneSubtotal > 0 ? phoneSubtotal : otherSubtotal");
    expect(sales).toContain("isConfiguredStoreBank(dataset?.bank) || isAdmin");
    expect(sales).toContain("effectivePaid > 0 && bankQr.configured");
    expect(sales).toContain("showCost && product.price > 0");
    expect(sales).toContain("setCartSheetOpen(false)");
    expect(sales).toContain("setDoneOrder({ ref: result.ref, change })");
  });

  it("lỗi checkout/dịch vụ hiện tại chỗ bằng tiếng Việt, không chỉ toast", () => {
    expect(sales).toContain('testID="mobile-checkout-error"');
    expect(sales).toContain('testID="quick-service-error"');
    expect(sales).toContain("Giỏ hàng đang trống.");
    expect(sales).toContain("Tiền khách đưa chưa đủ");
    expect(sales).toContain("Hạn trả nợ không đúng định dạng");
    expect(sales).toContain("toVietnameseErrorMessage");
  });

  it("không hard-import native module mới trong sales", () => {
    expect(sales).not.toMatch(/from "expo-(clipboard|sharing|file-system|document-picker)"/);
  });

  it("Bán nhanh màn hẹp ẩn thẻ Kỳ dữ liệu, màn khác và Windows giữ nguyên", () => {
    const layout = readFileSync(new URL("../app/(tabs)/_layout.tsx", import.meta.url), "utf8");
    // Dot 2b: Cai dat/He thong panel cung an the ky Windows nhu ban nhanh.
    expect(layout).toContain('!pathname.includes("sales") && !pathname.includes("settings") && !pathname.includes("system")');
    expect(layout).toContain('{pathname.includes("sales") || panelNoChrome ? null : <AndroidPeriodBar />}'); // đợt 2 panel Sao lưu/Tài khoản giữ hình Android cũ
    expect(layout).toContain("<AndroidHeader />");
  });

  it("dòng món gọn 58–72px: badge một hàng, Gốc không làm phình dòng", () => {
    expect(sales).toContain("paddingVertical: 5");
    expect(sales).toContain("mobileProductName: { color: \"#FFFFFF\", fontSize: 13.5, lineHeight: 16");
    expect(sales).toContain('mobileBadgeRow: { flexDirection: "row", flexWrap: "nowrap", gap: 3, minWidth: 0 }');
    expect(sales).toContain("mobileBadge: { borderRadius: 999, paddingHorizontal: 5, paddingVertical: 1, minWidth: 0, flexShrink: 1 }");
    expect(sales).toContain('mobileCostBadge: { backgroundColor: "rgba(147,197,253,0.18)", flexShrink: 0 }');
    expect(sales).toContain("numberOfLines={1}\n                ellipsizeMode=\"tail\"");
    expect(sales).toContain("mobileProductRight: { alignItems: \"flex-end\", gap: 2, flexShrink: 0 }");
  });
});
