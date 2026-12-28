"use client";
import * as ui from "@/app/ui";
import { useEffect, useRef, useState } from "react";
import type {
  PDFDocumentLoadingTask,
  PDFDocumentProxy,
  RenderTask,
} from "pdfjs-dist";
import { Button, Spinner } from "@heroui/react";
import { ChevronLeft, ChevronRight, ZoomIn, ZoomOut } from "lucide-react";
import { dimensions } from "@/lib/paper";

const assets = "/pdfjs/";
type Props = {
  file: File;
  media?: string;
  mono?: boolean;
  onCount?: (pages: number) => void;
  selection?: number[] | null;
};

export default function PdfPreview({
  file,
  media,
  mono,
  onCount,
  selection,
}: Props) {
  const [doc, setDoc] = useState<PDFDocumentProxy>(),
    [index, setIndex] = useState(0),
    [zoom, setZoom] = useState(1);
  const [error, setError] = useState(""),
    [painting, setPainting] = useState(false);
  const [paperSize, setPaperSize] = useState([0, 0]);
  const [size, measure] = useState([0, 0]),
    [sheet, setSheet] = useState("");
  const container = useRef<HTMLDivElement>(null),
    host = useRef<HTMLDivElement>(null);
  const count = selection?.length ?? doc?.numPages ?? 0;
  const current = Math.min(index, Math.max(0, count - 1));
  const pageNumber = (selection?.[current] ?? current) + 1;
  useEffect(() => {
    let active = true,
      task: PDFDocumentLoadingTask | undefined;
    setDoc(undefined);
    setError("");
    setIndex(0);
    setZoom(1);
    onCount?.(0);
    async function load() {
      const pdf: typeof import("pdfjs-dist") = await import(
        /* webpackIgnore: true */ /* turbopackIgnore: true */ assets +
          "pdf.min.mjs"
      );
      const data = await file.arrayBuffer();
      if (!active) return;
      pdf.GlobalWorkerOptions.workerSrc = assets + "pdf.worker.min.mjs";
      task = pdf.getDocument({
        data,
        cMapUrl: assets + "cmaps/",
        cMapPacked: true,
        standardFontDataUrl: assets + "standard_fonts/",
        wasmUrl: assets + "wasm/",
        iccUrl: assets + "iccs/",
        maxImageSize: 32000000,
      });
      const document = await task.promise;
      if (!document.numPages) throw Error();
      if (active) {
        setDoc(document);
        onCount?.(document.numPages);
      }
    }
    void load().catch((e) => {
      if (active) {
        setError(
          e.name === "PasswordException"
            ? "Alege un PDF fără parolă."
            : "Nu am putut deschide PDF-ul. Verifică fișierul sau reîncarcă pagina.",
        );
        onCount?.(-1);
      }
    });
    return () => {
      active = false;
      void task?.destroy();
    };
  }, [file, onCount]);
  useEffect(() => {
    const el = container.current!;
    const observer = new ResizeObserver(([entry]) =>
      measure([entry.contentRect.width, entry.contentRect.height]),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!doc || !size[0] || !size[1]) return;
    const box = host.current!,
      view = container.current!;
    let active = true,
      task: RenderTask | undefined;
    const canvas = document.createElement("canvas");
    setError("");
    setPainting(true);
    async function draw() {
      const page = await doc!.getPage(pageNumber);
      if (!active) return;
      const natural = page.getViewport({ scale: 1 });
      const landscape = natural.width > natural.height;
      const [w, h] = media
        ? dimensions(media, landscape)
        : [natural.width, natural.height];
      const [refW, refH] = media ? dimensions("A4", landscape) : [w, h];
      const scale =
        Math.min(size[0] / Math.max(w, refW), size[1] / Math.max(h, refH)) *
        zoom;
      const ratio = Math.min(
        Math.max(window.devicePixelRatio, 1.5),
        3,
        Math.sqrt(4_000_000 / (w * h)) / scale,
        4096 / (Math.max(w, h) * scale),
      );
      const viewport = page.getViewport({
        scale: Math.min(w / natural.width, h / natural.height) * scale * ratio,
      });
      canvas.width = Math.ceil(w * scale * ratio);
      canvas.height = Math.ceil(h * scale * ratio);
      canvas.className = "absolute inset-0 size-full";
      canvas.setAttribute(
        "aria-label",
        "Previzualizare PDF · pagina " + pageNumber,
      );
      canvas.setAttribute("role", "img");
      task = page.render({
        canvas,
        viewport,
        background: "white",
        transform: [
          1,
          0,
          0,
          1,
          (canvas.width - viewport.width) / 2,
          (canvas.height - viewport.height) / 2,
        ],
      });
      await task.promise;
      if (!active) return;
      setPaperSize([w * scale, h * scale]);
      box.replaceChildren(canvas);
      view.scrollTo(0, 0);
      setSheet(
        Math.round((w * 25.4) / 72) +
          " × " +
          Math.round((h * 25.4) / 72) +
          " mm",
      );
      page.cleanup();
    }
    void draw()
      .catch(() => {
        if (active) setError("Această pagină nu a putut fi afișată.");
      })
      .finally(() => {
        if (active) setPainting(false);
      });
    return () => {
      active = false;
      task?.cancel();
      canvas.remove();
      canvas.width = canvas.height = 0;
    };
  }, [doc, pageNumber, size, zoom, media]);
  return (
    <section
      data-preview="pdf"
      className={
        media
          ? "min-w-0 max-w-full text-center"
          : "my-4 min-w-0 max-w-full text-center"
      }
      aria-label="Previzualizare PDF"
    >
      <div
        className={`relative grid grid-cols-1 grid-rows-1 overflow-auto rounded-xl border border-line bg-page p-2.5 [&>p]:absolute [&>p]:inset-0 [&>p]:m-auto [&>p]:h-fit [&>p]:max-w-[95%] ${media ? "h-[clamp(180px,33dvh,350px)]" : "h-[clamp(195px,60dvh,740px)]"}`}
        ref={container}
      >
        <div className="relative m-auto size-max shadow-[0_2px_8px_#11193230]">
          {/* The sheet uses physical proportions independently of the canvas pixel density. */}
          <svg
            width={paperSize[0]}
            height={paperSize[1]}
            className="block bg-white"
            aria-hidden="true"
          />
          <div
            className={mono ? "absolute inset-0 grayscale" : "absolute inset-0"}
            ref={host}
          />
        </div>
        {error ? (
          <p role="alert" className={ui.alert}>
            {error}
          </p>
        ) : (
          (!doc || painting) && (
            <Spinner
              className="absolute inset-0 m-auto"
              aria-label="Se încarcă pagina"
            />
          )
        )}
      </div>
      {doc && (
        <>
          <div className="my-1.5 flex items-center justify-center gap-1.5 tabular-nums max-[391px]:gap-[3px]">
            <Button
              type="button"
              size="sm"
              isIconOnly
              variant="ghost"
              aria-label="Pagina anterioară"
              isDisabled={current === 0}
              onPress={() => setIndex(current - 1)}
            >
              <ChevronLeft />
            </Button>
            <span aria-live="polite">
              {current + 1} / {count}
            </span>
            <Button
              type="button"
              size="sm"
              isIconOnly
              variant="ghost"
              aria-label="Pagina următoare"
              isDisabled={current + 1 >= count}
              onPress={() => setIndex(current + 1)}
            >
              <ChevronRight />
            </Button>
            <Button
              type="button"
              size="sm"
              isIconOnly
              variant="ghost"
              aria-label="Micșorează"
              isDisabled={zoom <= 1}
              onPress={() => setZoom(zoom - 0.5)}
            >
              <ZoomOut />
            </Button>
            <Button
              type="button"
              size="sm"
              isIconOnly
              variant="ghost"
              aria-label="Mărește"
              isDisabled={zoom >= 3}
              onPress={() => setZoom(zoom + 0.5)}
            >
              <ZoomIn />
            </Button>
          </div>
          <small className="block text-xs text-dim">
            {selection ? "Pagina " + pageNumber + " · " : ""}
            {media ? media + " · " : ""}
            {sheet}
            {mono ? " · Alb-negru" : ""}
          </small>
        </>
      )}
    </section>
  );
}
