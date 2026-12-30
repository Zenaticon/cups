import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Link,
  Preview,
  Section,
  Text,
  Tailwind,
  pixelBasedPreset,
  render,
  toPlainText,
} from "react-email";

export type Message =
  | {
      kind: "reset" | "verify" | "invite" | "change";
      username: string;
      url: string;
    }
  | { kind: "printer"; printer: string; status: string; url: string };

const accountCopy = {
  reset: {
    title: "Resetează parola PrintHub",
    intro:
      "Am primit o cerere de resetare a parolei contului tău. Alege o parolă nouă pentru a te conecta din nou.",
    action: "Alege o parolă nouă",
    expiry:
      "Linkul este valabil 30 de minute și poate fi folosit o singură dată.",
  },
  verify: {
    title: "Confirmă adresa de email",
    intro:
      "Mai ai un pas până la prima conectare. Confirmă că această adresă îți aparține pentru a folosi PrintHub.",
    action: "Confirmă adresa",
    expiry: "Linkul expiră într-o oră.",
  },
  invite: {
    title: "Finalizează crearea contului",
    intro:
      "Administratorul te-a invitat în PrintHub. Alege o parolă pentru a activa contul și a vedea imprimantele la care ai acces.",
    action: "Activează contul",
    expiry: "Linkul este valabil 24 de ore și poate fi folosit o singură dată.",
  },
  change: {
    title: "Confirmă noua adresă de email",
    intro:
      "Am primit o cerere de schimbare a adresei de email pentru contul tău PrintHub. Până la confirmare, adresa actuală rămâne activă.",
    action: "Confirmă noua adresă",
    expiry: "Linkul este valabil 24 de ore și poate fi folosit o singură dată.",
  },
};

function content(message: Message) {
  if (message.kind === "printer")
    return {
      title: "Starea imprimantei",
      intro: "Starea imprimantei tale implicite s-a schimbat.",
      action: "Vezi imprimanta",
      detail: message.printer + " · " + message.status,
      footer:
        "Primești acest mesaj pentru că ai activat notificările prin email. Le poți dezactiva din Setări, în PrintHub.",
    };
  const copy = accountCopy[message.kind];
  return {
    ...copy,
    detail: copy.expiry,
    footer:
      "Dacă nu ai solicitat această operație, poți ignora mesajul. Nu trimite linkul altor persoane.",
  };
}

const paragraph =
  "m-0 mb-4 text-base leading-[25px] text-[#34425d] dark:text-[#eef1ff]";
const small =
  "m-0 mt-3 text-[13px] leading-5 text-[#596882] dark:text-[#bdc7dd]";

export default function PrintHubEmail(message: Message) {
  const { title, intro, action, detail, footer } = content(message);
  return (
    <Html lang="ro">
      <Tailwind config={{ presets: [pixelBasedPreset] }}>
        <Head>
          <meta
            name="viewport"
            content="width=device-width, initial-scale=1.0"
          />
          <meta name="color-scheme" content="light dark" />
        </Head>
        <Preview>{message.kind === "printer" ? detail : intro}</Preview>
        <Body
          lang="ro"
          className="m-0 bg-[#f4f6fb] font-sans dark:bg-[#101321]"
        >
          <Section className="px-3 py-8">
            <Container className="mx-auto max-w-[536px] rounded-[18px] border border-solid border-[#e4e8f1] bg-white dark:border-[#303853] dark:bg-[#191e31]">
              <Section className="px-[18px] py-6 sm:px-9 sm:py-9">
                <Text className="m-0 mb-[26px] text-2xl font-extrabold tracking-[-1px] text-[#4554da] dark:text-[#abb7ff]">
                  PrintHub
                </Text>
                <Heading className="m-0 mb-5 text-[26px] leading-[33px] tracking-[-0.7px] text-[#172038] dark:text-[#eef1ff]">
                  {title}
                </Heading>
                {message.kind !== "printer" && (
                  <Text className={paragraph}>Bună, {message.username}!</Text>
                )}
                <Text className={paragraph}>{intro}</Text>
                <Text className="m-0 mb-4 rounded-[10px] bg-[#eff2ff] px-4 py-3.5 text-sm font-semibold wrap-anywhere text-[#3548a4] dark:bg-[#262c52] dark:text-[#dfe3ff]">
                  {detail}
                </Text>
                <Section className="my-6">
                  <Button
                    href={message.url}
                    className="rounded-[10px] bg-[#4554da] px-[22px] py-3.5 text-[15px] leading-5 font-bold text-white"
                  >
                    {action}
                  </Button>
                </Section>
                <Hr className="mt-6 mb-4 border-[#e4e8f1]" />
                <Text className={small}>
                  Dacă butonul nu funcționează, copiază linkul în browser.
                </Text>
                <Link
                  href={message.url}
                  className="text-xs leading-[18px] break-all text-[#4554da] dark:text-[#abb7ff]"
                >
                  {message.url}
                </Link>
                <Text className={small}>{footer}</Text>
              </Section>
            </Container>
          </Section>
        </Body>
      </Tailwind>
    </Html>
  );
}

PrintHubEmail.PreviewProps = {
  kind: "invite",
  username: "Ana",
  url: "https://example.org/login?confirm=demo",
} satisfies Message;

export async function renderMessage(message: Message) {
  const html = await render(<PrintHubEmail {...message} />);
  const text = toPlainText(html, {
    wordwrap: false,
    selectors: [{ selector: "a", options: { ignoreHref: true } }],
  });
  return { subject: "PrintHub · " + content(message).title, html, text };
}
