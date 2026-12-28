"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { bloquearVendedores, desbloquearVendedores, hayClaveVendedores, MIN_CLAVE_VENDEDORES, ponerClaveVendedores, vendedoresDesbloqueado } from "@/lib/claveVendedores";
import { db } from "@/lib/db";
import { esFechaValida, hoy } from "@/lib/fechas";
import { titulo } from "@/lib/mayusculas";
import { leerMonto } from "@/lib/numeros";
import { exigirOficina } from "@/lib/session";
import { MAX_COMISION_CLIENTE, vendedorEn } from "@/lib/vendedores";

export type EstadoVend = { ok?: string; error?: string } | undefined;

/** Vendedores ya no pide contraseña: cualquiera de oficina puede hacer todo (la contraseña quedó solo para Estadísticas). */
async function exigirAcceso() {
  return exigirOficina();
}
const refrescar = (extra?: string) => { revalidatePath("/comercial/vendedores"); revalidatePath("/comercial/vendedores/[id]", "page"); if (extra) revalidatePath(extra); };

/** A dónde volver tras entrar: solo pantallas de Comercial (el campo viene del formulario, así que se revisa). */
const destino = (f: FormData) => { const v = String(f.get("volver") ?? ""); return /^\/comercial(\/[a-z0-9-]*)*$/.test(v) ? v : "/comercial/vendedores"; };

// ── Contraseña del apartado ──────────────────────────────────────────────────────────────────────
const intentos = new Map<string, { n: number; hasta: number }>(); // bloqueo de 15 min tras 5 errores (en memoria, como el login)

export async function entrarVendedores(_: EstadoVend, f: FormData): Promise<EstadoVend> {
  const u = await exigirOficina();
  const t = intentos.get(u.id);
  if (t && t.hasta > Date.now() && t.n >= 5) return { error: "Demasiados intentos. Probá de nuevo en 15 minutos." };
  if (!(await desbloquearVendedores(String(f.get("clave") ?? "")))) {
    const n = (t && t.hasta > Date.now() ? t.n : 0) + 1;
    intentos.set(u.id, { n, hasta: Date.now() + 15 * 60_000 });
    return { error: "Contraseña incorrecta." };
  }
  intentos.delete(u.id);
  redirect(destino(f));
}

/** Primera vez (la crea un gerente), o cambiarla: la puede cambiar quien ya entró y, si se olvidó, un gerente. */
export async function guardarClaveVendedores(_: EstadoVend, f: FormData): Promise<EstadoVend> {
  const u = await exigirOficina();
  const hay = await hayClaveVendedores();
  const puede = u.rol === "DUENO" || (hay && (await vendedoresDesbloqueado()));
  if (!puede) return { error: "Solo un gerente puede crear la contraseña." };
  const nueva = String(f.get("nueva") ?? "");
  if (nueva.length < MIN_CLAVE_VENDEDORES) return { error: `Tiene que tener al menos ${MIN_CLAVE_VENDEDORES} caracteres.` };
  await ponerClaveVendedores(nueva);
  redirect(destino(f));
}

export async function salirVendedores() {
  await exigirOficina();
  await bloquearVendedores();
  redirect("/comercial");
}

// ── Vendedores ───────────────────────────────────────────────────────────────────────────────────
const leerPct = (txt: string): { pct: number | null } | { error: string } => {
  const t = txt.trim();
  if (!t) return { pct: null };
  const n = leerMonto(t);
  return n === null || n < 0 || n > 100 ? { error: "El % tiene que estar entre 0 y 100." } : { pct: n };
};

async function revisarUsuario(usuarioId: string | null, vendedorId: string | null): Promise<string | null> {
  if (!usuarioId) return null;
  const u = await db.usuario.findUnique({ where: { id: usuarioId }, select: { rol: true, vendedor: { select: { id: true } } } });
  if (!u || u.rol !== "VENDEDOR") return "Ese usuario no tiene rol Vendedor (se cambia en Usuarios).";
  if (u.vendedor && u.vendedor.id !== vendedorId) return "Ese usuario ya está enlazado a otro vendedor.";
  return null;
}

