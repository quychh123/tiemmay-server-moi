import { defineConfig } from "drizzle-kit";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is required to run drizzle commands");
}

// TiDB Cloud Serverless refuses non-TLS connections:
// "Connections using insecure transport are prohibited" (ER_UNKNOWN_ERROR 1105).
// drizzle-kit only applies `ssl` when credentials are given as
// host/port/user/password/database: the `url` form has no ssl field and is
// passed verbatim to mysql2, which parses it with ssl disabled. So parse the
// URL here and pass the parts explicitly with an ssl object.
// NOTE: mysql2 rejects boolean `ssl: true` with
// "SSL profile must be an object" — it must be an object. An empty-ish
// object keeps certificate verification on (rejectUnauthorized defaults to
// true) against Node's default CA store, which trusts TiDB Cloud's cert.
const parsed = new URL(connectionString);

export default defineConfig({
  schema: "./drizzle/schema.ts",
  out: "./drizzle",
  dialect: "mysql",
  dbCredentials: {
    host: parsed.hostname,
    port: parsed.port ? Number(parsed.port) : 4000,
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    database: decodeURIComponent(parsed.pathname.slice(1)),
    ssl: { rejectUnauthorized: true },
  },
});
