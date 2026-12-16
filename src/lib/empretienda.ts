import { db } from "@/lib/db";
import { mayus, titulo } from "@/lib/mayusculas";
import { aplicarBarriosAprendidos, completarBarriosVacios } from "@/lib/empretienda-barrios";
import { casillaConfigurada, leerOrdenesDeGmail } from "@/lib/empretienda-imap";

/**
 * Pedidos de la tienda online (Empretienda). La planilla "Minorista" se llena sola con los mails de cada orden; el sistema la lee
 * (enlace "publicado en la web" en formato CSV, solo lectura) y arma un pedido por cada N° de orden nuevo. Una vez cargado, el pedido
 * es del sistema: si después cambia la planilla, no se vuelve a leer. No tiene cuenta corriente.
 */

export type RenglonPlanilla = { producto: string; tomate: number; cebolla: number };
export type PedidoPlanilla = { orden: string; localidad: string; cliente: string; direccion: string; telefono: string; monto: number | null; estado: string; renglones: RenglonPlanilla[] };

export type ItemNuevo = { productoId: string | null; nombre: string; sku: string | null; unidad: string; cantidad: number; paquetesPor: number };

const sinTildes = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().trim();

/** CSV con comillas, comas y saltos de línea dentro de una celda. */
export function leerCsv(texto: string): string[][] {
  const filas: string[][] = [];
  let fila: string[] = [];
  let celda = "";
  let entre = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (entre) {
      if (c === '"' && texto[i + 1] === '"') { celda += '"'; i++; }
      else if (c === '"') entre = false;
      else celda += c;
    } else if (c === '"') entre = true;
    else if (c === ",") { fila.push(celda); celda = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && texto[i + 1] === "\n") i++;
      fila.push(celda); filas.push(fila); fila = []; celda = "";
    } else celda += c;
  }
  if (celda !== "" || fila.length) { fila.push(celda); filas.push(fila); }
  return filas;
}

/** "$31.018" → 31018 · "$ 1.234,50" → 1234.5 · "31018" → 31018 */
export function leerPlata(t: string): number | null {
  const limpio = t.replace(/[^\d.,]/g, "");
  if (!limpio) return null;
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(limpio)) return Number(limpio.replace(/\./g, "").replace(",", "."));
  if (limpio.includes(",")) return Number(limpio.replace(/\./g, "").replace(",", "."));
  return Number(limpio);
}

const entero = (t: string) => {
  const n = parseInt(String(t ?? "").replace(/[^\d]/g, ""), 10);
  return Number.isFinite(n) ? n : 0;
};

/** Agrupa las filas de la planilla: un pedido empieza en la fila que trae el N° de pedido y sigue en las de abajo que tienen producto. */
export function leerPlanilla(csv: string): PedidoPlanilla[] {
  const filas = leerCsv(csv);
  const cabecera = filas.findIndex((f) => f.some((c) => sinTildes(c) === "PEDIDO") && f.some((c) => sinTildes(c) === "PRODUCTO"));
  if (cabecera < 0) return [];
  const idx = (nombre: string) => filas[cabecera].findIndex((c) => sinTildes(c) === nombre);
  const col = { localidad: idx("LOCALIDAD"), cliente: idx("CLIENTE"), pedido: idx("PEDIDO"), direccion: idx("DIRECCION"), telefono: idx("TELEFONO"), producto: idx("PRODUCTO"), tomate: idx("TOMATE"), cebolla: idx("CEBOLLA"), monto: idx("MONTO"), estado: idx("ESTADO") };
  const dato = (f: string[], i: number) => (i >= 0 ? (f[i] ?? "").trim() : "");

  const pedidos: PedidoPlanilla[] = [];
  let actual: PedidoPlanilla | null = null;
  for (const f of filas.slice(cabecera + 1)) {
    const orden = dato(f, col.pedido).replace(/[^\d]/g, "");
    if (orden) {
      actual = {
        orden,
        localidad: dato(f, col.localidad),
        cliente: dato(f, col.cliente),
        direccion: dato(f, col.direccion),
        telefono: dato(f, col.telefono),
        monto: leerPlata(dato(f, col.monto)),
        estado: dato(f, col.estado),
        renglones: [],
      };
      pedidos.push(actual);
    }
    const producto = dato(f, col.producto);
    if (actual && producto) actual.renglones.push({ producto, tomate: entero(dato(f, col.tomate)), cebolla: entero(dato(f, col.cebolla)) });
  }
  return pedidos;
}

