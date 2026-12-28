// Shared Tailwind utilities for the panel and authentication screens.
export const box =
  "rounded-[18px] border border-line bg-paper shadow-[0_2px_5px_#151c2904]";
export const row = "flex flex-wrap items-center justify-between gap-2.5";
export const actions = "flex flex-wrap items-center gap-2";
export const title =
  "text-[clamp(25px,3vw,32px)] font-[780] leading-tight tracking-[-0.04em]";
export const heading =
  "text-[17px] font-[780] leading-tight tracking-[-0.04em] panel:text-xl";
export const primary =
  "bg-[#4b58e7] text-white shadow-[0_2px_3px_#253abe20] hover:bg-[#3746d4]";
export const subtle = "border border-line bg-paper px-3 text-ink";
export const link =
  "inline-flex items-center gap-1.5 text-[13px] font-bold text-action [&>svg]:size-[15px]";
export const avatar =
  "grid size-[39px] shrink-0 place-items-center rounded-full bg-[#dce1ff] font-extrabold text-[#3944bd]";
export const alert =
  "rounded-[10px] bg-[#eb405518] px-[15px] py-3 wrap-anywhere text-[#c63843] dark:text-[#ff9797]";
export const note = "px-6 pb-[18px] text-[13px] text-dim";
export const fields = "mt-[21px] grid grid-cols-1 gap-4 [&>.flex]:justify-end";
export const label =
  "grid min-w-0 gap-[7px] text-[13px] font-[680] [&>select]:w-full";
export const share = "flex items-center gap-[9px] wrap-anywhere";
export const input =
  "w-full min-w-0 max-w-full rounded-[10px] border border-line bg-paper font-medium text-ink shadow-[0_1px_3px_#25305a08] focus:outline-2 focus:outline-[#6378ff66]";
export const select =
  "min-w-0 max-w-full rounded-[10px] border border-line bg-paper px-3 py-[9px] text-[13px] font-medium text-ink shadow-[0_1px_3px_#25305a08] focus:outline-2 focus:outline-[#6378ff66]";
export const setting = [
  "flex flex-wrap items-center justify-end gap-4 p-4 wrap-anywhere panel:p-6",
  "not-first:border-t not-first:border-line [&>svg]:size-6 [&>svg]:text-action",
  "[&_h2]:mb-1 [&_h2]:text-[17px] [&>p[role=alert]]:basis-full",
  "[&>div:first-of-type:not(.switch)]:min-w-0 [&>div:first-of-type:not(.switch)]:flex-1",
  "max-panel:[&:not(:has(>.switch))>div:first-of-type]:basis-[calc(100%_-_44px)]!",
  "[&>.switch]:ml-auto [&>.switch]:w-fit [&>.switch]:min-w-0 [&>.switch]:flex-none",
  "[&>div.flex]:ml-auto [&>div.flex]:justify-end [&>.button]:ml-auto",
].join(" ");
export const danger =
  "border-[#ea355a66]! [&_svg:not(button_svg)]:text-[#eb4269]!";
export const empty =
  "flex flex-col items-center justify-center gap-[15px] p-[46px] text-dim";
export const jobs =
  box +
  " mt-2 overflow-hidden [&>div:first-child]:gap-3 [&>div:first-child]:p-4 panel:[&>div:first-child]:px-6 panel:[&>div:first-child]:py-[21px]";
export const table = [
  "block w-full border-collapse text-left text-[13px] panel:table panel:whitespace-nowrap",
  "max-panel:[&_tbody]:block max-panel:[&_thead]:hidden",
  "max-panel:[&_tr]:grid max-panel:[&_tr]:grid-cols-[minmax(0,1fr)_auto] max-panel:[&_tr]:items-center max-panel:[&_tr]:gap-1.5 max-panel:[&_tr]:border-t max-panel:[&_tr]:border-line max-panel:[&_tr]:px-4 max-panel:[&_tr]:py-3.5",
  "[&_th]:bg-page [&_th]:text-xs [&_th]:font-[630] [&_th]:text-dim",
  "panel:[&_:is(td,th)]:border-t panel:[&_:is(td,th)]:border-line panel:[&_:is(td,th)]:px-2.5 panel:[&_:is(td,th)]:py-3.5",
  "panel:[&_:is(td,th):first-child]:pl-6 [&_:is(td,th):last-child]:text-right panel:[&_:is(td,th):last-child]:pr-6",
  "max-panel:[&_td]:wrap-anywhere max-panel:[&_td:nth-child(4)]:col-start-2 max-panel:[&_td:nth-child(4)]:row-start-1 max-panel:[&_td:nth-child(4)]:text-right",
  "max-panel:[&_td:is(:nth-child(2),:nth-child(3))]:text-xs max-panel:[&_td:is(:nth-child(2),:nth-child(3))]:text-dim max-panel:[&_td:nth-child(5)]:col-span-full",
].join(" ");
export const directory =
  table +
  " max-panel:[&_td:is(:nth-child(2),:nth-child(3))]:col-span-full max-panel:[&_td:nth-child(5)]:mt-[5px]";
export const jobButtons =
  "flex flex-wrap items-center justify-start text-dim panel:justify-end [&_svg]:size-4";
export const switchMode =
  "mt-[26px] text-center [&_button]:font-bold [&_button]:text-action";
