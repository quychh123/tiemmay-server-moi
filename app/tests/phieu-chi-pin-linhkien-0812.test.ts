import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { eq } from "drizzle-orm";
import { getDb } from "../server/db";
import { tmStoreState } from "../drizzle/schema";
import {
  createRepairTicket,
  deleteProduct,
  deleteRepairTicket,
  loadStoreState,
  updateRepairTicket,
  upsertProduct,
} from "../server/tiemmay-store";

// Việc 3 (08/12): phiếu tiếp nhận chỉ hiện linh kiện + pin ở tab Trong kho.
//  - Client: WAREHOUSE_PART_KINDS bỏ "phu_kien"; nhánh phụ kiện trong
//    handleSelectWarehouseProduct (SALES khoCost = 0) không còn đường tới.
//  - Server: part có productId mà món kho kind ngoài ['pin','linh_kien']
//    thì chặn (câu tiếng Việt); phiếu CŨ đã có part phụ kiện giữ nguyên
//    snapshot khi sửa, chỉ chặn part MỚI thêm.
// Probe này phải FAIL trên code cũ (client còn phu_kien, server không chặn)
// và PASS trên code mới. Chạy với DATABASE_URL trỏ DB test local.

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const repairsSrc = readFileSync(join(root, "app/(tabs)/repairs.tsx"), "utf8");
const storeSrc = readFileSync(join(root, "server/tiemmay-store.ts"), "utf8");

async function seedProducts() {
  const pin = await upsertProduct({ name: "TEST-V3-PIN", kind: "pin", cost: 150_000, price: 350_000, qty: 5 });
  const lk = await upsertProduct({ name: "TEST-V3-MAN-HINH", kind: "linh_kien", cost: 400_000, price: 700_000, qty: 5 });
  const pk = await upsertProduct({ name: "TEST-V3-DAY-SAC", kind: "phu_kien", cost: 20_000, price: 50_000, qty: 5 });
  const pk2 = await upsertProduct({ name: "TEST-V3-BO-SAC", kind: "phu_kien", cost: 80_000, price: 150_000, qty: 5 });
  return { pin: pin.product, lk: lk.product, pk: pk.product, pk2: pk2.product };
}

async function cleanup(ticketIds: string[], productIds: string[]) {
  for (const tid of ticketIds) {
    try { await deleteRepairTicket({ ticketId: tid }); } catch { /* đã xóa */ }
  }
  for (const pid of productIds) {
    try { await deleteProduct({ productId: pid }); } catch { /* đã xóa */ }
  }
}

describe("V3 khoa tinh: tab Trong kho chi pin + linh kien", () => {
  it("V3-0: WAREHOUSE_PART_KINDS khong con phu_kien, comment theo luat moi", () => {
    const m = repairsSrc.match(/const WAREHOUSE_PART_KINDS = new Set\(\[([^\]]*)\]\)/);
    expect(m).not.toBeNull();
    expect(m![1]).not.toContain("phu_kien");
    expect(m![1]).toContain('"pin"');
    expect(m![1]).toContain('"linh_kien"');
    expect(repairsSrc).toMatch(/Chỉ pin và linh kiện.*mới xuất hiện ở tab Trong kho/);
  });

  it("V3-1: handleSelectWarehouseProduct khong con nhanh phu_kien (SALES khoCost = 0)", () => {
    // Nhánh cũ: isAdmin || pin || linh_kien ? prod.cost : 0 — sau khi bỏ
    // phu_kien khỏi tập chọn thì mọi món tới được đều lấy prod.cost thẳng.
    // 12/12 phiếu nhiều máy: handler nhận thêm machineKey, giá gốc ghi qua
    // updateMachine({ khoCost: prod.cost }) — hành vi giữ nguyên.
    expect(repairsSrc).not.toContain('prod.kind === "pin" || prod.kind === "linh_kien" ? prod.cost : 0');
    expect(repairsSrc).toContain("khoCost: prod.cost");
  });

  it("V3-2: server co chot chan kind ngoai pin/linh_kien", () => {
    expect(storeSrc).toContain("WAREHOUSE_TICKET_KINDS");
    expect(storeSrc).toMatch(/chỉ pin và linh kiện trong kho mới gắn được vào phiếu/);
  });
});

