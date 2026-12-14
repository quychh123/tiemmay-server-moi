import { describe, expect, it } from "vitest";
import { validateTicketDraft } from "../components/repairs-form-summary";
import {
  createRepairTicket,
  deleteRepairTicket,
  updateRepairTicket,
} from "../server/tiemmay-store";

// 14/12 sửa NO-GO checker (áp demo Android): luật "giá tính LK ngoài
// không thấp hơn giá vốn" trước đây chỉ chặn ở nút "+ LK ngoài" —
// nhập vốn 100.000đ, giá tính 50.000đ rồi bấm thẳng Lưu phiếu vẫn lưu
// được, phiếu lời −50.000đ. Nay validate tại điểm lưu (validateTicketDraft,
// dùng chung form Android + Windows) + server chặn cả part mới lẫn part
// cũ bị sửa giá. Test này FAIL trên code lỗi, PASS sau sửa.

const TODAY = "2026-12-14";

function machine(over: Record<string, unknown> = {}) {
  return {
    model: "iPhone 13",
    intakeDate: TODAY,
    slipDate: TODAY,
    parts: [],
    extName: "",
    extCost: 0,
    extSale: 0,
    laborFee: 0,
    selectedProdId: null,
    ...over,
  };
}

describe("validateTicketDraft — chặn tại điểm lưu (ca checker)", () => {
  it("LK ngoài gõ dở vốn 100k giá tính 50k, chưa bấm + LK ngoài -> chặn", () => {
    const err = validateTicketDraft(
      {
        customerName: "Khách Test",
        machines: [machine({ extName: "Màn hình ngoài", extCost: 100_000, extSale: 50_000 })],
      },
      TODAY,
    );
    expect(err).toMatch(/Giá tính không được thấp hơn giá vốn/);
  });

  it("LK ngoài gõ dở hợp lệ (vốn 50k giá tính 100k) -> qua, tự gom khi lưu", () => {
    expect(
      validateTicketDraft(
        {
          customerName: "Khách Test",
          machines: [machine({ extName: "Màn hình ngoài", extCost: 50_000, extSale: 100_000 })],
        },
        TODAY,
      ),
    ).toBeNull();
  });

  it("LK ngoài đã thêm rồi sửa giá tính xuống dưới giá vốn -> chặn", () => {
    const err = validateTicketDraft(
      {
        customerName: "Khách Test",
        machines: [
          machine({
            parts: [{ src: "ngoai", name: "Pin ngoài", cost: 100_000, sale: 50_000 }],
          }),
        ],
      },
      TODAY,
    );
    expect(err).toMatch(/Giá tính không được thấp hơn giá vốn/);
  });

  it("LK ngoài đã thêm giá tính 0 -> chặn thiếu giá thay", () => {
    const err = validateTicketDraft(
      {
        customerName: "Khách Test",
        machines: [machine({ parts: [{ src: "ngoai", name: "Pin ngoài", cost: 0, sale: 0 }] })],
      },
      TODAY,
    );
    expect(err).toMatch(/Thiếu giá thay/);
  });

  it("LK ngoài gõ dở có giá chưa có tên -> chặn, không mất lặng", () => {
    const err = validateTicketDraft(
      { customerName: "Khách Test", machines: [machine({ extCost: 100_000, extSale: 150_000 })] },
      TODAY,
    );
    expect(err).toMatch(/nhập tên linh kiện ngoài kho/);
  });

  it("LK kho đang chọn chưa thêm -> chặn lưu, chỉ cách thêm/bỏ chọn", () => {
    const err = validateTicketDraft(
      { customerName: "Khách Test", machines: [machine({ selectedProdId: "prod_1" })] },
      TODAY,
    );
    expect(err).toMatch(/\+ LK kho/);
  });

  it("tiền công âm -> chặn; tiền công 0 -> qua", () => {
    expect(
      validateTicketDraft({ customerName: "Khách Test", machines: [machine({ laborFee: -50_000 })] }, TODAY),
    ).toMatch(/Tiền công không được âm/);
    expect(
      validateTicketDraft({ customerName: "Khách Test", machines: [machine({ laborFee: 0 })] }, TODAY),
    ).toBeNull();
  });

  it("phiếu 2 máy bình thường (LK kho + LK ngoài hợp lệ + công) -> qua", () => {
    expect(
      validateTicketDraft(
        {
          customerName: "Khách Test",
          machines: [
            machine({
              parts: [{ src: "kho", name: "Pin kho", cost: 200_000, sale: 350_000 }],
              laborFee: 100_000,
            }),
            machine({
              model: "iPhone 12",
              extName: "Cáp ngoài",
              extCost: 50_000,
              extSale: 120_000,
              laborFee: 0,
            }),
          ],
        },
        TODAY,
      ),
    ).toBeNull();
  });

  it("máy 2 lỗi thì báo đúng máy số 2", () => {
    const err = validateTicketDraft(
      {
        customerName: "Khách Test",
        machines: [
          machine(),
          machine({ model: "iPhone 12", extName: "Màn ngoài", extCost: 100_000, extSale: 50_000 }),
        ],
      },
      TODAY,
    );
    expect(err).toMatch(/^Máy số 2:/);
  });
});

describe("server — giá tính LK ngoài < giá vốn bị chặn mọi đường", () => {
  it("tạo phiếu LK ngoài vốn 100k giá tính 50k -> chặn", async () => {
    await expect(
      createRepairTicket({
        model: "TEST-NOGO-1",
        customerName: "TEST NOGO",
        parts: [{ name: "TEST-NOGO-MAN", cost: 100_000, sale: 50_000, productId: null, src: "ngoai" }],
      }),
    ).rejects.toThrow(/Giá tính không được thấp hơn giá vốn/);
  });

  it("tạo qua đường machines LK ngoài vốn 100k giá tính 50k -> chặn", async () => {
    await expect(
      createRepairTicket({
        customerName: "TEST NOGO",
        machines: [
          {
            model: "TEST-NOGO-2",
            parts: [{ name: "TEST-NOGO-MAN", cost: 100_000, sale: 50_000, productId: null, src: "ngoai" }],
            laborFee: 0,
          },
        ],
      }),
    ).rejects.toThrow(/Giá tính không được thấp hơn giá vốn/);
  });

  it("sửa phiếu: sửa giá part cũ xuống dưới vốn -> chặn; giữ nguyên snapshot -> qua", async () => {
    const t = await createRepairTicket({
      model: "TEST-NOGO-3",
      customerName: "TEST NOGO",
      parts: [{ name: "TEST-NOGO-PIN", cost: 100_000, sale: 200_000, productId: null, src: "ngoai" }],
    });
    try {
      const oldPart = t.ticket.parts[0];
      await expect(
        updateRepairTicket({
          ticketId: t.ticket.id,
          parts: [
            { id: oldPart.id, name: oldPart.name, cost: 100_000, sale: 50_000, productId: null, src: "ngoai" },
          ],
        }),
      ).rejects.toThrow(/Giá tính không được thấp hơn giá vốn/);
      const ok = await updateRepairTicket({
        ticketId: t.ticket.id,
        note: "ghi chú mới",
        parts: [
          { id: oldPart.id, name: oldPart.name, cost: oldPart.cost, sale: oldPart.sale, productId: null, src: "ngoai" },
        ],
      });
      expect(ok.ticket.parts[0].sale).toBe(200_000);
      expect(ok.ticket.note).toBe("ghi chú mới");
    } finally {
      await deleteRepairTicket({ ticketId: t.ticket.id });
    }
  });
});