export type Catalogo = { tomate: { id: string; nombre: string; sku: string | null } | null; cebolla: { id: string; nombre: string; sku: string | null } | null };

/**
 * De los renglones de la planilla a los renglones del pedido. La tienda siempre vende en paquetes:
 * "Prepizza Napolitana" = paquetes de PREPIZZA TOMATE · "Prepizza Cebolla" = paquetes de PREPIZZA CEBOLLA ·
 * "Tomate + Cebolla" = un paquete de cada una · "Combo Napolitano" = un renglón propio que ocupa 2 paquetes ·
 * cualquier otro producto de la tienda queda cargado con su nombre.
 */
export function armarItems(renglones: RenglonPlanilla[], cat: Catalogo): ItemNuevo[] {
  const deCatalogo = new Map<string, ItemNuevo>();
  const otros: ItemNuevo[] = [];
  const sumar = (p: Catalogo["tomate"], cantidad: number) => {
    if (!p || cantidad <= 0) return;
    const previo = deCatalogo.get(p.id);
    if (previo) previo.cantidad += cantidad;
    else deCatalogo.set(p.id, { productoId: p.id, nombre: p.nombre, sku: p.sku, unidad: "paquete", cantidad, paquetesPor: 1 });
  };
  for (const r of renglones) {
    const texto = sinTildes(r.producto);
    const prefijo = r.producto.match(/^\s*(\d+)\s*[xX]\s+(.+)$/);
    const cantidadTexto = prefijo ? Number(prefijo[1]) : 1;
    if (texto.includes("COMBO") && /NAPOLITANO|TOSCANO|NAVIDE|MADRE|FOCACCIA/.test(texto)) {
      // Semana de la madre: la tienda le cambió el nombre y trae 2 focaccias gratis. Se carga siempre con el nombre del sistema.
      // COMBO TOSCANO = combo napolitano + 1 focaccia de oliva y 1 de cherry: va como una sola línea (las focaccias las cuenta `focacciasPorTipo`).
      const toscano = texto.includes("TOSCANO");
      const navideno = texto.includes("NAVIDE");
      const conFocaccia = !toscano && !navideno && /FOCACCIA|MADRE/.test(texto);
      // Cada combo trae 2 paquetes de tomate: si el nombre no dice "2x", la cantidad sale de la columna Tomate (4 paquetes = 2 combos).
      const cantidadCombo = prefijo ? cantidadTexto : Math.max(1, Math.round(r.tomate / 2));
      otros.push({ productoId: null, nombre: toscano ? "COMBO TOSCANO" : navideno ? (texto.includes("OLIVA") && texto.includes("CHERRY") ? "COMBO NAVIDEÑO OLIVA Y CHERRY" : texto.includes("OLIVA") ? "COMBO NAVIDEÑO 2 OLIVA" : texto.includes("CHERRY") ? "COMBO NAVIDEÑO 2 CHERRY Y ROMERO" : "COMBO NAVIDEÑO") : conFocaccia ? "COMBO NAPOLITANO + 2 FOCACCIA" : "COMBO NAPOLITANO", sku: null, unidad: "combo", cantidad: cantidadCombo, paquetesPor: 2 });
    } else if (texto.includes("TOMATE + CEBOLLA")) {
      sumar(cat.tomate, r.tomate || cantidadTexto);
      sumar(cat.cebolla, r.cebolla || cantidadTexto);
    } else if (texto.includes("PREPIZZA NAPOLITANA")) {
      sumar(cat.tomate, r.tomate || cantidadTexto);
    } else if (texto.includes("PREPIZZA CEBOLLA")) {
      sumar(cat.cebolla, r.cebolla || cantidadTexto);
    } else if (sinTildes((prefijo ? prefijo[2] : r.producto).toUpperCase()).includes("FOCACCIA")) {
      // Focaccias: "X2" = 2 unidades por cada una comprada. El renglón queda en UNIDADES (la cantidad que se ve es la que hay que cargar);
      // el pack mixto (oliva + cherry) se parte en una de cada sabor.
      const base = (prefijo ? prefijo[2] : r.producto).replace(/\s+/g, " ").trim();
      const nom = sinTildes(base.toUpperCase());
      const x = nom.match(/\bX\s*(\d+)\b/);
      const mixto = nom.includes("OLIVA") && nom.includes("CHERRY");
      const total = cantidadTexto * (x ? Number(x[1]) : mixto ? 2 : 1);
      const limpio = base.replace(/\s*\bX\s*\d+\b/gi, "").trim();
      if (mixto) {
        otros.push({ productoId: null, nombre: "FOCACCIA ACEITE DE OLIVA", sku: null, unidad: "unidad", cantidad: Math.ceil(total / 2), paquetesPor: 1 });
        otros.push({ productoId: null, nombre: "FOCACCIA CHERRY Y ROMERO", sku: null, unidad: "unidad", cantidad: Math.floor(total / 2), paquetesPor: 1 });
      } else {
        otros.push({ productoId: null, nombre: mayus(limpio), sku: null, unidad: "unidad", cantidad: total, paquetesPor: 1 });
      }
    } else {
      const nombre = mayus((prefijo ? prefijo[2] : r.producto).replace(/\s+/g, " "));
      if (nombre) otros.push({ productoId: null, nombre, sku: null, unidad: "unidad", cantidad: cantidadTexto, paquetesPor: 1 });
    }
  }
  return [...deCatalogo.values(), ...otros];
}

