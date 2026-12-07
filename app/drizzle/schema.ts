import { boolean, int, longtext, mysqlEnum, mysqlTable, text, timestamp, varchar } from "drizzle-orm/mysql-core";

/**
 * Core user table backing auth flow.
 */
export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

export const internalUsers = mysqlTable("tm_internal_users", {
  id: int("id").autoincrement().primaryKey(),
  username: varchar("username", { length: 64 }).notNull().unique(),
  displayName: varchar("displayName", { length: 120 }).notNull(),
  role: mysqlEnum("role", ["ADMIN", "SALES"]).notNull(),
  passwordHash: varchar("passwordHash", { length: 255 }).notNull(),
  pinHash: varchar("pinHash", { length: 255 }).notNull(),
  active: boolean("active").default(true).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const internalSessions = mysqlTable("tm_internal_sessions", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  tokenHash: varchar("tokenHash", { length: 64 }).notNull().unique(),
  expiresAt: timestamp("expiresAt").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

/**
 * Bảng lưu trạng thái cửa hàng Tiệm Máy (1 bản ghi atomic kèm số phiên bản `rev`,
 * tương thích cùng mô hình revision của máy chủ Render + TiDB).
 */
export const tmStoreState = mysqlTable("tm_store_state", {
  storeKey: varchar("storeKey", { length: 64 }).primaryKey(),
  rev: int("rev").default(1).notNull(),
  payloadJson: longtext("payloadJson").notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

/**
 * Snapshot bảo vệ tự động trước mỗi lần khôi phục / gộp sao lưu,
 * giúp hoàn tác an toàn 1 chạm, không bao giờ mất dữ liệu.
 */
export const tmRestoreSnapshots = mysqlTable("tm_restore_snapshots", {
  id: varchar("id", { length: 64 }).primaryKey(),
  storeKey: varchar("storeKey", { length: 64 }).notNull(),
  reason: varchar("reason", { length: 160 }).notNull(),
  rev: int("rev").notNull(),
  summaryJson: text("summaryJson").notNull(),
  payloadJson: longtext("payloadJson").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
