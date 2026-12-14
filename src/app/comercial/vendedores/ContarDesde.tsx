"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { contarDesde, deshacerCambioClientes } from "./actions";

/** Hace que los clientes actuales del vendedor cuenten para él desde una fecha pasada (comisiones de meses anteriores). */
export function ContarDesde({ vendedorId, nombre, sugerida, maxima }: { vendedorId: string; nombre: string; sugerida: string; maxima: string }) {
  const router = useRouter();
  const [desde, setDesde] = useState(sugerida);
  const [otros, setOtros] = useState(false);
  const [msg, setMsg] = useState<{ t: string; error?: boolean; registros?: string[] } | null>(null);
  const [pendiente, empezar] = useTransition();

  function aplicar() {
    const f = desde.split("-").reverse().join("/");
    if (!window.confirm(`¿Hacer que los clientes actuales de ${nombre} cuenten para él desde el ${f}? ${otros ? "Se cuentan también los que antes tuvieron otro vendedor." : "Se saltean los que antes tuvieron otro vendedor."} Después se puede deshacer.`)) return;
    empezar(async () => {
      const r = await contarDesde(vendedorId, desde, otros);
      setMsg(r.error ? { t: r.error, error: true } : { t: r.ok ?? "Listo.", registros: r.registros });
      router.refresh();
    });
  }
  function deshacer() {
    const ids = msg?.registros;
    if (!ids?.length) return;
    empezar(async () => {
      const r = await deshacerCambioClientes(ids);
      setMsg({ t: r?.error ?? r?.ok ?? "Deshecho.", error: !!r?.error });
      router.refresh();
    });
  }

  return (
    <div className="space-y-2 rounded-lg border border-stone-300 bg-stone-50 p-4">
      <p className="text-sm font-semibold text-stone-700">Comisiones de meses anteriores</p>
      <p className="text-xs text-stone-600">Si le pasaste clientes hace poco y lo vendido antes quedó en la fábrica, elegí desde qué día tienen que contar para {nombre}.</p>
      <div className="flex flex-wrap items-center gap-2">
        <input type="date" value={desde} max={maxima} onChange={(e) => setDesde(e.target.value)} className="h-9 rounded-md border border-stone-300 bg-white px-2 text-sm" />
        <button type="button" disabled={pendiente || !desde} onClick={aplicar} className="h-9 rounded-md bg-verde-700 px-4 text-sm font-semibold text-white hover:bg-verde-800 disabled:opacity-60">Contar desde esta fecha</button>
      </div>
      <label className="flex items-center gap-2 text-xs text-stone-700"><input type="checkbox" checked={otros} onChange={(e) => setOtros(e.target.checked)} />Contar también los que antes tuvieron otro vendedor</label>
      {msg && (
        <p className={`text-sm font-medium ${msg.error ? "text-rojo-700" : "text-verde-800"}`}>
          {msg.t}{msg.registros?.length ? <button type="button" onClick={deshacer} className="ml-2 underline">Deshacer</button> : null}
        </p>
      )}
    </div>
  );
}
