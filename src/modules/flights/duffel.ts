import "server-only";
import { env } from "@/lib/env";

const API = "https://api.duffel.com";

export type FlightSearchInput = { origin: string; destination: string; departDate: string; returnDate?: string; adults: number; cabinClass: "economy" | "premium_economy" | "business" | "first" };

function headers() {
  if (!env.DUFFEL_ACCESS_TOKEN) throw new Error("Duffel ainda não foi configurado.");
  return { Accept: "application/json", "Content-Type": "application/json", Authorization: `Bearer ${env.DUFFEL_ACCESS_TOKEN}`, "Duffel-Version": "v2" };
}

async function duffel<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API}${path}`, { ...init, headers: { ...headers(), ...init?.headers }, cache: "no-store" });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Duffel respondeu ${response.status}: ${body.slice(0, 300)}`);
  }
  return response.json() as Promise<T>;
}

export async function searchAirports(query: string) {
  return duffel<{ data: Array<{ id: string; iata_code: string; name: string; city_name?: string; iata_city_code?: string; country_name?: string }> }>(`/air/airports?query=${encodeURIComponent(query)}`);
}

export async function createOfferRequest(input: FlightSearchInput) {
  const slices = [{ origin: input.origin, destination: input.destination, departure_date: input.departDate }];
  if (input.returnDate) slices.push({ origin: input.destination, destination: input.origin, departure_date: input.returnDate });
  return duffel<{ data: { id: string; offers: unknown[]; expires_at?: string } }>("/air/offer_requests", {
    method: "POST",
    body: JSON.stringify({ data: {
      slices,
      passengers: Array.from({ length: input.adults }, () => ({ type: "adult" })),
      cabin_class: input.cabinClass,
      return_offers: false,
    } }),
  });
}

export async function getOffer(offerId: string) {
  return duffel<{ data: unknown }>(`/air/offers/${encodeURIComponent(offerId)}`);
}
