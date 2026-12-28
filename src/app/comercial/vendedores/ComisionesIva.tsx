import { formatoPesos } from "@/lib/numeros";

/** Comisión del mes con IVA y sin IVA, una al lado de la otra. La que se paga es la de SIN IVA. */
export function ComisionesIva({ pct, neto, total, comisionSin, comisionCon }: { pct: number; neto: number; total: number; comisionSin: number; comisionCon: number }) {
  const col = (titulo: string, nota: string, base: number, comision: number, destacada: boolean) => (
    <div className={`px-8 py-5 text-center ${destacada ? "bg-verde-50" : ""}`}>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">{titulo}</p>
      <p className="mt-1 text-[13px] text-stone-500">Facturó {formatoPesos(base)}</p>
      <p className={`mt-2 text-3xl font-semibold tabular-nums ${destacada ? "text-verde-800" : "text-stone-700"}`}>{formatoPesos(comision)}</p>
      <p className="mt-1 text-[12px] text-stone-500">{nota}</p>
    </div>
  );
  return (
    <section className="space-y-3">
      <h2 className="!border-0 text-lg font-semibold text-verde-800">Comisión: con IVA y sin IVA <span className="text-[13px] font-normal text-stone-500">({pct ? `${String(pct).replace(".", ",")}%` : "sin % cargado"})</span></h2>
      <div className="grid grid-cols-1 divide-stone-200 overflow-hidden rounded-xl border border-stone-300 bg-white sm:grid-cols-2 sm:divide-x">
        {col("Sin IVA", "es la que se paga", neto, comisionSin, true)}
        {col("Con IVA", "solo para comparar", total, comisionCon, false)}
      </div>
    </section>
  );
}
