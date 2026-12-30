"use client";
import * as ui from "@/app/ui";
import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { Button } from "@heroui/react";
import { paper } from "@/lib/paper";

function read(name: string) {
  return document.cookie
    .split("; ")
    .find((item) => item.startsWith(name + "="))
    ?.slice(name.length + 1);
}
function write(name: string, value: string) {
  document.cookie =
    name +
    "=" +
    value +
    "; Max-Age=" +
    (value ? 180 * 86400 : 0) +
    "; Path=/; SameSite=Lax" +
    (location.protocol === "https:" ? "; Secure" : "");
}
export function preferredPaper() {
  const value = read("printhub-paper");
  return read("printhub-consent") === "all" &&
    value &&
    Object.hasOwn(paper, value)
    ? value
    : "A4";
}
export function rememberPaper(media: string) {
  if (read("printhub-consent") === "all") write("printhub-paper", media);
}

export function LegalLinks({ compact = false }: { compact?: boolean }) {
  const year = new Date().getFullYear();
  return (
    <footer className="mt-auto border-t border-line bg-paper px-4 py-5 text-xs text-dim peer-data-[panel]:pb-[calc(94px+env(safe-area-inset-bottom))] panel:px-[3vw] panel:peer-data-[panel]:ml-[193px] panel:peer-data-[panel]:pb-5 roomy:px-[5vw] roomy:peer-data-[panel]:ml-[235px]">
      <div
        className={
          "mx-auto flex max-w-[1170px] flex-col-reverse items-center justify-center gap-3 text-center " +
          (compact
            ? ""
            : "panel:flex-row panel:flex-wrap panel:justify-between panel:text-left")
        }
      >
        <span>
          © {year > 2026 ? "2026-" + year : "2026"} PrintHub. Toate drepturile
          rezervate.
        </span>
        <nav
          aria-label="Informații legale"
          className="flex flex-wrap justify-center gap-x-4 gap-y-2 [&>*:hover]:text-action [&>*:hover]:underline"
        >
          <Link href="/termeni">Termeni și condiții</Link>
          <Link href="/privacy">Confidențialitate</Link>
          <Link href="/cookies">Cookies</Link>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new Event("cookie-settings"))}
          >
            Preferințe cookie
          </button>
        </nav>
      </div>
    </footer>
  );
}

export function CookieBanner() {
  const [open, setOpen] = useState(false);
  const banner = useRef<HTMLElement>(null);
  useEffect(() => {
    const show = () => {
      setOpen(true);
      requestAnimationFrame(() => {
        banner.current?.focus();
        banner.current?.scrollIntoView({ block: "start" });
      });
    };
    const consent = read("printhub-consent");
    if (consent !== "all" && consent !== "essential") setOpen(true);
    if (consent !== "all" && read("printhub-paper"))
      write("printhub-paper", "");
    window.addEventListener("cookie-settings", show);
    return () => window.removeEventListener("cookie-settings", show);
  }, []);
  function choose(accept: boolean) {
    write("printhub-consent", accept ? "all" : "essential");
    if (!accept) write("printhub-paper", "");
    setOpen(false);
  }
  if (!open) return null;
  return (
    <section
      className="flex flex-wrap items-center justify-center gap-x-[30px] gap-y-3 border-b border-line bg-tint px-[clamp(16px,4vw,48px)] py-4 panel:has-[~[data-panel]]:ml-[193px] roomy:has-[~[data-panel]]:ml-[235px] [&_h2]:text-[15px] [&_h2]:font-bold [&_p]:max-w-[620px] [&_p]:text-[13px] [&_a]:inline [&>div:last-child]:justify-center"
      aria-label="Preferințe cookie"
      ref={banner}
      tabIndex={-1}
    >
      <div>
        <h2 className={ui.heading}>Preferințe cookie</h2>
        <p className="text-dim">
          Folosim cookie-uri necesare pentru autentificare și securitate. Cu
          acordul tău, memorăm și formatul hârtiei în acest browser.{" "}
          <Link className={ui.link} href="/cookies">
            Detalii
          </Link>
        </p>
      </div>
      <div className={ui.actions}>
        <Button size="sm" variant="secondary" onPress={() => choose(false)}>
          Refuz opționale
        </Button>
        <Button size="sm" variant="secondary" onPress={() => choose(true)}>
          Accept toate
        </Button>
      </div>
    </section>
  );
}
