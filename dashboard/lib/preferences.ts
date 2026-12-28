import { allEvents, type PrinterEvent } from "./events";
import type { DatabaseSync } from "node:sqlite";
import type { Printer } from "./model";
export type Prefs = {
  primaryName: string | null;
  allowed: string[] | null;
  browser: boolean;
  emailAlert: boolean;
  browserEvents: PrinterEvent[];
  emailEvents: PrinterEvent[];
};
export function preferences(db: DatabaseSync, id: string): Prefs {
  const p = db.prepare("SELECT * FROM preferences WHERE uid=?").get(id);
  return {
    primaryName: (p?.primaryName as string) || null,
    allowed: p?.allowed ? JSON.parse(String(p.allowed)) : null,
    browser: !!p?.browser,
    emailAlert: !!p?.emailAlert,
    browserEvents: p?.browserEvents
      ? JSON.parse(String(p.browserEvents))
      : allEvents,
    emailEvents: p?.emailEvents ? JSON.parse(String(p.emailEvents)) : allEvents,
  };
}
export function permits(p: Prefs, name: string) {
  return !p.allowed || p.allowed.includes(name);
}
export function primary(p: Prefs, printers: Printer[], system: string | null) {
  const available = printers.map((x) => x.name).filter((n) => permits(p, n));
  return (
    [p.primaryName, system, ...available].find(
      (n) => n && available.includes(n),
    ) || null
  );
}
export function schema(db: DatabaseSync) {
  db.exec(`PRAGMA foreign_keys=ON;
 CREATE TABLE IF NOT EXISTS preferences(uid TEXT PRIMARY KEY REFERENCES user(id) ON DELETE CASCADE,
 primaryName TEXT,allowed TEXT,browser INTEGER DEFAULT 0,emailAlert INTEGER DEFAULT 0,legacy INTEGER DEFAULT 0);
 CREATE TABLE IF NOT EXISTS mail_links(hash TEXT PRIMARY KEY,target TEXT REFERENCES user(id) ON DELETE CASCADE,email TEXT,username TEXT,previous TEXT,expires INTEGER,allowed TEXT);
 CREATE TABLE IF NOT EXISTS subscriptions(endpoint TEXT PRIMARY KEY,uid TEXT REFERENCES user(id) ON DELETE CASCADE,sub TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS status_cache(printer TEXT PRIMARY KEY,value TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS config(key TEXT PRIMARY KEY,value TEXT NOT NULL);
 CREATE TRIGGER IF NOT EXISTS keep_admin BEFORE DELETE ON user WHEN OLD.id=(SELECT admin FROM panel WHERE id=1) BEGIN SELECT RAISE(ABORT,'Cannot remove administrator'); END;`);
  if (!db.prepare("SELECT 1 FROM config WHERE key='verification'").get()) {
    db.exec(
      "INSERT OR IGNORE INTO preferences(uid,legacy) SELECT id,1 FROM user; INSERT INTO config VALUES('verification','required')",
    );
  }
  const prefs = db.prepare("PRAGMA table_info(preferences)").all();
  for (const key of ["browserEvents", "emailEvents"])
    if (!prefs.some((c) => c.name === key))
      db.exec("ALTER TABLE preferences ADD COLUMN " + key + " TEXT");
  const columns = db.prepare("PRAGMA table_info(documents)").all();
  if (!columns.some((c) => c.name === "pages"))
    db.exec("ALTER TABLE documents ADD COLUMN pages INTEGER");
  if (!columns.some((c) => c.name === "source"))
    db.exec("ALTER TABLE documents ADD COLUMN source TEXT");
  if (!columns.some((c) => c.name === "impressions"))
    db.exec("ALTER TABLE documents ADD COLUMN impressions INTEGER");
  if (!columns.some((c) => c.name === "ink"))
    db.exec("ALTER TABLE documents ADD COLUMN ink TEXT");
  db.exec(
    "CREATE INDEX IF NOT EXISTS missing_pages ON documents(created DESC) WHERE pages IS NULL",
  );
}
