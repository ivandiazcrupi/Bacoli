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
            <p className="mt-1 text-sm text-stone-500">Informes para entender qué está pasando y decidir qué hacer. Se guardan en PDF.</p>
          </div>
        </div>

        {!gerente ? (
          <p className="mt-6 border border-stone-300 bg-white px-5 py-6 text-center text-stone-600">Este apartado lo ven solamente los gerentes.</p>
        ) : (
          <div className="mt-6 space-y-8">
            <Link href="/reportes/comercial" className="group grid gap-6 border border-stone-300 bg-white p-6 transition-colors hover:border-stone-500 md:grid-cols-[200px_1fr_auto] md:items-center">
              {/* Miniatura de la hoja */}
              <div className="mx-auto w-[150px] border border-stone-300 bg-[#faf8f1] p-3 md:mx-0" aria-hidden>
                <div className="h-[2px] w-8 bg-[#026433]" />
                <div className="mt-3 h-[7px] w-24 bg-stone-800" />
                <div className="mt-1 h-[7px] w-16 bg-[#aa0e1d]" />
                <div className="mt-3 grid grid-cols-3 gap-1">{[0, 1, 2].map((i) => <div key={i} className="h-5 bg-white ring-1 ring-stone-200" />)}</div>
                <div className="mt-3 space-y-1">{[22, 28, 18, 25].map((w, i) => <div key={i} className="h-[3px] bg-stone-300" style={{ width: `${w * 3.5}%` }} />)}</div>
                <div className="mt-3 flex h-8 items-end gap-[3px]">{[40, 55, 45, 70, 50, 35, 60].map((h, i) => <div key={i} className="flex-1 bg-[#026433]" style={{ height: `${h}%`, opacity: i === 6 ? 0.35 : 1 }} />)}</div>
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#026433]">Informe</p>
                <p className="mt-1 text-xl font-bold tracking-tight text-stone-900">Reporte comercial</p>
                <p className="mt-2 max-w-xl text-sm leading-relaxed text-stone-600">Para dejar de trabajar con sensaciones. Compara las últimas semanas con las anteriores y responde cuatro preguntas:</p>
                <ul className="mt-3 grid gap-x-8 gap-y-1.5 text-sm text-stone-700 sm:grid-cols-2">
                  <li className="flex gap-2"><span className="text-[#026433]">●</span> ¿Cayeron las ventas y por qué?</li>
                  <li className="flex gap-2"><span className="text-[#026433]">●</span> ¿Dónde: zona, vendedor o barrio?</li>
                  <li className="flex gap-2"><span className="text-[#026433]">●</span> ¿Qué clientes dejaron de pedir o piden menos?</li>
                  <li className="flex gap-2"><span className="text-[#026433]">●</span> ¿A quién llamar y qué decirle?</li>
                </ul>
              </div>
              <span className="justify-self-start border border-stone-800 bg-stone-800 px-5 py-2.5 text-sm font-semibold text-white group-hover:bg-stone-700 md:justify-self-end">Abrir informe ›</span>
            </Link>

            <Link href="/reportes/semanal" className="group grid gap-6 border border-stone-300 bg-white p-6 transition-colors hover:border-stone-500 md:grid-cols-[1fr_auto] md:items-center">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#026433]">Informe</p>
                <p className="mt-1 text-xl font-bold tracking-tight text-stone-900">Semana a semana y mes a mes</p>
                <p className="mt-2 max-w-2xl text-sm leading-relaxed text-stone-600">Elegís una semana (o un mes) y la compara con la anterior y con el promedio de las anteriores. Muestra día a día, quién faltó, quién se movió y, para toda la cartera, cómo viene cada cliente y qué % de la facturación representa.</p>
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
