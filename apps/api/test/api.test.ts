import { describe, expect, it } from "vitest";
import type { EmployeeSnapshot, MonthSchedule, ScheduledShift, Snapshot } from "@turnos/contract";
import { buildApp } from "../src/app";
import { memoryStore } from "../src/memoryStore";
import { monthRange, tzOffsetMinutes } from "../src/period";
import { demoData } from "../src/seed";
import { hashPin } from "../src/pin";

const NOW = Date.UTC(2026, 9, 30, 15, 0); // 30/10/2026 12:00 en Argentina

function setup() {
  const store = memoryStore(demoData());
  const app = buildApp({ store, now: () => NOW });
  const get = (url: string, token?: string) =>
    app.inject({ method: "GET", url, headers: token ? { authorization: `Bearer ${token}` } : {} });
  const post = (payload: object, token = "ana") =>
    app.inject({ method: "POST", url: "/punches", payload, headers: { authorization: `Bearer ${token}` } });
  return { store, app, get, post };
}

describe("period", () => {
  it("lee el offset de la zona del comercio", () => {
    expect(tzOffsetMinutes("America/Argentina/Cordoba", NOW)).toBe(-180);
    expect(tzOffsetMinutes("UTC", NOW)).toBe(0);
  });

  it("el mes empieza a las 00:00 local", () => {
    const r = monthRange("2026-10", -180);
    expect(new Date(r.from).toISOString()).toBe("2026-10-01T03:00:00.000Z");
    expect(new Date(r.to).toISOString()).toBe("2026-11-01T03:00:00.000Z");
  });
});

describe("auth", () => {
  it("sin token o con token inválido: 401", async () => {
    const { get } = setup();
    expect((await get("/me/snapshot")).statusCode).toBe(401);
    expect((await get("/me/snapshot", "nope")).statusCode).toBe(401);
  });

  it("un empleado no entra al panel del dueño", async () => {
    const { get } = setup();
    expect((await get("/owner/snapshot", "ana")).statusCode).toBe(403);
    expect((await get("/owner/snapshot", "dueno")).statusCode).toBe(200);
  });
});

describe("GET /me/snapshot", () => {
  it("el empleado recibe solo sus datos y turnos publicados del mes actual", async () => {
    const { get } = setup();
    const s = (await get("/me/snapshot", "ana")).json<EmployeeSnapshot>();
    expect(s.month).toBe("2026-10");
    expect(s.me).toEqual({ id: "e1", name: "Ana López" });
    expect(s.employees).toEqual([s.me]);
    expect(new Set(s.punches.map((p) => p.employeeId))).toEqual(new Set(["e1"]));
    expect(s.planned).toHaveLength(4); // el borrador del 31 no se ve
    expect(s.business.tzOffsetMinutes).toBe(-180);
  });

  it("filtra por mes", async () => {
    const { get } = setup();
    const s = (await get("/me/snapshot?month=2026-09", "ana")).json<Snapshot>();
    expect(s.punches).toEqual([]);
    expect((await get("/me/snapshot?month=2026-13", "ana")).statusCode).toBe(400);
  });
});

describe("GET /owner/snapshot", () => {
  it("el dueño ve a todo el equipo", async () => {
    const { get } = setup();
    const s = (await get("/owner/snapshot", "dueno")).json<Snapshot>();
    expect(s.employees.map((e) => e.id)).toEqual(["o1", "e1", "e2"]);
    expect(s.punches).toHaveLength(10);
  });
});