/** "Zamudio - 3024 - Piso: 4 - Dpto: B" → "Zamudio 3024 - Piso 4 - Dpto B". Si no tiene ese formato, queda como vino. */
export function limpiarDireccion(t: string) {
  const partes = t.split(" - ").map((x) => x.trim()).filter(Boolean);
  if (partes.length >= 2 && /^\d+[A-Za-z]?$/.test(partes[1])) {
    const resto = partes.slice(2).map((x) => x.replace(/^(Piso|Dpto):\s*/i, (m) => m.replace(":", "").trim() + " "));
    return [`${titulo(partes[0])} ${partes[1]}`, ...resto].join(" - ");
  }
  return titulo(t);
}

/** Las dos prepizzas del catálogo (por SKU, o por nombre si se cambió el SKU). */
export async function cargarCatalogo(): Promise<Catalogo> {
  const productos = await db.producto.findMany({ where: { OR: [{ sku: { in: ["PPT01", "PPC02"] } }, { nombre: { in: ["PREPIZZA TOMATE", "PREPIZZA CEBOLLA"] } }] } });
  const buscar = (sku: string, nombre: string) => productos.find((p) => p.sku === sku) ?? productos.find((p) => p.nombre === nombre) ?? null;
  return { tomate: buscar("PPT01", "PREPIZZA TOMATE"), cebolla: buscar("PPC02", "PREPIZZA CEBOLLA") };
}

export type ResultadoImportacion = { ok: boolean; nuevos: number; yaCargados: number; mensaje: string };

type OrdenNueva = PedidoPlanilla & { email?: string; apellido?: string; fecha?: Date };

/** Crea un pedido por cada orden que todavía no está en el sistema. Nunca repite un N° de orden (es único en la base). */
async function crearPedidosWeb(pedidos: OrdenNueva[]): Promise<ResultadoImportacion> {
  if (pedidos.length === 0) return { ok: true, nuevos: 0, yaCargados: 0, mensaje: "No hay pedidos nuevos en la tienda." };

  const existentes = new Set((await db.pedido.findMany({ where: { webOrden: { in: pedidos.map((p) => p.orden) } }, select: { webOrden: true } })).map((p) => p.webOrden));
  const catalogo = await cargarCatalogo();

  let nuevos = 0;
  let yaCargados = 0;
  const sinProductos: string[] = [];
  const conError: string[] = [];
  for (const p of pedidos) {
    if (existentes.has(p.orden)) { yaCargados++; continue; }
    const items = armarItems(p.renglones, catalogo);
    if (items.length === 0) { sinProductos.push(p.orden); continue; }
    try {
      await db.pedido.create({
        data: {
          origen: "WEB",
          estado: "PENDIENTE",
          conFactura: false,
          ivaPct: 0,
          creadoPorId: "empretienda",
          ...(p.fecha ? { creadoEn: p.fecha } : {}), // la fecha real del pedido (la del mail), no la de cuando el sistema lo leyó
          webOrden: p.orden,
          webNombre: mayus(p.cliente.replace(/\(\s*x\d+\s*\)/i, "").trim()) || "SIN NOMBRE",
          webDireccion: limpiarDireccion(p.direccion) || null,
          webBarrio: mayus(p.localidad) || null,
          webTelefono: p.telefono || null,
          webApellido: mayus(p.apellido ?? "") || null,
          webEmail: p.email?.trim().toLowerCase() || null,
          webTotal: p.monto,
          webPago: sinTildes(p.estado).includes("MP") ? "PAGO_MP" : "PENDIENTE",
          items: { create: items.map((i) => ({ productoId: i.productoId, nombre: i.nombre, sku: i.sku, unidad: i.unidad, cantidad: i.cantidad, paquetesPor: i.paquetesPor, precioUnitario: 0 })) },
        },
      });
      nuevos++;
    } catch (e) {
      if ((e as { code?: string }).code === "P2002") yaCargados++; // otra copia del sistema lo cargó justo antes: el N° de orden es único
      else { conError.push(p.orden); console.error(`[tienda] no se pudo cargar la orden ${p.orden}`, e); }
    }
  }
  const avisos = [
    sinProductos.length ? `Ojo: la${sinProductos.length === 1 ? "" : "s"} orden${sinProductos.length === 1 ? "" : "es"} ${sinProductos.map((o) => `#${o}`).join(", ")} no se pudo${sinProductos.length === 1 ? "" : "ieron"} cargar porque no se entendieron sus productos.` : "",
    conError.length ? `Ojo: falló la carga de ${conError.map((o) => `#${o}`).join(", ")} (error del sistema: avisame).` : "",
  ].filter(Boolean).join(" ");
  const base = nuevos ? `Se cargaron ${nuevos} ${nuevos === 1 ? "pedido nuevo" : "pedidos nuevos"} de la tienda.` : "No hay pedidos nuevos en la tienda.";
  return { ok: sinProductos.length + conError.length === 0, nuevos, yaCargados, mensaje: avisos ? `${base} ${avisos}` : base };
}

