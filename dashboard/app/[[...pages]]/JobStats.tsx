import * as ui from "@/app/ui";
import type { Snapshot } from "@/lib/model";
import { useMemo } from "react";

const colors = [
  "text-[#6573ff]",
  "text-[#13af9b]",
  "text-[#f29a4a]",
  "text-[#ac76eb]",
  "text-[#e26385]",
  "text-[#439ad6]",
  "text-[#86ae3a]",
];
const format = (value: number) => value.toLocaleString("ro-RO");

function Breakdown({
  title,
  unit,
  values,
}: {
  title: string;
  unit: string;
  values: Map<string, number>;
}) {
  const list = Array.from(values).sort((a, b) => b[1] - a[1]);
  const total = list.reduce((sum, [, n]) => sum + n, 0);
  let offset = 0;
  const segments = list.map(([name, value], i) => {
    const start = offset;
    const percent = (100 * value) / total;
    offset += percent;
    return (
      <circle
        key={name}
        cx="50"
        cy="50"
        r="44"
        pathLength="100"
        strokeDasharray={percent + " " + (100 - percent)}
        strokeDashoffset={-start}
        className={colors[i % colors.length]}
      />
    );
  });
  return (
    <section
      className={`${ui.box} px-4 py-3.5 @min-[651px]:p-[18px] [&_h3]:text-[15px] [&_h3]:font-[730]`}
    >
      <h3>{title}</h3>
      <div className="mt-2.5 flex items-center gap-4 @min-[651px]:mt-4 @min-[941px]:flex-col">
        <div className="relative grid aspect-square w-[94px] shrink-0 place-items-center @min-[651px]:w-[110px] [&_strong]:text-[16px] @min-[651px]:[&_strong]:text-[19px] [&_strong]:tracking-[-0.04em] [&_strong]:font-[760] [&_small]:text-[11px]">
          <svg
            className="absolute inset-0 size-full -rotate-90 fill-none stroke-current stroke-[10]"
            viewBox="0 0 100 100"
            aria-hidden="true"
          >
            {total ? (
              segments
            ) : (
              <circle cx="50" cy="50" r="44" className="text-line" />
            )}
          </svg>
          <div className="text-center">
            <strong>{format(total)}</strong>
            <small className="block text-xs text-dim">{unit}</small>
          </div>
        </div>
        {total ? (
          <ul
            className="max-h-[116px] w-full min-w-0 overflow-y-auto text-xs text-dim [&_li]:flex [&_li]:items-center [&_li]:gap-2 [&_li]:py-1 [&_span]:wrap-anywhere [&_b]:ml-auto [&_b]:text-ink"
            aria-label={title}
          >
            {list.map(([name, value], i) => (
              <li key={name}>
                <i
                  className={
                    "size-[9px] shrink-0 rounded-full bg-current " +
                    colors[i % colors.length]
                  }
                />
                <span>{name}</span>
                <b>{format(value)}</b>
              </li>
            ))}
          </ul>
        ) : (
          <small className="block text-xs text-dim">Fără date</small>
        )}
      </div>
    </section>
  );
}
function stats(data: Snapshot) {
  const devices = new Map<string, number>(),
    printers = new Map<string, number>(),
    pages = new Map<string, number>(),
    users = new Map<string, number>();
  const names = new Map(data.members.map((m) => [m.id, m.username]));
  const add = (map: Map<string, number>, key: string, n: number) => {
    if (n > 0) map.set(key, (map.get(key) || 0) + n);
  };
  for (const job of data.jobs) {
    add(devices, job.source, 1);
    if (job.state !== 9) continue;
    const pageCount = job.impressions ?? (job.pages ?? 0) * job.copies;
    const author = job.owner
      ? names.get(job.owner) || job.author
      : "IPP · " + (job.author || "Necunoscut");
    add(printers, job.printer, 1);
    add(pages, job.printer, pageCount);
    add(users, author, pageCount);
  }
  return { devices, printers, pages, users };
}
export default function JobStats({
  data,
  admin,
}: {
  data: Snapshot;
  admin: boolean;
}) {
  const { devices, printers, pages, users } = useMemo(
    () => stats(data),
    [data],
  );
  return (
    <section aria-label="Statistici imprimare" className="@container">
      <div
        className={`mt-1.5 mb-2.5 grid grid-cols-1 gap-2.5 @min-[651px]:gap-3.5 ${admin ? "@min-[651px]:grid-cols-2 @min-[941px]:grid-cols-4" : "@min-[651px]:grid-cols-3 @min-[651px]:[&_section>div]:flex-col"}`}
      >
        <Breakdown values={devices} title="Surse de imprimare" unit="trimise" />
        <Breakdown
          values={printers}
          title="Lucrări pe imprimantă"
          unit="finalizate"
        />
        <Breakdown values={pages} title="Pagini pe imprimantă" unit="pagini" />
        {admin && (
          <Breakdown
            values={users}
            title="Pagini pe utilizator"
            unit="pagini"
          />
        )}
      </div>
      <small className="block text-xs text-dim">
        {admin ? "Întregul istoric disponibil" : "Istoricul tău disponibil"} ·
        Paginile se numără la lucrările finalizate, după raportarea CUPS sau, în
        lipsa ei, după pagini × copii.
      </small>
    </section>
  );
}
