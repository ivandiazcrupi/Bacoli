// Prueba del formato nuevo del mail de Empretienda (dic. 2026; datos inventados). Uso: npx tsx scripts/probar-mail-nuevo.ts
import { leerMailOrden } from "../src/lib/empretienda-mail";
const m = `¡Felicitaciones, tenés una nueva orden!
Número de orden:
#15210
Método de pago:
Transferencia
Estado del pago:
Pendiente
Método de envío:
Envío GRATIS: CABA
Productos (2)
PREPIZZA NAPOLITANA X4
Cantidad: 1 ·
$16325.00 c/u
$16325.00
FOCACCIA PAN DULCE X2
Cantidad: 1 · $7950.00 c/u
$7950.00
Subtotal:
$24275.00
Descuento por método de pago:
-$971.00
Total:
$18449.00
Nombre: Ana
Calle: Cabildo
Número: 100
Código postal: 1426`;
const r = leerMailOrden(m);
console.log(JSON.stringify(r, null, 1));
if (!r || r.orden !== "15210" || r.monto !== 18449 || r.renglones.length !== 2 || r.renglones[0].tomate !== 2) throw new Error("mal");
