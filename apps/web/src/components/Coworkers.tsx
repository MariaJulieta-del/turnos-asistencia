import { Users } from "lucide-react";
import type { CoworkerShift } from "@turnos/contract";
import { overlapsAny } from "@turnos/core";
import { formatSpan } from "../lib/format";

/** Con quién coincido en los turnos dados (los míos de un día). */
export function Coworkers({ mine, others, tz }: { mine: { start: number; end: number }[]; others: CoworkerShift[]; tz: number }) {
  if (mine.length === 0) return null;
  const byName = new Map<string, string[]>();
  for (const s of others.filter((o) => overlapsAny(o, mine)).sort((a, b) => a.start - b.start)) {
    byName.set(s.name, [...(byName.get(s.name) ?? []), formatSpan(s.start, s.end, tz)]);
  }
  return (
    <p className="small">
      <Users size={16} aria-hidden="true" />{" "}
      {byName.size === 0 ? (
        "No compartís este turno con nadie."
      ) : (
        <>
          Compartís turno con{" "}
          {[...byName].map(([name, spans], i) => (
            <span key={name}>
              {i > 0 && "; "}
              <strong>{name}</strong> ({spans.join(" y ")})
            </span>
          ))}
          .
        </>
      )}
    </p>
  );
}
