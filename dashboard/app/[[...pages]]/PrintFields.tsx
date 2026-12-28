"use client";
import * as ui from "@/app/ui";
import { useEffect, useState } from "react";
import { preferredPaper, rememberPaper } from "../Cookies";
import PdfPreview from "./PdfPreview";
import { UploadCloud } from "lucide-react";
import { Input } from "@heroui/react";
import { dimensions, pageIndices, paper } from "@/lib/paper";
import type { Printer } from "@/lib/model";
import { nameOf } from "@/lib/display";

export default function PrintFields({
  file,
  choose,
  url,
  chosen,
  printers,
  setInvalid,
}: {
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
  const pdf =
    file?.type === "application/pdf" || /\.pdf$/i.test(file?.name || "");
  const [width, height] = dimensions(media, landscape);
  useEffect(() => {
    setRange("");
  }, [file]);
  let selection: number[] | null = null;
  let error = "";
  if (file && file.size > 20971520) error = "Fișierul depășește 20 MB.";
  else if (pdf && pages > 1)
    try {
      selection = pageIndices(range, pages);
    } catch (e) {
      error = (e as Error).message;
    }
  useEffect(
    () => setInvalid(!!error || (pdf && pages <= 0)),
    [setInvalid, error, pdf, pages],
  );
  return (
    <>
      <label
        className={`grid min-w-0 cursor-pointer justify-items-center gap-[7px] rounded-[14px] border-[1.5px] border-dashed border-action bg-tint text-center text-[13px] font-[680] wrap-anywhere text-action focus-within:outline-2 [&>b]:min-w-0 [&>b]:max-w-full ${file ? "p-2.5 max-panel:[&>svg]:hidden panel:flex panel:gap-3 panel:[&>small]:hidden" : "p-6"}`}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          choose(e.dataTransfer.files[0] || null);
        }}
      >
        <UploadCloud />
        <b>{file?.name || "Trage aici un document sau alege un fișier"}</b>
        <small className="block text-xs text-dim">
          PDF, JPEG sau PNG · maximum 20 MB
        </small>
        <input
          type="file"
          accept=".png,.pdf,.jpg,.jpeg"
          className="sr-only"
          onChange={(e) => choose(e.target.files?.[0] || null)}
        />
      </label>
      {file &&
        url &&
        file.size <= 20971520 &&
        (pdf ? (
          <PdfPreview
            file={file}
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
                href={url}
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
      <label className={ui.label}>
        Imprimantă
        <select className={ui.select} name="printer" defaultValue={chosen}>
          {printers.map((p) => (
            <option key={p.name} value={p.name}>
              {nameOf(p)}
            </option>
          ))}
        </select>
      </label>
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
        <label className={ui.label}>
          Hârtie
          <select
            className={ui.select}
            name="media"
            value={media}
            onChange={(e) => {
              setMedia(e.target.value);
              rememberPaper(e.target.value);
            }}
          >
            {Object.keys(paper).map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
        <label className={ui.label}>
          Culoare
          <select
            className={ui.select}
            name="print-color-mode"
            onChange={(e) => setMono(e.target.value === "monochrome")}
          >
            <option value="">Implicită</option>
            <option value="color">Color</option>
            <option value="monochrome">Alb-negru</option>
          </select>
        </label>
        {file && !pdf && (
          <label className={ui.label}>
            Orientare
            <select
              className={ui.select}
              name="landscape"
              value={landscape ? "yes" : "no"}
              onChange={(e) => setLandscape(e.target.value === "yes")}
            >
              <option value="no">Portret</option>
              <option value="yes">Peisaj</option>
            </select>
          </label>
        )}
      </div>
      <small className="block text-xs text-dim">
        PrintHub păstrează PDF-ul până la ștergerea lucrării. Administratorul îl
        poate consulta.
      </small>
    </>
  );
}
