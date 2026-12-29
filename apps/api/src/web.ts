import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import type { FastifyInstance } from "fastify";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

/** Publicado en un solo servicio, la app vive en la raíz y llama a la API en /api. */
export function stripApiPrefix(url: string): string {
  return url.startsWith("/api/") ? url.slice(4) : url;
}

/** Sirve la web compilada: el archivo pedido o, si no existe, index.html (rutas de la app). */
export function serveWeb(app: FastifyInstance, dir: string): void {
  const root = resolve(dir);
  app.setNotFoundHandler(async (req, reply) => {
    if (req.method !== "GET" || req.raw.url === undefined) return reply.code(404).send({ error: "No encontrado" });
    const path = req.raw.url.split("?")[0]!;
    const wanted = resolve(root, "." + path);
    if (wanted.startsWith(root + sep) && extname(wanted)) {
      const file = await readFile(wanted).catch(() => null);
      if (file) return reply.type(TYPES[extname(wanted)] ?? "application/octet-stream").send(file);
      return reply.code(404).send({ error: "No encontrado" });
    }
    return reply.type(TYPES[".html"]!).send(await readFile(resolve(root, "index.html")));
  });
}
