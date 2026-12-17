"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { traerPedidosWeb } from "./actions";

const boton = "h-8 whitespace-nowrap rounded-md border border-stone-400 bg-white px-2.5 text-[12px] font-medium shadow-sm hover:bg-crema-100 disabled:opacity-50";

// El resultado sale como un cartelito flotante abajo: no ocupa lugar en la pantalla.
function Cartel({ texto, ok, cerrar }: { texto: string; ok: boolean; cerrar: () => void }) {
  return (
    <div role="status" className={`fixed bottom-14 left-1/2 z-40 max-w-xl -translate-x-1/2 rounded-lg border bg-white px-4 py-3 text-sm shadow-lg ${ok ? "border-stone-400 text-stone-800" : "border-rojo-600 text-rojo-700"}`}>
      <button type="button" onClick={cerrar} aria-label="Cerrar" className="float-right ml-3 text-stone-400 hover:text-stone-800">✕</button>
      <span className="whitespace-pre-line">{texto}</span>
    </div>
  );
}

// Botón chico de la lista "Minoristas (web)": trae los pedidos nuevos de la tienda (también se hace solo cada 15 minutos).
export function BotonTraerPedidos() {
  const router = useRouter();
  const [msg, setMsg] = useState<{ texto: string; ok: boolean } | null>(null);
  const [trabajando, empezar] = useTransition();
  return (
    <>
      <button type="button" disabled={trabajando} className={boton} title="Trae ahora los pedidos nuevos de la tienda (también se hace solo cada 15 minutos)" onClick={() => {
        empezar(async () => {
          setMsg({ texto: "Trayendo los pedidos de la tienda…", ok: true });
          try {
            const r = await traerPedidosWeb();
            setMsg({ texto: r.mensaje, ok: r.ok });
            router.refresh();
          } catch (err) {
            setMsg({ texto: `No se pudo traer los pedidos (${(err as Error).message || "se cortó la conexión"}).`, ok: false });
          }
        });
      }}>Traer pedidos ahora</button>
      {/* Carga única: relee los mails de los últimos 60 días y completa lo que falte (no pisa nada). Se puede sacar después de usarla. */}
      <button type="button" disabled={trabajando} className={boton} title="Una sola vez: lee los mails de Empretienda de los últimos 60 días y completa los datos que les falten a los pedidos ya cargados y carga los que falten con datos. No pisa nada." onClick={() => {
        if (!window.confirm("Esto lee los mails de Empretienda de los últimos 60 días y completa, en los pedidos de la tienda ya cargados, solo los datos que están vacíos (nombre, dirección, teléfono, email, barrio, fecha) y carga los pedidos que falten y sí traen datos del comprador. No pisa nada y no toca los mails sin datos ni los caducados. ¿Seguimos?")) return;
        empezar(async () => {
          setMsg({ texto: "Leyendo los mails de los últimos 60 días… puede tardar un minuto.", ok: true });
          try {
            const res = await fetch("/api/tienda-completar", { method: "POST" });
            const r = (await res.json()) as { ok: boolean; mensaje: string };
            setMsg({ texto: r.mensaje, ok: r.ok });
            router.refresh();
          } catch (err) {
            setMsg({ texto: `No se pudo completar (${(err as Error).message || "se cortó la conexión"}).`, ok: false });
          }
        });
      }}>Completar desde los mails (una vez)</button>
      {msg && <Cartel {...msg} cerrar={() => setMsg(null)} />}
    </>
  );
}
