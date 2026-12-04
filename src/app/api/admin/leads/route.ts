import { z } from "zod";
import { requireOperator } from "@/lib/access";
import { db } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/http";

const input = z.object({ name: z.string().trim().min(2).max(200), email: z.string().email().optional(), phone: z.string().trim().min(7).max(30).optional(), stage: z.enum(["NEW", "CONTACTED", "PROPOSAL", "WON", "LOST"]).default("NEW"), source: z.string().trim().min(2).max(30).default("WEB") });

export async function GET() {
  const access = await requireOperator(); if ("error" in access) return access.error;
  return jsonOk(await db.lead.findMany({ include: { conversations: { take: 1, orderBy: { createdAt: "desc" } } }, orderBy: { updatedAt: "desc" }, take: 100 }));
}

export async function POST(request: Request) {
  const access = await requireOperator(); if ("error" in access) return access.error;
  const parsed = input.safeParse(await request.json().catch(() => null)); if (!parsed.success) return jsonError("Dados do lead inválidos.");
  const lead = await db.lead.create({ data: parsed.data });
  await db.auditLog.create({ data: { userId: access.session.userId, action: "LEAD_CREATED", entity: "Lead", entityId: lead.id } });
  return jsonOk(lead, 201);
}
