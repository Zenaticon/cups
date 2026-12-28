import "server-only";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { join } from "node:path";
import { betterAuth } from "better-auth";
import { username, twoFactor } from "better-auth/plugins";
import { APIError } from "better-auth/api";
import { passkey } from "@better-auth/passkey";
import { getMigrations } from "better-auth/db/migration";

export type Viewer = {
  id: string;
  name: string;
  username: string;
  email: string;
  admin: boolean;
  twoFactor: boolean;
};
export function settings(db: DatabaseSync) {
  const row = db.prepare("SELECT admin,signup FROM panel WHERE id=1").get()!;
  return { admin: row.admin as string | null, signup: !!row.signup };
}

async function init() {
  const url = new URL(process.env.BETTER_AUTH_URL || "http://localhost:3000");
  if (
    url.protocol !== "https:" &&
    !["localhost", "127.0.0.1"].includes(url.hostname)
  )
    throw Error("Set BETTER_AUTH_URL to the external HTTPS origin");
  const dir = process.env.PRINTHUB_DATA || "./data";
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  function secretFile(name: string) {
    const file = join(dir, name);
    try {
      writeFileSync(file, randomBytes(32).toString("base64url") + "\n", {
        flag: "wx",
        mode: 0o600,
      });
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
    }
    return readFileSync(file, "utf8").trim();
  }
  const secret = process.env.BETTER_AUTH_SECRET || secretFile("auth-secret");
  if (secret.length < 32)
    throw Error("BETTER_AUTH_SECRET must be at least 32 characters");
  const db = new DatabaseSync(join(dir, "printhub.db"));
  db.exec(`
    PRAGMA journal_mode=WAL;
    PRAGMA busy_timeout=5000;
    PRAGMA secure_delete=ON;
    CREATE TABLE IF NOT EXISTS panel(id INTEGER PRIMARY KEY CHECK(id=1),admin TEXT,signup INTEGER NOT NULL DEFAULT 0);
    INSERT OR IGNORE INTO panel(id) VALUES(1);
    CREATE TABLE IF NOT EXISTS documents(
      id TEXT PRIMARY KEY, owner TEXT NOT NULL, author TEXT NOT NULL, title TEXT NOT NULL,
      printer TEXT NOT NULL, created INTEGER NOT NULL, options TEXT NOT NULL,
      cups INTEGER, state INTEGER NOT NULL DEFAULT 3, pdf BLOB NOT NULL
    );
    CREATE INDEX IF NOT EXISTS by_owner ON documents(owner,created);
  `);
  const setup = settings(db).admin
    ? ""
    : process.env.PRINTHUB_SETUP_CODE || secretFile("setup-code");
  if (!settings(db).admin && setup.length < 16)
    throw Error("PRINTHUB_SETUP_CODE must have at least 16 characters");
  const auth = betterAuth({
    appName: "PrintHub",
    baseURL: url.origin,
    secret,
    database: db,
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 10,
      maxPasswordLength: 128,
    },
    session: { expiresIn: 60 * 60 * 24 * 7, updateAge: 60 * 60 * 24 },
    rateLimit: {
      enabled: true,
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/email": { window: 60, max: 10 },
        "/sign-in/username": { window: 60, max: 10 },
        "/sign-up/email": { window: 60, max: 8 },
      },
    },
    advanced: {
      useSecureCookies: url.protocol === "https:",
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
    },
    plugins: [
      username(),
      twoFactor({ issuer: "PrintHub" }),
      passkey({
        rpID: url.hostname,
        rpName: "PrintHub",
        origin: url.origin,
        authenticatorSelection: {
          userVerification: "required",
          residentKey: "required",
        },
      }),
    ],
    databaseHooks: {
      user: {
        create: {
          before: async (user, ctx) => {
            const state = settings(db);
            if (!state.admin) {
              const code = Buffer.from(ctx?.headers?.get("x-setup-code") || "");
              if (
                !setup ||
                code.length !== Buffer.byteLength(setup) ||
                !timingSafeEqual(code, Buffer.from(setup))
              )
                throw new APIError("FORBIDDEN", {
                  message: "Cod de configurare incorect.",
                });
            } else if (!state.signup)
              throw new APIError("FORBIDDEN", {
                message: "Înregistrarea este dezactivată.",
              });
            if (!(user as { username?: string }).username)
              throw new APIError("BAD_REQUEST", {
                message: "Numele de utilizator este obligatoriu.",
              });
          },
        },
      },
    },
  });
  const { runMigrations } = await getMigrations(auth.options);
  await runMigrations();
  // SQLite serializes the first successful session inserts. Roles never come from the client.
  db.exec(`CREATE TRIGGER IF NOT EXISTS assign_first_admin AFTER INSERT ON session
    BEGIN UPDATE panel SET admin=NEW.userId WHERE id=1 AND admin IS NULL; END;
    CREATE TRIGGER IF NOT EXISTS block_closed_signup BEFORE INSERT ON user
    WHEN EXISTS(SELECT 1 FROM panel WHERE admin IS NOT NULL AND signup=0)
    BEGIN SELECT RAISE(ABORT,'Registration disabled'); END;`);
  const viewer = async (headers: Headers): Promise<Viewer | null> => {
    const session = await auth.api.getSession({ headers });
    if (!session) return null;
    const u = session.user;
    return {
      id: u.id,
      name: u.name,
      username: u.username || u.name,
      email: u.email,
      admin: settings(db).admin === u.id,
      twoFactor: !!u.twoFactorEnabled,
    };
  };
  return { db, auth, viewer, origin: url.origin };
}
const globalState = globalThis as typeof globalThis & {
  printhub?: ReturnType<typeof init>;
};
export function server() {
  return (globalState.printhub ??= init());
}
