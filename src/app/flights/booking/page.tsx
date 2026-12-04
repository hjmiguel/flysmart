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
