import { importeVigente } from "@/lib/cuenta";
import { db } from "@/lib/db";
import { aFecha, deFecha, hoy, inicioSemana, sumarDias } from "@/lib/fechas";
import { focacciasDe, totalUnidades, unidadesPorSabor } from "@/lib/ruta";
import { totales, type Fila, type Totales } from "@/lib/reporte-comercial";

// REPORTES DE CLIENTES (semana y mes): responde cinco preguntas con reglas fijas y explicadas.
// 1) cuánto pesa cada cliente · 2) quién dejó de pedir y quién volvió · 3) quién pide menos y quién más
// 4) por qué el período fue bueno o malo · 5) cuántos clientes nuevos entraron (y cuántos por pauta).
// Cuenta lo mismo que la pestaña SEMANA de Pedidos: todos los pedidos con día de entrega en el período (entregados a su valor real y por entregar a lo pedido), sin cancelados ni cobranzas.
// Los períodos se comparan COMPLETOS (el actual con todo lo ya asignado). Solo mira datos.

export type Modo = "semana" | "mes";
const fechaAR = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });
const dias = (a: string, b: string) => Math.round((aFecha(b).getTime() - aFecha(a).getTime()) / 86400000);
const prom = (v: number[]) => (v.length ? v.reduce((t, x) => t + x, 0) / v.length : 0);
const mediana = (v: number[]) => { if (!v.length) return null; const s = [...v].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const ymd = (a: number, m: number, d = 1) => deFecha(new Date(Date.UTC(a, m, d)));

export type Rango = { ini: string; fin: string; corte: string; etiqueta: string };

function rangoDe(modo: Modo, ref: string, k: number, avance: number | null): Rango {
  if (modo === "semana") {
    const ini = sumarDias(ref, -7 * k), fin = sumarDias(ini, 6);
    return { ini, fin, corte: avance === null ? fin : sumarDias(ini, avance), etiqueta: `${Number(ini.slice(8))}/${Number(ini.slice(5, 7))}` };
  }
  const a = Number(ref.slice(0, 4)), m = Number(ref.slice(5, 7)) - 1 - k;
  const ini = ymd(a, m), fin = ymd(a, m + 1, 0);
  const c = avance === null ? fin : ymd(a, m, 1 + avance);
  return { ini, fin, corte: c > fin ? fin : c, etiqueta: MESES[new Date(Date.UTC(a, m, 1)).getUTCMonth()].slice(0, 3) };
}

export function nombrePeriodo(modo: Modo, ref: string) {
  if (modo === "semana") { const f = sumarDias(ref, 6); return `Semana del ${Number(ref.slice(8))}/${Number(ref.slice(5, 7))} al ${Number(f.slice(8))}/${Number(f.slice(5, 7))}`; }
  return `${MESES[Number(ref.slice(5, 7)) - 1]} ${ref.slice(0, 4)}`;
}
export function normalizarRef(modo: Modo, ref?: string) {
  const h = hoy();
  if (modo === "semana") return ref && /^\d{4}-\d{2}-\d{2}$/.test(ref) ? inicioSemana(ref) : inicioSemana(h);
  return ref && /^\d{4}-\d{2}$/.test(ref) ? ref : h.slice(0, 7);
}
export const anteriorRef = (modo: Modo, ref: string) => (modo === "semana" ? sumarDias(ref, -7) : (() => { const m = Number(ref.slice(5, 7)) - 1; return m === 0 ? `${Number(ref.slice(0, 4)) - 1}-12` : `${ref.slice(0, 4)}-${String(m).padStart(2, "0")}`; })());
export const siguienteRef = (modo: Modo, ref: string) => (modo === "semana" ? sumarDias(ref, 7) : (() => { const m = Number(ref.slice(5, 7)) + 1; return m === 13 ? `${Number(ref.slice(0, 4)) + 1}-01` : `${ref.slice(0, 4)}-${String(m).padStart(2, "0")}`; })());

export type Concentrado = { nombre: string; vendedor: string; neto: number; peso: number; acum: number; pesoAntes: number };
export type Dejo = { id: string; nombre: string; vendedor: string; telefono: string | null; ultima: string; sinEntrega: number; ritmo: number | null; habitual: number; veces: number; fueraDeRitmo: boolean };
export type Volvio = { id: string; nombre: string; vendedor: string; neto: number; pausa: number; ultimaAntes: string; primeraAhora: string };
export type Movio = { id: string; nombre: string; vendedor: string; ahora: number; habitual: number; uniAhora: number; uniHabitual: number; cambio: number };
export type Nuevo = { id: string; nombre: string; vendedor: string; pauta: boolean; neto: number; primera: string };
export type Puente = { clave: string; titulo: string; explica: string; monto: number; clientes: number };

export async function reporteClientes(modo: Modo, ref: string) {
  const hoyStr = hoy();
  const K = modo === "semana" ? 12 : 6;
  const nPromMax = modo === "semana" ? 4 : 3;
  const base = rangoDe(modo, ref, 0, null);
  const enCurso = hoyStr >= base.ini && hoyStr < base.fin;
  const avance: number | null = null; // se comparan períodos completos: lo ya asignado de este contra lo que terminó de los anteriores
  const rangos = Array.from({ length: K + 1 }, (_, k) => rangoDe(modo, ref, k, avance));
  const desdeDb = new Date(`${rangos[K].ini}T00:00:00Z`);
  const iniDb = new Date(`${base.ini}T00:00:00Z`), finDb = new Date(`${sumarDias(base.fin, 1)}T00:00:00Z`);

  // Desde cuándo hay datos del sistema: los períodos que empiezan antes quedaron incompletos (no se usan para comparar).
  const primerPedido = await db.pedido.aggregate({ where: { estado: { not: "CANCELADO" } }, _min: { creadoEn: true, fechaEntrega: true } });
  const candidatos = [primerPedido._min.creadoEn ? fechaAR(primerPedido._min.creadoEn) : "", primerPedido._min.fechaEntrega ? primerPedido._min.fechaEntrega.toISOString().slice(0, 10) : ""].filter(Boolean).sort();
  const desdeSistema = candidatos[0] ?? hoyStr;
  let nValidos = 0;
  while (nValidos < K && rangos[nValidos + 1].ini >= desdeSistema) nValidos += 1;
  const nProm = Math.min(nPromMax, nValidos);
  const hayAnterior = nValidos >= 1;
  const semCompleta = (d: string) => inicioSemana(d) >= desdeSistema;

  const [pedidos, primeras, ultimasAntes, pendientesDb, fallidos, cancelados, altas] = await Promise.all([
    db.pedido.findMany({ where: { estado: { not: "CANCELADO" }, origen: { in: ["MAYORISTA", "WEB"] }, OR: [{ fechaEntrega: { gte: desdeDb } }, { fechaEntrega: null, estado: "ENTREGADO", creadoEn: { gte: desdeDb } }] }, include: { items: true } }),
    db.pedido.groupBy({ by: ["clienteId"], where: { estado: { not: "CANCELADO" }, clienteId: { not: null }, fechaEntrega: { not: null } }, _min: { fechaEntrega: true } }),
    db.pedido.groupBy({ by: ["clienteId"], where: { estado: { not: "CANCELADO" }, clienteId: { not: null }, fechaEntrega: { lt: iniDb } }, _max: { fechaEntrega: true } }),
    db.pedido.findMany({ where: { estado: "PENDIENTE", clienteId: { not: null } }, select: { clienteId: true } }),
    db.intentoEntrega.findMany({ where: { fecha: { gte: desdeDb } }, select: { fecha: true, motivo: true } }),
    db.pedido.findMany({ where: { estado: "CANCELADO", origen: "MAYORISTA", OR: [{ fechaEntrega: { gte: desdeDb } }, { fechaEntrega: null, creadoEn: { gte: desdeDb } }] }, select: { fechaEntrega: true, creadoEn: true } }),
    db.cliente.findMany({ where: { creadoEn: { gte: iniDb, lt: finDb } }, select: { id: true, nombre: true, pauta: true } }),
  ]);
  const ids = [...new Set(pedidos.map((p) => p.clienteId).filter((x): x is string => !!x))];
  const clientesDb = await db.cliente.findMany({ where: { id: { in: ids } }, select: { id: true, nombre: true, activo: true, pauta: true, vendedor: { select: { nombre: true } }, puntos: { where: { activo: true }, select: { telefono: true } } } });
  const cli = new Map(clientesDb.map((c) => [c.id, c]));
  const dia = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "");
  const primera = new Map(primeras.map((p) => [p.clienteId as string, dia(p._min.fechaEntrega)]));
  const ultimaAntes = new Map(ultimasAntes.map((p) => [p.clienteId as string, dia(p._max.fechaEntrega)]));
  const pendientes = new Set(pendientesDb.map((p) => p.clienteId as string));
  const nom = (id: string) => cli.get(id)?.nombre ?? "—";
  const vend = (id: string) => cli.get(id)?.vendedor?.nombre ?? "Fábrica";

  const filas: Fila[] = pedidos.map((p) => {
    const s = unidadesPorSabor(p.items), foc = focacciasDe(p.items);
    return { f: p.fechaEntrega ? dia(p.fechaEntrega) : fechaAR(p.creadoEn), web: p.origen === "WEB", clienteId: p.clienteId, barrio: "", zona: "", neto: importeVigente(p.items, Number(p.ivaPct), p.estado === "ENTREGADO" ? "ENTREGADO" : "PENDIENTE", p.webTotal), uni: totalUnidades(s) + foc, tomate: s.tomate, cebolla: s.cebolla, pizzas: s.pizzas, foc };
  });
  const porRango = rangos.map((r) => filas.filter((x) => x.f >= r.ini && x.f <= r.corte));
  const ts: Totales[] = porRango.map((f) => totales(f));
  const A = ts[0], Q = hayAnterior ? ts[1] : totales([]);
  const promedio = (c: keyof Totales) => prom(ts.slice(1, 1 + nProm).map((t) => t[c]));
  const prom4 = { neto: promedio("neto"), pedidos: promedio("pedidos"), uni: promedio("uni"), clientes: promedio("clientes"), ticket: promedio("ticket"), netoWeb: promedio("netoWeb") };
  const netos = [ts[0], ...ts.slice(1, 1 + nValidos)].map((t) => t.neto);
  const posicion = [...netos].sort((a, b) => b - a).indexOf(netos[0]) + 1;

  // Mapas por cliente y por período (solo mayoristas con cliente)
  const poRango = porRango.map((fs) => { const m = new Map<string, { neto: number; uni: number; primeraF: string }>(); for (const x of fs) { if (x.web || !x.clienteId) continue; const e = m.get(x.clienteId) ?? { neto: 0, uni: 0, primeraF: x.f }; e.neto += x.neto; e.uni += x.uni; if (x.f < e.primeraF) e.primeraF = x.f; m.set(x.clienteId, e); } return m; });
  const P = poRango[0], PQ = hayAnterior ? poRango[1] : new Map<string, { neto: number; uni: number; primeraF: string }>();
  const hist = poRango.slice(1, 1 + nProm);
  const ultima = new Map<string, string>(); const fechasPor = new Map<string, Set<string>>();
  for (const x of filas) if (!x.web && x.clienteId) { if (x.f > (ultima.get(x.clienteId) ?? "")) ultima.set(x.clienteId, x.f); (fechasPor.get(x.clienteId) ?? fechasPor.set(x.clienteId, new Set()).get(x.clienteId)!).add(x.f); }
  const ritmoDe = (id: string) => { const f = [...(fechasPor.get(id) ?? [])].sort(); if (f.length < 3) return null; const gaps: number[] = []; for (let i = 1; i < f.length; i++) gaps.push(dias(f[i - 1], f[i])); return mediana(gaps); };
  const esNuevo = (id: string) => (primera.get(id) ?? "") >= base.ini && (primera.get(id) ?? "") <= base.fin;

  // 1) Concentración
  const total = A.neto;
  const totalAntes = Q.neto;
  const orden = [...P.entries()].sort((a, b) => b[1].neto - a[1].neto);
  const TOP = 10;
  let acum = 0;
  const concentrado: Concentrado[] = orden.slice(0, TOP).map(([id, v]) => { acum += v.neto; return { nombre: nom(id), vendedor: vend(id), neto: v.neto, peso: total ? (v.neto / total) * 100 : 0, acum: total ? (acum / total) * 100 : 0, pesoAntes: totalAntes ? ((PQ.get(id)?.neto ?? 0) / totalAntes) * 100 : 0 }; });
  const netoTop = orden.slice(0, TOP).reduce((t, [, v]) => t + v.neto, 0);
  const netoRestoMay = A.netoMay - netoTop;
  const acumEn = (n: number) => (total ? (orden.slice(0, n).reduce((t, [, v]) => t + v.neto, 0) / total) * 100 : 0);
  const concentracion = { filas: concentrado, tienda: { neto: A.netoWeb, peso: total ? (A.netoWeb / total) * 100 : 0, pesoAntes: totalAntes ? (Q.netoWeb / totalAntes) * 100 : 0 }, resto: { clientes: Math.max(0, orden.length - TOP), neto: netoRestoMay, peso: total ? (netoRestoMay / total) * 100 : 0, pesoAntes: totalAntes ? ((Q.netoMay - [...PQ.entries()].filter(([id]) => orden.slice(0, TOP).some(([x]) => x === id)).reduce((t, [, v]) => t + v.neto, 0)) / totalAntes) * 100 : 0 }, top1: acumEn(1), top3: acumEn(3), top5: acumEn(5), top10: acumEn(10), clientes: orden.length, total };

  // 2) Dejaron de pedir / volvieron
  const dejaron: Dejo[] = [];
  for (const id of new Set(hist.flatMap((m) => [...m.keys()]))) {
    if (P.has(id)) continue;
    const c = cli.get(id);
    if (!c || !c.activo || pendientes.has(id)) continue;
    const pidio = hist.filter((m) => m.has(id));
    const ult = ultima.get(id) ?? "";
    const sin = ult ? Math.max(0, dias(ult, hoyStr)) : 0;
    const ritmo = ritmoDe(id);
    const tel = c.puntos.map((p) => p.telefono).find((t) => t && t.replace(/\D/g, "").length >= 8) ?? null;
    dejaron.push({ id, nombre: c.nombre, vendedor: vend(id), telefono: tel, ultima: ult, sinEntrega: sin, ritmo, habitual: prom(pidio.map((m) => m.get(id)!.neto)), veces: pidio.length, fueraDeRitmo: ritmo !== null ? sin > ritmo * 1.5 : sin > (modo === "semana" ? 14 : 30) });
  }
  dejaron.sort((a, b) => Number(b.fueraDeRitmo) - Number(a.fueraDeRitmo) || b.habitual - a.habitual);
  const volvieron: Volvio[] = [];
  for (const [id, v] of P) {
    if (!hayAnterior || esNuevo(id) || PQ.has(id) || (nValidos >= 2 && poRango[2]?.has(id))) continue;
    const ant = ultimaAntes.get(id);
    if (!ant) continue;
    volvieron.push({ id, nombre: nom(id), vendedor: vend(id), neto: v.neto, pausa: dias(ant, v.primeraF), ultimaAntes: ant, primeraAhora: v.primeraF });
  }
  volvieron.sort((a, b) => b.neto - a.neto);

  // 3) Piden menos / piden más (contra lo que piden cuando piden: promedio de los períodos anteriores en que sí pidieron)
  const minDif = modo === "semana" ? 20000 : 60000;
  const yaVolvio = new Set(volvieron.map((v) => v.id));
  const movs: Movio[] = [];
  for (const [id, v] of P) {
    if (esNuevo(id) || yaVolvio.has(id)) continue;
    const pidio = hist.filter((m) => m.has(id));
    if (!pidio.length) continue;
    const hab = prom(pidio.map((m) => m.get(id)!.neto)), uh = prom(pidio.map((m) => m.get(id)!.uni));
    movs.push({ id, nombre: nom(id), vendedor: vend(id), ahora: v.neto, habitual: hab, uniAhora: v.uni, uniHabitual: uh, cambio: hab > 0 ? ((v.neto - hab) / hab) * 100 : 0 });
  }
  const menosTodos = movs.filter((m) => m.ahora <= m.habitual * 0.8 && m.habitual - m.ahora >= minDif).sort((a, b) => (a.ahora - a.habitual) - (b.ahora - b.habitual));
  const masTodos = movs.filter((m) => m.ahora >= m.habitual * 1.2 && m.ahora - m.habitual >= minDif).sort((a, b) => (b.ahora - b.habitual) - (a.ahora - a.habitual));
  const parejos = movs.length - menosTodos.length - masTodos.length;

  // 4) Por qué fue bueno o malo: puente exacto contra el período anterior
  const grupos = { dejaron: { m: 0, n: 0 }, menos: { m: 0, n: 0 }, mas: { m: 0, n: 0 }, volvieron: { m: 0, n: 0 }, nuevos: { m: 0, n: 0 } };
  for (const id of new Set([...P.keys(), ...PQ.keys()])) {
    const a = P.get(id)?.neto ?? 0, b = PQ.get(id)?.neto ?? 0;
    const g = b > 0 && a === 0 ? grupos.dejaron : b > 0 && a < b ? grupos.menos : b > 0 && a > b ? grupos.mas : b === 0 && a > 0 ? (esNuevo(id) ? grupos.nuevos : grupos.volvieron) : null;
    if (g) { g.m += a - b; g.n += 1; }
  }
  const dTienda = A.netoWeb - Q.netoWeb;
  const sumaPuente = grupos.dejaron.m + grupos.menos.m + grupos.mas.m + grupos.volvieron.m + grupos.nuevos.m + dTienda;
  const resto = A.neto - Q.neto - sumaPuente;
  const puente: Puente[] = [
    { clave: "dejaron", titulo: "Pidieron el período anterior y este no", explica: "Clientes que compraron antes y ahora no compraron nada.", monto: grupos.dejaron.m, clientes: grupos.dejaron.n },
    { clave: "menos", titulo: "Pidieron menos que el período anterior", explica: "Compraron en los dos períodos, pero esta vez por menos plata.", monto: grupos.menos.m, clientes: grupos.menos.n },
    { clave: "mas", titulo: "Pidieron más que el período anterior", explica: "Compraron en los dos períodos, y esta vez por más plata.", monto: grupos.mas.m, clientes: grupos.mas.n },
    { clave: "volvieron", titulo: "Volvieron a pedir", explica: "No habían comprado el período anterior y esta vez sí (ya eran clientes).", monto: grupos.volvieron.m, clientes: grupos.volvieron.n },
    { clave: "nuevos", titulo: "Clientes nuevos", explica: "Su primera compra entregada fue en este período.", monto: grupos.nuevos.m, clientes: grupos.nuevos.n },
    { clave: "tienda", titulo: "Tienda online", explica: "Cambio en las ventas de la tienda (minoristas).", monto: dTienda, clientes: 0 },
  ];
  if (Math.abs(resto) >= 1) puente.push({ clave: "otros", titulo: "Otros", explica: "Comprobantes sin cliente asociado.", monto: resto, clientes: 0 });

  // Día a día (semana) o semana a semana (mes) contra el promedio de lo mismo en las 4 semanas anteriores
  const desglose: { nombre: string; sub: string; a: number; b: number; pedidos: number }[] = [];
  if (modo === "semana") {
    const NOM = ["Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo", "Lunes"];
    for (let d = 0; d < 7; d++) {
      const f = sumarDias(ref, d);
      const hoyEs = filas.filter((x) => x.f === f);
      const h = [1, 2, 3, 4].filter((k) => semCompleta(sumarDias(f, -7 * k))).map((k) => filas.filter((x) => x.f === sumarDias(f, -7 * k)).reduce((t, x) => t + x.neto, 0));
      if (d === 5 && hoyEs.length === 0 && h.every((x) => x === 0)) continue;
      desglose.push({ nombre: NOM[d], sub: `${Number(f.slice(8))}/${Number(f.slice(5, 7))}${f > hoyStr ? " · todavía no llegó" : ""}`, a: hoyEs.reduce((t, x) => t + x.neto, 0), b: prom(h), pedidos: hoyEs.length });
    }
  } else {
    let ini = base.ini;
    while (ini <= base.fin) {
      const is = inicioSemana(ini), fs = sumarDias(is, 6);
      const a = is < base.ini ? base.ini : is, b = fs > base.fin ? base.fin : fs;
      const fi = filas.filter((x) => x.f >= a && x.f <= b);
      const h = [1, 2, 3, 4].filter((k) => semCompleta(sumarDias(is, -7 * k))).map((k) => filas.filter((x) => x.f >= sumarDias(is, -7 * k) && x.f <= sumarDias(fs, -7 * k)).reduce((t, x) => t + x.neto, 0));
      desglose.push({ nombre: `Semana ${Number(a.slice(8))}/${Number(a.slice(5, 7))} al ${Number(b.slice(8))}/${Number(b.slice(5, 7))}`, sub: a > hoyStr ? "todavía no llegó" : "", a: fi.reduce((t, x) => t + x.neto, 0), b: prom(h), pedidos: fi.length });
      ini = sumarDias(fs, 1);
    }
  }
  const contar = <T,>(lista: T[], f: (x: T) => string) => rangos.map((r) => lista.filter((x) => { const d = f(x); return d >= r.ini && d <= r.corte; }).length);
  const fall = contar(fallidos, (x) => dia(x.fecha)), canc = contar(cancelados, (x) => (x.fechaEntrega ? dia(x.fechaEntrega) : fechaAR(x.creadoEn)));
  const motivos = new Map<string, number>();
  for (const f of fallidos) { const d = dia(f.fecha); if (d >= base.ini && d <= base.corte) { const k = f.motivo.trim().toLowerCase() || "sin motivo"; motivos.set(k, (motivos.get(k) ?? 0) + 1); } }
  const fallas = { fallidas: { a: fall[0], previo: fall[1], prom: prom(fall.slice(1, 1 + nProm)) }, canceladas: { a: canc[0], previo: canc[1], prom: prom(canc.slice(1, 1 + nProm)) }, motivos: [...motivos.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([m, n]) => ({ motivo: m.charAt(0).toUpperCase() + m.slice(1), n })) };

  // 5) Nuevos y pauta
  const nuevos: Nuevo[] = [...P.entries()].filter(([id]) => esNuevo(id)).map(([id, v]) => ({ id, nombre: nom(id), vendedor: vend(id), pauta: !!cli.get(id)?.pauta, neto: v.neto, primera: primera.get(id) ?? "" })).sort((a, b) => b.neto - a.neto);
  const nuevosAntes = [...PQ.keys()].filter((id) => (primera.get(id) ?? "") >= rangos[1].ini && (primera.get(id) ?? "") <= rangos[1].fin);
  const nuevosResumen = { cantidad: nuevos.length, neto: nuevos.reduce((t, n) => t + n.neto, 0), pauta: nuevos.filter((n) => n.pauta).length, netoPauta: nuevos.filter((n) => n.pauta).reduce((t, n) => t + n.neto, 0), antesCantidad: nuevosAntes.length, antesNeto: nuevosAntes.reduce((t, id) => t + (PQ.get(id)?.neto ?? 0), 0), altas: altas.length, altasPauta: altas.filter((a) => a.pauta).length, altasSinCompra: altas.filter((a) => !P.has(a.id)).length };

  return {
    modo, ref, hoy: hoyStr, base, enCurso, K, nProm, hayAnterior, desdeSistema, rangos, A, Q, prom4, posicion, total: 1 + nValidos,
    concentracion, dejaron, volvieron, menos: menosTodos, mas: masTodos, parejos, minDif,
    puente, desglose, fallas, nuevos, nuevosResumen,
  };
}
export type ReporteClientes = Awaited<ReturnType<typeof reporteClientes>>;
