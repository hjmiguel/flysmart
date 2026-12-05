import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { getSession, sessionCookieName } from "@/modules/auth/service";
import { getOrder } from "@/modules/flights/duffel";
import { duffelSandbox, proxySandbox, referenceDeadline, sandboxConfig } from "@/modules/payments/sandbox-checkout";

type BookingPageProps = { params: Promise<{ id: string }>; searchParams: Promise<{ payment?: string }> };

export default function BookingPage({ params, searchParams }: BookingPageProps) {
  return <Suspense fallback={<main className="p-8">A carregar a reserva…</main>}>
    <BookingDetail params={params} searchParams={searchParams} />
  </Suspense>;
}

async function BookingDetail({ params, searchParams }: BookingPageProps) {
  const session = await getSession((await cookies()).get(sessionCookieName)?.value);
  if (!session) redirect("/login");
  const { id } = await params;
  const booking = await db.booking.findFirst({ where: { id, userId: session.userId }, include: { travelers: true, offer: true, payments: true } });
  if (!booking) notFound();

  const order = booking.providerOrderRef ? await getOrder(booking.providerOrderRef).catch(() => null) : null;
  const deadline = order?.payment_status?.payment_required_by ?? booking.expiresAt?.toISOString();
  const expired = booking.status === "PENDING_PAYMENT" && deadline && Date.parse(deadline) <= Date.now()
    && !order?.documents?.length && (!order || order.payment_status?.awaiting_payment === false);
  const tickets = order?.documents?.filter((document) => document.type === "electronic_ticket") ?? [];
  const sandbox = session.user.role === "ADMIN" && order?.live_mode === false ? sandboxConfig() : null;
  const payment = sandbox ? booking.payments.find((item) => item.provider === proxySandbox) : null;
  const referenceReady = payment?.providerRef && await db.auditLog.findFirst({
    where: { entity: "Payment", entityId: payment.id, action: "PROXYPAY_SANDBOX_REFERENCE_CREATED" },
    select: { id: true },
  });
  const referenceExpiry = referenceDeadline(booking.expiresAt);
  const checkoutAvailable = sandbox && booking.status === "PENDING_PAYMENT" && !expired && !order?.cancelled_at
    && order?.payment_status?.awaiting_payment && referenceExpiry && referenceExpiry.getTime() > Date.now();
  const { payment: feedback } = await searchParams;
  const feedbackText = ({
    unavailable: "A pré-reserva não está disponível para pagamento de teste.",
    expired: "O prazo para gerar a referência já terminou.",
    currency: "A moeda desta ordem ainda não está disponível neste teste.",
    price: "O preço na Duffel mudou. A referência anterior precisa de revisão.",
    retry: "Não foi possível concluir a operação. Tente voltar a consultar o estado.",
  } as Record<string, string>)[feedback ?? ""];
  const label = order?.cancelled_at ? "Cancelada" : tickets.length ? "Bilhete emitido"
    : expired ? "Prazo expirado" : ({
      DRAFT: "A aguardar confirmação",
      PENDING_PAYMENT: "Pré-reserva · a aguardar pagamento",
      PAID: "Pagamento recebido · emissão em revisão",
      ISSUING: booking.payments.some((item) => item.provider === duffelSandbox && item.status === "FAILED") ? "Pagamento recebido · emissão em revisão" : "Em emissão",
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
        {tickets.length > 0 && <section className="mt-6" aria-label="Bilhetes electrónicos">
          <h2 className="font-semibold">Bilhetes electrónicos</h2>
          <ul className="mt-2 grid gap-1 text-sm">{tickets.map((ticket) => <li key={ticket.unique_identifier}>{ticket.unique_identifier}</li>)}</ul>
        </section>}
        {sandbox && <section className="mt-6 space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-slate-800">
          <h2 className="font-semibold">Multicaixa de teste</h2>
          <p>Ambiente de teste. Use o simulador da ProxyPay.</p>
          {feedbackText && <p role="alert">{feedbackText}</p>}
          {checkoutAvailable && payment?.status !== "PAID" && (referenceReady && payment?.providerRef ? (
            <dl className="grid gap-2 sm:grid-cols-2">
              <div><dt>Entidade</dt><dd className="font-semibold">{sandbox.entity}</dd></div>
              <div><dt>Referência</dt><dd className="font-semibold">{payment.providerRef}</dd></div>
              <div><dt>Montante de teste</dt><dd className="font-semibold">{payment.amount.toFixed(2)} Kz</dd></div>
              <div><dt>Válida até</dt><dd>{referenceExpiry.toLocaleString("pt-PT", { timeZone: "Africa/Luanda" })}</dd></div>
            </dl>
          ) : (
            <form method="post" action="/api/payments/proxypay">
              <input type="hidden" name="bookingId" value={booking.id} />
              <button name="action" value="reference" className="rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white">Gerar referência de teste</button>
            </form>
          ))}
          {payment?.status === "PAID" && <p>Pagamento de teste registado na ProxyPay.</p>}
          {booking.status !== "ISSUED" && <form method="post" action="/api/payments/proxypay">
            <input type="hidden" name="bookingId" value={booking.id} />
            <button name="action" value="refresh" className="font-semibold text-blue-700">Actualizar estado</button>
          </form>}
        </section>}
        {!sandbox && booking.status === "PENDING_PAYMENT" && !expired && !order?.cancelled_at && !tickets.length && <p className="mt-6 rounded-lg bg-amber-50 p-4 text-sm text-amber-900">A pré-reserva não inclui pagamento. O pagamento online ainda não está disponível. O preço pode mudar até à emissão.</p>}
      </section>
    </main>
  );
}
