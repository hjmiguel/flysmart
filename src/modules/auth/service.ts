import "server-only";
import argon2 from "argon2";
import { createHash, randomBytes } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { db } from "@/lib/db";
import { env } from "@/lib/env";

const COOKIE = "flysmart_session";
const issuer = "flysmart";
const sessionDays = 7;

function secret() {
  if (!env.AUTH_SECRET) throw new Error("AUTH_SECRET ainda não foi configurado.");
  return new TextEncoder().encode(env.AUTH_SECRET);
}

function hash(value: string) { return createHash("sha256").update(value).digest("hex"); }

export const sessionCookieName = COOKIE;

export async function hashPassword(password: string) {
  return argon2.hash(password, { type: argon2.argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 });
}

export async function verifyPassword(hashValue: string, password: string) {
  return argon2.verify(hashValue, password);
}

export async function createSession(userId: string, role: string) {
  const opaqueToken = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + sessionDays * 86_400_000);
  await db.session.create({ data: { userId, tokenHash: hash(opaqueToken), expiresAt } });
  const value = await new SignJWT({ sid: opaqueToken, role })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId).setIssuer(issuer).setIssuedAt().setExpirationTime(`${sessionDays}d`).sign(secret());
  return { value, expiresAt };
}

export async function getSession(token: string | undefined) {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), { issuer });
    const userId = payload.sub;
    const opaqueToken = payload.sid;
    if (!userId || typeof opaqueToken !== "string") return null;
    const session = await db.session.findUnique({ where: { tokenHash: hash(opaqueToken) }, include: { user: true } });
    if (!session || session.userId !== userId || session.expiresAt <= new Date()) return null;
    return session;
  } catch { return null; }
}

export async function revokeSession(token: string | undefined) {
  if (!token) return;
  try {
    const { payload } = await jwtVerify(token, secret(), { issuer });
    if (typeof payload.sid === "string") await db.session.deleteMany({ where: { tokenHash: hash(payload.sid) } });
  } catch { /* invalid cookies are safe to discard */ }
}

export function publicUser(user: { id: string; email: string; firstName: string; lastName: string; role: string }) {
  return { id: user.id, email: user.email, firstName: user.firstName, lastName: user.lastName, role: user.role };
}
