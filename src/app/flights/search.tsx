"use client";

import { type FormEvent, type KeyboardEvent, useEffect, useId, useRef, useState, useTransition } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { AccountMenu } from "../account/menu";
import type { DuffelOffer, FlightTimes, OfferSort } from "@/modules/flights/duffel";
import { BaggageLine, FareConditions, FlightItinerary, flightDuration, includedBags } from "./offer-details";

const field = "min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-slate-900";
const label = "grid gap-1 text-sm font-medium";
const searchTile = "grid min-h-16 min-w-0 content-center gap-0.5 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 focus-within:border-blue-500";
const tileCaption = "text-xs font-semibold text-slate-600";
const tileInput = "w-full min-w-0 bg-transparent text-sm font-semibold text-slate-900 outline-none placeholder:font-normal placeholder:text-slate-500";
const tripOption = "cursor-pointer";
const tripPill = "block rounded-xl px-4 py-2 text-sm font-semibold text-slate-600 peer-checked:bg-blue-700 peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-blue-500 peer-focus-visible:ring-offset-2";
const quickFilter = "inline-flex min-h-9 items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-blue-300 sm:text-sm";
const cabinClasses = { economy: "Económica", premium_economy: "Económica premium", business: "Executiva", first: "Primeira classe" } as const;
type CabinClass = keyof typeof cabinClasses;

type SearchPage = { offers: DuffelOffer[]; nextCursor: string | null };
type InitialSearchPage = SearchPage & { offerRequestId: string; testMode: boolean };
type SearchResults = Pick<InitialSearchPage, "offerRequestId" | "testMode"> & {
  pages: SearchPage[];
  pageIndex: number;
  maxConnections: number;
  sort: OfferSort;
  checkedBag: boolean;
};

type PlaceValue = { text: string; selectedCode: string };
const emptyPlace: PlaceValue = { text: "", selectedCode: "" };
const travelerGroups = [
  { name: "children", label: "Crianças (2–11)", minimumAge: 2, maximumAge: 11 },
  { name: "teens", label: "Adolescentes (12–17)", minimumAge: 12, maximumAge: 17 },
  { name: "infants", label: "Bebés (menos de 2)", minimumAge: 0, maximumAge: 1 },
] as const;
type TravelerGroup = typeof travelerGroups[number]["name"];

const timeKeys = ["departure-from", "departure-to", "arrival-from", "arrival-to"];
const iataCode = /^[A-Z]{3}$/;
const isoDate = /^\d{4}-\d{2}-\d{2}$/;

function searchCriteria(params: URLSearchParams) {
  const origin = params.get("origin") ?? "";
  const destination = params.get("destination") ?? "";
  const departDate = params.get("departDate") ?? "";
  const returnDate = params.get("returnDate") || undefined;
  const cabin = params.get("cabinClass") ?? "";
  const cabinClass: CabinClass = Object.hasOwn(cabinClasses, cabin) ? cabin as CabinClass : "economy";
  const requestedLimit = params.get("maxConnections");
  const maxConnections = requestedLimit === "0" ? 0 : requestedLimit === "2" ? 2 : 1;
  const sort: OfferSort = params.get("sort") === "total_duration" ? "total_duration" : "total_amount";
  const ages = params.getAll("age").slice(0, 8).filter((age) => /^(?:[0-9]|1[0-7])$/.test(age)).map(Number);
  const adults = Math.max(1, Math.min(9, Number(params.get("adults")) || 1));

  return {
    origin, destination, departDate, returnDate, adults, ages, cabinClass, maxConnections, sort,
    outboundTimes: timeFilters(params, "outbound"),
    inboundTimes: returnDate ? timeFilters(params, "inbound") : undefined,
  };
}

export function EditableFlightSearch() {
  const query = useSearchParams().toString();
  return <FlightSearch key={query} query={query} />;
}

