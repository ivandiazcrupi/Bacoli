"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { mayus, oracion, titulo } from "@/lib/mayusculas";
import { leerMonto } from "@/lib/numeros";
import { exigirOficina } from "@/lib/session";
import { MAX_COMISION_CLIENTE } from "@/lib/vendedores";
import { esquemaCliente, esquemaSucursal, valoresDe, type EstadoForm } from "./validacion";

type DatosSucursal = ReturnType<typeof esquemaSucursal.parse>;
const sucursalEnMayuscula = (d: DatosSucursal) => ({ ...d, alias: mayus(d.alias), direccion: titulo(d.direccion), barrio: mayus(d.barrio), comentario: d.comentario ? oracion(d.comentario) : d.comentario, razonSocial: d.razonSocial ? mayus(d.razonSocial) : null, cuit: d.cuit ? d.cuit.replace(/\D/g, "") : null });

function datosCliente(d: ReturnType<typeof esquemaCliente.parse>) {
  return {
    ...d,
    nombre: mayus(d.nombre),
    razonSocial: mayus(d.razonSocial),
    cuit: d.cuit ? d.cuit.replace(/\D/g, "") : null,
    // Si "sin límite", no se guardan los topes.
    maxPedidosImpagos: d.sinLimite ? null : d.maxPedidosImpagos,
    maxMonto: d.sinLimite ? null : d.maxMonto,
  };
}

export async function crearCliente(_: EstadoForm, formData: FormData): Promise<EstadoForm> {
  await exigirOficina();
  const valores = valoresDe(formData);
  const cliente = esquemaCliente.safeParse(Object.fromEntries(formData));
  if (!cliente.success) return { error: cliente.error.issues[0].message, valores };
  const sucursal = esquemaSucursal.safeParse(Object.fromEntries(formData));
  if (!sucursal.success) return { error: sucursal.error.issues[0].message, valores };

  // Vendedor y comisión propia (opcionales, solo al crear): el % va de 0 a 8 y necesita un vendedor.
  const vendedorId = String(formData.get("vendedorId") ?? "").trim() || null;
  const pctTxt = String(formData.get("comisionPct") ?? "").trim();
  const pct = pctTxt ? leerMonto(pctTxt) : null;
  if (pctTxt && (pct === null || pct < 0 || pct > MAX_COMISION_CLIENTE)) return { error: `La comisión va de 0 a ${MAX_COMISION_CLIENTE}%.`, valores };
  if (pct !== null && !vendedorId) return { error: "Para cargar una comisión hay que elegir el vendedor.", valores };
  if (vendedorId && !(await db.vendedor.findFirst({ where: { id: vendedorId, activo: true }, select: { id: true } }))) return { error: "Ese vendedor no existe o está dado de baja.", valores };

  const creado = await db.cliente.create({
    data: { ...datosCliente(cliente.data), vendedorId, comisionVendedorPct: vendedorId ? pct : null, puntos: { create: { ...sucursalEnMayuscula(sucursal.data), cuit: null, razonSocial: null } } }, // el CUIT y la razón social del formulario son los del cliente, no los de la sucursal
  });
  revalidatePath("/clientes");
  redirect(`/clientes/${creado.id}`);
}

export async function actualizarCliente(id: string, _: EstadoForm, formData: FormData): Promise<EstadoForm> {
  await exigirOficina();
  const valores = valoresDe(formData);
  const cliente = esquemaCliente.safeParse(Object.fromEntries(formData));
  if (!cliente.success) return { error: cliente.error.issues[0].message, valores };

  await db.cliente.update({ where: { id }, data: datosCliente(cliente.data) });
  revalidatePath(`/clientes/${id}`);
  revalidatePath("/clientes");
  return { ok: "Cambios guardados." };
}

export async function cambiarActivoCliente(formData: FormData) {
  await exigirOficina();
  const id = String(formData.get("id"));
  const c = await db.cliente.findUnique({ where: { id } });
  if (!c) return;
  await db.cliente.update({ where: { id }, data: { activo: !c.activo } });
  revalidatePath(`/clientes/${id}`);
  revalidatePath("/clientes");
}

