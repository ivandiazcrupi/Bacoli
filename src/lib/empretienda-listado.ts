import "server-only";
import readXlsxFile from "read-excel-file/universal-single-thread";
import { db } from "@/lib/db";
import { mayus } from "@/lib/mayusculas";
import { limpiarDireccion } from "@/lib/empretienda";
import { obtenerLocalidad } from "@/lib/empretienda-mail";

// Completa los pedidos de la tienda con el listado que se baja de Empretienda (Listado de ventas → Exportar, .xlsx).
// Solo completa lo que falta (nombre, apellido, dirección, teléfono, email, barrio): nunca pisa lo que ya está cargado.

const sinTildes = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "");
const clave = (t: unknown) => sinTildes(String(t ?? "")).toLowerCase().replace(/\s+/g, " ").trim();
const texto = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const valor = (v: string) => (v === "-" ? "" : v);

export type ResultadoListado = { ok: boolean; mensaje: string };

export async function completarDesdeListado(archivo: Buffer): Promise<ResultadoListado> {
  let filas: unknown[][];
  try {
    const r = (await readXlsxFile(new Blob([new Uint8Array(archivo)]))) as unknown;
    filas = Array.isArray(r) && Array.isArray((r as unknown[][])[0]) && !("data" in (r as object[])[0]) ? (r as unknown[][]) : ((r as { data: unknown[][] }[])[0]?.data ?? []);
  } catch (e) {
    return { ok: false, mensaje: `No pude leer el archivo (${(e as Error).message}). Tiene que ser el .xlsx que baja el botón Exportar de Empretienda.` };
  }
  if (filas.length < 2) return { ok: false, mensaje: "El archivo está vacío." };
  const titulos = filas[0].map(clave);
  const col = (...nombres: string[]) => titulos.findIndex((t) => nombres.includes(t));
  const iOrden = col("#", "n°", "numero", "orden");
  const iEmail = col("email", "e-mail");
  const iTel = col("telefono");
  const iNombre = col("envio - nombre");
  const iApellido = col("envio - apellido");
  const iCalle = col("envio - calle");
  const iNumero = col("envio - numero");
  const iPiso = col("envio - piso");
  const iDpto = col("envio - dpto");
  const iCiudad = col("envio - ciudad");
  const iProv = col("envio - provincia");
  const iCp = col("envio - cp");
  const iMetodo = col("metodo de envio");
  const iCliente = col("cliente");
  const iFecha = col("fecha");
  if (iOrden < 0 || (iNombre < 0 && iCliente < 0)) {
    return { ok: false, mensaje: `No reconozco las columnas del archivo. Encontré: ${filas[0].map(texto).filter(Boolean).join(", ")}.` };
  }
  const g = (f: unknown[], i: number) => (i < 0 ? "" : texto(f[i]));

  const filasPorOrden = new Map<string, unknown[]>();
  for (const f of filas.slice(1)) { const o = g(f, iOrden).replace(/\D/g, ""); if (o) filasPorOrden.set(o, f); }
  const pedidos = await db.pedido.findMany({
    where: { origen: "WEB", estado: { not: "CANCELADO" }, webOrden: { in: [...filasPorOrden.keys()] } },
    select: { id: true, webOrden: true, creadoEn: true, webNombre: true, webApellido: true, webDireccion: true, webTelefono: true, webEmail: true, webBarrio: true },
  });

  let completados = 0, sinCambios = 0, fechasCorregidas = 0;
  for (const p of pedidos) {
    const f = filasPorOrden.get(p.webOrden ?? "");
    if (!f) continue;
    const nombreCompleto = g(f, iNombre) || g(f, iCliente);
    const apellido = g(f, iApellido);
    const calle = valor(g(f, iCalle)), numero = valor(g(f, iNumero)), piso = valor(g(f, iPiso)), dpto = valor(g(f, iDpto));
    const direccion = limpiarDireccion([calle, numero, piso ? `Piso: ${piso}` : "", dpto ? `Dpto: ${dpto}` : ""].filter(Boolean).join(" - "));
    const barrio = mayus(obtenerLocalidad(g(f, iCiudad), g(f, iProv), g(f, iCp), g(f, iMetodo)));
    const datos: Record<string, string | Date> = {};
    // Fecha real del pedido (hora de Argentina, UTC-3): corrige los que el sistema cargó tarde.
    const fm = g(f, iFecha).match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})\s+(\d{1,2}):(\d{2})/);
    if (fm) {
      const anio = Number(fm[3]) < 100 ? 2000 + Number(fm[3]) : Number(fm[3]);
      const real = new Date(Date.UTC(anio, Number(fm[2]) - 1, Number(fm[1]), Number(fm[4]) + 3, Number(fm[5])));
      if (!Number.isNaN(real.getTime()) && Math.abs(real.getTime() - p.creadoEn.getTime()) > 60_000) { datos.creadoEn = real; fechasCorregidas++; }
    }
    if ((!p.webNombre || p.webNombre === "SIN NOMBRE") && nombreCompleto) datos.webNombre = mayus(nombreCompleto.split(" ")[0]);
    if (!p.webApellido && apellido) datos.webApellido = apellido;
    if (!p.webDireccion && direccion) datos.webDireccion = direccion;
    if (!p.webTelefono && g(f, iTel)) datos.webTelefono = g(f, iTel);
    if (!p.webEmail && g(f, iEmail)) datos.webEmail = g(f, iEmail);
    if ((!p.webBarrio || p.webBarrio === "CABA") && barrio) datos.webBarrio = barrio;
    if (Object.keys(datos).length) { await db.pedido.update({ where: { id: p.id }, data: datos }); completados++; } else sinCambios++;
  }
  const noEstan = filasPorOrden.size - pedidos.length;
  return {
    ok: true,
    mensaje: `Listo: completé ${completados} pedido${completados === 1 ? "" : "s"} de la tienda.` +
      (fechasCorregidas ? ` Corregí la fecha de ${fechasCorregidas}.` : "") +
      (sinCambios ? ` ${sinCambios} ya tenían todos los datos.` : "") +
      (noEstan ? ` ${noEstan} filas del archivo no están en el sistema (pedidos viejos, cancelados o que todavía no entraron).` : ""),
  };
}
