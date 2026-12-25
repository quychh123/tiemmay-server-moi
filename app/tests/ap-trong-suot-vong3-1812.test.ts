import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Vòng 3 (checker vòng 2 NO-GO 1 Vừa R7): nút prominent phone nền trắng
// (#ffffff, liquid-glass phoneDark) mà chữ trắng = vô hình. Họ lỗi:
// GOLD_TEXT form Tiếp nhận + mọi GlassPressable bg colors.primary
// (prominent tự kích hoạt) kèm chữ #FFFFFF không gate phone.
// Demo .btn.primary/.chip.on: chữ #0B0C0E trên nền trắng.
// FAIL trên cây vòng 2, PASS vòng 3. Windows wide giữ chữ trắng
// trên accent (liquid tắt, nền không đổi trắng).
const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const FORM = read("components/repairs-form-native.tsx");
const ORDERS = read("app/(tabs)/orders.tsx");
const REPAIRS = read("app/(tabs)/repairs.tsx");
const CASH = read("app/(tabs)/cashbook.tsx");
const SALES = read("app/(tabs)/sales.tsx");
const GATE = read("components/admin-only-gate.tsx");
const GLASS = read("components/liquid-glass.tsx");

const darkGate = (src: string) =>
  (src.match(/isPhone(?:Frame)? \? "#FFFFFF" : "#FFFFFF"|isPhone(?:Frame)? && \{ color: "#FFFFFF" \}/g) || []).length;

describe("áp kính trong suốt vòng 3 — chữ trắng trên nền trắng prominent", () => {
  it("R7 form Tiếp nhận: GOLD_TEXT tối demo, đủ 4 chỗ Lưu/+LK kho/+LK ngoài/chip BH", () => {
    expect(FORM).toContain('const GOLD_TEXT = OBSIDIAN.onCta;');
    expect(FORM).not.toContain('const GOLD_TEXT = "#FFFFFF";');
    // Nền GOLD (= colors.primary phone) giữ nguyên -> prominent trắng.
    expect(FORM).toContain('const GOLD = OBSIDIAN.cta;');
    expect((FORM.match(/color: GOLD_TEXT/g) || []).length).toBeGreaterThanOrEqual(1); // 21/12: Luu + chip BH active dung GOLD_TEXT
    for (const label of ["+ Thêm linh kiện trong kho", "+ Thêm linh kiện ngoài kho", "Lưu phiếu"]) {
      expect(FORM).toContain(label);
    }
    expect(FORM).toContain("active ? GOLD_TEXT :");
    // Cùng họ nền sky sáng: số mục + dấu ✓ dùng GOLD_TEXT tối.
    expect(FORM).not.toContain("numBadge"); // 21/12 demo bo so tron
    expect(FORM).not.toContain('color: "#FFFFFF", fontSize: 10');
  });

  it("họ prominent orders: Hoàn tiền/Khôi phục/Tạo mã QR/hoàn/trả hàng/sao chép gate phone tối", () => {
    expect(ORDERS).toContain(
      '<Text style={[styles.actBtnTextWhite, isPhone && { color: "#FFFFFF" }]}>\n                          Hoàn tiền',
    );
    expect(ORDERS).toContain('color={unrefundCheck?.ok ? (isPhone ? "#FFFFFF" : "#FFFFFF") : colors.muted}');
    // Tạo mã QR + Ghi nhận hoàn tiền + Ghi nhận trả hàng + Sao chép mã đơn.
    expect(darkGate(ORDERS)).toBeGreaterThanOrEqual(4);
    // Wide giữ base trắng (accent Lumelle, không prominent).
    expect(ORDERS).toContain('actBtnTextWhite: { color: "#FFFFFF"');
  });

  it("họ prominent repairs/cashbook/sales/admin-gate gate phone tối, wide giữ trắng", () => {
    // 22/12: modal Trả máy riêng đã xóa (phiếu vào giỏ) — nút Trả máy &
    // kết sổ phone chữ tối trên nền trắng, quét họ ở test dưới vẫn chặn
    // chữ trắng không gate.
    expect(REPAIRS).toContain('styles.actBtnWhite, { color: isPhone ? "#FFFFFF" : "#2B1600" }'); // V45: nut cam chu nau dam
    expect(darkGate(CASH)).toBeGreaterThanOrEqual(2); // Lưu sổ quỹ + Sao chép mã
    // + Thêm vào giỏ, Tạo mã QR (icon+chữ), + Tạo đơn mới, Lưu giá.
    expect(darkGate(SALES)).toBeGreaterThanOrEqual(5);
    expect(SALES).toContain('styles.checkoutBtnText, isWide && { color: colors.onAccent }, isPhoneFrame && { color: "#FFFFFF" }');
    expect(GATE).toContain("useIsPhoneFrame");
    expect(GATE).toContain('backgroundColor: isPhone ? OBSIDIAN.cta : "#7C3AED"'); // Về Bán hàng
  });

  it("quét họ: không còn bg colors.primary + chữ #FFFFFF không gate trong 8 dòng sau", () => {
    const files: Array<[string, string]> = [
      ["orders", ORDERS],
      ["repairs", REPAIRS],
      ["cashbook", CASH],
      ["sales", SALES],
      ["admin-gate", GATE],
    ];
    const bad: string[] = [];
    for (const [name, src] of files) {
      const lines = src.split("\n");
      lines.forEach((line, i) => {
        if (!/backgroundColor: isPhone \? "#FFFFFF"/.test(line)) return;
        const window = lines.slice(i, i + 9).join("\n");
        // Chữ trắng trần (không nằm sau gate isPhone/isPhoneFrame) = lỗi.
        if (/color[=:] \{? ?"#FFFFFF"/.test(window)) {
          bad.push(`${name}:${i + 1}`);
        }
      });
    }
    expect(bad).toEqual([]);
  });

  it("không đổi cơ chế prominent/lag: liquid-glass vẫn nền trắng phoneDark", () => {
    expect(GLASS).toContain('backgroundColor: phoneDark ? OBSIDIAN.cta');
    expect(GLASS).toContain("flat.backgroundColor === colors.primary");
  });
});
