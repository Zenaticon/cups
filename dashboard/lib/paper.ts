export const paper = {
  A4: [595.28, 841.89],
  A5: [419.53, 595.28],
  Letter: [612, 792],
} as const;
export type Paper = keyof typeof paper;
export function dimensions(media: string, landscape: boolean) {
  const [x, y] = paper[media as Paper] || paper.A4;
  return landscape ? [y, x] : [x, y];
}
export function pageIndices(range: string, count: number) {
  if (!range.trim()) return null;
  const result = new Set<number>();
  let total = 0;
  for (const part of range.split(",")) {
    const m = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    const from = Number(m?.[1]),
      to = Number(m?.[2] || from);
    total += to - from + 1;
    if (!m || from < 1 || to < from || to > count || total > 10000)
      throw Error(
        "Interval invalid. Alege pagini din document, de exemplu 1, 3-5.",
      );
    for (let i = from; i <= to; i++) result.add(i - 1);
  }
  return [...result];
}
