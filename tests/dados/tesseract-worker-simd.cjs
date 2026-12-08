/* eslint-disable @typescript-eslint/no-require-imports -- trabalhador CommonJS do tesseract.js */
// Trabalhador do tesseract.js para os testes com o mesmo núcleo do navegador (SIMD, só LSTM). O núcleo
// "relaxed SIMD" dá resultados que variam com o motor JavaScript; o sistema usa o SIMD comum nos dois lados.
const { parentPort } = require("worker_threads");
const worker = require("tesseract.js/src/worker-script");
const gunzip = require("tesseract.js/src/worker-script/node/gunzip");
const cache = require("tesseract.js/src/worker-script/node/cache");

let core = null;
const getCore = async (_oem, _path, res) => {
  if (!core) { res.progress({ status: "loading tesseract core", progress: 0 }); core = require("tesseract.js-core/tesseract-core-simd-lstm"); res.progress({ status: "loading tesseract core", progress: 1 }); }
  return core;
};
parentPort.on("message", (packet) => worker.dispatchHandlers(packet, (obj) => parentPort.postMessage(obj)));
worker.setAdapter({ getCore, gunzip, fetch: global.fetch, ...cache });
