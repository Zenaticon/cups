import "server-only";
import { generateVAPIDKeys, sendNotification } from "web-push";
import { z } from "zod";
import type { DatabaseSync } from "node:sqlite";
import type { Printer } from "./model";
import { wantsAlert } from "./events";
import { preferences, primary } from "./preferences";
import { mail, canMail } from "./mail";

function keys(db: DatabaseSync) {
  let row = db.prepare("SELECT value FROM config WHERE key='push'").get();
  if (!row) {
    db.prepare("INSERT OR IGNORE INTO config VALUES('push',?)").run(
      JSON.stringify(generateVAPIDKeys()),
    );
    row = db.prepare("SELECT value FROM config WHERE key='push'").get()!;
  }
  return JSON.parse(String(row.value)) as {
    publicKey: string;
    privateKey: string;
  };
}
export function pushKey(db: DatabaseSync) {
  return keys(db).publicKey;
}

const subscription = z.object({
  endpoint: z
    .string()
    .url()
    .max(4096)
    .refine((v) => {
      const u = new URL(v);
      return (
        u.protocol === "https:" &&
        !u.port &&
        !u.username &&
        !u.password &&
        [
          "fcm.googleapis.com",
          "push.services.mozilla.com",
          "push.apple.com",
          "notify.windows.com",
        ].some((host) => u.hostname === host || u.hostname.endsWith("." + host))
      );
    }),
  keys: z.object({ auth: z.string().max(128), p256dh: z.string().max(256) }),
});
export function subscribe(db: DatabaseSync, id: string, value: unknown) {
  const sub = subscription.parse(value);
  db.prepare("INSERT OR REPLACE INTO subscriptions VALUES(?,?,?)").run(
    sub.endpoint,
    id,
    JSON.stringify(sub),
  );
}

export async function observe(
  db: DatabaseSync,
  printers: Printer[],
  system: string | null,
) {
  const changed = new Map<string, { previous: string; state: string }>();
  for (const p of printers) {
    const old = db
      .prepare("SELECT value FROM status_cache WHERE printer=?")
      .get(p.name);
    const state = p.status + (p.accepting ? "" : " · coadă închisă");
    if (old?.value === state) continue;
    db.prepare("INSERT OR REPLACE INTO status_cache VALUES(?,?)").run(
      p.name,
      state,
    );
    if (old) changed.set(p.name, { previous: String(old.value), state });
  }
  if (!changed.size) return;
  const users = db
    .prepare(
      "SELECT u.id,u.email,u.emailVerified FROM user u JOIN preferences p ON p.uid=u.id WHERE p.browser=1 OR p.emailAlert=1",
    )
    .all();
  for (const user of users) {
    const id = String(user.id);
    const prefs = preferences(db, id);
    const name = primary(prefs, printers, system);
    if (!name || !changed.has(name)) continue;
    const { previous, state } = changed.get(name)!;
    const body = name + " · " + state;
    if (
      prefs.emailAlert &&
      user.emailVerified &&
      canMail &&
      wantsAlert(prefs.emailEvents, previous, state)
    ) {
      try {
        await mail(String(user.email), {
          kind: "printer",
          printer: name,
          status: state,
          url: new URL("/imprimante", process.env.BETTER_AUTH_URL).href,
        });
      } catch {
        console.error("Eroare notificare SMTP");
      }
    }
    if (prefs.browser && wantsAlert(prefs.browserEvents, previous, state))
      for (const item of db
        .prepare("SELECT sub,endpoint FROM subscriptions WHERE uid=?")
        .all(id)) {
        try {
          await sendNotification(
            JSON.parse(String(item.sub)),
            JSON.stringify({ body, name }),
            {
              TTL: 300,
              timeout: 10000,
              vapidDetails: {
                ...keys(db),
                subject: process.env.GMAIL_USER
                  ? "mailto:" + process.env.GMAIL_USER
                  : process.env.BETTER_AUTH_URL!,
              },
            },
          );
        } catch (e) {
          if ([404, 410].includes((e as { statusCode: number }).statusCode))
            db.prepare("DELETE FROM subscriptions WHERE endpoint=?").run(
              item.endpoint,
            );
          else console.error("Eroare notificare Web Push");
        }
      }
  }
}
