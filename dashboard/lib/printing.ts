import "server-only";
import { spawn } from "node:child_process";
import type { DatabaseSync } from "node:sqlite";
import { randomUUID, createHash } from "node:crypto";
import { maxUploadMB } from "./formats";
import { dimensions, pageIndices } from "./paper";
import { preferences, primary, permits } from "./preferences";
import { printingNow, waitForPrint } from "./job-state";
import { observe } from "./notifications";
import { PDFDocument, PageSizes, StandardFonts } from "pdf-lib";
import type { Viewer } from "./server";
import type { Job, Printer } from "./model";

export class Problem extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

const MB = 1024 * 1024;
type CupsJob = Omit<Job, "external" | "id" | "owner"> & { uuid: string };
type Live = { jobs: CupsJob[]; printers: Printer[]; primary: string | null };
type Doc = Pick<
  Job,
  "id" | "title" | "cups" | "printer" | "state" | "author" | "created"
> & {
  owner: string;
  source: string | null;
  impressions: number | null;
  options: string;
  bytes: number;
  ink: string | null;
  pages: number | null;
};
type Form = Record<string, unknown>;
let running = 0;
export function bridge<T>(
  action: string,
  params: Form = {},
  payload?: Uint8Array,
) {
  if (running >= 6)
    throw new Problem("Server ocupat. Reîncearcă în câteva secunde.", 503);
  running++;
  return new Promise<T>((resolve, reject) => {
    const p = spawn("/usr/bin/python3", ["bridge.py"], {
      timeout: 30000,
      env: {
        NODE_ENV: process.env.NODE_ENV,
        LANG: "C.UTF-8",
        PATH: "/usr/bin:/bin",
        CUPS_ADMIN_PASSWORD: process.env.CUPS_ADMIN_PASSWORD,
      },
    });
    let bytes = 0;
    const chunks: Buffer[] = [];
    p.stdout.on("data", (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > 21 * MB) p.kill();
      else chunks.push(chunk);
    });
    p.stderr.resume();
    p.stdin.on("error", reject);
    p.once("error", reject);
    p.once("close", (code) => {
      if (code !== 0)
        return reject(new Problem("Serviciul de imprimare nu răspunde.", 503));
      const buffer = Buffer.concat(chunks);
      if (action === "document" && buffer[0] !== 123)
        return resolve(buffer as T);
      try {
        const data = JSON.parse(buffer.toString("utf8"));
        if (data.error)
          reject(new Problem(data.error, data.conflict ? 409 : 422));
        else resolve(data);
      } catch {
        reject(new Problem("Răspuns CUPS nevalid.", 502));
      }
    });
    p.stdin.write(JSON.stringify({ ...params, action }) + "\n");
    p.stdin.end(payload);
  }).finally(() => {
    running--;
  });
}

const tag = (id: string) => "PrintHub-" + id;
const externalId = (j: CupsJob) =>
  "cups-" +
  createHash("sha256")
    .update(JSON.stringify([j.cups, j.uuid, j.title, j.created]))
    .digest("hex");
const columns =
  "id,owner,author,title,printer,created,cups,state,options,length(pdf) as bytes,pages,ink,source,impressions";
function owned(db: DatabaseSync, user: Viewer, id?: string) {
  let query = "SELECT " + columns + " FROM documents WHERE cups IS NOT NULL";
  const values: string[] = [];
  if (!user.admin) {
    query += " AND owner=?";
    values.push(user.id);
  }
  if (id) {
    query += " AND id=?";
    values.push(id);
  }
  return db.prepare(query + " ORDER BY created DESC").all(...values) as Doc[];
}
const matches = (doc: Doc, j: CupsJob) =>
  doc.cups === j.cups && j.title === tag(doc.id);
