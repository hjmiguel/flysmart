"use client";

import Link from "next/link";
import { Suspense, type FormEvent, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { DuffelOffer } from "@/modules/flights/duffel";
import { FareConditions, FlightItinerary } from "../offer-details";

type Quote = Pick<DuffelOffer, "slices" | "conditions"> & {
  amount: string;
  currency: string;
  expiresAt: string;
  testMode: boolean;
  canHold: boolean;
  requiresDocuments: boolean;
  ages: (number | null)[];
  carrierName?: string;
  baseAmount?: string | null;
  baseCurrency?: string | null;
  taxAmount?: string | null;
  taxCurrency?: string | null;
  lastTravelDate: string;
};

const field = "min-w-0 rounded-xl border border-slate-300 bg-white p-3";

export default function BookingPage() {
  return (
    <Suspense fallback={<main className="p-8">A carregar a oferta…</main>}>
      <SelectedBooking />
    </Suspense>
  );
}

function SelectedBooking() {
  const offerId = useSearchParams().get("offer") ?? "";
  return <BookingForm key={offerId} offerId={offerId} />;
}

function BookingForm({ offerId }: { offerId: string }) {
  const router = useRouter();
  const [quote, setQuote] = useState<Quote | null>(null);
  const [message, setMessage] = useState("");
  const [needsLogin, setNeedsLogin] = useState(false);
  const [loading, setLoading] = useState(false);
  const [requestVersion, setRequestVersion] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (!offerId) return;
    const controller = new AbortController();
    fetch(`/api/bookings/draft?offer=${encodeURIComponent(offerId)}`, { signal: controller.signal })
      .then(async (response) => {
        const payload = await response.json();
        if (controller.signal.aborted) return;
        setRefreshing(false);
        if (response.ok) setQuote(payload.data);
        else {
          setQuote(null);
          setNeedsLogin(response.status === 401);
          setMessage(payload.error?.message ?? "Não foi possível confirmar a oferta.");
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setQuote(null);
          setRefreshing(false);
          setMessage("Não foi possível confirmar a oferta.");
        }
      });
    return () => controller.abort();
  }, [offerId, requestVersion]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!quote || loading || refreshing || needsLogin) return;
    const form = new FormData(event.currentTarget);
    const contactEmail = String(form.get("contactEmail") ?? "");
    const contactPhone = String(form.get("contactPhone") ?? "").replace(/[\s()-]/g, "");
    const travelers = quote.ages.map((_, index) => ({
      ...Object.fromEntries(
        ["firstName", "lastName", "birthDate", "nationality", "title", "gender"].map((name) => [name, form.get(`${index}-${name}`)]),
      ),
      email: form.get(`${index}-email`) || contactEmail,
      phone: String(form.get(`${index}-phone`) || contactPhone).replace(/[\s()-]/g, ""),
      passport: quote.requiresDocuments ? {
        number: form.get(`${index}-passportNumber`),
        issuingCountry: form.get(`${index}-passportCountry`),
        expiresOn: form.get(`${index}-passportExpiry`),
      } : undefined,
    }));
    setLoading(true);
    setMessage("");
    try {
      const response = await fetch("/api/bookings/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          offerId, amount: quote.amount, currency: quote.currency, travelers,
          contactEmail, contactPhone,
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        setMessage(payload.error?.message ?? "Não foi possível criar a pré-reserva.");
        if (response.status === 409) {
          setRefreshing(true);
          setRequestVersion((version) => version + 1);
        }
        if (response.status === 401) setNeedsLogin(true);
        return;
      }
      router.push(`/booking/${payload.data.id}`);
    } catch {
      setMessage("A resposta foi interrompida. Pode tentar novamente para consultar o estado da reserva.");
    } finally {
      setLoading(false);
    }
  }

  const returnTo = `/flights/booking?offer=${encodeURIComponent(offerId)}`;
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900 sm:px-8">
      <div className="mx-auto max-w-6xl">
        <Link href="/flights" className="text-sm font-semibold text-blue-700">← Voltar à pesquisa</Link>
        <h1 className="mt-4 text-3xl font-bold tracking-tight">Pré-reservar voo</h1>
        {!offerId && <p className="mt-4">Seleccione uma oferta para continuar.</p>}
        {offerId && !quote && !message && <p role="status" className="mt-4">A confirmar a disponibilidade…</p>}
        {message && <p role="alert" className="mt-4 rounded-lg bg-amber-50 p-3 text-amber-900">{message}</p>}
        {needsLogin && <Link href={`/login?returnTo=${encodeURIComponent(returnTo)}`} className="mt-4 inline-block font-semibold text-blue-700">Entrar e continuar</Link>}
        {quote && <>
          {quote.testMode && <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-900">Ambiente de teste. Use apenas dados fictícios.</p>}
          <div className="mt-5 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)]">
            <aside className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 lg:col-start-2 lg:row-start-1" aria-label="Resumo da reserva">
              <h2 className="text-lg font-bold">Resumo da reserva</h2>
              <p className="text-sm">{[quote.carrierName, `${quote.ages.length} ${quote.ages.length === 1 ? "viajante" : "viajantes"}`].filter(Boolean).join(" · ")}</p>
              <FlightItinerary slices={quote.slices} />
              <FareConditions conditions={quote.conditions} />
              <dl className="grid gap-1 border-t border-slate-200 pt-3">
                {quote.baseAmount && quote.baseCurrency && <div className="flex justify-between gap-2 text-sm"><dt>Tarifa base</dt><dd>{quote.baseAmount} {quote.baseCurrency}</dd></div>}
                {quote.taxAmount && quote.taxCurrency && <div className="flex justify-between gap-2 text-sm"><dt>Impostos</dt><dd>{quote.taxAmount} {quote.taxCurrency}</dd></div>}
                <div className="flex justify-between gap-2 font-bold"><dt>Total da oferta</dt><dd>{quote.amount} {quote.currency}</dd></div>
              </dl>
              <p className="text-sm text-slate-600">Oferta válida até {new Date(quote.expiresAt).toLocaleString("pt-PT")}.</p>
            </aside>
            {quote.canHold ? (
              <form onSubmit={submit} className="grid gap-4 lg:col-start-1 lg:row-start-1">
                <fieldset className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-2">
                  <legend className="px-2 font-semibold">Contacto da reserva</legend>
                  <label className="grid gap-1 text-sm">E-mail<input className={field} name="contactEmail" type="email" autoComplete="email" required maxLength={191} /></label>
                  <label className="grid gap-1 text-sm">Telefone com indicativo<input className={field} name="contactPhone" type="tel" autoComplete="tel" required placeholder="+244 900 000 000" maxLength={30} /></label>
                </fieldset>
                {quote.ages.map((age, index) => {
                  const name = (key: string) => `${index}-${key}`;
                  return (
                    <fieldset key={index} className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-2">
                      <legend className="px-2 font-semibold">Viajante {index + 1} · {age === null ? "Adulto" : age < 2 ? "Bebé" : `${age} anos`}</legend>
                      <label className="grid gap-1 text-sm">Nome próprio<input className={field} name={name("firstName")} required maxLength={100} /></label>
                      <label className="grid gap-1 text-sm">Apelido<input className={field} name={name("lastName")} required maxLength={100} /></label>
                      <label className="grid gap-1 text-sm">Data de nascimento<input className={field} name={name("birthDate")} type="date" required /></label>
                      <label className="grid gap-1 text-sm">Nacionalidade · código de país<input className={field} name={name("nationality")} placeholder="AO" required pattern="[A-Za-z]{2}" maxLength={2} /></label>
                      <label className="grid gap-1 text-sm">Tratamento<select className={field} name={name("title")} required defaultValue=""><option value="" disabled>Seleccione</option>{["Mr", "Mrs", "Ms", "Miss", "Mx", "Dr"].map((title) => <option key={title} value={title.toLowerCase()}>{title}</option>)}</select></label>
                      <label className="grid gap-1 text-sm">Sexo conforme documento<select className={field} name={name("gender")} required defaultValue=""><option value="" disabled>Seleccione</option><option value="f">Feminino</option><option value="m">Masculino</option></select></label>
                      <details className="sm:col-span-2">
                        <summary className="cursor-pointer text-sm font-medium text-blue-800">Usar um contacto diferente para este viajante</summary>
                        <div className="mt-3 grid gap-3 sm:grid-cols-2">
                          <label className="grid gap-1 text-sm">E-mail do viajante<input className={field} name={name("email")} type="email" maxLength={191} /></label>
                          <label className="grid gap-1 text-sm">Telefone do viajante com indicativo<input className={field} name={name("phone")} type="tel" placeholder="+244 900 000 000" maxLength={30} /></label>
                        </div>
                      </details>
                      {quote.requiresDocuments && <>
                        <p className="mt-2 font-semibold sm:col-span-2">Passaporte exigido pela companhia</p>
                        <label className="grid gap-1 text-sm">Número do passaporte<input className={field} name={name("passportNumber")} autoComplete="off" pattern="[A-Za-z0-9]{1,30}" required maxLength={30} /></label>
                        <label className="grid gap-1 text-sm">País emissor · código de país<input className={field} name={name("passportCountry")} placeholder="AO" required pattern="[A-Za-z]{2}" maxLength={2} /></label>
                        <label className="grid gap-1 text-sm">Data de validade<input className={field} name={name("passportExpiry")} type="date" min={quote.lastTravelDate} required /></label>
                      </>}
                    </fieldset>
                  );
                })}
                <p className="text-sm text-slate-600">Ao confirmar, os dados e o contacto dos viajantes são enviados à Duffel e à companhia aérea para solicitar a pré-reserva. O pagamento é tratado na página da reserva.</p>
                <button disabled={loading || refreshing || needsLogin} className="rounded-xl bg-blue-700 p-3 font-semibold text-white disabled:opacity-60">{refreshing ? "A actualizar a oferta…" : loading ? "A confirmar…" : "Confirmar pré-reserva sem pagamento"}</button>
              </form>
            ) : <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900 lg:col-start-1 lg:row-start-1">{quote.requiresDocuments ? "Esta tarifa exige documentos e não está disponível para pré-reserva online. Escolha outra opção." : "Esta tarifa exige pagamento imediato. Escolha uma opção que permita pré-reserva."}</p>}
          </div>
        </>}
      </div>
    </main>
  );
}
