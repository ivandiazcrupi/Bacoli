import type { ReactNode } from "react";
import { PestanasSeccion } from "@/components/PestanasSeccion";

export type PestañaComercial = "clientes" | "leads" | "vendedores" | "estadisticas" | "tienda";

const ITEMS: { id: PestañaComercial; texto: string; href: string; suave?: boolean }[] = [
  { id: "clientes", texto: "Clientes", href: "/comercial" },
  { id: "vendedores", texto: "Vendedores", href: "/comercial/vendedores" },
  { id: "tienda", texto: "Tienda online", href: "/comercial/tienda" },
  { id: "estadisticas", texto: "Estadísticas", href: "/comercial/estadisticas" },
  { id: "leads", texto: "Leads", href: "/comercial/leads", suave: true },
];

// Título de COMERCIAL (con botones a la derecha) y debajo las solapas, iguales a las de Pedidos y Cuenta corriente.
export function EncabezadoComercial({ activa, derecha, titulo = "Comercial" }: { activa: PestañaComercial; derecha?: ReactNode; titulo?: string; verVendedores?: boolean }) {
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight">{titulo}</h1>
        <div className="flex flex-wrap items-center gap-2">{derecha}</div>
      </div>
      <PestanasSeccion items={ITEMS} activa={activa} etiqueta="Comercial" />
    </>
  );
}
