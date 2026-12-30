"use client";
import { useState } from "react";
import { Monitor } from "lucide-react";
import { Button } from "@heroui/react";
import Link from "next/link";
import { PreferenceSwitch } from "./Profile";
import type { Snapshot } from "@/lib/model";
import * as ui from "@/app/ui";
import { call } from "@/lib/panel-client";
import { time } from "@/lib/display";

export default function Devices({
  server = false,
  data,
  refresh,
}: {
  server?: boolean;
  data: Snapshot;
  refresh: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function revoke(id: string) {
    if (
      !confirm(
        "Revoci accesul acestui calculator? Lucrările predate deja la CUPS trebuie anulate separat.",
      )
    )
      return;
    setBusy(true);
    setError("");
    try {
      await call("revokeDevice", { id });
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (!server && !data.connectEnabled && !data.devices.length) return null;
  return (
    <section className={ui.box}>
      <div className={ui.setting}>
        <Monitor />
        <div>
          <h2 className={ui.heading}>PrintHub Connect</h2>
          <p className="text-dim">
            {server
              ? "Permite asocierea calculatoarelor Windows cu serverul."
              : data.connectEnabled
                ? "Gestionează calculatoarele care imprimă prin contul tău."
                : "Imprimarea din Windows este dezactivată."}
          </p>
        </div>
        {server && (
          <PreferenceSwitch
            label="Permite PrintHub Connect"
            selected={data.connectEnabled}
            save={async (enabled) => {
              if (
                !enabled &&
                !confirm(
                  "Dezactivarea revocă accesul tuturor calculatoarelor. Continui?",
                )
              )
                return;
              await call("connectSetting", { enabled });
              await refresh();
            }}
          />
        )}
      </div>
      {!server && data.connectEnabled && (
        <div className="px-6 pb-4">
          <Link className={ui.link} href="/connect">
            Asociază un calculator
          </Link>
        </div>
      )}
      {!server &&
        data.devices.map((d) => (
          <div key={d.id} className={ui.setting}>
            <Monitor />
            <div>
              <strong>
                {d.name} · Connect {d.version} pentru Windows
              </strong>
              <p className="text-dim">
                Asociat {time(d.created)} · Ultima activitate {time(d.seen)}
              </p>
            </div>
            {d.renew * 1000 <= Date.now() ? (
              <span className="text-dim">Expirat</span>
            ) : (
              <Button
                isDisabled={busy}
                variant="danger-soft"
                onPress={() => revoke(d.id)}
              >
                Revocă
              </Button>
            )}
          </div>
        ))}
      {error && (
        <p className={ui.alert} role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
