import { cookies } from "next/headers";
import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/http";
import { getSession, sessionCookieName } from "@/modules/auth/service";
import { createHold, DuffelError, getOffer, type OrderPassenger } from "@/modules/flights/duffel";
import { ageMatchesSearch, canHoldOffer, passportForHold } from "@/modules/bookings/validation.mjs";

const offerId = z.string().regex(/^off_[a-zA-Z0-9]+$/).max(120);
const phone = z.string().trim().regex(/^\+[1-9]\d{6,14}$/);
const email = z.string().trim().toLowerCase().email().max(191);
const traveler = z.object({
  firstName: z.string().trim().min(1).max(100),
  lastName: z.string().trim().min(1).max(100),
  birthDate: z.iso.date(),
  nationality: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/),
  title: z.enum(["mr", "mrs", "ms", "miss", "mx", "dr"]),
  gender: z.enum(["m", "f"]),
  email,
  phone,
  passport: z.object({
    number: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{1,30}$/),
    issuingCountry: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/),
    expiresOn: z.iso.date(),
  }).optional(),
});
const input = z.object({
  offerId,
  contactEmail: email,
  contactPhone: phone,
  amount: z.string().regex(/^\d+(\.\d+)?$/).max(24),
  currency: z.string().regex(/^[A-Z]{3}$/),
  travelers: z.array(traveler).min(1).max(9),
});

async function session() {
  return getSession((await cookies()).get(sessionCookieName)?.value);
}

function searchPassengers(passengers: Prisma.JsonValue) {
  if (!Array.isArray(passengers)) return [];
  return passengers.map((passenger) => {
    if (passenger && typeof passenger === "object" && !Array.isArray(passenger)) {
      return {
        age: typeof passenger.age === "number" ? passenger.age : null,
        id: typeof passenger.id === "string" ? passenger.id : null,
      };
    }
    return { age: null, id: null };
  });
}

function referenceFor(userId: string, searchId: string) {
  const hash = createHash("sha256").update(`${userId}:${searchId}`).digest("hex");
  return `FS-${hash.slice(0, 24).toUpperCase()}`;
}

function providerError(error: unknown) {
  if (error instanceof DuffelError && [404, 410, 422].includes(error.status)) {
    return jsonError("Esta oferta já não está disponível. Faça uma nova pesquisa.", 410);
  }
  console.error("booking-offer", error instanceof Error ? error.name : "unknown");
  return jsonError("Não foi possível confirmar a oferta. Tente novamente.", 503);
}

export async function GET(request: Request) {
  if (!await session()) return jsonError("Inicie sessão para continuar a reserva.", 401);
  const selected = offerId.safeParse(new URL(request.url).searchParams.get("offer"));
  if (!selected.success) return jsonError("Oferta inválida.");
  const stored = await db.flightOffer.findUnique({ where: { providerRef: selected.data }, include: { search: true } });
  if (!stored) return jsonError("Oferta indisponível. Faça uma nova pesquisa.", 410);
  try {
    const offer = await getOffer(stored.providerRef);
    if (!(Date.parse(offer.expires_at) > Date.now())) return jsonError("A oferta expirou. Faça uma nova pesquisa.", 410);
    return jsonOk({
      amount: offer.total_amount,
      currency: offer.total_currency,
      expiresAt: offer.expires_at,
      testMode: offer.live_mode === false,
      canHold: canHoldOffer(offer),
      carrierName: offer.owner?.name,
      slices: offer.slices,
      conditions: offer.conditions,
      baseAmount: offer.base_amount,
      baseCurrency: offer.base_currency,
      taxAmount: offer.tax_amount,
      taxCurrency: offer.tax_currency,
      lastTravelDate: (stored.search.returnDate ?? stored.search.departDate).toISOString().slice(0, 10),
      requiresDocuments: Boolean(offer.passenger_identity_documents_required),
      ages: searchPassengers(stored.search.passengers).map(({ age }) => age),
    });
  } catch (error) {
    return providerError(error);
  }
}