/** Borra un cliente (con sus sucursales y precios propios) solo si nunca tuvo movimiento: sin pedidos, cuenta, notas de crédito ni facturas de ARCA. Solo dueños. */
export async function eliminarCliente(_: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const usuario = await exigirOficina();
  if (usuario.rol !== "DUENO") return { error: "Solo un dueño puede eliminar un cliente." };
  const id = String(formData.get("id"));
  const c = await db.cliente.findUnique({ where: { id }, include: { _count: { select: { pedidos: true, movimientos: true, notasCredito: true } } } });
  if (!c) return { error: "El cliente ya no existe." };
  const cuit = (c.cuit ?? "").replace(/\D/g, "");
  const facturas = cuit ? await db.comprobanteArca.count({ where: { cuitReceptor: cuit } }) : 0;
  // Sin pedidos, notas de crédito ni facturas, y con la cuenta corriente en 0 (ej. un duplicado al que se le cargó un pedido y se lo pasaron a otro cliente),
  // se puede eliminar junto con esos renglones que suman 0. Pide la copia de seguridad reciente.
  const saldo = await db.movimientoCuenta.aggregate({ where: { clienteId: id }, _sum: { monto: true } });
  const enCero = Math.abs(Number(saldo._sum.monto ?? 0)) < 0.005;
  const soloMovimientosEnCero = c._count.pedidos === 0 && c._count.notasCredito === 0 && facturas === 0 && c._count.movimientos > 0 && enCero;
  if (c._count.pedidos + c._count.notasCredito > 0 || facturas > 0 || (c._count.movimientos > 0 && !soloMovimientosEnCero)) {
    return { error: `Este cliente tiene historial (${[`${c._count.pedidos} pedidos`, c._count.movimientos ? `${c._count.movimientos} movimientos de cuenta corriente${enCero ? "" : " con saldo"}` : "", c._count.notasCredito ? `${c._count.notasCredito} notas de crédito` : "", facturas ? `${facturas} facturas de ARCA` : ""].filter(Boolean).join(", ")}), por eso no se puede eliminar sin perder información. Usá “Desactivar”: deja de aparecer para pedidos nuevos y no se pierde nada. Podés anotar el motivo en la Observación.` };
  }
  if (soloMovimientosEnCero) {
    const empresa = await db.empresa.findUnique({ where: { id: "principal" }, select: { ultimaCopia: true } });
    if (!empresa?.ultimaCopia || Date.now() - empresa.ultimaCopia.getTime() > 30 * 60 * 1000) {
      return { error: "Este cliente solo tiene renglones de cuenta corriente que suman 0 (un pedido que se pasó a otro cliente). Para eliminarlo hay que borrarlos: primero bajá la copia de seguridad (Empresa → “Descargar copia ahora”, de los últimos 30 minutos) y volvé a probar." };
    }
    await db.movimientoCuenta.deleteMany({ where: { clienteId: id } });
  }
  await db.cliente.delete({ where: { id } }); // sus sucursales y precios propios se borran con él
  revalidatePath("/clientes");
  redirect("/clientes");
}

export async function guardarSucursal(clienteId: string, sucursalId: string | null, _: EstadoForm, formData: FormData): Promise<EstadoForm> {
  await exigirOficina();
  const valores = valoresDe(formData);
  const d = esquemaSucursal.safeParse(Object.fromEntries(formData));
  if (!d.success) return { error: d.error.issues[0].message, valores };

  if (sucursalId) {
    // El formulario ya no tiene "nombre": si no viene, se conserva el que tenía cargado.
    const { alias, ...resto } = sucursalEnMayuscula(d.data);
    await db.puntoEntrega.update({ where: { id: sucursalId, clienteId }, data: formData.has("alias") ? { ...resto, alias } : resto });
  } else {
    await db.puntoEntrega.create({ data: { ...sucursalEnMayuscula(d.data), clienteId } });
  }
  revalidatePath(`/clientes/${clienteId}`);
  return { ok: sucursalId ? "Sucursal guardada." : "Sucursal agregada." };
}

