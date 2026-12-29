import type {
  DayOff,
  Employee,
  ShiftChange,
  PunchGeo,
  PunchRecord,
  ScheduledShift,
  ShiftTemplate,
  Workplace,
  WorkplaceInput,
} from "@turnos/contract";
import type { PlannedShift, Punch } from "@turnos/core";

/** Acceso a datos. La API habla solo con esta interfaz: Prisma en producción, memoria en tests y demo. */

export type Role = "OWNER" | "MANAGER" | "EMPLOYEE";

export interface AuthUser {
  id: string;
  businessId: string;
  name: string;
  role: Role;
}

export interface BusinessRow {
  id: string;
  timezone: string;
  nightStartMin: number;
  nightEndMin: number;
  dailyNormalMin: number;
  minRestMin: number;
  graceMin: number;
}

/** Rango de instantes [from, to) en epoch ms. */
export interface Range {
  from: number;
  to: number;
}

export type InsertResult = "created" | "duplicate" | "conflict";

export interface Store {
  /** Usuario activo dueño del token (guardado hasheado). */
  findUserByTokenHash(hash: string, at: number): Promise<AuthUser | null>;
  /** Staff activo con PIN y ese nombre (sin distinguir mayúsculas). */
  findStaffByName(name: string): Promise<{ id: string; pinHash: string }[]>;
  createSession(userId: string, tokenHash: string, expiresAt: number): Promise<void>;
  deleteSession(tokenHash: string): Promise<void>;
  getBusiness(id: string): Promise<BusinessRow | null>;
  /** Fechas "YYYY-MM-DD" de feriados del mes "YYYY-MM". */
  listHolidays(businessId: string, month: string): Promise<string[]>;
  listActiveUsers(businessId: string): Promise<Employee[]>;
  listPunches(businessId: string, range: Range, userId?: string): Promise<PunchRecord[]>;
  listPublishedShifts(businessId: string, range: Range, userId?: string): Promise<PlannedShift[]>;
  /**
   * Idempotente por clientEventId (`punch.id`): si ya existe del mismo usuario es "duplicate";
   * si existe de otro usuario, "conflict". Nunca pisa una marca guardada.
   * `geo`: resultado de la geovalla (null si el comercio no tiene local). Nunca se guardan coordenadas.
   */
  insertPunch(punch: Punch, receivedAt: number, geo: PunchGeo | null): Promise<InsertResult>;

  /** Días libres entre dos fechas locales (inclusive). Con `userId`, solo los de esa persona. */
  listDaysOff(businessId: string, from: string, to: string, userId?: string): Promise<DayOff[]>;

  // ---------- Ubicación ----------
  /** Locales con geovalla configurada. */
  listWorkplaces(businessId: string): Promise<Workplace[]>;
  /** MVP: un local por comercio. Crea o actualiza el primero. */
  saveWorkplace(businessId: string, input: WorkplaceInput): Promise<Workplace>;

  // ---------- Horarios ----------
  listTemplates(businessId: string): Promise<ShiftTemplate[]>;
  /** Borradores y publicados (no cancelados) que empiezan en el rango. */
  listShifts(businessId: string, range: Range): Promise<ScheduledShift[]>;
  /** Crea turnos en borrador (todos o ninguno). */
  createShifts(shifts: { employeeId: string; start: number; end: number }[]): Promise<ScheduledShift[]>;
  /**
   * Un borrador se borra. Uno publicado se cancela (queda el registro de que existió).
   * "not_found" si no existe o es de otro comercio.
   */
  removeShift(businessId: string, id: string): Promise<"deleted" | "cancelled" | "not_found">;
  /** Publica los borradores del rango. Devuelve cuántos. */
  publishShifts(businessId: string, range: Range): Promise<number>;

  // ---------- Cambios de horario ----------
  /** Turno publicado de esa persona, o null. */
  findOwnShift(userId: string, shiftId: string): Promise<PlannedShift | null>;
  /** Mueve el turno y deja el aviso para Admin (las dos cosas o ninguna). */
  changeShift(before: PlannedShift, start: number, end: number, at: number): Promise<void>;
  /** Guarda entrada y salida del turno como marcas manuales y deja el aviso. false si ya estaba declarado. */
  declarePresence(shift: PlannedShift, at: number): Promise<boolean>;
  /** Cambios que Admin todavía no vio, del más viejo al más nuevo. */
  listShiftChanges(businessId: string): Promise<ShiftChange[]>;
  markShiftChangesSeen(businessId: string, ids: string[], at: number): Promise<void>;
}
