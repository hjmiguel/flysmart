import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSession, sessionCookieName } from "@/modules/auth/service";

export const metadata = { title: "A minha conta" };
export const instant = false;

export default async function AccountPage() {
  const session = await getSession((await cookies()).get(sessionCookieName)?.value);
  if (!session) redirect("/login");
  const bookings = await db.booking.findMany({ where: { userId: session.userId }, include: { offer: { select: { totalAmount: true, currency: true } } }, orderBy: { createdAt: "desc" }, take: 20 });
  return <main className="min-h-screen bg-slate-50 p-6 text-slate-900"><section className="mx-auto max-w-4xl"><header className="flex items-center justify-between"><Link href="/flights" className="font-bold text-blue-700">FlySmart</Link><span className="text-sm">{session.user.firstName} {session.user.lastName}</span></header><h1 className="mt-10 text-3xl font-bold">As minhas reservas</h1><p className="mt-2 text-slate-600">Consulte o estado e os dados das suas viagens.</p><div className="mt-6 grid gap-3">{bookings.length === 0 ? <div className="rounded-xl bg-white p-6 shadow-sm">Ainda não tem reservas. <Link className="font-semibold text-blue-700" href="/flights">Pesquisar voos</Link></div> : bookings.map((booking) => <Link href={`/booking/${booking.id}`} key={booking.id} className="rounded-xl bg-white p-5 shadow-sm transition hover:ring-2 hover:ring-blue-200"><div className="flex justify-between gap-4"><div><p className="font-bold">{booking.reference}</p><p className="mt-1 text-sm text-slate-600">{new Intl.DateTimeFormat("pt-PT", { dateStyle: "medium" }).format(booking.createdAt)}</p></div><div className="text-right"><p className="font-semibold">{booking.offer.totalAmount.toString()} {booking.offer.currency}</p><p className="text-sm text-slate-600">{booking.status}</p></div></div></Link>)}</div></section></main>;
}
