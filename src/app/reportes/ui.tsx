import type { ReactNode } from "react";

// Paleta de BACOLI en versión editorial: tinta casi negra, papel cálido, verde para lo bueno y rojo para lo que hay que atender.
export const VERDE = "#026433", ROJO = "#aa0e1d", CREMA = "#ede6c8", PAPEL = "#faf8f1", TINTA = "#1c1c1a", GRIS = "#75736b", LINEA = "#e5e1d4";

export const corta = (s: string) => `${Number(s.slice(8))}/${Number(s.slice(5, 7))}`;
export const larga = (s: string) => `${s.slice(8)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;
export const pesos = (n: number) => n.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });
export const num = (n: number, d = 0) => n.toLocaleString("es-AR", { maximumFractionDigits: d });
export const millones = (n: number) => {
  const a = Math.abs(n), s = n < 0 ? "−" : "";
  return a >= 1_000_000 ? `${s}$ ${(a / 1_000_000).toLocaleString("es-AR", { maximumFractionDigits: 1 })} M` : a >= 1000 ? `${s}$ ${Math.round(a / 1000)} mil` : `${s}${pesos(a)}`;
};
export const variacion = (a: number, b: number) => (b > 0 ? ((a - b) / b) * 100 : null);

// Etiqueta de variación: verde si mejora, rojo si empeora (con `inverso` al revés: p. ej. días entre pedidos).
export function Var({ a, b, inverso }: { a: number; b: number; inverso?: boolean }) {
  const v = variacion(a, b);
  if (v === null) return <span style={{ color: GRIS }}>—</span>;
  if (Math.abs(v) < 0.5) return <span style={{ color: GRIS }}>igual</span>;
  const bien = inverso ? v < 0 : v > 0;
  const c = bien ? VERDE : ROJO;
  return <span className="inline-block whitespace-nowrap rounded-full px-2 py-[1px] text-[10px] font-bold" style={{ color: c, background: `${c}14` }}>{v > 0 ? "▲" : "▼"} {num(Math.abs(v), 1)}%</span>;
}

export function Seccion({ id, n, kicker, titulo, bajada, children, corte }: { id: string; n: string; kicker: string; titulo: string; bajada?: string; children: ReactNode; corte?: boolean }) {
  return (
    <section id={id} className={`mx-auto w-full max-w-[210mm] scroll-mt-28 bg-white px-[13mm] py-[11mm] text-[11.5px] shadow-sm print:max-w-none print:scroll-mt-0 print:p-0 print:shadow-none ${corte ? "print:break-before-page" : ""}`} style={{ color: TINTA, fontFamily: "Helvetica, Arial, sans-serif" }}>
      <div className="mb-5 flex items-start gap-3">
        <span className="text-[34px] font-extralight leading-none" style={{ color: VERDE }}>{n}</span>
        <div className="min-w-0 flex-1 border-l pl-3" style={{ borderColor: LINEA }}>
          <p className="text-[9px] font-bold uppercase tracking-[0.22em]" style={{ color: GRIS }}>{kicker}</p>
          <p className="mt-0.5 text-[20px] font-bold leading-tight tracking-tight">{titulo}</p>
          {bajada && <p className="mt-1 max-w-[150mm] text-[11.5px] leading-snug" style={{ color: GRIS }}>{bajada}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

export const SubTitulo = ({ children }: { children: ReactNode }) => <p className="mb-2 mt-6 text-[10px] font-bold uppercase tracking-[0.18em]" style={{ color: VERDE }}>{children}</p>;

export function Accion({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className="mt-5 break-inside-avoid rounded-md border-l-[3px] px-4 py-3" style={{ background: `${CREMA}66`, borderColor: VERDE }}>
      <p className="text-[9px] font-bold uppercase tracking-[0.2em]" style={{ color: VERDE }}>{titulo}</p>
      <div className="mt-1 space-y-1 text-[11.5px] leading-snug">{children}</div>
    </div>
  );
}

// Barras que salen del centro: verde hacia la derecha (suma), rojo hacia la izquierda (resta).
export function Divergente({ filas }: { filas: { nombre: string; sub?: string; delta: number; derecha: ReactNode }[] }) {
  const max = Math.max(1, ...filas.map((f) => Math.abs(f.delta)));
  return (
    <div>
      {filas.map((f) => (
        <div key={f.nombre} className="grid break-inside-avoid items-center gap-3 border-b py-1.5" style={{ gridTemplateColumns: "1.5fr 2.3fr 1.2fr", borderColor: LINEA }}>
          <div className="min-w-0"><p className="truncate font-semibold">{f.nombre}</p>{f.sub && <p className="truncate text-[9.5px]" style={{ color: GRIS }}>{f.sub}</p>}</div>
          <div className="relative h-4">
            <div className="absolute inset-y-0 left-1/2 w-px" style={{ background: "#c9c5b6" }} />
            <div className="absolute top-[3px] h-[10px] rounded-sm" style={{ background: f.delta < 0 ? ROJO : VERDE, [f.delta < 0 ? "right" : "left"]: "50%", width: `${(Math.abs(f.delta) / max) * 50}%`, minWidth: f.delta === 0 ? 0 : 2 }} />
          </div>
          <div className="text-right tabular-nums">{f.derecha}</div>
        </div>
      ))}
    </div>
  );
}

export function Barras({ items, fmt, promedio }: { items: { label: string; valor: number; enCurso: boolean }[]; fmt: (n: number) => string; promedio?: number }) {
  const max = Math.max(1, ...items.map((i) => i.valor), promedio ?? 0);
  return (
    <div className="relative flex h-[110px] items-end gap-[5px] border-b pt-5" style={{ borderColor: "#c9c5b6" }}>
      {promedio !== undefined && promedio > 0 && (
        <div className="pointer-events-none absolute inset-x-0 border-t border-dashed" style={{ bottom: `${(promedio / max) * 80}%`, borderColor: ROJO }}>
          <span className="absolute -top-3.5 right-0 bg-white pl-1 text-[8px] font-semibold" style={{ color: ROJO }}>promedio {fmt(promedio)}</span>
        </div>
      )}
      {items.map((i) => (
        <div key={i.label} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end">
          <span className="mb-0.5 text-[8px] font-semibold tabular-nums" style={{ color: GRIS }}>{fmt(i.valor)}</span>
          <div className="w-full rounded-t" style={{ height: `${(i.valor / max) * 80}%`, minHeight: i.valor > 0 ? 2 : 0, background: i.enCurso ? "transparent" : VERDE, border: i.enCurso ? `1px dashed ${VERDE}` : undefined }} />
        </div>
      ))}
    </div>
  );
}
export const Etiquetas = ({ items }: { items: { clave: string; texto: string; enCurso: boolean }[] }) => (
  <div className="flex gap-[5px] pt-1">{items.map((s) => <span key={s.clave} className="min-w-0 flex-1 text-center text-[8px] leading-tight" style={{ color: GRIS }}>{s.texto}{s.enCurso && <><br /><i>en curso</i></>}</span>)}</div>
);

// Tabla liviana de grilla (no <table>: el estilo global le agrega relleno a las celdas).
export function Tabla({ cols, cabecera, filas, vacio }: { cols: string; cabecera: string[]; filas: ReactNode[][]; vacio?: string }) {
  return (
    <div>
      <div className="grid gap-2 border-b-2 px-1 pb-1 text-[8.5px] font-bold uppercase tracking-[0.12em]" style={{ gridTemplateColumns: cols, color: GRIS, borderColor: TINTA }}>
        {cabecera.map((c, i) => <span key={i} className={i === 0 ? "" : "text-right"}>{c}</span>)}
      </div>
      {filas.length === 0 && <p className="border-b px-1 py-2 italic" style={{ color: GRIS, borderColor: LINEA }}>{vacio ?? "Sin datos."}</p>}
      {filas.map((f, r) => (
        <div key={r} className="grid break-inside-avoid items-center gap-2 border-b px-1 py-1.5" style={{ gridTemplateColumns: cols, borderColor: LINEA }}>
          {f.map((c, i) => <span key={i} className={`min-w-0 ${i === 0 ? "truncate font-semibold" : "text-right tabular-nums"}`}>{c}</span>)}
        </div>
      ))}
    </div>
  );
}