describe("POST /punches", () => {
  const punch = { id: "uuid-1", employeeId: "e1", type: "OUT", at: NOW - 60_000 };

  it("guarda una marca y el reintento no la duplica", async () => {
    const { post, store } = setup();
    const first = await post(punch);
    expect(first.statusCode).toBe(201);
    // El comercio de ejemplo tiene local configurado y esta marca vino sin ubicación.
    expect(first.json()).toEqual({ status: "created", receivedAt: NOW, geo: { status: "NONE" } });
    const retry = await post(punch);
    expect(retry.statusCode).toBe(200);
    expect(retry.json().status).toBe("duplicate");
    expect(store.data.punches.filter((p) => p.id === "uuid-1")).toHaveLength(1);
  });

  it("no se puede fichar por otra persona", async () => {
    const { post } = setup();
    expect((await post({ ...punch, employeeId: "e2" })).statusCode).toBe(403);
  });

  it("un id ya usado por otra persona es conflicto y no pisa la marca", async () => {
    const { post, store } = setup();
    await post(punch);
    const res = await post({ ...punch, employeeId: "e2" }, "bruno");
    expect(res.statusCode).toBe(409);
    expect(store.data.punches.find((p) => p.id === "uuid-1")?.employeeId).toBe("e1");
  });

  it("rechaza cuerpos mal formados", async () => {
    const { post } = setup();
    expect((await post({ ...punch, type: "LUNCH" })).statusCode).toBe(400);
    expect((await post({ ...punch, at: "ayer" })).statusCode).toBe(400);
    expect((await post({ ...punch, extra: 1 })).statusCode).toBe(400);
  });

  it("la marca aparece en el registro que ven el empleado y el dueño", async () => {
    const { post, get } = setup();
    await post(punch);
    const mine = (await get("/me/snapshot", "ana")).json<Snapshot>();
    const owner = (await get("/owner/snapshot", "dueno")).json<Snapshot>();
    expect(mine.punches.some((p) => p.id === "uuid-1")).toBe(true);
    expect(owner.punches.filter((p) => p.employeeId === "e1")).toEqual(mine.punches);
  });
});

