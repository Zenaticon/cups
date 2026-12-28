"use client";
import * as ui from "@/app/ui";
import { Button, Input, InputOTP, REGEXP_ONLY_DIGITS } from "@heroui/react";
import { useTheme } from "next-themes";
import { Eye, EyeOff, X, Sun, Moon } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <Button
      variant="ghost"
      isIconOnly
      aria-label="Schimbă tema"
      onPress={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
    >
      <Sun className="hidden dark:block" />
      <Moon className="dark:hidden" />
    </Button>
  );
}
export function Brand() {
  return (
    <div className="flex items-center gap-2.5 text-[22px] leading-tight font-[780] tracking-[-0.04em] roomy:text-[25px]">
      <svg viewBox="0 0 42 42" width="38" height="38" aria-hidden="true">
        <rect width="42" height="42" rx="12" fill="#5465ff" />
        <path d="M9 15 21 9l12 6-12 6z" fill="#fff" />
        <path d="m9 20 12 6 12-6v4l-12 6-12-6z" fill="#a5f4ec" />
        <path d="M9 28l7 3.5V36l-7-4z" fill="#fff" />
      </svg>
      PrintHub
    </div>
  );
}
export function Password({
  label = "Parolă",
  create = false,
}: {
  label?: string;
  create?: boolean;
}) {
  const [show, set] = useState(false);
  return (
    <label className={ui.label}>
      {label}
      <div className="relative [&>.button]:absolute [&>.button]:top-1/2 [&>.button]:right-[5px] [&>.button]:-translate-y-1/2 [&>.button]:text-dim [&>.input]:pr-12">
        <Input
          className={ui.input}
          name="password"
          type={show ? "text" : "password"}
          autoComplete={create ? "new-password" : "current-password"}
          minLength={create ? 10 : undefined}
          required
        />
        <Button
          type="button"
          variant="ghost"
          size="sm"
          isIconOnly
          aria-label={show ? "Ascunde parola" : "Arată parola"}
          onPress={() => set(!show)}
        >
          {show ? <EyeOff /> : <Eye />}
        </Button>
      </div>
    </label>
  );
}
export function Panel({
  title,
  close,
  children,
  wide = false,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      className={
        ui.box +
        " m-auto max-h-[92dvh] overflow-auto p-6 wrap-anywhere text-ink backdrop:bg-[#10141c65] backdrop:backdrop-blur-[4px] max-[391px]:p-4 [&_h2]:max-w-[calc(100%-60px)] " +
        (wide ? "w-[min(900px,96vw)]" : "w-[min(510px,94vw)]")
      }
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className={ui.row}>
        <h2 className={ui.heading}>{title}</h2>
        <Button variant="ghost" isIconOnly aria-label="Închide" onPress={close}>
          <X />
        </Button>
      </div>
      {children}
    </dialog>
  );
}

export function PrinterArt() {
  return (
    <svg className="block" viewBox="0 0 340 251" aria-hidden="true">
      <defs>
        <linearGradient id="top" x2="0.05" y2="1">
          <stop stopColor="#727f99" />
          <stop offset="1" stopColor="#414e67" />
        </linearGradient>
        <linearGradient id="front" x2="0.04" y2="1">
          <stop stopColor="#33405a" />
          <stop offset="1" stopColor="#161d31" />
        </linearGradient>
        <linearGradient id="page" x2=".05" y2=".95">
          <stop stopColor="#929fbd" />
          <stop offset=".35" stopColor="#fff" />
          <stop offset="1" stopColor="#edf3ff" />
        </linearGradient>
        <linearGradient id="side" x2="1" y2=".3">
          <stop stopColor="#232c46" />
          <stop offset="1" stopColor="#0d1730" />
        </linearGradient>
      </defs>
      <ellipse
        cx="173"
        cy="199"
        rx="139"
        ry="25"
        fill="#23304f"
        opacity=".14"
      />
      <g transform="translate(9 1)">
        <path d="m71 98 7-72 155 2 6 57Z" fill="#36435e" />
        <path d="m88 92 3-76h131l-1 75Z" fill="#d4ddf2" />
        <path d="m94 90 2-82h127l-3 81Z" fill="#fff" stroke="#e1e9fa" />
        <path
          d="M112 28h47m-47 10h89m-89 8h69"
          stroke="#ccd5ed"
          strokeWidth="4"
        />
        <path d="M29 115 66 64q4-6 13-6h172q9 0 13 7l34 49z" fill="url(#top)" />
        <path d="m43 107 31-41 179 1 31 40z" fill="#152036" />
        <path d="M47 103 77 69h174l27 34z" fill="url(#top)" />
        <rect
          x="28"
          y="106"
          width="272"
          height="90"
          rx="12"
          fill="url(#front)"
        />
        <path d="M41 109h246" stroke="#a8b7cc" opacity=".5" />
        <rect x="42" y="122" width="39" height="8" rx="4" fill="#10192e" />
        <path
          d="M49 126h11"
          stroke="#7cf5db"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <circle cx="92" cy="126" r="3" fill="#929fbd" />
        <rect x="72" y="147" width="175" height="40" rx="6" fill="#0c1222" />
        <path d="M84 160h151l16 54H60Z" fill="#38415c" />
        <path
          d="M94 158h133l14 78H72Z"
          fill="url(#page)"
          stroke="#d3d9ec"
          strokeWidth=".5"
        />
        <path d="M110 180h28l-4 30h-32z" fill="#6a77ff" />
        <path d="m102 210 15-17 8 8 11-7-2 16z" fill="#3341bf" />
        <path
          d="M150 185h54m-55 10h56m-58 10h32"
          stroke="#bfcbe3"
          strokeWidth="4"
        />
        <path d="M100 220h118" stroke="#8cded7" strokeWidth="4" />
        <rect x="254" y="138" width="36" height="50" rx="4" fill="url(#side)" />
        {["#38ccf4", "#ee72ad", "#f7df65", "#7785a0"].map((fill, i) => (
          <rect
            key={fill}
            x={260 + i * 7}
            y={151}
            width="4"
            height={28}
            rx="2"
            fill={fill}
          />
        ))}
      </g>
    </svg>
  );
}

export function Code() {
  return (
    <div className="w-full min-w-0 [&>p]:mb-2.5 [&_[data-input-otp-container]]:w-full [&_[data-input-otp-container]]:min-w-0">
      <p className="text-dim">Cod de 6 cifre</p>
      <InputOTP
        className="w-full min-w-0"
        aria-label="Cod de 6 cifre"
        name="code"
        autoComplete="one-time-code"
        inputMode="numeric"
        minLength={6}
        maxLength={6}
        pattern={REGEXP_ONLY_DIGITS}
        required
        autoFocus
      >
        <InputOTP.Group className="min-w-0 flex-1">
          {[0, 1, 2].map((i) => (
            <InputOTP.Slot
              className="h-[46px] min-w-0 flex-1"
              key={i}
              index={i}
            />
          ))}
        </InputOTP.Group>
        <InputOTP.Separator />
        <InputOTP.Group className="min-w-0 flex-1">
          {[3, 4, 5].map((i) => (
            <InputOTP.Slot
              className="h-[46px] min-w-0 flex-1"
              key={i}
              index={i}
            />
          ))}
        </InputOTP.Group>
      </InputOTP>
    </div>
  );
}
