import { describe, expect, it } from "vitest";
import {
  addDaysYmd,
  formatDisplayDate,
  isReturnDateOnOrAfterIntake,
  isYmd,
  todayYmd,
  validateIntakeDate,
  ymdVN,
} from "../shared/money-engine";

// Ngày tiếp nhận phiếu: ô ngày mặc định hôm nay (giờ Sài Gòn),
// cho chọn ngày quá khứ để ghi bù, chặn ngày tương lai; ngày trả được
// phép trùng ngày tiếp nhận (trả >= nhận).
// Mọi mốc thời gian dưới đây đều tính TƯƠNG ĐỐI từ hôm nay (giờ Sài Gòn)
// nên test pass mọi ngày, không phụ thuộc ngày hệ thống là 07/12/2026.
const TODAY = todayYmd();
const YESTERDAY = addDaysYmd(TODAY, -1)!;
const DAY_BEFORE = addDaysYmd(TODAY, -2)!;
const TOMORROW = addDaysYmd(TODAY, 1)!;

describe("Ngày tiếp nhận phiếu — validateIntakeDate", () => {
  it("hôm nay được phép", () => {
    expect(validateIntakeDate(TODAY, TODAY)).toBeNull();
  });

  it("ngày quá khứ được phép (ghi bù)", () => {
    expect(validateIntakeDate(YESTERDAY, TODAY)).toBeNull();
    expect(validateIntakeDate(addDaysYmd(TODAY, -6)!, TODAY)).toBeNull();
    expect(validateIntakeDate(addDaysYmd(TODAY, -30)!, TODAY)).toBeNull();
  });

  it("ngày tương lai bị chặn, báo câu tiếng Việt", () => {
    const err = validateIntakeDate(TOMORROW, TODAY);
    expect(err).toContain("tương lai");
    expect(validateIntakeDate(addDaysYmd(TODAY, 30)!, TODAY)).toContain("tương lai");
  });

  it("sai định dạng bị chặn (kể cả DD/MM/YYYY, ngày không tồn tại)", () => {
    expect(validateIntakeDate("06/12/2026", TODAY)).toContain("YYYY-MM-DD");
    expect(validateIntakeDate("2026-13-01", TODAY)).toContain("YYYY-MM-DD");
    expect(validateIntakeDate("2026-02-30", TODAY)).toContain("YYYY-MM-DD");
    expect(validateIntakeDate("", TODAY)).toContain("YYYY-MM-DD");
    expect(validateIntakeDate("  ", TODAY)).toContain("YYYY-MM-DD");
  });

  it("khoảng trắng thừa quanh ngày hợp lệ vẫn qua", () => {
    expect(validateIntakeDate(` ${YESTERDAY} `, TODAY)).toBeNull();
  });
});

describe("Ngày tiếp nhận phiếu — ca của anh chủ (3 ví dụ)", () => {
  it("ca 1: tạo phiếu hôm qua, trả máy đúng hôm qua — trùng ngày được phép", () => {
    const intake = YESTERDAY;
    expect(validateIntakeDate(intake, TODAY)).toBeNull();
    expect(isReturnDateOnOrAfterIntake(YESTERDAY, intake)).toBe(true);
  });

  it("ca 2: hôm qua nhận máy mà quên ghi, hôm nay ghi bù ngày hôm qua", () => {
    // Ngày lưu phải là hôm qua (không bị ép về hôm nay, không bị chặn).
    expect(validateIntakeDate(YESTERDAY, TODAY)).toBeNull();
    expect(isYmd(YESTERDAY)).toBe(true);
    const [y, m, d] = YESTERDAY.split("-");
    expect(formatDisplayDate(YESTERDAY)).toBe(`${d}/${m}/${y}`);
  });

  it("ca 3: nhận máy hôm nay, qua hôm sau mới ghi phiếu — ngày nhận vẫn là hôm qua", () => {
    // Cùng bản chất ca 2 (ghi bù ngày quá khứ), chỉ khác khoảng cách 1 ngày:
    // ngày ghi (ngày mai) khác ngày nhận thật (hôm nay), ô ngày phải giữ hôm nay.
    expect(validateIntakeDate(TODAY, TOMORROW)).toBeNull();
    expect(isReturnDateOnOrAfterIntake(TOMORROW, TODAY)).toBe(true);
  });

  it("đối chứng âm: trả TRƯỚC ngày nhận thì không được phép", () => {
    expect(isReturnDateOnOrAfterIntake(DAY_BEFORE, YESTERDAY)).toBe(false);
    expect(isReturnDateOnOrAfterIntake(YESTERDAY, TODAY)).toBe(false);
  });
});

describe("Ngày tiếp nhận phiếu — helper ngày dùng chung", () => {
  it("todayYmd() trả về YMD hợp lệ theo giờ VN (không dùng new Date() trần)", () => {
    const today = todayYmd();
    expect(isYmd(today)).toBe(true);
    expect(today).toBe(ymdVN(Date.now()));
  });

  it("isReturnDateOnOrAfterIntake: ngày sai định dạng thì false", () => {
    expect(isReturnDateOnOrAfterIntake("06/12/2026", YESTERDAY)).toBe(false);
    expect(isReturnDateOnOrAfterIntake(YESTERDAY, "")).toBe(false);
  });
});
