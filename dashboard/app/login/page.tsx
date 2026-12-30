import { LegalLinks } from "../Cookies";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { server, settings } from "@/lib/server";
import { canMail, findLink } from "@/lib/mail";
import Login from "./Login";
import Confirm from "./Confirm";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    confirm?: string;
    error?: string;
    connect?: string;
    token?: string;
  }>;
}) {
  const { db, viewer } = await server();
  const { confirm, error, connect, token } = await searchParams;
  if (typeof confirm === "string") {
    const link = findLink(db, confirm);
    return (
      <>
        <Confirm
          token={confirm}
          username={link?.username}
          change={!!link?.target}
        />
        <LegalLinks />
      </>
    );
  }
  const resetToken =
    typeof token === "string" && token.length <= 256 ? token : undefined;
  if (!resetToken && (await viewer(await headers())))
    redirect(connect === "1" ? "/connect" : "/");
  const { admin, signup } = settings(db);
  const setup = !admin && !db.prepare("SELECT 1 FROM user").get();
  return (
    <Login
      token={resetToken}
      connect={connect === "1"}
      setup={setup}
      signup={signup && canMail}
      mail={canMail}
      expired={!!error}
    />
  );
}
