"use client";

import { type FormEvent, type KeyboardEvent, useEffect, useId, useState } from "react";
import Link from "next/link";
import type { DuffelOffer, FlightTimes, OfferSort } from "@/modules/flights/duffel";

const field = "rounded-lg border border-slate-300 p-3";
const label = "grid gap-1 text-sm font-medium";

type SearchPage = { offers: DuffelOffer[]; nextCursor: string | null };
type SearchResults = SearchPage & {
  offerRequestId: string;
  testMode: boolean;
  maxConnections: number;
  sort: OfferSort;
};

export function FlightSearch() {
  const [departure, setDeparture] = useState("");
  const [returnDate, setReturnDate] = useState("");
  const [ages, setAges] = useState<number[]>([]);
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
    setLoading(true);
    try {
      const response = await fetch("/api/flights/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          origin,
          destination,
          departDate: form.get("departDate"),
          returnDate: form.get("returnDate") || undefined,
          adults: Number(form.get("adults")),
          ages,
          cabinClass: form.get("cabinClass"),
          maxConnections,
          sort,
          outboundTimes: timeFilters(form, "outbound"),
          inboundTimes: returnDate ? timeFilters(form, "inbound") : undefined,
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
    <main className="min-h-screen bg-slate-50 px-4 py-10 text-slate-900 sm:px-8">
      <div className="mx-auto max-w-6xl">
        <header className="mb-8 flex items-center justify-between">
          <Link className="font-bold text-blue-700" href="/">FlySmart</Link>
          <Link className="text-sm font-medium" href="/account">Minha conta</Link>
        </header>
        <h1 className="text-3xl font-bold tracking-tight">Encontre o seu voo</h1>
        <form onSubmit={submit} className="mt-7 grid gap-4 rounded-2xl bg-white p-5 shadow-lg shadow-slate-200/70 sm:grid-cols-2 lg:grid-cols-4">
          <PlaceInput name="origin" title="Aeroporto de partida" placeholder="Luanda ou LAD" />
          <PlaceInput name="destination" title="Aeroporto de chegada" placeholder="Lisboa ou LIS" />
          <label className={label}>Data de partida<input name="departDate" required type="date" value={departure} onChange={(event) => setDeparture(event.target.value)} className={field} /></label>
          <label className={label}>Regresso (opcional)<input name="returnDate" min={departure} type="date" value={returnDate} onChange={(event) => setReturnDate(event.target.value)} className={field} /></label>
          <label className={label}>Adultos<select name="adults" defaultValue="1" className={field}>{Array.from({ length: 9 }, (_, i) => i + 1).map((n) => <option key={n}>{n}</option>)}</select></label>
          <label className={label}>Menores de 18 anos<select value={ages.length} className={field} onChange={(event) => setAges(Array.from({ length: Number(event.target.value) }, (_, i) => ages[i] ?? 5))}>{Array.from({ length: 9 }, (_, i) => <option key={i}>{i}</option>)}</select></label>
          <label className={label}>Classe<select name="cabinClass" className={field} defaultValue="economy"><option value="economy">Económica</option><option value="premium_economy">Económica premium</option><option value="business">Executiva</option><option value="first">Primeira classe</option></select></label>
          {ages.map((age, i) => <label className={label} key={i}>Idade no último voo · menor {i + 1}<select className={field} value={age} onChange={(event) => setAges(ages.map((current, index) => index === i ? Number(event.target.value) : current))}>{Array.from({ length: 18 }, (_, value) => <option key={value}>{value}</option>)}</select></label>)}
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
              {returnDate && <TimeFilters direction="inbound" title="Regresso" />}
            </div>
          </details>
          <button disabled={loading || loadingMore} className="mt-auto rounded-lg bg-blue-700 px-5 py-3 font-semibold text-white disabled:opacity-60">{loading ? "A pesquisar…" : "Pesquisar"}</button>
        </form>
        {error && <p role="alert" className="mt-5 rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">{error}</p>}
        {results && (
          <section className="mt-8" aria-live="polite">
            <h2 className="text-xl font-bold">{results.offers.length ? `${results.offers.length} ${results.offers.length === 1 ? "opção apresentada" : "opções apresentadas"}` : results.nextCursor ? "Há mais ofertas para consultar" : "Não foram encontrados voos para esta pesquisa."}</h2>
            {results.testMode && <p className="mt-2 text-sm font-medium text-amber-800">Resultados do ambiente de teste da Duffel.</p>}
            <div className="mt-4 grid gap-4">{results.offers.map((offer) => <OfferCard key={offer.id} offer={offer} />)}</div>
            {pageError && <p role="alert" className="mt-4 text-sm text-red-800">{pageError}</p>}
            {results.nextCursor && <button type="button" onClick={loadMore} disabled={loadingMore} className="mt-5 rounded-lg border border-blue-700 px-4 py-2 font-semibold text-blue-700 disabled:opacity-60">{loadingMore ? "A carregar…" : "Ver mais voos"}</button>}
          </section>
        )}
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

function PlaceInput({ name, title, placeholder }: { name: string; title: string; placeholder: string }) {
  const id = useId();
  const [value, setValue] = useState("");
  const [selectedCode, setSelectedCode] = useState("");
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
    setSelectedCode(place.code);
    setValue(`${place.city || place.name} (${place.code})`);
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
            setValue(event.target.value);
            setSelectedCode("");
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

function OfferCard({ offer }: { offer: DuffelOffer }) {
  const baggage = baggageSummary(offer);
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <p className="font-semibold">{offer.owner?.name ?? "Companhia aérea"}</p>
          {offer.slices?.map(({ segments }, i) => {
            const first = segments[0];
            const last = segments.at(-1);
            if (!first || !last) return null;
            const connections = segments.length - 1;
            const stops = segments.reduce((count, segment) => count + (segment.stops?.length ?? 0), 0);
            const connectionLabel = connections === 1 ? "1 ligação" : `${connections} ligações`;
            const stopLabel = stops === 1 ? "1 paragem intermédia" : `${stops} paragens intermédias`;
            const notes = [connections ? connectionLabel : null, stops ? stopLabel : null].filter(Boolean);
            return <p key={i} className="mt-2 text-sm text-slate-600">{first.origin.iata_code} → {last.destination.iata_code} · {first.departing_at.replace("T", " ").slice(0, 16)} · {notes.join(" · ") || "Directo"}</p>;
          })}
          <p className="mt-2 text-sm text-slate-600">{offer.payment_requirements?.requires_instant_payment === false ? "Aceita pré-reserva" : "Condições confirmadas na selecção"}</p>
          <div className="mt-3 grid gap-2 text-sm text-slate-700 sm:grid-cols-2">
            <p><span className="font-semibold">Bagagem:</span> {baggage || "informação indisponível"}</p>
            <p><span className="font-semibold">Alteração:</span> <FareRule rule={offer.conditions?.change_before_departure} /></p>
            <p><span className="font-semibold">Reembolso:</span> <FareRule rule={offer.conditions?.refund_before_departure} /></p>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <p className="text-xl font-bold">{offer.total_amount} {offer.total_currency}</p>
          <Link href={`/flights/booking?offer=${encodeURIComponent(offer.id)}`} className="rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white">Seleccionar</Link>
        </div>
      </div>
    </article>
  );
}

function baggageSummary(offer: DuffelOffer) {
  const baggage = offer.slices.flatMap((slice) => slice.segments.flatMap((segment) => segment.passengers?.[0]?.baggages ?? []));
  const carryOn = baggage.reduce((total, item) => item.type === "carry_on" ? Math.max(total, item.quantity) : total, 0);
  const checked = baggage.reduce((total, item) => item.type === "checked" ? Math.max(total, item.quantity) : total, 0);
  return [carryOn ? `${carryOn} mão` : "", checked ? `${checked} porão` : ""].filter(Boolean).join(" · ");
}

function FareRule({ rule }: { rule?: { allowed?: boolean | null; penalty_amount?: string | null; penalty_currency?: string | null } | null }) {
  if (!rule) return "informação indisponível";
  if (!rule.allowed) return "não permitida";
  if (rule.penalty_amount && rule.penalty_currency) return `permitida · ${rule.penalty_amount} ${rule.penalty_currency}`;
  return "permitida; penalização não indicada";
}
