// Carga inicial de la versión real: un comercio, la cuenta de administración y la de empleada.
// Los tokens de los enlaces personales salen de .env; en la base se guarda solo su hash.
import { createHash } from "node:crypto";
import { PrismaClient } from "@prisma/client";

const { OWNER_TOKEN, EMPLOYEE_TOKEN, BUSINESS_NAME = "Mi trabajo" } = process.env;
if (!OWNER_TOKEN || !EMPLOYEE_TOKEN) throw new Error("Faltan OWNER_TOKEN y EMPLOYEE_TOKEN en .env");

const hash = (token) => createHash("sha256").update(token).digest("hex");
const db = new PrismaClient();

const business = await db.business.upsert({
  where: { id: "mi-comercio" },
  update: {},
  create: { id: "mi-comercio", name: BUSINESS_NAME },
});

for (const [id, name, role, token] of [
  ["cuenta-admin", "Admin", "OWNER", OWNER_TOKEN],
  ["cuenta-empleada", "Staff", "EMPLOYEE", EMPLOYEE_TOKEN],
]) {
  await db.user.upsert({
    where: { id },
    update: { name, accessTokenHash: hash(token) },
    create: { id, businessId: business.id, name, role, accessTokenHash: hash(token) },
  });
}

console.log("Listo: comercio y cuentas creados.");
await db.$disconnect();
