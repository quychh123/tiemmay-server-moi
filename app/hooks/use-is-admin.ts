import { useEffect, useState } from "react";
import * as Auth from "@/lib/_core/auth";

// 1 luật = 1 implementation cho kiểm tra quyền ADMIN trên client (08/12,
// đợt tổng thể Dashboard + quyền SALES). Trước đây mỗi màn tự copy
// `Auth.getLocalUserInfo().then(...)` — _layout, orders, repairs mỗi nơi
// một bản. Màn nào cần biết quyền thì dùng hook này, không tự đọc lại.
// Trả về roleLoaded để màn ADMIN không bị lóe màn "chỉ ADMIN" trong lúc
// đang đọc thông tin đăng nhập cục bộ.
export function useIsAdmin(): { isAdmin: boolean; roleLoaded: boolean } {
  const [isAdmin, setIsAdmin] = useState(false);
  const [roleLoaded, setRoleLoaded] = useState(false);
  useEffect(() => {
    Auth.getLocalUserInfo()
      .then((user) => setIsAdmin(user?.role === "ADMIN"))
      .finally(() => setRoleLoaded(true));
  }, []);
  return { isAdmin, roleLoaded };
}