// Only load one archived PDF at a time on the Pi. A zero marks an unreadable document.
export async function backfillPages(db: DatabaseSync) {
  const next = db.prepare(
    "SELECT id,pdf FROM documents WHERE pages IS NULL ORDER BY created DESC LIMIT 1",
  );
  const save = db.prepare(
    "UPDATE documents SET pages=? WHERE id=? AND pages IS NULL",
  );
  for (let i = 0; i < 5; i++) {
    const row = next.get();
    if (!row) return;
    let count = 0;
    try {
      count = (
        await PDFDocument.load(row.pdf as Uint8Array, { updateMetadata: false })
      ).getPageCount();
    } catch {
      /* Keep the original file available for download. */
    }
    save.run(count, row.id);
  }
}
let ongoing: Promise<Live> | null = null;
export async function getLive(db: DatabaseSync) {
  if (!ongoing) {
    ongoing = bridge<Live>("snapshot")
      .then((live) => {
        // Keep native events and the document archive in sync even when no browser is open.
        const update = db.prepare(
          `UPDATE documents SET state=?,ink=COALESCE(?,ink),impressions=COALESCE(?,impressions)
           WHERE cups=? AND id=? AND (state<>? OR (? IS NOT NULL AND ink IS NOT ?) OR (? IS NOT NULL AND impressions IS NOT ?))`,
        );
        for (const j of live.jobs) {
          if (!j.title?.startsWith("PrintHub-")) continue;
          update.run(
            j.state,
            j.ink,
            j.impressions,
            j.cups,
            j.title.slice(9),
            j.state,
            j.ink,
            j.ink,
            j.impressions,
            j.impressions,
          );
        }
        void observe(db, live.printers, live.primary).catch(() =>
          console.error("Eroare monitor notificări"),
        );
        return live;
      })
      .finally(() => {
        ongoing = null;
      });
  }
  return ongoing;
}

