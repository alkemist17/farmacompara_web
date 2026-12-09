import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { leerJson, enteroPositivo } from "@/lib/api-input";

// GET /api/favoritos?productoId=X → { favorito: boolean }
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ favorito: false });

  const productoId = enteroPositivo(req.nextUrl.searchParams.get("productoId"));
  if (!productoId) return NextResponse.json({ favorito: false });

  const existe = await prisma.favoritos.findUnique({
    where: { usuario_id_producto_id: { usuario_id: session.user.id, producto_id: productoId } },
    select: { id: true },
  });

  return NextResponse.json({ favorito: existe !== null });
}

// POST /api/favoritos { productoId } → { favorito: true }
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "No autenticado" }, { status: 401 });

  const productoId = enteroPositivo((await leerJson(req))?.productoId);
  if (!productoId) {
    return NextResponse.json({ error: "productoId inválido" }, { status: 400 });
  }

  try {
    await prisma.favoritos.upsert({
      where: { usuario_id_producto_id: { usuario_id: session.user.id, producto_id: productoId } },
      create: { usuario_id: session.user.id, producto_id: productoId },
      update: {},
    });
  } catch (err) {
    // Producto inexistente (FK) u otro error de base: sin detalles al cliente.
    console.error("[/api/favoritos]", err);
    return NextResponse.json({ error: "No se pudo guardar el favorito" }, { status: 400 });
  }

  return NextResponse.json({ favorito: true });
}

// DELETE /api/favoritos { productoId } → { favorito: false }
export async function DELETE(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "No autenticado" }, { status: 401 });

  const productoId = enteroPositivo((await leerJson(req))?.productoId);
  if (!productoId) {
    return NextResponse.json({ error: "productoId inválido" }, { status: 400 });
  }

  await prisma.favoritos.deleteMany({
    where: { usuario_id: session.user.id, producto_id: productoId },
  });

  return NextResponse.json({ favorito: false });
}
