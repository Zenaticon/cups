import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { verifyDpopProof } from "better-auth/oauth2";
import { z } from "zod";
import { Problem } from "../printing";
import type { Viewer } from "../server";

export function connectSchema(db: DatabaseSync) {
  db.exec(`
 CREATE TABLE IF NOT EXISTS connect_codes(
  secret TEXT PRIMARY KEY, code TEXT UNIQUE NOT NULL, jkt TEXT NOT NULL, name TEXT NOT NULL,
  version TEXT NOT NULL, expires INTEGER NOT NULL, poll INTEGER NOT NULL,
  owner TEXT REFERENCES user(id) ON DELETE CASCADE, denied INTEGER DEFAULT 0);
 CREATE TABLE IF NOT EXISTS connected_devices(
  id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE, jkt TEXT NOT NULL,
  name TEXT NOT NULL,version TEXT NOT NULL,created INTEGER NOT NULL,seen INTEGER NOT NULL,
  access TEXT UNIQUE,refresh TEXT UNIQUE,expires INTEGER NOT NULL,renew INTEGER NOT NULL,revoked INTEGER);
 CREATE INDEX IF NOT EXISTS connect_owner ON connected_devices(owner);
 CREATE TABLE IF NOT EXISTS connect_replay(id TEXT PRIMARY KEY, expires INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS proof_expiry ON connect_replay(expires);
 `);
  // Older databases cascaded a revoked PC into the job ledger. Detach
  // requests instead so submissions in flight can still be reconciled.
  transaction(db, () => {
    const migrate = db
      .prepare("PRAGMA foreign_key_list(connect_requests)")
      .all()
      .some(
        (fk) => fk.table === "connected_devices" && fk.on_delete === "CASCADE",
      );
    if (migrate)
      db.exec(`DROP TRIGGER IF EXISTS connect_deleted;
      ALTER TABLE connect_requests RENAME TO old_connect_requests;`);
    db.exec(`
 CREATE TABLE IF NOT EXISTS connect_requests(
  id TEXT PRIMARY KEY, device TEXT REFERENCES connected_devices(id) ON DELETE SET NULL,
  client TEXT NOT NULL, fingerprint TEXT NOT NULL, target TEXT NOT NULL,phase TEXT NOT NULL,
  created INTEGER NOT NULL,started INTEGER, uuid TEXT, removed INTEGER,
  UNIQUE(device,client));
`);
    if (migrate)
      db.exec(`INSERT INTO connect_requests SELECT * FROM old_connect_requests;
      DROP TABLE old_connect_requests;`);
    if (
      !db
        .prepare("PRAGMA table_info(connect_codes)")
        .all()
        .some((c) => c.name === "handoff")
    )
      db.exec("ALTER TABLE connect_codes ADD COLUMN handoff TEXT");
    db.exec(`
 CREATE UNIQUE INDEX IF NOT EXISTS connect_handoff ON connect_codes(handoff);
 CREATE TRIGGER IF NOT EXISTS connect_revoke BEFORE DELETE ON connected_devices BEGIN
  DELETE FROM documents WHERE cups IS NULL AND id IN (
    SELECT id FROM connect_requests WHERE device=OLD.id AND phase='QUEUED');
 END;
 CREATE INDEX IF NOT EXISTS connect_pending ON connect_requests(phase,created);
 CREATE TRIGGER IF NOT EXISTS connect_deleted AFTER DELETE ON documents BEGIN
  UPDATE connect_requests SET removed=unixepoch(),phase='DELETED' WHERE id=OLD.id;
 END;
 DELETE FROM connected_devices WHERE revoked IS NOT NULL;
 `);
  });
}
export const enabled = (db: DatabaseSync) =>
  db.prepare("SELECT value FROM config WHERE key='connect'").get()?.value ===
  "1";
export const hash = (value: string) =>
  createHash("sha256").update(value).digest("base64url");
const token = () => randomBytes(32).toString("base64url");
export const now = () => Math.floor(Date.now() / 1000);
export function transaction<T>(db: DatabaseSync, fn: () => T) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const value = fn();
    db.exec("COMMIT");
    return value;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
