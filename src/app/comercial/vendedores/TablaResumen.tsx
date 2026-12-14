import Link from "next/link";
import { formatoPesos } from "@/lib/numeros";

export type ResumenVendedor = { id: string; nombre: string; letra: string; pct: number; activo: boolean; clientes: number; neto: number; comision: number };

const th = "px-4 py-3 text-[11px] font-semibold uppercase tracking-wide text-stone-500";
const td = "px-4 py-3.5 text-right tabular-nums";

/** Resumen del mes: una línea por vendedor, de los que más vendieron a los que menos. Tocar "Abrir" muestra su detalle. */
export function TablaResumen({ mes, vendedores, fabrica }: { mes: string; vendedores: ResumenVendedor[]; fabrica: { clientes: number; neto: number } }) {
  const ordenados = [...vendedores].sort((a, b) => Number(b.activo) - Number(a.activo) || b.neto - a.neto || a.nombre.localeCompare(b.nombre, "es"));
  const totalClientes = vendedores.reduce((t, v) => t + v.clientes, 0) + fabrica.clientes;
  const totalNeto = vendedores.reduce((t, v) => t + v.neto, 0) + fabrica.neto;
  const totalComision = vendedores.reduce((t, v) => t + v.comision, 0);
  return (
    <section aria-label="Resumen del mes" className="overflow-x-auto rounded-xl border border-stone-300 bg-white">
      <table className="w-full min-w-[680px] table-fixed border-collapse text-[14px]">
        <colgroup><col /><col className="w-20" /><col className="w-24" /><col className="w-44" /><col className="w-44" /><col className="w-28" /></colgroup>
        <thead>
          <tr className="border-b border-stone-200 bg-stone-50">
            <th className={`${th} text-left`}>Vendedor</th><th className={`${th} text-right`}>%</th><th className={`${th} text-right`}>Clientes</th>
            <th className={`${th} text-right`}>Facturó</th><th className={`${th} text-right`}>Comisión</th><th className={th} />
          </tr>
        </thead>
        <tbody>
          {ordenados.map((v) => (
            <tr key={v.id} className={`border-b border-stone-100 hover:bg-stone-50 ${v.activo ? "" : "opacity-50"}`}>
              <td className="px-4 py-3.5">
                <span className="mr-2 inline-block w-6 text-center text-[12px] font-bold text-stone-500">({v.letra})</span>
                <span className="text-[15px] font-semibold text-stone-900">{v.nombre}</span>
                {!v.activo && <span className="ml-2 rounded-full bg-stone-200 px-2 text-[11px] text-stone-600">de baja</span>}
              </td>
              <td className={`${td} text-stone-600`}>{v.pct ? `${String(v.pct).replace(".", ",")}%` : <span className="text-rojo-700">—</span>}</td>
              <td className={`${td} text-stone-600`}>{v.clientes}</td>
              <td className={`${td} text-stone-800`}>{formatoPesos(v.neto)}</td>
              <td className={`${td} font-bold text-stone-900`}>{formatoPesos(v.comision)}</td>
              <td className="px-4 py-2 text-right"><Link href={`/comercial/vendedores/${v.id}?mes=${mes}`} className="inline-block rounded-md border border-stone-800 px-4 py-1.5 text-[13px] font-semibold text-stone-800 hover:bg-stone-800 hover:text-white">Abrir</Link></td>
            </tr>
          ))}
          <tr className="border-b border-stone-100 text-stone-500">
            <td className="px-4 py-3.5"><span className="mr-2 inline-block w-6 text-center text-stone-400">·</span>De la fábrica <span className="text-[12px] text-stone-400">(sin vendedor)</span></td>
            <td className={td}>—</td><td className={td}>{fabrica.clientes}</td><td className={td}>{formatoPesos(fabrica.neto)}</td><td className={`${td} text-[13px] text-stone-400`}>sin comisión</td><td />
          </tr>
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-stone-300 bg-stone-50 font-bold text-stone-900">
            <td className="px-4 py-3.5 text-[12px] uppercase tracking-wide">Total</td><td />
            <td className={td}>{totalClientes}</td><td className={td}>{formatoPesos(totalNeto)}</td><td className={td}>{formatoPesos(totalComision)}</td><td />
          </tr>
        </tfoot>
      </table>
    </section>
  );
}
