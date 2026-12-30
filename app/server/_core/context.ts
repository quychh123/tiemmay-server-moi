import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import type { User } from "../../drizzle/schema";
import { sdk } from "./sdk";
import { AuthUnavailableError, getInternalPrincipal, type InternalPrincipal } from "../internal-auth";

export type TrpcContext = {
  req: CreateExpressContextOptions["req"];
  res: CreateExpressContextOptions["res"];
  user: User | null;
  internalUser?: InternalPrincipal | null;
  /** DB/máy chủ lỗi lúc kiểm phiên: phân biệt với token hết hạn thật
   *  (internalUser=null). meLocal/internalProcedure phải trả lỗi
   *  máy chủ tiếng Việt để client giữ phiên, không xóa oan. */
  internalAuthUnavailable?: boolean;
};

export async function createContext(opts: CreateExpressContextOptions): Promise<TrpcContext> {
  let user: User | null = null;
  let internalUser: InternalPrincipal | null = null;
  let internalAuthUnavailable = false;

  try {
    const authHeader = opts.req.headers.authorization || opts.req.headers.Authorization;
    const bearer = typeof authHeader === "string" && authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;
    internalUser = await getInternalPrincipal(bearer);
    if (!internalUser) user = await sdk.authenticateRequest(opts.req);
  } catch (error) {
    if (error instanceof AuthUnavailableError) {
      // DB/server lỗi: ghi cờ, KHÔNG coi là hết hạn. Public procedure
      // không liên quan phiên (setupStatus/health) vẫn chạy; meLocal +
      // internalProcedure đọc cờ này để trả 500 tiếng Việt giữ phiên.
      internalAuthUnavailable = true;
    }
    // Authentication is optional for public procedures.
    user = null;
  }

  return {
    req: opts.req,
    res: opts.res,
    user,
    internalUser,
    internalAuthUnavailable,
  };
}
