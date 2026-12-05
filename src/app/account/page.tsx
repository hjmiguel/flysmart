import type { BookingStatus, Prisma } from "@prisma/client";
import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { currentSession } from "@/lib/access";
import { AccountMenu } from "./menu";

export const metadata = { title: "Minha conta", robots: { index: false } };
export const instant = false;

const tabs = {
  upcoming: "Próximas",
  past: "Passadas",
  cancelled: "Canceladas",
  inactive: "Expiradas ou recusadas",
} as const;

type TripTab = keyof typeof tabs;

const statuses: Record<BookingStatus, string> = {
  DRAFT: "A aguardar confirmação",
  PENDING_PAYMENT: "Pré-reserva · a aguardar pagamento",
  PAID: "Pagamento recebido",
  ISSUING: "Em emissão",
  ISSUED: "Bilhete emitido",
  CANCELLED: "Cancelada",
  EXPIRED: "Prazo expirado",
  FAILED: "Pré-reserva recusada",
};

const emptyMessages: Record<TripTab, string> = {
  upcoming: "Ainda não tem viagens próximas.",
  past: "Ainda não tem viagens passadas.",
  cancelled: "Não tem viagens canceladas.",
  inactive: "Não tem reservas expiradas ou recusadas.",
};

const pageSize = 20;
const travelDate = new Intl.DateTimeFormat("pt-AO", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const luandaDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Africa/Luanda" });
const button = "inline-flex rounded-xl border border-blue-700 px-4 py-2 text-sm font-semibold text-blue-800 hover:bg-blue-50";

type AccountQuery = { view?: string | string[]; tab?: string | string[]; page?: string | string[] };

export default async function AccountPage({ searchParams }: { searchParams: Promise<AccountQuery> }) {
  const session = await currentSession();
  if (!session) redirect("/login");
  const { view, tab, page } = await searchParams;
  const isTrips = view !== "profile" && view !== "travelers" && view !== "help";
  const activeTab: TripTab = typeof tab === "string" && Object.hasOwn(tabs, tab) ? tab as TripTab : "upcoming";
  const pageNumber = typeof page === "string" && /^[1-9]\d{0,4}$/.test(page) ? Number(page) : 1;
  const user = session.user;

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-5 sm:px-8">
          <Link className="text-xl font-bold text-blue-800" href="/">FlySmart</Link>
          <AccountMenu firstName={user.firstName} />
        </div>
      </header>
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-8">
        {!isTrips && <Link href="/account" className="mb-4 inline-block text-sm font-semibold text-blue-800">← Minhas viagens</Link>}
        {isTrips && <Trips userId={session.userId} activeTab={activeTab} pageNumber={pageNumber} />}
        {view === "profile" && <section className="max-w-xl">
          <h1 className="text-3xl font-bold tracking-tight">Dados pessoais</h1>
          <dl className="mt-5 grid gap-4 rounded-2xl border border-slate-200 bg-white p-5">
            <div><dt className="text-sm text-slate-600">Nome</dt><dd className="font-semibold">{user.firstName} {user.lastName}</dd></div>
            <div><dt className="text-sm text-slate-600">E-mail</dt><dd className="break-words font-semibold">{user.email}</dd></div>
            <div><dt className="text-sm text-slate-600">Telefone</dt><dd className="font-semibold">{user.phone || "Por indicar"}</dd></div>
          </dl>
        </section>}
        {view === "travelers" && <Travelers userId={session.userId} />}
        {view === "help" && <section className="max-w-xl">
          <h1 className="text-3xl font-bold tracking-tight">Ajuda</h1>
          <div className="mt-5 grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 text-sm">
            <div><h2 className="font-semibold">Onde consulto a minha reserva?</h2><p className="mt-1 text-slate-600">Abra a viagem em Minhas viagens para ver o itinerário, o localizador e o estado da reserva.</p></div>
            <div><h2 className="font-semibold">Como sei se o bilhete foi emitido?</h2><p className="mt-1 text-slate-600">Na página da reserva, procure o estado «Bilhete emitido» e os dados do bilhete electrónico.</p></div>
            <Link href="/account" className={`${button} w-fit`}>Ver minhas viagens</Link>
          </div>
        </section>}
      </div>
    </main>
  );
}

