/**
 * gop-giao-dich-1212.test.ts — Màn "Giao dịch" gộp Đơn hàng + Sổ quỹ ở giao
 * diện (12/12, PROMPT gộp an toàn ~/workspace/user/files/
 * PROMPT-MUSE-AI-GOP-GIAO-DICH-AN-TOAN.md).
 *
 * Phạm vi test: cấu trúc điều hướng + luật an toàn của PROMPT, ở mức source
 * (repo không có @testing-library/react-native; render RN trong vitest
 * node không khả thi). Hành vi bấm thật được kiểm bằng probe Chrome trên
 * dist mới (xem BAO-CAO-BUILDER.md).
 *
 * Đối chứng âm: các assert này FAIL trên reference zip (xem báo cáo §2):
 * _layout reference ẩn Sửa chữa với SALES, hiện Tổng quan cho SALES, bỏ
 * lazy:false, thêm display:none trên web; orders/cashbook reference là
 * bản cũ (mất AdminOnlyGate, mất nhóm 2, mất VietQR). Test này khóa đúng
 * baseline VC39 + phần đổi tối thiểu.
 */
import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

const TABS_DIR = path.resolve(__dirname, "../app/(tabs)");
const LAYOUT_SRC = fs.readFileSync(path.join(TABS_DIR, "_layout.tsx"), "utf8");
const TRANSACTIONS_SRC = fs.readFileSync(path.join(TABS_DIR, "transactions.tsx"), "utf8");

describe("tab Giao dịch (điều hướng)", () => {
  it("có tab Giao dịch sau Sửa chữa", () => {
    expect(LAYOUT_SRC).toContain('name="transactions"');
    expect(LAYOUT_SRC).toContain('title: "Giao dịch"');
    expect(LAYOUT_SRC.indexOf('name="transactions"')).toBeGreaterThan(
      LAYOUT_SRC.indexOf('name="repairs"'),
    );
    expect(LAYOUT_SRC.indexOf('name="transactions"')).toBeLessThan(
      LAYOUT_SRC.indexOf('name="orders"'),
    );
  });

  it("orders + cashbook ẩn khỏi tab bar nhưng route vẫn còn", () => {
    // An bang tabBarButton () => null (KHONG dung href:null — probe 12/12:
    // href:null danh dau route hidden, router.push toi tab an bi bat ve "/"
    // tren web). Route van khai bao day du de rollback + deep link.
    const ordersBlock = LAYOUT_SRC.slice(
      LAYOUT_SRC.indexOf('name="orders"'),
      LAYOUT_SRC.indexOf('name="cashbook"'),
    );
    expect(ordersBlock).toContain("tabBarButton: () => null");
    // Khong con option href (chu "href" trong comment giai thich khong tinh).
    expect(ordersBlock).not.toMatch(/^\s*href:/m);
    // Slot flex:1 cua tab an phai xep (12/12: tabBarButton null chi go
    // nut, wrapper van chiem 2/6 chieu rong -> 4 tab chi chiem 2/3, nhan
    // bi cat o 390px). tabBarItemStyle display:none xep wrapper do.
    expect(ordersBlock).toContain('tabBarItemStyle: { display: "none" }');
    const cashbookBlock = LAYOUT_SRC.slice(LAYOUT_SRC.indexOf('name="cashbook"'));
    expect(cashbookBlock).toContain("tabBarButton: () => null");
    expect(cashbookBlock).not.toMatch(/^\s*href:/m);
    expect(cashbookBlock).toContain('tabBarItemStyle: { display: "none" }');
    expect(LAYOUT_SRC).toContain('name="orders"');
    expect(LAYOUT_SRC).toContain('name="cashbook"');
    expect(LAYOUT_SRC).not.toMatch(/^\s*href: null/m);
  });

  it("giữ nguyên luật tab baseline VC39", () => {
    // Nạp sẵn tab (chống lóe trắng lần bấm đầu, VC10.1).
    expect(LAYOUT_SRC).toContain("lazy: false");
    // Sửa chữa hiện với cả SALES (luật 08/12): không có href trên repairs.
    const repairsBlock = LAYOUT_SRC.slice(
      LAYOUT_SRC.indexOf('name="repairs"'),
      LAYOUT_SRC.indexOf('name="transactions"'),
    );
    expect(repairsBlock).not.toContain("href");
    // Tổng quan vẫn chỉ ADMIN (ẩn với SALES khi đã đọc xong role).
    expect(LAYOUT_SRC).toContain("href: hideAdminTab ? null : undefined");
    expect(LAYOUT_SRC).toContain("useIsAdmin");
    // Tab bar vẫn hiện trên web ở mọi màn TRỪ Dashboard (Finance 5.0,
    // 12/12: Dashboard web đã có sidebar riêng nên ẩn tab dưới ở màn index
    // để khỏi trùng điều hướng; các màn khác trên web vẫn dùng tab bar).
    // display:none CHỈ được ở đúng 3 chỗ: tabBarItemStyle của 2 tab ẩn
    // (orders + cashbook, xẹp slot trống, probe 12/12: 23/23 PASS — 2 lần
    // `display: "none"`) và tabBarStyle của màn index (web thêm
    // display:none vào style chung — 1 lần `display: "none"` nữa).
    // (SỬA 12/12, fix-tabbar-trang-1212: màn index trước đây đặt
    // `tabBarStyle: { display: ... }` RIÊNG — React Navigation gộp
    // options bằng Object.assign nông nên nó THAY HẲN style navigator,
    // mất backgroundColor, tab bar trắng trên Android thật sau 1937.
    // Nay màn index spread tabBarStyle dùng chung + display:none trên
    // web; chỗ index PHẢI gắn với Platform.OS === "web".)
    const indexBlock = LAYOUT_SRC.slice(LAYOUT_SRC.indexOf('name="index"'), LAYOUT_SRC.indexOf('name="sales"'));
    expect(indexBlock).toContain("...tabBarStyle");
    expect(indexBlock).toContain('display: "none"');
    expect(indexBlock).toContain('Platform.OS === "web"');
    expect(indexBlock).not.toContain("tabBarStyle: { display:");
    expect(LAYOUT_SRC.match(/display:\s*"none"/g)?.length ?? 0).toBe(3);
  });
});

