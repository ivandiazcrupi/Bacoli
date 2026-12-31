import Link from "next/link";
import type { ReactNode } from "react";
import { esGerente } from "@/lib/claveVendedores";
import { hoy } from "@/lib/fechas";
import { anteriorRef, nombrePeriodo, normalizarRef, reportePeriodo, siguienteRef, type Modo } from "@/lib/reporte-periodo";
import type { Totales } from "@/lib/reporte-comercial";
import { exigirOficina } from "@/lib/session";
import { enlaceWhatsApp } from "@/lib/telefonos";
import { NombreDelPdf } from "../../cuentas/[id]/estado/NombreDelPdf";
import { BarraImpresion } from "../../pedidos/remito/BarraImpresion";
import { INTER, LORA, Lectura, Accion, Barras, Divergente, Etiquetas, GRIS, LINEA, PAPEL, ROJO, Seccion, SubTitulo, Tabla, TINTA, VERDE, Var, larga, millones, num, pesos, variacion } from "../ui";

export function generateMetadata() {
  const [a, m, d] = hoy().split("-");
  return { title: `REPORTE-SEMANAL-${d}${m}${a}` };
}

type Metrica = { t: string; k: keyof Totales; fmt: "pesos" | "num" | "dec"; ayuda: string };
const METRICAS: Metrica[] = [
  { t: "Facturación", k: "neto", fmt: "pesos", ayuda: "importe final entregado" },
  { t: "Entregas", k: "pedidos", fmt: "num", ayuda: "pedidos entregados" },
  { t: "Unidades", k: "uni", fmt: "num", ayuda: "pizzas y focaccias" },
  { t: "Clientes que pidieron", k: "clientes", fmt: "num", ayuda: "mayoristas distintos" },
  { t: "Entregas por cliente", k: "pedidosPorCliente", fmt: "dec", ayuda: "cuántas veces recibió cada uno" },
  { t: "Ticket por entrega", k: "ticket", fmt: "pesos", ayuda: "pesos por entrega" },
  { t: "Unidades por entrega", k: "uniPorPedido", fmt: "dec", ayuda: "tamaño del pedido" },
  { t: "Pesos por unidad", k: "precioUni", fmt: "pesos", ayuda: "precio promedio" },
];
const fmt = (m: Metrica, v: number) => (m.fmt === "pesos" ? (m.k === "neto" ? millones(v) : pesos(v)) : m.fmt === "dec" ? num(v, 1) : num(v));
const COLS = "2fr 1fr 1fr 0.85fr 1fr 0.85fr 1fr";

