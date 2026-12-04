import { cookies } from "next/headers";
import { jsonOk } from "@/lib/http";
import { revokeSession, sessionCookieName } from "@/modules/auth/service";

export async function POST() {
  const jar = await cookies();
  await revokeSession(jar.get(sessionCookieName)?.value);
  jar.set(sessionCookieName, "", { httpOnly: true, expires: new Date(0), path: "/" });
  return jsonOk({ loggedOut: true });
}
