"use client";

import { usarEstadoPersistente } from "@/lib/usarEstadoPersistente";
import Link from "next/link";
import { useMemo, useState } from "react";
// Pesos sin centavos ($150.000), como se lee de un vistazo.
const formatoPesos = (n: number) => new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 }).format(n);
import { num } from "@/lib/ruta";
import { coincideNumero } from "@/lib/filtroNumero";
import { FiltroLista, SEP } from "../cuentas/FiltroLista";
export type FilaCliente = {
  id: string; clienteId: string; nombre: string; barrios: string;
  ultimo: string | null; horario: string | null; cursoPasado: boolean; entrega: string | null; sinEntrega: number | null; enCurso: string | null; pidioSemana: boolean;
  montoUltimo: number | null; paq: number | null; pizzas: number | null; total: number; telefono: string | null; wa: string | null;
};

const fechaCorta = (s: string | null) => (s ? `${s.slice(8)}/${s.slice(5, 7)}/${s.slice(2, 4)}` : "—");
// Cada cliente cae en UN solo grupo, según hace cuántos días fue su última ENTREGA (no su último pedido). La aclaración sale al pasar el mouse.
const FILTROS = [
  ["todos", "Todos", "Todos los clientes activos."],
  ["curso", "Con pedido en curso", "Ya pidieron y el pedido todavía no se entregó (tiene día de entrega o espera día): no hace falta llamarlos."],
  ["d7", "Recibieron en los últimos 7 días", "Se les entregó hace 7 días o menos."],
  ["s7", "Sin entrega hace 7 días", "Su última entrega fue hace más de 7 y hasta 15 días."],
  ["s15", "Sin entrega hace 15 días", "Su última entrega fue hace más de 15 y hasta 21 días."],
  ["s21", "Sin entrega hace 21 días", "Su última entrega fue hace más de 21 y hasta 30 días."],
  ["s30", "Sin entrega hace 30 días", "Su última entrega fue hace más de 30 y hasta 45 días."],
  ["s45", "Sin entrega hace 45 días", "Su última entrega fue hace más de 45 días."],
  ["inactivos", "Nunca recibieron", "Figuran como cliente, pero todavía no se les entregó ningún pedido."],
] as const;
type Filtro = (typeof FILTROS)[number][0];
const AYUDA = Object.fromEntries(FILTROS.map(([k, , a]) => [k, a])) as Record<Filtro, string>;
// Grupo de un cliente (uno solo, sin acumular). Con un pedido en curso no hay que llamarlo: queda solo en su grupo.
const grupoDe = (f: FilaCliente): Exclude<Filtro, "todos"> => {
  const d = f.sinEntrega;
  if (f.enCurso !== null) return "curso";
  if (d === null) return "inactivos"; // todavía no se les entregó nada
  return d <= 7 ? "d7" : d <= 15 ? "s7" : d <= 21 ? "s15" : d <= 30 ? "s21" : d <= 45 ? "s30" : "s45";
};
const dentro = (f: FilaCliente, k: Filtro) => k === "todos" || grupoDe(f) === k;
// Lo que pidió en su último pedido, tal como lo pidió: "25 paquetes" y "10 pizzas" (cada uno solo si hay).
const textoPidio = (f: FilaCliente) => [f.paq ? `${num(f.paq)} ${f.paq === 1 ? "paquete" : "paquetes"}` : "", f.pizzas ? `${num(f.pizzas)} ${f.pizzas === 1 ? "pizza" : "pizzas"}` : ""].filter(Boolean).join(" ");
const estadoContacto = (f: FilaCliente) => (f.wa ? "Con WhatsApp" : f.telefono ? "Teléfono no válido" : "Sin teléfono");
const entradaFiltro = "h-7 w-full min-w-0 rounded border border-stone-300 bg-white px-1.5 text-center text-[12px] font-normal normal-case tracking-normal text-stone-800 placeholder:text-stone-300 focus:border-verde-700 focus:outline-none";

