"use client";
import * as ui from "@/app/ui";
import { useState } from "react";
import { Button } from "@heroui/react";
import { Files, Trash2 } from "lucide-react";
import { ChoiceField } from "../Controls";
import { printingNow, waitForPrint } from "@/lib/job-state";
import { Panel } from "../shared";
import { call } from "@/lib/panel-client";
import type { Job } from "@/lib/model";

export default function DocumentCleanup({
  userId,
  jobs,
  refresh,
}: {
  userId: string;
  jobs: Job[];
  refresh: () => Promise<void>;
}) {
  const [days, setDays] = useState(30),
    [action, setAction] = useState<"prune" | "wipe" | null>(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const period = days === 1 ? "1 zi" : days + " zile";
  const own = jobs.filter((j) => j.owner === userId);
  const old = own.filter(
    (j) => j.created < Math.floor(Date.now() / 1000) - days * 86400,
  );
  const affected = action === "wipe" ? own : old;
  function open(mode: "prune" | "wipe") {
    setAction(mode);
    setError("");
    setMessage("");
  }
  async function remove() {
    if (!action || busy) return;
    setBusy(true);
    setError("");
    try {
      const { removed } = await call<{ removed: number }>(action, {
        confirm: true,
        ...(action === "prune" ? { days } : {}),
      });
      setMessage(
        removed === 1 ? "Un document șters." : removed + " documente șterse.",
      );
      setAction(null);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className={`${ui.box} ${ui.danger} [&_h3]:text-[15px] [&_h3]:font-bold`}
    >
      <div className={ui.setting}>
        <Files />
        <div>
          <h2 className={ui.heading}>Ștergere documente</h2>
          <p className="text-dim">
            Elimină definitiv documentele tale și lucrările asociate din
            PrintHub și CUPS. {own.some(printingNow) && waitForPrint}
          </p>
        </div>
      </div>
      <div className={ui.setting}>
        <div>
          <h3>Documente vechi</h3>
          <p className="text-dim">
            Mai vechi de {period} · {old.length} din {own.length}
          </p>
        </div>
        <div className={ui.actions}>
          <div className="w-32">
            <ChoiceField
              hideLabel
              label="Perioada de păstrare"
              value={String(days)}
              onChange={(v) => setDays(Number(v))}
              items={[1, 7, 30, 60, 90].map((d) => ({
                label: d === 1 ? "1 zi" : d + " zile",
                value: String(d),
              }))}
            />
          </div>
          <Button
            variant="danger-soft"
            isDisabled={busy || !old.length || old.some(printingNow)}
            onPress={() => open("prune")}
          >
            Prune
          </Button>
        </div>
      </div>
      <div className={ui.setting}>
        <div>
          <h3>Toate documentele</h3>
          <p className="text-dim">Contul și setările tale se păstrează.</p>
        </div>
        <Button
          variant="danger"
          isDisabled={busy || !own.length || own.some(printingNow)}
          onPress={() => open("wipe")}
        >
          <Trash2 />
          Wipe
        </Button>
      </div>
      {message && (
        <p role="status" className={ui.note}>
          {message}
        </p>
      )}
      {action && (
        <Panel
          title={
            action === "wipe"
              ? "Ștergi toate documentele tale?"
              : "Ștergi documentele mai vechi de " + period + "?"
          }
          close={() => {
            if (!busy) setAction(null);
          }}
        >
          <div className={ui.fields}>
            <p className="text-dim">
              Documente vizate · {affected.length}. Operația este permanentă.{" "}
              {affected.some(printingNow) && waitForPrint}
            </p>
            {error && (
              <p className={ui.alert} role="alert">
                {error}
              </p>
            )}
            <div className={ui.actions}>
              <Button
                isDisabled={busy}
                variant="secondary"
                onPress={() => setAction(null)}
              >
                Înapoi
              </Button>
              <Button
                isDisabled={
                  busy || !affected.length || affected.some(printingNow)
                }
                variant="danger"
                onPress={() => void remove()}
              >
                {busy ? "Se șterg…" : "Șterge definitiv"}
              </Button>
            </div>
          </div>
        </Panel>
      )}
    </section>
  );
}
