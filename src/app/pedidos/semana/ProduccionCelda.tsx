"use client";

import { useState, useTransition } from "react";
import { guardarProduccionEstimada } from "./actions";

/** Casillero de la producción estimada de un día (unidades). Enter o salir del campo guarda. Va dentro de una fila-enlace: no navega al tocarlo. */
export function ProduccionCelda({ fecha, valor, vendido }: { fecha: string; valor: number | null; vendido: number }) {
  const [v, setV] = useState(valor === null ? "" : String(valor));
  const [estado, setEstado] = useState<"" | "ok" | "error">("");
  const [, empezar] = useTransition();
  const guardar = () => {
    if (v === (valor === null ? "" : String(valor))) return;
    empezar(async () => {
      const r = await guardarProduccionEstimada(fecha, v);
      setEstado(r.error ? "error" : "ok");
      setTimeout(() => setEstado(""), 1800);
    });
  };
  return (
    <span className="flex flex-col items-center justify-center gap-0.5" onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}>
      <input
        inputMode="numeric"
        value={v}
        placeholder="—"
        onChange={(e) => setV(e.target.value.replace(/[^\d]/g, ""))}
        onBlur={guardar}
        onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
        className={`w-24 rounded border px-2 py-1 text-center text-[15px] tabular-nums ${estado === "ok" ? "border-verde-700 bg-verde-50" : estado === "error" ? "border-rojo-700 bg-rojo-50" : "border-stone-300 bg-white"}`}
        aria-label={`Producción estimada del ${fecha}`}
      />
      {v !== "" && (() => {
        const d = Number(v) - vendido; // + sobra, − falta
        return <span className={`text-[11px] font-semibold tabular-nums ${d < 0 ? "text-rojo-700" : "text-verde-700"}`}>{d === 0 ? "justo" : d > 0 ? `+${d} sobran` : `${d} faltan`}</span>;
      })()}
    </span>
  );
}
