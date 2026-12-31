import Link from "next/link";
import type { ReactNode } from "react";
import { esGerente } from "@/lib/claveVendedores";
import { hoy } from "@/lib/fechas";
import { reporteComercial, type Factor, type LlamadoCliente } from "@/lib/reporte-comercial";
import { exigirOficina } from "@/lib/session";
import { enlaceWhatsApp } from "@/lib/telefonos";
import { NombreDelPdf } from "../../cuentas/[id]/estado/NombreDelPdf";
import { BarraImpresion } from "../../pedidos/remito/BarraImpresion";
import { INTER, LORA, Lectura, Accion, Barras, CREMA, Divergente, Etiquetas, GRIS, LINEA, PAPEL, ROJO, Seccion, SubTitulo, Tabla, TINTA, VERDE, Var, corta, larga, millones, num, pesos, variacion } from "../ui";

const OPCIONES = [4, 8, 12];


export function generateMetadata() {
  const [a, m, d] = hoy().split("-");
  return { title: `REPORTE-COMERCIAL-${d}${m}${a}` };
}

const fmtFactor = (f: Factor, v: number) => (f.fmt === "pesos" ? pesos(v) : f.fmt === "dec" ? num(v, 1) : num(v));

function Llamar({ titulo, color, total, lista, enJuego, guion, pregunta }: { titulo: string; color: string; total: number; lista: LlamadoCliente[]; enJuego: number; guion: string; pregunta: string }) {
  if (total === 0) return null;
  return (
    <div className="mt-7">
      <div className="flex items-baseline justify-between gap-3 border-b-2 pb-1" style={{ borderColor: color }}>
        <p className="text-[13px] font-bold" style={{ color }}>{titulo} <span className="font-normal" style={{ color: GRIS }}>· {total} cliente{total === 1 ? "" : "s"}{total > lista.length ? ` (se muestran los ${lista.length} de más valor)` : ""}</span></p>
        <p className="text-[10px] font-semibold" style={{ color: GRIS }}>≈ {millones(enJuego)} por mes en juego</p>
      </div>
      <div className="mt-2 rounded-md px-3 py-2 text-[10.5px] leading-snug" style={{ background: PAPEL, border: `1px solid ${LINEA}` }}>
        <p><b style={{ color }}>Qué preguntar:</b> {pregunta}</p>
        <p className="mt-1" style={{ color: GRIS }}><b>Mensaje sugerido:</b> “{guion}”</p>
      </div>
      <div className="mt-1">
        <div className="grid gap-2 border-b px-1 pb-1 text-[8.5px] font-bold uppercase tracking-[0.12em]" style={{ gridTemplateColumns: "14px 1.7fr 1.05fr 1.3fr 1.8fr", color: GRIS, borderColor: "#c9c5b6" }}>
          <span /><span>Cliente</span><span>Último pedido</span><span>Su ritmo</span><span>Qué sabemos</span>
        </div>
        {lista.map((c) => {
          const wa = enlaceWhatsApp(c.telefono);
          return (
            <div key={c.id} className="grid break-inside-avoid gap-2 border-b px-1 py-2" style={{ gridTemplateColumns: "14px 1.7fr 1.05fr 1.3fr 1.8fr", borderColor: LINEA }}>
              <span className="mt-[2px] h-3 w-3 rounded-[2px] border" style={{ borderColor: GRIS }} />
              <div className="min-w-0">
                <p className="truncate font-bold">{c.nombre}</p>
                <p className="truncate text-[9.5px]" style={{ color: GRIS }}>{c.vendedor}{c.barrio ? ` · ${c.barrio}` : ""}</p>
                {c.telefono ? (wa ? <a href={wa} className="text-[10px] font-semibold underline print:no-underline" style={{ color: VERDE }}>{c.telefono}</a> : <span className="text-[10px] font-semibold">{c.telefono}</span>) : <span className="text-[10px] italic" style={{ color: ROJO }}>sin teléfono</span>}
              </div>
              <div><p className="font-semibold tabular-nums">hace {num(c.sinEntrega)} días</p><p className="text-[9.5px]" style={{ color: GRIS }}>{larga(c.ultima)}</p></div>
              <div className="text-[10px] leading-snug">{c.cada !== null ? <p>suele pedir cada <b>{num(c.cada, c.cada < 10 ? 1 : 0)} días</b></p> : <p>pidió {c.entregas} {c.entregas === 1 ? "vez" : "veces"}</p>}<p style={{ color: GRIS }}>≈ {num(c.uniHabitual)} u. por pedido · {millones(c.valorMes)}/mes</p></div>
              <div className="text-[10px] leading-snug">{c.pistas.length ? c.pistas.map((p, i) => <p key={i}>• {p}</p>) : <p className="italic" style={{ color: GRIS }}>Sin pistas en el sistema: preguntale directo.</p>}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default async function ReporteComercial({ searchParams }: { searchParams: Promise<{ semanas?: string }> }) {
  await exigirOficina();
  if (!(await esGerente())) {
    return <p className="mx-auto mt-20 max-w-md rounded-lg border border-stone-300 bg-white px-5 py-6 text-center text-stone-600">Este apartado lo ven solamente los gerentes. <Link href="/" className="font-semibold underline">Volver</Link></p>;
  }
  const { semanas: sp } = await searchParams;
  const semanas = OPCIONES.includes(Number(sp)) ? Number(sp) : 4;
  const r = await reporteComercial(semanas);
  const { A, B, llamados: ll, escapes: e, donde } = r;
  const [aa, mm, dd] = r.hoy.split("-");
  const enCurso = r.serie.find((s) => s.enCurso);

  // ── El titular: una frase que resume todo ──
  const vF = variacion(A.neto, B.neto);
  const abajo = vF !== null && vF < -2, arriba = vF !== null && vF > 2;
  const colorTitular = abajo ? ROJO : arriba ? VERDE : TINTA;
  const titular = vF === null ? "Reporte comercial" : abajo ? `Las ventas bajaron ${num(Math.abs(vF), 1)}%` : arriba ? `Las ventas subieron ${num(vF, 1)}%` : "Las ventas se mantienen estables";
  const principal = [...r.puente].filter((p) => p.monto !== 0).sort((x, y) => (abajo ? x.monto - y.monto : y.monto - x.monto))[0];
  const pesoMotor = [...r.motor].filter((m) => !m.sub && m.peso !== null).sort((x, y) => Math.abs(y.peso as number) - Math.abs(x.peso as number))[0];


  // ── Lecturas escritas (cada análisis explica con palabras lo que dicen los números) ──
  const sube = (n: number) => (n >= 0 ? "subió" : "bajó");
  const peor = [...r.puente].filter((p) => p.monto < 0).sort((x, y) => x.monto - y.monto)[0];
  const mejor = [...r.puente].filter((p) => p.monto > 0).sort((x, y) => y.monto - x.monto)[0];
  const zPeor = [...donde.zonas].sort((x, y) => x.a - x.b - (y.a - y.b))[0];
  const zMejor = [...donde.zonas].sort((x, y) => y.a - y.b - (x.a - x.b))[0];
  const vPeor = [...donde.vendedores].sort((x, y) => x.a - x.b - (y.a - y.b))[0];
  const bPeor = donde.barriosCaen[0];
  const bMejor = donde.barriosSuben[0];
  const dif = A.neto - B.neto;
  const ultimaSem = r.serie.filter((s) => !s.enCurso).slice(-1)[0];
  const bajoProm = ultimaSem && r.promedioSemanal > 0 ? variacion(ultimaSem.t.neto, r.promedioSemanal) : null;

  // ── Qué hay que hacer ──
  const nombres = (l: LlamadoCliente[], n = 3) => l.slice(0, n).map((c) => c.nombre).join(", ");
  const acciones: { n: string; t: ReactNode }[] = [];
  if (ll.totalPerdidos) acciones.push({ n: String(ll.totalPerdidos), t: <><b>Llamar a los clientes que dejaron de pedir.</b> Son los que más plata se llevaron: empezar por {nombres(ll.perdidos)}.</> });
  if (ll.totalAtrasados) acciones.push({ n: String(ll.totalAtrasados), t: <><b>Escribirles a los que se atrasaron:</b> pasaron más de 1,5 veces su ritmo normal sin pedir. Todavía se recuperan fácil{ll.atrasados.length ? ` (${nombres(ll.atrasados)}…)` : ""}.</> });
  if (ll.totalMenos) acciones.push({ n: String(ll.totalMenos), t: <><b>Hablar con los que piden cada vez menos</b> para entender si les cuesta vender o si compran a otro.</> });
  if (ll.totalUnaVez) acciones.push({ n: String(ll.totalUnaVez), t: <><b>Hacer seguimiento a los que pidieron una sola vez</b> y no volvieron.</> });
  if (e.fallidasA > 0) acciones.push({ n: String(e.fallidasA), t: <><b>Revisar las entregas fallidas</b>{e.motivos[0] ? <> (el motivo más repetido: “{e.motivos[0].motivo}”)</> : null}: cada una es una venta que hoy no se cobró.</> });
  if (r.leadsParados.length) acciones.push({ n: String(r.leadsParados.length), t: <><b>Contestarle a los leads que esperan.</b> Son posibles clientes que no deberían enfriarse.</> });
  if (r.concentracion > 50) acciones.push({ n: `${num(r.concentracion)}%`, t: <><b>Cuidar a los 10 que más compran:</b> concentran más de la mitad de la facturación a mayoristas.</> });

  const jump = [["resumen", "Resumen"], ["porque", "Por qué"], ["donde", "Dónde"], ["escapa", "Qué se escapa"], ["llamar", "A quién llamar"], ["sostienen", "Los que sostienen"]];

  return (
    <div className="min-h-screen print:bg-white" style={{ background: "#ebe7da" }}>
      <NombreDelPdf nombre={`REPORTE-COMERCIAL-${dd}${mm}${aa}`} />
      <style>{"@page { size: A4; margin: 12mm } @media print { html { font-size: 13px !important } body { background: #fff !important; padding-bottom: 0 !important } } * { -webkit-print-color-adjust: exact; print-color-adjust: exact }"}</style>
      <BarraImpresion volver="/reportes" />
      <div className="sticky top-0 z-10 border-b bg-white/95 px-3 py-2 backdrop-blur print:hidden" style={{ borderColor: LINEA }}>
        <div className="mx-auto flex max-w-[210mm] flex-wrap items-center justify-between gap-2 text-sm">
          <div className="flex flex-wrap items-center gap-1">
            {jump.map(([id, t]) => <a key={id} href={`#${id}`} className="rounded-full px-3 py-1 text-xs font-semibold text-stone-600 hover:bg-stone-100">{t}</a>)}
          </div>
          <div className="flex items-center gap-1 text-xs">
            <span className="mr-1 text-stone-500">Comparar</span>
            {OPCIONES.map((n) => <Link key={n} href={`/reportes/comercial?semanas=${n}`} className={`rounded-full px-3 py-1 font-semibold ${n === semanas ? "bg-stone-900 text-white" : "bg-stone-100 text-stone-700 hover:bg-stone-200"}`}>{n} sem.</Link>)}
          </div>
        </div>
      </div>

      <div className="space-y-5 py-5 print:space-y-0 print:py-0">
        {/* ── RESUMEN ── */}
        <section id="resumen" className="mx-auto w-full max-w-[210mm] scroll-mt-28 bg-white px-[13mm] py-[11mm] shadow-sm print:max-w-none print:scroll-mt-0 print:p-0 print:shadow-none" style={{ color: TINTA, fontFamily: INTER }}>
          <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: TINTA }}>
            <p className="text-[10px] font-bold uppercase tracking-[0.3em]"><span style={{ color: VERDE }}>BACOLI</span> · Reporte comercial</p>
            <p className="text-[10px]" style={{ color: GRIS }}>{larga(r.hoy)}</p>
          </div>
          <p className="mt-9 text-[44px] font-semibold leading-[1.05]" style={{ color: colorTitular, fontFamily: LORA }}>{titular}</p>
          <p className="mt-2 text-[15px] leading-snug" style={{ color: GRIS }}>en las últimas {semanas} semanas, del {larga(r.iniA)} al {larga(r.finA)}, comparado con las {semanas} anteriores.</p>
          {principal && (
            <p className="mt-4 max-w-[150mm] text-[13px] leading-snug">
              Lo que más pesó: <b style={{ color: principal.monto < 0 ? ROJO : VERDE }}>{principal.titulo.toLowerCase()}</b> ({millones(principal.monto)}{principal.clientes ? `, ${principal.clientes} cliente${principal.clientes === 1 ? "" : "s"}` : ""}).
              {pesoMotor && pesoMotor.peso !== null && Math.abs(pesoMotor.peso) >= 30 && <> En el motor de ventas, el factor que más explica el cambio es <b>{pesoMotor.titulo.toLowerCase()}</b>.</>}
            </p>
          )}

          <div className="mt-8 grid grid-cols-4 border-y" style={{ borderColor: LINEA }}>
            {[
              { t: "Facturación", v: millones(A.neto), a: A.neto, b: B.neto, antes: millones(B.neto) },
              { t: "Entregas", v: num(A.pedidos), a: A.pedidos, b: B.pedidos, antes: num(B.pedidos) },
              { t: "Unidades", v: num(A.uni), a: A.uni, b: B.uni, antes: num(B.uni) },
              { t: "Clientes que pidieron", v: num(r.activosA), a: r.activosA, b: r.activosB, antes: num(r.activosB) },
            ].map((k, i) => (
              <div key={k.t} className={`px-4 py-5 ${i ? "border-l" : ""}`} style={{ borderColor: LINEA }}>
                <p className="text-[9px] font-bold uppercase tracking-[0.15em]" style={{ color: GRIS }}>{k.t}</p>
                <p className="mt-1 text-[28px] font-bold leading-none tracking-tight tabular-nums">{k.v}</p>
                <p className="mt-2 text-[10px]" style={{ color: GRIS }}>antes {k.antes}</p>
                <p className="mt-1"><Var a={k.a} b={k.b} /></p>
              </div>
            ))}
          </div>

          <p className="mb-2 mt-9 text-[10px] font-bold uppercase tracking-[0.2em]" style={{ color: VERDE }}>Qué hay que hacer</p>
          {ll.enJuego > 0 && <p className="mb-3 max-w-[150mm] text-[12.5px] leading-snug">Hay <b>≈ {millones(ll.enJuego)} por mes</b> en clientes que dejaron de pedir, se atrasaron o piden menos. Ese es el dinero que se puede recuperar con llamados.</p>}
          <div className="space-y-2">
            {acciones.length === 0 && <p className="italic" style={{ color: GRIS }}>No hay alertas: todos los clientes siguen su ritmo normal.</p>}
            {acciones.map((a, i) => (
              <div key={i} className="flex items-start gap-3 border-b pb-2" style={{ borderColor: LINEA }}>
                <span className="flex h-7 min-w-9 items-center justify-center rounded-full px-2 text-[12px] font-bold text-white" style={{ background: i < 2 ? ROJO : VERDE }}>{a.n}</span>
                <p className="pt-[3px] text-[12px] leading-snug">{a.t}</p>
              </div>
            ))}
          </div>
          <p className="mt-6 text-[9.5px] leading-snug" style={{ color: GRIS }}>La semana de BACOLI va de martes a lunes. Se comparan semanas completas: la semana en curso ({enCurso ? `${corta(enCurso.inicio)} al ${corta(enCurso.fin)}` : ""}) no entra. Solo cuenta lo entregado. Facturación = importe final de cada pedido (con IVA en los de factura).</p>
        </section>

        {/* ── POR QUÉ ── */}
        <Seccion id="porque" n="01" kicker="Diagnóstico" titulo="Por qué cambió la facturación" bajada="Cada cliente de los mayoristas cae en un solo grupo. Sumando los grupos se llega exactamente de la facturación anterior a la actual." corte>
          <Lectura
            pasa={<>En las últimas {semanas} semanas se facturaron <b>{pesos(A.neto)}</b>, contra {pesos(B.neto)} en las {semanas} anteriores: {dif >= 0 ? "una suba" : "una caída"} de <b>{pesos(Math.abs(dif))}</b>{vF !== null ? ` (${num(Math.abs(vF), 1)}%)` : ""}.{peor ? <> Lo que más restó fue <b>{peor.titulo.toLowerCase()}</b> ({millones(peor.monto)}{peor.clientes ? `, ${peor.clientes} clientes` : ""}).</> : null}{mejor ? <> Lo que más sumó fue <b>{mejor.titulo.toLowerCase()}</b> (+{millones(mejor.monto)}).</> : null} Hubo {num(r.activosA)} clientes que pidieron, contra {num(r.activosB)} antes.</>}
            importa={<>La facturación de mayoristas es el producto de tres cosas: cuántos clientes piden, cuántas veces pide cada uno y cuánto vale cada entrega. Saber cuál de las tres se movió cambia por completo qué conviene hacer: si se pierden clientes hay que ir a buscarlos; si piden menos veces hay que recordarles; si el ticket es más chico hay que mirar el tamaño del pedido y el precio.{pesoMotor && pesoMotor.peso !== null ? <> En este período, el factor que más pesa es <b>{pesoMotor.titulo.toLowerCase()}</b> ({pesoMotor.peso > 0 ? `explica el ${num(Math.min(pesoMotor.peso, 999))}% del cambio` : `compensó el ${num(Math.abs(Math.max(pesoMotor.peso, -999)))}%`}).</> : null}</>}
            hacer={abajo ? <>Ir directo a la hoja “A quién llamar”: ahí están los clientes que explican la caída, con su teléfono y qué preguntarles. No hace falta tocar precios antes de saber por qué se fueron.</> : <>Sostener lo que funciona: cuidar a los que más compran (hoja “Los que sostienen”) y no descuidar a los que se atrasan, para que la suba no se corte.</>}
          />
          <div className="mb-3 flex items-end justify-between rounded-md px-4 py-3" style={{ background: PAPEL, border: `1px solid ${LINEA}` }}>
            <div><p className="text-[9px] font-bold uppercase tracking-wider" style={{ color: GRIS }}>Antes ({corta(r.iniB)} al {corta(r.finB)})</p><p className="text-[20px] font-bold tabular-nums">{pesos(B.neto)}</p></div>
            <p className="pb-1 text-[16px]" style={{ color: GRIS }}>→</p>
            <div className="text-right"><p className="text-[9px] font-bold uppercase tracking-wider" style={{ color: GRIS }}>Ahora ({corta(r.iniA)} al {corta(r.finA)})</p><p className="text-[20px] font-bold tabular-nums">{pesos(A.neto)}</p></div>
          </div>
          <Divergente filas={r.puente.map((p) => ({ nombre: p.titulo, sub: p.clientes ? `${p.clientes} cliente${p.clientes === 1 ? "" : "s"} · ${p.detalle}` : p.detalle, delta: p.monto, derecha: <b style={{ color: p.monto < 0 ? ROJO : p.monto > 0 ? VERDE : GRIS }}>{p.monto > 0 ? "+" : ""}{millones(p.monto)}</b> }))} />

          <SubTitulo>El motor de ventas</SubTitulo>
          <p className="mb-2 max-w-[150mm] text-[10.5px] leading-snug" style={{ color: GRIS }}>La facturación a mayoristas es: clientes que piden × entregas por cliente × ticket por entrega. Si cae, uno de los tres bajó. La última columna dice cuánto del cambio explica cada uno.</p>
          <div className="grid gap-2 border-b-2 px-1 pb-1 text-[8.5px] font-bold uppercase tracking-[0.12em]" style={{ gridTemplateColumns: "2.2fr 1fr 1fr 0.9fr 1.3fr", color: GRIS, borderColor: TINTA }}>
            <span>Factor</span><span className="text-right">Antes</span><span className="text-right">Ahora</span><span className="text-right">Cambio</span><span className="text-right">Explica</span>
          </div>
          {r.motor.map((m) => (
            <div key={m.titulo} className={`grid items-center gap-2 border-b px-1 py-1.5 ${m.sub ? "pl-4" : ""}`} style={{ gridTemplateColumns: "2.2fr 1fr 1fr 0.9fr 1.3fr", borderColor: LINEA }}>
              <div><p className={m.sub ? "" : "font-semibold"} style={m.sub ? { color: GRIS } : undefined}>{m.sub ? "↳ " : ""}{m.titulo}</p><p className="text-[9px]" style={{ color: GRIS }}>{m.ayuda}</p></div>
              <span className="text-right tabular-nums">{fmtFactor(m, m.b)}</span>
              <span className="text-right font-bold tabular-nums">{fmtFactor(m, m.a)}</span>
              <span className="text-right"><Var a={m.a} b={m.b} /></span>
              <span className="text-right text-[10px] tabular-nums" style={{ color: m.peso === null ? GRIS : m.peso > 0 ? TINTA : VERDE }}>{m.peso === null ? "—" : m.peso > 0 ? `${num(Math.min(m.peso, 999))}% del cambio` : `compensó ${num(Math.abs(Math.max(m.peso, -999)))}%`}</span>
            </div>
          ))}
          <Accion titulo="Cómo leerlo">
            <p>{abajo ? <>Si el factor que más explica la caída son los <b>clientes que pidieron</b>, el problema es de <b>retención</b>: hay que llamar a los que se fueron (sección “A quién llamar”). Si son las <b>entregas por cliente</b>, los clientes siguen pero piden menos veces: hay que activarlos con una oferta o un recordatorio. Si es el <b>ticket</b>, piden lo mismo de veces pero más chico: mirar si bajaron las unidades por entrega o el precio por unidad.</> : <>El motor muestra de dónde viene el crecimiento. Mientras suban los <b>clientes que pidieron</b> el crecimiento es sano; si solo sube el ticket, puede ser solo precio.</>}</p>
          </Accion>
        </Seccion>

        {/* ── DÓNDE ── */}
        <Seccion id="donde" n="02" kicker="Ubicación" titulo="Dónde cayó y dónde creció" bajada="La misma comparación, cortada por zona, por vendedor y por barrio (solo mayoristas). Las barras muestran el cambio en pesos.">
          <Lectura
            pasa={<>{zPeor && zPeor.a - zPeor.b < 0 ? <>La zona que más cayó es <b>{zPeor.nombre}</b> ({millones(zPeor.a - zPeor.b)}, de {zPeor.clientesB} a {zPeor.clientesA} clientes). </> : <>Ninguna zona cayó. </>}{zMejor && zMejor.a - zMejor.b > 0 ? <>La que más creció es <b>{zMejor.nombre}</b> (+{millones(zMejor.a - zMejor.b)}). </> : null}{vPeor && vPeor.a - vPeor.b < 0 ? <>Entre los vendedores, la cartera de <b>{vPeor.nombre}</b> es la que más bajó ({millones(vPeor.a - vPeor.b)}). </> : null}{bPeor ? <>El barrio más golpeado es <b>{bPeor.nombre}</b> ({millones(bPeor.delta)}){bMejor ? <>, y el que más crece es <b>{bMejor.nombre}</b> (+{millones(bMejor.delta)})</> : null}.</> : null}</>}
            importa={<>Si la caída se concentra en una zona, un vendedor o unos pocos barrios, el problema es puntual (cobertura, seguimiento o un competidor local) y se arregla ahí. Si está repartida pareja, es algo general: producto, precio o el mercado.{bajoProm !== null ? <> La última semana completa estuvo {num(Math.abs(bajoProm), 1)}% {bajoProm < 0 ? "por debajo" : "por encima"} del promedio de las semanas del gráfico de abajo.</> : null}</>}
            hacer={<>Hablar primero con quien atiende la cartera que más cayó{vPeor ? ` (${vPeor.nombre})` : ""} y revisar los barrios de la lista roja uno por uno: ¿cerraron comercios, entró otra marca, hubo entregas fallidas?</>}
          />
          <div className="grid grid-cols-2 gap-6">
            <div>
              <SubTitulo>Por zona</SubTitulo>
              <Divergente filas={donde.zonas.map((z) => ({ nombre: z.nombre, sub: `${z.clientesB}→${z.clientesA} clientes`, delta: z.a - z.b, derecha: <><b>{millones(z.a)}</b> <Var a={z.a} b={z.b} /></> }))} />
            </div>
            <div>
              <SubTitulo>Por vendedor</SubTitulo>
              <Divergente filas={donde.vendedores.map((z) => ({ nombre: z.nombre, sub: `${z.clientesB}→${z.clientesA} clientes`, delta: z.a - z.b, derecha: <><b>{millones(z.a)}</b> <Var a={z.a} b={z.b} /></> }))} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-6">
            <div>
              <SubTitulo>Barrios que más cayeron</SubTitulo>
              <Divergente filas={donde.barriosCaen.map((z) => ({ nombre: z.nombre, sub: `${z.clientesB}→${z.clientesA} clientes`, delta: z.delta, derecha: <b style={{ color: ROJO }}>{millones(z.delta)}</b> }))} />
              {donde.barriosCaen.length === 0 && <p className="italic" style={{ color: GRIS }}>Ningún barrio cayó.</p>}
            </div>
            <div>
              <SubTitulo>Barrios que más crecieron</SubTitulo>
              <Divergente filas={donde.barriosSuben.map((z) => ({ nombre: z.nombre, sub: `${z.clientesB}→${z.clientesA} clientes`, delta: z.delta, derecha: <b style={{ color: VERDE }}>+{millones(z.delta)}</b> }))} />
              {donde.barriosSuben.length === 0 && <p className="italic" style={{ color: GRIS }}>Ningún barrio creció.</p>}
            </div>
          </div>

          <SubTitulo>Semana por semana (últimas 12 y la actual)</SubTitulo>
          <p className="mb-1 text-[10px] font-bold">Facturación</p>
          <Barras items={r.serie.map((s) => ({ label: s.inicio, valor: s.t.neto, enCurso: s.enCurso }))} fmt={(n) => (n >= 1_000_000 ? `${num(n / 1_000_000, 1)}M` : `${Math.round(n / 1000)}k`)} promedio={r.promedioSemanal} />
          <Etiquetas items={r.serie.map((s) => ({ clave: s.inicio, texto: corta(s.inicio), enCurso: s.enCurso }))} />
          <p className="mb-1 mt-4 text-[10px] font-bold">Clientes mayoristas que recibieron</p>
          <Barras items={r.serie.map((s) => ({ label: s.inicio, valor: s.t.clientes, enCurso: s.enCurso }))} fmt={(n) => num(n)} />
          <Etiquetas items={r.serie.map((s) => ({ clave: s.inicio, texto: corta(s.inicio), enCurso: s.enCurso }))} />
          <p className="mt-1 text-[9px] italic" style={{ color: GRIS }}>El número de abajo es el martes en que empieza cada semana. Barra punteada = semana en curso (incompleta). Línea roja = promedio de las semanas completas.</p>
        </Seccion>

        {/* ── QUÉ SE ESCAPA ── */}
        <Seccion id="escapa" n="03" kicker="Fugas" titulo="Lo que se nos escapa" bajada="Ventas que estuvimos cerca de hacer y no salieron: entregas que fallaron, pedidos cancelados y recambios por problemas de producto." corte>
          <Lectura
            pasa={<>En el período hubo <b>{num(e.fallidasA)}</b> entregas fallidas (antes {num(e.fallidasB)}){e.clientesConFallas ? `, que afectaron a ${e.clientesConFallas} cliente${e.clientesConFallas === 1 ? "" : "s"}` : ""}, <b>{num(e.canceladosA)}</b> pedidos cancelados (≈ {num(e.uniCancA)} unidades; antes {num(e.canceladosB)}) y <b>{num(e.recambiosA)}</b> unidades de recambio (antes {num(e.recambiosB)}).{e.motivos[0] ? <> El motivo de falla más repetido fue “{e.motivos[0].motivo}” ({e.motivos[0].n} {e.motivos[0].n === 1 ? "vez" : "veces"}).</> : null}</>}
            importa={<>Una entrega fallida es una venta que ya estaba hecha y no se cobró; una cancelación es una venta que se perdió antes de salir; un recambio es producto que se regala porque algo salió mal. Las tres son plata que se escapa sin que el cliente haya decidido dejar de comprarnos, por eso son las más baratas de recuperar.</>}
            hacer={<>Si el motivo se repite, corregir el proceso (confirmar horario, avisar antes de salir) en vez de insistir con el cliente. Ver qué clientes acumulan recambios y hablar con producción si siempre es el mismo producto.</>}
          />
          <div className="grid grid-cols-3 gap-3">
            {[
              { t: "Entregas fallidas", a: e.fallidasA, b: e.fallidasB, ayuda: `${e.clientesConFallas} cliente${e.clientesConFallas === 1 ? "" : "s"} afectado${e.clientesConFallas === 1 ? "" : "s"}` },
              { t: "Pedidos cancelados", a: e.canceladosA, b: e.canceladosB, ayuda: `≈ ${num(e.uniCancA)} unidades que no se vendieron` },
              { t: "Unidades de recambio", a: e.recambiosA, b: e.recambiosB, ayuda: "producto que hubo que reponer sin cobrar" },
            ].map((k) => (
              <div key={k.t} className="rounded-md border px-4 py-3" style={{ borderColor: LINEA }}>
                <p className="text-[9px] font-bold uppercase tracking-[0.12em]" style={{ color: GRIS }}>{k.t}</p>
                <p className="mt-1 text-[28px] font-bold leading-none tabular-nums">{num(k.a)}</p>
                <p className="mt-2 text-[10px]" style={{ color: GRIS }}>antes {num(k.b)} · <Var a={k.a} b={k.b} inverso /></p>
                <p className="mt-1 text-[9.5px]" style={{ color: GRIS }}>{k.ayuda}</p>
              </div>
            ))}
          </div>
          <SubTitulo>Por qué fallaron las entregas</SubTitulo>
          <Tabla cols="3fr 0.7fr" cabecera={["Motivo (como lo escribió el equipo)", "Veces"]} filas={e.motivos.map((m) => [m.motivo, num(m.n)])} vacio="No hubo entregas fallidas en el período." />

          <SubTitulo>Qué se vende (unidades)</SubTitulo>
          <Tabla cols="2fr 1fr 1fr 1fr" cabecera={["Producto", "Ahora", "Antes", "Cambio"]} filas={r.sabores.map((s) => [s.nombre, num(s.a), num(s.b), <Var key="v" a={s.a} b={s.b} />])} />
          <div className="mt-3">
            <Tabla cols="2fr 1fr 1fr 1fr" cabecera={["Canal (facturación)", "Ahora", "Antes", "Cambio"]} filas={[
              ["Clientes mayoristas", pesos(A.netoMay), pesos(B.netoMay), <Var key="m" a={A.netoMay} b={B.netoMay} />],
              ["Tienda online", pesos(A.netoWeb), pesos(B.netoWeb), <Var key="w" a={A.netoWeb} b={B.netoWeb} />],
            ]} />
          </div>
        </Seccion>

        {/* ── A QUIÉN LLAMAR ── */}
        <Seccion id="llamar" n="04" kicker="Plan de acción" titulo="A quién llamar esta semana" bajada="Cada cliente se compara contra su propio ritmo (cada cuántos días suele pedir), no contra los demás. Ordenados por la plata que dejan por mes. Se excluyen los clientes que ya tienen un pedido en camino y los dados de baja." corte>
          <Lectura
            pasa={<>Hoy hay <b>{ll.totalPerdidos}</b> clientes que dejaron de pedir, <b>{ll.totalAtrasados}</b> que se atrasaron, <b>{ll.totalMenos}</b> que piden cada vez menos y <b>{ll.totalUnaVez}</b> que pidieron una sola vez.{ll.enJuego > 0 ? <> Entre los tres primeros grupos hay <b>≈ {millones(ll.enJuego)} por mes</b> en juego.</> : null}</>}
            importa={<>Cada cliente se mide contra su propio ritmo, no contra el promedio: uno que pide cada 5 días y lleva 20 sin pedir es una alarma; uno que pide cada 30 y lleva 20, no. Por eso esta lista es más precisa que mirar “quién no compró este mes”. Está ordenada por la plata que cada uno deja por mes: empezar por arriba rinde más.</>}
            hacer={<>Llamar o escribir esta semana, anotar la respuesta en la ficha del cliente y tildar el casillero. Con el tiempo, las respuestas dicen si el problema es el precio, el producto, la entrega o un competidor.</>}
          />
          <div className="rounded-md px-4 py-3" style={{ background: `${CREMA}66`, border: `1px solid ${LINEA}` }}>
            <p className="text-[10px] font-bold uppercase tracking-[0.18em]" style={{ color: VERDE }}>Cómo conviene hablarles</p>
            <p className="mt-1 text-[11px] leading-snug">No empezar vendiendo: empezar <b>preguntando qué pasó</b>. Las respuestas típicas son cuatro: (1) vende menos y compra menos, (2) le compra a otro proveedor, (3) tuvo un problema con la entrega o el producto, (4) el precio. Cada respuesta pide una acción distinta, por eso conviene anotarla en la columna de resultado y cargarla en la ficha del cliente.</p>
          </div>
          <Llamar titulo="1. Dejaron de pedir" color={ROJO} total={ll.totalPerdidos} lista={ll.perdidos} enJuego={ll.perdidos.reduce((s, c) => s + c.valorMes, 0)} pregunta="¿Pasó algo con el producto, la entrega o el trato? ¿Les compra a otro? ¿Cerró o cambió de rubro?" guion="Hola, ¿cómo andás? Hace un tiempo que no nos hacés pedido y quería saber si pasó algo con el producto o con el servicio. Si hay algo para mejorar, decime." />
          <Llamar titulo="2. Se atrasaron" color="#b4690e" total={ll.totalAtrasados} lista={ll.atrasados} enJuego={ll.atrasados.reduce((s, c) => s + c.valorMes, 0)} pregunta="¿Les quedó stock? ¿Cambió su demanda? ¿Se olvidaron de pedir?" guion="Hola, ¿cómo va? Vi que esta vez no te llegó pedido. ¿Querés que te armemos el de siempre para esta semana?" />
          <Llamar titulo="3. Piden cada vez menos" color="#b4690e" total={ll.totalMenos} lista={ll.menos} enJuego={ll.menos.reduce((s, c) => s + c.valorMes, 0)} pregunta="¿Se les frenaron las ventas? ¿Hay un producto que no sale? ¿Parte de la compra se la hace otro proveedor?" guion="Hola, ¿cómo andan las ventas? Notamos que el último pedido fue más chico que otras veces. ¿Hay algún producto que no esté saliendo o algo en lo que podamos ayudarte?" />
          <Llamar titulo="4. Pidieron una sola vez" color={VERDE} total={ll.totalUnaVez} lista={ll.unaVez} enJuego={ll.unaVez.reduce((s, c) => s + c.valorMes, 0)} pregunta="¿Cómo les fue con la primera compra? ¿Se vendió? ¿Algo no los convenció?" guion="Hola, gracias por probar BACOLI. ¿Cómo te fue con la prepizza? Si te sirvió, te armo otro pedido para esta semana." />
          {ll.totalPerdidos + ll.totalAtrasados + ll.totalMenos + ll.totalUnaVez === 0 && <p className="mt-6 italic" style={{ color: GRIS }}>Hoy no hay clientes fuera de su ritmo.</p>}
        </Seccion>

        {/* ── LOS QUE SOSTIENEN ── */}
        <Seccion id="sostienen" n="05" kicker="Cuidar y crecer" titulo="Los que sostienen el negocio" bajada="Los clientes que más compran, los nuevos, y los posibles clientes (leads) que esperan una respuesta." corte>
          <Lectura
            pasa={<>Los 10 clientes que más compran concentran el <b>{num(r.concentracion)}%</b> de la facturación a mayoristas{r.top10[0] ? <>; el primero es <b>{r.top10[0].nombre}</b> ({num(r.top10[0].peso, 1)}%)</> : null}. Entraron <b>{r.nuevos.length}</b> clientes nuevos y hay <b>{r.leadsParados.length}</b> leads con respuesta atrasada (de {r.leadsTotal} abiertos).</>}
            importa={<>{r.concentracion > 50 ? "Con más de la mitad de la venta en diez clientes, perder uno solo se nota en la caja." : "La venta está repartida: perder un cliente puntual no mueve la aguja."} Los nuevos son la señal de si el negocio se renueva, y los leads son clientes que ya levantaron la mano.</>}
            hacer={<>Visitar o llamar a los 10 principales con regularidad, preguntarles a los nuevos cómo les fue dentro de dos semanas y contestar hoy a los leads con más días de atraso.</>}
          />
          <Tabla cols="0.3fr 2.2fr 1.2fr 1.2fr 1fr 0.8fr" cabecera={["#", "Cliente (vendedor)", "Facturación", "Antes", "Cambio", "% total"]} vacio="Sin entregas a mayoristas en el período."
            filas={r.top10.map((x, i) => [num(i + 1), <>{x.nombre} <span className="font-normal" style={{ color: GRIS }}>({x.vendedor})</span></>, pesos(x.neto), pesos(x.antes), x.antes > 0 ? <Var key="v" a={x.neto} b={x.antes} /> : <b key="n" style={{ color: VERDE }}>nuevo</b>, `${num(x.peso, 1)}%`])} />
          <p className="mt-1 text-[10px]" style={{ color: GRIS }}>Entre los 10 suman el {num(r.concentracion)}% de la facturación a mayoristas.{r.concentracion > 50 ? " Si uno solo se va, se nota: conviene visitarlos o llamarlos seguido." : ""}</p>

          <SubTitulo>Clientes nuevos del período ({r.nuevos.length})</SubTitulo>
          <Tabla cols="2.4fr 1.2fr 1.2fr" cabecera={["Cliente", "Vendedor", "Facturación"]} vacio="No hubo clientes nuevos en el período." filas={r.nuevos.slice(0, 12).map((x) => [x.nombre, x.vendedor, pesos(x.neto)])} />
          {r.nuevos.length > 0 && <p className="mt-1 text-[10px]" style={{ color: GRIS }}>Acción: dentro de 2 semanas, preguntarles cómo les fue; los que no repiten pasan a la lista “Pidieron una sola vez”.</p>}

          <SubTitulo>Leads esperando respuesta ({r.leadsParados.length} de {r.leadsTotal} abiertos)</SubTitulo>
          <Tabla cols="2fr 1.2fr 1fr 1fr 0.9fr" cabecera={["Lead", "Teléfono", "Estado", "Vendedor", "Atraso"]} vacio="No hay leads atrasados."
            filas={r.leadsParados.slice(0, 10).map((l) => [l.nombre, l.telefono ?? "—", l.estado.toLowerCase(), l.vendedor ?? "—", <b key="a" style={{ color: l.atraso > 7 ? ROJO : TINTA }}>{l.atraso} d</b>])} />
          <p className="mt-10 border-t pt-2 text-center text-[9px]" style={{ color: GRIS, borderColor: LINEA }}>BACOLI Gestión · Reporte comercial · {larga(r.hoy)} · Desarrollado por IVÁN DÍAZ CRUPI</p>
        </Seccion>
      </div>
    </div>
  );
}