/** Alta y edición de un vendedor: nombre, % de comisión y (opcional) el usuario con el que entra al sistema. */
export async function guardarVendedor(id: string | null, _: EstadoVend, f: FormData): Promise<EstadoVend> {
  await exigirAcceso();
  const nombre = titulo(String(f.get("nombre") ?? "").trim());
  if (nombre.length < 2) return { error: "Falta el nombre." };
  const pct = leerPct(String(f.get("pct") ?? ""));
  if ("error" in pct) return pct;
  const usuarioId = String(f.get("usuarioId") ?? "") || null;
  const mal = await revisarUsuario(usuarioId, id);
  if (mal) return { error: mal };
  const igual = await db.vendedor.findFirst({ where: { nombre: { equals: nombre, mode: "insensitive" }, ...(id ? { NOT: { id } } : {}) } });
  if (igual) return { error: "Ya hay un vendedor con ese nombre." };
  if (id) {
    await db.vendedor.update({ where: { id }, data: { nombre, comisionPct: pct.pct, usuarioId } });
    refrescar(`/comercial/vendedores/${id}`);
    return { ok: "Cambios guardados." };
  }
  const v = await db.vendedor.create({ data: { nombre, comisionPct: pct.pct, usuarioId } });
  refrescar();
  redirect(`/comercial/vendedores/${v.id}`);
}

/** Dar de baja (queda en la lista, sin poder asignarle clientes nuevos; su usuario deja de entrar) o de alta. */
export async function cambiarActivoVendedor(id: string) {
  await exigirAcceso();
  const v = await db.vendedor.findUnique({ where: { id }, select: { activo: true } });
  if (!v) return;
  await db.vendedor.update({ where: { id }, data: { activo: !v.activo } });
  refrescar(`/comercial/vendedores/${id}`);
}

/** Eliminar un vendedor: sus clientes quedan sin vendedor. Pide confirmar en pantalla. */
export async function eliminarVendedor(id: string) {
  await exigirAcceso();
  await db.vendedor.delete({ where: { id } });
  refrescar();
  redirect("/comercial/vendedores");
}

// ── Asignar clientes ─────────────────────────────────────────────────────────────────────────────
/** Cambia el vendedor de varios clientes y deja anotado desde cuándo vale (así cada venta cuenta para el vendedor que tenía el cliente ese día). */
async function asignar(uId: string, vendedorId: string | null, clienteIds: string[], desde: string, registros?: string[]) {
  let n = 0;
  for (const clienteId of clienteIds) {
    const c = await db.cliente.findUnique({ where: { id: clienteId }, select: { vendedorId: true } });
    if (!c || (c.vendedorId ?? null) === vendedorId) continue;
    const [reg] = await db.$transaction([
      db.asignacionVendedor.create({ data: { clienteId, vendedorId, anteriorId: c.vendedorId, desde, propuestoPor: uId, resueltoPor: uId, resueltoEn: new Date(), estado: "APROBADA" } }),
      db.cliente.update({ where: { id: clienteId }, data: { vendedorId } }),
    ]);
    registros?.push(reg.id);
    n++;
  }
  return n;
}
const primeroDeMes = () => `${hoy().slice(0, 7)}-01`;
const leerDesde = (f: FormData) => { const d = String(f.get("desde") ?? "").trim() || primeroDeMes(); return esFechaValida(d) && d <= hoy() ? d : null; };

