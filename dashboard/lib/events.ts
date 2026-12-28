export const eventLabels = {
  connected: "Conectată",
  disconnected: "Deconectată",
  paper: "Fără hârtie",
  jam: "Hârtie blocată",
  supplies: "Consumabile",
  cover: "Capac deschis",
  printing: "Se imprimă",
  ready: "Disponibilă",
  paused: "În pauză",
  connecting: "Se conectează",
  queue: "Coadă deschisă sau închisă",
  other: "Alte erori și stări",
};
export type PrinterEvent = keyof typeof eventLabels;
export const allEvents = Object.keys(eventLabels) as PrinterEvent[];
export function wantsAlert(
  events: PrinterEvent[],
  previous: string,
  current: string,
) {
  if (previous === current) return false;
  const [before, oldQueue] = previous.split(" · ");
  const [status, queue] = current.split(" · ");
  if (oldQueue !== queue && events.includes("queue")) return true;
  if (before === status) return false;
  const reconnected =
    (before === "Deconectată" || before === "Se conectează") &&
    ![
      "Deconectată",
      "Se conectează",
      "Conexiune USB neverificată",
      "Stare necunoscută",
    ].includes(status);
  if (reconnected && events.includes("connected")) return true;
  if (reconnected && status === "Disponibilă") return false;
  const type = status.startsWith("Consumabil")
    ? "supplies"
    : (allEvents.find((e) => eventLabels[e] === status) ?? "other");
  return events.includes(type);
}
