import { describe, expect, it } from "vitest";
import {
  allocateCostAcrossPayments,
  buildJournalEntries,
  calcPhoneDiscount,
  computeCashbookSummary,
  computeDashboardSummary,
  computeDebtSummary,
  groupCustomers,
  isProductSellable,
  isWarrantyEligible,
  normalizePhone,
  summarizeOrderPayment,
  validateOrderUnrefund,
  type CashEntry,
  type Order,
  type Product,
  type RepairTicket,
  type StoreDataset,
} from "../shared/money-engine";
import {
  adaptRawOrder,
  adaptRawProduct,
  adaptRawTicket,
  createHqBackupPayload,
  isRestoreBlocked,
  mergeDatasetsNonDestructive,
  previewBackupReconciliation,
} from "../shared/backup-codec";
import { decodeOrDecryptHqBackupNode, encryptHqBackupNode } from "../server/backup-crypto-node";

describe("Tiệm Máy — Lõi tính tiền mới (Single Source of Truth)", () => {
  it("giá vốn ghi đủ vào lần thu thật đầu tiên, các lần sau vốn = 0 (không chia tỷ lệ)", () => {
    // Tổng 1.000.000đ, vốn 333.333đ, thu 3 đợt: 300k + 300k + 400k.
    // Linh kiện đã dùng hết lúc trả máy nên lần thu đầu ôm trọn vốn;
    // thu nốt sau này toàn bộ là lời. Tổng vốn vẫn đúng 333.333đ.
    const alloc = allocateCostAcrossPayments(
      [{ amount: 300_000 }, { amount: 300_000 }, { amount: 400_000 }],
      1_000_000,
      333_333,
    );
    expect(alloc.reduce((s, x) => s + x, 0)).toBe(333_333);
    expect(alloc[0]).toBe(333_333); // Lần thu đầu ôm trọn vốn thật
    expect(alloc[1]).toBe(0); // Thu nốt: toàn bộ là lời, không thêm vốn
    expect(alloc[2]).toBe(0);
    // Dòng thu 0đ (ghi công nợ) không ôm vốn — vốn dồn vào lần thu thật đầu.
    expect(
      allocateCostAcrossPayments([{ amount: 0 }, { amount: 300_000 }], 1_000_000, 333_333),
    ).toEqual([0, 333_333]);
  });

  it("chỉ áp giảm giá lên máy điện thoại và chặn bảo hành cho mặt hàng <150k hoặc cường lực", () => {
    expect(calcPhoneDiscount("percent", 10, 10_000_000)?.amount).toBe(1_000_000);
    expect(calcPhoneDiscount("money", 15_000_000, 10_000_000)?.amount).toBe(10_000_000);
    expect(calcPhoneDiscount("money", 500_000, 0)).toBeUndefined();

    expect(isWarrantyEligible("may_iphone", 12_000_000)).toBe(true);
    expect(isWarrantyEligible("phu_kien", 150_000)).toBe(true);
    expect(isWarrantyEligible("phu_kien", 149_000)).toBe(false);
    expect(isWarrantyEligible("cuong_luc", 250_000)).toBe(false);
    expect(isWarrantyEligible("sim", 300_000)).toBe(false);
  });

  it("cấm bán Pin qua giỏ bán lẻ và chuẩn hóa SĐT Việt Nam chính xác", () => {
    const pin: Product = {
      id: "p_pin",
      sku: "PIN-13",
      name: "Pin Pisen 13",
      kind: "pin",
      model: "iPhone 13",
      brand: "Pisen",
      color: "",
      imei: "",
      cost: 300_000,
      price: 550_000,
      qty: 5,
      status: "trong_kho",
      rev: 1,
      createdAt: 1,
    };
    expect(isProductSellable(pin)).toBe(false);
    expect(normalizePhone("+84 912-345-678")).toBe("0912345678");
    expect(normalizePhone("840912345678")).toBe("0912345678");
    expect(normalizePhone("912345678")).toBe("0912345678");
  });

  it("bút toán kép đơn hoàn tiền: Doanh thu & Lời = 0đ, Số dư két thực tế không bị trừ khống", () => {
    const orders: Order[] = [
      {
        id: "o1",
        ref: "DH01",
        date: "2026-12-01",
        createdAt: 1000,
        customerName: "Khách A",
        customerPhone: "0901112222",
        items: [
          {
            productId: "p1",
            sku: "PK1",
            name: "Sạc 20W",
            kind: "phu_kien",
            price: 500_000,
            cost: 200_000,
            qty: 1,
            imei: "",
            color: "",
          },
        ],
        total: 500_000,
        method: "tien_mat",
        note: "",
        warrantyMonths: 0,
        touchWarranty: false,
        status: "paid",
        rev: 1,
      },
      {
        id: "o2",
        ref: "DH02",
        date: "2026-12-04",
        createdAt: 2000,
        customerName: "Khách B",
        customerPhone: "0903334444",
        items: [
          {
            productId: "p2",
            sku: "PK2",
            name: "Tai nghe",
            kind: "phu_kien",
            price: 1_500_000,
            cost: 900_000,
            qty: 1,
            imei: "",
            color: "",
          },
        ],
        total: 1_500_000,
        method: "tien_mat",
        note: "",
        warrantyMonths: 0,
        touchWarranty: false,
        status: "refunded",
        statusBeforeCancel: "paid",
        refundAmount: 1_500_000,
        refundDate: "2026-12-05",
        refundCashId: "c_ref",
        rev: 3,
      },
    ];

    const cash: CashEntry[] = [
      { id: "c1", kind: "thu", amount: 500_000, method: "tien_mat", note: "Thu DH01", date: "2026-12-01", orderId: "o1", createdAt: 1000 },
      { id: "c2", kind: "thu", amount: 1_500_000, method: "tien_mat", note: "Thu DH02", date: "2026-12-04", orderId: "o2", createdAt: 2000 },
      { id: "c_ref", kind: "chi", amount: 1_500_000, method: "tien_mat", note: "Hoàn DH02", date: "2026-12-05", orderId: "o2", createdAt: 3000 },
    ];

    const period = { year: 2026, month: 12 };
    const cb = computeCashbookSummary(orders, [], cash, period, "collect");
    const dash = computeDashboardSummary([], orders, [], cash, period);

    // Doanh thu thuần chỉ tính đơn sống o1 (500k), vốn 200k, lời 300k
    expect(dash.revenue).toBe(500_000);
    expect(cb.vonBan).toBe(200_000);
    expect(cb.profitGross).toBe(300_000);
    expect(cb.profitNet).toBe(300_000);
    // Số dư két thực tế = +500k + 1.5M - 1.5M = 500k (KHÔNG bị âm xuống -1.000.000đ!)
    expect(cb.endBalance).toBe(500_000);
    expect(cb.allTimeBalance).toBe(500_000);
    expect(cb.reconciled).toBe(true);
  });

  it("LỆCH 400K 08/12 (DH0120): đơn hoàn tiền trả 1 phần — Dashboard = Sổ quỹ cả 2 mode, cả khi mất dòng thu gốc", () => {
    // Tái hiện đúng ca staging DH0120: đơn 900k, khách trả 1 phần 400k
    // (statusBeforeCancel='partial'), sau đó hoàn đủ 400k đã thu.
    // Tiền thật vào-ra bằng nhau nên đóng góp ròng vào két = 0đ.
    const orders: Order[] = [
      {
        id: "o_dh0120",
        ref: "DH0120",
        date: "2026-12-07",
        createdAt: 1000,
        customerName: "",
        customerPhone: "",
        items: [
          {
            productId: null,
            ticketId: "t1",
            sku: "SC-299C",
            name: "Sửa chữa: CHECKER-DP iPhone 12",
            kind: "dich_vu",
            price: 900_000,
            cost: 0,
            qty: 1,
            imei: "",
            color: "",
            paidTicketPrice: 900_000,
          },
        ],
        total: 900_000,
        costBasisTotal: 900_000,
        method: "tien_mat",
        note: "",
        warrantyMonths: 0,
        touchWarranty: false,
        linkedTicketId: "t1",
        status: "refunded",
        statusBeforeCancel: "partial",
        refundAmount: 400_000,
        refundDate: "2026-12-07",
        refundCashId: "c_ref",
        rev: 3,
      },
    ];
    const cashFull: CashEntry[] = [
      { id: "c_thu", kind: "thu", amount: 400_000, method: "tien_mat", note: "Thu 1 phần · DH0120", date: "2026-12-07", orderId: "o_dh0120", createdAt: 1000 },
      { id: "c_ref", kind: "chi", amount: 400_000, method: "tien_mat", note: "Hoàn tiền đơn DH0120", date: "2026-12-07", orderId: "o_dh0120", createdAt: 2000 },
    ];
    const period = { year: 2026, month: 12 };

    // (1) Đủ dòng tiền thật (đầu vào của Dashboard): két ròng = 0đ,
    // Dashboard SỐ DƯ THỰC KÉT = Sổ quỹ CUỐI KỲ ở cả 2 mode.
    const dash = computeDashboardSummary([], orders, [], cashFull, period);
    const cbCollect = computeCashbookSummary(orders, [], cashFull, period, "collect");
    const cbOrder = computeCashbookSummary(orders, [], cashFull, period, "order");
    expect(dash.cashBalance).toBe(0);
    expect(cbCollect.endBalance).toBe(0);
    expect(cbOrder.endBalance).toBe(0);
    expect(cbCollect.allTimeBalance).toBe(0);
    expect(cbOrder.allTimeBalance).toBe(0);
    expect(dash.revenue).toBe(0); // đơn hoàn không tính doanh thu
    expect(cbCollect.profitNet).toBe(0);

    // (2) Dòng thu gốc bị mất khỏi đầu vào (legacy không lưu dòng thu, hoặc
    // màn Sổ quỹ cũ từng lọc bỏ): nhánh bù trong buildJournalEntries phải
    // bù đúng 400k cho đơn 'partial' — nếu không, CUỐI KỲ = −400k trong
    // khi Dashboard (đủ dòng) = 0đ, lệch đúng 400k như live 08/12.
    const cashNoThu = cashFull.filter((c) => c.id !== "c_thu");
    const cbLegacyCollect = computeCashbookSummary(orders, [], cashNoThu, period, "collect");
    const cbLegacyOrder = computeCashbookSummary(orders, [], cashNoThu, period, "order");
    expect(cbLegacyCollect.endBalance).toBe(0);
    expect(cbLegacyOrder.endBalance).toBe(0);
    expect(cbLegacyCollect.allTimeBalance).toBe(0);
  });

  it("kiểm tra điều kiện Khôi phục đơn đã hoàn tiền (Unrefund) nguyên tử theo §5", () => {
    const productInStock: Product = {
      id: "p_phone",
      sku: "M-IP14",
      name: "iPhone 14",
      kind: "may_iphone",
      model: "iPhone 14",
      brand: "Apple",
      color: "Đen",
      imei: "350000001",
      cost: 10_000_000,
      price: 12_000_000,
      qty: 1,
      status: "trong_kho",
      rev: 2,
      createdAt: 1,
    };

    const refundedOrder: Order = {
      id: "o_ref",
      ref: "DH99",
      date: "2026-12-04",
      createdAt: 100,
      customerName: "A",
      customerPhone: "0901",
      items: [
        {
          productId: "p_phone",
          sku: "M-IP14",
          name: "iPhone 14",
          kind: "may_iphone",
          price: 12_000_000,
          cost: 10_000_000,
          qty: 1,
          imei: "350000001",
          color: "Đen",
        },
      ],
      total: 12_000_000,
      method: "tien_mat",
      note: "",
      warrantyMonths: 6,
      touchWarranty: false,
      status: "refunded",
      statusBeforeCancel: "paid",
      refundAmount: 12_000_000,
      refundCashId: "c_ref_99",
      rev: 4,
    };

    const cash: CashEntry[] = [
      { id: "c_ref_99", kind: "chi", amount: 12_000_000, method: "tien_mat", note: "Hoàn", date: "2026-12-05", orderId: "o_ref", createdAt: 200 },
    ];

    // Hợp lệ khi máy còn trong kho & đúng rev
    const ok = validateOrderUnrefund(refundedOrder, [productInStock], cash, 4);
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.restoreStatus).toBe("paid");
      expect(ok.refundCashId).toBe("c_ref_99");
      expect(ok.stockDeductions).toHaveLength(1);
    }

    // Chặn 409 nếu sai rev
    const badRev = validateOrderUnrefund(refundedOrder, [productInStock], cash, 3);
    expect(badRev.ok).toBe(false);
    if (!badRev.ok) expect(badRev.code).toBe("REV_CONFLICT");

    // Chặn 409 nếu máy đã bán lại cho khách khác
    const soldAgain = { ...productInStock, status: "da_ban" as const, qty: 0 };
    const noStock = validateOrderUnrefund(refundedOrder, [soldAgain], cash, 4);
    expect(noStock.ok).toBe(false);
    if (!noStock.ok) expect(noStock.code).toBe("INSUFFICIENT_STOCK");

    // Chặn 409 nếu đơn có phiếu sửa
    const ticketOrder: Order = { ...refundedOrder, linkedTicketId: "tk_1" };
    const hasTicket = validateOrderUnrefund(ticketOrder, [productInStock], cash, 4);
    expect(hasTicket.ok).toBe(false);
    if (!hasTicket.ok) expect(hasTicket.code).toBe("TICKET_ORDER_UNRESTORABLE");
  });

  it("công nợ Sổ quỹ khớp 100% với tổng công nợ Khách hàng khi trả một phần", () => {
    const orders: Order[] = [
      {
        id: "o_part",
        ref: "DH50",
        date: "2026-12-03",
        createdAt: 100,
        customerName: "Lan",
        customerPhone: "0987654321",
        items: [{ productId: null, sku: "IP12", name: "iPhone 12", kind: "may_iphone", // may_iphone: dịch vụ không bán nợ (10/12)
           price: 1_000_000, cost: 300_000, qty: 1, imei: "", color: "" }],
        total: 1_000_000,
        method: "tien_mat",
        note: "",
        warrantyMonths: 0,
        touchWarranty: false,
        status: "partial",
        rev: 1,
      },
    ];
    const tickets: RepairTicket[] = [];
    const cash: CashEntry[] = [
      { id: "cp1", kind: "thu", amount: 400_000, method: "tien_mat", note: "Trả trước", date: "2026-12-03", orderId: "o_part", orderPaymentId: "op1", createdAt: 100 },
    ];

    expect(summarizeOrderPayment(orders[0], cash).balanceDue).toBe(600_000);
    const debt = computeDebtSummary(orders, tickets, cash);
    const cust = groupCustomers(orders, tickets, cash);
    expect(debt.totalDebt).toBe(600_000);
    expect(cust.reduce((s, c) => s + c.debt, 0)).toBe(debt.totalDebt);
  });

  it("CÔNG NỢ CHƯA THU trên Dashboard = tổng nợ toàn thời gian, không đổi khi chuyển tháng (07/12)", () => {
    // Ca anh chủ báo trên VC12: nợ 200k (phiếu trả 1 phần, tháng trước) chỉ
    // hiện theo 1 tháng mặc định, chuyển tháng là mất; đơn tháng trước có nợ
    // cũng không hiện khi xem tháng hiện tại. Luật mới (anh chốt 07/12):
    // nợ hiện tất cả các tháng, thay luật cũ "Còn nợ lọc theo tháng gốc".
    const tickets: RepairTicket[] = [
      {
        id: "tk-nov",
        date: "2026-11-25",
        createdAt: 1,
        status: "da_tra",
        model: "iPhone 12",
        customerName: "Khách Test",
        customerPhone: "0900000001",
        intake: "",
        note: "",
        partsNote: "",
        unlockPassword: "",
        conditionTags: [],
        accessories: [],
        parts: [{ name: "Linh kiện", cost: 700_000, sale: 1_700_000, productId: null }],
        laborFee: 0,
        price: 1_700_000,
        warrantyMonths: 0,
        warrantyTest7: false,
        warrantyUntil: null,
        returnDate: "2026-11-28",
        paidAt: null,
        method: "tien_mat",
        rev: 1,
      } as unknown as RepairTicket,
    ];
    const orders: Order[] = [
      {
        id: "o_nov",
        ref: "DH-NOV",
        date: "2026-11-20",
        createdAt: 100,
        customerName: "Khách Test",
        customerPhone: "0900000002",
        items: [{ productId: null, sku: "IP12", name: "iPhone 12", kind: "may_iphone", // may_iphone: dịch vụ không bán nợ (10/12)
           price: 1_000_000, cost: 300_000, qty: 1, imei: "", color: "" }],
        total: 1_000_000,
        method: "tien_mat",
        note: "",
        warrantyMonths: 0,
        touchWarranty: false,
        status: "partial",
        rev: 1,
      },
      {
        id: "o_dec",
        ref: "DH-DEC",
        date: "2026-12-03",
        createdAt: 200,
        customerName: "Khách Test",
        customerPhone: "0900000003",
        items: [{ productId: null, sku: "IP12", name: "iPhone 12", kind: "may_iphone", // may_iphone: dịch vụ không bán nợ (10/12)
           price: 500_000, cost: 150_000, qty: 1, imei: "", color: "" }],
        total: 500_000,
        method: "tien_mat",
        note: "",
        warrantyMonths: 0,
        touchWarranty: false,
        status: "partial",
        rev: 1,
      },
    ];
    const cash: CashEntry[] = [
      { id: "c-tk", kind: "thu", amount: 1_500_000, method: "tien_mat", note: "Trả 1 phần", date: "2026-11-28", ticketId: "tk-nov", ticketPaymentId: "tp1", createdAt: 1 },
      { id: "c-nov", kind: "thu", amount: 400_000, method: "tien_mat", note: "Trả trước", date: "2026-11-20", orderId: "o_nov", orderPaymentId: "op1", createdAt: 100 },
      { id: "c-dec", kind: "thu", amount: 200_000, method: "tien_mat", note: "Trả trước", date: "2026-12-03", orderId: "o_dec", orderPaymentId: "op2", createdAt: 200 },
    ];

    // Tổng nợ toàn thời gian: phiếu 200k + đơn T11 600k + đơn T12 300k = 1.100k
    expect(computeDebtSummary(orders, tickets, cash).totalDebt).toBe(1_100_000);
    // V7 (09/12): nợ khách hiện đủ mọi tháng — computeDebtSummary không lọc
    // nợ theo tháng gốc nữa (trước đây T12 chỉ còn 300k — cơ chế lỗi cũ).
    expect(computeDebtSummary(orders, tickets, cash, { year: 2026, month: 12 }).totalDebt).toBe(1_100_000);

    // Dashboard phải hiện cùng 1 tổng nợ ở mọi kỳ
    expect(computeDashboardSummary([], orders, tickets, cash, { year: 2026, month: 12 }).debtTotal).toBe(1_100_000);
    expect(computeDashboardSummary([], orders, tickets, cash, { year: 2026, month: 11 }).debtTotal).toBe(1_100_000);
    expect(computeDashboardSummary([], orders, tickets, cash, { year: 2026, month: "all" }).debtTotal).toBe(1_100_000);

    // Doanh thu/lời vẫn lọc theo kỳ (không bị kéo theo nợ): T12 chỉ thu 200k
    expect(computeDashboardSummary([], orders, tickets, cash, { year: 2026, month: 12 }).revenue).toBe(200_000);
    expect(computeDashboardSummary([], orders, tickets, cash, { year: 2026, month: 11 }).revenue).toBe(1_900_000);
  });
});

