import { isPhoneKind, isProductSellable, type Product } from "@/shared/money-engine";
import { BOT_SKU_NOT_FOUND, type BotCommand, type BotRepairTemplate } from "./bot.types";

/** LocalRuleBot: nhận diện bằng productId/SKU chính xác app truyền,
 * không đoán theo tên, không gửi giá (app chính tra giá/tồn). */
export const LocalRuleBot = {
  sellableProducts(products: readonly Product[]): Product[] {
    return products.filter(
      (p) =>
        ["phu_kien", "cuong_luc", "sim", "dich_vu"].includes(p.kind) &&
        !isPhoneKind(p.kind) &&
        isProductSellable(p) &&
        p.price > 0,
    );
  },
  findBySku(products: readonly Product[], sku: string): Product | null {
    const q = sku.trim().toUpperCase();
    if (!q) return null;
    return this.sellableProducts(products).find((p) => (p.sku || "").trim().toUpperCase() === q) ?? null;
  },
  skuError(): string {
    return BOT_SKU_NOT_FOUND;
  },
  addToCartCommand(product: Product, quantity: number, idempotencyKey: string): BotCommand {
    return { type: "ADD_TO_CART", productId: product.id, sku: product.sku || "", quantity, idempotencyKey };
  },
  /** Pin đúng đời máy: chỉ chọn pin còn tồn/có giá bán mà model/tên/SKU
   * khớp đời máy anh nhập. Chưa nhập đời máy hoặc không pin khớp thì
   * không điền pin (không lấy pin đầu tiên bất kể model). */
  pinForModel(products: readonly Product[], model: string): Product | null {
    const norm = (v: string) => v.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
    const m = norm(model || "");
    if (!m) return null;
    const scored = products
      .filter((p) => p.kind === "pin" && p.qty > 0 && p.price > 0)
      .map((p) => {
        const pm = norm(p.model || "");
        const pn = norm(p.name || "");
        const ps = norm(p.sku || "");
        let score = 0;
        if (pm) {
          // Trường model của pin là chuẩn: chỉ khớp đúng đời máy
          // (iPhone 12 không lấy pin iPhone 12 Pro Max).
          if (pm === m) score = 100;
          else if (pm.length >= 2 && m.endsWith(pm)) score = 70;
        } else {
          // Pin cũ thiếu model: khớp tên/SKU nhưng chặn đuôi mở rộng đời
          // máy (Pro/Max/Plus/Mini/Ultra) ngay sau phần khớp.
          const extender = /^(promax|pro|max|plus|mini|ultra)/;
          const nameAt = pn.indexOf(m);
          const skuAt = ps.indexOf(m);
          if (nameAt >= 0 && !extender.test(pn.slice(nameAt + m.length))) score = 90;
          else if (skuAt >= 0 && !extender.test(ps.slice(skuAt + m.length))) score = 80;
        }
        return { p, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score || a.p.name.localeCompare(b.p.name, "vi"));
    return scored[0]?.p ?? null;
  },
  repairTemplates(products: readonly Product[], model = ""): BotRepairTemplate[] {
    const pin = this.pinForModel(products, model);
    const cleanModel = model.trim();
    return [
      {
        id: "thay-pin-ve-sinh",
        title: pin
          ? `Thay pin + vệ sinh loa (${pin.name})`
          : cleanModel
            ? `Thay pin + vệ sinh loa (chưa có pin đúng ${cleanModel} trong kho)`
            : "Thay pin + vệ sinh loa (nhập đời máy để Bot chọn pin đúng model)",
        model: cleanModel,
        intake: "Pin chai, loa ngoài nhỏ",
        note: pin
          ? "Chờ khách duyệt · Chưa xuất kho · Linh kiện ngoài kho báo khách trước khi đặt"
          : "Chờ khách duyệt · Chưa xuất kho · Chưa chọn pin kho (kiểm tra đúng đời máy) · Linh kiện ngoài kho báo khách trước khi đặt",
        laborFee: 350000,
        warrantyMonths: 3,
        warrantyTest7: false,
        warehouseProduct: pin,
        externalPart: { name: "Ron khung viền", cost: 0, sale: 120000 },
      },
      {
        id: "kiem-tra-sac",
        title: "Kiểm tra sạc / vệ sinh máy",
        model: cleanModel,
        intake: "Sạc chập chờn, cần kiểm tra",
        note: "Chờ khách duyệt · Chưa xuất kho",
        laborFee: 100000,
        warrantyMonths: 0,
        warrantyTest7: true,
        warehouseProduct: null,
        externalPart: null,
      },
      {
        id: "phieu-trong",
        title: "Phiếu trống tự ghi",
        model: cleanModel,
        intake: "",
        note: "",
        laborFee: 0,
        warrantyMonths: 0,
        warrantyTest7: false,
        warehouseProduct: null,
        externalPart: null,
      },
    ];
  },
  /** Tạm tính/Giảm/Tổng sau giảm — cùng công thức server createRepairTicket. */
  repairTotals(t: BotRepairTemplate, discount: number) {
    const partsSale = (t.warehouseProduct?.price ?? 0) + (t.externalPart?.sale ?? 0);
    const subtotal = partsSale + t.laborFee;
    const d = Math.max(0, Math.trunc(discount || 0));
    return { subtotal, discount: d, total: Math.max(0, subtotal - d), discountValid: d <= subtotal };
  },
};
