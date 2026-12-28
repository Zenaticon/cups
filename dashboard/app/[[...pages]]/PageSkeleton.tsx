import { Skeleton } from "@heroui/react";
import * as ui from "../ui";

function Rows({ count }: { count: number }) {
  return (
    <section className={ui.box + " divide-y divide-line px-5"}>
      <Skeleton className="my-5 h-5 w-36 rounded-lg" />
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex items-center gap-4 py-4">
          <Skeleton className="size-10 shrink-0 rounded-xl" />
          <div className="grid flex-1 gap-2">
            <Skeleton className="h-4 w-2/3 max-w-56 rounded-md" />
            <Skeleton className="h-3 w-1/3 max-w-32 rounded-md" />
          </div>
          <Skeleton className="h-7 w-20 rounded-lg" />
          <Skeleton className="hidden h-7 w-28 rounded-lg panel:block" />
        </div>
      ))}
    </section>
  );
}

export default function PageSkeleton({ path }: { path: string }) {
  const home = path === "";
  const jobs = path === "lucrari";
  return (
    <div
      role="status"
      aria-label="Se încarcă"
      aria-busy="true"
      className="grid min-w-0 grid-cols-1 gap-4 panel:gap-[19px]"
    >
      {(home || jobs) && (
        <div
          className={
            jobs
              ? "grid gap-4 sm:grid-cols-2 roomy:grid-cols-4"
              : "grid grid-cols-3 gap-3"
          }
        >
          {Array.from({ length: jobs ? 4 : 3 }, (_, i) => (
            <div key={i} className={ui.box + " grid gap-3 p-4"}>
              <Skeleton className="h-4 w-3/4 max-w-40 rounded-md" />
              <Skeleton
                className={
                  jobs ? "mx-auto size-28 rounded-full" : "h-8 w-12 rounded-lg"
                }
              />
            </div>
          ))}
        </div>
      )}
      {(home || path === "imprimante") && (
        <div
          className={ui.box + " flex items-center justify-between gap-5 p-6"}
        >
          <div className="grid flex-1 gap-4">
            <Skeleton className="h-6 w-24 rounded-full" />
            <Skeleton className="h-6 w-3/4 max-w-64 rounded-lg" />
            <Skeleton className="h-4 w-1/2 rounded-lg" />
            <Skeleton className="h-9 w-28 rounded-xl" />
          </div>
          <Skeleton className="aspect-[4/3] w-1/4 max-w-56 rounded-xl" />
        </div>
      )}
      {path === "cont" ? (
        <>
          <Rows count={1} />
          <Rows count={2} />
          <Rows count={3} />
        </>
      ) : (
        <Rows count={home ? 3 : path === "imprimante" ? 2 : 6} />
      )}
    </div>
  );
}
