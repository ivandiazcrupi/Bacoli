"use client";

import { useState, useTransition } from "react";
import { deshacerCambioClientes } from "./actions";

/** Botón "Deshacer" de un cambio de clientes entre vendedores (pide confirmar). */
export function DeshacerCambio({ ids, resumen }: { ids: string[]; resumen: string }) {
  const [pendiente, empezar] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button" disabled={pendiente}
        onClick={() => { if (window.confirm(`¿Deshacer este cambio?\n\n${resumen}\n\nLos clientes vuelven al vendedor que tenían antes y las comisiones se recalculan.`)) empezar(async () => { const r = await deshacerCambioClientes(ids); setMsg(r?.error ?? r?.ok ?? null); }); }}
        className="rounded-md border border-stone-400 bg-white px-3 py-1 text-[12px] font-semibold text-stone-800 hover:border-rojo-700 hover:text-rojo-700 disabled:opacity-60"
      >{pendiente ? "…" : "Deshacer"}</button>
      {msg && <span className="text-[12px] font-medium text-stone-600">{msg}</span>}
    </span>
  );
}
