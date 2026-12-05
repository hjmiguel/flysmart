import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { getSession, sessionCookieName } from "@/modules/auth/service";
import { db } from "@/lib/db";
import { LeadsClient } from "./leads-client";

export const metadata = { title: "CRM" };
export const instant = false;

export default async function LeadsPage() {
  const session = await getSession((await cookies()).get(sessionCookieName)?.value);
  if (!session) redirect("/login");
  if (!(["AGENT", "OPERATOR", "ADMIN"] as string[]).includes(session.user.role)) redirect("/account");
  const leads = await db.lead.findMany({ orderBy: { updatedAt: "desc" }, take: 100 });
  return <LeadsClient initialLeads={leads.map((lead) => ({ ...lead, createdAt: lead.createdAt.toISOString() }))} />;
}
