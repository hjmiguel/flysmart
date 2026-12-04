import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { getSession, sessionCookieName } from "@/modules/auth/service";
import { getOrder } from "@/modules/flights/duffel";

type BookingPageProps = { params: Promise<{ id: string }> };

export default function BookingPage({ params }: BookingPageProps) {
  return <Suspense fallback={<main className="p-8">A carregar a reserva…</main>}>
    <BookingDetail params={params} />
  </Suspense>;
}

async function BookingDetail({ params }: BookingPageProps) {
  const session = await getSession((await cookies()).get(sessionCookieName)?.value);
  if (!session) redirect("/login");
  const { id } = await params;
  const booking = await db.booking.findFirst({ where: { id, userId: session.userId }, include: { travelers: true, offer: true } });
  if (!booking) notFound();

  const order = booking.providerOrderRef ? await getOrder(booking.providerOrderRef).catch(() => null) : null;
  const deadline = order?.payment_status?.payment_required_by ?? booking.expiresAt?.toISOString();
  const expired = booking.status === "PENDING_PAYMENT" && deadline && Date.parse(deadline) <= Date.now()
    && !order?.documents?.length && (!order || order.payment_status?.awaiting_payment === false);
  const label = order?.cancelled_at ? "Cancelada" : order?.documents?.some((document) => document.document_type === "electronic_ticket") ? "Bilhete emitido"
    : expired ? "Prazo expirado" : ({
      DRAFT: "A aguardar confirmação",
      PENDING_PAYMENT: "Pré-reserva · a aguardar pagamento",
      PAID: "Paga",
      ISSUING: "Em emissão",
      ISSUED: "Bilhete emitido",
      FAILED: "Pré-reserva recusada",
      EXPIRED: "Prazo expirado",
      CANCELLED: "Cancelada",
    })[booking.status];

  return (
    <main className="min-h-screen bg-slate-50 p-6 text-slate-900">
      <section className="mx-auto max-w-2xl rounded-2xl bg-white p-7 shadow-sm">
        <Link href="/flights" className="text-sm font-medium text-blue-700">← Nova pesquisa</Link>
        <h1 className="mt-5 text-3xl font-bold">Reserva {booking.reference}</h1>
        {order?.live_mode === false && <p className="mt-2 text-sm font-semibold text-amber-800">Reserva de teste da Duffel</p>}
        <dl className="mt-6 grid gap-4 rounded-xl bg-slate-50 p-5 sm:grid-cols-2">
          <div><dt className="text-sm text-slate-500">Estado</dt><dd className="font-semibold">{label}</dd></div>
          <div><dt className="text-sm text-slate-500">Total</dt><dd>{order?.total_amount ?? booking.offer.totalAmount.toString()} {order?.total_currency ?? booking.offer.currency}</dd></div>
          {order?.booking_reference && <div><dt className="text-sm text-slate-500">Localizador da companhia</dt><dd>{order.booking_reference}</dd></div>}
          {booking.providerOrderRef && deadline && <div><dt className="text-sm text-slate-500">Prazo de pagamento</dt><dd>{new Date(deadline).toLocaleString("pt-PT", { timeZone: "Africa/Luanda", timeZoneName: "short" })}</dd></div>}
          <div><dt className="text-sm text-slate-500">Contacto</dt><dd>{booking.contactEmail}</dd><dd>{booking.contactPhone}</dd></div>
          <div><dt className="text-sm text-slate-500">Viajantes</dt>{booking.travelers.map((traveler) => <dd key={traveler.id}>{traveler.firstName} {traveler.lastName}</dd>)}</div>
        </dl>
        {order?.slices?.length ? <section className="mt-6">
          <h2 className="font-semibold">Itinerário</h2>
          {order.slices.map(({ segments }, index) => <ul key={index} className="mt-2 grid gap-2 text-sm text-slate-700">
            {segments.map((segment, i) => <li key={i}>
              {segment.origin.iata_code} → {segment.destination.iata_code} · {segment.departing_at.replace("T", " ").slice(0, 16)} · {segment.operating_carrier?.name ?? segment.marketing_carrier?.name}
              {segment.marketing_carrier_flight_number ? ` · ${segment.marketing_carrier?.iata_code ?? ""}${segment.marketing_carrier_flight_number}` : ""}
            </li>)}
          </ul>)}
        </section> : null}
        {booking.status === "DRAFT" && <p className="mt-6 rounded-lg bg-amber-50 p-4 text-sm text-amber-900">A FlySmart ainda não confirmou a pré-reserva. Guarde esta referência e contacte o apoio antes de tentar reservar novamente.</p>}
        {booking.status === "PENDING_PAYMENT" && !expired && !order?.cancelled_at && !order?.documents?.length && <p className="mt-6 rounded-lg bg-amber-50 p-4 text-sm text-amber-900">A pré-reserva não inclui pagamento. O pagamento online ainda não está disponível. O preço pode mudar até à emissão.</p>}
      </section>
    </main>
  );
}
