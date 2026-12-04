import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { searchAirports } from "@/modules/flights/duffel";

export async function GET(request: Request) {
  const query = z.string().trim().min(2).max(80).safeParse(new URL(request.url).searchParams.get("query"));
  if (!query.success) return jsonOk([]);
  const limit = rateLimit(`airports:${query.data.toLowerCase()}`, 30);
  if (!limit.allowed) return jsonError("Tente novamente dentro de alguns instantes.", 429);
  try {
    const result = await searchAirports(query.data);
    return jsonOk(result.data.map((airport) => ({ id: airport.id, code: airport.iata_code, name: airport.name, city: airport.city_name ?? airport.iata_city_code ?? "", country: airport.country_name ?? "" })));
  } catch (error) {
    console.error("airport-search", error instanceof Error ? error.message : "unknown");
    return jsonError("A pesquisa de aeroportos não está disponível neste momento.", 503);
  }
}
