import { randomUUID, createHash } from "node:crypto";
import type { Viewer } from "../server";
import type { DatabaseSync } from "node:sqlite";
import { PDFDocument } from "pdf-lib";
import { z } from "zod";
import {
  bridge,
  accountBusy,
  getLive,
  printOptions,
  Problem,
} from "../printing";
import { permits, preferences } from "../preferences";
import { uploads, prepareUpload } from "../uploads";
import { enabled, hash, now, transaction, type Device } from "./devices";

type Queue = {
  name: string;
  uuid: string;
  media: string[];
  colors: string[];
  sides: string[];
  maxCopies: number;
  accepting: boolean;
};
type Live = Awaited<ReturnType<typeof getLive>>;
const key = (p: Queue) => hash(JSON.stringify([p.uuid, p.name]));
async function queues() {
  try {
    return await bridge<Queue[]>("connect-printers", {});
  } catch {
    throw new Problem("CUPS indisponibil.", 503);
  }
}
const allowed = (db: DatabaseSync, d: Device, name: string) =>
  d.admin || permits(preferences(db, d.owner), name);
export async function printers(db: DatabaseSync, d: Device) {
  const list = await queues();
  const live = await getLive(db);
  return list
    .filter((p) => allowed(db, d, p.name))
    .map((p) => ({
      printerId: key(p),
      name: p.name,
      media: p.media,
      colors: p.colors,
      sides: p.sides,
      maxCopies: p.maxCopies,
      accepting: p.accepting,
      status:
        live.printers.find((l) => l.name === p.name)?.status ?? "Necunoscută",
    }));
}
const metadata = z.strictObject({
  clientJobId: z.uuid(),
  printerId: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  title: z
    .string()
    .trim()
    .min(1)
    .max(150)
    .regex(/^[^\x00-\x1f\x7f]+$/),
  options: z.strictObject({
    copies: z.int().min(1).max(99),
    media: z.enum(["A4", "A5", "Letter"]),
    colorMode: z.enum(["color", "monochrome"]),
    sides: z.enum(["one-sided", "two-sided-long-edge", "two-sided-short-edge"]),
  }),
});
function validOptions(p: Queue, options: Record<string, string>) {
  return (
    p.colors.includes(options["print-color-mode"]) &&
    p.media.includes(options.media) &&
    p.sides.includes(options.sides) &&
    Number(options.copies) <= p.maxCopies
  );
}
function existing(
  db: DatabaseSync,
  device: string,
  client: string,
  fingerprint: string,
) {
  const row = db
    .prepare(
      "SELECT id,fingerprint,removed FROM connect_requests WHERE device=? AND client=?",
    )
    .get(device, client);
  if (!row) return;
  if (row.fingerprint !== fingerprint)
    throw new Problem("Această cheie aparține altei cereri.", 409);
  if (row.removed) throw new Problem("Lucrare eliminată.", 410);
  return { jobId: String(row.id), clientJobId: client };
}
function active(db: DatabaseSync, d: Device) {
  return (
    enabled(db) &&
    !accountBusy(d.owner) &&
    db
      .prepare(
        "SELECT 1 FROM connected_devices WHERE id=? AND owner=? AND revoked IS NULL AND renew>?",
      )
      .get(d.id, d.owner, now())
  );
}
export async function accept(
  db: DatabaseSync,
  d: Device,
  payload: unknown,
  idem: string | null,
  bytes: Buffer,
) {
  const m = metadata.parse(payload);
  if (idem !== m.clientJobId)
    throw new Problem("Cheia cererii nu corespunde lucrării.");
  const fp = createHash("sha256")
    .update(JSON.stringify(m))
    .update(bytes)
    .digest("hex");
  if (!active(db, d)) throw new Problem("Acces revocat.", 403);
  const previous = existing(db, d.id, m.clientJobId, fp);
  if (previous) return previous;
  const policy = uploads(db);
  if (!policy.formats.includes("pdf"))
    throw new Problem("PDF dezactivat.", 415);
  if (bytes.subarray(0, 5).toString() !== "%PDF-")
    throw new Problem("Se acceptă numai PDF.", 415);
  const pdf = await prepareUpload(policy, bytes, "Connect.pdf", false);
  let pages = 0;
  try {
    pages = (
      await PDFDocument.load(pdf, { updateMetadata: false })
    ).getPageCount();
  } catch {}
  if (!pages) throw new Problem("PDF deteriorat, protejat sau gol.", 422);
  const printer = (await queues()).find((p) => key(p) === m.printerId);
  if (!printer || !allowed(db, d, printer.name))
    throw new Problem("Imprimantă indisponibilă pentru cont.", 403);
  const options = printOptions({
    ...m.options,
    "print-color-mode": m.options.colorMode,
  });
  delete options["print-scaling"];
  options.sides = m.options.sides;
  if (!validOptions(printer, options))
    throw new Problem("Opțiuni nesuportate de imprimantă.", 422);
  if (!printer.accepting) throw new Problem("Coada nu acceptă lucrări.", 503);
  return transaction(db, () => {
    if (!active(db, d)) throw new Problem("Acces revocat.", 403);
    const saved = existing(db, d.id, m.clientJobId, fp);
    if (saved) return saved;
    const backlog = db
      .prepare(
        "SELECT count(*) AS n FROM documents WHERE owner=? AND cups IS NULL",
      )
      .get(d.owner);
    if (Number(backlog?.n) >= 12)
      throw new Problem("Prea multe documente în așteptare.", 429);
    const id = randomUUID(),
      t = now();
    db.prepare(
      `INSERT INTO documents(id,owner,author,title,printer,created,options,pdf,pages,source)
  VALUES(?,?,?,?,?,?,?,?,?,'Windows Connect')`,
    ).run(
      id,
      d.owner,
      d.username,
      m.title,
      printer.name,
      t,
      JSON.stringify(options),
      pdf,
      pages,
    );
    db.prepare(
      "INSERT INTO connect_requests(id,device,client,fingerprint,target,phase,created) VALUES(?,?,?,?,?,'QUEUED',?)",
    ).run(id, d.id, m.clientJobId, fp, m.printerId, t);
    return { jobId: id, clientJobId: m.clientJobId };
  });
}
type Row = {
  id: string;
  device: string | null;
  client: string;
  target: string;
  phase: string;
  created: number;
  started: number;
  uuid: string | null;
  printer: string;
  state: number;
  title: string | null;
  pages: number | null;
  bytes: number | null;
  cups: number | null;
  owner: string;
  options: string;
};
const select = `SELECT r.*,d.printer,d.state,d.cups,d.owner,d.options,d.title,d.pages,length(d.pdf) AS bytes FROM connect_requests r LEFT JOIN documents d ON r.id=d.id`;
export function pending(
  db: DatabaseSync,
  user: { id: string; admin: boolean },
) {
  return db
    .prepare(
      `SELECT r.id,d.title,d.printer,r.phase,d.author,r.started FROM connect_requests r JOIN documents d ON d.id=r.id
 WHERE d.cups IS NULL AND (d.owner=? OR ?=1) ORDER BY r.created`,
    )
    .all(user.id, Number(user.admin));
}
export function stopWaiting(
  db: DatabaseSync,
  id: string,
  phase: "FAILED" | "CANCELED",
  expected = "QUEUED",
) {
  transaction(db, () => {
    if (
      !db
        .prepare("SELECT 1 FROM connect_requests WHERE id=? AND phase=?")
        .get(id, expected)
    )
      throw new Problem("Lucrarea a fost deja preluată.", 409);
    db.prepare("DELETE FROM documents WHERE id=? AND cups IS NULL").run(id);
    db.prepare("UPDATE connect_requests SET phase=? WHERE id=?").run(phase, id);
  });
}
// Do not guess the outcome of an interrupted CUPS request. Only an administrator
// may discard an unresolved record after a fresh check and explicit confirmation.
export async function dismissUnknown(
  db: DatabaseSync,
  user: Viewer,
  id: string,
) {
  if (!user.admin) throw new Problem("Doar pentru administratori.", 403);
  const row = db
    .prepare(
      "SELECT started FROM connect_requests WHERE id=? AND phase='UNKNOWN' AND started<?",
    )
    .get(id, now() - 300);
  if (!row)
    throw new Problem(
      "Așteaptă cel puțin cinci minute pentru reconciliere.",
      409,
    );
  const live = await bridge<Live>("snapshot");
  if (live.jobs.some((j) => j.title === "PrintHub-" + id))
    throw new Problem("Lucrarea există încă în CUPS.", 409);
  stopWaiting(db, id, "FAILED", "UNKNOWN");
}
function reconcile(db: DatabaseSync, live: Live) {
  for (const row of db
    .prepare(
      select +
        " WHERE r.phase='UNKNOWN' OR (r.phase='SUBMITTING' AND r.started<?)",
    )
    .all(now() - 60) as Row[]) {
    const matches = live.jobs.filter(
      (j) =>
        j.title === "PrintHub-" + row.id &&
        j.printer === row.printer &&
        j.author === "admin" &&
        j.created >= row.started - 5 &&
        j.created <= row.started + 90,
    );
    if (matches.length === 1)
      submitted(db, row.id, matches[0].cups, matches[0].uuid);
    else
      db.prepare(
        "UPDATE connect_requests SET phase='UNKNOWN' WHERE id=? AND phase='SUBMITTING'",
      ).run(row.id);
  }
}
function submitted(
  db: DatabaseSync,
  id: string,
  cups: number,
  uuid: string | null,
) {
  transaction(db, () => {
    db.prepare("UPDATE documents SET cups=? WHERE id=? AND cups IS NULL").run(
      cups,
      id,
    );
    db.prepare(
      "UPDATE connect_requests SET phase='SUBMITTED',uuid=? WHERE id=?",
    ).run(uuid, id);
  });
}
// Never retry a submission once the process may have called printFile.
export async function dispatch(db: DatabaseSync, live: Live) {
  reconcile(db, live);
  const row = db
    .prepare(
      select + " WHERE r.phase='QUEUED' ORDER BY r.created,r.rowid LIMIT 1",
    )
    .get() as Row | undefined;
  if (!row) return;
  const list = await queues();
  if (
    !db
      .prepare("SELECT 1 FROM connect_requests WHERE id=? AND phase='QUEUED'")
      .get(row.id)
  )
    return;
  const device = db
    .prepare(
      "SELECT d.id,d.owner,u.username,u.id=p.admin AS admin FROM connected_devices d JOIN user u ON d.owner=u.id CROSS JOIN panel p WHERE d.id=?",
    )
    .get(row.device) as Device | undefined;
  const printer = list.find(
    (p) => key(p) === row.target && p.name === row.printer,
  );
  const options = JSON.parse(row.options);
  const policy = uploads(db);
  if (
    !device ||
    !active(db, device) ||
    !printer ||
    !allowed(db, device, row.printer) ||
    !validOptions(printer, options) ||
    !policy.formats.includes("pdf") ||
    now() - row.created > 86400
  )
    return stopWaiting(db, row.id, "FAILED");
  const doc = db
    .prepare(
      "SELECT pdf FROM documents WHERE id=? AND owner=? AND cups IS NULL",
    )
    .get(row.id, device.owner);
  if (
    !doc ||
    !(doc.pdf instanceof Uint8Array) ||
    doc.pdf.length > policy.maxMB * 1024 * 1024 ||
    !printer.accepting
  )
    return stopWaiting(db, row.id, "FAILED");
  if (
    !db
      .prepare(
        "UPDATE connect_requests SET started=?,phase='SUBMITTING' WHERE id=? AND phase='QUEUED'",
      )
      .run(now(), row.id).changes
  )
    return;
  try {
    const result = await bridge<{ id: number; rejected?: boolean }>(
      "print",
      {
        printer: row.printer,
        expectedUuid: printer.uuid,
        title: "PrintHub-" + row.id,
        options,
      },
      doc.pdf,
    );
    if (result.rejected) return stopWaiting(db, row.id, "FAILED", "SUBMITTING");
    if (!Number.isSafeInteger(result.id) || result.id <= 0) throw new Error();
    submitted(db, row.id, result.id, null);
  } catch {
    db.prepare(
      "UPDATE connect_requests SET phase='UNKNOWN' WHERE id=? AND phase='SUBMITTING'",
    ).run(row.id);
  }
}
const statuses = [
  "UNKNOWN",
  "",
  "",
  "PENDING",
  "HELD",
  "PROCESSING",
  "STOPPED",
  "CANCELED",
  "FAILED",
  "COMPLETED",
];
function match(row: Row, j: Live["jobs"][number]) {
  return (
    row.cups === j.cups &&
    j.title === "PrintHub-" + row.id &&
    j.printer === row.printer &&
    (!row.uuid || row.uuid === j.uuid)
  );
}
export async function report(
  db: DatabaseSync,
  d: Device,
  filter: { id?: string; client?: string; offset?: number },
) {
  const rows = db
    .prepare(
      select +
        ` WHERE r.device=? AND (? IS NULL OR r.id=?) AND (? IS NULL OR r.client=?) ORDER BY r.created DESC,r.rowid DESC LIMIT 50 OFFSET ?`,
    )
    .all(
      d.id,
      filter.id ?? null,
      filter.id ?? null,
      filter.client ?? null,
      filter.client ?? null,
      filter.offset ?? 0,
    ) as Row[];
  if ((filter.client || filter.id) && !rows.length)
    throw new Problem("Lucrare inexistentă.", 404);
  const live = rows.some((r) => r.cups && r.state < 7)
    ? await getLive(db).catch(() => null)
    : null;
  return rows.map((row) => {
    const j = live?.jobs.find((j) => match(row, j));
    if (j?.uuid && !row.uuid)
      db.prepare(
        "UPDATE connect_requests SET uuid=? WHERE id=? AND uuid IS NULL",
      ).run(j.uuid, row.id);
    const status =
      row.phase !== "SUBMITTED"
        ? row.phase
        : statuses[j?.state ?? (row.state >= 7 ? row.state : 0)] || "UNKNOWN";
    return {
      jobId: row.id,
      clientJobId: row.client,
      status,
      printer: row.printer,
      created: row.created,
      title: row.title,
      pages: row.pages,
      bytes: row.bytes,
      printerStatus:
        live?.printers.find((p) => p.name === row.printer)?.status ?? null,
    };
  });
}
export async function cancel(db: DatabaseSync, d: Device, id: string) {
  const row = db
    .prepare(select + " WHERE r.device=? AND r.id=?")
    .get(d.id, id) as Row | undefined;
  if (!row) throw new Problem("Lucrare inexistentă.", 404);
  if (row.phase === "QUEUED") return stopWaiting(db, id, "CANCELED");
  if (row.phase !== "SUBMITTED")
    throw new Problem("Anulare indisponibilă.", 409);
  const j = (await getLive(db)).jobs.find((j) => match(row, j));
  if (!active(db, d) || !j || j.state >= 7)
    throw new Problem("Anulare indisponibilă.", 409);
  const response = await bridge<{ gone?: boolean }>("cancel", j);
  if (response.gone) throw new Problem("Anulare indisponibilă.", 409);
}
