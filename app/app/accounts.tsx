import { useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { ConfirmModal } from "@/components/confirm-modal";
import { AdminOnlyGate } from "@/components/admin-only-gate";
import { ScreenContainer } from "@/components/screen-container";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { useColors } from "@/hooks/use-colors";
import * as Auth from "@/lib/_core/auth";
import { trpc } from "@/lib/trpc";
import { toVietnameseErrorMessage } from "@/lib/error-message";

type Role = "ADMIN" | "SALES";
type AccountRow = { id: number; username: string; displayName: string; role: Role };

// Quản lý tài khoản trong app (08/12, đợt tạo tài khoản + đổi vai trò) —
// tương đương màn Tài khoản app cũ (AccountPage). Vào từ Tổng quan ->
// thẻ "Tài khoản" (Tổng quan đã chỉ ADMIN, SALES không thấy đường vào);
// màn này bọc thêm AdminOnlyGate nên SALES gõ thẳng /accounts cũng bị chặn.
// Form tạo mới dùng lại đúng luật server: username 3–64 ký tự (chữ không
// dấu/số/. _ -), mật khẩu tối thiểu 8 ký tự, PIN đúng 4 số, vai trò
// ADMIN (quản lý, xem giá gốc/lời) hoặc SALES (bán hàng, sửa chữa).
// Đổi vai trò / xóa dùng lại ConfirmModal sẵn có. Không tự đổi/xóa
// chính mình, không hạ/xóa ADMIN cuối cùng (server chặn, UI ẩn nút).
export default function AccountsScreen() {
  const colors = useColors();
  const router = useRouter();
  const utils = trpc.useUtils();
  const { width } = useWindowDimensions();
  const isWide = width >= 860;

  const [me, setMe] = useState<Auth.InternalUser | null>(null);
  useEffect(() => {
    Auth.getLocalUserInfo().then(setMe);
  }, []);

  const list = trpc.auth.listUsers.useQuery(undefined);
  const createUser = trpc.auth.createUser.useMutation();
  const changeRole = trpc.auth.changeRole.useMutation();
  const deleteUser = trpc.auth.deleteUser.useMutation();

  const [form, setForm] = useState({ username: "", displayName: "", password: "", pin: "" });
  const [role, setRole] = useState<Role>("SALES");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirmRole, setConfirmRole] = useState<AccountRow | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<AccountRow | null>(null);

  const busy = createUser.isPending || changeRole.isPending || deleteUser.isPending;

  const submitCreate = async () => {
    setError("");
    setNotice("");
    try {
      const created = await createUser.mutateAsync({
        username: form.username.trim().toLowerCase(),
        displayName: form.displayName.trim(),
        password: form.password,
        pin: form.pin,
        role,
      });
      setNotice(`Đã tạo tài khoản ${created.displayName} (${created.username} · ${created.role}).`);
      setForm({ username: "", displayName: "", password: "", pin: "" });
      setRole("SALES");
      await utils.auth.listUsers.invalidate();
    } catch (e) {
      setError(toVietnameseErrorMessage(e, "Không thể tạo tài khoản"));
    }
  };

  const submitChangeRole = async () => {
    if (!confirmRole) return;
    setError("");
    try {
      const next: Role = confirmRole.role === "ADMIN" ? "SALES" : "ADMIN";
      await changeRole.mutateAsync({ userId: confirmRole.id, role: next });
      setNotice(`Đã đổi ${confirmRole.displayName} thành ${next}.`);
      setConfirmRole(null);
      await utils.auth.listUsers.invalidate();
    } catch (e) {
      setConfirmRole(null);
      setError(toVietnameseErrorMessage(e, "Không thể đổi vai trò"));
    }
  };

  const submitDelete = async () => {
    if (!confirmDelete) return;
    setError("");
    try {
      await deleteUser.mutateAsync({ userId: confirmDelete.id });
      setNotice(`Đã xóa tài khoản ${confirmDelete.displayName} (${confirmDelete.username}).`);
      setConfirmDelete(null);
      await utils.auth.listUsers.invalidate();
    } catch (e) {
      setConfirmDelete(null);
      setError(toVietnameseErrorMessage(e, "Không thể xóa tài khoản"));
    }
  };

  const inputStyle = [
    styles.textInput,
    { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background },
  ];

  return (
    <AdminOnlyGate>
      <ScreenContainer>
        <ScrollView contentContainerStyle={[styles.container, isWide && styles.containerWide]}>
          <View style={styles.headerRow}>
            <Pressable
              onPress={() => router.back()}
              style={[styles.backBtn, { borderColor: colors.border, backgroundColor: colors.surface }]}
            >
              <IconSymbol name="chevron.left" size={20} color={colors.foreground} />
            </Pressable>
            <Text style={[styles.pageTitle, { color: colors.foreground, flex: 1 }]}>Tài khoản</Text>
          </View>
          <Text style={{ color: colors.muted, fontSize: 13 }}>
            Tạo tài khoản mới, đổi vai trò và xóa tài khoản ngay trong app — như app cũ.
          </Text>

          {/* Form tạo tài khoản mới */}
          <View style={[styles.panel, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.sectionTitle, { color: colors.foreground }]}>Tạo tài khoản mới</Text>
            <TextInput
              value={form.username}
              onChangeText={(v) => setForm((x) => ({ ...x, username: v }))}
              placeholder="Tên đăng nhập (vd: nvlan)"
              placeholderTextColor={colors.muted}
              autoCapitalize="none"
              style={inputStyle}
            />
            <TextInput
              value={form.displayName}
              onChangeText={(v) => setForm((x) => ({ ...x, displayName: v }))}
              placeholder="Tên hiển thị (vd: Nhân viên Lan)"
              placeholderTextColor={colors.muted}
              style={inputStyle}
            />
            <View style={styles.twoCol}>
              <TextInput
                value={form.password}
                onChangeText={(v) => setForm((x) => ({ ...x, password: v }))}
                placeholder="Mật khẩu (≥ 8 ký tự)"
                placeholderTextColor={colors.muted}
                secureTextEntry
                // 08/12 (hqsale): ô mật khẩu form tạo THIẾU autoCapitalize
                // trong khi form đăng nhập có — bàn phím có thể tự viết hoa
                // chữ đầu lúc tạo, đăng nhập gõ thường thì không khớp hash
                // đã lưu. Khóa hẳn ở đây (y form đăng nhập).
                autoCapitalize="none"
                autoCorrect={false}
                style={[inputStyle, { flex: 1, minWidth: 0 }]}
              />
              <TextInput
                value={form.pin}
                onChangeText={(v) => setForm((x) => ({ ...x, pin: v }))}
                placeholder="PIN 4 số"
                placeholderTextColor={colors.muted}
                secureTextEntry
                keyboardType="number-pad"
                maxLength={4}
                style={[inputStyle, { flex: 1, minWidth: 0 }]}
              />
            </View>
            <View style={styles.roleRow}>
              <Text style={{ color: colors.muted, fontSize: 13, fontWeight: "700" }}>Vai trò:</Text>
              {(["SALES", "ADMIN"] as Role[]).map((r) => (
                <Pressable
                  key={r}
                  onPress={() => setRole(r)}
                  style={[
                    styles.roleChip,
                    {
                      borderColor: role === r ? colors.primary : colors.border,
                      backgroundColor: role === r ? colors.primary : colors.background,
                    },
                  ]}
                >
                  <Text style={{ color: role === r ? "#FFFFFF" : colors.foreground, fontSize: 13, fontWeight: "700" }}>
                    {r === "ADMIN" ? "ADMIN — Quản lý" : "SALES — Bán hàng"}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Text style={{ color: colors.muted, fontSize: 12 }}>
              ADMIN xem được giá gốc, lời, két và quản lý tài khoản. SALES chỉ Bán hàng, Đơn hàng, Sửa chữa.
            </Text>
            {error ? <Text style={{ color: colors.error, fontSize: 13 }}>{error}</Text> : null}
            {notice ? <Text style={{ color: colors.success, fontSize: 13 }}>{notice}</Text> : null}
            <Pressable
              disabled={busy}
              onPress={submitCreate}
              style={[styles.primaryBtn, { backgroundColor: colors.primary, opacity: busy ? 0.65 : 1 }]}
            >
              <Text style={styles.primaryBtnText}>{createUser.isPending ? "Đang tạo..." : "Tạo tài khoản"}</Text>
            </Pressable>
          </View>

          {/* Danh sách tài khoản */}
          <View style={[styles.panel, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.sectionTitle, { color: colors.foreground }]}>Danh sách tài khoản</Text>
            {list.isPending ? (
              <Text style={{ color: colors.muted, fontSize: 13 }}>Đang tải danh sách...</Text>
            ) : list.isError ? (
              <Text style={{ color: colors.error, fontSize: 13 }}>Không tải được danh sách tài khoản.</Text>
            ) : (list.data ?? []).length === 0 ? (
              <Text style={{ color: colors.muted, fontSize: 13 }}>Chưa có tài khoản nào.</Text>
            ) : (
              (list.data ?? []).map((a) => {
                const isMe = me?.id === a.id;
                const nextRole: Role = a.role === "ADMIN" ? "SALES" : "ADMIN";
                return (
                  <View key={a.id} style={[styles.accountRow, { borderBottomColor: colors.border }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: colors.foreground, fontSize: 14, fontWeight: "800" }}>
                        {a.displayName}
                        {isMe ? " · đang dùng" : ""}
                      </Text>
                      <Text style={{ color: colors.muted, fontSize: 13, marginTop: 2 }}>
                        {a.username} · {a.role === "ADMIN" ? "ADMIN — Quản lý" : "SALES — Bán hàng"}
                      </Text>
                    </View>
                    {!isMe ? (
                      <View style={styles.accountActions}>
                        <Pressable
                          disabled={busy}
                          onPress={() => setConfirmRole(a)}
                          style={[styles.smallBtn, { borderColor: colors.primary, opacity: busy ? 0.65 : 1 }]}
                        >
                          <Text style={[styles.smallBtnText, { color: colors.primary }]}>
                            Đổi thành {nextRole}
                          </Text>
                        </Pressable>
                        <Pressable
                          disabled={busy}
                          onPress={() => setConfirmDelete(a)}
                          style={[styles.smallBtn, { borderColor: colors.error, opacity: busy ? 0.65 : 1 }]}
                        >
                          <Text style={[styles.smallBtnText, { color: colors.error }]}>Xóa</Text>
                        </Pressable>
                      </View>
                    ) : null}
                  </View>
                );
              })
            )}
          </View>
        </ScrollView>

        <ConfirmModal
          visible={confirmRole !== null}
          title="Đổi vai trò"
          message={
            confirmRole
              ? `Đổi ${confirmRole.displayName} (${confirmRole.username}) từ ${confirmRole.role} thành ${confirmRole.role === "ADMIN" ? "SALES" : "ADMIN"}?`
              : ""
          }
          confirmLabel="Đổi vai trò"
          busy={changeRole.isPending}
          onConfirm={submitChangeRole}
          onCancel={() => setConfirmRole(null)}
        />
        <ConfirmModal
          visible={confirmDelete !== null}
          title="Xóa tài khoản"
          message={
            confirmDelete
              ? `Xóa tài khoản ${confirmDelete.displayName} (${confirmDelete.username})? Các phiên đăng nhập của tài khoản sẽ bị thu hồi. Hành động này không hoàn lại.`
              : ""
          }
          confirmLabel="Xóa tài khoản"
          destructive
          busy={deleteUser.isPending}
          onConfirm={submitDelete}
          onCancel={() => setConfirmDelete(null)}
        />
      </ScreenContainer>
    </AdminOnlyGate>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, paddingBottom: 32, gap: 14 },
  containerWide: { maxWidth: 960, width: "100%", alignSelf: "center", paddingHorizontal: 28 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  backBtn: { width: 40, height: 40, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  pageTitle: { fontSize: 21, fontWeight: "800" },
  panel: { borderWidth: 1, borderRadius: 14, padding: 15, gap: 12 },
  sectionTitle: { fontSize: 15, fontWeight: "800" },
  textInput: { borderWidth: 1, borderRadius: 10, height: 42, paddingHorizontal: 12, fontSize: 14 },
  twoCol: { flexDirection: "row", gap: 8 },
  roleRow: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  roleChip: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9 },
  primaryBtn: { height: 44, borderRadius: 10, alignItems: "center", justifyContent: "center", paddingHorizontal: 14 },
  primaryBtnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  accountRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  accountActions: { flexDirection: "row", gap: 8 },
  smallBtn: { borderWidth: 1, borderRadius: 9, paddingHorizontal: 10, paddingVertical: 7 },
  smallBtnText: { fontSize: 12, fontWeight: "700" },
});
