import type {
  EmployeeSnapshot,
  ChangeShiftInput,
  MonthSchedule,
  NewShiftsInput,
  PublishInput,
  PublishResult,
  PunchAck,
  PunchInput,
  ScheduledShift,
  ShiftChange,
  Snapshot,
  Workplace,
  WorkplaceInput,
} from "@turnos/contract";
import {
  DEMO_TOKENS,
  demoCreateShifts,
  demoPublish,
  demoRemoveShift,
  demoSaveWorkplace,
  demoSchedule,
  demoSnapshot,
  demoWorkplace,
} from "../demo";

export type { Employee, EmployeeSnapshot, Snapshot } from "@turnos/contract";

/** Cliente de apps/api. Sin VITE_API_URL la app corre en modo demo con datos en memoria. */
const BASE = import.meta.env.VITE_API_URL as string | undefined;
export const DEMO_MODE = !BASE;

async function request<T>(path: string, token: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      Authorization: `Bearer ${token}`,
      ...init.headers,
    },
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? `Error ${res.status}`);
  }
  return (await res.json()) as T;
}

/** El empleado ve solo lo suyo: reglas del comercio, sus marcas y sus turnos publicados. */
export async function fetchEmployeeSnapshot(token: string, month?: string): Promise<EmployeeSnapshot> {
  if (!DEMO_MODE) return request(month ? `/me/snapshot?month=${month}` : "/me/snapshot", token);
  const snap = demoSnapshot(month);
  const me = snap.employees.find((e) => e.id === DEMO_TOKENS[token]);
  if (!me) throw new Error("Este enlace no es válido. Pedile al dueño que te lo vuelva a mandar.");
  return { ...snap, me };
}

/** Registro del mes "YYYY-MM" de todo el equipo; sin mes, el actual del comercio. */
export async function fetchOwnerSnapshot(token: string, month?: string): Promise<Snapshot> {
  if (DEMO_MODE) return demoSnapshot(month);
  return request(month ? `/owner/snapshot?month=${month}` : "/owner/snapshot", token);
}

/** Idempotente por punch.id (clientEventId): reenviar la misma marca no la duplica. */
export async function sendPunch(token: string, punch: PunchInput): Promise<void> {
  if (DEMO_MODE) throw new Error("Modo demo: sin API");
  await request<PunchAck>("/punches", token, { method: "POST", body: JSON.stringify(punch) });
}

// ---------- Horarios ----------

/** Calendario del mes "YYYY-MM"; sin mes, el actual del comercio. */
export async function fetchSchedule(token: string, month?: string): Promise<MonthSchedule> {
  if (DEMO_MODE) return demoSchedule(month);
  return request(month ? `/owner/schedule?month=${month}` : "/owner/schedule", token);
}

/** El mismo horario en uno o varios días, como borrador. */
export async function createShifts(token: string, input: NewShiftsInput): Promise<ScheduledShift[]> {
  if (DEMO_MODE) return demoCreateShifts(input);
  return request("/owner/shifts", token, { method: "POST", body: JSON.stringify(input) });
}

// ---------- Lugar de trabajo ----------

export async function fetchWorkplace(token: string): Promise<Workplace | null> {
  if (DEMO_MODE) return demoWorkplace();
  return (await request<{ workplace: Workplace | null }>("/owner/workplace", token)).workplace;
}

export async function saveWorkplace(token: string, input: WorkplaceInput): Promise<Workplace> {
  if (DEMO_MODE) return demoSaveWorkplace(input);
  return (await request<{ workplace: Workplace }>("/owner/workplace", token, { method: "PUT", body: JSON.stringify(input) }))
    .workplace;
}

export async function removeShift(token: string, id: string): Promise<"deleted" | "cancelled"> {
  if (DEMO_MODE) return demoRemoveShift(id);
  return (await request<{ status: "deleted" | "cancelled" }>(`/owner/shifts/${id}`, token, { method: "DELETE" })).status;
}

export async function publishSchedule(token: string, input: PublishInput): Promise<PublishResult> {
  if (DEMO_MODE) return demoPublish(input);
  return request("/owner/schedule/publish", token, { method: "POST", body: JSON.stringify(input) });
}

// ---------- Cambios de horario (solo versión real) ----------

export async function changeShift(token: string, id: string, input: ChangeShiftInput): Promise<void> {
  await request(`/me/shifts/${id}`, token, { method: "PATCH", body: JSON.stringify(input) });
}

export async function fetchShiftChanges(token: string): Promise<ShiftChange[]> {
  return (await request<{ changes: ShiftChange[] }>("/owner/changes", token)).changes;
}

export async function markShiftChangesSeen(token: string, ids: string[]): Promise<void> {
  await request("/owner/changes/seen", token, { method: "POST", body: JSON.stringify({ ids }) });
}

export async function declarePresence(token: string, shiftId: string): Promise<void> {
  await request(`/me/shifts/${shiftId}/presence`, token, { method: "POST" });
}

export async function login(name: string, pin: string): Promise<string> {
  const res = await fetch(`${BASE}/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, pin }),
  });
  const body = (await res.json().catch(() => null)) as { token?: string; error?: string } | null;
  if (!res.ok || !body?.token) throw new Error(body?.error ?? `Error ${res.status}`);
  return body.token;
}

export async function logout(token: string): Promise<void> {
  await request("/logout", token, { method: "POST" });
}
