"use client";
import { waitForPrint } from "@/lib/job-state";
import { allEvents, eventLabels, type PrinterEvent } from "@/lib/events";
import { CheckField } from "../Controls";
import * as ui from "@/app/ui";
import { localAlerts, saveBrowserAlerts } from "@/lib/browser-alerts";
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
      <label className={ui.label}>
        Nume utilizator
        <Input
          className={ui.input}
          name="username"
          required
          minLength={3}
          maxLength={30}
          pattern="[a-zA-Z0-9._]+"
          defaultValue={user?.username}
          autoComplete="off"
        />
      </label>
      <label className={ui.label}>
        Email
        <Input
          className={ui.input}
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
    <section className={ui.box}>
      <div className={ui.setting}>
        <UserRound />
        <div>
          <h2 className={ui.heading}>Date personale</h2>
          <p className="text-dim">
            {user.emailVerified
              ? "Adresă de email verificată."
              : "Adresă de email neverificată."}
          </p>
        </div>
        <div className={ui.actions}>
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
      </div>
      <div className={ui.setting}>
        <KeyRound />
        <div>
          <h2 className={ui.heading}>Parolă</h2>
          <p className="text-dim">
            Schimbarea parolei închide celelalte sesiuni.
          </p>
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
        <p className={ui.note}>
          Gmail SMTP este neconfigurat. Verificarea și schimbarea adresei sunt
          indisponibile.
        </p>
      )}
      {info && (
        <p role="status" className={ui.note}>
          {info}
        </p>
      )}
      {!edit && error && (
        <p role="alert" className={ui.alert}>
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
          <form className={ui.fields} onSubmit={submit}>
            {edit === "profile" ? (
              <>
                <Identity user={user} />
                <label className={ui.label}>
                  Parola curentă pentru schimbarea adresei
                  <Input
                    className={ui.input}
                    name="password"
                    type="password"
                    autoComplete="current-password"
                  />
                </label>
                <small className="block text-xs text-dim">
                  Adresa actuală rămâne activă până la confirmarea celei noi.
                </small>
              </>
            ) : (
              <>
                <label className={ui.label}>
                  Parola curentă
                  <Input
                    className={ui.input}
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
              <p className={ui.alert} role="alert">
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

export function PreferenceSwitch({
  label,
  selected,
  disabled,
  save,
}: {
  label: string;
  selected: boolean;
  disabled?: boolean;
  save: (enabled: boolean) => Promise<void>;
}) {
  const [pending, setPending] = useState<boolean>(),
    [error, setError] = useState("");
  async function toggle(value: boolean) {
    setPending(value);
    setError("");
    try {
      await save(value);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(undefined);
    }
  }
  return (
    <>
      <Switch
        aria-label={label}
        isSelected={pending ?? selected}
        isDisabled={disabled || pending !== undefined}
        onChange={(v) => void toggle(v)}
      >
        <Switch.Content aria-label={label}>
          <Switch.Control>
            <Switch.Thumb />
          </Switch.Control>
        </Switch.Content>
      </Switch>
      {error && (
        <p role="alert" className={ui.alert}>
          {error}
        </p>
      )}
    </>
  );
}

function EventChoices({
  channel,
  selected,
  refresh,
}: {
  channel: "browser" | "email";
  selected: PrinterEvent[];
  refresh: () => Promise<void>;
}) {
  const [pending, setPending] = useState<PrinterEvent[]>(),
    [error, setError] = useState("");
  async function toggle(event: PrinterEvent, checked: boolean) {
    if (pending) return;
    const events = checked
      ? [...selected, event]
      : selected.filter((e) => e !== event);
    setPending(events);
    setError("");
    try {
      await call("alertEvents", { channel, events });
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(undefined);
    }
  }
  return (
    <fieldset className="grid gap-3 px-4 pb-6 sm:grid-cols-2 panel:px-6 roomy:grid-cols-3">
      <legend className="sr-only">
        {channel === "browser" ? "Evenimente browser" : "Evenimente email"}
      </legend>
      {allEvents.map((event) => (
        <CheckField
          key={event}
          label={eventLabels[event]}
          isDisabled={!!pending}
          isSelected={(pending ?? selected).includes(event)}
          onChange={(v) => void toggle(event, v)}
        />
      ))}
      {!(pending ?? selected).length && (
        <p className="col-span-full text-dim">
          Niciun eveniment selectat. Nu vei primi alerte pe acest canal.
        </p>
      )}
      {error && (
        <p role="alert" className={ui.alert}>
          {error}
        </p>
      )}
    </fieldset>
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
  const [local, setLocal] = useState(() => localAlerts(user.id));
  const [retrying, setRetrying] = useState(false),
    [error, setError] = useState("");
  const unavailable = !user.emailVerified || !snapshot.mail;
  async function browser(enabled: boolean) {
    setError("");
    setLocal(await saveBrowserAlerts(user.id, enabled, snapshot.publicKey));
    await refresh();
  }
  async function retry() {
    if (retrying) return;
    setRetrying(true);
    try {
      await browser(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRetrying(false);
    }
  }
  return (
    <section className={ui.box}>
      <div className={ui.setting}>
        <Bell />
        <div>
          <h2 className={ui.heading}>Notificări în browser</h2>
          <p className="text-dim">
            La schimbarea stării imprimantei implicite.
          </p>
        </div>
        <PreferenceSwitch
          label="Notificări în browser"
          selected={snapshot.prefs.browser}
          disabled={retrying}
          save={browser}
        />
      </div>
      <EventChoices
        channel="browser"
        selected={snapshot.prefs.browserEvents}
        refresh={refresh}
      />
      {local && snapshot.prefs.browser && (
        <div className="grid gap-[9px] border-b border-line px-4 pb-[18px] text-[13px] wrap-anywhere panel:px-[22px] [&_.button]:justify-self-end">
          <p role="status">
            Serviciul push nu este disponibil. Notificările locale funcționează
            doar cât timp PrintHub este deschis și browserul permite
            actualizări.
          </p>
          <p className="text-dim">
            În Brave, deschide <code>brave://settings/privacy</code>, activează
            „Use Google services for push messaging”, repornește Brave și
            permite notificările pentru acest site.
          </p>
          <Button
            size="sm"
            variant="secondary"
            isDisabled={retrying}
            onPress={() => void retry()}
          >
            {retrying ? "Se conectează…" : "Reîncearcă activarea push"}
          </Button>
          {error && (
            <p role="alert" className={ui.alert}>
              {error}
            </p>
          )}
        </div>
      )}
      <div className={ui.setting}>
        <Mail />
        <div>
          <h2 className={ui.heading}>Notificări prin email</h2>
          <p className="text-dim">
            {unavailable
              ? "Necesită Gmail SMTP și o adresă verificată."
              : "La schimbarea stării imprimantei implicite."}
          </p>
        </div>
        <PreferenceSwitch
          label="Notificări prin email"
          selected={snapshot.prefs.emailAlert}
          disabled={unavailable && !snapshot.prefs.emailAlert}
          save={async (enabled) => {
            await call("preferences", { channel: "email", enabled });
            await refresh();
          }}
        />
      </div>
      <EventChoices
        channel="email"
        selected={snapshot.prefs.emailEvents}
        refresh={refresh}
      />
    </section>
  );
}

export function DeleteDialog({
  target,
  blocked,
  close,
  after,
}: {
  blocked: boolean;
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
      <form className={ui.fields} onSubmit={submit}>
        <p className="text-dim">
          Toate documentele, lucrările PrintHub și datele contului vor fi șterse
          definitiv, inclusiv din coada CUPS. {blocked && waitForPrint}
        </p>
        <Password label="Confirmă cu parola ta" />
        {error && (
          <p role="alert" className={ui.alert}>
            {error}
          </p>
        )}
        <Button type="submit" variant="danger" isDisabled={busy || blocked}>
          Șterge definitiv
        </Button>
      </form>
    </Panel>
  );
}
export function DeleteAccount({
  user,
  blocked,
}: {
  user: Viewer;
  blocked: boolean;
}) {
  const [opened, setOpen] = useState(false);
  return (
    <section className={`${ui.box} ${ui.setting} ${ui.danger}`}>
      <Trash2 />
      <div>
        <h2 className={ui.heading}>Ștergere cont</h2>
        <p className="text-dim">
          Elimină definitiv contul și toate documentele tale.{" "}
          {blocked && waitForPrint}
        </p>
      </div>
      <Button
        variant="danger"
        isDisabled={blocked}
        onPress={() => setOpen(true)}
      >
        Șterge contul
      </Button>
      {opened && (
        <DeleteDialog
          target={user}
          blocked={blocked}
          close={() => setOpen(false)}
          after={() => window.location.replace("/login")}
        />
      )}
    </section>
  );
}
