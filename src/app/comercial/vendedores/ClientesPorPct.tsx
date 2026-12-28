"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { formatoPesos } from "@/lib/numeros";

type C = { id: string; nombre: string; pedidos: number; neto: number; comision: number };
export type GrupoPct = { pct: number; clientes: C[] };

const coma = (n: number) => String(n).replace(".", ",");

/**
 * Los clientes de un vendedor agrupados por el % con el que comisionan: arriba una pastilla por cada % (con cuántos clientes tiene),
 * y debajo el grupo elegido con lo que facturó, su comisión y la lista (los que vendieron primero, y los sin ventas en un renglón aparte).
 */
export function ClientesPorPct({ grupos }: { grupos: GrupoPct[] }) {
  const [elegido, setElegido] = useState(grupos[0]?.pct ?? 0);
  const [q, setQ] = useState("");
  const [verSin, setVerSin] = useState(false);
  const g = grupos.find((x) => x.pct === elegido) ?? grupos[0];
  const totalFact = grupos.reduce((t, x) => t + x.clientes.reduce((s, c) => s + c.neto, 0), 0);

  const { con, sin, fact, com } = useMemo(() => {
    const w = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const todos = g.clientes.filter((c) => w.every((x) => c.nombre.toLowerCase().includes(x)));
    return {
      con: todos.filter((c) => c.neto > 0).sort((a, b) => b.neto - a.neto),
      sin: todos.filter((c) => c.neto === 0).sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
      fact: g.clientes.reduce((t, c) => t + c.neto, 0), com: g.clientes.reduce((t, c) => t + c.comision, 0),
    };
  }, [g, q]);
  if (!g) return null;
  const maxNeto = Math.max(1, ...con.map((c) => c.neto));
  const peso = totalFact > 0 ? Math.round((fact / totalFact) * 100) : 0;
  const COLS = "grid grid-cols-[minmax(150px,2.2fr)_0.6fr_1.1fr_1.1fr_1.2fr] items-center gap-x-3 px-5";

  return (
    <div className="overflow-hidden rounded-xl border border-stone-300 bg-white">
      <div className="flex flex-wrap items-center gap-2 border-b border-stone-200 bg-stone-50 px-5 py-3">
        <span className="mr-1 text-[12px] font-semibold uppercase tracking-wide text-stone-500">Comisión</span>
        {grupos.map((x) => (
          <button key={x.pct} type="button" onClick={() => { setElegido(x.pct); setQ(""); setVerSin(false); }}
            className={`rounded-full border px-4 py-1.5 text-sm font-semibold transition ${x.pct === g.pct ? "border-verde-800 bg-verde-800 text-white" : "border-stone-300 bg-white text-stone-700 hover:border-verde-700"}`}>
            {coma(x.pct)}% <span className={`ml-1 font-normal ${x.pct === g.pct ? "text-verde-100" : "text-stone-500"}`}>· {x.clientes.length} {x.clientes.length === 1 ? "cliente" : "clientes"}</span>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 divide-stone-200 border-b border-stone-200 sm:grid-cols-3 sm:divide-x">
        <div className="px-6 py-4 text-center"><p className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">Clientes al {coma(g.pct)}%</p><p className="mt-1 text-2xl font-semibold tabular-nums text-stone-900">{g.clientes.length}</p><p className="text-[12px] text-stone-500">{con.length === 0 && !q ? "ninguno vendió este mes" : `${g.clientes.filter((c) => c.neto > 0).length} vendieron este mes`}</p></div>
        <div className="px-6 py-4 text-center"><p className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">Facturaron</p><p className="mt-1 text-2xl font-semibold tabular-nums text-stone-900">{formatoPesos(fact)}</p><p className="text-[12px] text-stone-500">{peso}% de lo que facturó el vendedor</p></div>
        <div className="bg-verde-50 px-6 py-4 text-center"><p className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">Comisión</p><p className="mt-1 text-2xl font-semibold tabular-nums text-verde-800">{formatoPesos(com)}</p><p className="text-[12px] text-stone-500">sin IVA, solo lo entregado</p></div>
      </div>

      {g.clientes.length > 8 && (
        <div className="border-b border-stone-100 px-5 py-2"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar un cliente de este grupo…" className="h-9 w-full max-w-xs rounded-md border border-stone-300 px-3 text-sm" /></div>
      )}

      <div className="max-h-[22rem] overflow-y-auto text-[13px]">
        <div className={`${COLS} sticky top-0 border-b border-stone-200 bg-white py-2 text-[11px] font-semibold uppercase tracking-wide text-stone-500`}>
          <span>Cliente</span><span className="text-center">Pedidos</span><span className="text-center">Facturó</span><span className="text-center">Comisión</span><span />
        </div>
        {con.map((c) => (
          <div key={c.id} className={`${COLS} border-b border-stone-100 py-2 hover:bg-stone-50`}>
            <Link href={`/clientes/${c.id}`} className="min-w-0 truncate font-medium text-stone-900 hover:text-verde-800 hover:underline" title={c.nombre}>{c.nombre}</Link>
            <span className="text-center tabular-nums text-stone-600">{c.pedidos}</span>
            <span className="text-center tabular-nums text-stone-800">{formatoPesos(c.neto)}</span>
            <span className="text-center font-semibold tabular-nums text-verde-800">{formatoPesos(c.comision)}</span>
            <span className="h-1.5 rounded-full bg-stone-100"><span className="block h-1.5 rounded-full bg-verde-700/70" style={{ width: `${Math.max(3, (c.neto / maxNeto) * 100)}%` }} /></span>
          </div>
        ))}
        {con.length === 0 && sin.length > 0 && <p className="px-5 py-4 text-center text-stone-500">Ninguno de estos clientes tuvo entregas este mes.</p>}
        {sin.length > 0 && (
          <div className="px-5 py-3">
            <button type="button" onClick={() => setVerSin((v) => !v)} className="text-[13px] font-semibold text-stone-600 hover:text-stone-900 hover:underline">
              {verSin ? "▾" : "▸"} {sin.length} {sin.length === 1 ? "cliente sin ventas" : "clientes sin ventas"} este mes
            </button>
            {verSin && (
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-stone-500">
                {sin.map((c) => <Link key={c.id} href={`/clientes/${c.id}`} className="hover:text-stone-900 hover:underline">{c.nombre}</Link>)}
              </div>
            )}
          </div>
        )}
        {con.length === 0 && sin.length === 0 && <p className="px-5 py-4 text-center text-stone-500">Ningún cliente con ese nombre.</p>}
      </div>
    </div>
  );
}
