import { describe, expect, it } from "vitest";
import {
  addDaysYmd,
  addMonthsYmd,
  normalizeTicketMachine,
  summarizeTicketPayment,
  ticketMachines,
  ticketMachinesGrandTotals,
  ticketMachineTotals,
  todayYmd,
  type RepairTicket,
  type TicketMachine,
} from "../shared/money-engine";
import { adaptRawTicket } from "../shared/backup-codec";
import {
  checkoutOrder,
  createRepairTicket,
  deleteRepairTicket,
  updateRepairTicket,
  updateRepairTicketStatus,
  upsertProduct,
} from "../server/tiemmay-store";
import { stripTestRecords } from "./strip-test-records";

function legacyTicket(over: Partial<RepairTicket> = {}): RepairTicket {
  return {
    id: "tkt_legacy",
    date: "2026-12-10",
    createdAt: 1700000000000,
    status: "nhan_may",
    model: "iPhone 13 Pro Max",
    imei: "111",
    color: "",
    customerName: "Nguyễn Văn An",
    customerPhone: "0905123456",
    intake: "Vỡ màn hình",
    note: "",
    partsNote: "",
    unlockPassword: "123456",
    conditionTags: [],
    accessories: [],
    parts: [
      { id: "tp1", name: "Màn hình OLED", cost: 1850000, sale: 2650000, productId: "p_man13", src: "kho" },
    ],
    laborFee: 200000,
    costTotal: 1850000,
    price: 2850000,
    warrantyMonths: 6,
    warrantyTest7: false,
    warrantyUntil: null,
    returnDate: null,
    paidAt: null,
    method: "tien_mat",
    rev: 1,
    ...over,
  };
}

function machine(over: Partial<TicketMachine> = {}): TicketMachine {
  return {
    id: "m1",
    model: "iPhone 13 Pro Max",
    imei: "",
    unlockPassword: "",
    intake: "",
    date: "2026-12-12",
    parts: [],
    laborFee: 0,
    warrantyMonths: 0,
    warrantyTest7: false,
    warrantyUntil: null,
    ...over,
  };
}

