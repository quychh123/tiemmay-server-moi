import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const SRC = readFileSync(new URL("../components/windows-main-tabs.tsx", import.meta.url), "utf8");

describe("hotfix crash 1549 WindowsShell native", () => {
  it("Cmd+K effect chỉ chạy web và kiểm tra hàm DOM thật", () => {
    expect(SRC).toContain('Platform.OS !== "web"');
    expect(SRC).toContain('typeof window.addEventListener !== "function"');
    expect(SRC).toContain('typeof window.removeEventListener !== "function"');
    expect(SRC).toContain('typeof document === "undefined"');
    expect(SRC).toContain('typeof document.querySelector !== "function"');
  });

  it("17/12: khong doc reduced-motion he thong nua (cong tac app la chuan duy nhat)", () => {
    expect(SRC).not.toContain("matchMedia");
    expect(SRC).not.toContain("prefers-reduced-motion");
  });
});
