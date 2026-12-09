import type { NextConfig } from "next";

const imageHostname = process.env.IMAGE_HOSTNAME ?? "**.mediofertas.co";

const isDev = process.env.NODE_ENV !== "production";
const UMAMI = "https://umami.mediofertas.co";

/**
 * Content-Security-Policy por lista de orígenes.
 *
 * Por qué 'unsafe-inline' en script-src y no nonces: Next solo puede poner nonce a
 * sus scripts inline si cada página se renderiza por petición, lo que desactivaría
 * el ISR/caché estática de todo el sitio. Con esta política un XSS aún podría
 * ejecutar JS inline, pero no cargar scripts de otros dominios, ni enviar datos a
 * servidores ajenos por fetch/XHR/websocket, ni desviar formularios, ni cambiar
 * <base>, ni incrustar el sitio en un iframe.
 */
function buildCsp(): string {
  const directives: Record<string, string[]> = {
    "default-src":     ["'self'"],
    // 'unsafe-eval' solo en desarrollo: lo necesita el hot reload de Next/Turbopack.
    "script-src":      ["'self'", "'unsafe-inline'", UMAMI, ...(isDev ? ["'unsafe-eval'"] : [])],
    "style-src":       ["'self'", "'unsafe-inline'"],
    // https: por las fotos de perfil de Google y las imágenes de producto externas.
    "img-src":         ["'self'", "data:", "blob:", "https:"],
    "font-src":        ["'self'", "data:"],
    // Umami envía las visitas a su propio dominio. En desarrollo, websocket del hot reload.
    "connect-src":     ["'self'", UMAMI, ...(isDev ? ["ws:", "wss:"] : [])],
    "frame-src":       ["'none'"],
    "worker-src":      ["'self'", "blob:"],
    "manifest-src":    ["'self'"],
    "object-src":      ["'none'"],
    "base-uri":        ["'self'"],
    // El login con Google hace POST a /api/auth/signin/google, que redirige a Google;
    // Chrome aplica form-action también a esa redirección.
    "form-action":     ["'self'", "https://accounts.google.com"],
    "frame-ancestors": ["'none'"],
  };
  const csp = Object.entries(directives).map(([k, v]) => `${k} ${v.join(" ")}`);
  if (!isDev) csp.push("upgrade-insecure-requests");
  return csp.join("; ");
}

const securityHeaders = [
  { key: "X-Content-Type-Options",  value: "nosniff" },
  { key: "X-Frame-Options",         value: "DENY" },
  // X-XSS-Protection: 0 — el filtro XSS antiguo de los navegadores está retirado y podía
  // usarse para provocar fugas de información; la protección real la da la CSP.
  { key: "X-XSS-Protection",        value: "0" },
  { key: "Referrer-Policy",         value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy",      value: "camera=(), microphone=(), geolocation=()" },
  // HTTPS obligatorio 1 año. Sin includeSubDomains/preload para no afectar a otros subdominios.
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
  { key: "Content-Security-Policy", value: buildCsp() },
];

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
  compress: false, // compresión delegada a Traefik (brotli + gzip)
  // Páginas ISR: una caché compartida puede servir la versión vieja como máximo
  // 1 día mientras se regenera (el valor por defecto de Next es 1 año).
  expireTime: 86400,
  allowedDevOrigins: ["192.168.1.200"],
  serverExternalPackages: ["@prisma/client", "@prisma/adapter-pg", "@prisma/adapter-utils"],
  images: {
    remotePatterns: [
      { protocol: "https", hostname: imageHostname },
      { protocol: "https", hostname: "images.unsplash.com" },
    ],
  },
};

export default nextConfig;
