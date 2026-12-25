/**
 * don-sot-cu-android-1412.test.ts — hồi quy đợt dọn sót cũ Android 14/12
 * (anh phản ánh "sót cũ" sau khi áp demo): thanh tài khoản trên cùng,
 * nút Cập nhật/Nhân viên quầy rải từng màn, tiêu đề cũ, thẻ Kỳ dữ liệu
 * lặp, form phiếu trùng "Máy #1" + chữ giải thích cũ.
 * Khóa ở mức source; probe Chrome kiểm render/bấm thật 390 + 1440.
 * Đối chứng âm: trên main 9678e385 các assert này FAIL.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

describe("dọn sót cũ Android 14/12", () => {
  it("không thanh auth trên cùng; phiên qua context + avatar/Hệ thống (N5)", () => {
    const gate = read("components/internal-auth-gate.tsx");
    expect(gate).toContain("useAuthSession");
    expect(gate).toContain("AuthSessionContext.Provider");
    expect(gate).not.toContain("isWideWeb ? (");
    const system = read("app/(tabs)/system.tsx");
    expect(system).toContain('testID="system-switch-account"');
    expect(system).toContain('testID="system-logout"');
    expect(system).toContain("useAuthSession");
    // SALES vào được Hệ thống (không AdminOnlyGate bao cả màn).
    expect(system).not.toContain("<AdminOnlyGate>");
    expect(system).toContain('isAdmin || item.key === "saoluu"');
  });

  it("Cập nhật + Nhân viên quầy gom 1 chỗ trong Hệ thống kèm stamp", () => {
    const system = read("app/(tabs)/system.tsx");
    expect(system).toContain("Phiên bản ứng dụng");
    expect(system).toContain("APP_CODE_VERSION");
    expect(system).toContain("<RefreshLatestButton");
    expect(system).toContain("<CounterModeToggle />");
    // Điện thoại: các màn không còn nút rải (chỉ nhánh màn rộng giữ).
    const sales = read("app/(tabs)/sales.tsx");
    expect(sales).toContain("{isWide ? (");
    const repairs = read("app/(tabs)/repairs.tsx");
    expect(repairs).not.toContain("CounterModeToggle"); // Windows avatar menu + He thong
    const dash = read("components/dashboard-android.tsx");
    expect(dash).not.toContain("CounterModeToggle");
    expect(dash).toContain("<PeriodBar"); // nút kỳ mở PeriodBar trong Tổng quan
  });

  it("demo trắng: bỏ thanh kỳ toàn cục, kỳ trong Tổng quan", () => {
    const shell = read("components/android-shell.tsx");
    expect(shell).toContain("export function AndroidPeriodBar()");
    const layout = read("app/(tabs)/_layout.tsx");
    expect(layout).not.toContain("<AndroidPeriodBar />");
    for (const f of ["app/(tabs)/repairs.tsx", "app/(tabs)/orders.tsx", "app/(tabs)/cashbook.tsx"]) {
      expect(read(f)).toContain("!isPhone");
    }
    expect(read("app/(tabs)/transactions.tsx")).toContain("{isWindows ? (");
    // SALES có header + chip Hệ thống, chip Khách nợ chỉ ADMIN.
    expect(shell).toContain("if (!isPhone || !roleLoaded) return null;");
    expect(shell).toContain("android-chip-he-thong");
  });

  it("tiêu đề cũ bỏ khỏi điện thoại: Bán hàng nhanh/Giao dịch/Đơn hàng/Sổ quỹ", () => {
    const tx = read("app/(tabs)/transactions.tsx");
    expect(tx).toContain("{isWindows ? (");
    const orders = read("app/(tabs)/orders.tsx");
    expect(orders).toContain("{!isPhone ? (");
    const cash = read("app/(tabs)/cashbook.tsx");
    expect(cash).toContain("Sổ quỹ thu / chi");
  });

  it("form phiếu gọn đúng demo: không trùng Máy #1, không chữ giải thích cũ", () => {
    const form = read("components/repairs-form-native.tsx");
    expect(form).not.toContain("Mã phiếu tự sinh khi lưu");
    expect(form).not.toContain("Thanh chuyển nhanh máy");
    expect(form).not.toContain("Chọn được ngày đi qua");
    expect(form).not.toContain("Dòng máy (Máy #");
    expect(form).not.toContain("Linh kiện trong kho (Máy #");
    expect(form).toContain("KHÁCH HÀNG");
    expect(form).toContain("MÁY ${index + 1}");
    expect(form).toContain("Tổng phiếu");
    // Chỉ còn 1 nút + Thêm máy khác (ở đầu mục 2).
    expect(form.split("+ Thêm máy khác").length - 1).toBe(1);
  });

  it("không khoảng trống safe-area đôi ở màn tab", () => {
    for (const f of [
      "app/(tabs)/sales.tsx",
      "app/(tabs)/repairs.tsx",
      "app/(tabs)/transactions.tsx",
      "app/(tabs)/orders.tsx",
      "app/(tabs)/cashbook.tsx",
      "app/(tabs)/inventory.tsx",
    ]) {
      expect(read(f)).toContain('<ScreenContainer edges={["left", "right"]}>');
    }
    // Dashboard Liquid Glass: root View nền tối, header khung đã ăn
    // safe-area top nên không bọc ScreenContainer nữa (tránh đôi khoảng).
    expect(read("components/dashboard-android.tsx")).toContain("styles.root");
  });
});
