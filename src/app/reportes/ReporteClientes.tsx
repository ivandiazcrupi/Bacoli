import Link from "next/link";
import type { ReactNode } from "react";
import { esGerente } from "@/lib/claveVendedores";
import { hoy } from "@/lib/fechas";
import { anteriorRef, nombrePeriodo, normalizarRef, reporteClientes, siguienteRef, type Modo } from "@/lib/reporte-clientes";
import { exigirOficina } from "@/lib/session";
import { enlaceWhatsApp } from "@/lib/telefonos";
import { NombreDelPdf } from "../cuentas/[id]/estado/NombreDelPdf";
import { BarraImpresion } from "../pedidos/remito/BarraImpresion";
import { CREMA, GRIS, INTER, LINEA, LORA, Lectura, ROJO, Seccion, SubTitulo, Tabla, TINTA, VERDE, Var, larga, millones, num, pesos, variacion } from "./ui";

const pct = (n: number, d = 1) => `${num(n, d)}%`;
const corta = (s: string) => (s ? `${Number(s.slice(8))}/${Number(s.slice(5, 7))}` : "—");

function Nota({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className="mb-4 rounded-sm px-4 py-3 text-[10.5px] leading-snug" style={{ background: "#fff", border: `1px solid ${LINEA}` }}>
      <p className="text-[8.5px] font-bold uppercase tracking-[0.22em]" style={{ color: VERDE }}>{titulo}</p>
      <div className="mt-1" style={{ color: TINTA }}>{children}</div>
    </div>
  );
}
const Tel = ({ t }: { t: string | null }) => {
  if (!t) return <span className="text-[9.5px] italic" style={{ color: ROJO }}>sin teléfono</span>;
  const wa = enlaceWhatsApp(t);
  return wa ? <a href={wa} className="text-[9.5px] font-semibold underline print:no-underline" style={{ color: VERDE }}>{t}</a> : <span className="text-[9.5px]">{t}</span>;
};