export function FlightSearch({ query = "" }: { query?: string }) {
  const router = useRouter();
  const [navigating, startTransition] = useTransition();
  const saved = new URLSearchParams(query);
  const criteria = searchCriteria(saved);
  const [originPlace, setOriginPlace] = useState(() => iataCode.test(criteria.origin) ? { text: criteria.origin, selectedCode: criteria.origin } : emptyPlace);
  const [destinationPlace, setDestinationPlace] = useState(() => iataCode.test(criteria.destination) ? { text: criteria.destination, selectedCode: criteria.destination } : emptyPlace);
  const [roundTrip, setRoundTrip] = useState(Boolean(criteria.returnDate));
  const [cabinClass, setCabinClass] = useState<CabinClass>(criteria.cabinClass);
  const [connectionLimit, setConnectionLimit] = useState(criteria.maxConnections || 1);
  const [directOnly, setDirectOnly] = useState(criteria.maxConnections === 0);
  const maxConnections = directOnly ? 0 : connectionLimit;
  const [checkedBag, setCheckedBag] = useState(saved.get("checkedBag") === "1");
  const [adults, setAdults] = useState(criteria.adults);
  const [travelerAges, setTravelerAges] = useState<Record<TravelerGroup, number[]>>(() => ({
    children: criteria.ages.filter((age) => age >= 2 && age <= 11),
    teens: criteria.ages.filter((age) => age >= 12),
    infants: criteria.ages.filter((age) => age < 2),
  }));
  const ages = travelerGroups.flatMap(({ name }) => travelerAges[name]);
  const [departure, setDeparture] = useState(isoDate.test(criteria.departDate) ? criteria.departDate : "");
  const [returnDate, setReturnDate] = useState(criteria.returnDate ?? "");
  const [error, setError] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (navigating) return;
    const form = new FormData(event.currentTarget);
    const origin = String(form.get("origin") ?? "");
    const destination = String(form.get("destination") ?? "");
    if (!origin || !destination) {
      setError("Seleccione uma sugestão de partida e chegada ou indique os códigos IATA.");
      return;
    }
    if (origin === destination || adults + ages.length > 9 || travelerAges.infants.length > adults) {
      setError(origin === destination ? "Escolha aeroportos diferentes." : "Pode pesquisar até nove viajantes, com um adulto por bebé.");
      return;
    }
    setError("");
    const params = new URLSearchParams({
      origin, destination, departDate: String(form.get("departDate") ?? ""),
      adults: String(adults), cabinClass, maxConnections: String(maxConnections), sort: String(form.get("sort")),
    });
    if (roundTrip) params.set("returnDate", String(form.get("returnDate") ?? ""));
    if (checkedBag) params.set("checkedBag", "1");
    for (const age of ages) params.append("age", String(age));
    for (const direction of roundTrip ? ["outbound", "inbound"] : ["outbound"]) {
      for (const suffix of timeKeys) {
        const key = `${direction}-${suffix}`;
        const value = form.get(key);
        if (typeof value === "string" && value) params.set(key, value);
      }
    }
    startTransition(() => router.push(`/flights/results?${params}`));
  }

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <div className="bg-slate-950 text-white">
        <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-6 sm:px-8">
          <Link className="text-xl font-bold tracking-tight" href="/">FlySmart</Link>
          <AccountMenu dark />
        </header>
        <div className="mx-auto max-w-6xl px-4 pb-24 pt-8 sm:px-8 sm:pt-14">
          <h1 className="max-w-2xl text-4xl font-bold tracking-tight sm:text-6xl">Encontre o seu voo</h1>
          <p className="mt-4 text-slate-300">Compare horários, preços e condições para a sua viagem.</p>
        </div>
      </div>
      <div className="mx-auto -mt-14 max-w-6xl px-4 pb-12 sm:px-8">
        <form onSubmit={submit} aria-label="Pesquisa de voos" className="rounded-3xl border border-slate-200 bg-white p-4 shadow-lg shadow-slate-200/70 sm:p-5">
          <fieldset className="mb-4 inline-flex flex-wrap gap-1 rounded-2xl bg-slate-100 p-1">
            <legend className="sr-only">Tipo de viagem</legend>
            <label className={tripOption}>
              <input className="peer sr-only" type="radio" name="tripType" checked={!roundTrip} onChange={() => setRoundTrip(false)} />
              <span className={tripPill}>Só ida</span>
            </label>
            <label className={tripOption}>
              <input className="peer sr-only" type="radio" name="tripType" checked={roundTrip} onChange={() => setRoundTrip(true)} />
              <span className={tripPill}>Ida e volta</span>
            </label>
          </fieldset>
          <div className="grid gap-2.5 md:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:grid-cols-[minmax(0,2fr)_minmax(0,1.55fr)_minmax(0,1fr)_auto]">
            <div className="relative grid gap-2 sm:grid-cols-2 sm:gap-5">
              <PlaceInput name="origin" title="Aeroporto de partida" caption="De onde?" placeholder="Cidade ou aeroporto" place={originPlace} onChange={setOriginPlace} />
              <button type="button" onClick={() => { setOriginPlace(destinationPlace); setDestinationPlace(originPlace); }} aria-label="Trocar aeroportos" className="absolute right-3 top-1/2 z-10 grid size-8 -translate-y-1/2 place-items-center rounded-full border border-slate-200 bg-white text-lg leading-none text-blue-800 hover:border-blue-300 hover:bg-blue-50 sm:left-1/2 sm:right-auto sm:-translate-x-1/2">
                <span aria-hidden="true" className="rotate-90 sm:rotate-0">⇄</span>
              </button>
              <PlaceInput name="destination" title="Aeroporto de chegada" caption="Para onde?" placeholder="Cidade ou aeroporto" place={destinationPlace} onChange={setDestinationPlace} />
            </div>
            <div className={`grid gap-2 ${roundTrip ? "grid-cols-2" : ""}`}>
              <label className={searchTile}>
                <span className={tileCaption}>Partida</span>
                <input name="departDate" aria-label="Data de partida" required type="date" value={departure} onChange={(event) => { const date = event.target.value; setDeparture(date); if (returnDate < date) setReturnDate(""); }} className={tileInput} />
              </label>
              {roundTrip && <label className={searchTile}>
                <span className={tileCaption}>Regresso</span>
                <input name="returnDate" aria-label="Data de regresso" required min={departure} type="date" value={returnDate} onChange={(event) => setReturnDate(event.target.value)} className={tileInput} />
              </label>}
            </div>
            <details className="group relative" onKeyDown={(event) => {
              if (event.key === "Escape" && event.currentTarget.open) {
                event.currentTarget.open = false;
                event.currentTarget.querySelector("summary")?.focus();
              }
            }}>
              <summary className={`${searchTile} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
                <span className={tileCaption}>Viajantes e classe</span>
                <span className="flex items-center justify-between gap-2 text-sm font-semibold">
                  <span className="truncate">{adults + ages.length} · {cabinClasses[cabinClass]}</span>
                  <span aria-hidden="true" className="shrink-0 text-blue-800 group-open:rotate-180">⌄</span>
                </span>
              </summary>
              <div className="mt-2 grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-lg sm:grid-cols-2 lg:absolute lg:right-0 lg:z-30 lg:w-96">
                <label className={label}>Classe<select className={field} value={cabinClass} onChange={(event) => setCabinClass(event.target.value as CabinClass)}>
                  {Object.entries(cabinClasses).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
                </select></label>
                <label className={label}>Adultos (18+)<select value={adults} className={field} onChange={(event) => setAdults(Number(event.target.value))}>
                  {Array.from({ length: 9 }, (_, i) => i + 1).map((count) => <option key={count} disabled={count + ages.length > 9 || count < travelerAges.infants.length}>{count}</option>)}
                </select></label>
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
                <button type="button" className="justify-self-end rounded-lg bg-blue-50 px-4 py-2 text-sm font-semibold text-blue-800 sm:col-span-2" onClick={(event) => {
                  const details = event.currentTarget.closest("details");
                  if (details) {
                    details.open = false;
                    details.querySelector("summary")?.focus();
                  }
                }}>Concluir</button>
              </div>
            </details>
            <button disabled={navigating} className="min-h-14 rounded-2xl bg-blue-700 px-5 py-3 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-60">{navigating ? "A abrir resultados…" : "Pesquisar voos"}</button>
          </div>
          <div className="mt-4 flex flex-wrap items-start gap-2">
            <label className={quickFilter}><input type="checkbox" checked={directOnly} onChange={(event) => setDirectOnly(event.target.checked)} /> Voos directos</label>
            <label className={quickFilter}><input type="checkbox" checked={checkedBag} onChange={(event) => setCheckedBag(event.target.checked)} /> Bagagem de porão incluída</label>
            <details className="group/options min-w-0 open:basis-full">
              <summary className={`${quickFilter} w-fit cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>Mais opções <span aria-hidden="true" className="group-open/options:rotate-180">⌄</span></summary>
              <div className="mt-2 w-full rounded-xl border border-slate-200 p-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className={label}>Ligações<select value={maxConnections} onChange={(event) => {
                    const limit = Number(event.target.value);
                    setDirectOnly(limit === 0);
                    if (limit) setConnectionLimit(limit);
                  }} className={field}>
                    <option value="0">Sem ligações</option><option value="1">Até 1 ligação</option><option value="2">Até 2 ligações</option>
                  </select></label>
                  <label className={label}>Ordenar por<select name="sort" defaultValue={criteria.sort} className={field}>
                    <option value="total_amount">Menor preço</option><option value="total_duration">Menor duração</option>
                  </select></label>
                </div>
                <p className="mt-4 text-sm text-slate-600">Horários locais de cada aeroporto</p>
                <div className="mt-3 grid gap-3 lg:grid-cols-2">
                  <TimeFilters direction="outbound" title="Ida" saved={saved} />
                  {roundTrip && <TimeFilters direction="inbound" title="Regresso" saved={saved} />}
                </div>
              </div>
            </details>
          </div>
        </form>
        {error && <p role="alert" className="mt-5 rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">{error}</p>}
      </div>
    </main>
  );
}

