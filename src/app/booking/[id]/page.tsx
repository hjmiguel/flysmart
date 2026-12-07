import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { cookies } from "next/headers";
import { z } from "zod";
import { db } from "@/lib/db";
import { getSession, sessionCookieName } from "@/modules/auth/service";
import { getOrder } from "@/modules/flights/duffel";
import { duffelSandbox, proxySandbox, referenceDeadline, sandboxConfig } from "@/modules/payments/sandbox-checkout";

const airport = z.object({ iata_code: z.string(), name: z.string(), city_name: z.string().nullish() });
const airline = z.object({ name: z.string(), iata_code: z.string().nullish() });
const sliceSchema = z.array(z.object({
  duration: z.string().nullish(),
  segments: z.array(z.object({
    origin: airport,
    destination: airport,
    departing_at: z.string(),
    arriving_at: z.string(),
    origin_terminal: z.string().nullish(),
    destination_terminal: z.string().nullish(),
    operating_carrier: airline.nullish(),
    marketing_carrier: airline.nullish(),
    marketing_carrier_flight_number: z.string().nullish(),
    stops: z.array(z.object({ airport })).nullish(),
  })).min(1),
})).min(1);

type TripSlices = z.infer<typeof sliceSchema>;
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
  const confirmedTrip = sliceSchema.safeParse(order?.slices);
  const savedOffer = z.object({ slices: sliceSchema }).safeParse(booking.offer.raw);
  const trip = confirmedTrip.success ? confirmedTrip.data : savedOffer.success ? savedOffer.data.slices : [];
  const deadline = order?.payment_status?.payment_required_by ?? booking.expiresAt?.toISOString();
  const expired = booking.status === "EXPIRED" || Boolean(order?.cancelled_at);
  const tickets = order?.documents?.filter((document) => document.type === "electronic_ticket") ?? [];
  const sandbox = session.user.role === "ADMIN" && order?.live_mode === false ? sandboxConfig() : null;
  const payment = sandbox ? booking.payments.find((item) => item.provider === proxySandbox) : null;
  const referenceReady = payment?.providerRef && await db.auditLog.findFirst({
    where: { entity: "Payment", entityId: payment.id, action: "PROXYPAY_SANDBOX_REFERENCE_CREATED" },
    select: { id: true },
  });
  const referenceExpiry = referenceDeadline(booking.expiresAt);
  const checkoutAvailable = sandbox && booking.status === "PENDING_PAYMENT" && !expired && !order?.cancelled_at
    && order?.payment_status?.awaiting_payment && referenceExpiry;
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
        <dl className="mt-6 grid gap-4 rounded-xl bg-slate-50 p-5 sm:grid-cols-2">
          <div><dt className="text-sm text-slate-500">Estado</dt><dd className="font-semibold">{label}</dd></div>
          <div><dt className="text-sm text-slate-500">Total</dt><dd>{order?.total_amount ?? booking.offer.totalAmount.toString()} {order?.total_currency ?? booking.offer.currency}</dd></div>
          {booking.providerOrderRef && deadline && <div><dt className="text-sm text-slate-500">Prazo de pagamento</dt><dd>{new Date(deadline).toLocaleString("pt-PT", { timeZone: "Africa/Luanda", timeZoneName: "short" })}</dd></div>}
          <div><dt className="text-sm text-slate-500">Contacto</dt><dd>{booking.contactEmail}</dd><dd>{booking.contactPhone}</dd></div>
          <div><dt className="text-sm text-slate-500">Viajantes</dt>{booking.travelers.map((traveler) => <dd key={traveler.id}>{traveler.firstName} {traveler.lastName}</dd>)}</div>
        </dl>
        <TripDetails slices={trip} confirmed={confirmedTrip.success} locator={order?.booking_reference} tickets={tickets} />
        {booking.status === "DRAFT" && <p className="mt-6 rounded-lg bg-amber-50 p-4 text-sm text-amber-900">A FlySmart ainda não confirmou a pré-reserva. Guarde esta referência e contacte o apoio antes de tentar reservar novamente.</p>}
        {booking.status === "PENDING_PAYMENT" && !expired && !order?.cancelled_at && !tickets.length && <section className="mt-6 space-y-4 rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-800">
          <h2 className="text-lg font-bold">Método de pagamento</h2>
          <p className="text-slate-600">Seleccione como pretende concluir a sua reserva.</p>
          <form method="post" action="/api/payments/method" className="grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="bookingId" value={booking.id} />
            <button name="method" value="VIAJA_JA_PAY_LATER" className="flex min-h-24 items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 text-left shadow-sm transition hover:border-blue-600">
              <img src="/payments/viaja-ja-pague-depois.png" alt="Viaja Já, Pague Já, Depois" className="h-14 w-28 object-contain" />
              <span><strong className="block">Viaja Já, Pague Já, Depois</strong><small className="mt-1 block text-slate-600">Receba acompanhamento da nossa equipa.</small></span>
            </button>
            <button name="method" value="MULTICAIXA_EXPRESS" className="flex min-h-24 items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 text-left shadow-sm transition hover:border-blue-600">
              <img src="/payments/multicaixa-express.jpg" alt="Multicaixa Express" className="h-14 w-24 rounded-md bg-[#13324f] object-contain p-1" />
              <span><strong className="block">Multicaixa Express</strong><small className="mt-1 block text-slate-600">Receba a referência de pagamento.</small></span>
            </button>
          </form>
        </section>}
        {sandbox && <section className="mt-6 space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-800">
          <h2 className="font-semibold">Referência Multicaixa</h2>
          {feedbackText && <p role="alert">{feedbackText}</p>}
          {checkoutAvailable && payment?.status !== "PAID" && (referenceReady && payment?.providerRef ? (
            <dl className="grid gap-2 sm:grid-cols-2">
              <div><dt>Entidade</dt><dd className="font-semibold">{sandbox.entity}</dd></div>
              <div><dt>Referência</dt><dd className="font-semibold">{payment.providerRef}</dd></div>
              <div><dt>Montante</dt><dd className="font-semibold">{payment.amount.toFixed(2)} Kz</dd></div>
              <div><dt>Válida até</dt><dd>{referenceExpiry.toLocaleString("pt-PT", { timeZone: "Africa/Luanda" })}</dd></div>
            </dl>
          ) : (
            <form method="post" action="/api/payments/proxypay">
              <input type="hidden" name="bookingId" value={booking.id} />
              <button name="action" value="reference" className="rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white">Gerar referência</button>
            </form>
          ))}
          {payment?.status === "PAID" && <p>Pagamento registado.</p>}
          {booking.status !== "ISSUED" && <form method="post" action="/api/payments/proxypay">
            <input type="hidden" name="bookingId" value={booking.id} />
            <button name="action" value="refresh" className="font-semibold text-blue-700">Actualizar estado</button>
          </form>}
        </section>}
      </section>
    </main>
  );
}

