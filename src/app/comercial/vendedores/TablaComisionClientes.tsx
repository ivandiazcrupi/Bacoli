"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { formatoPesos } from "@/lib/numeros";
import { num } from "@/lib/ruta";
import type { ComisionCliente } from "@/lib/vendedores";

type Orden = "nombre" | "pedidos" | "unidades" | "neto";

/**
 * Qué aportó cada cliente a la comisión de un vendedor (solo pedidos ENTREGADOS, sin IVA): se ordena tocando el título de cada
 * columna y se puede buscar un cliente. Sirve para chequear de dónde sale la comisión. La usan el tablero y la ficha del vendedor.
 */
export function TablaComisionClientes({ filas, pct, buscador = true }: { filas: ComisionCliente[]; pct: number; buscador?: boolean }) {
  const [q, setQ] = useState("");
  const [orden, setOrden] = useState<Orden>("neto");
  const [asc, setAsc] = useState(false);

  const visibles = useMemo(() => {
    const w = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const f = filas.filter((c) => w.every((x) => c.nombre.toLowerCase().includes(x)));
    const dir = asc ? 1 : -1;
    return [...f].sort((a, b) => (orden === "nombre" ? a.nombre.localeCompare(b.nombre, "es") * dir : (a[orden] - b[orden]) * dir || a.nombre.localeCompare(b.nombre, "es")));
  }, [filas, q, orden, asc]);

  const tot = visibles.reduce((t, c) => ({ pedidos: t.pedidos + c.pedidos, unidades: t.unidades + c.unidades, neto: t.neto + c.neto, comision: t.comision + c.comision }), { pedidos: 0, unidades: 0, neto: 0, comision: 0 });
  const totalGeneral = filas.reduce((t, c) => t + c.neto, 0);
  const tocar = (o: Orden) => { if (orden === o) setAsc((a) => !a); else { setOrden(o); setAsc(o === "nombre"); } };
  const Titulo = ({ o, children, izq }: { o: Orden; children: React.ReactNode; izq?: boolean }) => (
    <button type="button" onClick={() => tocar(o)} className={`flex w-full items-center gap-1 font-semibold uppercase tracking-wide hover:text-stone-900 ${izq ? "justify-start" : "justify-center"} ${orden === o ? "text-stone-900" : "text-stone-500"}`}>
      {children}<span className="text-[10px]">{orden === o ? (asc ? "▲" : "▼") : ""}</span>
    </button>
  );
  const COLS = "grid grid-cols-[minmax(160px,2fr)_0.7fr_0.8fr_1.1fr_0.6fr_1.1fr_1.2fr] items-center gap-x-3 px-4";

  if (filas.length === 0) return <p className="px-5 py-6 text-center text-[13px] text-stone-500">Todavía no hay pedidos entregados de sus clientes este mes.</p>;
  return (
    <div className="text-[13px]">
      {buscador && filas.length > 6 && (
        <div className="border-b border-stone-200 px-4 py-2"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar un cliente…" className="h-9 w-full max-w-xs rounded-md border border-stone-300 px-3 text-sm" /></div>
      )}
      <div className="overflow-x-auto">
        <div className="min-w-[640px]">
          <div className={`${COLS} bg-stone-100 py-2 text-[11px]`}>
            <Titulo o="nombre" izq>Cliente</Titulo><Titulo o="pedidos">Pedidos</Titulo><Titulo o="unidades">Unidades</Titulo><Titulo o="neto">Facturó</Titulo>
            <span className="text-center font-semibold uppercase tracking-wide text-stone-500">%</span><span className="text-center font-semibold uppercase tracking-wide text-stone-500">Comisión</span><span className="text-center font-semibold uppercase tracking-wide text-stone-500">Peso</span>
          </div>
          {visibles.map((c) => (
            <div key={c.clienteId} className={`${COLS} border-t border-stone-100 py-2 hover:bg-stone-50`}>
              <Link href={`/clientes/${c.clienteId}/pedidos`} className="min-w-0 truncate font-medium text-stone-800 hover:text-verde-800 hover:underline" title={c.nombre}>{c.nombre}</Link>
              <span className="text-center tabular-nums text-stone-700">{c.pedidos}</span>
              <span className="text-center tabular-nums text-stone-700">{num(c.unidades)}</span>
              <span className="text-center tabular-nums text-stone-800">{formatoPesos(c.neto)}</span>
              <span className={`text-center tabular-nums ${c.pct !== pct ? "font-semibold text-verde-800" : "text-stone-600"}`} title={c.pct !== pct ? "% propio de este cliente" : "% del vendedor"}>{String(c.pct).replace(".", ",")}%</span>
              <span className="text-center font-semibold tabular-nums text-stone-900">{formatoPesos(c.comision)}</span>
              <span className="flex items-center gap-2">
                <span className="h-1.5 flex-1 rounded-full bg-stone-100"><span className="block h-1.5 rounded-full bg-stone-400" style={{ width: `${totalGeneral > 0 ? Math.max(2, (c.neto / totalGeneral) * 100) : 0}%` }} /></span>
                <span className="w-9 text-right text-[11px] tabular-nums text-stone-500">{totalGeneral > 0 ? Math.round((c.neto / totalGeneral) * 100) : 0}%</span>
              </span>
            </div>
          ))}
          {visibles.length === 0 && <p className="px-4 py-4 text-center text-stone-500">Ningún cliente con ese nombre.</p>}
          <div className={`${COLS} border-t border-stone-300 bg-stone-50 py-2.5 font-semibold`}>
            <span className="text-[11px] uppercase tracking-wide text-stone-600">{q.trim() ? `Total de los ${visibles.length} que se ven` : `Total · ${visibles.length} ${visibles.length === 1 ? "cliente" : "clientes"}`}</span>
            <span className="text-center tabular-nums">{tot.pedidos}</span><span className="text-center tabular-nums">{num(tot.unidades)}</span>
            <span className="text-center tabular-nums">{formatoPesos(tot.neto)}</span><span /><span className="text-center tabular-nums">{formatoPesos(tot.comision)}</span><span />
          </div>
        </div>
      </div>
    </div>
  );
}
