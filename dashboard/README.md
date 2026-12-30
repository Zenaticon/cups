# PrintHub

Panou în română pentru serverul CUPS, cu Next.js, HeroUI, Tailwind CSS, Better Auth și SQLite. Serviciul `printhub` folosește clientul pycups prin socketul local al serviciului `cups`. Doar CUPS primește acces la magistrala USB selectată. Panoul nu necesită acces la daemonul Docker.

## Build prin SSH de pe coolify-pi pe coolify-build

`coolify-pi` (ARM64) inițiază conexiunea. `coolify-build` (x86_64) construiește cele trei imagini pentru `linux/arm64` cu Docker Buildx. Pi-ul le importă prin SSH. Coolify pornește CUPS, PrintHub și serviciul de conversie pe Pi folosind `/docker-compose.pi.yaml`. Imprimanta, volumele, secretele aplicației și tunelul rămân pe Pi.

### Pregătire

1. În Coolify, păstrează resursa actuală pe **coolify-pi**. Dezactivează **Auto Deploy** pe push pentru a evita o repornire înainte de transfer. [Coolify v4.x](https://github.com/coollabsio/coolify/blob/v4.x/app/Models/Application.php) exclude Docker Compose din `supportsBuildServer()`. Butonul **Redeploy** din acest flux pornește imaginile importate deja.
2. Pe Pi, verifică accesul din contul de sistem care va rula scriptul. Dacă ai configurat cheia numai în panoul Coolify, verifică separat că SSH funcționează din terminal. Înlocuiește `coolify-build` cu aliasul din `~/.ssh/config` sau cu `utilizator@adresa` în toate comenzile. Verifică amprenta serverului la prima conectare.

   ```sh
   docker info --format '{{.Architecture}}'
   ssh coolify-build 'docker buildx inspect --bootstrap'
   ```

   Pi-ul trebuie să raporteze `aarch64` sau `arm64`. Caută `linux/arm64` în lista `Platforms` de pe builder. Dacă lipsește, instalează suportul QEMU pe Ubuntu pe **coolify-build** și repetă verificarea.

   ```sh
   sudo apt-get update
   sudo apt-get install -y qemu-user qemu-user-binfmt
   docker buildx inspect --bootstrap
   ```

3. Pe Pi, dintr-o clonă Git a proiectului, rulează scriptul cu acces la același daemon Docker folosit de Coolify. Pentru o clonă nouă poți folosi comenzile de mai jos.

   ```sh
   git clone --branch master https://github.com/Zenaticon/cups.git
   cd cups
   ./scripts/build-pi coolify-build
   ```

   Scriptul trimite fișierele din commitul `HEAD` prin `git archive`. Păstrează datele sensibile în Coolify și în afara Git. Pe builder, `docker-compose.build.yaml` este citit de Buildx Bake. Scriptul transferă imaginile cu `docker image save` și `docker image load`, verifică arhitectura și commitul celor trei imagini și apoi aplică eticheta `pi`. Prefixul `localhost/printhub` denumește imaginile din Docker local. Nu este necesar un registry.
4. **După mesajul `Ready on the Pi`**, schimbă **Docker Compose Location** la `/docker-compose.pi.yaml` în aceeași resursă Coolify. Păstrează variabilele și volumele existente. Lasă `PRINTHUB_IMAGE_TAG` nesetat pentru a folosi eticheta `pi`. Salvează și rulează **Redeploy**.

### Actualizări și revenire

Pe Pi, din clona proiectului, rulează `git pull --ff-only && ./scripts/build-pi coolify-build`. După succes, rulează **Redeploy** în Coolify. Dacă buildul sau transferul eșuează, lasă serviciile curente pornite. Fișierul de pe Pi folosește `pull_policy: never` și nu conține secțiuni `build`.

Pentru revenire, identifică o versiune disponibilă pentru toate cele trei servicii cu `docker image ls 'localhost/printhub/*'`. Setează `PRINTHUB_IMAGE_TAG` la acel SHA complet și rulează **Redeploy**. Elimină variabila când vrei să folosești din nou eticheta `pi`. Păstrează suficient spațiu pe ambele sisteme pentru imaginile versiunilor anterioare.

## Instalare în Coolify

1. Înainte de actualizare, lasă lucrările active să se termine. Păstrează o copie a volumelor `cups-config` și `printhub-data` dacă există. Folosește aceeași resursă Coolify pentru a refolosi volumele. Folosește `/docker-compose.pi.yaml` după transferul prin SSH sau `/docker-compose.coolify.yaml` pentru build local. Coada configurată în CUPS rămâne în volum. Lucrările vechi din spool-ul containerului se pot pierde la recreare.
2. Păstrează `PI_LAN_IP` și `CUPS_ADMIN_PASSWORD`. Cu imprimanta pornită, rulează `lsusb` pe Raspberry Pi. Ambele fișiere Compose folosesc magistrala `001`, corespunzătoare rezultatului `Bus 001 Device 012`. Poți elimina variabilele vechi `PRINTER_USB` și `PRINTER_USB_BUS` din Coolify. Setează `BETTER_AUTH_URL` la adresa HTTPS externă exactă, de exemplu `https://print.exemplu.ro`, fără cale. Alege domeniul definitiv înainte de înregistrarea passkey-urilor.
3. Opțional, setează `PRINTHUB_SETUP_CODE` ca secret temporar, generat cu `openssl rand -hex 24`. Folosește o valoare unică de cel puțin 16 caractere. Dacă lipsește, aplicația generează un cod la prima accesare a paginii de login. Îl poți citi din terminalul containerului **printhub** cu `cat /app/data/setup-code`. Nu îl distribui. După crearea administratorului, codul nu mai permite deschiderea de conturi.
4. Dacă nu ai setat `BETTER_AUTH_SECRET`, aplicația generează o cheie aleatorie la prima pornire și o păstrează în volumul `printhub-data`. Dacă preferi să o gestionezi în Coolify, setează din prima o valoare distinctă, generată cu `openssl rand -hex 32`. Păstrează cheia stabilă, deoarece protejează inclusiv datele TOTP.
5. Pentru Gmail activează verificarea în doi pași în contul Google, apoi generează o [parolă de aplicație](https://myaccount.google.com/apppasswords) dedicată PrintHub. În Coolify, setează `GMAIL_USER` cu adresa Gmail completă și `GMAIL_APP_PASSWORD` cu parola de aplicație de 16 caractere. Păstrează ambele variabile la runtime pe server. PrintHub folosește `smtp.gmail.com` pe portul 465 cu TLS. Dacă lipsesc, utilizatorii existenți se pot conecta în continuare, iar înregistrarea, invitațiile și schimbarea adresei sunt indisponibile.
6. Înainte de publicare, setează în Coolify `PRIVACY_OPERATOR` (numele operatorului) și `PRIVACY_CONTACT` (adresa publică de email). Aceste valori sunt publice. Verifică dacă textele de la `/termeni`, `/privacy` și `/cookies` corespund modului în care folosești instanța, inclusiv temeiurilor, furnizorilor, transferurilor și copiilor de siguranță.
7. În Coolify, rulează **Redeploy**. Alocă domeniul serviciului **printhub**, port intern **3000**. Pentru un container cloudflared din aceeași rețea Docker, destinația poate fi `http://printhub:3000` dacă numele este rezolvabil din acel container. Dacă folosești deja proxy-ul Coolify, păstrează ruta tunelului către proxy și configurează acolo hostname-ul public pentru serviciul printhub. Păstrează antetul Host public, schema HTTPS și CF-Connecting-IP. Nu publica portul 631, nu activa cache pe domeniul PrintHub și nu expune serviciul direct pe internet. Folosește o singură instanță PrintHub cu volum persistent.
8. Pe o instalare nouă, creează primul cont cu codul de configurare, confirmă adresa din email în cel mult o oră și conectează-te. Dacă linkul expiră, îl poți retrimite din pagina de conectare. Prima sesiune autentificată primește rolul de administrator. Înscrierile sunt închise implicit. În **Setări → Înregistrări publice**, administratorul poate permite sau opri crearea de conturi. Conturile existente continuă să funcționeze. Cât timp înscrierile sunt active, orice vizitator cu adresă verificată poate crea un cont cu acces inițial la toate imprimantele. Pentru acces selectiv, păstrează înregistrarea închisă și trimite invitații.
9. După ce validezi imprimarea și administrarea, poți seta `CUPS_WEB_INTERFACE=No` și face redeploy. Aceasta oprește interfața HTML CUPS, păstrând IPP. Pentru revenire setează explicit `Yes`. Dacă variabila este goală, se păstrează valoarea din configurația CUPS.

## Interfața publică și emailurile

- Paginile juridice pot fi citite înainte de autentificare. În **Preferințe cookie** poți accepta sau refuza memorarea formatului hârtiei. Refuzul elimină cookie-ul opțional `printhub-paper`. Alegerea se păstrează 180 de zile.
- Mesajele de verificare, invitațiile, schimbările de adresă și alertele imprimantei folosesc React Email, cu HTML și text simplu în același mesaj. Gmail SMTP folosește aceleași variabile. Pentru previzualizarea șablonului cu date demonstrative, rulează `npx react-email dev --dir emails --port 3001` din `dashboard` după `npm ci`.
- Stilurile PrintHub folosesc utilitare Tailwind. Clasele reutilizabile sunt în `app/ui.ts`. Importurile și tema Tailwind sunt în `app/globals.css`. Emailurile folosesc componenta Tailwind din React Email.

## Conturi, imprimante și notificări

- La actualizare sunt păstrate conturile, rolurile și PDF-urile existente. Din **Setări → Verifică emailul** confirmă adresa veche pentru a putea activa alertele prin email. La schimbarea adresei, cea actuală rămâne activă până la confirmarea celei noi.
- **Utilizatori** este rezervată administratorului. Invitația conține un link de unică folosință, valabil 24 de ore, prin care destinatarul își alege parola. Contul apare în tabel la finalizarea invitației. Pentru acces limitat, debifează „Toate” și selectează imprimantele permise. O listă goală blochează imprimarea prin PrintHub. Restricțiile se aplică și la reimprimare și reluare.
- În **Imprimante**, alege **Setează implicită**. Fiecare cont are propria alegere. Dacă aceasta lipsește ori nu mai este permisă, se folosește imprimanta implicită CUPS, dacă este permisă, apoi prima permisă. Panoul afișează doar cardul acesteia. Se pot trimite documente și la celelalte imprimante permise.
- În **Setări**, activează separat emailul și notificările browserului. Sunt oprite inițial. Sub fiecare comutator poți alege separat evenimentele dorite. Selecția se păstrează când oprești canalul. Inițial sunt bifate toate evenimentele, inclusiv pentru conturile existente. Dacă debifezi toate opțiunile, canalul nu trimite alerte. Aceleași preferințe pentru browser se aplică și alertelor locale. Monitorul verifică imprimantele la aproximativ 15 secunde în repaus și la 4 secunde când CUPS raportează o imprimare în curs. Reîncărcarea datelor declanșează și ea o verificare. La prima citire înregistrează starea. O modificare observată la imprimanta implicită generează alerte pentru canalele activate. Tranzițiile foarte scurte pot să nu fie observate. Web Push necesită HTTPS, permisiunea browserului și acces la serviciul push. Pe iPhone cu iOS 16.4 sau mai nou adaugă site-ul pe ecranul principal, deschide aplicația de acolo și permite notificările.
- Dacă Brave pe Windows raportează „Registration failed - push service error”, verifică opțiunea **Use Google services for push messaging** în `brave://settings/privacy`. Pentru livrare push activeaz-o, repornește browserul, permite notificările pentru domeniu și apasă **Reîncearcă activarea push**. Dacă serviciul push nu răspunde, iar browserul a acordat permisiunea, alertele locale depind de actualizarea unei file PrintHub deschise. Verifică și permisiunile din Windows.
- **Setări → Ștergere documente** acționează exclusiv asupra contului curent, inclusiv pentru administrator. **Prune** elimină documente mai vechi de 1, 7, 30, 60 sau 90 de zile la momentul confirmării. **Wipe** elimină toate documentele proprii. Ambele elimină și lucrările asociate din CUPS. Dacă o lucrare vizată se imprimă sau a fost oprită în timpul imprimării, așteaptă finalizarea ori anuleaz-o explicit și așteaptă confirmarea CUPS. Aceeași protecție se aplică ștergerii individuale și ștergerii contului, inclusiv de către administrator. Nu sunt operații programate.
- La ștergerea unui cont, persoana care face operația confirmă cu propria parolă. PrintHub verifică și elimină lucrările asociate din CUPS înainte de a șterge PDF-urile, sesiunile, cheile, preferințele și contul. Dacă eliminarea din CUPS eșuează, reîncearcă după restabilirea conexiunii. Contul de administrator nu poate fi șters.

Înregistrările vechi din CUPS care au titlu intern PrintHub și nu mai au corespondent în arhivă apar doar la administrator ca „Lucrare PrintHub #…” și „Cont neidentificat”. Administratorul le poate verifica și șterge după finalizare. Titlul intern singur nu permite recuperarea identității.

## Fișiere și conversie

- În **Setări → Încărcarea documentelor** administratorul poate activa fiecare format și poate alege o limită între 1 și 100 MB pentru un fișier. Inițial sunt permise toate formatele de mai jos, cu limita de 20 MB. Debifarea tuturor oprește încărcările noi. Regulile se aplică pe server atât la conversia pentru previzualizare, cât și la trimiterea documentului. Istoricul și reimprimarea documentelor deja arhivate rămân disponibile. Proxy-ul și Cloudflare pot impune o limită mai mică.
- Sunt acceptate PDF, DOCX, DOC, ODT, RTF, TXT, MD, XLSX, XLS, ODS, CSV, TSV, PPTX, PPT, ODP, ODG, JPEG/JPG, PNG, WebP, HEIC/HEIF, AVIF, BMP, GIF și TIFF/TIF. Textul și fișierele tabelare simple folosesc UTF-8. Markdown este tipărit ca text. Pentru imagini animate se folosește primul cadru, iar pentru TIFF se păstrează paginile.
- PDF, JPEG și PNG se procesează direct. Celelalte formate se trimit la server pentru previzualizare și la imprimare. Serviciul `converter` folosește LibreOffice și biblioteci de imagini, procesează un singur document la un moment dat și șterge fișierele temporare la sfârșitul conversiei. Fonturile sau aranjarea în pagină pot diferi față de aplicația originală. Verifică previzualizarea. Documentele protejate, cu macrocomenzi sau prea complexe pot necesita export local în PDF.
- `converter` folosește un socket Unix în volumul `convert-runtime`, un director temporar în memorie de maximum 384 MB și o limită de memorie de 768 MB. Rulează fără rețea, fără acces la baza de date, secretele aplicației sau socketul CUPS. Nu îi atribui domeniu sau port în Coolify. Nu sunt necesare variabile noi. La prima actualizare rulează scriptul de build pentru toate imaginile înainte de redeploy.

## Imprimare și limitele driverului

- PrintHub cere CUPS să imprime de la ultima pagină la prima, astfel încât prima pagină să ajungă deasupra teancului la imprimantele care scot foile cu fața în sus. Regula se aplică tuturor imprimantelor din PrintHub pentru lucrările din browser, cele din PrintHub Connect și retipăririle din istoric. Se inversează doar paginile selectate, iar fiecare copie formează un set separat. PDF-ul păstrat și previzualizarea rămân în ordinea de citire. Lucrările trimise direct prin IPP folosesc opțiunile clientului respectiv.
- PDF.js randează local câte o pagină din fișier sau din istoric, cu zoom și navigare. La încărcare, previzualizarea reflectă culoarea și formatul hârtiei. Pentru PDF-uri cu mai multe pagini, lasă selecția goală pentru toate sau scrie un interval, de exemplu `1,3-5`. Se arhivează și se reimprimă numai paginile alese. Orientarea paginilor PDF se păstrează. Pentru imagini, previzualizarea folosește dimensiunile foii, orientarea și aceleași margini ca PDF-ul generat. Driverul poate aplica propria zonă imprimabilă.
- Tabelul indică paginile din PDF înainte de multiplicarea copiilor și mărimea PDF-ului arhivat. Documentele mai vechi sunt indexate treptat. Pentru lucrări IPP externe, valorile depind de datele din CUPS.
- Graficele din **Lucrări** acoperă istoricul disponibil înaintea filtrelor din tabel. Sursele numără trimiterile, iar imprimantele și paginile numără lucrările finalizate. Se preferă numărul de pagini raportat de CUPS, apoi paginile PDF înmulțite cu numărul de copii. Lipsa unei valori nu adaugă pagini. Sursa este estimată pe baza browserului. Lucrările vechi au sursă necunoscută, iar cele externe sunt grupate la IPP / CUPS. Ștergerea unei lucrări o elimină și din statistici.
- PrintHub verifică prezența imprimantelor USB inclusiv la actualizarea manuală. Pentru Canon G2010 cu număr de serie verifică direct lista USB din Linux (`/sys/bus/usb/devices`), fără a ocupa interfața. Dacă lista nu este accesibilă, o imprimantă în curs de imprimare poate lipsi din rezultatele de descoperire CUPS tocmai pentru că interfața este ocupată. La trezire, mesajul CUPS de așteptare a conexiunii apare ca „Se conectează”. Oprirea imprimantei sau schimbarea numărului `Device` pe aceeași magistrală nu necesită redeploy. Directorul magistralei, de exemplu `/dev/bus/usb/001`, trebuie să existe pe gazdă la pornirea containerului. Coolify verifică volumele înainte de a înlocui variabilele. Dacă muți imprimanta pe altă magistrală, înlocuiește `001` cu cele trei cifre de după `Bus` în ambele căi USB (`source` și `target`) din `docker-compose.coolify.yaml` și `docker-compose.pi.yaml`. Salvează schimbarea în repo și rulează **Redeploy**.
- Directorul USB este montat doar pentru citire. CUPS poate comunica în ambele sensuri cu **toate dispozitivele de pe magistrala selectată** prin regula `c 189:* rw`. Evită să conectezi dispozitive sensibile pe aceeași magistrală. Containerul rulează fără mod privilegiat și fără capabilitatea `MKNOD`.
- PrintHub citește erorile imprimantei și ale lucrărilor în curs sau oprite în timpul procesării. Pentru Canon G2010 (`04a9:183a`), în timpul transferului, backendul CUPS verifică și semnalul USB `GET_PORT_STATUS` la aproximativ 2 secunde. Dacă imprimanta semnalează lipsa hârtiei, CUPS publică `media-empty-warning`, iar PrintHub afișează „Fără hârtie” și aplică preferințele de notificare. La revenirea semnalului se elimină avertizarea.
- Unele imprimante USB confirmă doar predarea documentului sau nu raportează starea tăvii. Progresul rămas la același procent nu identifică motivul opririi. Dacă senzorul nu este raportat, aplicația nu poate confirma lipsa hârtiei. În jurnalul CUPS cu nivelul `debug`, liniile `USB GET_PORT_STATUS` arată prima valoare, schimbările semnalului și eventualele erori de citire. Bitul `0x20` indică lipsa hârtiei.
- Blocajele și anularea de la imprimantă apar când driverul transmite evenimentul către CUPS. Mentenanța apare pentru administrator dacă driverul anunță comenzi compatibile prin `printer-commands`. Profilul Canon PIXMA G2000 din Gutenprint 5.3.4 testat raportează `none`. Pagina de test PrintHub rămâne disponibilă separat.

## Securitate și documente

- Conectarea cu parolă acceptă email sau nume de utilizator. Din **Setări** poți activa TOTP. Scanează codul QR, verifică un cod din aplicația de autentificare și păstrează codurile de rezervă în siguranță.
- Un passkey cu verificare locală prin PIN sau biometrie este o alternativă la fluxul cu parolă și TOTP. Ceremonia WebAuthn necesită HTTPS pe domeniul configurat sau localhost pentru teste.
- Utilizatorii pot lista, previzualiza, suspenda, relua, anula, șterge și reimprima numai lucrările lor. Administratorul gestionează și imprimantele, driverele și toate lucrările. Înregistrarea proprietarului folosește ID-ul Better Auth. Numele utilizatorului din momentul trimiterii apare în tabel.
- Documentele trimise prin PrintHub sunt păstrate ca PDF în SQLite până la ștergere. Reimprimarea creează o lucrare în contul persoanei care a cerut-o. Urmărește spațiul liber pe Raspberry Pi. Ștergerea cere și eliminarea din CUPS a lucrării corespunzătoare, dacă mai există. Nu elimină copii independente, de exemplu din backupuri.
- Lucrările trimise direct prin IPP, AirPrint sau din CUPS sunt vizibile în panou doar pentru administrator. Numele furnizat de clientul IPP nu dovedește identitatea unui cont PrintHub. Pentru acestea, previzualizarea depinde de păstrarea în CUPS a primului document în format PDF, PNG sau JPEG. Reimprimarea depinde de suportul CUPS pentru repornirea lucrării.
- Autentificarea PrintHub se aplică panoului. Clienții locali folosesc în continuare permisiunile IPP ale CUPS. Restricționează portul 631 la rețeaua locală de încredere.
- Păstrează copii de siguranță securizate pentru `printhub-data` și `cups-config`. Oprește PrintHub înainte de copierea întregului volum SQLite sau folosește un backup SQLite consistent. Volumul conține documente, sesiuni și chei de autentificare.

## Verificare pentru dezvoltare

Din directorul `dashboard` cu Node 24, rulează `npm ci`, `npm run check`, `npm run build`, `node --test tests/policies.test.mjs` și `python3 -B -m unittest discover -s tests`. Containerul de producție include Python 3 și python3-cups.

Pentru testul de integrare folosește exclusiv o instanță Docker temporară, cu date goale și o coadă **PrintHub_Test** în pauză, care acceptă lucrări, fără acces la o imprimantă fizică. Pornește containerul de test `ph-v3` cu portul `127.0.0.1:3334:3000`, socketul CUPS de test, `CUPS_ADMIN_PASSWORD`, un cod temporar `PRINTHUB_SETUP_CODE`, `BETTER_AUTH_URL=http://localhost:3334` și `PRINTHUB_TEST_SMTP=1`. Pornește receptorul local și testele din directorul dashboard.

```sh
docker cp tests/smtp.py ph-v3:/tmp/mock.py
docker exec -d ph-v3 python3 /tmp/mock.py
PRINTHUB_TEST_SETUP_CODE="$PRINTHUB_SETUP_CODE" node --test tests/integration.mjs
```

Testul creează și șterge conturi, modifică permisiunile și starea cozii, verifică emailurile locale și trimite documente de probă. Receptorul de test păstrează linkurile în containerul temporar. Nu folosi date sau credențiale de producție.

Verifică regulile de încărcare și selecția alertelor cu Node 24. Într-o instalare Docker de test cu serviciul de conversie pornit, verifică și conversia folosind documentele sintetice generate de test.

```sh
node --test tests/policies.test.mjs
docker exec -i NUME_CONTAINER_CONVERTER python3 - < tests/converter.py
```

## PrintHub Connect pentru Windows (pilot)

Integrarea este dezactivată inițial. Serviciul web, conturile existente, CUPS și convertorul rămân în aceleași containere. Tipărirea funcționează cu configurația existentă. Actualizările Windows necesită un token GitHub separat. Pentru pilot folosește un mediu izolat, cu propria copie de test a datelor și o coadă de test. Verifică restaurarea unei copii consistente SQLite înainte de actualizare.

1. Administratorul activează **Setări → Setări server → PrintHub Connect**. PDF trebuie permis în politica de încărcare. Windows trimite rezultatul randat și nu mai există o modalitate sigură de a determina extensia documentului sursă.
2. În client introdu originea HTTPS identică cu BETTER_AUTH_URL. Începând cu 1.0.1, aplicația copiază codul și deschide browserul implicit. Calculatorul se asociază automat cu sesiunea activă sau cu utilizatorul care se autentifică în următoarele 5 minute. Verifică mai întâi contul activ pe un PC partajat. O pagină temporară de la 127.0.0.1 trimite un formular direct la `/api/connect/local`. Păstrează antetele Origin și Sec-Fetch pentru această navigare. Dacă browserul blochează transferul, introdu codul pe `/connect` și confirmă manual dispozitivul. Nu trimite codurile altor persoane.
3. Alege și salvează explicit imprimanta în client. La schimbarea identității cozii, trebuie aleasă din nou. Starea „Finalizată” este cea raportată de CUPS.
4. Revocarea din Setări cont șterge înregistrarea PC-ului și oprește cererile locale aflate în așteptare. La prima pornire după actualizare se elimină și înregistrările revocate anterior. Istoricul lucrărilor deja predate la CUPS se păstrează. Dezactivarea integrării de către administrator revocă toate dispozitivele. Lucrările deja predate la CUPS se anulează separat. Verifică în Cloudflare că API-ul primește cererile autorizate, inclusiv antetele DPoP, fără redirecționări HTML. Păstrează politicile de acces și limitele de transfer.

### Actualizări private pentru Windows

1. Din [GitHub](https://github.com/settings/personal-access-tokens/new) creează un token **fine-grained** cu acces doar la repository-ul privat al clientului Windows. La **Repository permissions** acordă **Contents → Read-only**. Notează data expirării pentru reînnoire.
2. În Coolify adaugă `CONNECT_GITHUB_TOKEN` ca secret de runtime al aplicației PrintHub. Păstrează-l în afara codului, a buildului și a calculatorului client. Nu folosi cheia de semnare ca token de descărcare.
3. Actualizează sursele din ramura `feature/printhub-connect`, rulează `./scripts/build-pi coolify-build` pe Pi și dă **Redeploy** cu `/docker-compose.pi.yaml`. Păstrează domeniul și volumele existente. Instalează o singură dată versiunea 1.0.0 sau mai nouă din GitHub Releases pe fiecare PC.

Dispozitivele asociate verifică versiunea la prima sincronizare și apoi o dată pe oră, când nu au lucrări în curs. Serverul păstrează metadatele ultimei versiuni stabile până la 10 minute și transmite fișierul la cerere. Tokenul GitHub rămâne pe server. Clientul verifică SHA-256, semnătura și identitatea pachetului. Windows activează actualizarea la următoarea pornire dacă aplicația rulează. Fără token, verificarea returnează `version: null`. O eroare GitHub nu blochează imprimarea.

### API v1

Rutele de mai jos sunt relative la `/api/connect/v1`. Asocierea folosește un protocol dedicat cu aprobare în sesiunea Better Auth. Tokenurile opace, separate de cookie-urile web, sunt stocate pe server prin amprente. Cererile clientului includ dovada DPoP ES256 conform RFC 9449 pentru metoda și URL-ul extern fără query. Accesul durează 10 minute, cu rotația credențialului de reînnoire până la 30 de zile de la asociere.

| Rută | Rol |
|---|---|
| POST /pair | Primește name și version. Codul este valabil 5 minute. |
| POST /token | Primește deviceCode sau refreshToken și verifică cheia. Interogare la 5 secunde, cu respectarea Retry-After. |
| GET /updates, GET /updates/{version} | Metadatele ultimei versiuni stabile și descărcarea autentificată a instalatorului x64 aferent. |
| GET /me, GET /printers | Identitate și politică PDF, respectiv destinațiile permise și opțiunile detectate prin IPP. |
| POST /jobs | Corp application/pdf, Idempotency-Key UUID și X-Document cu JSON UTF-8 în base64url. Metadatele sunt clientJobId, printerId, title și options cu copies, media, colorMode, sides. |
| GET /jobs, GET /jobs/{id} | Lista dispozitivului, câte 50 de cereri cu offset sau filtrare după clientJobId, respectiv starea cererii. |
| POST /jobs/{id}/cancel, POST /logout | Anulare verificată sau revocarea asocierii active. |

Pentru resurse clientul transmite `Authorization: DPoP <token>` și o dovadă nouă cu ath. Dispozitivul unui administrator are acces doar la lucrările propriei asocieri. Interfața web păstrează regulile existente de administrare.

La răspunsul 202, documentul este în SQLite. Monitorul preia lucrarea și revalidează accesul înainte de apelul CUPS. O încercare ambiguă este reconciliată după eticheta internă, coadă, autor și intervalul de timp. O lucrare UNKNOWN nu se retrimite automat. Dacă nu există corespondent, administratorul poate elimina manual înregistrarea după cel puțin cinci minute și verificarea fizică. Această operație șterge copia și nu anulează pagini deja ieșite. După ștergere, o referință de deduplicare este păstrată șapte zile, fără document sau titlu. La revenirea la versiunea precedentă, rezolvă toate cererile nepredate înainte de schimbarea imaginii.

### Verificare locală

Cu Node.js 24 și dependențele instalate, din dashboard rulează următoarele comenzi.

```sh
npm run build
node --test tests/policies.test.mjs tests/connect.mjs tests/updates.mjs
python3 -B -m unittest discover -s tests
```

Testul Connect folosește o copie temporară a serverului standalone, autentificare Better Auth reală și un simulator Python care înregistrează predarea și întrerupe răspunsul. Nu conectează imprimanta fizică. Pentru validarea completă sunt necesare și o imprimare Windows și o probă separată cu driverul real.
