/** Orden del reparto de un día: primero por vehículo (en el orden en que salen), después por posición en su recorrido. Sin vehículo, al final. */
type ConRuta = { ordenDia: number; ordenRuta: number; salida: { orden: number } | null };
export const porReparto = (a: ConRuta, b: ConRuta) =>
  (a.salida?.orden ?? 9999) - (b.salida?.orden ?? 9999) || a.ordenRuta - b.ordenRuta || a.ordenDia - b.ordenDia;

/** Cada paquete trae 2 unidades (pedido del dueño: 500 paquetes = 1000 unidades). */
export const UNIDADES_POR_PAQUETE = 2;
/** Tope de costo de envío por pizza (pesos): la hoja de ruta avisa si una vuelta se pasa. */
export const TOPE_COSTO_POR_PIZZA = 275;

type RenglonRuta = { nombre?: string; unidad?: string; cantidad: number; sinCargo?: number; paquetesPor?: number };

/** Un número de paquetes con coma si es medio paquete (12,5). */
export const num = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace(".", ","));

type Clase = "tomate" | "cebolla" | "pizzas";
const sinTildes = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/**
 * Qué cuenta como pizza para producción: PREPIZZA TOMATE (con el combo napolitano) y PREPIZZA CEBOLLA, y las pizzas por unidad
 * (PIZZA MUZZARELLA, PIZZA JAMÓN, PIZZA FUGAZZETA). Todo lo demás (pizzeta, focaccia, envío, productos de la tienda…) no cuenta.
 */
const claseDe = (nombre = ""): Clase | null => {
  const n = sinTildes(nombre.toUpperCase());
  if (n.includes("PREPIZZA TOMATE") || n.includes("COMBO NAPOLITANO") || n.includes("COMBO TOSCANO") || n.includes("COMBO NAVIDE")) return "tomate";
  if (n.includes("PREPIZZA CEBOLLA")) return "cebolla";
  if (/PIZZA (MUZZARELLA|JAMON|FUGAZZETA)/.test(n)) return "pizzas";
  return null;
};

/** Pizzas (unidades) de un renglón: un paquete son 2 pizzas; por unidad, 1 pizza (el combo napolitano son 2 paquetes = 4 pizzas). */
const pizzasDe = (i: RenglonRuta) => (i.cantidad + (i.sinCargo ?? 0)) * (i.paquetesPor ?? 1) * (i.unidad === "unidad" ? 1 : UNIDADES_POR_PAQUETE);

/**
 * Pizzas (unidades) por clase, para producción. Cualquier otro producto no suma.
 */
export function unidadesPorSabor(items: RenglonRuta[]) {
  const r = { tomate: 0, cebolla: 0, pizzas: 0 };
  for (const i of items) {
    const c = claseDe(i.nombre);
    if (c) r[c] += pizzasDe(i);
  }
  return r;
}

/**
 * Lo pedido "como se pidió", sin dividir: paquetes (prepizzas y combos pedidos por paquete) y pizzas (lo pedido por unidad:
 * muzzarella, jamón, fugazzetta o una prepizza escrita por unidad). Pizzeta, focaccia y envío no cuentan.
 */
export function paquetesYPizzas(items: RenglonRuta[]) {
  let paquetes = 0, pizzas = 0;
  for (const i of items) {
    if (!claseDe(i.nombre)) continue;
    const cant = i.cantidad + (i.sinCargo ?? 0);
    if (i.unidad === "unidad") pizzas += cant; else paquetes += cant * (i.paquetesPor ?? 1);
  }
  return { paquetes, pizzas };
}

/**
 * Focaccias para producción, separadas por sabor. Cuentan: FOCACCIA (oliva) y FOCACCIA CHERRY, 2 de oliva por cada "COMBO NAPOLITANO + 2 FOCACCIA"
 * (el combo común no trae). Un nombre que termina en "X2" trae 2 unidades por cada una comprada ("FOCACCIA CHERRY Y ROMERO X2" = 2 cherry);
 * "OLIVA + CHERRY … X2" es un pack mixto: una de oliva y una de cherry (X2 = el total del pack, mitad y mitad).
 */
