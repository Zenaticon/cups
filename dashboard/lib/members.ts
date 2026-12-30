import "server-only";
import { z } from "zod";
import type { DatabaseSync } from "node:sqlite";
import type { Viewer } from "./server";
import { settings, server } from "./server";
import { transaction } from "./connect/devices";
import { allEvents } from "./events";
import { preferences } from "./preferences";
import { Problem, purgeDocuments, bridge } from "./printing";
import { canMail, sendLink } from "./mail";
import { pushKey, subscribe } from "./notifications";
import type { Printer, Member } from "./model";

export function members(db: DatabaseSync) {
  const admin = settings(db).admin;
  const rows = db
    .prepare(
      `SELECT u.id,u.email,u.username,u.emailVerified,p.allowed,
 (SELECT COUNT(*) FROM documents d WHERE d.owner=u.id AND d.cups IS NOT NULL) count
 FROM user u LEFT JOIN preferences p ON p.uid=u.id ORDER BY username`,
    )
    .all();
  return rows.map((u) => ({
    ...u,
    admin: u.id === admin,
    emailVerified: !!u.emailVerified,
    allowed: u.allowed ? JSON.parse(String(u.allowed)) : null,
  })) as Member[];
}

const profile = z.object({
  username: z
    .string()
    .trim()
    .min(3)
    .max(30)
    .regex(/^[A-Za-z0-9._]+$/)
    .toLowerCase(),
  email: z.string().trim().email().max(254).toLowerCase(),
});
export const userActions = [
  "prune",
  "wipe",
  "profile",
  "deleteAccount",
  "adminEdit",
  "invite",
  "preferences",
  "alertEvents",
  "alertRules",
  "defaultPrinter",
  "verifyCurrent",
];
export async function account(
  req: Request,
  user: Viewer,
  action: string,
  data: Record<string, unknown>,
) {
  const { db, auth, origin } = await server();
  if (!user.admin && ["adminEdit", "invite"].includes(action))
    throw new Problem("Acces interzis.", 403);
  if (action === "prune" || action === "wipe") {
    if (data.confirm !== true || "id" in data || "owner" in data)
      throw new Problem("Confirmă ștergerea propriilor documente.");
    if (action === "wipe") return purgeDocuments(db, user.id, "wipe");
    if (
      typeof data.days !== "number" ||
      ![1, 7, 30, 60, 90].includes(data.days)
    )
      throw new Problem("Perioadă invalidă.");
    return purgeDocuments(db, user.id, data.days);
  }
  if (action === "defaultPrinter") {
    const name = String(data.printer);
    const p = preferences(db, user.id);
    if (p.allowed && !p.allowed.includes(name))
      throw new Problem("Imprimantă restricționată.", 403);
    const result = await bridge<{ printers: Printer[] }>("snapshot");
    if (!result.printers.some((q) => q.name === name))
      throw new Problem("Imprimantă indisponibilă.");
    db.prepare(
      "INSERT INTO preferences(uid,primaryName) VALUES(?,?) ON CONFLICT(uid) DO UPDATE SET primaryName=excluded.primaryName",
    ).run(user.id, name);
    return {};
  }
  if (action === "verifyCurrent") {
    if (!canMail) throw new Problem("Configurează Gmail SMTP.");
    await auth.api.sendVerificationEmail({
      headers: req.headers,
      body: { email: user.email, callbackURL: "/cont" },
    });
    return { message: "Verifică linkul primit prin email." };
  }
  if (action === "alertRules") {
    const events = z.array(z.enum(allEvents)).max(allEvents.length);
    const rules = z
      .strictObject({
        browser: z.boolean(),
        emailAlert: z.boolean(),
        browserEvents: events,
        emailEvents: events,
        subscription: z.unknown().optional(),
        localOnly: z.boolean().optional(),
      })
      .parse(data);
    return transaction(db, () => {
      const current = preferences(db, user.id);
      if (
        rules.emailAlert &&
        !current.emailAlert &&
        (!user.emailVerified || !canMail)
      )
        throw new Problem("Verifică adresa și configurarea Gmail SMTP.");
      if (!rules.browser)
        db.prepare("DELETE FROM subscriptions WHERE uid=?").run(user.id);
      else if (rules.subscription) subscribe(db, user.id, rules.subscription);
      else if (!current.browser && !rules.localOnly)
        throw new Problem("Lipsește abonamentul push.");
      db.prepare(
        `INSERT INTO preferences(uid,browser,emailAlert,browserEvents,emailEvents) VALUES(?,?,?,?,?)
        ON CONFLICT(uid) DO UPDATE SET browser=excluded.browser,emailAlert=excluded.emailAlert,
        browserEvents=excluded.browserEvents,emailEvents=excluded.emailEvents`,
      ).run(
        user.id,
        Number(rules.browser),
        Number(rules.emailAlert),
        JSON.stringify([...new Set(rules.browserEvents)]),
        JSON.stringify([...new Set(rules.emailEvents)]),
      );
      return {};
    });
  }
  if (action === "alertEvents") {
    const { channel, events } = z
      .object({
        channel: z.enum(["browser", "email"]),
        events: z.array(z.enum(allEvents)).max(allEvents.length),
      })
      .strict()
      .parse(data);
    const column = channel === "browser" ? "browserEvents" : "emailEvents";
    db.prepare(
      `INSERT INTO preferences(uid,${column}) VALUES(?,?) ON CONFLICT(uid) DO UPDATE SET ${column}=excluded.${column}`,
    ).run(user.id, JSON.stringify([...new Set(events)]));
    return {};
  }
  if (action === "preferences") {
    if (typeof data.enabled !== "boolean")
      throw new Problem("Setare invalidă.");
    if (data.channel === "browser") {
      if (data.enabled === true) {
        if (data.localOnly !== true) subscribe(db, user.id, data.subscription);
      } else db.prepare("DELETE FROM subscriptions WHERE uid=?").run(user.id);
    } else if (data.channel === "email") {
      if (data.enabled && (!user.emailVerified || !canMail))
        throw new Problem("Verifică adresa și configurarea Gmail SMTP.");
    } else throw new Problem("Canal invalid.");
    const column = data.channel === "browser" ? "browser" : "emailAlert";
    db.prepare(
      "INSERT INTO preferences(uid," +
        column +
        ") VALUES(?,?) ON CONFLICT(uid) DO UPDATE SET " +
        column +
        "=excluded." +
        column,
    ).run(user.id, data.enabled === true ? 1 : 0);
    return {};
  }
  const id = action === "profile" ? user.id : String(data.id || user.id);
  if (!user.admin && id !== user.id) throw new Problem("Acces interzis.", 403);
  if (action === "deleteAccount") {
    if (id === settings(db).admin)
      throw new Problem("Contul de administrator nu poate fi șters.", 403);
    if (!db.prepare("SELECT id FROM user WHERE id=?").get(id))
      throw new Problem("Cont inexistent.", 404);
    try {
      await auth.api.verifyPassword({
        body: { password: String(data.password || "") },
        headers: req.headers,
      });
    } catch {
      throw new Problem("Parola curentă este incorectă.", 403);
    }
    await purgeDocuments(db, id, "account");
    return {};
  }
  const parsed = profile.safeParse(data);
  if (!parsed.success)
    throw new Problem(
      "Verifică adresa și numele de utilizator (3–30 de litere, cifre, punct sau _).",
    );
  const { email, username } = parsed.data;
  const invited = action === "invite";
  const previous = invited
    ? null
    : db.prepare("SELECT email,username FROM user WHERE id=?").get(id);
  if (!invited && !previous) throw new Problem("Cont inexistent.", 404);
  if (
    db
      .prepare(
        "SELECT id FROM user WHERE (email=? OR lower(username)=?) AND id<>?",
      )
      .get(email, username, invited ? "" : id)
  )
    throw new Problem("Adresa sau numele este deja folosit.");
  let allowed: string | null = null;
  if (action !== "profile" && data.allowed !== null) {
    const list = z.array(z.string().max(127)).parse(data.allowed);
    const { printers } = await bridge<{ printers: Printer[] }>("snapshot");
    if (list.some((n) => !printers.some((p) => p.name === n)))
      throw new Problem("Imprimantă necunoscută.");
    allowed = JSON.stringify([...new Set(list)]);
  }
  const changeEmail = previous?.email !== email;
  if (changeEmail) {
    if (!canMail)
      throw new Problem(
        "Configurează GMAIL_USER și GMAIL_APP_PASSWORD în Coolify.",
      );
    if (!invited && id === user.id) {
      try {
        await auth.api.verifyPassword({
          headers: req.headers,
          body: { password: String(data.password || "") },
        });
      } catch {
        throw new Problem("Parolă incorectă.", 403);
      }
    }
    try {
      await sendLink(
        db,
        origin,
        email,
        username,
        invited ? null : id,
        previous ? String(previous.email) : null,
        allowed,
      );
    } catch {
      throw new Problem(
        "Trimiterea prin Gmail a eșuat. Verifică setările SMTP.",
        502,
      );
    }
    if (invited) return { message: "Invitația a fost trimisă." };
  }
  db.prepare(
    "UPDATE user SET username=?,displayUsername=?,name=?,updatedAt=? WHERE id=?",
  ).run(username, username, username, Date.now(), id);
  if (action === "adminEdit" && id !== user.id) {
    db.prepare(
      "INSERT INTO preferences(uid,allowed) VALUES(?,?) ON CONFLICT(uid) DO UPDATE SET allowed=excluded.allowed",
    ).run(id, allowed);
  }
  return {
    message: changeEmail
      ? "Am trimis confirmarea la noua adresă."
      : "Profil actualizat.",
  };
}

export function extra(db: DatabaseSync, user: Viewer) {
  return {
    prefs: preferences(db, user.id),
    mail: canMail,
    publicKey: pushKey(db),
    members: user.admin ? members(db) : [],
  };
}
