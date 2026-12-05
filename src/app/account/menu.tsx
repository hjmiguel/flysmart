"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

const menuLink = "block rounded-lg px-3 py-2 text-sm font-medium text-slate-800 hover:bg-blue-50 focus-visible:bg-blue-50";

export function AccountMenu({ firstName, dark = false }: { firstName?: string; dark?: boolean }) {
  const [sessionName, setSessionName] = useState<string>();
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState("");
  const details = useRef<HTMLDetailsElement>(null);
  const name = firstName ?? sessionName;
  const trigger = `rounded-full border px-4 py-2 text-sm font-semibold ${dark
    ? "border-white/25 text-white hover:bg-white/10"
    : "border-slate-300 text-slate-800 hover:bg-blue-50"}`;

  useEffect(() => {
    if (firstName !== undefined) return;
    const controller = new AbortController();
    fetch("/api/auth/me", { cache: "no-store", signal: controller.signal }).then(async (response) => {
      if (!response.ok) return;
      const { data } = await response.json();
      if (!controller.signal.aborted && typeof data?.firstName === "string") setSessionName(data.firstName);
    }).catch(() => {});
    return () => controller.abort();
  }, [firstName]);

  function close() {
    if (details.current) details.current.open = false;
  }

  async function logout() {
    setLoggingOut(true);
    setError("");
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) throw new Error("Logout failed");
      window.location.replace("/flights");
    } catch {
      setLoggingOut(false);
      setError("Não foi possível terminar a sessão. Tente novamente.");
    }
  }

  if (name === undefined) return <Link href="/account" className={trigger}>Minha conta</Link>;

  return (
    <details ref={details} className="relative" onBlur={(event) => {
      if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) close();
    }} onKeyDown={(event) => {
      if (event.key !== "Escape") return;
      close();
      event.currentTarget.querySelector("summary")?.focus();
    }}>
      <summary className={`${trigger} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
        Minha conta <span aria-hidden="true">⌄</span>
      </summary>
      <nav aria-label="Menu da minha conta" className="absolute right-0 top-full z-50 mt-2 w-64 max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200 bg-white p-2 text-slate-900 shadow-xl">
        <p className="break-words px-3 py-2 font-semibold">Olá, {name}</p>
        <Link href="/account" className={menuLink} onClick={close}>Minhas viagens</Link>
        <Link href="/flights" className={menuLink} onClick={close}>Pesquisar voos</Link>
        <div className="mt-1 border-t border-slate-200 pt-1">
          <Link href="/account?view=profile" className={menuLink} onClick={close}>Dados pessoais</Link>
          <Link href="/account?view=travelers" className={menuLink} onClick={close}>Viajantes das reservas</Link>
          <Link href="/account?view=help" className={menuLink} onClick={close}>Ajuda</Link>
        </div>
        <div className="mt-1 border-t border-slate-200 pt-1">
          <button type="button" onClick={logout} disabled={loggingOut} className={`${menuLink} w-full text-left text-red-700 disabled:opacity-60`}>
            {loggingOut ? "A terminar a sessão…" : "Terminar sessão"}
          </button>
          {error && <p role="alert" className="px-3 py-2 text-xs text-red-700">{error}</p>}
        </div>
      </nav>
    </details>
  );
}
