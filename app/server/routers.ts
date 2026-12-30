import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { getSessionCookieName, getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { internalAdminProcedure, internalProcedure, publicProcedure, router } from "./_core/trpc";
import {
  addManualCashEntry,
  addOrderPayment,
  addTicketPayment,
  applyStoreBackup,
  cancelOrder,
  cancelTicket,
  checkoutOrder,
  createRepairTicket,
  saveBotCartDraft,
  cancelBotDraft,
  confirmBotTicketDraft,
  setProductImage,
  deleteOrder,
  deleteProduct,
  deleteRepairTicket,
  deleteManualCashEntry,
  exportStoreBackupPayload,
  filterStateForRole,
  filterPreviewForRole,
  listPreRestoreSnapshots,
  loadStoreState,
  previewStoreBackup,
  refundOrder,
  restoreFromSnapshotId,
  returnOrderItems,
  stripCostsFromOrder,
  stripCostsFromProduct,
  stripCostsFromTicket,
  unrefundOrder,
  updateOrderRefundDate,
  updateRepairTicket,
  updateRepairTicketStatus,
  updateStoreBank,
  upsertProduct,
} from "./tiemmay-store";
import { decodeOrDecryptHqBackupNode, encryptHqBackupNode } from "./backup-crypto-node";
import {
  BankOpenApiError,
  createPaymentRequest,
  getBankOpenApiStatus,
  getPaymentRequest,
  listTransactions,
  matchIncomingTransaction,
} from "./bankopenapi";
import { authenticateInternal, changeInternalCredentials, changeInternalUserRole, createInternalUser, createInitialInternalUsers, deleteInternalUser, getInternalUserCount, isAuthConfigured, issueInternalSession, LegacyServerUnreachableError, listInternalUsers, migrateLegacyAccount, revokeInternalSession, switchAccountByPin, AUTH_UNAVAILABLE_MESSAGE, WRONG_PIN_MESSAGE } from "./internal-auth";

const paymentMethodEnum = z.enum(["tien_mat", "chuyen_khoan"]);
const productKindEnum = z.enum([
  "may_iphone",
  "may_android",
  "pin",
  "linh_kien",
  "phu_kien",
  "cuong_luc",
  "sim",
  "dich_vu",
]);
const ticketStatusEnum = z.enum([
  "nhan_may",
  "dang_kiem_tra",
  "cho_linh_kien",
  "dang_sua",
  "sua_xong",
  "da_tra",
]);
const cashCategoryEnum = z.enum(["operating", "inventory_purchase", "capital", "other"]);

/** 1 máy trong phiếu nhiều máy (12/12, demo phiếu nhiều máy). */
const ticketPartSchema = z.object({
  id: z.string().optional(),
  name: z.string(),
  cost: z.number(),
  sale: z.number(),
  productId: z.string().nullable(),
  src: z.string().optional(),
});
const ticketMachineSchema = z.object({
  id: z.string().optional(),
  model: z.string(),
  imei: z.string().optional(),
  unlockPassword: z.string().optional(),
  intake: z.string().optional(),
  date: z.string().optional(),
  slipDate: z.string().optional(),
  parts: z.array(ticketPartSchema).optional(),
  laborFee: z.number().optional(),
  warrantyMonths: z.number().int().optional(),
  warrantyTest7: z.boolean().optional(),
  warrantyUntil: z.string().nullable().optional(),
});

export const appRouter = router({
  system: systemRouter,
  auth: router({
    setupStatus: publicProcedure.query(async () => {
      try {
        return { configured: isAuthConfigured(await getInternalUserCount()), unavailable: false };
      } catch (error) {
        console.error("[InternalAuth] Database is not ready", error);
        return { configured: false, unavailable: true };
      }
    }),
    setup: publicProcedure.input(z.object({
      admin: z.object({ username: z.string().min(3).max(64), displayName: z.string().min(1).max(120), password: z.string().min(8), pin: z.string().regex(/^\d{4}$/) }),
      sales: z.object({ username: z.string().min(3).max(64), displayName: z.string().min(1).max(120), password: z.string().min(8), pin: z.string().regex(/^\d{4}$/) }),
    })).mutation(async ({ input }) => {
      if (input.admin.username.trim().toLowerCase() === input.sales.username.trim().toLowerCase()) throw new Error("Usernames must be different");
      try {
        await createInitialInternalUsers([{ ...input.admin, username: input.admin.username.trim().toLowerCase(), role: "ADMIN" }, { ...input.sales, username: input.sales.username.trim().toLowerCase(), role: "SALES" }]);
      } catch (error) {
        console.error("[InternalAuth] Setup failed", error);
        // 11/12 (tao-tk-demo-1112): phân biệt "đã cấu hình rồi" với lỗi DB
        // thật. createInitialInternalUsers throw plain Error "Internal
        // authentication is already configured" khi máy chủ đã có tài khoản
        // (internal-auth.ts:59) — màn setup chỉ dùng cho máy chủ mới 0 tài
        // khoản, nên trên máy chủ đã cấu hình nút "Tạo tài khoản" không bao
        // giờ chạy được; trả câu tiếng Việt đúng sự thật (CONFLICT, y quy
        // ước toManageUsersError: tên đã tồn tại -> 409), không gán nhầm
        // thành lỗi DB/migration. Lỗi DB thật mới giữ câu migration.
        if (error instanceof Error && error.message === "Internal authentication is already configured") {
          throw new TRPCError({ code: "CONFLICT", message: "Tài khoản đã được tạo rồi. Bấm 'Đã có tài khoản, đăng nhập'." });
        }
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Cơ sở dữ liệu chưa sẵn sàng. Vui lòng chạy migration auth trên máy chủ." });
      }
      return { success: true } as const;
    }),
    login: publicProcedure.input(z.object({ username: z.string().min(1), password: z.string().min(1), pin: z.string().regex(/^\d{4}$/) })).mutation(async ({ input, ctx }) => {
      let account;
      try {
        account = await authenticateInternal(input.username.trim().toLowerCase(), input.password, input.pin);
      } catch (error) {
        console.error("[InternalAuth] Login query failed", error);
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Cơ sở dữ liệu auth chưa sẵn sàng trên máy chủ." });
      }
      if (!account) throw new Error("Tên đăng nhập, mật khẩu hoặc PIN không đúng");
      const token = await issueInternalSession(account.id);
      return { token, user: { id: account.id, username: account.username, displayName: account.displayName, role: account.role } };
    }),
    // Chuyển tài khoản cũ (máy chủ cũ) qua máy chủ mới (08/12): xác minh
    // mật khẩu cũ server-to-server rồi INSERT role ADMIN bằng hash chuẩn
    // mới. Public (chưa đăng nhập mới chuyển được) nhưng không liệt kê
    // tài khoản: sai mật khẩu cũ -> 1 câu chung; username đã tồn tại -> từ chối.
    migrateLegacy: publicProcedure.input(z.object({ username: z.string().min(3).max(64), password: z.string().min(1), pin: z.string().regex(/^\d{4}$/) })).mutation(async ({ input }) => {
      try {
        return await migrateLegacyAccount(input);
      } catch (error) {
        if (error instanceof LegacyServerUnreachableError) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: error.message });
        console.error("[InternalAuth] Migrate legacy failed", error);
        throw new Error(error instanceof Error ? error.message : "Không thể chuyển tài khoản cũ");
      }
    }),
    // Đổi tài khoản bằng PIN (08/12, đợt VC17): cần ĐANG đăng nhập 1 tài
    // khoản hợp lệ (internalProcedure) rồi mới được đổi — PIN 4 số của
    // tài khoản đích kiểm tra qua server, đúng thì cấp token mới cho tài
    // khoản đích. Không mật khẩu, không liệt kê tài khoản.
    switchByPin: internalProcedure.input(z.object({ username: z.string().min(1), pin: z.string().regex(/^\d{4}$/) })).mutation(async ({ input }) => {
      try {
        return await switchAccountByPin(input);
      } catch (error) {
        // Đúng mã lỗi (fix PIN 5xx 18/12): PIN sai thật -> 401
        // UNAUTHORIZED + câu chung (client đếm fail/khóa 30s); DB/máy
        // chủ hỏng -> 500 + câu kết nối tiếng Việt, không lộ câu thô
        // (trước đây cả hai đều plain Error -> 500, client đếm oan).
        if (error instanceof Error && error.message === WRONG_PIN_MESSAGE) {
          throw new TRPCError({ code: "UNAUTHORIZED", message: WRONG_PIN_MESSAGE });
        }
        console.error("[InternalAuth] Switch account failed", error);
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Không kết nối được máy chủ, thử lại" });
      }
    }),
    me: publicProcedure.query(async ({ ctx }) => {
      if (ctx.internalAuthUnavailable) {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: AUTH_UNAVAILABLE_MESSAGE });
      }
      if (ctx.internalUser) return ctx.internalUser;
      return ctx.user;
    }),
    // Kiểm phiên lúc mở app (30/12): DB/máy chủ lỗi -> 500 tiếng Việt
    // (client keep-local + Thử lại), chỉ token hết hạn/thu hồi thật
    // mới trả null để client xóa phiên.
    meLocal: publicProcedure.query(async ({ ctx }) => {
      if (ctx.internalAuthUnavailable) {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: AUTH_UNAVAILABLE_MESSAGE });
      }
      return ctx.internalUser;
    }),
    logout: publicProcedure.mutation(async ({ ctx }) => {
      const authHeader = ctx.req.headers.authorization || ctx.req.headers.Authorization;
      const token = typeof authHeader === "string" && authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;
      await revokeInternalSession(token);
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(getSessionCookieName(ctx.req), {
        ...cookieOptions,
        maxAge: -1,
      });
      return { success: true } as const;
    }),
    changeCredentials: internalProcedure.input(z.object({
      currentPassword: z.string(),
      currentPin: z.string().regex(/^\d{4}$/),
      password: z.string().min(8).optional(),
      pin: z.string().regex(/^\d{4}$/).optional(),
    })).mutation(async ({ ctx, input }) => {
      if (!ctx.internalUser) throw new Error("Internal login required");
      const ok = await changeInternalCredentials(ctx.internalUser.id, input.currentPassword, input.currentPin, input.password, input.pin);
      if (!ok) throw new Error("Thông tin hiện tại không đúng");
      return { success: true } as const;
    }),
    // Quản lý tài khoản trong app (08/12, đợt tạo tài khoản + đổi vai trò)
    // — tương đương AccountPage app cũ (GET/POST/DELETE /api/users).
    // Chỉ ADMIN (internalAdminProcedure -> FORBIDDEN với SALES, kể cả
    // gọi thẳng qua HTTP). Response chỉ có trường công khai, không hash.
    listUsers: internalAdminProcedure.query(async () => listInternalUsers()),
    createUser: internalAdminProcedure.input(z.object({
      username: z.string().min(3).max(64),
      displayName: z.string().min(1).max(120),
      password: z.string().min(8),
      pin: z.string().regex(/^\d{4}$/),
      role: z.enum(["ADMIN", "SALES"]),
    })).mutation(async ({ input }) => {
      try {
        return await createInternalUser(input);
      } catch (error) {
        throw toManageUsersError(error);
      }
    }),
    changeRole: internalAdminProcedure.input(z.object({
      userId: z.number().int().positive(),
      role: z.enum(["ADMIN", "SALES"]),
    })).mutation(async ({ ctx, input }) => {
      try {
        return await changeInternalUserRole(input.userId, input.role, ctx.internalUser.id);
      } catch (error) {
        throw toManageUsersError(error);
      }
    }),
    deleteUser: internalAdminProcedure.input(z.object({
      userId: z.number().int().positive(),
    })).mutation(async ({ ctx, input }) => {
      try {
        return await deleteInternalUser(input.userId, ctx.internalUser.id);
      } catch (error) {
        throw toManageUsersError(error);
      }
    }),
  }),

  tiemmay: router({
    getState: internalProcedure.query(async ({ ctx }) => {
      const state = await loadStoreState();
      return filterStateForRole(state, ctx.internalUser?.role);
    }),

    checkout: internalProcedure
      .input(
        z.object({
          items: z.array(
            z.object({
              productId: z.string().nullable().optional(),
              ticketId: z.string().nullable().optional(),
              name: z.string().optional(),
              price: z.number().optional(),
              cost: z.number().optional(),
              qty: z.number().int().positive(),
              warrantyId: z.string().optional(),
            }),
          ),
          customerName: z.string().optional(),
          customerPhone: z.string().optional(),
          method: paymentMethodEnum,
          note: z.string().optional(),
          date: z.string().optional(),
          discountMode: z.enum(["money", "percent"]).optional(),
          discountInput: z.number().optional(),
          paidAmount: z.number().optional(),
          dueDate: z.string().nullable().optional(),
          // L1 (13/12, N1): khóa chống checkout trùng do client sinh mỗi lần bấm.
          idempotencyKey: z.string().max(128).optional(),
          botDraftId: z.string().max(128).optional(),
        }),
      )
      .mutation(async ({ ctx, input }) => {
        const res = await checkoutOrder({ ...input, operator: ctx.internalUser?.username });
        return { ...res, state: filterStateForRole(res.state, ctx.internalUser?.role), order: stripCostsFromOrder(res.order, ctx.internalUser?.role) };
      }),

    addOrderPayment: internalProcedure
      .input(
        z.object({
          orderId: z.string().min(1),
          amount: z.number().positive(),
          method: paymentMethodEnum,
          date: z.string().optional(),
          note: z.string().optional(),
          // v6: ghi chú điều chỉnh riêng — bắt buộc khi thu vượt nợ (chỉ ADMIN).
          adjustmentNote: z.string().optional(),
          // L1 (09/12): khóa chống thu trùng do client sinh mỗi lần bấm.
          idempotencyKey: z.string().optional(),
        }),
      )
      .mutation(async ({ ctx, input }) => {
        const res = await addOrderPayment({
          ...input,
          isAdmin: ctx.internalUser?.role === "ADMIN",
        });
        return { ...res, state: filterStateForRole(res.state, ctx.internalUser?.role), order: stripCostsFromOrder(res.order, ctx.internalUser?.role) };
      }),

    // 30/12 anh chốt phân quyền: ADMIN sửa công nợ/xác nhận thanh
    // toán/hoàn tiền/hủy phiếu/khôi phục/xóa mềm sau xác nhận; SALES
    // tạo đơn/ghi nhận tiền khách trả thật/xem công nợ, không xóa nợ,
    // không sửa lịch sử thanh toán, không xóa dữ liệu gốc.
    cancelOrder: internalAdminProcedure
      .input(
        z.object({
          orderId: z.string().min(1),
          reason: z.string().optional(),
        }),
      )
      .mutation(async ({ input }) => cancelOrder(input)),

    // LK3 (07/12) — xóa hẳn đơn ghi nhầm (đơn + dòng tiền của đơn biến
    // mất; phiếu liên kết sống tiếp, gỡ link). 30/12 anh chốt phân
    // quyền mới, thay luật cũ cả 2 scope: SALES KHÔNG xóa nợ/lịch sử/
    // dữ liệu gốc — chỉ ADMIN xóa mềm/xóa hẳn sau xác nhận ở UI.
    deleteOrder: internalAdminProcedure
      .input(
        z.object({
          orderId: z.string().min(1),
        }),
      )
      .mutation(async ({ ctx, input }) => {
        const res = await deleteOrder(input, ctx.internalUser?.role);
        return { ...res, state: filterStateForRole(res.state, ctx.internalUser?.role) };
      }),

    refundOrder: internalAdminProcedure
      .input(
        z.object({
          orderId: z.string().min(1),
          amount: z.number().positive(),
          method: paymentMethodEnum,
          date: z.string().optional(),
          note: z.string().optional(),
          // v6: loại hoàn — "cash" (không trả hàng) hoặc "return" (gắn hàng trả).
          kind: z.enum(["cash", "return"]).optional(),
          linkedReturnedItemId: z.string().nullable().optional(),
          reason: z.string().optional(),
          // L1 vòng 2 (10/12): khóa chống hoàn trùng do client sinh mỗi lần bấm.
          idempotencyKey: z.string().optional(),
        }),
      )
      .mutation(async ({ ctx, input }) => {
        const res = await refundOrder({ ...input, operator: ctx.internalUser?.displayName || ctx.internalUser?.username });
        return { ...res, state: filterStateForRole(res.state, ctx.internalUser?.role), order: stripCostsFromOrder(res.order, ctx.internalUser?.role) };
      }),

    // v6: trả hàng 1 phần (ADMIN) — giảm tổng phải thu + hoàn kho + RefundEvent kind="return".
    returnOrderItems: internalAdminProcedure
      .input(
        z.object({
          orderId: z.string().min(1),
          returnedAmount: z.number().positive(),
          refundAmount: z.number().nonnegative().optional(),
          method: paymentMethodEnum.optional(),
          reason: z.string().optional(),
          items: z.array(z.object({ productId: z.string().min(1), qty: z.number().int().positive() })).optional(),
          // L1 vòng 2 (10/12): khóa chống hoàn trùng (phần hoàn kèm) do client sinh mỗi lần bấm.
          idempotencyKey: z.string().optional(),
        }),
      )
      .mutation(async ({ ctx, input }) => {
        const res = await returnOrderItems({ ...input, operator: ctx.internalUser?.displayName || ctx.internalUser?.username });
        return { ...res, state: filterStateForRole(res.state, ctx.internalUser?.role), order: stripCostsFromOrder(res.order, ctx.internalUser?.role) };
      }),

    unrefundOrder: internalAdminProcedure
      .input(
        z.object({
          orderId: z.string().min(1),
          expectedRev: z.number().int().optional(),
        }),
      )
      .mutation(async ({ input }) => unrefundOrder(input)),

    // SỬA NGÀY HOÀN CỦA ĐƠN ĐÃ HOÀN ĐỦ (VC32, 10/12/2026 — phương án 1 anh
    // chốt 15:02 10/12). Mutation ADMIN update-by-id duy nhất sửa được ngày
    // hoàn: đổi nguyên tử `order.refundDate` + `cash.date` của dòng chi hoàn
    // sang ngày hoàn thật; KHÔNG đổi originDate/amount/status/
    // totalCollected/refundAmount/refundCashId, không xóa event/dòng tiền.
    // Chỉ ADMIN (internalAdminProcedure → SALES 403 FORBIDDEN, không thấy
    // endpoint); state + đơn trả về lọc vốn như các mutation khác.
    updateOrderRefundDate: internalAdminProcedure
      .input(
        z.object({
          orderId: z.string().min(1),
          cashRowId: z.string().min(1),
          newRefundDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          expectedRev: z.number().int().optional(),
          reason: z.string().trim().min(1).max(500),
          requestId: z.string().trim().min(1).max(128),
        }),
      )
      .mutation(async ({ ctx, input }) => {
        const res = await updateOrderRefundDate({
          ...input,
          actorId: String(ctx.internalUser?.id ?? ctx.internalUser?.username ?? "admin"),
        });
        return { ...res, state: filterStateForRole(res.state, ctx.internalUser?.role), order: stripCostsFromOrder(res.order, ctx.internalUser?.role) };
      }),

    // Quyền cũ POST /api/tickets (server.js:3358): cả 2 scope đều được
    // tạo phiếu. State + phiếu trả về lọc vốn theo luật cũ viewTicket.
    createTicket: internalProcedure
      .input(
        z.object({
          model: z.string().min(1).optional(),
          imei: z.string().optional(),
          color: z.string().optional(),
          customerName: z.string().optional(),
          customerPhone: z.string().optional(),
          intake: z.string().optional(),
          note: z.string().optional(),
          unlockPassword: z.string().optional(),
          conditionTags: z.array(z.string()).optional(),
          accessories: z.array(z.string()).optional(),
          repairDirection: z.string().optional(),
          parts: z.array(ticketPartSchema).optional(),
          laborFee: z.number().optional(),
          price: z.number().optional(),
          discount: z.number().int().nonnegative().optional(),
          warrantyMonths: z.number().int().optional(),
          warrantyTest7: z.boolean().optional(),
          expectedReturnDate: z.string().nullable().optional(),
          date: z.string().optional(),
          // 12/12 phiếu nhiều máy: có machines thì model legacy không bắt buộc.
          machines: z.array(ticketMachineSchema).optional(),
        }),
      )
      .mutation(async ({ ctx, input }) => {
        const res = await createRepairTicket({ ...input, actorRole: ctx.internalUser?.role });
        return { ...res, state: filterStateForRole(res.state, ctx.internalUser?.role), ticket: stripCostsFromTicket(res.ticket, ctx.internalUser?.role) };
      }),

    // Nháp giỏ Bot riêng (26/12): Bot riêng gọi qua API; server kiểm giá/tồn,
    // ghi dataset chung để Windows/APK nhận diện. Chưa trừ kho/ghi quỹ.
    saveBotCartDraft: internalProcedure
      .input(z.object({
        draftId: z.string().max(128).optional(),
        idempotencyKey: z.string().min(1).max(128),
        items: z.array(z.object({
          productId: z.string().min(1),
          sku: z.string().max(64).optional(),
          qty: z.number().int().positive(),
        })).min(1),
      }))
      .mutation(async ({ ctx, input }) => {
        const res = await saveBotCartDraft(input);
        return { ...res, state: filterStateForRole(res.state, ctx.internalUser?.role) };
      }),

    // Yêu cầu khách từ app Bot riêng (26/12): nhân viên xác nhận phiếu
    // nháp mới lưu phiếu thật (một lần, bấm đúp trả phiếu cũ); bỏ qua
    // nháp chỉ đổi trạng thái, không xóa lịch sử/dữ liệu cũ.
    confirmBotTicketDraft: internalProcedure
      .input(z.object({ draftId: z.string().min(1).max(128) }))
      .mutation(async ({ ctx, input }) => {
        const res = await confirmBotTicketDraft(input);
        return { ...res, state: filterStateForRole(res.state, ctx.internalUser?.role), ticket: stripCostsFromTicket(res.ticket, ctx.internalUser?.role) };
      }),

    cancelBotDraft: internalProcedure
      .input(z.object({ draftId: z.string().min(1).max(128), kind: z.enum(["order", "ticket"]) }))
      .mutation(async ({ ctx, input }) => {
        const res = await cancelBotDraft(input);
        return { state: filterStateForRole(res.state, ctx.internalUser?.role) };
      }),

    // Ảnh sản phẩm anh tự chụp/chọn (26/12): chỉ ADMIN gắn/thay/xóa đúng
    // SKU; server kiểm magic bytes/mime/kích thước/dung lượng + audit.
    setProductImage: internalAdminProcedure
      .input(z.object({
        productId: z.string().min(1).max(128),
        image: z.object({
          mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
          dataBase64: z.string().min(1).max(2_100_000),
        }).nullable(),
      }))
      .mutation(async ({ ctx, input }) => {
        const res = await setProductImage({ ...input, actor: ctx.internalUser?.username ?? "admin" });
        return { state: filterStateForRole(res.state, ctx.internalUser?.role), product: stripCostsFromProduct(res.product, ctx.internalUser?.role) };
      }),

    // Quyền cũ PATCH /api/tickets/:id (server.js:3362): cả 2 scope đều
    // được sửa phiếu.
    updateTicket: internalProcedure
      .input(
        z.object({
          ticketId: z.string().min(1),
          model: z.string().min(1).optional(),
          imei: z.string().optional(),
          color: z.string().optional(),
          customerName: z.string().optional(),
          customerPhone: z.string().optional(),
          intake: z.string().optional(),
          note: z.string().optional(),
          unlockPassword: z.string().optional(),
          parts: z.array(ticketPartSchema).optional(),
          laborFee: z.number().optional(),
          price: z.number().optional(),
          discount: z.number().int().nonnegative().optional(),
          warrantyMonths: z.number().int().optional(),
          warrantyTest7: z.boolean().optional(),
          date: z.string().optional(),
          // 12/12 phiếu nhiều máy.
          machines: z.array(ticketMachineSchema).optional(),
          expectedRev: z.number().int().optional(),
        }),
      )
      .mutation(async ({ ctx, input }) => {
        const res = await updateRepairTicket({ ...input, actorRole: ctx.internalUser?.role });
        return { ...res, state: filterStateForRole(res.state, ctx.internalUser?.role), ticket: stripCostsFromTicket(res.ticket, ctx.internalUser?.role) };
      }),

    // 22/12 vòng 2: chỉ đổi trạng thái xử lý thường. Trả máy + thu tiền
    // chỉ qua checkout giỏ Bán nhanh — schema không còn trường tiền, và
    // server chặn status da_tra bằng lỗi tiếng Việt (client cũ chưa cập
    // nhật gọi vào vẫn bị chặn rõ, không ghi tiền ngoài giỏ).
    updateTicketStatus: internalProcedure
      .input(
        z.object({
          ticketId: z.string().min(1),
          status: ticketStatusEnum,
          idempotencyKey: z.string().max(128).optional(),
        }),
      )
      .mutation(async ({ ctx, input }) => {
        const res = await updateRepairTicketStatus({ ...input, operator: ctx.internalUser?.username });
        return { ...res, state: filterStateForRole(res.state, ctx.internalUser?.role), ticket: stripCostsFromTicket(res.ticket, ctx.internalUser?.role) };
      }),

    // Thu nợ 3 màn (08/12): mở cho SALES thu nợ phiếu ĐÃ TRẢ MÁY (luật chặn
    // trả trước nằm trong addTicketPayment theo actorRole). State + phiếu
    // trả về lọc vốn cho SALES như checkout/addOrderPayment.
    addTicketPayment: internalProcedure
      .input(
        z.object({
          ticketId: z.string().min(1),
          amount: z.number().positive(),
          method: paymentMethodEnum,
          date: z.string().optional(),
          note: z.string().optional(),
          // L1 (13/12, N2): khóa chống thu trùng do client sinh mỗi lần mở modal.
          idempotencyKey: z.string().max(128).optional(),
        }),
      )
      .mutation(async ({ ctx, input }) => {
        const res = await addTicketPayment({ ...input, operator: ctx.internalUser?.username }, ctx.internalUser?.role);
        return { ...res, state: filterStateForRole(res.state, ctx.internalUser?.role), ticket: stripCostsFromTicket(res.ticket, ctx.internalUser?.role) };
      }),

    // 30/12 anh chốt: SALES không xóa phiếu (kể cả phiếu chưa thu) —
    // chỉ ADMIN xóa sau xác nhận; phiếu đã có tiền vẫn chặn xóa cứng
    // trong deleteRepairTicket (dùng Hủy phiếu + Hoàn tiền).
    deleteTicket: internalAdminProcedure
      .input(z.object({ ticketId: z.string().min(1) }))
      .mutation(async ({ ctx, input }) => {
        const res = await deleteRepairTicket({ ticketId: input.ticketId }, ctx.internalUser?.role);
        return { ...res, state: filterStateForRole(res.state, ctx.internalUser?.role) };
      }),

    // Hủy phiếu kèm hoàn tiền là đường mới sau 0749 (checkpoint hủy
    // phiếu 05/12), server cũ không có endpoint tương đương → GIỮ
    // ADMIN-only. Đường hủy kiểu cũ của nhân viên là Xóa phiếu ở trên.
    cancelTicket: internalAdminProcedure
      .input(
        z.object({
          ticketId: z.string().min(1),
          refundAmount: z.number().int().min(0).optional(),
          method: paymentMethodEnum.optional(),
          reason: z.string().trim().min(1),
          date: z.string().optional(),
        }),
      )
      .mutation(async ({ input, ctx }) =>
        cancelTicket({ ...input, actor: ctx.internalUser?.displayName || ctx.internalUser?.username || "admin" }),
      ),

    // Quyền cũ POST/PATCH/DELETE /api/products (server.js:3259-3314):
    // tạo + xóa + sửa đủ trường chỉ app Kho; scope ban chỉ được sửa GIÁ
    // KHÁCH (lược mọi trường khác trước khi ghi) — luật lược nằm trong
    // upsertProduct theo actorRole, router chỉ truyền role. Tạo mới khi
    // không có id vẫn chỉ ADMIN (store chặn).
    upsertProduct: internalProcedure
      .input(
        z.object({
          id: z.string().optional(),
          name: z.string().min(1),
          kind: productKindEnum,
          sku: z.string().optional(),
          model: z.string().optional(),
          brand: z.string().optional(),
          color: z.string().optional(),
          imei: z.string().optional(),
          // Sửa V1 (08/12, CHK-V1-01): nhận `type` cường lực để sửa tay/backfill.
          type: z.string().optional(),
          cost: z.number().min(0),
          price: z.number().min(0),
          qty: z.number().int().min(0),
          note: z.string().optional(),
          expectedRev: z.number().int().optional(),
        }),
      )
      .mutation(async ({ ctx, input }) => {
        const res = await upsertProduct(input, ctx.internalUser?.role);
        return { ...res, state: filterStateForRole(res.state, ctx.internalUser?.role), product: stripCostsFromProduct(res.product, ctx.internalUser?.role) };
      }),

    // Xóa hẳn món hàng (08/12, đợt xóa món test "TEST SP SALES 0812").
    // Quyền cũ DELETE /api/products/:id (server.js:3292-3314): chỉ app
    // Kho (requireKho) -> ở app mới là ADMIN-only (internalAdminProcedure
    // -> SALES 403 FORBIDDEN); không tìm thấy món -> 404 NOT_FOUND.
    // KHÔNG chặn món còn trong đơn/phiếu sống — luật cũ quyết vậy (Nhẹ
    // 20, 23/11): đơn/phiếu giữ snapshot nên xóa món không mất dữ liệu;
    // chặn cứng từng vỡ 2 luồng thật (P0 #12, Nhẹ 16). Luật chặn nằm
    // trong deleteProduct theo actorRole, router chỉ truyền role.
    deleteProduct: internalAdminProcedure
      .input(z.object({ productId: z.string().min(1) }))
      .mutation(async ({ ctx, input }) => {
        const res = await deleteProduct(input, ctx.internalUser?.role);
        return { ...res, state: filterStateForRole(res.state, ctx.internalUser?.role) };
      }),

    // 30/12 anh chốt: dòng quỹ tay là lịch sử quỹ — SALES chỉ ghi nhận
    // tiền khách trả thật qua đơn/phiếu (addOrderPayment/
    // addTicketPayment/checkout), không ghi/xóa dòng quỹ tay. Chỉ
    // ADMIN; dòng gắn đơn/phiếu vẫn chặn xóa tay trong store.
    addManualCash: internalAdminProcedure
      .input(
        z.object({
          kind: z.enum(["thu", "chi"]),
          amount: z.number().positive(),
          method: paymentMethodEnum,
          category: cashCategoryEnum,
          note: z.string(),
          date: z.string().optional(),
        }),
      )
      .mutation(async ({ ctx, input }) => {
        const res = await addManualCashEntry(input, ctx.internalUser?.role);
        return { ...res, state: filterStateForRole(res.state, ctx.internalUser?.role) };
      }),

    deleteManualCash: internalAdminProcedure
      .input(z.object({ cashId: z.string().min(1) }))
      .mutation(async ({ ctx, input }) => {
        const next = await deleteManualCashEntry(input.cashId, ctx.internalUser?.role);
        return filterStateForRole(next, ctx.internalUser?.role);
      }),

    // STK nhận chuyển khoản (14/12): chỉ ADMIN sửa dataset.bank; SALES
    // gọi thẳng API bị FORBIDDEN. Validate + lỗi tiếng Việt ở store.
    updateBank: internalAdminProcedure
      .input(
        z.object({
          bin: z.string().min(1).max(16),
          account: z.string().min(1).max(32),
          name: z.string().min(1).max(120),
        }),
      )
      .mutation(async ({ ctx, input }) => {
        const res = await updateStoreBank(input);
        return { ...res, state: filterStateForRole(res.state, ctx.internalUser?.role) };
      }),

    // =========================================================================
    // SAO LƯU & KHÔI PHỤC (.HQBAK MÃ HÓA + JSON) + ĐỐI CHIẾU + SNAPSHOT HOÀN TÁC
    // =========================================================================
    // Quyền cũ GET /api/backup (server.js:3525): cả 2 scope đều
    // xuất được sao lưu, file của scope ban đã lược vốn + ghi scope
    // "ban" — luật lọc nằm trong exportStoreBackupPayload theo role.
    // Xem trước (09/12, preview-sales-0812, V-1 đợt quyền-cũ): mở cho
    // SALES như luật cũ (server.js:3603 /api/restore/preview chỉ auth,
    // trả số đếm) — preview mới trả thêm số tài chính nên lọc qua
    // filterPreviewForRole (ẩn lời/vốn/tồn, giữ số đếm + tiền thu).
    // Khôi phục GIỮ ADMIN-only như cũ (server.js:3623-3662 requireKhoRole).
    exportBackup: internalProcedure
      .input(
        z.object({
          password: z.string().optional(),
        }),
      )
      .mutation(async ({ ctx, input }) => {
        const payload = await exportStoreBackupPayload(ctx.internalUser?.role);
        if (input.password && input.password.trim().length > 0) {
          const encrypted = encryptHqBackupNode(payload, input.password);
          return {
            encrypted: true,
            filename: `sao-luu-${payload.exportedAt.slice(0, 10)}.hqbak`,
            content: JSON.stringify(encrypted),
            exportedAt: payload.exportedAt,
          };
        }
        return {
          encrypted: false,
          filename: `sao-luu-${payload.exportedAt.slice(0, 10)}.json`,
          content: JSON.stringify(payload, null, 2),
          exportedAt: payload.exportedAt,
        };
      }),

    previewBackup: internalProcedure
      .input(
        z.object({
          rawText: z.string().min(2),
          password: z.string().optional(),
        }),
      )
      .mutation(async ({ ctx, input }) => {
        const payload = decodeOrDecryptHqBackupNode(input.rawText, input.password);
        const preview = await previewStoreBackup(payload);
        return filterPreviewForRole(preview, ctx.internalUser?.role);
      }),

    applyBackup: internalAdminProcedure
      .input(
        z.object({
          rawText: z.string().min(2),
          password: z.string().optional(),
          mode: z.enum(["merge_safe", "replace"]).default("merge_safe"),
          forceReplace: z.boolean().optional(),
        }),
      )
      .mutation(async ({ input }) => {
        const payload = decodeOrDecryptHqBackupNode(input.rawText, input.password);
        return applyStoreBackup({
          payload,
          mode: input.mode,
          forceReplace: input.forceReplace,
        });
      }),

    listSnapshots: internalAdminProcedure.query(async () => listPreRestoreSnapshots()),

    restoreSnapshot: internalAdminProcedure
      .input(z.object({ snapshotId: z.string().min(1) }))
      .mutation(async ({ input }) => restoreFromSnapshotId(input.snapshotId)),
  }),

  // Bank Open API (bankopenapi.com) — VietQR + đối soát, chạy trên máy chủ
  // Tiệm Máy bên mình (repo-new). Key đọc từ process.env.BANKOPENAPI_API_KEY
  // trong server/bankopenapi.ts, không hardcode, không log, không trả client.
  // Chỉ internalProcedure (đăng nhập nội bộ) mới gọi được.
  bank: router({
    // Trạng thái cấu hình (an toàn cho client: không chứa key, số TK chỉ 4 số cuối).
    status: internalProcedure.query(() => getBankOpenApiStatus()),

    // Tạo mã VietQR cho 1 đơn / phiếu / khoản thu nợ.
    createPaymentQr: internalProcedure
      .input(
        z.object({
          amount: z.number().int().positive(),
          ref: z.string().min(1).max(64),
          description: z.string().max(200).optional(),
          kind: z.enum(["order", "ticket", "debt"]).default("order"),
        }),
      )
      .mutation(async ({ input }) => {
        try {
          return await createPaymentRequest(input);
        } catch (e) {
          throw toBankTrpcError(e);
        }
      }),

    // Kiểm tra tiền đã về chưa cho 1 yêu cầu thanh toán (đối soát 1 đơn).
    checkPayment: internalProcedure
      .input(z.object({ paymentRequestId: z.string().min(1) }))
      .query(async ({ input }) => {
        try {
          return await getPaymentRequest(input.paymentRequestId);
        } catch (e) {
          throw toBankTrpcError(e);
        }
      }),

    // Lịch sử giao dịch trên tài khoản đã liên kết (lọc theo khoảng thời gian / loại).
    listTransactions: internalProcedure
      .input(
        z.object({
          from: z.string().optional(),
          to: z.string().optional(),
          type: z.enum(["in", "out"]).optional(),
          limit: z.number().int().min(1).max(100).default(50),
        }),
      )
      .query(async ({ input }) => {
        try {
          return await listTransactions(input);
        } catch (e) {
          throw toBankTrpcError(e);
        }
      }),

    // Đối soát 1 khoản thu: có giao dịch tiền vào khớp số tiền + mã CK không?
    matchPayment: internalProcedure
      .input(
        z.object({
          amount: z.number().int().positive(),
          code: z.string().optional(),
          paymentRequestId: z.string().optional(),
          from: z.string().optional(),
          to: z.string().optional(),
        }),
      )
      .query(async ({ input }) => {
        try {
          return await matchIncomingTransaction(input);
        } catch (e) {
          throw toBankTrpcError(e);
        }
      }),
  }),
});

