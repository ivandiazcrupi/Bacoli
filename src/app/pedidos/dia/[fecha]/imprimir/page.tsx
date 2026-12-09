import { notFound } from "next/navigation";
import { costoLogisticoDelDia } from "@/lib/costoDia";
import { estadoDelDia } from "@/lib/dias";
import { db } from "@/lib/db";
import { aFecha, deFecha, diaMes, esFechaValida, nombreDia } from "@/lib/fechas";
import { formatoPesos } from "@/lib/numeros";
import { focacciasPorTipo, napolitanasPorSabor, num, otrasPizzasDe, otrosProductos, porReparto, UNIDADES_POR_PAQUETE } from "@/lib/ruta";
import { exigirOficina } from "@/lib/session";
import { titulo } from "@/lib/mayusculas";
import { BarraImpresion } from "../../../remito/BarraImpresion";
import { aFila, clientesConDeuda, incluirPedido } from "../../../filas";

// Hoja de ruta para el repartidor: una hoja A4 HORIZONTAL por camioneta, con el recorrido en orden y todo el dato bien legible.
// ?salida=ID imprime solo esa camioneta; sin eso, imprime todas las del día.
export default async function ImprimirHojaDeRuta({ params, searchParams }: { params: Promise<{ fecha: string }>; searchParams: Promise<{ salida?: string }> }) {
  await exigirOficina();
  const { fecha } = await params;
  const { salida } = await searchParams;
  if (!esFechaValida(fecha)) notFound();

  const [pedidos, salidas] = await Promise.all([
    db.pedido.findMany({ where: { fechaEntrega: aFecha(fecha), estado: { not: "CANCELADO" }, salidaId: salida ? salida : { not: null } }, include: { ...incluirPedido, salida: true } }),
    db.salida.findMany({ where: { fecha: aFecha(fecha), ...(salida ? { id: salida } : {}) }, include: { vehiculo: true }, orderBy: { orden: "asc" } }),
  ]);
  pedidos.sort(porReparto);
  const debe = await clientesConDeuda(pedidos.flatMap((p) => (p.clienteId ? [p.clienteId] : [])));
  const filas = pedidos.map((p) => aFila(p, debe));
  // Sin el costo de logística cargado no se imprime la hoja (regla del dueño).
  const sinCosto = salidas.filter((sa) => sa.costoLogistica === null && pedidos.some((p) => p.salidaId === sa.id));
  // Para imprimir la hoja hay que dejarla lista, y para eso el costo logístico del día tiene que estar dentro del tope o aprobado por un gerente.
  const { estado } = await estadoDelDia(fecha);
  const c = await costoLogisticoDelDia(fecha);
  const porUnidadDia = c.porUnidad ?? 0;
  const tope = c.tope;
  const diaSePasa = sinCosto.length === 0 && c.sePasa && !c.aprobado;
  const sinListo = estado === "ARMANDO";
  const f = deFecha(aFecha(fecha));
  const textoFecha = `${nombreDia(f)} ${diaMes(f)}`;

  return (
    <div className="bg-stone-200 print:bg-white">
      <style>{"@page { size: A4 landscape; margin: 11mm 12mm } @media print { html { font-size: 14px !important } body { background: #fff !important; padding-bottom: 0 !important } }"}</style>
      <BarraImpresion volver={`/pedidos/dia/${fecha}`} textoVolver="Volver a la hoja de ruta" />
      {sinCosto.length > 0 ? (
        <div className="mx-auto my-10 max-w-xl rounded-xl border border-stone-300 bg-white p-8 text-center print:hidden">
          <p className="text-lg font-semibold text-stone-900">Falta cargar el costo de logística</p>
          <p className="mt-2 text-stone-600">Para imprimir la hoja de ruta hay que cargar el costo de logística de: <b>{sinCosto.map((sa) => titulo(sa.vehiculo.nombre)).join(", ")}</b>. Se carga al pie de su cuadro en la hoja de ruta.</p>
        </div>
      ) : sinListo ? (
        <div className="mx-auto my-10 max-w-xl rounded-xl border border-stone-300 bg-white p-8 text-center print:hidden">
          <p className="text-lg font-semibold text-stone-900">Primero hay que dejar lista la hoja</p>
          <p className="mt-2 text-stone-600">La hoja de ruta se imprime una vez que el día está <b>listo</b>. Volvé a la hoja de ruta y tocá “Dejar lista”.</p>
        </div>
      ) : diaSePasa ? (
        <div className="mx-auto my-10 max-w-xl rounded-xl border border-stone-300 bg-white p-8 text-center print:hidden">
          <p className="text-lg font-semibold text-rojo-700">El costo logístico del día supera el tope y falta la aprobación</p>
          <p className="mt-2 text-stone-600">Hoy da <b>{formatoPesos(porUnidadDia)}</b> por unidad y el tope es <b>{formatoPesos(tope)}</b>: lo tiene que aprobar un gerente en la hoja de ruta antes de imprimir.</p>
        </div>
      ) : salidas.length === 0 ? (
        <p className="p-10">No hay camionetas con pedidos para imprimir en este día.</p>
      ) : (
        <div className="space-y-6 py-6 print:space-y-0 print:py-0">
          {salidas.filter((sa) => salida || pedidos.some((p) => p.salidaId === sa.id)).map((sa) => {
            const grupo = filas.filter((x) => pedidos.find((p) => p.id === x.id)?.salidaId === sa.id);
            const focaccias = pedidos.filter((p) => p.salidaId === sa.id).reduce((t, p) => { const x = focacciasPorTipo(p.items); return { oliva: t.oliva + x.oliva, cherry: t.cherry + x.cherry, pandulce: t.pandulce + x.pandulce }; }, { oliva: 0, cherry: 0, pandulce: 0 });
            // Solo las prepizzas napolitanas van en paquetes; las pizzas de 19 cm y las demás pizzas salen aparte, por unidad (pedido del dueño).
            const sabores = pedidos.filter((p) => p.salidaId === sa.id).reduce((t, p) => { const x = napolitanasPorSabor(p.items); return { tomate: t.tomate + x.tomate, cebolla: t.cebolla + x.cebolla }; }, { tomate: 0, cebolla: 0 });
            const otrasPizzas = pedidos.filter((p) => p.salidaId === sa.id).reduce((t, p) => t + otrasPizzasDe(p.items), 0);
            const otros = otrosProductos(pedidos.filter((p) => p.salidaId === sa.id).flatMap((p) => p.items));
            return (
              <section key={sa.id} className="mx-auto w-[277mm] bg-white p-[8mm] font-[Helvetica,Arial,sans-serif] text-neutral-900 shadow print:w-full print:p-0 print:shadow-none [&:not(:last-child)]:break-after-page">
                <header className="mb-6 flex items-end justify-between border-b border-neutral-900 pb-3">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-[0.32em] text-neutral-500">Bacoli · Hoja de ruta</p>
                    <h1 className="mt-1 text-[30px] font-bold leading-none tracking-tight">{titulo(sa.vehiculo.nombre)}{sa.vehiculo.patente ? <span className="ml-3 align-middle text-[14px] font-medium tracking-[0.18em] text-neutral-500">{sa.vehiculo.patente}</span> : null}</h1>
                  </div>
                  <div className="flex items-end gap-10">
                    <dl className="flex gap-7 text-right">
                      <div>
                        <dt className="text-[9px] font-semibold uppercase tracking-[0.2em] text-neutral-500">Unidades prepizza</dt>
                        <dd className="mt-1 text-[24px] font-bold leading-none tabular-nums">{sabores.tomate + sabores.cebolla}</dd>
                      </div>
                      <div>
                        <dt className="text-[9px] font-semibold uppercase tracking-[0.2em] text-neutral-500">Tomate (paq.)</dt>
                        <dd className="mt-1 text-[24px] font-bold leading-none tabular-nums">{num(sabores.tomate / UNIDADES_POR_PAQUETE)}</dd>
                      </div>
                      <div>
                        <dt className="text-[9px] font-semibold uppercase tracking-[0.2em] text-neutral-500">Cebolla (paq.)</dt>
                        <dd className="mt-1 text-[24px] font-bold leading-none tabular-nums">{num(sabores.cebolla / UNIDADES_POR_PAQUETE)}</dd>
                      </div>
                      {otrasPizzas > 0 && (
                        <div>
                          <dt className="text-[9px] font-semibold uppercase tracking-[0.2em] text-neutral-500">Otras pizzas (unid.)</dt>
                          <dd className="mt-1 text-[24px] font-bold leading-none tabular-nums">{otrasPizzas}</dd>
                        </div>
                      )}
                      {focaccias.oliva > 0 && (
                        <div>
                          <dt className="text-[9px] font-semibold uppercase tracking-[0.2em] text-neutral-500">Focaccia oliva</dt>
                          <dd className="mt-1 text-[24px] font-bold leading-none tabular-nums">{focaccias.oliva}</dd>
                        </div>
                      )}
                      {focaccias.cherry > 0 && (
                        <div>
                          <dt className="text-[9px] font-semibold uppercase tracking-[0.2em] text-neutral-500">Focaccia cherry</dt>
                          <dd className="mt-1 text-[24px] font-bold leading-none tabular-nums">{focaccias.cherry}</dd>
                        </div>
                      )}
                      {focaccias.pandulce > 0 && (
                        <div>
                          <dt className="text-[9px] font-semibold uppercase tracking-[0.2em] text-neutral-500">Focaccia pan dulce</dt>
                          <dd className="mt-1 text-[24px] font-bold leading-none tabular-nums">{focaccias.pandulce}</dd>
                        </div>
                      )}
                    </dl>
                    <p className="border-l border-neutral-300 pl-10 text-[24px] font-semibold leading-none tracking-tight">{textoFecha}</p>
                  </div>
                </header>

                <table className="w-full table-fixed border-collapse text-[13px] leading-snug">
                  <colgroup>{["11mm", "23mm", "40mm", "53mm", "29mm", "56mm", "24mm", "28mm", "13mm"].map((w, i) => <col key={i} style={{ width: w }} />)}</colgroup>
                  <thead>
                    <tr className="text-left text-[9.5px] font-semibold uppercase tracking-[0.16em] text-neutral-500">
                      {["", "Barrio", "Cliente", "Dirección", "Teléfono", "Pedido", "Comprobante", "Monto", "OK"].map((h, i) => (
                        <th key={h || "n"} className={`border-b border-neutral-300 px-2 pb-2 font-semibold ${i === 7 ? "text-right" : i === 8 ? "text-center" : ""}`}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {grupo.map((x, n) => (
                      <tr key={x.id} className="break-inside-avoid border-b border-neutral-300 align-top">
                        <td className="px-2 py-3.5"><span className="inline-flex h-7 w-7 items-center justify-center rounded-full border-[1.5px] border-neutral-900 text-[13px] font-bold tabular-nums">{n + 1}</span></td>
                        <td className="px-2 py-4 text-[10.5px] font-semibold uppercase leading-tight tracking-wide text-neutral-600">{x.barrio}</td>
                        <td className="px-2 py-4 text-[14px] font-bold uppercase leading-tight">{x.cliente}</td>
                        <td className="px-2 py-4 text-[13.5px] font-medium leading-tight">
                          {x.direccion}
                          {x.comentario && <span className="mt-1.5 block text-[11.5px] font-semibold leading-snug text-neutral-700"><span className="mr-1 inline-block rounded-sm border border-neutral-700 px-1 text-[9px] uppercase tracking-wider">Nota</span>{x.comentario}</span>}
                        </td>
                        <td className="whitespace-nowrap px-2 py-4 text-[13px] font-medium tabular-nums">{x.telefono || "—"}</td>
                        <td className="px-2 py-4">
                          {x.cobranza && <div className="text-[13px] font-extrabold uppercase tracking-[0.14em]">Cobrar</div>}
                          {x.items.map((i, k) => (
                            <div key={k} className="flex gap-2.5 text-[13px] leading-snug"><span className="w-6 shrink-0 text-right text-[14px] font-bold tabular-nums">{i.cantidad}</span><span className="font-medium">{i.nombre}</span></div>
                          ))}
                        </td>
                        <td className="px-2 py-4 leading-tight">
                          {x.cobranza ? <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-neutral-600">Cobranza</span> : x.webOrden ? <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-neutral-600">Tienda</span> : <>
                            <span className="block text-[9.5px] font-semibold uppercase tracking-[0.14em] text-neutral-500">{x.conFactura ? "Factura" : "Remito"}</span>
                            <span className="mt-0.5 block text-[13.5px] font-bold tabular-nums">{(x.conFactura ? x.numeroFactura : x.remito) || "—"}</span>
                          </>}
                        </td>
                        <td className="whitespace-nowrap px-2 py-4 text-right text-[14px] font-bold tabular-nums">
                          {x.webOrden ? <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-neutral-600">Pagado</span> : formatoPesos(x.monto)}
                        </td>
                        <td className="px-2 py-4 text-center"><span className="inline-block h-[18px] w-[18px] rounded-[3px] border-[1.5px] border-neutral-900" /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {otros.length > 0 && (
                  <div className="mt-6 break-inside-avoid">
                    <p className="border-b border-neutral-900 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-neutral-700">Otros productos para cargar</p>
                    <ul className="mt-2 columns-3 gap-x-10 text-[13px] leading-snug">
                      {otros.map((o) => (
                        <li key={o.nombre} className="flex break-inside-avoid gap-2.5 border-b border-neutral-200 py-1"><span className="w-8 shrink-0 text-right text-[14px] font-bold tabular-nums">{num(o.cantidad)}</span><span className="font-medium uppercase">{o.nombre}</span></li>
                      ))}
                    </ul>
                  </div>
                )}

              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
