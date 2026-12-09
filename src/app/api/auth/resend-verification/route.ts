import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { sendVerificationEmail } from "@/lib/email";
import { isRateLimited, getIp } from "@/lib/rate-limit";
import { generarToken } from "@/lib/tokens";
import { leerJson, emailValido } from "@/lib/api-input";

export async function POST(req: Request) {
  if (isRateLimited(`resend:${getIp(req)}`, { max: 3, windowMs: 15 * 60 * 1000 })) {
    return NextResponse.json({ error: "Demasiados intentos. Intenta en 15 minutos." }, { status: 429 });
  }

  try {
    const body = await leerJson(req);
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!emailValido(email)) {
      return NextResponse.json({ error: "Email requerido" }, { status: 400 });
    }

    // Límite por correo: evita bombardear un buzón ajeno desde muchas IPs.
    // Misma respuesta que el caso normal para no revelar si la cuenta existe.
    if (isRateLimited(`resend-email:${email}`, { max: 3, windowMs: 60 * 60 * 1000 })) {
      return NextResponse.json({ ok: true });
    }

    const user = await prisma.user.findUnique({ where: { email } });

    // Si el usuario no existe o ya está verificado, devolver ok igualmente
    if (user && !user.emailVerified) {
      await prisma.emailVerificationToken.deleteMany({ where: { email: user.email } });

      const { token, hash } = generarToken();
      const expires = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 horas

      await prisma.emailVerificationToken.create({ data: { email: user.email, token: hash, expires } });
      await sendVerificationEmail(user.email, token);
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[resend-verification]", err);
    return NextResponse.json({ error: "Error interno del servidor" }, { status: 500 });
  }
}
