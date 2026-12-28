"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { Button, Input, Spinner, Chip } from "@heroui/react";
import {
  LayoutDashboard,
  Printer,
  ListOrdered,
  Plus,
  FileText,
  CircleCheck,
  Layers3,
  LogOut,
  Moon,
  Sun,
  RefreshCw,
  Play,
  Pause,
  X,
  UploadCloud,
  Settings2,
  Star,
  Trash2,
  Search,
  ArrowRight,
  Eye,
  RotateCw,
  Settings,
  Check,
  ArrowUpRight,
  FilePlus2,
} from "lucide-react";
import { auth } from "@/lib/client";
import { Brand, Panel, PrinterArt } from "../shared";
import type {
  Printer as Device,
  Job,
  Snapshot,
  Discovery,
  Settings as Preferences,
} from "@/lib/model";
import type { Viewer } from "@/lib/server";
import Account from "./Account";

const tabs = [
  {
    path: "",
    title: "Prezentare generală",
    text: "Panou",
    Icon: LayoutDashboard,
  },
  {
    path: "imprimante",
    title: "Imprimante",
    text: "Imprimante",
    Icon: Printer,
  },
  {
    path: "lucrari",
    title: "Lucrări de imprimare",
    text: "Lucrări",
    Icon: ListOrdered,
  },
  { path: "cont", title: "Cont și securitate", text: "Setări", Icon: Settings },
];
const states = [
  "Arhivată",
  "",
  "",
  "În așteptare",
  "Suspendată",
  "Se imprimă",
  "Oprită",
  "Anulată",
  "Eșuată",
  "Finalizată",
];
const labels: Record<string, string> = {
  PageSize: "Format hârtie",
  ColorModel: "Culoare",
  StpQuality: "Calitate",
  Resolution: "Rezoluție",
  Duplex: "Față-verso",
  MediaType: "Tip hârtie",
};
const nameOf = (p: Device) =>
  p.info?.replaceAll("_", " ") || p.name.replaceAll("_", " ");
