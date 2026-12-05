"use client";

import { type FormEvent, type KeyboardEvent, useEffect, useId, useState } from "react";
import Link from "next/link";
import type { DuffelOffer, FlightTimes, OfferSort } from "@/modules/flights/duffel";
import { BaggageLine, FareConditions, FlightItinerary, flightDuration, includedBags } from "./offer-details";

const field = "min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-slate-900";
const label = "grid gap-1 text-sm font-medium";

type SearchPage = { offers: DuffelOffer[]; nextCursor: string | null };
type SearchResults = SearchPage & {
  offerRequestId: string;
  testMode: boolean;
  maxConnections: number;
  sort: OfferSort;
};

type PlaceValue = { text: string; selectedCode: string };
const emptyPlace: PlaceValue = { text: "", selectedCode: "" };
const travelerGroups = [
  { name: "children", label: "Crianças (2–11)", minimumAge: 2, maximumAge: 11 },
  { name: "teens", label: "Adolescentes (12–17)", minimumAge: 12, maximumAge: 17 },
  { name: "infants", label: "Bebés (menos de 2)", minimumAge: 0, maximumAge: 1 },
] as const;
type TravelerGroup = typeof travelerGroups[number]["name"];

export function FlightSearch() {
  const [originPlace, setOriginPlace] = useState(emptyPlace);
  const [destinationPlace, setDestinationPlace] = useState(emptyPlace);
  const [roundTrip, setRoundTrip] = useState(false);
  const [adults, setAdults] = useState(1);
  const [travelerAges, setTravelerAges] = useState<Record<TravelerGroup, number[]>>({ children: [], teens: [], infants: [] });
  const ages = travelerGroups.flatMap(({ name }) => travelerAges[name]);
  const [departure, setDeparture] = useState("");
  const [returnDate, setReturnDate] = useState("");
  const [results, setResults] = useState<SearchResults | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [pageError, setPageError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading || loadingMore) return;
    const form = new FormData(event.currentTarget);
    const origin = String(form.get("origin") ?? "");
    const destination = String(form.get("destination") ?? "");
    setError("");
    setPageError("");
    setResults(null);
    if (!origin || !destination) {
      setError("Seleccione uma sugestão de partida e chegada ou indique os códigos IATA.");
      return;
    }
    const maxConnections = Number(form.get("maxConnections"));
    const sort = form.get("sort") === "total_duration" ? "total_duration" : "total_amount";
    if (origin === destination || adults + ages.length > 9 || travelerAges.infants.length > adults) {
      setError(origin === destination ? "Escolha aeroportos diferentes." : "Pode pesquisar até nove viajantes, com um adulto por bebé.");
      return;
    }
    setLoading(true);
    try {
      const response = await fetch("/api/flights/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          origin,
          destination,
          departDate: form.get("departDate"),
          returnDate: roundTrip ? returnDate : undefined,
          adults,
          ages,
          cabinClass: form.get("cabinClass"),
          maxConnections,
          sort,
          outboundTimes: timeFilters(form, "outbound"),
          inboundTimes: roundTrip ? timeFilters(form, "inbound") : undefined,
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error?.message ?? "Não foi possível pesquisar voos.");
      setResults({ ...payload.data, maxConnections, sort });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Ocorreu um erro inesperado.");
    } finally {
      setLoading(false);
    }
  }

  async function loadMore() {
    if (!results?.nextCursor || loading || loadingMore) return;
    const { offerRequestId, nextCursor, maxConnections, sort } = results;
    setLoadingMore(true);
    setPageError("");
    try {
      const query = new URLSearchParams({ offerRequestId, cursor: nextCursor, maxConnections: String(maxConnections), sort });
      const response = await fetch(`/api/flights/search?${query}`);
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error?.message ?? "Não foi possível carregar mais voos.");
      const next: SearchPage = payload.data;
      setResults((current) => {
        if (!current || current.offerRequestId !== offerRequestId || current.nextCursor !== nextCursor) return current;
        const ids = new Set(current.offers.map((offer) => offer.id));
        return { ...current, offers: [...current.offers, ...next.offers.filter((offer) => !ids.has(offer.id))], nextCursor: next.nextCursor };
      });
    } catch (cause) {
      setPageError(cause instanceof Error ? cause.message : "Não foi possível carregar mais voos.");
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <div className="bg-slate-950 text-white">
        <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-6 sm:px-8">
          <Link className="text-xl font-bold tracking-tight" href="/">FlySmart</Link>
          <Link className="rounded-full border border-white/25 px-4 py-2 text-sm font-medium hover:bg-white/10" href="/account">Minha conta</Link>
        </header>
        <div className="mx-auto max-w-6xl px-4 pb-24 pt-8 sm:px-8 sm:pt-14">
          <h1 className="max-w-2xl text-4xl font-bold tracking-tight sm:text-6xl">Encontre o seu voo</h1>
          <p className="mt-4 text-slate-300">Compare horários, preços e condições para a sua viagem.</p>
        </div>
      </div>
      <div className="mx-auto -mt-14 max-w-6xl px-4 pb-12 sm:px-8">
        <form onSubmit={submit} className="grid gap-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-lg shadow-slate-200/70 sm:grid-cols-2 lg:grid-cols-4">
          <fieldset className="flex flex-wrap items-center gap-4 sm:col-span-2 lg:col-span-3">
            <legend className="sr-only">Tipo de viagem</legend>
            <label className="flex items-center gap-2 text-sm font-semibold"><input type="radio" name="tripType" checked={!roundTrip} onChange={() => setRoundTrip(false)} /> Só ida</label>
            <label className="flex items-center gap-2 text-sm font-semibold"><input type="radio" name="tripType" checked={roundTrip} onChange={() => setRoundTrip(true)} /> Ida e volta</label>
          </fieldset>
          <label className={label}>Classe<select name="cabinClass" className={field} defaultValue="economy"><option value="economy">Económica</option><option value="premium_economy">Económica premium</option><option value="business">Executiva</option><option value="first">Primeira classe</option></select></label>
          <div className="grid items-end gap-2 sm:col-span-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
            <PlaceInput name="origin" title="Aeroporto de partida" placeholder="Luanda ou LAD" place={originPlace} onChange={setOriginPlace} />
            <button type="button" onClick={() => { setOriginPlace(destinationPlace); setDestinationPlace(originPlace); }} aria-label="Trocar aeroportos" className="justify-self-center rounded-xl border border-slate-300 px-3 py-2 text-lg text-blue-800">⇄</button>
            <PlaceInput name="destination" title="Aeroporto de chegada" placeholder="Lisboa ou LIS" place={destinationPlace} onChange={setDestinationPlace} />
          </div>
          <label className={label}>Data de partida<input name="departDate" required type="date" value={departure} onChange={(event) => { const date = event.target.value; setDeparture(date); if (returnDate < date) setReturnDate(""); }} className={field} /></label>
          {roundTrip && <label className={label}>Data de regresso<input name="returnDate" required min={departure} type="date" value={returnDate} onChange={(event) => setReturnDate(event.target.value)} className={field} /></label>}
          <details className="rounded-xl border border-slate-200 p-3 sm:col-span-2 lg:col-span-4">
            <summary className="cursor-pointer text-sm font-semibold">Viajantes · {adults + ages.length}</summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className={label}>Adultos (18+)<select value={adults} className={field} onChange={(event) => setAdults(Number(event.target.value))}>{Array.from({ length: 9 }, (_, i) => i + 1).map((count) => <option key={count}>{count}</option>)}</select></label>
              {travelerGroups.map(({ name, label: groupLabel, minimumAge, maximumAge }) => {
                const group = travelerAges[name];
                return <div key={name} className="grid content-start gap-2">
                  <label className={label}>{groupLabel}<select value={group.length} className={field} onChange={(event) => {
                    const count = Number(event.target.value);
                    setTravelerAges({ ...travelerAges, [name]: Array.from({ length: count }, (_, i) => group[i] ?? minimumAge) });
                  }}>{Array.from({ length: 9 }, (_, count) => <option key={count} disabled={count > 9 - adults - ages.length + group.length || (name === "infants" && count > adults)}>{count}</option>)}</select></label>
                  {group.map((age, i) => <label className={label} key={i}>Idade no último voo · {i + 1}<select className={field} value={age} onChange={(event) => {
                    const nextAge = Number(event.target.value);
                    setTravelerAges({ ...travelerAges, [name]: group.map((value, index) => index === i ? nextAge : value) });
                  }}>{Array.from({ length: maximumAge - minimumAge + 1 }, (_, index) => minimumAge + index).map((value) => <option key={value}>{value}</option>)}</select></label>)}
                </div>;
              })}
            </div>
          </details>
          <label className={label}>Ligações<select name="maxConnections" defaultValue="1" className={field}>
            <option value="0">Sem ligações</option><option value="1">Até 1 ligação</option><option value="2">Até 2 ligações</option>
          </select></label>
          <label className={label}>Ordenar por<select name="sort" defaultValue="total_amount" className={field}>
            <option value="total_amount">Menor preço</option><option value="total_duration">Menor duração</option>
          </select></label>
          <details className="rounded-lg border border-slate-200 p-3 sm:col-span-2 lg:col-span-4">
            <summary className="cursor-pointer text-sm font-semibold text-slate-700">Filtros de horário</summary>
            <p className="mt-3 text-sm text-slate-600">Horas locais de cada aeroporto.</p>
            <div className="mt-3 grid gap-4 lg:grid-cols-2">
              <TimeFilters direction="outbound" title="Ida" />
              {roundTrip && <TimeFilters direction="inbound" title="Regresso" />}
            </div>
          </details>
          <button disabled={loading || loadingMore} className="mt-auto rounded-lg bg-blue-700 px-5 py-3 font-semibold text-white disabled:opacity-60">{loading ? "A pesquisar…" : "Pesquisar"}</button>
        </form>
        {error && <p role="alert" className="mt-5 rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">{error}</p>}
        {results && <FlightResults key={results.offerRequestId} results={results} loadMore={loadMore} loadingMore={loadingMore} pageError={pageError} />}
      </div>
    </main>
  );
}

