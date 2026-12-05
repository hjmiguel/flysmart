import Link from "next/link";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { getSession, sessionCookieName } from "@/modules/auth/service";

export const metadata = { title: "Operações" };
export const instant = false;

export default async function AdminPage() {
  const session = await getSession((await cookies()).get(sessionCookieName)?.value);
  if (!session) redirect("/login");
  if (!(["AGENT", "OPERATOR", "ADMIN"] as string[]).includes(session.user.role)) redirect("/account");
  const [leads, bookings, pending] = await Promise.all([db.lead.count(), db.booking.count({ where: { status: { in: ["DRAFT", "PENDING_PAYMENT"] } } }), db.outboxMessage.count({ where: { status: "PENDING" } })]);
  return <main className="min-h-screen bg-slate-50 p-6 text-slate-900"><section className="mx-auto max-w-5xl"><p className="font-bold text-blue-700">FlySmart Operações</p><h1 className="mt-4 text-3xl font-bold">Painel operacional</h1><div className="mt-7 grid gap-4 sm:grid-cols-3"><Metric label="Leads" value={leads} /><Metric label="Reservas em aberto" value={bookings} /><Metric label="Notificações pendentes" value={pending} /></div><div className="mt-8 flex gap-3"><Link href="/admin/leads" className="rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white">Abrir CRM</Link></div></section></main>;
}

function Metric({ label, value }: { label: string; value: number }) { return <article className="rounded-xl bg-white p-5 shadow-sm"><p className="text-sm text-slate-600">{label}</p><p className="mt-2 text-3xl font-bold">{value}</p></article>; }
