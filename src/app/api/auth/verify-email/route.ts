import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hashToken } from "@/lib/tokens";

const BASE = (process.env.AUTH_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "");

export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token");
  const base  = BASE || new URL("/", req.url).origin;

  if (!token || !/^[0-9a-f]{64}$/.test(token)) {
    return NextResponse.redirect(`${base}/verificar-email?error=invalid`);
  }

  try {
    // En la base solo está el hash del token.
    const tokenHash = hashToken(token);
    const record = await prisma.emailVerificationToken.findUnique({ where: { token: tokenHash } });

    if (!record) {
      return NextResponse.redirect(`${base}/verificar-email?error=invalid`);
    }
    if (record.expires < new Date()) {
      await prisma.emailVerificationToken.delete({ where: { token: tokenHash } });
      return NextResponse.redirect(`${base}/verificar-email?error=expired&email=${encodeURIComponent(record.email)}`);
    }

    await prisma.$transaction([
      prisma.user.update({
        where: { email: record.email },
        data:  { emailVerified: new Date() },
      }),
      prisma.emailVerificationToken.deleteMany({ where: { email: record.email } }),
    ]);

    return NextResponse.redirect(`${base}/login?verified=1`);
  } catch (err) {
    console.error("[verify-email]", err);
    return NextResponse.redirect(`${base}/verificar-email?error=server`);
  }
}
