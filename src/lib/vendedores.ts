import { desgloseIva } from "@/lib/cuenta";
import { db } from "@/lib/db";
import { sumarDias } from "@/lib/fechas";
import { formatoRemito } from "@/lib/remito";
import { bultosDe, UNIDADES_POR_PAQUETE } from "@/lib/ruta";
import { importeVigente } from "@/lib/cuenta";

const fechaAR = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });

/** Tope del % de comisión que se le puede dejar a un cliente (decisión del dueño: de 0 a 8%). */
export const MAX_COMISION_CLIENTE = 8;

export type Venta = { pedidoId: string; f: string; clienteId: string; cliente: string; vendedorId: string | null; paq: number; neto: number; pctCliente: number | null };

/**
 * Ventas de pedidos ENTREGADOS de clientes mayoristas entre dos fechas (desde incluida, hasta excluida), sin IVA, cada una con el
 * vendedor que tenía el cliente EN ESA FECHA (por el historial de cambios aprobados: un cambio de vendedor no mueve las ventas viejas).
 * Cada pedido cuenta en el día de entrega (o, si no tiene, el de carga), igual que en Gráficos.
 */
export async function ventasEntregadas(desde: string, hasta: string): Promise<Venta[]> {
  const d0 = new Date(`${desde}T00:00:00Z`), d1 = new Date(`${hasta}T00:00:00Z`);
  const c0 = new Date(`${desde}T03:00:00Z`), c1 = new Date(`${hasta}T03:00:00Z`); // creadoEn es un instante: el día argentino empieza a las 03:00 UTC
  const pedidos = await db.pedido.findMany({
    where: {
      estado: "ENTREGADO", origen: "MAYORISTA", clienteId: { not: null },
      OR: [{ fechaEntrega: { gte: d0, lt: d1 } }, { fechaEntrega: null, creadoEn: { gte: c0, lt: c1 } }],
    },
    include: { items: true, cliente: { select: { id: true, nombre: true, vendedorId: true, comisionVendedorPct: true } } },
  });
  const ids = [...new Set(pedidos.map((p) => p.clienteId!))];
  const cambios = await db.asignacionVendedor.findMany({ where: { clienteId: { in: ids }, estado: "APROBADA" }, orderBy: { resueltoEn: "asc" } });
  const porCliente = new Map<string, typeof cambios>();
  for (const c of cambios) porCliente.set(c.clienteId, [...(porCliente.get(c.clienteId) ?? []), c]);

  return pedidos.map((p) => {
    const f = p.fechaEntrega ? p.fechaEntrega.toISOString().slice(0, 10) : fechaAR(p.creadoEn);
    const base = desgloseIva(p.items, Number(p.ivaPct), p.estado).base;
    const fijo = p.webTotal != null ? Number(p.webTotal) : null; // comprobantes cargados directo valen su total
    const neto = fijo != null ? (Number(p.ivaPct) > 0 ? fijo / (1 + Number(p.ivaPct) / 100) : fijo) : base;
    return { pedidoId: p.id, f, clienteId: p.clienteId!, cliente: p.cliente!.nombre, vendedorId: vendedorEn(porCliente.get(p.clienteId!) ?? [], f, p.cliente!.vendedorId), paq: bultosDe(p.items), neto, pctCliente: p.cliente!.comisionVendedorPct != null ? Number(p.cliente!.comisionVendedorPct) : null };
  });
}

type Cambio = { vendedorId: string | null; anteriorId: string | null; resueltoEn: Date | null; desde?: string | null };

/** Vendedor que tenía un cliente en una fecha, según sus cambios aprobados (el vendedor actual si no hubo cambios). */
export function vendedorEn(cambios: Cambio[], f: string, actual: string | null): string | null {
  if (cambios.length === 0) return actual;
  const dia = (c: Cambio) => c.desde ?? fechaAR(c.resueltoEn!); // el día desde el que vale (si no se eligió, el de la aprobación)
  let vigente: string | null | undefined;
  for (const c of [...cambios].sort((a, b) => dia(a).localeCompare(dia(b)))) if (dia(c) <= f) vigente = c.vendedorId;
  return vigente !== undefined ? vigente : cambios[0].anteriorId; // antes del primer cambio: el que tenía entonces
}

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
export const nombreMes = (m: string) => `${MESES[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`;
export const mesSiguiente = (m: string) => sumarDias(`${m}-01`, 32).slice(0, 7);
export const mesAnterior = (m: string) => sumarDias(`${m}-01`, -1).slice(0, 7);
export const etiquetaMes = (m: string) => MESES[Number(m.slice(5)) - 1].slice(0, 3);

export type FilaVendedor = {
  id: string; f: string; cargado: string; entrega: string | null; clienteId: string; cliente: string; barrio: string;
  items: { cantidad: number; nombre: string }[]; neto: number; total: number; unidades: number;
  estado: "PENDIENTE" | "ENTREGADO" | "NO_ENTREGADO"; pagado: boolean; medio: string | null; aCuenta: boolean; comprobante: string | null; conFactura: boolean; vendedorId: string | null; avisadoPor: string | null;
  pctCliente: number | null; // % de comisión propio del cliente (null = el del vendedor)
};

/**
 * Todos los pedidos mayoristas (sin los cancelados) de un período, con su estado, entrega y pago: la "hoja" de cada vendedor.
 * Cada pedido cuenta para el vendedor que tenía el cliente ese día (igual que las comisiones). Período: desde incluida, hasta excluida.
 */
