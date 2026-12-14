import Link from "next/link";
import { formatoPesos } from "@/lib/numeros";

export type ResumenVendedor = { id: string; nombre: string; letra: string; pct: number; activo: boolean; clientes: number; neto: number; comision: number };

const COLS = "grid grid-cols-[minmax(180px,1fr)_5rem_6rem_11rem_11rem_7rem] items-center gap-x-4 px-6";
const n = "text-right tabular-nums";

/** Resumen del mes: una línea por vendedor, de los que más vendieron a los que menos. "Abrir" muestra su detalle. */
export function TablaResumen({ mes, vendedores, fabrica }: { mes: string; vendedores: ResumenVendedor[]; fabrica: { clientes: number; neto: number } }) {
  const ordenados = [...vendedores].sort((a, b) => Number(b.activo) - Number(a.activo) || b.neto - a.neto || a.nombre.localeCompare(b.nombre, "es"));
  const totalClientes = vendedores.reduce((t, v) => t + v.clientes, 0) + fabrica.clientes;
  const totalNeto = vendedores.reduce((t, v) => t + v.neto, 0) + fabrica.neto;
  const totalComision = vendedores.reduce((t, v) => t + v.comision, 0);
  return (
    <section aria-label="Resumen del mes" className="overflow-x-auto rounded-xl border border-stone-300 bg-white">
      <div className="min-w-[760px] text-[14px]">
        <div className={`${COLS} bg-verde-800 py-3 text-[11px] font-semibold uppercase tracking-wider text-white`}>
          <span>Vendedor</span><span className="text-right">%</span><span className="text-right">Clientes</span><span className="text-right">Facturó</span><span className="text-right">Comisión</span><span />
        </div>
        {ordenados.map((v) => (
          <div key={v.id} className={`${COLS} border-b border-stone-200 py-3 hover:bg-verde-50 ${v.activo ? "" : "opacity-50"}`}>
            <span className="flex min-w-0 items-center gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-verde-100 text-[13px] font-bold text-verde-800">{v.letra}</span>
              <span className="truncate text-[16px] font-semibold text-stone-900">{v.nombre}</span>
              {!v.activo && <span className="rounded-full bg-stone-200 px-2 text-[11px] text-stone-600">de baja</span>}
            </span>
            <span className={`${n} text-stone-600`}>{v.pct ? `${String(v.pct).replace(".", ",")}%` : <span className="text-rojo-700">—</span>}</span>
            <span className={`${n} text-stone-600`}>{v.clientes}</span>
            <span className={`${n} text-stone-800`}>{formatoPesos(v.neto)}</span>
            <span className={`${n} text-[16px] font-bold text-verde-800`}>{formatoPesos(v.comision)}</span>
            <Link href={`/comercial/vendedores/${v.id}?mes=${mes}`} className="justify-self-end rounded-md bg-verde-700 px-5 py-1.5 text-[13px] font-semibold text-white hover:bg-verde-800">Abrir</Link>
          </div>
        ))}
        <div className={`${COLS} border-b border-stone-200 bg-stone-50 py-3 text-stone-500`}>
          <span className="flex items-center gap-3"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-stone-200 text-stone-500">·</span>De la fábrica <span className="text-[12px] text-stone-400">(sin vendedor)</span></span>
          <span className={n}>—</span><span className={n}>{fabrica.clientes}</span><span className={n}>{formatoPesos(fabrica.neto)}</span><span className={`${n} text-[13px] text-stone-400`}>sin comisión</span><span />
        </div>
        <div className={`${COLS} border-t-2 border-verde-700 bg-verde-50 py-3.5 font-bold text-stone-900`}>
          <span className="text-[12px] uppercase tracking-wider text-verde-800">Total</span><span />
          <span className={n}>{totalClientes}</span><span className={n}>{formatoPesos(totalNeto)}</span><span className={`${n} text-verde-800`}>{formatoPesos(totalComision)}</span><span />
        </div>
      </div>
    </section>
  );
}