export async function ReporteClientes({ modo, searchParams }: { modo: Modo; searchParams: Promise<{ ref?: string }> }) {
  await exigirOficina();
  if (!(await esGerente())) return <p className="mx-auto mt-20 max-w-md rounded-lg border border-stone-300 bg-white px-5 py-6 text-center text-stone-600">Este apartado lo ven solamente los gerentes. <Link href="/" className="font-semibold underline">Volver</Link></p>;
  const sp = await searchParams;
  const ref = normalizarRef(modo, sp.ref);
  const r = await reporteClientes(modo, ref);
  const { A, Q, prom4, concentracion: c, nuevosResumen: n } = r;
  const hay = r.hayAnterior;
  const sinDato = "—";
  const queMeses = r.nProm === 1 ? (modo === "semana" ? "la semana anterior completa" : "el mes anterior completo") : `${modo === "semana" ? "las" : "los"} ${r.nProm} ${modo === "semana" ? "semanas" : "meses"} anteriores completos`;
  const unidad = modo === "semana" ? "semana" : "mes";
  const este = modo === "semana" ? "esta semana" : "este mes";
  const el = modo === "semana" ? "la" : "el";
  const nomPeriodo = nombrePeriodo(modo, ref);
  const [aa, mm, dd] = r.hoy.split("-");
  const base = `/reportes/${modo === "semana" ? "semana" : "mes"}`;

  const vsProm = variacion(A.neto, prom4.neto), vsPrev = variacion(A.neto, Q.neto);
  const mala = vsProm !== null && vsProm <= -8, buena = vsProm !== null && vsProm >= 8;
  const veredicto = mala ? (modo === "semana" ? "Fue una semana floja" : "Fue un mes flojo") : buena ? (modo === "semana" ? "Fue una buena semana" : "Fue un buen mes") : (modo === "semana" ? "Fue una semana normal" : "Fue un mes normal");
  const colorV = mala ? ROJO : buena ? VERDE : TINTA;

  const mayor = (arr: typeof r.puente) => [...arr].filter((p) => p.monto !== 0);
  const peor = mayor(r.puente).sort((x, y) => x.monto - y.monto)[0];
  const mejor = mayor(r.puente).sort((x, y) => y.monto - x.monto)[0];
  const fuera = r.dejaron.filter((d) => d.fueraDeRitmo);
  const plataFuera = fuera.reduce((t, d) => t + d.habitual, 0);
  const sumMenos = r.menos.reduce((t, m) => t + (m.ahora - m.habitual), 0);
  const sumMas = r.mas.reduce((t, m) => t + (m.ahora - m.habitual), 0);
  const peorDia = [...r.desglose].sort((x, y) => x.a - x.b - (y.a - y.b))[0];

  const kpi = [
    { t: "Facturación", v: millones(A.neto), a: A.neto, b: Q.neto, p: hay ? millones(Q.neto) : sinDato },
    { t: "Entregas", v: num(A.pedidos), a: A.pedidos, b: Q.pedidos, p: hay ? num(Q.pedidos) : sinDato },
    { t: "Clientes que pidieron", v: num(A.clientes), a: A.clientes, b: Q.clientes, p: hay ? num(Q.clientes) : sinDato },
    { t: "Unidades", v: num(A.uni), a: A.uni, b: Q.uni, p: hay ? num(Q.uni) : sinDato },
  ];
  const cuadro: { t: string; ayuda: string; a: number; q: number; p: number; f: (v: number) => string }[] = [
    { t: "Facturación", ayuda: "pedidos con día asignado", a: A.neto, q: Q.neto, p: prom4.neto, f: pesos },
    { t: "Entregas", ayuda: "pedidos con día asignado", a: A.pedidos, q: Q.pedidos, p: prom4.pedidos, f: (v) => num(v, 1) },
    { t: "Clientes que pidieron", ayuda: "mayoristas distintos", a: A.clientes, q: Q.clientes, p: prom4.clientes, f: (v) => num(v, 1) },
    { t: "Ticket por entrega", ayuda: "pesos por entrega", a: A.ticket, q: Q.ticket, p: prom4.ticket, f: pesos },
    { t: "Unidades", ayuda: "pizzas y focaccias", a: A.uni, q: Q.uni, p: prom4.uni, f: (v) => num(v, 0) },
    { t: "Tienda online", ayuda: "facturación minorista", a: A.netoWeb, q: Q.netoWeb, p: prom4.netoWeb, f: pesos },
  ];

  return (
    <div className="min-h-screen print:bg-white" style={{ background: "#ebe7da" }}>
      <NombreDelPdf nombre={`REPORTE-${modo === "semana" ? "SEMANAL" : "MENSUAL"}-${dd}${mm}${aa}`} />
      <style>{"@page { size: A4; margin: 12mm } @media print { html { font-size: 13px !important } body { background: #fff !important; padding-bottom: 0 !important } } * { -webkit-print-color-adjust: exact; print-color-adjust: exact }"}</style>
      <BarraImpresion volver="/reportes" />
      <div className="sticky top-0 z-10 border-b bg-white/95 px-3 py-2 backdrop-blur print:hidden" style={{ borderColor: LINEA }}>
        <div className="mx-auto flex max-w-[210mm] flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1">
            <Link href={`${base}?ref=${anteriorRef(modo, ref)}`} className="rounded-full bg-stone-100 px-3 py-1 font-semibold text-stone-700 hover:bg-stone-200">← {modo === "semana" ? "Semana" : "Mes"} anterior</Link>
            <Link href={base} className="rounded-full bg-stone-100 px-3 py-1 font-semibold text-stone-700 hover:bg-stone-200">{modo === "semana" ? "Esta semana" : "Este mes"}</Link>
            <Link href={`${base}?ref=${siguienteRef(modo, ref)}`} className="rounded-full bg-stone-100 px-3 py-1 font-semibold text-stone-700 hover:bg-stone-200">Siguiente →</Link>
          </div>
          <Link href={modo === "semana" ? "/reportes/mes" : "/reportes/semana"} className="rounded-full bg-stone-900 px-3 py-1 font-semibold text-white">Ver {modo === "semana" ? "el reporte del mes" : "el reporte de la semana"} ›</Link>
        </div>
      </div>

      <div className="space-y-5 py-5 print:space-y-0 print:py-0">
        {/* ── PORTADA ── */}
        <section className="mx-auto w-full max-w-[210mm] bg-white px-[14mm] py-[12mm] shadow-sm print:max-w-none print:p-0 print:shadow-none" style={{ color: TINTA, fontFamily: INTER, minHeight: "290mm" }}>
          <div className="flex items-center justify-between border-b-2 pb-3" style={{ borderColor: VERDE }}>
            <p className="text-[10px] font-bold uppercase tracking-[0.3em]"><span style={{ color: VERDE }}>BACOLI</span> · Reporte {modo === "semana" ? "semanal" : "mensual"} de clientes</p>
            <p className="text-[10px]" style={{ color: GRIS }}>{larga(r.hoy)}</p>
          </div>
          <p className="mt-8 text-[11px] font-bold uppercase tracking-[0.2em]" style={{ color: GRIS }}>{nomPeriodo}{r.enCurso ? " · en curso" : ""}</p>
          <p className="mt-1 text-[44px] font-semibold leading-[1.05]" style={{ color: colorV, fontFamily: LORA }}>{veredicto}</p>
          <p className="mt-3 max-w-[160mm] text-[14px] leading-snug" style={{ fontFamily: LORA }}>
            Los pedidos {el === "la" ? "de la" : "del"} {unidad} suman <b>{pesos(A.neto)}</b> en {num(A.pedidos)} entregas
            {vsProm !== null && <>: <b style={{ color: vsProm >= 0 ? VERDE : ROJO }}>{vsProm >= 0 ? "+" : "−"}{pct(Math.abs(vsProm))}</b> contra el promedio de {queMeses}</>}
            {vsPrev !== null && <> y <b style={{ color: vsPrev >= 0 ? VERDE : ROJO }}>{vsPrev >= 0 ? "+" : "−"}{pct(Math.abs(vsPrev))}</b> contra {el} {unidad} anterior</>}. Entre {el === "la" ? "las" : "los"} últimas {r.total} {modo === "semana" ? "semanas" : "meses"}, {r.posicion === 1 ? `fue ${el} mejor` : `quedó en el puesto ${r.posicion}`}.
          </p>
{(!hay || r.nProm < (modo === "semana" ? 4 : 3)) && <p className="mt-3 max-w-[160mm] rounded px-3 py-1.5 text-[11px]" style={{ background: CREMA, border: `1px solid ${LINEA}` }}>{hay ? <>Se compara contra {queMeses}: el sistema se empezó a usar el {larga(r.desdeSistema)}, y {modo === "semana" ? "las semanas" : "los meses"} anteriores a esa fecha quedaron incompletos, así que no se usan.</> : <>Todavía no hay {modo === "semana" ? "una semana anterior completa" : "un mes anterior completo"} para comparar (el sistema se empezó a usar el {larga(r.desdeSistema)}). Las comparaciones aparecen cuando haya uno.</>}</p>}
          {r.enCurso && <p className="mt-3 inline-block max-w-[160mm] rounded px-3 py-1.5 text-[11px]" style={{ background: "#fdf8e3", border: "1px solid #ecd98a", color: "#6f5a05" }}>{el === "la" ? "La" : "El"} {unidad} todavía no terminó y se sigue armando: se compara todo lo que ya tiene día asignado contra {el === "la" ? "las" : "los"} anteriores completos. Si faltan pedidos por cargar o asignar, va a verse más flojo de lo que termina siendo.</p>}

          <div className="mt-8 grid grid-cols-4 border-y" style={{ borderColor: LINEA }}>
            {kpi.map((k, i) => (
              <div key={k.t} className={`px-4 py-5 ${i ? "border-l" : ""}`} style={{ borderColor: LINEA }}>
                <p className="text-[9px] font-bold uppercase tracking-[0.15em]" style={{ color: GRIS }}>{k.t}</p>
                <p className="mt-1 text-[26px] font-semibold leading-none tabular-nums" style={{ fontFamily: LORA }}>{k.v}</p>
                <p className="mt-2 text-[10px]" style={{ color: GRIS }}>{el} {unidad} anterior: {k.p}</p>
                <p className="mt-1"><Var a={k.a} b={k.b} /></p>
              </div>
            ))}
          </div>

          <p className="mb-3 mt-9 text-[10px] font-bold uppercase tracking-[0.2em]" style={{ color: VERDE }}>Las cinco preguntas, en una línea</p>
          <div className="space-y-3">
            {([
              ["01", "¿Cuánto pesa cada cliente?", <>Los 3 primeros son el <b>{pct(c.top3, 0)}</b> de la facturación y los 10 primeros el <b>{pct(c.top10, 0)}</b>. {c.clientes > 10 ? `Los otros ${c.clientes - 10} clientes y la tienda suman el ${pct(100 - c.top10, 0)}.` : ""}</>],
              ["02", "¿Quién dejó de pedir y quién volvió?", <><b>{r.dejaron.length}</b> clientes pidieron antes y {este} no ({fuera.length} ya están fuera de su ritmo habitual). <b>{r.volvieron.length}</b> volvieron después de una pausa.</>],
              ["03", "¿Quién pide menos y quién pide más?", <><b>{r.menos.length}</b> piden menos de lo habitual ({millones(sumMenos)}) y <b>{r.mas.length}</b> piden más (+{millones(sumMas)}).</>],
              ["04", `¿Por qué ${el === "la" ? "la" : "el"} ${unidad} fue así?`, <>{peor && peor.monto < 0 ? <>Lo que más restó: <b>{peor.titulo.toLowerCase()}</b> ({millones(peor.monto)}). </> : null}{mejor && mejor.monto > 0 ? <>Lo que más sumó: <b>{mejor.titulo.toLowerCase()}</b> (+{millones(mejor.monto)}).</> : null}</>],
              ["05", "¿Cuántos clientes nuevos entraron?", <><b>{n.cantidad}</b> clientes nuevos facturaron <b>{pesos(n.neto)}</b>; <b>{n.pauta}</b> llegaron por pauta ({pesos(n.netoPauta)}).</>],
            ] as [string, string, ReactNode][]).map(([num_, q, a]) => (
              <div key={num_} className="flex gap-4 border-b pb-3" style={{ borderColor: LINEA }}>
                <span className="text-[26px] font-light leading-none" style={{ color: VERDE, fontFamily: LORA }}>{num_}</span>
                <div><p className="text-[12.5px] font-bold">{q}</p><p className="mt-0.5 text-[12px] leading-snug" style={{ color: TINTA }}>{a}</p></div>
              </div>
            ))}
          </div>
          <p className="mt-6 text-[9.5px] leading-snug" style={{ color: GRIS }}>La semana de BACOLI va de martes a lunes. Cuenta lo mismo que la pestaña SEMANA de Pedidos: todos los pedidos con día asignado (los entregados a su valor real y los por entregar a lo pedido), sin cancelados. Importe final de cada pedido (con IVA en los de factura). Cada hoja explica cómo se mide lo que muestra.</p>
        </section>

        {/* ── 01 CONCENTRACIÓN ── */}
        <Seccion id="concentracion" n="01" kicker="Concentración de ventas" titulo="Cuánto de la facturación se lleva cada cliente" bajada={`Facturación total ${nomPeriodo.toLowerCase()}: ${pesos(c.total)}. Se muestran los 10 clientes más grandes, la tienda online y un renglón final que junta al resto.`}>
          <Lectura
            pasa={<>El cliente más grande es <b>{c.filas[0]?.nombre ?? "—"}</b> y se lleva el <b>{pct(c.top1)}</b> de la facturación. Los 3 primeros suman el <b>{pct(c.top3)}</b>, los 5 primeros el <b>{pct(c.top5)}</b> y los 10 primeros el <b>{pct(c.top10)}</b>. El resto ({c.resto.clientes} clientes) aporta el {pct(c.resto.peso)} y la tienda online el {pct(c.tienda.peso)}.</>}
            importa={<>{c.top10 >= 60 ? "Con más de la mitad de la venta en diez clientes, perder a uno solo se nota en la caja: el negocio depende de pocos." : c.top10 >= 40 ? "La venta está bastante repartida, pero los clientes de arriba pesan: conviene cuidarlos de cerca." : "La venta está repartida entre muchos clientes: perder a uno no mueve la aguja."} La columna “período anterior” muestra si cada cliente pesa más o menos que antes.</>}
            hacer={<>Llamar o visitar con regularidad a los de arriba de la lista, y revisar si algún cliente grande bajó su peso: ahí está el riesgo.</>}
          />
          <Nota titulo="Cómo se mide">Cada cliente se agrupa con todas sus sucursales. “% del total” es lo que facturó {este} dividido por la facturación total (mayoristas más tienda). “% acumulado” suma de arriba hacia abajo. Se cuenta como en la hoja SEMANA: pedidos con día asignado, entregados o por entregar.</Nota>
          <div className="grid gap-2 border-b-2 px-1 pb-1 text-[8.5px] font-bold uppercase tracking-[0.12em]" style={{ gridTemplateColumns: "0.3fr 2.4fr 1.3fr 0.9fr 0.9fr 1fr", color: GRIS, borderColor: TINTA }}>
            <span>#</span><span>Cliente (vendedor)</span><span className="text-right">Facturación</span><span className="text-right">% del total</span><span className="text-right">% acumulado</span><span className="text-right">{el === "la" ? "Semana" : "Mes"} anterior</span>
          </div>
          {c.filas.map((f, i) => (
            <div key={f.nombre + i} className="grid items-center gap-2 border-b px-1 py-2" style={{ gridTemplateColumns: "0.3fr 2.4fr 1.3fr 0.9fr 0.9fr 1fr", borderColor: LINEA }}>
              <span style={{ color: GRIS }}>{i + 1}</span>
              <span className="min-w-0 truncate"><b>{f.nombre}</b> <span style={{ color: GRIS }}>({f.vendedor})</span></span>
              <span className="text-right tabular-nums">{pesos(f.neto)}</span>
              <span className="text-right font-bold tabular-nums">{pct(f.peso)}</span>
              <span className="text-right tabular-nums" style={{ color: GRIS }}>{pct(f.acum)}</span>
              <span className="text-right tabular-nums" style={{ color: GRIS }}>{pct(f.pesoAntes)}</span>
            </div>
          ))}
          <div className="grid items-center gap-2 border-b px-1 py-2" style={{ gridTemplateColumns: "0.3fr 2.4fr 1.3fr 0.9fr 0.9fr 1fr", borderColor: LINEA, background: CREMA }}>
            <span /><span><b>Tienda online</b> <span style={{ color: GRIS }}>(minoristas)</span></span><span className="text-right tabular-nums">{pesos(c.tienda.neto)}</span><span className="text-right font-bold tabular-nums">{pct(c.tienda.peso)}</span><span /><span className="text-right tabular-nums" style={{ color: GRIS }}>{pct(c.tienda.pesoAntes)}</span>
          </div>
          <div className="grid items-center gap-2 border-b px-1 py-2" style={{ gridTemplateColumns: "0.3fr 2.4fr 1.3fr 0.9fr 0.9fr 1fr", borderColor: LINEA, background: CREMA }}>
            <span /><span><b>Resto de los clientes</b> <span style={{ color: GRIS }}>({c.resto.clientes})</span></span><span className="text-right tabular-nums">{pesos(c.resto.neto)}</span><span className="text-right font-bold tabular-nums">{pct(c.resto.peso)}</span><span /><span className="text-right tabular-nums" style={{ color: GRIS }}>{pct(c.resto.pesoAntes)}</span>
          </div>
          <div className="grid items-center gap-2 border-t-2 px-1 py-2 font-bold" style={{ gridTemplateColumns: "0.3fr 2.4fr 1.3fr 0.9fr 0.9fr 1fr", borderColor: TINTA }}>
            <span /><span>Total</span><span className="text-right tabular-nums">{pesos(c.total)}</span><span className="text-right tabular-nums">100%</span><span /><span />
          </div>
        </Seccion>

        {/* ── 02 DEJARON / VOLVIERON ── */}
        <Seccion id="dejaron" n="02" kicker="Quién dejó de pedir y quién volvió" titulo="Clientes que dejaron de pedir y clientes que volvieron" bajada={`Comparación de ${nomPeriodo.toLowerCase()} con ${queMeses}.`}>
          <Lectura
            pasa={<><b>{r.dejaron.length}</b> clientes pidieron en {queMeses} y {este} no pidieron nada. De ellos, <b>{fuera.length}</b> ya están fuera de su ritmo habitual{fuera.length ? <> (≈ {millones(plataFuera)} que suelen comprar por {unidad})</> : null}. Por el otro lado, <b>{r.volvieron.length}</b> clientes volvieron a pedir después de una pausa.</>}
            importa={<>No todo el que no pidió se fue: un cliente que pide cada 15 días no “dejó” de pedir por faltar una semana. Por eso cada uno se compara con su <b>propio ritmo</b>. Los que están “fuera de ritmo” son los que justifican un llamado; los que volvieron muestran que las pausas también se revierten.</>}
            hacer={<>{fuera.length ? <>Llamar primero a los de la lista “fuera de ritmo”, empezando por los de más plata ({fuera.slice(0, 3).map((d) => d.nombre).join(", ")}). </> : null}Preguntar qué pasó antes de ofrecer algo, y agradecer a los que volvieron.</>}
          />
          <Nota titulo="Cómo se mide">
            <b>Dejaron de pedir:</b> compraron en al menos un {unidad} de {queMeses}, no compraron {este}, no tienen un pedido en camino y siguen activos. <b>Fuera de ritmo:</b> llevan más de 1,5 veces su intervalo habitual sin pedir (el intervalo es la mediana de días entre sus entregas); si no hay historia suficiente, más de {modo === "semana" ? "14" : "30"} días. <b>Volvieron:</b> compraron {este}, no habían comprado en los 2 {modo === "semana" ? "semanas" : "meses"} anteriores y tenían entregas más viejas (no son nuevos).
          </Nota>
          <SubTitulo>Dejaron de pedir ({r.dejaron.length})</SubTitulo>
          <div className="grid gap-2 border-b-2 px-1 pb-1 text-[8.5px] font-bold uppercase tracking-[0.12em]" style={{ gridTemplateColumns: "2fr 1.1fr 1.1fr 1.1fr 1fr", color: GRIS, borderColor: TINTA }}>
            <span>Cliente</span><span>Último pedido</span><span>Su ritmo</span><span className="text-right">Compra habitual</span><span className="text-right">Estado</span>
          </div>
          {r.dejaron.length === 0 && <p className="border-b px-1 py-2 italic" style={{ color: GRIS, borderColor: LINEA }}>Todos los que pedían siguen pidiendo.</p>}
          {r.dejaron.slice(0, 14).map((d) => (
            <div key={d.id} className="grid break-inside-avoid items-center gap-2 border-b px-1 py-1.5" style={{ gridTemplateColumns: "2fr 1.1fr 1.1fr 1.1fr 1fr", borderColor: LINEA }}>
              <div className="min-w-0"><p className="truncate font-bold">{d.nombre}</p><p className="truncate text-[9.5px]" style={{ color: GRIS }}>{d.vendedor} · <Tel t={d.telefono} /></p></div>
              <div><p className="tabular-nums">{d.ultima ? larga(d.ultima) : "—"}</p><p className="text-[9.5px]" style={{ color: GRIS }}>hace {num(d.sinEntrega)} días</p></div>
              <p className="text-[10.5px]">{d.ritmo !== null ? <>cada <b>{num(d.ritmo, d.ritmo < 10 ? 1 : 0)} días</b></> : <span style={{ color: GRIS }}>sin dato</span>}</p>
              <p className="text-right tabular-nums">{pesos(d.habitual)}<span className="block text-[9px]" style={{ color: GRIS }}>por {unidad} · {d.veces} de {r.nProm}</span></p>
              <p className="text-right text-[10px] font-bold" style={{ color: d.fueraDeRitmo ? ROJO : GRIS }}>{d.fueraDeRitmo ? "Fuera de ritmo" : "Dentro de su ritmo"}</p>
            </div>
          ))}
          {r.dejaron.length > 14 && <p className="mt-1 text-[9.5px]" style={{ color: GRIS }}>Se muestran los 14 primeros (fuera de ritmo y de más plata primero) de {r.dejaron.length}.</p>}

          <SubTitulo>Volvieron a pedir ({r.volvieron.length})</SubTitulo>
          <Tabla cols="2.2fr 1.2fr 1fr 1.2fr" cabecera={["Cliente (vendedor)", `Compró ${este}`, "Pausa", "Último pedido antes"]} vacio="Ningún cliente volvió después de una pausa."
            filas={r.volvieron.slice(0, 10).map((v) => [<>{v.nombre} <span className="font-normal" style={{ color: GRIS }}>({v.vendedor})</span></>, pesos(v.neto), `${num(v.pausa)} días`, larga(v.ultimaAntes)])} />
          {r.volvieron.length > 10 && <p className="mt-1 text-[9.5px]" style={{ color: GRIS }}>Se muestran los 10 de más plata de {r.volvieron.length}.</p>}
        </Seccion>

        {/* ── 03 MENOS / MÁS ── */}
        <Seccion id="menos" n="03" kicker="Quién pide menos y quién pide más" titulo="Clientes que piden menos y clientes que piden más" bajada="Clientes que sí pidieron, comparados con lo que suelen pedir.">
          <Lectura
            pasa={<>Entre los clientes que pidieron {este}, <b>{r.menos.length}</b> pidieron bastante menos de lo habitual ({millones(sumMenos)} en conjunto), <b>{r.mas.length}</b> bastante más (+{millones(sumMas)}) y <b>{r.parejos}</b> estuvieron parejos. El balance entre los que bajaron y los que subieron es de <b style={{ color: sumMenos + sumMas >= 0 ? VERDE : ROJO }}>{sumMenos + sumMas >= 0 ? "+" : ""}{millones(sumMenos + sumMas)}</b>.</>}
            importa={<>Un cliente que sigue pidiendo pero cada vez menos es la señal más temprana de que se está yendo (o de que le compra a otro). Mirar si bajaron las <b>unidades</b> o solo la plata: si bajan las unidades, piden menos producto; si las unidades se mantienen y baja la plata, cambió el precio o la mezcla de productos.</>}
            hacer={<>Llamar a los de “piden menos” de mayor diferencia y preguntar si les cuesta vender o si compran a otro. Con los de “piden más”, aprovechar para ofrecerles productos nuevos o sostener el abastecimiento.</>}
          />
          <Nota titulo="Cómo se mide">
            Se compara lo que el cliente compró {este} con <b>lo que suele comprar cuando compra</b>: el promedio de {queMeses} en los que sí pidió (no se cuentan los períodos en que no pidió, para no confundir con los que dejaron de pedir). <b>Piden menos</b> = 20% o más por debajo de lo habitual y una diferencia de al menos {pesos(r.minDif)}. <b>Piden más</b> = 20% o más por encima, con la misma diferencia mínima. Los clientes nuevos y los que volvieron no entran acá.
          </Nota>
          {([["Piden menos", r.menos, ROJO], ["Piden más", r.mas, VERDE]] as const).map(([t, lista, col]) => (
            <div key={t}>
              <SubTitulo>{t} ({lista.length})</SubTitulo>
              <div className="grid gap-2 border-b-2 px-1 pb-1 text-[8.5px] font-bold uppercase tracking-[0.12em]" style={{ gridTemplateColumns: "2.2fr 1.1fr 1.1fr 1.1fr 0.8fr 1.2fr", color: GRIS, borderColor: TINTA }}>
                <span>Cliente (vendedor)</span><span className="text-right">{este[0].toUpperCase() + este.slice(1)}</span><span className="text-right">Lo habitual</span><span className="text-right">Diferencia</span><span className="text-right">%</span><span className="text-right">Unidades (ahora / hab.)</span>
              </div>
              {lista.length === 0 && <p className="border-b px-1 py-2 italic" style={{ color: GRIS, borderColor: LINEA }}>Ninguno con una diferencia importante.</p>}
              {lista.slice(0, 10).map((m) => (
                <div key={m.id} className="grid break-inside-avoid items-center gap-2 border-b px-1 py-1.5" style={{ gridTemplateColumns: "2.2fr 1.1fr 1.1fr 1.1fr 0.8fr 1.2fr", borderColor: LINEA }}>
                  <p className="min-w-0 truncate"><b>{m.nombre}</b> <span style={{ color: GRIS }}>({m.vendedor})</span></p>
                  <p className="text-right tabular-nums">{pesos(m.ahora)}</p>
                  <p className="text-right tabular-nums" style={{ color: GRIS }}>{pesos(m.habitual)}</p>
                  <p className="text-right font-bold tabular-nums" style={{ color: col }}>{m.ahora - m.habitual > 0 ? "+" : ""}{pesos(m.ahora - m.habitual)}</p>
                  <p className="text-right tabular-nums" style={{ color: col }}>{m.cambio > 0 ? "+" : ""}{num(m.cambio, 0)}%</p>
                  <p className="text-right text-[10.5px] tabular-nums">{num(m.uniAhora)} / <span style={{ color: GRIS }}>{num(m.uniHabitual)}</span></p>
                </div>
              ))}
              {lista.length > 10 && <p className="mt-1 text-[9.5px]" style={{ color: GRIS }}>Se muestran los 10 de mayor diferencia de {lista.length}.</p>}
            </div>
          ))}
        </Seccion>

        {/* ── 04 POR QUÉ ── */}
        <Seccion id="porque" n="04" kicker="Qué pasó" titulo={`Por qué ${el} ${unidad} fue ${mala ? "mala" : buena ? "buena" : "así"}`} bajada={`${nomPeriodo}: se explica la diferencia de facturación contra ${el} ${unidad} anterior, cliente por cliente.`}>
          <Lectura
            pasa={<>Los pedidos suman <b>{pesos(A.neto)}</b>, {vsProm !== null ? <>{pct(Math.abs(vsProm))} {vsProm >= 0 ? "por encima" : "por debajo"} del promedio de {queMeses}</> : "sin promedio para comparar"}{vsPrev !== null ? <> y {pct(Math.abs(vsPrev))} {vsPrev >= 0 ? "más" : "menos"} que {el} {unidad} anterior ({pesos(Math.abs(A.neto - Q.neto))} {A.neto >= Q.neto ? "más" : "menos"})</> : null}.{peor && peor.monto < 0 ? <> Lo que más restó fue <b>{peor.titulo.toLowerCase()}</b> ({millones(peor.monto)}{peor.clientes ? `, ${peor.clientes} clientes` : ""}).</> : null}{mejor && mejor.monto > 0 ? <> Lo que más sumó fue <b>{mejor.titulo.toLowerCase()}</b> (+{millones(mejor.monto)}).</> : null}{peorDia && peorDia.a - peorDia.b < 0 ? <> El tramo más flojo fue <b>{peorDia.nombre}</b> ({millones(peorDia.a - peorDia.b)} bajo lo normal).</> : null}</>}
            importa={<>Una caída puede venir de tres lugares muy distintos: clientes que se fueron o se atrasaron (se arregla llamando), clientes que piden menos (se arregla entendiendo por qué) o problemas propios, como entregas que fallaron (se arregla en la operación). La tabla de abajo separa cada uno y suma exactamente la diferencia.</>}
            hacer={<>{mala ? "Empezar por el renglón que más restó y ver su detalle en las hojas 02 y 03; revisar después las entregas fallidas." : "Sostener lo que funcionó y mirar igual las hojas 02 y 03: una buena semana puede esconder clientes que se enfrían."}</>}
          />
          {hay ? (<>
          <div className="mb-3 flex items-end justify-between px-4 py-3" style={{ background: "#FBF8F1", border: `1px solid ${LINEA}` }}>
            <div><p className="text-[9px] font-bold uppercase tracking-wider" style={{ color: GRIS }}>{el === "la" ? "Semana" : "Mes"} anterior</p><p className="text-[20px] font-semibold tabular-nums" style={{ fontFamily: LORA }}>{pesos(Q.neto)}</p></div>
            <p className="pb-1 text-[16px]" style={{ color: GRIS }}>→</p>
            <div className="text-right"><p className="text-[9px] font-bold uppercase tracking-wider" style={{ color: GRIS }}>{este[0].toUpperCase() + este.slice(1)}</p><p className="text-[20px] font-semibold tabular-nums" style={{ fontFamily: LORA }}>{pesos(A.neto)}</p></div>
          </div>
          <div className="grid gap-3 border-b-2 px-1 pb-1 text-[8.5px] font-bold uppercase tracking-[0.12em]" style={{ gridTemplateColumns: "1.7fr 2.3fr 0.6fr 1.1fr", color: GRIS, borderColor: TINTA }}>
            <span>Concepto</span><span>Qué significa</span><span className="text-right">Clientes</span><span className="text-right">Efecto</span>
          </div>
          {r.puente.map((p) => (
            <div key={p.clave} className="grid items-center gap-3 border-b px-1 py-2" style={{ gridTemplateColumns: "1.7fr 2.3fr 0.6fr 1.1fr", borderColor: LINEA }}>
              <p className="font-semibold">{p.titulo}</p><p className="text-[10px] leading-snug" style={{ color: GRIS }}>{p.explica}</p>
              <p className="text-right tabular-nums">{p.clientes || "—"}</p>
              <p className="text-right font-bold tabular-nums" style={{ color: p.monto < 0 ? ROJO : p.monto > 0 ? VERDE : GRIS }}>{p.monto > 0 ? "+" : ""}{pesos(p.monto)}</p>
            </div>
          ))}
          <div className="grid items-center gap-3 border-t-2 px-1 py-2 font-bold" style={{ gridTemplateColumns: "1.7fr 2.3fr 0.6fr 1.1fr", borderColor: TINTA }}>
            <span>Diferencia total</span><span /><span /><span className="text-right tabular-nums" style={{ color: A.neto - Q.neto < 0 ? ROJO : VERDE }}>{A.neto - Q.neto > 0 ? "+" : ""}{pesos(A.neto - Q.neto)}</span>
          </div>

          </>) : <Nota titulo="Todavía no se puede explicar la diferencia">No hay {modo === "semana" ? "una semana anterior completa" : "un mes anterior completo"} contra el cual comparar, así que no se puede separar qué clientes sumaron o restaron. Aparece apenas haya uno.</Nota>}

          <SubTitulo>Los números clave contra {el} {unidad} anterior y el promedio</SubTitulo>
          <Tabla cols="1.8fr 1fr 1fr 0.8fr 1fr 0.8fr" cabecera={["", este[0].toUpperCase() + este.slice(1), "Anterior", "Cambio", hay ? `Prom. ${r.nProm}` : "Prom.", "Cambio"]}
            filas={cuadro.map((k) => [<>{k.t} <span className="font-normal text-[9px]" style={{ color: GRIS }}>· {k.ayuda}</span></>, <b key="a">{k.f(k.a)}</b>, k.f(k.q), <Var key="v1" a={k.a} b={k.q} />, k.f(k.p), <Var key="v2" a={k.a} b={k.p} />])} />

          <SubTitulo>{modo === "semana" ? "Día por día, contra el mismo día de las 4 semanas anteriores" : "Semana por semana, contra el promedio de las 4 semanas anteriores"}</SubTitulo>
          <Tabla cols="1.5fr 0.7fr 1.1fr 1.1fr 0.9fr" cabecera={[modo === "semana" ? "Día" : "Semana", "Entregas", "Facturó", "Lo normal", "Cambio"]}
            filas={r.desglose.map((d) => [<>{d.nombre} <span className="font-normal text-[9px]" style={{ color: GRIS }}>{d.sub}</span></>, num(d.pedidos), <b key="a">{pesos(d.a)}</b>, pesos(d.b), <Var key="v" a={d.a} b={d.b} />])} />

          <SubTitulo>Lo que se nos escapó</SubTitulo>
          <p className="text-[11px] leading-snug">Entregas fallidas: <b>{num(r.fallas.fallidas.a)}</b> (promedio {num(r.fallas.fallidas.prom, 1)}). Pedidos cancelados: <b>{num(r.fallas.canceladas.a)}</b> (promedio {num(r.fallas.canceladas.prom, 1)}).{r.fallas.motivos.length ? <> Motivos de falla más repetidos: {r.fallas.motivos.map((m) => `“${m.motivo}” (${m.n})`).join(", ")}.</> : <> No se registraron motivos de falla.</>}</p>
        </Seccion>

        {/* ── 05 NUEVOS ── */}
        <Seccion id="nuevos" n="05" kicker="Clientes nuevos y pauta" titulo="Cuántos clientes nuevos entraron y cuánto facturaron" bajada={`${nomPeriodo}. Cliente nuevo = su primera entrega fue ${el} ${unidad}.`}>
          <Lectura
            pasa={<>Entraron <b>{n.cantidad}</b> clientes nuevos (antes {n.antesCantidad}), que facturaron <b>{pesos(n.neto)}</b> ({c.total ? pct((n.neto / c.total) * 100) : "0%"} de la facturación total). De ellos, <b>{n.pauta}</b> llegaron por pauta y facturaron <b>{pesos(n.netoPauta)}</b>. Además se cargaron <b>{n.altas}</b> clientes en el sistema ({n.altasPauta} de pauta), de los cuales <b>{n.altasSinCompra}</b> todavía no compraron.</>}
            importa={<>Un cliente nuevo que compra una vez no es todavía un cliente: lo que importa es si repite. Y la pauta solo se justifica si los clientes que trae compran y vuelven; por eso conviene separar cuántos y cuánto vienen de ahí.</>}
            hacer={<>Preguntarles a los nuevos cómo les fue dentro de dos semanas. Llamar a los que se cargaron y no compraron (altas sin compra) antes de que se enfríen. Seguir qué porcentaje de los de pauta repite.</>}
          />
          <div className="mb-5 grid grid-cols-4 border-y" style={{ borderColor: LINEA }}>
            {[
              { t: "Clientes nuevos", v: num(n.cantidad), a: n.cantidad, b: n.antesCantidad, p: num(n.antesCantidad) },
              { t: "Facturaron", v: millones(n.neto), a: n.neto, b: n.antesNeto, p: millones(n.antesNeto) },
              { t: "Por pauta", v: num(n.pauta), a: 0, b: 0, p: "" },
              { t: "Facturaron (pauta)", v: millones(n.netoPauta), a: 0, b: 0, p: "" },
            ].map((k, i) => (
              <div key={k.t} className={`px-4 py-4 ${i ? "border-l" : ""}`} style={{ borderColor: LINEA }}>
                <p className="text-[9px] font-bold uppercase tracking-[0.15em]" style={{ color: GRIS }}>{k.t}</p>
                <p className="mt-1 text-[26px] font-semibold leading-none tabular-nums" style={{ fontFamily: LORA }}>{k.v}</p>
                {k.p ? <><p className="mt-2 text-[10px]" style={{ color: GRIS }}>{el} {unidad} anterior: {k.p}</p><p className="mt-1"><Var a={k.a} b={k.b} /></p></> : null}
              </div>
            ))}
          </div>
          <Nota titulo="Cómo se mide">“Nuevo” = su primera entrega histórica cae {el === "la" ? "en la" : "en el"} {unidad}. “Por pauta” = el cliente está marcado “De pauta” en su ficha. Los clientes que ya existían y no tienen la marca cuentan como “sin pauta”. “Altas” son los clientes cargados en el sistema {el === "la" ? "esa" : "ese"} {unidad}, hayan comprado o no.</Nota>
          <SubTitulo>Clientes nuevos ({r.nuevos.length})</SubTitulo>
          <Tabla cols="2.4fr 1.2fr 0.9fr 1.2fr 1.1fr" cabecera={["Cliente", "Vendedor", "Pauta", "Primera entrega", "Facturó"]} vacio={`No entró ningún cliente nuevo ${este}.`}
            filas={r.nuevos.slice(0, 20).map((x) => [x.nombre, x.vendedor, x.pauta ? <b key="p" style={{ color: VERDE }}>Sí</b> : "No", x.primera ? larga(x.primera) : "—", pesos(x.neto)])} />
          {r.nuevos.length > 20 && <p className="mt-1 text-[9.5px]" style={{ color: GRIS }}>Se muestran los 20 de más facturación de {r.nuevos.length}.</p>}
          <p className="mt-10 border-t pt-2 text-center text-[9px]" style={{ color: GRIS, borderColor: LINEA }}>BACOLI Gestión · Reporte {modo === "semana" ? "semanal" : "mensual"} de clientes · {larga(r.hoy)} · Desarrollado por IVÁN DÍAZ CRUPI</p>
        </Seccion>
      </div>
    </div>
  );
}

export function metadataReporte(modo: Modo) {
  const [a, m, d] = hoy().split("-");
  return { title: `REPORTE-${modo === "semana" ? "SEMANAL" : "MENSUAL"}-${d}${m}${a}` };
}
