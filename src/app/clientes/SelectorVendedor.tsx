"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { moverClientes } from "../comercial/vendedores/actions";

/** Desplegable para asignarle el cliente a un vendedor ahí mismo. "Fábrica" = sin vendedor. */
export function SelectorVendedor({ clienteId, actual, opciones, desde }: { clienteId: string; actual: string; opciones: { id: string; nombre: string }[]; desde: string }) {
  const router = useRouter();
  const [valor, setValor] = useState(actual);
  const [msg, setMsg] = useState<{ t: string; error?: boolean } | null>(null);
  const [pendiente, empezar] = useTransition();

  function cambiar(nuevo: string) {
    const antes = valor;
    setValor(nuevo);
    setMsg(null);
    empezar(async () => {
      const r = await moverClientes([clienteId], nuevo, desde);
      if (r.error) { setValor(antes); setMsg({ t: r.error, error: true }); return; }
      setMsg({ t: "✓ Guardado" });
      router.refresh();
      setTimeout(() => setMsg(null), 2500);
    });
  }

  return (
    <span className="block">
      <select value={valor} disabled={pendiente} onChange={(e) => cambiar(e.target.value)} aria-label="Vendedor del cliente"
        className={`h-8 w-full max-w-[11rem] rounded-md border px-2 text-sm font-medium disabled:opacity-60 ${valor ? "border-verde-700 bg-verde-50 text-verde-800" : "border-stone-300 bg-white text-stone-600"}`}>
        <option value="">Fábrica</option>
        {opciones.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
        {valor && !opciones.some((o) => o.id === valor) && <option value={valor}>(de baja)</option>}
      </select>
      {msg && <span className={`mt-0.5 block text-xs font-semibold ${msg.error ? "text-rojo-700" : "text-verde-700"}`}>{msg.t}</span>}
    </span>
  );
}
