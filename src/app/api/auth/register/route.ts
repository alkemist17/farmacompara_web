import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { sendVerificationEmail, sendAccountExistsEmail } from "@/lib/email";
import { isRateLimited, getIp } from "@/lib/rate-limit";
import { generarToken } from "@/lib/tokens";
import { leerJson, emailValido, errorPassword } from "@/lib/api-input";

const MAX_NOMBRE = 100;

// Respuesta única para registro nuevo y correo ya existente: así el formulario
// no sirve para averiguar qué correos tienen cuenta. Al dueño del correo
// existente le llega un aviso por correo en lugar de un enlace de verificación.
const RESPUESTA_OK = { ok: true };

export async function POST(req: Request) {
  if (isRateLimited(`register:${getIp(req)}`, { max: 5, windowMs: 15 * 60 * 1000 })) {
    return NextResponse.json({ error: "Demasiados intentos. Intenta en 15 minutos." }, { status: 429 });
  }

  try {
    const body = await leerJson(req);
    if (!body) return NextResponse.json({ error: "Petición inválida" }, { status: 400 });
    const { name, email, password } = body;

    if (typeof email !== "string" || !email.trim() || typeof password !== "string" || !password) {
      return NextResponse.json({ error: "Email y contraseña son requeridos" }, { status: 400 });
    }
    const normalizedEmail = email.trim().toLowerCase();
    if (!emailValido(normalizedEmail)) {
      return NextResponse.json({ error: "Correo inválido" }, { status: 400 });
    }
    const errPwd = errorPassword(password);
    if (errPwd) return NextResponse.json({ error: errPwd }, { status: 400 });

    if (name != null && typeof name !== "string") {
      return NextResponse.json({ error: "Nombre inválido" }, { status: 400 });
    }
    const nombre = typeof name === "string"
      ? name.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, MAX_NOMBRE) || null
      : null;

    // Límite por correo: evita usar este formulario para inundar de avisos un buzón ajeno.
    if (isRateLimited(`register-email:${normalizedEmail}`, { max: 3, windowMs: 60 * 60 * 1000 })) {
      return NextResponse.json(RESPUESTA_OK, { status: 201 });
    }

    // Se calcula siempre, exista o no la cuenta, para que el tiempo de respuesta no lo delate.
    const hashed = await bcrypt.hash(password, 12);

    const existing = await prisma.user.findUnique({ where: { email: normalizedEmail } });

    if (!existing) {
      try {
        await prisma.user.create({
          data: { name: nombre, email: normalizedEmail, password: hashed },
        });
      } catch (err) {
        // Carrera con otro registro del mismo correo: se trata como cuenta existente.
        if ((err as { code?: string }).code !== "P2002") throw err;
        await avisarCuentaExistente(normalizedEmail);
        return NextResponse.json(RESPUESTA_OK, { status: 201 });
      }
      await enviarVerificacion(normalizedEmail);
      return NextResponse.json(RESPUESTA_OK, { status: 201 });
    }

    if (!existing.emailVerified && existing.password) {
      // Cuenta creada pero sin verificar: se reenvía el enlace. No se cambia la
      // contraseña: quien la eligió primero sigue siendo el dueño hasta verificar.
      await enviarVerificacion(normalizedEmail);
    } else {
      await avisarCuentaExistente(normalizedEmail);
    }
    return NextResponse.json(RESPUESTA_OK, { status: 201 });
  } catch (err) {
    console.error("[register]", err);
    return NextResponse.json({ error: "Error interno del servidor" }, { status: 500 });
  }
}

async function enviarVerificacion(email: string): Promise<void> {
  await prisma.emailVerificationToken.deleteMany({ where: { email } });
  const { token, hash } = generarToken();
  const expires = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 horas
  await prisma.emailVerificationToken.create({ data: { email, token: hash, expires } });
  // Si el correo falla, la cuenta ya existe: el usuario puede pedir el reenvío.
  try {
    await sendVerificationEmail(email, token);
  } catch (mailErr) {
    console.error("[register] error enviando email de verificación", mailErr);
  }
}

async function avisarCuentaExistente(email: string): Promise<void> {
  try {
    await sendAccountExistsEmail(email);
  } catch (mailErr) {
    console.error("[register] error enviando aviso de cuenta existente", mailErr);
  }
}
