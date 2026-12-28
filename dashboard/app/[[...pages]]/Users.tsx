"use client";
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
    <section className="box jobs">
      <div className="row">
        <h2>Conturi · {data.members.length}</h2>
        <Button onPress={() => open("invite")} isDisabled={!data.mail}>
          <UserPlus />
          Adaugă utilizator
        </Button>
      </div>
      {!data.mail && (
        <p className="note">
          Configurează Gmail SMTP pentru a putea trimite invitații.
        </p>
      )}
      {info && (
        <p className="note" role="status">
          {info}
        </p>
      )}
      <div className="scroll">
        <table className="directory">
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
                  {u.admin && <small>Administrator</small>}
                </td>
                <td>
                  {u.email}
                  {!u.emailVerified && <small>Neverificat</small>}
                </td>
                <td className="allowed">
                  {u.allowed?.join(", ") ?? "Toate"}
                  {u.allowed?.length === 0 && "Niciuna"}
                </td>
                <td>
                  <Chip size="sm" variant="soft">
                    {u.count}
                  </Chip>
                </td>
                <td>
                  <div className="job-buttons">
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
                      className="remove"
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
            <ol className="timeline">
              {history.map((j) => (
                <li key={j.id}>
                  <small>
                    {time(j.created)} · #{j.cups}
                  </small>
                  <strong>{j.title}</strong>
                  <p>
                    {j.printer} · {states[j.state]}
                    {j.pages ? " · " + j.pages + " pag." : ""}
                  </p>
                </li>
              ))}
            </ol>
          ) : (
            <p className="empty">Nicio lucrare în istoric.</p>
          )}
        </Panel>
      )}
      {["invite", "adminEdit"].includes(mode) && (
        <Panel
          title={selected ? "Editează utilizatorul" : "Invită un utilizator"}
          close={() => show("")}
        >
          <form className="fields" onSubmit={submit}>
            <Identity user={selected} />
            <small>
              {selected
                ? "O adresă nouă devine activă după verificare."
                : "Destinatarul va primi un link pentru alegerea parolei, valabil 24 de ore."}
            </small>
            <fieldset className="permissions">
              <legend>Acces la imprimante</legend>
              <label className="share">
                <input
                  type="checkbox"
                  checked={all}
                  onChange={(e) => setAll(e.target.checked)}
                />
                Toate, inclusiv cele adăugate ulterior
              </label>
              {!all &&
                data.printers.map((p) => (
                  <label key={p.name} className="share">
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
                <small>Fără selecție, utilizatorul nu poate imprima.</small>
              )}
            </fieldset>
            {error && (
              <p role="alert" className="alert">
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
