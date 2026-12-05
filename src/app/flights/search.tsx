"use client";

import { type FormEvent, type KeyboardEvent, useEffect, useId, useState } from "react";
import Link from "next/link";
import type { DuffelOffer } from "@/modules/flights/duffel";

const field = "rounded-lg border border-slate-300 p-3";
const label = "grid gap-1 text-sm font-medium";

export function FlightSearch() {
  const [departure, setDeparture] = useState("");
  const [ages, setAges] = useState<number[]>([]);
  const [results, setResults] = useState<{ offers: DuffelOffer[]; testMode: boolean } | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const origin = String(form.get("origin") ?? "");
    const destination = String(form.get("destination") ?? "");
    setError("");
    setResults(null);
    if (!origin || !destination) {
      setError("Seleccione uma sugestão de partida e chegada ou indique os códigos IATA.");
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
          returnDate: form.get("returnDate") || undefined,
          adults: Number(form.get("adults")),
          ages,
          cabinClass: form.get("cabinClass"),
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error?.message ?? "Não foi possível pesquisar voos.");
      setResults(payload.data);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Ocorreu um erro inesperado.");
    } finally {
      setLoading(false);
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
          <label className={label}>Regresso (opcional)<input name="returnDate" min={departure} type="date" className={field} /></label>
          <label className={label}>Adultos<select name="adults" defaultValue="1" className={field}>{Array.from({ length: 9 }, (_, i) => i + 1).map((n) => <option key={n}>{n}</option>)}</select></label>
          <label className={label}>Menores de 18 anos<select value={ages.length} className={field} onChange={(event) => setAges(Array.from({ length: Number(event.target.value) }, (_, i) => ages[i] ?? 5))}>{Array.from({ length: 9 }, (_, i) => <option key={i}>{i}</option>)}</select></label>
          <label className={label}>Classe<select name="cabinClass" className={field} defaultValue="economy"><option value="economy">Económica</option><option value="premium_economy">Económica premium</option><option value="business">Executiva</option><option value="first">Primeira classe</option></select></label>
          {ages.map((age, i) => <label className={label} key={i}>Idade no último voo · menor {i + 1}<select className={field} value={age} onChange={(event) => setAges(ages.map((current, index) => index === i ? Number(event.target.value) : current))}>{Array.from({ length: 18 }, (_, value) => <option key={value}>{value}</option>)}</select></label>)}
          <button disabled={loading} className="mt-auto rounded-lg bg-blue-700 px-5 py-3 font-semibold text-white disabled:opacity-60">{loading ? "A pesquisar…" : "Pesquisar"}</button>
        </form>
        {error && <p role="alert" className="mt-5 rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">{error}</p>}
        {results && (
          <section className="mt-8" aria-live="polite">
            <h2 className="text-xl font-bold">{results.offers.length ? `${results.offers.length} opções encontradas` : "Não foram encontrados voos para esta pesquisa."}</h2>
            {results.testMode && <p className="mt-2 text-sm font-medium text-amber-800">Resultados do ambiente de teste da Duffel.</p>}
            <div className="mt-4 grid gap-4">{results.offers.map((offer) => <OfferCard key={offer.id} offer={offer} />)}</div>
          </section>
        )}
      </div>
    </main>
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
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <p className="font-semibold">{offer.owner?.name ?? "Companhia aérea"}</p>
          {offer.slices?.map(({ segments }, i) => {
            const first = segments[0];
            const last = segments.at(-1);
            if (!first || !last) return null;
            return <p key={i} className="mt-2 text-sm text-slate-600">{first.origin.iata_code} → {last.destination.iata_code} · {first.departing_at.replace("T", " ").slice(0, 16)} · {segments.length > 1 ? `${segments.length - 1} escala(s)` : "Directo"}</p>;
          })}
          <p className="mt-2 text-sm text-slate-600">{offer.payment_requirements?.requires_instant_payment === false ? "Aceita pré-reserva" : "Condições confirmadas na selecção"}</p>
        </div>
        <div className="flex items-center gap-4">
          <p className="text-xl font-bold">{offer.total_amount} {offer.total_currency}</p>
          <Link href={`/flights/booking?offer=${encodeURIComponent(offer.id)}`} className="rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white">Seleccionar</Link>
        </div>
      </div>
    </article>
  );
}
