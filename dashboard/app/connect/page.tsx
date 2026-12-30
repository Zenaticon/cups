import { LegalLinks } from "../Cookies";
import { headers, cookies } from "next/headers";
import { redirect } from "next/navigation";
import { server } from "@/lib/server";
import { enabled, localCode, handoffCookie } from "@/lib/connect/devices";
import Approval from "./Approval";
export default async function Page() {
  const { viewer, db, origin } = await server();
  const user = await viewer(await headers());
  if (!user) redirect("/login?connect=1");
  const handoff = (await cookies()).get(handoffCookie(origin))?.value;
  return (
    <>
      <Approval
        username={user.username}
        enabled={enabled(db)}
        automatic={localCode(db, handoff)}
      />
      <LegalLinks />
    </>
  );
}
