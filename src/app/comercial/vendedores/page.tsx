import Link from "next/link";
import { Cabecera } from "@/components/Cabecera";
import { esGerente, vendedoresDesbloqueado } from "@/lib/claveVendedores";
import { db } from "@/lib/db";
import { esFechaValida, hoy } from "@/lib/fechas";
import { exigirOficina } from "@/lib/session";
import { filasDelPeriodo, letrasDeVendedores, mesAnterior, mesSiguiente, nombreMes, resumenDe } from "@/lib/vendedores";
import { CONTENEDOR_PEDIDOS } from "../../pedidos/Encabezado";
import { EncabezadoComercial } from "../EncabezadoComercial";
import { PantallaBloqueada } from "./Bloqueo";
import { CambiosRecientes } from "./CambiosRecientes";
import { BotonImportar, BotonSalir, CambiarClave } from "./Formularios";
import { HojaComisiones, type ClienteHoja, type ResumenVendedor } from "./HojaComisiones";

const nav = "flex h-9 items-center rounded-md border border-stone-300 bg-white px-3 text-sm font-semibold hover:border-stone-600";

// VENDEDORES: quién comisiona, cuánto vendió y cuánto le toca este mes. Se entra con la contraseña del apartado.
export default async function Vendedores({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const usuario = await exigirOficina();
  if (!(await vendedoresDesbloqueado())) return <PantallaBloqueada usuario={usuario} />;
  const { mes: mesParam } = await searchParams;
  const actual = hoy().slice(0, 7);
  const mes = mesParam && /^\d{4}-\d{2}$/.test(mesParam) && esFechaValida(`${mesParam}-01`) ? mesParam : actual;

  const [vendedores, filasMes, filasAnt, conComisionista] = await Promise.all([
    db.vendedor.findMany({ orderBy: [{ activo: "desc" }, { creadoEn: "asc" }], include: { _count: { select: { clientes: true } } } }),
    filasDelPeriodo(`${mes}-01`, `${mesSiguiente(mes)}-01`),
    filasDelPeriodo(`${mesAnterior(mes)}-01`, `${mes}-01`),
    db.cliente.findMany({ where: { comisionista: { not: null }, vendedorId: null }, select: { comisionista: true, comisionPct: true } }),
  ]);

  // Comisionistas que estaban escritos en las fichas de los clientes y todavía no son vendedores.
  const yaVendedor = new Set(vendedores.map((v) => v.nombre.trim().toLowerCase()));
  const grupos = new Map<string, { nombre: string; clientes: number; pct: number }>();
  for (const c of conComisionista) {
    const nombre = (c.comisionista ?? "").trim();
    if (!nombre || yaVendedor.has(nombre.toLowerCase())) continue;
    const g = grupos.get(nombre.toLowerCase()) ?? { nombre, clientes: 0, pct: 0 };
    g.clientes += 1; g.pct = Math.max(g.pct, Number(c.comisionPct ?? 0));
    grupos.set(nombre.toLowerCase(), g);
  }

  const letras = letrasDeVendedores(vendedores);
  const idsConVentas = [...new Set(filasMes.filter((x) => x.estado === "ENTREGADO").map((x) => x.clienteId))];
  const clientesBase = await db.cliente.findMany({
    where: { OR: [{ activo: true }, { id: { in: idsConVentas } }] },
    select: { id: true, nombre: true, vendedorId: true, activo: true },
    orderBy: { nombre: "asc" },
  });
  const pctDe = new Map(vendedores.map((v) => [v.id, Number(v.comisionPct ?? 0)]));
  const netoCli = new Map<string, number>();
  const comCli = new Map<string, number>();
  for (const x of filasMes) {
    if (x.estado !== "ENTREGADO") continue;
    netoCli.set(x.clienteId, (netoCli.get(x.clienteId) ?? 0) + x.neto);
    const p = x.vendedorId ? pctDe.get(x.vendedorId) ?? 0 : 0;
    comCli.set(x.clienteId, (comCli.get(x.clienteId) ?? 0) + (x.neto * p) / 100);
  }
  const resumen: ResumenVendedor[] = vendedores.map((v) => {
    const pct = Number(v.comisionPct ?? 0);
    const r = resumenDe(filasMes.filter((x) => x.vendedorId === v.id), pct);
    return { id: v.id, nombre: v.nombre, letra: letras[v.id], pct, activo: v.activo, clientes: v._count.clientes, neto: r.neto, comision: r.comision };
  });
  const entFabrica = filasMes.filter((x) => x.vendedorId === null && x.estado === "ENTREGADO");
  const fabrica = {
    clientes: clientesBase.filter((c) => !c.vendedorId && c.activo).length,
    neto: entFabrica.reduce((t, x) => t + x.neto, 0),
  };
  const clientes: ClienteHoja[] = clientesBase.map((c) => ({ ...c, neto: netoCli.get(c.id) ?? 0, comision: comCli.get(c.id) ?? 0 }));
  const desdeInicial = `${mes}-01` > hoy() ? hoy() : `${mes}-01`;
  void filasAnt;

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

        {[...grupos.values()].map((g) => <BotonImportar key={g.nombre} comisionista={g.nombre} clientes={g.clientes} pct={g.pct ? String(g.pct).replace(".", ",") : ""} />)}

        {vendedores.length > 0 ? (
          <HojaComisiones mes={mes} desdeInicial={desdeInicial} vendedores={resumen} fabrica={fabrica} clientes={clientes} />
        ) : (
          <p className="rounded-xl border border-dashed border-stone-300 bg-white px-6 py-12 text-center text-stone-500">Todavía no hay vendedores. Con “+ Nuevo vendedor” cargás el primero.</p>
        )}

        <p className="text-[12px] leading-relaxed text-stone-500">Comisión = % de cada vendedor × lo facturado sin IVA en pedidos <b>entregados</b> de sus clientes mayoristas del mes. Cada venta cuenta para el vendedor que tenía al cliente el día de la entrega.</p>

        <CambiosRecientes />

        <div className="flex flex-wrap items-center justify-end gap-6 border-t border-stone-200 pt-4"><CambiarClave />{!(await esGerente()) && <BotonSalir />}</div>
      </main>
    </>
  );
}