export function focacciasPorTipo(items: RenglonRuta[]) {
  const r = { oliva: 0, cherry: 0, pandulce: 0 };
  for (const i of items) {
    const nom = sinTildes((i.nombre ?? "").toUpperCase());
    const cant = i.cantidad + (i.sinCargo ?? 0);
    if (nom.includes("COMBO TOSCANO")) { r.oliva += i.cantidad; r.cherry += i.cantidad; continue; } // trae 1 focaccia de oliva y 1 de cherry por combo
    if (nom.includes("COMBO NAVIDE") && (nom.includes("OLIVA") || nom.includes("CHERRY"))) {
      // variantes del navideño: 1 oliva + 1 cherry, 2 de oliva o 2 de cherry por combo
      if (nom.includes("OLIVA") && nom.includes("CHERRY")) { r.oliva += i.cantidad; r.cherry += i.cantidad; }
      else if (nom.includes("OLIVA")) r.oliva += 2 * i.cantidad;
      else r.cherry += 2 * i.cantidad;
      continue;
    }
    if (nom.includes("COMBO NAVIDE")) { r.pandulce += 2 * i.cantidad; continue; } // combo navideño = napolitano + 2 focaccias de pan dulce
    if (nom.includes("COMBO NAPOLITANO")) { if (nom.includes("FOCACCIA")) r.oliva += 2 * i.cantidad; continue; } // solo el combo "+ 2 FOCACCIA" las trae
    const pan = nom.includes("PAN DULCE");
    const cherry = nom.includes("CHERRY");
    const oliva = nom.includes("OLIVA");
    if (!cherry && !pan && !nom.includes("FOCACCIA")) continue;
    const xs = [...nom.matchAll(/\bX\s*(\d+)\b/g)]; // "X2" en cualquier parte del nombre (ej. "… X2 UNIDADES", "(X2)")
    const x = xs.length ? xs[xs.length - 1] : null;
    const mixto = cherry && oliva;
    const unidades = x ? Number(x[1]) : mixto ? 2 : 1; // unidades que trae cada una comprada (el pack mixto sin "X" trae 1 de cada)
    if (mixto) { r.oliva += cant * (unidades / 2); r.cherry += cant * (unidades / 2); } // pack mixto
    else if (pan) r.pandulce += cant * unidades;
    else if (cherry) r.cherry += cant * unidades;
    else r.oliva += cant * unidades;
  }
  return r;
}

/** Total de focaccias (oliva + cherry). */
export function focacciasDe(items: RenglonRuta[]) {
  const f = focacciasPorTipo(items);
  return f.oliva + f.cherry + f.pandulce;
}

/** Pizzas de 19 cm (pedido del dueño: se cuentan siempre por UNIDAD, nunca como paquetes). */
const es19cm = (nombre = "") => /\b19\s*CM\b/.test(sinTildes(nombre.toUpperCase()));

/** Solo las prepizzas NAPOLITANAS (tomate, cebolla y los combos), en unidades (paquete = 2); las de 19 cm no entran. Para la hoja de ruta impresa y el costo. */
export function napolitanasPorSabor(items: RenglonRuta[]) {
  const r = { tomate: 0, cebolla: 0 };
  for (const i of items) {
    if (es19cm(i.nombre)) continue;
    const c = claseDe(i.nombre);
    if (c === "tomate" || c === "cebolla") r[c] += pizzasDe(i);
  }
  return r;
}

/**
 * "Otras pizzas" por UNIDAD: las de 19 cm (cualquier sabor) y las demás pizzas que no son la prepizza napolitana
 * (PIZZA MUZZARELLA, JAMÓN, FUGAZZETA…). No incluye focaccias, combos ni envío.
 */
export function otrasPizzasDe(items: RenglonRuta[]) {
  let total = 0;
  for (const i of items) {
    const n = sinTildes((i.nombre ?? "").toUpperCase());
    if (n.includes("FOCACCIA") || n.includes("COMBO")) continue;
    const c = claseDe(i.nombre);
    const cuenta = es19cm(i.nombre) || c === "pizzas" || (c === null && n.includes("PIZZA"));
    if (cuenta) total += (i.cantidad + (i.sinCargo ?? 0)) * (i.paquetesPor ?? 1);
  }
  return total;
}

/** Unidades que cuentan para el costo logístico: prepizzas napolitanas + otras pizzas (19 cm, muzzarella…) + focaccias. */
export function unidadesParaCosto(items: RenglonRuta[]) {
  const n = napolitanasPorSabor(items);
  return n.tomate + n.cebolla + otrasPizzasDe(items) + focacciasDe(items);
}

export const totalUnidades = (x: { tomate: number; cebolla: number; pizzas: number }) => x.tomate + x.cebolla + x.pizzas;

/** Paquetes de pizza = unidades ÷ 2 (una pizza por unidad es medio paquete): así Paquetes × 2 = Unidades siempre. */
export const bultosDe = (items: RenglonRuta[]) => totalUnidades(unidadesPorSabor(items)) / UNIDADES_POR_PAQUETE;

