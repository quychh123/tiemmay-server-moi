/**
 * giao-dich-trang-1212.test.ts — Màn "Giao dịch" trắng hoàn toàn trên
 * Android thật sau OTA VC40 (ảnh anh gửi 12:31 12/12: tab Giao dịch đã
 * lên nhưng vùng nội dung trắng, chỉ còn thanh tab; trên web probe màn
 * này render đủ nội dung).
 *
 * Nguyên nhân chưa chứng minh được từ đây (bundle Android OTA chứa đủ
 * code màn — stamp 1210 + chuỗi tiếng Việt đều có trong .hbc; import
 * graph của màn toàn component đã có dùng ở màn khác; app không có
 * error boundary nào nên lỗi render ở phần con cũng unmount cả màn).
 * Fix phòng thủ: màn LUÔN render được tiêu đề + nút điều hướng kể cả
 * khi phần phụ thuộc store lỗi — tách useStore ra khỏi thân màn, bọc
 * 4 phần phụ thuộc store (ToastBanner, PeriodBar, nút Cập nhật, nút Thu/Chi sổ quỹ đợt 3 tab 14/12) trong
 * ErrorBoundary fallback null.
 *
 * Phạm vi test: mức source (repo không có @testing-library/react-native;
 * render RN trong vitest node không khả thi — theo đúng convention của
 * gop-giao-dich-1212.test.ts). Hành vi bấm thật kiểm bằng probe Chrome
 * trên dist mới (xem BAO-CAO-BUILDER-04.md).
 *
 * Đối chứng âm: các assert về ErrorBoundary FAIL trên transactions.tsx
 * bản VC40 (không có boundary nào) — đã kiểm bằng cách chạy test trên
 * bản cũ trước khi sửa (xem báo cáo §2).
 */
import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

const APP_DIR = path.resolve(__dirname, "..");
const TRANSACTIONS_SRC = fs.readFileSync(
  path.join(APP_DIR, "app/(tabs)/transactions.tsx"),
  "utf8",
);
const BOUNDARY_SRC = fs.readFileSync(
  path.join(APP_DIR, "components/error-boundary.tsx"),
  "utf8",
);

function transactionsScreenBody(): string {
  const start = TRANSACTIONS_SRC.indexOf("export default function TransactionsScreen");
  const ret = TRANSACTIONS_SRC.indexOf("return (", start);
  return TRANSACTIONS_SRC.slice(start, ret);
}

describe("ErrorBoundary — hợp đồng error boundary của React", () => {
  it("là class component với getDerivedStateFromError + componentDidCatch", () => {
    expect(BOUNDARY_SRC).toContain("class ErrorBoundary extends React.Component");
    expect(BOUNDARY_SRC).toContain("static getDerivedStateFromError");
    expect(BOUNDARY_SRC).toContain("componentDidCatch");
  });

  it("có fallback mặc định hiện khung lỗi + nút Thử lại (reset được)", () => {
    expect(BOUNDARY_SRC).toContain("Thử lại");
    expect(BOUNDARY_SRC).toContain("setState({ hasError: false })");
  });

  it("fallback={null} được tôn trọng (ẩn lặng phần lỗi)", () => {
    expect(BOUNDARY_SRC).toContain("if (this.props.fallback !== undefined) return this.props.fallback");
  });
});

describe("Màn Giao dịch — thân màn không phụ thuộc store", () => {
  it("TransactionsScreen không gọi useStore()", () => {
    // Trước đây useStore() nằm ngay thân màn: lỗi ở phần con phụ thuộc
    // store cũng unmount cả màn (app chưa có error boundary nào).
    expect(transactionsScreenBody()).not.toContain("useStore");
  });

  it("useStore chỉ còn trong TransactionsRefreshButton (nút Cập nhật)", () => {
    const start = TRANSACTIONS_SRC.indexOf("function TransactionsRefreshButton");
    expect(start).toBeGreaterThan(-1);
    const end = TRANSACTIONS_SRC.indexOf("export default function TransactionsScreen", start);
    expect(TRANSACTIONS_SRC.slice(start, end)).toContain("useStore()");
  });

  it("5 phần phụ thuộc store đều bọc trong ErrorBoundary fallback null", () => {
    const wrapped = TRANSACTIONS_SRC.match(/<ErrorBoundary fallback=\{null\}>/g) ?? [];
    expect(wrapped.length).toBe(5);
    expect(TRANSACTIONS_SRC).toMatch(/<ErrorBoundary fallback=\{null\}>\s*<ToastBanner \/>/);
    expect(TRANSACTIONS_SRC).toMatch(/<ErrorBoundary fallback=\{null\}>\s*<TransactionsRefreshButton \/>/);
    expect(TRANSACTIONS_SRC).toMatch(/<ErrorBoundary fallback=\{null\}>\s*<PeriodBar \/>/);
    expect(TRANSACTIONS_SRC).toMatch(/<ErrorBoundary fallback=\{null\}>\s*<TransactionsHubSummary/);
  });

  it("tiêu đề + nút điều hướng nằm ngoài boundary, không phụ thuộc store", () => {
    // Tiêu đề + pill Đơn hàng/Sổ quỹ + thẻ Mở Đơn hàng/Mở Sổ quỹ phải
    // render kể cả khi PeriodBar/ToastBanner/nút Cập nhật lỗi.
    expect(TRANSACTIONS_SRC).toContain('>Giao dịch</Text>');
    expect(TRANSACTIONS_SRC).toContain('router.navigate("/(tabs)/orders")');
    expect(TRANSACTIONS_SRC).toContain('router.navigate("/(tabs)/cashbook")');
    expect(TRANSACTIONS_SRC).toContain("Mở Đơn hàng");
    expect(TRANSACTIONS_SRC).toContain("Mở Sổ quỹ");
    // Pill Sổ quỹ vẫn giữ luật quyền cũ (chỉ hiện khi roleLoaded && isAdmin).
    expect(TRANSACTIONS_SRC).toContain("roleLoaded && isAdmin");
  });

  it("số hub từ lõi chung, không đổi quyền/route", () => {
    expect(TRANSACTIONS_SRC).toContain("summarizeTransactionsHub");
    // Không dùng AdminOnlyGate trong màn này (chỉ nhắc trong comment rằng
    // cashbook.tsx vẫn tự chặn SALES) — quyền màn này vẫn qua useIsAdmin.
    expect(TRANSACTIONS_SRC).not.toContain("<AdminOnlyGate");
    expect(TRANSACTIONS_SRC).not.toMatch(/import[^;]*AdminOnlyGate/);
    // Không tự đọc lại Auth — quyền vẫn qua useIsAdmin (1 luật = 1 implementation).
    // (Chỉ nhắc tên trong comment là được; cấm gọi hàm.)
    expect(TRANSACTIONS_SRC).not.toContain("getLocalUserInfo()");
    expect(TRANSACTIONS_SRC).not.toMatch(/import[^;]*_core\/auth/);
  });
});
