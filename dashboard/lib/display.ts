import type { Printer as Device } from "./model";
export const states = [
  "Arhivată",
  "",
  "",
  "În așteptare",
  "Suspendată",
  "Se imprimă",
  "Oprită",
  "Anulată",
  "Eșuată",
  "Finalizată",
];
export const nameOf = (p: Device) =>
  p.info?.replaceAll("_", " ") || p.name.replaceAll("_", " ");
export const time = (s: number) =>
  s
    ? new Date(s * 1000).toLocaleString("ro-RO", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";

export function size(bytes: number) {
  if (!bytes) return "—";
  return (
    new Intl.NumberFormat("ro-RO", { maximumFractionDigits: 1 }).format(
      bytes >= 1048576 ? bytes / 1048576 : bytes / 1024,
    ) + (bytes >= 1048576 ? " MB" : " KB")
  );
}
export const commands: Record<string, string> = {
  clean: "Curățare",
  deepclean: "Curățare profundă",
  printselftestpage: "Test din driver",
  reportlevels: "Niveluri de cerneală",
  reportstatus: "Raport de stare",
};
