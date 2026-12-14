import Link from "next/link";
import { Cabecera } from "@/components/Cabecera";
import { vendedoresDesbloqueado } from "@/lib/claveVendedores";
import { db } from "@/lib/db";
import { esFechaValida, hoy } from "@/lib/fechas";
import { exigirOficina } from "@/lib/session";
import { filasDelPeriodo, letrasDeVendedores, mesAnterior, mesSiguiente, nombreMes, resumenDe } from "@/lib/vendedores";
import { CONTENEDOR_PEDIDOS } from "../../pedidos/Encabezado";
import { EncabezadoComercial } from "../EncabezadoComercial";
import { PantallaBloqueada } from "./Bloqueo";
import { BotonImportar } from "./Formularios";
import { TopClientes, type TopCliente } from "./TopClientes";
import { TablaResumen, type ResumenVendedor } from "./TablaResumen";

const nav = "flex h-9 items-center rounded-md border border-stone-300 bg-white px-3 text-sm font-semibold hover:border-stone-600";

// VENDEDORES: quién comisiona, cuánto vendió y cuánto le toca este mes. Se entra con la contraseña del apartado.
export default async function Vendedores({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const usuario = await exigirOficina();
  if (!(await vendedoresDesbloqueado())) return <PantallaBloqueada usuario={usuario} />;
  const { mes: mesParam } = await searchParams;
  const actual = hoy().slice(0, 7);
  const mes = mesParam && /^\d{4}-\d{2}$/.test(mesParam) && esFechaValida(`${mesParam}-01`) ? mesParam : actual;

  const [vendedores, filasMes, conComisionista] = await Promise.all([
    db.vendedor.findMany({ orderBy: [{ activo: "desc" }, { creadoEn: "asc" }], include: { _count: { select: { clientes: true } } } }),
    filasDelPeriodo(`${mes}-01`, `${mesSiguiente(mes)}-01`),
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

        {[...grupos.values()].map((g) => <BotonImportar key={g.nombre} comisionista={g.nombre} clientes={g.clientes} pct={g.pct ? String(g.pct).replace(".", ",") : ""} />)}

        {vendedores.length > 0 ? (
          <>
            <TablaResumen mes={mes} vendedores={resumen} fabrica={fabrica} />
            <TopClientes titulo="Los 10 mejores clientes de los vendedores" clientes={[...porCli.values()]} base={baseVendedores} conVendedor />
          </>
        ) : (
          <p className="rounded-xl border border-dashed border-stone-300 bg-white px-6 py-12 text-center text-stone-500">Todavía no hay vendedores. Con “+ Nuevo vendedor” cargás el primero.</p>
        )}
      </main>
    </>
  );
}
