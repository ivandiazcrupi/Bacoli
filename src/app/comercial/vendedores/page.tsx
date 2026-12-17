import Link from "next/link";
import { Cabecera } from "@/components/Cabecera";
import { db } from "@/lib/db";
import { esFechaValida, hoy } from "@/lib/fechas";
import { exigirOficina } from "@/lib/session";
import { filasDelPeriodo, letrasDeVendedores, mesAnterior, mesSiguiente, nombreMes, resumenDe } from "@/lib/vendedores";
import { CONTENEDOR_PEDIDOS } from "../../pedidos/Encabezado";
import { EncabezadoComercial } from "../EncabezadoComercial";
import { PautaClientes, type FilaPauta } from "./PautaClientes";
import { TopClientes, type TopCliente } from "./TopClientes";
import { TablaResumen, type ResumenVendedor } from "./TablaResumen";

const nav = "flex h-9 items-center rounded-md border border-stone-300 bg-white px-3 text-sm font-semibold hover:border-stone-600";

// VENDEDORES: quién comisiona, cuánto vendió y cuánto le toca este mes. Se entra con la contraseña del apartado.
export default async function Vendedores({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const usuario = await exigirOficina();
  const { mes: mesParam } = await searchParams;
  const actual = hoy().slice(0, 7);
  const mes = mesParam && /^\d{4}-\d{2}$/.test(mesParam) && esFechaValida(`${mesParam}-01`) ? mesParam : actual;

  const [vendedores, filasMes] = await Promise.all([
    db.vendedor.findMany({ orderBy: [{ activo: "desc" }, { creadoEn: "asc" }], include: { _count: { select: { clientes: true } } } }),
    filasDelPeriodo(`${mes}-01`, `${mesSiguiente(mes)}-01`),
  ]);

  const letras = letrasDeVendedores(vendedores);
  const fabricaClientes = await db.cliente.count({ where: { vendedorId: null, activo: true } });
  const resumen: ResumenVendedor[] = vendedores.map((v) => {
    const pct = Number(v.comisionPct ?? 0);
    const r = resumenDe(filasMes.filter((x) => x.vendedorId === v.id), pct);
    return { id: v.id, nombre: v.nombre, letra: letras[v.id], pct, activo: v.activo, clientes: v._count.clientes, neto: r.neto, comision: r.comision };
  });
  const entFabrica = filasMes.filter((x) => x.vendedorId === null && x.estado === "ENTREGADO");
  const porCli = new Map<string, TopCliente>();
  for (const x of filasMes) {
    if (x.estado !== "ENTREGADO" || !x.vendedorId) continue;
    const c = porCli.get(x.clienteId) ?? { clienteId: x.clienteId, nombre: x.cliente, pedidos: 0, neto: 0, total: 0, vendedor: vendedores.find((v) => v.id === x.vendedorId)?.nombre };
    c.pedidos += 1; c.neto += x.neto; c.total += x.total; porCli.set(x.clienteId, c);
  }
  // Clientes de pauta: los cargados este mes (nuevos) y los que tuvieron entregas en el mes
  const fechaAR = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });
  const [pautaClientes, totalPauta] = await Promise.all([
    db.cliente.findMany({ where: { pauta: true }, select: { id: true, nombre: true, creadoEn: true, vendedor: { select: { nombre: true } } } }),
    db.cliente.count({ where: { pauta: true, activo: true } }),
  ]);
  const filasPauta: FilaPauta[] = pautaClientes.map((c) => {
    const alta = fechaAR(c.creadoEn);
    // cuenta lo ENTREGADO y también lo que ya pasó su día de entrega aunque nadie lo haya marcado todavía
    const mias = filasMes.filter((x) => x.clienteId === c.id && (x.estado === "ENTREGADO" || (x.estado === "PENDIENTE" && x.entrega !== null && x.entrega < hoy())));
    // cómo compra: según su última venta (la última que cuenta; si no hay, el último pedido del mes)
    const ultima = (mias.length > 0 ? mias : filasMes.filter((x) => x.clienteId === c.id)).sort((x, y) => y.f.localeCompare(x.f) || y.cargado.localeCompare(x.cargado))[0];
    return {
      comprobante: ultima ? (ultima.conFactura ? "Factura" as const : "Remito" as const) : null,
      clienteId: c.id, nombre: c.nombre, vendedor: c.vendedor?.nombre ?? "Fábrica", alta, nuevo: alta.slice(0, 7) === mes,
      pedidos: mias.length, neto: mias.reduce((t, x) => t + x.neto, 0), total: mias.reduce((t, x) => t + x.total, 0),
    };
  }).filter((f) => f.nuevo || f.pedidos > 0).sort((a, b) => Number(b.nuevo) - Number(a.nuevo) || b.total - a.total);
  const baseVendedores = resumen.reduce((t, v) => t + v.neto, 0);
  const fabrica = { clientes: fabricaClientes, neto: entFabrica.reduce((t, x) => t + x.neto, 0) };

  return (
    <>
      <Cabecera usuario={usuario} />
      <main className={`${CONTENEDOR_PEDIDOS} space-y-6`}>
        <EncabezadoComercial
          activa="vendedores"
          derecha={
            <>
              <nav className="flex items-center gap-2" aria-label="Mes">
                <Link href={`/comercial/vendedores?mes=${mesAnterior(mes)}`} className={nav} aria-label="Mes anterior">←</Link>
                <span className="min-w-40 text-center text-sm font-semibold capitalize text-stone-700">{nombreMes(mes)}</span>
                <Link href={`/comercial/vendedores?mes=${mesSiguiente(mes)}`} className={nav} aria-label="Mes siguiente">→</Link>
                {mes !== actual && <Link href="/comercial/vendedores" className={nav}>Este mes</Link>}
              </nav>
              <Link href="/comercial/vendedores/nuevo" className="ml-2 whitespace-nowrap rounded-lg bg-verde-700 px-4 py-3 text-sm font-bold uppercase tracking-wide text-white hover:bg-verde-800 sm:px-10">+ Nuevo vendedor</Link>
            </>
          }
        />


        {vendedores.length > 0 ? (
          <>
            <TablaResumen mes={mes} vendedores={resumen} fabrica={fabrica} />
            <TopClientes titulo="Los 10 mejores clientes de los vendedores" clientes={[...porCli.values()]} base={baseVendedores} conVendedor />
            <PautaClientes filas={filasPauta} totalPauta={totalPauta} />
          </>
        ) : (
          <p className="rounded-xl border border-dashed border-stone-300 bg-white px-6 py-12 text-center text-stone-500">Todavía no hay vendedores. Con “+ Nuevo vendedor” cargás el primero.</p>
        )}
      </main>
    </>
  );
}
