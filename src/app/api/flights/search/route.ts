import { Prisma } from "@prisma/client";
import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { db } from "@/lib/db";
import { createOfferRequest, DuffelError, listOffers, type DuffelOffer } from "@/modules/flights/duffel";

const maxConnections = z.number().int().min(0).max(2);
const sort = z.enum(["total_amount", "total_duration"]);
const clockTime = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, "Indique um horário válido.");
const timeRange = z.object({ from: clockTime, to: clockTime })
  .refine(({ from, to }) => from <= to, { message: "A hora inicial deve ser anterior ou igual à hora final." });
const times = z.object({ departure: timeRange.optional(), arrival: timeRange.optional() }).optional();

const input = z.object({
  origin: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/),
  destination: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/),
  departDate: z.iso.date(),
  returnDate: z.iso.date().optional(),
  adults: z.number().int().min(1).max(9).default(1),
  ages: z.array(z.number().int().min(0).max(17)).max(8).default([]),
  cabinClass: z.enum(["economy", "premium_economy", "business", "first"]).default("economy"),
  maxConnections: maxConnections.default(1),
  sort: sort.default("total_amount"),
  outboundTimes: times,
  inboundTimes: times,
}).refine((data) => data.origin !== data.destination, { message: "A origem e o destino devem ser diferentes." })
  .refine((data) => data.adults + data.ages.length <= 9, { message: "Pode pesquisar até nove passageiros." })
  .refine((data) => data.ages.filter((age) => age < 2).length <= data.adults, { message: "Cada bebé precisa de um adulto responsável." })
  .refine((data) => data.returnDate || !data.inboundTimes, { message: "Seleccione uma data de regresso para filtrar os seus horários." });

const pageInput = z.object({
  offerRequestId: z.string().regex(/^orq_[A-Za-z0-9]+$/).max(100),
  maxConnections: z.enum(["0", "1", "2"]).transform(Number),
  sort,
  cursor: z.string().min(1).max(2048),
});

function allowed(request: Request, action: string) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  return rateLimit(`flight-${action}:${ip}`, 20, 60_000).allowed;
}

function keepValidOffers(offers: DuffelOffer[]) {
  const now = Date.now();
  return [...new Map(offers.filter((offer) => Date.parse(offer.expires_at) > now).map((offer) => [offer.id, offer])).values()];
}

function offerRow(offer: DuffelOffer) {
  return {
    providerRef: offer.id,
    raw: offer as unknown as Prisma.InputJsonObject,
    totalAmount: offer.total_amount,
    currency: offer.total_currency,
    expiresAt: new Date(offer.expires_at),
  };
}

export async function POST(request: Request) {
  if (!allowed(request, "search")) return jsonError("Demasiadas pesquisas. Tente novamente dentro de alguns instantes.", 429);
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
    const offers = keepValidOffers(result.offers);
    await db.flightSearch.create({ data: {
      providerRef: result.id,
      origin,
      destination,
      departDate: new Date(departDate),
      returnDate: returnDate ? new Date(returnDate) : null,
      passengers: agesByPassenger.map((age, index) => ({ age, id: result.passengers[index]?.id ?? null })),
      offers: { create: offers.map(offerRow) },
    } });
    return jsonOk({ offerRequestId: result.id, testMode: result.live_mode === false, offers, nextCursor: result.nextCursor });
  } catch (error) {
    console.error("flight-search", error instanceof Error ? error.name : "unknown");
    return jsonError("Não foi possível pesquisar voos neste momento.", 503);
  }
}

export async function GET(request: Request) {
  if (!allowed(request, "page")) return jsonError("Demasiados pedidos. Tente novamente dentro de alguns instantes.", 429);
  const query = new URL(request.url).searchParams;
  const parsed = pageInput.safeParse({
    offerRequestId: query.get("offerRequestId"),
    maxConnections: query.get("maxConnections"),
    sort: query.get("sort"),
    cursor: query.get("cursor"),
  });
  if (!parsed.success) return jsonError("Pedido de resultados inválido.");
  const { offerRequestId, ...options } = parsed.data;
  try {
    const search = await db.flightSearch.findUnique({ where: { providerRef: offerRequestId }, select: { id: true } });
    if (!search) return jsonError("A pesquisa já não está disponível. Faça uma nova pesquisa.", 410);
    const result = await listOffers(offerRequestId, options);
    const offers = keepValidOffers(result.offers);
    if (offers.length) {
      await db.flightOffer.createMany({
        data: offers.map((offer) => ({ ...offerRow(offer), searchId: search.id })),
        skipDuplicates: true,
      });
    }
    return jsonOk({ offers, nextCursor: result.nextCursor });
  } catch (error) {
    if (error instanceof DuffelError && [404, 410].includes(error.status)) {
      return jsonError("A pesquisa já não está disponível. Faça uma nova pesquisa.", 410);
    }
    console.error("flight-search-page", error instanceof Error ? error.name : "unknown");
    return jsonError("Não foi possível carregar mais voos neste momento.", 503);
  }
}