export async function cambiarActivoSucursal(formData: FormData) {
  await exigirOficina();
  const id = String(formData.get("id"));
  const p = await db.puntoEntrega.findUnique({ where: { id } });
  if (!p) return;
  await db.puntoEntrega.update({ where: { id }, data: { activo: !p.activo } });
  revalidatePath(`/clientes/${p.clienteId}`);
}

// Borrar una sucursal: solo si nunca tuvo pedidos (si no, se rompería el historial: ahí se desactiva) y si no es la única del cliente.
export async function eliminarSucursal(_: EstadoForm, formData: FormData): Promise<EstadoForm> {
  await exigirOficina();
  const id = String(formData.get("id"));
  const p = await db.puntoEntrega.findUnique({ where: { id }, include: { _count: { select: { pedidos: true } } } });
  if (!p) return { error: "La sucursal ya no existe." };
  if (p._count.pedidos > 0) return { error: `Esta sucursal tiene ${p._count.pedidos} ${p._count.pedidos === 1 ? "pedido" : "pedidos"} en el historial, por eso no se puede eliminar. Usá “Desactivar”: deja de aparecer para pedidos nuevos y no se pierde nada.` };
  const otras = await db.puntoEntrega.count({ where: { clienteId: p.clienteId, NOT: { id } } });
  if (otras === 0) return { error: "Es la única sucursal del cliente: un cliente necesita al menos una. Agregá la otra primero, o desactivá el cliente." };
  await db.puntoEntrega.delete({ where: { id } });
  revalidatePath(`/clientes/${p.clienteId}`);
  return { ok: "Sucursal eliminada." };
}

// Campos "pe_<productoId>". Vacío = el cliente paga el precio de su lista.
export async function guardarPreciosEspeciales(clienteId: string, _: EstadoForm, formData: FormData): Promise<EstadoForm> {
  await exigirOficina();
  const valores = valoresDe(formData);
  const productos = await db.producto.findMany({ where: { activo: true } });
  const operaciones = [];
  for (const p of productos) {
    const texto = String(formData.get(`pe_${p.id}`) ?? "");
    const precio = leerMonto(texto);
    if (texto.trim() && precio === null) return { error: `${p.nombre}: "${texto}" no es un precio válido.`, valores };
    operaciones.push(
      precio === null
        ? db.precioEspecial.deleteMany({ where: { clienteId, productoId: p.id } })
        : db.precioEspecial.upsert({
            where: { clienteId_productoId: { clienteId, productoId: p.id } },
            update: { precio },
            create: { clienteId, productoId: p.id, precio },
          }),
    );
  }
  await db.$transaction(operaciones);
  revalidatePath(`/clientes/${clienteId}`);
  revalidatePath("/clientes");
  return { ok: "Precios especiales guardados." };
}

/** Busca clientes por nombre, razón social o CUIT (para elegir con cuál unir un duplicado). */
export async function buscarClientes(q: string, excluirId: string): Promise<{ id: string; nombre: string; razonSocial: string | null; cuit: string | null; sucursales: number }[]> {
  await exigirOficina();
  const palabras = q.trim().split(/\s+/).filter(Boolean).slice(0, 5);
  if (palabras.length === 0) return [];
  const clientes = await db.cliente.findMany({
    where: { id: { not: excluirId }, AND: palabras.map((w) => { const c = { contains: w, mode: "insensitive" as const }; return { OR: [{ nombre: c }, { razonSocial: c }, { cuit: c }] }; }) },
    include: { _count: { select: { puntos: true } } },
    orderBy: { nombre: "asc" },
    take: 15,
  });
  return clientes.map((c) => ({ id: c.id, nombre: c.nombre, razonSocial: c.razonSocial, cuit: c.cuit, sucursales: c._count.puntos }));
}

