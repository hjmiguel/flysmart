import { Prisma } from "@prisma/client";
import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { db } from "@/lib/db";
import { createOfferRequest } from "@/modules/flights/duffel";

const input = z.object({
  origin: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/),
  destination: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/),
  departDate: z.iso.date(),
  returnDate: z.iso.date().optional(),
  adults: z.number().int().min(1).max(9).default(1),
  ages: z.array(z.number().int().min(0).max(17)).max(8).default([]),
  cabinClass: z.enum(["economy", "premium_economy", "business", "first"]).default("economy"),
}).refine((data) => data.origin !== data.destination, { message: "A origem e o destino devem ser diferentes." })
  .refine((data) => data.adults + data.ages.length <= 9, { message: "Pode pesquisar até nove passageiros." })
  .refine((data) => data.ages.filter((age) => age < 2).length <= data.adults, { message: "Cada bebé precisa de um adulto responsável." });

export async function POST(request: Request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (!rateLimit(`flight-search:${ip}`, 20, 60_000).allowed) {
    return jsonError("Demasiadas pesquisas. Tente novamente dentro de alguns instantes.", 429);
  }
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Dados de pesquisa inválidos.");
  const { origin, destination, departDate, returnDate, adults, ages } = parsed.data;
  const today = new Date().toISOString().slice(0, 10);
  if (departDate < today || (returnDate && returnDate < departDate)) {
    return jsonError("Seleccione datas de viagem válidas.");
  }

  try {
    const result = await createOfferRequest(parsed.data);
    const agesByPassenger = [...Array.from({ length: adults }, () => null), ...ages];
    const offers = result.offers.filter((offer) => Date.parse(offer.expires_at) > Date.now());
    await db.flightSearch.create({ data: {
      providerRef: result.id,
      origin,
      destination,
      departDate: new Date(departDate),
      returnDate: returnDate ? new Date(returnDate) : null,
      passengers: agesByPassenger.map((age, index) => ({ age, id: result.passengers[index]?.id ?? null })),
      offers: { create: offers.map((offer) => ({
        providerRef: offer.id,
        raw: offer as unknown as Prisma.InputJsonObject,
        totalAmount: offer.total_amount,
        currency: offer.total_currency,
        expiresAt: new Date(offer.expires_at),
      })) },
    } });
    return jsonOk({ offerRequestId: result.id, testMode: result.live_mode === false, offers });
  } catch (error) {
    console.error("flight-search", error instanceof Error ? error.name : "unknown");
    return jsonError("Não foi possível pesquisar voos neste momento.", 503);
  }
}
