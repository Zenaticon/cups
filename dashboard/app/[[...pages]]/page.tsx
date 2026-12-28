import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { server } from "@/lib/server";
import Dashboard from "./Dashboard";
export default async function Page({
  params,
}: {
  params: Promise<{ pages?: string[] }>;
}) {
  const { viewer } = await server();
  const user = await viewer(await headers());
  if (!user) redirect("/login");
  const { pages } = await params;
  const path = pages?.join("/") || "";
  if (
    !(path === "utilizatori" && user.admin) &&
    !["", "imprimante", "lucrari", "cont"].includes(path)
  )
    redirect("/");
  return <Dashboard key={path} user={user} path={path} />;
}
