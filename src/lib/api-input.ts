// Validación mínima de entradas para las rutas /api.

/** Lee el cuerpo JSON. Devuelve null si no es JSON o no es un objeto. */
export async function leerJson(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await req.json();
    return body && typeof body === "object" && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** Entero positivo dentro del rango de un INTEGER de Postgres, o null. */
export function enteroPositivo(v: unknown): number | null {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isInteger(n) && n > 0 && n <= 2_147_483_647 ? n : null;
}

export const MAX_EMAIL = 254;
// bcrypt solo usa los primeros 72 bytes: lo que pase de ahí se ignoraría en silencio.
export const MIN_PASSWORD = 8;
export const MAX_PASSWORD_BYTES = 72;

export function emailValido(v: unknown): v is string {
  return typeof v === "string"
    && v.length <= MAX_EMAIL
    && /^[^\s@<>"(),;:]+@[^\s@<>"(),;:]+\.[^\s@<>"(),;:]+$/.test(v);
}

/** Mensaje de error si la contraseña no es válida; null si lo es. */
export function errorPassword(v: unknown): string | null {
  if (typeof v !== "string" || v.length < MIN_PASSWORD) {
    return `La contraseña debe tener al menos ${MIN_PASSWORD} caracteres`;
  }
  if (new TextEncoder().encode(v).length > MAX_PASSWORD_BYTES) {
    return `La contraseña es demasiado larga (máximo ${MAX_PASSWORD_BYTES} caracteres)`;
  }
  return null;
}
