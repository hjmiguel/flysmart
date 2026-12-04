import { jsonError, jsonOk } from "@/lib/http";
import { currentSession } from "@/lib/access";
import { db } from "@/lib/db";

export async function GET() {
  const session = await currentSession();
  if (!session) return jsonError("Não autenticado.", 401);
  const bookings = await db.booking.findMany({ where: { userId: session.userId }, include: { offer: { select: { totalAmount: true, currency: true } }, travelers: { select: { firstName: true, lastName: true } } }, orderBy: { createdAt: "desc" } });
  return jsonOk(bookings.map((booking) => ({ id: booking.id, reference: booking.reference, status: booking.status, createdAt: booking.createdAt, totalAmount: booking.offer.totalAmount.toString(), currency: booking.offer.currency, traveler: booking.travelers[0] ? `${booking.travelers[0].firstName} ${booking.travelers[0].lastName}` : "" })));
}