export function FlightSearchResults() {
  const query = useSearchParams().toString();
  return <SearchResultsPage key={query} query={query} />;
}

function SearchResultsPage({ query }: { query: string }) {
  const [results, setResults] = useState<SearchResults | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [pageError, setPageError] = useState("");
  const criteria = searchCriteria(new URLSearchParams(query));
  const validRoute = iataCode.test(criteria.origin) && iataCode.test(criteria.destination) && isoDate.test(criteria.departDate);

  useEffect(() => {
    if (!validRoute) return;
    const params = new URLSearchParams(query);
    const search = searchCriteria(params);
    const controller = new AbortController();
    const task = window.setTimeout(async () => {
      try {
        const response = await fetch("/api/flights/search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(search),
          signal: controller.signal,
        });
        const payload = await response.json();
        if (controller.signal.aborted) return;
        if (!response.ok) throw new Error(payload.error?.message ?? "Não foi possível pesquisar voos.");
        const { offerRequestId, testMode, offers, nextCursor }: InitialSearchPage = payload.data;
        setResults({
          offerRequestId, testMode, pages: [{ offers, nextCursor }], pageIndex: 0,
          maxConnections: search.maxConnections, sort: search.sort, checkedBag: params.get("checkedBag") === "1",
        });
      } catch (cause) {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Não foi possível pesquisar voos.");
      }
    }, 0);
    return () => { window.clearTimeout(task); controller.abort(); };
  }, [attempt, query, validRoute]);

  async function changePage(direction: -1 | 1) {
    if (!results || loadingMore) return;
    const { offerRequestId, pageIndex, pages, maxConnections, sort } = results;
    const target = pageIndex + direction;
    if (target < 0) return;
    setPageError("");
    if (pages[target]) {
      setResults({ ...results, pageIndex: target });
      return;
    }

    const cursor = pages[pageIndex].nextCursor;
    if (!cursor) return;
    setLoadingMore(true);
    try {
      const query = new URLSearchParams({ offerRequestId, cursor, maxConnections: String(maxConnections), sort });
      const response = await fetch(`/api/flights/search?${query}`);
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error?.message ?? "Não foi possível carregar a próxima página.");
      const next: SearchPage = payload.data;
      setResults((current) => {
        if (!current || current.offerRequestId !== offerRequestId || current.pageIndex !== pageIndex) return current;
        const ids = new Set(current.pages.flatMap(({ offers }) => offers.map(({ id }) => id)));
        const page = {
          offers: next.offers.filter(({ id }) => !ids.has(id)),
          nextCursor: current.pages.some((loaded) => loaded.nextCursor === next.nextCursor) ? null : next.nextCursor,
        };
        return { ...current, pages: [...current.pages, page], pageIndex: target };
      });
    } catch (cause) {
      setPageError(cause instanceof Error ? cause.message : "Não foi possível carregar a próxima página.");
    } finally {
      setLoadingMore(false);
    }
  }


  const travelerCount = criteria.adults + criteria.ages.length;
  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <div className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-5 sm:px-8">
          <div className="flex items-center justify-between gap-4">
            <Link href="/" className="text-lg font-bold text-blue-800">FlySmart</Link>
            <AccountMenu />
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
                {validRoute ? `${criteria.origin} → ${criteria.destination}` : "Resultados de voos"}
              </h1>
              {validRoute && <p className="mt-1 text-sm text-slate-600">
                {dateLabel(criteria.departDate)}{criteria.returnDate && ` – ${dateLabel(criteria.returnDate)}`} · {travelerCount} {travelerCount === 1 ? "viajante" : "viajantes"} · {cabinClasses[criteria.cabinClass]}
              </p>}
            </div>
            <Link href={validRoute ? `/flights?${query}` : "/flights"} className="rounded-xl border border-blue-700 px-4 py-2 text-sm font-semibold text-blue-800 hover:bg-blue-50">
              {validRoute ? "Alterar pesquisa" : "Pesquisar voos"}
            </Link>
          </div>
        </div>
      </div>
      <div className="mx-auto max-w-6xl px-4 pb-12 sm:px-8">
        {!validRoute && <p className="mt-6 text-slate-700">Indique a origem, o destino e a data para consultar os voos.</p>}
        {validRoute && !results && !error && <p role="status" className="mt-6 rounded-xl border border-slate-200 bg-white p-4">A pesquisar voos…</p>}
        {error && <div className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">
          <p role="alert">{error}</p>
          <button type="button" className="mt-2 text-sm font-semibold underline" onClick={() => { setError(""); setAttempt(attempt + 1); }}>Tentar novamente</button>
        </div>}
        {results && <FlightResults key={results.offerRequestId} results={results} changePage={changePage} loadingMore={loadingMore} pageError={pageError} />}
      </div>
    </main>
  );
}

