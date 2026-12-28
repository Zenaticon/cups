import { server } from "./server";
import { backfillPages, getLive } from "./printing";
const state = globalThis as typeof globalThis & {
  printMonitor?: NodeJS.Timeout;
};
export function startMonitor() {
  if (state.printMonitor) return;
  const poll = async () => {
    let nextPoll = 15000;
    try {
      const { db } = await server();
      await backfillPages(db);
      const live = await getLive(db);
      if (live.printers.some((p) => p.state === 4)) nextPoll = 4000;
    } catch {
      console.warn("PrintHub: monitorul așteaptă conexiunea CUPS.");
    } finally {
      state.printMonitor = setTimeout(poll, nextPoll);
      state.printMonitor.unref();
    }
  };
  state.printMonitor = setTimeout(poll, 5000);
}
