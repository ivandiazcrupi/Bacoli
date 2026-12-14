import Link from "next/link";
import { formatoPesos } from "@/lib/numeros";

export type ResumenVendedor = { id: string; nombre: string; letra: string; pct: number; activo: boolean; clientes: number; neto: number; comision: number };

const COLS = "grid grid-cols-[minmax(170px,2fr)_0.6fr_0.8fr_1.2fr_1.2fr_6rem] items-center gap-x-4 px-6";
const celda = "tabular-nums text-center";

/** Resumen del mes: una línea por vendedor, de los que más vendieron a los que menos. Tocar una línea abre su detalle. */
export function TablaResumen({ mes, vendedores, fabrica }: { mes: string; vendedores: ResumenVendedor[]; fabrica: { clientes: number; neto: number } }) {
  const ordenados = [...vendedores].sort((a, b) => Number(b.activo) - Number(a.activo) || b.neto - a.neto || a.nombre.localeCompare(b.nombre, "es"));
  const totalNeto = vendedores.reduce((t, v) => t + v.neto, 0) + fabrica.neto;
  const totalComision = vendedores.reduce((t, v) => t + v.comision, 0);
  return (
    <section aria-label="Resumen del mes" className="overflow-x-auto rounded-xl border border-stone-300 bg-white">
      <div className="min-w-[700px] text-[15px]">
        <div className={`${COLS} border-b border-stone-200 py-3.5 text-[12px] font-semibold uppercase tracking-wide text-stone-500`}>
          <span>Vendedor</span><span className="text-center">%</span><span className="text-center">Clientes</span><span className="text-center">Facturó</span><span className="text-center">Comisión</span><span />
        </div>
        {ordenados.map((v) => (
          <Link key={v.id} href={`/comercial/vendedores/${v.id}?mes=${mes}`} className={`${COLS} border-b border-stone-100 py-5 hover:bg-stone-50 ${v.activo ? "" : "opacity-50"}`}>
            <span className="flex min-w-0 items-center gap-2.5">
              <span className="w-7 shrink-0 text-center text-[13px] font-bold text-stone-500">({v.letra})</span>
              <span className="truncate text-[17px] font-semibold text-stone-900">{v.nombre}</span>
              {!v.activo && <span className="rounded-full bg-stone-200 px-2 text-[11px] text-stone-600">de baja</span>}
            </span>
            <span className={`${celda} text-stone-600`}>{v.pct ? `${String(v.pct).replace(".", ",")}%` : <span className="text-rojo-700">—</span>}</span>
            <span className={`${celda} text-stone-600`}>{v.clientes}</span>
            <span className={`${celda} text-stone-800`}>{formatoPesos(v.neto)}</span>
            <span className={`${celda} text-[17px] font-bold text-stone-900`}>{formatoPesos(v.comision)}</span>
            <span className="justify-self-end rounded-md border border-stone-800 px-4 py-1.5 text-[13px] font-semibold text-stone-800">Abrir</span>
          </Link>
        ))}
        <div className={`${COLS} border-b border-stone-100 py-5 text-stone-500`}>
          <span className="flex items-center gap-2.5"><span className="w-6 shrink-0 text-center text-[12px] font-bold text-stone-400">·</span><span className="font-semibold">De la fábrica</span></span>
          <span className={celda}>—</span><span className={celda}>{fabrica.clientes}</span><span className={celda}>{formatoPesos(fabrica.neto)}</span><span className={`${celda} text-stone-400`}>sin comisión</span><span />
        </div>
        <div className={`${COLS} bg-stone-50 py-4 text-[13px] font-semibold uppercase tracking-wide text-stone-600`}>
          <span>Total</span><span /><span /><span className={`${celda} normal-case`}>{formatoPesos(totalNeto)}</span><span className={`${celda} normal-case text-stone-900`}>{formatoPesos(totalComision)}</span><span />
        </div>
      </div>
    </section>
  );
}
