"use client";
import * as ui from "@/app/ui";
import { useState, type FormEvent } from "react";
import { Button, Chip } from "@heroui/react";
import { UserPlus, History, Pencil, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { Panel } from "../shared";
import { Identity, DeleteDialog } from "./Profile";
import { call } from "@/lib/panel-client";
import type { Snapshot, Member } from "@/lib/model";
import { states, time } from "@/lib/display";

export default function Users({
  data,
  refresh,
}: {
  data: Snapshot;
  refresh: () => Promise<void>;
}) {
  const router = useRouter();
  const [mode, show] = useState(""),
    [selected, select] = useState<Member>(),
    [all, setAll] = useState(true);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [info, setInfo] = useState("");
  const history = data.jobs.filter((j) => selected && j.owner === selected.id);
  function open(next: string, u?: Member) {
    setError("");
    setInfo("");
    select(u);
    setAll(!u?.allowed);
    show(next);
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData(e.currentTarget);
    try {
      const res = await call<{ message: string }>(mode, {
        id: selected?.id,
        username: form.get("username"),
        email: form.get("email"),
        allowed: all ? null : form.getAll("printer"),
      });
      setInfo(res.message);
      show("");
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={ui.jobs}>
      <div className={ui.row}>
        <h2 className={ui.heading}>Conturi · {data.members.length}</h2>
        <Button onPress={() => open("invite")} isDisabled={!data.mail}>
          <UserPlus />
          Adaugă utilizator
        </Button>
      </div>
      {!data.mail && (
        <p className={ui.note}>
          Configurează Gmail SMTP pentru a putea trimite invitații.
        </p>
      )}
      {info && (
        <p className={ui.note} role="status">
          {info}
        </p>
      )}
      <div className="overflow-auto">
        <table className={ui.directory}>
          <thead>
            <tr>
              {["Utilizator", "Email", "Imprimante", "Lucrări", "Acțiuni"].map(
                (k) => (
                  <th key={k}>{k}</th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {data.members.map((u) => (
              <tr key={u.id}>
                <td>
                  <strong>{u.username}</strong>
                  {u.admin && (
                    <small className="block text-xs text-dim">
                      Administrator
                    </small>
                  )}
                </td>
                <td>
                  {u.email}
                  {!u.emailVerified && (
                    <small className="block text-xs text-dim">
                      Neverificat
                    </small>
                  )}
                </td>
                <td className="max-w-[240px] whitespace-normal wrap-anywhere">
                  {u.allowed?.join(", ") ?? "Toate"}
                  {u.allowed?.length === 0 && "Niciuna"}
                </td>
                <td>
                  <Chip size="sm" variant="soft">
                    {u.count}
                  </Chip>
                </td>
                <td>
                  <div className={ui.jobButtons}>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={"Editează " + u.username}
                      isIconOnly
                      onPress={() =>
                        u.admin ? router.push("/cont") : open("adminEdit", u)
                      }
                    >
                      <Pencil />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={"Istoric " + u.username}
                      isIconOnly
                      onPress={() => open("history", u)}
                    >
                      <History />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="hover:text-[#e44d61]"
                      aria-label={"Șterge contul " + u.username}
                      isIconOnly
                      isDisabled={u.admin}
                      onPress={() => open("delete", u)}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {mode === "delete" && selected && (
        <DeleteDialog
          target={selected}
          close={() => show("")}
          after={() => {
            show("");
            setInfo("Cont șters.");
            void refresh();
          }}
        />
      )}
      {mode === "history" && (
        <Panel title={"Istoric · " + selected?.username} close={() => show("")}>
          {history.length ? (
            <ol className="mx-2.5 mt-6 border-l-2 border-line pl-[22px] [&_li]:relative [&_li]:pb-6 [&_li]:wrap-anywhere [&_li]:before:absolute [&_li]:before:top-[5px] [&_li]:before:-left-[29px] [&_li]:before:size-3 [&_li]:before:rounded-full [&_li]:before:bg-accent [&_li]:before:ring-5 [&_li]:before:ring-tint [&_strong]:my-1 [&_strong]:block">
              {history.map((j) => (
                <li key={j.id}>
                  <small className="block text-xs text-dim">
                    {time(j.created)} · #{j.cups}
                  </small>
                  <strong>{j.title}</strong>
                  <p className="text-dim">
                    {j.printer} · {states[j.state]}
                    {j.pages ? " · " + j.pages + " pag." : ""}
                  </p>
                </li>
              ))}
            </ol>
          ) : (
            <p className={ui.empty}>Nicio lucrare în istoric.</p>
          )}
        </Panel>
      )}
      {["invite", "adminEdit"].includes(mode) && (
        <Panel
          title={selected ? "Editează utilizatorul" : "Invită un utilizator"}
          close={() => show("")}
        >
          <form className={ui.fields} onSubmit={submit}>
            <Identity user={selected} />
            <small className="block text-xs text-dim">
              {selected
                ? "O adresă nouă devine activă după verificare."
                : "Destinatarul va primi un link pentru alegerea parolei, valabil 24 de ore."}
            </small>
            <fieldset className="grid gap-3 rounded-[14px] border border-line p-3.5 [&_legend]:px-1.5 [&_legend]:font-[650] [&_input]:size-4 [&_input]:shrink-0 [&_input]:accent-accent">
              <legend>Acces la imprimante</legend>
              <label className={ui.share}>
                <input
                  type="checkbox"
                  checked={all}
                  onChange={(e) => setAll(e.target.checked)}
                />
                Toate, inclusiv cele adăugate ulterior
              </label>
              {!all &&
                data.printers.map((p) => (
                  <label key={p.name} className={ui.share}>
                    <input
                      type="checkbox"
                      name="printer"
                      value={p.name}
                      defaultChecked={selected?.allowed?.includes(p.name)}
                    />
                    {p.name}
                  </label>
                ))}
              {!all && (
                <small className="block text-xs text-dim">
                  Fără selecție, utilizatorul nu poate imprima.
                </small>
              )}
            </fieldset>
            {error && (
              <p role="alert" className={ui.alert}>
                {error}
              </p>
            )}
            <Button type="submit" isDisabled={busy || (!all && data.offline)}>
              {selected ? "Salvează" : "Trimite invitația"}
            </Button>
          </form>
        </Panel>
      )}
    </section>
  );
}
