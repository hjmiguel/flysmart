import "server-only";
import { env } from "@/lib/env";

const API = "https://api.duffel.com";
const pageSize = 10;

export type OfferSort = "total_amount" | "total_duration";
type TimeRange = { from: string; to: string };
export type FlightTimes = { departure?: TimeRange; arrival?: TimeRange };

export type FlightSearchInput = {
  origin: string;
  destination: string;
  departDate: string;
  returnDate?: string;
  adults: number;
  ages: number[];
  maxConnections: number;
  sort: OfferSort;
  outboundTimes?: FlightTimes;
  inboundTimes?: FlightTimes;
  cabinClass: "economy" | "premium_economy" | "business" | "first";
};

type Place = { iata_code: string; name: string };
type Carrier = { name: string; iata_code?: string; logo_symbol_url?: string | null };
type Baggage = { type: "checked" | "carry_on"; quantity: number };
type FareRule = { allowed?: boolean | null; penalty_amount?: string | null; penalty_currency?: string | null };
export type FlightSlice = {
  duration?: string | null;
  segments: {
    origin: Place;
    destination: Place;
    departing_at: string;
    arriving_at: string;
    operating_carrier?: Carrier;
    marketing_carrier?: Carrier;
    marketing_carrier_flight_number?: string;
    stops?: { airport: Place }[] | null;
    passengers?: { baggages?: Baggage[] }[];
  }[];
};

export type DuffelOffer = {
  id: string;
  total_amount: string;
  total_currency: string;
  base_amount?: string | null;
  base_currency?: string | null;
  tax_amount?: string | null;
  tax_currency?: string | null;
  expires_at: string;
  live_mode: boolean;
  owner: Carrier;
  slices: FlightSlice[];
  passengers: { id: string; age?: number | null; type?: string }[];
  payment_requirements?: { requires_instant_payment: boolean };
  passenger_identity_documents_required?: boolean;
  supported_passenger_identity_document_types?: string[] | null;
  conditions?: {
    change_before_departure?: FareRule | null;
    refund_before_departure?: FareRule | null;
  } | null;
};

export type DuffelOrder = {
  id: string;
  booking_reference: string;
  live_mode: boolean;
  total_amount: string;
  total_currency: string;
  cancelled_at?: string | null;
  documents?: { type: string; unique_identifier: string }[];
  payment_status?: {
    awaiting_payment: boolean;
    payment_required_by?: string | null;
    price_guarantee_expires_at?: string | null;
  };
  slices: FlightSlice[];
};

export type OrderPassenger = {
  id: string;
  given_name: string;
  family_name: string;
  born_on: string;
  title: string;
  gender: string;
  email: string;
  phone_number: string;
  infant_passenger_id?: string;
  identity_documents?: {
    type: "passport";
    unique_identifier: string;
    issuing_country_code: string;
    expires_on: string;
  }[];
};

export class DuffelError extends Error {
  constructor(readonly status: number) {
    super(`Duffel respondeu com HTTP ${status}.`);
  }
}

async function duffel<T>(path: string, init?: RequestInit): Promise<{ data: T; meta?: { after?: string | null } }> {
  if (!env.DUFFEL_ACCESS_TOKEN) throw new Error("Duffel ainda não foi configurado.");
  const response = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: `Bearer ${env.DUFFEL_ACCESS_TOKEN}`,
      "Duffel-Version": "v2",
    },
    cache: "no-store",
    signal: AbortSignal.timeout(25_000),
  });
  if (!response.ok) throw new DuffelError(response.status);
  return await response.json() as { data: T; meta?: { after?: string | null } };
}

export function searchAirports(query: string) {
  return duffel<Array<{ id: string; iata_code: string; name: string; city_name?: string; iata_city_code?: string; country_name?: string }>>(
    `/places/suggestions?query=${encodeURIComponent(query)}`,
  );
}

export async function listOffers(offerRequestId: string, options: { maxConnections: number; sort: OfferSort; cursor?: string }) {
  const query = new URLSearchParams({
    offer_request_id: offerRequestId,
    sort: options.sort,
    max_connections: String(options.maxConnections),
    limit: String(pageSize),
  });
  if (options.cursor) query.set("after", options.cursor);
  const result = await duffel<DuffelOffer[]>(`/air/offers?${query}`);
  const after = result.meta?.after;
  return { offers: result.data, nextCursor: after && after !== options.cursor ? after : null };
}

function searchSlice(origin: string, destination: string, date: string, times?: FlightTimes) {
  return {
    origin, destination, departure_date: date,
    departure_time: times?.departure,
    arrival_time: times?.arrival,
  };
}

export async function createOfferRequest(input: FlightSearchInput) {
  const slices = [searchSlice(input.origin, input.destination, input.departDate, input.outboundTimes)];
  if (input.returnDate) slices.push(searchSlice(input.destination, input.origin, input.returnDate, input.inboundTimes));
  const passengers = [
    ...Array.from({ length: input.adults }, () => ({ type: "adult" })),
    ...input.ages.map((age) => ({ age })),
  ];
  const supplierTimeout = process.env.DUFFEL_SEARCH_SUPPLIER_TIMEOUT_MS === "15000" ? 15_000 : 20_000;
  const request = await duffel<{ id: string; live_mode: boolean; passengers: { id: string }[] }>(`/air/offer_requests?return_offers=false&supplier_timeout=${supplierTimeout}`, {
    method: "POST",
    body: JSON.stringify({ data: {
      slices, passengers, cabin_class: input.cabinClass, max_connections: input.maxConnections,
    } }),
  });
  return { ...request.data, ...await listOffers(request.data.id, input) };
}

export async function getOffer(offerId: string) {
  return (await duffel<DuffelOffer>(`/air/offers/${encodeURIComponent(offerId)}`)).data;
}

export async function createHold(offerId: string, passengers: OrderPassenger[], reference: string) {
  return (await duffel<DuffelOrder>("/air/orders", {
    method: "POST",
    body: JSON.stringify({ data: {
      type: "hold",
      selected_offers: [offerId],
      passengers,
      metadata: { flysmart_reference: reference },
    } }),
  })).data;
}

export async function getOrder(orderId: string) {
  return (await duffel<DuffelOrder>(`/air/orders/${encodeURIComponent(orderId)}`)).data;
}

export async function paySandboxOrder(order: DuffelOrder) {
  if (!env.DUFFEL_ACCESS_TOKEN?.startsWith("duffel_test_") || order.live_mode !== false) {
    throw new Error("O pagamento só está disponível para ordens de teste da Duffel.");
  }
  return (await duffel<{ id: string; status: "pending" | "succeeded" | "failed" | "cancelled" }>("/air/payments", {
    method: "POST",
    body: JSON.stringify({ data: {
      order_id: order.id,
      payment: { type: "balance", amount: order.total_amount, currency: order.total_currency },
    } }),
  })).data;
}
