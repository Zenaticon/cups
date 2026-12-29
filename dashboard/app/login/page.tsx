import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { server, settings } from "@/lib/server";
import { canMail, findLink } from "@/lib/mail";
import Login from "./Login";
import Confirm from "./Confirm";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ confirm?: string; error?: string; connect?: string }>;
}) {
  const { db, viewer } = await server();
  const { confirm, error, connect } = await searchParams;
  if (typeof confirm === "string") {
    const link = findLink(db, confirm);
    return (
      <Confirm
        token={confirm}
        username={link?.username}
        change={!!link?.target}
      />
    );
  }
  if (await viewer(await headers()))
    redirect(connect === "1" ? "/connect" : "/");
  const { admin, signup } = settings(db);
  const setup = !admin && !db.prepare("SELECT 1 FROM user").get();
  return (
    <Login
      connect={connect === "1"}
      setup={setup}
      signup={signup && canMail}
      mail={canMail}
      expired={!!error}
    />
  );
}
