import { useCallback, useEffect, useRef, useState } from "react";
import { Bell } from "lucide-react";
import type { ShiftChange } from "@turnos/contract";
import { fetchShiftChanges, markShiftChangesSeen } from "../../lib/api";
import { formatLongDate, formatSpan } from "../../lib/format";
import { localDateKey } from "@turnos/core";

const EVERY_MS = 15_000;
const TZ = -180; // Argentina no usa horario de verano.

/** Avisos para Admin de los horarios que cambió el Staff. Se consultan solos mientras el panel está abierto. */
export function ShiftChangeNotices({ token, onNew }: { token: string; onNew: () => void }) {
  const [changes, setChanges] = useState<ShiftChange[]>([]);
  const known = useRef<Set<string> | null>(null);

  const load = useCallback(async () => {
    try {
      const list = await fetchShiftChanges(token);
      // Si llegó uno nuevo con el panel abierto, se recarga el calendario.
      if (known.current && list.some((c) => !known.current!.has(c.id))) onNew();
      known.current = new Set(list.map((c) => c.id));
      setChanges(list);
    } catch {
      // Sin conexión: se vuelve a intentar en la próxima vuelta.
    }
  }, [token, onNew]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(load, EVERY_MS);
    window.addEventListener("focus", load);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", load);
    };
  }, [load]);

  async function seen() {
    await markShiftChangesSeen(token, changes.map((c) => c.id));
    await load();
  }

  return (
    <div role="status" aria-live="polite">
      {changes.length > 0 && (
        <section className="callout warn">
          <p>
            <Bell size={16} aria-hidden="true" />{" "}
            <strong>{changes.length === 1 ? "1 aviso" : `${changes.length} avisos`}</strong>
          </p>
          <ul className="tip-list small">
            {changes.map((c) => (
              <li key={c.id}>
                {c.employeeName}, {formatLongDate(localDateKey(c.newStart, TZ))}:{" "}
                {c.kind === "PRESENT" ? (
                  <strong>presente, {formatSpan(c.newStart, c.newEnd, TZ)}</strong>
                ) : (
                  <>
                    cambió de {formatSpan(c.oldStart, c.oldEnd, TZ)} a{" "}
                    <strong>{formatSpan(c.newStart, c.newEnd, TZ)}</strong>
                  </>
                )}
              </li>
            ))}
          </ul>
          <button type="button" className="btn" onClick={seen}>
            Visto
          </button>
        </section>
      )}
    </div>
  );
}