/** Un solo paso: los clientes tildados pasan a ser de este vendedor y los destildados quedan sin vendedor. */
export async function guardarClientesDeVendedor(vendedorId: string, _: EstadoVend, f: FormData): Promise<EstadoVend> {
  const u = await exigirAcceso();
  const v = await db.vendedor.findUnique({ where: { id: vendedorId }, select: { activo: true } });
  if (!v) return { error: "No encontré al vendedor." };
  const desde = leerDesde(f);
  if (!desde) return { error: "La fecha no es válida (no puede ser futura)." };
  const tildados = new Set(f.getAll("clienteId").map(String));
  const actuales = (await db.cliente.findMany({ where: { vendedorId }, select: { id: true } })).map((c) => c.id);
  const agregar = [...tildados].filter((id) => !actuales.includes(id));
  if (agregar.length && !v.activo) return { error: "Este vendedor está de baja: primero dalo de alta." };
  const sacar = actuales.filter((id) => !tildados.has(id));
  const a = await asignar(u.id, vendedorId, agregar, desde);
  const b = await asignar(u.id, null, sacar, desde);
  refrescar(`/comercial/vendedores/${vendedorId}`);
  return { ok: a + b === 0 ? "No había cambios." : `Listo: ${a} ${a === 1 ? "cliente agregado" : "clientes agregados"}${b ? `, ${b} ${b === 1 ? "quitado" : "quitados"}` : ""}.` };
}

/**
 * Une dos vendedores que en realidad son la misma persona (ej. "Migue" y "Miguel"): todo lo del primero (clientes, historial de
 * cambios, usuario para entrar) pasa al segundo y el primero se elimina. Las ventas pasadas cuentan para el que queda.
 */
export async function unirVendedores(origenId: string, destinoId: string): Promise<EstadoVend> {
  await exigirAcceso();
  if (origenId === destinoId) return { error: "Elegí otro vendedor." };
  const [o, d] = await Promise.all([db.vendedor.findUnique({ where: { id: origenId } }), db.vendedor.findUnique({ where: { id: destinoId } })]);
  if (!o || !d) return { error: "No encontré al vendedor." };
  const clientes = await db.cliente.count({ where: { vendedorId: origenId } });
  await db.$transaction([
    db.cliente.updateMany({ where: { vendedorId: origenId }, data: { vendedorId: destinoId } }),
    db.asignacionVendedor.updateMany({ where: { vendedorId: origenId }, data: { vendedorId: destinoId } }),
    db.asignacionVendedor.updateMany({ where: { anteriorId: origenId }, data: { anteriorId: destinoId } }),
    // el usuario con el que entra pasa al que queda (si este no tenía uno) y el % se conserva si el que queda no tenía
    db.vendedor.update({ where: { id: origenId }, data: { usuarioId: null } }),
    db.vendedor.update({ where: { id: destinoId }, data: { usuarioId: d.usuarioId ?? o.usuarioId, comisionPct: d.comisionPct ?? o.comisionPct } }),
    db.vendedor.delete({ where: { id: origenId } }),
  ]);
  refrescar();
  redirect(`/comercial/vendedores/${destinoId}?unido=${encodeURIComponent(`${o.nombre} (${clientes} ${clientes === 1 ? "cliente" : "clientes"})`)}`);
}

/** Pasa un comisionista que estaba escrito en las fichas (ej. Migue 8%) a la lista de vendedores con todos sus clientes. */
export async function importarComisionista(comisionista: string, nuevoNombre?: string): Promise<EstadoVend> {
  const u = await exigirAcceso();
  const clientes = await db.cliente.findMany({ where: { comisionista: { equals: comisionista, mode: "insensitive" }, vendedorId: null }, select: { id: true, comisionPct: true } });
  if (clientes.length === 0) return { error: "No encontré clientes con ese comisionista." };
  const nombre = titulo((nuevoNombre ?? "").trim() || comisionista);
  let v = await db.vendedor.findFirst({ where: { nombre: { equals: nombre, mode: "insensitive" } } });
  const pct = Math.max(...clientes.map((c) => Number(c.comisionPct ?? 0)));
  if (!v) v = await db.vendedor.create({ data: { nombre, comisionPct: pct || null } });
  const n = await asignar(u.id, v.id, clientes.map((c) => c.id), primeroDeMes());
  refrescar();
  return { ok: `${nombre}: ${n} ${n === 1 ? "cliente" : "clientes"}.` };
}

