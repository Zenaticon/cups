import * as ui from "@/app/ui";
import Link from "next/link";
import { Brand, ThemeToggle } from "./shared";

export default function Legal({ page }: { page: string }) {
  const operator =
    process.env.PRIVACY_OPERATOR?.trim() ||
    "Administratorul acestei instanțe PrintHub";
  const contact = process.env.PRIVACY_CONTACT?.trim();
  return (
    <article className="mx-auto my-8 w-[min(94%,810px)] wrap-anywhere [&>div:nth-child(2)]:my-6 [&>div:nth-child(2)]:p-[clamp(18px,4vw,48px)] [&_a]:inline [&_h2]:mt-6 [&_p]:mt-3 [&_p]:leading-[1.75] [&_p]:text-ink [&>a:last-child]:mt-5 [&>a:last-child]:block [&>a:last-child]:text-center">
      <div className={ui.row}>
        <Link href="/">
          <Brand />
        </Link>
        <ThemeToggle />
      </div>
      <div className={ui.box}>
        <h1 className={ui.title}>
          {page === "privacy"
            ? "Politica de confidențialitate (GDPR)"
            : page === "cookies"
              ? "Politica de cookies"
              : "Termeni și condiții"}
        </h1>
        <p className="text-dim">
          <strong>{operator}</strong> gestionează serviciul de imprimare și este
          operatorul datelor personale.{" "}
          {contact && /^[^\s@]+@[^\s@]+$/.test(contact) ? (
            <>
              Pentru întrebări sau cereri scrie la{" "}
              <a className={ui.link} href={"mailto:" + contact}>
                {contact}
              </a>
              .
            </>
          ) : (
            <>
              Pentru întrebări sau cereri, contactează administratorul care îți
              oferă acces la imprimante.
            </>
          )}
        </p>
        {page === "termeni" ? (
          <>
            <h2 className={ui.heading}>Acces și utilizare</h2>
            <p className="text-dim">
              PrintHub transmite documentele tale către imprimantele la care ai
              acces. Păstrează în siguranță parola, codurile și cheile de acces.
              Anunță administratorul când suspectezi folosirea neautorizată a
              contului.
            </p>
            <h2 className={ui.heading}>Documentele tale</h2>
            <p className="text-dim">
              Trimite doar materiale pe care ai dreptul să le folosești.
              Verifică imprimanta, paginile, formatul și numărul de copii
              înainte să confirmi. Administratorul poate vedea lucrările și
              documentele. Ridică prompt foile de la imprimantă, mai ales dacă
              includ date personale.
            </p>
            <h2 className={ui.heading}>Funcționarea serviciului</h2>
            <p className="text-dim">
              Administratorul poate limita accesul la echipamente sau suspenda
              conturi care pun serviciul în pericol. Disponibilitatea,
              informațiile despre starea lucrării și rezultatul imprimării
              depind de rețea, driver, consumabile și imprimantă.
              Previzualizarea este orientativă. Anularea nu poate retrage foile
              deja tipărite.
            </p>
            <h2 className={ui.heading}>Închiderea contului</h2>
            <p className="text-dim">
              În setări poți elimina documentele și, pentru un cont obișnuit,
              contul. Pentru probleme de acces sau solicitări privind serviciul
              contactează operatorul. Drepturile garantate de lege rămân
              aplicabile.
            </p>
          </>
        ) : page === "privacy" ? (
          <>
            <h2 className={ui.heading}>Ce date folosim și de ce</h2>
            <p className="text-dim">
              Pentru acces și imprimare prelucrăm numele de utilizator, emailul,
              datele de autentificare, preferințele, fișierele încărcate, numele
              documentelor, imprimanta, opțiunile, ora și starea lucrărilor.
              Temeiul este furnizarea serviciului solicitat, în măsura în care
              datele sunt necesare executării contractului (art. 6 alin. 1 lit.
              b GDPR).
            </p>
            <p className="text-dim">
              Pentru securitate și administrarea resurselor folosim informații
              tehnice despre sesiuni, precum IP-ul și browserul, categoria
              sursei de imprimare și numărul de pagini, în baza interesului
              legitim al operatorului (lit. f). Imprimările directe prin CUPS
              pot include numele transmis de dispozitiv.
            </p>
            <p className="text-dim">
              Notificările de stare prin email sau browser și memorarea
              opțională a hârtiei se activează cu acordul tău (lit. a). Îl poți
              retrage în Setări sau în Preferințe cookie, fără a afecta
              prelucrarea anterioară.
            </p>
            <h2 className={ui.heading}>Cine are acces</h2>
            <p className="text-dim">
              Administratorul poate gestiona utilizatorii și vizualiza toate
              lucrările, inclusiv conținutul. CUPS și imprimanta primesc datele
              necesare imprimării. În funcție de configurare, traficul trece
              prin Cloudflare, mesajele prin Gmail SMTP, iar notificările cu
              numele și starea imprimantei prin serviciul push al browserului.
              Acești furnizori pot procesa date în afara SEE. Poți solicita
              operatorului detalii despre destinatari și garanțiile aplicabile
              transferurilor.
            </p>
            <h2 className={ui.heading}>Durata păstrării</h2>
            <p className="text-dim">
              La previzualizare sau imprimare, conversia folosește fișiere
              temporare pe serverul PrintHub, eliminate la încheierea
              conversiei. PrintHub păstrează datele contului până la ștergere și
              documentele cu istoricul lor până la eliminarea individuală,
              curățarea manuală sau ștergerea contului. Prune și Wipe acționează
              la cerere. Istoricul separat al imprimantei, lucrările IPP externe
              și eventualele copii de siguranță depind de regulile operatorului.
            </p>
            <h2 className={ui.heading}>Drepturile tale</h2>
            <p className="text-dim">
              Poți solicita acces, rectificare, ștergere, restricționare,
              portabilitate sau te poți opune prelucrării, în condițiile GDPR.
              Trimite cererea operatorului. Poți depune o plângere la
              autoritatea competentă, inclusiv{" "}
              <a className={ui.link} href="https://www.dataprotection.ro/">
                ANSPDCP
              </a>{" "}
              în România.
            </p>
          </>
        ) : (
          <>
            <h2 className={ui.heading}>Cookie-uri necesare</h2>
            <p className="text-dim">
              Better Auth folosește cookie-uri pentru sesiune (7 zile, cu
              reînnoire la utilizare), verificarea în doi pași și passkeys.
              Pentru asocierea automată a calculatorului, PrintHub Connect folosește
              un cookie temporar, <code>__Host-printhub-connect</code>, șters după
              asociere sau după cel mult 5 minute. Site-ul nu citește clipboardul.
              Cookie-ul <code>printhub-consent</code> reține alegerea ta timp de
              180 de zile. Blocarea cookie-urilor necesare poate împiedica
              autentificarea.
            </p>
            <h2 className={ui.heading}>Preferință opțională</h2>
            <p className="text-dim">
              Doar dacă accepți, <code>printhub-paper</code> memorează ultimul
              format ales, timp de 180 de zile de la schimbare, pe acest
              browser. Dacă refuzi, formularul pornește cu A4. Poți modifica
              alegerea din „Preferințe cookie” în orice moment. Refuzul șterge
              preferința salvată.
            </p>
            <h2 className={ui.heading}>Stocare locală</h2>
            <p className="text-dim">
              Tema aleasă și modul local al notificărilor activate de tine se
              păstrează în browser. Poți șterge aceste date din setările
              browserului. PrintHub nu folosește cookie-uri publicitare sau de
              analiză.
            </p>
          </>
        )}
      </div>
      <Link href="/" className={ui.link}>
        Înapoi la PrintHub
      </Link>
    </article>
  );
}
