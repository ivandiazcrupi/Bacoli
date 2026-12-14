import Link from "next/link";
import { Cabecera } from "@/components/Cabecera";
import { db } from "@/lib/db";
import { deFecha, finDeSemana, hoy, inicioSemana } from "@/lib/fechas";
import { titulo } from "@/lib/mayusculas";
import { importeVigente } from "@/lib/cuenta";
import { paquetesYPizzas } from "@/lib/ruta";
import { exigirOficina } from "@/lib/session";
import { enlaceWhatsApp } from "@/lib/telefonos";
import { CONTENEDOR_PEDIDOS } from "../pedidos/Encabezado";
import { EncabezadoComercial } from "./EncabezadoComercial";
import { Tablero, type FilaCliente } from "./Tablero";

const dias = (a: string, b: string) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000);
const fechaAR = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }); // AAAA-MM-DD

// COMERCIAL: tablero general de clientes. Lo que cuenta es la ENTREGA: "sin entrega" = días desde la última vez que se le entregó
// (no desde que pidió), porque a un cliente que recibió hace 7 días no hay que llamarlo aunque haya pedido hace 30.
// Todo sale de los pedidos ya cargados (no cancelados): no cambia nada, solo se mira.
export default async function Comercial() {
  const usuario = await exigirOficina();
  const hoyStr = hoy();
  const semIni = inicioSemana(hoyStr); // semana de BACOLI: martes a lunes
  const semFin = finDeSemana(semIni);

  const [clientes, pedidos] = await Promise.all([
    db.cliente.findMany({ where: { activo: true }, include: { puntos: { where: { activo: true }, select: { id: true, barrio: true, direccion: true, telefono: true } } }, orderBy: { nombre: "asc" } }),
    db.pedido.findMany({ where: { clienteId: { not: null }, estado: { not: "CANCELADO" }, origen: "MAYORISTA" }, select: { clienteId: true, puntoId: true, estado: true, creadoEn: true, fechaEntrega: true, ivaPct: true, webTotal: true, items: { select: { nombre: true, unidad: true, paquetesPor: true, sinCargo: true, cantidad: true, cantidadEntregada: true, precioUnitario: true, descuentoPct: true, ivaPct: true } } }, orderBy: { creadoEn: "asc" } }),
  ]);

  type Acum = { fechas: string[]; entregas: string[]; abiertos: (string | null)[]; semana: boolean; montoUltimo: number; paqUltimo: number; pizzasUltimo: number; horario: string | null };
  type PedidoFila = (typeof pedidos)[number];
  // Junta los pedidos por la clave que se elija: el cliente (todas sus sucursales juntas) o cada sucursal por separado.
  const acumular = (clave: (p: PedidoFila) => string | null) => {
    const m = new Map<string, Acum>();
    for (const p of pedidos) {
      if (p.estado === "NO_ENTREGADO") continue; // no llegó a entregarse: no cuenta como compra
      const k = clave(p);
      if (!k) continue;
      const f = fechaAR(p.creadoEn);
      const a = m.get(k) ?? { fechas: [], entregas: [], abiertos: [], semana: false, montoUltimo: 0, paqUltimo: 0, pizzasUltimo: 0, horario: null };
      a.fechas.push(f);
      // Hora en que se cargó el último pedido, solo si fue HOY (mañana vuelve a quedar vacío: sirve para ordenar el día).
      a.horario = f === hoyStr ? p.creadoEn.toLocaleTimeString("es-AR", { timeZone: "America/Argentina/Buenos_Aires", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }) : null;
      const dia = p.fechaEntrega ? deFecha(p.fechaEntrega) : null;
      if ((dia && dia >= semIni && dia <= semFin) || f >= semIni) a.semana = true; // pidió esta semana: tiene entrega en la semana o lo cargó desde el martes
      a.montoUltimo = importeVigente(p.items, Number(p.ivaPct), p.estado === "ENTREGADO" ? "ENTREGADO" : "PENDIENTE", p.webTotal); // monto de este pedido (importe final); los pedidos van del más viejo al más nuevo, así que queda el del último
      const py = paquetesYPizzas(p.items); // lo que pidió en este pedido, tal como lo pidió (queda el del último)
      a.paqUltimo = py.paquetes; a.pizzasUltimo = py.pizzas;
      if (p.estado === "PENDIENTE") a.abiertos.push(p.fechaEntrega ? deFecha(p.fechaEntrega) : null); // pedido en curso: con su día de entrega, o esperando día
      if (p.estado === "ENTREGADO") { // día en que se entregó (los comprobantes cargados a mano no tienen día: valen el de carga)
        const e = p.fechaEntrega ? deFecha(p.fechaEntrega) : f;
        a.entregas.push(e);
      }
      m.set(k, a);
    }
    return m;
  };
  const porCliente = acumular((p) => p.clienteId);
  const porSucursal = acumular((p) => p.puntoId);

  const corto = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}/${d.slice(2, 4)}`;
  // Un cliente con un pedido en curso no hay que llamarlo: ya pidió y le llega. Se muestra solo la fecha de entrega (o "Sin fecha").
  const enCursoDe = (abiertos: (string | null)[]): { texto: string | null; pasado: boolean } => {
    if (abiertos.length === 0) return { texto: null, pasado: false };
    const dias = abiertos.filter((d): d is string => !!d).sort();
    if (dias.length === 0) return { texto: "Sin fecha", pasado: false };
    return { texto: corto(dias[0]), pasado: dias[0] < hoyStr }; // pasado = el día ya pasó y nadie marcó la entrega
  };

  const filaDe = (id: string, clienteId: string, nombre: string, barrios: string, a: Acum | undefined, tel: { telefono: string | null } | undefined): FilaCliente => {
    const fechas = a?.fechas ?? [];
    const ultimo = fechas.length ? fechas[fechas.length - 1] : null; // último pedido cargado
    const entregas = [...(a?.entregas ?? [])].sort();
    const entrega = entregas.length ? entregas[entregas.length - 1] : null; // última entrega
    const sinEntrega = entrega ? dias(hoyStr, entrega) : null; // días desde su última entrega (null = todavía no se le entregó nada)
    const curso = enCursoDe(a?.abiertos ?? []);
    return {
      id, clienteId, nombre, barrios, ultimo, horario: a?.horario ?? null, entrega, sinEntrega, enCurso: curso.texto, cursoPasado: curso.pasado, pidioSemana: a?.semana ?? false,
      montoUltimo: a ? a.montoUltimo : null, paq: a ? a.paqUltimo : null, pizzas: a ? a.pizzasUltimo : null, total: fechas.length,
      telefono: tel?.telefono ?? null, wa: tel ? enlaceWhatsApp(tel.telefono) : null,
    };
  };
  const primerTelefono = (puntos: { telefono: string | null }[]) => puntos.find((p) => enlaceWhatsApp(p.telefono)) ?? puntos.find((p) => p.telefono); // primer teléfono de WhatsApp válido

  // Una fila por cliente (todas sus sucursales juntas)...
  const filas: FilaCliente[] = clientes.map((c) =>
    filaDe(c.id, c.id, c.nombre, [...new Set(c.puntos.map((p) => p.barrio).filter(Boolean))].slice(0, 2).join(" · "), porCliente.get(c.id), primerTelefono(c.puntos)));
  // ...y una fila por sucursal (cada una con sus propias entregas; si no tiene teléfono propio usa el del cliente).
  const sucursales: FilaCliente[] = clientes.flatMap((c) =>
    c.puntos.map((pt) => filaDe(pt.id, c.id, c.nombre, [pt.barrio, titulo(pt.direccion)].filter(Boolean).join(" · "), porSucursal.get(pt.id), pt.telefono ? pt : primerTelefono(c.puntos))));

  return (
    <>
      <Cabecera usuario={usuario} />
      <main className={CONTENEDOR_PEDIDOS}>
        <EncabezadoComercial activa="clientes" derecha={<Link href="/comercial/asignacion" className="rounded-md border border-stone-300 bg-white px-3.5 py-2 text-sm font-semibold text-stone-800 hover:border-stone-600">Asignación de clientes ›</Link>} />
        <Tablero clientes={filas} sucursales={sucursales} />
      </main>
    </>
  );
}
