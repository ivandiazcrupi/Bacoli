import { importeVigente } from "@/lib/cuenta";
import { db } from "@/lib/db";
import { aFecha, hoy, inicioSemana, sumarDias } from "@/lib/fechas";
import { focacciasDe, totalUnidades, unidadesPorSabor } from "@/lib/ruta";

// REPORTE COMERCIAL: compara las últimas N semanas completas contra las N anteriores (la semana de BACOLI va de martes a lunes).
// Solo cuenta lo ENTREGADO (lo realmente vendido), igual que Estadísticas. Solo mira datos: no cambia nada.

const fechaAR = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });
const dias = (a: string, b: string) => Math.round((aFecha(b).getTime() - aFecha(a).getTime()) / 86400000);

type Fila = { f: string; web: boolean; clienteId: string | null; cliente: string; activo: boolean; neto: number; uni: number; tomate: number; cebolla: number; pizzas: number; foc: number };

export type Totales = { pedidos: number; neto: number; uni: number; tomate: number; cebolla: number; pizzas: number; foc: number; clientes: number; ticket: number; uniPorCliente: number; netoMay: number; netoWeb: number; pedidosMay: number; pedidosWeb: number };
export type ClienteRep = { id: string; nombre: string; neto: number; uni: number; pedidos: number; cada: number | null; ultima: string };

function totales(filas: Fila[]): Totales {
  const suma = (fn: (x: Fila) => number) => filas.reduce((t, x) => t + fn(x), 0);
  const clientes = new Set(filas.filter((x) => !x.web).map((x) => x.clienteId)).size;
  const may = filas.filter((x) => !x.web), web = filas.filter((x) => x.web);
  const uniMay = may.reduce((t, x) => t + x.uni, 0);
  return {
    pedidos: filas.length, neto: suma((x) => x.neto), uni: suma((x) => x.uni), tomate: suma((x) => x.tomate), cebolla: suma((x) => x.cebolla), pizzas: suma((x) => x.pizzas), foc: suma((x) => x.foc),
    clientes, ticket: filas.length ? suma((x) => x.neto) / filas.length : 0, uniPorCliente: clientes ? uniMay / clientes : 0,
    netoMay: may.reduce((t, x) => t + x.neto, 0), netoWeb: web.reduce((t, x) => t + x.neto, 0), pedidosMay: may.length, pedidosWeb: web.length,
  };
}

/** Clientes mayoristas de un período: lo que compraron, cuántos días distintos recibieron y cada cuántos días (promedio entre entregas; hacen falta 2 días). */
function porCliente(filas: Fila[]) {
  const m = new Map<string, ClienteRep & { dias: Set<string> }>();
  for (const x of filas) {
    if (x.web || !x.clienteId) continue;
    const c = m.get(x.clienteId) ?? { id: x.clienteId, nombre: x.cliente, neto: 0, uni: 0, pedidos: 0, cada: null, ultima: "", dias: new Set<string>() };
    c.neto += x.neto; c.uni += x.uni; c.pedidos += 1; c.dias.add(x.f);
    if (x.f > c.ultima) c.ultima = x.f;
    m.set(x.clienteId, c);
  }
  for (const c of m.values()) {
    const d = [...c.dias].sort();
    c.cada = d.length >= 2 ? dias(d[0], d[d.length - 1]) / (d.length - 1) : null;
  }
  return m;
}

export type Semana = { inicio: string; fin: string; enCurso: boolean; t: Totales };

