import Link from "next/link";
import { Cabecera } from "@/components/Cabecera";
import { esGerente } from "@/lib/claveVendedores";
import { exigirOficina } from "@/lib/session";
import { CONTENEDOR_PEDIDOS } from "../pedidos/Encabezado";

// REPORTES: informes para analizar con calma, decidir y guardar en PDF. Hoy está el comercial; se suman más a pedido.
const PROXIMOS = [
  { t: "Cobranza", d: "Quién debe, desde cuándo y a quién reclamar primero." },
  { t: "Logística", d: "Costo por unidad por camioneta, día y zona." },
  { t: "Producción", d: "Lo producido contra lo vendido y el desperdicio." },
];

export default async function Reportes() {
  const usuario = await exigirOficina();
  const gerente = await esGerente();
  return (
    <>
      <Cabecera usuario={usuario} />
      <main className={CONTENEDOR_PEDIDOS}>
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Reportes</h1>
            <p className="mt-1 text-sm text-stone-500">Informes para entender qué está pasando con los clientes y decidir qué hacer. Se guardan en PDF.</p>
          </div>
        </div>

        {!gerente ? (
          <p className="mt-6 border border-stone-300 bg-white px-5 py-6 text-center text-stone-600">Este apartado lo ven solamente los gerentes.</p>
        ) : (
          <div className="mt-6 space-y-8">
            <Link href="/reportes/semana" className="group grid gap-4 border border-stone-300 bg-white p-6 transition-colors hover:border-stone-500 md:grid-cols-[1fr_auto] md:items-center">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#0E5A34]">Informe</p>
                <p className="mt-1 text-xl font-bold tracking-tight text-stone-900">Reporte semanal (martes a lunes)</p>
                <p className="mt-2 max-w-2xl text-sm leading-relaxed text-stone-600">Una hoja por pregunta: cuánto pesa cada cliente en la facturación, quién dejó de pedir y quién volvió, quién pide menos y quién pide más, por qué fue buena o mala, y cuántos clientes nuevos entraron (con los de pauta).</p>
              </div>
              <span className="justify-self-start border border-stone-800 bg-stone-800 px-5 py-2.5 text-sm font-semibold text-white group-hover:bg-stone-700 md:justify-self-end">Abrir informe ›</span>
            </Link>

            <Link href="/reportes/mes" className="group grid gap-4 border border-stone-300 bg-white p-6 transition-colors hover:border-stone-500 md:grid-cols-[1fr_auto] md:items-center">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#0E5A34]">Informe</p>
                <p className="mt-1 text-xl font-bold tracking-tight text-stone-900">Reporte mensual</p>
                <p className="mt-2 max-w-2xl text-sm leading-relaxed text-stone-600">Una hoja por pregunta: cuánto pesa cada cliente en la facturación, quién dejó de pedir y quién volvió, quién pide menos y quién pide más, por qué fue buena o mala, y cuántos clientes nuevos entraron (con los de pauta). Mismo análisis, mes completo.</p>
              </div>
              <span className="justify-self-start border border-stone-800 bg-stone-800 px-5 py-2.5 text-sm font-semibold text-white group-hover:bg-stone-700 md:justify-self-end">Abrir informe ›</span>
            </Link>

            <div>
              <p className="mb-3 text-[11px] font-bold uppercase tracking-[0.2em] text-stone-400">Próximos informes</p>
              <div className="grid gap-4 md:grid-cols-3">
                {PROXIMOS.map((p) => (
                  <div key={p.t} className="border border-dashed border-[#c6c2b7] px-5 py-4">
                    <p className="font-semibold text-stone-500">{p.t}</p>
                    <p className="mt-1 text-sm text-stone-400">{p.d}</p>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-xs text-stone-400">Si querés que armemos alguno de estos, pedilo y se suma acá.</p>
            </div>
          </div>
        )}
      </main>
    </>
  );
}
