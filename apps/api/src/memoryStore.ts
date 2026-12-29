import { randomUUID } from "node:crypto";
import type { DayOff, PunchGeo, ShiftChange, ShiftTemplate, Workplace } from "@turnos/contract";
import { presenceIds, type PlannedShift, type Punch } from "@turnos/core";
import type { AuthUser, BusinessRow, InsertResult, Range, Store } from "./store";

export interface MemoryData {
  businesses: BusinessRow[];
  users: (AuthUser & { tokenHash?: string; pinHash?: string; active: boolean })[];
  sessions?: { tokenHash: string; userId: string; expiresAt: number }[];
  holidays: { businessId: string; date: string }[];
  templates: (ShiftTemplate & { businessId: string })[];
  workplaces: (Workplace & { businessId: string })[];
  daysOff: DayOff[];
  shifts: (PlannedShift & { status: "DRAFT" | "PUBLISHED" | "CANCELLED" })[];
  punches: (Punch & { receivedAt: number; geo?: PunchGeo })[];
  shiftChanges?: (ShiftChange & { seen: boolean })[];
}

/** Store en memoria para tests y para correr la API sin Postgres. No persiste nada. */
export function memoryStore(data: MemoryData): Store & { data: MemoryData } {
  const userIds = (businessId: string) =>
    new Set(data.users.filter((u) => u.businessId === businessId).map((u) => u.id));
  const inRange = (t: number, r: Range) => t >= r.from && t < r.to;
  const byStart = <T extends { start: number }>(a: T, b: T) => a.start - b.start;

  const changes = (data.shiftChanges ??= []);

  const sessions = (data.sessions ??= []);

  return {
    data,
    async findStaffByName(name) {
      return data.users
        .filter((u) => u.active && u.role === "EMPLOYEE" && u.pinHash && u.name.toLowerCase() === name.toLowerCase())
        .map((u) => ({ id: u.id, pinHash: u.pinHash! }));
    },
    async createSession(userId, tokenHash, expiresAt) {
      sessions.push({ tokenHash, userId, expiresAt });
    },
    async deleteSession(tokenHash) {
      const i = sessions.findIndex((s) => s.tokenHash === tokenHash);
      if (i >= 0) sessions.splice(i, 1);
    },
    async findUserByTokenHash(hash, at) {
      const session = sessions.find((s) => s.tokenHash === hash && s.expiresAt > at);
      const u = data.users.find((x) => (x.tokenHash === hash || x.id === session?.userId) && x.active);
      return u ? { id: u.id, businessId: u.businessId, name: u.name, role: u.role } : null;
    },
    async getBusiness(id) {
      return data.businesses.find((b) => b.id === id) ?? null;
    },
    async listHolidays(businessId, month) {
      return data.holidays.filter((h) => h.businessId === businessId && h.date.startsWith(`${month}-`)).map((h) => h.date);
    },
    async listActiveUsers(businessId) {
      return data.users.filter((u) => u.businessId === businessId && u.active).map((u) => ({ id: u.id, name: u.name }));
    },
    async listPunches(businessId, range, userId) {
      const ids = userIds(businessId);
      return data.punches
        .filter((p) => ids.has(p.employeeId) && (!userId || p.employeeId === userId) && inRange(p.at, range))
        .sort((a, b) => a.at - b.at)
        .map(({ id, employeeId, type, at, geo }) => ({ id, employeeId, type, at, ...(geo && { geo }) }));
    },
    async listPublishedShifts(businessId, range, userId) {
      const ids = userIds(businessId);
      return data.shifts
        .filter(
          (s) =>
            s.status === "PUBLISHED" && ids.has(s.employeeId) && (!userId || s.employeeId === userId) && inRange(s.start, range),
        )
        .sort(byStart)
        .map(({ id, employeeId, start, end }) => ({ id, employeeId, start, end }));
    },
    async insertPunch(punch, receivedAt, geo): Promise<InsertResult> {
      const existing = data.punches.find((p) => p.id === punch.id);
      if (existing) return existing.employeeId === punch.employeeId ? "duplicate" : "conflict";
      const { id, employeeId, type, at } = punch;
      data.punches.push({ id, employeeId, type, at, receivedAt, ...(geo && { geo }) });
      return "created";
    },
    async listDaysOff(businessId, from, to, userId) {
      const ids = userIds(businessId);
      return data.daysOff
        .filter((d) => ids.has(d.employeeId) && (!userId || d.employeeId === userId) && d.date >= from && d.date <= to)
        .sort((a, b) => a.date.localeCompare(b.date));
    },
    async listWorkplaces(businessId) {
      return data.workplaces
        .filter((w) => w.businessId === businessId)
        .map(({ id, name, lat, lng, radiusM }) => ({ id, name, lat, lng, radiusM }));
    },
    async saveWorkplace(businessId, input) {
      const existing = data.workplaces.find((w) => w.businessId === businessId);
      if (existing) {
        Object.assign(existing, input);
        return { id: existing.id, ...input };
      }
      const created = { id: randomUUID(), businessId, ...input };
      data.workplaces.push(created);
      return { id: created.id, ...input };
    },
    async listTemplates(businessId) {
      return data.templates
        .filter((t) => t.businessId === businessId)
        .sort((a, b) => a.startMin - b.startMin)
        .map(({ id, name, startMin, endMin }) => ({ id, name, startMin, endMin }));
    },
    async listShifts(businessId, range) {
      const ids = userIds(businessId);
      return data.shifts
        .filter((s) => s.status !== "CANCELLED" && ids.has(s.employeeId) && inRange(s.start, range))
        .sort(byStart)
        .map(({ id, employeeId, start, end, status }) => ({
          id,
          employeeId,
          start,
          end,
          status: status as "DRAFT" | "PUBLISHED",
        }));
    },
    async createShifts(shifts) {
      const created = shifts.map((s) => ({ id: randomUUID(), ...s, status: "DRAFT" as const }));
      data.shifts.push(...created);
      return created;
    },
    async removeShift(businessId, id) {
      const i = data.shifts.findIndex((s) => s.id === id && userIds(businessId).has(s.employeeId));
      const s = data.shifts[i];
      if (!s || s.status === "CANCELLED") return "not_found";
      if (s.status === "DRAFT") {
        data.shifts.splice(i, 1);
        return "deleted";
      }
      s.status = "CANCELLED";
      return "cancelled";
    },
    async publishShifts(businessId, range) {
      const ids = userIds(businessId);
      let n = 0;
      for (const s of data.shifts) {
        if (s.status === "DRAFT" && ids.has(s.employeeId) && inRange(s.start, range)) {
          s.status = "PUBLISHED";
          n++;
        }
      }
      return n;
    },
    async findOwnShift(userId, shiftId) {
      const s = data.shifts.find((x) => x.id === shiftId && x.employeeId === userId && x.status === "PUBLISHED");
      return s ? { id: s.id, employeeId: s.employeeId, start: s.start, end: s.end } : null;
    },
    async changeShift(before, start, end, at) {
      const s = data.shifts.find((x) => x.id === before.id);
      if (!s) return;
      Object.assign(s, { start, end });
      changes.push({
        id: randomUUID(),
        kind: "CHANGE",
        employeeId: s.employeeId,
        employeeName: data.users.find((u) => u.id === s.employeeId)?.name ?? "",
        oldStart: before.start,
        oldEnd: before.end,
        newStart: start,
        newEnd: end,
        createdAt: at,
        seen: false,
      });
    },
    async declarePresence(shift, at) {
      const ids = presenceIds(shift.id);
      if (data.punches.some((p) => p.id === ids.in)) return false;
      const base = { employeeId: shift.employeeId, receivedAt: at };
      data.punches.push({ ...base, id: ids.in, type: "IN", at: shift.start }, { ...base, id: ids.out, type: "OUT", at: shift.end });
      changes.push({
        id: randomUUID(),
        kind: "PRESENT",
        employeeId: shift.employeeId,
        employeeName: data.users.find((u) => u.id === shift.employeeId)?.name ?? "",
        oldStart: shift.start,
        oldEnd: shift.end,
        newStart: shift.start,
        newEnd: shift.end,
        createdAt: at,
        seen: false,
      });
      return true;
    },
    async listShiftChanges(businessId) {
      const ids = userIds(businessId);
      return changes.filter((c) => !c.seen && ids.has(c.employeeId)).map(({ seen: _seen, ...c }) => c);
    },
    async markShiftChangesSeen(businessId, ids) {
      const users = userIds(businessId);
      for (const c of changes) if (users.has(c.employeeId) && ids.includes(c.id)) c.seen = true;
    },
  };
}