describe("Phiếu tiếp nhận nhiều máy — helpers", () => {
  it("phiếu cũ (không machines) suy ra đúng 1 máy từ trường legacy", () => {
    const list = ticketMachines(legacyTicket());
    expect(list).toHaveLength(1);
    expect(list[0].model).toBe("iPhone 13 Pro Max");
    expect(list[0].imei).toBe("111");
    expect(list[0].unlockPassword).toBe("123456");
    expect(list[0].intake).toBe("Vỡ màn hình");
    expect(list[0].date).toBe("2026-12-10");
    expect(list[0].parts).toHaveLength(1);
    expect(list[0].laborFee).toBe(200000);
    expect(list[0].warrantyMonths).toBe(6);
    expect(list[0].warrantyTest7).toBe(false);
    expect(ticketMachineTotals(list[0]).total).toBe(2850000);
  });

  it("phiếu đã có machines thì giữ nguyên thứ tự + nội dung", () => {
    const t = legacyTicket({
      machines: [machine({ id: "m1", model: "iPhone 12" }), machine({ id: "m2", model: "iPhone 11" })],
    });
    const list = ticketMachines(t);
    expect(list.map((m) => m.model)).toEqual(["iPhone 12", "iPhone 11"]);
  });

  it("tổng từng máy: giá gốc + giá thay + tiền công + tổng tiền máy", () => {
    const m = machine({
      parts: [
        { name: "Pin", cost: 290000, sale: 550000, productId: null, src: "ngoai" },
        { name: "Màn", cost: 650000, sale: 1150000, productId: null, src: "ngoai" },
      ],
      laborFee: 150000,
    });
    expect(ticketMachineTotals(m)).toEqual({
      partsCost: 940000,
      partsSale: 1700000,
      laborFee: 150000,
      total: 1850000,
    });
  });

  it("tổng toàn phiếu: số máy + tổng từng máy + tổng giá gốc + tổng giá trị phiếu", () => {
    const list = [
      machine({ parts: [{ name: "A", cost: 100000, sale: 200000, productId: null }], laborFee: 50000 }),
      machine({ parts: [{ name: "B", cost: 300000, sale: 500000, productId: null }], laborFee: 0 }),
    ];
    expect(ticketMachinesGrandTotals(list)).toEqual({
      machineCount: 2,
      partsCost: 400000,
      partsSale: 700000,
      laborFee: 50000,
      total: 750000,
    });
  });

  it("normalizeTicketMachine: chuẩn hóa chuỗi/số/ngày, model trống thì null", () => {
    const m = normalizeTicketMachine(
      {
        model: "  iPhone 12  ",
        imei: "  999 ",
        date: "không phải ngày",
        laborFee: "150000",
        warrantyMonths: 3,
        parts: [{ name: " Pin ", cost: 100, sale: 200, productId: null }],
      },
      "fallback-id",
    );
    expect(m).not.toBeNull();
    expect(m!.id).toBe("fallback-id");
    expect(m!.model).toBe("iPhone 12");
    expect(m!.imei).toBe("999");
    expect(m!.date).toBe(todayYmd());
    expect(m!.laborFee).toBe(150000);
    expect(m!.parts).toHaveLength(1);
    expect(m!.parts[0].name).toBe("Pin");
    expect(normalizeTicketMachine({ model: "   " }, "x")).toBeNull();
    expect(normalizeTicketMachine(null, "x")).toBeNull();
  });

  it("adaptRawTicket: phiếu cũ không machines vẫn đọc được; phiếu có machines giữ đủ", () => {
    const oldRaw = { id: "t1", model: "iPhone 12", price: 100000 } as Record<string, unknown>;
    const oldTicket = adaptRawTicket(oldRaw);
    expect(oldTicket).not.toBeNull();
    expect(oldTicket!.machines).toBeUndefined();
    expect(ticketMachines(oldTicket!).map((m) => m.model)).toEqual(["iPhone 12"]);

    const newRaw = {
      id: "t2",
      model: "iPhone 13 Pro Max",
      price: 100000,
      machines: [
        { id: "m1", model: "iPhone 13 Pro Max", date: "2026-12-12", parts: [], laborFee: 100000, warrantyMonths: 6 },
        { id: "m2", model: "iPhone 11", date: "2026-12-12", parts: [], laborFee: 0, warrantyMonths: 0, warrantyTest7: true },
      ],
    } as Record<string, unknown>;
    const newTicket = adaptRawTicket(newRaw);
    expect(newTicket!.machines).toHaveLength(2);
    expect(newTicket!.machines![1].warrantyTest7).toBe(true);
  });
});

