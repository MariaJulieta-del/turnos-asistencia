import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { AppShell } from "../components/AppShell";
import { login } from "../lib/api";

/** Staff entra con su nombre y su PIN. */
export function LoginView() {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      navigate(`/e/${await login(name, pin)}`, { replace: true });
    } catch (err) {
      setError((err as Error).message);
      setPin("");
      setBusy(false);
    }
  }

  return (
    <AppShell>
      <header className="page-head">
        <h1>Ingreso de Staff</h1>
      </header>
      <form className="card form" onSubmit={submit}>
        <div className="field">
          <label htmlFor="lg-name">Nombre</label>
          <input id="lg-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="username" required />
        </div>
        <div className="field">
          <label htmlFor="lg-pin">PIN</label>
          <input
            id="lg-pin"
            type="password"
            inputMode="numeric"
            pattern="[0-9]{4,6}"
            maxLength={6}
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            autoComplete="current-password"
            required
          />
        </div>
        {error && (
          <p className="callout warn small" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="btn primary" disabled={busy}>
          Entrar
        </button>
      </form>
    </AppShell>
  );
}
