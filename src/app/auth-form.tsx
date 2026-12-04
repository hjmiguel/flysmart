"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const router = useRouter(); const [error, setError] = useState(""); const [loading, setLoading] = useState(false); const register = mode === "register";
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setLoading(true); setError(""); const form = new FormData(event.currentTarget);
    const body = register ? { firstName: form.get("firstName"), lastName: form.get("lastName"), phone: form.get("phone") || undefined, email: form.get("email"), password: form.get("password") } : { email: form.get("email"), password: form.get("password") };
    const response = await fetch(`/api/auth/${mode === "login" ? "login" : "register"}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); const result = await response.json(); setLoading(false);
    if (!response.ok) { setError(result.error?.message ?? "Não foi possível continuar."); return; }
    const returnTo = new URLSearchParams(window.location.search).get("returnTo");
    const onward = returnTo && /^\/flights\/booking\?offer=off_[a-zA-Z0-9]+$/.test(returnTo) ? returnTo : "/flights";
    router.push(onward);
    router.refresh();
  }
  return <main className="grid min-h-screen place-items-center bg-slate-50 p-6"><form onSubmit={submit} className="grid w-full max-w-md gap-4 rounded-2xl bg-white p-7 shadow"><Link href="/" className="font-bold text-blue-700">FlySmart</Link><h1 className="text-2xl font-bold">{register ? "Criar conta" : "Entrar"}</h1>{register && <><input name="firstName" required placeholder="Primeiro nome" className="rounded border p-3" /><input name="lastName" required placeholder="Apelido" className="rounded border p-3" /><input name="phone" placeholder="Telefone" className="rounded border p-3" /></>}<input name="email" required type="email" placeholder="Email" className="rounded border p-3" /><input name="password" required minLength={register ? 12 : 1} type="password" placeholder="Palavra-passe" className="rounded border p-3" />{error && <p role="alert" className="text-sm text-red-700">{error}</p>}<button disabled={loading} className="rounded bg-blue-700 p-3 font-semibold text-white disabled:opacity-60">{loading ? "A processar…" : register ? "Criar conta" : "Entrar"}</button><p className="text-sm text-slate-600">{register ? "Já tem conta?" : "Ainda não tem conta?"} <Link href={register ? "/login" : "/register"} className="font-semibold text-blue-700">{register ? "Entrar" : "Criar conta"}</Link></p></form></main>;
}
