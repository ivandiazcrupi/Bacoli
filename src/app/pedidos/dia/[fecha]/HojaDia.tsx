"use client";
import { oracion } from "@/lib/mayusculas";
import { Barrio } from "@/components/Barrio";

import Link from "next/link";
import { NombreCliente } from "../../NombreCliente";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { DndContext, MouseSensor, TouchSensor, closestCenter, pointerWithin, useDraggable, useDroppable, useSensor, useSensors, type CollisionDetection, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { CampoMonto } from "@/components/CampoMonto";
import { formatoPesos, leerMonto, milesDeBase } from "@/lib/numeros";
import { HORAS_MINIMAS, UNIDADES_POR_PAQUETE, num } from "@/lib/ruta";
import { enlaceWhatsApp } from "@/lib/telefonos";
import { BotonRemito } from "../../BotonRemito";
import { normalizarFactura, soloNumeroFactura } from "@/lib/remito";
import { asignarADia, marcarPagoWeb } from "../../actions";
import { agregarSalida, asignarAVehiculo, devolverAPedidos, guardarCostoLogistica, cambiarVehiculoSalida, guardarHoras, moverSalida, ordenarSalida, quitarSalida } from "../../ruta/actions";
import { emitirRemitosDia } from "../../remito/actions";
import { avisarLogistica, deshacerAvisoLogistica } from "../actions";
import { cerrarDia, dejarEnCuentaCorriente, dejarListo, reabrirHoja, aprobarCostoDia, deshacerCobro, guardarNumeroFactura, marcarEntrega, reabrirDia, registrarCobro, registrarNoEntrega, type Resultado } from "../actions";
import { NotaRapida } from "@/components/NotaRapida";
import { EstadoPagoWeb } from "@/components/EstadoPagoWeb";
import { ModalMotivo } from "@/components/ModalMotivo";

export type Fila = {
  id: string;
  clienteId: string | null;
  barrio: string;
  cliente: string;
  direccion: string;
  comentario: string;
  nota: string;
  telefono: string;
  items: { nombre: string; cantidad: number }[];
  monto: number;
  cobranza: boolean; // parada de cobranza: el monto es lo que hay que cobrar; no suma carga ni facturación
  conFactura: boolean;
  numeroFactura: string;
  estado: "PENDIENTE" | "ENTREGADO" | "NO_ENTREGADO";
  cobro: "COBRADO" | "CUENTA_CORRIENTE" | null;
  medioCobro: string | null;
  tieneDeuda: boolean;
  remito: string | null;
  salidaId: string | null;
  bultos: number;
  sabores: { tomate: number; cebolla: number; pizzas: number };
  unidCosto: number; // unidades que cuentan para el costo logístico (napolitanas + otras pizzas + focaccias)
  focOliva: number;
  focCherry: number;
  focPan: number;
  webOrden: string | null; // pedido de la tienda online: sin cuenta corriente ni remito
  pagoMp: boolean; // pedido de la tienda ya pagado (Mercado Pago o transferencia confirmada)
  pagoTexto: string | null;
  ingreso: string; // día en que entró el pedido al sistema (dd/mm)
};

/** Un pedido que salió ese día y no se entregó: queda su "silueta" en la hoja (con el motivo) aunque se reprograme. */
export type Silueta = {
  id: string;
  pedidoId: string;
  salidaId: string | null;
  vehiculo: string;
  orden: number;
  motivo: string;
  barrio: string;
  cliente: string;
  direccion: string;
  items: { nombre: string; cantidad: number }[];
  destino: string; // qué pasó después: "Se entregó el 9/10", "Reprogramado: Jue 9/10", "En Pedidos, esperando día"…
};

export type SalidaInfo = { id: string; nombre: string; patente: string; capacidad: number | null; repartidorId: string; costo: string; costoFijo: boolean; porHora: boolean; horas: string; tarifaHoraIva: number };
export type Opcion = { id: string; nombre: string };

// Todo entra a lo ancho (sin deslizar): columnas justas y todo centrado.
const COLUMNAS = "34px 76px minmax(110px,1.2fr) minmax(110px,1.1fr) 118px minmax(160px,1.5fr) 88px 88px 112px 110px 92px 56px";
const ENCABEZADOS = ["N°", "Barrio", "Cliente", "Dirección", "Teléfono", "Pedido", "Monto", "Comprobante", "Entrega", "Cobro", "Mover", "Abrir"];
const MEDIOS: { valor: string; texto: string }[] = [
  { valor: "EFECTIVO", texto: "Efectivo" },
  { valor: "TRANSFERENCIA", texto: "Transferencia" },
  { valor: "CHEQUE", texto: "Cheque" },
  { valor: "MERCADO_PAGO", texto: "Mercado Pago" },
  { valor: "OTRO", texto: "Otro" },
];
// Al cobrar solo se ofrecen estos dos; lo demás va a cuenta corriente.
const MEDIOS_COBRO = MEDIOS.filter((m) => m.valor === "EFECTIVO" || m.valor === "TRANSFERENCIA");
const textoMedio = (m: string | null) => MEDIOS.find((x) => x.valor === m)?.texto ?? "";

type Acciones = {
  entrega: (f: Fila, valor: "PENDIENTE") => void; // deshace la entrega
  entregarYCobrar: (f: Fila, cobro: string | undefined) => void; // cobro: EFECTIVO, TRANSFERENCIA o CC (Mercado Pago de la tienda va solo)
  noEntregado: (f: Fila, motivo: string) => Promise<string | null>; // devuelve el error, si hubo
  cobrar: (f: Fila, medio: string) => void;
  cuentaCorriente: (f: Fila) => void;
  deshacer: (f: Fila) => void;
  pagoWeb: (f: Fila, pagado: boolean) => void; // tienda: confirmar la transferencia o volver a pendiente
  factura: (f: Fila, numero: string) => void;
  mover: (f: Fila, destino: string) => void; // "sin" = sin vehículo, "pedidos" = vuelve a Pedidos, "dia:AAAA-MM-DD" = otro día, otro = id de la salida
  dias: { fecha: string; texto: string }[];
};

const estiloSelect = (clase: string) => `${clase} rounded-md border border-stone-400 bg-white px-1.5 text-sm font-medium shadow-sm disabled:opacity-40`;

function SelectorUbicar({ f, salidas, bloqueada, acc, clase }: { f: Fila; salidas: SalidaInfo[]; bloqueada: boolean; acc: Acciones; clase: string }) {
  return (
    <select aria-label="Ubicar en un vehículo" disabled={bloqueada || f.estado === "ENTREGADO"} value="" onChange={(e) => e.target.value && acc.mover(f, e.target.value)} className={estiloSelect(clase)}>
      <option value="" disabled hidden>Ubicar en…</option>
      {f.salidaId !== null && <option value="sin">Sin ubicar</option>}
      {salidas.filter((x) => x.id !== f.salidaId).map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
    </select>
  );
}

function SelectorDia({ f, bloqueada, acc, clase }: { f: Fila; bloqueada: boolean; acc: Acciones; clase: string }) {
  return (
    <select aria-label="Pasar a otro día" disabled={bloqueada || f.estado === "ENTREGADO"} value="" onChange={(e) => e.target.value && acc.mover(f, e.target.value)} className={estiloSelect(clase)}>
      <option value="" disabled hidden>Pasar al día…</option>
      {acc.dias.map((d) => <option key={d.fecha} value={`dia:${d.fecha}`}>{d.texto}</option>)}
      <option value="pedidos">Volver a Pedidos</option>
    </select>
  );
}

// Los dos desplegables juntos (tarjetas del celular).
function Selectores({ f, salidas, bloqueada, acc, clase }: { f: Fila; salidas: SalidaInfo[]; bloqueada: boolean; acc: Acciones; clase: string }) {
  return (
    <>
      <SelectorUbicar f={f} salidas={salidas} bloqueada={bloqueada} acc={acc} clase={clase} />
      <SelectorDia f={f} bloqueada={bloqueada} acc={acc} clase={clase} />
    </>
  );
}

// Entrega: dos botones parejos, uno arriba del otro. ✓ pide enseguida cómo se cobra; ✗ pide el motivo.
function SelectorEntrega({ f, bloqueada, armando, acc, grande, eligiendoCobro, onEntregar, onNoEntregar }: { f: Fila; bloqueada: boolean; armando?: boolean; acc: Acciones; grande?: boolean; eligiendoCobro: boolean; onEntregar: () => void; onNoEntregar: () => void }) {
  const base = `${grande ? "h-12 text-base" : "h-7 text-xs"} w-full rounded-md border font-semibold transition disabled:opacity-40`;
  const si = f.estado === "ENTREGADO";
  const noLegado = f.estado === "NO_ENTREGADO";
  const apagado = bloqueada || !!armando; // las entregas se marcan recién con la hoja lista (la ruta ya salió)
  return (
    <div role="group" aria-label="Entrega" title={armando && !bloqueada ? "Dejá lista la hoja de ruta para marcar entregas" : undefined} className={`flex w-full ${grande ? "flex-row gap-2" : "flex-col gap-1"}`}>
      <button type="button" disabled={apagado} aria-pressed={si} onClick={() => (si ? acc.entrega(f, "PENDIENTE") : onEntregar())} className={`${base} ${si ? "border-verde-700 bg-verde-700 text-white" : eligiendoCobro ? "border-verde-700 bg-verde-50 text-verde-800 ring-2 ring-verde-700/30" : "border-stone-300 bg-white text-stone-600 hover:border-verde-700 hover:text-verde-800"}`}>{f.cobranza ? "✓ Cobrado" : "✓ Entregado"}</button>
      <button type="button" disabled={apagado} aria-pressed={noLegado} onClick={() => (noLegado ? acc.entrega(f, "PENDIENTE") : onNoEntregar())} className={`${base} ${noLegado ? "border-rojo-700 bg-rojo-700 text-white" : "border-stone-300 bg-white text-stone-600 hover:border-rojo-700 hover:text-rojo-800"}`}>{f.cobranza ? "✗ No se cobró" : "✗ No entregado"}</button>
    </div>
  );
}

// Borde de la fila: verde si se entregó, rojo si no (un relieve fino, la fila sigue blanca).
const BORDE_FILA = {
  PENDIENTE: "border-stone-300",
  ENTREGADO: "border-verde-700 shadow-[0_0_0_1px_#026433]",
  NO_ENTREGADO: "border-rojo-700 shadow-[0_0_0_1px_#aa0e1d]",
} as const;

// El camino de entregar y el de no entregar de un pedido (se comparte entre la fila de la PC y la tarjeta del celular).
function useFlujoEntrega(f: Fila, acc: Acciones) {
  const [eligiendoCobro, setEligiendoCobro] = useState(false);
  const [motivoAbierto, setMotivoAbierto] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  return {
    eligiendoCobro,
    motivoAbierto,
    error,
    enviando,
    // ✓ Entregado: la tienda ya pagada con Mercado Pago se entrega directo; el resto pide primero cómo se cobra.
    entregar: () => (f.pagoMp || f.webOrden ? acc.entregarYCobrar(f, undefined) : setEligiendoCobro((v) => !v)),
    elegirCobro: (cobro: string) => {
      // Un pago se confirma con un aviso (nombre, monto y medio); la cuenta corriente no es un pago.
      if (cobro !== "CC" && !window.confirm(`¿Confirmás que se COBRÓ ${formatoPesos(f.monto)} de ${f.cliente} en ${textoMedio(cobro).toLowerCase()}?`)) return;
      setEligiendoCobro(false);
      if (f.estado === "ENTREGADO") acc.entregarYCobrar(f, cobro); // completa un cobro que faltaba
      else acc.entregarYCobrar(f, cobro);
    },
    cancelar: () => setEligiendoCobro(false),
    abrirMotivo: () => { setEligiendoCobro(false); setError(null); setMotivoAbierto(true); },
    cerrarMotivo: () => setMotivoAbierto(false),
    guardarMotivo: async (motivo: string) => {
      setEnviando(true);
      const e = await acc.noEntregado(f, motivo);
      setEnviando(false);
      if (e) setError(e); else setMotivoAbierto(false);
    },
  };
}

const CELESTE = "border-[#1c8fd1] bg-[#1fa2e0] text-white";

// Cobro ya marcado: casillero lleno y llamativo (verde fuerte = pago, celeste = cuenta corriente).
function CobroMarcado({ tipo, detalle, onDeshacer }: { tipo: "PAGO" | "CC"; detalle: string; onDeshacer?: () => void }) {
  return (
    <div className={`relative flex h-[60px] w-full flex-col items-center justify-center rounded-md border px-2 leading-tight ${tipo === "PAGO" ? "border-verde-800 bg-verde-700 text-white" : CELESTE}`}>
      <span className="text-xs font-bold uppercase tracking-wide">{tipo === "PAGO" ? "✓ Pago" : "Cuenta corriente"}</span>
      {detalle && <span className="text-[11px] font-medium opacity-90">{detalle}</span>}
      {onDeshacer && <button type="button" onClick={onDeshacer} aria-label="Deshacer el cobro" className="absolute right-1 top-0 text-xs text-white/80 hover:text-white">✕</button>}
    </div>
  );
}

// Cobro: dos opciones, PAGO o CUENTA CORRIENTE. Al elegir PAGO se despliega cómo se pagó.
// Mientras se está entregando (✓ tocado y sin cobro elegido) se muestra la elección; el pedido no queda entregado hasta elegir.
function CeldaCobro({ f, bloqueada, armando, acc, eligiendoCobro, onElegir, onCancelar }: { f: Fila; bloqueada: boolean; armando?: boolean; acc: Acciones; eligiendoCobro: boolean; onElegir: (cobro: string) => void; onCancelar: () => void }) {
  const [medio, setMedio] = useState(false);
  const marcaOff = bloqueada || !!armando; // el cobro de la entrega también espera a la hoja lista
  if (f.pagoMp) return <CobroMarcado tipo="PAGO" detalle={f.pagoTexto ?? "Pagado"} onDeshacer={!bloqueada && f.estado !== "ENTREGADO" && f.pagoTexto === "Transferencia" ? () => { if (window.confirm(`¿Volver a "pendiente de pago" el pedido de ${f.cliente}?`)) acc.pagoWeb(f, false); } : undefined} />;
  if (f.webOrden) return <button type="button" disabled={bloqueada} onClick={() => { if (window.confirm(`¿Confirmás que YA LLEGÓ la transferencia de ${formatoPesos(f.monto)} de ${f.cliente}?\n\nRevisá que esté acreditada en la cuenta.`)) acc.pagoWeb(f, true); }} className="h-[44px] w-full rounded-md border border-rojo-600 bg-white px-1 text-xs font-semibold leading-tight text-rojo-700 hover:bg-rojo-50 disabled:opacity-40">Pendiente de pago<br />Confirmar…</button>;
  const pidiendo = eligiendoCobro || (f.estado === "ENTREGADO" && !f.cobro); // entregado sin cobro (datos viejos): también se completa acá
  if (!pidiendo) {
    if (f.estado !== "ENTREGADO") return <span className="text-stone-400">—</span>;
    if (f.cobro === "COBRADO") return <CobroMarcado tipo="PAGO" detalle={textoMedio(f.medioCobro)} onDeshacer={marcaOff ? undefined : () => acc.deshacer(f)} />;
    return <CobroMarcado tipo="CC" detalle="" onDeshacer={marcaOff ? undefined : () => acc.deshacer(f)} />;
  }
  const base = "h-7 w-full rounded-md border text-xs font-semibold transition disabled:opacity-40";
  if (medio) {
    return (
      <div role="group" aria-label="¿Cómo pagó?" className="relative flex w-full flex-col gap-1">
        <button type="button" onClick={() => setMedio(false)} aria-label="Volver" className="absolute -right-1.5 -top-2 z-10 flex h-4 w-4 items-center justify-center rounded-full bg-stone-300 text-[10px] leading-none text-stone-700 hover:bg-stone-400">✕</button>
        {MEDIOS_COBRO.map((m) => <button key={m.valor} type="button" disabled={marcaOff} onClick={() => { setMedio(false); onElegir(m.valor); }} className={`${base} border-verde-700 bg-white text-verde-800 hover:bg-verde-700 hover:text-white`}>{m.texto}</button>)}
      </div>
    );
  }
  return (
    <div role="group" aria-label="Cobro" className="relative flex w-full flex-col gap-1">
      {eligiendoCobro && <button type="button" onClick={onCancelar} aria-label="Cancelar la entrega" className="absolute -right-1.5 -top-2 z-10 flex h-4 w-4 items-center justify-center rounded-full bg-stone-300 text-[10px] leading-none text-stone-700 hover:bg-stone-400">✕</button>}
      <button type="button" disabled={marcaOff} onClick={() => setMedio(true)} className={`${base} border-verde-700 bg-white text-verde-800 hover:bg-verde-700 hover:text-white`}>Pago</button>
      {!f.webOrden && !f.cobranza && <button type="button" disabled={marcaOff} onClick={() => onElegir("CC")} className={`${base} border-[#1c8fd1] bg-white text-[#1475ac] hover:bg-[#1fa2e0] hover:text-white`}>Cuenta corriente</button>}
    </div>
  );
}

// Comprobante: misma caja para los dos. Remito = R-0003 (se imprime al tocarlo); factura = F- y el número que se escribe.
function CajaComprobante({ f, falta, bloqueada, acc }: { f: Fila; falta: boolean; bloqueada: boolean; acc: Acciones }) {
  const borde = falta ? "border-rojo-600" : "border-stone-400";
  if (f.cobranza) return <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-stone-600">Cobranza</span>;
  if (f.webOrden) return <span className="text-stone-400">—</span>;
  if (f.conFactura) {
    return (
      <label className={`flex h-8 w-full items-center overflow-hidden rounded-md border bg-white ${borde} focus-within:border-verde-700`}>
        <span className="flex h-full items-center bg-crema-200 px-1.5 text-xs font-bold text-stone-800">F-</span>
        <input
          aria-label={`Número de factura de ${f.cliente}`}
          placeholder="0000"
          inputMode="numeric"
          onChange={(e) => { e.target.value = e.target.value.replace(/\D/g, "").slice(0, 4); }}
          defaultValue={soloNumeroFactura(f.numeroFactura)}
          disabled={bloqueada}
          onBlur={(e) => e.target.value.trim() !== soloNumeroFactura(f.numeroFactura) && acc.factura(f, e.target.value)}
          className="h-full w-full min-w-0 bg-white px-1 text-center text-sm font-semibold tabular-nums outline-none disabled:bg-crema-100"
        />
      </label>
    );
  }
  return <BotonRemito pedidoId={f.id} numero={f.remito} textoSinNumero="R-····" clase={`h-8 w-full rounded-md border bg-white px-1 text-sm font-semibold tabular-nums hover:bg-crema-100 ${falta ? "border-rojo-600 text-rojo-700" : "border-stone-400 text-stone-800"}`} />;
}

// Mover: un solo desplegable (sin ubicar, otra camioneta, otro día o de vuelta a Pedidos).
function SelectorMover({ f, salidas, bloqueada, acc }: { f: Fila; salidas: SalidaInfo[]; bloqueada: boolean; acc: Acciones }) {
  return (
    <select aria-label="Mover el pedido" disabled={bloqueada || f.estado === "ENTREGADO"} value="" onChange={(e) => e.target.value && acc.mover(f, e.target.value)} className="h-8 w-full rounded-md border border-stone-400 bg-white px-1 text-xs font-medium shadow-sm disabled:opacity-40">
      <option value="" disabled hidden>Mover…</option>
      {f.salidaId !== null && <option value="sin">↑ Sin ubicar</option>}
      {salidas.filter((x) => x.id !== f.salidaId).length > 0 && (
        <optgroup label="Otra camioneta">{salidas.filter((x) => x.id !== f.salidaId).map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</optgroup>
      )}
      <optgroup label="Pasar al día">
        {acc.dias.map((d) => <option key={d.fecha} value={`dia:${d.fecha}`}>{d.texto}</option>)}
        <option value="pedidos">Volver a Pedidos</option>
      </optgroup>
    </select>
  );
}

function FilaHoja({ f, n, bloqueada, armando, fija, acc, salidas }: { f: Fila; n: number; bloqueada: boolean; armando: boolean; fija: boolean; acc: Acciones; salidas: SalidaInfo[] }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: f.id, disabled: fija });
  const entregado = f.estado === "ENTREGADO";
  const falta = entregado && !f.webOrden && !f.cobranza && (f.conFactura ? !f.numeroFactura : !f.remito); // ya entregado y sin su número de comprobante
  const flujo = useFlujoEntrega(f, acc);

  return (
    <div
      data-pedido={f.id}
      ref={setNodeRef}
      role="row"
      style={{ gridTemplateColumns: COLUMNAS, transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.4 : 1 }}
      className={`grid items-center gap-x-2 rounded-lg border bg-white px-2 py-2 text-center text-[13px] text-stone-900 ${BORDE_FILA[f.estado]}`}
    >
      <div role="cell" className="flex justify-center">
        <button type="button" disabled={fija} aria-label={`Mover el pedido ${n}`} className="flex h-7 w-7 cursor-grab items-center justify-center rounded-full bg-stone-800 text-xs font-semibold text-white disabled:cursor-default" {...attributes} {...listeners}>{n}</button>
      </div>
      <div role="cell" className="text-[11px] font-bold uppercase leading-tight tracking-wide text-stone-800"><Barrio v={f.barrio} /></div>
      <div role="cell" className="leading-snug">
        <p className="font-bold"><NombreCliente clienteId={f.clienteId} nombre={f.cliente} /></p>
        <EstadoPagoWeb webOrden={f.webOrden} pagado={f.pagoMp} medio={f.pagoTexto} ingreso={f.ingreso} />
      </div>
      <div role="cell" className="min-w-0 break-words leading-snug">
        <a href={mapa(f)} target="_blank" rel="noreferrer" className="hover:underline">{f.direccion}</a>
        {f.comentario && <p className="text-[12px] font-semibold text-rojo-700">{f.comentario}</p>}
        <NotaRapida pedidoId={f.id} nota={f.nota} bloqueada={bloqueada} />
      </div>
      <div role="cell" className="whitespace-nowrap tabular-nums">
        {f.telefono ? (enlaceWhatsApp(f.telefono) ? <a href={enlaceWhatsApp(f.telefono)!} target="_blank" rel="noreferrer" className="hover:text-verde-800 hover:underline">{f.telefono}</a> : f.telefono) : <span className="text-stone-400">—</span>}
      </div>
      <div role="cell" className="grid w-[17rem] max-w-full justify-self-center gap-x-2 gap-y-0.5 text-left [grid-template-columns:1.75rem_1fr]">
{f.cobranza && <span className="col-span-2 text-center text-[12px] font-extrabold uppercase tracking-[0.14em] text-stone-700">Cobrar</span>}
        {f.items.map((i, k) => (
          <span key={k} className="contents"><span className="text-right font-bold tabular-nums">{i.cantidad}</span><span className="leading-snug">{i.nombre}</span></span>
        ))}
      </div>
      <div role="cell" className="font-bold tabular-nums">{formatoPesos(f.monto)}</div>

      <div role="cell"><CajaComprobante f={f} falta={falta} bloqueada={bloqueada} acc={acc} /></div>
      <div role="cell"><SelectorEntrega f={f} bloqueada={bloqueada} armando={armando} acc={acc} eligiendoCobro={flujo.eligiendoCobro} onEntregar={flujo.entregar} onNoEntregar={flujo.abrirMotivo} /></div>
      <div role="cell"><CeldaCobro f={f} bloqueada={bloqueada} armando={armando} acc={acc} eligiendoCobro={flujo.eligiendoCobro} onElegir={flujo.elegirCobro} onCancelar={flujo.cancelar} /></div>
      <div role="cell"><SelectorMover f={f} salidas={salidas} bloqueada={fija} acc={acc} /></div>
      <div role="cell">
        <Link href={`/pedidos/${f.id}`} className="text-sm font-semibold text-verde-800 underline-offset-4 hover:underline">Abrir ›</Link>
      </div>
      <ModalMotivo abierto={flujo.motivoAbierto} titulo="¿Por qué no se entregó?" ayuda={`${f.cliente}: el pedido vuelve a Pedidos para reprogramarlo y en esta hoja queda anotado que salió y no se entregó.`} textoBoton="No se entregó" enviando={flujo.enviando} error={flujo.error} onCancelar={flujo.cerrarMotivo} onGuardar={flujo.guardarMotivo} />
    </div>
  );
}

// La silueta de un pedido que salió y no se entregó: gris, punteada, con el motivo y qué pasó después.
function FilaSilueta({ x }: { x: Silueta }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-dashed border-stone-400 bg-stone-100/80 px-3 py-2 text-sm text-stone-500">
      <span className="text-xs font-bold uppercase tracking-wide"><Barrio v={x.barrio} /></span>
      <span className="font-semibold text-stone-600">{x.cliente}</span>
      <span>{x.direccion}</span>
      <span className="text-xs">{x.items.map((i) => `${i.cantidad} ${i.nombre}`).join(" · ")}</span>
      <span className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-semibold text-rojo-700/80">No se entregó · {oracion(x.motivo)}</span>
        <span className="text-xs">{x.destino}</span>
        <Link href={`/pedidos/${x.pedidoId}`} className="text-xs font-semibold text-verde-800 underline">Abrir ›</Link>
      </span>
    </div>
  );
}

