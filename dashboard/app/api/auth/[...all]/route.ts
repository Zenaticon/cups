import { server } from "@/lib/server";
export const runtime = "nodejs";
async function handle(request: Request) {
  const { auth, origin } = await server();
  if (request.method !== "GET" && request.headers.get("origin") !== origin)
    return new Response(null, { status: 403 });
  return auth.handler(request);
}
export { handle as GET, handle as POST };
