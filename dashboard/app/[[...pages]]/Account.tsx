"use client";
import { useState, type FormEvent } from "react";
import {
  Fingerprint,
  ShieldCheck,
  Plus,
  Trash2,
  Users,
  Copy,
  Smartphone,
} from "lucide-react";
import { Button, Chip, Input, Switch } from "@heroui/react";
import QRCode from "qrcode";
import { auth } from "@/lib/client";
import type { Viewer } from "@/lib/server";
import { Profile, Alerts, DeleteAccount } from "./Profile";
import type { Snapshot } from "@/lib/model";
import { Code, Panel, Password } from "../shared";

export default function Account({
  user,
  signup,
  snapshot,
  refresh,
  toggle,
}: {
  user: Viewer;
  signup: boolean;
  snapshot: Snapshot;
  refresh: () => Promise<void>;
  toggle: () => void;
}) {
  const { data: keys, refetch, error: loadError } = auth.useListPasskeys();
  const [totp, setTotp] = useState(user.twoFactor);
  const [mode, show] = useState(""),
    [qr, setQr] = useState(""),
    [secret, setSecret] = useState(""),
    [codes, setCodes] = useState<string[]>([]);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [selected, setSelected] = useState("");
  function close() {
    show("");
    setQr("");
    setSecret("");
    setCodes([]);
    setError("");
    setSelected("");
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const password = String(data.get("password") || "");
    setBusy(true);
    setError("");
    try {
      if (mode === "key") {
        const result = await auth.passkey.addPasskey({
          name: String(data.get("name") || "Dispozitiv"),
        });
        if (result.error)
          throw Error(
            "Nu am putut salva cheia. Verifică dacă domeniul HTTPS este corect și dispozitivul permite passkeys.",
          );
        await refetch();
        close();
      } else if (mode === "remove") {
        const result = await auth.passkey.deletePasskey({ id: selected });
        if (result.error) throw Error("Cheia nu a putut fi eliminată.");
        await refetch();
        close();
      } else if (mode === "enable") {
        const result = await auth.twoFactor.enable({ password });
        if (result.error) throw Error("Verifică parola și reîncearcă.");
        if (result.data.method !== "totp")
          throw Error("TOTP nu este disponibil.");
        const { totpURI, backupCodes } = result.data;
        setQr(await QRCode.toDataURL(totpURI, { width: 200, margin: 2 }));
        setSecret(new URL(totpURI).searchParams.get("secret") || "");
        setCodes(backupCodes);
        show("verify");
      } else if (mode === "verify") {
        const result = await auth.twoFactor.verifyTotp({
          code: String(data.get("code")),
        });
        if (result.error) throw Error("Cod invalid. Încearcă din nou.");
        setTotp(true);
        show("codes");
      } else if (mode === "disable") {
        const result = await auth.twoFactor.disable({ password });
        if (result.error) throw Error("Verifică parola și reîncearcă.");
        setTotp(false);
        close();
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="settings">
      <section className="box identity">
        <div className="avatar">{user.username.slice(0, 1).toUpperCase()}</div>
        <div>
          <h2>{user.username}</h2>
          <p>{user.email}</p>
        </div>
        <Chip size="sm" variant="soft">
          {user.admin ? "Administrator" : "Utilizator"}
        </Chip>
      </section>
      <Profile user={user} mail={snapshot.mail} />
      <Alerts user={user} snapshot={snapshot} refresh={refresh} />
      {user.admin && (
        <section className="box setting">
          <Users />
          <div>
            <h2>Înregistrări publice</h2>
            <p>
              {signup
                ? "Vizitatorii pot crea conturi noi."
                : "Doar conturile existente se pot conecta."}
            </p>
          </div>
          <Switch
            aria-label="Înregistrări publice"
            isSelected={signup}
            onChange={toggle}
          >
            <Switch.Content aria-label="Înregistrări publice">
              <Switch.Control>
                <Switch.Thumb />
              </Switch.Control>
            </Switch.Content>
          </Switch>
        </section>
      )}
      <section className="box setting">
        <ShieldCheck />
        <div>
          <h2>Verificare în doi pași</h2>
          <p>
            {totp
              ? "Verificarea TOTP este activă la conectarea cu parolă."
              : "Adaugă un cod temporar dintr-o aplicație de autentificare."}
          </p>
        </div>
        <Button
          variant="secondary"
          onPress={() => show(totp ? "disable" : "enable")}
        >
          {totp ? "Dezactivează" : "Activează"}
        </Button>
      </section>
      <section className="box">
        <div className="setting">
          <Fingerprint />
          <div>
            <h2>Passkeys</h2>
            <p>Conectare cu amprentă, recunoaștere facială sau PIN.</p>
          </div>
          <Button variant="secondary" onPress={() => show("key")}>
            <Plus />
            Adaugă passkey
          </Button>
        </div>
        {loadError && (
          <p role="alert" className="alert">
            Lista cheilor nu a putut fi citită.
          </p>
        )}
        {keys?.map((k) => (
          <div key={k.id} className="key">
            <Smartphone />
            {k.name || "Passkey"}
            <Button
              aria-label="Șterge passkey"
              isIconOnly
              variant="ghost"
              onPress={() => {
                setSelected(k.id);
                show("remove");
              }}
            >
              <Trash2 />
            </Button>
          </div>
        ))}
      </section>
      {!user.admin && <DeleteAccount user={user} />}
      {mode && (
        <Panel
          close={close}
          title={
            (
              {
                key: "Adaugă passkey",
                remove: "Ștergi această cheie?",
                enable: "Activează TOTP",
                verify: "Scanează codul QR",
                disable: "Dezactivează TOTP",
                codes: "Coduri de rezervă",
              } as Record<string, string>
            )[mode]
          }
        >
          {mode === "codes" ? (
            <div className="fields">
              <p>
                Salvează aceste coduri într-un loc sigur. Fiecare cod poate fi
                folosit o singură dată.
              </p>
              <pre>{codes.join("\n")}</pre>
              <Button
                onPress={() =>
                  void navigator.clipboard.writeText(codes.join("\n"))
                }
                variant="secondary"
              >
                <Copy />
                Copiază codurile
              </Button>
              <Button onPress={close}>Am salvat codurile</Button>
            </div>
          ) : (
            <form className="fields" key={mode} onSubmit={submit}>
              {mode === "key" ? (
                <label>
                  Numele dispozitivului
                  <Input name="name" maxLength={70} required />
                </label>
              ) : mode === "remove" ? (
                <p>Nu vei mai putea folosi acest passkey pentru conectare.</p>
              ) : mode === "verify" ? (
                <>
                  <img className="qr" src={qr} alt="Cod QR pentru TOTP" />
                  <details>
                    <summary>Introdu cheia manual</summary>
                    <code>{secret}</code>
                  </details>
                  <Code />
                </>
              ) : (
                <Password />
              )}
              {error && (
                <p className="alert" role="alert">
                  {error}
                </p>
              )}
              <Button type="submit" isDisabled={busy}>
                {mode === "remove"
                  ? "Șterge"
                  : mode === "verify"
                    ? "Verifică"
                    : "Continuă"}
              </Button>
            </form>
          )}
        </Panel>
      )}
    </div>
  );
}
