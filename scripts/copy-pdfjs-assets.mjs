// The PDF viewer needs its worker, fonts and decoders as files on our own server, because the
// Content Security Policy allows nothing from outside. Runs by itself before dev and build.
import { cp, mkdir, rm } from "node:fs/promises";

const from = new URL("../node_modules/pdfjs-dist/", import.meta.url);
const to = new URL("../public/pdfjs/", import.meta.url);

await rm(to, { recursive: true, force: true });
await mkdir(to, { recursive: true });
await cp(new URL("legacy/build/pdf.worker.min.mjs", from), new URL("pdf.worker.min.mjs", to));
for (const folder of ["cmaps", "standard_fonts", "iccs"]) {
  await cp(new URL(folder, from), new URL(folder, to), { recursive: true });
}
await cp(new URL("wasm", from), new URL("wasm", to), {
  recursive: true,
  filter: (path) => !path.includes("quickjs"), // scripts inside a PDF are never run
});
