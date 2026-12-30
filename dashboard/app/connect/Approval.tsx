"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Button, Input } from "@heroui/react";
import { MonitorCheck } from "lucide-react";
import { call } from "@/lib/panel-client";
import * as ui from "@/app/ui";

export default function Approval({
  username,
  enabled,
  automatic,
}: {
  username: string;
  enabled: boolean;
  automatic?: string;
}) {
  const [code, setCode] = useState(automatic || ""),
    [device, setDevice] = useState<{ name: string; version: string }>(),
    [busy, setBusy] = useState(!!automatic),
    [error, setError] = useState(""),
    [done, setDone] = useState("");
  const started = useRef(false);
  useEffect(() => {
    if (!automatic || started.current) return;
    started.current = true;
    call("linkLocal", { code: automatic })
      .then(() =>
        setDone(
          "Calculator asociat. Revino în PrintHub Connect și alege imprimanta.",
        ),
      )
      .catch((e) => setError(e.message))
      .finally(() => setBusy(false));
  }, [automatic]);
  async function review(allow?: boolean) {
    setBusy(true);
    setError("");
    try {
      if (allow === undefined) setDevice(await call("reviewDevice", { code }));
      else {
        await call("approveDevice", { code, allow });
        setDone(
          allow
            ? "Calculator asociat. Revino în PrintHub Connect și alege imprimanta."
            : "Cererea a fost refuzată.",
        );
      }
    } catch (e) {
      setError((e as Error).message);
      setDevice(undefined);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="grid flex-1 place-items-center p-5">
      <section className={ui.box + " grid w-full max-w-md gap-5 p-6"}>
        <div className="flex items-center gap-3 text-action">
          <MonitorCheck />
          <strong>PrintHub Connect</strong>
        </div>
        <h1 className={ui.heading}>Asociază un calculator</h1>
        {!enabled ? (
          <p>
            Un administrator trebuie să activeze mai întâi PrintHub Connect în
            Setări.
          </p>
        ) : done ? (
          <p role="status">{done}</p>
        ) : device ? (
          <>
            <p>
              Permiți calculatorului <strong>{device.name}</strong> (Connect{" "}
              {device.version} pentru Windows) să imprime prin contul{" "}
              <strong>{username}</strong>?
            </p>
            <p className="text-dim">
              Verifică dacă vezi codul <strong>{code}</strong> pe propriul
              calculator. Aplicația va putea lista imprimantele permise și
              trimite, urmări sau anula propriile lucrări.
            </p>
            <div className="flex justify-end gap-3">
              <Button
                variant="secondary"
                isDisabled={busy}
                onPress={() => review(false)}
              >
                Refuză
              </Button>
              <Button isDisabled={busy} onPress={() => review(true)}>
                Autorizează
              </Button>
            </div>
          </>
        ) : (
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              void review();
            }}
          >
            <p>
              {automatic && busy
                ? "Se asociază calculatorul cu contul "
                : "Introdu codul afișat în PrintHub Connect. Cont conectat "}
              <strong>{username}</strong>.
            </p>
            <label className={ui.label}>
              Cod de asociere
              <Input
                required
                autoComplete="off"
                disabled={busy}
                maxLength={8}
                value={code}
                onChange={(e) =>
                  setCode(
                    e.target.value.toUpperCase().replace(/[^A-F0-9]/g, ""),
                  )
                }
              />
            </label>
            <Button type="submit" isDisabled={busy || code.length !== 8}>
              Verifică dispozitivul
            </Button>
          </form>
        )}
        {error && (
          <p role="alert" className={ui.alert}>
            {error}
          </p>
        )}
        <Link href="/cont" className={ui.link}>
          Înapoi la setări
        </Link>
      </section>
    </main>
  );
}
