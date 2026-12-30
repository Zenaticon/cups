"use client";
import * as ui from "@/app/ui";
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
import { Button, Chip, Input, Tabs } from "@heroui/react";
import QRCode from "qrcode";
import { auth } from "@/lib/client";
import type { Viewer } from "@/lib/server";
import { call } from "@/lib/panel-client";
import Devices from "./Devices";
import DocumentCleanup from "./DocumentCleanup";
import UploadSettings from "./UploadSettings";
import { printingNow } from "@/lib/job-state";
import { Profile, Alerts, DeleteAccount, PreferenceSwitch } from "./Profile";
import type { Snapshot } from "@/lib/model";
import { Code, Panel, Password } from "../shared";

export default function Account({
  user,
  snapshot,
  refresh,
}: {
  user: Viewer;
  snapshot: Snapshot;
  refresh: () => Promise<void>;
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
  const account = (
    <div className="grid grid-cols-1 gap-4">
      <section
        className={`${ui.box} flex flex-wrap items-center gap-4 p-4 wrap-anywhere panel:p-6 [&>div:nth-child(2)]:min-w-[135px] [&>div:nth-child(2)]:flex-1 [&_h2]:mb-1 [&_h2]:text-[17px]`}
      >
        <div className={ui.avatar}>
          {user.username.slice(0, 1).toUpperCase()}
        </div>
        <div>
          <h2 className={ui.heading}>{user.username}</h2>
          <p className="text-dim">{user.email}</p>
        </div>
        <Chip size="sm" variant="soft">
          {user.admin ? "Administrator" : "Utilizator"}
        </Chip>
      </section>
      <Profile user={user} mail={snapshot.mail} />
      <Alerts user={user} snapshot={snapshot} refresh={refresh} />
      <section className={`${ui.box} ${ui.setting}`}>
        <ShieldCheck />
        <div>
          <h2 className={ui.heading}>Verificare în doi pași</h2>
          <p className="text-dim">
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
      <section className={ui.box}>
        <div className={ui.setting}>
          <Fingerprint />
          <div>
            <h2 className={ui.heading}>Passkeys</h2>
            <p className="text-dim">
              Conectare cu amprentă, recunoaștere facială sau PIN.
            </p>
          </div>
          <Button variant="secondary" onPress={() => show("key")}>
            <Plus />
            Adaugă passkey
          </Button>
        </div>
        {loadError && (
          <p role="alert" className={ui.alert}>
            Lista cheilor nu a putut fi citită.
          </p>
        )}
        {keys?.map((k) => (
          <div
            key={k.id}
            className="flex items-center gap-4 border-t border-line p-4 wrap-anywhere panel:p-6 [&>svg]:size-6 [&>svg]:text-action [&_button]:ml-auto"
          >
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
      <Devices data={snapshot} refresh={refresh} />
      <DocumentCleanup
        userId={user.id}
        jobs={snapshot.jobs}
        refresh={refresh}
      />
      {!user.admin && (
        <DeleteAccount
          user={user}
          blocked={snapshot.jobs.some(
            (j) => j.owner === user.id && printingNow(j),
          )}
        />
      )}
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
            <div className={ui.fields}>
              <p className="text-dim">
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
            <form className={ui.fields} key={mode} onSubmit={submit}>
              {mode === "key" ? (
                <label className={ui.label}>
                  Numele dispozitivului
                  <Input
                    className={ui.input}
                    name="name"
                    maxLength={70}
                    required
                  />
                </label>
              ) : mode === "remove" ? (
                <p className="text-dim">
                  Nu vei mai putea folosi acest passkey pentru conectare.
                </p>
              ) : mode === "verify" ? (
                <>
                  <img
                    className="h-[210px] w-full object-contain"
                    src={qr}
                    alt="Cod QR pentru TOTP"
                  />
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
                <p className={ui.alert} role="alert">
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

  return (
    <div className="mt-[15px] max-w-[850px] min-w-0">
      {user.admin ? (
        <Tabs defaultSelectedKey="account">
          <Tabs.ListContainer>
            <Tabs.List aria-label="Setări">
              <Tabs.Tab id="account">
                Setări cont
                <Tabs.Indicator />
              </Tabs.Tab>
              <Tabs.Tab id="server">
                Setări server
                <Tabs.Indicator />
              </Tabs.Tab>
            </Tabs.List>
          </Tabs.ListContainer>
          <Tabs.Panel
            id="account"
            shouldForceMount
            className="data-[inert=true]:hidden"
          >
            {account}
          </Tabs.Panel>
          <Tabs.Panel
            id="server"
            shouldForceMount
            className="data-[inert=true]:hidden"
          >
            <div className="grid grid-cols-1 gap-4">
              <section className={`${ui.box} ${ui.setting}`}>
                <Users />
                <div>
                  <h2 className={ui.heading}>Înregistrări publice</h2>
                  <p className="text-dim">
                    {snapshot.signup
                      ? "Vizitatorii pot crea conturi noi."
                      : "Doar conturile existente se pot conecta."}
                  </p>
                </div>
                <PreferenceSwitch
                  label="Înregistrări publice"
                  selected={snapshot.signup}
                  save={async (enabled) => {
                    await call("registration", { enabled });
                    await refresh();
                  }}
                />
              </section>

              <Devices server data={snapshot} refresh={refresh} />
              <UploadSettings policy={snapshot.uploads} refresh={refresh} />
            </div>
          </Tabs.Panel>
        </Tabs>
      ) : (
        account
      )}
    </div>
  );
}
