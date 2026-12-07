import { z } from "zod";
import { currentSession } from "@/lib/access";
import { db } from "@/lib/db";
import { jsonError } from "@/lib/http";

const formSchema = z.object({
  bookingId: z.string().regex(/^[a-z0-9]{20,36}$/),
  method: z.enum(["VIAJA_JA_PAY_LATER", "MULTICAIXA_EXPRESS"]),
});

export async function POST(request: Request) {
  const session = await currentSession();
  if (!session) return jsonError("Inicie sessão para continuar.", 401);
  const form = await request.formData().catch(() => null);
  const parsed = formSchema.safeParse({ bookingId: form?.get("bookingId"), method: form?.get("method") });
  if (!parsed.success) return jsonError("Método de pagamento inválido.", 422);
  const booking = await db.booking.findFirst({ where: { id: parsed.data.bookingId, userId: session.userId }, include: { offer: true } });
  if (!booking || booking.status !== "PENDING_PAYMENT") return jsonError("Esta reserva já não está disponível para pagamento.", 409);
  await db.$transaction([
    db.payment.upsert({
      where: { idempotencyKey: `payment-method:${booking.id}` },
      create: { bookingId: booking.id, provider: parsed.data.method, amount: booking.offer.totalAmount, currency: booking.offer.currency, idempotencyKey: `payment-method:${booking.id}` },
      update: { provider: parsed.data.method },
    }),
    db.auditLog.create({ data: { userId: session.userId, action: "PAYMENT_METHOD_SELECTED", entity: "Booking", entityId: booking.id, metadata: { method: parsed.data.method } } }),
  ]);
  return Response.redirect(new URL(`/booking/${booking.id}?payment=selected`, request.url), 303);
}
