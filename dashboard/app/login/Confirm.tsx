"use client";
import * as ui from "@/app/ui";
import { useState, type FormEvent } from "react";
import { Button } from "@heroui/react";
import { LegalLinks } from "../Cookies";
import { Brand, Password } from "../shared";

export default function Confirm({
  token,
  username,
  change,
}: {
  token: string;
  username?: string;
  change: boolean;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [done, setDone] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    try {
      const password = new FormData(e.currentTarget).get("password");
      const result = await fetch("/api/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      if (!result.ok) throw Error();
      setDone(true);
    } catch {
      setError("Verifică parola sau solicită un link nou.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="grid min-h-dvh place-items-center p-5">
      <section
        className={`${ui.box} ${ui.fields} w-full max-w-[420px] p-[30px]`}
      >
        <Brand />
        <h1 className={ui.title}>
          {!username
            ? "Link expirat sau utilizat"
            : done
              ? "Adresa a fost confirmată"
              : change
                ? "Confirmă noua adresă"
                : "Finalizează înregistrarea"}
        </h1>
        {username && !done ? (
          <form className={ui.fields} onSubmit={submit}>
            <p className="text-dim">Contul tău · {username}</p>
            {!change && (
              <Password create label="Parolă · minimum 10 caractere" />
            )}
            {error && (
              <p role="alert" className={ui.alert}>
                {error}
              </p>
            )}
            <Button type="submit" isDisabled={busy}>
              {change ? "Confirmă adresa" : "Activează contul"}
            </Button>
          </form>
        ) : (
          <a className={ui.link} href="/login">
            Continuă către PrintHub
          </a>
        )}
        <LegalLinks />
      </section>
    </main>
  );
}
