import type { ReactNode } from "react";
import "./globals.css";
export const metadata = {
  title: "PrintHub",
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="ro">
      <body>{children}</body>
    </html>
  );
}
