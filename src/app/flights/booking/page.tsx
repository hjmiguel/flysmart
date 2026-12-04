"use client";

import Link from "next/link";
import { Suspense, type FormEvent, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

type Quote = {
  amount: string;
  currency: string;
  expiresAt: string;
  testMode: boolean;
  canHold: boolean;
  requiresDocuments: boolean;
  ages: (number | null)[];
};

const field = "rounded border border-slate-300 p-3";

export default function BookingPage() {
  return (
    <Suspense fallback={<main className="p-8">A carregar a oferta…</main>}>
      <BookingForm />
    </Suspense>
  );
}

function BookingForm() {
  const offerId = useSearchParams().get("offer") ?? "";
  const router = useRouter();
  const [quote, setQuote] = useState<Quote | null>(null);
  const [message, setMessage] = useState("");
  const [needsLogin, setNeedsLogin] = useState(false);
  const [loading, setLoading] = useState(false);
  const [requestVersion, setRequestVersion] = useState(0);

  useEffect(() => {
    if (!offerId) return;
    const controller = new AbortController();
    fetch(`/api/bookings/draft?offer=${encodeURIComponent(offerId)}`, { signal: controller.signal })
      .then(async (response) => {
        const payload = await response.json();
        if (controller.signal.aborted) return;
        if (response.ok) setQuote(payload.data);
        else {
          setNeedsLogin(response.status === 401);
          setMessage(payload.error?.message ?? "Não foi possível confirmar a oferta.");
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setMessage("Não foi possível confirmar a oferta.");
      });
    return () => controller.abort();
  }, [offerId, requestVersion]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!quote || loading) return;
    const form = new FormData(event.currentTarget);
    const travelers = quote.ages.map((_, index) => Object.fromEntries(
      ["firstName", "lastName", "birthDate", "nationality", "title", "gender", "email", "phone"]
        .map((name) => [name, form.get(`${index}-${name}`)]),
    ));
    setLoading(true);
    setMessage("");
    try {
      const response = await fetch("/api/bookings/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          offerId, amount: quote.amount, currency: quote.currency, travelers,
          contactEmail: travelers[0].email, contactPhone: travelers[0].phone,
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        setMessage(payload.error?.message ?? "Não foi possível criar a pré-reserva.");
        if (response.status === 409) setRequestVersion((version) => version + 1);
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
    <main className="min-h-screen bg-slate-50 p-6 text-slate-900">
      <section className="mx-auto max-w-2xl rounded-2xl bg-white p-6 shadow">
        <Link href="/flights" className="text-sm font-semibold text-blue-700">← Voltar à pesquisa</Link>
        <h1 className="mt-4 text-2xl font-bold">Pré-reservar voo</h1>
        {!offerId && <p className="mt-4">Seleccione uma oferta para continuar.</p>}
        {offerId && !quote && !message && <p role="status" className="mt-4">A confirmar a disponibilidade…</p>}
        {message && <p role="alert" className="mt-4 rounded-lg bg-amber-50 p-3 text-amber-900">{message}</p>}
        {needsLogin && <Link href={`/login?returnTo=${encodeURIComponent(returnTo)}`} className="mt-4 inline-block font-semibold text-blue-700">Entrar e continuar</Link>}
        {quote && <>
          <div className="my-5 rounded-lg bg-slate-100 p-4">
            <p className="font-semibold">Total da oferta · {quote.amount} {quote.currency}</p>
            <p className="mt-1 text-sm text-slate-600">Oferta válida até {new Date(quote.expiresAt).toLocaleString("pt-PT")}.</p>
            {quote.testMode && <p className="mt-2 text-sm font-semibold text-amber-800">Ambiente de teste. Use apenas dados fictícios.</p>}
          </div>
          {quote.canHold ? (
            <form onSubmit={submit} className="grid gap-5">
              {quote.ages.map((age, index) => {
                const name = (key: string) => `${index}-${key}`;
                return (
                  <fieldset key={index} className="grid gap-3 rounded-lg border border-slate-200 p-4 sm:grid-cols-2">
                    <legend className="px-1 font-semibold">Viajante {index + 1} · {age === null ? "Adulto" : `${age} anos`}</legend>
                    <label className="grid gap-1 text-sm">Nome próprio<input className={field} name={name("firstName")} required maxLength={100} /></label>
                    <label className="grid gap-1 text-sm">Apelido<input className={field} name={name("lastName")} required maxLength={100} /></label>
                    <label className="grid gap-1 text-sm">Data de nascimento<input className={field} name={name("birthDate")} type="date" required /></label>
                    <label className="grid gap-1 text-sm">Nacionalidade · código ISO<input className={field} name={name("nationality")} placeholder="AO" required pattern="[A-Za-z]{2}" /></label>
                    <label className="grid gap-1 text-sm">Tratamento<select className={field} name={name("title")} required defaultValue=""><option value="" disabled>Seleccione</option>{["Mr", "Mrs", "Ms", "Miss", "Mx", "Dr"].map((title) => <option key={title} value={title.toLowerCase()}>{title}</option>)}</select></label>
                    <label className="grid gap-1 text-sm">Sexo conforme documento<select className={field} name={name("gender")} required defaultValue=""><option value="" disabled>Seleccione</option><option value="f">Feminino</option><option value="m">Masculino</option></select></label>
                    <label className="grid gap-1 text-sm">E-mail do viajante<input className={field} name={name("email")} type="email" required maxLength={191} /></label>
                    <label className="grid gap-1 text-sm">Telefone internacional<input className={field} name={name("phone")} type="tel" required placeholder="+244900000000" /></label>
                  </fieldset>
                );
              })}
              <p className="text-sm text-slate-600">Ao confirmar, os dados dos viajantes são enviados à Duffel e à companhia aérea para solicitar a pré-reserva. O primeiro viajante será o contacto da reserva.</p>
              <button disabled={loading} className="rounded-lg bg-blue-700 p-3 font-semibold text-white disabled:opacity-60">{loading ? "A confirmar…" : "Confirmar pré-reserva sem pagamento"}</button>
            </form>
          ) : <p className="text-sm text-slate-700">{quote.requiresDocuments ? "Esta tarifa exige dados de documento. Escolha outra opção para pré-reservar online." : "Esta tarifa exige pagamento imediato. Escolha uma opção que permita pré-reserva."}</p>}
        </>}
      </section>
    </main>
  );
}
"use client";

import { Suspense, type FormEvent, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useRouter } from "next/navigation";

export default function BookingPage() {
  return (
    <Suspense fallback={<main className="p-8">A carregar os dados da reserva…</main>}>
      <BookingForm />
    </Suspense>
  );
}

function BookingForm() {
  const offerId = useSearchParams().get("offer") ?? "";
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setLoading(true); setMessage("");
    const data = new FormData(event.currentTarget);
    const response = await fetch("/api/bookings/draft", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ offerId, contactEmail: data.get("email"), contactPhone: data.get("phone"), travelers: [{ type: "adult", firstName: data.get("firstName"), lastName: data.get("lastName"), birthDate: data.get("birthDate"), nationality: data.get("nationality") }] }) });
    const payload = await response.json(); setLoading(false);
    if (!response.ok) { setMessage(payload.error?.message ?? "Não foi possível criar a reserva."); return; }
    router.push(`/booking/${payload.data.id}`);
  }
  if (!offerId) return <main className="p-8">Oferta inválida. <a className="text-blue-700 underline" href="/flights">Voltar à pesquisa</a>.</main>;
  return <main className="min-h-screen bg-slate-50 p-6"><form onSubmit={submit} className="mx-auto grid max-w-xl gap-4 rounded-2xl bg-white p-7 shadow"><h1 className="text-2xl font-bold">Dados para a reserva</h1><p className="text-sm text-slate-600">A oferta será validada novamente antes de guardar a reserva.</p><input name="email" required type="email" placeholder="Email de contacto" className="rounded border p-3" /><input name="phone" required placeholder="Telefone" className="rounded border p-3" /><input name="firstName" required placeholder="Primeiro nome (como no documento)" className="rounded border p-3" /><input name="lastName" required placeholder="Apelido (como no documento)" className="rounded border p-3" /><label>Data de nascimento<input name="birthDate" required type="date" className="ml-3 rounded border p-3" /></label><input name="nationality" required minLength={2} maxLength={2} placeholder="Nacionalidade (AO)" className="rounded border p-3 uppercase" />{message && <p role="alert" className="text-red-700">{message}</p>}<button disabled={loading} className="rounded bg-blue-700 p-3 font-semibold text-white disabled:opacity-60">{loading ? "A validar…" : "Continuar para pagamento"}</button></form></main>;
}
