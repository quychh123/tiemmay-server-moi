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

  it("reduced-motion hệ thống không gọi matchMedia trên native", () => {
    expect(SRC).toContain('Platform.OS === "web" && typeof window !== "undefined"');
  });
});
