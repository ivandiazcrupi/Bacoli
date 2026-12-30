import { importeVigente } from "@/lib/cuenta";
import { db } from "@/lib/db";
import { aFecha, deFecha, hoy, inicioSemana, sumarDias } from "@/lib/fechas";
import { focacciasDe, totalUnidades, unidadesPorSabor } from "@/lib/ruta";
import { totales, type Fila, type Totales } from "@/lib/reporte-comercial";

// REPORTE POR PERÍODO: una semana (martes a lunes) o un mes, contra el período anterior y contra el promedio de los anteriores.
// Si el período todavía no terminó, los anteriores se cortan en el mismo día para comparar parejo. Solo ENTREGADO. Solo mira datos.

export type Modo = "semana" | "mes";
const fechaAR = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });
const dias = (a: string, b: string) => Math.round((aFecha(b).getTime() - aFecha(a).getTime()) / 86400000);
const prom = (v: number[]) => (v.length ? v.reduce((t, x) => t + x, 0) / v.length : 0);
const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const ymd = (a: number, m: number, d = 1) => deFecha(new Date(Date.UTC(a, m, d)));

export type Rango = { ini: string; fin: string; corte: string; etiqueta: string; enCurso: boolean };

/** Rango k períodos antes (k=0 es el elegido). `corte` = último día que se cuenta (si el período está en curso, el mismo día de avance). */
function rangoDe(modo: Modo, ref: string, k: number, avance: number | null): Rango {
  if (modo === "semana") {
    const ini = sumarDias(ref, -7 * k), fin = sumarDias(ini, 6);
    const corte = avance === null ? fin : sumarDias(ini, avance);
    return { ini, fin, corte, etiqueta: `${Number(ini.slice(8))}/${Number(ini.slice(5, 7))}`, enCurso: avance !== null && k === 0 };
  }
  const a = Number(ref.slice(0, 4)), m = Number(ref.slice(5, 7)) - 1 - k;
  const ini = ymd(a, m), fin = ymd(a, m + 1, 0);
  const corte = avance === null ? fin : (() => { const c = ymd(a, m, 1 + avance); return c > fin ? fin : sumarDias(c, 0); })();
  const d = new Date(Date.UTC(a, m, 1));
  return { ini, fin, corte, etiqueta: MESES[d.getUTCMonth()].slice(0, 3), enCurso: avance !== null && k === 0 };
}

export function nombrePeriodo(modo: Modo, ref: string) {
  if (modo === "semana") return `Semana del ${Number(ref.slice(8))}/${Number(ref.slice(5, 7))} al ${Number(sumarDias(ref, 6).slice(8))}/${Number(sumarDias(ref, 6).slice(5, 7))}`;
  return `${MESES[Number(ref.slice(5, 7)) - 1]} ${ref.slice(0, 4)}`;
}

export function normalizarRef(modo: Modo, ref?: string) {
  const h = hoy();
  if (modo === "semana") return ref && /^\d{4}-\d{2}-\d{2}$/.test(ref) ? inicioSemana(ref) : inicioSemana(h);
  return ref && /^\d{4}-\d{2}$/.test(ref) ? ref : h.slice(0, 7);
}
export const anteriorRef = (modo: Modo, ref: string) => (modo === "semana" ? sumarDias(ref, -7) : (() => { const m = Number(ref.slice(5, 7)) - 1; return m === 0 ? `${Number(ref.slice(0, 4)) - 1}-12` : `${ref.slice(0, 4)}-${String(m).padStart(2, "0")}`; })());
export const siguienteRef = (modo: Modo, ref: string) => (modo === "semana" ? sumarDias(ref, 7) : (() => { const m = Number(ref.slice(5, 7)) + 1; return m === 13 ? `${Number(ref.slice(0, 4)) + 1}-01` : `${ref.slice(0, 4)}-${String(m).padStart(2, "0")}`; })());