describe("Sao lưu .hqbak (HQ-ENC v1) & Gộp an toàn không đè dữ liệu", () => {
  it("mã hóa và giải mã khứ hồi HQ-ENC v1 (PBKDF2-SHA256 + AES-256-GCM) chính xác", () => {
    const ds: StoreDataset = {
      rev: 5,
      storeId: "test_store",
      storeName: "Tiệm Máy Test",
      bank: { bin: "970422", account: "123", name: "TEST" },
      products: [],
      orders: [],
      tickets: [],
      cash: [],
      tomb: {},
    };
    const payload = createHqBackupPayload(ds);
    const encrypted = encryptHqBackupNode(payload, "2026test");
    expect(encrypted.format).toBe("HQ-ENC");
    expect(encrypted.iter).toBe(600_000);

    const decoded = decodeOrDecryptHqBackupNode(JSON.stringify(encrypted), "2026test");
    expect(decoded.format).toBe("HQ-BACKUP");
    expect(decoded.storeId).toBe("test_store");

    // Sai mật khẩu phải báo lỗi rõ ràng
    expect(() => decodeOrDecryptHqBackupNode(JSON.stringify(encrypted), "wrongpass")).toThrow();
  });

  it("chế độ Gộp an toàn tuyệt đối KHÔNG ghi đè bản ghi đã tồn tại và chỉ thêm bản ghi mới", () => {
    const curProd: Product = {
      id: "p1",
      sku: "SKU1",
      name: "Bản ghi ĐANG CÓ (phải giữ nguyên)",
      kind: "phu_kien",
      model: "",
      brand: "",
      color: "",
      imei: "",
      cost: 100_000,
      price: 250_000,
      qty: 10,
      status: "trong_kho",
      rev: 5,
      createdAt: 1,
    };
    const incSameIdDifferentData: Product = {
      ...curProd,
      name: "Bản cũ trong file sao lưu (KHÔNG được đè)",
      price: 199_000,
      qty: 2,
      rev: 1,
    };
    const incNewProd: Product = {
      ...curProd,
      id: "p2",
      sku: "SKU2",
      name: "Sản phẩm mới từ file sao lưu",
    };

    const current: StoreDataset = {
      rev: 1,
      storeId: "s",
      storeName: "S",
      bank: { bin: "", account: "", name: "" },
      products: [curProd],
      orders: [],
      tickets: [],
      cash: [],
    };
    const incoming = {
      products: [incSameIdDifferentData, incNewProd],
      orders: [],
      tickets: [],
      cash: [],
    };

    const merged = mergeDatasetsNonDestructive(current, incoming);
    expect(merged.products).toHaveLength(2);
    expect(merged.added.products).toBe(1);
    expect(merged.skippedExisting.products).toBe(1);
    // Xác nhận bản ghi p1 giữ nguyên 100% giá trị hiện tại (KHÔNG bị đè!)
    const p1 = merged.products.find((x) => x.id === "p1")!;
    expect(p1.name).toBe("Bản ghi ĐANG CÓ (phải giữ nguyên)");
    expect(p1.price).toBe(250_000);
    expect(p1.qty).toBe(10);

    // Chốt chặn bảo vệ Replace Guard
    expect(isRestoreBlocked(12, 5)).toBe(true);
    expect(isRestoreBlocked(12, 6)).toBe(false);

    // Preview reconciliation
    const preview = previewBackupReconciliation(current, createHqBackupPayload({ ...current, ...incoming }));
    expect(preview.diffs.products.toAddCount).toBe(1);
    expect(preview.diffs.products.existingDifferentCount).toBe(1);
  });
});