function dateLabel(value: string) {
  const [year, month, day] = value.split("-");
  return `${day}/${month}/${year}`;
}

function timeFilters(form: URLSearchParams, direction: "outbound" | "inbound"): FlightTimes | undefined {
  function range(event: "departure" | "arrival") {
    const from = String(form.get(`${direction}-${event}-from`) ?? "");
    const to = String(form.get(`${direction}-${event}-to`) ?? "");
    return from || to ? { from: from || "00:00", to: to || "23:59" } : undefined;
  }
  const departure = range("departure");
  const arrival = range("arrival");
  return departure || arrival ? { departure, arrival } : undefined;
}

function TimeFilters({ direction, title, saved }: { direction: "outbound" | "inbound"; title: string; saved: URLSearchParams }) {
  return (
    <fieldset className="grid gap-3 rounded-lg border border-slate-200 p-3 sm:grid-cols-2">
      <legend className="px-1 text-sm font-semibold">{title}</legend>
      <label className={label}>Partida a partir de<input type="time" name={`${direction}-departure-from`} defaultValue={saved.get(`${direction}-departure-from`) ?? undefined} className={field} /></label>
      <label className={label}>Partida até<input type="time" name={`${direction}-departure-to`} defaultValue={saved.get(`${direction}-departure-to`) ?? undefined} className={field} /></label>
      <label className={label}>Chegada a partir de<input type="time" name={`${direction}-arrival-from`} defaultValue={saved.get(`${direction}-arrival-from`) ?? undefined} className={field} /></label>
      <label className={label}>Chegada até<input type="time" name={`${direction}-arrival-to`} defaultValue={saved.get(`${direction}-arrival-to`) ?? undefined} className={field} /></label>
    </fieldset>
  );
}