// Lugares del recorrido: la silueta de un pedido no entregado queda clavada en su número (gris) y los pedidos vivos ocupan los demás.
type Lugar = { n: number; f?: Fila; x?: Silueta };
function lugaresDelRecorrido(grupo: Fila[], siluetas: Silueta[]): Lugar[] {
  const total = grupo.length + siluetas.length;
  const lugares: (Lugar | null)[] = Array.from({ length: total }, () => null);
  for (const x of [...siluetas].sort((p, q) => p.orden - q.orden)) {
    let i = Math.min(Math.max(x.orden, 0), total - 1);
    while (lugares[i]) i = (i + 1) % total;
    lugares[i] = { n: i + 1, x };
  }
  let k = 0;
  return lugares.map((l, i) => l ?? { n: i + 1, f: grupo[k++] });
}

// Silueta dentro de la tabla del vehículo: misma fila que un pedido, pero en gris, con su número y sin moverse.
function FilaSiluetaTabla({ x, n }: { x: Silueta; n: number }) {
  return (
    <div role="row" style={{ gridTemplateColumns: COLUMNAS }} className="grid items-center gap-x-2 rounded-lg border border-dashed border-stone-400 bg-stone-100 px-2 py-2.5 text-center text-sm text-stone-500">
      <div role="cell"><span className="inline-flex h-7 min-w-7 items-center justify-center rounded bg-stone-400 px-1 text-sm font-bold text-white">{n}</span></div>
      <div role="cell" className="text-xs font-bold uppercase leading-tight"><Barrio v={x.barrio} /></div>
      <div role="cell" className="font-bold uppercase leading-snug text-stone-600">{x.cliente}</div>
      <div role="cell" className="leading-snug">{x.direccion}<span className="block text-xs font-semibold text-rojo-700/80">No se entregó · {oracion(x.motivo)}</span></div>
      <div role="cell">—</div>
      <div role="cell" className="grid w-[17rem] max-w-full justify-self-center gap-x-2 text-left [grid-template-columns:1.75rem_1fr]">
        {x.items.map((i, k) => <span key={k} className="contents"><span className="text-right font-semibold tabular-nums">{i.cantidad}</span><span className="leading-snug">{i.nombre}</span></span>)}
      </div>
      <div role="cell">—</div>
      <div role="cell">—</div>
      <div role="cell" className="col-span-3 text-xs leading-tight">{x.destino}</div>
      <div role="cell"><Link href={`/pedidos/${x.pedidoId}`} className="text-sm font-semibold text-verde-800 underline-offset-4 hover:underline">Abrir ›</Link></div>
    </div>
  );
}

