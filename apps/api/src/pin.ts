import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

/** "sal:hash". Un PIN corto se protege sobre todo con el bloqueo por intentos, no con el hash. */
export function hashPin(pin: string): string {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(pin, salt, 32).toString("hex")}`;
}

export function pinMatches(pin: string, stored: string): boolean {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  return timingSafeEqual(scryptSync(pin, salt, 32), Buffer.from(hash, "hex"));
}
