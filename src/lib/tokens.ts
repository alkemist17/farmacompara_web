import crypto from "crypto";

// Los tokens de verificación de correo y de restablecimiento de contraseña se
// envían en claro por correo, pero en la base solo se guarda su SHA-256. Así,
// quien lea la tabla (backup filtrado, acceso de solo lectura…) no puede usarlos.
// SHA-256 sin sal basta: el token tiene 256 bits aleatorios, no se puede adivinar.

export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

/** Devuelve el token para el correo y su hash para la base. */
export function generarToken(): { token: string; hash: string } {
  const token = crypto.randomBytes(32).toString("hex");
  return { token, hash: hashToken(token) };
}

/** Comparación en tiempo constante de dos secretos de texto. */
export function secretosIguales(a: string, b: string): boolean {
  // Se comparan los hashes para que ambos buffers midan lo mismo
  // (timingSafeEqual exige igual longitud y la longitud no se filtra).
  return crypto.timingSafeEqual(
    crypto.createHash("sha256").update(a).digest(),
    crypto.createHash("sha256").update(b).digest(),
  );
}
