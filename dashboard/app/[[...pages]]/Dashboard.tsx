"use client";
import { defaultUploads } from "@/lib/formats";
import { allEvents, wantsAlert } from "@/lib/events";
import { printingNow, waitForPrint } from "@/lib/job-state";
import PageSkeleton from "./PageSkeleton";
import { ChoiceField, CheckField } from "../Controls";
import * as ui from "@/app/ui";
import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { Button, Input, Spinner, Skeleton, Chip } from "@heroui/react";
import {
  LayoutDashboard,
  Printer,
  ListOrdered,
  Plus,
  FileText,
  CircleCheck,
  Layers3,
  LogOut,
  RefreshCw,
  Play,
  Pause,
  X,
  UsersRound,
  Settings2,
  Star,
  Trash2,
  ArrowRight,
  Eye,
  RotateCw,
  Settings,
  Check,
  ArrowUpRight,
  FilePlus2,
} from "lucide-react";
import { auth } from "@/lib/client";
import { Brand, ThemeToggle, Panel, PrinterArt } from "../shared";
import type {
  Printer as Device,
  Job,
  Snapshot,
  Discovery,
  Settings as Preferences,
} from "@/lib/model";
import type { Viewer } from "@/lib/server";
import { call } from "@/lib/panel-client";
import { localAlerts, localPrinter, notifyLocal } from "@/lib/browser-alerts";
import JobStats from "./JobStats";
import { commands, states, nameOf, time, size } from "@/lib/display";
import Users from "./Users";
import PdfPreview from "./PdfPreview";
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

  {
    path: "utilizatori",
    title: "Utilizatori",
    text: "Utilizatori",
    Icon: UsersRound,
  },
  { path: "cont", title: "Cont și securitate", text: "Setări", Icon: Settings },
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
  connectEnabled: false,
  devices: [],
  pendingConnect: [],
  printers: [],
  uploads: defaultUploads,
  jobs: [],
  primary: null,
  signup: false,
  offline: false,
  mail: false,
  publicKey: "",
  members: [],
  prefs: {
    primaryName: null,
    emailEvents: allEvents,
    browserEvents: allEvents,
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
  const lastPrinter = useRef<ReturnType<typeof localPrinter>>(undefined);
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
        const printer = localPrinter(user.id, latest);
        const previous = lastPrinter.current;
        if (
          printer &&
          previous?.name === printer.name &&
          wantsAlert(latest.prefs.browserEvents, previous.state, printer.state)
        ) {
          void notifyLocal(printer).catch(() =>
            setError("Verifică permisiunea pentru notificări în browser."),
          );
        }
        lastPrinter.current = printer;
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
  }, []);
  const printing = data.printers.some((p) => p.state === 4);
  useEffect(() => {
    const update = () => {
      if (
        (!document.hidden || (lastPrinter.current && localAlerts(user.id))) &&
        !fetching.current
      )
        void refresh();
    };
    const timer = setInterval(update, printing ? 4000 : 12000);
    document.addEventListener("visibilitychange", update);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [printing, user.id]);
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
    if (fields["print-color-mode"] === "default")
      delete fields["print-color-mode"];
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
    <p role="alert" className={ui.alert}>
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
  const deleteBlocked =
    modal === "delete" &&
    data.jobs.some((j) => j.id === selected?.id && printingNow(j));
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
        isDisabled={busy || (action === "delete" && printingNow(j))}
        aria-label={title}
        className={action === "delete" ? "hover:text-[#e44d61]" : ""}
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
      <section className={ui.box} key={p.name}>
        <div
          className={`relative flex items-center justify-between overflow-hidden rounded-[18px] bg-[radial-gradient(circle_at_82%_55%,#8998fc28,transparent_31%),linear-gradient(105deg,transparent_40%,var(--color-tint))] p-4 panel:py-[15px] panel:pr-[6%] panel:pl-7 [&>svg]:w-[30%] [&>svg]:max-w-[236px] [&>svg]:shrink-0 [&>svg]:-rotate-4 max-panel:[&>svg]:absolute max-panel:[&>svg]:top-[18px] max-panel:[&>svg]:right-[9px] max-panel:[&>svg]:w-[22%] ${tab === 1 && p.name === data.primary ? "rounded-br-none" : ""}`}
        >
          <div className="min-w-0 py-2.5 wrap-anywhere [&_h2]:mt-3 [&_h2]:mb-[5px] [&_h2]:max-w-3/4 [&_h2]:text-[19px] panel:[&_h2]:max-w-none panel:[&_h2]:text-2xl [&_p]:text-xs panel:[&_p]:text-[13px] [&>div:last-child]:mt-[18px]">
            <div className={ui.actions}>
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
              {data.primary === p.name && (
                <small className="block text-xs text-dim">Implicită</small>
              )}
            </div>
            <h2 className={ui.heading}>{nameOf(p)}</h2>
            <p className="text-dim">
              {p.connection} · {p.shared ? "Partajată" : "Locală"} ·{" "}
              {p.accepting ? "Acceptă lucrări" : "Coadă închisă"}
            </p>
            {user.admin && p.message && <p className="text-dim">{p.message}</p>}
            <div className={ui.actions}>
              <Button
                variant="secondary"
                size="sm"
                isDisabled={
                  busy || !p.accepting || !data.uploads.formats.length
                }
                onPress={() => openPrint(p.name)}
              >
                <FilePlus2 />
                Imprimă
              </Button>
              {user.admin && (
                <Button
                  variant="secondary"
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
                    variant="secondary"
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
                  variant="secondary"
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
          <div className="border-t border-line p-4 panel:px-7 panel:py-5 [&_p]:text-[13px] [&>div]:mt-[18px]">
            <p className="text-dim">
              {p.model} · {p.name}
            </p>
            <div className={ui.actions}>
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
              <div className={ui.actions}>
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
    {
      label: "Imprimante",
      count: data.printers.length,
      Icon: Printer,
      color: "bg-tint text-action",
    },
    {
      label: "Lucrări active",
      count: active.length,
      Icon: Layers3,
      color: "bg-[#ea98241c] text-[#cb7513]",
    },
    {
      label: "Trimise azi",
      count: today,
      Icon: CircleCheck,
      color: "bg-[#0fa87119] text-[#139265]",
    },
  ];
  return (
    <div data-panel="" className="peer flex-1 bg-page text-ink">
      <aside className="flex items-center justify-between bg-[#12192e] px-4 py-3 text-white panel:fixed panel:inset-y-0 panel:left-0 panel:w-[193px] panel:flex-col panel:items-stretch panel:justify-start panel:px-2.5 panel:py-[26px] panel:[&>div:first-child]:px-2.5 roomy:w-[235px] roomy:px-[18px] roomy:pt-8 roomy:pb-5">
        <Brand />
        <nav className="fixed inset-x-0 bottom-0 z-30 grid auto-cols-fr grid-flow-col gap-1 bg-[#12192e] px-1 pt-2 pb-[calc(8px+env(safe-area-inset-bottom))] panel:static panel:mt-[58px] panel:grid-flow-row panel:gap-[7px] panel:p-0">
          {tabs
            .filter((t) => user.admin || t.path !== "utilizatori")
            .map(({ path, text, Icon }, i) => (
              <Link
                key={path}
                className="flex flex-col items-center justify-center gap-1 rounded-[11px] px-0.5 py-2 text-[11px] font-[580] text-[#aeb8d3] hover:bg-[#ffffff09] aria-[current=page]:bg-[#4b59e5] aria-[current=page]:text-white aria-[current=page]:shadow-[0_4px_12px_#080f2b40] max-[391px]:text-[10px] panel:flex-row panel:justify-start panel:gap-[13px] panel:px-[15px] panel:py-[13px] panel:text-sm [&_b]:ml-auto [&_b]:text-xs max-panel:[&_b]:hidden"
                href={"/" + path}
                aria-current={tabs[tab].path === path ? "page" : undefined}
              >
                <Icon />
                <span>{text}</span>
                {i === 2 && !!active.length && <b>{active.length}</b>}
              </Link>
            ))}
        </nav>
        <div className="flex items-center gap-[5px] text-[13px] font-[580] text-white panel:mt-auto panel:justify-between panel:border-t panel:border-[#ffffff1a] panel:pt-[21px] panel:pl-1.5 [&>.button]:text-[#c4cce1] [&_small]:text-[#9ba7c7]">
          <Link
            href="/cont"
            className="hidden min-w-0 items-center gap-2.5 panel:flex max-roomy:[&>div:first-child]:hidden [&>div:last-child]:min-w-0 [&_strong]:block [&_strong]:truncate"
          >
            <div className={ui.avatar}>{user.username[0].toUpperCase()}</div>
            <div>
              <strong>{user.username}</strong>
              <small className="block text-xs text-dim">
                {user.admin ? "Administrator" : "Utilizator"}
              </small>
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
      <main className="isolate px-4 pt-6 pb-7 panel:ml-[193px] panel:px-[3vw] panel:py-[30px] roomy:ml-[235px] roomy:px-[5vw] roomy:pt-10 roomy:pb-8">
        <div className="mx-auto grid max-w-[1170px] grid-cols-1 gap-4 panel:gap-[19px]">
          <header
            className={
              ui.row +
              " [&>div:last-child]:ml-auto [&>div:last-child]:justify-end max-[391px]:[&>div:last-child]:gap-1"
            }
          >
            <div>
              {loading ? (
                <Skeleton className="mb-1 h-3.5 w-28 rounded-md" />
              ) : (
                <small className="flex items-center gap-[9px] text-xs font-semibold text-dim">
                  <span
                    className={`ml-1 size-[7px] rounded-full ring-4 ring-[#21aa7219] ${offline ? "bg-[#e55555]" : "bg-[#21aa72]"}`}
                  />
                  {offline ? "Deconectat" : "CUPS conectat"}
                </small>
              )}
              <h1 className={ui.title}>
                {user.admin && path === "cont" ? "Setări" : tabs[tab].title}
              </h1>
            </div>
            <div className={ui.actions}>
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
              <ThemeToggle />
              {user.admin &&
              (tab === 1 ||
                (!loading && !data.printers.length && tab === 0)) ? (
                <Button
                  isDisabled={busy || !!offline}
                  onPress={() => void run("discover")}
                >
                  <Plus />
                  Adaugă imprimantă
                </Button>
              ) : (
                tab < 3 && (
                  <Button
                    isDisabled={
                      !data.printers.length || !data.uploads.formats.length
                    }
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
            <p className={ui.alert} role="alert">
              {offline}
            </p>
          )}
          {!loading && !offline && tab < 3 && !data.uploads.formats.length && (
            <p className={ui.alert}>
              Administratorul a dezactivat încărcarea documentelor.
            </p>
          )}
          {!modal && alert}
          {notice && (
            <p
              className="flex items-center gap-2.5 rounded-[10px] bg-[#25c28418] px-[15px] py-3 wrap-anywhere text-ink"
              role="status"
            >
              <Check />
              {notice}
            </p>
          )}
          {loading ? (
            <PageSkeleton path={path} />
          ) : (
            <>
              {path === "utilizatori" && user.admin && (
                <Users data={data} refresh={refresh} />
              )}
              {path === "cont" && (
                <Account user={user} snapshot={data} refresh={refresh} />
              )}
              {tab === 0 && (
                <div className="mt-2.5 mb-[11px] grid grid-cols-3 gap-2.5 roomy:gap-4">
                  {metrics.map(({ label, count, Icon, color }, i) => (
                    <Link
                      href={i ? "/lucrari" : "/imprimante"}
                      key={label}
                      className={`${ui.box} flex flex-col items-start gap-[7px] p-3 text-left hover:border-action panel:flex-row panel:items-center panel:gap-[15px] panel:p-4 roomy:px-[23px] roomy:py-[22px]`}
                    >
                      <span
                        className={`grid size-8 shrink-0 place-items-center rounded-[10px] panel:size-[46px] panel:rounded-[14px] ${color}`}
                      >
                        <Icon className="size-[17px] panel:size-[22px]" />
                      </span>
                      <div>
                        <p className="text-[11px] font-semibold text-dim panel:text-[13px]">
                          {label}
                        </p>
                        <strong className="text-[23px] leading-[1.3] font-[780] panel:text-[29px]">
                          {count}
                        </strong>
                      </div>
                      <ArrowUpRight className="ml-auto self-start text-dim opacity-65 max-roomy:hidden" />
                    </Link>
                  ))}
                </div>
              )}
              {tab <= 1 && (
                <>
                  <div className={ui.row}>
                    <h2 className={ui.heading}>Imprimanta implicită</h2>
                    {!tab && (
                      <Link className={ui.link} href="/imprimante">
                        Vezi toate <ArrowRight />
                      </Link>
                    )}
                  </div>
                  {primary ? (
                    device(primary)
                  ) : (
                    <section className={`${ui.box} ${ui.empty}`}>
                      <Printer />
                      Nicio imprimantă disponibilă.
                    </section>
                  )}
                </>
              )}
              {tab === 1 && others.length > 0 && (
                <section className={ui.jobs}>
                  <div className={ui.row}>
                    <h2 className={ui.heading}>Alte imprimante</h2>
                  </div>
                  <div className="overflow-auto">
                    <table className={ui.directory}>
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
                            <td className="max-w-[240px] whitespace-normal wrap-anywhere">
                              {p.model}
                            </td>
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
                              <div className={ui.jobButtons}>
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
                                  isDisabled={
                                    !p.accepting || !data.uploads.formats.length
                                  }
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
              {tab === 2 && <JobStats data={data} admin={user.admin} />}
              {tab === 2 &&
                data.pendingConnect.map((j) => (
                  <div
                    key={j.id}
                    className={
                      ui.box +
                      " mt-3 flex flex-wrap items-center justify-between gap-3 p-4"
                    }
                  >
                    <div className="wrap-anywhere">
                      <strong>
                        {j.title} · {j.printer} · {j.author}
                      </strong>
                      <p>
                        {j.phase === "QUEUED"
                          ? "În așteptare pe server"
                          : j.phase === "SUBMITTING"
                            ? "Se transmite la CUPS"
                            : "Rezultat incert. Verifică imprimanta înainte de a reimprima."}
                      </p>
                    </div>
                    {j.phase === "UNKNOWN" &&
                      user.admin &&
                      j.started &&
                      Date.now() / 1000 - j.started > 300 && (
                        <Button
                          variant="danger-soft"
                          isDisabled={busy}
                          onPress={() => {
                            if (
                              confirm(
                                "Ai verificat imprimanta? Elimini copia din PrintHub fără a retrimite documentul. Operația este definitivă.",
                              )
                            )
                              void run("dismissUnknown", {
                                id: j.id,
                                confirm: true,
                              });
                          }}
                        >
                          Elimină după verificare
                        </Button>
                      )}
                    {j.phase === "QUEUED" && (
                      <Button
                        variant="secondary"
                        isDisabled={busy}
                        onPress={() => run("cancelWaiting", { id: j.id })}
                      >
                        Anulează
                      </Button>
                    )}
                  </div>
                ))}
              {(tab === 2 || tab === 0) && (
                <section className={ui.jobs}>
                  <div className={ui.row}>
                    <h2 className={ui.heading}>
                      {tab === 0
                        ? "Lucrări recente"
                        : user.admin
                          ? "Toate lucrările"
                          : "Lucrările mele"}
                    </h2>
                    {tab === 0 ? (
                      <Link className={ui.link} href="/lucrari">
                        Vezi istoricul <ArrowRight />
                      </Link>
                    ) : (
                      <div className={ui.actions}>
                        {user.admin && (
                          <div className="flex items-center gap-2 text-sm text-dim">
                            <span>Trimis de</span>
                            <div className="w-40">
                              <ChoiceField
                                label="Trimis de"
                                hideLabel
                                value={selectedAuthor || "all"}
                                onChange={(v) => {
                                  setAuthor(v === "all" ? "" : v);
                                  setPage(0);
                                }}
                                items={[
                                  { value: "all", label: "All" },
                                  ...data.members.map((u) => ({
                                    value: u.id,
                                    label: u.username,
                                  })),
                                  ...[
                                    ...new Set(
                                      data.jobs
                                        .filter((j) => !j.owner)
                                        .map((j) => j.author),
                                    ),
                                  ].map((a) => ({
                                    value: "external:" + a,
                                    label: a + " · CUPS",
                                  })),
                                ]}
                              />
                            </div>
                          </div>
                        )}
                        <div className="w-44">
                          <ChoiceField
                            hideLabel
                            label="Filtrează după stare"
                            value={status || "all"}
                            onChange={(v) => {
                              setStatus(v === "all" ? "" : v);
                              setPage(0);
                            }}
                            items={[
                              { value: "all", label: "Toate stările" },
                              { value: "active", label: "Active" },
                              { value: "9", label: "Finalizate" },
                              { value: "7", label: "Anulate" },
                              { value: "8", label: "Eșuate" },
                            ]}
                          />
                        </div>
                        <Input
                          aria-label="Caută"
                          type="search"
                          placeholder="Caută document…"
                          value={search}
                          onChange={(e) => {
                            setSearch(e.target.value);
                            setPage(0);
                          }}
                        />
                      </div>
                    )}
                  </div>
                  {!jobs.length ? (
                    <div className={ui.empty}>
                      <ListOrdered />
                      {search || status
                        ? "Niciun rezultat."
                        : "Nu există lucrări de afișat."}
                    </div>
                  ) : (
                    <div className="overflow-auto">
                      <table
                        className={
                          ui.table +
                          " max-panel:[&_td:nth-child(2)]:before:content-['Trimis_de_']"
                        }
                      >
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
                                  <div className="flex items-center gap-2.5 [&_svg]:size-[34px] [&_svg]:rounded-[9px] [&_svg]:bg-tint [&_svg]:p-2 [&_svg]:text-action [&_strong]:block [&_strong]:max-w-[39vw] [&_strong]:truncate panel:[&_strong]:max-w-[clamp(130px,15vw,280px)] [&_small]:mt-[3px] [&_small]:text-[11px]">
                                    <FileText />
                                    <div>
                                      <strong title={j.title}>
                                        {j.title || "Document"}
                                      </strong>
                                      <small className="block text-xs text-dim">
                                        #{j.cups} · {time(j.created)}
                                      </small>
                                      <small className="block text-xs text-dim">
                                        {j.pages ?? "—"} pag. · {size(j.bytes)}
                                      </small>
                                    </div>
                                  </div>
                                </td>
                                <td>
                                  {j.author || "Necunoscut"}
                                  {j.external && (
                                    <small className="block text-xs text-dim">
                                      CUPS · extern
                                    </small>
                                  )}
                                </td>
                                <td>
                                  {j.printer.replaceAll("_", " ")}
                                  {inQueue(j) && (
                                    <small className="block text-xs text-dim">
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
                                  <div className={ui.jobButtons}>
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
                    <div className={ui.row + " p-4 panel:px-6"}>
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
              {file && <PdfPreview file={file} />}
              <a
                className={ui.link}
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
          <div className={ui.fields}>
            {alert}
            <strong>{selected.title}</strong>
            <p className="text-dim">
              {modal === "delete"
                ? deleteBlocked
                  ? waitForPrint
                  : "Lucrarea și fișierul păstrat vor fi eliminate definitiv."
                : modal === "cancel"
                  ? "Imprimarea va fi oprită."
                  : selected.printer + " · Se vor folosi setările inițiale."}
            </p>
            <div className={ui.actions}>
              <Button variant="secondary" onPress={close}>
                Înapoi
              </Button>
              <Button
                isDisabled={busy || deleteBlocked}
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
          <form className={ui.fields} onSubmit={submit}>
            {alert}
            {modal === "print" && (
              <PrintFields
                file={file}
                choose={setFile}
                url={url}
                policy={data.uploads}
                printers={data.printers}
                chosen={chosen}
                setInvalid={setInvalid}
              />
            )}
            {modal === "add" && discovery && (
              <>
                {!discovery.devices.length ? (
                  <p className="text-dim">
                    Nicio imprimantă USB detectată. Verifică dispozitivul în
                    containerul CUPS.
                  </p>
                ) : (
                  <>
                    <ChoiceField
                      label="Dispozitiv"
                      name="uri"
                      required
                      initial={discovery.devices[0]?.uri}
                      items={discovery.devices.map((d) => ({
                        value: d.uri,
                        label: d.name,
                      }))}
                    />
                    <label className={ui.label}>
                      Nume coadă
                      <Input
                        className={ui.input}
                        name="printer"
                        placeholder="Canon_G2010_series"
                        required
                        maxLength={63}
                      />
                    </label>
                    <label className={ui.label}>
                      Caută driver
                      <Input
                        className={ui.input}
                        value={filter}
                        onChange={(e) => setFilter(e.target.value)}
                        placeholder="De exemplu, Canon G2000"
                      />
                    </label>
                    <ChoiceField
                      label="Driver"
                      name="driver"
                      required
                      key={filter}
                      placeholder="Selectează driverul"
                      items={models.map((m) => ({
                        value: m.id,
                        label: m.name,
                      }))}
                    />
                    <small className="block text-xs text-dim">
                      Maximum 150 de rezultate. Restrânge căutarea pentru
                      modelul dorit.
                    </small>
                    <CheckField name="shared" label="Partajează în rețea" />
                  </>
                )}
              </>
            )}
            {modal === "options" && (
              <>
                <p className="text-dim">{chosen}</p>
                {Object.entries(settings).map(([k, setting]) => (
                  <ChoiceField
                    label={labels[k] || k}
                    key={k}
                    name={k}
                    initial={setting.value}
                    items={setting.choices.map((o) => ({
                      value: o.value,
                      label: o.label,
                    }))}
                  />
                ))}
                {!Object.keys(settings).length && (
                  <p className="text-dim">
                    Driverul nu oferă preferințe configurabile.
                  </p>
                )}
              </>
            )}
            <div className={ui.actions}>
              <Button type="button" variant="secondary" onPress={close}>
                Închide
              </Button>
              <Button
                type="submit"

                isDisabled={
                  busy ||
                  (modal === "print" &&
                    (!file ||
                      invalid ||
                      file.size > data.uploads.maxMB * 1024 * 1024)) ||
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
