"use client";

import { titulo } from "@/lib/mayusculas";
import { useActionState, useState } from "react";
import { CampoMonto } from "@/components/CampoMonto";
import { formatoPesos, leerMonto, milesDeBase } from "@/lib/numeros";
import { DIAS_COSTO, HORAS_MINIMAS, conIvaLogistica } from "@/lib/ruta";
import { estiloCampo } from "@/components/campos";
import { cambiarActivoVehiculo, eliminarVehiculo, guardarVehiculo } from "../ruta/actions";

export type DatosVehiculo = { id: string; nombre: string; costosPorDia?: Record<string, number>; capacidad: string; costo: string; activo: boolean; tipoCobro: "DIA" | "HORA" };

const campo = `${estiloCampo} mt-0 py-2.5 text-base`;
const boton = "rounded-md px-4 py-2.5 text-sm font-semibold";

// Una camioneta = una tarjeta: arriba su nombre, capacidad y cómo cobra; en el medio el valor de cada día; abajo los botones.
// Sin `vehiculo`, es la tarjeta para agregar una nueva.
export function FilaVehiculo({ vehiculo }: { vehiculo?: DatosVehiculo }) {
  const [estado, enviar, cargando] = useActionState(guardarVehiculo.bind(null, vehiculo?.id ?? null), undefined);
  const [estadoBorrar, borrar] = useActionState(eliminarVehiculo, undefined);
  const v = (c: "nombre" | "capacidad") => estado?.valores?.[c] ?? vehiculo?.[c] ?? "";
  const activo = vehiculo?.activo ?? true;
  const [tipo, setTipo] = useState<"DIA" | "HORA">(vehiculo?.tipoCobro ?? "DIA");
  const [porDia, setPorDia] = useState<Record<string, string>>(() => Object.fromEntries(DIAS_COSTO.map((d) => { const propio = vehiculo?.costosPorDia?.[String(d.n)]; return [String(d.n), propio !== undefined ? milesDeBase(String(propio)) : milesDeBase(vehiculo?.costo)]; })));
  const porHora = tipo === "HORA";

  return (
    <div className={`border-t border-stone-300 px-5 py-4 first:border-t-0 ${vehiculo ? "bg-white" : "border-t-2 border-t-verde-700 bg-crema-100"} ${activo ? "" : "opacity-60"}`}>
      <form key={JSON.stringify(estado ?? null)} action={enviar} className="space-y-3 pl-4">
        {vehiculo && <input type="hidden" name="id" value={vehiculo.id} />}
        <input type="hidden" name="porDia" value="1" />
        <input type="hidden" name="tipoCobro" value={tipo} />

        {/* Fila de arriba: nombre, capacidad y cómo cobra */}
        <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_auto]">
          <label className="min-w-0">
            <span className="mb-0.5 block text-xs font-semibold text-stone-600">Nombre</span>
            <input name="nombre" aria-label="Nombre del vehículo" placeholder="Ej: Camioneta 1" autoCapitalize="words" defaultValue={titulo(v("nombre"))} required className={campo} />
          </label>
          <label className="min-w-0">
            <span className="mb-0.5 block text-xs font-semibold text-stone-600">Capacidad (paquetes)</span>
            <input name="capacidad" aria-label="Capacidad máxima en paquetes" inputMode="numeric" placeholder="Sin tope" defaultValue={v("capacidad")} className={campo} />
          </label>
          <div>
            <span className="mb-0.5 block text-xs font-semibold text-stone-600">Cobra por</span>
            <div className="inline-flex overflow-hidden rounded-md border border-stone-400" role="group" aria-label="Cómo cobra la logística">
              {([["DIA", "Día"], ["HORA", "Hora"]] as const).map(([valor, texto]) => (
                <button key={valor} type="button" onClick={() => setTipo(valor)} aria-pressed={tipo === valor} className={`px-5 py-2.5 text-sm font-semibold ${tipo === valor ? "bg-stone-800 text-white" : "bg-white text-stone-700 hover:bg-crema-100"}`}>
                  {texto}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Valor de cada día */}
        <div className="rounded-md border border-stone-300 bg-crema-50 px-4 py-3">
          <p className="text-sm font-semibold text-stone-800">{porHora ? "Valor de la hora, según el día" : "Valor del día, según el día"} <span className="font-normal text-stone-500">· sin IVA</span></p>
          <p className="mt-0.5 text-xs text-stone-600">
            {porHora
              ? `Abajo de cada casillero ves cuánto es con IVA 21%. En la hoja de ruta cargás las horas estimadas de cada día (mínimo ${HORAS_MINIMAS}): hora + IVA × horas ÷ unidades = costo por unidad.`
              : "Abajo de cada casillero ves cuánto es con IVA 21%. En la hoja de ruta ese valor + IVA se divide por las unidades que lleva = costo por unidad."}{" "}
            Un día vacío se carga a mano en la hoja de ruta.
          </p>
          <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {DIAS_COSTO.map((d) => {
              const m = leerMonto(porDia[String(d.n)] ?? "");
              return (
                <label key={d.n} className="min-w-0">
                  <span className="mb-0.5 block text-xs font-semibold text-stone-600">{d.largo}</span>
                  <CampoMonto name={`dia_${d.n}`} aria-label={`${porHora ? "Valor de la hora" : "Valor del día"} del ${d.largo.toLowerCase()}`} placeholder="Sin cargar" valor={porDia[String(d.n)]} onValor={(t) => setPorDia((p) => ({ ...p, [String(d.n)]: t }))} className={campo} />
                  {m !== null && porDia[String(d.n)]?.trim() && (
                    <span className="mt-0.5 block text-xs tabular-nums text-stone-600">
                      Con IVA {formatoPesos(conIvaLogistica(m))}{porHora ? " /h" : ""}
                      {porHora && <span className="block text-stone-500">{HORAS_MINIMAS} h = {formatoPesos(conIvaLogistica(m * HORAS_MINIMAS))}</span>}
                    </span>
                  )}
                </label>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button disabled={cargando} className={`${boton} bg-verde-700 text-white hover:bg-verde-800 disabled:opacity-60`}>{cargando ? "…" : vehiculo ? "Guardar" : "+ Agregar camioneta"}</button>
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
              {!activo && <span className="text-sm font-semibold text-stone-500">Desactivada: no aparece para sumarla a un día.</span>}
            </>
          )}
        </div>
      </form>
      {[estado, estadoBorrar].map((e, i) => (e?.error || e?.ok) && (
        <p key={i} className={`mt-2 pl-4 text-sm ${e.error ? "text-rojo-700" : "text-verde-800"}`}>{e.error ?? e.ok}</p>
      ))}
    </div>
  );
}
