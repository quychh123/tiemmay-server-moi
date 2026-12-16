import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

// Tách khối xem trước sao lưu khỏi AdminOnlyGate (08/12, V-1 đợt
// preview-sales-0812): API đã mở previewBackup cho SALES nhưng màn
// backup.tsx bọc TOÀN BỘ trong <AdminOnlyGate> nên SALES không bấm xem
// trước được từ giao diện (kể cả gõ URL), và đường vào duy nhất nằm trong
// Dashboard cũng bị gate chặn.
// Test này đọc code thật (không render RN — repo chưa có harness render
// component) và assert cấu trúc gate:
//  - khối xem trước (chọn file + "Giải mã & Đối chiếu" + bảng đối chiếu)
//    nằm NGOÀI mọi gate ADMIN;
//  - khôi phục / xuất / snapshot nằm TRONG {isAdmin ? ...} (cùng mẫu
//    sales/orders/repairs), SALES không thấy nút Khôi phục;
//  - màn Bán hàng (tab SALES thấy được) có nút dẫn tới /backup.
// PHẢI FAIL trên code cũ (main 051baefb): backup.tsx còn <AdminOnlyGate>
// bọc toàn màn, sales.tsx không có router.push("/backup").

const backupSrc = readFileSync(new URL("../app/(tabs)/backup.tsx", import.meta.url), "utf8");
const salesSrc = readFileSync(new URL("../app/(tabs)/sales.tsx", import.meta.url), "utf8");

describe("BACKUP-GATE-SPLIT 08/12 — SALES xem trước được, khôi phục vẫn ADMIN-only", () => {
  it("UI-1: backup.tsx không còn bọc màn trong <AdminOnlyGate> (ghi chú trong code được nhắc tên, không tính)", () => {
    expect(backupSrc).not.toContain("<AdminOnlyGate");
    expect(backupSrc).not.toContain("</AdminOnlyGate>");
    expect(backupSrc).not.toContain('from "@/components/admin-only-gate"');
  });

  it("UI-2: màn dùng useIsAdmin (cùng mẫu sales/orders/repairs), listSnapshots chỉ gọi khi ADMIN", () => {
    expect(backupSrc).toContain('import { useIsAdmin } from "@/hooks/use-is-admin"');
    expect(backupSrc).toContain("const { isAdmin } = useIsAdmin();");
    expect(backupSrc).toContain("listSnapshots.useQuery(undefined, { enabled: isAdmin, staleTime:"); // đợt 2 cache, vẫn chỉ ADMIN
  });

  it("UI-3: nút 'Giải mã & Đối chiếu' nằm TRƯỚC mọi khối {isAdmin ? ( — SALES bấm được", () => {
    const previewBtn = backupSrc.indexOf("Giải mã & Đối chiếu");
    const firstGate = backupSrc.indexOf("{isAdmin ? (");
    expect(previewBtn).toBeGreaterThan(-1);
    expect(backupSrc).toContain("onPress={handlePreview}");
    expect(firstGate).toBeGreaterThan(-1);
    expect(previewBtn).toBeLessThan(firstGate);
    // Bảng đối chiếu + số tài chính cũng nằm trước gate khôi phục.
    expect(backupSrc.indexOf("Kiểm toán tài chính tệp sao lưu")).toBeLessThan(firstGate);
  });

  it("UI-4: nút Khôi phục + chọn chế độ nằm SAU gate isAdmin, SALES thấy ghi chú chỉ-xem-trước", () => {
    const firstGate = backupSrc.indexOf("{isAdmin ? (");
    expect(backupSrc.indexOf("Thực hiện Gộp an toàn")).toBeGreaterThan(firstGate);
    expect(backupSrc.indexOf("Thực hiện Thay toàn bộ dữ liệu")).toBeGreaterThan(firstGate);
    expect(backupSrc).toContain("chỉ xem trước được");
    expect(backupSrc).toContain("nút Khôi phục chỉ hiện với tài khoản ADMIN");
  });

  it("UI-5: xuất tệp (khối 2) + snapshot (khối 3) nằm trong gate isAdmin", () => {
    const gates = backupSrc.split("{isAdmin ? (").length - 1;
    expect(gates).toBeGreaterThanOrEqual(3);
    expect(backupSrc.indexOf("2. Xuất tệp sao lưu mới")).toBeGreaterThan(backupSrc.indexOf("{isAdmin ? ("));
    expect(backupSrc.indexOf("3. Bản chụp bảo vệ trước khôi phục")).toBeGreaterThan(backupSrc.indexOf("{isAdmin ? ("));
    expect(backupSrc.indexOf("Hoàn tác")).toBeGreaterThan(backupSrc.indexOf("{isAdmin ? ("));
  });

  it("UI-6: màn Bán hàng (SALES thấy được) có nút dẫn tới /backup", () => {
    expect(salesSrc).toContain("useRouter"); expect(salesSrc).toContain('from "expo-router"');
    expect(salesSrc).toContain('router.navigate("/(tabs)/backup")');
    expect(salesSrc).toContain("Sao lưu");
  });
});
