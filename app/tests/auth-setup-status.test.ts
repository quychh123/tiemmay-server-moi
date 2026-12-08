import { describe, expect, it } from "vitest";
import { isAuthConfigured } from "../server/internal-auth";

// Lỗi 08/12: setupStatus dùng count === 2 nên khi có tài khoản thứ 3
// (tài khoản riêng của anh chủ) thì cổng đăng nhập lật về màn khởi tạo
// và không còn nút Đăng nhập, dù đăng nhập API vẫn chạy.
describe("isAuthConfigured", () => {
  it("chua co tai khoan -> chua thiet lap", () => {
    expect(isAuthConfigured(0)).toBe(false);
  });
  it("1 tai khoan -> chua thiet lap", () => {
    expect(isAuthConfigured(1)).toBe(false);
  });
  it("dung 2 tai khoan (ADMIN + SALES) -> da thiet lap", () => {
    expect(isAuthConfigured(2)).toBe(true);
  });
  it("3 tai khoan tro len (them tai khoan cua anh chu) -> VAN da thiet lap", () => {
    expect(isAuthConfigured(3)).toBe(true);
    expect(isAuthConfigured(5)).toBe(true);
  });
});
