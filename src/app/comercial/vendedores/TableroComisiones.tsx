"use client";

import Link from "next/link";
import { useState } from "react";
import { usarEstadoPersistente } from "@/lib/usarEstadoPersistente";
import { formatoPesos } from "@/lib/numeros";
import { num } from "@/lib/ruta";
import type { ComisionCliente } from "@/lib/vendedores";
import { TablaComisionClientes } from "./TablaComisionClientes";

export type DatosVendedor = {
  id: string; nombre: string; letra: string; pct: number; activo: boolean; clientes: number;
  neto: number; comision: number; unidades: number; pedidos: number; entregados: number; porCobrar: number;
  netoAntes: number; porCliente: ComisionCliente[];
};
type Orden = "comision" | "neto" | "unidades" | "nombre";

const TONOS = ["bg-[#e3e9f1] text-[#33465f]", "bg-[#e1ebe0] text-[#3b5a3a]", "bg-[#efe6d2] text-[#6a5420]", "bg-[#e9e2f0] text-[#4d3b66]", "bg-[#f0e1e1] text-[#6b3535]"];
const tono = (letra: string) => TONOS[[...letra].reduce((t, c) => t + c.charCodeAt(0), 0) % TONOS.length];
const ORDENES: [Orden, string][] = [["comision", "Comisión"], ["neto", "Facturó"], ["unidades", "Unidades"], ["nombre", "Nombre"]];

function Dato({ t, v, fuerte, rojo }: { t: string; v: React.ReactNode; fuerte?: boolean; rojo?: boolean }) {
  return (
    <div className="min-w-0 text-center">
      <div className="text-[10.5px] font-semibold uppercase tracking-wide text-stone-500">{t}</div>
      <div className={`mt-0.5 tabular-nums ${fuerte ? "text-[17px] font-bold text-stone-900" : `text-[14px] font-medium ${rojo ? "text-rojo-700" : "text-stone-800"}`}`}>{v}</div>
    </div>
  );
}

/**
 * La hoja de comisiones: una tarjeta por vendedor con lo importante a la vista (comisión, facturó, unidades, pedidos, cambio contra el
 * mes anterior). Tocando la tarjeta se abre el detalle: qué aportó cada cliente a la comisión. Se ordena y se filtra con botones.
 */
