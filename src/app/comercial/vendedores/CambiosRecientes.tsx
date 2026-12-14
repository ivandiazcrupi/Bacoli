import { db } from "@/lib/db";
import { DeshacerCambio } from "./DeshacerCambio";

const hora = (d: Date) => d.toLocaleString("es-AR", { timeZone: "America/Argentina/Buenos_Aires", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const diaCorto = (f: string) => `${Number(f.slice(8))}/${Number(f.slice(5, 7))}`;

/**
 * Historial de los cambios de clientes entre vendedores de los últimos 60 días, agrupados (un "Asignar clientes" = un renglón) y con
 * "Deshacer". Si hubo un cambio grande que SACÓ clientes a un vendedor, se marca para revisarlo: es lo que hace "desaparecer" comisiones.
 */
export async function CambiosRecientes() {
  const desde = new Date(Date.now() - 60 * 86_400_000);
  const regs = await db.asignacionVendedor.findMany({
    where: { estado: "APROBADA", resueltoEn: { gte: desde } },
    orderBy: { resueltoEn: "desc" }, take: 1500,
    include: { cliente: { select: { nombre: true } } },
  });
  if (regs.length === 0) return null;
  const [vendedores, usuarios] = await Promise.all([
    db.vendedor.findMany({ select: { id: true, nombre: true } }),
    db.usuario.findMany({ where: { id: { in: [...new Set(regs.map((r) => r.resueltoPor).filter((x): x is string => !!x))] } }, select: { id: true, nombre: true } }),
  ]);
  const nombreV = new Map(vendedores.map((v) => [v.id, v.nombre]));
  const nombreU = new Map(usuarios.map((u) => [u.id, u.nombre]));
  const v = (id: string | null) => (id ? nombreV.get(id) ?? "un vendedor eliminado" : "sin vendedor (fábrica)");

  type Lote = { regs: typeof regs; por: string | null; vendedorId: string | null; anteriorId: string | null; desde: string | null; cuando: Date };
  const lotes: Lote[] = [];
  for (const r of regs) {
    const ult = lotes[lotes.length - 1];
    const t = r.resueltoEn!.getTime();
    if (ult && ult.por === r.resueltoPor && ult.vendedorId === r.vendedorId && ult.anteriorId === r.anteriorId && ult.desde === r.desde && ult.cuando.getTime() - t <= 120_000) { ult.regs.push(r); continue; }
    lotes.push({ regs: [r], por: r.resueltoPor, vendedorId: r.vendedorId, anteriorId: r.anteriorId, desde: r.desde, cuando: r.resueltoEn! });
  }
  const muestra = lotes.slice(0, 25);
  const sospechosos = muestra.filter((l) => l.vendedorId === null && l.anteriorId && l.regs.length >= 5).length;

  return (
    <details open={sospechosos > 0} className={`rounded-xl border bg-white ${sospechosos > 0 ? "border-[#d9a406]" : "border-stone-300"}`}>
      <summary className="cursor-pointer select-none px-5 py-3 text-sm font-semibold text-stone-700 hover:text-stone-900">
        Cambios de clientes entre vendedores <span className="font-normal text-stone-500">· {lotes.length} en los últimos 60 días</span>
        {sospechosos > 0 && <span className="ml-3 rounded-full bg-[#fdf3c9] px-2.5 py-0.5 text-[12px] font-semibold text-[#8a6a05]">Revisá: hubo clientes sacados de un vendedor</span>}
      </summary>
      <ul className="divide-y divide-stone-100 border-t border-stone-200 text-[13px]">
        {muestra.map((l) => {
          const n = l.regs.length;
          const quita = l.vendedorId === null;
          const texto = quita
            ? `Sacó ${n} ${n === 1 ? "cliente" : "clientes"} de ${v(l.anteriorId)} (quedaron sin vendedor)`
            : l.anteriorId
              ? `Pasó ${n} ${n === 1 ? "cliente" : "clientes"} de ${v(l.anteriorId)} a ${v(l.vendedorId)}`
              : `Asignó ${n} ${n === 1 ? "cliente" : "clientes"} a ${v(l.vendedorId)} (antes sin vendedor)`;
          const sospechoso = quita && l.anteriorId && n >= 5;
          return (
            <li key={l.regs[0].id} className={`px-5 py-3 ${sospechoso ? "bg-[#fdf8e3]" : ""}`}>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="w-28 text-stone-500 tabular-nums">{hora(l.cuando)}</span>
                <span className="min-w-0 flex-1"><b className="font-semibold text-stone-900">{texto}</b><span className="text-stone-500"> · por {l.por ? nombreU.get(l.por) ?? "—" : "—"}{l.desde ? ` · cuenta desde el ${diaCorto(l.desde)}` : ""}</span></span>
                <DeshacerCambio ids={l.regs.map((r) => r.id)} resumen={texto} />
              </div>
              <details className="mt-1 text-[12px] text-stone-500">
                <summary className="cursor-pointer hover:text-stone-800">Ver los clientes</summary>
                <p className="mt-1 leading-relaxed">{l.regs.map((r) => r.cliente.nombre).sort((a, b) => a.localeCompare(b, "es")).join(" · ")}</p>
              </details>
            </li>
          );
        })}
      </ul>
    </details>
  );
}