function toManageUsersError(e: unknown): TRPCError {
  const message = e instanceof Error ? e.message : "Không thể quản lý tài khoản";
  if (message === "Tên đăng nhập đã tồn tại") return new TRPCError({ code: "CONFLICT", message });
  if (message === "Không tìm thấy tài khoản") return new TRPCError({ code: "NOT_FOUND", message });
  return new TRPCError({ code: "BAD_REQUEST", message });
}

function toBankTrpcError(e: unknown): TRPCError {
  if (e instanceof BankOpenApiError) {
    const code =
      e.code === "NOT_CONFIGURED"
        ? "PRECONDITION_FAILED"
        : e.code === "UNAUTHORIZED"
          ? "UNAUTHORIZED"
          : e.code === "FORBIDDEN"
            ? "FORBIDDEN"
            : e.code === "NOT_FOUND"
              ? "NOT_FOUND"
              : e.code === "RATE_LIMITED"
                ? "TOO_MANY_REQUESTS"
                : e.code === "INVALID_AMOUNT" || e.code === "INVALID_REF" || e.code === "INVALID_ID"
                  ? "BAD_REQUEST"
                  : "INTERNAL_SERVER_ERROR";
    return new TRPCError({ code, message: e.message });
  }
  return new TRPCError({
    code: "INTERNAL_SERVER_ERROR",
    message: "Lỗi không xác định khi gọi Bank Open API — thử lại sau.",
  });
}

export type AppRouter = typeof appRouter;