/**
 * Deshace un cambio de clientes entre vendedores (varios clientes juntos): cada cliente vuelve al vendedor que tenía antes y el cambio
 * queda marcado como deshecho (no se borra), así las comisiones vuelven a contar como si no hubiera pasado. Solo se deshace un cliente si
 * todavía sigue como lo dejó ese cambio (si después se lo volvió a mover, se saltea).
 */
export async function deshacerCambioClientes(ids: string[]): Promise<EstadoVend> {
  const u = await exigirAcceso();
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > 2000) return { error: "No hay nada para deshacer." };
  const regs = await db.asignacionVendedor.findMany({ where: { id: { in: ids.map(String) }, estado: "APROBADA" } });
  const vendedoresExisten = new Set((await db.vendedor.findMany({ select: { id: true } })).map((v) => v.id));
  let hechos = 0, salteados = 0;
  for (const r of regs) {
    const c = await db.cliente.findUnique({ where: { id: r.clienteId }, select: { vendedorId: true } });
    if (!c || (c.vendedorId ?? null) !== (r.vendedorId ?? null) || (r.anteriorId && !vendedoresExisten.has(r.anteriorId))) { salteados++; continue; }
    await db.$transaction([
      db.cliente.update({ where: { id: r.clienteId }, data: { vendedorId: r.anteriorId ?? null } }),
      db.asignacionVendedor.update({ where: { id: r.id }, data: { estado: "RECHAZADA", resueltoPor: u.id, resueltoEn: new Date() } }),
    ]);
    hechos++;
  }
  refrescar();
  return { ok: `Listo: ${hechos} ${hechos === 1 ? "cliente volvió" : "clientes volvieron"} a como estaban.${salteados ? ` ${salteados} no se tocaron (ya habían cambiado de nuevo).` : ""}` };
}

/**
 * Pasa uno o varios clientes a un vendedor (o a la fábrica, vendedorId vacío) desde una fecha. Devuelve los registros creados para
 * poder deshacerlo enseguida con "Deshacer". Lo usa la hoja de Vendedores (un cliente con su desplegable, o varios tildados).
 */
export async function moverClientes(clienteIds: string[], vendedorId: string, desde: string): Promise<{ ok?: string; error?: string; registros?: string[] }> {
  const u = await exigirAcceso();
  if (!Array.isArray(clienteIds) || clienteIds.length === 0 || clienteIds.length > 1000) return { error: "Elegí al menos un cliente." };
  if (!esFechaValida(desde) || desde > hoy()) return { error: "La fecha no es válida (no puede ser futura)." };
  let nombre = "la fábrica";
  if (vendedorId) {
    const v = await db.vendedor.findUnique({ where: { id: vendedorId }, select: { nombre: true, activo: true } });
    if (!v) return { error: "No encontré al vendedor." };
    if (!v.activo) return { error: `${v.nombre} está de baja: primero dalo de alta.` };
    nombre = v.nombre;
  }
  const registros: string[] = [];
  const n = await asignar(u.id, vendedorId || null, clienteIds.map(String), desde, registros);
  refrescar();
  if (n === 0) return { ok: "No había cambios." };
  return { ok: `${n} ${n === 1 ? "cliente pasó" : "clientes pasaron"} a ${nombre}.`, registros };
}

/**
 * Hace que los clientes que HOY tiene un vendedor cuenten para él desde una fecha anterior (ej. el 1/11), para que sus comisiones de ese
 * período no queden en la fábrica. Se saltean los clientes que en ese tiempo ya tuvieron OTRO vendedor (ej. los que eran de Diego) y los que
 * ya cuentan desde esa fecha. Cada cambio queda anotado y se puede deshacer con "Deshacer".
 */
