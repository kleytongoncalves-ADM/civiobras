// Copia para public/ os motores lidos pelo navegador: IFC (WebAssembly) e PDF (PDF.js, para "Anexar planta").
import { copyFileSync, cpSync, mkdirSync } from "node:fs";
mkdirSync("public/web-ifc", { recursive: true });
copyFileSync("node_modules/web-ifc/web-ifc.wasm", "public/web-ifc/web-ifc.wasm");
mkdirSync("public/pdfjs", { recursive: true });
copyFileSync("node_modules/pdfjs-dist/build/pdf.worker.min.mjs", "public/pdfjs/pdf.worker.min.mjs");
cpSync("node_modules/pdfjs-dist/standard_fonts", "public/pdfjs/standard_fonts", { recursive: true });
cpSync("node_modules/pdfjs-dist/cmaps", "public/pdfjs/cmaps", { recursive: true });
cpSync("node_modules/pdfjs-dist/wasm", "public/pdfjs/wasm", { recursive: true });
// Leitura de planta escaneada: tesseract.js (trabalhador, núcleo WebAssembly SIMD só LSTM, o mesmo dos testes) e o modelo português.
mkdirSync("public/tesseract", { recursive: true });
copyFileSync("node_modules/tesseract.js/dist/worker.min.js", "public/tesseract/worker.min.js");
for (const n of ["tesseract-core-simd-lstm"])
  for (const ext of [".wasm.js", ".js", ".wasm"]) copyFileSync(`node_modules/tesseract.js-core/${n}${ext}`, `public/tesseract/${n}${ext}`);
copyFileSync("node_modules/@tesseract.js-data/por/4.0.0_best_int/por.traineddata.gz", "public/tesseract/por.traineddata.gz");
