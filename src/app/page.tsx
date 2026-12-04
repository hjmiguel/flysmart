export default function Home() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-6 py-16 text-slate-100">
      <section className="w-full max-w-3xl rounded-3xl border border-white/10 bg-slate-900 p-8 shadow-2xl shadow-blue-950/40 sm:p-12">
        <div className="mb-10 flex items-center gap-3">
          <div className="grid size-11 place-items-center rounded-xl bg-blue-600 text-xl font-bold">F</div>
          <div><p className="text-lg font-bold tracking-tight">FlySmart</p><p className="text-sm text-slate-400">Reconstrução segura em curso</p></div>
        </div>
        <p className="mb-3 text-sm font-semibold uppercase tracking-[0.2em] text-blue-300">Nova plataforma</p>
        <h1 className="max-w-2xl text-3xl font-semibold tracking-tight sm:text-5xl">Voos pesquisados de forma simples. Reservas tratadas com segurança.</h1>
        <p className="mt-6 max-w-2xl text-lg leading-8 text-slate-300">Estamos a construir uma nova base para pesquisa de voos, reservas, pagamentos e acompanhamento no WhatsApp — sem reutilizar o código anterior.</p>
        <div className="mt-10 grid gap-3 sm:grid-cols-3">
          <Status label="Base segura" detail="Concluída" active />
          <Status label="Pesquisa Duffel" detail="Em desenvolvimento" />
          <Status label="Reservas e CRM" detail="Planeado" />
        </div>
      </section>
    </main>
  );
}

function Status({ label, detail, active = false }: { label: string; detail: string; active?: boolean }) {
  return <div className="rounded-xl border border-white/10 bg-white/5 p-4"><div className={active ? "mb-3 size-2 rounded-full bg-emerald-400" : "mb-3 size-2 rounded-full bg-blue-400"} /><p className="font-medium">{label}</p><p className="mt-1 text-sm text-slate-400">{detail}</p></div>;
}
