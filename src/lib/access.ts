import "server-only";
import { cookies } from "next/headers";
import { jsonError } from "@/lib/http";
import { getSession, sessionCookieName } from "@/modules/auth/service";

export async function currentSession() {
  return getSession((await cookies()).get(sessionCookieName)?.value);
}

export async function requireOperator() {
  const session = await currentSession();
  if (!session) return { error: jsonError("Não autenticado.", 401) };
  if (!(["AGENT", "OPERATOR", "ADMIN"] as string[]).includes(session.user.role)) return { error: jsonError("Sem permissão.", 403) };
  return { session };
}
