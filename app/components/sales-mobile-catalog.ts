import {
  cuongLucTypeLabel,
  isPhoneKind,
  matchesSearch,
  sortAccessoriesInPlace,
  type Product,
  type ProductKind,
} from "@/shared/money-engine";

/**
 * Áo Bán nhanh Android theo demo 6.67" (14/12): logic lọc/nhóm thuần cho
 * màn hẹp. Dữ liệu, giỏ, checkout và luật tiền vẫn dùng nguyên code POS cũ;
 * file này chỉ quyết định món nào hiện ở tab/pill/nhóm nào.
 */
// 23/12 (prompt Manus, anh chot doi luat): Ban nhanh Android CHI phu
// kien/cuong luc/SIM/dich vu thu du. Dien thoai ban tu Kho IMEI, phieu
// tra may checkout rieng ngoai danh sach; linh kien/pin khong ban le o day.
export type MobileSalesTab = "all" | "phu_kien" | "cuong_luc" | "sim" | "dich_vu";
export type MobileSalesPill =
  | "all"
  | "iphone-x-11"
  | "iphone-12-13"
  | "iphone-14-15"
  | "iphone-16-17"
  | "bako-glass"
  | "esd"
  | "king-kong"
  | "price-under-60k";
export type MobileSalesGroupKey = "phu_kien" | "cuong_luc" | "sim" | "dich_vu";

export const MOBILE_SALES_TABS: Array<{ key: MobileSalesTab; label: string }> = [
  { key: "all", label: "Tất cả" },
  { key: "phu_kien", label: "Phụ kiện" },
  { key: "cuong_luc", label: "Cường lực" },
  { key: "sim", label: "SIM" },
  { key: "dich_vu", label: "Dịch vụ" },
];

export const MOBILE_SALES_PILLS: Array<{ key: MobileSalesPill; label: string }> = [
  { key: "all", label: "Tất cả" },
  { key: "iphone-x-11", label: "iPhone X/11" },
  { key: "iphone-12-13", label: "iPhone 12/13" },
  { key: "iphone-14-15", label: "iPhone 14/15" },
  { key: "iphone-16-17", label: "iPhone 16/17" },
  { key: "bako-glass", label: "BAKO / GLASS" },
  { key: "esd", label: "ESD" },
  { key: "king-kong", label: "King Kong" },
  { key: "price-under-60k", label: "Giá ≤ 60k" },
];

// Vong 3 (A5): thu tu nhom dung demo/luat kho Phu kien -> Dich vu
// (cuong luc + SIM + dich vu) -> Linh kien -> May; truoc day Cuong luc
// don dau danh sach Tat ca.
export const MOBILE_SALES_GROUPS: Array<{
  key: MobileSalesGroupKey;
  label: string;
  dot: string;
}> = [
  { key: "phu_kien", label: "Phụ kiện", dot: "#2563EB" },
  { key: "cuong_luc", label: "Cường lực", dot: "#0F766E" },
  { key: "sim", label: "SIM", dot: "#7C3AED" },
  { key: "dich_vu", label: "Dịch vụ", dot: "#DB2777" },
];

const MODEL_PILLS = new Set<MobileSalesPill>([
  "iphone-x-11",
  "iphone-12-13",
  "iphone-14-15",
  "iphone-16-17",
  "bako-glass",
  "esd",
  "king-kong",
]);
const KIND_PILLS = new Set<MobileSalesPill>([]);

export function mobileSalesGroupKey(product: Product): MobileSalesGroupKey | null {
  if (product.kind === "cuong_luc") return "cuong_luc";
  if (product.kind === "phu_kien") return "phu_kien";
  if (product.kind === "sim") return "sim";
  if (product.kind === "dich_vu") return "dich_vu";
  return null; // dien thoai/linh kien/pin: ngoai Ban nhanh (23/12)
}

