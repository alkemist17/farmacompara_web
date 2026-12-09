import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { leerJson, enteroPositivo } from "@/lib/api-input";

const TIPOS_VALIDOS = new Set(["cualquier_bajada", "precio_objetivo"]);
// Tope razonable para un precio en COP (100 millones).
const PRECIO_MAX = 100_000_000;

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ alerta: null });

  const productoId = enteroPositivo(req.nextUrl.searchParams.get("productoId"));
  if (!productoId) return NextResponse.json({ error: "productoId requerido" }, { status: 400 });

  const alerta = await prisma.alertas_precio.findUnique({
    where: { usuario_id_producto_id: { usuario_id: session.user.id, producto_id: productoId } },
    select: { tipo: true, precio_objetivo: true, activa: true },
  });

  return NextResponse.json({
    alerta: alerta
      ? { tipo: alerta.tipo, precio_objetivo: alerta.precio_objetivo?.toNumber() ?? null, activa: alerta.activa }
      : null,
  });
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "No autenticado" }, { status: 401 });

  const body = await leerJson(req);
  if (!body) return NextResponse.json({ error: "Petición inválida" }, { status: 400 });

  const productoId = enteroPositivo(body.productoId);
  if (!productoId) return NextResponse.json({ error: "productoId requerido" }, { status: 400 });

  const tipo = body.tipo ?? "cualquier_bajada";
  if (typeof tipo !== "string" || !TIPOS_VALIDOS.has(tipo)) {
    return NextResponse.json({ error: "Tipo de alerta inválido" }, { status: 400 });
  }

  let precioObjetivo: number | null = null;
  if (tipo === "precio_objetivo") {
    const n = Number(body.precioObjetivo);
    if (!Number.isFinite(n) || n <= 0 || n > PRECIO_MAX) {
      return NextResponse.json({ error: "Precio objetivo requerido" }, { status: 400 });
    }
    precioObjetivo = Math.round(n * 100) / 100;
  }

  try {
    const alerta = await prisma.alertas_precio.upsert({
      where: { usuario_id_producto_id: { usuario_id: session.user.id, producto_id: productoId } },
      create: {
        usuario_id: session.user.id,
        producto_id: productoId,
        tipo,
        precio_objetivo: precioObjetivo,
        activa: true,
      },
      update: {
        tipo,
        precio_objetivo: precioObjetivo,
        activa: true,
      },
      select: { tipo: true, precio_objetivo: true, activa: true },
    });

    return NextResponse.json({
      alerta: { tipo: alerta.tipo, precio_objetivo: alerta.precio_objetivo?.toNumber() ?? null, activa: alerta.activa },
    });
  } catch (err) {
    // Producto inexistente (FK) u otro error de base: sin detalles al cliente.
    console.error("[/api/alertas-precio]", err);
    return NextResponse.json({ error: "No se pudo guardar la alerta" }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "No autenticado" }, { status: 401 });

  const body = await leerJson(req);
  const productoId = enteroPositivo(body?.productoId);
  if (!productoId) return NextResponse.json({ error: "productoId requerido" }, { status: 400 });

  await prisma.alertas_precio.deleteMany({
    where: { usuario_id: session.user.id, producto_id: productoId },
  });

  return NextResponse.json({ ok: true });
}
