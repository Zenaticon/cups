import "server-only";
import { spawn } from "node:child_process";
import type { DatabaseSync } from "node:sqlite";
import { randomUUID, createHash } from "node:crypto";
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
type CupsJob = Omit<Job, "external" | "id"> & { uuid: string };
type Live = { jobs: CupsJob[]; printers: Printer[]; primary: string | null };
type Doc = Pick<
  Job,
  "id" | "title" | "cups" | "printer" | "state" | "author" | "created"
> & { owner: string; options: string };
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
        if (data.error) reject(new Problem(data.error, 422));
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
const columns = "id,owner,author,title,printer,created,cups,state,options";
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
export async function snapshot(db: DatabaseSync, user: Viewer) {
  let live: Live = { printers: [], jobs: [], primary: null },
    offline = false;
  try {
    live = await bridge<Live>("snapshot");
  } catch {
    offline = true;
  }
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
    for (const j of byId.values())
      jobs.push({ ...j, id: externalId(j), external: true });
  return {
    ...live,
    printers: user.admin
      ? live.printers
      : live.printers.map((printer) => ({ ...printer, message: "" })),
    offline,
    jobs: jobs.sort((a, b) => b.created - a.created || b.cups - a.cups),
  };
}

export async function normalize(input: Uint8Array) {
  try {
    const buf = Buffer.from(input);
    if (buf.subarray(0, 5).toString() === "%PDF-") {
      const file = await PDFDocument.load(buf, { updateMetadata: false });
      if (!file.getPageCount()) throw new Error();
      return buf;
    }
    const doc = await PDFDocument.create();
    const png = buf
      .subarray(0, 8)
      .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    if (png && buf.readUInt32BE(16) * buf.readUInt32BE(20) > 24000000)
      throw new Error();
    if (!png && buf.readUInt16BE(0) !== 0xffd8) throw new Error();
    const image = png ? await doc.embedPng(buf) : await doc.embedJpg(buf);
    const page = doc.addPage(PageSizes.A4);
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
    if (result.length > 20 * MB) throw new Error();
    return result;
  } catch {
    throw new Problem(
      "Document indisponibil sau format neacceptat. Folosește un PDF neprotejat, JPEG sau PNG de maximum 20 MB.",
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
  for (const [key, allowed] of Object.entries({
    media: ["A4", "A5", "Letter"],
    "print-color-mode": ["color", "monochrome"],
    "orientation-requested": ["3", "4"],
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
) {
  if (!printer || printer.length > 127)
    throw new Problem("Alege o imprimantă.");
  const id = randomUUID();
  const created = Math.floor(Date.now() / 1000);
  // Reserve the owner's record before sending a PDF. Never expose the user's filename over IPP.
  db.prepare(
    "INSERT INTO documents(id,owner,author,title,printer,created,options,pdf) VALUES(?,?,?,?,?,?,?,?)",
  ).run(
    id,
    user.id,
    user.username,
    title.slice(0, 150),
    printer,
    created,
    JSON.stringify(options),
    pdf,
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
) {
  if (!id) notFound();
  const doc = owned(db, user, id)[0];
  // Only administrator accounts can resolve a native IPP job. An IPP username is not an account ID.
  if (!doc && (!user.admin || !id.startsWith("cups-"))) notFound();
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
    );
  }
  const { jobs } = await bridge<Live>("snapshot");
  const j = jobs.find((j) => (doc ? matches(doc, j) : externalId(j) === id));
  if (!j && (!doc || action !== "delete")) notFound();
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
    if (res.gone && action !== "delete") notFound();
  }
  if (doc && action === "delete")
    db.prepare("DELETE FROM documents WHERE id=? AND owner=?").run(
      id,
      doc.owner,
    );
  return {};
}
