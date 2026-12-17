import Link from "next/link";
import { formatoPesos } from "@/lib/numeros";

export type FilaPauta = { clienteId: string; nombre: string; vendedor: string; alta: string; nuevo: boolean; comprobante: "Factura" | "Remito" | null; pedidos: number; neto: number; total: number };

const n = "text-right tabular-nums";
const dia = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(2, 4)}`;

/**
 * CLIENTES DE PAUTA del mes: los que llegaron por publicidad. "Nuevos" = los que se cargaron como cliente en el mes; la tabla suma lo que
 * compraron (lo ENTREGADO) en el mes. Vendió = sin IVA; Facturó = con IVA.
 */
export function PautaClientes({ filas, totalPauta }: { filas: FilaPauta[]; totalPauta: number }) {
  const nuevos = filas.filter((f) => f.nuevo);
  const suma = (l: FilaPauta[], k: "neto" | "total") => l.reduce((t, f) => t + f[k], 0);
  const cols = "grid grid-cols-[minmax(180px,1fr)_9rem_6rem_6rem_5rem_10rem_10rem] items-center gap-x-4 px-6";
  const dato = (titulo: string, valor: string, detalle?: string) => (
    <div className="border-l border-stone-200 px-5 first:border-0">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">{titulo}</p>
      <p className="text-[20px] font-bold text-verde-800">{valor}</p>
      {detalle && <p className="text-[12px] text-stone-500">{detalle}</p>}
    </div>
  );
  return (
    <section className="space-y-3">
      <h2 className="!border-0 text-lg font-semibold text-verde-800">Clientes de pauta <span className="text-[12px] font-normal text-stone-500">· cuenta lo entregado y lo que ya pasó su día de entrega</span></h2>
      <div className="overflow-x-auto rounded-xl border border-stone-300 bg-white">
        <div className="min-w-[840px] text-[14px]">
          <div className="grid grid-cols-4 gap-y-2 border-b border-stone-200 py-4">
            {dato("Nuevos del mes", String(nuevos.length), "clientes de pauta cargados este mes")}
            {dato("Facturaron los nuevos", formatoPesos(suma(nuevos, "total")), `${formatoPesos(suma(nuevos, "neto"))} sin IVA`)}
            {dato("Facturó toda la pauta", formatoPesos(suma(filas, "total")), `${formatoPesos(suma(filas, "neto"))} sin IVA`)}
            {dato("Clientes de pauta", String(totalPauta), "activos en total")}
          </div>
          <div className={`${cols} bg-verde-800 py-3 text-[11px] font-semibold uppercase tracking-wider text-white`}>
            <span>Cliente</span><span>Vendedor</span><span className="text-center">Alta</span><span className="text-center">Compra con</span><span className="text-right">Pedidos</span>
            <span className="text-right">Vendió · sin IVA</span><span className="text-right">Facturó · con IVA</span>
          </div>
          {filas.map((f) => (
            <div key={f.clienteId} className={`${cols} border-b border-stone-200 py-2.5 last:border-0 hover:bg-verde-50`}>
              <span className="flex items-center gap-2 truncate">
                <Link href={`/clientes/${f.clienteId}`} className="truncate font-semibold text-stone-900 hover:underline" title={f.nombre}>{f.nombre}</Link>
                {f.nuevo && <span className="rounded bg-verde-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-verde-800">Nuevo</span>}
              </span>
              <span className="truncate text-stone-600">{f.vendedor}</span>
              <span className="text-center text-stone-600">{dia(f.alta)}</span>
              <span className={`text-center font-semibold ${f.comprobante === "Factura" ? "text-verde-800" : "text-stone-700"}`}>{f.comprobante ?? "—"}</span>
              <span className={`${n} text-stone-600`}>{f.pedidos}</span>
              <span className={`${n} font-bold text-verde-800`}>{formatoPesos(f.neto)}</span>
              <span className={`${n} text-stone-700`}>{formatoPesos(f.total)}</span>
            </div>
          ))}
          {filas.length === 0 && <p className="px-6 py-8 text-center text-stone-500">Este mes no hay clientes de pauta nuevos ni con entregas. Para marcar un cliente como de pauta: su ficha → “De pauta”.</p>}
        </div>
      </div>
    </section>
  );
}