function timeFilters(form: FormData, direction: "outbound" | "inbound"): FlightTimes | undefined {
  function range(event: "departure" | "arrival") {
    const from = String(form.get(`${direction}-${event}-from`) ?? "");
    const to = String(form.get(`${direction}-${event}-to`) ?? "");
    return from || to ? { from: from || "00:00", to: to || "23:59" } : undefined;
  }
  const departure = range("departure");
  const arrival = range("arrival");
  return departure || arrival ? { departure, arrival } : undefined;
}

function TimeFilters({ direction, title }: { direction: "outbound" | "inbound"; title: string }) {
  return (
    <fieldset className="grid gap-3 rounded-lg border border-slate-200 p-3 sm:grid-cols-2">
      <legend className="px-1 text-sm font-semibold">{title}</legend>
      <label className={label}>Partida a partir de<input type="time" name={`${direction}-departure-from`} className={field} /></label>
      <label className={label}>Partida até<input type="time" name={`${direction}-departure-to`} className={field} /></label>
      <label className={label}>Chegada a partir de<input type="time" name={`${direction}-arrival-from`} className={field} /></label>
      <label className={label}>Chegada até<input type="time" name={`${direction}-arrival-to`} className={field} /></label>
    </fieldset>
  );
}

type Place = { id: string; code: string; name: string; city: string; country: string };