export async function POST(request: Request) {
  const customer = await session();
  if (!customer) return jsonError("Inicie sessão para continuar a reserva.", 401);
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("Verifique os dados de contacto, dos viajantes e dos passaportes solicitados.");
  const data = parsed.data;
  const stored = await db.flightOffer.findUnique({ where: { providerRef: data.offerId }, include: { search: true } });
  if (!stored) return jsonError("Oferta indisponível. Faça uma nova pesquisa.", 410);
  const reference = referenceFor(customer.userId, stored.searchId);
  const existing = await db.booking.findUnique({ where: { reference } });
  if (existing) return jsonOk({ id: existing.id, reference, status: existing.status });

  let offer;
  try {
    offer = await getOffer(data.offerId);
  } catch (error) {
    return providerError(error);
  }

  if (!(Date.parse(offer.expires_at) > Date.now())) return jsonError("A oferta expirou. Faça uma nova pesquisa.", 410);
  if (offer.total_amount !== data.amount || offer.total_currency !== data.currency) {
    return jsonError("O preço mudou. Reveja o novo total antes de confirmar.", 409);
  }
  if (!canHoldOffer(offer)) {
    return jsonError("Esta tarifa não pode ser pré-reservada online. Escolha outra opção.", 422);
  }

  const searched = searchPassengers(stored.search.passengers);
  const ages = searched.map(({ age }) => age);
  const offered = searched.map(({ id }, index) => id ? offer.passengers.find((passenger) => passenger.id === id) : offer.passengers[index]);
  const ids = offered.map((passenger) => passenger?.id);
  if (ages.length !== data.travelers.length || offer.passengers.length !== ages.length
    || ids.some((id) => !id) || new Set(ids).size !== ages.length) {
    return jsonError("Os viajantes devem corresponder à pesquisa.", 422);
  }
  const lastTravelDate = (stored.search.returnDate ?? stored.search.departDate).toISOString().slice(0, 10);
  if (data.travelers.some((item, i) => !ageMatchesSearch(item.birthDate, lastTravelDate, ages[i]))) {
    return jsonError("As datas de nascimento devem corresponder às idades na data do último voo.", 422);
  }

  const passports = data.travelers.map(({ passport }) =>
    passportForHold(Boolean(offer.passenger_identity_documents_required), passport, lastTravelDate),
  );
  if (offer.passenger_identity_documents_required && passports.some((passport) => !passport)) {
    return jsonError("Indique um passaporte válido na data do último voo para cada viajante.", 422);
  }

  const infants = ids.filter((_, i) => ages[i] !== null && ages[i]! < 2);
  const passengers: OrderPassenger[] = data.travelers.map((item, i) => ({
    id: ids[i]!,
    given_name: item.firstName,
    family_name: item.lastName,
    born_on: item.birthDate,
    title: item.title,
    gender: item.gender,
    email: item.email,
    phone_number: item.phone,
    infant_passenger_id: ages[i] === null ? infants.shift() : undefined,
    identity_documents: passports[i] ? [passports[i]!] : undefined,
  }));

  // The unique reference claims this request before contacting the airline.
  // A timeout is ambiguous. The draft remains visible for reconciliation.
  let booking;
  try {
    booking = await db.booking.create({ data: {
      reference, userId: customer.userId, offerId: stored.id,
      contactEmail: data.contactEmail, contactPhone: data.contactPhone,
      expiresAt: new Date(offer.expires_at),
      travelers: { create: data.travelers.map((item, i) => ({
        type: ages[i] === null ? "adult" : ages[i]! < 2 ? "infant_without_seat" : "child",
        firstName: item.firstName, lastName: item.lastName,
        birthDate: new Date(item.birthDate), nationality: item.nationality,
      })) },
    } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const duplicate = await db.booking.findUnique({ where: { reference } });
      if (duplicate) return jsonOk({ id: duplicate.id, reference, status: duplicate.status });
    }
    throw error;
  }

  try {
    const order = await createHold(offer.id, passengers, reference);
    const deadline = order.payment_status?.payment_required_by;
    await db.$transaction([
      db.flightOffer.update({ where: { id: stored.id }, data: {
        raw: offer as unknown as Prisma.InputJsonObject,
        totalAmount: offer.total_amount, currency: offer.total_currency, expiresAt: new Date(offer.expires_at),
      } }),
      db.booking.update({ where: { id: booking.id }, data: {
        providerOrderRef: order.id,
        status: "PENDING_PAYMENT",
        expiresAt: deadline ? new Date(deadline) : null,
      } }),
      db.auditLog.create({ data: {
        userId: customer.userId, action: "BOOKING_HOLD_CREATED", entity: "Booking", entityId: booking.id,
        metadata: { providerOrderRef: order.id, testMode: order.live_mode === false },
      } }),
    ]);
    return jsonOk({ id: booking.id, reference, status: "PENDING_PAYMENT" }, 201);
  } catch (error) {
    if (error instanceof DuffelError && [400, 401, 403, 404, 410, 422, 429].includes(error.status)) {
      await db.booking.update({ where: { id: booking.id }, data: { status: "FAILED" } });
      return jsonOk({ id: booking.id, reference, status: "FAILED" });
    }
    console.error("booking-hold", reference, error instanceof Error ? error.name : "unknown");
    return jsonOk({ id: booking.id, reference, status: "DRAFT" }, 202);
  }
}
