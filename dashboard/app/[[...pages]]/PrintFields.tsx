"use client";
import { useEffect, useState } from "react";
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
    [media, setMedia] = useState("A4"),
    [landscape, setLandscape] = useState(false),
    [mono, setMono] = useState(false);
  const pdf =
    file?.type === "application/pdf" || /\.pdf$/i.test(file?.name || "");
  const [width, height] = dimensions(media, landscape);
  useEffect(() => {
    let active = true;
    setPages(0);
    setRange("");
    if (file && pdf && file.size <= 20971520)
      void import("pdf-lib")
        .then(async ({ PDFDocument }) => {
          const doc = await PDFDocument.load(await file.arrayBuffer(), {
            updateMetadata: false,
          });
          if (active) setPages(doc.getPageCount());
        })
        .catch(() => {
          if (active) setPages(-1);
        });
    return () => {
      active = false;
    };
  }, [file, pdf]);
  let error = "";
  if (file && file.size > 20971520) error = "Fișierul depășește 20 MB.";
  else if (pdf && pages < 0) error = "Folosește un PDF neprotejat.";
  else if (pdf && pages > 1)
    try {
      pageIndices(range, pages);
    } catch (e) {
      error = (e as Error).message;
    }
  useEffect(
    () => setInvalid(!!error || (pdf && pages === 0)),
    [setInvalid, error, pdf, pages],
  );
  return (
    <>
      <label
        className="upload"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          choose(e.dataTransfer.files[0] || null);
        }}
      >
        <UploadCloud />
        <b>{file?.name || "Trage aici un document sau alege un fișier"}</b>
        <small>PDF, JPEG sau PNG · maximum 20 MB</small>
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
          <iframe title="Previzualizare PDF" src={url} />
        ) : (
          <div className="photo">
            <div
              className="sheet"
              style={{
                aspectRatio: width + "/" + height,
                width: Math.min(295, (235 * width) / height),
              }}
            >
              <img
                src={url}
                alt={"Previzualizare " + media}
                style={{
                  inset: 2400 / height + "% " + 2400 / width + "%",
                  width: 100 - 4800 / width + "%",
                  height: 100 - 4800 / height + "%",
                  filter: mono ? "grayscale(1)" : "none",
                }}
              />
            </div>
          </div>
        ))}
      {pdf && pages > 1 && (
        <label>
          Pagini · {pages} în total
          <Input
            name="range"
            placeholder="Toate paginile sau 1, 3-5"
            maxLength={1024}
            value={range}
            onChange={(e) => setRange(e.target.value)}
          />
        </label>
      )}
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      <label>
        Imprimantă
        <select name="printer" defaultValue={chosen}>
          {printers.map((p) => (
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
          <select
            name="media"
            value={media}
            onChange={(e) => setMedia(e.target.value)}
          >
            {Object.keys(paper).map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
        <label>
          Culoare
          <select
            name="print-color-mode"
            onChange={(e) => setMono(e.target.value === "monochrome")}
          >
            <option value="">Implicită</option>
            <option value="color">Color</option>
            <option value="monochrome">Alb-negru</option>
          </select>
        </label>
        {file && !pdf && (
          <label>
            Orientare
            <select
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
      <small>
        PrintHub păstrează PDF-ul până la ștergerea lucrării. Administratorul îl
        poate consulta.
      </small>
    </>
  );
}