// Cuadrado aparte "no pidieron esta semana": APAGADO por pedido del dueño ("luego lo activamos de nuevo"). Poner true para volver a verlo.
const MOSTRAR_SIN_PEDIDO_SEMANA = false;

type Col = "nombre" | "ultimo" | "horario" | "entrega" | "sinEntrega" | "pidio" | "montoUltimo";

// Tarjetas minimalistas: blancas, con el número en color (verde = pidieron, rojo = hay clientes sin pedir). La elegida se pinta en gris oscuro.
const COLOR_NUM: Record<string, string> = { neutro: "text-stone-900", apagado: "text-stone-300", verde: "text-verde-700", amarillo: "text-[#a07c0a]", naranja: "text-[#c2570c]", rojo3: "text-rojo-700", rojo4: "text-rojo-800" };

function Tarjeta({ titulo, valor, tono, activa, ayuda, onClick, onQuitar }: { titulo: string; valor: number; tono: string; activa: boolean; ayuda: string; onClick: () => void; onQuitar?: () => void }) {
  return (
    <div className="relative">
      <button type="button" onClick={onClick} title={ayuda} aria-pressed={activa}
        className={`flex h-[78px] w-full flex-col items-center justify-between rounded-lg border px-2 pb-1.5 pt-1.5 text-center transition sm:h-[92px] sm:px-6 sm:pb-2 sm:pt-2 ${activa ? "border-stone-800 bg-stone-800" : "border-stone-300 bg-white hover:border-stone-500"}`}>
        <span className={`flex h-8 w-full items-center justify-center whitespace-normal text-[11px] font-semibold uppercase leading-tight tracking-wide ${activa ? "text-stone-300" : "text-stone-500"}`}>{titulo}</span>
        <span className={`flex flex-1 items-center text-3xl font-bold tabular-nums leading-none ${activa ? "text-white" : COLOR_NUM[tono]}`}>{valor}</span>
      </button>
      {activa && onQuitar && <button type="button" onClick={onQuitar} aria-label="Salir de este filtro" title="Salir de este filtro" className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded text-[15px] font-bold leading-none text-stone-300 hover:bg-stone-600 hover:text-white">✕</button>}
    </div>
  );
}

export function Tablero({ clientes, sucursales }: { clientes: FilaCliente[]; sucursales: FilaCliente[] }) {
  // Se puede mirar por cliente (todas sus sucursales juntas) o por sucursal; se acuerda de lo último que se eligió.
  // Siempre arranca "Por sucursal" (pedido del dueño); se puede pasar a "Por cliente" mientras se está en la pantalla, pero al volver a entrar vuelve a sucursales.
  const [vista, setVista] = usarEstadoPersistente<"clientes" | "sucursales">("vista", "sucursales");
  const cambiarVista = (v: "clientes" | "sucursales") => setVista(v);
  const filas = vista === "clientes" ? clientes : sucursales;
  const unidad = vista === "clientes" ? ["cliente", "clientes"] : ["sucursal", "sucursales"];
  const [q, setQ] = usarEstadoPersistente("q", "");
  const [filtro, setFiltro] = usarEstadoPersistente<Filtro>("filtro", "todos");
  const [orden, setOrden] = usarEstadoPersistente<{ col: Col; asc: boolean }>("orden", { col: "sinEntrega", asc: false });
  // Filtros de la tabla (como los de Cuenta corriente): arriba de cada columna.
  const [fCliente, setFCliente] = usarEstadoPersistente("fCliente", "");   // varios clientes (unidos con SEP)
  const [fUltimo, setFUltimo] = usarEstadoPersistente("fUltimo", "");   // fecha del último pedido
  const [fHorario, setFHorario] = usarEstadoPersistente("fHorario", ""); // hora de carga (solo pedidos de hoy)
  const [fEntrega, setFEntrega] = usarEstadoPersistente("fEntrega", "");  // fecha de la última entrega
  const [fSin, setFSin] = usarEstadoPersistente("fSin", "");           // días sin entrega, número: ej. 15, >15, <=7
  const [fPidio, setFPidio] = usarEstadoPersistente("fPidio", "");       // qué pidió: texto, ej. "pizzas" o "25"
  const [fPaq, setFPaq] = usarEstadoPersistente("fPaq", "");
  const [sinSemana, setSinSemana] = usarEstadoPersistente("sinSemana", false); // solo los que todavía no pidieron esta semana
  const [fContacto, setFContacto] = usarEstadoPersistente("fContacto", ""); // varios (unidos con SEP)
  const hayFiltros = !!(fCliente || fUltimo.trim() || fHorario.trim() || fEntrega.trim() || fSin.trim() || fPidio.trim() || fPaq.trim() || fContacto);
  const quitarFiltros = () => { setFCliente(""); setFUltimo(""); setFHorario(""); setFEntrega(""); setFSin(""); setFPidio(""); setFPaq(""); setFContacto(""); };
  const elegir = (k: Filtro) => setFiltro(k); // al tocar una tarjeta solo cambia la tabla: la pantalla no se mueve

  // Lo que dicen el buscador y los filtros de las columnas, sin mirar la tarjeta elegida: de acá salen los números de las tarjetas.
  const base = useMemo(() => {
    const palabras = q.toLowerCase().split(/\s+/).filter(Boolean);
    return filas.filter((f) => {
      if (!palabras.every((w) => `${f.nombre} ${f.barrios}`.toLowerCase().includes(w))) return false;
      if (fCliente && !fCliente.split(SEP).includes(f.nombre)) return false;
      if (fUltimo.trim() && !fechaCorta(f.ultimo).includes(fUltimo.trim())) return false;
      if (fHorario.trim() && !(f.horario ?? "").includes(fHorario.trim())) return false;
      if (fEntrega.trim() && !fechaCorta(f.entrega).includes(fEntrega.trim())) return false;
      if (!coincideNumero(f.sinEntrega, fSin) || !textoPidio(f).includes(fPidio.trim().toLowerCase()) || !coincideNumero(f.montoUltimo, fPaq)) return false;
      if (fContacto && !fContacto.split(SEP).includes(estadoContacto(f))) return false;
      return true;
    });
  }, [filas, q, fCliente, fUltimo, fHorario, fEntrega, fSin, fPidio, fPaq, fContacto]);

  // "Clientes que no pidieron esta semana": va aparte de los grupos de abajo; al prenderlo, tarjetas y tabla trabajan solo con esos.
  const sinPedirSemana = useMemo(() => base.filter((f) => !f.pidioSemana).length, [base]);
  const baseVista = useMemo(() => (MOSTRAR_SIN_PEDIDO_SEMANA && sinSemana ? base.filter((f) => !f.pidioSemana) : base), [base, sinSemana]);

  const resumen = useMemo(() => {
    const r = { activos: baseVista.length, curso: 0, d7: 0, s7: 0, s15: 0, s21: 0, s30: 0, s45: 0, inactivos: 0 };
    for (const f of baseVista) r[grupoDe(f)]++;
    return r;
  }, [baseVista]);

  const lista = useMemo(() => {
    let r = baseVista.filter((f) => dentro(f, filtro));
    const clave = (f: FilaCliente): string | number => {
      if (orden.col === "nombre") return f.nombre.toLowerCase();
      if (orden.col === "ultimo") return f.ultimo ?? "";
      if (orden.col === "horario") return f.horario ?? "";
      if (orden.col === "entrega") return f.entrega ?? "";
      if (orden.col === "sinEntrega" && f.enCurso !== null) return -1; // con pedido en curso van al final: los primeros son los que hay que llamar
      if (orden.col === "pidio") return f.paq === null ? -Infinity : (f.paq ?? 0) * 2 + (f.pizzas ?? 0); // paquetes (×2) + pizzas: más pidió, más arriba
      const v = f[orden.col];
      return v === null ? -Infinity : v; // los que nunca recibieron van al final al ordenar por días sin entrega
    };
    r = [...r].sort((a, b) => { const x = clave(a), y = clave(b); const principal = x < y ? -1 : x > y ? 1 : 0; return principal * (orden.asc ? 1 : -1) || a.nombre.localeCompare(b.nombre, "es") || a.barrios.localeCompare(b.barrios, "es"); }); // los empates siempre quedan de la A a la Z
    return r;
  }, [baseVista, filtro, orden]);

  const ordenarPor = (col: Col) => setOrden((o) => (o.col === col ? { col, asc: !o.asc } : { col, asc: col === "nombre" }));
  const Titulo = ({ col, children, ancho, ayuda }: { col: Col; children: React.ReactNode; ancho?: string; ayuda?: string }) => (
    <button type="button" title={ayuda} onClick={() => ordenarPor(col)} className={`flex items-center justify-center gap-1 uppercase hover:text-stone-900 ${ancho ?? ""}`}>
      {children}{orden.col === col && <span className="text-verde-700">{orden.asc ? "▲" : "▼"}</span>}
    </button>
  );
  const nombres = useMemo(() => [...new Set(filas.map((f) => f.nombre))].sort((a, b) => a.localeCompare(b, "es")), [filas]);
  const GRILLA = "grid-cols-[minmax(230px,2.4fr)_104px_84px_104px_118px_112px_130px_130px]";

  return (
    <div className="space-y-4">
      {/* Aparte de los grupos: los que todavía no pidieron esta semana (martes a lunes) */}
      {MOSTRAR_SIN_PEDIDO_SEMANA && <section aria-label="Clientes que no pidieron esta semana" className="flex items-stretch">
        <div className="relative w-full sm:w-72">
          <button type="button" onClick={() => setSinSemana(!sinSemana)} aria-pressed={sinSemana} title="Clientes que todavía no tienen ningún pedido para esta semana (martes a lunes): ni con entrega en la semana ni cargado desde el martes. Tocá para ver solo esos."
            className={`flex h-[92px] w-full flex-col items-center justify-between rounded-lg border-2 border-dashed px-6 pb-2 pt-2 text-center transition ${sinSemana ? "border-stone-800 bg-stone-800" : "border-stone-400 bg-white hover:border-stone-700"}`}>
            <span className={`flex h-8 w-full items-center justify-center text-[11px] font-semibold uppercase leading-tight tracking-wide ${sinSemana ? "text-stone-300" : "text-stone-500"}`}>{vista === "clientes" ? "Clientes" : "Sucursales"} que no pidieron esta semana</span>
            <span className={`flex flex-1 items-center text-3xl font-bold tabular-nums leading-none ${sinSemana ? "text-white" : sinPedirSemana > 0 ? "text-rojo-700" : "text-stone-300"}`}>{sinPedirSemana}</span>
          </button>
          {sinSemana && <button type="button" onClick={() => setSinSemana(false)} aria-label="Salir de este filtro" title="Salir de este filtro" className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded text-[15px] font-bold leading-none text-stone-300 hover:bg-stone-600 hover:text-white">✕</button>}
        </div>
      </section> }

      {/* Tarjetas: cada una filtra la tabla de abajo (la pantalla no se mueve) */}
      <section aria-label="Resumen" className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-9">
        <Tarjeta titulo={vista === "clientes" ? "Clientes activos" : "Sucursales activas"} valor={resumen.activos} tono="neutro" activa={filtro === "todos"} ayuda={AYUDA.todos} onClick={() => elegir("todos")} />
        <Tarjeta titulo="Con pedido en curso" valor={resumen.curso} tono={resumen.curso > 0 ? "neutro" : "apagado"} activa={filtro === "curso"} ayuda={AYUDA.curso} onClick={() => elegir("curso")} onQuitar={() => elegir("todos")} />
        <Tarjeta titulo="Recibieron en los últimos 7 días" valor={resumen.d7} tono={resumen.d7 > 0 ? "verde" : "apagado"} activa={filtro === "d7"} ayuda={AYUDA.d7} onClick={() => elegir("d7")} onQuitar={() => elegir("todos")} />
        <Tarjeta titulo="Sin entrega hace 7 días" valor={resumen.s7} tono={resumen.s7 > 0 ? "amarillo" : "apagado"} activa={filtro === "s7"} ayuda={AYUDA.s7} onClick={() => elegir("s7")} onQuitar={() => elegir("todos")} />
        <Tarjeta titulo="Sin entrega hace 15 días" valor={resumen.s15} tono={resumen.s15 > 0 ? "naranja" : "apagado"} activa={filtro === "s15"} ayuda={AYUDA.s15} onClick={() => elegir("s15")} onQuitar={() => elegir("todos")} />
        <Tarjeta titulo="Sin entrega hace 21 días" valor={resumen.s21} tono={resumen.s21 > 0 ? "naranja" : "apagado"} activa={filtro === "s21"} ayuda={AYUDA.s21} onClick={() => elegir("s21")} onQuitar={() => elegir("todos")} />
        <Tarjeta titulo="Sin entrega hace 30 días" valor={resumen.s30} tono={resumen.s30 > 0 ? "rojo3" : "apagado"} activa={filtro === "s30"} ayuda={AYUDA.s30} onClick={() => elegir("s30")} onQuitar={() => elegir("todos")} />
        <Tarjeta titulo="Sin entrega hace 45 días" valor={resumen.s45} tono={resumen.s45 > 0 ? "rojo4" : "apagado"} activa={filtro === "s45"} ayuda={AYUDA.s45} onClick={() => elegir("s45")} onQuitar={() => elegir("todos")} />
        <Tarjeta titulo="Nunca recibieron" valor={resumen.inactivos} tono={resumen.inactivos > 0 ? "neutro" : "apagado"} activa={filtro === "inactivos"} ayuda={AYUDA.inactivos} onClick={() => elegir("inactivos")} onQuitar={() => elegir("todos")} />
      </section>

      {/* Buscador y qué se está mostrando */}
      <div className="flex flex-wrap items-center gap-3">
        <div role="group" aria-label="Ver por" className="flex overflow-hidden rounded-md border border-stone-300 bg-white text-[13px] font-semibold">
          {(["sucursales", "clientes"] as const).map((v) => (
            <button key={v} type="button" onClick={() => cambiarVista(v)} aria-pressed={vista === v} className={`h-10 px-4 ${vista === v ? "bg-stone-800 text-white" : "text-stone-600 hover:bg-crema-100"}`}>{v === "clientes" ? "Por cliente" : "Por sucursal"}</button>
          ))}
        </div>
        <input value={q} onChange={(e) => { setQ(e.target.value); if (e.target.value.trim()) setFiltro("todos"); }} title="Al buscar se muestran todos los que coinciden, de cualquier grupo" placeholder="Buscar cliente o barrio…" aria-label="Buscar cliente" className="h-10 w-full max-w-xs rounded-md border border-stone-300 bg-white px-3 text-sm focus:border-verde-700 focus:outline-none" />
        <p className="text-[14px] text-stone-700">
          Mostrando: <b>{FILTROS.find((f) => f[0] === filtro)![1]}</b> · {lista.length} {lista.length === 1 ? unidad[0] : unidad[1]}
          {filtro !== "todos" && <button type="button" onClick={() => setFiltro("todos")} className="ml-3 rounded-full border border-stone-300 bg-white px-3 py-1 text-[12.5px] font-semibold text-stone-700 hover:border-stone-600">Ver todos ✕</button>}
          {hayFiltros && <button type="button" onClick={quitarFiltros} className="ml-3 rounded-full border border-stone-300 bg-white px-3 py-1 text-[12.5px] font-semibold text-stone-700 hover:border-stone-600">Quitar filtros de la tabla ✕</button>}
        </p>
      </div>

      {/* CELULAR: una tarjeta por cliente/sucursal, con lo importante a la vista */}
      <div className="space-y-2 lg:hidden">
        {lista.length === 0 && <p className="rounded-lg border border-stone-300 bg-white p-6 text-center text-sm text-stone-500">No hay clientes con ese filtro.</p>}
        {lista.slice(0, 150).map((f) => (
          <div key={f.id} className="rounded-lg border border-stone-300 bg-white p-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <Link href={`/clientes/${f.clienteId}/pedidos${vista === "sucursales" ? `?punto=${f.id}` : ""}`} className="block font-semibold max-lg:!whitespace-normal [overflow-wrap:anywhere]">{f.nombre}</Link>
                {f.barrios && <span className="block text-xs text-stone-500">{f.barrios}</span>}
              </div>
              <div className="shrink-0 text-right">
                {f.enCurso !== null ? <span className={`text-[12.5px] font-medium ${f.cursoPasado ? "text-[#8a6a05]" : "text-stone-500"}`}>{f.enCurso}</span>
                  : f.sinEntrega === null ? <span className="rounded-full bg-crema-100 px-2.5 py-0.5 text-[12px] font-semibold text-stone-500">Sin entregas</span>
                  : <span className={`inline-block min-w-[44px] rounded-full px-2.5 py-0.5 text-center text-[15px] font-bold tabular-nums ${f.sinEntrega >= 30 ? "bg-rojo-50 text-rojo-700" : f.sinEntrega > 15 ? "bg-[#fdeedd] text-[#b4530a]" : f.sinEntrega > 7 ? "bg-[#fdf8e3] text-[#8a6a05]" : "bg-verde-50 text-verde-800"}`}>{f.sinEntrega === 0 ? "Hoy" : f.sinEntrega}</span>}
                <div className="text-[10.5px] uppercase tracking-wide text-stone-400">{f.enCurso !== null ? "en curso" : f.sinEntrega === null || f.sinEntrega === 0 ? "" : "días sin entrega"}</div>
              </div>
            </div>
            <div className="mt-2 grid grid-cols-3 gap-2 text-center text-[12.5px]">
              <div><div className="text-[10.5px] uppercase text-stone-400">Última entrega</div><div className="tabular-nums">{fechaCorta(f.entrega)}</div></div>
              <div><div className="text-[10.5px] uppercase text-stone-400">Qué pidió</div><div className="leading-tight">{f.paq === null || (!f.paq && !f.pizzas) ? "—" : <>{!!f.paq && <span className="block"><b>{num(f.paq)}</b> paq.</span>}{!!f.pizzas && <span className="block"><b>{num(f.pizzas)}</b> pizzas</span>}</>}</div></div>
              <div><div className="text-[10.5px] uppercase text-stone-400">Monto</div><div className="tabular-nums">{f.montoUltimo === null ? "—" : formatoPesos(f.montoUltimo)}</div></div>
            </div>
            <div className="mt-2.5">
              {f.wa ? <a href={f.wa} target="_blank" rel="noreferrer" className="flex h-11 items-center justify-center rounded-md border border-verde-700 bg-white text-[14px] font-semibold text-verde-800">WhatsApp{f.telefono ? ` · ${f.telefono}` : ""}</a>
                : <div className="py-1 text-center text-[12px] text-stone-400">{f.telefono ? "Teléfono no válido" : "Sin teléfono"}</div>}
            </div>
          </div>
        ))}
        {lista.length > 150 && <p className="text-center text-xs text-stone-500">Se muestran los primeros 150 de {lista.length}: usá el buscador para encontrar otros.</p>}
      </div>

      {/* Tabla de clientes */}
      <div className="hidden overflow-x-auto rounded-lg border border-stone-300 bg-white lg:block">
        <div className="min-w-[1170px]">
          <div className="border-b border-stone-300 bg-crema-100">
          <div className={`grid items-center gap-x-3 px-4 pt-2.5 text-center text-[11px] font-semibold uppercase tracking-wide text-stone-500 ${GRILLA}`}>
            <Titulo col="nombre">{vista === "clientes" ? "Cliente" : "Cliente · sucursal"}</Titulo>
            <Titulo col="ultimo" ayuda="Fecha del último pedido cargado.">Último pedido</Titulo>
            <Titulo col="horario" ayuda="Hora en que se cargó el último pedido. Solo se completa con los pedidos de HOY: mañana vuelve a quedar vacío.">Horario</Titulo>
            <Titulo col="entrega" ayuda="Fecha de la última vez que se le entregó.">Última entrega</Titulo>
            <Titulo col="sinEntrega" ayuda="Días que pasaron desde su última ENTREGA. Es el que cuenta: verde hasta 7 días, amarillo hasta 30 y rojo más de 30.">Sin entrega (días)</Titulo>
            <Titulo col="pidio" ayuda="Lo que pidió en su último pedido, tal como lo pidió: paquetes (prepizzas y combos) y pizzas (por unidad).">Qué pidió</Titulo>
            <Titulo col="montoUltimo" ayuda="Monto en pesos del último pedido que se cargó (importe final, con IVA si lleva factura), esté entregado o todavía en curso.">Monto último pedido</Titulo>
            <span>Contactar</span>
          </div>
            <div className={`grid items-center gap-x-3 px-4 pb-2.5 pt-1.5 ${GRILLA}`}>
              <FiltroLista varios titulo="Cliente" opciones={nombres} valor={fCliente} onCambio={(v) => { setFCliente(v); if (v) setFiltro("todos"); }} />
              <input aria-label="Filtrar último pedido" value={fUltimo} onChange={(e) => setFUltimo(e.target.value)} placeholder="Ej: 03/10" className={entradaFiltro} />
              <input aria-label="Filtrar horario" value={fHorario} onChange={(e) => setFHorario(e.target.value)} placeholder="Ej: 14" className={entradaFiltro} />
              <input aria-label="Filtrar última entrega" value={fEntrega} onChange={(e) => setFEntrega(e.target.value)} placeholder="Ej: 03/10" className={entradaFiltro} />
              <input aria-label="Filtrar días sin entrega" value={fSin} onChange={(e) => setFSin(e.target.value)} placeholder="Ej: >15" title="Número exacto o con signo: 15, >15, >=15, <7" className={entradaFiltro} />
              <input aria-label="Filtrar lo que pidió" value={fPidio} onChange={(e) => setFPidio(e.target.value)} placeholder="Ej: pizzas" title="Escribí parte del texto: pizzas, paquetes, 25…" className={entradaFiltro} />
              <input aria-label="Filtrar monto del último pedido" value={fPaq} onChange={(e) => setFPaq(e.target.value)} placeholder="Ej: >100000" title="Número exacto o con signo: 100000, >100000, <50000" className={entradaFiltro} />
              <FiltroLista varios titulo="Contactar" opciones={["Con WhatsApp", "Sin teléfono", "Teléfono no válido"]} valor={fContacto} onCambio={setFContacto} />
            </div>
          </div>
          {lista.length === 0 && <p className="p-10 text-center text-sm text-stone-500">No hay clientes con ese filtro.</p>}
          {lista.map((f) => (
            <div key={f.id} className={`grid h-11 items-center gap-x-3 border-b border-stone-200 px-4 text-center text-[13px] hover:bg-crema-50 ${GRILLA}`}>
              <span className="min-w-0 text-left">
                <Link href={`/clientes/${f.clienteId}/pedidos${vista === "sucursales" ? `?punto=${f.id}` : ""}`} className="block truncate font-semibold hover:underline" title="Ver el historial de pedidos">{f.nombre}</Link>
                {f.barrios && <span className="block truncate text-[11.5px] leading-tight text-stone-500">{f.barrios}</span>}
              </span>
              <span className="tabular-nums text-stone-600">{fechaCorta(f.ultimo)}</span>
              <span className="tabular-nums font-semibold text-stone-800" title="Hora en que se cargó su último pedido (solo hoy)">{f.horario ?? <span className="font-normal text-stone-300">—</span>}</span>
              <span className="tabular-nums text-stone-600">{fechaCorta(f.entrega)}</span>
              <span>
                {f.enCurso !== null ? <span className={`text-[12.5px] font-medium ${f.cursoPasado ? "text-[#8a6a05]" : "text-stone-500"}`} title={`Fecha de entrega de su pedido en curso${f.cursoPasado ? " (ya pasó y falta marcar la entrega)" : ""}: no hace falta llamarlo.${f.sinEntrega !== null ? ` Su última entrega fue hace ${f.sinEntrega} días.` : ""}`}>{f.enCurso}</span>
                  : f.sinEntrega === null ? <span className="rounded-full bg-crema-100 px-2.5 py-0.5 text-[12px] font-semibold text-stone-500" title="Todavía no se le entregó ningún pedido">Sin entregas</span>
                  : <span className={`inline-block min-w-[44px] rounded-full px-2.5 py-0.5 text-[14px] font-bold tabular-nums ${f.sinEntrega >= 30 ? "bg-rojo-50 text-rojo-700" : f.sinEntrega > 15 ? "bg-[#fdeedd] text-[#b4530a]" : f.sinEntrega > 7 ? "bg-[#fdf8e3] text-[#8a6a05]" : "bg-verde-50 text-verde-800"}`}>{f.sinEntrega === 0 ? "Hoy" : f.sinEntrega}</span>}
              </span>
              <span className="flex flex-col items-center leading-tight text-[12.5px]" title="Lo que pidió en su último pedido">
                {f.paq === null ? <span className="text-stone-300">—</span> : !f.paq && !f.pizzas ? <span className="text-stone-300">—</span> : <>
                  {!!f.paq && <span><b className="tabular-nums">{num(f.paq)}</b> {f.paq === 1 ? "paquete" : "paquetes"}</span>}
                  {!!f.pizzas && <span><b className="tabular-nums">{num(f.pizzas)}</b> {f.pizzas === 1 ? "pizza" : "pizzas"}</span>}
                </>}
              </span>
              <span className="tabular-nums" title="Monto del último pedido">{f.montoUltimo === null ? <span className="text-stone-300">—</span> : formatoPesos(f.montoUltimo)}</span>
              <span>
                {f.wa ? <a href={f.wa} target="_blank" rel="noreferrer" title={`Escribirle por WhatsApp${f.telefono ? ` · ${f.telefono}` : ""}`} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-verde-700 bg-white px-3 text-[12.5px] font-semibold text-verde-800 hover:bg-verde-700 hover:text-white">
                  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-current" aria-hidden><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5.3 14c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.3-.7-2.8-1.2-4.6-4-4.7-4.2-.1-.2-1.1-1.5-1.1-2.8s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 1.9c.1.2.1.4 0 .6l-.4.6c-.1.2-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.3 2.4 1.5.3.1.4.1.6-.1l.8-1c.2-.3.4-.2.6-.1l1.8.9c.3.1.5.2.5.3.1.2.1.8-.1 1.4Z" /></svg>
                  WhatsApp
                </a> : <span className="text-[12px] text-stone-300" title={f.telefono ? "El teléfono cargado no sirve para WhatsApp" : "No tiene teléfono cargado"}>{f.telefono ? "Teléfono no válido" : "Sin teléfono"}</span>}
              </span>
            </div>
          ))}
        </div>
      </div>
      <p className="text-[12px] text-stone-500">{lista.length} {lista.length === 1 ? unidad[0] : unidad[1]}. Tocá el título de una columna para ordenar; tocá un cliente para ver todo su historial de pedidos. La tabla empieza por los que hace más tiempo no reciben.</p>
    </div>
  );
}