export default async function ReportePeriodo({ searchParams }: { searchParams: Promise<{ modo?: string; ref?: string; orden?: string }> }) {
  await exigirOficina();
  if (!(await esGerente())) {
    return <p className="mx-auto mt-20 max-w-md rounded-lg border border-stone-300 bg-white px-5 py-6 text-center text-stone-600">Este apartado lo ven solamente los gerentes. <Link href="/" className="font-semibold underline">Volver</Link></p>;
  }
  const sp = await searchParams;
  const modo: Modo = sp.modo === "mes" ? "mes" : "semana";
  const ref = normalizarRef(modo, sp.ref);
  const orden = sp.orden === "cambio" ? "cambio" : sp.orden === "nombre" ? "nombre" : "facturacion";
  const r = await reportePeriodo(modo, ref);
  const { actual: A, previo: P, prom4, promK, clientes: c, fallas } = r;
  const unidad = modo === "semana" ? "semana" : "mes";
  const Unidad = modo === "semana" ? "Semana" : "Mes";
  const nom = nombrePeriodo(modo, ref);
  const [aa, mm, dd] = r.hoy.split("-");
  const esActual = r.base.ini <= r.hoy && r.hoy <= r.base.fin;

  const vsProm = variacion(A.neto, prom4.neto), vsPrev = variacion(A.neto, P.neto);
  const alta = vsProm !== null && vsProm >= 3, baja = vsProm !== null && vsProm <= -3;
  const titular = `${modo === "semana" ? "Una semana" : "Un mes"} ${alta ? "por encima del promedio" : baja ? "por debajo del promedio" : "en línea con el promedio"}`;
  const colorT = alta ? VERDE : baja ? ROJO : TINTA;
  const total = r.serie.length;
  const ordinal = r.posicion === 1 ? `la mejor ${unidad}` : `la ${r.posicion}ª mejor ${unidad}`;


  // ── Lecturas escritas ──
  const mejorDia = [...r.desglose].sort((x, y) => y.a - y.b - (x.a - x.b))[0];
  const peorDia = [...r.desglose].sort((x, y) => x.a - x.b - (y.a - y.b))[0];
  const zPeor = [...r.zonas].sort((x, y) => x.a - x.prom - (y.a - y.prom))[0];
  const zMejor = [...r.zonas].sort((x, y) => y.a - y.prom - (x.a - x.prom))[0];
  const vPeor = [...r.vendedores].sort((x, y) => x.a - x.prom - (y.a - y.prom))[0];
  const topS = c.todos[0];

  const acciones: { n: string; t: ReactNode; rojo?: boolean }[] = [];
  if (c.faltaron.length) acciones.push({ n: String(c.faltaron.length), rojo: true, t: <><b>Llamar a los clientes que suelen pedir y esta {unidad} no pidieron</b> (≈ {millones(c.plataFaltante)} por {unidad} que no entró). Empezar por {c.faltaron.slice(0, 3).map((f) => f.nombre).join(", ")}.</> });
  if (c.bajan.length) acciones.push({ n: String(c.bajan.length), rojo: true, t: <><b>Preguntarle a los que pidieron bastante menos de lo habitual:</b> {c.bajan.slice(0, 3).map((f) => f.nombre).join(", ")}.</> });
  if (fallas.fallidas.a > Math.max(1, fallas.fallidas.prom)) acciones.push({ n: String(fallas.fallidas.a), rojo: true, t: <><b>Entregas fallidas por encima de lo normal</b> (promedio {num(fallas.fallidas.prom, 1)}){fallas.motivos[0] ? <>: el motivo más repetido fue “{fallas.motivos[0].motivo}”</> : null}.</> });
  if (c.nuevos.length) acciones.push({ n: String(c.nuevos.length), t: <><b>Cuidar a los clientes nuevos</b> y preguntarles cómo les fue: {c.nuevos.slice(0, 3).map((f) => f.nombre).join(", ")}.</> });
  if (c.suben.length) acciones.push({ n: String(c.suben.length), t: <><b>Agradecer y sostener a los que pidieron más</b> que de costumbre: {c.suben.slice(0, 3).map((f) => f.nombre).join(", ")}.</> });

  const link = (m: Modo, rf: string, o = orden) => `/reportes/semanal?modo=${m}&ref=${rf}${o !== "facturacion" ? `&orden=${o}` : ""}`;
  const filasClientes = [...c.todos].sort(orden === "nombre" ? (x, y) => x.nombre.localeCompare(y.nombre, "es") : orden === "cambio" ? (x, y) => (y.cambio ?? -999) - (x.cambio ?? -999) : () => 0);
  let acum = 0;
  const ETQ = { nuevo: ["Nuevo", VERDE], crece: ["Crece", VERDE], estable: ["Estable", GRIS], baja: ["Baja", ROJO], no: ["No pidió", ROJO] } as const;
  const hoyRef = normalizarRef(modo, undefined);

  return (
    <div className="min-h-screen print:bg-white" style={{ background: "#ebe7da" }}>
      <NombreDelPdf nombre={`REPORTE-${modo === "semana" ? "SEMANAL" : "MENSUAL"}-${dd}${mm}${aa}`} />
      <style>{"@page { size: A4; margin: 12mm } @media print { html { font-size: 13px !important } body { background: #fff !important; padding-bottom: 0 !important } } * { -webkit-print-color-adjust: exact; print-color-adjust: exact }"}</style>
      <BarraImpresion volver="/reportes" />
      <div className="sticky top-0 z-10 border-b bg-white/95 px-3 py-2 backdrop-blur print:hidden" style={{ borderColor: LINEA }}>
        <div className="mx-auto flex max-w-[210mm] flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1">
            <Link href={link("semana", normalizarRef("semana", undefined))} className={`rounded-full px-3 py-1 font-semibold ${modo === "semana" ? "bg-stone-900 text-white" : "bg-stone-100 text-stone-700 hover:bg-stone-200"}`}>Por semana</Link>
            <Link href={link("mes", normalizarRef("mes", undefined))} className={`rounded-full px-3 py-1 font-semibold ${modo === "mes" ? "bg-stone-900 text-white" : "bg-stone-100 text-stone-700 hover:bg-stone-200"}`}>Por mes</Link>
          </div>
          <div className="flex items-center gap-1">
            <Link href={link(modo, anteriorRef(modo, ref))} className="rounded-full bg-stone-100 px-3 py-1 font-semibold hover:bg-stone-200">← {modo === "semana" ? "Semana anterior" : "Mes anterior"}</Link>
            {ref !== hoyRef && <Link href={link(modo, hoyRef)} className="rounded-full bg-stone-100 px-3 py-1 font-semibold hover:bg-stone-200">{modo === "semana" ? "Esta semana" : "Este mes"}</Link>}
            {siguienteRef(modo, ref) <= hoyRef && <Link href={link(modo, siguienteRef(modo, ref))} className="rounded-full bg-stone-100 px-3 py-1 font-semibold hover:bg-stone-200">{modo === "semana" ? "Semana siguiente" : "Mes siguiente"} →</Link>}
          </div>
        </div>
      </div>

      <div className="space-y-5 py-5 print:space-y-0 print:py-0">
        <section className="mx-auto w-full max-w-[210mm] bg-white px-[13mm] py-[11mm] shadow-sm print:max-w-none print:p-0 print:shadow-none" style={{ color: TINTA, fontFamily: INTER }}>
          <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: TINTA }}>
            <p className="text-[10px] font-bold uppercase tracking-[0.3em]"><span style={{ color: VERDE }}>BACOLI</span> · Reporte {modo === "semana" ? "semanal" : "mensual"}</p>
            <p className="text-[10px]" style={{ color: GRIS }}>{larga(r.hoy)}</p>
          </div>
          <p className="mt-8 text-[11px] font-bold uppercase tracking-[0.2em]" style={{ color: GRIS }}>{nom}{r.enCurso ? " · en curso" : ""}</p>
          <p className="mt-1 text-[44px] font-semibold leading-[1.05]" style={{ color: colorT, fontFamily: LORA }}>{titular}</p>
          <p className="mt-3 max-w-[160mm] text-[14px] leading-snug">
            Se facturaron <b>{pesos(A.neto)}</b> en {num(A.pedidos)} entregas
            {vsProm !== null && <>: <b style={{ color: vsProm >= 0 ? VERDE : ROJO }}>{vsProm >= 0 ? "+" : "−"}{num(Math.abs(vsProm), 1)}%</b> contra el promedio de {r.nProm4 === 1 ? `la ${unidad}` : `las ${r.nProm4} ${unidad === "semana" ? "semanas" : "meses"}`} anteriores</>}
            {vsPrev !== null && <> y <b style={{ color: vsPrev >= 0 ? VERDE : ROJO }}>{vsPrev >= 0 ? "+" : "−"}{num(Math.abs(vsPrev), 1)}%</b> contra {modo === "semana" ? "la semana" : "el mes"} anterior</>}.
            {" "}Fue {ordinal} de las últimas {total}.
          </p>
          {r.enCurso && <p className="mt-3 inline-block rounded px-3 py-1.5 text-[11px]" style={{ background: "#fdf8e3", border: "1px solid #ecd98a", color: "#6f5a05" }}>El {unidad} todavía no terminó: los anteriores se cuentan <b>hasta el mismo día</b> para comparar parejo.</p>}

          <p className="mb-1 mt-8 text-[10px] font-bold uppercase tracking-[0.2em]" style={{ color: VERDE }}>{Unidad} contra {unidad}s anteriores</p>
          <div className="grid gap-2 border-b-2 px-1 pb-1 text-[8.5px] font-bold uppercase tracking-[0.12em]" style={{ gridTemplateColumns: COLS, color: GRIS, borderColor: TINTA }}>
            <span /><span className="text-right" style={{ color: TINTA }}>Esta</span><span className="text-right">Anterior</span><span className="text-right">Cambio</span><span className="text-right">Prom. {r.nProm4}</span><span className="text-right">Cambio</span><span className="text-right">Prom. {r.K}</span>
          </div>
          {METRICAS.map((m) => (
            <div key={m.t} className="grid items-center gap-2 border-b px-1 py-2" style={{ gridTemplateColumns: COLS, borderColor: LINEA }}>
              <div><p className="font-semibold">{m.t}</p><p className="text-[9px]" style={{ color: GRIS }}>{m.ayuda}</p></div>
              <span className="text-right text-[14px] font-bold tabular-nums">{fmt(m, A[m.k])}</span>
              <span className="text-right tabular-nums" style={{ color: GRIS }}>{fmt(m, P[m.k])}</span>
              <span className="text-right"><Var a={A[m.k]} b={P[m.k]} /></span>
              <span className="text-right tabular-nums" style={{ color: GRIS }}>{fmt(m, prom4[m.k])}</span>
              <span className="text-right"><Var a={A[m.k]} b={prom4[m.k]} /></span>
              <span className="text-right tabular-nums" style={{ color: GRIS }}>{fmt(m, promK[m.k])}</span>
            </div>
          ))}
          <p className="mt-1 text-[9px]" style={{ color: GRIS }}>“Anterior” es {modo === "semana" ? "la semana" : "el mes"} inmediatamente antes. “Prom. {r.nProm4}” es el promedio de los {r.nProm4} {unidad === "semana" ? "semanas" : "meses"} anteriores y “Prom. {r.K}” el de los {r.K}. La semana va de martes a lunes. Solo cuenta lo entregado.</p>

          <p className="mb-2 mt-8 text-[10px] font-bold uppercase tracking-[0.2em]" style={{ color: VERDE }}>Qué hay que hacer</p>
          <div className="space-y-2">
            {acciones.length === 0 && <p className="italic" style={{ color: GRIS }}>Nada raro: los clientes siguen su costumbre.</p>}
            {acciones.map((a, i) => (
              <div key={i} className="flex items-start gap-3 border-b pb-2" style={{ borderColor: LINEA }}>
                <span className="flex h-7 min-w-9 items-center justify-center rounded-full px-2 text-[12px] font-bold text-white" style={{ background: a.rojo ? ROJO : VERDE }}>{a.n}</span>
                <p className="pt-[3px] text-[12px] leading-snug">{a.t}</p>
              </div>
            ))}
          </div>
        </section>

        <Seccion id="evolucion" n="01" kicker="Evolución" titulo={modo === "semana" ? "Día a día y semana a semana" : "Semana a semana y mes a mes"} bajada={modo === "semana" ? "Cada día de la semana contra el promedio de ese mismo día en las 4 semanas anteriores (un martes se compara con martes)." : "Cada semana del mes contra el promedio de las 4 semanas anteriores."} corte>
          <Lectura
            pasa={<>Esta {unidad} se facturaron <b>{pesos(A.neto)}</b>: {vsProm !== null ? <>{num(Math.abs(vsProm), 1)}% {vsProm >= 0 ? "por encima" : "por debajo"} del promedio de las {r.nProm4} anteriores</> : "sin promedio para comparar"}{vsPrev !== null ? <> y {num(Math.abs(vsPrev), 1)}% {vsPrev >= 0 ? "más" : "menos"} que {modo === "semana" ? "la semana" : "el mes"} anterior</> : null}. Entre las últimas {total} fue {ordinal}.{mejorDia && mejorDia.a - mejorDia.b > 0 ? <> El mejor tramo fue <b>{mejorDia.nombre}</b> (+{millones(mejorDia.a - mejorDia.b)} sobre lo normal).</> : null}{peorDia && peorDia.a - peorDia.b < 0 ? <> El más flojo fue <b>{peorDia.nombre}</b> ({millones(peorDia.a - peorDia.b)} bajo lo normal).</> : null}</>}
            importa={<>Una {unidad} suelta puede ser mala suerte; lo que importa es si se repite. Mirar el cuadro de arriba: si la facturación bajó pero los clientes que pidieron no, el problema es el tamaño o la frecuencia del pedido; si bajaron los clientes, se están yendo o espaciando.</>}
            hacer={<>{baja ? "Revisar qué tramo cayó y ver, en la hoja siguiente, qué clientes no pidieron." : "Sostener el ritmo: mirar en la hoja siguiente qué clientes se movieron para no perder los que se atrasan."}</>}
          />
          <Divergente filas={r.desglose.map((d) => ({ nombre: d.nombre, sub: `${d.sub ? d.sub + " · " : ""}${d.pedidos} entregas · ${num(d.uni)} u.`, delta: d.a - d.b, derecha: <><b>{millones(d.a)}</b> <span style={{ color: GRIS }}>vs {millones(d.b)}</span> <Var a={d.a} b={d.b} /></> }))} />
          <p className="mt-1 text-[9.5px]" style={{ color: GRIS }}>La barra muestra cuánto más (verde) o menos (rojo) se facturó que el promedio de referencia.</p>

          <SubTitulo>{modo === "semana" ? "Las últimas 13 semanas" : "Los últimos 7 meses"}</SubTitulo>
          <p className="mb-1 text-[10px] font-bold">Facturación</p>
          <Barras items={r.serie.map((s) => ({ label: s.r.ini, valor: s.t.neto, enCurso: s.r.enCurso }))} fmt={(n) => (n >= 1_000_000 ? `${num(n / 1_000_000, 1)}M` : `${Math.round(n / 1000)}k`)} promedio={promK.neto} />
          <Etiquetas items={r.serie.map((s) => ({ clave: s.r.ini, texto: s.r.etiqueta, enCurso: s.r.enCurso }))} />
          <p className="mb-1 mt-4 text-[10px] font-bold">Clientes que pidieron</p>
          <Barras items={r.serie.map((s) => ({ label: s.r.ini, valor: s.t.clientes, enCurso: s.r.enCurso }))} fmt={(n) => num(n)} promedio={promK.clientes} />
          <Etiquetas items={r.serie.map((s) => ({ clave: s.r.ini, texto: s.r.etiqueta, enCurso: s.r.enCurso }))} />
          <p className="mt-1 text-[9px] italic" style={{ color: GRIS }}>Barra punteada = período en curso (incompleto). Línea roja = promedio de los períodos anteriores.</p>
        </Seccion>

        <Seccion id="clientes" n="02" kicker="Clientes" titulo={`Quién faltó y quién se movió esta ${unidad}`} bajada={`Se compara a cada cliente contra su costumbre: lo que pidió en promedio en las ${r.nProm4} ${unidad === "semana" ? "semanas" : "meses"} anteriores. Pidieron ${num(c.pidieron)} clientes (antes ${num(c.pidieronPrev)}, promedio ${num(c.pidieronProm, 1)}).`} corte>
          <Lectura
            pasa={<>Pidieron <b>{num(c.pidieron)}</b> clientes (antes {num(c.pidieronPrev)}, promedio {num(c.pidieronProm, 1)}). <b>{c.faltaron.length}</b> suelen pedir y esta {unidad} no pidieron (≈ {millones(c.plataFaltante)} que no entró). <b>{c.bajan.length}</b> pidieron bastante menos que lo habitual, <b>{c.suben.length}</b> bastante más y <b>{c.nuevos.length}</b> son nuevos.</>}
            importa={<>Los que faltan son la explicación más directa de una caída, y son los más fáciles de recuperar porque ya nos conocen. Los que piden menos avisan de un problema antes de que se vayan. Los que piden más muestran dónde hay espacio para crecer.</>}
            hacer={<>{c.faltaron.length ? <>Llamar hoy a {c.faltaron.slice(0, 3).map((f) => f.nombre).join(", ")}. </> : null}Preguntar qué pasó antes de ofrecer nada, y anotar la respuesta en la ficha del cliente.</>}
          />
          <SubTitulo>Suelen pedir y no pidieron ({c.faltaron.length})</SubTitulo>
          <p className="mb-1 text-[10px]" style={{ color: GRIS }}>Pidieron en al menos 2 de los {r.nProm4} {unidad === "semana" ? "semanas" : "meses"} anteriores y esta vez nada. Se excluyen los que ya tienen un pedido en camino.</p>
          <div className="grid gap-2 border-b-2 px-1 pb-1 text-[8.5px] font-bold uppercase tracking-[0.12em]" style={{ gridTemplateColumns: "14px 2fr 1.1fr 1.3fr 1fr", color: GRIS, borderColor: TINTA }}>
            <span /><span>Cliente</span><span>Último pedido</span><span>Lo que suele pedir</span><span className="text-right">Plata por {unidad}</span>
          </div>
          {c.faltaron.length === 0 && <p className="border-b px-1 py-2 italic" style={{ color: GRIS, borderColor: LINEA }}>Todos los que suelen pedir, pidieron.</p>}
          {c.faltaron.slice(0, 20).map((f) => {
            const wa = enlaceWhatsApp(f.telefono);
            return (
              <div key={f.id} className="grid break-inside-avoid items-start gap-2 border-b px-1 py-2" style={{ gridTemplateColumns: "14px 2fr 1.1fr 1.3fr 1fr", borderColor: LINEA }}>
                <span className="mt-[2px] h-3 w-3 rounded-[2px] border" style={{ borderColor: GRIS }} />
                <div className="min-w-0"><p className="truncate font-bold">{f.nombre}</p><p className="truncate text-[9.5px]" style={{ color: GRIS }}>{f.vendedor}{f.barrio ? ` · ${f.barrio}` : ""}</p>{f.telefono ? (wa ? <a href={wa} className="text-[10px] font-semibold underline print:no-underline" style={{ color: VERDE }}>{f.telefono}</a> : <span className="text-[10px] font-semibold">{f.telefono}</span>) : <span className="text-[10px] italic" style={{ color: ROJO }}>sin teléfono</span>}</div>
                <div><p className="font-semibold tabular-nums">hace {num(f.sinEntrega)} días</p><p className="text-[9.5px]" style={{ color: GRIS }}>{f.ultima ? larga(f.ultima) : "—"}</p></div>
                <p className="text-[10px] leading-snug">pidió en {f.veces} de {r.nProm4} {unidad === "semana" ? "semanas" : "meses"}<br /><span style={{ color: GRIS }}>≈ {num(f.promUni)} u. por {unidad}</span></p>
                <p className="text-right font-bold tabular-nums">{millones(f.promPeriodo)}</p>
              </div>
            );
          })}
          {c.faltaron.length > 20 && <p className="mt-1 text-[9.5px] italic" style={{ color: GRIS }}>Y {c.faltaron.length - 20} más, de menor valor.</p>}

          <div className="grid grid-cols-2 gap-6">
            <div>
              <SubTitulo>Pidieron mucho menos que su costumbre</SubTitulo>
              <Tabla cols="2fr 1fr 1fr" cabecera={["Cliente", "Ahora", "Habitual"]} filas={c.bajan.map((m) => [m.nombre, <b key="a" style={{ color: ROJO }}>{millones(m.ahora)}</b>, millones(m.habitual)])} vacio="Ninguno." />
            </div>
            <div>
              <SubTitulo>Pidieron mucho más que su costumbre</SubTitulo>
              <Tabla cols="2fr 1fr 1fr" cabecera={["Cliente", "Ahora", "Habitual"]} filas={c.suben.map((m) => [m.nombre, <b key="a" style={{ color: VERDE }}>{millones(m.ahora)}</b>, millones(m.habitual)])} vacio="Ninguno." />
            </div>
          </div>
          <SubTitulo>Clientes nuevos ({c.nuevos.length})</SubTitulo>
          <Tabla cols="2.4fr 1.2fr 1.2fr" cabecera={["Cliente", "Vendedor", "Facturación"]} filas={c.nuevos.slice(0, 10).map((x) => [x.nombre, x.vendedor, pesos(x.neto)])} vacio={`No hubo clientes nuevos esta ${unidad}.`} />
          <Accion titulo="Qué hacer con esto">
            <p>Un cliente que <b>falta una {unidad}</b> puede ser casualidad; si falta <b>dos seguidas</b> ya es una señal. El mejor momento para llamar es ahora: preguntar si le quedó stock, si pasó algo con la entrega o si cambió su demanda. Para un análisis más profundo (ritmo propio de cada cliente) usá el <Link href="/reportes/comercial#llamar" className="font-semibold underline">Reporte comercial</Link>.</p>
          </Accion>
        </Seccion>

        <Seccion id="donde" n="03" kicker="Detalle" titulo="Dónde, qué y qué falló" bajada={`Zona y vendedor (mayoristas): esta ${unidad}, la anterior y el promedio de las ${r.nProm4} anteriores.`} corte>
          <Lectura
            pasa={<>{zPeor && zPeor.a < zPeor.prom ? <>La zona más floja es <b>{zPeor.nombre}</b> ({millones(zPeor.a)} contra un promedio de {millones(zPeor.prom)}). </> : null}{zMejor && zMejor.a > zMejor.prom ? <>La más fuerte es <b>{zMejor.nombre}</b> ({millones(zMejor.a)} contra {millones(zMejor.prom)}). </> : null}{vPeor && vPeor.a < vPeor.prom ? <>Entre los vendedores, <b>{vPeor.nombre}</b> quedó más abajo de su promedio. </> : null}Entregas fallidas: <b>{num(fallas.fallidas.a)}</b> (promedio {num(fallas.fallidas.prom, 1)}); cancelados: <b>{num(fallas.cancelados.a)}</b> (promedio {num(fallas.cancelados.prom, 1)}).{fallas.motivos[0] ? <> Motivo más repetido: “{fallas.motivos[0].motivo}”.</> : null}</>}
            importa={<>Si la baja se concentra en una zona o un vendedor, el problema es de cobertura o seguimiento ahí, no del producto. Las fallas y cancelaciones por encima de lo normal son ventas ya hechas que no se cobraron.</>}
            hacer={<>Hablar con quien atiende la cartera más floja y revisar el motivo de las fallas más repetidas para corregir el proceso.</>}
          />
          <div className="grid grid-cols-2 gap-6">
            <div>
              <SubTitulo>Por zona</SubTitulo>
              <Tabla cols="1.5fr 1fr 1fr 1fr" cabecera={["Zona", "Ahora", "Anterior", "Prom."]} filas={r.zonas.map((z) => [z.nombre, <b key="a">{millones(z.a)}</b>, millones(z.previo), <span key="p" style={{ color: z.a < z.prom * 0.85 ? ROJO : z.a > z.prom * 1.15 ? VERDE : TINTA }}>{millones(z.prom)}</span>])} />
            </div>
            <div>
              <SubTitulo>Por vendedor</SubTitulo>
              <Tabla cols="1.5fr 1fr 1fr 1fr" cabecera={["Vendedor", "Ahora", "Anterior", "Prom."]} filas={r.vendedores.map((z) => [z.nombre, <b key="a">{millones(z.a)}</b>, millones(z.previo), <span key="p" style={{ color: z.a < z.prom * 0.85 ? ROJO : z.a > z.prom * 1.15 ? VERDE : TINTA }}>{millones(z.prom)}</span>])} />
            </div>
          </div>
          <p className="mt-1 text-[9.5px]" style={{ color: GRIS }}>En el promedio: rojo si lo de ahora es 15% menor, verde si es 15% mayor.</p>

          <SubTitulo>Qué se vende (unidades)</SubTitulo>
          <Tabla cols="2fr 1fr 1fr 1fr 1fr" cabecera={["Producto", "Ahora", "Anterior", "Prom.", "Cambio vs prom."]} filas={r.sabores.map((s) => [s.nombre, <b key="a">{num(s.a)}</b>, num(s.previo), num(s.prom), <Var key="v" a={s.a} b={s.prom} />])} />

          <SubTitulo>Lo que se nos escapa</SubTitulo>
          <Tabla cols="2fr 1fr 1fr 1fr" cabecera={["", "Ahora", "Anterior", "Prom."]} filas={[
            ["Entregas fallidas", <b key="a">{num(fallas.fallidas.a)}</b>, num(fallas.fallidas.previo), num(fallas.fallidas.prom, 1)],
            ["Pedidos cancelados", <b key="b">{num(fallas.cancelados.a)}</b>, num(fallas.cancelados.previo), num(fallas.cancelados.prom, 1)],
          ]} />
          {fallas.motivos.length > 0 && <p className="mt-2 text-[10.5px]"><b>Motivos de las fallidas:</b> {fallas.motivos.map((m) => `${m.motivo} (${m.n})`).join(" · ")}</p>}

          <SubTitulo>Los 10 que más compraron</SubTitulo>
          <Tabla cols="0.3fr 2.2fr 1.1fr 1.1fr 0.8fr" cabecera={["#", "Cliente (vendedor)", "Ahora", "Habitual", "% total"]} filas={c.top10.map((x, i) => [num(i + 1), <>{x.nombre} <span className="font-normal" style={{ color: GRIS }}>({x.vendedor})</span></>, pesos(x.neto), x.habitual > 0 ? pesos(x.habitual) : "nuevo", `${num(x.peso, 1)}%`])} vacio="Sin entregas a mayoristas." />
          <p className="mt-1 text-[10px]" style={{ color: GRIS }}>Entre los 10 suman el {num(c.concentracion)}% de lo facturado a mayoristas.</p>
          <p className="mt-10 border-t pt-2 text-center text-[9px]" style={{ color: GRIS, borderColor: LINEA }}>BACOLI Gestión · Reporte {modo === "semana" ? "semanal" : "mensual"} · {nom} · Desarrollado por IVÁN DÍAZ CRUPI</p>
        </Seccion>

        <Seccion id="todos" n="04" kicker="Cartera completa" titulo="Todos los clientes: cómo vienen" bajada={`Cada cliente que pidió esta ${unidad} o suele pedir, contra su promedio de las ${r.nProm4} ${unidad === "semana" ? "semanas" : "meses"} anteriores. “Crece” = 15% o más sobre su promedio; “Baja” = 15% o más debajo. El % es lo que representa de la facturación a mayoristas.`} corte>
          <Lectura
            pasa={<>De la cartera, <b>{c.conteoEstados.crece}</b> clientes crecen, <b>{c.conteoEstados.estable}</b> están estables, <b>{c.conteoEstados.baja}</b> bajan, <b>{c.conteoEstados.no}</b> no pidieron y <b>{c.conteoEstados.nuevo}</b> son nuevos.{topS ? <> El que más pesa es <b>{topS.nombre}</b> ({num(topS.peso, 1)}% de la facturación a mayoristas).</> : null} Los 10 principales concentran el {num(c.concentracion)}%.</>}
            importa={<>Mirar solo el total esconde quién lo mueve. Esta tabla separa a los que sostienen la venta de los que se enfrían, y muestra qué parte del negocio depende de pocos clientes.</>}
            hacer={<>Ordenar por “Cambio” para ver primero a los que más bajaron y llamar a los de mayor peso. Cuidar a los que crecen: son los que más pueden dar.</>}
          />
          <div className="mb-3 grid grid-cols-5 border-y" style={{ borderColor: LINEA }}>
            {([["crece", "Crecen"], ["estable", "Estables"], ["baja", "Bajan"], ["no", "No pidieron"], ["nuevo", "Nuevos"]] as const).map(([k, t], i) => (
              <div key={k} className={`px-3 py-3 ${i ? "border-l" : ""}`} style={{ borderColor: LINEA }}>
                <p className="text-[9px] font-bold uppercase tracking-[0.12em]" style={{ color: GRIS }}>{t}</p>
                <p className="text-[24px] font-bold leading-tight tabular-nums" style={{ color: ETQ[k][1] }}>{c.conteoEstados[k]}</p>
              </div>
            ))}
          </div>
          <div className="mb-2 flex items-center gap-1 text-[10px] print:hidden">
            <span style={{ color: GRIS }}>Ordenar por</span>
            {([["facturacion", "Facturación"], ["cambio", "Cambio"], ["nombre", "Nombre"]] as const).map(([o, t]) => <Link key={o} href={link(modo, ref, o)} className={`rounded-full px-3 py-1 font-semibold ${orden === o ? "bg-stone-900 text-white" : "bg-stone-100 text-stone-700 hover:bg-stone-200"}`}>{t}</Link>)}
          </div>
          <div className="grid gap-2 border-b-2 px-1 pb-1 text-[8.5px] font-bold uppercase tracking-[0.12em]" style={{ gridTemplateColumns: "0.3fr 2.3fr 1fr 1fr 1fr 0.9fr 0.8fr 0.8fr", color: GRIS, borderColor: TINTA }}>
            <span>#</span><span>Cliente</span><span className="text-right">Ahora</span><span className="text-right">Promedio</span><span className="text-right">Cambio</span><span className="text-right">Estado</span><span className="text-right">% total</span><span className="text-right">% acum.</span>
          </div>
          {filasClientes.map((f, i) => {
            acum += f.peso;
            const [t, col] = ETQ[f.estado];
            return (
              <div key={f.id} className="grid break-inside-avoid items-center gap-2 border-b px-1 py-1" style={{ gridTemplateColumns: "0.3fr 2.3fr 1fr 1fr 1fr 0.9fr 0.8fr 0.8fr", borderColor: LINEA }}>
                <span style={{ color: GRIS }}>{i + 1}</span>
                <div className="min-w-0"><p className="truncate font-semibold">{f.nombre}</p><p className="truncate text-[9px]" style={{ color: GRIS }}>{f.vendedor}</p></div>
                <span className="text-right font-semibold tabular-nums">{f.ahora > 0 ? millones(f.ahora) : "—"}</span>
                <span className="text-right tabular-nums" style={{ color: GRIS }}>{f.habitual > 0 ? millones(f.habitual) : "—"}</span>
                <span className="text-right text-[10px] font-bold tabular-nums" style={{ color: f.cambio === null ? GRIS : f.cambio >= 0 ? VERDE : ROJO }}>{f.cambio === null ? "—" : `${f.cambio >= 0 ? "▲" : "▼"} ${num(Math.abs(f.cambio))}%`}</span>
                <span className="text-right text-[10px] font-bold" style={{ color: col }}>{t}</span>
                <span className="text-right tabular-nums">{f.peso > 0 ? `${num(f.peso, 1)}%` : "—"}</span>
                <span className="text-right tabular-nums" style={{ color: GRIS }}>{orden === "facturacion" && f.peso > 0 ? `${num(acum)}%` : ""}</span>
              </div>
            );
          })}
          <p className="mt-2 text-[9.5px] leading-snug" style={{ color: GRIS }}>“% acum.” (ordenado por facturación) suma lo que representan los clientes de arriba: sirve para ver cuántos clientes sostienen la mitad de la facturación. Total a mayoristas: {pesos(c.totalMay)} (promedio {pesos(c.totalHabitual)}).</p>
        </Seccion>
      </div>
    </div>
  );
}
