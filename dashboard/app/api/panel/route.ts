import { cookies } from "next/headers";
import {
  preferencesForConnect,
  panelConnect,
  linkLocal,
  handoffCookie,
} from "@/lib/connect/devices";
import { pending, stopWaiting, dismissUnknown } from "@/lib/connect/jobs";
import { server, settings } from "@/lib/server";
import {
  Problem,
  bridge,
  snapshot,
  jobAction,
  normalize,
  printOptions,
  submit,
  testPage,
} from "@/lib/printing";

import { uploads, saveUploads, prepareUpload } from "@/lib/uploads";
import { userActions, account, extra } from "@/lib/members";
import { ZodError } from "zod";
let adding = false;
export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store" };
const send = (data: unknown, status = 200) =>
  Response.json(data, { headers, status });
async function read(req: Request, max: number) {
  const reader = req.body?.getReader();
  if (!reader) throw new Problem("Date lipsă.");
  const parts: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) {
      await reader.cancel();
      throw new Problem("Dimensiune prea mare.", 413);
    }
    parts.push(value);
  }
  return Buffer.concat(parts);
}

// Only retain a coarse category. Headers are hints, never identity or authorization.
function deviceType(headers: Headers) {
  const ua = headers.get("user-agent") || "";
  if (/ipad|tablet|android(?!.*mobile)/i.test(ua)) return "Tabletă";
  if (
    headers.get("sec-ch-ua-mobile") === "?1" ||
    /mobile|iphone|ipod|android/i.test(ua)
  )
    return "Mobil";
  return ua ? "Browser desktop" : "Necunoscut";
}
export async function POST(req: Request) {
  try {
    const { db, viewer, origin } = await server();
    const user = await viewer(req.headers);
    if (!user) return send({ error: "Autentificare necesară." }, 401);
    if (
      req.headers.get("origin") !== origin ||
      req.headers.get("x-printhub") !== "1"
    )
      return send({ error: "Cerere nepermisă." }, 403);
    const q = new URL(req.url).searchParams;
    const action = q.get("action") || "";
    if (action === "snapshot")
      return send({
        ...(await snapshot(db, user)),
        ...extra(db, user),
        ...preferencesForConnect(db, user),
        pendingConnect: pending(db, user),
        uploads: uploads(db),
        signup: user.admin && settings(db).signup,
      });
    if (action === "print" || action === "convert") {
      const params = JSON.parse(
        decodeURIComponent(req.headers.get("x-document") || "{}"),
      );
      if (!params || typeof params !== "object" || Array.isArray(params))
        throw new Problem("Date invalide.");
      const input = await read(req, uploads(db).maxMB * 1024 * 1024);
      const prepared = await prepareUpload(
        uploads(db),
        input,
        params.title,
        action === "convert",
      );
      if (action === "convert")
        return new Response(new Uint8Array(prepared), {
          headers: {
            ...headers,
            "Content-Type":
              prepared[0] === 255 ? "image/jpeg" : "application/pdf",
            "X-Content-Type-Options": "nosniff",
          },
        });
      const file = await normalize(prepared, params);
      return send(
        await submit(
          db,
          user,
          String(params.printer || ""),
          String(params.title || "Document"),
          file,
          printOptions(params),
          deviceType(req.headers),
        ),
      );
    }
    const data = JSON.parse((await read(req, 32768)).toString());
    if (!data || typeof data !== "object" || Array.isArray(data))
      throw new Problem("Date invalide.");
    if (
      ["preview", "reprint", "delete", "cancel", "hold", "release"].includes(
        action,
      )
    ) {
      const result = await jobAction(
        db,
        user,
        action,
        String(data.id || ""),
        deviceType(req.headers),
      );
      if (result instanceof Uint8Array)
        return new Response(new Uint8Array(result), {
          headers: {
            ...headers,
            "Content-Type": "application/pdf",
            "Content-Disposition": "inline; filename=printhub.pdf",
            "X-Content-Type-Options": "nosniff",
          },
        });
      return send(result);
    }
    if (action === "linkLocal") {
      const jar = await cookies();
      const name = handoffCookie(origin);
      linkLocal(db, user, data.code, jar.get(name)?.value);
      jar.set(name, "", {
        path: "/",
        maxAge: 0,
        secure: origin.startsWith("https:"),
        httpOnly: true,
      });
      return send({});
    }
    if (
      [
        "connectSetting",
        "revokeDevice",
        "reviewDevice",
        "approveDevice",
      ].includes(action)
    )
      return send(panelConnect(db, user, action, data));
    if (
      action === "dismissUnknown" &&
      data.confirm === true &&
      typeof data.id === "string"
    ) {
      await dismissUnknown(db, user, data.id);
      return send({});
    }
    if (action === "cancelWaiting") {
      const row = pending(db, user).find((r) => r.id === data.id);
      if (!row) throw new Problem("Lucrare inexistentă.", 404);
      stopWaiting(db, String(row.id), "CANCELED");
      return send({});
    }
    if (userActions.includes(action))
      return send(await account(req, user, action, data));
    if (!user.admin) return send({ error: "Doar pentru administratori." }, 403);
    if (action === "uploads") {
      saveUploads(db, data);
      return send({});
    }
    if (action === "registration" && typeof data.enabled === "boolean") {
      db.prepare("UPDATE panel SET signup=? WHERE id=1").run(
        data.enabled ? 1 : 0,
      );
      return send({});
    }
    if (action === "test" && typeof data.printer === "string")
      return send(
        await submit(
          db,
          user,
          data.printer,
          "Test PrintHub.pdf",
          await testPage(data.printer),
          { copies: "1" },
          deviceType(req.headers),
        ),
      );
    if (
      [
        "stop",
        "start",
        "maintenance",
        "reject",
        "accept",
        "remove",
        "share",
        "discover",

        "options",
        "defaults",
      ].includes(action)
    )
      return send(await bridge(action, data));
    if (action === "add") {
      if (adding) throw new Problem("Se configurează deja o imprimantă.", 409);
      adding = true;
      try {
        return send(await bridge("add", data));
      } finally {
        adding = false;
      }
    }
    throw new Problem("Operație necunoscută.");
  } catch (e) {
    if (e instanceof Problem) return send({ error: e.message }, e.status);
    if (e instanceof ZodError)
      return send({ error: "Date sau abonament nevalid." }, 400);
    if (e instanceof SyntaxError) return send({ error: "Date invalide." }, 400);
    console.error(
      "Panel request failed:",
      e instanceof Error ? e.name : "unknown",
    );
    return send({ error: "Operația nu a putut fi finalizată." }, 500);
  }
}
