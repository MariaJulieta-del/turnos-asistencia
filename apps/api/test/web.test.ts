import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { memoryStore } from "../src/memoryStore";
import { demoData } from "../src/seed";

const dir = mkdtempSync(join(tmpdir(), "web-"));
writeFileSync(join(dir, "index.html"), "<p>app</p>");
writeFileSync(join(dir, "main.js"), "1");
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("app publicada en un solo servicio", () => {
  const app = buildApp({ store: memoryStore(demoData()), webDir: dir });

  it("sirve archivos, rutas de la app y la API bajo /api", async () => {
    expect((await app.inject("/main.js")).body).toBe("1");
    expect((await app.inject("/ingresar")).body).toBe("<p>app</p>");
    expect((await app.inject("/api/health")).json()).toEqual({ ok: true });
  });

  it("no entrega archivos de fuera de la carpeta", async () => {
    const res = await app.inject("/..%2f..%2fpackage.json");
    expect(res.body).not.toContain("workspaces");
  });
});
