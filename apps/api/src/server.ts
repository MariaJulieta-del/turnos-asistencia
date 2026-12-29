import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";
import { buildApp } from "./app";
import { memoryStore } from "./memoryStore";
import { prismaStore } from "./prismaStore";
import { demoData } from "./seed";
import type { Store } from "./store";

const port = Number(process.env.PORT ?? 3000);
const webOrigin = process.env.WEB_ORIGIN?.split(",") ?? "http://localhost:5173";

let store: Store;
if (process.env.DATABASE_URL) {
  store = prismaStore(new PrismaClient());
} else if (process.env.RENDER) {
  // Publicado sin base quedaría abierto con las cuentas de la demo.
  throw new Error("Falta DATABASE_URL");
} else {
  console.warn("Sin DATABASE_URL: modo demo en memoria (tokens: dueno, ana, bruno). Nada se guarda.");
  store = memoryStore(demoData());
}

const dist = fileURLToPath(new URL("../../web/dist", import.meta.url));
// En tu compu la web la sirve Vite; publicada (SERVE_WEB=1) la sirve este mismo servidor.
const webDir = process.env.SERVE_WEB && existsSync(dist) ? dist : undefined;

const app = buildApp({ store, webOrigin, logger: true, webDir });
await app.listen({ port, host: "0.0.0.0" });
