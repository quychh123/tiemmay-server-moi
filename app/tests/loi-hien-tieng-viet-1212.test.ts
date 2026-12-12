// Lỗi hiện trên màn hình phải là câu tiếng Việt — không bao giờ hiện JSON zod
// thô hay mã thô (12/12, đợt gộp giao dịch: đăng nhập PIN trống/sai định dạng
// hiện JSON zod vì catch gán e.message).
import { describe, expect, it } from "vitest";
import { toVietnameseErrorMessage } from "@/lib/error-message";

const ZOD_PIN_JSON =
  '[{"origin":"string","code":"invalid_format","format":"regex","pattern":"/^\\\\d{4}$/","path":["pin"],"message":"Invalid string: must match pattern /^\\\\d{4}$/"}]';
const ZOD_USERNAME_JSON =
  '[{"origin":"string","code":"too_small","minimum":3,"path":["username"],"message":"Too small"}]';

describe("toVietnameseErrorMessage", () => {
  it("JSON zod lỗi PIN -> câu PIN 4 số", () => {
    expect(toVietnameseErrorMessage(new Error(ZOD_PIN_JSON), "fallback")).toBe(
      "PIN phải gồm đúng 4 chữ số",
    );
  });
  it("JSON zod lỗi trường khác -> fallback", () => {
    expect(toVietnameseErrorMessage(new Error(ZOD_USERNAME_JSON), "fallback")).toBe(
      "fallback",
    );
  });
  it("câu tiếng Việt server đã trả thì giữ nguyên", () => {
    expect(
      toVietnameseErrorMessage(
        new Error("Tên đăng nhập, mật khẩu hoặc PIN không đúng"),
        "fallback",
      ),
    ).toBe("Tên đăng nhập, mật khẩu hoặc PIN không đúng");
    expect(
      toVietnameseErrorMessage(
        new Error("Phụ kiện/dịch vụ phải thanh toán đủ sau khi giảm giá, không ghi công nợ."),
        "fallback",
      ),
    ).toBe("Phụ kiện/dịch vụ phải thanh toán đủ sau khi giảm giá, không ghi công nợ.");
  });
  it("mã thô / lỗi kỹ thuật tiếng Anh -> fallback", () => {
    expect(toVietnameseErrorMessage(new Error("UNAUTHORIZED"), "fallback")).toBe(
      "fallback",
    );
    expect(toVietnameseErrorMessage(new Error("Failed to fetch"), "fallback")).toBe(
      "fallback",
    );
    expect(
      toVietnameseErrorMessage(new Error("Internal Tiệm Máy login required"), "fallback"),
    ).toBe("fallback");
    expect(toVietnameseErrorMessage(new Error("Network request failed"), "fallback")).toBe(
      "fallback",
    );
  });
  it("không phải Error / rỗng -> fallback", () => {
    expect(toVietnameseErrorMessage("chuỗi thô", "fallback")).toBe("fallback");
    expect(toVietnameseErrorMessage(new Error(""), "fallback")).toBe("fallback");
    expect(toVietnameseErrorMessage(null, "fallback")).toBe("fallback");
  });
});