/**
 * Trae los pedidos nuevos de la tienda. Si la casilla de Gmail está conectada, los lee de los MAILS de Empretienda (fuente principal:
 * ya no depende de la planilla ni del script de Google). Si no, usa la planilla CSV como antes.
 * Mails: solo se cargan órdenes con N° mayor al último pedido de la tienda ya cargado (y desde EMPRETIENDA_DESDE si está), así lo viejo no se toca.
 */
export async function importarPedidosWeb(csvManual?: string): Promise<ResultadoImportacion> {
  const desde = Number(process.env.EMPRETIENDA_DESDE ?? "");
  const usaMails = !csvManual && casillaConfigurada();

  if (usaMails) {
    const lectura = await leerOrdenesDeGmail(7, 250);
    if (!lectura.ok) return { ok: false, nuevos: 0, yaCargados: 0, mensaje: lectura.mensaje };
    const web = await db.pedido.findMany({ where: { origen: "WEB", webOrden: { not: null } }, select: { webOrden: true, creadoPorId: true } });
    // El "último N° cargado" cuenta los pedidos que trajo el sistema y los cargados a mano cuyo N° existe de verdad en los mails:
    // un N° escrito a mano de más (que no está en ningún mail) ya no tapa a las órdenes reales.
    const enMails = new Set(lectura.ordenes.map((o) => Number(o.orden)));
    const ultimo = web.reduce((m, p) => {
      const n = parseInt(p.webOrden ?? "", 10) || 0;
      return p.creadoPorId === "empretienda" || enMails.has(n) ? Math.max(m, n) : m;
    }, 0);
    const minimo = Math.max(ultimo + 1, Number.isFinite(desde) ? desde : 0);
    const resultado = await crearPedidosWeb(await aplicarBarriosAprendidos(lectura.ordenes.filter((o) => Number(o.orden) >= minimo)));
    // Órdenes de los mails que NO están cargadas pero quedan por debajo del último N° del sistema (típico: se cargó a mano un N° de más): no entran solas, se avisa.
    const cargadas = new Set(web.map((p) => p.webOrden));
    const pisadas = lectura.ordenes.filter((o) => Number(o.orden) < minimo && !cargadas.has(o.orden) && !(Number.isFinite(desde) && Number(o.orden) < desde));
    if (resultado.nuevos === 0) {
      const nums = lectura.ordenes.map((o) => Number(o.orden));
      const rango = nums.length ? `de la #${Math.min(...nums)} a la #${Math.max(...nums)}` : "ninguna";
      resultado.mensaje += ` Se revisaron ${lectura.leidos} mails de la etiqueta (órdenes ${rango}); el sistema tiene cargada hasta la #${ultimo}.`;
      if (pisadas.length) resultado.mensaje += ` Hay ${pisadas.length} ${pisadas.length === 1 ? "orden en los mails que no está cargada y no entra sola" : "órdenes en los mails que no están cargadas y no entran solas"} porque ${pisadas.length === 1 ? "es anterior" : "son anteriores"} a la #${ultimo} (${pisadas.slice(0, 8).map((o) => `#${o.orden}`).join(", ")}${pisadas.length > 8 ? "…" : ""}): puede haber un N° de orden cargado a mano de más.`;
    }
    await completarBarriosVacios(lectura.ordenes).catch(() => 0);
    if (lectura.ilegibles.length > 0) {
      const asuntos = [...new Set(lectura.ilegibles.map((m) => m.asunto))].slice(0, 3).join(" · ");
      console.error(`[tienda] ${lectura.ilegibles.length} mails de la etiqueta no se entendieron`, lectura.ilegibles.slice(0, 3));
      return { ...resultado, ok: resultado.nuevos > 0, mensaje: `${resultado.mensaje} Ojo: ${lectura.ilegibles.length} ${lectura.ilegibles.length === 1 ? "mail de la etiqueta no se pudo interpretar" : "mails de la etiqueta no se pudieron interpretar"} (${asuntos}): puede haber cambiado el formato del mail de Empretienda.` };
    }
    if (lectura.leidos === 0) return { ...resultado, mensaje: `${resultado.mensaje} La etiqueta no tiene mails de los últimos 7 días: revisá que Empretienda esté mandando los avisos y que el filtro de Gmail los etiquete.` };
    return resultado;
  }

  const url = process.env.EMPRETIENDA_CSV_URL;
  if (!csvManual && !url) return { ok: false, nuevos: 0, yaCargados: 0, mensaje: "Falta conectar la tienda: la casilla de Gmail (GMAIL_USUARIO, GMAIL_CLAVE_APP, GMAIL_ETIQUETA) o la planilla (EMPRETIENDA_CSV_URL)." };
  if (!Number.isFinite(desde) || desde <= 0) return { ok: false, nuevos: 0, yaCargados: 0, mensaje: "Falta indicar desde qué N° de orden traer pedidos (variable EMPRETIENDA_DESDE), para no cargar los viejos." };

  let csv = csvManual;
  if (!csv) {
    try {
      const r = await fetch(url!, { cache: "no-store", signal: AbortSignal.timeout(25_000) });
      if (!r.ok) return { ok: false, nuevos: 0, yaCargados: 0, mensaje: `No se pudo leer la planilla (error ${r.status}).` };
      csv = await r.text();
    } catch {
      return { ok: false, nuevos: 0, yaCargados: 0, mensaje: "No se pudo leer la planilla de la tienda. Probá de nuevo en unos minutos." };
    }
  }
  return crearPedidosWeb(leerPlanilla(csv).filter((p) => Number(p.orden) >= desde).sort((a, b) => Number(a.orden) - Number(b.orden)));
}