/** A dónde ir para "ubicar" un pedido: la hoja de ruta de su día (resaltado) o, si espera día, la lista de Pedidos. Cancelado: ningún lado. */
export function enlaceUbicar(p: { id: string; estado: string; fechaEntrega: Date | null }): string | null {
  if (p.estado === "CANCELADO") return null;
  if (p.fechaEntrega) return `/pedidos/dia/${p.fechaEntrega.toISOString().slice(0, 10)}?ver=${p.id}`;
  if (p.estado === "PENDIENTE" || p.estado === "NO_ENTREGADO") return `/pedidos?ver=${p.id}`;
  return null;
}

/** El costo de logística se carga SIN IVA en Vehículos y para los cálculos se usa el que lleva IVA (siempre 21%). */
export const IVA_LOGISTICA = 21;
export function conIvaLogistica(costo: number) {
  return Math.round(costo * (1 + IVA_LOGISTICA / 100) * 100) / 100;
}

/** Días de la semana en que se puede cargar un costo propio (n = getUTCDay: 1 lunes … 6 sábado), en el orden de la semana de BACOLI (martes a lunes). */
export const DIAS_COSTO = [
  { n: 2, corto: "Mar", largo: "Martes" },
  { n: 3, corto: "Mié", largo: "Miércoles" },
  { n: 4, corto: "Jue", largo: "Jueves" },
  { n: 5, corto: "Vie", largo: "Viernes" },
  { n: 6, corto: "Sáb", largo: "Sábado" },
  { n: 1, corto: "Lun", largo: "Lunes" },
];

/** Lee el campo `costosPorDia` de un vehículo ({"3": 130000}) y devuelve solo los valores válidos. */
export function costosPorDiaDe(json: unknown): Record<string, number> {
  const r: Record<string, number> = {};
  if (json && typeof json === "object" && !Array.isArray(json)) {
    for (const [k, v] of Object.entries(json as Record<string, unknown>)) {
      const n = Number(v);
      if (/^[0-6]$/.test(k) && v !== null && v !== "" && Number.isFinite(n) && n >= 0) r[k] = n;
    }
  }
  return r;
}

/** Costo (SIN IVA) de un vehículo en una fecha AAAA-MM-DD: el propio de ese día de la semana si lo tiene; si no, el de siempre; si no hay ninguno, null (se carga a mano). */
export function costoVehiculoEnFecha(v: { costoLogistico: unknown; costosPorDia?: unknown }, fecha: string): number | null {
  const dia = new Date(`${fecha}T12:00:00Z`).getUTCDay();
  const propio = costosPorDiaDe(v.costosPorDia)[String(dia)];
  if (propio !== undefined) return propio;
  return v.costoLogistico === null || v.costoLogistico === undefined ? null : Number(v.costoLogistico);
}

/** Los vehículos que cobran por hora tienen un mínimo de horas por día (de ahí para arriba se cobra lo estimado). */
export const HORAS_MINIMAS = 8;

/** Costo (SIN IVA) de una vuelta: por día = el valor del día; por hora = valor de la hora × horas estimadas (mínimo 8; sin cargar se toma el mínimo). Sin valor cargado para ese día = null. */
export function costoSalidaSinIva(v: { costoLogistico: unknown; costosPorDia?: unknown; tipoCobro?: string | null }, fecha: string, horas?: unknown): number | null {
  const tarifa = costoVehiculoEnFecha(v, fecha);
  if (tarifa === null) return null;
  if (v.tipoCobro !== "HORA") return tarifa;
  const h = horas === null || horas === undefined ? HORAS_MINIMAS : Number(horas);
  return Math.round(tarifa * Math.max(Number.isFinite(h) ? h : HORAS_MINIMAS, HORAS_MINIMAS) * 100) / 100;
}

/**
 * Productos "de afuera" de un grupo de pedidos: todo lo que NO es pizza, prepizza ni focaccia (latas, fideos, accesorios, pizzeta…), juntando
 * los iguales y sumando lo cobrado más lo sin cargo. No incluye el envío ni los combos (el combo cuenta como prepizza).
 */
export function otrosProductos(items: RenglonRuta[]) {
  const total = new Map<string, number>();
  for (const i of items) {
    const nombre = (i.nombre ?? "").trim();
    const n = sinTildes(nombre.toUpperCase());
    if (!nombre || i.paquetesPor === 0 || n.startsWith("ENVIO")) continue; // el envío no es un producto
    if (claseDe(nombre) || n.includes("COMBO NAPOLITANO") || otrasPizzasDe([i]) > 0) continue; // pizzas y prepizzas (incluidas las de 19 cm, que salen en "Otras pizzas")
    if (focacciasDe([i]) > 0) continue; // focaccias
    total.set(nombre.toUpperCase(), (total.get(nombre.toUpperCase()) ?? 0) + i.cantidad + (i.sinCargo ?? 0));
  }
  return [...total.entries()].map(([nombre, cantidad]) => ({ nombre, cantidad })).filter((x) => x.cantidad > 0).sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
}
