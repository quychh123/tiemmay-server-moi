import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");

describe("Sot cu Windows V45 25/12", () => {
  it("he V45 thay han Lumelle, head khong lap tieu de", () => {
    expect(existsSync(join(root, "components/lumelle-ui.tsx"))).toBe(false);
    expect(existsSync(join(root, "components/v45-ui.tsx"))).toBe(true);
    const ui = read("components/v45-ui.tsx");
    for (const x of ["V45Icon", "V45ProductTile", "V45Toggle", "v45ModalCard", "V45_MODAL_OVERLAY"])
      expect(ui).toContain(x);
    expect(ui).not.toContain("eyebrow.toUpperCase()");
    for (const f of ["app/(tabs)/sales.tsx", "app/(tabs)/orders.tsx", "app/(tabs)/cashbook.tsx", "app/(tabs)/repairs.tsx", "app/(tabs)/inventory.tsx", "app/(tabs)/customers.tsx", "app/(tabs)/backup.tsx", "app/(tabs)/accounts.tsx", "app/(tabs)/system.tsx", "app/(tabs)/settings.tsx"]) {
      expect(read(f), f).not.toContain("lumelle-ui");
      expect(read(f), f).not.toContain("Lumelle");
    }
  });

  it("shell rail/dock/topbar/avatar theo demo, khong Squircle/Tao moi", () => {
    const shell = read("components/windows-main-tabs.tsx");
    for (const x of ["windows-dock-tasks", "Việc cần làm ·", "windows-dock-lock", "Tài khoản & phân quyền", "Khóa app (về PIN)", "counter-mode-toggle", "linear-gradient(135deg,#A31D7E,#F2760A)", "title: item.label"])
      expect(shell).toContain(x);
    for (const x of ["SquircleIcon", "windows-create-order", "Windows · kiểu V45", "Server: tiemmay-api-2", "+ Tạo mới"])
      expect(shell).not.toContain(x);
  });

  it("modal/toast/CtrlK/auth dung khung V45", () => {
    for (const f of ["app/(tabs)/sales.tsx", "app/(tabs)/cashbook.tsx", "app/(tabs)/inventory.tsx", "app/(tabs)/orders.tsx", "app/(tabs)/repairs.tsx"]) {
      const s = read(f);
      expect(s, f).toContain("modalBackdropWide");
      expect(s, f).toContain("rgba(5,6,9,0.66)");
      expect(s, f).toContain("mBtnWide");
    }
    expect(read("components/confirm-modal.tsx")).toContain("v45ModalCard(520)");
    expect(read("components/vietqr-modal.tsx")).toContain("v45ModalCard(460)");
    const toast = read("components/period-bar.tsx");
    expect(toast).toContain('backgroundColor: "#262733"');
    expect(toast).toContain("borderLeftWidth: 4");
    const search = read("components/global-search-tasks.tsx");
    expect(search).toContain("Tìm qua mọi kỳ · ↑↓ chọn · Enter mở · Esc đóng");
    expect(search).toContain("ArrowDown");
    const auth = read("components/internal-auth-gate.tsx");
    expect(auth).toContain("v45Input(focused)");
    expect(auth).toContain('linear-gradient(135deg,#A31D7E,#F2760A)');
    expect(auth).not.toContain("Sáng Coban");
  });

  it("man con sot cu da doi: giao dich/he thong/cai dat/dashboard/phieu", () => {
    const tx = read("app/(tabs)/transactions.tsx");
    expect(tx).not.toContain("Đơn hàng và dòng tiền trong cùng một khu vực");
    expect(read("app/(tabs)/system.tsx")).toContain("system-motion-toggle");
    expect(read("app/(tabs)/system.tsx")).not.toContain("Giao diện V45");
    expect(read("app/(tabs)/settings.tsx")).toContain("V45Toggle");
    expect(read("components/dashboard-web.tsx")).toContain("smoothPath");
    expect(read("app/(tabs)/repairs.tsx")).toContain('<V45Icon name="plus" size={16} color="#FFFFFF" />');
    expect(read("components/product-iso-icon.tsx")).toContain("V45ProductTile");
    expect(read("components/money-input.tsx")).toContain("V45.inputBg");
    expect(read("components/screen-container.tsx")).toContain('isWindows ? "transparent"');
  });
});