export type ResultadoCompletar = { ok: boolean; mensaje: string };

/**
 * CARGA ÚNICA (pedido del dueño): relee los mails de los últimos `dias` días y completa los pedidos de la tienda que ya están cargados
 * con lo que el mail trae (nombre, apellido, dirección, teléfono, email, barrio y fecha real). Solo llena lo que está VACÍO: nunca pisa lo
 * que ya se cargó o corrigió a mano. Las órdenes de los mails que no están en el sistema se cargan completas si traen datos del comprador.
 */
export async function completarPedidosDesdeMails(dias = 60): Promise<ResultadoCompletar> {
  if (!casillaConfigurada()) return { ok: false, mensaje: "Falta conectar la casilla de Gmail (GMAIL_USUARIO, GMAIL_CLAVE_APP, GMAIL_ETIQUETA)." };
  const lectura = await leerOrdenesDeGmail(dias, 500);
  if (!lectura.ok) return { ok: false, mensaje: lectura.mensaje };
  const ordenes = await aplicarBarriosAprendidos(lectura.ordenes);
  const pedidos = await db.pedido.findMany({
    where: { origen: "WEB", estado: { not: "CANCELADO" }, webOrden: { in: ordenes.map((o) => o.orden) } },
    select: { id: true, webOrden: true, creadoEn: true, webNombre: true, webApellido: true, webDireccion: true, webTelefono: true, webEmail: true, webBarrio: true },
  });
  const porOrden = new Map(ordenes.map((o) => [o.orden, o]));
  let completados = 0, sinCambios = 0, sinDatos = 0, fechas = 0;
  for (const p of pedidos) {
    const o = porOrden.get(p.webOrden ?? "");
    if (!o) continue;
    if (!o.direccion && !o.telefono && !o.email) { sinDatos++; continue; } // mail sin datos del comprador: no se toca nada de ese pedido (ni la fecha)
    const datos: Record<string, string | Date> = {};
    const nombre = mayus((o.cliente ?? "").replace(/\(\s*x\d+\s*\)/i, "").trim());
    const direccion = limpiarDireccion(o.direccion ?? "");
    if ((!p.webNombre || p.webNombre === "SIN NOMBRE") && nombre) datos.webNombre = nombre;
    if (!p.webApellido && o.apellido) datos.webApellido = mayus(o.apellido);
    if (!p.webDireccion && direccion) datos.webDireccion = direccion;
    if (!p.webTelefono && o.telefono) datos.webTelefono = o.telefono;
    if (!p.webEmail && o.email) datos.webEmail = o.email.trim().toLowerCase();
    if ((!p.webBarrio || p.webBarrio === "CABA") && o.localidad && mayus(o.localidad) !== "CABA") datos.webBarrio = mayus(o.localidad);
    if (o.fecha && Math.abs(o.fecha.getTime() - p.creadoEn.getTime()) > 60_000) { datos.creadoEn = o.fecha; fechas++; }
    if (Object.keys(datos).length) { await db.pedido.update({ where: { id: p.id }, data: datos }); completados++; }
    else sinCambios++;
  }
  // Las órdenes que están en los mails y NO en el sistema se cargan completas (con nombre, dirección, etc.) si el mail trae datos del comprador.
  // No se cargan: las que Empretienda avisó que caducaron, las que no traen datos del comprador, ni las anteriores a EMPRETIENDA_DESDE.
  const cargadas = new Set((await db.pedido.findMany({ where: { origen: "WEB", webOrden: { in: ordenes.map((o) => o.orden) } }, select: { webOrden: true } })).map((p) => p.webOrden));
  const desde = Number(process.env.EMPRETIENDA_DESDE ?? "");
  const caducadas = new Set(lectura.caducadas);
  const faltan = ordenes.filter((o) => !cargadas.has(o.orden) && !(Number.isFinite(desde) && Number(o.orden) < desde));
  const conDatos = (o: OrdenNueva) => !!(o.direccion || o.telefono || o.email);
  const aCargar = faltan.filter((o) => !caducadas.has(o.orden) && conDatos(o)).sort((a, b) => Number(a.orden) - Number(b.orden));
  const sinDatosFaltan = faltan.filter((o) => !caducadas.has(o.orden) && !conDatos(o));
  const creados = await crearPedidosWeb(aCargar);
  return {
    ok: creados.ok,
    mensaje: `Revisé ${lectura.leidos} mails (últimos ${dias} días). Completé ${completados} pedido${completados === 1 ? "" : "s"}${fechas ? ` (corregí la fecha de ${fechas})` : ""}.` +
      (sinCambios ? ` ${sinCambios} ya tenían todos los datos.` : "") +
      (sinDatos ? ` ${sinDatos} tienen un mail sin datos del comprador: no los toqué (esos se completan con el listado de Empretienda).` : "") +
      (creados.nuevos ? ` Cargué ${creados.nuevos} pedido${creados.nuevos === 1 ? " nuevo" : "s nuevos"} que faltaban (${aCargar.slice(0, 15).map((o) => `#${o.orden}`).join(", ")}${aCargar.length > 15 ? "…" : ""}).` : " No faltaba cargar ningún pedido con datos.") +
      (sinDatosFaltan.length ? ` No cargué ${sinDatosFaltan.length} órdenes sin datos del comprador (${sinDatosFaltan.slice(0, 10).map((o) => `#${o.orden}`).join(", ")}${sinDatosFaltan.length > 10 ? "…" : ""}).` : "") +
      (caducadas.size ? " Ignoré las órdenes caducadas." : "") +
      (creados.ok ? "" : ` ${creados.mensaje}`) +
      (sinDatos + sinDatosFaltan.length > 0 && lectura.muestras.length ? `\n\nAsí llega el mail de la orden #${lectura.muestras[0].orden} (sin datos que el sistema reconozca):\n${lectura.muestras[0].texto}` : ""),
  };
}
