import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { isRateLimited, getIp } from "@/lib/rate-limit";
import { hashToken } from "@/lib/tokens";
import { leerJson, errorPassword } from "@/lib/api-input";

export async function POST(req: Request) {
  if (isRateLimited(`reset:${getIp(req)}`, { max: 10, windowMs: 15 * 60 * 1000 })) {
    return NextResponse.json({ error: "Demasiados intentos. Intenta en 15 minutos." }, { status: 429 });
  }

  try {
    const body = await leerJson(req);
    const token = body?.token;
    const password = body?.password;

    if (typeof token !== "string" || !/^[0-9a-f]{64}$/.test(token) || typeof password !== "string") {
      return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
    }
    const errPwd = errorPassword(password);
    if (errPwd) return NextResponse.json({ error: errPwd }, { status: 400 });

    // En la base solo está el hash del token.
    const tokenHash = hashToken(token);
    const record = await prisma.passwordResetToken.findUnique({ where: { token: tokenHash } });
    if (!record || record.expires < new Date()) {
      return NextResponse.json(
        { error: "El enlace expiró o no es válido. Solicita uno nuevo." },
        { status: 400 }
      );
    }

    const hashed = await bcrypt.hash(password, 12);
    await prisma.$transaction([
      prisma.user.update({
        where: { email: record.email },
        // passwordChangedAt invalida todas las sesiones abiertas (ver callback jwt en auth.ts).
        data:  { password: hashed, passwordChangedAt: new Date() },
      }),
      // Se borran todos los enlaces pendientes de esa cuenta, no solo el usado.
      prisma.passwordResetToken.deleteMany({ where: { email: record.email } }),
    ]);

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[reset-password]", err);
    return NextResponse.json({ error: "Error interno del servidor" }, { status: 500 });
  }
}
