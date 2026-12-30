import { LegalLinks } from "../Cookies";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { server } from "@/lib/server";
import Legal from "../Legal";
import Dashboard from "./Dashboard";
export default async function Page({
  params,
}: {
  params: Promise<{ pages?: string[] }>;
}) {
  const { pages } = await params;
  const path = pages?.join("/") || "";
  if (["termeni", "privacy", "cookies"].includes(path))
    return (
      <>
        <Legal page={path} />
        <LegalLinks />
      </>
    );
  const { viewer } = await server();
  const user = await viewer(await headers());
  if (!user) redirect("/login");
  if (
    !(path === "utilizatori" && user.admin) &&
    !["", "imprimante", "lucrari", "cont"].includes(path)
  )
    redirect("/");
  return (
    <>
      <Dashboard key={path} user={user} path={path} />
      <LegalLinks />
    </>
  );
}
