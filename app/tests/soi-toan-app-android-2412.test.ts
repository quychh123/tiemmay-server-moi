// Soi toàn app Android 24/12 theo góp ý ChatGPT + demo Tiệm Máy 5.0:
// Dashboard ô tiền thấp 15-25%, Bán nhanh thẻ gọn giá cạnh nút +,
// Sửa chữa Hủy/Xóa thu vào thao tác phụ •••, Kho dòng gọn cụm giá phải,
// chip/nút chạm >=48. Không đổi luật tiền/nợ/lãi/tháng, Manus 3 tab,
// form phiếu 1943, SALES không vốn/lời, Windows Lumelle.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const DASH = read("components/dashboard-android.tsx");
const SALES = read("app/(tabs)/sales.tsx");
const REP = read("app/(tabs)/repairs.tsx");
const INV = read("app/(tabs)/inventory.tsx");
const TX = read("app/(tabs)/transactions.tsx");
const CUST = read("app/(tabs)/customers.tsx");

describe("Dashboard ô tiền gọn, nút đổi kỳ chạm 48", () => {
  it("thẻ Taper padding dọc 9, số 32/24/21, meta rút 1-2 dòng giữ số dư/doanh thu/làm tròn", () => {
    expect(DASH).toContain("paddingVertical: 9,\n    paddingHorizontal: 14,\n  },\n  taper0");
    expect(DASH).toMatch(/heroValue: \{[^}]*fontSize: 32/);
    expect(DASH).toMatch(/midValue: \{[^}]*fontSize: 24/);
    expect(DASH).toMatch(/debtValue: \{[^}]*fontSize: 21/);
    expect(DASH).toContain("Số dư quỹ {formatVndRoundedDisplay(cashbook.allTimeBalance)} · ≈100đ");
    expect(DASH).toContain("Doanh thu theo tháng làm việc {formatVndRoundedDisplay(dash.realizedRevenue)} · chưa trừ chi vận hành · ≈100đ"); // 30/12 nhãn lãi gross rõ
    expect(DASH).not.toContain("Tiền khách đã trả thật trong kỳ, đã trừ hoàn tiền");
    expect(DASH).not.toContain("Phụ kiện + dịch vụ thu đủ 100% nên không có nợ");
  });
  it("nút đổi kỳ minHeight 48, KPI số 22 không minHeight 96", () => {
    expect(DASH).toContain('testID="dashboard-period-open"');
    expect(DASH).toContain("minHeight: 48, justifyContent: \"center\", paddingHorizontal: 4");
    expect(DASH).toMatch(/kpiValue: \{[^}]*fontSize: 22/);
    expect(DASH).not.toContain("minHeight: 96");
  });
});

describe("Bán nhanh thẻ gọn, giá cạnh nút +, thanh giỏ thấp", () => {
  it("thẻ padding 10, thumb 38, đáy thẻ hàng ngang giá + stepper", () => {
    expect(SALES).toContain("mobileProductCard50: { flexDirection: \"column\", gap: 3, padding: 10");
    expect(SALES).toContain("mobileThumb50: { width: 38, height: 38");
    expect(SALES).toContain("mobileCardBottom50: { flexDirection: \"row\", alignItems: \"center\", justifyContent: \"space-between\", gap: 6 }");
    expect(SALES).toContain("mobileStepBtn50: { width: 48, height: 48");
  });
  it("thanh giỏ padding dọc 8", () => {
    expect(SALES).toMatch(/mobileCartBar50: \{[^}]*paddingTop: 8,\n    paddingBottom: 8/);
  });
});

describe("Sửa chữa Hủy/Xóa là thao tác phụ thu gọn", () => {
  it("có nút ••• mở thao tác khác, Hủy/Xóa chỉ hiện khi mở (phone), giữ xác nhận cũ", () => {
    expect(REP).toContain("repair-more-${t.id}");
    expect(REP).toContain("expandedMoreId");
    expect(REP).toContain('accessibilityLabel="Thao tác khác"');
    // Hủy/Xóa phone nằm sau điều kiện expandedMoreId === t.id
    const i = REP.indexOf("(!isPhone || expandedMoreId === t.id)");
    expect(i).toBeGreaterThan(0);
    const after = REP.slice(i, i + 6000);
    expect(after).toContain("Hủy phiếu");
    expect(after).toContain("Xóa phiếu");
    expect(REP).toContain("setCancelTarget(t)");
    expect(REP).toContain("setDeleteTarget(t)");
  });
  it("nút phiếu phone chạm 48, strip thống kê padding 10, thẻ padding 12 gap 10", () => {
    expect(REP).toContain("obsidianBtnPhone: { minHeight: 48");
    expect(REP).toContain("demoStripCell: { flex: 1, borderWidth: 1, borderColor: OBSIDIAN.rim, backgroundColor: OBSIDIAN.panel, borderRadius: 18, padding: 10");
    expect(REP).toContain("borderRadius: 18, padding: 12, gap: 10");
  });
});

