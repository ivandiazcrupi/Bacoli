import Link from "next/link";
import { esGerente } from "@/lib/claveVendedores";
import { hoy } from "@/lib/fechas";
import { reporteComercial, type Semana } from "@/lib/reporte-comercial";
import { exigirOficina } from "@/lib/session";
import { NombreDelPdf } from "../../cuentas/[id]/estado/NombreDelPdf";
import { BarraImpresion } from "../../pedidos/remito/BarraImpresion";

const VERDE = "#026433", ROJO = "#aa0e1d", CREMA = "#ede6c8", CREMA_CLARO = "#f7f3e2", GRIS = "#6b6b63";
const OPCIONES = [4, 8, 12];

export function generateMetadata() {
  const [a, m, d] = hoy().split("-");
  return { title: `REPORTE-COMERCIAL-${d}${m}${a}` };
}

const corta = (s: string) => `${s.slice(8)}/${s.slice(5, 7)}`;
const larga = (s: string) => `${s.slice(8)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;
const pesos = (n: number) => n.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });
const num = (n: number, d = 0) => n.toLocaleString("es-AR", { maximumFractionDigits: d });
const millones = (n: number) => (n >= 1_000_000 ? `$ ${(n / 1_000_000).toLocaleString("es-AR", { maximumFractionDigits: 1 })} M` : n >= 1000 ? `$ ${Math.round(n / 1000)} mil` : pesos(n));
const variacion = (a: number, b: number) => (b > 0 ? ((a - b) / b) * 100 : null);

// Una variación: ▲ verde si mejora, ▼ rojo si empeora (con `inverso` ocurre al revés: p. ej. días entre pedidos).
function Var({ a, b, inverso }: { a: number; b: number; inverso?: boolean }) {
  const v = variacion(a, b);
  if (v === null) return <span style={{ color: GRIS }}>—</span>;
  if (Math.abs(v) < 0.5) return <span style={{ color: GRIS }}>= igual</span>;
  const bien = inverso ? v < 0 : v > 0;
  return <span className="font-bold" style={{ color: bien ? VERDE : ROJO }}>{v > 0 ? "▲" : "▼"} {num(Math.abs(v), 1)}%</span>;
}

function Titulo({ n, children }: { n?: string; children: React.ReactNode }) {
  return (
    <div className="mb-2 mt-5 flex items-center gap-2 border-b-2 pb-1" style={{ borderColor: VERDE }}>
      {n && <span className="flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold text-white" style={{ background: VERDE }}>{n}</span>}
      <p className="text-[13px] font-bold uppercase tracking-wide" style={{ color: VERDE }}>{children}</p>
    </div>
  );
}

function Kpi({ titulo, valor, antes, a, b, inverso }: { titulo: string; valor: string; antes: string; a: number; b: number; inverso?: boolean }) {
  return (
    <div className="break-inside-avoid overflow-hidden rounded border" style={{ borderColor: "#d3d0c7" }}>
      <div className="h-1" style={{ background: VERDE }} />
      <div className="px-3 py-2">
        <p className="text-[9px] font-bold uppercase tracking-wider" style={{ color: GRIS }}>{titulo}</p>
        <p className="mt-0.5 text-[19px] font-bold leading-tight text-neutral-900">{valor}</p>
        <p className="mt-0.5 text-[10px]" style={{ color: GRIS }}>antes {antes} · <Var a={a} b={b} inverso={inverso} /></p>
      </div>
    </div>
  );
}

function Barras({ items, fmt, promedio }: { items: { label: string; valor: number; enCurso: boolean }[]; fmt: (n: number) => string; promedio?: number }) {
  const max = Math.max(1, ...items.map((i) => i.valor), promedio ?? 0);
  return (
    <div className="relative flex h-[120px] items-end gap-1.5 border-b border-neutral-400 pt-4">
      {promedio !== undefined && promedio > 0 && (
        <div className="pointer-events-none absolute inset-x-0 border-t border-dashed" style={{ bottom: `${(promedio / max) * 100}%`, borderColor: ROJO }}>
          <span className="absolute -top-3 right-0 bg-white px-1 text-[8px] font-semibold" style={{ color: ROJO }}>promedio {fmt(promedio)}</span>
        </div>
      )}
      {items.map((i) => (
        <div key={i.label} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end">
          <span className="mb-0.5 text-[8px] font-semibold tabular-nums text-neutral-700">{fmt(i.valor)}</span>
          <div className="w-full rounded-t-sm" style={{ height: `${(i.valor / max) * 78}%`, minHeight: i.valor > 0 ? 2 : 0, background: i.enCurso ? CREMA : VERDE, border: i.enCurso ? `1px dashed ${VERDE}` : undefined }} />
        </div>
      ))}
    </div>
  );
}

const Etiquetas = ({ items }: { items: Semana[] }) => (
  <div className="flex gap-1.5 pt-1">
    {items.map((s) => <span key={s.inicio} className="min-w-0 flex-1 text-center text-[8px] leading-tight text-neutral-600">{corta(s.inicio)}{s.enCurso && <><br /><i>en curso</i></>}</span>)}
  </div>
);

// Fila de tabla con grilla (no <table>: el estilo global le mete relleno a las celdas).
function Tabla({ cols, cabecera, filas, vacio }: { cols: string; cabecera: string[]; filas: React.ReactNode[][]; vacio?: string }) {
  return (
    <div className="text-[10.5px]">
      <div className="grid gap-2 px-2 py-1.5 font-bold uppercase tracking-wide text-white" style={{ gridTemplateColumns: cols, background: VERDE, fontSize: 9 }}>
        {cabecera.map((c, i) => <span key={i} className={i === 0 ? "" : "text-right"}>{c}</span>)}
      </div>
      {filas.length === 0 && <p className="border-b px-2 py-2 italic" style={{ color: GRIS, borderColor: "#e4e1d8" }}>{vacio ?? "Sin datos."}</p>}
      {filas.map((f, r) => (
        <div key={r} className="grid break-inside-avoid gap-2 border-b px-2 py-1.5" style={{ gridTemplateColumns: cols, borderColor: "#e4e1d8", background: r % 2 ? CREMA_CLARO : "#fff" }}>
          {f.map((c, i) => <span key={i} className={`min-w-0 ${i === 0 ? "truncate font-semibold text-neutral-900" : "text-right tabular-nums"}`}>{c}</span>)}
        </div>
      ))}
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
  const { A, B, clientes: c } = r;
  const completas = r.serie.filter((s) => !s.enCurso);
  const ultima = completas[completas.length - 1];
  const enCurso = r.serie.find((s) => s.enCurso);
  const [aa, mm, dd] = r.hoy.split("-");

  // "Lo que dicen los números": frases simples con su semáforo.
  type Frase = { tono: "bien" | "mal" | "neutro"; texto: string };
  const frases: Frase[] = [];
  const vF = variacion(A.neto, B.neto);
  if (vF !== null) frases.push({ tono: vF >= 0 ? "bien" : "mal", texto: `La facturación fue de ${pesos(A.neto)}: ${vF >= 0 ? "subió" : "bajó"} ${num(Math.abs(vF), 1)}% contra las ${semanas} semanas anteriores (${pesos(B.neto)}).` });
  const vP = variacion(A.pedidos, B.pedidos);
  if (vP !== null) frases.push({ tono: vP >= 0 ? "bien" : "mal", texto: `Se entregaron ${num(A.pedidos)} pedidos (antes ${num(B.pedidos)}, ${vP >= 0 ? "+" : "−"}${num(Math.abs(vP), 1)}%).` });
  const vU = variacion(A.uni, B.uni);
  if (vU !== null) frases.push({ tono: vU >= 0 ? "bien" : "mal", texto: `Se vendieron ${num(A.uni)} unidades (antes ${num(B.uni)}, ${vU >= 0 ? "+" : "−"}${num(Math.abs(vU), 1)}%).` });
  if (c.activosB > 0) frases.push({ tono: c.activosA >= c.activosB ? "bien" : "mal", texto: `Pidieron ${num(c.activosA)} clientes distintos (antes ${num(c.activosB)}).` });
  if (c.dejaron.length > 0) frases.push({ tono: "mal", texto: `${num(c.dejaron.length)} clientes que pedían en el período anterior no pidieron en este (el detalle está en la página 3).` });
  if (c.nuevos.length > 0) frases.push({ tono: "bien", texto: `${num(c.nuevos.length)} clientes recibieron su primera entrega en este período.` });
  if (c.menos.length > 0) frases.push({ tono: "mal", texto: `${num(c.menos.length)} clientes siguen pidiendo pero con al menos 25% menos de unidades.` });
  if (c.frecuenciaA !== null && c.frecuenciaB !== null) frases.push({ tono: c.frecuenciaA <= c.frecuenciaB ? "bien" : "mal", texto: `En promedio los clientes pedían cada ${num(c.frecuenciaB, 1)} días y ahora cada ${num(c.frecuenciaA, 1)} días.` });
  if (ultima && r.promedioSemanal > 0) {
    const v = variacion(ultima.t.neto, r.promedioSemanal);
    if (v !== null) frases.push({ tono: v >= 0 ? "bien" : "mal", texto: `La última semana completa (${corta(ultima.inicio)} al ${corta(ultima.fin)}) facturó ${pesos(ultima.t.neto)}, ${v >= 0 ? "por encima" : "por debajo"} del promedio de las últimas 12 semanas (${pesos(r.promedioSemanal)}) en ${num(Math.abs(v), 1)}%.` });
  }
  if (c.concentracion > 0) frases.push({ tono: c.concentracion > 50 ? "mal" : "neutro", texto: `Los 10 clientes que más compraron concentran el ${num(c.concentracion, 0)}% de la facturación a mayoristas${c.concentracion > 50 ? ": las ventas dependen de pocos" : ""}.` });
  const COLOR = { bien: VERDE, mal: ROJO, neutro: GRIS };

  const pagina = "mx-auto w-full max-w-[210mm] bg-white p-[12mm] font-[Helvetica,Arial,sans-serif] text-neutral-900 shadow print:max-w-none print:p-0 print:shadow-none";

  return (
    <div className="bg-stone-200 print:bg-white">
      <NombreDelPdf nombre={`REPORTE-COMERCIAL-${dd}${mm}${aa}`} />
      <style>{"@page { size: A4; margin: 12mm } @media print { html { font-size: 13px !important } body { background: #fff !important; padding-bottom: 0 !important } } * { -webkit-print-color-adjust: exact; print-color-adjust: exact }"}</style>
      <BarraImpresion volver="/reportes" />
      <div className="mx-auto mt-3 flex max-w-[210mm] flex-wrap items-center justify-end gap-2 px-2 text-sm print:hidden">
        <span className="text-stone-600">Comparar las últimas</span>
        {OPCIONES.map((n) => (
          <Link key={n} href={`/reportes/comercial?semanas=${n}`} className={`rounded-md border px-3 py-1.5 ${n === semanas ? "border-stone-800 bg-stone-800 font-semibold text-white" : "border-stone-400 bg-white"}`}>{n} semanas</Link>
        ))}
        <span className="text-stone-500">Para guardar en PDF: Imprimir → destino “Guardar como PDF”.</span>
      </div>

      <div className="space-y-4 py-4 print:space-y-0 print:py-0">
        {/* PÁGINA 1: resumen */}
        <section className={`${pagina} min-h-[270mm] print:min-h-0 print:break-after-page`}>
          <header className="flex items-end justify-between rounded-sm px-4 py-3 text-white" style={{ background: VERDE }}>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.3em]" style={{ color: CREMA }}>BACOLI · Gestión</p>
              <p className="mt-1 text-[26px] font-bold leading-none tracking-tight">Reporte comercial</p>
            </div>
            <div className="text-right text-[11px]" style={{ color: CREMA }}>
              <p>Generado el {larga(r.hoy)}</p>
              <p>Solo pedidos entregados</p>
            </div>
          </header>
          <div className="mt-3 flex flex-wrap items-stretch gap-3 text-[11px]">
            <div className="flex-1 rounded border px-3 py-2" style={{ borderColor: VERDE, background: CREMA_CLARO }}>
              <p className="text-[9px] font-bold uppercase tracking-wider" style={{ color: VERDE }}>Período analizado · {semanas} semanas</p>
              <p className="mt-0.5 text-[13px] font-bold">{larga(r.iniA)} al {larga(r.finA)}</p>
            </div>
            <div className="flex-1 rounded border px-3 py-2" style={{ borderColor: "#d3d0c7" }}>
              <p className="text-[9px] font-bold uppercase tracking-wider" style={{ color: GRIS }}>Se compara con las {semanas} semanas anteriores</p>
              <p className="mt-0.5 text-[13px] font-bold">{larga(r.iniB)} al {larga(r.finB)}</p>
            </div>
          </div>
          <p className="mt-1 text-[9.5px] italic" style={{ color: GRIS }}>La semana va de martes a lunes. Se comparan semanas completas: la semana en curso ({enCurso ? `${corta(enCurso.inicio)} al ${corta(enCurso.fin)}` : ""}) no entra porque todavía no terminó.</p>

          <Titulo n="1">Los números principales</Titulo>
          <div className="grid grid-cols-4 gap-2">
            <Kpi titulo="Facturación" valor={millones(A.neto)} antes={millones(B.neto)} a={A.neto} b={B.neto} />
            <Kpi titulo="Pedidos" valor={num(A.pedidos)} antes={num(B.pedidos)} a={A.pedidos} b={B.pedidos} />
            <Kpi titulo="Unidades" valor={num(A.uni)} antes={num(B.uni)} a={A.uni} b={B.uni} />
            <Kpi titulo="Ticket promedio" valor={pesos(A.ticket)} antes={pesos(B.ticket)} a={A.ticket} b={B.ticket} />
            <Kpi titulo="Clientes que pidieron" valor={num(c.activosA)} antes={num(c.activosB)} a={c.activosA} b={c.activosB} />
            <Kpi titulo="Unidades por cliente" valor={num(A.uniPorCliente, 1)} antes={num(B.uniPorCliente, 1)} a={A.uniPorCliente} b={B.uniPorCliente} />
            <Kpi titulo="Piden cada (días)" valor={c.frecuenciaA === null ? "—" : num(c.frecuenciaA, 1)} antes={c.frecuenciaB === null ? "—" : num(c.frecuenciaB, 1)} a={c.frecuenciaA ?? 0} b={c.frecuenciaB ?? 0} inverso />
            <Kpi titulo="Clientes nuevos" valor={num(c.nuevos.length)} antes="—" a={0} b={0} />
          </div>

          <Titulo n="2">Lo que dicen los números</Titulo>
          <ul className="space-y-1.5 text-[11.5px] leading-snug">
            {frases.map((f, i) => (
              <li key={i} className="flex gap-2"><span className="mt-[5px] h-2 w-2 shrink-0 rounded-full" style={{ background: COLOR[f.tono] }} /><span>{f.texto}</span></li>
            ))}
          </ul>
          <p className="mt-3 text-[9px] italic" style={{ color: GRIS }}>Verde = mejora, rojo = empeora, gris = informativo. Facturación = importe final de los pedidos entregados (con IVA en los de factura, sin IVA en los de remito, y lo que pagó el cliente en la tienda online).</p>
        </section>

        {/* PÁGINA 2: evolución */}
        <section className={`${pagina} min-h-[270mm] print:min-h-0 print:break-after-page`}>
          <Titulo n="3">Evolución semana por semana (últimas 12 y la actual)</Titulo>
          <p className="mb-1 text-[10.5px] font-bold">Facturación</p>
          <Barras items={r.serie.map((s) => ({ label: s.inicio, valor: s.t.neto, enCurso: s.enCurso }))} fmt={(n) => (n >= 1_000_000 ? `${num(n / 1_000_000, 1)}M` : `${Math.round(n / 1000)}k`)} promedio={r.promedioSemanal} />
          <Etiquetas items={r.serie} />
          <div className="mt-4 grid grid-cols-2 gap-4">
            <div>
              <p className="mb-1 text-[10.5px] font-bold">Unidades vendidas</p>
              <Barras items={r.serie.map((s) => ({ label: s.inicio, valor: s.t.uni, enCurso: s.enCurso }))} fmt={(n) => (n >= 1000 ? `${num(n / 1000, 1)}k` : num(n))} />
              <Etiquetas items={r.serie} />
            </div>
            <div>
              <p className="mb-1 text-[10.5px] font-bold">Clientes mayoristas que pidieron</p>
              <Barras items={r.serie.map((s) => ({ label: s.inicio, valor: s.t.clientes, enCurso: s.enCurso }))} fmt={(n) => num(n)} />
              <Etiquetas items={r.serie} />
            </div>
          </div>
          <p className="mt-1 text-[9px] italic" style={{ color: GRIS }}>La barra clara con borde punteado es la semana en curso (incompleta); la línea roja es el promedio de las semanas completas. El número de abajo es el martes en que empieza cada semana.</p>

          <Titulo>El detalle de cada semana</Titulo>
          <Tabla
            cols="1.5fr 0.8fr 0.9fr 1.2fr 0.9fr 1fr"
            cabecera={["Semana (mar a lun)", "Pedidos", "Unidades", "Facturación", "Clientes", "Ticket"]}
            filas={[...r.serie].reverse().map((s) => [
              <>{corta(s.inicio)} al {corta(s.fin)}{s.enCurso && <i style={{ color: GRIS }}> · en curso</i>}</>,
              num(s.t.pedidos), num(s.t.uni), pesos(s.t.neto), num(s.t.clientes), pesos(s.t.ticket),
            ])}
          />

          <Titulo n="4">Qué se vende y por dónde</Titulo>
          <Tabla
            cols="1.6fr 1fr 1fr 1fr"
            cabecera={["Producto (unidades)", "Período", "Anterior", "Variación"]}
            filas={r.sabores.map((s) => [s.nombre, num(s.a), num(s.b), <Var key="v" a={s.a} b={s.b} />])}
          />
          <div className="mt-3">
            <Tabla
              cols="1.6fr 1fr 1fr 1fr"
              cabecera={["Canal (facturación)", "Período", "Anterior", "Variación"]}
              filas={[
                ["Clientes mayoristas", pesos(A.netoMay), pesos(B.netoMay), <Var key="m" a={A.netoMay} b={B.netoMay} />],
                ["Tienda online", pesos(A.netoWeb), pesos(B.netoWeb), <Var key="w" a={A.netoWeb} b={B.netoWeb} />],
              ]}
            />
          </div>
        </section>

        {/* PÁGINA 3: clientes que se enfrían */}
        <section className={`${pagina} min-h-[270mm] print:min-h-0 print:break-after-page`}>
          <Titulo n="5">Clientes que dejaron de pedir</Titulo>
          <p className="mb-1.5 text-[10px]" style={{ color: GRIS }}>Pidieron en las {semanas} semanas anteriores y no recibieron nada en las últimas {semanas}. Ordenados por lo que compraban (solo clientes activos). Son los primeros a quienes hablarles.</p>
          <Tabla
            cols="2fr 0.9fr 1fr 1.1fr 0.9fr"
            cabecera={["Cliente", "Pedidos antes", "Unidades antes", "Facturación antes", "Sin entrega"]}
            vacio="Ningún cliente activo dejó de pedir. ¡Bien!"
            filas={c.dejaron.slice(0, 20).map((x) => [x.nombre, num(x.pedidos), num(x.uni), pesos(x.neto), x.sinEntrega === null ? "—" : `${num(x.sinEntrega)} días`])}
          />
          {c.dejaron.length > 20 && <p className="mt-1 text-[9.5px] italic" style={{ color: GRIS }}>Y {num(c.dejaron.length - 20)} más (los de menor peso).</p>}

          <Titulo n="6">Clientes que piden menos</Titulo>
          <p className="mb-1.5 text-[10px]" style={{ color: GRIS }}>Siguen pidiendo pero con al menos 25% menos de unidades que en el período anterior.</p>
          <Tabla
            cols="2fr 1fr 1fr 0.9fr 1.1fr"
            cabecera={["Cliente", "Unidades antes", "Unidades ahora", "Variación", "Facturación ahora"]}
            vacio="Ningún cliente bajó fuerte."
            filas={c.menos.slice(0, 15).map((x) => [x.nombre, num(x.uniB), num(x.uniA), <Var key="v" a={x.uniA} b={x.uniB} />, pesos(x.netoA)])}
          />

          <Titulo n="7">Clientes que piden con menos frecuencia</Titulo>
          <p className="mb-1.5 text-[10px]" style={{ color: GRIS }}>Cada cuántos días reciben, en promedio, comparado con el período anterior (hacen falta 2 entregas en cada período).</p>
          <Tabla
            cols="2fr 1fr 1fr 1fr 1fr"
            cabecera={["Cliente", "Antes cada", "Ahora cada", "Pedidos antes", "Pedidos ahora"]}
            vacio="Nadie espació mucho sus pedidos."
            filas={c.menosFrecuentes.slice(0, 15).map((x) => [x.nombre, `${num(x.cadaB, 1)} días`, <b key="a" style={{ color: ROJO }}>{num(x.cadaA, 1)} días</b>, num(x.pedidosB), num(x.pedidosA)])}
          />
        </section>

        {/* PÁGINA 4: los que más compran, nuevos y los que crecen */}
        <section className={`${pagina} min-h-[270mm] print:min-h-0`}>
          <Titulo n="8">Los 10 clientes que más compraron</Titulo>
          <Tabla
            cols="0.3fr 2fr 1.1fr 1.1fr 0.9fr 0.8fr"
            cabecera={["#", "Cliente", "Facturación", "Antes", "Variación", "% del total"]}
            vacio="Sin entregas a mayoristas en el período."
            filas={c.top10.map((x, i) => [num(i + 1), x.nombre, pesos(x.neto), pesos(x.antes), x.antes > 0 ? <Var key="v" a={x.neto} b={x.antes} /> : <span key="n" style={{ color: VERDE }} className="font-bold">nuevo</span>, `${num(x.peso, 1)}%`])}
          />
          <p className="mt-1 text-[9.5px]" style={{ color: GRIS }}>Entre los 10 suman el {num(c.concentracion, 0)}% de lo facturado a mayoristas en el período.</p>

          <Titulo n="9">Clientes nuevos del período</Titulo>
          <p className="mb-1.5 text-[10px]" style={{ color: GRIS }}>Recibieron su primera entrega en estas {semanas} semanas.</p>
          <Tabla
            cols="2fr 0.9fr 1fr 1.1fr"
            cabecera={["Cliente", "Pedidos", "Unidades", "Facturación"]}
            vacio="No hubo clientes nuevos en el período."
            filas={c.nuevos.slice(0, 15).map((x) => [x.nombre, num(x.pedidos), num(x.uni), pesos(x.neto)])}
          />

          <Titulo n="10">Clientes que piden más</Titulo>
          <p className="mb-1.5 text-[10px]" style={{ color: GRIS }}>Al menos 25% más de unidades que en el período anterior.</p>
          <Tabla
            cols="2fr 1fr 1fr 0.9fr 1.1fr"
            cabecera={["Cliente", "Unidades antes", "Unidades ahora", "Variación", "Facturación ahora"]}
            vacio="Ningún cliente subió fuerte."
            filas={c.mas.slice(0, 10).map((x) => [x.nombre, num(x.uniB), num(x.uniA), <Var key="v" a={x.uniA} b={x.uniB} />, pesos(x.netoA)])}
          />
          <p className="mt-6 border-t pt-2 text-center text-[9px]" style={{ color: GRIS, borderColor: "#d3d0c7" }}>BACOLI Gestión · Reporte comercial · {larga(r.hoy)} · Desarrollado por IVÁN DÍAZ CRUPI</p>
        </section>
      </div>
    </div>
  );
}
