import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildOrderDisplayPaymentStates,
  computeDebtSummary,
  groupCustomers,
  orderDisplayStatus,
  summarizeTransactionsHub,
  type CashEntry,
  type Order,
} from "../shared/money-engine";

const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");

// Builder vong 4 (25/12): 4 muc chan checker vong 3 (Converge 33/37):
// A6 stagger Windows, F2 DH0102, B4 nut modal magenta, D4 update-banner.
describe("Sot cu vong 4 — A6 stagger Windows web >=700", () => {
  it("khong con early-return tat stagger tren web rong; focus bat, blur tat de replay", () => {
    for (const f of [
      "app/(tabs)/inventory.tsx",
      "app/(tabs)/repairs.tsx",
      "app/(tabs)/sales.tsx",
      "app/(tabs)/transactions.tsx",
    ]) {
      const src = read(f);
      expect(src, f).not.toContain(
        'if (Platform.OS === "web" && Dimensions.get("window").width >= 700) return;',
      );
      expect(src, f).toContain("setStaggerActive(true)");
      expect(src, f).toContain("setStaggerActive(false)");
    }
  });

  it("StaggerRise: reduced-motion/enabled=false ve thang dich, khong lech co dinh", () => {
    const src = read("components/liquid-glass.tsx");
    expect(src).toContain("if (reduced || !enabled)");
    expect(src).toContain("v.setValue(1)");
  });
});

function mkOrder(kind: string): Order {
  return {
    id: "o_dh0102",
    ref: "DH0102",
    customerName: "Trần Thị Lan",
    customerPhone: "0912345678",
    items: [
      {
        productId: "p_sac20w",
        sku: "PK-SAC20W",
        name: "Củ sạc nhanh Apple 20W PD",
        kind,
        price: 350_000,
        cost: 180_000,
        qty: 1,
        imei: "",
        color: "",
      },
    ],
    total: 350_000,
    method: "tien_mat",
    status: "partial",
    dueDate: "2026-12-30",
    date: "2026-12-24",
    createdAt: 1_767_000_000_000,
    rev: 1,
  } as unknown as Order;
}

const cash200: CashEntry[] = [
  {
    id: "c_demo_2",
    kind: "thu",
    amount: 200_000,
    method: "tien_mat",
    note: "Thu 1 phần · DH0102 · Trần Thị Lan",
    date: "2026-12-24",
    orderId: "o_dh0102",
    createdAt: 1_767_000_000_000,
  } as unknown as CashEntry,
];

describe("Sot cu vong 4 — F2 DH0102 legacy partial khong PaymentEvent", () => {
  it("phu kien (Nhom 1): khong badge no, cot no 0, Khach/Dashboard/So quy/Giao dich cung 0", () => {
    const order = mkOrder("phu_kien");
    const d = buildOrderDisplayPaymentStates([order], [], cash200).get(order.id)!;
    // Badge + nut Thu them + chip doc status/balanceDue tu day.
    expect(d.status).toBe("paid");
    expect(d.balanceDue).toBe(0);
    expect(d.paymentStatus).toBe("paid");
    expect(d.debtPercent).toBe(0);
    expect(d.paidTotal).toBe(200_000);
    expect(orderDisplayStatus(order, cash200)).toBe("paid");
    // Cong no lien man: Dashboard/So quy (computeDebtSummary), Khach, hub Giao dich.
    expect(computeDebtSummary([order], [], cash200).totalDebt).toBe(0);
    expect(groupCustomers([order], [], cash200)[0].debt).toBe(0);
    const hub = summarizeTransactionsHub([order], [], cash200, {
      year: 2026,
      month: 12,
    } as never);
    expect(hub.debt).toBe(0);
    expect(hub.rows[0].status).toBe("paid");
    expect(hub.rows[0].debt).toBe(0);
  });

  it("doi chung duong: dien thoai (Nhom 2) cung so legacy partial -> no 150.000 moi man", () => {
    const order = mkOrder("may_iphone");
    const d = buildOrderDisplayPaymentStates([order], [], cash200).get(order.id)!;
    expect(d.status).toBe("partial");
    expect(d.balanceDue).toBe(150_000);
    expect(orderDisplayStatus(order, cash200)).toBe("partial");
    expect(computeDebtSummary([order], [], cash200).totalDebt).toBe(150_000);
    expect(groupCustomers([order], [], cash200)[0].debt).toBe(150_000);
    const hub = summarizeTransactionsHub([order], [], cash200, {
      year: 2026,
      month: 12,
    } as never);
    expect(hub.debt).toBe(150_000);
    expect(hub.rows[0].status).toBe("partial");
  });

  it("seed clone DH0102 khong con phu kien partial trai luat thu du", () => {
    const seed = read("server/tiemmay-store.ts");
    const block = seed.slice(seed.indexOf('ref: "DH0102"'), seed.indexOf('ref: "DH0103"'));
    expect(block).not.toContain('status: "partial"');
    expect(block).toContain('status: "paid"');
    expect(seed).not.toContain("Trả trước 200k, còn nợ 150k");
  });
});

describe("Sot cu vong 4 — B4 nut chinh modal gradient tim demo", () => {
  it("gradient dung chieu demo 90deg purple2->violet, het gradient nguoc magenta", () => {
    const ui = read("components/v45-ui.tsx");
    expect(ui).toContain(
      'export const V45_PRIMARY_GRADIENT = "linear-gradient(90deg,#A31D7E,#7C3AED)"',
    );
    for (const f of [
      "components/v45-ui.tsx",
      "app/(tabs)/inventory.tsx",
      "app/(tabs)/sales.tsx",
      "app/(tabs)/accounts.tsx",
      "components/internal-auth-gate.tsx",
    ]) {
      expect(read(f), f).not.toContain("linear-gradient(135deg,#7C3AED,#A31D7E)");
    }
  });

  it("toan ho modal Windows dung gradient (khong phang magenta colors.primary)", () => {
    for (const f of [
      "app/(tabs)/orders.tsx",
      "app/(tabs)/cashbook.tsx",
      "app/(tabs)/customers.tsx",
      "app/(tabs)/sales.tsx",
      "app/(tabs)/inventory.tsx",
      "components/confirm-modal.tsx",
      "components/repairs-form-web.tsx",
    ]) {
      expect(read(f), f).toContain("V45_PRIMARY_GRADIENT");
    }
  });
});

describe("Sot cu vong 4 — D4 update-banner Windows", () => {
  it("banner Windows co ban moi: De sau / Khoi dong lai, noi duong OTA that", () => {
    const banner = read("components/auto-update-banner.tsx");
    expect(banner).toContain('testID="windows-update-banner"');
    expect(banner).toContain('testID="windows-update-later"');
    expect(banner).toContain('testID="windows-update-restart"');
    expect(banner).toContain("Khởi động lại để cập nhật");
    expect(banner).toContain("checkWindowsUpdateAvailable");
    expect(banner).toContain("performAutomaticUpdate");
    expect(banner).toContain("applyWebOtaUpdate");
    // Nhanh Windows rieng (Android giu guard web nhu cu).
    expect(banner).toContain("isWindowsWeb");
  });

  it("lib: checkWindowsUpdateAvailable so jsVersion manifest voi stamp dang chay", () => {
    const lib = read("lib/app-updates.ts");
    expect(lib).toContain("export async function checkWindowsUpdateAvailable");
    expect(lib).toContain("isNewerJsVersion(server.jsVersion, APP_CODE_VERSION)");
  });
});
