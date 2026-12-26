import { NOT_ADMIN_ERR_MSG, UNAUTHED_ERR_MSG } from "../../shared/const.js";
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import type { TrpcContext } from "./context";

const t = initTRPC.context<TrpcContext>().create({
  transformer: superjson,
});

export const router = t.router;
export const publicProcedure = t.procedure;

const requireUser = t.middleware(async (opts) => {
  const { ctx, next } = opts;

  if (!ctx.user) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  }

  return next({
    ctx: {
      ...ctx,
      user: ctx.user,
    },
  });
});

export const protectedProcedure = t.procedure.use(requireUser);

const requireInternal = t.middleware(async ({ ctx, next }) => {
  if (!ctx.internalUser) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "Anh/chị đăng nhập lại để tiếp tục." });
  }
  return next({ ctx: { ...ctx, internalUser: ctx.internalUser } });
});

export const internalProcedure = t.procedure.use(requireInternal);

export const internalAdminProcedure = internalProcedure.use(
  t.middleware(async ({ ctx, next }) => {
    if (ctx.internalUser?.role !== "ADMIN") {
      throw new TRPCError({ code: "FORBIDDEN", message: "Chỉ tài khoản ADMIN mới làm được việc này." });
    }
    return next({ ctx: { ...ctx, internalUser: ctx.internalUser } });
  }),
);

export const adminProcedure = t.procedure.use(
  t.middleware(async (opts) => {
    const { ctx, next } = opts;

    if (!ctx.user || ctx.user.role !== "admin") {
      throw new TRPCError({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
    }

    return next({
      ctx: {
        ...ctx,
        user: ctx.user,
      },
    });
  }),
);
