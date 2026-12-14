import { formatoPesos } from "@/lib/numeros";

export type TopCliente = { clienteId: string; nombre: string; pedidos: number; neto: number; total: number; vendedor?: string };

const th = "px-4 py-3.5 text-[12px] font-semibold uppercase tracking-wide text-stone-500";
const num = "px-4 py-3.5 text-right tabular-nums";

/** Los 10 clientes que más compraron en el mes (lo ENTREGADO). "Vendió" = sin IVA; "Facturó" = con IVA. */
export function TopClientes({ titulo, clientes, base, conVendedor = false }: { titulo: string; clientes: TopCliente[]; base: number; conVendedor?: boolean }) {
  const top = [...clientes].sort((a, b) => b.neto - a.neto).slice(0, 10);
  return (
    <section className="space-y-3">
      <h2 className="!border-0 text-lg font-semibold">{titulo}</h2>
      <div className="overflow-x-auto rounded-xl border border-stone-300 bg-white">
        <table className="w-full min-w-[680px] table-fixed border-collapse text-[15px]">
          <colgroup>
            <col className="w-14" /><col />{conVendedor && <col className="w-44" />}<col className="w-24" /><col className="w-48" /><col className="w-48" /><col className="w-20" />
          </colgroup>
          <thead>
            <tr className="border-b border-stone-200 bg-stone-50">
              <th className={`${th} text-center`}>#</th>
              <th className={`${th} text-left`}>Cliente</th>
              {conVendedor && <th className={`${th} text-left`}>Vendedor</th>}
              <th className={`${th} text-right`}>Pedidos</th>
              <th className={`${th} text-right`}>Vendió<span className="block text-[10px] font-medium normal-case tracking-normal text-stone-400">sin IVA</span></th>
              <th className={`${th} text-right`}>Facturó<span className="block text-[10px] font-medium normal-case tracking-normal text-stone-400">con IVA</span></th>
              <th className={`${th} text-right`}>% del total</th>
            </tr>
          </thead>
          <tbody>
            {top.map((c, i) => (
              <tr key={c.clienteId} className="border-b border-stone-100 last:border-0 hover:bg-stone-50">
                <td className="px-4 py-3.5 text-center text-[13px] font-bold text-stone-400">{i + 1}</td>
                <td className="truncate px-4 py-3.5 font-semibold text-stone-900" title={c.nombre}>{c.nombre}</td>
                {conVendedor && <td className="truncate px-4 py-3.5 text-stone-600">{c.vendedor}</td>}
                <td className={`${num} text-stone-600`}>{c.pedidos}</td>
                <td className={`${num} font-semibold text-stone-900`}>{formatoPesos(c.neto)}</td>
                <td className={`${num} text-stone-700`}>{formatoPesos(c.total)}</td>
                <td className={`${num} text-stone-500`}>{base > 0 ? `${Math.round((c.neto / base) * 100)}%` : "—"}</td>
              </tr>
            ))}
            {top.length === 0 && <tr><td colSpan={conVendedor ? 7 : 6} className="px-6 py-8 text-center text-stone-500">Todavía no hay entregas este mes.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}
