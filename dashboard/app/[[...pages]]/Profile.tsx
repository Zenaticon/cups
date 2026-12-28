"use client";
import { useState, type FormEvent } from "react";
import { Button, Input, Switch } from "@heroui/react";
import { Bell, Mail, Trash2, UserRound, KeyRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { call } from "@/lib/panel-client";
import { auth } from "@/lib/client";
import type { Viewer } from "@/lib/server";
import type { Snapshot } from "@/lib/model";
import { Panel, Password } from "../shared";

export function Identity({
  user,
}: {
  user?: { email: string; username: string };
}) {
  return (
    <>
      <label>
        Nume utilizator
        <Input
          name="username"
          required
          minLength={3}
          maxLength={30}
          pattern="[a-zA-Z0-9._]+"
          defaultValue={user?.username}
          autoComplete="off"
        />
      </label>
      <label>
        Email
        <Input
          name="email"
          type="email"
          required
          defaultValue={user?.email}
          autoComplete="off"
        />
      </label>
    </>
  );
}

export function Profile({ user, mail }: { user: Viewer; mail: boolean }) {
  const [edit, setEdit] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [info, setInfo] = useState("");
  const router = useRouter();
  async function submit(e?: FormEvent<HTMLFormElement>) {
    e?.preventDefault();
    const values = Object.fromEntries(new FormData(e?.currentTarget));
    setBusy(true);
    setError("");
    setInfo("");
    try {
      if (edit === "password") {
        const result = await auth.changePassword({
          currentPassword: String(values.current),
          newPassword: String(values.password),
          revokeOtherSessions: true,
        });
        if (result.error)
          throw Error(
            "Nu s-a putut salva. Verifică parola curentă și parola nouă.",
          );
        setInfo("Parola a fost schimbată. Celelalte sesiuni au fost închise.");
      } else {
        const answer = await call<{ message: string }>(
          edit ? "profile" : "verifyCurrent",
          values,
        );
        setInfo(answer.message);
      }
      setEdit("");
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="box">
      <div className="setting">
        <UserRound />
        <div>
          <h2>Date personale</h2>
          <p>
            {user.emailVerified
              ? "Adresă de email verificată."
              : "Adresă de email neverificată."}
          </p>
        </div>
        {!user.emailVerified && mail && (
          <Button
            variant="secondary"
            isDisabled={busy}
            onPress={() => void submit()}
          >
            Verifică emailul
          </Button>
        )}
        <Button
          variant="secondary"
          onPress={() => {
            setError("");
            setEdit("profile");
          }}
        >
          Editează profilul
        </Button>
      </div>
      <div className="setting">
        <KeyRound />
        <div>
          <h2>Parolă</h2>
          <p>Schimbarea parolei închide celelalte sesiuni.</p>
        </div>
        <Button
          variant="secondary"
          onPress={() => {
            setError("");
            setEdit("password");
          }}
        >
          Schimbă parola
        </Button>
      </div>
      {!mail && (
        <p className="note">
          Gmail SMTP este neconfigurat. Verificarea și schimbarea adresei sunt
          indisponibile.
        </p>
      )}
      {info && (
        <p role="status" className="note">
          {info}
        </p>
      )}
      {!edit && error && (
        <p role="alert" className="alert">
          {error}
        </p>
      )}
      {edit && (
        <Panel
          title={edit === "profile" ? "Editează profilul" : "Schimbă parola"}
          close={() => {
            setError("");
            setEdit("");
          }}
        >
          <form className="fields" onSubmit={submit}>
            {edit === "profile" ? (
              <>
                <Identity user={user} />
                <label>
                  Parola curentă pentru schimbarea adresei
                  <Input
                    name="password"
                    type="password"
                    autoComplete="current-password"
                  />
                </label>
                <small>
                  Adresa actuală rămâne activă până la confirmarea celei noi.
                </small>
              </>
            ) : (
              <>
                <label>
                  Parola curentă
                  <Input
                    name="current"
                    type="password"
                    autoComplete="current-password"
                    required
                  />
                </label>
                <Password create label="Parolă nouă · minimum 10 caractere" />
              </>
            )}
            {error && (
              <p className="alert" role="alert">
                {error}
              </p>
            )}
            <Button type="submit" isDisabled={busy}>
              Salvează
            </Button>
          </form>
        </Panel>
      )}
    </section>
  );
}

export function Alerts({
  user,
  snapshot,
  refresh,
}: {
  user: Viewer;
  snapshot: Snapshot;
  refresh: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function toggle(channel: string, enabled: boolean) {
    setBusy(true);
    setError("");
    try {
      let subscription;
      if (channel === "browser" && enabled) {
        if (!(
          "Notification" in window &&
          "serviceWorker" in navigator &&
          "PushManager" in window
        ))
          throw Error(
            "Acest browser nu permite notificări push. Pe iPhone, instalează aplicația pe ecranul principal.",
          );
        if ((await Notification.requestPermission()) !== "granted")
          throw Error("Permite notificările în setările browserului.");
        await navigator.serviceWorker.register("/notifications.js");
        const { pushManager } = await navigator.serviceWorker.ready;
        subscription =
          (await pushManager.getSubscription()) ||
          (await pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: snapshot.publicKey,
          }));
      }
      await call("preferences", { channel, enabled, subscription });
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="box">
      {(["browser", "email"] as const).map((channel) => {
        const browser = channel === "browser",
          selected = browser
            ? snapshot.prefs.browser
            : snapshot.prefs.emailAlert;
        const label = browser
          ? "Notificări în browser"
          : "Notificări prin email";
        const unavailable = !browser && (!user.emailVerified || !snapshot.mail);
        return (
          <div key={channel} className="setting">
            {browser ? <Bell /> : <Mail />}
            <div>
              <h2>{label}</h2>
              <p>
                {unavailable
                  ? "Necesită Gmail SMTP și o adresă verificată."
                  : "La schimbarea stării imprimantei implicite."}
              </p>
            </div>
            <Switch
              aria-label={label}
              isDisabled={busy || (unavailable && !selected)}
              isSelected={selected}
              onChange={(v) => void toggle(channel, v)}
            >
              <Switch.Content aria-label={label}>
                <Switch.Control>
                  <Switch.Thumb />
                </Switch.Control>
              </Switch.Content>
            </Switch>
          </div>
        );
      })}
      {error && (
        <p role="alert" className="alert">
          {error}
        </p>
      )}
    </section>
  );
}

export function DeleteDialog({
  target,
  close,
  after,
}: {
  target: { id: string; username: string };
  close: () => void;
  after: () => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    try {
      await call("deleteAccount", {
        id: target.id,
        password: new FormData(e.currentTarget).get("password"),
      });
      after();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <Panel title={"Ștergi contul " + target.username + "?"} close={close}>
      <form className="fields" onSubmit={submit}>
        <p>
          Toate documentele, lucrările PrintHub și datele contului vor fi șterse
          definitiv, inclusiv din coada CUPS.
        </p>
        <Password label="Confirmă cu parola ta" />
        {error && (
          <p role="alert" className="alert">
            {error}
          </p>
        )}
        <Button type="submit" variant="danger" isDisabled={busy}>
          Șterge definitiv
        </Button>
      </form>
    </Panel>
  );
}
export function DeleteAccount({ user }: { user: Viewer }) {
  const [opened, setOpen] = useState(false);
  return (
    <section className="box setting danger">
      <Trash2 />
      <div>
        <h2>Ștergere cont</h2>
        <p>Elimină definitiv contul și toate documentele tale.</p>
      </div>
      <Button variant="danger" onPress={() => setOpen(true)}>
        Șterge contul
      </Button>
      {opened && (
        <DeleteDialog
          target={user}
          close={() => setOpen(false)}
          after={() => window.location.replace("/login")}
        />
      )}
    </section>
  );
}
