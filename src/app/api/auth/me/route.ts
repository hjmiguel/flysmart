import { cookies } from "next/headers";
import { jsonError, jsonOk } from "@/lib/http";
import { getSession, publicUser, sessionCookieName } from "@/modules/auth/service";

export async function GET() {
  const session = await getSession((await cookies()).get(sessionCookieName)?.value);
  if (!session) return jsonError("Não autenticado.", 401);
  return jsonOk(publicUser(session.user));
}
