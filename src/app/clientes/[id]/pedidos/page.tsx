import Link from "next/link";
import { notFound } from "next/navigation";
import { Cabecera } from "@/components/Cabecera";
import { importeVigente } from "@/lib/cuenta";
import { db } from "@/lib/db";
import { deFecha } from "@/lib/fechas";
import { titulo } from "@/lib/mayusculas";
import { paquetesYPizzas } from "@/lib/ruta";
import { formatoRemito } from "@/lib/remito";
import { exigirOficina } from "@/lib/session";
import { BotonVolver } from "@/components/BotonVolver";
import { formatoPesos } from "@/lib/numeros";
import { Resumen } from "@/app/cuentas/estilo";
import { TablaPedidos } from "./TablaPedidos";

// Historial de pedidos de un cliente: el más reciente primero. Tocar un pedido lo abre.
export default async function PedidosDelCliente({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ punto?: string }> }) {
  const usuario = await exigirOficina();
  const { id } = await params;
  const { punto } = await searchParams;
  const cliente = await db.cliente.findUnique({ where: { id } });
  if (!cliente) notFound();

  const pedidos = await db.pedido.findMany({
    where: { clienteId: id },
    include: { items: true, punto: true },
    orderBy: [{ creadoEn: "desc" }],
  });

  // Si se llegó desde una sucursal de la lista de Clientes, la tabla arranca filtrada por esa sucursal.
  const p0 = punto ? await db.puntoEntrega.findFirst({ where: { id: punto, clienteId: id } }) : null;
  const sucursalInicial = p0 ? `${p0.barrio ?? ""} · ${titulo(p0.direccion)}` : undefined;

  const vigentes = pedidos.filter((p) => p.estado === "PENDIENTE" || p.estado === "ENTREGADO");
  const sinPagar = pedidos.filter((p) => p.estado === "ENTREGADO" && !p.pagado).reduce((t, p) => t + importeVigente(p.items, Number(p.ivaPct), "PENDIENTE"), 0);

  return (
    <>
      <Cabecera usuario={usuario} />
      <main className="mx-auto max-w-[1600px] space-y-4 px-4 py-6 sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h1 className="text-2xl font-bold">Pedidos de {cliente.nombre}</h1>
          <div className="flex flex-wrap items-center gap-2">
            <nav aria-label="Ir a" className="flex overflow-hidden rounded-md border border-stone-300 bg-white text-sm font-semibold">
              <span aria-current="page" className="bg-stone-800 px-3.5 py-2 text-white">Pedidos</span>
              <Link href={`/cuentas/${id}`} className="border-l border-stone-300 px-3.5 py-2 text-stone-800 hover:bg-crema-100">Cuenta corriente</Link>
              <Link href={`/clientes/${id}`} className="border-l border-stone-300 px-3.5 py-2 text-stone-800 hover:bg-crema-100">Cliente</Link>
            </nav>
            <BotonVolver fallback={`/clientes/${id}`} />
          </div>
        </div>

        {pedidos.length > 0 && (
          <Resumen datos={[
            { titulo: "Pedidos", valor: pedidos.length },
            { titulo: "Monto total", valor: formatoPesos(vigentes.reduce((t, p) => t + importeVigente(p.items, Number(p.ivaPct), "PENDIENTE"), 0)) },
            { titulo: "Entregado sin pagar", valor: formatoPesos(sinPagar), rojo: sinPagar > 0 },
          ]} />
        )}

        {pedidos.length === 0 ? (
          <p className="rounded-lg border border-dashed border-stone-300 p-4 text-stone-600">Este cliente todavía no tiene pedidos.</p>
        ) : (
          <TablaPedidos
            sucursalInicial={sucursalInicial}
            filas={pedidos.map((p) => ({
              id: p.id,
              cargado: new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" }).format(p.creadoEn),
              entrega: p.fechaEntrega ? deFecha(p.fechaEntrega) : null,
              barrio: p.punto?.barrio ?? "",
              direccion: p.punto ? titulo(p.punto.direccion) : "",
              ...paquetesYPizzas(p.items), // paquetes y pizzas tal como se pidieron, sin dividir
              items: p.items.map((i) => ({ cantidad: i.cantidad, nombre: i.nombre, sinCargo: i.sinCargo })),
              monto: importeVigente(p.items, Number(p.ivaPct), "PENDIENTE"), // lo pedido, con IVA si lleva factura
              comprobante: p.conFactura ? (p.numeroFactura ?? "") : p.remitoNumero ? formatoRemito(p.remitoNumero) : "",
              comprobanteFalta: p.conFactura ? "Factura sin número" : "Remito sin emitir",
              estado: p.estado,
              pagado: p.pagado,
              medio: p.medioCobro,
              aCuenta: p.cobro === "CUENTA_CORRIENTE",
            }))}
          />
        )}
      </main>
    </>
  );
}
