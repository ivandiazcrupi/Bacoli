import { enlaceUbicar } from "@/lib/ruta";
import { diasDeAtraso, partidaDe } from "@/lib/cobranza";
import type { FilaFactura, PuntoCliente } from "@/lib/facturas";
import type { FilaComprobante } from "./ListaComprobantes";

// Las filas de la hoja de comprobantes (la misma en Facturas, Remitos y en la cuenta de cada cliente).

/** Factura o nota de crédito que viene de ARCA. */
export function filaDeArca(f: FilaFactura, puntos: PuntoCliente[]): FilaComprobante {
  const cubierta = !f.esNc && f.aplicado > 0 && f.saldo <= 0.01;
  return {
    id: f.id, clienteId: f.clienteId ?? "", cliente: f.cliente ?? f.razonSocial ?? "—", tipo: "FACTURA", numero: f.esNc ? `NC ${f.numero}` : `F-${f.numero}`, cargado: f.fecha, fecha: f.fecha, entrega: f.entrega, anulaManual: f.anulaTexto && f.anulaTipo ? { tipo: f.anulaTipo, texto: f.anulaTexto, motivo: f.anulaMotivo } : null,
    entregado: true, bruto: f.total, nc: f.aplicado, cubierta, anulado: null, ncTexto: f.creditos.map((c) => `NC ${c.ncNumero}`).join(" · "), monto: f.esNc ? 0 : f.saldo, vence: "", atraso: 0, pagada: f.pagada, medio: f.medio, obs: f.observacion ?? "",
    razon: f.razonSocial ?? "", arca: true, esNc: f.esNc, cuit: f.cuit, saldo: f.saldo, sucursal: f.sucursal, puntoId: f.puntoId, puntos,
    avisoPago: f.avisoPago, pedidoCancelado: f.pedidoCancelado, aviso: f.problemas.join(" · "), sinPedido: !f.esNc && !f.pedidoId, pedidoId: f.pedidoId, ubicar: f.ubicar, aplicaciones: f.aplicaciones.map((a) => ({ id: a.id, facturaNumero: a.facturaNumero, monto: a.monto, motivo: a.motivo })), ncMotivos: f.creditos.filter((c) => c.motivo).map((c) => `NC ${c.ncNumero}: ${c.motivo}`).join(" · "),
  };
}

type PedidoConPartida = Parameters<typeof partidaDe>[0] & { id: string; estado: string; obsCobro: string | null; pagoAvisadoPor?: string | null };

/** Remito de un pedido (pendiente, entregado, anulado o no entregado). */
export function filaDeRemito(p: PedidoConPartida & { punto?: { barrio: string; razonSocial?: string | null } | null }, cliente: { id: string; nombre: string; razonSocial?: string | null; condicionPago: Parameters<typeof partidaDe>[1] }, hoyStr: string): FilaComprobante {
  const x = partidaDe(p, cliente.condicionPago);
  return {
    id: p.id, clienteId: cliente.id, cliente: cliente.nombre, tipo: "REMITO", numero: x.numero, cargado: p.remitoEmitidoEn ? new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" }).format(p.remitoEmitidoEn) : x.cargado, fecha: x.fecha, entrega: x.entregado ? x.fecha : null,
    entregado: x.entregado, bruto: x.bruto, nc: x.nc, cubierta: x.cubierta, anulado: p.estado === "CANCELADO" ? "Anulado" : p.estado === "NO_ENTREGADO" ? "No entregado" : null, ncTexto: x.ncNumeros.map((n) => `NC ${n}`).join(" · "), monto: x.monto, vence: x.vence, atraso: x.entregado ? diasDeAtraso(x.vence, hoyStr) : 0, pagada: x.pagada, medio: x.medio, obs: p.obsCobro ?? "",
    avisoPago: x.pagada ? null : p.pagoAvisadoPor ?? null, razon: p.punto?.razonSocial || cliente.razonSocial || "", sucursal: p.punto?.barrio ?? null, ubicar: enlaceUbicar(p),
  };
}
