"use client";
import { LegalLinks } from "../Cookies";
import * as ui from "@/app/ui";
import { useState, type FormEvent } from "react";
import { Button, Input, Spinner } from "@heroui/react";
import { ArrowRight, Fingerprint, ShieldCheck } from "lucide-react";
import { auth } from "@/lib/client";
import { ThemeToggle, Brand, Code, Password, PrinterArt } from "../shared";

export default function Login({
  setup,
  signup,
  mail,
  expired,
  connect,
  token,
}: {
  setup: boolean;
  signup: boolean;
  mail: boolean;
  expired: boolean;
  connect: boolean;
  token?: string;
}) {
  const [reset, setReset] = useState(!!token);
  const [mode, setMode] = useState<"register" | "login" | "totp" | "recovery">(
    setup ? "register" : "login",
  );
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(
      expired ? "Linkul a expirat. Solicită unul nou." : "",
    );
  const [sent, setSent] = useState(false),
    [resend, setResend] = useState(false);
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
      if (reset) {
        if (token) {
          if (password !== form.get("confirm"))
            return setError("Parolele nu coincid.");
          const result = await auth.resetPassword({
            token,
            newPassword: password,
          });
          if (result.error)
            return setError(
              "Link invalid sau expirat. Solicită un nou link de resetare.",
            );
          window.history.replaceState(null, "", "/login");
        } else {
          const result = await auth.requestPasswordReset({
            email: get("email"),
            redirectTo: "/login",
          });
          if (result.error)
            return setError(
              "Nu am putut trimite cererea. Reîncearcă mai târziu.",
            );
        }
        setSent(true);
        return;
      }
      if (resend) {
        const r = await auth.sendVerificationEmail({
          email: get("email"),
          callbackURL: "/login",
        });
        if (r.error) throw Error();
        setSent(true);
        return;
      }
      const res = !e
        ? await auth.signIn.passkey()
        : register
          ? await auth.signUp.email({
              callbackURL: "/login",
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
      } else if (register) setSent(true);
      else if (
        res.data &&
        "twoFactorRedirect" in res.data &&
        res.data.twoFactorRedirect
      )
        change("totp");
      else window.location.replace(connect ? "/connect" : "/");
    } catch {
      setError(
        reset
          ? "Resetarea nu a reușit. Reîncearcă."
          : "Conectarea nu a reușit. Reîncearcă.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="grid flex-1 bg-paper panel:grid-cols-[46%_54%]">
      <section className="relative hidden flex-col items-start justify-between overflow-hidden bg-[radial-gradient(ellipse_at_74%_40%,#314481_0,transparent_58%),linear-gradient(145deg,#101629,#17244b)] p-[clamp(26px,4.2vw,80px)] text-white panel:flex before:absolute before:inset-0 before:bg-[radial-gradient(circle,#fff4_1px,transparent_1px)] before:bg-size-[22px_22px] before:mask-[linear-gradient(to_bottom,transparent,#0006_35%,#0004_61%,transparent_84%)]">
        <Brand />
        <div className="isolate my-[42px] w-full [&>h2]:mb-[13px] [&>h2]:text-[clamp(25px,2.7vw,46px)] [&>p]:text-[15px] [&>p]:text-[#bfcaeb]">
          <div className="relative mx-auto mb-[46px] grid aspect-square w-[min(78%,400px)] place-items-center rounded-full border border-[#ffffff24] bg-[#869cff0c] shadow-[0_0_0_40px_#dce5ff07,0_0_0_80px_#dce5ff05] before:absolute before:top-[19%] before:left-[8%] before:size-2.5 before:rounded-full before:bg-[#a4f3e5] before:shadow-[0_0_0_6px_#adfdf21e] after:absolute after:top-[73%] after:left-[92.5%] after:size-2.5 after:rounded-full after:bg-[#8294fe] after:shadow-[0_0_0_6px_#8294fe29] [&>svg]:w-[98%] [&>svg]:-rotate-7 [&>svg]:drop-shadow-[0_26px_20px_#0004]">
            <PrinterArt />
          </div>
          <h2 className={ui.heading}>De la fișier la hârtie.</h2>
          <p className="text-dim">
            Imprimantele, documentele și istoricul tău într-un singur loc.
          </p>
        </div>
        <div className="flex items-center gap-2.5 text-[13px] text-[#bfcaeb]">
          <ShieldCheck /> Acces securizat
        </div>
      </section>
      <section className="flex min-w-0 flex-col">
        <div className="relative grid flex-1 grid-cols-1 place-items-center px-6 pt-[60px] pb-10 max-[391px]:px-4">
          <div className="absolute top-3.5 right-[18px]">
            <ThemeToggle />
          </div>
          <div className="w-full max-w-[395px] min-w-0 [&>div:first-child]:mb-[52px] panel:[&>div:first-child]:hidden [&_h1]:mb-2.5 [&_h1]:text-[32px] [&_form]:mt-8 [&_form]:gap-5 [&_.button:not(.button--icon-only)]:w-full">
            <Brand />
            {reset ? (
              <form className={ui.fields} onSubmit={submit}>
                <h1 className={ui.title}>
                  {sent
                    ? token
                      ? "Parola a fost schimbată"
                      : "Verifică emailul"
                    : token
                      ? "Alege o parolă nouă"
                      : "Resetează parola"}
                </h1>
                {sent ? (
                  <p role="status" className="text-dim">
                    {token
                      ? "Conectează-te cu noua parolă."
                      : "Dacă există un cont cu această adresă, vei primi un link de resetare valabil 30 de minute."}
                  </p>
                ) : (
                  <>
                    {token ? (
                      <>
                        <Password
                          create
                          label="Parolă nouă · minimum 10 caractere"
                        />
                        <label className={ui.label}>
                          Confirmă parola
                          <Input
                            className={ui.input}
                            name="confirm"
                            type="password"
                            autoComplete="new-password"
                            minLength={10}
                            maxLength={128}
                            required
                          />
                        </label>
                      </>
                    ) : (
                      <>
                        <p className="text-dim">
                          Introdu adresa de email a contului tău.
                        </p>
                        <label className={ui.label}>
                          Email
                          <Input
                            className={ui.input}
                            name="email"
                            type="email"
                            autoComplete="email"
                            required
                          />
                        </label>
                      </>
                    )}
                    {!mail && !token && (
                      <p className={ui.alert}>
                        Trimiterea emailurilor nu este configurată pe server.
                      </p>
                    )}
                    {error && (
                      <p role="alert" className={ui.alert}>
                        {error}
                      </p>
                    )}
                    <Button
                      type="submit"
                      isDisabled={busy || (!mail && !token)}
                    >
                      {token ? "Salvează parola" : "Trimite linkul de resetare"}
                    </Button>
                  </>
                )}
                <a
                  className={ui.link}
                  href={connect ? "/login?connect=1" : "/login"}
                >
                  Înapoi la conectare
                </a>
              </form>
            ) : sent ? (
              <div className={ui.fields}>
                <h1 className={ui.title}>Verifică emailul</h1>
                <p className="text-dim">
                  Dacă adresa este înregistrată, vei primi un link de
                  confirmare. După verificare, conectează-te cu parola aleasă.
                </p>
                <a className={ui.link} href="/login">
                  Înapoi la conectare
                </a>
              </div>
            ) : resend ? (
              <form className={ui.fields} onSubmit={submit}>
                <h1 className={ui.title}>Confirmă adresa</h1>
                <label className={ui.label}>
                  Email
                  <Input
                    className={ui.input}
                    name="email"
                    type="email"
                    required
                  />
                </label>
                {error && <p className={ui.alert}>{error}</p>}
                <Button type="submit" isDisabled={busy}>
                  Retrimite linkul
                </Button>
                <a className={ui.link} href="/login">
                  Înapoi
                </a>
              </form>
            ) : (
              <>
                <h1 className={ui.title}>
                  {setup
                    ? "Configurează PrintHub"
                    : verify
                      ? "Verificare în doi pași"
                      : register
                        ? "Creează un cont"
                        : "Bine ai revenit"}
                </h1>
                <p className="text-dim">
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
                {setup && !mail && (
                  <p className={ui.alert}>
                    Configurează GMAIL_USER și GMAIL_APP_PASSWORD în Coolify
                    înainte de înregistrare.
                  </p>
                )}
                <form key={mode} className={ui.fields} onSubmit={submit}>
                  {setup && (
                    <label className={ui.label}>
                      Cod de configurare
                      <Input
                        className={ui.input}
                        name="setup"
                        type="password"
                        autoComplete="off"
                        required
                      />
                    </label>
                  )}
                  {mode === "totp" ? (
                    <Code />
                  ) : verify ? (
                    <label className={ui.label}>
                      Cod de rezervă
                      <Input
                        className={ui.input}
                        name="code"

                        autoComplete="one-time-code"
                        required
                        autoFocus
                      />
                    </label>
                  ) : (
                    <>
                      {register ? (
                        <>
                          <label className={ui.label}>
                            Nume utilizator
                            <Input
                              className={ui.input}
                              name="username"
                              required
                              minLength={3}
                              maxLength={30}
                              autoComplete="username"
                            />
                          </label>
                          <label className={ui.label}>
                            Email
                            <Input
                              className={ui.input}
                              name="email"
                              type="email"
                              autoComplete="email"
                              required
                            />
                          </label>
                        </>
                      ) : (
                        <label className={ui.label}>
                          Email sau nume de utilizator
                          <Input
                            className={ui.input}
                            name="identity"
                            autoComplete="username webauthn"
                            required
                          />
                        </label>
                      )}
                      <Password
                        create={register}
                        label={
                          register ? "Parolă · minimum 10 caractere" : "Parolă"
                        }
                      />
                    </>
                  )}
                  {mode === "login" && (
                    <button
                      className={ui.link + " justify-self-end"}
                      type="button"
                      onClick={() => {
                        setError("");
                        setReset(true);
                      }}
                    >
                      Ai uitat parola?
                    </button>
                  )}
                  {error && (
                    <p role="alert" className={ui.alert}>
                      {error}
                    </p>
                  )}
                  <Button
                    type="submit"

                    isDisabled={busy || (register && !mail)}
                  >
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
                      <div className="flex items-center gap-3 text-xs text-dim before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">
                        sau
                      </div>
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
                  <div className="mt-6 flex items-center justify-between gap-2.5 [&_button]:font-bold [&_button]:text-action">
                    <button
                      onClick={() =>
                        change(mode === "totp" ? "recovery" : "totp")
                      }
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
                    <p className={ui.switchMode}>
                      {register ? "Ai deja un cont?" : "Nu ai cont?"}{" "}
                      <button
                        onClick={() => change(register ? "login" : "register")}
                      >
                        {register ? "Conectează-te" : "Înregistrează-te"}
                      </button>
                    </p>
                  )
                )}
                {mode === "login" && mail && (
                  <p className={ui.switchMode}>
                    <button
                      onClick={() => {
                        setResend(true);
                        setError("");
                      }}
                    >
                      Retrimite emailul de verificare
                    </button>
                  </p>
                )}
              </>
            )}
          </div>
        </div>
        <LegalLinks compact />
      </section>
    </div>
  );
}
