import Link from "next/link";
import { Cabecera } from "@/components/Cabecera";
import { esGerente, vendedoresDesbloqueado } from "@/lib/claveVendedores";
import { db } from "@/lib/db";
import { esFechaValida, hoy } from "@/lib/fechas";
import { formatoPesos } from "@/lib/numeros";
import { exigirOficina } from "@/lib/session";
import { comisionPorCliente, filasDelPeriodo, letrasDeVendedores, mesAnterior, mesSiguiente, nombreMes, resumenDe } from "@/lib/vendedores";
import { num } from "@/lib/ruta";
import { CONTENEDOR_PEDIDOS } from "../../pedidos/Encabezado";
import { EncabezadoComercial } from "../EncabezadoComercial";
import { PantallaBloqueada } from "./Bloqueo";
import { CambiosRecientes } from "./CambiosRecientes";
import { BotonImportar, BotonSalir, CambiarClave } from "./Formularios";
import { TableroComisiones, type DatosVendedor } from "./TableroComisiones";

const nav = "flex h-9 items-center rounded-md border border-stone-300 bg-white px-3 text-sm font-semibold hover:border-stone-600";

// VENDEDORES: quién comisiona, cuánto vendió y cuánto le toca este mes. Se entra con la contraseña del apartado.
export default async function Vendedores({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const usuario = await exigirOficina();
  if (!(await vendedoresDesbloqueado())) return <PantallaBloqueada usuario={usuario} />;
  const { mes: mesParam } = await searchParams;
  const actual = hoy().slice(0, 7);
  const mes = mesParam && /^\d{4}-\d{2}$/.test(mesParam) && esFechaValida(`${mesParam}-01`) ? mesParam : actual;

  const [vendedores, filasMes, filasAnt, conComisionista] = await Promise.all([
    db.vendedor.findMany({ orderBy: [{ activo: "desc" }, { creadoEn: "asc" }], include: { _count: { select: { clientes: true } } } }),
    filasDelPeriodo(`${mes}-01`, `${mesSiguiente(mes)}-01`),
    filasDelPeriodo(`${mesAnterior(mes)}-01`, `${mes}-01`),
    db.cliente.findMany({ where: { comisionista: { not: null }, vendedorId: null }, select: { comisionista: true, comisionPct: true } }),
  ]);

  // Comisionistas que estaban escritos en las fichas de los clientes y todavía no son vendedores.
  const yaVendedor = new Set(vendedores.map((v) => v.nombre.trim().toLowerCase()));
  const grupos = new Map<string, { nombre: string; clientes: number; pct: number }>();
  for (const c of conComisionista) {
    const nombre = (c.comisionista ?? "").trim();
    if (!nombre || yaVendedor.has(nombre.toLowerCase())) continue;
    const g = grupos.get(nombre.toLowerCase()) ?? { nombre, clientes: 0, pct: 0 };
    g.clientes += 1; g.pct = Math.max(g.pct, Number(c.comisionPct ?? 0));
    grupos.set(nombre.toLowerCase(), g);
  }

  const letras = letrasDeVendedores(vendedores);
  const filas = vendedores.map((v) => {
    const pct = Number(v.comisionPct ?? 0);
    const propias = filasMes.filter((x) => x.vendedorId === v.id);
    const r = resumenDe(propias, pct);
    const antes = resumenDe(filasAnt.filter((x) => x.vendedorId === v.id), pct);
    return { v, pct, r, antes, propias };
  });
  const tot = {
    neto: filas.reduce((t, f) => t + f.r.neto, 0), comision: filas.reduce((t, f) => t + f.r.comision, 0),
    unidades: filas.reduce((t, f) => t + f.r.unidades, 0), pedidos: filas.reduce((t, f) => t + f.r.pedidos, 0), porCobrar: filas.reduce((t, f) => t + f.r.porCobrar, 0),
    netoAntes: filas.reduce((t, f) => t + f.antes.neto, 0),
  };
  const variacion = tot.netoAntes > 0 ? Math.round(((tot.neto - tot.netoAntes) / tot.netoAntes) * 100) : null;
  const datos: DatosVendedor[] = filas.map(({ v, pct, r, antes, propias }) => ({
    id: v.id, nombre: v.nombre, letra: letras[v.id], pct, activo: v.activo, clientes: v._count.clientes,
    neto: r.neto, comision: r.comision, unidades: r.unidades, pedidos: r.pedidos, entregados: r.entregados, porCobrar: r.porCobrar,
    netoAntes: antes.neto, porCliente: comisionPorCliente(propias, pct),
  }));
  // Lo entregado del mes que no es de ningún vendedor (clientes de la fábrica): sin comisión.
  const entFabrica = filasMes.filter((x) => x.vendedorId === null && x.estado === "ENTREGADO");
  const fabrica = { neto: entFabrica.reduce((t, x) => t + x.neto, 0), unidades: entFabrica.reduce((t, x) => t + x.unidades, 0), pedidos: entFabrica.length, clientes: new Set(entFabrica.map((x) => x.clienteId)).size };

  return (
    <>
      <Cabecera usuario={usuario} />
      <main className={`${CONTENEDOR_PEDIDOS} space-y-6`}>
        <EncabezadoComercial
          activa="vendedores"
          derecha={
            <>
              <nav className="flex items-center gap-2" aria-label="Mes">
                <Link href={`/comercial/vendedores?mes=${mesAnterior(mes)}`} className={nav} aria-label="Mes anterior">←</Link>
                <span className="min-w-40 text-center text-sm font-semibold capitalize text-stone-700">{nombreMes(mes)}</span>
                <Link href={`/comercial/vendedores?mes=${mesSiguiente(mes)}`} className={nav} aria-label="Mes siguiente">→</Link>
                {mes !== actual && <Link href="/comercial/vendedores" className={nav}>Este mes</Link>}
              </nav>
              <Link href="/comercial/vendedores/nuevo" className="ml-2 whitespace-nowrap rounded-lg bg-verde-700 px-4 py-3 text-sm font-bold uppercase tracking-wide text-white hover:bg-verde-800 sm:px-10">+ Nuevo vendedor</Link>
            </>
          }
        />

        {[...grupos.values()].map((g) => <BotonImportar key={g.nombre} comisionista={g.nombre} clientes={g.clientes} pct={g.pct ? String(g.pct).replace(".", ",") : ""} />)}

        {filas.length > 0 && (
          <section aria-label={`Resumen de ${nombreMes(mes)}`} className="flex flex-wrap items-center gap-x-8 gap-y-1 rounded-lg border border-stone-300 bg-white px-5 py-2.5 text-[13px] text-stone-500">
            <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-stone-500">{nombreMes(mes)}</span>
            {[
              ["Comisiones a pagar", formatoPesos(tot.comision)], ["Facturaron", formatoPesos(tot.neto)], ["Unidades", num(tot.unidades)], ["Pedidos", String(tot.pedidos)], ["Por cobrar", formatoPesos(tot.porCobrar)],
            ].map(([t, v]) => <span key={t}>{t} <b className="ml-1 font-semibold tabular-nums text-stone-800">{v}</b></span>)}
            {variacion !== null && <span className={`ml-auto font-semibold ${variacion >= 0 ? "text-verde-700" : "text-rojo-700"}`}>{variacion >= 0 ? "▲" : "▼"} {Math.abs(variacion)}% vs mes anterior</span>}
          </section>
        )}

        {filas.length > 0 ? (
          <TableroComisiones mes={mes} vendedores={datos} fabrica={fabrica} />
        ) : (
          <p className="rounded-xl border border-dashed border-stone-300 bg-white px-6 py-12 text-center text-stone-500">Todavía no hay vendedores. Con “+ Nuevo vendedor” cargás el primero.</p>
        )}

        <p className="text-[12px] leading-relaxed text-stone-500">Comisión = % de cada vendedor × lo facturado sin IVA en pedidos <b>entregados</b> de sus clientes mayoristas del mes. Cada venta cuenta para el vendedor que tenía al cliente el día de la entrega.</p>

        <CambiosRecientes />

        <div className="flex flex-wrap items-center justify-end gap-6 border-t border-stone-200 pt-4"><CambiarClave />{!(await esGerente()) && <BotonSalir />}</div>
      </main>
    </>
  );
}
