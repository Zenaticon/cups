import "server-only";
import nodemailer from "nodemailer";
import { createHash, randomBytes } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

const smtpUser = process.env.GMAIL_USER;
const smtpPass = process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, "");
// Only a loopback SMTP sink is permitted for integration tests on localhost.
const local =
  process.env.PRINTHUB_TEST_SMTP === "1" &&
  /^http:\/\/localhost:\d+$/.test(process.env.BETTER_AUTH_URL || "");
export const canMail = local || !!(smtpUser && smtpPass);
const transport = nodemailer.createTransport(
  local
    ? { host: "127.0.0.1", port: 2525, secure: false }
    : {
        host: "smtp.gmail.com",
        port: 465,
        secure: true,
        auth: { user: smtpUser, pass: smtpPass },
        connectionTimeout: 10000,
        socketTimeout: 20000,
      },
);
export async function mail(to: string, subject: string, text: string) {
  if (!canMail) throw Error("SMTP neconfigurat");
  try {
    await transport.sendMail({
      from: {
        name: "PrintHub",
        address: local ? "test@example.com" : smtpUser!,
      },
      to: { name: "", address: to },
      subject: "PrintHub · " + subject,
      text,
      disableFileAccess: true,
      disableUrlAccess: true,
    });
  } catch {
    throw Error("Trimiterea prin SMTP a eșuat.");
  }
}

export function digest(value: string) {
  return createHash("sha256").update(value).digest("hex");
}
export type LinkData = {
  hash: string;
  target: string | null;
  email: string;
  username: string;
  previous: string | null;
  expires: number;
  allowed: string | null;
};
export function findLink(db: DatabaseSync, token: string) {
  return db
    .prepare("SELECT * FROM mail_links WHERE hash=? AND expires>?")
    .get(digest(token), Date.now()) as LinkData | undefined;
}
export async function sendLink(
  db: DatabaseSync,
  origin: string,
  email: string,
  username: string,
  target: string | null,
  previous: string | null,
  allowed: string | null,
) {
  const token = randomBytes(32).toString("base64url"),
    hash = digest(token);
  const subject = target
    ? "Confirmă noua adresă de email"
    : "Finalizează crearea contului";
  db.prepare("DELETE FROM mail_links WHERE expires<=?").run(Date.now());
  db.prepare("INSERT INTO mail_links VALUES(?,?,?,?,?,?,?)").run(
    hash,
    target,
    email,
    username,
    previous,
    Date.now() + 86400000,
    allowed,
  );
  try {
    await mail(
      email,
      subject,
      "Bună, " +
        username +
        "!\n\n" +
        subject +
        " urmând linkul de mai jos. Linkul este valabil 24 de ore și poate fi utilizat o singură dată.\n\n" +
        origin +
        "/login?confirm=" +
        token +
        "\n\nDacă nu ai solicitat această operație, ignoră mesajul.",
    );
    db.prepare(
      "DELETE FROM mail_links WHERE hash<>? AND (target=? OR email=?)",
    ).run(hash, target, email);
  } catch (e) {
    db.prepare("DELETE FROM mail_links WHERE hash=?").run(hash);
    throw e;
  }
}
