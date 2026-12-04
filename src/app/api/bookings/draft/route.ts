import { cookies } from "next/headers";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { db } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/http";
import { getSession, sessionCookieName } from "@/modules/auth/service";
import { getOffer } from "@/modules/flights/duffel";
import { queueBookingMessage } from "@/modules/notifications/outbox";

const traveler = z.object({ type: z.enum(["adult", "child", "infant_without_seat"]), firstName: z.string().trim().min(2).max(100), lastName: z.string().trim().min(2).max(100), birthDate: z.string().date(), nationality: z.string().trim().toUpperCase().length(2) });
const input = z.object({ offerId: z.string().min(1), contactEmail: z.string().email().max(191), contactPhone: z.string().trim().min(7).max(30), travelers: z.array(traveler).min(1).max(9) });

export async function POST(request: Request) {
  const session = await getSession((await cookies()).get(sessionCookieName)?.value);
  if (!session) return jsonError("Inicie sessão para continuar a reserva.", 401);
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("Os dados da reserva não são válidos.");
  const offer = await db.flightOffer.findUnique({ where: { providerRef: parsed.data.offerId } });
  if (!offer) return jsonError("A oferta expirou. Faça uma nova pesquisa.", 410);
  try {
    const current = await getOffer(offer.providerRef);
    await db.flightOffer.update({ where: { id: offer.id }, data: { raw: current.data as object } });
    const booking = await db.booking.create({ data: {
      reference: `FS-${randomUUID().replaceAll("-", "").slice(0, 10).toUpperCase()}`,
      userId: session.userId, offerId: offer.id, contactEmail: parsed.data.contactEmail.toLowerCase(), contactPhone: parsed.data.contactPhone,
      expiresAt: offer.expiresAt,
      travelers: { create: parsed.data.travelers.map((item) => ({ ...item, birthDate: new Date(`${item.birthDate}T00:00:00.000Z`) })) },
    } });
    await db.auditLog.create({ data: { userId: session.userId, action: "BOOKING_DRAFT_CREATED", entity: "Booking", entityId: booking.id } });
    await queueBookingMessage({ email: booking.contactEmail, phone: booking.contactPhone, reference: booking.reference });
    return jsonOk({ id: booking.id, reference: booking.reference, status: booking.status }, 201);
  } catch (error) {
    console.error("booking-draft", error instanceof Error ? error.message : "unknown");
    return jsonError("Não foi possível validar esta oferta. Faça uma nova pesquisa.", 503);
  }
}