function TripDetails({ slices, confirmed, locator, tickets }: {
  slices: TripSlices;
  confirmed: boolean;
  locator?: string;
  tickets: { unique_identifier: string }[];
}) {
  return (
    <section aria-labelledby="trip-details" className="mt-7 space-y-4">
      <h2 id="trip-details" className="text-xl font-bold">Detalhes da viagem</h2>
      {(locator || tickets.length > 0) && (
        <dl className="grid gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-2">
          {locator && <div><dt className="text-sm text-slate-600">Localizador da companhia</dt><dd className="font-semibold">{locator}</dd></div>}
          {tickets.length > 0 && <div>
            <dt className="text-sm text-slate-600">{tickets.length === 1 ? "Bilhete electrónico" : "Bilhetes electrónicos"}</dt>
            {tickets.map((ticket) => <dd key={ticket.unique_identifier} className="font-semibold">{ticket.unique_identifier}</dd>)}
          </div>}
        </dl>
      )}
      {slices.length === 0 ? <p className="text-sm text-slate-600">Os detalhes do itinerário ainda não estão disponíveis.</p> : (
        <p className="text-sm text-slate-600">{confirmed ? "Os horários são locais em cada aeroporto." : "Itinerário da oferta guardada. Os horários são locais e estão sujeitos a confirmação."}</p>
      )}
      {slices.map(({ segments, duration }, i) => {
        const first = segments[0];
        const last = segments[segments.length - 1];
        const totalDuration = formatDuration(duration);
        const connections = segments.length - 1;
        const stops = segments.reduce((total, segment) => total + (segment.stops?.length ?? 0), 0);
        const routeNotes = [
          connections ? (connections === 1 ? "1 ligação" : `${connections} ligações`) : null,
          stops ? (stops === 1 ? "1 paragem intermédia" : `${stops} paragens intermédias`) : null,
        ].filter(Boolean);
        return (
          <article key={i} className="overflow-hidden rounded-xl border border-slate-200">
            <header className="bg-slate-50 p-4">
              <h3 className="font-semibold">{i === 0 ? "Ida" : i === 1 ? "Regresso" : `Trajecto ${i + 1}`} · {first.origin.iata_code} → {last.destination.iata_code}</h3>
              <p className="mt-1 text-sm text-slate-600">{routeNotes.join(" · ") || "Voo directo"}{totalDuration ? ` · ${totalDuration}` : ""}</p>
            </header>
            <ol className="divide-y divide-slate-200">
              {segments.map((segment, index) => {
                const previous = segments[index - 1];
                const flightNumber = segment.marketing_carrier_flight_number
                  ? `${segment.marketing_carrier?.iata_code ?? ""}${segment.marketing_carrier_flight_number}` : null;
                const carrier = segment.operating_carrier?.name ?? segment.marketing_carrier?.name;
                return (
                  <li key={index} className="p-4">
                    {previous && <p className="mb-3 rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-900">
                      {previous.destination.iata_code === segment.origin.iata_code
                        ? `Ligação em ${segment.origin.city_name || segment.origin.name} (${segment.origin.iata_code})`
                        : `Mudança de aeroporto · ${previous.destination.iata_code} → ${segment.origin.iata_code}`}
                    </p>}
                    {(carrier || flightNumber) && <p className="mb-3 text-sm font-semibold">{[carrier, flightNumber].filter(Boolean).join(" · ")}</p>}
                    <dl className="grid gap-4 sm:grid-cols-2">
                      <FlightTime label="Partida" place={segment.origin} scheduled={segment.departing_at} terminal={segment.origin_terminal} />
                      <FlightTime label="Chegada" place={segment.destination} scheduled={segment.arriving_at} terminal={segment.destination_terminal} />
                    </dl>
                    {segment.stops?.map(({ airport: stop }, stopIndex) => <p key={stopIndex} className="mt-3 text-sm text-slate-600">Paragem intermédia em {stop.name} ({stop.iata_code})</p>)}
                  </li>
                );
              })}
            </ol>
          </article>
        );
      })}
    </section>
  );
}

function FlightTime({ label, place, scheduled, terminal }: {
  label: string;
  place: z.infer<typeof airport>;
  scheduled: string;
  terminal?: string | null;
}) {
  const match = scheduled.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2})/);
  return (
    <div>
      <dt className="text-sm text-slate-600">{label}</dt>
      <dd className="font-semibold">{place.city_name || place.name} ({place.iata_code})</dd>
      {place.city_name && place.city_name !== place.name && <dd className="text-sm text-slate-600">{place.name}</dd>}
      <dd className="mt-1 text-sm">{match ? <time dateTime={scheduled}>{match[3]}/{match[2]}/{match[1]} às {match[4]}</time> : "Horário a confirmar"}</dd>
      {terminal && <dd className="text-sm text-slate-600">Terminal {terminal}</dd>}
    </div>
  );
}

function formatDuration(duration?: string | null) {
  const parts = duration?.match(/^P(?:(\d+)D)?T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!parts) return "";
  const hours = Number(parts[1] ?? 0) * 24 + Number(parts[2] ?? 0);
  const minutes = Number(parts[3] ?? 0);
  return [hours ? `${hours} h` : "", minutes ? `${minutes} min` : ""].filter(Boolean).join(" ");
}