const time = (s: number) =>
  s
    ? new Date(s * 1000).toLocaleString("ro-RO", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";
const inQueue = (j: Job) => j.state >= 3 && j.state < 7;
const empty: Snapshot = {
  printers: [],
  jobs: [],
  primary: null,
  signup: false,
  offline: false,
};

async function call<T>(
  action: string,
  params: Record<string, unknown> = {},
  upload?: File,
): Promise<T> {
  const headers: Record<string, string> = { "x-printhub": "1" };
  if (upload)
    headers["x-document"] = encodeURIComponent(JSON.stringify(params));
  const res = await fetch("/api/panel?action=" + action, {
    method: "POST",
    headers,
    body: upload || JSON.stringify(params),
  });
  if (res.status === 401) {
    window.location.replace("/login");
    throw Error("Sesiune expirată.");
  }
  if (res.ok && action === "preview") return (await res.blob()) as T;
  const result = await res.json();
  if (!res.ok) throw Error(result.error || "Operația a eșuat.");
  return result;
}

export default function Dashboard({
  user,
  path,
}: {
  user: Viewer;
  path: string;
}) {
  const tab = tabs.findIndex((t) => t.path === path);
  const [data, setData] = useState<Snapshot>(empty),
    [loading, setLoading] = useState(true);
  const [dark, setDark] = useState(false),
    [search, setSearch] = useState(""),
    [status, setStatus] = useState("");
  const [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [offline, setOffline] = useState("");
  const [modal, setModal] = useState(""),
    [chosen, setChosen] = useState(""),
    [busy, setBusy] = useState(false);
  const [file, setFile] = useState<File | null>(null),
    [url, setUrl] = useState("");
  const [discovery, setDiscovery] = useState<Discovery>(),
    [filter, setFilter] = useState("");
  const [settings, setSettings] = useState<Preferences>({});
  const [selected, setSelected] = useState<Job>();
  const [page, setPage] = useState(0);
  const sequence = useRef(0);

  async function refresh() {
    const id = ++sequence.current;
    try {
      const latest = await call<Snapshot>("snapshot");
      if (id === sequence.current) {
        setData(latest);
        setOffline(
          latest.offline
            ? "CUPS nu răspunde. Stările afișate pot fi vechi."
            : "",
        );
      }
    } catch {
      if (id === sequence.current) setOffline("Nu pot contacta PrintHub.");
    } finally {
      if (id === sequence.current) setLoading(false);
    }
  }
  useEffect(() => {
    setDark(localStorage.getItem("theme") === "dark");
    void refresh();
    const timer = setInterval(() => {
      if (!document.hidden) void refresh();
    }, 12000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!file) {
      setUrl("");
      return;
    }
    const src = URL.createObjectURL(file);
    setUrl(src);
    return () => URL.revokeObjectURL(src);
  }, [file]);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 4500);
    return () => clearTimeout(t);
  }, [notice]);

  function close() {
    setModal("");
    setFile(null);
    setSelected(undefined);
    setError("");
  }
  async function run(
    action: string,
    params: Record<string, unknown> = {},
    upload?: File,
  ) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (action === "discover") {
        setDiscovery(await call<Discovery>(action));
        setFilter("");
        setModal("add");
        return;
      }
      if (action === "options") {
        setSettings(await call<Preferences>(action, params));
        setChosen(String(params.printer));
        setModal("options");
        return;
      }
      if (action === "preview") {
        const blob = await call<Blob>(action, params);
        setFile(new File([blob], "document.pdf", { type: "application/pdf" }));
        setModal("preview");
        return;
      }
      const result = await call<{ cups?: number }>(action, params, upload);
      close();
      setNotice(
        result.cups
          ? "Document trimis · #" + result.cups
          : action === "delete"
            ? "Lucrare ștearsă."
            : "Modificarea a fost salvată.",
      );
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function openPrint(name?: string) {
    setError("");
    setChosen(name || data.primary || data.printers[0]?.name || "");
    setModal("print");
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields = Object.fromEntries(new FormData(e.currentTarget));
    if (modal === "print" && file)
      void run("print", { ...fields, title: file.name }, file);
    if (modal === "add")
      void run("add", { ...fields, shared: !!fields.shared });
    if (modal === "options")
      void run("defaults", { printer: chosen, settings: fields });
  }
  const alert = error ? (
    <p role="alert" className="alert">
      {error}
    </p>
  ) : null;
  const active = data.jobs.filter(inQueue);
  const today = data.jobs.filter(
    (j) =>
      new Date(j.created * 1000).toDateString() === new Date().toDateString(),
  ).length;
  const filtered = data.jobs.filter(
    (j) =>
      (status === "active"
        ? inQueue(j)
        : !status || String(j.state) === status) &&
      [j.title, j.author, j.printer, String(j.cups)]
        .join(" ")
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const last = Math.max(0, Math.ceil(filtered.length / 15) - 1),
    current = Math.min(page, last);
  const jobs =
    tab === 0
      ? filtered.slice(0, 6)
      : filtered.slice(current * 15, current * 15 + 15);
  function jobAction(j: Job, action: string, title: string, Icon: typeof Eye) {
    return (
      <Button
        key={action}
        isIconOnly
        variant="ghost"
        size="sm"
        isDisabled={busy}
        aria-label={title}
        className={action === "delete" ? "remove" : ""}
        onPress={() => {
          setSelected(j);
          setError("");
          if (["delete", "reprint", "cancel"].includes(action))
            setModal(action);
          else void run(action, { id: j.id });
        }}
      >
        <Icon />
      </Button>
    );
  }
  function device(p: Device) {
    const paused = p.state === 5;
    const send = (a: string) => void run(a, { printer: p.name });
    return (
      <section className="box device" key={p.name}>
        <div className="feature">
          <div className="details">
            <div className="actions">
              <Chip
                size="sm"
                variant="soft"
                color={
                  paused ? "warning" : p.state === 4 ? "accent" : "success"
                }
              >
                {paused
                  ? "În pauză"
                  : p.state === 4
                    ? "Se imprimă"
                    : "Disponibilă"}
              </Chip>
              {data.primary === p.name && <small>Implicită</small>}
            </div>
            <h2>{nameOf(p)}</h2>
            <p>
              {p.connection} · {p.shared ? "Partajată" : "Locală"} ·{" "}
              {p.accepting ? "Acceptă lucrări" : "Coadă închisă"}
            </p>
            {user.admin && p.message && <p>{p.message}</p>}
            <div className="actions">
              <Button
                className="subtle"
                size="sm"
                isDisabled={busy || !p.accepting}
                onPress={() => openPrint(p.name)}
              >
                <FilePlus2 />
                Imprimă
              </Button>
              {user.admin && (
                <Button
                  className="subtle"
                  size="sm"
                  isDisabled={busy}
                  onPress={() => send(paused ? "start" : "stop")}
                >
                  {paused ? <Play /> : <Pause />}
                  {paused ? "Reia" : "Pauză"}
                </Button>
              )}
              {user.admin && tab === 1 && (
                <Button
                  size="sm"
                  className="subtle"
                  isDisabled={busy}
                  onPress={() => send("test")}
                >
                  <FileText />
                  Pagină de test
                </Button>
              )}
            </div>
          </div>
          <PrinterArt />
        </div>
        {tab === 1 && user.admin && (
          <div className="manage">
            <p>
              {p.model} · {p.name}
            </p>
            <div className="actions">
              <Button
                size="sm"
                variant="secondary"
                onPress={() => send("options")}
              >
                <Settings2 />
                Preferințe
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onPress={() => send(p.accepting ? "reject" : "accept")}
              >
                {p.accepting ? "Închide coada" : "Deschide coada"}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onPress={() =>
                  void run("share", { printer: p.name, shared: !p.shared })
                }
              >
                {p.shared ? "Oprește partajarea" : "Partajează"}
              </Button>
              {data.primary !== p.name && (
                <Button
                  size="sm"
                  variant="secondary"
                  onPress={() => send("primary")}
                >
                  <Star />
                  Setează implicită
                </Button>
              )}
              <Button
                size="sm"
                variant="danger-soft"
                onPress={() => {
                  if (confirm("Elimini imprimanta " + p.name + " și coada ei?"))
                    send("remove");
                }}
              >
                <Trash2 />
                Elimină
              </Button>
            </div>
          </div>
        )}
      </section>
    );
  }
  const models =
    discovery?.models
      .filter((m) =>
        filter
          .toLowerCase()
          .split(/\s+/)
          .every((word) => m.name.toLowerCase().includes(word)),
      )
      .slice(0, 150) || [];
  const metrics = [
    { label: "Imprimante", count: data.printers.length, Icon: Printer },
    { label: "Lucrări active", count: active.length, Icon: Layers3 },
    { label: "Trimise azi", count: today, Icon: CircleCheck },
  ];
  return (
    <div className={dark ? "shell dark" : "shell"}>
      <aside>
        <Brand />
        <nav>
          {tabs.map(({ path, text, Icon }, i) => (
            <Link
              key={i}
              href={"/" + path}
              aria-current={tab === i ? "page" : undefined}
            >
              <Icon />
              <span>{text}</span>
              {i === 2 && !!active.length && <b>{active.length}</b>}
            </Link>
          ))}
        </nav>
        <div className="account">
          <Link href="/cont" className="account-link">
            <div className="avatar">{user.username[0].toUpperCase()}</div>
            <div>
              <strong>{user.username}</strong>
              <small>{user.admin ? "Administrator" : "Utilizator"}</small>
            </div>
          </Link>
          <Button
            variant="ghost"
            isIconOnly
            aria-label="Deconectare"
            onPress={async () => {
              await auth.signOut();
              window.location.replace("/login");
            }}
          >
            <LogOut />
          </Button>
        </div>
      </aside>
      <main>
        <div className="wrap">
          <header className="row">
            <div>
              <small className="eyebrow">
                <span className={offline ? "led bad" : "led"} />
                {offline
                  ? "Deconectat"
                  : loading
                    ? "Conectare…"
                    : "CUPS conectat"}
              </small>
              <h1>{tabs[tab].title}</h1>
            </div>
            <div className="actions">
              {busy ? (
                <Spinner aria-label="Se procesează" />
              ) : (
                <Button
                  variant="ghost"
                  isIconOnly
                  aria-label="Actualizează"
                  onPress={() => void refresh()}
                >
                  <RefreshCw />
                </Button>
              )}
              <Button
                variant="ghost"
                isIconOnly
                aria-label="Schimbă tema"
                onPress={() => {
                  localStorage.setItem("theme", dark ? "light" : "dark");
                  setDark(!dark);
                }}
              >
                {dark ? <Sun /> : <Moon />}
              </Button>
              {user.admin &&
              (tab === 1 ||
                (!loading && !data.printers.length && tab === 0)) ? (
                <Button
                  className="primary"
                  isDisabled={busy || !!offline}
                  onPress={() => void run("discover")}
                >
                  <Plus />
                  Adaugă imprimantă
                </Button>
              ) : (
                tab !== 3 && (
                  <Button
                    className="primary"
                    isDisabled={!data.printers.length}
                    onPress={() => openPrint()}
                  >
                    <Plus />
                    Imprimă document
                  </Button>
                )
              )}
            </div>
          </header>
          {offline && (
            <p className="alert" role="alert">
              {offline}
            </p>
          )}
          {!modal && alert}
          {notice && (
            <p className="notice" role="status">
              <Check />
              {notice}
            </p>
          )}
          {loading ? (
            <div className="empty">
              <Spinner aria-label="Se încarcă" />
            </div>
          ) : (
            <>
              {tab === 3 && (
                <Account
                  user={user}
                  signup={data.signup}
                  toggle={() =>
                    void run("registration", { enabled: !data.signup })
                  }
                />
              )}
              {tab === 0 && (
                <div className="stats">
                  {metrics.map(({ label, count, Icon }, i) => (
                    <Link
                      href={i ? "/lucrari" : "/imprimante"}
                      key={label}
                      className="box metric"
                    >
                      <span>
                        <Icon />
                      </span>
                      <div>
                        <p>{label}</p>
                        <strong>{count}</strong>
                      </div>
                      <ArrowUpRight />
                    </Link>
                  ))}
                </div>
              )}
              {tab <= 1 && (
                <>
                  <div className="row">
                    <h2>{tab ? "Dispozitive configurate" : "Imprimante"}</h2>
                    {!tab && (
                      <Link className="link" href="/imprimante">
                        Vezi toate <ArrowRight />
                      </Link>
                    )}
                  </div>
                  {data.printers.length ? (
                    data.printers.map(device)
                  ) : (
                    <section className="box empty">
                      <Printer />
                      Nicio imprimantă disponibilă.
                    </section>
                  )}
                </>
              )}
              {(tab === 2 || tab === 0) && (
                <section className="box jobs">
                  <div className="row">
                    <h2>
                      {tab === 0
                        ? "Lucrări recente"
                        : user.admin
                          ? "Toate lucrările"
                          : "Lucrările mele"}
                    </h2>
                    {tab === 0 ? (
                      <Link className="link" href="/lucrari">
                        Vezi istoricul <ArrowRight />
                      </Link>
                    ) : (
                      <div className="actions">
                        <select
                          aria-label="Filtrează după stare"
                          value={status}
                          onChange={(e) => {
                            setStatus(e.target.value);
                            setPage(0);
                          }}
                        >
                          <option value="">Toate stările</option>
                          <option value="active">Active</option>
                          <option value="9">Finalizate</option>
                          <option value="7">Anulate</option>
                          <option value="8">Eșuate</option>
                        </select>
                        <div className="find">
                          <Search />
                          <input
                            aria-label="Caută"
                            placeholder="Caută document…"
                            value={search}
                            onChange={(e) => {
                              setSearch(e.target.value);
                              setPage(0);
                            }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                  {!jobs.length ? (
                    <div className="empty">
                      <ListOrdered />
                      {search || status
                        ? "Niciun rezultat."
                        : "Nu există lucrări de afișat."}
                    </div>
                  ) : (
                    <div className="scroll">
                      <table>
                        <thead>
                          <tr>
                            {[
                              "Document",
                              "Trimis de",
                              "Imprimantă",
                              "Stare",
                              "Acțiuni",
                            ].map((k) => (
                              <th key={k}>{k}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {jobs.map((j) => (
                            <tr key={j.id}>
                              <td>
                                <div className="doc">
                                  <FileText />
                                  <div>
                                    <strong title={j.title}>
                                      {j.title || "Document"}
                                    </strong>
                                    <small>
                                      #{j.cups} · {time(j.created)}
                                    </small>
                                  </div>
                                </div>
                              </td>
                              <td>
                                {j.author || "Necunoscut"}
                                {j.external && <small>CUPS · extern</small>}
                              </td>
                              <td>{j.printer.replaceAll("_", " ")}</td>
                              <td title={j.message}>
                                <Chip
                                  size="sm"
                                  variant="soft"
                                  color={
                                    j.state === 9
                                      ? "success"
                                      : j.state === 5
                                        ? "accent"
                                        : j.state === 8
                                          ? "danger"
                                          : j.state === 7 || !j.state
                                            ? "default"
                                            : "warning"
                                  }
                                >
                                  {states[j.state] || "Necunoscută"}
                                </Chip>
                              </td>
                              <td>
                                <div className="job-buttons">
                                  {inQueue(j) && (
                                    <>
                                      {j.state === 4
                                        ? jobAction(j, "release", "Reia", Play)
                                        : jobAction(
                                            j,
                                            "hold",
                                            "Suspendă",
                                            Pause,
                                          )}
                                      {jobAction(j, "cancel", "Anulează", X)}
                                    </>
                                  )}
                                  {jobAction(
                                    j,
                                    "preview",
                                    "Previzualizează",
                                    Eye,
                                  )}
                                  {jobAction(
                                    j,
                                    "reprint",
                                    "Reimprimă",
                                    RotateCw,
                                  )}
                                  {jobAction(j, "delete", "Șterge", Trash2)}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  {tab === 2 && last > 0 && (
                    <div className="row">
                      <Button
                        size="sm"
                        isDisabled={current === 0}
                        onPress={() => setPage(current - 1)}
                      >
                        Înapoi
                      </Button>
                      {current + 1} / {last + 1}
                      <Button
                        size="sm"
                        isDisabled={current === last}
                        onPress={() => setPage(current + 1)}
                      >
                        Înainte
                      </Button>
                    </div>
                  )}
                </section>
              )}
            </>
          )}
        </div>
      </main>
      {selected && modal === "preview" && (
        <Panel
          title={selected.title || "Previzualizare PDF"}
          wide
          close={close}
        >
          {url && (
            <>
              <iframe
                className="preview"
                title="Previzualizare PDF"
                src={url}
              />
              <a
                className="link"
                href={url}
                download={selected.title.replace(/\.[^.]*$/, "") + ".pdf"}
              >
                Descarcă PDF
              </a>
            </>
          )}
        </Panel>
      )}
      {selected && ["delete", "cancel", "reprint"].includes(modal) && (
        <Panel
          title={
            modal === "delete"
              ? "Ștergi lucrarea?"
              : modal === "cancel"
                ? "Anulezi lucrarea?"
                : "Reimprimi documentul?"
          }
          close={close}
        >
          <div className="fields">
            {alert}
            <strong>{selected.title}</strong>
            <p>
              {modal === "delete"
                ? "Lucrarea și fișierul păstrat vor fi eliminate definitiv."
                : modal === "cancel"
                  ? "Imprimarea va fi oprită."
                  : selected.printer + " · Se vor folosi setările inițiale."}
            </p>
            <div className="actions">
              <Button variant="secondary" onPress={close}>
                Înapoi
              </Button>
              <Button
                isDisabled={busy}
                variant={modal === "delete" ? "danger" : "primary"}
                onPress={() => void run(modal, { id: selected.id })}
              >
                Confirmă
              </Button>
            </div>
          </div>
        </Panel>
      )}
      {["add", "options", "print"].includes(modal) && (
        <Panel
          title={
            modal === "add"
              ? "Adaugă imprimantă USB"
              : modal === "options"
                ? "Preferințe de imprimare"
                : "Imprimă document"
          }
          close={close}
        >
          <form className="fields" onSubmit={submit}>
            {alert}
            {modal === "print" && (
              <>
                <label
                  className="upload"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    setFile(e.dataTransfer.files[0] || null);
                  }}
                >
                  <UploadCloud />
                  <b>
                    {file?.name || "Trage aici un document sau alege un fișier"}
                  </b>
                  <small>PDF, JPEG sau PNG · maximum 20 MB</small>
                  <input
                    type="file"
                    accept=".png,.pdf,.jpg,.jpeg"
                    className="sr-only"
                    onChange={(e) => setFile(e.target.files?.[0] || null)}
                  />
                </label>
                {file &&
                  url &&
                  (file.type === "application/pdf" ? (
                    <iframe title="Previzualizare PDF" src={url} />
                  ) : ["image/png", "image/jpeg"].includes(file.type) ? (
                    <img src={url} alt="Previzualizare" />
                  ) : null)}
                <label>
                  Imprimantă
                  <select name="printer" defaultValue={chosen}>
                    {data.printers.map((p) => (
                      <option key={p.name} value={p.name}>
                        {nameOf(p)}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="pair">
                  <label>
                    Copii
                    <Input
                      type="number"
                      min={1}
                      max={99}
                      name="copies"
                      defaultValue="1"
                      required
                    />
                  </label>
                  <label>
                    Hârtie
                    <select name="media">
                      <option value="">Implicită</option>
                      <option>A4</option>
                      <option>A5</option>
                      <option>Letter</option>
                    </select>
                  </label>
                  <label>
                    Culoare
                    <select name="print-color-mode">
                      <option value="">Implicită</option>
                      <option value="color">Color</option>
                      <option value="monochrome">Alb-negru</option>
                    </select>
                  </label>
                  <label>
                    Orientare
                    <select name="orientation-requested">
                      <option value="">Automată</option>
                      <option value="3">Portret</option>
                      <option value="4">Peisaj</option>
                    </select>
                  </label>
                </div>
                <small>
                  PrintHub păstrează PDF-ul până la ștergerea lucrării.
                  Administratorul îl poate consulta.
                </small>
                {file && file.size > 20971520 && (
                  <p className="alert">Fișierul depășește 20 MB.</p>
                )}
              </>
            )}
            {modal === "add" && discovery && (
              <>
                {!discovery.devices.length ? (
                  <p>
                    Nicio imprimantă USB detectată. Verifică dispozitivul în
                    containerul CUPS.
                  </p>
                ) : (
                  <>
                    <label>
                      Dispozitiv
                      <select name="uri" required>
                        {discovery.devices.map((d) => (
                          <option key={d.uri} value={d.uri}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Nume coadă
                      <Input
                        name="printer"
                        placeholder="Canon_G2010_series"
                        required
                        maxLength={63}
                      />
                    </label>
                    <label>
                      Caută driver
                      <Input
                        value={filter}
                        onChange={(e) => setFilter(e.target.value)}
                        placeholder="De exemplu, Canon G2000"
                      />
                    </label>
                    <label>
                      Driver
                      <select
                        name="driver"
                        required
                        key={filter}
                        defaultValue=""
                      >
                        <option value="">Selectează driverul</option>
                        {models.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <small>
                      Maximum 150 de rezultate. Restrânge căutarea pentru
                      modelul dorit.
                    </small>
                    <label className="share">
                      <input name="shared" type="checkbox" /> Partajează în
                      rețea
                    </label>
                  </>
                )}
              </>
            )}
            {modal === "options" && (
              <>
                <p>{chosen}</p>
                {Object.entries(settings).map(([k, setting]) => (
                  <label key={k}>
                    {labels[k] || k}
                    <select name={k} defaultValue={setting.value}>
                      {setting.choices.map((o) => (
                        <option value={o.value} key={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
                {!Object.keys(settings).length && (
                  <p>Driverul nu oferă preferințe configurabile.</p>
                )}
              </>
            )}
            <div className="actions">
              <Button type="button" variant="secondary" onPress={close}>
                Închide
              </Button>
              <Button
                type="submit"
                className="primary"
                isDisabled={
                  busy ||
                  (modal === "print" && (!file || file.size > 20971520)) ||
                  (modal === "add" && !discovery?.devices.length) ||
                  (modal === "options" && !Object.keys(settings).length)
                }
              >
                {busy ? (
                  <Spinner size="sm" />
                ) : modal === "print" ? (
                  "Trimite la imprimantă"
                ) : modal === "add" ? (
                  "Adaugă"
                ) : (
                  "Salvează"
                )}
              </Button>
            </div>
          </form>
        </Panel>
      )}
    </div>
  );
}
