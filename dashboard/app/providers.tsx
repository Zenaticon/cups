"use client";
import { useRouter } from "next/navigation";
import { ThemeProvider as NextThemesProvider } from "next-themes";
// HeroUI v3 uses React Aria's router context directly.
import { RouterProvider as HeroUIProvider } from "react-aria-components";
import type { ReactNode } from "react";

export function Providers({ children }: { children: ReactNode }) {
  const router = useRouter();
  return (
    <NextThemesProvider
      defaultTheme="light"
      enableSystem={false}
      attribute="class"
      disableTransitionOnChange
    >
      <HeroUIProvider navigate={router.push}>{children}</HeroUIProvider>
    </NextThemesProvider>
  );
}
