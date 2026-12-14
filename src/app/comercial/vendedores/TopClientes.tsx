import { formatoPesos } from "@/lib/numeros";

export type TopCliente = { clienteId: string; nombre: string; pedidos: number; neto: number; total: number; vendedor?: string };

const n = "text-right tabular-nums";

/** Los 10 clientes que más compraron en el mes (lo ENTREGADO). "Vendió" = sin IVA; "Facturó" = con IVA. */
export function TopClientes({ titulo, clientes, base, conVendedor = false }: { titulo: string; clientes: TopCliente[]; base: number; conVendedor?: boolean }) {
  const top = [...clientes].sort((a, b) => b.neto - a.neto).slice(0, 10);
  const cols = `grid ${conVendedor ? "grid-cols-[2.5rem_minmax(180px,1fr)_10rem_5rem_10rem_10rem_6rem]" : "grid-cols-[2.5rem_minmax(180px,1fr)_5rem_10rem_10rem_6rem]"} items-center gap-x-4 px-6`;
  return (
    <section className="space-y-3">
      <h2 className="!border-0 text-lg font-semibold text-verde-800">{titulo}</h2>
      <div className="overflow-x-auto rounded-xl border border-stone-300 bg-white">
        <div className="min-w-[720px] text-[14px]">
          <div className={`${cols} bg-verde-800 py-3 text-[11px] font-semibold uppercase tracking-wider text-white`}>
            <span className="text-center">#</span><span>Cliente</span>{conVendedor && <span>Vendedor</span>}<span className="text-right">Pedidos</span>
            <span className="text-right">Vendió · sin IVA</span><span className="text-right">Facturó · con IVA</span><span className="text-right">% del total</span>
          </div>
          {top.map((c, i) => (
            <div key={c.clienteId} className={`${cols} border-b border-stone-200 py-2.5 last:border-0 hover:bg-verde-50`}>
              <span className={`mx-auto flex h-7 w-7 items-center justify-center rounded-full text-[12px] font-bold ${i < 3 ? "bg-verde-700 text-white" : "bg-stone-200 text-stone-600"}`}>{i + 1}</span>
              <span className="truncate font-semibold text-stone-900" title={c.nombre}>{c.nombre}</span>
              {conVendedor && <span className="truncate text-stone-600">{c.vendedor}</span>}
              <span className={`${n} text-stone-600`}>{c.pedidos}</span>
              <span className={`${n} font-bold text-verde-800`}>{formatoPesos(c.neto)}</span>
              <span className={`${n} text-stone-700`}>{formatoPesos(c.total)}</span>
              <span className={`${n} text-stone-500`}>{base > 0 ? `${Math.round((c.neto / base) * 100)}%` : "—"}</span>
            </div>
          ))}
          {top.length === 0 && <p className="px-6 py-8 text-center text-stone-500">Todavía no hay entregas este mes.</p>}
        </div>
      </div>
    </section>
  );
}
