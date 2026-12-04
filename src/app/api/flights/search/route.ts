import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { db } from "@/lib/db";
import { createOfferRequest } from "@/modules/flights/duffel";

const input = z.object({
  origin: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/),
  destination: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/),
  departDate: z.string().date(),
  returnDate: z.string().date().optional(),
  adults: z.number().int().min(1).max(9).default(1),
  cabinClass: z.enum(["economy", "premium_economy", "business", "first"]).default("economy"),
}).refine((data) => data.origin !== data.destination, { message: "A origem e o destino devem ser diferentes." });

export async function POST(request: Request) {
  const limit = rateLimit("flight-search", 20, 60_000);
  if (!limit.allowed) return jsonError("Demasiadas pesquisas. Tente novamente dentro de alguns instantes.", 429);
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Dados de pesquisa inválidos.");
  if (parsed.data.returnDate && parsed.data.returnDate < parsed.data.departDate) return jsonError("A data de regresso deve ser posterior à partida.");
  try {
    const result = await createOfferRequest(parsed.data);
    const rawOffers = result.data.offers as Array<{ id?: string; total_amount?: string; total_currency?: string }>;
    const search = await db.flightSearch.create({ data: {
      providerRef: result.data.id, origin: parsed.data.origin, destination: parsed.data.destination,
      departDate: new Date(`${parsed.data.departDate}T00:00:00.000Z`),
      returnDate: parsed.data.returnDate ? new Date(`${parsed.data.returnDate}T00:00:00.000Z`) : null,
      passengers: Array.from({ length: parsed.data.adults }, () => ({ type: "adult" })),
    } });
    await db.flightOffer.createMany({ data: rawOffers.filter((offer) => offer.id && offer.total_amount && offer.total_currency).map((offer) => ({
      searchId: search.id, providerRef: offer.id!, raw: offer as object, totalAmount: offer.total_amount!, currency: offer.total_currency!, expiresAt: result.data.expires_at ? new Date(result.data.expires_at) : null,
    })) });
    return jsonOk({ offerRequestId: result.data.id, expiresAt: result.data.expires_at ?? null, offers: result.data.offers });
  } catch (error) {
    console.error("flight-search", error instanceof Error ? error.message : "unknown");
    return jsonError("Não foi possível pesquisar voos neste momento.", 503);
  }
}