export function cleanup(db: DatabaseSync) {
  db.exec(`DELETE FROM connect_codes WHERE expires<=unixepoch();
 DELETE FROM connect_replay WHERE expires < unixepoch();
 DELETE FROM connect_requests WHERE removed < unixepoch()-604800;`);
}
export function preferencesForConnect(db: DatabaseSync, user: Viewer) {
  return {
    connectEnabled: enabled(db),
    devices: db
      .prepare(
        "SELECT id,name,version,created,seen,renew FROM connected_devices WHERE owner=? AND revoked IS NULL ORDER BY created DESC",
      )
      .all(user.id),
  };
}
export function revoke(db: DatabaseSync, id: string, owner: string) {
  if (
    !db
      .prepare("DELETE FROM connected_devices WHERE owner=? AND id=?")
      .run(owner, id).changes
  )
    throw new Problem("Dispozitiv indisponibil.", 404);
}
const attempts = new Map<string, { until: number; count: number }>();
export function limit(key: string, max: number) {
  const t = now();
  if (attempts.size > 1024)
    for (const [k, v] of attempts) if (v.until <= t) attempts.delete(k);
  let a = attempts.get(key);
  if (!a || a.until <= t) {
    a = { until: t + 60, count: 0 };
    attempts.set(key, a);
  }
  if (++a.count > max) throw new Problem("Prea multe cereri.", 429);
}
export function panelConnect(
  db: DatabaseSync,
  user: Viewer,
  action: string,
  body: Record<string, unknown>,
) {
  if (
    action === "connectSetting" &&
    user.admin &&
    typeof body.enabled === "boolean"
  ) {
    return transaction(db, () => {
      db.prepare("INSERT OR REPLACE INTO config VALUES('connect',?)").run(
        body.enabled ? "1" : "0",
      );
      if (!body.enabled) {
        db.exec("DELETE FROM connect_codes; DELETE FROM connected_devices");
      }
      return {};
    });
  }
  if (action === "connectSetting")
    throw new Problem("Doar pentru administratori.", 403);
  if (action === "revokeDevice") {
    revoke(db, z.uuid().parse(body.id), user.id);
    return {};
  }
  if (!enabled(db)) throw new Problem("PrintHub Connect este dezactivat.", 403);
  limit("review:" + user.id, 15);
  const code = z
    .string()
    .regex(/^[A-F0-9]{8}$/)
    .parse(body.code);
  const match = db
    .prepare(
      "SELECT name,version FROM connect_codes WHERE code=? AND owner IS NULL AND denied=0 AND expires>?",
    )
    .get(code, now());
  if (!match) throw new Problem("Cod expirat sau incorect.", 404);
  if (action === "reviewDevice") return match;
  if (action !== "approveDevice" || typeof body.allow !== "boolean")
    throw new Problem("Acces interzis.", 403);
  db.prepare(
    "UPDATE connect_codes SET owner=?,denied=? WHERE code=? AND owner IS NULL",
  ).run(user.id, body.allow ? 0 : 1, code);
  return {};
}
export async function proof(
  db: DatabaseSync,
  req: Request,
  origin: string,
  accessToken?: string,
) {
  const proofJwt = req.headers.get("dpop") || "";
  if (proofJwt.length > 3500) throw new Problem("Dovadă invalidă.", 401);
  try {
    const result = await verifyDpopProof({
      proofJwt,
      method: req.method,
      url: origin + new URL(req.url).pathname,
      accessToken,
      requireAth: !!accessToken,
      signingAlgorithms: ["ES256"],
      proofMaxAgeSeconds: 90,
      replayStore: {
        reserve: ({ key, expiresAt }) =>
          !!db
            .prepare("INSERT OR IGNORE INTO connect_replay VALUES(?,?)")
            .run(key, Math.ceil(expiresAt.getTime() / 1000)).changes,
      },
    });
    return result.jkt;
  } catch {
    throw new Problem(
      "Dovada dispozitivului a expirat sau este invalidă.",
      401,
    );
  }
}
const label = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[\p{L}\p{N}_. -]+$/u);
const secret = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export function pair(
  db: DatabaseSync,
  jkt: string,
  json: unknown,
  origin: string,
) {
  const { name, version } = z
    .object({ name: label, version: label })
    .strict()
    .parse(json);
  const code = randomBytes(4).toString("hex").toUpperCase(),
    key = token(),
    browserCode = token();
  db.prepare(
    "INSERT INTO connect_codes(secret,code,jkt,name,version,expires,poll,handoff) VALUES(?,?,?,?,?,?,?,?)",
  ).run(
    hash(key),
    code,
    jkt,
    name,
    version,
    now() + 300,
    now() + 4,
    hash(browserCode),
  );
  return {
    deviceCode: key,
    browserCode,
    userCode: code,
    verificationUri: origin + "/connect",
    expiresIn: 300,
    interval: 5,
  };
}
export function exchange(db: DatabaseSync, jkt: string, json: unknown) {
  const input = z
    .union([
      z.strictObject({ deviceCode: secret }),
      z.strictObject({ refreshToken: secret }),
    ])
    .parse(json);
  return transaction(db, () => {
    const t = now(),
      accessToken = token(),
      refreshToken = token();
    let id: string;
    if ("deviceCode" in input) {
      const h = hash(input.deviceCode);
      const grant = db
        .prepare(
          "SELECT * FROM connect_codes WHERE secret=? AND jkt=? AND expires>?",
        )
        .get(h, jkt, t);
      if (!grant || grant.denied)
        throw new Problem("Asociere refuzată sau expirată.", 403);
      if ((grant.poll as number) > t)
        throw new Problem("Încearcă mai târziu.", 429);
      if (!grant.owner) {
        db.prepare("UPDATE connect_codes SET poll=? WHERE secret=?").run(
          t + 4,
          h,
        );
        return { pending: true };
      }
      id = randomUUID();
      db.prepare("DELETE FROM connect_codes WHERE secret=?").run(h);
      db.prepare(
        "INSERT INTO connected_devices(id,owner,jkt,name,version,created,seen,expires,renew) VALUES(?,?,?,?,?,?,?,?,?)",
      ).run(
        id,
        grant.owner,
        jkt,
        grant.name,
        grant.version,
        t,
        t,
        0,
        t + 30 * 86400,
      );
    } else {
      const row = db
        .prepare(
          "SELECT id FROM connected_devices WHERE refresh=? AND jkt=? AND revoked IS NULL AND renew>?",
        )
        .get(hash(input.refreshToken), jkt, t);
      if (!row) throw new Problem("Reconectează dispozitivul.", 403);
      id = String(row.id);
    }
    const account = db
      .prepare(
        `UPDATE connected_devices SET access=?,refresh=?,expires=?,seen=? WHERE id=?
  RETURNING owner,(SELECT username FROM user WHERE user.id=connected_devices.owner) AS username`,
      )
      .get(hash(accessToken), hash(refreshToken), t + 600, t, id)!;
    return {
      accessToken,
      refreshToken,
      deviceId: id,
      owner: account.owner,
      username: account.username,
      expiresIn: 600,
    };
  });
}
export type Device = {
  id: string;
  owner: string;
  username: string;
  admin: number;
};
export async function authenticate(
  db: DatabaseSync,
  req: Request,
  origin: string,
) {
  const access = /^DPoP ([A-Za-z0-9_-]{43})$/.exec(
    req.headers.get("authorization") || "",
  )?.[1];
  if (!access) throw new Problem("Autentificare necesară.", 401);
  const jkt = await proof(db, req, origin, access);
  const device = db
    .prepare(
      `SELECT d.id,d.owner,u.username,u.id=p.admin AS admin FROM connected_devices d JOIN user u ON d.owner=u.id CROSS JOIN panel p
 WHERE access=? AND jkt=? AND revoked IS NULL AND expires>? AND renew>?`,
    )
    .get(hash(access), jkt, now(), now()) as Device | undefined;
  if (!device) throw new Problem("Acces expirat.", 401);
  limit(device.id, 120);
  db.prepare("UPDATE connected_devices SET seen=? WHERE id=? AND seen<?").run(
    now(),
    device.id,
    now() - 60,
  );
  return device;
}

// Only a loopback form POST may establish this browser-bound, short-lived
// cookie. A URL, clipboard value or manual user code alone cannot auto-approve.
export const handoffCookie = (origin: string) =>
  (origin.startsWith("https:") ? "__Host-" : "") + "printhub-connect";

export function localCode(db: DatabaseSync, handoff?: string) {
  if (!handoff || !secret.safeParse(handoff).success || !enabled(db)) return;
  return db
    .prepare(
      "SELECT code FROM connect_codes WHERE handoff=? AND owner IS NULL AND denied=0 AND expires>?",
    )
    .get(hash(handoff), now())?.code as string | undefined;
}

export function linkLocal(
  db: DatabaseSync,
  user: Viewer,
  code: unknown,
  handoff?: string,
) {
  limit("link:" + user.id, 15);
  if (
    !handoff ||
    !code ||
    localCode(db, handoff) !== code ||
    !db
      .prepare(
        "UPDATE connect_codes SET owner=?,handoff=NULL WHERE handoff=? AND code=? AND owner IS NULL AND denied=0 AND expires>?",
      )
      .run(user.id, hash(handoff), String(code), now()).changes
  )
    throw new Problem(
      "Cererea a expirat. Reia asocierea din PrintHub Connect.",
      403,
    );
}
