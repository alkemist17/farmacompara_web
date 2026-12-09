// Sliding-window rate limiter en memoria.
// Válido para un solo proceso (no distribuido); suficiente para staging/producción single-instance.

const store = new Map<string, number[]>();

// Tope de claves en memoria: sin él, un atacante que varíe la clave (IP, correo…)
// haría crecer el Map sin límite hasta agotar la memoria del proceso.
const MAX_KEYS = 50_000;
// La ventana más larga que se usa en la app (1 h). Lo que sea más viejo ya no cuenta.
const MAX_WINDOW_MS = 60 * 60 * 1000;
const SWEEP_EVERY_MS = 60 * 1000;
let lastSweep = 0;

function sweep(now: number): void {
  const cutoff = now - MAX_WINDOW_MS;
  for (const [key, hits] of store) {
    if (hits.length === 0 || hits[hits.length - 1] <= cutoff) store.delete(key);
  }
  // Si sigue lleno (ataque en curso), descartar las claves más antiguas:
  // un Map itera en orden de inserción.
  if (store.size > MAX_KEYS) {
    let excess = store.size - MAX_KEYS;
    for (const key of store.keys()) {
      if (excess-- <= 0) break;
      store.delete(key);
    }
  }
}

export function isRateLimited(
  key: string,
  { max, windowMs }: { max: number; windowMs: number }
): boolean {
  const now = Date.now();
  if (now - lastSweep > SWEEP_EVERY_MS || store.size > MAX_KEYS) {
    lastSweep = now;
    sweep(now);
  }

  const cutoff = now - windowMs;
  const hits = (store.get(key) ?? []).filter((t) => t > cutoff);

  if (hits.length >= max) {
    store.set(key, hits);
    return true;
  }

  hits.push(now);
  // delete + set: la clave pasa al final del orden de inserción (la más reciente).
  store.delete(key);
  store.set(key, hits);
  return false;
}

/**
 * IP real del cliente.
 *
 * El tráfico entra por Cloudflare Tunnel → Traefik → Next. Cloudflare AÑADE la IP
 * real al final de X-Forwarded-For sin borrar lo que mandó el cliente, así que el
 * primer valor de esa cabecera lo controla el atacante. CF-Connecting-IP lo fija
 * Cloudflare con la IP que abrió la conexión y no se puede falsificar a través del túnel.
 *
 * Sin Cloudflare (acceso directo a Traefik en la LAN o desarrollo local) se usa el
 * último valor de X-Forwarded-For, que es el que añadió el último proxy.
 */
export function getIp(req: Request): string {
  const cf = req.headers.get("cf-connecting-ip")?.trim();
  if (cf) return cf;

  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const parts = xff.split(",").map((p) => p.trim()).filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }

  return req.headers.get("x-real-ip")?.trim() || "unknown";
}