describe("horarios", () => {
  const send = (app: ReturnType<typeof setup>["app"], method: "POST" | "DELETE", url: string, payload?: object, token = "dueno") =>
    app.inject({ method, url, payload, headers: { authorization: `Bearer ${token}` } });

  it("el calendario del mes trae turnos, marcas y plantillas de toda la grilla", async () => {
    const { get } = setup();
    const m = (await get("/owner/schedule", "dueno")).json<MonthSchedule>();
    expect(m.month).toBe("2026-10");
    expect(m.dates[0]).toBe("2026-09-28");
    expect(m.dates).toHaveLength(35);
    expect(m.templates.map((t) => t.name)).toEqual(["Mañana", "Tarde", "Cierre"]);
    expect(m.shifts).toHaveLength(8); // 7 publicados + el borrador del 31
    expect(m.shifts.filter((s) => s.status === "DRAFT")).toHaveLength(1);
    expect(m.punches).toHaveLength(10);
    expect(m.daysOff).toEqual([{ employeeId: "e2", date: "2026-10-31", kind: "FRANCO" }]);
  });

  it("cada empleado ve solo sus francos", async () => {
    const { get } = setup();
    expect((await get("/me/snapshot", "ana")).json<Snapshot>().daysOff).toEqual([]);
    expect((await get("/me/snapshot", "bruno")).json<Snapshot>().daysOff).toHaveLength(1);
  });

  const one = (date: string, startMin: number, endMin: number, employeeId = "e1") => ({
    employeeId,
    dates: [date],
    segments: [{ startMin, endMin }],
  });

  it("solo el dueño ve y edita horarios", async () => {
    const { get, app } = setup();
    expect((await get("/owner/schedule", "ana")).statusCode).toBe(403);
    const res = await send(app, "POST", "/owner/shifts", one("2026-11-02", 540, 1020), "ana");
    expect(res.statusCode).toBe(403);
  });

  it("asigna un turno en borrador; el empleado lo ve recién al publicar", async () => {
    const { get, app } = setup();
    const res = await send(app, "POST", "/owner/shifts", one("2026-11-02", 17 * 60, 60, "e2"));
    expect(res.statusCode).toBe(201);
    const [shift] = res.json<ScheduledShift[]>();
    if (!shift) throw new Error("sin turno");
    expect(shift.status).toBe("DRAFT");
    expect(new Date(shift.start).toISOString()).toBe("2026-11-02T20:00:00.000Z");
    expect(new Date(shift.end).toISOString()).toBe("2026-11-03T04:00:00.000Z");

    const before = (await get("/me/snapshot?month=2026-11", "bruno")).json<Snapshot>();
    expect(before.planned).toEqual([]);

    // Publicar otro rango no lo toca.
    expect((await send(app, "POST", "/owner/schedule/publish", { from: "2026-11-03", to: "2026-11-30" })).json()).toEqual({
      published: 0,
    });
    const pub = await send(app, "POST", "/owner/schedule/publish", { from: "2026-11-01", to: "2026-11-02" });
    expect(pub.json()).toEqual({ published: 1 });
    expect((await send(app, "POST", "/owner/schedule/publish", { from: "2026-11-02", to: "2026-11-01" })).statusCode).toBe(400);
    const after = (await get("/me/snapshot?month=2026-11", "bruno")).json<Snapshot>();
    expect(after.planned.map((s) => s.id)).toEqual([shift.id]);
  });

  it("el mismo horario cortado en varios días de una vez", async () => {
    const { app } = setup();
    const res = await send(app, "POST", "/owner/shifts", {
      employeeId: "e1",
      dates: ["2026-11-04", "2026-11-02", "2026-11-03"],
      segments: [
        { startMin: 9 * 60, endMin: 13 * 60 },
        { startMin: 17 * 60, endMin: 21 * 60 },
      ],
    });
    expect(res.statusCode).toBe(201);
    const shifts = res.json<ScheduledShift[]>();
    expect(shifts).toHaveLength(6);
    // Ordenados por día y tramo, todos en borrador.
    expect(shifts.map((s) => new Date(s.start).toISOString().slice(5, 16))).toEqual([
      "11-02T12:00",
      "11-02T20:00",
      "11-03T12:00",
      "11-03T20:00",
      "11-04T12:00",
      "11-04T20:00",
    ]);
    expect(new Set(shifts.map((s) => s.status))).toEqual(new Set(["DRAFT"]));
  });

  it("no asigna a alguien de otro comercio ni horarios inválidos", async () => {
    const { app } = setup();
    const base = one("2026-11-02", 540, 1020);
    const post = (body: object) => send(app, "POST", "/owner/shifts", body);
    expect((await post({ ...base, employeeId: "x9" })).statusCode).toBe(400);
    expect((await post(one("2026-11-02", 540, 1440))).statusCode).toBe(400);
    expect((await post({ ...base, dates: ["2/11"] })).statusCode).toBe(400);
    expect((await post({ ...base, dates: [] })).statusCode).toBe(400);
    expect((await post({ ...base, dates: ["2026-11-02", "2026-11-02"] })).statusCode).toBe(400);
    // Segundo tramo antes de que termine el primero.
    const overlap = { ...base, segments: [{ startMin: 540, endMin: 800 }, { startMin: 700, endMin: 900 }] };
    expect((await post(overlap)).statusCode).toBe(400);
  });

  it("quitar un borrador lo borra; quitar uno publicado lo cancela", async () => {
    const { app, store } = setup();
    expect((await send(app, "DELETE", "/owner/shifts/shift-e1-2026-10-31")).json()).toEqual({ status: "deleted" });
    expect((await send(app, "DELETE", "/owner/shifts/shift-e1-2026-10-26")).json()).toEqual({ status: "cancelled" });
    expect(store.data.shifts.find((s) => s.id === "shift-e1-2026-10-26")?.status).toBe("CANCELLED");
    expect((await send(app, "DELETE", "/owner/shifts/shift-e1-2026-10-26")).statusCode).toBe(404);
  });
});