function FilaSiluetaTarjeta({ x, n }: { x: Silueta; n: number }) {
  return (
    <div className="rounded-xl border border-dashed border-stone-400 bg-stone-100 p-3 text-sm text-stone-500">
      <p className="flex items-center gap-2 font-bold uppercase"><span className="inline-flex h-6 min-w-6 items-center justify-center rounded bg-stone-400 px-1 text-white">{n}</span><Barrio v={x.barrio} /> · {x.cliente}</p>
      <p>{x.direccion}</p>
      <p className="text-xs">{x.items.map((i) => `${i.cantidad} ${i.nombre}`).join(" · ")}</p>
      <p className="font-semibold text-rojo-700/80">No se entregó · {oracion(x.motivo)}</p>
      <p className="flex justify-between text-xs"><span>{x.destino}</span><Link href={`/pedidos/${x.pedidoId}`} className="font-semibold text-verde-800 underline">Abrir ›</Link></p>
    </div>
  );
}

function BloqueSiluetas({ lista }: { lista: Silueta[] }) {
  if (lista.length === 0) return null;
  return (
    <div className="space-y-1.5 border-t border-stone-300 px-3 py-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">No se entregaron ({lista.length})</p>
      {lista.map((x) => <FilaSilueta key={x.id} x={x} />)}
    </div>
  );
}

// Cada reparto (camioneta) tiene su tono suave y una franja del lado izquierdo, para distinguirlos de un vistazo sin llamar la atención.
const TONOS = [
  { cuadro: "bg-[#eef3f8] border-l-[6px] border-l-[#9db7d1]", cabecera: "bg-[#e1eaf3]" },
  { cuadro: "bg-[#eef4ee] border-l-[6px] border-l-[#9fc29f]", cabecera: "bg-[#e0ebe0]" },
  { cuadro: "bg-[#f6f1e6] border-l-[6px] border-l-[#cdb98a]", cabecera: "bg-[#ece4d0]" },
  { cuadro: "bg-[#f3eff7] border-l-[6px] border-l-[#b6a3cf]", cabecera: "bg-[#e8e1f0]" },
];

// Cuadro que recibe pedidos arrastrados (un vehículo, o "sin" = sin ubicar).
function Zona({ id, bloqueada, clase, children }: { id: string; bloqueada: boolean; clase: string; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: `c:${id}`, disabled: bloqueada });
  return <section ref={setNodeRef} className={`${clase} ${isOver ? "ring-2 ring-verde-700" : ""}`}>{children}</section>;
}

const COLUMNAS_UBICAR = "lg:grid-cols-[1.5rem_minmax(0,1fr)_minmax(0,1.5fr)_minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,2fr)_6.5rem_5rem_4rem_9rem_9rem]";

