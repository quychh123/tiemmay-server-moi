import { accessoryGroupOf, normalizeText } from "@/shared/money-engine";

// Map loại hàng thật -> 6 icon sẵn có của demo mẫu 2 (battery/screen/
// camera/cable/charger/ear), không vẽ thêm icon nào ngoài bộ demo.

export type ProductIsoKind = "battery" | "screen" | "camera" | "cable" | "charger" | "ear";

/** Map loại hàng thật -> 6 icon sẵn có của demo (không vẽ thêm). */
export function productIsoKind(product: { kind: string; name: string }): ProductIsoKind {
  const { kind } = product;
  if (kind === "pin") return "battery";
  if (kind === "may_iphone" || kind === "may_android") return "screen";
  if (kind === "cuong_luc") return "screen"; // kính màn hình -> màn xanh dương
  if (kind === "sim") return "screen"; // thẻ SIM chữ nhật -> gần nhất là màn
  if (kind === "dich_vu") return "charger"; // tia sét sạc -> dịch vụ
  if (kind === "linh_kien") {
    const n = normalizeText(product.name);
    if (n.includes("camera")) return "camera";
    if (n.includes("man hinh") || n.startsWith("man ")) return "screen";
    if (n.includes("pin")) return "battery";
    if (n.includes("cap") || n.includes("day")) return "cable";
    return "camera"; // linh kiện máy khác (vỏ/loa...) -> gần nhất camera
  }
  // phu_kien: nhóm con theo tên bằng accessoryGroupOf sẵn có.
  switch (accessoryGroupOf(product)) {
    case "Dây/Cáp":
      return "cable";
    case "Bộ sạc":
    case "Củ sạc":
      return "charger";
    case "Tai nghe":
      return "ear";
    case "Sạc dự phòng":
      return "battery";
    case "SIM":
      return "screen";
    default:
      return "charger"; // Khác -> phụ kiện điện gần nhất
  }
}

