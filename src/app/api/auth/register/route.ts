import { cookies, headers } from "next/headers";
import { z } from "zod";
import { db } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { createSession, hashPassword, publicUser, sessionCookieName } from "@/modules/auth/service";
import { queueWelcomeMessages } from "@/modules/notifications/outbox";

const input = z.object({ firstName: z.string().trim().min(2).max(100), lastName: z.string().trim().min(2).max(100), email: z.string().trim().email().max(191), password: z.string().min(12).max(128), phone: z.string().trim().min(7).max(30).optional() });

export async function POST(request: Request) {
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const quota = rateLimit(`register:${ip}`, 5, 60_000);
  if (!quota.allowed) return jsonError("Tente novamente dentro de alguns instantes.", 429);
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("Dados de registo inválidos.");
  const { email: submittedEmail, password, ...profile } = parsed.data;
  const email = submittedEmail.toLowerCase();
  if (await db.user.findUnique({ where: { email }, select: { id: true } })) return jsonError("Já existe uma conta com este email.", 409);
  const user = await db.user.create({ data: { ...profile, email, passwordHash: await hashPassword(password) } });
  const session = await createSession(user.id, user.role);
  const jar = await cookies();
  jar.set(sessionCookieName, session.value, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", expires: session.expiresAt, path: "/" });
  await db.auditLog.create({ data: { userId: user.id, action: "USER_REGISTERED", entity: "User", entityId: user.id } });
  await queueWelcomeMessages(user);
  return jsonOk(publicUser(user), 201);
}
