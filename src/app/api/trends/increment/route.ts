import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isRateLimited, getIp } from "@/lib/rate-limit";
import { leerJson, enteroPositivo } from "@/lib/api-input";

// Cuenta visitas a fichas para el orden "popular". Es público, así que sin límites
// cualquiera podría inflar un producto con un bucle de peticiones. Dos frenos:
// - una visita por IP y producto por hora (recargar la ficha no suma);
// - como mucho 100 productos distintos por IP y hora.
export async function POST(req: NextRequest) {
  try {
    const body = await leerJson(req);
    const producto_id = enteroPositivo(body?.producto_id);
    if (producto_id === null) return new NextResponse(null, { status: 204 });

    const ip = getIp(req);
    if (isRateLimited(`trends:${ip}`, { max: 100, windowMs: 60 * 60 * 1000 })) {
      return new NextResponse(null, { status: 204 });
    }
    // Ventana de 1 h (la máxima que retiene el limitador) con un solo hit:
    // dentro de esa hora la misma IP no vuelve a sumar en el mismo producto.
    if (isRateLimited(`trends:${ip}:${producto_id}`, { max: 1, windowMs: 60 * 60 * 1000 })) {
      return new NextResponse(null, { status: 204 });
    }

    await prisma.$executeRaw`
      INSERT INTO product_trends (producto_id, semana, clics)
      VALUES (${producto_id}, date_trunc('week', NOW())::date, 1)
      ON CONFLICT (producto_id, semana)
      DO UPDATE SET clics = product_trends.clics + 1`;
  } catch {
    // Nunca fallar al cliente — el tracking es secundario
  }

  return new NextResponse(null, { status: 204 });
}