describe("màn transactions (luật an toàn PROMPT)", () => {
  it("chỉ điều hướng về route cũ, không nhúng lại orders/cashbook", () => {
    // Duong dan giong code san co (repairs.tsx) + reference.
    expect(TRANSACTIONS_SRC).toContain('router.push("/(tabs)/orders")');
    expect(TRANSACTIONS_SRC).toContain('router.push("/(tabs)/cashbook")');
    expect(TRANSACTIONS_SRC).not.toContain("from \"@/app/(tabs)/orders\"");
    expect(TRANSACTIONS_SRC).not.toContain("from \"@/app/(tabs)/cashbook\"");
    expect(TRANSACTIONS_SRC).not.toContain("OrdersScreen");
    expect(TRANSACTIONS_SRC).not.toContain("CashbookScreen");
  });

  it("dùng lại đúng component sẵn có, không công thức tiền", () => {
    expect(TRANSACTIONS_SRC).toContain("PeriodBar");
    expect(TRANSACTIONS_SRC).toContain("ToastBanner");
    expect(TRANSACTIONS_SRC).toContain("RefreshLatestButton");
    expect(TRANSACTIONS_SRC).toContain("ScreenContainer");
    expect(TRANSACTIONS_SRC).toContain("onNativeRefresh={refreshState}");
    // Không import gì từ money-engine: không sao chép công thức tiền.
    expect(TRANSACTIONS_SRC).not.toContain("money-engine");
    expect(TRANSACTIONS_SRC).not.toContain("computeCashbookSummary");
    expect(TRANSACTIONS_SRC).not.toContain("summarizeOrderPayment");
    expect(TRANSACTIONS_SRC).not.toContain("formatVnd");
  });

  it("KHÔNG làm 4 số tổng + panel gộp của mockup", () => {
    expect(TRANSACTIONS_SRC).not.toContain("Tổng giá trị đơn");
    expect(TRANSACTIONS_SRC).not.toContain("Đã thu thực tế");
    expect(TRANSACTIONS_SRC).not.toContain("Còn phải thu");
    expect(TRANSACTIONS_SRC).not.toContain("Số dư sổ quỹ");
    expect(TRANSACTIONS_SRC).not.toContain("Đơn hàng gần đây");
    expect(TRANSACTIONS_SRC).not.toContain("Sổ quỹ gần đây");
  });

  it("quyền qua useIsAdmin, Sổ quỹ chỉ hiện khi roleLoaded && isAdmin", () => {
    expect(TRANSACTIONS_SRC).toContain("useIsAdmin");
    // 1 luật = 1 implementation (08/12): không tự đọc lại Auth (chỉ nhắc
    // tên trong comment giải thích). Bắt cả import lẫn lời gọi thật.
    expect(TRANSACTIONS_SRC).not.toContain("getLocalUserInfo(");
    expect(TRANSACTIONS_SRC).not.toContain("lib/_core/auth");
    expect(TRANSACTIONS_SRC).toContain("roleLoaded && isAdmin");
    // Cổng chặn SALES gõ thẳng route nằm trong cashbook.tsx
    // (AdminOnlyGate), không phải ở màn vào chung này.
  });

  it("có chú thích nghiệp vụ vẫn tách biệt", () => {
    expect(TRANSACTIONS_SRC).toContain("Dữ liệu vẫn dùng chung một lõi");
    expect(TRANSACTIONS_SRC).toContain("chỉ được gộp ở giao diện");
  });
});
