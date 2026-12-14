"use client";

import { titulo } from "@/lib/mayusculas";
import { useActionState, useState } from "react";
import { CampoMonto } from "@/components/CampoMonto";
import { formatoPesos, leerMonto, milesDeBase } from "@/lib/numeros";
import { DIAS_COSTO, conIvaLogistica } from "@/lib/ruta";
import { cabeceraTabla, estiloCampo } from "@/components/campos";
import { cambiarActivoVehiculo, eliminarVehiculo, guardarVehiculo } from "../ruta/actions";

export type DatosVehiculo = { id: string; nombre: string; costosPorDia?: Record<string, number>; capacidad: string; costo: string; activo: boolean };

const COLUMNAS = "lg:grid-cols-[2fr_1.4fr_23rem]";
const COLUMNAS_COSTO = COLUMNAS;
const campo = `${estiloCampo} mt-0 py-3 text-base`;
const boton = "rounded-md px-4 py-3 text-sm font-semibold shadow-sm";
const etiquetaChica = "mb-0.5 block text-xs font-semibold text-stone-600 lg:hidden";

export function EncabezadoVehiculos({ verCosto }: { verCosto?: boolean }) {
  return (
    <div className={`hidden gap-3 px-5 py-3.5 lg:grid ${cabeceraTabla} ${verCosto ? COLUMNAS_COSTO : COLUMNAS}`}>
      <span>Vehículo</span><span>Capacidad máxima (paquetes)</span><span className="w-[23rem]" />
    </div>
  );
}

// Un vehículo por fila, editable ahí mismo. Sin `vehiculo`, agrega uno nuevo.
export function FilaVehiculo({ vehiculo, verCosto }: { vehiculo?: DatosVehiculo; verCosto?: boolean }) {
  const [estado, enviar, cargando] = useActionState(guardarVehiculo.bind(null, vehiculo?.id ?? null), undefined);
  const [estadoBorrar, borrar] = useActionState(eliminarVehiculo, undefined);
  const v = (c: "nombre" | "capacidad" | "costo") => estado?.valores?.[c] ?? vehiculo?.[c] ?? "";
  const activo = vehiculo?.activo ?? true;
  const [porDia, setPorDia] = useState<Record<string, string>>(() => Object.fromEntries(DIAS_COSTO.map((d) => { const propio = vehiculo?.costosPorDia?.[String(d.n)]; return [String(d.n), propio !== undefined ? milesDeBase(String(propio)) : milesDeBase(vehiculo?.costo)]; })));
  const propios = DIAS_COSTO.filter((d) => porDia[String(d.n)]?.trim());

  return (
    <div className={`grid grid-cols-2 items-end gap-3 border-t border-stone-300 px-5 py-4 lg:items-center ${verCosto ? COLUMNAS_COSTO : COLUMNAS} ${vehiculo ? "bg-white even:bg-crema-50" : "border-t-2 border-t-verde-700 bg-crema-100"} ${activo ? "" : "opacity-60"}`}>
      <form key={JSON.stringify(estado ?? null)} action={enviar} className="contents">
        {vehiculo && <input type="hidden" name="id" value={vehiculo.id} />}
        <label className="col-span-2 min-w-0 lg:col-span-1">
          <span className={etiquetaChica}>Vehículo</span>
          <input name="nombre" aria-label="Nombre del vehículo" placeholder="Ej: Camioneta 1" autoCapitalize="words" defaultValue={titulo(v("nombre"))} required className={campo} />
        </label>
        <label className="min-w-0">
          <span className={etiquetaChica}>Capacidad máxima (paquetes)</span>
          <input name="capacidad" aria-label="Capacidad máxima en paquetes" inputMode="numeric" placeholder="Sin tope" defaultValue={v("capacidad")} className={campo} />
        </label>
        {verCosto && (
          <>
            <input type="hidden" name="porDia" value="1" />
            <details className="order-last col-span-full rounded-md border border-stone-300 bg-white/60 px-3 py-2">
              <summary className="cursor-pointer text-sm font-semibold text-stone-700">
                Costo de logística por día{" "}
                <span className="font-normal text-stone-500">
                  {propios.length === 0 ? "· sin cargar" : `· ${propios.map((d) => `${d.corto} ${formatoPesos(leerMonto(porDia[String(d.n)]) ?? 0)}`).join(" · ")}`}
                </span>
              </summary>
              <p className="mt-2 text-xs text-stone-600">Escribí el costo de cada día SIN IVA (abajo de cada casillero se ve con el IVA 21%). Un día vacío = el costo se carga a mano en la hoja de ruta cuando sale esa camioneta (se avisa al sumarla).</p>
              <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                {DIAS_COSTO.map((d) => (
                  <label key={d.n} className="min-w-0">
                    <span className="mb-0.5 block text-xs font-semibold text-stone-600">{d.largo}</span>
                    <CampoMonto name={`dia_${d.n}`} aria-label={`Costo del ${d.largo.toLowerCase()}`} placeholder="Sin cargar" valor={porDia[String(d.n)]} onValor={(t) => setPorDia((p) => ({ ...p, [String(d.n)]: t }))} className={campo} />
                    {porDia[String(d.n)]?.trim() && <span className="mt-0.5 block text-xs text-stone-500">Con IVA {formatoPesos(conIvaLogistica(leerMonto(porDia[String(d.n)]) ?? 0))}</span>}
                  </label>
                ))}
              </div>
            </details>
          </>
        )}
        <div className="col-span-2 flex flex-wrap items-center gap-3 lg:col-span-1 lg:w-[23rem] lg:flex-nowrap">
          <button disabled={cargando} className={`${boton} bg-verde-700 text-white hover:bg-verde-800 disabled:opacity-60`}>{cargando ? "…" : vehiculo ? "Guardar" : "+ Agregar"}</button>
          {vehiculo && (
            <>
              <button formAction={cambiarActivoVehiculo} formNoValidate className={`${boton} border border-stone-400 bg-white hover:border-verde-700`}>{activo ? "Desactivar" : "Activar"}</button>
              <button
                formAction={borrar}
                formNoValidate
                onClick={(e) => { if (!window.confirm(`¿Eliminar el vehículo ${vehiculo.nombre}? Si ya salió a repartir, se oculta pero las hojas de ruta viejas conservan su nombre.`)) e.preventDefault(); }}
                className={`${boton} border border-rojo-600 bg-white text-rojo-700 hover:bg-rojo-50`}
              >
                Eliminar
              </button>
            </>
          )}
        </div>
      </form>
      {[estado, estadoBorrar].map((e, i) => (e?.error || e?.ok) && (
        <p key={i} className={`col-span-full text-sm ${e.error ? "text-rojo-700" : "text-verde-800"}`}>{e.error ?? e.ok}</p>
      ))}
    </div>
  );
}