const CAMPOS: (keyof Totales)[] = ["pedidos", "neto", "uni", "tomate", "cebolla", "pizzas", "foc", "clientes", "ticket", "pedidosPorCliente", "uniPorPedido", "precioUni", "netoMay", "netoWeb", "pedidosMay", "pedidosWeb"];
function promedioDe(ts: Totales[]): Totales {
  const r = {} as Totales;
  for (const c of CAMPOS) r[c] = prom(ts.map((t) => t[c]));
  return r;
}

export type Faltante = { id: string; nombre: string; vendedor: string; telefono: string | null; barrio: string; ultima: string; sinEntrega: number; veces: number; promPeriodo: number; promUni: number };
export type EstadoCliente = "nuevo" | "crece" | "estable" | "baja" | "no";
export type FilaCliente = { id: string; nombre: string; vendedor: string; ahora: number; previo: number; habitual: number; uni: number; peso: number; pesoHabitual: number; estado: EstadoCliente; cambio: number | null };
export type Movimiento = { id: string; nombre: string; vendedor: string; ahora: number; habitual: number };

export async function reportePeriodo(modo: Modo, ref: string) {
  const hoyStr = hoy();
  const K = modo === "semana" ? 12 : 6; // períodos anteriores que se miran
  const base = rangoDe(modo, ref, 0, null);
  const enCurso = hoyStr >= base.ini && hoyStr < base.fin;
  const avance = enCurso ? dias(base.ini, hoyStr) : null;
  const rangos = Array.from({ length: K + 1 }, (_, k) => rangoDe(modo, ref, k, avance)); // 0 = actual
  const desde = rangos[K].ini;
  const desdeDb = new Date(`${desde}T00:00:00Z`);

  const [pedidos, primeras, enCursoPed, fallidos, cancelados] = await Promise.all([
    db.pedido.findMany({
      where: { estado: "ENTREGADO", origen: { in: ["MAYORISTA", "WEB"] }, OR: [{ fechaEntrega: { gte: desdeDb } }, { fechaEntrega: null, creadoEn: { gte: desdeDb } }] },
      include: { items: true, punto: { select: { barrio: true, zona: { select: { nombre: true } } } } },
    }),
    db.pedido.groupBy({ by: ["clienteId"], where: { estado: "ENTREGADO", clienteId: { not: null }, fechaEntrega: { not: null } }, _min: { fechaEntrega: true } }),
    db.pedido.findMany({ where: { estado: "PENDIENTE", clienteId: { not: null } }, select: { clienteId: true } }),
    db.intentoEntrega.findMany({ where: { fecha: { gte: desdeDb } }, select: { fecha: true, motivo: true } }),
    db.pedido.findMany({ where: { estado: "CANCELADO", origen: "MAYORISTA", OR: [{ fechaEntrega: { gte: desdeDb } }, { fechaEntrega: null, creadoEn: { gte: desdeDb } }] }, select: { fechaEntrega: true, creadoEn: true } }),
  ]);
  const ids = [...new Set(pedidos.map((p) => p.clienteId).filter((x): x is string => !!x))];
  const clientesDb = await db.cliente.findMany({ where: { id: { in: ids } }, select: { id: true, nombre: true, activo: true, vendedor: { select: { nombre: true } }, puntos: { where: { activo: true }, select: { telefono: true, barrio: true } } } });
  const cli = new Map(clientesDb.map((c) => [c.id, c]));
  const primera = new Map(primeras.map((p) => [p.clienteId as string, p._min.fechaEntrega ? p._min.fechaEntrega.toISOString().slice(0, 10) : ""]));
  const pendientes = new Set(enCursoPed.map((p) => p.clienteId as string));
  const vendedorDe = (id: string | null) => (id && cli.get(id)?.vendedor?.nombre) || "Fábrica";

  const filas: Fila[] = pedidos.map((p) => {
    const s = unidadesPorSabor(p.items), foc = focacciasDe(p.items);
    return {
      f: p.fechaEntrega ? p.fechaEntrega.toISOString().slice(0, 10) : fechaAR(p.creadoEn), web: p.origen === "WEB", clienteId: p.clienteId,
      barrio: p.punto?.barrio ?? "", zona: p.punto?.zona.nombre ?? "",
      neto: importeVigente(p.items, Number(p.ivaPct), "ENTREGADO", p.webTotal), uni: totalUnidades(s) + foc, tomate: s.tomate, cebolla: s.cebolla, pizzas: s.pizzas, foc,
    };
  });
  const en = (r: Rango) => filas.filter((x) => x.f >= r.ini && x.f <= r.corte);
  const porRango = rangos.map((r) => en(r));
  const ts = porRango.map((f) => totales(f));
  const actual = ts[0], previo = ts[1];
  const prom4 = promedioDe(ts.slice(1, 1 + Math.min(K, modo === "semana" ? 4 : 3)));
  const promK = promedioDe(ts.slice(1));
  const nProm4 = Math.min(K, modo === "semana" ? 4 : 3);

  // Posición entre los últimos períodos (1 = el mejor)
  const netos = ts.map((t) => t.neto);
  const posicion = [...netos].sort((a, b) => b - a).indexOf(netos[0]) + 1;

  // Serie para el gráfico (del más viejo al actual)
  const serie = [...rangos].reverse().map((r, i, a) => ({ r, t: ts[a.length - 1 - i] }));

  // Desglose interno: día a día (semana) o semana a semana (mes)
  const desglose: { nombre: string; sub?: string; a: number; b: number; pedidos: number; uni: number }[] = [];
  if (modo === "semana") {
    const NOM = ["Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo", "Lunes"];
    for (let d = 0; d < 7; d++) {
      const dia = sumarDias(ref, d);
      const hoyEs = filas.filter((x) => x.f === dia);
      const hist = [1, 2, 3, 4].map((k) => filas.filter((x) => x.f === sumarDias(dia, -7 * k)).reduce((t, x) => t + x.neto, 0));
      const futuro = dia > hoyStr;
      if (d === 5 && hoyEs.length === 0 && hist.every((h) => h === 0)) continue; // domingo sin reparto
      desglose.push({ nombre: NOM[d], sub: `${Number(dia.slice(8))}/${Number(dia.slice(5, 7))}${futuro ? " · todavía no llegó" : ""}`, a: hoyEs.reduce((t, x) => t + x.neto, 0), b: prom(hist), pedidos: hoyEs.length, uni: hoyEs.reduce((t, x) => t + x.uni, 0) });
    }
  } else {
    let ini = base.ini;
    while (ini <= base.fin) {
      const iniSem = inicioSemana(ini);
      const finSem = sumarDias(iniSem, 6);
      const a = iniSem < base.ini ? base.ini : iniSem, b = finSem > base.fin ? base.fin : finSem;
      const fs = filas.filter((x) => x.f >= a && x.f <= b);
      const hist = [1, 2, 3, 4].map((k) => filas.filter((x) => x.f >= sumarDias(iniSem, -7 * k) && x.f <= sumarDias(finSem, -7 * k)).reduce((t, x) => t + x.neto, 0));
      desglose.push({ nombre: `Semana ${Number(a.slice(8))}/${Number(a.slice(5, 7))} al ${Number(b.slice(8))}/${Number(b.slice(5, 7))}`, sub: a > hoyStr ? "todavía no llegó" : undefined, a: fs.reduce((t, x) => t + x.neto, 0), b: prom(hist), pedidos: fs.length, uni: fs.reduce((t, x) => t + x.uni, 0) });
      ini = sumarDias(finSem, 1);
    }
  }

  // Cortes: zona y vendedor (ahora, anterior y promedio)
  const corte = (clave: (x: Fila) => string) => {
    const nombres = new Set<string>();
    const sumas = porRango.map((fs) => { const m = new Map<string, number>(); for (const x of fs) { if (x.web) continue; const k = clave(x) || "Sin dato"; nombres.add(k); m.set(k, (m.get(k) ?? 0) + x.neto); } return m; });
    return [...nombres].map((n) => ({ nombre: n, a: sumas[0].get(n) ?? 0, previo: sumas[1].get(n) ?? 0, prom: prom(sumas.slice(1, 1 + nProm4).map((m) => m.get(n) ?? 0)) })).sort((x, y) => (y.a + y.prom) - (x.a + x.prom));
  };
  const zonas = corte((x) => x.zona);
  const vendedores = corte((x) => vendedorDe(x.clienteId));

  // Clientes: quién pidió ahora, quién faltó respecto de su costumbre y quién se movió
  const poRango = porRango.map((fs) => { const m = new Map<string, { neto: number; uni: number; veces: number }>(); for (const x of fs) { if (x.web || !x.clienteId) continue; const e = m.get(x.clienteId) ?? { neto: 0, uni: 0, veces: 0 }; e.neto += x.neto; e.uni += x.uni; e.veces += 1; m.set(x.clienteId, e); } return m; });
  const ahora = poRango[0];
  const previos = poRango.slice(1, 1 + nProm4);
  const ultimaEntrega = new Map<string, string>();
  for (const x of filas) if (!x.web && x.clienteId && x.f > (ultimaEntrega.get(x.clienteId) ?? "")) ultimaEntrega.set(x.clienteId, x.f);
  const faltaron: Faltante[] = [];
  const minVeces = modo === "semana" ? 2 : 2; // pidió en al menos 2 de los períodos anteriores mirados
  for (const id of new Set(previos.flatMap((m) => [...m.keys()]))) {
    if (ahora.has(id)) continue;
    const c = cli.get(id);
    if (!c || !c.activo || pendientes.has(id)) continue;
    const pidio = previos.filter((m) => m.has(id));
    if (pidio.length < minVeces) continue;
    const ult = ultimaEntrega.get(id) ?? "";
    const tel = c.puntos.map((p) => p.telefono).find((t) => t && t.replace(/\D/g, "").length >= 8) ?? null;
    faltaron.push({ id, nombre: c.nombre, vendedor: vendedorDe(id), telefono: tel, barrio: c.puntos.length === 1 ? c.puntos[0].barrio : c.puntos.length > 1 ? `${c.puntos.length} sucursales` : "", ultima: ult, sinEntrega: ult ? dias(ult, hoyStr) : 0, veces: pidio.length, promPeriodo: prom(previos.map((m) => m.get(id)?.neto ?? 0)), promUni: prom(previos.map((m) => m.get(id)?.uni ?? 0)) });
  }
  faltaron.sort((a, b) => b.promPeriodo - a.promPeriodo);
  const nuevos = [...ahora.entries()].filter(([id]) => (primera.get(id) ?? "") >= base.ini && (primera.get(id) ?? "") <= base.fin).map(([id, v]) => ({ id, nombre: cli.get(id)?.nombre ?? "—", vendedor: vendedorDe(id), neto: v.neto })).sort((a, b) => b.neto - a.neto);
  const esNuevo = new Set(nuevos.map((n) => n.id));
  const movimientos = [...ahora.entries()].filter(([id]) => !esNuevo.has(id) && previos.some((m) => m.has(id))).map(([id, v]) => ({ id, nombre: cli.get(id)?.nombre ?? "—", vendedor: vendedorDe(id), ahora: v.neto, habitual: prom(previos.map((m) => m.get(id)?.neto ?? 0)) }));
  const bajan: Movimiento[] = movimientos.filter((m) => m.ahora < m.habitual * 0.7).sort((a, b) => (a.ahora - a.habitual) - (b.ahora - b.habitual)).slice(0, 8);
  const suben: Movimiento[] = movimientos.filter((m) => m.ahora > m.habitual * 1.3).sort((a, b) => (b.ahora - b.habitual) - (a.ahora - a.habitual)).slice(0, 6);
  const top = [...ahora.entries()].sort((a, b) => b[1].neto - a[1].neto);
  const totalMay = top.reduce((t, [, v]) => t + v.neto, 0);
  const top10 = top.slice(0, 10).map(([id, v]) => ({ id, nombre: cli.get(id)?.nombre ?? "—", vendedor: vendedorDe(id), neto: v.neto, habitual: prom(previos.map((m) => m.get(id)?.neto ?? 0)), peso: totalMay ? (v.neto / totalMay) * 100 : 0 }));
  const concentracion = totalMay ? (top.slice(0, 10).reduce((t, [, v]) => t + v.neto, 0) / totalMay) * 100 : 0;
  // Todos los clientes: cómo vienen contra su propio promedio y cuánto pesan en la facturación
  const totalHabitual = prom(ts.slice(1, 1 + nProm4).map((t) => t.netoMay));
  const todos: FilaCliente[] = [...new Set([...ahora.keys(), ...previos.flatMap((m) => [...m.keys()])])].map((id) => {
    const a = ahora.get(id)?.neto ?? 0, hab = prom(previos.map((m) => m.get(id)?.neto ?? 0));
    const estado: EstadoCliente = esNuevo.has(id) ? "nuevo" : a === 0 ? "no" : hab === 0 ? "nuevo" : a > hab * 1.15 ? "crece" : a < hab * 0.85 ? "baja" : "estable";
    return { id, nombre: cli.get(id)?.nombre ?? "—", vendedor: vendedorDe(id), ahora: a, previo: poRango[1].get(id)?.neto ?? 0, habitual: hab, uni: ahora.get(id)?.uni ?? 0, peso: totalMay ? (a / totalMay) * 100 : 0, pesoHabitual: totalHabitual ? (hab / totalHabitual) * 100 : 0, estado, cambio: hab > 0 ? ((a - hab) / hab) * 100 : null };
  }).filter((f) => f.ahora > 0 || f.habitual > 0).sort((x, y) => y.ahora - x.ahora || y.habitual - x.habitual);
  const conteoEstados = { nuevo: 0, crece: 0, estable: 0, baja: 0, no: 0 };
  for (const f of todos) conteoEstados[f.estado] += 1;
  const plataFaltante = faltaron.reduce((t, f) => t + f.promPeriodo, 0);

  // Fallas
  const contar = <T,>(lista: T[], f: (x: T) => string) => rangos.map((r) => lista.filter((x) => { const d = f(x); return d >= r.ini && d <= r.corte; }).length);
  const fall = contar(fallidos, (x) => x.fecha.toISOString().slice(0, 10)), canc = contar(cancelados, (x) => (x.fechaEntrega ? x.fechaEntrega.toISOString().slice(0, 10) : fechaAR(x.creadoEn)));
  const motivos = new Map<string, number>();
  for (const f of fallidos) { const d = f.fecha.toISOString().slice(0, 10); if (d >= base.ini && d <= base.corte) { const k = f.motivo.trim().toLowerCase() || "sin motivo"; motivos.set(k, (motivos.get(k) ?? 0) + 1); } }
  const fallas = { fallidas: { a: fall[0], previo: fall[1], prom: prom(fall.slice(1, 1 + nProm4)) }, cancelados: { a: canc[0], previo: canc[1], prom: prom(canc.slice(1, 1 + nProm4)) }, motivos: [...motivos.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([m, n]) => ({ motivo: m.charAt(0).toUpperCase() + m.slice(1), n })) };

  return {
    modo, ref, hoy: hoyStr, base, enCurso, avance, K, nProm4, rangos, actual, previo, prom4, promK, posicion, serie, desglose, zonas, vendedores,
    clientes: { pidieron: ahora.size, pidieronPrev: poRango[1].size, pidieronProm: prom(previos.map((m) => m.size)), faltaron, nuevos, bajan, suben, top10, concentracion, plataFaltante, todos, conteoEstados, totalMay, totalHabitual },
    sabores: [
      { nombre: "Prepizza tomate", a: actual.tomate, previo: previo.tomate, prom: prom4.tomate },
      { nombre: "Prepizza cebolla", a: actual.cebolla, previo: previo.cebolla, prom: prom4.cebolla },
      { nombre: "Pizzas por unidad", a: actual.pizzas, previo: previo.pizzas, prom: prom4.pizzas },
      { nombre: "Focaccias", a: actual.foc, previo: previo.foc, prom: prom4.foc },
    ],
    fallas,
  };
}
export type ReportePeriodo = Awaited<ReturnType<typeof reportePeriodo>>;