describe("ubicación al fichar", () => {
  // Local de ejemplo del seed: Plaza San Martín, Córdoba, radio 100 m.
  const LOCAL = { lat: -31.4167, lng: -64.1837 };
  const north = (metros: number, accuracyM = 15) => ({ lat: LOCAL.lat + metros / 111_195, lng: LOCAL.lng, accuracyM });
  const punch = (id: string, location?: object) => ({ id, employeeId: "e1", type: "IN", at: NOW - 60_000, location });

  it("dentro del local queda verificada y no se guardan coordenadas", async () => {
    const { post, store } = setup();
    const res = await post(punch("g1", north(30)));
    expect(res.statusCode).toBe(201);
    expect(res.json().geo).toEqual({ status: "INSIDE", distanceM: 30, accuracyM: 15 });
    const saved = store.data.punches.find((p) => p.id === "g1")!;
    expect(saved).not.toHaveProperty("location");
    expect(JSON.stringify(saved)).not.toContain(String(LOCAL.lat).slice(0, 6));
  });

  it("fuera del local se guarda igual y queda marcada para revisar", async () => {
    const { post, get } = setup();
    const res = await post(punch("g2", north(900, 20)));
    expect(res.statusCode).toBe(201);
    expect(res.json().geo.status).toBe("OUTSIDE");
    const owner = (await get("/owner/snapshot", "dueno")).json<Snapshot>();
    expect(owner.punches.find((p) => p.id === "g2")?.geo).toEqual({ status: "OUTSIDE", distanceM: 900, accuracyM: 20 });
  });

  it("sin ubicación: NONE; sin local configurado: no se verifica", async () => {
    const { post, store } = setup();
    expect((await post(punch("g3"))).json().geo).toEqual({ status: "NONE" });
    store.data.workplaces = [];
    const res = await post(punch("g4", north(30)));
    expect(res.json()).not.toHaveProperty("geo");
    expect(store.data.punches.find((p) => p.id === "g4")).not.toHaveProperty("geo");
  });

  it("rechaza coordenadas imposibles", async () => {
    const { post } = setup();
    expect((await post(punch("g5", { lat: 120, lng: 0, accuracyM: 5 }))).statusCode).toBe(400);
  });

  it("el empleado recibe el local en su snapshot para avisarle antes de fichar", async () => {
    const { get } = setup();
    const s = (await get("/me/snapshot", "ana")).json<Snapshot>();
    expect(s.workplaces).toEqual([{ id: "w1", name: "Local centro", lat: LOCAL.lat, lng: LOCAL.lng, radiusM: 100 }]);
  });

  it("solo el dueño configura el local", async () => {
    const { app } = setup();
    const put = (body: object, token = "dueno") =>
      app.inject({ method: "PUT", url: "/owner/workplace", payload: body, headers: { authorization: `Bearer ${token}` } });
    const body = { name: "Sucursal", lat: -31.42, lng: -64.19, radiusM: 150 };
    expect((await put(body, "ana")).statusCode).toBe(403);
    expect((await put({ ...body, radiusM: 5 })).statusCode).toBe(400);
    const res = await put(body);
    expect(res.json().workplace).toMatchObject(body);
    const got = await app.inject({ method: "GET", url: "/owner/workplace", headers: { authorization: "Bearer dueno" } });
    expect(got.json().workplace).toMatchObject(body);
  });
});

describe("cambio de horario", () => {
  async function scenario() {
    const s = setup();
    const call = (method: "GET" | "PATCH" | "POST", url: string, token: string, payload?: object) =>
      s.app.inject({ method, url, payload, headers: { authorization: `Bearer ${token}` } });
    const created = await call("POST", "/owner/shifts", "dueno", {
      employeeId: "e1",
      dates: ["2026-11-10"],
      segments: [{ startMin: 540, endMin: 1020 }],
    });
    await call("POST", "/owner/schedule/publish", "dueno", { from: "2026-11-10", to: "2026-11-10" });
    return { ...s, call, id: created.json<ScheduledShift[]>()[0]!.id };
  }

  it("mueve el turno propio y deja un aviso hasta que Admin lo ve", async () => {
    const { call, id } = await scenario();
    expect((await call("PATCH", `/me/shifts/${id}`, "ana", { startMin: 600, endMin: 1080 })).statusCode).toBe(200);
    const list = (await call("GET", "/owner/changes", "dueno")).json();
    expect(list.changes).toHaveLength(1);
    expect(list.changes[0].newStart - list.changes[0].oldStart).toBe(3_600_000);
    await call("POST", "/owner/changes/seen", "dueno", { ids: [list.changes[0].id] });
    expect((await call("GET", "/owner/changes", "dueno")).json().changes).toHaveLength(0);
  });

  it("no deja cambiar el turno de otra persona ni ver los avisos", async () => {
    const { call, id } = await scenario();
    expect((await call("PATCH", `/me/shifts/${id}`, "bruno", { startMin: 600, endMin: 1080 })).statusCode).toBe(404);
    expect((await call("GET", "/owner/changes", "ana")).statusCode).toBe(403);
  });

  it("rechaza entrada igual a salida", async () => {
    const { call, id } = await scenario();
    expect((await call("PATCH", `/me/shifts/${id}`, "ana", { startMin: 600, endMin: 600 })).statusCode).toBe(400);
  });
});

