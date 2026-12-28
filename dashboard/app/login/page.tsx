import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { server, settings } from "@/lib/server";
import Login from "./Login";
export default async function Page() {
  const { db, viewer } = await server();
  if (await viewer(await headers())) redirect("/");
  const { admin, signup } = settings(db);
  return <Login setup={!admin} signup={signup} />;
}
