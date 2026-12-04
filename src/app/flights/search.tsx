"use client";
/* eslint-disable @next/next/no-img-element -- Duffel fornece logótipos em domínios de companhias variáveis. */

import { FormEvent, useState } from "react";
import Link from "next/link";

type Offer = { id: string; total_amount?: string; total_currency?: string; owner?: { name?: string; logo_symbol_url?: string }; slices?: Array<{ segments?: Array<{ departing_at?: string; arriving_at?: string; origin?: { iata_code?: string }; destination?: { iata_code?: string } }> }> };

const today = new Date().toISOString().slice(0, 10);

export function FlightSearch() {
  const [origin, setOrigin] = useState("");
  const [destination, setDestination] = useState("");
  const [departDate, setDepartDate] = useState(today);
  const [returnDate, setReturnDate] = useState("");
  const [adults, setAdults] = useState(1);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault(); setError(""); setLoading(true);
    try {
      const response = await fetch("/api/flights/search", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ origin, destination, departDate, returnDate: returnDate || undefined, adults, cabinClass: "economy" }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error?.message ?? "Não foi possível pesquisar voos.");
      setOffers(payload.data.offers ?? []);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Ocorreu um erro inesperado."); }
    finally { setLoading(false); }
  }

  return <main className="min-h-screen bg-slate-50 px-4 py-10 text-slate-900 sm:px-8">
    <div className="mx-auto max-w-6xl">
      <header className="mb-8 flex items-center justify-between"><Link className="font-bold text-blue-700" href="/">FlySmart</Link><Link className="text-sm font-medium" href="/login">Entrar</Link></header>
      <h1 className="text-3xl font-bold tracking-tight">Encontre o seu voo</h1><p className="mt-2 text-slate-600">Resultados em tempo real, fornecidos pelas companhias ligadas à Duffel.</p>
      <form onSubmit={submit} className="mt-7 grid gap-3 rounded-2xl bg-white p-5 shadow-lg shadow-slate-200/70 md:grid-cols-6">
        <Field label="Partida" value={origin} onChange={setOrigin} placeholder="LAD" />
        <Field label="Chegada" value={destination} onChange={setDestination} placeholder="LIS" />
        <label className="grid gap-1 text-sm font-medium">Partida<input required min={today} type="date" value={departDate} onChange={(e) => setDepartDate(e.target.value)} className="rounded-lg border border-slate-300 p-3" /></label>
        <label className="grid gap-1 text-sm font-medium">Regresso<input min={departDate} type="date" value={returnDate} onChange={(e) => setReturnDate(e.target.value)} className="rounded-lg border border-slate-300 p-3" /></label>
        <label className="grid gap-1 text-sm font-medium">Viajantes<select value={adults} onChange={(e) => setAdults(Number(e.target.value))} className="rounded-lg border border-slate-300 p-3">{[1,2,3,4,5,6,7,8,9].map((number) => <option key={number} value={number}>{number} adulto{number > 1 ? "s" : ""}</option>)}</select></label>
        <button disabled={loading} className="mt-auto rounded-lg bg-blue-700 px-5 py-3 font-semibold text-white disabled:opacity-60">{loading ? "A pesquisar…" : "Pesquisar"}</button>
      </form>
      {error && <p role="alert" className="mt-5 rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">{error}</p>}
      {offers.length > 0 && <section className="mt-8"><h2 className="text-xl font-bold">{offers.length} opções encontradas</h2><div className="mt-4 grid gap-4">{offers.map((offer) => <OfferCard key={offer.id} offer={offer} />)}</div></section>}
    </div>
  </main>;
}

function Field({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (value: string) => void; placeholder: string }) {
  return <label className="grid gap-1 text-sm font-medium">{label}<input required value={value} onChange={(e) => onChange(e.target.value.toUpperCase().slice(0, 3))} placeholder={placeholder} maxLength={3} className="rounded-lg border border-slate-300 p-3 uppercase" /></label>;
}

function OfferCard({ offer }: { offer: Offer }) {
  const first = offer.slices?.[0]?.segments?.[0];
  const last = offer.slices?.[0]?.segments?.at(-1);
  return <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center"><div><p className="font-semibold">{offer.owner?.name ?? "Companhia aérea"}</p><p className="mt-2 text-sm text-slate-600">{first?.origin?.iata_code ?? "—"} → {last?.destination?.iata_code ?? "—"} · {first?.departing_at ? new Date(first.departing_at).toLocaleString("pt-PT") : "Horário a confirmar"}</p></div><div className="flex items-center gap-4">{offer.owner?.logo_symbol_url && <img src={offer.owner.logo_symbol_url} alt="" className="size-9 object-contain" />}<p className="text-xl font-bold">{offer.total_amount} {offer.total_currency}</p><a href={`/flights/booking?offer=${encodeURIComponent(offer.id)}`} className="rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white">Selecionar</a></div></div></article>;
}
