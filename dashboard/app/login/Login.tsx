"use client";
import { useState, type FormEvent } from "react";
import { Button, Input, Spinner } from "@heroui/react";
import { ArrowRight, Fingerprint, ShieldCheck } from "lucide-react";
import { auth } from "@/lib/client";
import { Brand, Password, PrinterArt } from "../shared";

export default function Login({
  setup,
  signup,
}: {
  setup: boolean;
  signup: boolean;
}) {
  const [mode, setMode] = useState<"register" | "login" | "totp" | "recovery">(
    setup ? "register" : "login",
  );
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const register = mode === "register",
    verify = mode === "totp" || mode === "recovery";
  function change(next: typeof mode) {
    setMode(next);
    setError("");
  }
  async function submit(e?: FormEvent<HTMLFormElement>) {
    e?.preventDefault();
    const form = new FormData(e?.currentTarget);
    const get = (key: string) => String(form.get(key) || "").trim();
    const ident = get("identity"),
      password = String(form.get("password") || ""),
      code = get("code");
    setError("");
    setBusy(true);
    try {
      const res = !e
        ? await auth.signIn.passkey()
        : register
          ? await auth.signUp.email({
              name: get("username"),
              username: get("username"),
              email: get("email"),
              password,
              fetchOptions: {
                headers: setup ? { "x-setup-code": get("setup") } : {},
              },
            })
          : mode === "totp"
            ? await auth.twoFactor.verifyTotp({ code })
            : mode === "recovery"
              ? await auth.twoFactor.verifyBackupCode({ code })
              : ident.includes("@")
                ? await auth.signIn.email({ email: ident, password })
                : await auth.signIn.username({ username: ident, password });
      if (res.error) {
        setError(
          !e
            ? "Autentificarea cu passkey nu a reușit."
            : register
              ? res.error.message || "Nu s-a putut crea contul."
              : verify
                ? "Cod invalid sau expirat."
                : "Date de autentificare incorecte sau prea multe încercări.",
        );
      } else if (
        res.data &&
        "twoFactorRedirect" in res.data &&
        res.data.twoFactorRedirect
      )
        change("totp");
      else window.location.replace("/");
    } catch {
      setError("Conectarea nu a reușit. Reîncearcă.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="login">
      <section className="poster">
        <Brand />
        <div className="visual">
          <div className="orbit">
            <PrinterArt />
          </div>
          <h2>De la fișier la hârtie.</h2>
          <p>Imprimantele, documentele și istoricul tău într-un singur loc.</p>
        </div>
        <div className="login-foot">
          <ShieldCheck /> Acces securizat
        </div>
      </section>
      <div className="login-main">
        <div className="login-box">
          <Brand />
          <h1>
            {setup
              ? "Configurează PrintHub"
              : verify
                ? "Verificare în doi pași"
                : register
                  ? "Creează un cont"
                  : "Bine ai revenit"}
          </h1>
          <p>
            {setup
              ? "Primul cont va administra această instalare."
              : verify
                ? mode === "recovery"
                  ? "Introdu un cod de rezervă neutilizat."
                  : "Introdu codul din aplicația de autentificare."
                : register
                  ? "Completează datele pentru acces la imprimante."
                  : "Conectează-te pentru a gestiona imprimările."}
          </p>
          <form key={mode} className="fields" onSubmit={submit}>
            {setup && (
              <label>
                Cod de configurare
                <Input
                  name="setup"
                  type="password"
                  autoComplete="off"
                  required
                />
              </label>
            )}
            {verify ? (
              <label>
                {mode === "totp" ? "Cod de 6 cifre" : "Cod de rezervă"}
                <Input
                  name="code"
                  inputMode={mode === "totp" ? "numeric" : "text"}
                  autoComplete="one-time-code"
                  required
                  autoFocus
                />
              </label>
            ) : (
              <>
                {register ? (
                  <>
                    <label>
                      Nume utilizator
                      <Input
                        name="username"
                        required
                        minLength={3}
                        maxLength={30}
                        autoComplete="username"
                      />
                    </label>
                    <label>
                      Email
                      <Input
                        name="email"
                        type="email"
                        autoComplete="email"
                        required
                      />
                    </label>
                  </>
                ) : (
                  <label>
                    Email sau nume de utilizator
                    <Input
                      name="identity"
                      autoComplete="username webauthn"
                      required
                    />
                  </label>
                )}
                <Password
                  create={register}
                  label={register ? "Parolă · minimum 10 caractere" : "Parolă"}
                />
              </>
            )}
            {error && (
              <p role="alert" className="alert">
                {error}
              </p>
            )}
            <Button type="submit" className="primary" isDisabled={busy}>
              {busy ? (
                <Spinner size="sm" />
              ) : register ? (
                "Creează contul"
              ) : verify ? (
                "Verifică"
              ) : (
                "Conectează-te"
              )}
              <ArrowRight />
            </Button>
            {mode === "login" && (
              <>
                <div className="divider">sau</div>
                <Button
                  type="button"
                  variant="outline"
                  isDisabled={busy}
                  onPress={() => void submit()}
                >
                  <Fingerprint />
                  Conectare cu passkey
                </Button>
              </>
            )}
          </form>
          {verify ? (
            <div className="split">
              <button
                onClick={() => change(mode === "totp" ? "recovery" : "totp")}
              >
                {mode === "totp"
                  ? "Folosește un cod de rezervă"
                  : "Folosește TOTP"}
              </button>
              <button onClick={() => change("login")}>Înapoi</button>
            </div>
          ) : (
            !setup &&
            signup && (
              <p className="switch-mode">
                {register ? "Ai deja un cont?" : "Nu ai cont?"}{" "}
                <button onClick={() => change(register ? "login" : "register")}>
                  {register ? "Conectează-te" : "Înregistrează-te"}
                </button>
              </p>
            )
          )}
        </div>
      </div>
    </div>
  );
}
