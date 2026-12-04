import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { getSession, sessionCookieName } from "@/modules/auth/service";

type BookingPageProps = { params: Promise<{ id: string }> };

export default function BookingPage({ params }: BookingPageProps) {
  return (
    <Suspense fallback={<main className="p-8">A carregar a reserva…</main>}>
      <BookingDetail params={params} />
    </Suspense>
  );
}

async function BookingDetail({ params }: BookingPageProps) {
  const session = await getSession((await cookies()).get(sessionCookieName)?.value);
  if (!session) redirect("/login");
  const { id } = await params;
  const booking = await db.booking.findFirst({ where: { id, userId: session.userId }, include: { travelers: true, offer: true } });
  if (!booking) notFound();
  return <main className="min-h-screen bg-slate-50 p-6 text-slate-900"><section className="mx-auto max-w-2xl rounded-2xl bg-white p-7 shadow-sm"><Link href="/flights" className="text-sm font-medium text-blue-700">← Nova pesquisa</Link><p className="mt-6 text-sm text-slate-500">Referência</p><h1 className="text-3xl font-bold">{booking.reference}</h1><div className="mt-7 grid gap-4 rounded-xl bg-slate-50 p-5 sm:grid-cols-2"><div><p className="text-sm text-slate-500">Estado</p><p className="font-semibold">{label(booking.status)}</p></div><div><p className="text-sm text-slate-500">Total da oferta</p><p className="font-semibold">{booking.offer.totalAmount.toString()} {booking.offer.currency}</p></div><div><p className="text-sm text-slate-500">Contacto</p><p>{booking.contactEmail}</p><p>{booking.contactPhone}</p></div><div><p className="text-sm text-slate-500">Viajante{booking.travelers.length > 1 ? "s" : ""}</p>{booking.travelers.map((traveler) => <p key={traveler.id}>{traveler.firstName} {traveler.lastName}</p>)}</div></div><div className="mt-7 rounded-xl border border-amber-200 bg-amber-50 p-5"><h2 className="font-semibold text-amber-950">Pagamento ainda não disponível</h2><p className="mt-1 text-sm text-amber-900">A reserva foi guardada, mas nenhum pagamento será cobrado até o gateway ser configurado, testado e aprovado.</p></div></section></main>;
}

function label(status: string) { return ({ DRAFT: "Rascunho", PENDING_PAYMENT: "A aguardar pagamento", PAID: "Pago", ISSUING: "Em emissão", ISSUED: "Emitido", FAILED: "Falhou", EXPIRED: "Expirado", CANCELLED: "Cancelado" } as Record<string, string>)[status] ?? status; }
