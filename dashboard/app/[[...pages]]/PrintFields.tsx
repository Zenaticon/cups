"use client";
import * as ui from "@/app/ui";
import { useEffect, useState } from "react";
import { preferredPaper, rememberPaper } from "../Cookies";
import PdfPreview from "./PdfPreview";
import { UploadCloud } from "lucide-react";
import { ChoiceField } from "../Controls";
import { call } from "@/lib/panel-client";
import {
  extensions,
  formatOf,
  isPhoto,
  requiresConversion,
  validateFile,
  type UploadPolicy,
} from "@/lib/formats";
import { Input, Skeleton } from "@heroui/react";
import { dimensions, pageIndices, paper } from "@/lib/paper";
import type { Printer } from "@/lib/model";
import { nameOf } from "@/lib/display";

export default function PrintFields({
  file,
  policy,
  choose,
  url,
  chosen,
  printers,
  setInvalid,
}: {
  policy: UploadPolicy;
  setInvalid: (v: boolean) => void;
  file: File | null;
  choose: (file: File | null) => void;
  url: string;
  chosen: string;
  printers: Printer[];
}) {
  const [pages, setPages] = useState(0),
    [range, setRange] = useState(""),
    [media, setMedia] = useState(preferredPaper),
    [landscape, setLandscape] = useState(false),
    [mono, setMono] = useState(false);
  const format = file ? formatOf(file.name) : undefined;
  const pdf = !!format && !isPhoto(format);
  const converted = !!format && requiresConversion(format);
  const [result, setResult] = useState<{
    input: File;
    file?: File;
    url?: string;
    error?: string;
  }>();
  const current = result?.input === file ? result : undefined;
  const invalidFile = file ? validateFile(policy, format, file.size) : "";
  const waiting = converted && !current && !invalidFile;
  const preview = converted ? current?.file : file;
  const imageURL = converted ? current?.url : url;
  useEffect(() => {
    if (!file || !converted || invalidFile) return;
    let active = true,
      src = "";
    call<Blob>("convert", { title: file.name }, file)
      .then((blob) => {
        if (!active) return;
        const preview = new File(
          [blob],
          pdf ? "document.pdf" : "document.jpg",
          { type: blob.type },
        );
        src = URL.createObjectURL(preview);
        setResult({ input: file, file: preview, url: src });
      })
      .catch((e) => {
        if (active) setResult({ input: file, error: e.message });
      });
    return () => {
      active = false;
      if (src) URL.revokeObjectURL(src);
    };
  }, [file, converted, invalidFile, pdf]);
  const [width, height] = dimensions(media, landscape);
  useEffect(() => {
    setRange("");
    setPages(0);
  }, [file]);
  let selection: number[] | null = null;
  let error = invalidFile || current?.error || "";
  if (!error && pdf && pages > 1)
    try {
      selection = pageIndices(range, pages);
    } catch (e) {
      error = (e as Error).message;
    }
  useEffect(
    () => setInvalid(!!error || waiting || (pdf && pages <= 0)),
    [setInvalid, error, waiting, pdf, pages],
  );
  return (
    <>
      <label
        className={`grid min-w-0 cursor-pointer justify-items-center gap-[7px] rounded-[14px] border-[1.5px] border-dashed border-action bg-tint text-center text-[13px] font-[680] wrap-anywhere text-action focus-within:outline-2 [&>b]:min-w-0 [&>b]:max-w-full ${file ? "p-2.5 max-panel:[&>svg]:hidden panel:flex panel:gap-3" : "p-6"}`}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          choose(e.dataTransfer.files[0] || null);
        }}
      >
        <UploadCloud />
        <b>{file?.name || "Trage aici un document sau alege un fișier"}</b>
        {!file && (
          <small className="block text-xs text-dim">
            {policy.formats.join(", ").toUpperCase()} · maximum {policy.maxMB}{" "}
            MB
          </small>
        )}
        <input
          type="file"
          accept={policy.formats
            .flatMap(extensions)
            .map((e) => "." + e)
            .join(",")}
          className="sr-only"
          onChange={(e) => choose(e.target.files?.[0] || null)}
        />
      </label>
      {!file && policy.formats.some(requiresConversion) && (
        <small className="text-dim">
          Pentru previzualizare, fișierele care necesită conversie sunt trimise
          temporar pe serverul PrintHub.
        </small>
      )}
      {waiting && (
        <div role="status" className="grid gap-2 text-center">
          <Skeleton className="h-52 rounded-xl" />
          Se convertește documentul…
        </div>
      )}
      {preview &&
        imageURL &&
        !invalidFile &&
        (pdf ? (
          <PdfPreview
            file={preview}
            media={media}
            mono={mono}
            onCount={setPages}
            selection={selection}
          />
        ) : (
          <div className="grid grid-cols-1 place-items-center rounded-xl bg-page p-[18px]">
            <svg
              viewBox={`0 0 ${width} ${height}`}
              width={Math.min(295, (235 * width) / height)}
              role="img"
              aria-label={"Previzualizare " + media}
              className="max-w-full min-w-0 bg-white shadow-[0_3px_14px_#131c3538]"
            >
              <image
                href={imageURL}
                x="24"
                y="24"
                width={width - 48}
                height={height - 48}
                preserveAspectRatio="xMidYMid meet"
                className={mono ? "grayscale" : ""}
              />
            </svg>
          </div>
        ))}
      {pdf && pages > 1 && (
        <label className={ui.label}>
          Pagini · {pages} în total
          <Input
            className={ui.input}
            name="range"
            placeholder="Toate paginile sau 1, 3-5"
            maxLength={1024}
            value={range}
            onChange={(e) => setRange(e.target.value)}
          />
        </label>
      )}
      {error && (
        <p className={ui.alert} role="alert">
          {error}
        </p>
      )}
      <ChoiceField
        name="printer"
        label="Imprimantă"
        initial={chosen}
        required
        items={printers.map((p) => ({ value: p.name, label: nameOf(p) }))}
      />
      <div className="grid grid-cols-2 gap-3.5">
        <label className={ui.label}>
          Copii
          <Input
            className={ui.input}
            type="number"
            min={1}
            max={99}
            name="copies"
            defaultValue="1"
            required
          />
        </label>
        <ChoiceField
          name="media"
          label="Hârtie"
          value={media}
          onChange={(key) => {
            setMedia(key);
            rememberPaper(key);
          }}
          items={Object.keys(paper).map((k) => ({ value: k, label: k }))}
        />
        <ChoiceField
          name="print-color-mode"
          label="Culoare"
          initial="default"
          onChange={(key) => setMono(key === "monochrome")}
          items={[
            { value: "default", label: "Implicită" },
            { value: "color", label: "Color" },
            { value: "monochrome", label: "Alb-negru" },
          ]}
        />
        {file && !pdf && (
          <ChoiceField
            name="landscape"
            label="Orientare"
            value={landscape ? "yes" : "no"}
            onChange={(key) => setLandscape(key === "yes")}
            items={[
              { value: "no", label: "Portret" },
              { value: "yes", label: "Peisaj" },
            ]}
          />
        )}
      </div>
      <small className="block text-xs text-dim">
        PrintHub păstrează PDF-ul până la ștergerea lucrării. Administratorul îl
        poate consulta.
      </small>
    </>
  );
}
