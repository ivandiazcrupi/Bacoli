"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useTransition } from "react";
import { formatoPesos } from "@/lib/numeros";
import { deshacerCambioClientes, moverClientes } from "./actions";

export type ClienteDeVendedor = { id: string; nombre: string; activo: boolean; pedidos: number; neto: number; comision: number };
export type Candidato = { id: string; nombre: string; de: string | null };

/**
 * Los clientes de un vendedor, para agregar y quitar sin vueltas: "+ Agregar cliente" busca entre los demás y con un toque pasa;
 * "Quitar" lo devuelve a la fábrica. Cada cambio muestra un aviso con "Deshacer".
 */
export function ClientesDelVendedor({ vendedorId, nombre, activo, desdeInicial, clientes, candidatos }: {
  vendedorId: string; nombre: string; activo: boolean; desdeInicial: string; clientes: ClienteDeVendedor[]; candidatos: Candidato[];
}) {
  const [q, setQ] = useState("");
  const [buscando, setBuscando] = useState(false);
  const [filtro, setFiltro] = useState("");
  const [desde, setDesde] = useState(desdeInicial);
  const [ocultos, setOcultos] = useState<Set<string>>(new Set()); // recién movidos, para verlo al instante
  const [aviso, setAviso] = useState<{ texto: string; registros?: string[]; error?: boolean } | null>(null);
  const [pendiente, empezar] = useTransition();
  useEffect(() => { setOcultos(new Set()); }, [clientes, candidatos]);

  const hoyISO = new Date().toISOString().slice(0, 10);
  const lista = useMemo(() => {
    const w = filtro.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return clientes.filter((c) => !ocultos.has(c.id) && w.every((x) => c.nombre.toLowerCase().includes(x)));
  }, [clientes, ocultos, filtro]);
  const encontrados = useMemo(() => {
    const w = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (w.length === 0) return [];
    return candidatos.filter((c) => !ocultos.has(c.id) && w.every((x) => c.nombre.toLowerCase().includes(x))).slice(0, 12);
  }, [candidatos, ocultos, q]);

  const mover = (id: string, haciaEste: boolean) => {
    setOcultos((s) => new Set(s).add(id));
    empezar(async () => {
      const r = await moverClientes([id], haciaEste ? vendedorId : "", desde);
      if (r.error) { setOcultos(new Set()); setAviso({ texto: r.error, error: true }); return; }
      setAviso({ texto: r.ok ?? "Listo.", registros: r.registros });
      if (haciaEste) { setQ(""); }
    });
  };
  const deshacer = (registros: string[]) => empezar(async () => { const r = await deshacerCambioClientes(registros); setOcultos(new Set()); setAviso({ texto: r?.error ?? r?.ok ?? "Listo.", error: !!r?.error }); });

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="!border-0 text-lg font-semibold">Clientes de {nombre} <span className="font-normal text-stone-500">({clientes.length})</span></h2>
        {activo && <button type="button" onClick={() => setBuscando((b) => !b)} className="ml-auto rounded-lg bg-verde-700 px-4 py-2 text-sm font-bold text-white hover:bg-verde-800">{buscando ? "Cerrar" : "+ Agregar cliente"}</button>}
      </div>

      {buscando && (
        <div className="space-y-3 rounded-xl border border-stone-300 bg-white p-4">
          <div className="flex flex-wrap items-center gap-3">
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Escribí el nombre del cliente…" className="h-10 min-w-64 flex-1 rounded-md border border-stone-300 px-3 text-sm" />
            <label className="flex items-center gap-2 text-[13px] text-stone-600" title="Desde qué día las ventas de ese cliente cuentan para este vendedor">Cuenta desde
              <input type="date" value={desde} max={hoyISO} onChange={(e) => setDesde(e.target.value)} className="h-10 rounded-md border border-stone-300 px-2 text-sm" />
            </label>
          </div>
          {q.trim() && encontrados.length === 0 && <p className="text-sm text-stone-500">No encontré clientes con ese nombre.</p>}
          {encontrados.length > 0 && (
            <ul className="divide-y divide-stone-100 rounded-lg border border-stone-200">
              {encontrados.map((c) => (
                <li key={c.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <span className="min-w-0 flex-1 truncate font-medium">{c.nombre}</span>
                  <span className="text-xs text-stone-500">{c.de ? `ahora de ${c.de}` : "de la fábrica"}</span>
                  <button type="button" disabled={pendiente} onClick={() => mover(c.id, true)} className="rounded-md border border-verde-700 px-3 py-1 text-[13px] font-semibold text-verde-800 hover:bg-verde-50 disabled:opacity-50">Agregar</button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {aviso && (
        <p className={`flex flex-wrap items-center gap-3 rounded-lg border px-4 py-2 text-[13px] font-medium ${aviso.error ? "border-rojo-700 bg-rojo-50 text-rojo-700" : "border-stone-300 bg-white text-stone-800"}`}>
          <span>{aviso.error ? "" : "✓ "}{aviso.texto}</span>
          {aviso.registros && aviso.registros.length > 0 && <button type="button" disabled={pendiente} onClick={() => deshacer(aviso.registros!)} className="font-semibold underline hover:text-rojo-700">Deshacer</button>}
          <button type="button" onClick={() => setAviso(null)} aria-label="Cerrar" className="ml-auto text-stone-400 hover:text-stone-800">✕</button>
        </p>
      )}

      <div className="overflow-x-auto rounded-xl border border-stone-300 bg-white">
        <div className="min-w-[620px] text-[13px]">
          <div className="grid grid-cols-[minmax(180px,2.4fr)_0.7fr_1.2fr_1.2fr_5rem] items-center gap-x-3 border-b border-stone-200 px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-stone-500">
            <span>Cliente</span><span className="text-center">Pedidos</span><span className="text-center">Facturó</span><span className="text-center">Comisión</span><span />
          </div>
          {clientes.length > 8 && (
            <div className="border-b border-stone-100 px-5 py-2"><input value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Buscar entre sus clientes…" className="h-8 w-60 rounded-md border border-stone-300 px-2 text-sm" /></div>
          )}
          {lista.map((c) => (
            <div key={c.id} className={`grid grid-cols-[minmax(180px,2.4fr)_0.7fr_1.2fr_1.2fr_5rem] items-center gap-x-3 border-b border-stone-100 px-5 py-2.5 hover:bg-stone-50 ${c.activo ? "" : "opacity-55"}`}>
              <Link href={`/clientes/${c.id}`} className="min-w-0 truncate font-medium text-stone-900 hover:underline" title={c.nombre}>{c.nombre}{!c.activo && <span className="ml-2 text-[11px] font-normal text-stone-500">inactivo</span>}</Link>
              <span className="text-center tabular-nums text-stone-600">{c.pedidos || "—"}</span>
              <span className={`text-center tabular-nums ${c.neto > 0 ? "text-stone-800" : "text-stone-300"}`}>{c.neto > 0 ? formatoPesos(c.neto) : "—"}</span>
              <span className={`text-center tabular-nums ${c.comision > 0 ? "font-semibold text-stone-900" : "text-stone-300"}`}>{c.comision > 0 ? formatoPesos(c.comision) : "—"}</span>
              <button type="button" disabled={pendiente} onClick={() => { if (window.confirm(`¿Quitar a ${c.nombre} de este vendedor? Pasa a la fábrica y deja de sumar comisión desde la fecha elegida.`)) mover(c.id, false); }} title="Pasarlo a la fábrica (sin vendedor)" className="justify-self-end rounded-md border border-stone-300 px-2.5 py-1 text-[12px] font-medium text-stone-600 hover:border-rojo-700 hover:text-rojo-700 disabled:opacity-50">Quitar</button>
            </div>
          ))}
          {lista.length === 0 && <p className="px-5 py-8 text-center text-stone-500">{clientes.length === 0 ? "Todavía no tiene clientes. Con “+ Agregar cliente” sumás el primero." : "No hay clientes con ese nombre."}</p>}
        </div>
      </div>
    </section>
  );
}
