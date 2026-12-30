import { importeVigente } from "@/lib/cuenta";
import { db } from "@/lib/db";
import { aFecha, hoy, inicioSemana, sumarDias } from "@/lib/fechas";
import { focacciasDe, totalUnidades, unidadesPorSabor } from "@/lib/ruta";

// REPORTE COMERCIAL: no solo compara números; explica POR QUÉ cambió, DÓNDE y A QUIÉN hay que llamar.
// Compara las últimas N semanas completas (la semana de BACOLI va de martes a lunes) contra las N anteriores.
// Solo cuenta lo ENTREGADO (igual que Estadísticas). Solo mira datos: no cambia nada.

const fechaAR = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });
const dias = (a: string, b: string) => Math.round((aFecha(b).getTime() - aFecha(a).getTime()) / 86400000);
const mediana = (v: number[]) => { if (!v.length) return null; const s = [...v].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const prom = (v: number[]) => (v.length ? v.reduce((t, x) => t + x, 0) / v.length : 0);
const sinTildes = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const HISTORIA = 180; // días de historia que se miran para conocer el ritmo de cada cliente

export type Fila = { f: string; web: boolean; clienteId: string | null; barrio: string; zona: string; neto: number; uni: number; tomate: number; cebolla: number; pizzas: number; foc: number };

export type Totales = { pedidos: number; neto: number; uni: number; tomate: number; cebolla: number; pizzas: number; foc: number; clientes: number; ticket: number; pedidosPorCliente: number; uniPorPedido: number; precioUni: number; netoMay: number; netoWeb: number; pedidosMay: number; pedidosWeb: number };

export function totales(filas: Fila[]): Totales {
  const suma = (fn: (x: Fila) => number) => filas.reduce((t, x) => t + fn(x), 0);
  const may = filas.filter((x) => !x.web), web = filas.filter((x) => x.web);
  const clientes = new Set(may.map((x) => x.clienteId)).size;
  const netoMay = may.reduce((t, x) => t + x.neto, 0), uniMay = may.reduce((t, x) => t + x.uni, 0);
  return {
    pedidos: filas.length, neto: suma((x) => x.neto), uni: suma((x) => x.uni), tomate: suma((x) => x.tomate), cebolla: suma((x) => x.cebolla), pizzas: suma((x) => x.pizzas), foc: suma((x) => x.foc),
    clientes, ticket: filas.length ? suma((x) => x.neto) / filas.length : 0,
    pedidosPorCliente: clientes ? may.length / clientes : 0, uniPorPedido: may.length ? uniMay / may.length : 0, precioUni: uniMay ? netoMay / uniMay : 0,
    netoMay, netoWeb: web.reduce((t, x) => t + x.neto, 0), pedidosMay: may.length, pedidosWeb: web.length,
  };
}

export type Semana = { inicio: string; fin: string; enCurso: boolean; t: Totales };
export type Puente = { clave: string; titulo: string; detalle: string; monto: number; clientes: number };
export type Factor = { titulo: string; ayuda: string; a: number; b: number; fmt: "num" | "dec" | "pesos"; peso: number | null; sub?: boolean };
export type Corte = { nombre: string; a: number; b: number; clientesA: number; clientesB: number };
export type LlamadoCliente = {
  id: string; nombre: string; vendedor: string; barrio: string; telefono: string | null;
  ultima: string; sinEntrega: number; cada: number | null; entregas: number; uniHabitual: number; uniUltimo: number; valorMes: number; pistas: string[];
};
export type Llamados = { perdidos: LlamadoCliente[]; atrasados: LlamadoCliente[]; menos: LlamadoCliente[]; unaVez: LlamadoCliente[]; totalPerdidos: number; totalAtrasados: number; totalMenos: number; totalUnaVez: number; enJuego: number };

export async function reporteComercial(semanas: number) {
  const hoyStr = hoy();
  const semanaActual = inicioSemana(hoyStr);
  const ultimaCompleta = sumarDias(semanaActual, -7);
  const iniA = sumarDias(ultimaCompleta, -7 * (semanas - 1)), finA = sumarDias(ultimaCompleta, 6);
  const iniB = sumarDias(iniA, -7 * semanas), finB = sumarDias(iniA, -1);
  const iniSerie = sumarDias(ultimaCompleta, -7 * 11);
  const desde = [iniB, iniSerie, sumarDias(hoyStr, -HISTORIA)].sort()[0];
  const desdeDb = new Date(`${desde}T00:00:00Z`);

  const [pedidos, primeras, enCurso, fallidos, cancelados, leads] = await Promise.all([
    db.pedido.findMany({
      where: { estado: "ENTREGADO", origen: { in: ["MAYORISTA", "WEB"] }, OR: [{ fechaEntrega: { gte: desdeDb } }, { fechaEntrega: null, creadoEn: { gte: desdeDb } }] },
      include: { items: true, punto: { select: { barrio: true, zona: { select: { nombre: true } } } } },
    }),
    db.pedido.groupBy({ by: ["clienteId"], where: { estado: "ENTREGADO", clienteId: { not: null }, fechaEntrega: { not: null } }, _min: { fechaEntrega: true } }),
    db.pedido.findMany({ where: { estado: "PENDIENTE", clienteId: { not: null } }, select: { clienteId: true } }),
    db.intentoEntrega.findMany({ where: { fecha: { gte: new Date(`${iniB}T00:00:00Z`) } }, select: { fecha: true, motivo: true, pedido: { select: { clienteId: true } } } }),
    db.pedido.findMany({ where: { estado: "CANCELADO", origen: "MAYORISTA", OR: [{ fechaEntrega: { gte: new Date(`${iniB}T00:00:00Z`) } }, { fechaEntrega: null, creadoEn: { gte: new Date(`${iniB}T00:00:00Z`) } }] }, select: { clienteId: true, fechaEntrega: true, creadoEn: true, items: true } }),
    db.lead.findMany({ where: { estado: { notIn: ["GANADO", "PERDIDO"] } }, select: { id: true, nombre: true, telefono: true, estado: true, proximoContacto: true, creadoEn: true, vendedor: true, barrio: true } }),
  ]);

  const ids = [...new Set(pedidos.map((p) => p.clienteId).filter((x): x is string => !!x))];
  const clientesDb = await db.cliente.findMany({
    where: { id: { in: ids } },
    select: { id: true, nombre: true, activo: true, vendedor: { select: { nombre: true } }, puntos: { where: { activo: true }, select: { telefono: true, barrio: true } } },
  });
  const cli = new Map(clientesDb.map((c) => [c.id, c]));
  const primera = new Map(primeras.map((p) => [p.clienteId as string, p._min.fechaEntrega ? p._min.fechaEntrega.toISOString().slice(0, 10) : ""]));
  const conPedidoEnCurso = new Set(enCurso.map((p) => p.clienteId as string));

  const filas: Fila[] = pedidos.map((p) => {
    const web = p.origen === "WEB";
    const s = unidadesPorSabor(p.items), foc = focacciasDe(p.items);
    return {
      f: p.fechaEntrega ? p.fechaEntrega.toISOString().slice(0, 10) : fechaAR(p.creadoEn), web, clienteId: p.clienteId,
      barrio: p.punto?.barrio ?? "", zona: p.punto?.zona.nombre ?? "",
      neto: importeVigente(p.items, Number(p.ivaPct), "ENTREGADO", p.webTotal), uni: totalUnidades(s) + foc, tomate: s.tomate, cebolla: s.cebolla, pizzas: s.pizzas, foc,
    };
  });
  const entre = (a: string, b: string) => filas.filter((x) => x.f >= a && x.f <= b);
  const delA = entre(iniA, finA), delB = entre(iniB, finB);
  const A = totales(delA), B = totales(delB);

  const serie: Semana[] = Array.from({ length: 13 }, (_, i) => {
    const inicio = sumarDias(iniSerie, 7 * i), fin = sumarDias(inicio, 6);
    return { inicio, fin, enCurso: inicio === semanaActual, t: totales(entre(inicio, fin)) };
  });
  const completas = serie.filter((s) => !s.enCurso);
  const promedioSemanal = prom(completas.map((s) => s.t.neto));

  // ── 1. PUENTE: de dónde viene el cambio de facturación (cada cliente cae en un solo grupo) ──
  const netoPorCliente = (fs: Fila[]) => { const m = new Map<string, number>(); for (const x of fs) if (!x.web && x.clienteId) m.set(x.clienteId, (m.get(x.clienteId) ?? 0) + x.neto); return m; };
  const nA = netoPorCliente(delA), nB = netoPorCliente(delB);
  const grupos = { perdidos: { m: 0, n: 0 }, nuevos: { m: 0, n: 0 }, vuelven: { m: 0, n: 0 }, bajan: { m: 0, n: 0 }, suben: { m: 0, n: 0 } };
  for (const id of new Set([...nA.keys(), ...nB.keys()])) {
    const a = nA.get(id) ?? 0, b = nB.get(id) ?? 0, d = a - b;
    const g = b > 0 && a === 0 ? grupos.perdidos : b === 0 && a > 0 ? ((primera.get(id) ?? "") >= iniA ? grupos.nuevos : grupos.vuelven) : d < 0 ? grupos.bajan : grupos.suben;
    g.m += d; g.n += 1;
  }
  const puente: Puente[] = [
    { clave: "perdidos", titulo: "Dejaron de pedir", detalle: "pedían antes y ahora no", monto: grupos.perdidos.m, clientes: grupos.perdidos.n },
    { clave: "bajan", titulo: "Piden menos", detalle: "siguen, pero compran menos plata", monto: grupos.bajan.m, clientes: grupos.bajan.n },
    { clave: "suben", titulo: "Piden más", detalle: "siguen y compran más plata", monto: grupos.suben.m, clientes: grupos.suben.n },
    { clave: "vuelven", titulo: "Volvieron", detalle: "no pedían antes y ya eran clientes", monto: grupos.vuelven.m, clientes: grupos.vuelven.n },
    { clave: "nuevos", titulo: "Clientes nuevos", detalle: "primera entrega en el período", monto: grupos.nuevos.m, clientes: grupos.nuevos.n },
    { clave: "tienda", titulo: "Tienda online", detalle: "ventas a minoristas", monto: A.netoWeb - B.netoWeb, clientes: 0 },
  ];

  // ── 2. MOTOR: facturación = clientes × pedidos por cliente × ticket (y el ticket = unidades por pedido × precio por unidad) ──
  const lnTotal = A.netoMay > 0 && B.netoMay > 0 ? Math.log(A.netoMay / B.netoMay) : 0;
  const peso = (a: number, b: number) => (Math.abs(lnTotal) > 0.003 && a > 0 && b > 0 ? (Math.log(a / b) / lnTotal) * 100 : null);
  const tkA = A.pedidosMay ? A.netoMay / A.pedidosMay : 0, tkB = B.pedidosMay ? B.netoMay / B.pedidosMay : 0;
  const motor: Factor[] = [
    { titulo: "Clientes que pidieron", ayuda: "cuántos clientes distintos recibieron", a: A.clientes, b: B.clientes, fmt: "num", peso: peso(A.clientes, B.clientes) },
    { titulo: "Entregas por cliente", ayuda: "cuántas veces recibió cada uno", a: A.pedidosPorCliente, b: B.pedidosPorCliente, fmt: "dec", peso: peso(A.pedidosPorCliente, B.pedidosPorCliente) },
    { titulo: "Ticket por entrega", ayuda: "pesos por cada entrega", a: tkA, b: tkB, fmt: "pesos", peso: peso(tkA, tkB) },
    { titulo: "Unidades por entrega", ayuda: "cuánto lleva en cada entrega", a: A.uniPorPedido, b: B.uniPorPedido, fmt: "dec", peso: peso(A.uniPorPedido, B.uniPorPedido), sub: true },
    { titulo: "Pesos por unidad", ayuda: "precio promedio de lo que vendemos", a: A.precioUni, b: B.precioUni, fmt: "pesos", peso: peso(A.precioUni, B.precioUni), sub: true },
  ];

  // ── 3. DÓNDE: zonas, vendedores y barrios ──
  const corte = (clave: (x: Fila) => string): Corte[] => {
    const m = new Map<string, Corte & { sa: Set<string>; sb: Set<string> }>();
    const add = (fs: Fila[], lado: "a" | "b") => {
      for (const x of fs) {
        if (x.web) continue;
        const k = clave(x) || "Sin dato";
        const c = m.get(k) ?? { nombre: k, a: 0, b: 0, clientesA: 0, clientesB: 0, sa: new Set<string>(), sb: new Set<string>() };
        c[lado] += x.neto; (lado === "a" ? c.sa : c.sb).add(x.clienteId ?? "");
        m.set(k, c);
      }
    };
    add(delA, "a"); add(delB, "b");
    return [...m.values()].map((c) => ({ nombre: c.nombre, a: c.a, b: c.b, clientesA: c.sa.size, clientesB: c.sb.size })).sort((x, y) => (y.a + y.b) - (x.a + x.b));
  };
  const porZona = corte((x) => x.zona);
  const vendedorDe = (id: string | null) => (id && cli.get(id)?.vendedor?.nombre) || "Fábrica";
  const porVendedor = (() => {
    const m = new Map<string, Corte & { sa: Set<string>; sb: Set<string> }>();
    const add = (fs: Fila[], lado: "a" | "b") => {
      for (const x of fs) {
        if (x.web) continue;
        const k = vendedorDe(x.clienteId);
        const c = m.get(k) ?? { nombre: k, a: 0, b: 0, clientesA: 0, clientesB: 0, sa: new Set<string>(), sb: new Set<string>() };
        c[lado] += x.neto; (lado === "a" ? c.sa : c.sb).add(x.clienteId ?? "");
        m.set(k, c);
      }
    };
    add(delA, "a"); add(delB, "b");
    return [...m.values()].map((c) => ({ nombre: c.nombre, a: c.a, b: c.b, clientesA: c.sa.size, clientesB: c.sb.size })).sort((x, y) => (y.a + y.b) - (x.a + x.b));
  })();
  const barrios = corte((x) => x.barrio).filter((b) => b.nombre !== "Sin dato").map((b) => ({ ...b, delta: b.a - b.b }));
  const barriosCaen = [...barrios].filter((b) => b.delta < 0).sort((x, y) => x.delta - y.delta).slice(0, 6);
  const barriosSuben = [...barrios].filter((b) => b.delta > 0).sort((x, y) => y.delta - x.delta).slice(0, 4);

  // ── 4. A QUIÉN LLAMAR: cada cliente contra SU PROPIO ritmo ──
  const porClienteDias = new Map<string, Map<string, { uni: number; neto: number }>>();
  for (const x of filas) {
    if (x.web || !x.clienteId) continue;
    const d = porClienteDias.get(x.clienteId) ?? new Map<string, { uni: number; neto: number }>();
    const e = d.get(x.f) ?? { uni: 0, neto: 0 };
    e.uni += x.uni; e.neto += x.neto; d.set(x.f, e); porClienteDias.set(x.clienteId, d);
  }
  const fallosPorCliente = new Map<string, { n: number; ultimo: string }>();
  for (const f of fallidos) {
    const id = f.pedido.clienteId; if (!id) continue;
    const e = fallosPorCliente.get(id) ?? { n: 0, ultimo: "" };
    e.n += 1; e.ultimo = f.motivo; fallosPorCliente.set(id, e);
  }
  const cancelPorCliente = new Map<string, number>();
  for (const c of cancelados) if (c.clienteId) cancelPorCliente.set(c.clienteId, (cancelPorCliente.get(c.clienteId) ?? 0) + 1);
  const recambioPorCliente = new Map<string, number>();
  for (const p of pedidos) {
    if (!p.clienteId) continue;
    const u = p.items.filter((i) => i.sinCargo > 0 && /recambio/i.test(i.motivoSinCargo ?? "")).reduce((t, i) => t + i.sinCargo, 0);
    if (u > 0) recambioPorCliente.set(p.clienteId, (recambioPorCliente.get(p.clienteId) ?? 0) + u);
  }

  const llamados: Llamados = { perdidos: [], atrasados: [], menos: [], unaVez: [], totalPerdidos: 0, totalAtrasados: 0, totalMenos: 0, totalUnaVez: 0, enJuego: 0 };
  const hace90 = sumarDias(hoyStr, -90);
  const todos: { c: LlamadoCliente; tipo: "perdidos" | "atrasados" | "menos" | "unaVez" }[] = [];
  for (const [id, d] of porClienteDias) {
    const c = cli.get(id);
    if (!c || !c.activo) continue; // clientes dados de baja no se llaman
    if (conPedidoEnCurso.has(id)) continue; // ya tiene un pedido en camino
    const fechas = [...d.keys()].sort();
    const ultima = fechas[fechas.length - 1];
    const sinEntrega = dias(ultima, hoyStr);
    const gaps = fechas.slice(1).map((f, i) => dias(fechas[i], f));
    const cada = mediana(gaps);
    const unis = fechas.map((f) => d.get(f)!.uni);
    const uniUltimo = unis[unis.length - 1];
    const previas = unis.slice(0, -2);
    const uniHabitual = previas.length >= 2 ? (mediana(previas) as number) : (mediana(unis) as number);
    const valorMes = fechas.filter((f) => f >= hace90).reduce((t, f) => t + d.get(f)!.neto, 0) / 3;
    const tel = c.puntos.map((p) => p.telefono).find((t) => t && t.replace(/\D/g, "").length >= 8) ?? null;
    const barrio = c.puntos.length === 1 ? c.puntos[0].barrio : c.puntos.length > 1 ? `${c.puntos.length} sucursales` : "";
    const pistas: string[] = [];
    const fa = fallosPorCliente.get(id); if (fa) pistas.push(`${fa.n} entrega${fa.n > 1 ? "s" : ""} fallida${fa.n > 1 ? "s" : ""} (último motivo: “${fa.ultimo}”)`);
    const ca = cancelPorCliente.get(id); if (ca) pistas.push(`${ca} pedido${ca > 1 ? "s" : ""} cancelado${ca > 1 ? "s" : ""}`);
    const re = recambioPorCliente.get(id); if (re) pistas.push(`${re} unidad${re > 1 ? "es" : ""} de recambio`);
    if (unis.length >= 4 && uniUltimo < uniHabitual * 0.7) pistas.push(`su último pedido (${Math.round(uniUltimo)} u.) fue menor al habitual (${Math.round(uniHabitual)} u.)`);
    const fila: LlamadoCliente = { id, nombre: c.nombre, vendedor: vendedorDe(id), barrio, telefono: tel, ultima, sinEntrega, cada, entregas: fechas.length, uniHabitual, uniUltimo, valorMes, pistas };

    const razon = cada && cada > 0 ? sinEntrega / cada : 0;
    if (fechas.length === 1) {
      if (primera.get(id) && (primera.get(id) as string) >= sumarDias(hoyStr, -HISTORIA) && sinEntrega >= 14 && sinEntrega <= 90) todos.push({ c: fila, tipo: "unaVez" });
    } else if (cada !== null && ((razon >= 3 && sinEntrega >= 21) || sinEntrega >= 60)) todos.push({ c: fila, tipo: "perdidos" });
    else if (cada !== null && razon >= 1.5 && sinEntrega >= 10) todos.push({ c: fila, tipo: "atrasados" });
    else if (unis.length >= 5) {
      const ult = prom(unis.slice(-2)), antes = prom(unis.slice(0, -2));
      if (antes > 0 && ult < antes * 0.7 && sinEntrega <= (cada ?? 30) * 1.5) todos.push({ c: { ...fila, uniHabitual: antes, uniUltimo: ult }, tipo: "menos" });
    }
  }
  const TOPE = { perdidos: 15, atrasados: 15, menos: 10, unaVez: 8 };
  for (const t of ["perdidos", "atrasados", "menos", "unaVez"] as const) {
    const lista = todos.filter((x) => x.tipo === t).map((x) => x.c).sort((a, b) => b.valorMes - a.valorMes);
    llamados[t] = lista.slice(0, TOPE[t]);
    const total = t === "perdidos" ? "totalPerdidos" : t === "atrasados" ? "totalAtrasados" : t === "menos" ? "totalMenos" : "totalUnaVez";
    llamados[total] = lista.length;
    if (t !== "unaVez") llamados.enJuego += lista.reduce((s, c) => s + c.valorMes, 0);
  }

  // ── 5. LO QUE SE NOS ESCAPA: entregas fallidas, cancelaciones y recambios ──
  const enA = (f: string) => f >= iniA && f <= finA, enB = (f: string) => f >= iniB && f <= finB;
  const fallA = fallidos.filter((x) => enA(x.fecha.toISOString().slice(0, 10))), fallB = fallidos.filter((x) => enB(x.fecha.toISOString().slice(0, 10)));
  const motivos = new Map<string, number>();
  for (const f of fallA) { const k = sinTildes(f.motivo.trim().toLowerCase()) || "sin motivo"; motivos.set(k, (motivos.get(k) ?? 0) + 1); }
  const topMotivos = [...motivos.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([m, n]) => ({ motivo: m.charAt(0).toUpperCase() + m.slice(1), n }));
  const fechaC = (c: { fechaEntrega: Date | null; creadoEn: Date }) => (c.fechaEntrega ? c.fechaEntrega.toISOString().slice(0, 10) : fechaAR(c.creadoEn));
  const cancA = cancelados.filter((c) => enA(fechaC(c))), cancB = cancelados.filter((c) => enB(fechaC(c)));
  const uniCanc = (cs: typeof cancelados) => cs.reduce((t, c) => { const s = unidadesPorSabor(c.items); return t + totalUnidades(s) + focacciasDe(c.items); }, 0);
  const recambios = (fs: string[]) => pedidos.filter((p) => { const f = p.fechaEntrega ? p.fechaEntrega.toISOString().slice(0, 10) : fechaAR(p.creadoEn); return fs[0] <= f && f <= fs[1]; })
    .reduce((t, p) => t + p.items.filter((i) => i.sinCargo > 0 && /recambio/i.test(i.motivoSinCargo ?? "")).reduce((s, i) => s + i.sinCargo, 0), 0);
  const escapes = {
    fallidasA: fallA.length, fallidasB: fallB.length, motivos: topMotivos,
    canceladosA: cancA.length, canceladosB: cancB.length, uniCancA: uniCanc(cancA), uniCancB: uniCanc(cancB),
    recambiosA: recambios([iniA, finA]), recambiosB: recambios([iniB, finB]),
    clientesConFallas: new Set(fallA.map((f) => f.pedido.clienteId).filter(Boolean)).size,
  };

  // ── 6. LOS QUE SOSTIENEN: top 10, nuevos ──
  const nombre = (id: string) => cli.get(id)?.nombre ?? "—";
  const totalMayA = [...nA.values()].reduce((t, x) => t + x, 0);
  const top = [...nA.entries()].sort((a, b) => b[1] - a[1]);
  const top10 = top.slice(0, 10).map(([id, neto]) => ({ id, nombre: nombre(id), neto, antes: nB.get(id) ?? 0, peso: totalMayA ? (neto / totalMayA) * 100 : 0, vendedor: vendedorDe(id) }));
  const concentracion = totalMayA ? (top.slice(0, 10).reduce((t, [, x]) => t + x, 0) / totalMayA) * 100 : 0;
  const nuevos = [...nA.entries()].filter(([id]) => (primera.get(id) ?? "") >= iniA && (primera.get(id) ?? "") <= finA).sort((a, b) => b[1] - a[1]).map(([id, neto]) => ({ id, nombre: nombre(id), neto, vendedor: vendedorDe(id) }));

  // ── 7. LEADS: posibles clientes que esperan una respuesta ──
  const leadsParados = leads
    .filter((l) => (l.proximoContacto && l.proximoContacto <= hoyStr) || (l.estado === "NUEVO" && dias(fechaAR(l.creadoEn), hoyStr) >= 3))
    .map((l) => ({ id: l.id, nombre: l.nombre, telefono: l.telefono, estado: l.estado, vendedor: l.vendedor, barrio: l.barrio, atraso: l.proximoContacto ? Math.max(0, dias(l.proximoContacto, hoyStr)) : dias(fechaAR(l.creadoEn), hoyStr) }))
    .sort((a, b) => b.atraso - a.atraso);

  return {
    hoy: hoyStr, semanas, iniA, finA, iniB, finB, A, B, serie, promedioSemanal, puente, motor,
    sabores: [
      { nombre: "Prepizza tomate", a: A.tomate, b: B.tomate },
      { nombre: "Prepizza cebolla", a: A.cebolla, b: B.cebolla },
      { nombre: "Pizzas por unidad", a: A.pizzas, b: B.pizzas },
      { nombre: "Focaccias", a: A.foc, b: B.foc },
    ],
    donde: { zonas: porZona, vendedores: porVendedor, barriosCaen, barriosSuben },
    llamados, escapes, top10, concentracion, nuevos, leadsParados, leadsTotal: leads.length,
    activosA: A.clientes, activosB: B.clientes,
  };
}

export type ReporteComercial = Awaited<ReturnType<typeof reporteComercial>>;
