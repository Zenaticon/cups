import { server } from "@/lib/server";
export async function POST(req: Request) {
  const { finish, origin } = await server();
  if (req.headers.get("origin") !== origin)
    return new Response(null, { status: 403 });
  try {
    const { token, password } = await req.json();
    if (
      typeof token === "string" &&
      token.length === 43 &&
      (await finish(token, password))
    )
      return Response.json({ ok: true });
  } catch {}
  return Response.json(
    { error: "Linkul a expirat, contul există deja sau datele sunt invalide." },
    { status: 400 },
  );
}