function PlaceInput({ name, title, placeholder, place, onChange }: { name: string; title: string; placeholder: string; place: PlaceValue; onChange: (place: PlaceValue) => void }) {
  const id = useId();
  const { text: value, selectedCode } = place;
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [reply, setReply] = useState<{ query: string; places: Place[]; failed?: boolean }>();
  const query = value.trim();
  const shouldSuggest = open && !selectedCode && query.length >= 2;
  const current = shouldSuggest && reply?.query === query ? reply : undefined;
  const places = current?.places ?? [];
  const listOpen = places.length > 0;
  const code = selectedCode || (/^[A-Za-z]{3}$/.test(query) ? query.toUpperCase() : "");

  useEffect(() => {
    if (!shouldSuggest) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/flights/airports?query=${encodeURIComponent(query)}`, { signal: controller.signal });
        if (!response.ok) throw new Error("As sugestões não estão disponíveis.");
        const { data } = await response.json() as { data: Place[] };
        if (!controller.signal.aborted) {
          setReply({ query, places: data.filter((place) => /^[A-Z]{3}$/.test(place.code)).slice(0, 8) });
        }
      } catch {
        if (!controller.signal.aborted) setReply({ query, places: [], failed: true });
      }
    }, 320);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, shouldSuggest]);

  function select(place: Place) {
    onChange({ text: `${place.city || place.name} (${place.code})`, selectedCode: place.code });
    setActive(-1);
    setOpen(false);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape" && open) {
      event.preventDefault();
      setOpen(false);
      setActive(-1);
    }
    if ((event.key === "ArrowDown" || event.key === "ArrowUp") && listOpen) {
      event.preventDefault();
      const next = event.key === "ArrowDown" ? Math.min(active + 1, places.length - 1)
        : active < 0 ? places.length - 1 : Math.max(active - 1, 0);
      setActive(next);
      document.getElementById(`${id}-place-${next}`)?.scrollIntoView({ block: "nearest" });
    }
    if (event.key === "Enter" && listOpen && places[active]) {
      event.preventDefault();
      select(places[active]);
    }
  }

  return (
    <div className="relative min-w-0">
      <label className={label} htmlFor={id}>
        {title}
        <input
          id={id}
          value={value}
          placeholder={placeholder}
          required
          maxLength={80}
          autoComplete="off"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={listOpen}
          aria-controls={listOpen ? `${id}-places` : undefined}
          aria-activedescendant={listOpen && places[active] ? `${id}-place-${active}` : undefined}
          className={`${field} w-full`}
          onFocus={() => setOpen(true)}
          onBlur={() => { setOpen(false); setActive(-1); }}
          onKeyDown={onKeyDown}
          onChange={(event) => {
            onChange({ text: event.target.value, selectedCode: "" });
            setActive(-1);
            setOpen(true);
          }}
        />
      </label>
      <input type="hidden" name={name} value={code} />
      {listOpen && (
        <ul id={`${id}-places`} role="listbox" aria-label={title} className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg">
          {places.map((place, index) => (
            <li
              id={`${id}-place-${index}`}
              key={place.id}
              role="option"
              aria-selected={index === active}
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => select(place)}
              className={`cursor-pointer px-3 py-2 text-sm hover:bg-blue-50 ${index === active ? "bg-blue-50" : ""}`}
            >
              <span className="block font-semibold text-slate-900">{place.city || place.name} · {place.code}</span>
              {place.city && place.city !== place.name && <span className="block text-xs text-slate-600">{place.name}</span>}
            </li>
          ))}
        </ul>
      )}
      {shouldSuggest && !listOpen && (
        <p role="status" className="absolute z-20 mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 shadow-lg">
          {!current ? "A procurar aeroportos…" : current.failed ? "Sugestões indisponíveis. Pode indicar um código IATA." : "Nenhuma sugestão encontrada."}
        </p>
      )}
    </div>
  );
}

function FlightResults({ results, loadMore, loadingMore, pageError }: {
  results: SearchResults;
  loadMore: () => void;
  loadingMore: boolean;
  pageError: string;
}) {
  const [selectedAirlines, setSelectedAirlines] = useState<string[]>([]);
  const [connections, setConnections] = useState("");
  const [checkedBag, setCheckedBag] = useState(false);
  const [minimum, setMinimum] = useState("");
  const [maximum, setMaximum] = useState("");
  const [order, setOrder] = useState("provider");
  const [currency, setCurrency] = useState("");
  const airlines = [...new Set(results.offers.map((offer) => offer.owner?.name).filter(Boolean))].sort();
  const currencies = [...new Set(results.offers.map((offer) => offer.total_currency))].sort();
  const priceCurrency = currencies.length === 1 ? currencies[0] : currency;
  const visible = results.offers.filter((offer) => {
    const price = Number(offer.total_amount);
    return (!selectedAirlines.length || selectedAirlines.includes(offer.owner?.name))
      && (connections === "" || Math.max(...offer.slices.map(({ segments }) => segments.length - 1)) === Number(connections))
      && (!checkedBag || (offer.slices.length > 0 && offer.slices.every((slice) => includedBags(slice, offer.passengers.length, "checked").minimum > 0)))
      && (!currency || offer.total_currency === currency)
      && (!priceCurrency || ((!minimum || price >= Number(minimum)) && (!maximum || price <= Number(maximum))));
  });
  if (priceCurrency && order !== "provider") {
    visible.sort((a, b) => (Number(a.total_amount) - Number(b.total_amount)) * (order === "highest" ? -1 : 1));
  }
  return <section className="mt-8 grid gap-5 lg:grid-cols-[15rem_minmax(0,1fr)]" aria-label="Resultados da pesquisa">
    {!!results.offers.length && <aside className="grid content-start gap-4 rounded-2xl border border-slate-200 bg-white p-4">
      <h2 className="font-semibold">Filtrar resultados</h2>
      <p className="text-xs text-slate-600">Filtros aplicados aos voos carregados.</p>
      <label className={label}>Ligações por sentido<select className={field} value={connections} onChange={(event) => setConnections(event.target.value)}>
        <option value="">Todas</option>{Array.from({ length: results.maxConnections + 1 }, (_, i) => <option key={i} value={i}>{i === 0 ? "Sem ligações" : i === 1 ? "1 ligação" : `${i} ligações`}</option>)}
      </select></label>
      <label className="flex items-start gap-2 text-sm font-medium">
        <input className="mt-1" type="checkbox" checked={checkedBag} onChange={(event) => setCheckedBag(event.target.checked)} />
        <span>Bagagem de porão incluída<span className="mt-1 block text-xs font-normal text-slate-600">Para todos os viajantes em todos os voos.</span></span>
      </label>
      {currencies.length > 1 && <label className={label}>Moeda<select className={field} value={currency} onChange={(event) => { setCurrency(event.target.value); setMinimum(""); setMaximum(""); }}>
        <option value="">Todas</option>{currencies.map((code) => <option key={code}>{code}</option>)}
      </select></label>}
      {priceCurrency && <fieldset className="grid gap-2">
        <legend className="text-sm font-semibold">Intervalo de preço · {priceCurrency}</legend>
        <label className={label}>Mínimo<input className={field} type="number" min="0" step="any" value={minimum} onChange={(event) => setMinimum(event.target.value)} /></label>
        <label className={label}>Máximo<input className={field} type="number" min="0" step="any" value={maximum} onChange={(event) => setMaximum(event.target.value)} /></label>
      </fieldset>}
      {!!airlines.length && <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm font-semibold">Companhias aéreas</legend>
        {airlines.map((airline) => <label className="flex items-center gap-2 text-sm" key={airline}><input type="checkbox" checked={selectedAirlines.includes(airline)} onChange={(event) => setSelectedAirlines(event.target.checked ? [...selectedAirlines, airline] : selectedAirlines.filter((name) => name !== airline))} />{airline}</label>)}
      </fieldset>}
    </aside>}
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 aria-live="polite" className="text-xl font-bold">{visible.length ? `${visible.length} ${visible.length === 1 ? "opção apresentada" : "opções apresentadas"}` : results.offers.length ? "Nenhum voo com estes filtros." : results.nextCursor ? "Há mais ofertas para consultar" : "Não foram encontrados voos para esta pesquisa."}</h2>
        {priceCurrency && <label className={label}>Ordenar resultados carregados<select className={field} value={order} onChange={(event) => setOrder(event.target.value)}>
          <option value="provider">Ordem da pesquisa</option><option value="lowest">Menor preço</option><option value="highest">Maior preço</option>
        </select></label>}
      </div>
      {results.testMode && <p className="mt-2 text-sm font-medium text-amber-800">Resultados do ambiente de teste da Duffel.</p>}
      <div className="mt-4 grid gap-4">{visible.map((offer) => <OfferCard key={offer.id} offer={offer} />)}</div>
      {pageError && <p role="alert" className="mt-4 text-sm text-red-800">{pageError}</p>}
      {results.nextCursor && <button type="button" onClick={loadMore} disabled={loadingMore} className="mt-5 rounded-lg border border-blue-700 px-4 py-2 font-semibold text-blue-700 disabled:opacity-60">{loadingMore ? "A carregar…" : "Ver mais voos"}</button>}
    </div>
  </section>;
}

function OfferCard({ offer }: { offer: DuffelOffer }) {
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <p className="font-semibold">{offer.owner?.name ?? "Companhia aérea"}</p>
          {offer.slices.map((slice, i) => {
            const { segments, duration } = slice;
            const first = segments[0];
            const last = segments.at(-1);
            if (!first || !last) return null;
            const connections = segments.length - 1;
            const stops = segments.reduce((count, segment) => count + (segment.stops?.length ?? 0), 0);
            const notes = [connections ? `${connections} ${connections === 1 ? "ligação" : "ligações"}` : "", stops ? `${stops} ${stops === 1 ? "paragem intermédia" : "paragens intermédias"}` : ""].filter(Boolean);
            return <div key={i} className="mt-2 text-sm text-slate-700">
              <p className="font-semibold">{first.origin.iata_code} {first.departing_at.slice(11, 16)} → {last.destination.iata_code} {last.arriving_at.slice(11, 16)}</p>
              <p>{[first.departing_at.slice(0, 10), flightDuration(duration), notes.join(" · ") || "Directo"].filter(Boolean).join(" · ")}</p>
              <BaggageLine slice={slice} travelerCount={offer.passengers.length} />
            </div>;
          })}
          <p className="mt-2 text-sm text-slate-600">{offer.payment_requirements?.requires_instant_payment === false ? "Aceita pré-reserva" : "Condições confirmadas na selecção"}</p>
        </div>
        <div className="grid gap-2 self-start sm:text-right">
          <p className="text-xl font-bold">{offer.total_amount} {offer.total_currency}</p>
          <Link href={`/flights/booking?offer=${encodeURIComponent(offer.id)}`} className="rounded-lg bg-blue-700 px-4 py-2 text-center font-semibold text-white">Seleccionar voo</Link>
        </div>
      </div>
      <details className="mt-4 border-t border-slate-200 pt-3">
        <summary className="cursor-pointer text-sm font-semibold text-blue-800">Detalhes do voo e da tarifa</summary>
        <div className="mt-3 grid gap-5"><FlightItinerary slices={offer.slices} /><FareConditions conditions={offer.conditions} /></div>
      </details>
    </article>
  );
}
