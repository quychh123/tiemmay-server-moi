import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { productIsoKind } from "@/components/product-iso-kind";

// Icon mẫu 2 Squircle 3D (19/12): map loại hàng thật -> 6 icon sẵn có
// của demo, không vẽ thêm. Regression: hàm này không tồn tại ở code
// 0653 (icon cũ productKindIcon nét stroke) nên test FAIL trên code cũ.
describe("productIsoKind — map loại hàng vào 6 icon demo", () => {
  it("kind chính", () => {
    expect(productIsoKind({ kind: "pin", name: "Pin iPhone 13" })).toBe("battery");
    expect(productIsoKind({ kind: "may_iphone", name: "iPhone 13" })).toBe("screen");
    expect(productIsoKind({ kind: "may_android", name: "Galaxy S23" })).toBe("screen");
    expect(productIsoKind({ kind: "cuong_luc", name: "Cường lực KingKong" })).toBe("screen");
    expect(productIsoKind({ kind: "sim", name: "SIM Viettel" })).toBe("screen");
    expect(productIsoKind({ kind: "dich_vu", name: "Vệ sinh máy" })).toBe("charger");
  });
  it("linh kiện theo tên", () => {
    expect(productIsoKind({ kind: "linh_kien", name: "Camera sau 14 Pro" })).toBe("camera");
    expect(productIsoKind({ kind: "linh_kien", name: "Màn hình JK 12 Pro Max" })).toBe("screen");
    expect(productIsoKind({ kind: "linh_kien", name: "Pin dung lượng cao" })).toBe("battery");
    expect(productIsoKind({ kind: "linh_kien", name: "Cáp sạc trong máy" })).toBe("cable");
    expect(productIsoKind({ kind: "linh_kien", name: "Vỏ lưng kính" })).toBe("camera");
  });
  it("phụ kiện theo nhóm tên (accessoryGroupOf sẵn có)", () => {
    expect(productIsoKind({ kind: "phu_kien", name: "Dây sạc Type-C" })).toBe("cable");
    expect(productIsoKind({ kind: "phu_kien", name: "Bộ sạc nhanh 20W" })).toBe("charger");
    expect(productIsoKind({ kind: "phu_kien", name: "Củ sạc 20W" })).toBe("charger");
    expect(productIsoKind({ kind: "phu_kien", name: "Tai nghe ANC" })).toBe("ear");
    expect(productIsoKind({ kind: "phu_kien", name: "Sạc dự phòng 10000mAh" })).toBe("battery");
    expect(productIsoKind({ kind: "phu_kien", name: "SIM data 4G" })).toBe("screen");
    expect(productIsoKind({ kind: "phu_kien", name: "Ốp lưng MagSafe" })).toBe("charger");
  });
  it("Kho + Bán nhanh dùng ProductIsoIcon, không còn icon nét cũ cho món", () => {
    for (const f of ["app/(tabs)/inventory.tsx", "app/(tabs)/sales.tsx"]) {
      const src = readFileSync(f, "utf8");
      expect(src).toContain("ProductIsoIcon");
      expect(src).not.toContain("productKindIcon");
    }
  });
});
