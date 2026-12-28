import { server } from "./server";
import { backfillPages, getLive } from "./printing";
const state = globalThis as typeof globalThis & {
  printMonitor?: NodeJS.Timeout;
};
export function startMonitor() {
  if (state.printMonitor) return;
  const poll = async () => {
    try {
      const { db } = await server();
      await backfillPages(db);
      await getLive(db);
    } catch {
      console.warn("PrintHub: monitorul așteaptă conexiunea CUPS.");
    } finally {
      state.printMonitor = setTimeout(poll, 15000);
      state.printMonitor.unref();
    }
  };
  state.printMonitor = setTimeout(poll, 5000);
}
