import Link from "next/link";
import { Cabecera } from "@/components/Cabecera";
import { cabeceraTabla } from "@/components/campos";
import { importeVigente } from "@/lib/cuenta";
import { db } from "@/lib/db";
import { aFecha, deFecha, diaMes, esFechaValida, diasDeSemana, finDeSemana, hoy, inicioSemana, nombreDia, sumarDias, semanaDeTrabajo } from "@/lib/fechas";
import { formatoPesos } from "@/lib/numeros";
import { bultosDe, num, TOPE_COSTO_POR_PIZZA, totalUnidades, unidadesParaCosto, unidadesPorSabor } from "@/lib/ruta";
import { exigirOficina } from "@/lib/session";
import { vendedoresDesbloqueado } from "@/lib/claveVendedores";
import { ProduccionCelda } from "./ProduccionCelda";
import { DesbloquearTotales, OcultarTotales } from "./TotalFacturacion";
import { CONTENEDOR_PEDIDOS, EncabezadoPedidos } from "../Encabezado";

// SEMANA: cada día con lo que tiene asignado. Al entrar a un día se arma su hoja de ruta (qué vehículos salen y qué lleva cada uno).
export default async function Semana({ searchParams }: { searchParams: Promise<{ semana?: string }> }) {
  const usuario = await exigirOficina();
  const { semana } = await searchParams;
  const inicio = semana && esFechaValida(semana) ? inicioSemana(semana) : semanaDeTrabajo();
  const fin = finDeSemana(inicio);
  const esta = semanaDeTrabajo();
  const verTotales = await vendedoresDesbloqueado();

  const [pedidos, salidas, cerrados, empresa, sinDia, estimadas] = await Promise.all([
    db.pedido.findMany({ where: { estado: { not: "CANCELADO" }, origen: { not: "COBRANZA" }, fechaEntrega: { gte: aFecha(inicio), lte: aFecha(fin) } }, include: { items: true } }),
    db.salida.findMany({ where: { fecha: { gte: aFecha(inicio), lte: aFecha(fin) } }, include: { vehiculo: true }, orderBy: { orden: "asc" } }),
    db.diaCerrado.findMany({ where: { fecha: { gte: aFecha(inicio), lte: aFecha(fin) } } }),
    db.empresa.findUnique({ where: { id: "principal" }, select: { costoLogisticoUnidad: true } }),
    // Lo que todavía espera día en la hoja PEDIDOS (cualquier semana): para ver cómo viene lo que falta ubicar.
    db.pedido.findMany({ where: { estado: "PENDIENTE", fechaEntrega: null, origen: { not: "COBRANZA" } }, include: { items: true } }),
    db.produccionEstimada.findMany({ where: { fecha: { gte: aFecha(inicio), lte: aFecha(fin) } } }),
  ]);
  const estimadaDe = new Map(estimadas.map((e) => [deFecha(e.fecha), e.unidades]));
  const esperando = {
    pedidos: sinDia.length,
    paquetes: sinDia.reduce((s, p) => s + bultosDe(p.items), 0),
    unidades: sinDia.reduce((s, p) => s + totalUnidades(unidadesPorSabor(p.items)), 0),
    monto: sinDia.reduce((s, p) => s + importeVigente(p.items, Number(p.ivaPct), "PENDIENTE", p.webTotal), 0),
  };
  const tope = Number(empresa?.costoLogisticoUnidad ?? TOPE_COSTO_POR_PIZZA);
  // Costo logístico por unidad: lo que cuestan las camionetas con pedidos ÷ las unidades que llevan (pizzas, prepizzas y focaccias). Null si falta cargar algún costo o no hay camionetas.
  const unidadesCosto = (ps: typeof pedidos) => ps.reduce((t, p) => t + unidadesParaCosto(p.items), 0);
  const costoDe = (fs: string[]) => {
    const sas = salidas.filter((sa) => fs.includes(deFecha(sa.fecha)) && pedidos.some((p) => p.salidaId === sa.id));
    const u = unidadesCosto(pedidos.filter((p) => p.salidaId && p.fechaEntrega && fs.includes(deFecha(p.fechaEntrega))));
    const costo = sas.reduce((t, sa) => t + Number(sa.costoLogistica ?? 0), 0);
    return { costo, completo: sas.length > 0 && sas.every((sa) => sa.costoLogistica !== null), porUnidad: sas.length > 0 && u > 0 && sas.every((sa) => sa.costoLogistica !== null) ? costo / u : null };
  };
  const cerradosSet = new Set(cerrados.map((d) => deFecha(d.fecha)));
  const fechas = diasDeSemana(inicio); // MAR a SÁB y LUN: el domingo no se reparte

  // Totales de la semana (los mismos cálculos que cada día, sumados).
  const todos = pedidos.filter((p) => p.fechaEntrega && fechas.includes(deFecha(p.fechaEntrega)));
  const total = {
    pedidos: todos.length,
    paquetes: todos.reduce((s, p) => s + bultosDe(p.items), 0),
    unidades: todos.reduce((s, p) => s + totalUnidades(unidadesPorSabor(p.items)), 0),
    monto: todos.reduce((s, p) => s + importeVigente(p.items, Number(p.ivaPct), p.estado === "ENTREGADO" ? "ENTREGADO" : "PENDIENTE", p.webTotal), 0),
    entregados: todos.filter((p) => p.estado === "ENTREGADO").length,
    vehiculos: fechas.reduce((s, f) => s + salidas.filter((x) => deFecha(x.fecha) === f).length, 0),
  };

  const costoSemana = costoDe(fechas);
  const estimadaSemana = estimadas.length === 0 ? null : estimadas.reduce((t, e) => t + e.unidades, 0);
  const diferencia = total.unidades - (estimadaSemana ?? 0); // vendido − estimado: − = se vendió menos de lo estimado, + = más
  const COLUMNAS = "lg:grid-cols-[12rem_1fr_1fr_1fr_1.2fr_1fr_1fr_1fr_1fr_1fr_7rem]";

  return (
    <>
      <Cabecera usuario={usuario} />
      <main className={CONTENEDOR_PEDIDOS}>
        <EncabezadoPedidos activa="semana" fechaRuta={esta === inicio ? undefined : inicio} />

        <nav className="flex flex-wrap items-center justify-center gap-2 text-sm" aria-label="Semana">
          <Link href={`/pedidos/semana?semana=${sumarDias(inicio, -7)}`} className="rounded-md border border-stone-400 bg-white px-3 py-2 shadow-sm hover:border-verde-700" aria-label="Semana anterior">←</Link>
          <span className="min-w-40 rounded-md border border-stone-300 bg-white px-5 py-2 text-center text-sm font-bold uppercase tracking-wide text-stone-800">Semana {diaMes(inicio)}</span>
          <Link href={`/pedidos/semana?semana=${sumarDias(inicio, 7)}`} className="rounded-md border border-stone-400 bg-white px-3 py-2 shadow-sm hover:border-verde-700" aria-label="Semana siguiente">→</Link>
          {inicio !== esta && <Link href="/pedidos/semana" className="rounded-md border border-stone-400 bg-white px-3 py-2 shadow-sm hover:border-verde-700">Esta semana</Link>}
        </nav>

        {/* CELULAR: una tarjeta por día, con lo importante grande y el resto en una grilla chica. */}
        <div className="space-y-3 lg:hidden">
          {fechas.map((f) => {
            const delDia = pedidos.filter((p) => p.fechaEntrega && deFecha(p.fechaEntrega) === f);
            const vehiculos = salidas.filter((x) => deFecha(x.fecha) === f).length;
            const paquetes = delDia.reduce((s, p) => s + bultosDe(p.items), 0);
            const unidades = delDia.reduce((s, p) => s + totalUnidades(unidadesPorSabor(p.items)), 0);
            const monto = delDia.reduce((s, p) => s + importeVigente(p.items, Number(p.ivaPct), p.estado === "ENTREGADO" ? "ENTREGADO" : "PENDIENTE", p.webTotal), 0);
            const entregados = delDia.filter((p) => p.estado === "ENTREGADO").length;
            const cd = costoDe([f]);
            const esHoy = f === hoy();
            return (
              <div key={f} className={`overflow-hidden rounded-xl border border-stone-300 ${esHoy ? "bg-crema-50 shadow-[inset_4px_0_0_0_#026433]" : "bg-white"}`}>
                <Link href={`/pedidos/dia/${f}`} className="flex items-center justify-between gap-2 px-4 py-3 active:bg-crema-100">
                  <span className="text-lg font-bold">{nombreDia(f)} <span className="font-medium text-stone-600">{diaMes(f)}</span>{esHoy && <span className="ml-1.5 rounded bg-verde-700 px-1.5 py-0.5 align-middle text-[10px] font-semibold uppercase text-white">hoy</span>}{cerradosSet.has(f) && <span className="ml-1.5 rounded bg-stone-800 px-1.5 py-0.5 align-middle text-[10px] font-semibold uppercase text-white">Cerrado</span>}</span>
                  <span className="shrink-0 rounded-md bg-verde-700 px-3 py-1.5 text-sm font-semibold text-white">Abrir ›</span>
                </Link>
                <div className="grid grid-cols-3 border-t border-stone-200 text-center">
                  {[["Pedidos", String(delDia.length)], ["Paquetes", num(paquetes)], ["Unidades", String(unidades)]].map(([t, v]) => (
                    <div key={t} className="py-2.5"><div className="text-xl font-bold tabular-nums">{v}</div><div className="text-[11px] uppercase tracking-wide text-stone-500">{t}</div></div>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-x-4 gap-y-2 border-t border-stone-200 px-4 py-3 text-sm">
                  <div className="flex justify-between"><span className="text-stone-500">Facturación</span><b className="tabular-nums">{delDia.length === 0 ? "—" : formatoPesos(monto)}</b></div>
                  <div className="flex justify-between"><span className="text-stone-500">Entregas</span><b className="tabular-nums">{delDia.length === 0 ? "—" : `${entregados} de ${delDia.length}`}</b></div>
                  <div className="flex justify-between"><span className="text-stone-500">Vehículos</span><b className="tabular-nums">{vehiculos}</b></div>
                  <div className="flex justify-between"><span className="text-stone-500">Costo total</span><b className="tabular-nums">{cd.completo ? formatoPesos(cd.costo) : "—"}</b></div>
                  <div className="col-span-2 flex justify-between"><span className="text-stone-500">Costo por unidad</span><b className={`tabular-nums ${cd.porUnidad === null ? "text-stone-400" : cd.porUnidad > tope ? "text-rojo-700" : "text-verde-700"}`}>{cd.porUnidad === null ? "—" : `${formatoPesos(cd.porUnidad)} / un.`}</b></div>
                </div>
                <div className="flex items-center justify-between gap-3 border-t border-stone-200 bg-stone-50 px-4 py-2.5 text-sm">
                  <span className="text-stone-600">Producción para este día<span className="block text-[11px] text-stone-400">se hace el día anterior</span></span>
                  <ProduccionCelda fecha={f} valor={estimadaDe.get(f) ?? null} />
                </div>
              </div>
            );
          })}
          <Link href="/pedidos" className="block rounded-xl border border-dashed border-[#d9a406] bg-[#fdf8e3] px-4 py-3 active:bg-[#fbf1c6]">
            <div className="flex items-center justify-between"><span className="text-base font-bold">Sin día <span className="font-medium text-[#8a6a05]">· en Pedidos</span></span><span className="text-sm font-semibold text-verde-800">Abrir ›</span></div>
            <div className="mt-1.5 text-sm text-stone-700"><b>{esperando.pedidos}</b> pedidos · <b>{num(esperando.paquetes)}</b> paq. · <b>{esperando.unidades}</b> unid.{esperando.pedidos > 0 && <> · <b>{formatoPesos(esperando.monto)}</b></>}</div>
          </Link>
          <div className="rounded-xl border-2 border-stone-400 bg-crema-100 px-4 py-3">
            <div className="text-base font-bold uppercase tracking-wide">Total semana</div>
            {verTotales ? (
              <>
                <div className="mt-2 grid grid-cols-3 text-center">
                  {[["Pedidos", String(total.pedidos)], ["Paquetes", num(total.paquetes)], ["Unidades", String(total.unidades)]].map(([t, v]) => (
                    <div key={t}><div className="text-xl font-bold tabular-nums">{v}</div><div className="text-[11px] uppercase tracking-wide text-stone-500">{t}</div></div>
                  ))}
                </div>
                <div className="mt-3 space-y-1.5 text-sm">
                  <div className="flex justify-between"><span className="text-stone-600">Facturación</span><b className="tabular-nums">{total.pedidos === 0 ? "—" : formatoPesos(total.monto)}</b></div>
                  <div className="flex justify-between"><span className="text-stone-600">Entregas</span><b className="tabular-nums">{total.pedidos === 0 ? "—" : `${total.entregados} de ${total.pedidos}`}</b></div>
                  <div className="flex justify-between"><span className="text-stone-600">Vehículos</span><b className="tabular-nums">{total.vehiculos}</b></div>
                  <div className="flex justify-between"><span className="text-stone-600">Costo total</span><b className="tabular-nums">{costoSemana.completo ? formatoPesos(costoSemana.costo) : "—"}</b></div>
                  <div className="flex justify-between"><span className="text-stone-600">Costo por unidad</span><b className={`tabular-nums ${costoSemana.porUnidad === null ? "text-stone-400" : costoSemana.porUnidad > tope ? "text-rojo-700" : "text-verde-700"}`}>{costoSemana.porUnidad === null ? "—" : `${formatoPesos(costoSemana.porUnidad)} / un.`}</b></div>
                  <div className="flex justify-between border-t border-stone-300 pt-1.5"><span className="text-stone-600">Producción estimada</span><b className="tabular-nums">{estimadaSemana ?? "—"}</b></div>
                  <div className="flex justify-between"><span className="text-stone-600">Vendido (unidades)</span><b className="tabular-nums">{total.unidades}</b></div>
                  <div className="flex justify-between"><span className="text-stone-600">Diferencia</span><b className={`tabular-nums ${estimadaSemana === null ? "text-stone-400" : diferencia < 0 ? "text-rojo-700" : "text-verde-700"}`}>{estimadaSemana === null ? "—" : `${diferencia > 0 ? "+" : ""}${diferencia}`}</b></div>
                </div>
                <div className="mt-2 text-right"><OcultarTotales /></div>
              </>
            ) : (
              <div className="mt-2"><DesbloquearTotales /></div>
            )}
          </div>
        </div>

        <div className="hidden overflow-hidden rounded-xl border border-stone-300 bg-white shadow-sm lg:block">
          <div className={`hidden gap-x-4 px-5 py-3 text-center lg:grid ${cabeceraTabla} ${COLUMNAS}`}>
            <span>Día</span><span>Pedidos</span><span>Paquetes</span><span>Unidades</span><span title="Lo que se produce para entregar ese día (se hace el día anterior)" className="leading-tight">Producción para este día<span className="block text-[9px] font-normal normal-case tracking-normal text-stone-400">se hace el día anterior</span></span><span>Facturación</span><span>Costo logístico</span><span>Costo total</span><span>Entregas</span><span>Vehículos</span><span />
          </div>
          {fechas.map((f) => {
            const delDia = pedidos.filter((p) => p.fechaEntrega && deFecha(p.fechaEntrega) === f);
            const vehiculos = salidas.filter((s) => deFecha(s.fecha) === f).length;
            const paquetes = delDia.reduce((s, p) => s + bultosDe(p.items), 0);
            const unidades = delDia.reduce((s, p) => s + totalUnidades(unidadesPorSabor(p.items)), 0);
            const monto = delDia.reduce((s, p) => s + importeVigente(p.items, Number(p.ivaPct), p.estado === "ENTREGADO" ? "ENTREGADO" : "PENDIENTE", p.webTotal), 0);
            const entregados = delDia.filter((p) => p.estado === "ENTREGADO").length;
            const costoDia = costoDe([f]);
            const costoD = costoDia.porUnidad;
            const esHoy = f === hoy();
            const vacio = delDia.length === 0;
            return (
              <Link
                key={f}
                href={`/pedidos/dia/${f}`}
                className={`grid items-center gap-x-4 gap-y-1 border-t border-stone-300 px-5 py-5 text-center text-[15px] first:border-t-0 hover:bg-crema-100 ${COLUMNAS} ${esHoy ? "bg-crema-50 shadow-[inset_4px_0_0_0_#026433]" : "bg-white"}`}
              >
                <span className="text-base font-bold">{nombreDia(f)} <span className="font-medium text-stone-600">{diaMes(f)}</span>{esHoy && <span className="ml-1 text-xs font-semibold text-verde-800">hoy</span>}</span>
                <span className="tabular-nums"><span className="text-xs text-stone-500 lg:hidden">Pedidos: </span>{delDia.length}</span>
                <span className="tabular-nums"><span className="text-xs text-stone-500 lg:hidden">Paquetes: </span>{num(paquetes)}</span>
                <span className="tabular-nums"><span className="text-xs text-stone-500 lg:hidden">Unidades: </span>{unidades}</span>
                <ProduccionCelda fecha={f} valor={estimadaDe.get(f) ?? null} />
                <span className="font-semibold tabular-nums"><span className="text-xs font-normal text-stone-500 lg:hidden">Facturación: </span>{vacio ? "—" : formatoPesos(monto)}</span>
                <span className={`font-semibold tabular-nums ${costoD === null ? "text-stone-400" : costoD > tope ? "text-rojo-700" : "text-verde-700"}`}><span className="text-xs font-normal text-stone-500 lg:hidden">Costo logístico: </span>{costoD === null ? "—" : <>{formatoPesos(costoD)}<span className="ml-1 text-[11px] font-normal text-stone-500">/ un.</span></>}</span>
                <span className="font-semibold tabular-nums"><span className="text-xs font-normal text-stone-500 lg:hidden">Costo total: </span>{costoDia.completo ? formatoPesos(costoDia.costo) : "—"}</span>
                <span className="tabular-nums"><span className="text-xs text-stone-500 lg:hidden">Entregas: </span>{vacio ? "—" : `${entregados} de ${delDia.length}`}</span>
                <span className="tabular-nums"><span className="text-xs text-stone-500 lg:hidden">Vehículos: </span>{vehiculos}</span>
                <span className="flex items-center justify-center gap-1.5 text-sm font-semibold text-verde-800">
                  {cerradosSet.has(f) && <span className="rounded bg-stone-800 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-white">Cerrado</span>}
                  Abrir ›
                </span>
              </Link>
            );
          })}
          <Link href="/pedidos" className={`relative grid items-center gap-x-4 gap-y-1 border-t border-stone-300 bg-[#fdf8e3] px-5 py-5 text-center text-[15px] hover:bg-[#fbf1c6] ${COLUMNAS}`} title="Pedidos cargados que todavía no tienen día asignado (esperan en la hoja PEDIDOS)">
            <span aria-hidden className="absolute inset-y-0 left-0 w-1 bg-[#d9a406]" />
            <span className="text-base font-bold">Sin día <span className="font-medium text-[#8a6a05]">· en Pedidos</span></span>
            <span className="tabular-nums"><span className="text-xs text-stone-500 lg:hidden">Pedidos: </span>{esperando.pedidos}</span>
            <span className="tabular-nums"><span className="text-xs text-stone-500 lg:hidden">Paquetes: </span>{num(esperando.paquetes)}</span>
            <span className="tabular-nums"><span className="text-xs text-stone-500 lg:hidden">Unidades: </span>{esperando.unidades}</span>
            <span className="text-stone-300">—</span>
            <span className="font-semibold tabular-nums"><span className="text-xs font-normal text-stone-500 lg:hidden">Facturación: </span>{esperando.pedidos === 0 ? "—" : formatoPesos(esperando.monto)}</span>
            <span className="text-stone-300">—</span>
            <span className="text-stone-300">—</span>
            <span className="text-sm font-semibold text-[#8a6a05]">Falta ubicar</span>
            <span className="text-stone-400">—</span>
            <span className="flex items-center justify-center text-sm font-semibold text-verde-800">Abrir ›</span>
          </Link>
          <div className={`grid items-center gap-x-4 gap-y-1 border-t-2 border-stone-400 bg-crema-100 px-5 py-5 text-center text-[15px] ${COLUMNAS}`}>
            <span className="text-base font-bold uppercase tracking-wide">Total semana</span>
            {verTotales ? (
              <>
                <span className="font-bold tabular-nums"><span className="text-xs font-normal text-stone-500 lg:hidden">Pedidos: </span>{total.pedidos}</span>
                <span className="font-bold tabular-nums"><span className="text-xs font-normal text-stone-500 lg:hidden">Paquetes: </span>{num(total.paquetes)}</span>
                <span className="font-bold tabular-nums"><span className="text-xs font-normal text-stone-500 lg:hidden">Unidades: </span>{total.unidades}</span>
                <span className="font-bold tabular-nums"><span className="text-xs font-normal text-stone-500 lg:hidden">Producción para este día: </span>{estimadaSemana === null ? "—" : estimadaSemana}</span>
                <span className="font-bold tabular-nums"><span className="text-xs font-normal text-stone-500 lg:hidden">Facturación: </span>{total.pedidos === 0 ? "—" : formatoPesos(total.monto)}</span>
                <span className={`font-bold tabular-nums ${costoSemana.porUnidad === null ? "text-stone-400" : costoSemana.porUnidad > tope ? "text-rojo-700" : "text-verde-700"}`}><span className="text-xs font-normal text-stone-500 lg:hidden">Costo logístico: </span>{costoSemana.porUnidad === null ? "—" : <>{formatoPesos(costoSemana.porUnidad)}<span className="ml-1 text-[11px] font-normal text-stone-500">/ un.</span></>}</span>
                <span className="font-bold tabular-nums"><span className="text-xs font-normal text-stone-500 lg:hidden">Costo total: </span>{costoSemana.completo ? formatoPesos(costoSemana.costo) : "—"}</span>
                <span className="font-bold tabular-nums"><span className="text-xs font-normal text-stone-500 lg:hidden">Entregas: </span>{total.pedidos === 0 ? "—" : `${total.entregados} de ${total.pedidos}`}</span>
                <span className="font-bold tabular-nums"><span className="text-xs font-normal text-stone-500 lg:hidden">Vehículos: </span>{total.vehiculos}</span>
                <OcultarTotales />
              </>
            ) : (
              <span className="lg:col-span-10"><DesbloquearTotales /></span>
            )}
          </div>
          {verTotales && (
            <div className="flex items-stretch justify-center gap-x-8 border-t-2 border-stone-400 bg-white px-5 py-5 text-center">
              <div className="w-56">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">Producción para estos días</div>
                <div className="mt-1 text-[22px] font-semibold tabular-nums text-stone-800">{estimadaSemana ?? "—"}</div>
                <div className="text-xs text-stone-400">unidades</div>
              </div>
              <div className="self-center pb-4 text-xs font-semibold uppercase text-stone-400" aria-hidden>vs</div>
              <div className="w-56">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">Vendido</div>
                <div className="mt-1 text-[22px] font-semibold tabular-nums text-stone-800">{total.unidades}</div>
                <div className="text-xs text-stone-400">unidades</div>
              </div>
              <div className="self-center pb-4 text-2xl font-light text-stone-400" aria-hidden>→</div>
              <div className={`w-56 rounded-md border px-3 py-1 ${estimadaSemana === null ? "border-stone-300 bg-stone-50" : diferencia < 0 ? "border-rojo-700/40 bg-rojo-50" : "border-verde-700/40 bg-verde-50"}`}>
                <div className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">Diferencia</div>
                <div className={`mt-1 text-[22px] font-semibold tabular-nums ${estimadaSemana === null ? "text-stone-400" : diferencia < 0 ? "text-rojo-700" : "text-verde-700"}`}>{estimadaSemana === null ? "—" : `${diferencia > 0 ? "+" : ""}${diferencia}`}</div>
                <div className="text-xs text-stone-500">{estimadaSemana === null ? "cargá la producción estimada" : diferencia < 0 ? "vendimos menos de lo estimado" : diferencia > 0 ? "vendimos más de lo estimado" : "justo"}</div>
              </div>
            </div>
          )}
        </div>
      </main>
    </>
  );
}
