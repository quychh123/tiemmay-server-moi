import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const LAYOUT = read("app/(tabs)/_layout.tsx");
const ROOT = read("app/_layout.tsx");

// Đợt 2: Khách/Sao lưu/Tài khoản là panel trong (tabs) như demo HTML
// (panel active, không remount mỗi lần bấm), 1 shell duy nhất.
describe("Panel Windows đợt 2 16/12", () => {
  it("3 màn nằm trong (tabs), không còn stack screen riêng", () => {
    for (const f of ["customers", "backup", "accounts"]) {
      expect(existsSync(join(root, `app/(tabs)/${f}.tsx`))).toBe(true);
      expect(existsSync(join(root, `app/${f}.tsx`))).toBe(false);
      expect(ROOT).not.toContain(`<Stack.Screen name="${f}" />`);
      expect(LAYOUT).toContain(`name="${f}"`);
    }
  });

  it("panel ẩn khỏi tab bar + lazy mount lần đầu rồi giữ; không freeze/detach gây ghost native", () => {
    // Ghost trang vong 2 (16/12): freezeOnBlur:true la option chet o
    // bottom-tabs ban nay (MaybeScreen hardcode false); panel giu bang
    // lazy mount + native khong detach man khong active.
    expect(LAYOUT).toContain("freezeOnBlur: false");
    expect(LAYOUT).toContain('detachInactiveScreens={Platform.OS === "web"}');
    expect(LAYOUT.match(/lazy: true/g)?.length).toBe(5);
    expect(LAYOUT).toContain('pathname.includes("customers")');
    expect(LAYOUT).toContain('"khach"');
    expect(LAYOUT).toContain('"saoluu"');
    expect(LAYOUT).toContain('"taikhoan"');
  });

  it("3 panel không tự bọc shell/header riêng (1 shell của layout)", () => {
    for (const f of ["customers", "backup", "accounts"]) {
      const src = read(`app/(tabs)/${f}.tsx`);
      expect(src).not.toContain("WindowsShell");
      expect(src).not.toContain("<WindowsHero"); // N5 bo hero day
    }
    expect(read("app/(tabs)/customers.tsx")).not.toContain("AndroidPeriodBar");
    // Android giữ hình cũ: panel Sao lưu/Tài khoản không header/kỳ/nav dưới.
    expect(LAYOUT).toContain("panelNoChrome");
    expect(LAYOUT).toContain("panelRoute");
  });

  it("query phụ cache stale-while-revalidate, không fetch lại khi chuyển tab", () => {
    expect(read("app/(tabs)/accounts.tsx")).toContain("staleTime: 5 * 60_000");
    expect(read("app/(tabs)/backup.tsx")).toContain("staleTime: 5 * 60_000");
  });

  it("stagger điện thoại không rerender màn Windows rộng khi đổi tab", () => {
    for (const f of ["inventory", "repairs", "sales", "transactions"]) {
      expect(read(`app/(tabs)/${f}.tsx`)).toContain('Dimensions.get("window").width >= 700');
    }
    const glass = read("components/liquid-glass.tsx");
    expect(glass).toContain("if (!enabled)");
    expect(glass).toContain("if (liquid) {");
  });
});

// Đợt 2b (checker NO-GO 16/12): Cài đặt/Hệ thống còn stack shell riêng,
// gear↔tab DOM 7.625→35.912 shell 2→9; route thiếu /(tabs)/ + prefetch
// mount ẩn shell dao động 1-3. Sửa đủ họ tích lũy.
describe("Panel Cài đặt/Hệ thống đợt 2b 16/12", () => {
  it("settings/system nằm trong (tabs), không stack screen/shell riêng", () => {
    for (const f of ["settings", "system"]) {
      expect(existsSync(join(root, `app/(tabs)/${f}.tsx`))).toBe(true);
      expect(existsSync(join(root, `app/${f}.tsx`))).toBe(false);
      expect(ROOT).not.toContain(`<Stack.Screen name="${f}" />`);
      expect(LAYOUT).toContain(`name="${f}"`);
      expect(read(`app/(tabs)/${f}.tsx`)).not.toContain("WindowsShell");
    }
    // Hệ thống giữ header/kỳ Android do layout cấp, không tự render trùng.
    expect(read("app/(tabs)/system.tsx")).not.toContain("AndroidHeader");
    expect(LAYOUT).toContain('pathname.includes("system")');
    expect(LAYOUT).toContain('pathname.includes("settings")');
  });

  it("mọi route panel chuẩn /(tabs)/..., không router.push/prefetch chồng shell", () => {
    const { readdirSync } = require("node:fs");
    const files: string[] = [];
    const walk = (d: string) => {
      for (const e of readdirSync(join(root, d), { withFileTypes: true })) {
        if (e.isDirectory()) walk(`${d}/${e.name}`);
        else if (/\.tsx?$/.test(e.name)) files.push(`${d}/${e.name}`);
      }
    };
    walk("app"); walk("components");
    const bare = /"\/(inventory|customers|backup|accounts|settings|system|sales|orders|cashbook|transactions|repairs)"/;
    for (const f of files) {
      const src = read(f).replace(/^\s*\/\/.*$/gm, "");
      expect(src, f).not.toMatch(bare);
      expect(src, f).not.toContain("router.push(");
      expect(src, f).not.toContain("router.prefetch(");
    }
    const shell = read("components/windows-main-tabs.tsx");
    for (const r of ["inventory", "customers", "backup", "accounts", "settings"]) {
      expect(shell).toContain(`"/(tabs)/${r}"`);
    }
  });
});
