import Link from "next/link";
import { notFound } from "next/navigation";
import { Cabecera } from "@/components/Cabecera";
import { db } from "@/lib/db";
import { esFechaValida, hoy } from "@/lib/fechas";
import { formatoPesos } from "@/lib/numeros";
import { exigirOficina } from "@/lib/session";
import { filasDelPeriodo, mesAnterior, mesSiguiente, nombreMes, resumenDe } from "@/lib/vendedores";
import { CONTENEDOR_PEDIDOS } from "../../../pedidos/Encabezado";
import { ComisionesIva } from "../ComisionesIva";
import { TopClientes, type TopCliente } from "../TopClientes";
import { ClientesDelVendedor } from "../ClientesDelVendedor";
import { EncabezadoFicha } from "../EncabezadoFicha";
import { TablaPedidosVendedor } from "../TablaPedidosVendedor";

const nav = "flex h-9 items-center rounded-md border border-stone-300 bg-white px-3 text-sm font-semibold hover:border-stone-600";

// El detalle de un vendedor: lo que facturó y le toca este mes, sus clientes (para agregar y quitar) y sus pedidos.
export default async function FichaVendedor({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ mes?: string; unido?: string }> }) {
  const usuario = await exigirOficina();
  const { id } = await params;
  const { mes: mesParam, unido } = await searchParams;
  const actual = hoy().slice(0, 7);
  const mes = mesParam && /^\d{4}-\d{2}$/.test(mesParam) && esFechaValida(`${mesParam}-01`) ? mesParam : actual;
  const vendedor = await db.vendedor.findUnique({ where: { id } });
  if (!vendedor) notFound();
  const pct = Number(vendedor.comisionPct ?? 0);

  const [filasMes, suyos, otrosClientes, usuarios, vendedores] = await Promise.all([
    filasDelPeriodo(`${mes}-01`, `${mesSiguiente(mes)}-01`),
    db.cliente.findMany({ where: { vendedorId: id }, orderBy: { nombre: "asc" }, select: { id: true, nombre: true, activo: true, comisionVendedorPct: true } }),
    db.cliente.findMany({ where: { activo: true, OR: [{ vendedorId: null }, { vendedorId: { not: id } }] }, orderBy: { nombre: "asc" }, select: { id: true, nombre: true, vendedorId: true } }),
    db.usuario.findMany({ where: { rol: "VENDEDOR", activo: true, OR: [{ vendedor: null }, { vendedor: { id } }] }, select: { id: true, nombre: true }, orderBy: { nombre: "asc" } }),
    db.vendedor.findMany({ select: { id: true, nombre: true }, orderBy: { nombre: "asc" } }),
  ]);
  const nombreDe = new Map(vendedores.map((v) => [v.id, v.nombre]));
  const propias = filasMes.filter((x) => x.vendedorId === id);
  const r = resumenDe(propias, pct);

  const porCliente = new Map<string, { pedidos: number; neto: number }>();
  for (const x of propias) {
    if (x.estado !== "ENTREGADO") continue;
    const c = porCliente.get(x.clienteId) ?? { pedidos: 0, neto: 0 };
    c.pedidos += 1; c.neto += x.neto; porCliente.set(x.clienteId, c);
  }
  const topClientes = new Map<string, TopCliente>();
  for (const x of propias) {
    if (x.estado !== "ENTREGADO") continue;
    const c = topClientes.get(x.clienteId) ?? { clienteId: x.clienteId, nombre: x.cliente, pedidos: 0, neto: 0, total: 0 };
    c.pedidos += 1; c.neto += x.neto; c.total += x.total; topClientes.set(x.clienteId, c);
  }
  const totalConIva = propias.filter((x) => x.estado === "ENTREGADO").reduce((t, x) => t + x.total, 0);
  const clientes = suyos
    .map((c) => { const d = porCliente.get(c.id); const neto = d?.neto ?? 0; const propio = c.comisionVendedorPct != null ? Number(c.comisionVendedorPct) : null; return { id: c.id, nombre: c.nombre, activo: c.activo, pedidos: d?.pedidos ?? 0, neto, pct: propio, comision: (neto * (propio ?? pct)) / 100 }; })
    .sort((a, b) => b.neto - a.neto || a.nombre.localeCompare(b.nombre, "es"));
  // Clientes agrupados por el % con el que comisionan (el propio del cliente o, si no tiene, el del vendedor).
  const grupos = new Map<number, { pct: number; clientes: typeof clientes }>();
  for (const c of clientes) {
    if (!c.activo) continue;
    const p = c.pct ?? pct;
    const g = grupos.get(p) ?? { pct: p, clientes: [] };
    g.clientes.push(c); grupos.set(p, g);
  }
  const porPct = [...grupos.values()].sort((a, b) => b.pct - a.pct);
  const candidatos = otrosClientes.map((c) => ({ id: c.id, nombre: c.nombre, de: c.vendedorId ? nombreDe.get(c.vendedorId) ?? null : null }));
  const desdeInicial = `${mes}-01` > hoy() ? hoy() : `${mes}-01`;

  const numeros: [string, string, string][] = [
    ["Facturó", formatoPesos(r.neto), "pedidos entregados, sin IVA"],
    ["Comisión", formatoPesos(r.comision), porPct.length > 1 ? "según el % de cada cliente" : pct ? `${String(pct).replace(".", ",")}% de lo que facturó` : "falta cargar el %"],
    ["Pedidos", `${r.entregados}`, r.porEntregar ? `${r.porEntregar} por entregar` : "todos entregados"],
    ["Por cobrar", formatoPesos(r.porCobrar), `${r.sinPagar} ${r.sinPagar === 1 ? "pedido" : "pedidos"} sin pagar`],
  ];

  return (
    <>
      <Cabecera usuario={usuario} />
      <main className={`${CONTENEDOR_PEDIDOS} space-y-6`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link href={`/comercial/vendedores?mes=${mes}`} className="text-sm font-semibold text-stone-500 hover:underline">‹ Vendedores</Link>
          <nav className="flex items-center gap-2" aria-label="Mes">
            <Link href={`/comercial/vendedores/${id}?mes=${mesAnterior(mes)}`} className={nav} aria-label="Mes anterior">←</Link>
            <span className="min-w-44 text-center text-sm font-semibold capitalize text-stone-700">{nombreMes(mes)}</span>
            <Link href={`/comercial/vendedores/${id}?mes=${mesSiguiente(mes)}`} className={nav} aria-label="Mes siguiente">→</Link>
            {mes !== actual && <Link href={`/comercial/vendedores/${id}`} className={nav}>Este mes</Link>}
          </nav>
        </div>

        {unido && <p className="rounded-lg border border-verde-700 bg-verde-50 px-4 py-3 text-sm font-medium text-verde-800">Listo: {unido.slice(0, 80)} se unió a {vendedor.nombre}.</p>}

        <EncabezadoFicha id={id} nombre={vendedor.nombre} pct={pct} usuarioId={vendedor.usuarioId ?? ""} activo={vendedor.activo} clientes={suyos.length} usuarios={usuarios} otros={vendedores.filter((v) => v.id !== id)} />

        <section aria-label="Resumen del mes" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {numeros.map(([t, v, d], i) => (
            <div key={t} className={`rounded-xl border border-stone-300 border-t-4 bg-white px-6 py-4 text-center ${["!border-t-verde-700", "!border-t-verde-800", "!border-t-stone-500", "!border-t-rojo-700"][i]}`}>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">{t}</p>
              <p className={`mt-1 text-2xl font-semibold tabular-nums ${i === 1 ? "text-verde-800" : i === 3 ? "text-rojo-700" : "text-stone-900"}`}>{v}</p>
              <p className="mt-0.5 text-[12px] text-stone-500">{d}</p>
            </div>
          ))}
        </section>

        <TopClientes titulo={`Los 10 mejores clientes de ${vendedor.nombre}`} clientes={[...topClientes.values()]} base={r.neto} />

        {porPct.length > 0 && (
          <section className="space-y-3">
            <h2 className="!border-0 text-lg font-semibold text-verde-800">Clientes por % de comisión <span className="text-[13px] font-normal text-stone-500">(el % de cada cliente se cambia en “Administrar sus clientes”)</span></h2>
            <div className="grid gap-3 md:grid-cols-2">
              {porPct.map((g) => {
                const fact = g.clientes.reduce((t, c) => t + c.neto, 0), com = g.clientes.reduce((t, c) => t + c.comision, 0);
                return (
                  <details key={g.pct} className="rounded-xl border border-stone-300 border-t-4 !border-t-verde-700 bg-white">
                    <summary className="cursor-pointer select-none px-5 py-3">
                      <span className="text-2xl font-semibold tabular-nums text-verde-800">{String(g.pct).replace(".", ",")}%</span>
                      <span className="ml-3 text-[14px] font-semibold text-stone-800">{g.clientes.length} {g.clientes.length === 1 ? "cliente" : "clientes"}</span>
                      <span className="ml-3 text-[13px] text-stone-500">Facturó {formatoPesos(fact)} · Comisión {formatoPesos(com)}</span>
                    </summary>
                    <ul className="max-h-64 divide-y divide-stone-100 overflow-y-auto border-t border-stone-200 px-5 text-[13px]">
                      {g.clientes.map((c) => (
                        <li key={c.id} className="flex items-center gap-3 py-1.5"><Link href={`/clientes/${c.id}`} className="min-w-0 flex-1 truncate hover:underline">{c.nombre}</Link><span className="tabular-nums text-stone-500">{c.neto > 0 ? formatoPesos(c.neto) : "—"}</span></li>
                      ))}
                    </ul>
                  </details>
                );
              })}
            </div>
          </section>
        )}

        <ComisionesIva pct={pct} neto={r.neto} total={totalConIva} comisionSin={r.comision} comisionCon={propias.filter((x) => x.estado === "ENTREGADO").reduce((t, x) => t + (x.total * (x.pctCliente ?? pct)) / 100, 0)} />

        <details className="group rounded-xl border border-stone-300 bg-white">
          <summary className="cursor-pointer select-none px-6 py-4 text-[15px] font-semibold text-stone-700 hover:text-stone-900">Administrar sus clientes ({suyos.length}) · agregar y quitar</summary>
          <div className="border-t border-stone-200 p-5">
            <ClientesDelVendedor pctVendedor={pct} vendedorId={id} nombre={vendedor.nombre} activo={vendedor.activo} desdeInicial={desdeInicial} clientes={clientes} candidatos={candidatos} />
          </div>
        </details>

        <details className="rounded-xl border border-stone-300 bg-white">
          <summary className="cursor-pointer select-none px-6 py-4 text-[15px] font-semibold text-stone-700 hover:text-stone-900">Pedidos de {nombreMes(mes)} ({propias.length})</summary>
          <div className="border-t border-stone-200 p-2"><TablaPedidosVendedor filas={propias} pct={pct} comision modo="oficina" /></div>
        </details>

      </main>
    </>
  );
}