describe("V3 hanh vi: server chan phu_kien moi, giu snapshot cu", () => {
  it("V3-3: tao phieu moi gan phu_kien kho -> bi chan", async () => {
    const { pin, lk, pk } = await seedProducts();
    const tids: string[] = [];
    try {
      // Đối chứng dương: pin + linh kiện vẫn tạo được.
      const ok = await createRepairTicket({
        model: "TEST-V3-OK", customerName: "TEST V3",
        parts: [
          { name: pin.name, cost: pin.cost, sale: pin.price, productId: pin.id, src: "kho" },
          { name: lk.name, cost: lk.cost, sale: lk.price, productId: lk.id, src: "kho" },
        ],
      });
      tids.push(ok.ticket.id);
      // Đường lỗi: phụ kiện kho mới thêm -> phải chặn bằng câu tiếng Việt.
      await expect(
        createRepairTicket({
          model: "TEST-V3-PK", customerName: "TEST V3",
          parts: [{ name: pk.name, cost: pk.cost, sale: pk.price, productId: pk.id, src: "kho" }],
        }),
      ).rejects.toThrow(/phụ kiện|chỉ pin và linh kiện/i);
    } finally {
      await cleanup(tids, [pin.id, lk.id, pk.id]);
    }
  });

  it("V3-4: phieu CU da co part phu_kien -> sua giu nguyen duoc, them phu_kien MOI thi bi chan", async () => {
    const { pin, pk, pk2 } = await seedProducts();
    const tids: string[] = [];
    try {
      // Tạo phiếu hợp lệ rồi "giả lập phiếu cũ": sửa trực tiếp JSON state
      // để part cũ mang productId phụ kiện (như dữ liệu trước đợt này).
      const base = await createRepairTicket({
        model: "TEST-V3-CU", customerName: "TEST V3",
        parts: [{ name: pin.name, cost: pin.cost, sale: pin.price, productId: pin.id, src: "kho" }],
      });
      tids.push(base.ticket.id);
      const db = await getDb();
      const state = await loadStoreState();
      const ticket = state.tickets.find((t) => t.id === base.ticket.id)!;
      const oldPartId = ticket.parts[0].id!;
      ticket.parts = [
        { id: "tp_v3_cu", name: pk.name, cost: pk.cost, sale: pk.price, productId: pk.id, src: "kho" },
      ];
      ticket.partsNote = `[Kho] ${pk.name}`;
      if (db) {
        await db.update(tmStoreState).set({ payloadJson: JSON.stringify(state) }).where(eq(tmStoreState.storeKey, "tiemmay_default"));
      }
      const afterSeed = (await loadStoreState()).tickets.find((t) => t.id === base.ticket.id)!;
      expect(afterSeed.parts[0].productId).toBe(pk.id);

      // Sửa giữ nguyên part cũ (cùng id) -> phải ĐƯỢC (snapshot giữ nguyên).
      const kept = await updateRepairTicket({
        ticketId: base.ticket.id,
        parts: [{ id: "tp_v3_cu", name: pk.name, cost: pk.cost, sale: pk.price, productId: pk.id, src: "kho" }],
      });
      expect(kept.ticket.parts[0].productId).toBe(pk.id);

      // Thêm phụ kiện MỚI (id chưa từng có) -> phải CHẶN, phiếu không đổi.
      await expect(
        updateRepairTicket({
          ticketId: base.ticket.id,
          parts: [
            { id: "tp_v3_cu", name: pk.name, cost: pk.cost, sale: pk.price, productId: pk.id, src: "kho" },
            { name: pk2.name, cost: pk2.cost, sale: pk2.price, productId: pk2.id, src: "kho" },
          ],
        }),
      ).rejects.toThrow(/phụ kiện|chỉ pin và linh kiện/i);
      const unchanged = (await loadStoreState()).tickets.find((t) => t.id === base.ticket.id)!;
      expect(unchanged.parts).toHaveLength(1);
      expect(unchanged.parts[0].id).toBe("tp_v3_cu");
      void oldPartId;
    } finally {
      await cleanup(tids, [pin.id, pk.id, pk2.id]);
    }
  });
});