describe("presente", () => {
  it("suma las marcas una sola vez y avisa a Admin", async () => {
    const { app, store } = setup();
    const call = (method: "GET" | "POST", url: string, token: string, payload?: object) =>
      app.inject({ method, url, payload, headers: { authorization: `Bearer ${token}` } });
    const created = await call("POST", "/owner/shifts", "dueno", {
      employeeId: "e1",
      dates: ["2026-10-20"],
      segments: [{ startMin: 1200, endMin: 1260 }],
    });
    const id = created.json<ScheduledShift[]>()[0]!.id;
    await call("POST", "/owner/schedule/publish", "dueno", { from: "2026-10-20", to: "2026-10-20" });
    const before = store.data.punches.length;
    expect((await call("POST", `/me/shifts/${id}/presence`, "ana")).json().status).toBe("created");
    expect((await call("POST", `/me/shifts/${id}/presence`, "ana")).json().status).toBe("duplicate");
    expect(store.data.punches.length).toBe(before + 2);
    const list = (await call("GET", "/owner/changes", "dueno")).json().changes;
    expect(list).toHaveLength(1);
    expect(list[0].kind).toBe("PRESENT");
  });
});

describe("ingreso con nombre y PIN", () => {
  function scenario() {
    const s = setup();
    s.store.data.users.find((u) => u.id === "e1")!.pinHash = hashPin("4821");
    const login = (name: string, pin: string) => s.app.inject({ method: "POST", url: "/login", payload: { name, pin } });
    return { ...s, login };
  }

  it("entra, ve sus datos y al salir la sesión deja de servir", async () => {
    const { login, get, app } = scenario();
    const res = await login("ana lópez", "4821");
    expect(res.statusCode).toBe(200);
    const { token } = res.json<{ token: string }>();
    expect((await get("/me/snapshot", token)).statusCode).toBe(200);
    expect((await get("/owner/snapshot", token)).statusCode).toBe(403);
    await app.inject({ method: "POST", url: "/logout", headers: { authorization: `Bearer ${token}` } });
    expect((await get("/me/snapshot", token)).statusCode).toBe(401);
  });

  it("bloquea después de 5 intentos fallidos", async () => {
    const { login } = scenario();
    for (let i = 0; i < 5; i++) expect((await login("Ana López", "0000")).statusCode).toBe(401);
    expect((await login("Ana López", "4821")).statusCode).toBe(429);
  });
});

describe("con quién comparto turno", () => {
  it("manda solo los turnos que se cruzan con los míos", async () => {
    const { app, get } = setup();
    const call = (url: string, payload: object) =>
      app.inject({ method: "POST", url, payload, headers: { authorization: "Bearer dueno" } });
    const shift = (employeeId: string, date: string, startMin: number, endMin: number) =>
      call("/owner/shifts", { employeeId, dates: [date], segments: [{ startMin, endMin }] });
    await shift("e1", "2026-11-10", 540, 780);
    await shift("e2", "2026-11-10", 720, 900);
    await shift("e2", "2026-11-11", 540, 780);
    await call("/owner/schedule/publish", { from: "2026-11-10", to: "2026-11-11" });
    const s = (await get("/me/snapshot?month=2026-11", "ana")).json<EmployeeSnapshot>();
    expect(s.coworkers).toHaveLength(1);
    expect(s.coworkers![0]!.employeeId).toBe("e2");
    expect(s.planned.every((p) => p.employeeId === "e1")).toBe(true);
  });
});