export async function reporteComercial(semanas: number) {
  const hoyStr = hoy();
  const semanaActual = inicioSemana(hoyStr);
  const ultimaCompleta = sumarDias(semanaActual, -7);
  const iniA = sumarDias(ultimaCompleta, -7 * (semanas - 1)), finA = sumarDias(ultimaCompleta, 6);
  const iniB = sumarDias(iniA, -7 * semanas), finB = sumarDias(iniA, -1);
  const iniSerie = sumarDias(ultimaCompleta, -7 * 11);
  const desde = iniB < iniSerie ? iniB : iniSerie;
  // Para saber la última entrega de cada cliente miramos un poco más atrás que el período anterior.
  const desdeDb = new Date(`${sumarDias(desde, -1)}T00:00:00Z`);

  const [pedidos, primeras] = await Promise.all([
    db.pedido.findMany({
      where: { estado: "ENTREGADO", origen: { in: ["MAYORISTA", "WEB"] }, OR: [{ creadoEn: { gte: desdeDb } }, { fechaEntrega: { gte: desdeDb } }] },
      include: { items: true, cliente: { select: { id: true, nombre: true, activo: true } } },
    }),
    db.pedido.groupBy({ by: ["clienteId"], where: { estado: "ENTREGADO", clienteId: { not: null }, fechaEntrega: { not: null } }, _min: { fechaEntrega: true } }),
  ]);
  const primera = new Map(primeras.map((p) => [p.clienteId as string, p._min.fechaEntrega ? p._min.fechaEntrega.toISOString().slice(0, 10) : ""]));

  const filas: Fila[] = pedidos.map((p) => {
    const web = p.origen === "WEB";
    const s = unidadesPorSabor(p.items), foc = focacciasDe(p.items);
    return {
      f: p.fechaEntrega ? p.fechaEntrega.toISOString().slice(0, 10) : fechaAR(p.creadoEn), web, clienteId: p.clienteId, cliente: p.cliente?.nombre ?? "", activo: p.cliente?.activo ?? true,
      neto: importeVigente(p.items, Number(p.ivaPct), "ENTREGADO", p.webTotal), uni: totalUnidades(s) + foc, tomate: s.tomate, cebolla: s.cebolla, pizzas: s.pizzas, foc,
    };
  });
  const entre = (a: string, b: string) => filas.filter((x) => x.f >= a && x.f <= b);
  const delA = entre(iniA, finA), delB = entre(iniB, finB);
  const A = totales(delA), B = totales(delB);

  // Evolución: las últimas 12 semanas completas y la que está en curso.
  const serie: Semana[] = Array.from({ length: 13 }, (_, i) => {
    const inicio = sumarDias(iniSerie, 7 * i), fin = sumarDias(inicio, 6);
    return { inicio, fin, enCurso: inicio === semanaActual, t: totales(entre(inicio, fin)) };
  });

  // Clientes (mayoristas)
  const cA = porCliente(delA), cB = porCliente(delB);
  const ultimaEntrega = new Map<string, string>();
  for (const x of filas) if (!x.web && x.clienteId && x.f > (ultimaEntrega.get(x.clienteId) ?? "")) ultimaEntrega.set(x.clienteId, x.f);
  const activoCliente = new Map(filas.filter((x) => x.clienteId).map((x) => [x.clienteId as string, x.activo]));
  const sinEntrega = (id: string) => { const u = ultimaEntrega.get(id); return u ? dias(u, hoyStr) : null; };

  const dejaron = [...cB.values()].filter((c) => !cA.has(c.id) && activoCliente.get(c.id) !== false)
    .sort((a, b) => b.neto - a.neto).map((c) => ({ ...c, ultima: ultimaEntrega.get(c.id) ?? c.ultima, sinEntrega: sinEntrega(c.id) }));
  const nuevos = [...cA.values()].filter((c) => { const p = primera.get(c.id); return p && p >= iniA && p <= finA; }).sort((a, b) => b.neto - a.neto);
  const ambos = [...cA.values()].filter((c) => cB.has(c.id)).map((c) => ({ a: c, b: cB.get(c.id)! }));
  const piden = (umbral: (a: number, b: number) => boolean) => ambos.filter(({ a, b }) => b.uni > 0 && umbral(a.uni, b.uni));
  const menos = piden((a, b) => a < b * 0.75).map(({ a, b }) => ({ id: a.id, nombre: a.nombre, uniA: a.uni, uniB: b.uni, netoA: a.neto, netoB: b.neto })).sort((x, y) => (y.uniB - y.uniA) - (x.uniB - x.uniA));
  const mas = piden((a, b) => a > b * 1.25).map(({ a, b }) => ({ id: a.id, nombre: a.nombre, uniA: a.uni, uniB: b.uni, netoA: a.neto, netoB: b.neto })).sort((x, y) => (y.uniA - y.uniB) - (x.uniA - x.uniB));
  const menosFrecuentes = ambos.filter(({ a, b }) => a.cada !== null && b.cada !== null && a.cada > b.cada * 1.3 && a.cada - b.cada >= 1.5)
    .map(({ a, b }) => ({ id: a.id, nombre: a.nombre, cadaA: a.cada as number, cadaB: b.cada as number, pedidosA: a.pedidos, pedidosB: b.pedidos, uniA: a.uni })).sort((x, y) => (y.cadaA - y.cadaB) - (x.cadaA - x.cadaB));
  const frec = (m: Map<string, ClienteRep>) => { const v = [...m.values()].map((c) => c.cada).filter((x): x is number => x !== null); return v.length ? v.reduce((t, x) => t + x, 0) / v.length : null; };
  const frecuenciaA = frec(cA), frecuenciaB = frec(cB);
  const topA = [...cA.values()].sort((a, b) => b.neto - a.neto);
  const netoMayA = topA.reduce((t, c) => t + c.neto, 0);
  const top10 = topA.slice(0, 10).map((c) => ({ ...c, antes: cB.get(c.id)?.neto ?? 0, peso: netoMayA ? (c.neto / netoMayA) * 100 : 0 }));
  const concentracion = netoMayA ? (topA.slice(0, 10).reduce((t, c) => t + c.neto, 0) / netoMayA) * 100 : 0;
  const clientesActivos = (m: Map<string, ClienteRep>) => m.size;

  // Productos
  const sabores = [
    { nombre: "Prepizza tomate", a: A.tomate, b: B.tomate },
    { nombre: "Prepizza cebolla", a: A.cebolla, b: B.cebolla },
    { nombre: "Pizzas por unidad", a: A.pizzas, b: B.pizzas },
    { nombre: "Focaccias", a: A.foc, b: B.foc },
  ];

  return {
    hoy: hoyStr, semanas, iniA, finA, iniB, finB, A, B, serie, sabores,
    clientes: { activosA: clientesActivos(cA), activosB: clientesActivos(cB), dejaron, nuevos, menos, mas, menosFrecuentes, frecuenciaA, frecuenciaB, top10, concentracion, perdidosTotal: dejaron.length },
    promedioSemanal: (() => { const completas = serie.filter((s) => !s.enCurso); return completas.length ? completas.reduce((t, s) => t + s.t.neto, 0) / completas.length : 0; })(),
  };
}

export type ReporteComercial = Awaited<ReturnType<typeof reporteComercial>>;
