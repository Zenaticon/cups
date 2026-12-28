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
  UsersRound,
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
import { call } from "@/lib/panel-client";
import { useTheme } from "next-themes";
import { commands, states, nameOf, time, size } from "@/lib/display";
import Users from "./Users";
import PrintFields from "./PrintFields";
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
  {
    path: "utilizatori",
    title: "Utilizatori",
    text: "Utilizatori",
    Icon: UsersRound,
  },
];
const labels: Record<string, string> = {
  PageSize: "Format hârtie",
  ColorModel: "Culoare",
  StpQuality: "Calitate",
  Resolution: "Rezoluție",
  Duplex: "Față-verso",
  MediaType: "Tip hârtie",
};
const inQueue = (j: Job) => j.state >= 3 && j.state < 7;
const empty: Snapshot = {
  printers: [],
  jobs: [],
  primary: null,
  signup: false,
  offline: false,
  mail: false,
  publicKey: "",
  members: [],
  prefs: {
    primaryName: null,
    allowed: null,
    browser: false,
    emailAlert: false,
  },
};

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
  const { theme, setTheme } = useTheme();
  const [author, setAuthor] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [search, setSearch] = useState(""),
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
  const sequence = useRef(0),
    fetching = useRef(false);

  async function refresh() {
    const id = ++sequence.current;
    fetching.current = true;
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
      if (id === sequence.current) {
        fetching.current = false;
        setLoading(false);
      }
    }
  }
  useEffect(() => {
    void refresh();
    const update = () => {
      if (!document.hidden && !fetching.current) void refresh();
    };
    const timer = setInterval(update, 12000);
    document.addEventListener("visibilitychange", update);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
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
    if (modal === "print" && file && !invalid)
      void run(
        "print",
        { ...fields, landscape: fields.landscape === "yes", title: file.name },
        file,
      );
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
  const primary = data.printers.find((p) => p.name === data.primary);
  const others = data.printers.filter((p) => p.name !== data.primary);
  const manage = data.printers.find((p) => p.name === chosen);
  const selectedAuthor =
    tab === 2 && user.admin
      ? (author ?? (data.jobs.some((j) => j.owner === user.id) ? user.id : ""))
      : "";
  const filtered = data.jobs.filter(
    (j) =>
      (!selectedAuthor ||
        selectedAuthor === (j.owner ?? "external:" + j.author)) &&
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
        <div
          className={
            tab === 1 && p.name === data.primary
              ? "feature default-printer"
              : "feature"
          }
        >
          <div className="details">
            <div className="actions">
              <Chip
                size="sm"
                variant="soft"
                color={
                  p.blocked || offline
                    ? "warning"
                    : p.state === 4
                      ? "accent"
                      : "success"
                }
              >
                {offline ? "Stare necunoscută" : p.status}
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
              {tab === 1 &&
                p.name === data.primary &&
                p.name !== data.prefs.primaryName && (
                  <Button
                    size="sm"
                    className="subtle"
                    isDisabled={busy}
                    onPress={() => send("defaultPrinter")}
                  >
                    <Star />
                    Setează implicită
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
                  onPress={() => send("defaultPrinter")}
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
            {p.commands.length > 0 && (
              <div className="actions">
                <strong>Mentenanță</strong>
                {p.commands.map((command) => (
                  <Button
                    key={command}
                    size="sm"
                    isDisabled={busy || p.blocked}
                    variant="secondary"
                    onPress={() => {
                      if (confirm(commands[command] + " · " + p.name + "?"))
                        void run("maintenance", { printer: p.name, command });
                    }}
                  >
                    {commands[command]}
                  </Button>
                ))}
              </div>
            )}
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
    <div className="shell">
      <aside>
        <Brand />
        <nav>
          {tabs
            .filter((t) => user.admin || t.path !== "utilizatori")
            .map(({ path, text, Icon }, i) => (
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
                onPress={() => setTheme(theme === "dark" ? "light" : "dark")}
              >
                <Sun className="sun" />
                <Moon className="moon" />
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
                tab < 3 && (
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
              {tab === 4 && user.admin && (
                <Users data={data} refresh={refresh} />
              )}
              {tab === 3 && (
                <Account
                  user={user}
                  signup={data.signup}
                  snapshot={data}
                  refresh={refresh}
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
                    <h2>Imprimanta implicită</h2>
                    {!tab && (
                      <Link className="link" href="/imprimante">
                        Vezi toate <ArrowRight />
                      </Link>
                    )}
                  </div>
                  {primary ? (
                    device(primary)
                  ) : (
                    <section className="box empty">
                      <Printer />
                      Nicio imprimantă disponibilă.
                    </section>
                  )}
                </>
              )}
              {tab === 1 && others.length > 0 && (
                <section className="box jobs">
                  <div className="row">
                    <h2>Alte imprimante</h2>
                  </div>
                  <div className="scroll">
                    <table className="directory">
                      <thead>
                        <tr>
                          {[
                            "Imprimantă",
                            "Conexiune",
                            "Model",
                            "Stare",
                            "Acțiuni",
                          ].map((k) => (
                            <th key={k}>{k}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {others.map((p) => (
                          <tr key={p.name}>
                            <td>
                              <strong>{nameOf(p)}</strong>
                            </td>
                            <td>{p.connection}</td>
                            <td className="allowed">{p.model}</td>
                            <td>
                              <Chip
                                size="sm"
                                variant="soft"
                                color={
                                  offline || p.blocked ? "warning" : "success"
                                }
                              >
                                {offline ? "Necunoscută" : p.status}
                              </Chip>
                            </td>
                            <td>
                              <div className="job-buttons">
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onPress={() =>
                                    void run("defaultPrinter", {
                                      printer: p.name,
                                    })
                                  }
                                  isDisabled={busy}
                                >
                                  <Star />
                                  Setează implicită
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  aria-label={"Imprimă pe " + p.name}
                                  isIconOnly
                                  isDisabled={!p.accepting}
                                  onPress={() => openPrint(p.name)}
                                >
                                  <Printer />
                                </Button>
                                {user.admin && (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    aria-label={"Gestionează " + p.name}
                                    isIconOnly
                                    onPress={() => {
                                      setChosen(p.name);
                                      setModal("manage");
                                    }}
                                  >
                                    <Settings2 />
                                  </Button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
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
                        {user.admin && (
                          <label className="author">
                            Trimis de
                            <select
                              aria-label="Trimis de"
                              value={selectedAuthor}
                              onChange={(e) => {
                                setAuthor(e.target.value);
                                setPage(0);
                              }}
                            >
                              <option value="">All</option>
                              {data.members.map((u) => (
                                <option key={u.id} value={u.id}>
                                  {u.username}
                                </option>
                              ))}
                              {[
                                ...new Set(
                                  data.jobs
                                    .filter((j) => j.external)
                                    .map((j) => j.author),
                                ),
                              ].map((a) => (
                                <option key={a} value={"external:" + a}>
                                  {a} · CUPS
                                </option>
                              ))}
                            </select>
                          </label>
                        )}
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
                          {jobs.map((j) => {
                            const printer = data.printers.find(
                              (p) => p.name === j.printer,
                            );
                            const blocked =
                              inQueue(j) && (offline || printer?.blocked);
                            return (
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
                                      <small>
                                        {j.pages ?? "—"} pag. · {size(j.bytes)}
                                      </small>
                                      <small>
                                        Cerneală · {j.ink || "Neraportat"}
                                      </small>
                                    </div>
                                  </div>
                                </td>
                                <td>
                                  {j.author || "Necunoscut"}
                                  {j.external && <small>CUPS · extern</small>}
                                </td>
                                <td>
                                  {j.printer.replaceAll("_", " ")}
                                  {inQueue(j) && (
                                    <small>
                                      {offline
                                        ? "Stare necunoscută"
                                        : printer?.status}
                                    </small>
                                  )}
                                </td>
                                <td title={j.message}>
                                  <Chip
                                    size="sm"
                                    variant="soft"
                                    color={
                                      blocked
                                        ? "warning"
                                        : j.state === 9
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
                                    {blocked && j.state === 5
                                      ? "În așteptare"
                                      : states[j.state] || "Necunoscută"}
                                  </Chip>
                                </td>
                                <td>
                                  <div className="job-buttons">
                                    {inQueue(j) && (
                                      <>
                                        {j.state === 4
                                          ? jobAction(
                                              j,
                                              "release",
                                              "Reia",
                                              Play,
                                            )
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
                            );
                          })}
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
      {manage && modal === "manage" && (
        <Panel title="Gestionare imprimantă" wide close={close}>
          {alert}
          {device(manage)}
        </Panel>
      )}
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
              <PrintFields
                file={file}
                choose={setFile}
                url={url}
                printers={data.printers}
                chosen={chosen}
                setInvalid={setInvalid}
              />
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
                  (modal === "print" &&
                    (!file || invalid || file.size > 20971520)) ||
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
