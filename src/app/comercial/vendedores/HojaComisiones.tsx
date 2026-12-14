"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useTransition } from "react";
import { formatoPesos } from "@/lib/numeros";
import { deshacerCambioClientes, moverClientes } from "./actions";

export type ResumenVendedor = { id: string; nombre: string; letra: string; pct: number; activo: boolean; clientes: number; neto: number; comision: number };
export type ClienteHoja = { id: string; nombre: string; vendedorId: string | null; activo: boolean; neto: number; comision: number };
type Orden = "nombre" | "neto" | "comision";

const FAB = "_fabrica";
const LIMITE = 120;
const celda = "tabular-nums text-center";

/**
 * La hoja de comisiones, en dos partes: un resumen chico (una línea por vendedor, que además filtra) y debajo la hoja de clientes,
 * donde el vendedor de cada cliente se cambia ahí mismo con un desplegable (o varios a la vez, tildándolos).
 */
export function HojaComisiones({ mes, desdeInicial, vendedores, fabrica, clientes }: {
  mes: string; desdeInicial: string; vendedores: ResumenVendedor[]; fabrica: { clientes: number; neto: number }; clientes: ClienteHoja[];
}) {
  const [filtro, setFiltro] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [soloVentas, setSoloVentas] = useState(false);
  const [orden, setOrden] = useState<Orden>("neto");
  const [asc, setAsc] = useState(false);
  const [elegidos, setElegidos] = useState<Set<string>>(new Set());
  const [desde, setDesde] = useState(desdeInicial);
  const [destino, setDestino] = useState("");
  const [cambios, setCambios] = useState<Record<string, string>>({}); // lo recién cambiado, para verlo al instante
  const [aviso, setAviso] = useState<{ texto: string; registros?: string[]; error?: boolean } | null>(null);
  const [mas, setMas] = useState(LIMITE);
  const [pendiente, empezar] = useTransition();

  useEffect(() => { setCambios({}); }, [clientes]);
  useEffect(() => { setDesde(desdeInicial); }, [desdeInicial]);

  const letra = new Map(vendedores.map((v) => [v.id, v.letra]));
  const actual = (c: ClienteHoja) => (c.id in cambios ? cambios[c.id] : c.vendedorId ?? "");

  const visibles = useMemo(() => {
    const w = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const dir = asc ? 1 : -1;
    return clientes
      .filter((c) => (filtro === null ? true : filtro === FAB ? !c.vendedorId : c.vendedorId === filtro))
      .filter((c) => (soloVentas ? c.neto > 0 : true))
      .filter((c) => w.every((x) => c.nombre.toLowerCase().includes(x)))
      .sort((a, b) => (orden === "nombre" ? a.nombre.localeCompare(b.nombre, "es") * dir : (a[orden] - b[orden]) * dir || a.nombre.localeCompare(b.nombre, "es")));
  }, [clientes, filtro, q, soloVentas, orden, asc]);

  const totalNeto = vendedores.reduce((t, v) => t + v.neto, 0) + fabrica.neto;
  const totalComision = vendedores.reduce((t, v) => t + v.comision, 0);
  const activos = vendedores.filter((v) => v.activo);

  const mover = (ids: string[], vendedorId: string) => {
    const nombre = vendedorId ? vendedores.find((v) => v.id === vendedorId)?.nombre ?? "" : "la fábrica";
    if (ids.length > 1 && !window.confirm(`¿Pasar ${ids.length} clientes a ${nombre}? Cuenta desde el ${desde.split("-").reverse().join("/")}.`)) return;
    setCambios((c) => ({ ...c, ...Object.fromEntries(ids.map((id) => [id, vendedorId])) }));
    empezar(async () => {
      const r = await moverClientes(ids, vendedorId, desde);
      if (r.error) { setCambios({}); setAviso({ texto: r.error, error: true }); return; }
      setAviso({ texto: r.ok ?? "Listo.", registros: r.registros });
      setElegidos(new Set());
    });
  };
  const deshacer = (registros: string[]) =>
    empezar(async () => { const r = await deshacerCambioClientes(registros); setCambios({}); setAviso({ texto: r?.error ?? r?.ok ?? "Listo.", error: !!r?.error }); });

  const tocar = (o: Orden) => { if (orden === o) setAsc((a) => !a); else { setOrden(o); setAsc(o === "nombre"); } };
  const Titulo = ({ o, children }: { o: Orden; children: React.ReactNode }) => (
    <button type="button" onClick={() => tocar(o)} className={`text-center font-semibold uppercase tracking-wide hover:text-stone-900 ${orden === o ? "text-stone-900" : ""}`}>{children}{orden === o ? (asc ? " ▲" : " ▼") : ""}</button>
  );
  const todosVisibles = visibles.length > 0 && visibles.slice(0, mas).every((c) => elegidos.has(c.id));
  const alternarTodos = () => setElegidos((s) => { const n = new Set(s); const lista = visibles.slice(0, mas); if (todosVisibles) lista.forEach((c) => n.delete(c.id)); else lista.forEach((c) => n.add(c.id)); return n; });
  const nombreFiltro = filtro === null ? null : filtro === FAB ? "De la fábrica" : vendedores.find((v) => v.id === filtro)?.nombre;

  const RESUMEN = "grid grid-cols-[minmax(150px,2fr)_0.6fr_0.8fr_1.2fr_1.2fr_4rem] items-center gap-x-3 px-5";
  const HOJA = "grid grid-cols-[1.75rem_minmax(200px,2.4fr)_minmax(170px,1.3fr)_1fr_1fr] items-center gap-x-3 px-5";

  return (
    <div className="space-y-8">
      {/* 1 · Resumen: una línea por vendedor. Tocar una línea filtra la hoja de clientes de abajo. */}
      <section aria-label="Resumen del mes" className="overflow-x-auto rounded-xl border border-stone-300 bg-white">
        <div className="min-w-[640px] text-[13px]">
          <div className={`${RESUMEN} border-b border-stone-200 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-stone-500`}>
            <span>Vendedor</span><span className="text-center">%</span><span className="text-center">Clientes</span><span className="text-center">Facturó</span><span className="text-center">Comisión</span><span />
          </div>
          {vendedores.map((v) => (
            <div key={v.id} className={`${RESUMEN} border-b border-stone-100 py-2.5 ${filtro === v.id ? "bg-stone-100" : "hover:bg-stone-50"} ${v.activo ? "" : "opacity-50"}`}>
              <button type="button" onClick={() => setFiltro(filtro === v.id ? null : v.id)} className="flex min-w-0 items-center gap-2.5 text-left" title="Ver solo sus clientes">
                <span className="w-6 shrink-0 text-center text-[12px] font-bold text-stone-500">({v.letra})</span>
                <span className="truncate font-semibold text-stone-900">{v.nombre}</span>
                {!v.activo && <span className="rounded-full bg-stone-200 px-2 text-[11px] text-stone-600">de baja</span>}
              </button>
              <span className={`${celda} text-stone-600`}>{v.pct ? `${String(v.pct).replace(".", ",")}%` : <span className="text-rojo-700">—</span>}</span>
              <span className={`${celda} text-stone-600`}>{v.clientes}</span>
              <span className={`${celda} text-stone-800`}>{formatoPesos(v.neto)}</span>
              <span className={`${celda} font-bold text-stone-900`}>{formatoPesos(v.comision)}</span>
              <Link href={`/comercial/vendedores/${v.id}?mes=${mes}`} className="text-right text-[12px] font-semibold text-stone-500 hover:text-verde-800 hover:underline">Ver ›</Link>
            </div>
          ))}
          <div className={`${RESUMEN} border-b border-stone-100 py-2.5 text-stone-500 ${filtro === FAB ? "bg-stone-100" : "hover:bg-stone-50"}`}>
            <button type="button" onClick={() => setFiltro(filtro === FAB ? null : FAB)} className="flex items-center gap-2.5 text-left" title="Ver solo los clientes de la fábrica">
              <span className="w-6 shrink-0 text-center text-[12px] font-bold text-stone-400">·</span><span className="font-semibold">De la fábrica</span>
            </button>
            <span className={celda}>—</span><span className={celda}>{fabrica.clientes}</span><span className={celda}>{formatoPesos(fabrica.neto)}</span><span className={`${celda} text-stone-400`}>sin comisión</span><span />
          </div>
          <div className={`${RESUMEN} bg-stone-50 py-2.5 text-[12px] font-semibold uppercase tracking-wide text-stone-600`}>
            <span>Total</span><span /><span /><span className={`${celda} normal-case`}>{formatoPesos(totalNeto)}</span><span className={`${celda} normal-case text-stone-900`}>{formatoPesos(totalComision)}</span><span />
          </div>
        </div>
      </section>

      {/* 2 · La hoja de clientes: el vendedor se cambia en la misma fila */}
      <section aria-label="Clientes" className="space-y-3">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <input value={q} onChange={(e) => { setQ(e.target.value); setMas(LIMITE); }} placeholder="Buscar cliente…" className="h-9 w-64 rounded-md border border-stone-300 bg-white px-3 text-sm" />
          {nombreFiltro && <button type="button" onClick={() => setFiltro(null)} className="rounded-full border border-stone-800 bg-stone-800 px-3 py-1 text-[13px] font-medium text-white">{nombreFiltro} ✕</button>}
          <label className="flex cursor-pointer items-center gap-2 text-[13px] text-stone-600"><input type="checkbox" checked={soloVentas} onChange={(e) => setSoloVentas(e.target.checked)} className="h-4 w-4" />Solo con ventas del mes</label>
          <label className="ml-auto flex items-center gap-2 text-[13px] text-stone-600" title="Fecha desde la que los cambios de vendedor cuentan para las comisiones">Los cambios cuentan desde
            <input type="date" value={desde} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setDesde(e.target.value)} className="h-9 rounded-md border border-stone-300 bg-white px-2 text-sm" />
          </label>
        </div>

        {aviso && (
          <p className={`flex flex-wrap items-center gap-3 rounded-lg border px-4 py-2 text-[13px] font-medium ${aviso.error ? "border-rojo-700 bg-rojo-50 text-rojo-700" : "border-stone-300 bg-white text-stone-800"}`}>
            <span>{aviso.error ? "" : "✓ "}{aviso.texto}</span>
            {aviso.registros && aviso.registros.length > 0 && <button type="button" disabled={pendiente} onClick={() => deshacer(aviso.registros!)} className="font-semibold underline hover:text-rojo-700">Deshacer</button>}
            <button type="button" onClick={() => setAviso(null)} aria-label="Cerrar" className="ml-auto text-stone-400 hover:text-stone-800">✕</button>
          </p>
        )}

        {elegidos.size > 0 && (
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-stone-800 bg-stone-800 px-4 py-2 text-[13px] text-white">
            <b>{elegidos.size} {elegidos.size === 1 ? "elegido" : "elegidos"}</b> · pasarlos a
            <select value={destino} onChange={(e) => setDestino(e.target.value)} className="h-8 rounded-md border-0 bg-white px-2 text-sm text-stone-900">
              <option value="">De la fábrica (sin vendedor)</option>
              {activos.map((v) => <option key={v.id} value={v.id}>{v.nombre}</option>)}
            </select>
            <button type="button" disabled={pendiente} onClick={() => mover([...elegidos], destino)} className="rounded-md bg-white px-4 py-1 font-semibold text-stone-900 hover:bg-stone-200 disabled:opacity-60">{pendiente ? "…" : "Pasar"}</button>
            <button type="button" onClick={() => setElegidos(new Set())} className="ml-auto text-stone-300 hover:text-white">Quitar la selección</button>
          </div>
        )}

        <div className="overflow-x-auto rounded-xl border border-stone-300 bg-white">
          <div className="min-w-[680px] text-[13px]">
            <div className={`${HOJA} border-b border-stone-200 py-2.5 text-[11px] text-stone-500`}>
              <input type="checkbox" checked={todosVisibles} onChange={alternarTodos} aria-label="Elegir todos los que se ven" className="h-4 w-4" />
              <span className="text-left font-semibold uppercase tracking-wide"><button type="button" onClick={() => tocar("nombre")} className={`uppercase hover:text-stone-900 ${orden === "nombre" ? "text-stone-900" : ""}`}>Cliente{orden === "nombre" ? (asc ? " ▲" : " ▼") : ""}</button></span>
              <span className="text-center font-semibold uppercase tracking-wide">Vendedor</span>
              <Titulo o="neto">Facturó</Titulo><Titulo o="comision">Comisión</Titulo>
            </div>
            {visibles.slice(0, mas).map((c) => {
              const v = actual(c);
              return (
                <div key={c.id} className={`${HOJA} border-b border-stone-100 py-1.5 ${elegidos.has(c.id) ? "bg-stone-100" : "hover:bg-stone-50"} ${c.activo ? "" : "opacity-55"}`}>
                  <input type="checkbox" checked={elegidos.has(c.id)} onChange={() => setElegidos((s) => { const n = new Set(s); if (n.has(c.id)) n.delete(c.id); else n.add(c.id); return n; })} aria-label={`Elegir ${c.nombre}`} className="h-4 w-4" />
                  <Link href={`/clientes/${c.id}`} className="min-w-0 truncate font-medium text-stone-900 hover:text-verde-800 hover:underline" title={c.nombre}>{c.nombre}{!c.activo && <span className="ml-2 text-[11px] font-normal text-stone-500">inactivo</span>}</Link>
                  <span className="flex items-center justify-center gap-1.5">
                    <span className="w-6 text-right text-[12px] font-bold text-stone-500">{v ? `(${letra.get(v) ?? "?"})` : ""}</span>
                    <select value={v} disabled={pendiente} onChange={(e) => mover([c.id], e.target.value)} aria-label={`Vendedor de ${c.nombre}`}
                      className={`h-8 w-36 rounded-md border bg-white px-2 text-[13px] ${v ? "border-stone-300 text-stone-900" : "border-stone-200 text-stone-500"}`}>
                      <option value="">De la fábrica</option>
                      {vendedores.filter((x) => x.activo || x.id === v).map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
                    </select>
                  </span>
                  <span className={`${celda} ${c.neto > 0 ? "text-stone-800" : "text-stone-300"}`}>{c.neto > 0 ? formatoPesos(c.neto) : "—"}</span>
                  <span className={`${celda} ${c.comision > 0 ? "font-semibold text-stone-900" : "text-stone-300"}`}>{c.comision > 0 ? formatoPesos(c.comision) : "—"}</span>
                </div>
              );
            })}
            {visibles.length === 0 && <p className="px-5 py-8 text-center text-stone-500">No hay clientes con esos filtros.</p>}
          </div>
        </div>
        <div className="flex items-center justify-between text-[12px] text-stone-500">
          <span>Mostrando {Math.min(mas, visibles.length)} de {visibles.length} {visibles.length === 1 ? "cliente" : "clientes"}</span>
          {visibles.length > mas && <button type="button" onClick={() => setMas((m) => m + LIMITE)} className="font-semibold text-stone-700 hover:underline">Ver más ▾</button>}
        </div>
      </section>
    </div>
  );
}