// Un pedido sin ubicar: la misma información que en la hoja PEDIDOS, en una sola línea, y se arrastra hasta un vehículo.
function FilaUbicar({ f, salidas, bloqueada, acc }: { f: Fila; salidas: SalidaInfo[]; bloqueada: boolean; acc: Acciones }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: f.id, disabled: bloqueada });
  const wa = f.telefono ? enlaceWhatsApp(f.telefono) : null;
  return (
    <div
      data-pedido={f.id}
      ref={setNodeRef}
      style={{ transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined, opacity: isDragging ? 0.5 : 1, zIndex: isDragging ? 20 : undefined, position: "relative" }}
      className="rounded-lg border border-stone-300 bg-white px-4 py-2"
    >
      <div className={`grid items-center gap-x-4 gap-y-2 text-center ${COLUMNAS_UBICAR}`}>
        <button type="button" disabled={bloqueada} aria-label="Arrastrar el pedido a un vehículo" className="hidden cursor-grab text-lg leading-none text-stone-500 disabled:cursor-default disabled:opacity-30 lg:block" {...attributes} {...listeners}>⋮⋮</button>
        <span className="text-[13px] font-semibold"><Barrio v={f.barrio} /></span>
        <span className="text-[13px] font-semibold leading-snug"><NombreCliente clienteId={f.clienteId} nombre={f.cliente} /><EstadoPagoWeb webOrden={f.webOrden} pagado={f.pagoMp} medio={f.pagoTexto} ingreso={f.ingreso} /></span>
        <span className="text-[13px] leading-snug">
          {f.direccion}
          {f.comentario && <span className="mt-0.5 block text-[12px] font-medium text-rojo-700">{f.comentario}</span>}
          <NotaRapida pedidoId={f.id} nota={f.nota} bloqueada={bloqueada} />
        </span>
        <span className="text-[13px] tabular-nums">{f.telefono ? (wa ? <a href={wa} target="_blank" rel="noreferrer" className="hover:text-verde-800 hover:underline">{f.telefono}</a> : f.telefono) : <span className="text-stone-400">—</span>}</span>
        <span className="grid w-[17rem] max-w-full justify-self-center gap-x-2 gap-y-0.5 text-left text-[13px] [grid-template-columns:1.75rem_1fr]">
          {f.cobranza && <span className="col-span-2 text-center text-[12px] font-extrabold uppercase tracking-[0.14em] text-stone-700">Cobrar</span>}
          {f.items.map((i, k) => <span key={k} className="contents"><span className="text-right font-semibold tabular-nums">{i.cantidad}</span><span className="leading-snug">{i.nombre}</span></span>)}
        </span>
        <span className="text-[13px] font-semibold tabular-nums">{formatoPesos(f.monto)}</span>
        <span><span className={`inline-block rounded px-2 py-0.5 text-xs font-bold tracking-wide ${f.conFactura ? "bg-stone-700 text-white" : "bg-crema-200 text-stone-700"}`}>{f.cobranza ? "COBRANZA" : f.conFactura ? "FACTURA" : "REMITO"}</span></span>
        <Link href={`/pedidos/${f.id}`} className="text-sm font-semibold text-verde-800 underline-offset-4 hover:underline">Abrir ›</Link>
        {salidas.length === 1 ? (
          <button type="button" disabled={bloqueada} onClick={() => acc.mover(f, salidas[0].id)} className="h-9 rounded-md border border-stone-400 bg-white px-1 text-sm font-medium shadow-sm hover:bg-crema-100 disabled:opacity-40">↓ {salidas[0].nombre}</button>
        ) : (
          <SelectorUbicar f={f} salidas={salidas} bloqueada={bloqueada} acc={acc} clase="h-9 w-full" />
        )}
        <SelectorDia f={f} bloqueada={bloqueada} acc={acc} clase="h-9 w-full" />
      </div>
    </div>
  );
}

const digitos = (t: string) => t.replace(/[^\d+]/g, "");
const mapa = (f: Fila) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${f.direccion}, ${f.barrio}`)}`;

// El mismo pedido, en el celular: una tarjeta con botones grandes (dirección a Google Maps, teléfono que llama).
function FilaTarjeta({ f, n, bloqueada, armando, fija, acc, salidas }: { f: Fila; n: number; bloqueada: boolean; armando: boolean; fija: boolean; acc: Acciones; salidas: SalidaInfo[] }) {
  const [eligiendo, setEligiendo] = useState(false);
  const flujo = useFlujoEntrega(f, acc);
  const fondo = `bg-white ${BORDE_FILA[f.estado]}`;
  const grande = "h-12 rounded-lg border px-3 text-base font-semibold disabled:opacity-40";
  return (
    <article data-pedido={f.id} className={`space-y-3 rounded-xl border p-3 ${fondo}`}>
      <header className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-stone-800 text-sm font-semibold text-white">{n}</span>
        <div className="min-w-0 flex-1">
          <h3 className="[overflow-wrap:anywhere] text-lg font-bold leading-snug"><NombreCliente clienteId={f.clienteId} nombre={f.cliente} /></h3>
          <EstadoPagoWeb webOrden={f.webOrden} pagado={f.pagoMp} medio={f.pagoTexto} ingreso={f.ingreso} />
          <p className="text-sm text-stone-600"><Barrio v={f.barrio} /></p>
        </div>
        <span className={`shrink-0 rounded px-2 py-0.5 text-xs font-semibold ${f.conFactura ? "bg-stone-800 text-white" : "bg-stone-200 text-stone-700"}`}>{f.conFactura ? "FACTURA" : "REMITO"}</span>
      </header>

      <div className="space-y-1">
        <a href={mapa(f)} target="_blank" rel="noreferrer" className="block text-base font-medium underline">{f.direccion}</a>
        {f.comentario && <p className="text-sm font-medium text-rojo-700">{f.comentario}</p>}
        <NotaRapida pedidoId={f.id} nota={f.nota} bloqueada={bloqueada} />
        {f.telefono && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <a href={`tel:${digitos(f.telefono)}`} className="inline-flex h-11 items-center rounded-lg border border-stone-300 bg-white px-3 text-base font-medium">Llamar · {f.telefono}</a>
            {enlaceWhatsApp(f.telefono) && <a href={enlaceWhatsApp(f.telefono)!} target="_blank" rel="noreferrer" className="inline-flex h-11 items-center rounded-lg border border-verde-700 bg-white px-3 text-base font-medium text-verde-800">WhatsApp</a>}
          </div>
        )}
      </div>

      <ul className="space-y-0.5 rounded-lg bg-white/70 p-2 text-base">
        {f.cobranza && <li className="text-center text-sm font-extrabold uppercase tracking-[0.14em] text-stone-700">Cobrar</li>}
        {f.items.map((i, k) => (
          <li key={k} className="flex gap-3"><span className="w-8 shrink-0 text-right font-bold tabular-nums">{i.cantidad}</span><span>{i.nombre}</span></li>
        ))}
      </ul>
      <p className="flex items-baseline justify-between text-lg font-bold"><span className="text-sm font-medium text-stone-600">Monto</span><span className="tabular-nums">{formatoPesos(f.monto)}</span></p>

      <SelectorEntrega f={f} bloqueada={bloqueada} armando={armando} acc={acc} grande eligiendoCobro={flujo.eligiendoCobro} onEntregar={flujo.entregar} onNoEntregar={flujo.abrirMotivo} />

      {f.pagoMp && <div className="flex items-center justify-between rounded-lg border border-verde-700 bg-verde-50 px-3 py-3 font-semibold text-verde-800"><span>✓ Pago · {f.pagoTexto}</span>{!bloqueada && f.estado !== "ENTREGADO" && f.pagoTexto === "Transferencia" && <button type="button" onClick={() => { if (window.confirm(`¿Volver a "pendiente de pago" el pedido de ${f.cliente}?`)) acc.pagoWeb(f, false); }} aria-label="Volver a pago pendiente" className="px-2 text-xl">✕</button>}</div>}
      {f.webOrden && !f.pagoMp && !bloqueada && <button type="button" onClick={() => { if (window.confirm(`¿Confirmás que YA LLEGÓ la transferencia de ${formatoPesos(f.monto)} de ${f.cliente}?\n\nRevisá que esté acreditada en la cuenta.`)) acc.pagoWeb(f, true); }} className="h-12 w-full rounded-lg border border-rojo-600 bg-white font-semibold text-rojo-700">Pendiente de pago · Confirmar…</button>}
      {(f.estado === "ENTREGADO" || flujo.eligiendoCobro) && !f.pagoMp && !f.webOrden && (
        <div className="space-y-2">
          {f.cobro === "COBRADO" && !flujo.eligiendoCobro ? (
            <div className="flex items-center justify-between rounded-lg bg-verde-700 px-3 py-3 font-semibold text-white"><span>✓ PAGO · {textoMedio(f.medioCobro)}</span>{!(bloqueada || armando) && <button type="button" onClick={() => acc.deshacer(f)} aria-label="Deshacer el cobro" className="px-2 text-xl">✕</button>}</div>
          ) : f.cobro === "CUENTA_CORRIENTE" && !flujo.eligiendoCobro ? (
            <div className={`flex items-center justify-between rounded-lg border px-3 py-3 font-semibold ${CELESTE}`}><span>CUENTA CORRIENTE</span>{!(bloqueada || armando) && <button type="button" onClick={() => acc.deshacer(f)} aria-label="Deshacer" className="px-2 text-xl">✕</button>}</div>
          ) : eligiendo ? (
            <div className="grid grid-cols-2 gap-2">
              {MEDIOS_COBRO.map((m) => <button key={m.valor} type="button" onClick={() => { setEligiendo(false); flujo.elegirCobro(m.valor); }} className="h-12 rounded-lg border border-verde-700 bg-white font-semibold text-verde-800">{m.texto}</button>)}
              <button type="button" onClick={() => setEligiendo(false)} className="col-span-2 h-10 rounded-lg border border-stone-300 bg-white text-stone-600">Volver</button>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-center text-sm font-semibold text-stone-700">¿Cómo se cobra?</p>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" disabled={(bloqueada || armando)} onClick={() => setEligiendo(true)} className={`${grande} border-verde-700 bg-white text-verde-800`}>Pago</button>
                {!f.webOrden && !f.cobranza && <button type="button" disabled={(bloqueada || armando)} onClick={() => flujo.elegirCobro("CC")} className={`${grande} border-[#1c8fd1] bg-white text-[#1475ac]`}>Cuenta corriente</button>}
              </div>
              {flujo.eligiendoCobro && <button type="button" onClick={flujo.cancelar} className="w-full text-sm text-stone-500 underline">Cancelar la entrega</button>}
            </div>
          )}
        </div>
      )}

      {f.conFactura && (
        <label className="block text-sm font-medium">
          N° de factura
          <input
            defaultValue={f.numeroFactura}
            disabled={bloqueada}
            inputMode="numeric"
            onBlur={(e) => e.target.value.trim() !== f.numeroFactura && acc.factura(f, e.target.value)}
            className={`mt-1 h-12 w-full rounded-lg border bg-white px-3 text-base tabular-nums ${f.estado === "ENTREGADO" && !f.numeroFactura ? "border-rojo-600 ring-1 ring-rojo-600" : "border-stone-300"}`}
          />
        </label>
      )}

      <div className="grid grid-cols-2 gap-2">
        {f.webOrden || f.cobranza ? <span /> : <BotonRemito pedidoId={f.id} numero={f.remito} clase={`h-12 w-full rounded-lg border px-3 text-base font-semibold ${f.remito ? "border-stone-800 bg-white text-stone-900" : f.estado === "ENTREGADO" && !f.conFactura ? "border-rojo-600 bg-rojo-50 text-rojo-800 ring-1 ring-rojo-600" : "border-stone-300 bg-white text-stone-700"}`} />}
        <Link href={`/pedidos/${f.id}`} className="flex h-12 items-center justify-center rounded-lg border border-stone-300 bg-white px-3 text-base font-semibold">Abrir pedido</Link>
      </div>
      <div className="grid grid-cols-2 gap-2"><Selectores f={f} salidas={salidas} bloqueada={fija} acc={acc} clase="h-12 w-full" /></div>
      <ModalMotivo abierto={flujo.motivoAbierto} titulo="¿Por qué no se entregó?" ayuda={`${f.cliente}: el pedido vuelve a Pedidos para reprogramarlo.`} textoBoton="No se entregó" enviando={flujo.enviando} error={flujo.error} onCancelar={flujo.cerrarMotivo} onGuardar={flujo.guardarMotivo} />
    </article>
  );
}