export async function filasDelPeriodo(desde: string, hasta: string): Promise<FilaVendedor[]> {
  const d0 = new Date(`${desde}T00:00:00Z`), d1 = new Date(`${hasta}T00:00:00Z`);
  const c0 = new Date(`${desde}T03:00:00Z`), c1 = new Date(`${hasta}T03:00:00Z`);
  const pedidos = await db.pedido.findMany({
    where: {
      estado: { in: ["PENDIENTE", "ENTREGADO", "NO_ENTREGADO"] }, origen: "MAYORISTA", clienteId: { not: null },
      OR: [{ fechaEntrega: { gte: d0, lt: d1 } }, { fechaEntrega: null, creadoEn: { gte: c0, lt: c1 } }],
    },
    include: { items: true, cliente: { select: { id: true, nombre: true, vendedorId: true, comisionVendedorPct: true } }, punto: { select: { barrio: true } } },
  });
  const ids = [...new Set(pedidos.map((p) => p.clienteId!))];
  const cambios = await db.asignacionVendedor.findMany({ where: { clienteId: { in: ids }, estado: "APROBADA" }, orderBy: { resueltoEn: "asc" } });
  const porCliente = new Map<string, typeof cambios>();
  for (const c of cambios) porCliente.set(c.clienteId, [...(porCliente.get(c.clienteId) ?? []), c]);

  return pedidos.map((p) => {
    const f = p.fechaEntrega ? p.fechaEntrega.toISOString().slice(0, 10) : fechaAR(p.creadoEn);
    const base = desgloseIva(p.items, Number(p.ivaPct), p.estado).base;
    const fijo = p.webTotal != null ? Number(p.webTotal) : null;
    const neto = fijo != null ? (Number(p.ivaPct) > 0 ? fijo / (1 + Number(p.ivaPct) / 100) : fijo) : base;
    return {
      id: p.id, f, cargado: fechaAR(p.creadoEn), entrega: p.fechaEntrega ? p.fechaEntrega.toISOString().slice(0, 10) : null,
      clienteId: p.clienteId!, cliente: p.cliente!.nombre, barrio: p.punto?.barrio ?? "",
      items: p.items.filter((i) => i.paquetesPor !== 0).map((i) => ({ cantidad: i.cantidad, nombre: i.nombre })),
      neto, total: importeVigente(p.items, Number(p.ivaPct), p.estado === "ENTREGADO" ? "ENTREGADO" : "PENDIENTE", p.webTotal),
      unidades: bultosDe(p.items) * UNIDADES_POR_PAQUETE,
      estado: p.estado as FilaVendedor["estado"], pagado: p.pagado, medio: p.medioCobro, aCuenta: p.cobro === "CUENTA_CORRIENTE",
      conFactura: p.conFactura,
      comprobante: p.conFactura ? p.numeroFactura : p.remitoNumero ? formatoRemito(p.remitoNumero) : null,
      vendedorId: vendedorEn(porCliente.get(p.clienteId!) ?? [], f, p.cliente!.vendedorId), avisadoPor: p.pagado ? null : p.pagoAvisadoPor,
      pctCliente: p.cliente!.comisionVendedorPct != null ? Number(p.cliente!.comisionVendedorPct) : null,
    };
  });
}

/** Resumen de un vendedor en un mes (lo vendido es lo ENTREGADO, sin IVA; por cobrar = entregado y sin pagar, con IVA). */
export function resumenDe(filas: FilaVendedor[], pct: number) {
  const ent = filas.filter((x) => x.estado === "ENTREGADO");
  const neto = ent.reduce((t, x) => t + x.neto, 0);
  return {
    neto, comision: ent.reduce((t, x) => t + (x.neto * (x.pctCliente ?? pct)) / 100, 0), pedidos: filas.length, entregados: ent.length,
    unidades: ent.reduce((t, x) => t + x.unidades, 0),
    porEntregar: filas.filter((x) => x.estado !== "ENTREGADO").length,
    porCobrar: ent.filter((x) => !x.pagado).reduce((t, x) => t + x.total, 0),
    sinPagar: ent.filter((x) => !x.pagado).length,
  };
}

/**
 * Letra de cada vendedor para marcar sus clientes en la lista (M = Miguel, S, A, D…). Si dos vendedores empiezan igual se usan
 * dos letras para que no se confundan. Los clientes de la fábrica (sin vendedor) no llevan letra.
 */
export function letrasDeVendedores(vs: { id: string; nombre: string }[]): Record<string, string> {
  const base = (n: string, largo: number) => n.normalize("NFD").replace(/[^A-Za-z]/g, "").slice(0, largo).toUpperCase() || "?";
  const cuenta = new Map<string, number>();
  for (const v of vs) cuenta.set(base(v.nombre, 1), (cuenta.get(base(v.nombre, 1)) ?? 0) + 1);
  return Object.fromEntries(vs.map((v) => [v.id, base(v.nombre, (cuenta.get(base(v.nombre, 1)) ?? 0) > 1 ? 2 : 1)]));
}

export type ComisionCliente = { clienteId: string; nombre: string; pedidos: number; unidades: number; neto: number; comision: number; pct: number };

/** Lo que cada cliente aportó a la comisión de un vendedor en el período (solo pedidos ENTREGADOS, sin IVA), de mayor a menor. */
export function comisionPorCliente(filas: FilaVendedor[], pct: number): ComisionCliente[] {
  const m = new Map<string, ComisionCliente>();
  for (const x of filas) {
    if (x.estado !== "ENTREGADO") continue;
    const c = m.get(x.clienteId) ?? { clienteId: x.clienteId, nombre: x.cliente, pedidos: 0, unidades: 0, neto: 0, comision: 0, pct: x.pctCliente ?? pct };
    c.pedidos += 1; c.unidades += x.unidades; c.neto += x.neto; c.comision = (c.neto * c.pct) / 100;
    m.set(x.clienteId, c);
  }
  return [...m.values()].sort((a, b) => b.neto - a.neto || a.nombre.localeCompare(b.nombre, "es"));
}
