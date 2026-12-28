/**
 * Recuerda en este dispositivo el enlace personal con el que se entró, para mostrar "Entrar" en el inicio.
 * El enlace funciona como una contraseña: usarlo solo en un dispositivo propio.
 */
export type LinkRole = "staff" | "admin";

const key = (role: LinkRole) => `turnos.enlace.${role}`;

export function saveLink(role: LinkRole, token: string): void {
  try {
    localStorage.setItem(key(role), token);
  } catch {
    // Sin almacenamiento (modo privado): se sigue entrando por el enlace.
  }
}

export function savedLink(role: LinkRole): string | null {
  try {
    return localStorage.getItem(key(role));
  } catch {
    return null;
  }
}