const urlRuta = (filas: Fila[]) => `https://www.google.com/maps/dir/${filas.map((f) => encodeURIComponent(`${f.direccion}, ${f.barrio}`)).join("/")}`;

// Resumen de la vuelta de un vehículo (al pie de su cuadro): tres columnas parejas —carga, costo por unidad y facturación—, con el título arriba, lo importante en grande al medio y el detalle chico abajo.
const TITULO_PIE = "text-[11px] font-bold uppercase tracking-[0.14em] text-stone-700";
const CELDA_PIE = "flex min-h-[104px] min-w-0 flex-col items-center justify-center gap-1.5 px-4 py-3 text-center";

function ResumenVuelta({ grupo, capacidad, salida, tope, cerrado }: { grupo: Fila[]; capacidad: number | null; salida: SalidaInfo; tope: number; cerrado: boolean }) {
  const paquetes = grupo.reduce((t, f) => t + f.bultos, 0);
  const unidadesPizza = grupo.reduce((t, f) => t + f.sabores.tomate + f.sabores.cebolla + f.sabores.pizzas, 0);
  // Para el costo cuentan prepizzas napolitanas, otras pizzas (19 cm, muzzarella…) y focaccias; los demás productos de la tienda no.
  const unidadesCosto = grupo.reduce((t, f) => t + f.unidCosto, 0);
  const total = grupo.filter((f) => !f.cobranza).reduce((t, f) => t + f.monto, 0); // las cobranzas no son facturación
  const pedidos = grupo.filter((f) => !f.cobranza).length;
  return (
    <footer aria-label="Resumen de la vuelta" className="grid divide-stone-200 border-t border-stone-300 bg-white text-stone-900 md:grid-cols-3 md:divide-x">
      <section className={CELDA_PIE}>
        <p className={TITULO_PIE}>Carga</p>
        <BarraCarga cantidad={paquetes} capacidad={capacidad} nombre="paquetes" />
        {/* La capacidad se carga en paquetes; en unidades es el doble (cada paquete = 2). */}
        <BarraCarga cantidad={unidadesPizza} capacidad={capacidad === null ? null : capacidad * UNIDADES_POR_PAQUETE} nombre="unidades" />
      </section>
      <section className={CELDA_PIE}>
        <CostoLogistica key={salida.costo} salida={salida} unidades={unidadesCosto} tope={tope} cerrado={cerrado} />
      </section>
      <section className={CELDA_PIE}>
        <p className={TITULO_PIE}>Facturación</p>
        <p className="text-2xl font-bold leading-none tabular-nums">{formatoPesos(total)}</p>
        <p className="text-xs text-stone-500">{pedidos} {pedidos === 1 ? "pedido" : "pedidos"}</p>
      </section>
    </footer>
  );
}

// Lo importante es el costo POR UNIDAD (verde si está dentro del tope de Vehículos, rojo si lo supera). Se calcula con el costo de la vuelta del día
// (viene solo si el vehículo ya lo tiene seteado; si no, hay que cargarlo: sin él no se puede dejar lista la hoja ni imprimirla) dividido por las unidades que lleva
// —pizzas, prepizzas (paquete = 2) y focaccias; los demás productos de la tienda no cuentan—. No sale impreso.
function CostoLogistica({ salida, unidades, tope, cerrado }: { salida: SalidaInfo; unidades: number; tope: number; cerrado: boolean }) {
  const router = useRouter();
  const [texto, setTexto] = useState(milesDeBase(salida.costo));
  const [error, setError] = useState("");
  const [, empezar] = useTransition();
  const [horasTxt, setHorasTxt] = useState(salida.horas.replace(".", ","));
  const horasNum = Number(horasTxt.replace(",", "."));
  const horasCobradas = Number.isFinite(horasNum) ? Math.max(horasNum, HORAS_MINIMAS) : HORAS_MINIMAS;
  const costo = salida.porHora ? Math.round(salida.tarifaHoraIva * horasCobradas * 100) / 100 : texto.trim() ? leerMonto(texto) : null;
  const guardarLasHoras = () => {
    setError("");
    empezar(async () => {
      const r = await guardarHoras(salida.id, horasTxt);
      if (!r.ok) setError(r.error ?? "No se pudo guardar.");
      else router.refresh();
    });
  };
  const porUnidad = costo !== null && unidades > 0 ? costo / unidades : null;
  const pasa = porUnidad !== null && porUnidad > tope;
  const guardar = () => {
    setError("");
    empezar(async () => {
      const r = await guardarCostoLogistica(salida.id, texto);
      if (!r.ok) setError(r.error ?? "No se pudo guardar.");
      else if (r.aviso) setError(r.aviso);
      else router.refresh();
    });
  };
  return (
    <>
      <p className={TITULO_PIE}>Costo por unidad</p>
      {porUnidad !== null ? (
        <p className={`text-2xl font-bold leading-none tabular-nums ${pasa ? "text-rojo-700" : "text-verde-700"}`}>{formatoPesos(porUnidad)}</p>
      ) : (
        <p className="text-2xl font-bold leading-none text-stone-300">{costo === null ? "—" : "Sin unidades"}</p>
      )}
      <p className={`text-xs tabular-nums ${pasa ? "font-semibold text-rojo-700" : "text-stone-500"}`}>
        tope {formatoPesos(tope)}{pasa && porUnidad !== null ? ` · se pasa ${formatoPesos(porUnidad - tope)}` : ""}
      </p>
      {salida.porHora ? (
        <label className="flex flex-wrap items-center justify-center gap-1.5 text-xs text-stone-500" title={`Por hora: ${formatoPesos(salida.tarifaHoraIva)} la hora con IVA. El mínimo son ${HORAS_MINIMAS} horas.`}>
          <span>Horas estimadas</span>
          <input value={horasTxt} onChange={(e) => setHorasTxt(e.target.value)} disabled={cerrado} inputMode="decimal" onBlur={guardarLasHoras} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} className="h-7 w-14 rounded border border-stone-300 bg-white px-1.5 text-center text-sm font-semibold tabular-nums text-stone-800 focus:border-stone-500 focus:outline-none disabled:opacity-60" aria-label="Horas estimadas de trabajo (mínimo 8)" />
          <span className="tabular-nums">× {formatoPesos(salida.tarifaHoraIva)}/h = {formatoPesos(costo ?? 0)} con IVA</span>
          {unidades > 0 && <span className="tabular-nums">÷ {num(unidades)} un.</span>}
        </label>
      ) : (
      <label className="flex items-center justify-center gap-1.5 text-xs text-stone-500" title={salida.costoFijo ? "Este costo viene de Vehículos y no se cambia acá." : "Costo de esta vuelta de este día, con IVA. Escribilo para cargarlo."}>
        <span>{salida.costoFijo ? "🔒 " : ""}Vuelta (con IVA)</span>
        <CampoMonto valor={texto} onValor={setTexto} disabled={cerrado || salida.costoFijo} placeholder="Cargar" onBlur={guardar} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} className={`h-7 w-28 rounded border bg-white px-1.5 text-center text-sm font-semibold tabular-nums text-stone-800 focus:border-stone-500 focus:outline-none disabled:opacity-60 ${costo === null ? "border-stone-400" : "border-stone-300"}`} aria-label="Costo de logística de esta vuelta, con IVA" />
        {costo !== null && unidades > 0 && <span className="tabular-nums">÷ {num(unidades)} un.</span>}
      </label>
      )}
      {salida.porHora && horasNum < HORAS_MINIMAS && <p className="text-[11px] font-semibold text-rojo-700">El mínimo son {HORAS_MINIMAS} horas (se cobran {HORAS_MINIMAS}).</p>}
      {costo === null && <p className="text-[11px] text-stone-500">Hay que cargarlo para dejar lista e imprimir.</p>}
      {error && <p className="text-[11px] font-semibold text-rojo-700" role="alert">{error}</p>}
    </>
  );
}

function BarraCarga({ cantidad, capacidad, nombre }: { cantidad: number; capacidad: number | null; nombre: string }) {
  const pasado = capacidad !== null && cantidad > capacidad;
  const pct = capacidad ? Math.min(100, Math.round((cantidad / capacidad) * 100)) : 0; // el máximo que se muestra es 100%
  const estado = capacidad === null ? "" : pasado ? `+${num(cantidad - capacidad)}` : cantidad === capacidad ? "completa" : `quedan ${num(capacidad - cantidad)}`;
  return (
    <div className="w-full max-w-[16rem]" title={pasado ? "Se pasó de la capacidad (solo avisa, no frena)" : undefined}>
      <p className="text-center text-xs tabular-nums text-stone-500">
        <span className="text-base font-bold text-stone-900">{num(cantidad)}</span>{capacidad !== null ? ` de ${num(capacidad)}` : ""} {nombre}
        {capacidad !== null && <span className={`ml-1.5 ${pasado ? "font-semibold text-rojo-700" : ""}`}>· {estado}</span>}
      </p>
      {capacidad !== null && (
        <div className="mt-1 h-1 overflow-hidden rounded-full bg-stone-200">
          <div className={`h-full rounded-full ${pasado ? "bg-rojo-600" : "bg-stone-500"}`} style={{ width: `${pct}%` }} />
        </div>
      )}
    </div>
  );
}

