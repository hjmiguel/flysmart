"use client";

import Link from "next/link";
import { Suspense, type FormEvent, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ageMatchesSearch } from "@/modules/bookings/validation.mjs";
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

const button = "rounded-xl bg-blue-700 px-4 py-3 font-semibold text-white disabled:opacity-60";
const outlineButton = "rounded-xl border border-slate-300 px-4 py-3 font-semibold text-slate-700 disabled:opacity-60";
const internationalPhone = /^\+[1-9]\d{6,14}$/;

function phoneNumber(value: string) {
  return value.replace(/[\s()-]/g, "");
}

function readBooking(form: HTMLFormElement, quote: Quote) {
  const data = new FormData(form);
  const read = (name: string) => String(data.get(name) ?? "").trim();
  const contactEmail = read("contactEmail");
  const contactPhone = phoneNumber(read("contactPhone"));
  const travelers = quote.ages.map((_, index) => {
    const value = (key: string) => read(`${index}-${key}`);
    return {
      firstName: value("firstName"),
      lastName: value("lastName"),
      birthDate: value("birthDate"),
      nationality: value("nationality").toUpperCase(),
      title: value("title"),
      gender: value("gender"),
      email: value("email") || contactEmail,
      phone: phoneNumber(value("phone")) || contactPhone,
      passport: quote.requiresDocuments ? {
        number: value("passportNumber"),
        issuingCountry: value("passportCountry"),
        expiresOn: value("passportExpiry"),
      } : undefined,
    };
  });
  return { contactEmail, contactPhone, travelers };
}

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
  const [step, setStep] = useState(0);
  const [review, setReview] = useState<ReturnType<typeof readBooking> | null>(null);
  const [invalidField, setInvalidField] = useState("");
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const stepChanged = useRef(false);

  const reviewStep = (quote?.ages.length ?? 0) + 1;

  useEffect(() => {
    if (stepChanged.current) stepHeading.current?.focus();
  }, [step]);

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

  function goTo(next: number) {
    stepChanged.current = true;
    setMessage("");
    setInvalidField("");
    setStep(next);
  }

  function validatePanel(form: HTMLFormElement, index: number, currentQuote: Quote) {
    const panel = form.querySelector(`[data-step="${index}"]`);
    const fields = panel?.querySelectorAll<HTMLInputElement | HTMLSelectElement>("input, select") ?? [];
    for (const control of fields) {
      control.setCustomValidity("");
      const value = control.value.trim();
      if (control.required && !value) control.setCustomValidity("Preencha este campo.");
      if (control instanceof HTMLInputElement && control.type === "tel" && value && !internationalPhone.test(phoneNumber(value))) {
        control.setCustomValidity("Introduza o indicativo internacional, por exemplo +244.");
      }
      if (control.name.endsWith("-birthDate") && value
        && !ageMatchesSearch(value, currentQuote.lastTravelDate, currentQuote.ages[index - 1])) {
        control.setCustomValidity("A data de nascimento deve corresponder à idade indicada na pesquisa, na data do último voo.");
      }
      if (!control.validity.valid) return control.name;
    }
    return "";
  }

  function reportField(name: string) {
    const input = document.getElementById(`booking-${name}`);
    if (input instanceof HTMLInputElement || input instanceof HTMLSelectElement) {
      const details = input.closest("details");
      if (details) details.open = true;
      input.reportValidity();
    }
  }

  useEffect(() => {
    if (invalidField) reportField(invalidField);
  }, [invalidField, step]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!quote || loading || refreshing || needsLogin) return;
    const form = event.currentTarget;
    if (step < reviewStep) {
      const invalid = validatePanel(form, step, quote);
      if (invalid) {
        reportField(invalid);
        return;
      }
      const next = review ? reviewStep : step + 1;
      if (next === reviewStep) setReview(readBooking(form, quote));
      goTo(next);
      return;
    }

    for (let index = 0; index < reviewStep; index++) {
      const invalid = validatePanel(form, index, quote);
      if (invalid) {
        goTo(index);
        setInvalidField(invalid);
        return;
      }
    }
    const booking = readBooking(form, quote);
    setLoading(true);
    setMessage("");
    try {
      const response = await fetch("/api/bookings/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          offerId, amount: quote.amount, currency: quote.currency, ...booking,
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
              <details open={step === reviewStep}>
                <summary className="cursor-pointer text-sm font-semibold text-blue-800">Itinerário, bagagem e condições</summary>
                <div className="mt-3 grid gap-4">
                  <FlightItinerary slices={quote.slices} />
                  <FareConditions conditions={quote.conditions} />
                </div>
              </details>
              <dl className="grid gap-1 border-t border-slate-200 pt-3">
                {quote.baseAmount && quote.baseCurrency && <div className="flex justify-between gap-2 text-sm"><dt>Tarifa base</dt><dd>{quote.baseAmount} {quote.baseCurrency}</dd></div>}
                {quote.taxAmount && quote.taxCurrency && <div className="flex justify-between gap-2 text-sm"><dt>Impostos</dt><dd>{quote.taxAmount} {quote.taxCurrency}</dd></div>}
                <div className="flex justify-between gap-2 font-bold"><dt>Total da oferta</dt><dd>{quote.amount} {quote.currency}</dd></div>
              </dl>
              <p className="text-sm text-slate-600">Oferta válida até {new Date(quote.expiresAt).toLocaleString("pt-PT")}.</p>
            </aside>
            {quote.canHold ? (
              <form noValidate onSubmit={submit} className="grid gap-4 lg:col-start-1 lg:row-start-1">
                <ol className="grid grid-cols-3 gap-2 text-center text-xs font-semibold sm:text-sm" aria-label="Etapas da pré-reserva">
                  {["Contacto", "Viajantes", "Revisão"].map((name, index) => {
                    const current = index === (step === 0 ? 0 : step === reviewStep ? 2 : 1);
                    return <li key={name} aria-current={current ? "step" : undefined} className={`rounded-lg px-2 py-2 ${current ? "bg-blue-100 text-blue-900" : "bg-slate-100 text-slate-600"}`}>{name}</li>;
                  })}
                </ol>
                <h2 ref={stepHeading} tabIndex={-1} className="text-xl font-bold">
                  {step === 0 ? "Contacto da reserva" : step === reviewStep ? "Rever pré-reserva" : `Viajante ${step} de ${quote.ages.length}`}
                </h2>
                <div hidden={step !== 0} data-step={0}>
                <fieldset className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-2">
                  <legend className="sr-only">Dados de contacto</legend>
                  <label className="grid gap-1 text-sm">E-mail<input className={field} name="contactEmail" id="booking-contactEmail" type="email" autoComplete="email" required maxLength={191} /></label>
                  <label className="grid gap-1 text-sm">Telefone com indicativo<input className={field} name="contactPhone" id="booking-contactPhone" type="tel" autoComplete="tel" required placeholder="+244 900 000 000" maxLength={30} /></label>
                </fieldset>
                </div>
                {quote.ages.map((age, index) => {
                  const name = (key: string) => `${index}-${key}`;
                  return (
                    <div key={index} data-step={index + 1} hidden={step !== index + 1}>
                    <fieldset className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-2">
                      <legend className="px-2 font-semibold">Viajante {index + 1} · {age === null ? "Adulto" : age < 2 ? "Bebé" : `${age} anos`}</legend>
                      <label className="grid gap-1 text-sm">Nome próprio<input className={field} name={name("firstName")} id={`booking-${name("firstName")}`} required maxLength={100} /></label>
                      <label className="grid gap-1 text-sm">Apelido<input className={field} name={name("lastName")} id={`booking-${name("lastName")}`} required maxLength={100} /></label>
                      <label className="grid gap-1 text-sm">Data de nascimento<input className={field} name={name("birthDate")} id={`booking-${name("birthDate")}`} type="date" required /></label>
                      <label className="grid gap-1 text-sm">Nacionalidade · código de país<input className={field} name={name("nationality")} id={`booking-${name("nationality")}`} placeholder="AO" required pattern="[A-Za-z]{2}" maxLength={2} /></label>
                      <label className="grid gap-1 text-sm">Tratamento<select className={field} name={name("title")} id={`booking-${name("title")}`} required defaultValue=""><option value="" disabled>Seleccione</option>{["Mr", "Mrs", "Ms", "Miss", "Mx", "Dr"].map((title) => <option key={title} value={title.toLowerCase()}>{title}</option>)}</select></label>
                      <label className="grid gap-1 text-sm">Sexo conforme documento<select className={field} name={name("gender")} id={`booking-${name("gender")}`} required defaultValue=""><option value="" disabled>Seleccione</option><option value="f">Feminino</option><option value="m">Masculino</option></select></label>
                      <details className="sm:col-span-2">
                        <summary className="cursor-pointer text-sm font-medium text-blue-800">Usar um contacto diferente para este viajante</summary>
                        <div className="mt-3 grid gap-3 sm:grid-cols-2">
                          <label className="grid gap-1 text-sm">E-mail do viajante<input className={field} name={name("email")} id={`booking-${name("email")}`} type="email" maxLength={191} /></label>
                          <label className="grid gap-1 text-sm">Telefone do viajante com indicativo<input className={field} name={name("phone")} id={`booking-${name("phone")}`} type="tel" placeholder="+244 900 000 000" maxLength={30} /></label>
                        </div>
                      </details>
                      {quote.requiresDocuments && <>
                        <p className="mt-2 font-semibold sm:col-span-2">Passaporte exigido pela companhia</p>
                        <label className="grid gap-1 text-sm">Número do passaporte<input className={field} name={name("passportNumber")} id={`booking-${name("passportNumber")}`} autoComplete="off" pattern="[A-Za-z0-9]{1,30}" required maxLength={30} /></label>
                        <label className="grid gap-1 text-sm">País emissor · código de país<input className={field} name={name("passportCountry")} id={`booking-${name("passportCountry")}`} placeholder="AO" required pattern="[A-Za-z]{2}" maxLength={2} /></label>
                        <label className="grid gap-1 text-sm">Data de validade<input className={field} name={name("passportExpiry")} id={`booking-${name("passportExpiry")}`} type="date" min={quote.lastTravelDate} required /></label>
                      </>}
                    </fieldset>
                    </div>
                  );
                })}
                {step === reviewStep && review && <section className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5" aria-label="Dados a confirmar">
                  <div className="flex flex-wrap justify-between gap-2 border-b border-slate-200 pb-3">
                    <div className="break-all text-sm">
                      <h3 className="font-semibold">Contacto</h3>
                      <p>{review.contactEmail}</p>
                      <p>{review.contactPhone}</p>
                    </div>
                    <button type="button" disabled={loading || refreshing} onClick={() => goTo(0)} className="self-start font-semibold text-blue-800">Editar contacto</button>
                  </div>
                  {review.travelers.map((traveler, index) => <div key={index} className="flex flex-wrap justify-between gap-2 text-sm">
                    <div className="min-w-0 break-words">
                      <h3 className="font-semibold">{traveler.firstName} {traveler.lastName}</h3>
                      <p>Nascimento {traveler.birthDate} · Nacionalidade {traveler.nationality}</p>
                      {traveler.email !== review.contactEmail && <p>{traveler.email}</p>}
                      {traveler.phone !== review.contactPhone && <p>{traveler.phone}</p>}
                      {traveler.passport && <p>Passaporte ••••{traveler.passport.number.slice(-4)} · {traveler.passport.issuingCountry} · Válido até {traveler.passport.expiresOn}</p>}
                    </div>
                    <button type="button" disabled={loading || refreshing} onClick={() => goTo(index + 1)} className="self-start font-semibold text-blue-800">Editar viajante {index + 1}</button>
                  </div>)}
                  <p className="border-t border-slate-200 pt-3 font-semibold">Total da oferta · {quote.amount} {quote.currency}</p>
                  <p className="text-sm text-slate-600">Ao confirmar, os dados são enviados à Duffel e à companhia aérea para solicitar a pré-reserva. O pagamento é tratado na página da reserva.</p>
                </section>}
                <div className="flex flex-wrap justify-between gap-3">
                  {step > 0 && <button type="button" disabled={loading || refreshing} onClick={() => goTo(step - 1)} className={outlineButton}>Voltar</button>}
                  <button disabled={loading || refreshing || needsLogin} className={`${button} ml-auto`}>
                    {refreshing ? "A actualizar a oferta…" : loading ? "A confirmar…" : step === reviewStep ? "Confirmar pré-reserva sem pagamento" : review ? "Voltar à revisão" : step === 0 ? "Continuar para viajantes" : step + 1 === reviewStep ? "Rever pré-reserva" : "Próximo viajante"}
                  </button>
                </div>
              </form>
            ) : <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900 lg:col-start-1 lg:row-start-1">{quote.requiresDocuments ? "Esta tarifa exige documentos e não está disponível para pré-reserva online. Escolha outra opção." : "Esta tarifa exige pagamento imediato. Escolha uma opção que permita pré-reserva."}</p>}
          </div>
        </>}
      </div>
    </main>
  );
}
