// Serve PDF.js and its worker from the same origin and the same locked package.
import { cpSync, mkdirSync } from "node:fs";
const source = "node_modules/pdfjs-dist";
const target = "public/pdfjs";
mkdirSync(target, { recursive: true });
for (const name of ["pdf.min.mjs", "pdf.worker.min.mjs"])
  cpSync(source + "/legacy/build/" + name, target + "/" + name);
for (const name of ["LICENSE", "cmaps", "iccs", "standard_fonts", "wasm"])
  cpSync(source + "/" + name, target + "/" + name, { recursive: true });
