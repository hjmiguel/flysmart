"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";

type Lead = { id: string; name: string; email?: string | null; phone?: string | null; stage: string; source: string; createdAt: string };
const stages = ["NEW", "CONTACTED", "PROPOSAL", "WON", "LOST"];

export function LeadsClient({ initialLeads }: { initialLeads: Lead[] }) {
  const [leads, setLeads] = useState<Lead[]>(initialLeads);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(""); const form = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/admin/leads", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: form.get("name"), email: form.get("email") || undefined, phone: form.get("phone") || undefined, stage: form.get("stage"), source: "CRM" }) });
      const payload = await response.json(); if (!response.ok) throw new Error(payload.error?.message ?? "Não foi possível criar lead.");
      setLeads((current) => [payload.data, ...current]); event.currentTarget.reset();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível criar lead."); }
    finally { setSaving(false); }
  }

  return <main className="min-h-screen bg-slate-50 p-6 text-slate-900"><section className="mx-auto max-w-5xl"><Link href="/admin" className="text-sm font-semibold text-blue-700">← Operações</Link><h1 className="mt-4 text-3xl font-bold">CRM e leads</h1><form onSubmit={submit} className="mt-6 grid gap-3 rounded-xl bg-white p-5 shadow-sm sm:grid-cols-2"><input name="name" required maxLength={200} placeholder="Nome do cliente ou lead" className="rounded border p-3" /><input name="email" type="email" placeholder="Email" className="rounded border p-3" /><input name="phone" placeholder="Telefone" className="rounded border p-3" /><select name="stage" className="rounded border p-3">{stages.map((stage) => <option key={stage}>{stage}</option>)}</select><button disabled={saving} className="rounded bg-blue-700 p-3 font-semibold text-white disabled:opacity-60 sm:col-span-2">{saving ? "A guardar…" : "Criar lead"}</button></form>{error && <p role="alert" className="mt-4 rounded bg-red-50 p-3 text-red-800">{error}</p>}<section className="mt-8"><h2 className="text-xl font-bold">Leads recentes</h2><div className="mt-4 grid gap-3">{leads.length ? leads.map((lead) => <article key={lead.id} className="rounded-xl bg-white p-4 shadow-sm"><div className="flex flex-wrap justify-between gap-2"><div><p className="font-semibold">{lead.name}</p><p className="text-sm text-slate-600">{[lead.email, lead.phone].filter(Boolean).join(" · ") || "Sem contacto"}</p></div><span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-800">{lead.stage}</span></div></article>) : <p className="mt-4 rounded bg-white p-4">Ainda não existem leads.</p>}</div></section></section></main>;
}
