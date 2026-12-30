import { Cabecera } from "@/components/Cabecera";
import { db } from "@/lib/db";
import { exigirOficina } from "@/lib/session";
import { CONTENEDOR_PEDIDOS, EncabezadoPedidos } from "../Encabezado";
import { TOPE_COSTO_POR_PIZZA, costosPorDiaDe } from "@/lib/ruta";
import { CostoLogisticoUnidad } from "./CostoLogisticoUnidad";
import { FilaVehiculo } from "./FilaVehiculo";
import { ListaVehiculos } from "./ListaVehiculos";

// Los vehículos de la empresa. Cada día, en la hoja de ruta, se elige cuáles salen.
export default async function Vehiculos() {
  const usuario = await exigirOficina();
  const empresa = await db.empresa.findUnique({ where: { id: "principal" }, select: { costoLogisticoUnidad: true } });
  const vehiculos = await db.vehiculo.findMany({ where: { eliminado: false }, orderBy: [{ activo: "desc" }, { orden: "asc" }] });

  return (
    <>
      <Cabecera usuario={usuario} />
      <main className={CONTENEDOR_PEDIDOS}>
        <EncabezadoPedidos activa="vehiculos" />
        <p className="text-sm text-stone-600">
          Una tarjeta por camioneta; <b>acomodalas arrastrando</b> el asa ⋮⋮. Cada una <b>cobra por día o por hora</b>: cargás el valor de cada día de la semana (sin IVA) y el sistema le suma el IVA 21% y lo divide por las unidades que lleva. Las que cobran <b>por hora</b> piden las horas estimadas en la hoja de ruta (mínimo 8). La <b>capacidad</b> es en paquetes y en la hoja de ruta avisa si te pasás (no frena).
        </p>
        <CostoLogisticoUnidad inicial={empresa?.costoLogisticoUnidad ? String(Number(empresa.costoLogisticoUnidad)) : ""} porDefecto={TOPE_COSTO_POR_PIZZA} />
        <div className="overflow-hidden rounded-xl border-2 border-stone-300 bg-white">
          <ListaVehiculos vehiculos={vehiculos.map((v) => ({ id: v.id, nombre: v.nombre, costosPorDia: costosPorDiaDe(v.costosPorDia), capacidad: v.capacidad?.toString() ?? "", costo: v.costoLogistico ? String(Number(v.costoLogistico)) : "", activo: v.activo, tipoCobro: v.tipoCobro === "HORA" ? "HORA" : "DIA" }))} />
          <FilaVehiculo />
        </div>
      </main>
    </>
  );
}
