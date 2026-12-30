import { server } from "@/lib/server";
import { Problem } from "@/lib/printing";
import { uploads } from "@/lib/uploads";
import {
  authenticate,
  enabled,
  proof,
  exchange,
  pair,
  limit,
  revoke,
} from "@/lib/connect/devices";
import { accept, printers, report, cancel } from "@/lib/connect/jobs";
import { z } from "zod";
import { connectUpdate } from "@/lib/connect/updates";

export const runtime = "nodejs";
const send = (data: unknown, status = 200) =>
  Response.json(data, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      ...(status === 429 ? { "Retry-After": "10" } : {}),
    },
  });
let inFlight = 0;
async function body(req: Request, max: number) {
  const reader = req.body?.getReader();
  if (!reader) throw new Problem("Lipsesc datele.");
  let size = 0;
  const parts: Uint8Array[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if ((size += value.length) > max) {
      await reader.cancel();
      throw new Problem("Document prea mare.", 413);
    }
    parts.push(value);
  }
  return Buffer.concat(parts);
}
async function handle(
  req: Request,
  { params }: { params: Promise<{ path: string[] }> },
) {
  try {
    const { db, origin } = await server();
    if (!enabled(db))
      return send({ error: "PrintHub Connect dezactivat." }, 403);
    const { path } = await params;
    const route = path.join("/");
    const post = req.method === "POST";
    if (post && (route === "pair" || route === "token")) {
      limit(route, route === "pair" ? 25 : 300);
      const jkt = await proof(db, req, origin);
      const data = JSON.parse((await body(req, 2048)).toString());
      return send(
        route === "pair"
          ? pair(db, jkt, data, origin)
          : exchange(db, jkt, data),
      );
    }
    const d = await authenticate(db, req, origin);
    if (!post && path[0] === "updates" && path.length <= 2) {
      limit("updates:" + d.id, 6);
      const result = await connectUpdate(path[1]);
      if (result instanceof Response) return result;
      if (path.length === 2)
        return send({ error: "Versiune indisponibilă." }, 404);
      return send(result ?? { version: null });
    }
    if (!post && route === "me") {
      const policy = uploads(db);
      return send({
        ...d,
        admin: undefined,
        email: db.prepare("SELECT email FROM user WHERE id=?").get(d.owner)
          ?.email,
        apiVersion: 1,
        maxMB: policy.maxMB,
        pdf: policy.formats.includes("pdf"),
      });
    }
    if (post && route === "logout") {
      revoke(db, d.id, d.owner);
      return send({});
    }
    if (!post && route === "printers") return send(await printers(db, d));
    if (!post && route === "jobs") {
      const query = new URL(req.url).searchParams;
      return send(
        await report(db, d, {
          client: z
            .uuid()
            .optional()
            .parse(query.get("clientJobId") ?? undefined),
          offset: z.coerce
            .number()
            .int()
            .min(0)
            .max(100000)
            .parse(query.get("offset") ?? 0),
        }),
      );
    }
    if (post && route === "jobs") {
      if (req.headers.get("content-type") !== "application/pdf")
        throw new Problem("Format neacceptat.", 415);
      const meta = req.headers.get("x-document") || "";
      if (meta.length > 4096) throw new Problem("Metadate prea mari.", 413);
      const data = JSON.parse(Buffer.from(meta, "base64url").toString());
      if (inFlight >= 2) throw new Problem("Server ocupat.", 429);
      inFlight++;
      try {
        const bytes = await body(req, uploads(db).maxMB * 1024 * 1024);
        return send(
          await accept(db, d, data, req.headers.get("idempotency-key"), bytes),
          202,
        );
      } finally {
        inFlight--;
      }
    }
    if (path[0] === "jobs" && z.uuid().safeParse(path[1]).success) {
      if (!post && path.length === 2)
        return send((await report(db, d, { id: path[1] }))[0]);
      if (post && path.length === 3 && path[2] === "cancel") {
        await cancel(db, d, path[1]);
        return send({}, 202);
      }
    }
    return send({ error: "Operație necunoscută." }, 404);
  } catch (e) {
    if (e instanceof Problem) return send({ error: e.message }, e.status);
    if (e instanceof SyntaxError || e instanceof z.ZodError)
      return send({ error: "Cerere invalidă." }, 400);
    console.error(
      "Connect request failed",
      e instanceof Error ? e.name : "unknown",
    );
    return send({ error: "Serviciu temporar indisponibil." }, 503);
  }
}
export { handle as GET, handle as POST };