type Place = { id: string; code: string; name: string; city: string; country: string };

function PlaceInput({ name, title, caption, placeholder, place, onChange }: { name: string; title: string; caption: string; placeholder: string; place: PlaceValue; onChange: (place: PlaceValue) => void }) {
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
      <label className={`${searchTile} pr-11 sm:pr-3`} htmlFor={id}>
        <span className={tileCaption}>{caption}</span>
        <input
          id={id}
          aria-label={title}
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
          className={tileInput}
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
        <ul id={`${id}-places`} role="listbox" aria-label={title} className="absolute z-40 mt-1 max-h-72 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg">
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
        <p role="status" className="absolute z-40 mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 shadow-lg">
          {!current ? "A procurar aeroportos…" : current.failed ? "Sugestões indisponíveis. Pode indicar um código IATA." : "Nenhuma sugestão encontrada."}
        </p>
      )}
    </div>
  );
}

function FlightResults({ results, changePage, loadingMore, pageError }: {
  results: SearchResults;
  changePage: (direction: -1 | 1) => void;
  loadingMore: boolean;
  pageError: string;
}) {
  const [selectedAirlines, setSelectedAirlines] = useState<string[]>([]);
  const [connections, setConnections] = useState("");
  const [checkedBag, setCheckedBag] = useState(results.checkedBag);
  const [minimum, setMinimum] = useState("");
  const [maximum, setMaximum] = useState("");
  const [order, setOrder] = useState("provider");
  const [currency, setCurrency] = useState("");
  const { pages, pageIndex } = results;
  const page = pages[pageIndex];
  const hasPrevious = pageIndex > 0;
  const hasNext = Boolean(pages[pageIndex + 1] || page.nextCursor);
  const heading = useRef<HTMLHeadingElement>(null);
  const previousIndex = useRef(pageIndex);

  useEffect(() => {
    if (previousIndex.current !== pageIndex) heading.current?.focus();
    previousIndex.current = pageIndex;
  }, [pageIndex]);

  const loadedOffers = pages.flatMap(({ offers }) => offers);
  const airlines = [...new Set(loadedOffers.map((offer) => offer.owner?.name).filter(Boolean))].sort();
  const currencies = [...new Set(loadedOffers.map((offer) => offer.total_currency))].sort();
  const priceCurrency = currencies.length === 1 ? currencies[0] : currency;
  const visible = page.offers.filter((offer) => {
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
    {!!loadedOffers.length && <aside className="grid content-start gap-4 rounded-2xl border border-slate-200 bg-white p-4">
      <h2 className="font-semibold">Filtrar resultados</h2>
      <p className="text-xs text-slate-600">Filtros aplicados à página actual.</p>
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
        <h2 ref={heading} tabIndex={-1} aria-live="polite" className="text-xl font-bold">{visible.length ? `${visible.length} ${visible.length === 1 ? "opção apresentada" : "opções apresentadas"}` : page.offers.length ? "Nenhum voo com estes filtros nesta página." : hasPrevious || hasNext ? "Sem ofertas disponíveis nesta página." : "Não foram encontrados voos para esta pesquisa."}</h2>
        {priceCurrency && <label className={label}>Ordenar nesta página<select className={field} value={order} onChange={(event) => setOrder(event.target.value)}>
          <option value="provider">Ordem da pesquisa</option><option value="lowest">Menor preço</option><option value="highest">Maior preço</option>
        </select></label>}
      </div>
      {results.testMode && <p className="mt-2 text-sm font-medium text-amber-800">Resultados do ambiente de teste da Duffel.</p>}
      <div className="mt-4 grid gap-4">{visible.map((offer) => <OfferCard key={offer.id} offer={offer} />)}</div>
      {pageError && <p role="alert" className="mt-4 text-sm text-red-800">{pageError}</p>}
      {(hasPrevious || hasNext) && <nav aria-label="Paginação dos voos" className="mt-5 flex flex-wrap items-center gap-3 text-sm">
        <button type="button" onClick={() => changePage(-1)} disabled={!hasPrevious || loadingMore} className="rounded-lg border border-blue-700 px-3 py-2 font-semibold text-blue-700 disabled:opacity-50">Anterior</button>
        <span aria-current="page" className="px-1 font-semibold">Página {pageIndex + 1}</span>
        <button type="button" onClick={() => changePage(1)} disabled={!hasNext || loadingMore} className="rounded-lg border border-blue-700 px-3 py-2 font-semibold text-blue-700 disabled:opacity-50">{loadingMore ? "A carregar…" : "Seguinte"}</button>
      </nav>}
    </div>
  </section>;
}

function AirlineLogo({ airline }: { airline?: DuffelOffer["owner"] }) {
  const [failedLogo, setFailedLogo] = useState<string>();
  const logo = airline?.logo_symbol_url;
  const fallback = airline?.iata_code || airline?.name?.trim().slice(0, 2).toUpperCase() || "✈";

  return <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-600">
    {logo && logo !== failedLogo && /^https:\/\/assets\.duffel\.com\/img\/airlines\//.test(logo)
      ? <Image src={logo} alt="" width={28} height={28} unoptimized referrerPolicy="no-referrer" className="size-7 object-contain" onError={() => setFailedLogo(logo)} />
      : fallback}
  </span>;
}

function OfferCard({ offer }: { offer: DuffelOffer }) {
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2.5">
            <AirlineLogo airline={offer.owner} />
            <p className="font-semibold">{offer.owner?.name ?? "Companhia aérea"}</p>
          </div>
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