export async function contarDesde(vendedorId: string, desde: string, incluirOtros = false): Promise<{ ok?: string; error?: string; registros?: string[] }> {
  const u = await exigirAcceso();
  if (!esFechaValida(desde) || desde > hoy()) return { error: "La fecha no es válida (no puede ser futura)." };
  const v = await db.vendedor.findUnique({ where: { id: vendedorId }, select: { nombre: true } });
  if (!v) return { error: "No encontré al vendedor." };
  const clientes = await db.cliente.findMany({ where: { vendedorId }, select: { id: true, nombre: true } });
  const cambios = await db.asignacionVendedor.findMany({ where: { clienteId: { in: clientes.map((c) => c.id) }, estado: "APROBADA" } });
  const porCliente = new Map<string, typeof cambios>();
  for (const c of cambios) porCliente.set(c.clienteId, [...(porCliente.get(c.clienteId) ?? []), c]);
  const registros: string[] = [];
  let otro = 0, yaCuenta = 0, contados = 0;
  const saltados: string[] = [];
  for (const c of clientes) {
    const hist = [...(porCliente.get(c.id) ?? [])].sort((a, b) => (a.resueltoEn?.getTime() ?? 0) - (b.resueltoEn?.getTime() ?? 0));
    if (hist.some((h) => (h.vendedorId && h.vendedorId !== vendedorId) || (h.anteriorId && h.anteriorId !== vendedorId)) && !incluirOtros) { otro++; saltados.push(c.nombre); continue; }
    // Fechas en las que hay que asegurar que cuente para este vendedor: la elegida y cada cambio posterior (que podría devolverlo a otro).
    const dia = (h: (typeof hist)[number]) => h.desde ?? (h.resueltoEn ? h.resueltoEn.toISOString().slice(0, 10) : desde);
    const puntos = [...new Set([desde, ...hist.map(dia).filter((d) => d > desde)])];
    const faltan = puntos.filter((d) => vendedorEn(hist, d, vendedorId) !== vendedorId);
    if (faltan.length === 0) { yaCuenta++; continue; }
    for (const d of faltan) {
      const r = await db.asignacionVendedor.create({ data: { clienteId: c.id, vendedorId, anteriorId: null, desde: d, propuestoPor: u.id, resueltoPor: u.id, resueltoEn: new Date(), estado: "APROBADA" } });
      registros.push(r.id);
    }
    contados++;
  }
  refrescar(`/comercial/vendedores/${vendedorId}`);
  const partes = [`${contados} ${contados === 1 ? "cliente cuenta" : "clientes cuentan"} para ${v.nombre} desde el ${desde.split("-").reverse().join("/")}`];
  if (otro) partes.push(`${otro} se saltearon porque antes tuvieron otro vendedor (${saltados.slice(0, 12).join(", ")}${saltados.length > 12 ? "…" : ""})`);
  if (yaCuenta) partes.push(`${yaCuenta} ya contaban desde esa fecha`);
  return { ok: partes.join(" · ") + ".", registros };
}

/**
 * % de comisión propio de un cliente (ej. Migue cierra un cliente y se le deja al 4%). Vacío = vuelve a usar el % de su vendedor.
 * Vale para todas las ventas del cliente (también las ya hechas), como el % del vendedor.
 */
export async function guardarComisionCliente(clienteId: string, texto: string): Promise<{ ok?: string; error?: string }> {
  await exigirAcceso();
  const r = leerPct(texto);
  if ("error" in r) return { error: r.error };
  if (r.pct != null && r.pct > MAX_COMISION_CLIENTE) return { error: `La comisión de un cliente va de 0 a ${MAX_COMISION_CLIENTE}%.` };
  await db.cliente.update({ where: { id: clienteId }, data: { comisionVendedorPct: r.pct } });
  refrescar("/comercial/estadisticas");
  return { ok: r.pct == null ? "Vuelve a usar el % de su vendedor." : `Comisión de este cliente: ${String(r.pct).replace(".", ",")}%.` };
}
