"use client";

import { useState, useTransition } from "react";
import { guardarComisionCliente } from "../../comercial/vendedores/actions";

/** % de comisión propio del cliente (de 0 a 8). Vacío = el % de su vendedor. Se guarda al salir del campo. */
export function ComisionCliente({ clienteId, inicial, base }: { clienteId: string; inicial: string; base: string }) {
  const [v, setV] = useState(inicial);
  const [msg, setMsg] = useState<{ t: string; error?: boolean } | null>(null);
  const [, empezar] = useTransition();
  const guardar = () => {
    if (v.trim() === inicial.trim()) return;
    empezar(async () => { const r = await guardarComisionCliente(clienteId, v); setMsg({ t: r.error ?? r.ok ?? "Listo.", error: !!r.error }); });
  };
  return (
    <div className="flex items-center gap-2">
      <label className="text-[15px] text-stone-500" htmlFor="comision-cliente">Comisión %</label>
      <input id="comision-cliente" value={v} onChange={(e) => { setV(e.target.value); setMsg(null); }} onBlur={guardar} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
        inputMode="decimal" maxLength={4} placeholder={base || "0 a 8"} title="De 0 a 8. Vacío = el % de su vendedor" className="h-10 w-20 rounded-md border border-stone-300 px-2 text-center text-sm" />
      {msg && <span className={`text-[12px] font-medium ${msg.error ? "text-rojo-700" : "text-verde-800"}`}>{msg.t}</span>}
    </div>
  );
}
