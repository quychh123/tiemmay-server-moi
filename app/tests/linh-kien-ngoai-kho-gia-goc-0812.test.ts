import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  createRepairTicket,
  deleteRepairTicket,
  updateRepairTicket,
} from "../server/tiemmay-store";

// Việc 4 (08/12): linh kiện ngoài kho KHÔNG bắt giá vốn (mặc định 0),
// giá khách (giá thay) vẫn bắt buộc — giữ luật cũ "Thiếu giá khách".
// Server mới vốn đã nhận cost 0 (Math.max(0, toIntVnd(p.cost))); phần
// cần làm: nhãn form nói rõ không bắt buộc + chặn sale 0/thiếu ở client
// (handleAddExternalPart) + server (chỉ part ngoài kho MỚI thêm).
// Probe FAIL trên code cũ (không có nhãn rõ + server nhận sale 0),
// PASS trên code mới. Chạy với DATABASE_URL trỏ DB test local.

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const repairsSrc = readFileSync(join(root, "app/(tabs)/repairs.tsx"), "utf8");
const nativeFormSrc = readFileSync(join(root, "components/repairs-form-native.tsx"), "utf8");
const webFormSrc = readFileSync(join(root, "components/repairs-form-web.tsx"), "utf8");
const storeSrc = readFileSync(join(root, "server/tiemmay-store.ts"), "utf8");

describe("V4 khoa tinh: nhan form + chan sale", () => {
  it("V4-0: nhan gia goc ngoai kho noi ro khong bat buoc", () => {
    // CẬP NHẬT 13/12 (ap-mau2-phieu-android-1312): nhãn này đã chuyển từ
    // repairs.tsx sang component form (native mới + web 1028) khi tách
    // form ra khỏi repairs.tsx — ý nghĩa test không đổi: nhãn phải có
    // mặt trong giao diện form, ở cả 2 nền tảng.
    expect(nativeFormSrc).toContain('label="Giá gốc"'); // 21/12 demo
    expect(nativeFormSrc).toContain('label="Giá khách"');
    expect(nativeFormSrc).not.toContain("Để trống = 0đ"); // 21/12 xoa chu phu, luat gia giu o validation
    expect(webFormSrc).toContain("Giá gốc (nhập ngoài, không bắt buộc)");
    expect(webFormSrc).not.toContain("Để trống = 0đ"); // V45 xoa chu phu, nhan da noi khong bat buoc
  });

  it("V4-1: handleAddExternalPart chan khi thieu gia thay (sale 0)", () => {
    expect(repairsSrc).toMatch(/handleAddExternalPart[\s\S]{0,600}Vui lòng nhập giá thay/);
  });

  it("V4-2: server co chot sale cho part ngoai kho moi", () => {
    expect(storeSrc).toMatch(/Thiếu giá thay|Thiếu giá khách/);
  });
});

describe("V4 hanh vi: cost 0 duoc, sale 0 bi chan", () => {
  it("V4-3: tao phieu part ngoai kho cost 0 + sale 100.000d -> duoc, loi 100.000d", async () => {
    const t = await createRepairTicket({
      model: "TEST-V4-C0", customerName: "TEST V4",
      parts: [{ name: "TEST-V4-MAN", cost: 0, sale: 100_000, productId: null, src: "ngoai" }],
    });
    try {
      expect(t.ticket.parts[0].cost).toBe(0);
      expect(t.ticket.parts[0].sale).toBe(100_000);
      expect(t.ticket.price).toBe(100_000);
      expect(t.ticket.costTotal).toBe(0);
    } finally {
      await deleteRepairTicket({ ticketId: t.ticket.id });
    }
  });

  it("V4-4: tao phieu part ngoai kho bo trong cost (undefined) + sale > 0 -> duoc, cost luu 0", async () => {
    const t = await createRepairTicket({
      model: "TEST-V4-CX", customerName: "TEST V4",
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      parts: [{ name: "TEST-V4-IC", sale: 250_000, productId: null, src: "ngoai" } as any],
    });
    try {
      expect(t.ticket.parts[0].cost).toBe(0);
      expect(t.ticket.parts[0].sale).toBe(250_000);
    } finally {
      await deleteRepairTicket({ ticketId: t.ticket.id });
    }
  });

  it("V4-5: tao phieu part ngoai kho sale 0 / thieu sale -> bi chan (duong loi)", async () => {
    await expect(
      createRepairTicket({
        model: "TEST-V4-S0", customerName: "TEST V4",
        parts: [{ name: "TEST-V4-MAN", cost: 0, sale: 0, productId: null, src: "ngoai" }],
      }),
    ).rejects.toThrow(/giá thay|giá khách/i);
    await expect(
      createRepairTicket({
        model: "TEST-V4-SX", customerName: "TEST V4",
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        parts: [{ name: "TEST-V4-MAN", cost: 0, productId: null, src: "ngoai" } as any],
      }),
    ).rejects.toThrow(/giá thay|giá khách/i);
  });

  it("V4-6: sua phieu them part ngoai kho cost 0 -> duoc; them part sale 0 -> bi chan", async () => {
    const t = await createRepairTicket({
      model: "TEST-V4-U", customerName: "TEST V4",
      parts: [{ name: "TEST-V4-CU", cost: 50_000, sale: 200_000, productId: null, src: "ngoai" }],
    });
    try {
      const oldPart = t.ticket.parts[0];
      const ok = await updateRepairTicket({
        ticketId: t.ticket.id,
        parts: [
          { id: oldPart.id, name: oldPart.name, cost: oldPart.cost, sale: oldPart.sale, productId: null, src: "ngoai" },
          { name: "TEST-V4-MOI", cost: 0, sale: 150_000, productId: null, src: "ngoai" },
        ],
      });
      expect(ok.ticket.parts).toHaveLength(2);
      await expect(
        updateRepairTicket({
          ticketId: t.ticket.id,
          parts: [
            { id: oldPart.id, name: oldPart.name, cost: oldPart.cost, sale: oldPart.sale, productId: null, src: "ngoai" },
            { name: "TEST-V4-S0", cost: 0, sale: 0, productId: null, src: "ngoai" },
          ],
        }),
      ).rejects.toThrow(/giá thay|giá khách/i);
    } finally {
      await deleteRepairTicket({ ticketId: t.ticket.id });
    }
  });
});
