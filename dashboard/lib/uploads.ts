import "server-only";
import { request } from "node:http";
import type { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import {
  formats,
  formatOf,
  defaultUploads,
  maxUploadMB,
  requiresConversion,
  isPhoto,
  validateFile,
  type Format,
  type UploadPolicy,
} from "./formats";
import { Problem } from "./printing";

export function uploads(db: DatabaseSync): UploadPolicy {
  const row = db.prepare("SELECT value FROM config WHERE key='uploads'").get();
  return row ? JSON.parse(String(row.value)) : defaultUploads;
}
export function saveUploads(db: DatabaseSync, input: unknown) {
  const settings = z
    .object({
      formats: z.array(z.enum(formats)).max(formats.length),
      maxMB: z.number().int().min(1).max(maxUploadMB),
    })
    .strict()
    .parse(input);
  settings.formats = [...new Set(settings.formats)];
  db.prepare("INSERT OR REPLACE INTO config VALUES('uploads',?)").run(
    JSON.stringify(settings),
  );
}
function signature(input: Buffer): Format | undefined {
  if (input.subarray(0, 5).toString() === "%PDF-") return "pdf";
  if (
    input.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  )
    return "png";
  if (input[0] === 255 && input[1] === 216 && input[2] === 255) return "jpeg";
}
let converting = false;
async function convert(format: Format, input: Buffer) {
  if (converting)
    throw new Problem(
      "Se convertește deja un document. Încearcă din nou în câteva secunde.",
      503,
    );
  converting = true;
  try {
    const data = await new Promise<Buffer>((resolve, reject) => {
      const req = request(
        {
          socketPath: "/run/convert/office.sock",
          path: "/" + format,
          method: "POST",
          headers: { "Content-Length": input.length },
          signal: AbortSignal.timeout(70000),
        },
        (res) => {
          if (res.statusCode !== 200) {
            res.resume();
            return reject(
              new Problem(
                "Conversia a eșuat. Verifică formatul, dimensiunea și protecția documentului.",
                422,
              ),
            );
          }
          const chunks: Buffer[] = [];
          let size = 0;
          res.on("error", reject);
          res.on("data", (chunk: Buffer) => {
            size += chunk.length;
            if (size > maxUploadMB * 1024 * 1024)
              res.destroy(new Error("Output too large"));
            else chunks.push(chunk);
          });
          res.on("end", () => resolve(Buffer.concat(chunks)));
        },
      );
      req.on("error", reject);
      req.end(input);
    });
    if (signature(data) !== (isPhoto(format) ? "jpeg" : "pdf"))
      throw new Problem("Rezultatul conversiei este nevalid.", 422);
    return data;
  } catch (e) {
    if (e instanceof Problem) throw e;
    throw new Problem(
      "Serviciul de conversie nu răspunde. Reîncearcă sau folosește un PDF.",
      503,
    );
  } finally {
    converting = false;
  }
}
export async function prepareUpload(
  policy: UploadPolicy,
  input: Buffer,
  title: unknown,
  preview: boolean,
) {
  const detected = signature(input);
  const fmt = title === undefined ? detected : formatOf(String(title));
  const error = validateFile(policy, fmt, input.length);
  if (error || !fmt) throw new Problem(error, 422);
  if (detected !== fmt && (detected || !requiresConversion(fmt)))
    throw new Problem("Conținutul nu corespunde extensiei fișierului.", 422);
  if (requiresConversion(fmt)) return convert(fmt, input);
  if (preview) throw new Problem("Fișierul nu necesită conversie.");
  return input;
}
