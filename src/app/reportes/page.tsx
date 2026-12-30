import Link from "next/link";
import { Cabecera } from "@/components/Cabecera";
import { esGerente } from "@/lib/claveVendedores";
import { exigirOficina } from "@/lib/session";
import { CONTENEDOR_PEDIDOS } from "../pedidos/Encabezado";

// REPORTES: informes para analizar con calma y guardar en PDF. Hoy está el comercial; se pueden sumar más (cobranza, logística, producción).
export default async function Reportes() {
  const usuario = await exigirOficina();
  const gerente = await esGerente();
  return (
    <>
      <Cabecera usuario={usuario} />
      <main className={CONTENEDOR_PEDIDOS}>
        <div className="flex items-end justify-between border-b border-stone-300 pb-3">
          <p className="text-2xl font-bold tracking-tight text-stone-900">Reportes</p>
        </div>
        {!gerente ? (
          <p className="mt-6 rounded-lg border border-stone-300 bg-white px-5 py-6 text-center text-stone-600">Este apartado lo ven solamente los gerentes.</p>
        ) : (
          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Link href="/reportes/comercial" className="group block overflow-hidden rounded-lg border border-stone-300 bg-white hover:border-[#026433]">
              <div className="h-1.5 bg-[#026433]" />
              <div className="space-y-2 px-5 py-4">
                <p className="text-lg font-bold text-stone-900">Reporte comercial</p>
                <p className="text-sm text-stone-600">Cómo vienen las ventas: facturación, pedidos y unidades semana por semana, qué clientes dejaron de pedir, cuáles piden menos o con menos frecuencia, nuevos y los que más compran. Se guarda en PDF.</p>
                <p className="text-sm font-semibold text-[#026433] group-hover:underline">Abrir ›</p>
              </div>
            </Link>
          </div>
        )}
      </main>
    </>
  );
}
