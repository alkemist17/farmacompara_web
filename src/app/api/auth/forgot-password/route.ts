import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { sendPasswordResetEmail } from "@/lib/email";
import { isRateLimited, getIp } from "@/lib/rate-limit";
import { generarToken } from "@/lib/tokens";
import { leerJson, emailValido } from "@/lib/api-input";

export async function POST(req: Request) {
  if (isRateLimited(`forgot:${getIp(req)}`, { max: 3, windowMs: 15 * 60 * 1000 })) {
    return NextResponse.json({ error: "Demasiados intentos. Intenta en 15 minutos." }, { status: 429 });
  }

  try {
    const body = await leerJson(req);
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!emailValido(email)) {
      return NextResponse.json({ error: "Email requerido" }, { status: 400 });
    }

    // Límite por correo (además de por IP): sin respuesta distinta, para no revelar nada.
    if (isRateLimited(`forgot-email:${email}`, { max: 3, windowMs: 60 * 60 * 1000 })) {
      return NextResponse.json({ ok: true });
    }

    const user = await prisma.user.findUnique({ where: { email } });

    if (user) {
      await prisma.passwordResetToken.deleteMany({ where: { email: user.email } });

      const { token, hash } = generarToken();
      const expires = new Date(Date.now() + 60 * 60 * 1000); // 1 hora

      // En la base solo se guarda el hash; el token en claro solo viaja en el correo.
      await prisma.passwordResetToken.create({ data: { email: user.email, token: hash, expires } });
      await sendPasswordResetEmail(user.email, token);
    }

    // Siempre el mismo mensaje: no revelar si el email existe
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[forgot-password]", err);
    return NextResponse.json({ error: "Error interno del servidor" }, { status: 500 });
  }
}