async function Trips({ userId, activeTab, pageNumber }: { userId: string; activeTab: TripTab; pageNumber: number }) {
  const today = new Date(`${luandaDate.format(new Date())}T00:00:00.000Z`);
  const endDate = activeTab === "past" ? { lt: today } : { gte: today };
  const groupFilters: Record<TripTab, Prisma.BookingWhereInput> = {
    upcoming: { status: { notIn: ["CANCELLED", "EXPIRED", "FAILED"] }, offer: { search: { OR: [{ returnDate: endDate }, { returnDate: null, departDate: endDate }] } } },
    past: { status: { notIn: ["CANCELLED", "EXPIRED", "FAILED"] }, offer: { search: { OR: [{ returnDate: endDate }, { returnDate: null, departDate: endDate }] } } },
    cancelled: { status: "CANCELLED" },
    inactive: { status: { in: ["EXPIRED", "FAILED"] } },
  };
  const bookings = await db.booking.findMany({
    where: { userId, ...groupFilters[activeTab] },
    select: {
      id: true, reference: true, status: true,
      offer: { select: { totalAmount: true, currency: true, search: { select: { origin: true, destination: true, departDate: true, returnDate: true } } } },
    },
    orderBy: activeTab === "upcoming" ? [{ offer: { search: { departDate: "asc" } } }, { id: "asc" }] : [{ createdAt: "desc" }, { id: "desc" }],
    skip: (pageNumber - 1) * pageSize,
    take: pageSize + 1,
  });
  const tripLink = (page: number) => `/account?tab=${activeTab}&page=${page}`;

  return (
    <section>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold tracking-tight">Minhas viagens</h1>
        <Link href="/flights" className="rounded-xl bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800">Pesquisar voos</Link>
      </div>
      <nav aria-label="Estado das viagens" className="mt-6 flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {Object.entries(tabs).map(([key, label]) => <Link key={key} href={`/account?tab=${key}`} aria-current={activeTab === key ? "page" : undefined}
          className={`rounded-full px-4 py-2 text-sm font-semibold ${activeTab === key ? "bg-blue-100 text-blue-900" : "text-slate-600 hover:bg-slate-100"}`}>{label}</Link>)}
      </nav>
      <div className="mt-5 grid gap-3">
        {bookings.length === 0 && <p className="rounded-2xl border border-slate-200 bg-white p-5 text-slate-700">{pageNumber > 1 ? "Sem reservas nesta página." : emptyMessages[activeTab]}</p>}
        {bookings.slice(0, pageSize).map(({ id, reference, status, offer }) => {
          const { origin, destination, departDate, returnDate } = offer.search;
          return (
            <Link key={id} href={`/booking/${id}`} className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-5 hover:border-blue-400 sm:grid-cols-[1fr_auto]">
              <div>
                <p className="text-lg font-bold">{origin} {returnDate ? "↔" : "→"} {destination}</p>
                <p className="mt-1 text-sm text-slate-600">{travelDate.format(departDate)}{returnDate && ` – ${travelDate.format(returnDate)}`} · {reference}</p>
              </div>
              <div className="sm:text-right">
                <p className="text-sm font-semibold text-blue-800">{statuses[status]}</p>
                <p className="mt-1 text-sm text-slate-600">{offer.totalAmount.toString()} {offer.currency}</p>
              </div>
            </Link>
          );
        })}
      </div>
      {(pageNumber > 1 || bookings.length > pageSize) && <nav aria-label="Paginação das viagens" className="mt-5 flex flex-wrap items-center gap-3">
        {pageNumber > 1 && <Link className={button} href={tripLink(pageNumber - 1)}>Anterior</Link>}
        <span className="text-sm font-semibold">Página {pageNumber}</span>
        {bookings.length > pageSize && <Link className={button} href={tripLink(pageNumber + 1)}>Seguinte</Link>}
      </nav>}
    </section>
  );
}

async function Travelers({ userId }: { userId: string }) {
  const travelers = await db.traveler.findMany({
    where: { booking: { userId } },
    distinct: ["firstName", "lastName", "birthDate", "nationality"],
    select: { id: true, firstName: true, lastName: true, birthDate: true, nationality: true },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 20,
  });

  return <section className="max-w-xl">
    <h1 className="text-3xl font-bold tracking-tight">Viajantes das reservas</h1>
    <div className="mt-5 divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white px-5">
      {!travelers.length && <p className="py-5 text-slate-600">Ainda não há viajantes nas suas reservas.</p>}
      {travelers.map(({ id, firstName, lastName, birthDate, nationality }) => <div key={id} className="py-4">
        <p className="font-semibold">{firstName} {lastName}</p>
        <p className="mt-1 text-sm text-slate-600">{travelDate.format(birthDate)} · {nationality}</p>
      </div>)}
    </div>
  </section>;
}
