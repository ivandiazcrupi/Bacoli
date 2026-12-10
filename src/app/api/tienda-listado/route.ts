import { esPersonalDeOficina } from "@/lib/roles";
import { exigirUsuario } from "@/lib/session";

// Subida del listado de ventas de Empretienda (.xlsx): trae los pedidos nuevos y completa los datos que faltan.
// Es una ruta aparte (no una server action) para que cualquier error se vea completo en el cartel.
export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const usuario = await exigirUsuario();
    if (!esPersonalDeOficina(usuario.rol)) return Response.json({ ok: false, mensaje: "No tenés permiso." }, { status: 403 });
    const archivo = (await req.formData()).get("archivo");
    if (!(archivo instanceof File) || archivo.size === 0) return Response.json({ ok: false, mensaje: "Elegí el archivo .xlsx que bajaste de Empretienda." });
    if (archivo.size > 10_000_000) return Response.json({ ok: false, mensaje: "El archivo es demasiado grande." });
    const { importarPedidosWeb } = await import("@/lib/empretienda");
    const { completarDesdeListado } = await import("@/lib/empretienda-listado");
    let traidos = "";
    try { traidos = `${(await importarPedidosWeb()).mensaje}\n\n`; } catch (e) { traidos = `No pude traer los pedidos nuevos de los mails (${(e as Error).message}).\n\n`; console.error("[tienda] importar en listado", e); }
    const r = await completarDesdeListado(Buffer.from(await archivo.arrayBuffer()));
    return Response.json({ ok: r.ok, mensaje: `${traidos}${r.mensaje}` });
  } catch (e) {
    console.error("[tienda] falló el listado", e);
    return Response.json({ ok: false, mensaje: `No se pudo procesar el listado: ${(e as Error).message ?? e}` });
  }
}