function normalizedText(product: Product): string {
  return [product.name, product.sku, product.model, product.brand, product.type, product.color]
    .filter(Boolean)
    .join(" ")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

function hasModelToken(text: string, models: string[]): boolean {
  // Token model phải đứng riêng (11, 11pro, 11 pro max...), tránh "110" hay
  // SKU chứa số bị nhận nhầm thành đời máy.
  return models.some((model) =>
    new RegExp(`(^|[^a-z0-9])${model}(?=$|[^a-z0-9]|pro|max|plus|mini|promax)`).test(text),
  );
}

export function matchesMobileSalesPill(product: Product, pill: MobileSalesPill): boolean {
  if (pill === "all") return true;
  if (pill === "price-under-60k") return product.price > 0 && product.price <= 60_000;

  const text = normalizedText(product);
  if (pill === "bako-glass") return /\bbako\b/.test(text) || /\bglass\b/.test(text);
  if (pill === "esd") return /(^|[^a-z0-9])esd(?=$|[^a-z0-9])/.test(text);
  if (pill === "king-kong") return /king\s*kong/.test(text);
  if (pill === "iphone-x-11") {
    return (
      /iphone\s*(x|xs|xr)\b/.test(text) ||
      /(^|[^a-z0-9])(x|xs|xr)(?=$|[^a-z0-9])/.test(text) ||
      hasModelToken(text, ["11"])
    );
  }
  if (pill === "iphone-12-13") return hasModelToken(text, ["12", "13"]);
  if (pill === "iphone-14-15") return hasModelToken(text, ["14", "15"]);
  if (pill === "iphone-16-17") return hasModelToken(text, ["16", "17"]);
  return true;
}

/**
 * Tương tác tab/pill rõ ràng, không để người bán rơi vào danh sách trống vì
 * hai bộ lọc đá nhau:
 * - pill Máy/Dịch vụ/Linh kiện luôn đưa tab về Tất cả;
 * - pill đời máy/hãng cường lực luôn đưa tab về Cường lực;
 * - đổi tab sang nhóm khác thì pill không còn hợp lệ tự về Tất cả;
 * - pill Giá ≤ 60k giữ nguyên tab đang xem.
 */
export function resolveMobileSalesFilter(
  current: { tab: MobileSalesTab; pill: MobileSalesPill },
  change: { tab: MobileSalesTab } | { pill: MobileSalesPill },
): { tab: MobileSalesTab; pill: MobileSalesPill } {
  if ("pill" in change) {
    if (KIND_PILLS.has(change.pill)) return { tab: "all", pill: change.pill };
    if (MODEL_PILLS.has(change.pill)) return { tab: "cuong_luc", pill: change.pill };
    return { tab: current.tab, pill: change.pill };
  }
  const tab = change.tab;
  if (KIND_PILLS.has(current.pill) && tab !== "all") return { tab, pill: "all" };
  if (MODEL_PILLS.has(current.pill) && tab !== "cuong_luc") return { tab, pill: "all" };
  return { tab, pill: current.pill };
}

function compareProducts(a: Product, b: Product): number {
  const groupA = mobileSalesGroupKey(a);
  const groupB = mobileSalesGroupKey(b);
  const rankA = MOBILE_SALES_GROUPS.findIndex((g) => g.key === groupA);
  const rankB = MOBILE_SALES_GROUPS.findIndex((g) => g.key === groupB);
  if (rankA !== rankB) return rankA - rankB;
  if (groupA === "cuong_luc") {
    const model = a.model.localeCompare(b.model, "vi", { numeric: true });
    if (model !== 0) return model;
  }
  return (
    a.name.localeCompare(b.name, "vi") ||
    (a.model ?? "").localeCompare(b.model ?? "", "vi") ||
    a.sku.localeCompare(b.sku, "vi")
  );
}

export interface MobileSalesCatalog {
  /** Toàn bộ món POS màn hẹp được hiện (kể cả món giá 0 chờ sửa giá). */
  base: Product[];
  visible: Product[];
  groups: Array<{
    key: MobileSalesGroupKey;
    label: string;
    dot: string;
    products: Product[];
  }>;
  tabCounts: Record<MobileSalesTab, number>;
}

export function buildMobileSalesCatalog(
  baseProducts: Product[],
  options: { tab: MobileSalesTab; pill: MobileSalesPill; query: string },
  kindLabel: (kind: ProductKind) => string,
): MobileSalesCatalog {
  const base = sortAccessoriesInPlace(
    baseProducts
      .filter((product) => mobileSalesGroupKey(product) !== null)
      .slice()
      .sort(compareProducts),
  );
  const tabCounts: Record<MobileSalesTab, number> = {
    all: base.length,
    cuong_luc: base.filter((p) => p.kind === "cuong_luc").length,
    phu_kien: base.filter((p) => p.kind === "phu_kien").length,
    sim: base.filter((p) => p.kind === "sim").length,
    dich_vu: base.filter((p) => p.kind === "dich_vu").length,
  };
  const visible = base.filter((product) => {
    if (options.tab !== "all" && product.kind !== options.tab) return false;
    if (!matchesMobileSalesPill(product, options.pill)) return false;
    return matchesSearch(
      [
        product.name,
        product.sku,
        product.imei,
        product.model,
        product.color,
        product.brand,
        product.type,
        cuongLucTypeLabel(product.type),
        kindLabel(product.kind),
      ]
        .filter(Boolean)
        .join(" "),
      options.query,
    );
  });
  const groups = MOBILE_SALES_GROUPS.map((group) => ({
    ...group,
    products: visible.filter((product) => mobileSalesGroupKey(product) === group.key),
  })).filter((group) => group.products.length > 0);
  return { base, visible, groups, tabCounts };
}

export type MobileSalesBadgeTone = "neutral" | "ok" | "low" | "one" | "warn";

export function mobileSalesBadges(product: Product): Array<{
  label: string;
  tone: MobileSalesBadgeTone;
}> {
  if (product.price <= 0) return [{ label: "Chưa có giá · Sửa giá", tone: "warn" }];
  if (product.kind === "cuong_luc") {
    const badges: Array<{ label: string; tone: MobileSalesBadgeTone }> = [];
    if (product.model) badges.push({ label: product.model, tone: "neutral" });
    const type = cuongLucTypeLabel(product.type) || product.brand;
    if (type && type !== product.model) badges.push({ label: type, tone: "neutral" });
    if (badges.length === 0 && product.sku) badges.push({ label: product.sku, tone: "neutral" });
    return badges;
  }
  if (product.kind === "sim") return [{ label: "SIM", tone: "neutral" }];
  if (product.kind === "dich_vu") return [{ label: "Dịch vụ", tone: "neutral" }];
  if (isPhoneKind(product.kind)) {
    const imei = (product.imei ?? "").trim();
    return [
      {
        label: imei ? `IMEI •••${imei.slice(-6)}` : product.model || "Máy",
        tone: "neutral",
      },
    ];
  }
  const qty = Math.max(0, product.qty);
  return [
    {
      label: `Tồn ${qty}`,
      tone: qty <= 1 ? "one" : qty <= 5 ? "low" : "ok",
    },
  ];
}