export function TableroComisiones({ mes, vendedores, fabrica }: {
  mes: string; vendedores: DatosVendedor[];
  fabrica: { neto: number; unidades: number; pedidos: number; clientes: number };
}) {
  const [orden, setOrden] = usarEstadoPersistente<Orden>("orden", "comision");
  const [bajas, setBajas] = usarEstadoPersistente<boolean>("bajas", false);
  const [abiertos, setAbiertos] = useState<Set<string>>(new Set());

  const lista = vendedores.filter((v) => bajas || v.activo || v.neto > 0).sort((a, b) => (orden === "nombre" ? a.nombre.localeCompare(b.nombre, "es") : b[orden] - a[orden] || a.nombre.localeCompare(b.nombre, "es")));
  const totalNeto = vendedores.reduce((t, v) => t + v.neto, 0);
  const alternar = (id: string) => setAbiertos((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const todosAbiertos = lista.length > 0 && lista.every((v) => abiertos.has(v.id));
  const hayBajas = vendedores.some((v) => !v.activo);

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <div className="flex items-center gap-1.5 text-[12px] text-stone-500">
          <span className="mr-1 font-semibold uppercase tracking-wide">Ordenar por</span>
          {ORDENES.map(([o, t]) => (
            <button key={o} type="button" onClick={() => setOrden(o)} aria-pressed={orden === o}
              className={`rounded-full border px-3 py-1 text-[13px] font-medium ${orden === o ? "border-stone-800 bg-stone-800 text-white" : "border-stone-300 bg-white text-stone-700 hover:border-stone-600"}`}>{t}</button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-4 text-[13px]">
          {hayBajas && <label className="flex cursor-pointer items-center gap-2 text-stone-600"><input type="checkbox" checked={bajas} onChange={(e) => setBajas(e.target.checked)} className="h-4 w-4" />Ver los de baja</label>}
          <button type="button" onClick={() => setAbiertos(todosAbiertos ? new Set() : new Set(lista.map((v) => v.id)))} className="font-semibold text-stone-600 hover:text-stone-900 hover:underline">{todosAbiertos ? "Cerrar todos ▴" : "Abrir todos ▾"}</button>
        </div>
      </div>

      {lista.length === 0 && <p className="rounded-xl border border-dashed border-stone-300 bg-white px-6 py-10 text-center text-stone-500">No hay vendedores para mostrar.</p>}

      {lista.map((v) => {
        const abierto = abiertos.has(v.id);
        const dv = v.netoAntes > 0 ? Math.round(((v.neto - v.netoAntes) / v.netoAntes) * 100) : null;
        const peso = totalNeto > 0 ? (v.neto / totalNeto) * 100 : 0;
        return (
          <article key={v.id} className={`overflow-hidden rounded-xl border bg-white ${abierto ? "border-stone-500" : "border-stone-300"} ${v.activo ? "" : "opacity-60"}`}>
            <button type="button" onClick={() => alternar(v.id)} aria-expanded={abierto} className="grid w-full grid-cols-[auto_minmax(150px,1.4fr)_repeat(5,minmax(0,1fr))_1.25rem] items-center gap-x-4 px-5 py-3.5 text-left hover:bg-stone-50 max-lg:grid-cols-[auto_1fr_1.25rem] max-lg:gap-y-3">
              <span className={`flex h-10 w-10 items-center justify-center rounded-full text-[15px] font-bold ${tono(v.letra)}`}>{v.letra}</span>
              <span className="min-w-0">
                <span className="block truncate text-[15px] font-semibold text-stone-900">{v.nombre}{!v.activo && <span className="ml-2 rounded-full bg-stone-200 px-2 py-0.5 text-[11px] font-medium text-stone-600">de baja</span>}</span>
                <span className="block text-[12px] text-stone-500">{v.clientes} {v.clientes === 1 ? "cliente" : "clientes"} · {v.pct ? `${String(v.pct).replace(".", ",")}%` : <span className="font-semibold text-rojo-700">sin % cargado</span>}</span>
              </span>
              <span className="max-lg:col-span-3 max-lg:grid max-lg:grid-cols-3 max-lg:gap-3 lg:contents">
                <Dato t="Comisión" v={formatoPesos(v.comision)} fuerte />
                <Dato t="Facturó" v={formatoPesos(v.neto)} />
                <Dato t="Unidades" v={num(v.unidades)} />
                <Dato t="Pedidos" v={`${v.entregados}${v.pedidos > v.entregados ? ` de ${v.pedidos}` : ""}`} />
                <Dato t="Vs mes ant." v={dv === null ? <span className="text-stone-300">—</span> : <span className={dv >= 0 ? "text-verde-700" : "text-rojo-700"}>{dv >= 0 ? "▲" : "▼"} {Math.abs(dv)}%</span>} />
              </span>
              <span aria-hidden className={`text-stone-400 transition max-lg:col-start-3 max-lg:row-start-1 ${abierto ? "rotate-90" : ""}`}>›</span>
            </button>
            <div className="h-1 bg-stone-100"><div className="h-1 bg-verde-700" style={{ width: `${peso}%` }} title={`${Math.round(peso)}% de lo facturado por vendedores`} /></div>
            {abierto && (
              <div className="border-t border-stone-200">
                <div className="flex flex-wrap items-center justify-between gap-2 bg-stone-50 px-5 py-2 text-[12px] text-stone-500">
                  <span>De dónde sale la comisión de {v.nombre} · {v.pct ? `${String(v.pct).replace(".", ",")}% de lo facturado sin IVA` : "falta cargar el %"}</span>
                  <span className="flex items-center gap-4 font-semibold">
                    {v.porCobrar > 0 && <span className="text-rojo-700">Por cobrar {formatoPesos(v.porCobrar)}</span>}
                    <Link href={`/comercial/vendedores/${v.id}?mes=${mes}`} className="text-verde-800 hover:underline">Ver su hoja completa ›</Link>
                  </span>
                </div>
                <TablaComisionClientes filas={v.porCliente} pct={v.pct} />
              </div>
            )}
          </article>
        );
      })}

      {/* Lo que se facturó y no tiene vendedor: si acá aparece plata de clientes que deberían ser de alguien, falta asignarlos. */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1 rounded-xl border border-dashed border-stone-300 bg-white/60 px-5 py-3 text-[13px] text-stone-600">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-stone-200 text-[12px] font-bold text-stone-500">F</span>
        <span className="font-semibold text-stone-800">De la fábrica (sin vendedor)</span>
        <span>Facturó <b className="tabular-nums text-stone-800">{formatoPesos(fabrica.neto)}</b></span>
        <span>Unidades <b className="tabular-nums text-stone-800">{num(fabrica.unidades)}</b></span>
        <span>Pedidos <b className="tabular-nums text-stone-800">{fabrica.pedidos}</b></span>
        <span className="text-stone-400">Sin comisión · {fabrica.clientes} {fabrica.clientes === 1 ? "cliente" : "clientes"} con ventas</span>
      </div>
    </section>
  );
}