export async function purgeDocuments(
  db: DatabaseSync,
  id: string,
  scope: "account" | "wipe" | number,
) {
  if (
    deleting.has(id) ||
    db.prepare("SELECT 1 FROM documents WHERE owner=? AND cups IS NULL").get(id)
  )
    throw new Problem("Așteaptă terminarea operației curente.", 409);
  deleting.add(id);
  try {
    const before =
      typeof scope === "number"
        ? Math.floor(Date.now() / 1000) - scope * 86400
        : Number.MAX_SAFE_INTEGER;
    const docs = db
      .prepare("SELECT id,cups FROM documents WHERE owner=? AND created<?")
      .all(id, before);
    if (docs.length) {
      const ids = new Map(docs.map((d) => [d.cups, tag(String(d.id))]));
      const matchesOwner = (j: CupsJob) => ids.get(j.cups) === j.title;
      const live = await bridge<Live>("snapshot");
      if (live.jobs.some((j) => matchesOwner(j) && printingNow(j)))
        throw new Problem(waitForPrint, 409);
      // Query every archived ID directly, including jobs omitted from Get-Jobs.
      const jobs = docs.map((d) => ({
        cups: d.cups,
        title: tag(String(d.id)),
      }));
      for (let i = 0; i < jobs.length; i += 50)
        await bridge("purge", { jobs: jobs.slice(i, i + 50) });
    }
    db.exec("BEGIN IMMEDIATE");
    try {
      const removed = db
        .prepare("DELETE FROM documents WHERE owner=? AND created<?")
        .run(id, before);
      if (scope === "account") {
        for (const table of ["session", "account", "twoFactor", "passkey"])
          db.prepare("DELETE FROM " + table + " WHERE userId=?").run(id);
        db.prepare("DELETE FROM user WHERE id=?").run(id);
      }
      db.exec("COMMIT");
      return { removed: Number(removed.changes) };
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  } finally {
    deleting.delete(id);
  }
}
const deleting = new Set<string>();
export const accountBusy = (id: string) => deleting.has(id);
export async function snapshot(db: DatabaseSync, user: Viewer) {
  let live: Live = { printers: [], jobs: [], primary: null },
    offline = false;
  try {
    live = await getLive(db);
  } catch {
    offline = true;
  }
  const prefs = preferences(db, user.id);
  const docs = owned(db, user);
  const byId = new Map(live.jobs.map((j) => [j.cups, j]));
  const jobs: Job[] = docs.map((d) => {
    const j = byId.get(d.cups);
    let state = d.state,
      message = "";
    if (j && matches(d, j)) {
      state = j.state;
      message = j.message;
      byId.delete(d.cups);
      if (state !== d.state)
        db.prepare("UPDATE documents SET state=? WHERE id=?").run(state, d.id);
    } else if (!offline && state < 7) state = 0;
    return {
      owner: d.owner,
      source: d.source ?? "Necunoscut",
      copies: Number(JSON.parse(d.options).copies) || 1,
      impressions: d.impressions,
      pages: d.pages || (j && matches(d, j) ? j.pages : null),
      bytes: d.bytes,
      ink: d.ink,
      id: d.id,
      cups: d.cups,
      author: d.author,
      printer: d.printer,
      title: d.title,
      created: d.created,
      state,
      message,
      external: false,
    };
  });
  if (user.admin)
    for (const j of byId.values()) {
      const orphan =
        j.author === "admin" &&
        /^PrintHub-[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(j.title);
      jobs.push({
        ...j,
        owner: null,
        id: externalId(j),
        external: !orphan,
        ...(orphan && {
          title: "Lucrare PrintHub #" + j.cups,
          author: "Cont neidentificat",
          source: "PrintHub",
        }),
      });
    }
  return {
    ...live,
    primary: primary(prefs, live.printers, live.primary),
    printers: user.admin
      ? live.printers
      : live.printers
          .filter((p) => permits(prefs, p.name))
          .map((p) => ({ ...p, commands: [], message: "" })),
    offline,
    jobs: jobs.sort((a, b) => b.created - a.created || b.cups - a.cups),
  };
}

export async function normalize(input: Uint8Array, params: Form = {}) {
  try {
    // pdf-lib's JPEG decoder starts at byte zero of the underlying ArrayBuffer.
    // Small Node Buffers may share a larger pool at a nonzero offset.
    const buf =
      input.byteOffset === 0 && input.byteLength === input.buffer.byteLength
        ? Buffer.from(input.buffer)
        : Buffer.from(Uint8Array.from(input).buffer);
    if (buf.subarray(0, 5).toString() === "%PDF-") {
      const file = await PDFDocument.load(buf, { updateMetadata: false });
      if (!file.getPageCount()) throw new Error();
      const range = pageIndices(
        String(params.range || ""),
        file.getPageCount(),
      );
      if (!range) return buf;
      const selection = await PDFDocument.create();
      for (const page of await selection.copyPages(file, range))
        selection.addPage(page);
      const subset = await selection.save();
      if (subset.length > maxUploadMB * MB) throw new Error();
      return subset;
    }
    const doc = await PDFDocument.create();
    const png = buf
      .subarray(0, 8)
      .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    if (png && buf.readUInt32BE(16) * buf.readUInt32BE(20) > 24000000)
      throw new Error();
    if (!png && buf.readUInt16BE(0) !== 0xffd8) throw new Error();
    const image = png ? await doc.embedPng(buf) : await doc.embedJpg(buf);
    const page = doc.addPage(
      dimensions(String(params.media), params.landscape === true) as [
        number,
        number,
      ],
    );
    const { width, height } = image.scaleToFit(
      page.getWidth() - 48,
      page.getHeight() - 48,
    );
    page.drawImage(image, {
      width,
      height,
      x: (page.getWidth() - width) / 2,
      y: (page.getHeight() - height) / 2,
    });
    const result = await doc.save();
    if (result.length > maxUploadMB * MB) throw new Error();
    return result;
  } catch (e) {
    if (e instanceof Error && e.message.startsWith("Interval invalid"))
      throw new Problem(e.message);
    throw new Problem(
      "Document indisponibil. Verifică fișierul și elimină protecția cu parolă.",
      422,
    );
  }
}

export function printOptions(data: Form) {
  const result: Record<string, string> = {};
  const copies = Number(data.copies ?? 1);
  if (!Number.isInteger(copies) || copies < 1 || copies > 99)
    throw new Problem("Număr de copii invalid.");
  result.copies = String(copies);
  if (data.media) result["print-scaling"] = "fit";
  for (const [key, allowed] of Object.entries({
    media: ["A4", "A5", "Letter"],
    "print-color-mode": ["color", "monochrome"],
  })) {
    const v = data[key];
    if (!v) continue;
    if (typeof v !== "string" || !allowed.includes(v))
      throw new Problem("Opțiune invalidă.");
    result[key] = v;
  }
  return result;
}

export async function testPage(printer: string) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const page = doc.addPage(PageSizes.A4);
  page.drawText("PrintHub / Test", { font, size: 36, x: 50, y: 710 });
  page.drawText(printer.replace(/[^ -~]/g, "?"), { size: 18, x: 50, y: 660 });
  return doc.save();
}

export async function submit(
  db: DatabaseSync,
  user: Viewer,
  printer: string,
  title: string,
  pdf: Uint8Array,
  options: Record<string, string>,
  source: string,
) {
  if (!printer || printer.length > 127)
    throw new Problem("Alege o imprimantă.");
  const pages = (
    await PDFDocument.load(pdf, { updateMetadata: false })
  ).getPageCount();
  if (
    deleting.has(user.id) ||
    !db.prepare("SELECT id FROM user WHERE id=?").get(user.id)
  )
    throw new Problem("Cont indisponibil.", 403);
  if (!user.admin && !permits(preferences(db, user.id), printer))
    throw new Problem("Nu ai acces la această imprimantă.", 403);
  const id = randomUUID();
  const created = Math.floor(Date.now() / 1000);
  // Reserve the owner's record before sending a PDF. Never expose the user's filename over IPP.
  db.prepare(
    "INSERT INTO documents(id,owner,author,title,printer,created,options,pdf,pages,source) VALUES(?,?,?,?,?,?,?,?,?,?)",
  ).run(
    id,
    user.id,
    user.username,
    title.slice(0, 150),
    printer,
    created,
    JSON.stringify(options),
    pdf,
    pages,
    source,
  );
  try {
    const result = await bridge<{ id: number }>(
      "print",
      { printer, title: tag(id), options },
      pdf,
    );
    db.prepare("UPDATE documents SET cups=? WHERE id=?").run(result.id, id);
    return { id, cups: result.id };
  } catch (e) {
    db.prepare("DELETE FROM documents WHERE id=? AND cups IS NULL").run(id);
    throw e;
  }
}

function notFound(): never {
  throw new Problem("Lucrarea nu a fost găsită.", 404);
}
export async function jobAction(
  db: DatabaseSync,
  user: Viewer,
  action: string,
  id: string,
  source: string,
) {
  if (!id) notFound();
  const doc = owned(db, user, id)[0];
  // Only administrator accounts can resolve a native IPP job. An IPP username is not an account ID.
  if (!doc && (!user.admin || !id.startsWith("cups-"))) notFound();
  if (
    doc &&
    !user.admin &&
    ["reprint", "release"].includes(action) &&
    !permits(preferences(db, user.id), doc.printer)
  )
    throw new Problem("Nu ai acces la această imprimantă.", 403);
  if (doc && (action === "preview" || action === "reprint")) {
    const record = db
      .prepare("SELECT pdf FROM documents WHERE id=? AND owner=?")
      .get(id, doc.owner);
    if (!record) notFound();
    const pdf = record.pdf as Uint8Array;
    if (action === "preview") return pdf;
    return submit(
      db,
      user,
      doc.printer,
      doc.title,
      pdf,
      JSON.parse(doc.options),
      source,
    );
  }
  const { jobs } = await bridge<Live>("snapshot");
  const j = jobs.find((j) => (doc ? matches(doc, j) : externalId(j) === id));
  if (!j && (!doc || action !== "delete")) notFound();
  if (action === "delete") {
    if (j && printingNow(j)) throw new Problem(waitForPrint, 409);
    const item = doc ? { cups: doc.cups, title: tag(doc.id) } : j!;
    await bridge("purge", { jobs: [item] });
    if (doc)
      db.prepare("DELETE FROM documents WHERE id=? AND owner=?").run(
        id,
        doc.owner,
      );
    return {};
  }
  if (j) {
    if (action === "preview") {
      const data = await bridge<Buffer | { gone: boolean }>("document", j);
      if (!Buffer.isBuffer(data)) notFound();
      return normalize(data);
    }
    const res = await bridge<{ gone?: boolean }>(
      action === "reprint" ? "restart" : action,
      j,
    );
    if (res.gone) notFound();
  }
  return {};
}
