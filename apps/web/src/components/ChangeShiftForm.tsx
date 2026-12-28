import { useState, type FormEvent } from "react";
import type { ChangeShiftInput } from "@turnos/contract";
import type { PlannedShift } from "@turnos/core";
import { formatTime, parseHM } from "../lib/format";

interface Props {
  shift: PlannedShift;
  tz: number;
  onCancel: () => void;
  onSave: (input: ChangeShiftInput) => Promise<void>;
}

/** Staff cambia la hora de entrada y salida de un turno. */
export function ChangeShiftForm({ shift, tz, onCancel, onSave }: Props) {
  const [start, setStart] = useState(() => formatTime(shift.start, tz));
  const [end, setEnd] = useState(() => formatTime(shift.end, tz));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const startMin = parseHM(start);
    const endMin = parseHM(end);
    if (startMin === null || endMin === null) {
      setError("Completá la hora de entrada y de salida.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave({ startMin, endMin });
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  return (
    <form className="form" onSubmit={submit} noValidate>
      <div className="field">
        <label htmlFor="cs-start">Entrada</label>
        <input id="cs-start" type="time" value={start} onChange={(e) => setStart(e.target.value)} required />
      </div>
      <div className="field">
        <label htmlFor="cs-end">Salida</label>
        <input id="cs-end" type="time" value={end} onChange={(e) => setEnd(e.target.value)} required />
      </div>
      <p className="muted small">Admin recibe un aviso con el horario anterior y el nuevo.</p>
      {error && (
        <p className="callout warn small" role="alert">
          {error}
        </p>
      )}
      <div className="modal-actions">
        <button type="button" className="btn ghost" onClick={onCancel}>
          Cancelar
        </button>
        <button type="submit" className="btn primary" disabled={saving}>
          Guardar cambio
        </button>
      </div>
    </form>
  );
}