/**
 * Une un cliente duplicado con el que queda: todas sus sucursales, pedidos, cuenta corriente, notas de crédito y precios propios pasan al cliente
 * de destino y el duplicado se elimina. Si el duplicado tenía otro CUIT, no se pierde: el destino lo toma (si no tenía) o las sucursales que pasan
 * lo llevan como CUIT propio, así las facturas de ARCA de ese CUIT siguen cayendo en el cliente. Solo dueños, con la copia de los últimos 30 min.
 */
export async function unirClientes(origenId: string, destinoId: string): Promise<{ ok: boolean; error?: string; mensaje?: string }> {
  const usuario = await exigirOficina();
  if (usuario.rol !== "DUENO") return { ok: false, error: "Solo un dueño puede unir clientes." };
  if (origenId === destinoId) return { ok: false, error: "Elegí un cliente distinto." };
  const empresa = await db.empresa.findUnique({ where: { id: "principal" }, select: { ultimaCopia: true } });
  if (!empresa?.ultimaCopia || Date.now() - empresa.ultimaCopia.getTime() > 30 * 60 * 1000) {
    return { ok: false, error: "Primero bajá la copia de seguridad (Empresa → “Descargar copia ahora”): tiene que ser de los últimos 30 minutos." };
  }
  const [origen, destino] = await Promise.all([
    db.cliente.findUnique({ where: { id: origenId }, include: { puntos: true, preciosEspeciales: true } }),
    db.cliente.findUnique({ where: { id: destinoId }, include: { preciosEspeciales: true } }),
  ]);
  if (!origen || !destino) return { ok: false, error: "No encontré uno de los clientes." };
  const cuitOrigen = (origen.cuit ?? "").replace(/\D/g, "");
  const cuitDestino = (destino.cuit ?? "").replace(/\D/g, "");

  const [pedidos, movimientos, notas] = await db.$transaction(async (tx) => {
    // CUIT: si es distinto no se pierde (ver arriba).
    const datosDestino: { cuit?: string; razonSocial?: string; observacion?: string } = {};
    if (cuitOrigen && cuitOrigen !== cuitDestino) {
      if (!cuitDestino) { datosDestino.cuit = cuitOrigen; if (!destino.razonSocial && origen.razonSocial) datosDestino.razonSocial = origen.razonSocial; }
      else await tx.puntoEntrega.updateMany({ where: { clienteId: origenId, cuit: null }, data: { cuit: cuitOrigen } });
    }
    if (origen.observacion) datosDestino.observacion = [destino.observacion, `(de ${origen.nombre}) ${origen.observacion}`].filter(Boolean).join("\n").slice(0, 500);
    if (Object.keys(datosDestino).length) await tx.cliente.update({ where: { id: destinoId }, data: datosDestino });

    await tx.puntoEntrega.updateMany({ where: { clienteId: origenId }, data: { clienteId: destinoId } });
    const p = await tx.pedido.updateMany({ where: { clienteId: origenId }, data: { clienteId: destinoId } });
    const m = await tx.movimientoCuenta.updateMany({ where: { clienteId: origenId }, data: { clienteId: destinoId } });
    const n = await tx.notaCredito.updateMany({ where: { clienteId: origenId }, data: { clienteId: destinoId } });
    // Precios propios: los del destino mandan; solo pasan los de productos que el destino no tenía.
    const yaTiene = new Set(destino.preciosEspeciales.map((x) => x.productoId));
    for (const pe of origen.preciosEspeciales) if (!yaTiene.has(pe.productoId)) await tx.precioEspecial.update({ where: { clienteId_productoId: { clienteId: origenId, productoId: pe.productoId } }, data: { clienteId: destinoId } });
    await tx.cliente.delete({ where: { id: origenId } }); // ya no le queda nada (sus sucursales pasaron al destino)
    return [p.count, m.count, n.count] as const;
  });
  revalidatePath("/clientes");
  revalidatePath("/pedidos", "layout");
  revalidatePath("/cuentas", "layout");
  return { ok: true, mensaje: `Listo: ${origen.nombre} se unió con ${destino.nombre}. Pasaron ${origen.puntos.length} sucursal(es), ${pedidos} pedido(s), ${movimientos} movimiento(s) de cuenta y ${notas} nota(s) de crédito.` };
}
