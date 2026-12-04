import { cookies, headers } from "next/headers";
import { z } from "zod";
import { db } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { createSession, publicUser, sessionCookieName, verifyPassword } from "@/modules/auth/service";

const input = z.object({ email: z.string().trim().email(), password: z.string().min(1).max(128) });

export async function POST(request: Request) {
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const quota = rateLimit(`login:${ip}`, 8, 15 * 60_000);
  if (!quota.allowed) return jsonError("Demasiadas tentativas. Tente novamente mais tarde.", 429);
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("Email ou palavra-passe inválidos.", 401);
  const user = await db.user.findUnique({ where: { email: parsed.data.email.toLowerCase() } });
  if (!user || !(await verifyPassword(user.passwordHash, parsed.data.password))) return jsonError("Email ou palavra-passe inválidos.", 401);
  const session = await createSession(user.id, user.role);
  const jar = await cookies();
  jar.set(sessionCookieName, session.value, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", expires: session.expiresAt, path: "/" });
  await db.auditLog.create({ data: { userId: user.id, action: "USER_LOGGED_IN", entity: "User", entityId: user.id } });
  return jsonOk(publicUser(user));
}
