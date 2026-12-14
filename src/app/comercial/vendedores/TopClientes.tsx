import { formatoPesos } from "@/lib/numeros";

export type TopCliente = { clienteId: string; nombre: string; pedidos: number; neto: number; total: number; vendedor?: string };

/** Los 10 clientes que más compraron en el mes (lo ENTREGADO). "Vendió" = sin IVA; "Facturó" = con IVA. */
export function TopClientes({ titulo, clientes, base, conVendedor = false }: { titulo: string; clientes: TopCliente[]; base: number; conVendedor?: boolean }) {
  const top = [...clientes].sort((a, b) => b.neto - a.neto).slice(0, 10);
  const cols = conVendedor ? "grid-cols-[2.5rem_minmax(170px,2fr)_1.2fr_0.7fr_1.2fr_1.2fr_0.7fr]" : "grid-cols-[2.5rem_minmax(170px,2fr)_0.7fr_1.2fr_1.2fr_0.7fr]";
  return (
    <section className="space-y-3">
      <h2 className="!border-0 text-lg font-semibold">{titulo}</h2>
      <div className="overflow-x-auto rounded-xl border border-stone-300 bg-white">
        <div className="min-w-[640px] text-[14px]">
          <div className={`grid ${cols} items-center gap-x-4 border-b border-stone-200 px-6 py-3 text-[11px] font-semibold uppercase tracking-wide text-stone-500`}>
            <span>#</span><span>Cliente</span>{conVendedor && <span>Vendedor</span>}<span className="text-center">Pedidos</span><span className="text-center">Vendió (sin IVA)</span><span className="text-center">Facturó (con IVA)</span><span className="text-center">%</span>
          </div>
          {top.map((c, i) => (
            <div key={c.clienteId} className={`grid ${cols} items-center gap-x-4 border-b border-stone-100 px-6 py-3 hover:bg-stone-50`}>
              <span className="font-bold text-stone-400">{i + 1}</span>
              <span className="truncate font-semibold text-stone-900" title={c.nombre}>{c.nombre}</span>
              {conVendedor && <span className="truncate text-stone-600">{c.vendedor}</span>}
              <span className="text-center tabular-nums text-stone-600">{c.pedidos}</span>
              <span className="text-center font-semibold tabular-nums text-stone-900">{formatoPesos(c.neto)}</span>
              <span className="text-center tabular-nums text-stone-700">{formatoPesos(c.total)}</span>
              <span className="text-center tabular-nums text-stone-500">{base > 0 ? `${Math.round((c.neto / base) * 100)}%` : "—"}</span>
            </div>
          ))}
          {top.length === 0 && <p className="px-6 py-8 text-center text-stone-500">Todavía no hay entregas este mes.</p>}
        </div>
      </div>
    </section>
  );
}
