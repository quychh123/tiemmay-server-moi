/**
 * android-demo-1412.test.ts — hồi quy đợt áp nguyên demo Android tổng hợp
 * 14/12 (TongHopAppDemoChoAndroid-phieu-linh-kien-trong-ngo).
 * Bố cục khóa ở mức source (probe Chrome kiểm render/bấm thật 390/1440);
 * luật phiếu (giá tính LK ngoài < giá vốn bị chặn) khóa ở handler thật.
 * Đối chứng âm: chạy trên code cũ (main 63b1070f) các assert này FAIL.
 */
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

describe("khung Android demo 14/12", () => {
  it("header TM demo trắng: không chip Khách nợ, brand vào Hệ thống", () => {
    const shell = read("components/android-shell.tsx");
    expect(shell).toContain("android-header");
    expect(shell).not.toContain("android-chip-khach-no");
    expect(shell).toContain("Hệ thống");
    expect(shell).not.toContain('router.navigate("/(tabs)/customers")');
    expect(shell).toContain('router.navigate("/(tabs)/system")');
    expect(shell).toContain("if (!isPhone || !roleLoaded) return null;");
    expect(shell).toContain("android-chip-he-thong");
  });

  it("bottom nav 5 tab ADMIN thêm Kho hàng, SALES ẩn Kho + Tổng quan", () => {
    const layout = read("app/(tabs)/_layout.tsx");
    expect(layout).toContain('name="inventory"');
    expect(layout).toContain('title: "Kho hàng"');
    expect(layout).toContain("hideAdminTab");
    expect(layout).toContain('testID="glass-nav-lens"'); // lens morphing SwiftUI 15/12
    // Kho là tab thật, không còn route stack trùng.
    expect(existsSync(new URL("../app/(tabs)/inventory.tsx", import.meta.url))).toBe(true);
    expect(existsSync(new URL("../app/inventory.tsx", import.meta.url))).toBe(false);
    const root = read("app/_layout.tsx");
    // Dot 2b 16/12: He thong la panel (tabs), khong con stack screen.
    expect(layout).toContain('name="system"');
    expect(root).not.toContain('name="system"');
    expect(root).not.toContain('name="inventory"');
  });

  it("Tổng quan demo trắng: hero + đi nhanh 4, không món sắp hết", () => {
    const dash = read("components/dashboard-android.tsx");
    for (const label of ["Bán nhanh", "Tạo phiếu", "Khách nợ", "Đối soát toàn năm"]) {
      expect(dash).toContain(`label: "${label}"`);
    }
    expect(dash).toContain("Xin chào anh"); // demo trắng 16/12
    expect(dash).not.toContain("Món sắp hết hàng"); // anh chốt xóa 15/12
    expect(dash).toContain("Còn nợ");
    expect(dash).toContain("4 · Tồn kho sắp hết");
    const index = read("app/(tabs)/index.tsx");
    expect(index).toContain('Platform.OS === "web" && width >= 700');
  });

  it("lọc kỳ thẻ gọn Kỳ dữ liệu + badge, giữ Năm/Tháng/Tuần", () => {
    const bar = read("components/period-bar.tsx");
    expect(bar).toContain("Kỳ dữ liệu");
    expect(bar).toContain("periodBadge");
    expect(bar).toContain("WeekModeRow");
  });

  it("Giao dịch điện thoại demo trắng: segment gọn + lọc thu, Sổ quỹ ADMIN", () => {
    const tx = read("app/(tabs)/transactions.tsx");
    expect(tx).toContain("transactions-seg-cashbook");
    expect(tx).toContain(">Đơn hàng</Text>");
    expect(tx).toContain("label: \"Sổ quỹ\"");
    expect(tx).toContain("transactions-pay-");
    expect(tx).toContain("phone={!isWindows}");
  });

  it("Kho/Khách bố cục demo, không Ẩn Tồn 0, không −1/+1", () => {
    const inv = read("app/(tabs)/inventory.tsx");
    expect(inv).toContain("Bấm vào ô SKU tự điền mã theo danh mục");
    expect(inv).not.toContain("Ẩn Tồn 0");
    expect(inv).not.toContain("adjStock");
    const cust = read("app/(tabs)/customers.tsx");
    expect(cust).toContain("Ưu tiên khách đang nợ lên đầu");
    expect(cust).toContain(">+ Khách</Text>");
  });

  it("Hệ thống hub dẫn vào sao lưu/tài khoản/đối chiếu thật (dọn sót cũ: SALES vào phần phiên)", () => {
    const sys = read("app/(tabs)/system.tsx");
    expect(sys).toContain("visibleItems");
    expect(sys).toContain('route: "/(tabs)/backup"');
    expect(sys).toContain('route: "/(tabs)/accounts"');
    expect(sys).toContain('route: "/(tabs)/settings"');
    expect(sys).toContain("STK VietQR");
  });
});

describe("phiếu tiếp nhận demo Android 14/12", () => {
  it("danh sách thẻ đầu demo, lọc đủ 7 trạng thái thật", () => {
    const rep = read("app/(tabs)/repairs.tsx");
    expect(rep).toContain("Phiếu tiếp nhận · trạng thái máy khách"); // sub demo trắng
    expect(rep).toContain('accessibilityLabel="Tiếp nhận"');
    expect(rep).toContain("TICKET_STATUS_LIST.map");
  });

  it("form sheet mục 1/2, thẻ Máy #n, LK kho/ngoài, tổng dự kiến", () => {
    const form = read("components/repairs-form-native.tsx");
    expect(form).toContain("KHÁCH HÀNG"); // 21/12 demo Obsidian
    expect(form).not.toContain("1 khách · nhiều máy");
    expect(form).toContain("MÁY ${index + 1}");
    expect(form).toContain("+ Thêm máy khác");
    expect(form).not.toContain("Máy #");
    expect(form).toContain("+ Trong kho") // 23/12: 2 nut ngang duoi 1 nhan LINH KIEN;
    expect(form).not.toContain("Trừ tồn kho khi phiếu chuyển sang Đã trả máy; lúc tiếp nhận chưa trừ tồn."); // Obsidian 21/12: xoa chu phu giai thich
    expect(form).toContain("+ Thêm linh kiện trong kho");
    expect(form).toContain("+ Ngoài kho");
    expect(form).toContain("+ Thêm linh kiện ngoài kho");
    expect(form).toContain('label="Giá gốc"');
    expect(form).toContain('label="Giá khách"');
    expect(form).toContain('label="Tiền công"');
    expect(form).toContain("Tổng phiếu");
    expect(form).toContain("Lưu phiếu");
    // Không toggle thanh toán trong form.
    expect(form).not.toContain("Đã thanh toán");
    expect(form).not.toContain("Chưa thanh toán");
  });

  it("giá tính LK ngoài thấp hơn giá vốn bị chặn, lỗi hiện trong form", () => {
    const rep = read("app/(tabs)/repairs.tsx");
    expect(rep).toContain("toIntVnd(machine.extSale) < toIntVnd(machine.extCost)");
    expect(rep).toContain('setFormError("Giá tính không được thấp hơn giá vốn linh kiện ngoài kho.")');
  });

  it("điện thoại dùng form native, Windows rộng giữ form web", () => {
    const rep = read("app/(tabs)/repairs.tsx");
    expect(rep).toContain('const isWeb = Platform.OS === "web" && width >= 700;');
  });
});
