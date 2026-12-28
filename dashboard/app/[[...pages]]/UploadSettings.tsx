"use client";
import { useState, type FormEvent } from "react";
import { Button, Input } from "@heroui/react";
import { FileUp } from "lucide-react";
import { formats, groups, maxUploadMB, type UploadPolicy } from "@/lib/formats";
import { call } from "@/lib/panel-client";
import { CheckField } from "../Controls";
import * as ui from "../ui";

export default function UploadSettings({
  policy,
  refresh,
}: {
  policy: UploadPolicy;
  refresh: () => Promise<void>;
}) {
  const [saving, setSaving] = useState(false),
    [error, setError] = useState(""),
    [saved, setSaved] = useState(false);
  const [selected, setSelected] = useState(policy.formats);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setError("");
    setSaved(false);
    try {
      await call("uploads", {
        formats: selected,
        maxMB: Number(new FormData(e.currentTarget).get("maxMB")),
      });
      await refresh();
      setSaved(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <form
      className={ui.box + " grid gap-5 p-4 panel:p-6"}
      onSubmit={submit}
      onChange={() => setSaved(false)}
    >
      <div className={ui.row}>
        <div className={ui.actions}>
          <FileUp />
          <h2 className={ui.heading}>Încărcarea documentelor</h2>
        </div>
        <Button
          className="ml-auto"
          variant="secondary"
          size="sm"
          isDisabled={saving}
          onPress={() => {
            setSaved(false);
            setSelected(selected.length === formats.length ? [] : formats);
          }}
        >
          {selected.length === formats.length
            ? "Deselectează toate"
            : "Selectează toate"}
        </Button>
      </div>
      <p className="text-dim">
        Regulile se aplică încărcărilor noi pentru toate conturile. Documentele
        din istoric rămân disponibile.
      </p>
      {Object.entries(groups).map(([group, options]) => (
        <fieldset key={group} disabled={saving}>
          <legend className="mb-2 font-semibold">{group}</legend>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 roomy:grid-cols-6">
            {options.map((f) => (
              <CheckField
                key={f}
                label={f.toUpperCase()}
                isSelected={selected.includes(f)}
                onChange={(v) =>
                  setSelected((prev) =>
                    v ? [...prev, f] : prev.filter((x) => x !== f),
                  )
                }
              />
            ))}
          </div>
        </fieldset>
      ))}
      {!selected.length && (
        <p className={ui.alert}>Toate încărcările noi vor fi blocate.</p>
      )}
      <div className={ui.row}>
        <label className={ui.label}>
          Limită per fișier (1–{maxUploadMB} MB)
          <Input
            type="number"
            name="maxMB"
            required
            min={1}
            max={maxUploadMB}
            step={1}
            defaultValue={String(policy.maxMB)}
          />
        </label>
        <Button type="submit" className="ml-auto" isDisabled={saving}>
          Salvează regulile
        </Button>
      </div>
      {error && (
        <p role="alert" className={ui.alert}>
          {error}
        </p>
      )}
      {saved && <p role="status">Regulile au fost salvate.</p>}
    </form>
  );
}
