import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { server } from "@/lib/server";
import { enabled } from "@/lib/connect/devices";
import Approval from "./Approval";
export default async function Page() {
  const { viewer, db } = await server();
  const user = await viewer(await headers());
  if (!user) redirect("/login?connect=1");
  return <Approval username={user.username} enabled={enabled(db)} />;
}
