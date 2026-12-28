export const printingNow = (job: { state: number }) =>
  job.state === 5 || job.state === 6;
export const waitForPrint =
  "Așteaptă finalizarea imprimării înainte de ștergere.";
