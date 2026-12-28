"use client";
import { useState, type FormEvent } from "react";
import { Button } from "@heroui/react";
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
    <main className="confirm">
      <section className="box fields">
        <Brand />
        <h1>
          {!username
            ? "Link expirat sau utilizat"
            : done
              ? "Adresa a fost confirmată"
              : change
                ? "Confirmă noua adresă"
                : "Finalizează înregistrarea"}
        </h1>
        {username && !done ? (
          <form className="fields" onSubmit={submit}>
            <p>Contul tău · {username}</p>
            {!change && (
              <Password create label="Parolă · minimum 10 caractere" />
            )}
            {error && (
              <p role="alert" className="alert">
                {error}
              </p>
            )}
            <Button type="submit" isDisabled={busy}>
              {change ? "Confirmă adresa" : "Activează contul"}
            </Button>
          </form>
        ) : (
          <a className="link" href="/login">
            Continuă către PrintHub
          </a>
        )}
      </section>
    </main>
  );
}