describe("Fix 07/12 — (A) adapter giữ đủ dữ liệu + (B) 1 giao dịch = 1 dòng thu, vốn 1 lần", () => {
  it("(A) adaptRawOrder fallback raw.customer, adaptRawTicket giữ history, adaptRawProduct giữ stickPrice/guestPrice", () => {
    const order = adaptRawOrder({
      id: "HQ-1794818006099",
      ref: "HQ-1794818006099",
      date: "2026-11-16",
      createdAt: 1794817901901,
      customer: "Chú hoàng lộc",
      customerPhone: "",
      items: [],
      total: 330_000,
      status: "paid",
    });
    expect(order?.customerName).toBe("Chú hoàng lộc");
    const ticket = adaptRawTicket({
      id: "PH-1",
      date: "2026-11-16",
      createdAt: 1,
      status: "da_tra",
      model: "Samsung A04",
      price: 330_000,
      history: [{ at: 1794993204017, status: "da_tra" }],
      parts: [{ name: "Pin", cost: 170_000, sale: 330_000, productId: null }],
    });
    expect(ticket?.history).toEqual([{ at: 1794993204017, status: "da_tra" }]);
    const prod = adaptRawProduct({
      id: "p1",
      sku: "PK-KK",
      name: "King Kong",
      kind: "cuong_luc",
      cost: 5800,
      price: 70_000,
      qty: 1,
      status: "trong_kho",
      stickPrice: 70_000,
      guestPrice: 90_000,
    });
    expect(prod?.stickPrice).toBe(70_000);
    expect(prod?.guestPrice).toBe(90_000);
  });

  it("(B) đơn legacy + phiếu đã trả có dòng thu thật: chỉ 1 dòng thu 330k, vốn 170k 1 lần (ca Hoàng Lộc)", () => {
    const ticket = {
      id: "PH-HL",
      date: "2026-11-16",
      createdAt: 1,
      status: "da_tra",
      model: "Samsung A04",
      customerName: "Chú hoàng lộc",
      customerPhone: "",
      intake: "",
      note: "",
      partsNote: "",
      unlockPassword: "",
      conditionTags: [],
      accessories: [],
      parts: [{ name: "Pin", cost: 170_000, sale: 330_000, productId: null }],
      laborFee: 0,
      price: 330_000,
      warrantyMonths: 3,
      warrantyTest7: false,
      warrantyUntil: null,
      returnDate: "2026-11-16",
      paidAt: null,
      method: "tien_mat",
      linkedOrderId: "HQ-HL",
      rev: 1,
    } as unknown as RepairTicket;
    const order = {
      id: "HQ-HL",
      ref: "HQ-HL",
      date: "2026-11-16",
      createdAt: 1,
      customerName: "Chú hoàng lộc",
      customerPhone: "",
      items: [
        {
          productId: null,
          ticketId: "PH-HL",
          sku: "",
          name: "Pin",
          kind: "pin",
          price: 330_000,
          cost: 170_000,
          qty: 1,
          imei: "",
          color: "",
        },
      ],
      total: 330_000,
      method: "tien_mat",
      note: "",
      warrantyMonths: 3,
      touchWarranty: false,
      linkedTicketId: "PH-HL",
      status: "paid",
      rev: 1,
    } as unknown as Order;
    const cash = [
      {
        id: "cs-HL",
        kind: "thu",
        amount: 330_000,
        method: "tien_mat",
        note: "Phiếu sửa · Samsung A04",
        date: "2026-11-16",
        ticketId: "PH-HL",
        createdAt: 2,
      },
    ] as unknown as CashEntry[];
    const entries = buildJournalEntries([order], [ticket], cash).filter((e) => e.kind === "thu");
    expect(entries).toHaveLength(1); // cũ: 2 dòng (derived:order + cash phiếu)
    expect(entries[0].thu).toBe(330_000);
    expect(entries[0].cost).toBe(170_000);
    expect(entries[0].profit).toBe(160_000);
  });

  it("(B) trả trước 500k + đơn phần còn lại 1.2M (N5b): không trừ nhầm, tổng thu 1.7M vốn 700k", () => {
    const ticket = {
      id: "tk-nhung",
      date: "2026-12-04",
      createdAt: 1,
      status: "da_tra",
      model: "Iphone 12",
      customerName: "Khách Test",
      customerPhone: "0900000001",
      intake: "",
      note: "",
      partsNote: "",
      unlockPassword: "",
      conditionTags: [],
      accessories: [],
      parts: [{ name: "Linh kiện", cost: 700_000, sale: 1_700_000, productId: null }],
      laborFee: 0,
      price: 1_700_000,
      warrantyMonths: 0,
      warrantyTest7: false,
      warrantyUntil: null,
      returnDate: "2026-12-07",
      paidAt: null,
      method: "tien_mat",
      linkedOrderId: "ord-nhung",
      rev: 1,
    } as unknown as RepairTicket;
    const order = {
      id: "ord-nhung",
      ref: "DH-nhung",
      date: "2026-12-07",
      createdAt: 3,
      customerName: "Khách Test",
      customerPhone: "0900000001",
      items: [
        {
          productId: null,
          ticketId: "tk-nhung",
          sku: "",
          name: "Sửa chữa: Iphone 12",
          kind: "dich_vu",
          price: 1_200_000,
          cost: 494_118,
          qty: 1,
          imei: "",
          color: "",
        },
      ],
      total: 1_200_000,
      costBasisTotal: 1_200_000,
      method: "tien_mat",
      note: "",
      warrantyMonths: 0,
      touchWarranty: false,
      linkedTicketId: "tk-nhung",
      status: "paid",
      rev: 1,
    } as unknown as Order;
    const cash = [
      {
        id: "cs-pre",
        kind: "thu",
        amount: 500_000,
        method: "tien_mat",
        note: "Trả trước phiếu",
        date: "2026-12-04",
        ticketId: "tk-nhung",
        ticketPaymentId: "tp-0",
        createdAt: 1,
      },
      {
        id: "cs-ord",
        kind: "thu",
        amount: 1_200_000,
        method: "tien_mat",
        note: "Thu đơn DH-nhung",
        date: "2026-12-07",
        orderId: "ord-nhung",
        createdAt: 4,
      },
    ] as unknown as CashEntry[];
    const entries = buildJournalEntries([order], [ticket], cash).filter((e) => e.kind === "thu");
    expect(entries).toHaveLength(2);
    expect(entries.reduce((s, e) => s + e.thu, 0)).toBe(1_700_000);
    expect(entries.reduce((s, e) => s + (e.cost ?? 0), 0)).toBe(700_000);
    expect(entries.reduce((s, e) => s + (e.profit ?? 0), 0)).toBe(1_000_000);
  });
});
