import { esPersonalDeOficina } from "@/lib/roles";
import { exigirUsuario } from "@/lib/session";

// Carga única: completa los pedidos de la tienda con los datos de los mails de los últimos 60 días (solo llena lo vacío).
export const maxDuration = 120;

export async function POST() {
  try {
    const usuario = await exigirUsuario();
    if (!esPersonalDeOficina(usuario.rol)) return Response.json({ ok: false, mensaje: "No tenés permiso." }, { status: 403 });
    const { completarPedidosDesdeMails } = await import("@/lib/empretienda");
    return Response.json(await completarPedidosDesdeMails(60));
  } catch (e) {
    console.error("[tienda] falló completar desde mails", e);
    return Response.json({ ok: false, mensaje: `No se pudo completar: ${(e as Error).message ?? e}` });
  }
}
