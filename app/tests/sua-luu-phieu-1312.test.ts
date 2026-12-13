/**
 * sua-luu-phieu-1312.test.ts — SĐT khách / IMEI không bắt buộc + lỗi lưu phiếu
 * hiện TRONG form + "Lưu & + phiếu khác" không xóa form khi lưu fail.
 *
 * 13/12, anh báo 2 lỗi trên form phiếu stamp 1414:
 *  (1) "không cần mặc định SĐT khách hay IMEI" — thực chất là form BẮT BUỘC
 *      SĐT (không có giá trị mặc định nào); IMEI thì đã không bắt buộc.
 *  (2) "nút Lưu phiếu bấm chưa được, vô ... bấm Lưu và tạo phiếu khác mới
 *      được" — lỗi validation qua notify/ToastBanner bị Modal form che mất;
 *      còn "Lưu & + phiếu khác" reset form vô điều kiện nên lưu fail vẫn
 *      xóa trắng form (mất dữ liệu).
 *
 * Phần hành vi nút Lưu / banner trong form / "..." không mất dữ liệu kiểm
 * bằng probe Chrome trên dist mới (component RN không render được trong
 * Vitest); ở đây kiểm luật validation thuần + luật server (dữ liệu giả).
 */
import { describe, expect, it } from "vitest";
import { validateTicketDraft } from "../components/repairs-form-summary";
import { customerKeyOf, groupCustomers } from "../shared/money-engine";
import { createRepairTicket, updateRepairTicket } from "../server/tiemmay-store";
import { stripTestRecords } from "./strip-test-records";

const TODAY = "2026-12-13";

function draft(over: Partial<{ model: string; intakeDate: string; slipDate: string }> = {}) {
  return { model: "iPhone 13 Pro Max", intakeDate: TODAY, slipDate: TODAY, ...over };
}

describe("validateTicketDraft — SĐT/IMEI không nằm trong luật chặn", () => {
  it("thiếu tên khách → chặn, câu lỗi đúng chữ cũ", () => {
    expect(validateTicketDraft({ customerName: "", machines: [draft()] }, TODAY)).toBe(
      "Vui lòng nhập tên khách hàng.",
    );
    expect(validateTicketDraft({ customerName: "   ", machines: [draft()] }, TODAY)).toBe(
      "Vui lòng nhập tên khách hàng.",
    );
  });

  it("đủ tên + model, SĐT/IMEI không có trong đầu vào validation → hợp lệ", () => {
    expect(validateTicketDraft({ customerName: "Nguyễn Văn An", machines: [draft()] }, TODAY)).toBeNull();
  });

  it("thiếu model máy 1 / máy 2 → chặn đúng số máy", () => {
    expect(
      validateTicketDraft({ customerName: "Nguyễn Văn An", machines: [draft({ model: "  " })] }, TODAY),
    ).toBe("Máy số 1: vui lòng nhập đời máy.");
    expect(
      validateTicketDraft(
        { customerName: "Nguyễn Văn An", machines: [draft(), draft({ model: "" })] },
        TODAY,
      ),
    ).toBe("Máy số 2: vui lòng nhập đời máy.");
  });

  it("ngày tiếp nhận sai định dạng / tương lai → chặn đúng câu lỗi", () => {
    expect(
      validateTicketDraft(
        { customerName: "Nguyễn Văn An", machines: [draft({ intakeDate: "2026-13-40" })] },
        TODAY,
      ),
    ).toBe("Máy số 1: Ngày tiếp nhận không đúng định dạng YYYY-MM-DD.");
    expect(
      validateTicketDraft(
        { customerName: "Nguyễn Văn An", machines: [draft({ intakeDate: "2026-12-20" })] },
        TODAY,
      ),
    ).toBe("Máy số 1: Ngày tiếp nhận không được là ngày tương lai.");
  });

  it("ngày trên phiếu sai định dạng / tương lai → chặn đúng câu lỗi", () => {
    expect(
      validateTicketDraft(
        { customerName: "Nguyễn Văn An", machines: [draft({ slipDate: "2026-13-40" })] },
        TODAY,
      ),
    ).toBe("Máy số 1: Ngày tiếp nhận trên phiếu không đúng định dạng YYYY-MM-DD.");
    expect(
      validateTicketDraft(
        { customerName: "Nguyễn Văn An", machines: [draft({ slipDate: "2026-12-20" })] },
        TODAY,
      ),
    ).toBe("Máy số 1: Ngày tiếp nhận trên phiếu không được là ngày tương lai.");
  });

  it("ngày trống thì lấy ngày tiếp nhận/hôm nay; ngày quá khứ (ghi bù) → hợp lệ", () => {
    expect(
      validateTicketDraft(
        { customerName: "Nguyễn Văn An", machines: [draft({ intakeDate: "", slipDate: "" })] },
        TODAY,
      ),
    ).toBeNull();
    expect(
      validateTicketDraft(
        { customerName: "Nguyễn Văn An", machines: [draft({ intakeDate: "2026-12-09", slipDate: "2026-12-09" })] },
        TODAY,
      ),
    ).toBeNull();
  });
});