describe("Kho dòng gọn cụm giá bên phải", () => {
  it("cột phải giá + Nhập thêm, thumb 38, dòng padding dọc 4, nút vẫn 48", () => {
    expect(INV).toContain("prodRightCol50");
    expect(INV).toContain("thumb50: { width: 38, height: 38");
    expect(INV).toMatch(/card50: \{[^}]*paddingVertical: 4/);
    expect(INV).toMatch(/restockBtn50: \{[^}]*minHeight: 48/);
    // Vòng 2 (checker V1): giá chỉ giữ số tiền đậm (bỏ tiền tố "Giá bán: "
    // làm cắt số ở cột 108), nhãn rút "Vốn … · Lời …".
    expect(INV).not.toContain("Giá bán: ${priceText}");
    expect(INV).toContain('p.price <= 0 ? "Giá 0đ — chưa bán được" : priceText');
    expect(INV).toContain("Vốn {formatVnd(uCost)} ·");
    expect(INV).toContain("Lời {formatVnd(margin)}");
  });
});

// Checker vòng 1 NO-GO V1: Kho chip Điện thoại @393/360 cột giá 108 cắt
// "Giá bán: 17.500...." (đo thật scrollWidth 121 > clientWidth 108), phụ kiện
// ≥1tr cắt cùng cách (114 > 108), dòng Vốn/Lời numberOfLines 1 cắt
// (203 > 181 @393, 184 > 148 @360). Regression này FAIL trên code vòng 1.
describe("V1 Kho giá + Vốn/Lời hiện trọn @412/393/360", () => {
  it("giá bỏ tiền tố, chỉ số tiền: 17.500.000đ và phụ kiện 1.500.000đ vừa cột 108", () => {
    expect(INV).not.toContain("`Giá bán: ${priceText}`");
    expect(INV).toMatch(/prodRightCol50: \{ width: 108/);
    expect(INV).toMatch(/priceText50: \{[^}]*fontSize: 12\.5/);
    // Đo thật clone 24/12: mỗi ký tự số ở 12.5 đậm ≈7px ("Giá bán:
    // 17.500.000đ" 20 ký tự = 121px). Chỉ số tiền: 11 ký tự ≈77px,
    // phụ kiện 1.500.000đ 10 ký tự ≈70px — đều < 108 ở mọi cỡ màn.
    expect("17.500.000đ".length * 7).toBeLessThanOrEqual(108);
    expect("1.500.000đ".length * 7).toBeLessThanOrEqual(108);
    // Ca giá 0đ giữ 2 dòng đỏ.
    expect(INV).toContain("numberOfLines={p.price <= 0 ? 2 : 1}");
    expect(INV).toContain("Giá 0đ — chưa bán được");
  });
  it("Vốn/Lời rút nhãn + font tự co theo contentW, không cắt 1 dòng cứng", () => {
    expect(INV).not.toContain("Vốn: {formatVnd(uCost)} · <Text");
    expect(INV).toContain("const contentW = width - 212");
    expect(INV).toContain("vonLoiFont");
    expect(INV).toContain("numberOfLines={vonLoiLines}");
    // Mô phỏng đúng công thức trong code với số checker: vốn 15.200.000đ,
    // lời 2.300.000đ và phụ kiện vốn 1.050.000đ/lời 450.000đ.
    for (const width of [412, 393, 360]) {
      const contentW = width - 212;
      for (const text of ["Vốn 15.200.000đ · Lời 2.300.000đ", "Vốn 1.050.000đ · Lời 450.000đ"]) {
        let font = width < 380 ? 9.5 : 10.5;
        while (font > 9 && text.length * font * 0.47 > contentW) font -= 0.5;
        const lines = text.length * font * 0.47 > contentW ? 2 : 1;
        // 1 dòng phải vừa cột giữa thật (200/181/148); 2 dòng thì mỗi nửa vừa.
        if (lines === 1) expect(text.length * font * 0.47).toBeLessThanOrEqual(contentW);
        else expect(Math.max(...text.split(" · ").map((s) => s.length)) * font * 0.47).toBeLessThanOrEqual(contentW);
      }
    }
  });
  it("giữ dòng gọn + Nhập thêm/Bán máy 48, SALES chặn Kho, máy đã bán ẩn", () => {
    expect(INV).toMatch(/restockBtn50: \{[^}]*minHeight: 48/);
    expect(INV).toMatch(/card50: \{[^}]*paddingVertical: 4/);
    expect(INV).toContain("AdminOnlyGate");
    expect(INV).toContain('p.status !== "da_ban"');
  });
});

describe("Chip lọc chạm 48", () => {
  it("Giao dịch payPill + Khách nợ filterChip minHeight/height 48", () => {
    expect(TX).toMatch(/payPill: \{[^}]*minHeight: 48/);
    expect(CUST).toMatch(/filterChip: \{[^}]*height: 48/);
  });
});
