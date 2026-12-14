import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// Sistema autenticado: todas as páginas são dinâmicas, sem ISR, então não há cache incremental a configurar.
export default defineCloudflareConfig({});
