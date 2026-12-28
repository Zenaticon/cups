import { CookieBanner, LegalLinks } from "./Cookies";
import { Providers } from "./providers";
import type { ReactNode } from "react";
import "./globals.css";
export const metadata = {
  title: "PrintHub",
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html
      className="bg-page [--accent:#4b58e7] [--accent-foreground:#fff] dark:scheme-dark dark:[--color-page:#101321] dark:[--color-paper:#191e31] dark:[--color-ink:#f4f6ff] dark:[--color-dim:#a6afc9] dark:[--color-line:#2c3451] dark:[--color-tint:#262c52] dark:[--color-action:#abb7ff]"
      lang="ro"
      suppressHydrationWarning
    >
      <body className="flex min-h-screen min-h-dvh flex-col bg-page font-sans text-sm leading-normal text-ink [&_button]:cursor-pointer [&_button:disabled]:cursor-default [&_summary]:cursor-pointer [&_:where(.lucide)]:size-[18px] [&_:where(.lucide)]:shrink-0 [&_:where(.lucide)]:stroke-[1.85] [&_:where(pre,code)]:select-all [&_:where(pre,code)]:whitespace-pre-wrap [&_:where(pre,code)]:wrap-anywhere">
        <Providers>
          <CookieBanner />
          {children}
          <LegalLinks />
        </Providers>
      </body>
    </html>
  );
}
