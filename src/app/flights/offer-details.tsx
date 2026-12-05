import type { DuffelOffer } from "@/modules/flights/duffel";

export function FareConditions({ conditions }: Pick<DuffelOffer, "conditions">) {
  function describe(rule: NonNullable<DuffelOffer["conditions"]>["change_before_departure"]) {
    if (rule?.allowed == null) return "Informação indisponível";
    if (!rule.allowed) return "Não permitido";
    return rule.penalty_amount && rule.penalty_currency
      ? `Permitido · penalização ${rule.penalty_amount} ${rule.penalty_currency}`
      : "Permitido · penalização não indicada";
  }
  return <dl className="grid gap-2 text-sm sm:grid-cols-2">
    <div><dt className="font-semibold">Alteração antes da partida</dt><dd>{describe(conditions?.change_before_departure)}</dd></div>
    <div><dt className="font-semibold">Reembolso antes da partida</dt><dd>{describe(conditions?.refund_before_departure)}</dd></div>
  </dl>;
}

export function includedBags(slice: DuffelOffer["slices"][number], travelerCount: number, type: "carry_on" | "checked") {
  if (!travelerCount || !slice.segments.length) return { minimum: 0, varies: false };
  const counts = slice.segments.flatMap(({ passengers }) => Array.from({ length: travelerCount }, (_, index) =>
    passengers?.[index]?.baggages?.find((bag) => bag.type === type)?.quantity ?? 0,
  ));
  return { minimum: Math.min(...counts), varies: counts.some((count) => count !== counts[0]) };
}

export function BaggageLine({ slice, travelerCount }: { slice: DuffelOffer["slices"][number]; travelerCount: number }) {
  const hand = includedBags(slice, travelerCount, "carry_on");
  const checked = includedBags(slice, travelerCount, "checked");
  if (!hand.minimum && !checked.minimum && !hand.varies && !checked.varies) {
    return <p className="text-xs text-slate-600">Bagagem incluída por confirmar</p>;
  }

  function allowance(bags: ReturnType<typeof includedBags>, name: string) {
    if (bags.minimum) return `${bags.varies ? "Pelo menos " : ""}${bags.minimum} ${name} por viajante`;
    return bags.varies ? `${name} · consultar por voo e viajante` : `${name} · franquia não indicada`;
  }

  return <p className="text-xs text-slate-600">{allowance(hand, "de mão")} · {allowance(checked, "de porão")}</p>;
}

export function FlightItinerary({ slices }: Pick<DuffelOffer, "slices">) {
  const local = (date: string) => date.slice(0, 16).replace("T", " · ");
  return <div className="grid gap-4">
    {slices.map(({ segments }, index) => <section key={index}>
      <h3 className="text-sm font-semibold">{index === 0 ? "Ida" : "Regresso"}</h3>
      <ol className="mt-2 grid gap-3 border-l border-slate-300 pl-3 text-sm">
        {segments.map((segment) => <li key={`${segment.origin.iata_code}-${segment.departing_at}`}>
          <p className="font-medium">{segment.origin.name} ({segment.origin.iata_code}) → {segment.destination.name} ({segment.destination.iata_code})</p>
          <p>{local(segment.departing_at)} → {local(segment.arriving_at)} <span className="text-slate-600">· horas locais</span></p>
          <p>{[segment.marketing_carrier?.iata_code, segment.marketing_carrier_flight_number].filter(Boolean).join(" ")} {segment.operating_carrier?.name && `· Operado por ${segment.operating_carrier.name}`}</p>
          {!!segment.stops?.length && <p>Paragens intermédias · {segment.stops.map(({ airport }) => airport.iata_code).join(", ")}</p>}
          <p className="mt-1 font-medium">Bagagem incluída</p>
          {segment.passengers?.length ? <ul>
            {segment.passengers.map(({ baggages }, i) => <li key={i}>Viajante {i + 1} · {baggages?.map(({ type, quantity }) => `${quantity} ${type === "carry_on" ? "de mão" : "de porão"}`).join(" · ") || "informação indisponível"}</li>)}
          </ul> : <p>Informação indisponível</p>}
        </li>)}
      </ol>
    </section>)}
  </div>;
}

export function flightDuration(duration?: string | null) {
  const parts = duration?.match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?$/);
  if (!parts) return "";
  const hours = Number(parts[1] ?? 0) * 24 + Number(parts[2] ?? 0);
  const minutes = Number(parts[3] ?? 0);
  return [hours && `${hours} h`, minutes && `${minutes} min`].filter(Boolean).join(" ");
}
