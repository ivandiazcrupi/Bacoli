"use client";

import { useState } from "react";
import { AccionesVendedor, FormVendedor, UnirVendedor } from "./Formularios";

type Opc = { id: string; nombre: string };

/** Nombre del vendedor con sus botones a la vista: Editar (abre los datos ahí mismo), Dar de baja y Eliminar. */
export function EncabezadoFicha({ id, nombre, pct, usuarioId, activo, clientes, usuarios, otros }: {
  id: string; nombre: string; pct: number; usuarioId: string; activo: boolean; clientes: number; usuarios: Opc[]; otros: Opc[];
}) {
  const [editando, setEditando] = useState(false);
  return (
    <section className="rounded-xl border border-stone-300 bg-white p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="!border-0 text-3xl font-semibold tracking-tight">{nombre}{!activo && <span className="ml-3 rounded-full bg-stone-200 px-3 py-1 align-middle text-sm font-medium text-stone-600">de baja</span>}</h1>
          <p className="mt-1 text-sm text-stone-500">{pct ? `${String(pct).replace(".", ",")}% de comisión` : "Sin % de comisión cargado"}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => setEditando((e) => !e)} className="rounded-lg border border-stone-800 bg-stone-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-stone-700">{editando ? "Cerrar" : "✎ Editar"}</button>
          <AccionesVendedor id={id} nombre={nombre} activo={activo} clientes={clientes} />
        </div>
      </div>
      {editando && (
        <div className="mt-6 space-y-6 border-t border-stone-200 pt-6">
          <FormVendedor vendedor={{ id, nombre, pct: pct ? String(pct).replace(".", ",") : "", usuarioId }} usuarios={usuarios} />
          <div className="border-t border-stone-200 pt-5"><UnirVendedor id={id} nombre={nombre} otros={otros} /></div>
        </div>
      )}
    </section>
  );
}