describe("Phiếu tiếp nhận nhiều máy — server", () => {
  it("tạo phiếu 2 máy: lưu đủ machines, gộp đúng giá/lời/tiền công", async () => {
    let ticketId = "";
    try {
      const { ticket } = await createRepairTicket({
        customerName: "Nguyễn Văn An",
        customerPhone: "0905123456",
        machines: [
          {
            model: "iPhone 13 Pro Max",
            imei: "111",
            intake: "Vỡ màn",
            date: "2026-12-12",
            parts: [{ name: "Màn hình OLED", cost: 1850000, sale: 2650000, productId: null, src: "ngoai" }],
            laborFee: 200000,
            warrantyMonths: 6,
          },
          {
            model: "iPhone 12",
            imei: "222",
            intake: "Chai pin",
            date: "2026-12-12",
            parts: [{ name: "Pin iPhone 12", cost: 245000, sale: 700000, productId: null, src: "ngoai" }],
            laborFee: 100000,
            warrantyTest7: true,
          },
        ],
      });
      ticketId = ticket.id;
      expect(ticket.machines).toHaveLength(2);
      expect(ticket.machines![0].model).toBe("iPhone 13 Pro Max");
      expect(ticket.machines![1].model).toBe("iPhone 12");
      expect(ticket.model).toBe("iPhone 13 Pro Max");
      expect(ticket.parts).toHaveLength(2);
      expect(ticket.laborFee).toBe(300000);
      expect(ticket.costTotal).toBe(2095000);
      expect(ticket.price).toBe(2650000 + 200000 + 700000 + 100000);
      expect(ticket.customerName).toBe("Nguyễn Văn An");
      // Tiền đối chiếu: nợ toàn phiếu = tổng phiếu
      expect(summarizeTicketPayment(ticket, [], []).balanceDue).toBe(ticket.price);
      expect(summarizeTicketPayment(ticket, [], []).totalDue).toBe(ticket.price);
    } finally {
      if (ticketId) await stripTestRecords({ ticketIds: [ticketId] });
    }
  });

  it("tạo phiếu 2 máy thiếu model máy 2 → lỗi tiếng Việt", async () => {
    await expect(
      createRepairTicket({
        customerName: "Nguyễn Văn An",
        customerPhone: "0905123456",
        machines: [{ model: "iPhone 13 Pro Max" }, { model: "   " }],
      }),
    ).rejects.toThrow("Máy số 2");
  });

  it("tạo phiếu đường machines thiếu tên khách → lỗi tiếng Việt; thiếu SĐT thì vẫn tạo được", async () => {
    await expect(
      createRepairTicket({
        customerName: "   ",
        customerPhone: "0905123456",
        machines: [{ model: "iPhone 13 Pro Max" }],
      }),
    ).rejects.toThrow("tên khách hàng");
    // 13/12: SĐT khách KHÔNG bắt buộc nữa — thiếu SĐT vẫn tạo được, lưu "".
    const { ticket } = await createRepairTicket({
      customerName: "Nguyễn Văn An",
      customerPhone: "",
      machines: [{ model: "iPhone 13 Pro Max" }],
    });
    try {
      expect(ticket.customerPhone).toBe("");
      expect(ticket.customerName).toBe("Nguyễn Văn An");
    } finally {
      await stripTestRecords({ ticketIds: [ticket.id] });
    }
  });

  it("2 pin kho trên 2 máy khác nhau vẫn chặn 1 pin/phiếu", async () => {
    const { product } = await upsertProduct({
      name: "Pin test nhiều máy",
      kind: "pin",
      cost: 290000,
      price: 550000,
      qty: 5,
    });
    let ticketId = "";
    try {
      await expect(
        createRepairTicket({
          customerName: "Nguyễn Văn An",
          customerPhone: "0905123456",
          machines: [
            { model: "iPhone 13", parts: [{ name: "Pin test nhiều máy", cost: 290000, sale: 550000, productId: product.id, src: "kho" }] },
            { model: "iPhone 12", parts: [{ name: "Pin test nhiều máy", cost: 290000, sale: 550000, productId: product.id, src: "kho" }] },
          ],
        }),
      ).rejects.toThrow("tối đa 1 pin");
    } finally {
      await stripTestRecords({ productIds: [product.id], ticketIds: ticketId ? [ticketId] : [] });
    }
  });

  it("sửa phiếu 2 máy: đổi model + tiền công máy 2 → tổng phiếu đổi đúng", async () => {
    let ticketId = "";
    try {
      const created = await createRepairTicket({
        customerName: "Nguyễn Văn An",
        customerPhone: "0905123456",
        machines: [
          { model: "iPhone 13 Pro Max", parts: [], laborFee: 200000, warrantyMonths: 6 },
          { model: "iPhone 12", parts: [], laborFee: 100000 },
        ],
      });
      ticketId = created.ticket.id;
      expect(created.ticket.price).toBe(300000);
      const updated = await updateRepairTicket({
        ticketId,
        machines: [
          { ...created.ticket.machines![0], laborFee: 200000 },
          { ...created.ticket.machines![1], model: "iPhone 11", laborFee: 50000 },
        ],
      });
      expect(updated.ticket.machines![1].model).toBe("iPhone 11");
      expect(updated.ticket.price).toBe(250000);
      expect(updated.ticket.laborFee).toBe(250000);
    } finally {
      if (ticketId) await stripTestRecords({ ticketIds: [ticketId] });
    }
  });

  it("phiếu cũ (không machines) sửa kiểu legacy vẫn chạy, giá tính lại đúng", async () => {
    let ticketId = "";
    try {
      const created = await createRepairTicket({
        model: "iPhone 13 Pro Max",
        customerName: "Khách cũ",
        customerPhone: "0900000000",
        parts: [{ name: "Màn", cost: 100000, sale: 200000, productId: null, src: "ngoai" }],
        laborFee: 50000,
      });
      ticketId = created.ticket.id;
      expect(created.ticket.price).toBe(250000);
      const updated = await updateRepairTicket({ ticketId, laborFee: 80000 });
      expect(updated.ticket.price).toBe(280000);
      expect(updated.ticket.laborFee).toBe(80000);
    } finally {
      if (ticketId) await stripTestRecords({ ticketIds: [ticketId] });
    }
  });

  it("trả máy phiếu 2 máy: trừ tồn từng linh kiện, BH từng máy, nợ toàn phiếu về 0 khi thu đủ", async () => {
    const { product } = await upsertProduct({
      name: "Màn test trả máy 2 máy",
      kind: "linh_kien",
      cost: 100000,
      price: 200000,
      qty: 5,
    });
    let ticketId = "";
    try {
      const created = await createRepairTicket({
        customerName: "Nguyễn Văn An",
        customerPhone: "0905123456",
        machines: [
          {
            model: "iPhone 13 Pro Max",
            parts: [{ name: "Màn test trả máy 2 máy", cost: 100000, sale: 200000, productId: product.id, src: "kho" }],
            laborFee: 50000,
            warrantyMonths: 6,
          },
          {
            model: "iPhone 12",
            parts: [{ name: "Màn test trả máy 2 máy", cost: 100000, sale: 200000, productId: product.id, src: "kho" }],
            laborFee: 0,
            warrantyTest7: true,
          },
        ],
      });
      ticketId = created.ticket.id;
      expect(created.ticket.price).toBe(450000);
      const checkout = await checkoutOrder({
      customerName: "Khách mẫu",
        items: [{ ticketId, qty: 1 }],
        method: "tien_mat",
        paidAmount: 450000,
      });
      const returned = { ticket: checkout.state.tickets.find((x) => x.id === ticketId)! };
      expect(returned.ticket.status).toBe("da_tra");
      // Trừ tồn: 2 linh kiện kho (1 mỗi máy) → qty 5 → 3
      const { loadStoreState } = await import("../server/tiemmay-store");
      const state = await loadStoreState();
      expect(state.products.find((p) => p.id === product.id)?.qty).toBe(3);
      // BH từng máy: máy 1 +6 tháng, máy 2 test 7 ngày; ticket-level = máy 1
      const today = todayYmd();
      expect(returned.ticket.machines![0].warrantyUntil).toBe(addMonthsYmd(today, 6));
      expect(returned.ticket.machines![1].warrantyUntil).toBe(addDaysYmd(today, 7));
      expect(returned.ticket.warrantyUntil).toBe(addMonthsYmd(today, 6));
      // Nợ toàn phiếu về 0
      const sum = summarizeTicketPayment(returned.ticket, state.orders, state.cash);
      expect(sum.balanceDue).toBe(0);
      expect(sum.paidTotal).toBe(450000);
    } finally {
      if (ticketId) {
        await stripTestRecords({ ticketIds: [ticketId], productIds: [product.id] });
      } else {
        await stripTestRecords({ productIds: [product.id] });
      }
    }
  });

  it("xóa phiếu 2 máy chưa thu tiền vẫn chạy (không vỡ vì machines)", async () => {
    const created = await createRepairTicket({
      customerName: "Nguyễn Văn An",
      customerPhone: "0905123456",
      machines: [{ model: "iPhone 13 Pro Max" }, { model: "iPhone 12" }],
    });
    const result = await deleteRepairTicket({ ticketId: created.ticket.id });
    expect(result.state.tickets.some((t) => t.id === created.ticket.id)).toBe(false);
  });
});
