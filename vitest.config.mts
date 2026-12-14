import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "server-only": fileURLToPath(new URL("./tests/dados/server-only.ts", import.meta.url)),
      "@/": fileURLToPath(new URL("./src/", import.meta.url)),
    },
  },
  test: {
    include: ["tests/**/*.test.ts"],
    globalSetup: ["tests/preparar-banco.ts"],
    fileParallelism: false,
    testTimeout: 20000,
    // Sem consulta real à Receita nos testes: o endereço não responde e o cadastro fica "não conferido".
    env: { RECEITA_API_URL: "http://127.0.0.1:9/api" },
  },
});