type Props = {
  estadoDia: { estado: "ARMANDO" | "LISTA" | "CERRADA"; por: string; cuando: string };
  hoy: string;
  siluetas: Silueta[];
  titulo: string;
  fecha: string;
  filasIniciales: Fila[];
  salidas: SalidaInfo[];
  vehiculosLibres: Opcion[];
  repartidores: Opcion[];
  diasSemana: { fecha: string; corta: string }[]; // corta = "Lun 28/9"
  cerrado: boolean;
  esDueno: boolean;
  topeCosto: number;
  aprobacion: { costo: number; unidades: number; por: string } | null;
  avisoLogistica: { por: string; cuando: string } | null;
};

// Los tres estados de un día, siempre a la vista: ① Armando → ② Lista → ③ Cerrada, con lo que se puede hacer en cada uno.
function BarraEstado({ estado, esDueno, hayPedidos, resumen, onDejarLista, onVolverArmar, onCerrar, onReabrirDia }: {
  estado: Props["estadoDia"];
  esDueno: boolean;
  hayPedidos: boolean;
  resumen: { entregados: number; sinMarcar: number; noEntregados: number };
  onDejarLista: () => void;
  onVolverArmar: () => void;
  onCerrar: () => void;
  onReabrirDia: () => void;
}) {
  const orden = { ARMANDO: 0, LISTA: 1, CERRADA: 2 } as const;
  const actual = orden[estado.estado];
  const pasos = ["Armando", "Lista", "Cerrada"];
  const boton = "h-10 rounded-md px-5 text-sm font-semibold shadow-sm";
  return (
    <section className="mx-auto grid w-full max-w-3xl grid-cols-1 items-center gap-3 rounded-xl sm:grid-cols-[1fr_auto_1fr] sm:gap-4 border border-stone-300 bg-white px-5 py-3 shadow-sm" aria-label="Estado de la hoja de ruta">
      <div className="justify-self-center sm:justify-self-start">
        {estado.estado === "LISTA" && <button type="button" onClick={onVolverArmar} className={`${boton} border border-stone-400 bg-white text-stone-800 hover:bg-crema-100`}>← Volver a armar</button>}
        {estado.estado === "CERRADA" && esDueno && <button type="button" onClick={onReabrirDia} className={`${boton} border border-stone-400 bg-white text-stone-800 hover:bg-crema-100`}>← Reabrir día</button>}
      </div>
      <ol className="flex items-center justify-center gap-1 text-sm">
        {pasos.map((p, i) => {
          const hecho = i < actual;
          const ahora = i === actual;
          return (
            <li key={p} className="flex items-center gap-1">
              <span className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${hecho ? "bg-verde-700 text-white" : ahora ? "bg-stone-800 text-white ring-4 ring-stone-800/15" : "border border-stone-300 bg-white text-stone-400"}`}>{hecho ? "✓" : i + 1}</span>
              <span className={`mr-1 font-semibold ${ahora ? "text-stone-900" : hecho ? "text-verde-800" : "text-stone-400"}`}>{p}</span>
              {i < pasos.length - 1 && <span className={`mx-1 h-0.5 w-8 rounded ${i < actual ? "bg-verde-700" : "bg-stone-300"}`} />}
            </li>
          );
        })}
      </ol>
      <div className="justify-self-center sm:justify-self-end">
        {estado.estado === "ARMANDO" && hayPedidos && <button type="button" onClick={onDejarLista} className={`${boton} bg-verde-700 text-white hover:bg-verde-800`}>Dejar lista →</button>}
        {estado.estado === "LISTA" && <button type="button" onClick={onCerrar} className={`${boton} bg-stone-800 text-white hover:bg-stone-700`}>Cerrar día →</button>}
      </div>
    </section>
  );
}

export function HojaDia({ estadoDia, hoy, siluetas, titulo, fecha, filasIniciales, salidas, vehiculosLibres, repartidores, diasSemana, cerrado, esDueno, topeCosto, aprobacion, avisoLogistica }: Props) {
  const router = useRouter();
  const [filas, setFilas] = useState(filasIniciales);
  const [error, setError] = useState<string | null>(null);
  const [arrastrando, setArrastrando] = useState(false);
  const [, empezar] = useTransition();
  useEffect(() => setFilas(filasIniciales), [filasIniciales]);

  const sensores = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }));

  // Aplica el cambio en pantalla al instante y lo guarda; si el servidor lo rechaza, vuelve atrás y avisa.
  const guardar = (nuevas: Fila[], accion: () => Promise<Resultado>) => {
    const antes = filas;
    setError(null);
    setFilas(nuevas);
    empezar(async () => {
      const r = await accion();
      if (!r.ok) {
        setFilas(antes);
        setError(r.error ?? "No se pudo guardar.");
      }
      router.refresh();
    });
  };
  const ejecutar = (id: string, cambio: (f: Fila) => Fila, accion: () => Promise<Resultado>) => guardar(filas.map((f) => (f.id === id ? cambio(f) : f)), accion);

  const llamar = (accion: () => Promise<Resultado>) => {
    setError(null);
    empezar(async () => {
      const r = await accion();
      if (!r.ok) setError(r.error ?? "No se pudo guardar.");
      router.refresh();
    });
  };

  const acc: Acciones = {
    dias: diasSemana.filter((d) => d.fecha !== fecha && d.fecha >= hoy).map((d) => ({ fecha: d.fecha, texto: d.corta })),
    entrega: (f, valor) => ejecutar(f.id, (x) => ({ ...x, estado: valor, cobro: null, medioCobro: null }), () => marcarEntrega(f.id, valor)),
    entregarYCobrar: (f, cobro) =>
      ejecutar(
        f.id,
        (x) => ({ ...x, estado: "ENTREGADO", ...(cobro === "CC" ? { cobro: "CUENTA_CORRIENTE" as const, medioCobro: null } : cobro ? { cobro: "COBRADO" as const, medioCobro: cobro } : {}) }),
        () => marcarEntrega(f.id, "ENTREGADO", cobro),
      ),
    // No entregado: el pedido sale de esta hoja (vuelve a Pedidos) y, al refrescar, aparece su silueta.
    noEntregado: async (f, motivo) => {
      const r = await registrarNoEntrega(f.id, motivo);
      if (!r.ok) return r.error ?? "No se pudo guardar.";
      setFilas((fs) => fs.filter((x) => x.id !== f.id));
      router.refresh();
      return null;
    },
    cobrar: (f, medio) => ejecutar(f.id, (x) => ({ ...x, cobro: "COBRADO", medioCobro: medio }), () => registrarCobro(f.id, medio)),
    cuentaCorriente: (f) => ejecutar(f.id, (x) => ({ ...x, cobro: "CUENTA_CORRIENTE" }), () => dejarEnCuentaCorriente(f.id)),
    pagoWeb: (f, pagado) => ejecutar(f.id, (x) => ({ ...x, pagoMp: pagado, pagoTexto: pagado ? "Transferencia" : null }), () => marcarPagoWeb(f.id, pagado)),
    deshacer: (f) => ejecutar(f.id, (x) => ({ ...x, cobro: null, medioCobro: null }), () => deshacerCobro(f.id)),
    factura: (f, numero) => ejecutar(f.id, (x) => ({ ...x, numeroFactura: normalizarFactura(numero) ?? "" }), () => guardarNumeroFactura(f.id, numero)),
    mover: (f, destino) => {
      if (destino === "pedidos") return guardar(filas.filter((x) => x.id !== f.id), () => devolverAPedidos(f.id));
      if (destino.startsWith("dia:")) return guardar(filas.filter((x) => x.id !== f.id), () => asignarADia(f.id, destino.slice(4)));
      const salidaId = destino === "sin" ? null : destino;
      guardar([...filas.filter((x) => x.id !== f.id), { ...f, salidaId }], () => asignarAVehiculo(f.id, salidaId)); // queda al final del recorrido
    },
  };

  // Un solo arrastre para todo: de "sin ubicar" a un vehículo, de un vehículo a otro, de vuelta a "sin ubicar", o reordenar el recorrido.
  const colision: CollisionDetection = (args) => {
    const dentro = pointerWithin(args);
    const pedidos = dentro.filter((c) => !String(c.id).startsWith("c:"));
    if (pedidos.length) return pedidos;
    return dentro.length ? dentro : closestCenter(args);
  };
  const alSoltar = (e: DragEndEvent) => {
    setArrastrando(false);
    if (!e.over || fija) return;
    const id = String(e.active.id);
    const f = filas.find((x) => x.id === id);
    if (!f) return;
    const sobre = String(e.over.id);
    let destino: string | null;
    if (sobre.startsWith("c:")) {
      const c = sobre.slice(2);
      destino = c === "sin" ? null : c;
    } else {
      const o = filas.find((x) => x.id === sobre);
      if (!o) return;
      destino = o.salidaId;
    }
    if (destino !== f.salidaId) return acc.mover(f, destino === null ? "sin" : destino);
    if (destino === null || sobre.startsWith("c:") || sobre === id) return;
    const delVehiculo = filas.filter((x) => x.salidaId === destino);
    const orden = arrayMove(delVehiculo, delVehiculo.findIndex((x) => x.id === id), delVehiculo.findIndex((x) => x.id === sobre));
    guardar([...filas.filter((x) => x.salidaId !== destino), ...orden], () => ordenarSalida(destino, orden.map((x) => x.id)));
  };

  const sinVehiculo = filas.filter((f) => f.salidaId === null);

  // Camionetas con pedidos a las que todavía les falta el costo de logística (sin eso no se imprime ni se deja lista).
  const faltaCosto = salidas.filter((sa) => !sa.costo && filas.some((f) => f.salidaId === sa.id)).map((sa) => sa.nombre);
  // Costo logístico GENERAL del día: lo que cuestan todas las camionetas con pedidos ÷ las unidades que llevan entre todas.
  const conPedidos = salidas.filter((sa) => filas.some((f) => f.salidaId === sa.id));
  const costoDia = conPedidos.reduce((t, sa) => t + (sa.costo ? Number(sa.costo) : 0), 0);
  const unidadesDia = filas.filter((f) => f.salidaId !== null && !f.cobranza).reduce((t, f) => t + f.sabores.tomate + f.sabores.cebolla + f.sabores.pizzas + f.focOliva + f.focCherry + f.focPan, 0);
  const costoPorUnidadDia = conPedidos.length > 0 && faltaCosto.length === 0 && unidadesDia > 0 ? costoDia / unidadesDia : null;
  const diaSePasa = costoPorUnidadDia !== null && costoPorUnidadDia > topeCosto;
  // Un gerente puede aprobar un costo que se pasa; la aprobación vale solo mientras el costo y las unidades sigan iguales.
  const aprobado = !!aprobacion && Math.abs(aprobacion.costo - costoDia) < 0.005 && aprobacion.unidades === unidadesDia;
  // Para imprimir la hoja de ruta hay que dejarla lista, y para dejarla lista el costo tiene que estar bien (o aprobado por un gerente).
  const bloqueoImprimir = faltaCosto.length > 0 ? `Falta cargar el costo de logística de: ${faltaCosto.join(", ")}`
    : diaSePasa && !aprobado ? `El costo logístico del día (${formatoPesos(costoPorUnidadDia ?? 0)} por unidad) supera el tope de ${formatoPesos(topeCosto)}: lo tiene que aprobar un gerente.`
    : estadoDia.estado === "ARMANDO" ? "Primero hay que dejar lista la hoja (arriba, “Dejar lista”)." : null;
  const aprobarCosto = () => { if (window.confirm(`¿Aprobás que el costo logístico del día quede en ${formatoPesos(costoPorUnidadDia ?? 0)} por unidad, con el tope en ${formatoPesos(topeCosto)}?`)) llamar(() => aprobarCostoDia(fecha)); };
  const imprimirTodos = async () => {
    const ventana = window.open("", "_blank");
    const r = await emitirRemitosDia(fecha);
    if (!r.ok) {
      ventana?.close();
      setError(r.error ?? "No se pudieron emitir los remitos.");
      return;
    }
    if (ventana) ventana.location.href = `/pedidos/dia/${fecha}/remitos`;
    router.refresh();
  };
  const reabrir = () => llamar(() => reabrirDia(fecha));
  const aplicaAviso = fecha >= hoy; // los días pasados no se frenan
  const sinAviso = aplicaAviso && !avisoLogistica;
  const cerrar = () => {
    if (window.confirm("¿Cerrar el día? Después no se puede mover ni cambiar nada de este día, y solo un gerente lo puede reabrir.")) llamar(() => cerrarDia(fecha));
  };
  const pasado = fecha < hoy;
  const fija = estadoDia.estado !== "ARMANDO"; // lista o cerrada: la estructura no se mueve
  const dejarLista = () => llamar(() => dejarListo(fecha));
  const volverArmar = () => {
    if (window.confirm("¿Volver a armar la hoja? Se vuelve a poder mover todo (menos lo que ya se marcó como entregado). Mientras tanto no se pueden marcar entregas. Si ya imprimieron remitos, revisá que sigan siendo los mismos.")) llamar(() => reabrirHoja(fecha));
  };
  const sumarVehiculo = (vehiculoId: string) => {
    if (vehiculoId) llamar(() => agregarSalida(fecha, vehiculoId, null));
  };

  const siluetasDe = (id: string) => siluetas.filter((x) => x.salidaId === id);
  const tabla = (grupo: Fila[], salida: SalidaInfo, sil: Silueta[]) => {
    const lugares = lugaresDelRecorrido(grupo, sil);
    return (
    <>
      <div className="space-y-3 p-3 xl:hidden">
        {lugares.map((l) => l.f ? <FilaTarjeta key={l.f.id} f={l.f} n={l.n} bloqueada={cerrado} armando={estadoDia.estado === "ARMANDO"} fija={fija} acc={acc} salidas={salidas} /> : <FilaSiluetaTarjeta key={l.x!.id} x={l.x!} n={l.n} />)}
      </div>
      <div className="hidden p-3 xl:block">
        <div role="table" className="space-y-1.5">
          <div role="row" style={{ gridTemplateColumns: COLUMNAS }} className="grid items-center gap-x-2 border-b border-stone-400 px-2 pb-1.5 text-center text-xs font-bold uppercase tracking-wide text-stone-800">
            {ENCABEZADOS.map((h) => <div key={h} role="columnheader">{h}</div>)}
          </div>
          <SortableContext items={grupo.map((f) => f.id)} strategy={verticalListSortingStrategy}>
            {lugares.map((l) => l.f ? <FilaHoja key={l.f.id} f={l.f} n={l.n} bloqueada={cerrado} armando={estadoDia.estado === "ARMANDO"} fija={fija} acc={acc} salidas={salidas} /> : <FilaSiluetaTabla key={l.x!.id} x={l.x!} n={l.n} />)}
          </SortableContext>
        </div>
      </div>
    </>
    );
  };

  return (
    <DndContext id="hoja-de-ruta" sensors={sensores} collisionDetection={colision} onDragStart={() => setArrastrando(true)} onDragCancel={() => setArrastrando(false)} onDragEnd={alSoltar}>
    <div className="space-y-4">
      {/* Título del día y total de paquetes (todo el día: ubicados o no), para saber si nos pasamos de producción */}
      <div className="flex flex-col items-center gap-2 pt-3">
        <h2 className="text-base font-bold uppercase tracking-wide">{titulo}</h2>
        <div className="flex flex-wrap items-center justify-center gap-3">
        <div className="inline-flex items-baseline gap-2 rounded-md border border-stone-400 bg-white px-5 py-2">
          <span className="text-xs font-medium uppercase tracking-wide text-stone-600">Paquetes del día</span>
          <span className="text-base font-bold tabular-nums">{num(filas.reduce((t, f) => t + f.bultos, 0))}</span>
        </div>
        <div className="inline-flex items-baseline gap-2 rounded-md border border-stone-400 bg-white px-5 py-2">
          <span className="text-xs font-medium uppercase tracking-wide text-stone-600">Unidades del día</span>
          <span className="text-base font-bold tabular-nums">{filas.reduce((t, f) => t + f.sabores.tomate + f.sabores.cebolla + f.sabores.pizzas, 0)}</span>
        </div>
        {[["Tomate", "tomate"], ["Cebolla", "cebolla"], ["Pizzas", "pizzas"]].map(([rotulo, clave]) => {
          const n = filas.reduce((t, f) => t + f.sabores[clave as "tomate" | "cebolla" | "pizzas"], 0);
          if (clave === "pizzas" && n === 0) return null; // solo aparece si hay pizzas por unidad (muzzarella, jamón, fugazzeta)
          return (
            <div key={clave} className="inline-flex items-baseline gap-2 rounded-md border border-stone-400 bg-white px-5 py-2">
              <span className="text-xs font-medium uppercase tracking-wide text-stone-600">{rotulo}</span>
              <span className="text-base font-bold tabular-nums">{n}</span>
            </div>
          );
        })}
        {([["Focaccia oliva", "focOliva"], ["Focaccia cherry", "focCherry"], ["Focaccia pan dulce", "focPan"]] as const).map(([rotulo, clave]) => {
          const n = filas.reduce((t, f) => t + f[clave], 0); // en gris con 0 hasta que se carga una
          return (
            <div key={clave} className={`inline-flex items-baseline gap-2 rounded-md border px-5 py-2 ${n === 0 ? "border-stone-300 bg-stone-100 text-stone-400" : "border-stone-400 bg-white"}`}>
              <span className={`text-xs font-medium uppercase tracking-wide ${n === 0 ? "text-stone-400" : "text-stone-600"}`}>{rotulo}</span>
              <span className="text-base font-bold tabular-nums">{n}</span>
            </div>
          );
        })}
        </div>
      </div>
      <BarraEstado
        estado={estadoDia}
        esDueno={esDueno}
        hayPedidos={filas.length > 0 || siluetas.length > 0}
        resumen={{ entregados: filas.filter((f) => f.estado === "ENTREGADO").length, sinMarcar: filas.filter((f) => f.estado !== "ENTREGADO").length, noEntregados: siluetas.length }}
        onDejarLista={dejarLista}
        onVolverArmar={volverArmar}
        onCerrar={cerrar}
        onReabrirDia={reabrir}
      />
      {aplicaAviso && (
        <div className="flex justify-center">
          {avisoLogistica ? (
            <p className="text-[13px] text-stone-600">✓ Logística avisada por <b className="font-semibold">{avisoLogistica.por}</b> · {avisoLogistica.cuando}{" "}
              <button type="button" onClick={() => window.confirm("¿Sacar el aviso a logística? Los remitos quedan bloqueados hasta que se avise de nuevo.") && llamar(() => deshacerAvisoLogistica(fecha))} className="ml-1 text-stone-400 underline-offset-2 hover:text-stone-700 hover:underline">deshacer</button>
            </p>
          ) : (
            <div className="flex w-full max-w-3xl flex-wrap items-center justify-between gap-3 rounded-md border border-rojo-600 bg-rojo-50 px-4 py-3">
              <p className="text-sm font-semibold text-rojo-800">Falta avisar a la logística que salimos. Hasta entonces no se imprimen remitos.</p>
              <button type="button" onClick={() => window.confirm("¿Confirmás que YA se le avisó a la logística que salimos este día?") && llamar(() => avisarLogistica(fecha))} className="rounded-md bg-verde-700 px-4 py-2 text-sm font-bold text-white hover:bg-verde-800">Ya avisé a logística</button>
            </div>
          )}
        </div>
      )}
      {costoPorUnidadDia !== null && (
        <div className="flex justify-center py-1">
          <div className={`w-full max-w-3xl overflow-hidden rounded-md border bg-white ${diaSePasa && !aprobado ? "border-rojo-700" : "border-stone-300"}`} title="Costo de todas las camionetas del día ÷ las unidades que llevan entre todas">
            <div className="grid divide-y divide-stone-200 text-center sm:grid-cols-3 sm:divide-x sm:divide-y-0">
              <div className="flex min-h-[92px] flex-col items-center justify-center gap-1.5 px-4 py-3">
                <p className={TITULO_PIE}>Costo logístico del día</p>
                <p className="text-2xl font-bold leading-none tabular-nums text-stone-900">{formatoPesos(costoDia)}</p>
                <p className="text-xs text-stone-500">{conPedidos.length} {conPedidos.length === 1 ? "camioneta" : "camionetas"}</p>
              </div>
              <div className="flex min-h-[92px] flex-col items-center justify-center gap-1.5 px-4 py-3">
                <p className={TITULO_PIE}>Por unidad</p>
                <p className={`text-2xl font-bold leading-none tabular-nums ${diaSePasa ? "text-rojo-700" : "text-verde-700"}`}>{formatoPesos(costoPorUnidadDia)}</p>
                <p className={`text-xs tabular-nums ${diaSePasa ? "font-semibold text-rojo-700" : "text-stone-500"}`}>tope {formatoPesos(topeCosto)}{diaSePasa ? ` · se pasa ${formatoPesos(costoPorUnidadDia - topeCosto)}` : ""}</p>
              </div>
              <div className="flex min-h-[92px] flex-col items-center justify-center gap-1.5 px-4 py-3">
                <p className={TITULO_PIE}>Unidades del día</p>
                <p className="text-2xl font-bold leading-none tabular-nums text-stone-900">{num(unidadesDia)}</p>
                <p className="text-xs text-stone-500">pizzas, prepizzas y focaccias</p>
              </div>
            </div>
            {diaSePasa && (
              <div className="flex items-center justify-center gap-3 border-t border-stone-200 bg-crema-50 px-4 py-2 text-xs">
                {aprobado
                  ? <p className="font-semibold text-verde-700">✓ Costo aprobado por {aprobacion?.por}</p>
                  : esDueno && estadoDia.estado !== "CERRADA"
                    ? <><p className="font-semibold text-rojo-700">El costo se pasa del tope: para dejar lista la hoja hace falta aprobarlo.</p><button type="button" onClick={aprobarCosto} className="rounded-md border border-stone-400 bg-white px-3 py-1 font-semibold shadow-sm hover:bg-crema-100">Aprobar este costo</button></>
                    : <p className="font-semibold text-stone-700">El costo se pasa del tope: lo tiene que aprobar un gerente.</p>}
              </div>
            )}
          </div>
        </div>
      )}
      <div className="grid items-center gap-3 text-sm sm:grid-cols-[1fr_auto_1fr]">
        {/* Sumar un vehículo a la salida de este día: chico, un solo desplegable; al elegirlo se abre su cuadro */}
        {!fija ? (
          <select
            aria-label="Sumar un vehículo al día"
            value=""
            disabled={vehiculosLibres.length === 0}
            onChange={(e) => sumarVehiculo(e.target.value)}
            className="h-9 w-52 rounded-md border border-stone-400 bg-white px-2 text-sm font-semibold shadow-sm disabled:text-stone-500"
          >
            <option value="">{vehiculosLibres.length ? "+ Sumar vehículo" : "No quedan vehículos libres"}</option>
            {vehiculosLibres.map((v) => <option key={v.id} value={v.id}>{v.nombre}</option>)}
          </select>
        ) : (
          <span />
        )}
        <h2 className="text-center text-sm font-bold uppercase tracking-wide text-stone-800">
          {sinVehiculo.length > 0 && <>Sin ubicar <span className="font-medium normal-case tracking-normal text-stone-600">· {sinVehiculo.length} {sinVehiculo.length === 1 ? "pedido" : "pedidos"}</span>{salidas.length === 0 && <span className="ml-2 font-medium normal-case tracking-normal text-stone-500">· primero sumá un vehículo</span>}</>}
        </h2>
        <div className="flex flex-wrap items-center gap-2 sm:justify-self-end">
          {salidas.length > 0 && (bloqueoImprimir
            ? <span title={bloqueoImprimir} className="cursor-not-allowed rounded-md border border-stone-300 bg-stone-100 px-3 py-2 font-medium text-stone-400">Imprimir hoja de ruta</span>
            : <a href={`/pedidos/dia/${fecha}/imprimir`} target="_blank" rel="noreferrer" className="rounded-md border border-stone-400 bg-white px-3 py-2 font-medium shadow-sm">Imprimir hoja de ruta</a>)}
          {filas.length > 0 && (sinAviso
            ? <span title="Primero avisá a la logística (barra de arriba)" className="cursor-not-allowed rounded-md border border-stone-300 bg-stone-100 px-3 py-2 font-medium text-stone-400">Imprimir todos los remitos</span>
            : <button type="button" onClick={imprimirTodos} className="rounded-md border border-stone-400 bg-white px-3 py-2 font-medium shadow-sm">Imprimir todos los remitos</button>)}
        </div>
      </div>
      {pasado && !cerrado && <p className="rounded-lg border border-stone-400 bg-crema-100 p-3 text-center text-sm font-semibold text-stone-800">Este día ya pasó y falta cerrarlo. No se le pueden sumar pedidos.</p>}
      {error && <p className="whitespace-pre-line rounded-lg border border-rojo-600 bg-rojo-50 p-3 text-sm text-rojo-700" role="alert">{error}</p>}

      {/* Pedidos del día que todavía no están en ningún vehículo: la misma información que en la hoja PEDIDOS */}
      {(sinVehiculo.length > 0 || arrastrando) && (
        <Zona id="sin" bloqueada={fija} clase="space-y-2 rounded-xl p-1">
          {sinVehiculo.length > 0 ? (
            <>
              <div className={`hidden gap-x-4 px-5 text-center text-xs font-semibold uppercase tracking-wide text-stone-600 lg:grid ${COLUMNAS_UBICAR}`}>
                {["", "Barrio", "Cliente", "Dirección", "Teléfono", "Pedido", "Monto", "Factura", "", "Ubicar en", "Día"].map((h, i) => <span key={i}>{h}</span>)}
              </div>
              {sinVehiculo.map((f) => <FilaUbicar key={f.id} f={f} salidas={salidas} bloqueada={fija} acc={acc} />)}
            </>
          ) : (
            <p className="rounded-xl border border-dashed border-stone-400 p-4 text-center text-sm text-stone-600">Soltá acá el pedido para dejarlo sin ubicar.</p>
          )}
        </Zona>
      )}

      {/* Un cuadro por vehículo: su carga y su recorrido */}
      {salidas.map((sa, idx) => {
        const tono = TONOS[idx % TONOS.length];
        const grupo = filas.filter((f) => f.salidaId === sa.id);
        return (
          <Zona key={sa.id} id={sa.id} bloqueada={fija} clase={`overflow-hidden rounded-xl border border-stone-400 shadow-sm ${tono.cuadro}`}>
            <header className={`flex flex-wrap items-center justify-between gap-3 border-b border-stone-300 px-5 py-3 text-stone-900 ${tono.cabecera}`}>
              <div className="flex items-center gap-3">
                {!fija && salidas.length > 1 && (
                  <div className="flex flex-col gap-0.5" role="group" aria-label={`Mover ${sa.nombre}`}>
                    <button type="button" disabled={idx === 0} onClick={() => llamar(() => moverSalida(sa.id, "arriba"))} title="Subir esta camioneta" aria-label="Subir esta camioneta" className="h-6 w-8 rounded border border-stone-400 bg-white text-xs font-bold leading-none shadow-sm hover:bg-crema-50 disabled:opacity-30">▲</button>
                    <button type="button" disabled={idx === salidas.length - 1} onClick={() => llamar(() => moverSalida(sa.id, "abajo"))} title="Bajar esta camioneta" aria-label="Bajar esta camioneta" className="h-6 w-8 rounded border border-stone-400 bg-white text-xs font-bold leading-none shadow-sm hover:bg-crema-50 disabled:opacity-30">▼</button>
                  </div>
                )}
                <div>
                  <h2 className="text-lg font-bold leading-tight">{sa.nombre}</h2>
                  {sa.patente && <p className="text-xs text-stone-600">{sa.patente}</p>}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {estadoDia.estado !== "CERRADA" && vehiculosLibres.length > 0 && (
                  <select
                    aria-label={`Cambiar la camioneta de ${sa.nombre}`}
                    title="Si cambió el repartidor: la vuelta pasa a otra camioneta con los mismos pedidos (cambian capacidad y costo)"
                    value=""
                    onChange={(e) => { const v = vehiculosLibres.find((x) => x.id === e.target.value); if (v && window.confirm(`¿Pasar esta vuelta de ${sa.nombre} a ${v.nombre}? Los pedidos y el recorrido quedan igual; cambian la capacidad y el costo.`)) llamar(() => cambiarVehiculoSalida(sa.id, v.id)); }}
                    className="h-9 rounded-md border border-stone-400 bg-white px-2 text-sm font-medium shadow-sm"
                  >
                    <option value="">Cambiar camioneta…</option>
                    {vehiculosLibres.map((v) => <option key={v.id} value={v.id}>{v.nombre}</option>)}
                  </select>
                )}
                {grupo.length > 0 && (bloqueoImprimir
                  ? <span title={bloqueoImprimir} className="cursor-not-allowed rounded-md border border-stone-300 bg-stone-100 px-3 py-1.5 text-sm font-medium text-stone-400">Imprimir</span>
                  : <a href={`/pedidos/dia/${fecha}/imprimir?salida=${sa.id}`} target="_blank" rel="noreferrer" className="rounded-md border border-stone-400 bg-white px-3 py-1.5 text-sm font-medium shadow-sm hover:bg-crema-50">Imprimir</a>)}
                {grupo.length > 0 && <a href={urlRuta(grupo)} target="_blank" rel="noreferrer" className="rounded-md border border-stone-400 bg-white px-3 py-1.5 text-sm font-medium shadow-sm hover:bg-crema-50">Ver ruta en Google Maps</a>}
                {!fija && <button type="button" onClick={() => { if (window.confirm(`¿Sacar ${sa.nombre} del día? Sus pedidos quedan “sin ubicar”.`)) llamar(() => quitarSalida(sa.id)); }} className="rounded-md border border-stone-400 bg-white px-3 py-1.5 text-sm font-medium shadow-sm hover:bg-crema-50">Sacar del día</button>}
              </div>
            </header>
            {grupo.length === 0 && siluetasDe(sa.id).length === 0 ? (
              <p className="p-6 text-center text-sm text-stone-600">Todavía no tiene pedidos. Arrastralos desde “Sin ubicar”.</p>
            ) : tabla(grupo, sa, siluetasDe(sa.id))}
            <ResumenVuelta grupo={grupo} capacidad={sa.capacidad} salida={sa} tope={topeCosto} cerrado={estadoDia.estado === "CERRADA" || (estadoDia.estado === "LISTA" && !!sa.costo)} />
          </Zona>
        );
      })}

      {/* Siluetas de pedidos cuya camioneta ya no está en el día */}
      {siluetas.some((x) => !salidas.some((sa) => sa.id === x.salidaId)) && (
        <section className="overflow-hidden rounded-xl border border-stone-300 bg-white">
          <BloqueSiluetas lista={siluetas.filter((x) => !salidas.some((sa) => sa.id === x.salidaId))} />
        </section>
      )}

      {filas.length === 0 && siluetas.length === 0 && <p className="rounded-lg border border-dashed border-stone-400 p-8 text-center text-stone-600">Todavía no hay pedidos en este día. Asignalos desde Pedidos.</p>}
    </div>
    </DndContext>
  );
}