describe("server — tạo/sửa phiếu không cần SĐT hay IMEI", () => {
  it("tạo phiếu thiếu SĐT → được, lưu customerPhone ''", async () => {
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

  it("tạo phiếu thiếu IMEI → được, lưu imei '' ở cả phiếu lẫn máy", async () => {
    const { ticket } = await createRepairTicket({
      customerName: "Nguyễn Văn An",
      customerPhone: "0905123456",
      machines: [{ model: "iPhone 13 Pro Max" }],
    });
    try {
      expect(ticket.imei).toBe("");
      expect(ticket.machines?.[0]?.imei).toBe("");
    } finally {
      await stripTestRecords({ ticketIds: [ticket.id] });
    }
  });

  it("tạo phiếu có IMEI → giữ nguyên IMEI (không đụng hành vi cũ)", async () => {
    const { ticket } = await createRepairTicket({
      customerName: "Nguyễn Văn An",
      customerPhone: "0905123456",
      machines: [{ model: "iPhone 13 Pro Max", imei: "356123456789012" }],
    });
    try {
      expect(ticket.imei).toBe("356123456789012");
      expect(ticket.machines?.[0]?.imei).toBe("356123456789012");
    } finally {
      await stripTestRecords({ ticketIds: [ticket.id] });
    }
  });

  it("sửa phiếu xóa SĐT → lưu '' (không bắt buộc lại ở đường sửa)", async () => {
    const { ticket } = await createRepairTicket({
      customerName: "Nguyễn Văn An",
      customerPhone: "0905123456",
      machines: [{ model: "iPhone 13 Pro Max" }],
    });
    try {
      const updated = await updateRepairTicket({ ticketId: ticket.id, customerPhone: "" });
      expect(updated.ticket.customerPhone).toBe("");
    } finally {
      await stripTestRecords({ ticketIds: [ticket.id] });
    }
  });

  it("thiếu tên khách ở server vẫn chặn (giữ luật cũ)", async () => {
    await expect(
      createRepairTicket({
        customerName: "   ",
        customerPhone: "",
        machines: [{ model: "iPhone 13 Pro Max" }],
      }),
    ).rejects.toThrow("tên khách hàng");
  });

  it("phiếu không SĐT không tạo nhóm khách rỗng — gom theo tên, phone ''", () => {
    expect(customerKeyOf("", "Nguyễn Văn An")).toBe("name:nguyễn văn an");
    const groups = groupCustomers(
      [],
      [
        {
          id: "tkt_nophone",
          date: TODAY,
          createdAt: 1700000000000,
          status: "nhan_may",
          model: "iPhone 13 Pro Max",
          imei: "",
          color: "",
          customerName: "Nguyễn Văn An",
          customerPhone: "",
          intake: "",
          note: "",
          partsNote: "",
          unlockPassword: "",
          conditionTags: [],
          accessories: [],
          parts: [],
          laborFee: 0,
          costTotal: 0,
          price: 0,
          warrantyMonths: 0,
          warrantyTest7: false,
          warrantyUntil: null,
          returnDate: null,
          paidAt: null,
          method: "tien_mat",
          rev: 1,
        } as never,
      ],
      [],
    );
    const g = groups.find((x) => x.key === "name:nguyễn văn an");
    expect(g).toBeDefined();
    expect(g?.phone).toBe("");
    expect(g?.name).toBe("Nguyễn Văn An");
    expect(groups.some((x) => x.key === "phone:" || x.key === "")).toBe(false);
  });
});
