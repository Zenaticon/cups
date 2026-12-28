export const groups = {
  Documente: ["pdf", "docx", "doc", "odt", "rtf", "txt", "md"],
  "Foi de calcul": ["xlsx", "xls", "ods", "csv", "tsv"],
  "Prezentări și desene": ["pptx", "ppt", "odp", "odg"],
  Imagini: ["jpeg", "png", "webp", "heic", "avif", "bmp", "gif", "tiff"],
} as const;
export const formats = Object.values(groups).flat();
export type Format = (typeof formats)[number];
export type UploadPolicy = { formats: Format[]; maxMB: number };
export const defaultUploads: UploadPolicy = { formats, maxMB: 20 };
export const maxUploadMB = 100;
export const aliases: Partial<Record<Format, string[]>> = {
  jpeg: ["jpg"],
  heic: ["heif"],
  tiff: ["tif"],
};
export function extensions(f: Format) {
  return [f, ...(aliases[f] ?? [])];
}
export function formatOf(name: string) {
  const ext = name.includes(".") ? name.split(".").pop()!.toLowerCase() : "";
  return formats.find((f) => extensions(f).includes(ext));
}
export function isPhoto(fmt: Format) {
  return fmt !== "tiff" && (groups.Imagini as readonly string[]).includes(fmt);
}
export function requiresConversion(fmt: Format) {
  return !["pdf", "png", "jpeg"].includes(fmt);
}
export function validateFile(
  policy: UploadPolicy,
  format: Format | undefined,
  size: number,
) {
  if (!format || !policy.formats.includes(format))
    return "Format neacceptat. Alege un tip de fișier permis.";
  if (!size) return "Fișierul este gol.";
  if (size > policy.maxMB * 1024 * 1024)
    return "Fișierul depășește limita de " + policy.maxMB + " MB.";
  return "";
}
