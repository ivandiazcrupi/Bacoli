import "server-only";
import { createHash, randomBytes } from "crypto";
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import { htmlATexto } from "@/lib/empretienda-mail";

/**
 * Conexión con el panel de Empretienda (panel.empretienda.com) para completar los datos del comprador, que el mail nuevo ya no trae.
 * El panel entra con Auth0 (auth0.empretienda.com) y pide los datos a api.empretienda.com. Usuario y clave: EMPRETIENDA_USUARIO / EMPRETIENDA_CLAVE
 * (variables de Railway; nunca en el código). Si Empretienda pide un código por mail, se lee solo de la casilla de Gmail (solo lectura).
 * PRIMERA VERSIÓN: `probarConexion` va paso a paso y cuenta en qué paso llegó (sin datos personales), para ajustar sin ver el panel.
 */

const AUTH = "https://auth0.empretienda.com";
const CLIENT_ID = "Kzsbi2SzTmTYF5tZnKOPN63wYpaDACMV";
const REDIRECT = "https://panel.empretienda.com";
const AUDIENCE = "https://www.empretienda.com";
const API = "https://api.empretienda.com";
const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

const b64 = (b: Buffer) => b.toString("base64url");

let avanceGlobal: ((t: string) => void) | null = null;

class Jar {
  private c = new Map<string, string>();
  guardar(res: Response) {
    for (const s of res.headers.getSetCookie?.() ?? []) { const [par] = s.split(";"); const i = par.indexOf("="); if (i > 0) this.c.set(par.slice(0, i).trim(), par.slice(i + 1).trim()); }
  }
  get() { return [...this.c].map(([k, v]) => `${k}=${v}`).join("; "); }
}

/** Sigue las redirecciones a mano (con cookies) hasta una pantalla final o hasta que el destino sea el panel con el `code`. */
async function ir(jar: Jar, url: string, init: RequestInit = {}, max = 12): Promise<{ res: Response; url: string; html: string; code?: string; paso: string[] }> {
  const paso: string[] = [];
  let actual = url;
  let metodo = init;
  for (let i = 0; i < max; i++) {
    const res = await fetch(actual, { ...metodo, signal: AbortSignal.timeout(10_000), redirect: "manual", headers: { "user-agent": UA, cookie: jar.get(), accept: "text/html,application/json", ...(metodo.headers as Record<string, string> | undefined) } });
    jar.guardar(res);
    const loc = res.headers.get("location");
    paso.push(`${res.status} ${new URL(actual).host}${new URL(actual).pathname}`);
    if (i === 0) avanceGlobal?.(`   → ${res.status} ${new URL(actual).host}${new URL(actual).pathname}`);
    if (loc && res.status >= 300 && res.status < 400) {
      const sig = new URL(loc, actual).toString();
      if (sig.startsWith(REDIRECT)) { const u = new URL(sig); return { res, url: sig, html: "", code: u.searchParams.get("code") ?? undefined, paso }; }
      actual = sig; metodo = {}; // después de una redirección se sigue con GET
      continue;
    }
    return { res, url: actual, html: await res.text(), paso };
  }
  return { res: new Response(null, { status: 599 }), url: actual, html: "", paso: [...paso, "demasiadas redirecciones"] };
}

const campos = (html: string) => {
  const out: Record<string, string> = {};
  for (const m of html.matchAll(/<input[^>]*>/gi)) {
    const t = m[0];
    const name = t.match(/name="([^"]+)"/i)?.[1];
    if (name) out[name] = (t.match(/value="([^"]*)"/i)?.[1] ?? "").replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/&amp;/g, "&");
  }
  return out;
};
const accion = (html: string, base: string) => { const a = html.match(/<form[^>]*action="([^"]*)"/i)?.[1]; return new URL(a ? a.replace(/&amp;/g, "&") : "", base).toString(); };

/** Busca en la casilla de Gmail el código de verificación que mandó Empretienda/Auth0 en los últimos minutos. */
async function leerCodigoDeMail(desde: Date): Promise<string | null> {
  const user = process.env.GMAIL_USUARIO, pass = (process.env.GMAIL_CLAVE_APP ?? "").replace(/\s+/g, "");
  if (!user || !pass) return null;
  const client = new ImapFlow({ host: "imap.gmail.com", port: 993, secure: true, auth: { user, pass }, logger: false, greetingTimeout: 10_000, socketTimeout: 20_000 });
  client.on("error", () => {});
  try {
    await client.connect();
    const lock = await client.getMailboxLock("INBOX", { readOnly: true });
    try {
      const uids = (await client.search({ since: new Date(desde.getTime() - 86_400_000) }, { uid: true })) || [];
      for (const uid of uids.slice(-30).reverse()) {
        const msg = await client.fetchOne(String(uid), { source: true, internalDate: true }, { uid: true });
        if (!msg || !msg.source) continue;
        if (msg.internalDate && new Date(msg.internalDate) < desde) continue;
        const mail = await simpleParser(msg.source);
        const de = `${mail.from?.text ?? ""} ${mail.subject ?? ""}`;
        if (!/auth0|empretienda|c[oó]digo|verificaci/i.test(de)) continue;
        const texto = typeof mail.html === "string" ? htmlATexto(mail.html) : (mail.text ?? "");
        const cod = texto.match(/(?<!\d)(\d{6})(?!\d)/)?.[1];
        if (cod) return cod;
      }
    } finally { lock.release(); }
    await client.logout();
  } catch { try { client.close(); } catch { /* cerrada */ } }
  return null;
}

export type Conexion = { ok: boolean; token?: string; pasos: string[] };

/** Entra al panel como lo haría una persona y devuelve el token. `pasos` cuenta qué pasó (sin datos personales ni claves). */
export async function entrarAlPanel(pasos: string[] = []): Promise<Conexion> {
  const usuario = process.env.EMPRETIENDA_USUARIO, clave = process.env.EMPRETIENDA_CLAVE;
  if (!usuario || !clave) {
    const parecidas = Object.keys(process.env).filter((k) => /empre|tienda|gmail/i.test(k)).map((k) => `"${k}"${process.env[k] ? "" : " (vacía)"}`);
    return { ok: false, pasos: [`Faltan las variables EMPRETIENDA_USUARIO y EMPRETIENDA_CLAVE en Railway (usuario: ${usuario ? "sí" : "no"}, clave: ${clave ? "sí" : "no"}).`, `Variables con nombre parecido que ve el sistema: ${parecidas.join(", ") || "ninguna"}.`] };
  }
  avanceGlobal = (t) => pasos.push(t);
  pasos.push("0. Empiezo: abro la pantalla de ingreso de Empretienda…");
  const jar = new Jar();
  const verifier = b64(randomBytes(32));
  const challenge = b64(createHash("sha256").update(verifier).digest());
  const state = b64(randomBytes(16));
  const url = `${AUTH}/authorize?${new URLSearchParams({ response_type: "code", client_id: CLIENT_ID, redirect_uri: REDIRECT, scope: "openid profile email", audience: AUDIENCE, code_challenge: challenge, code_challenge_method: "S256", state, response_mode: "query" })}`;
  try {
    let r = await ir(jar, url);
    pasos.push(`1. Pantalla de ingreso: ${r.paso.join(" → ")}`);
    if (!/<form/i.test(r.html)) { pasos.push("   No encontré el formulario de ingreso (¿pide verificación 'no soy un robot'?)."); return { ok: false, pasos }; }
    const f1 = campos(r.html);
    pasos.push(`   Campos del formulario: ${Object.keys(f1).join(", ") || "(ninguno)"}${/captcha/i.test(r.html) ? " · HAY CAPTCHA" : ""}`);
    const desde = new Date();
    const enviar = async (campo: Record<string, string>, extra: Record<string, string>) => {
      const cuerpo = new URLSearchParams({ ...campo, ...extra });
      return ir(jar, accion(r.html, r.url), { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", origin: AUTH, referer: r.url }, body: cuerpo.toString() });
    };
    let campo = f1;
    for (let etapa = 2; etapa < 7 && !r.code; etapa++) {
      const nombres = Object.keys(campo);
      if (nombres.includes("password")) {
        r = await enviar(campo, { username: usuario, password: clave });
        pasos.push(`${etapa}. Pantalla de la clave: envío usuario y clave: ${r.paso.join(" → ")}`);
      } else if (nombres.some((k) => /^code$|otp/i.test(k))) {
        pasos.push(`${etapa}. Empretienda pidió un código por mail; lo busco en la casilla de Gmail…`);
        let cod: string | null = null;
        for (let i = 0; i < 6 && !cod; i++) { await new Promise((ok) => setTimeout(ok, 5000)); pasos.push(`   …busco el código (intento ${i + 1} de 6)`); cod = await leerCodigoDeMail(desde); }
        if (!cod) { pasos.push("   No encontré el código en la casilla (¿llega a otra casilla distinta de GMAIL_USUARIO?)."); return { ok: false, pasos }; }
        pasos.push("   Encontré el código y lo envío.");
        r = await enviar(campo, { [nombres.find((k) => /^code$|otp/i.test(k)) as string]: cod });
        pasos.push(`   Respuesta al código: ${r.paso.join(" → ")}`);
      } else if (nombres.includes("username")) {
        r = await enviar(campo, { username: usuario });
        pasos.push(`${etapa}. Pantalla del usuario: envío el usuario: ${r.paso.join(" → ")}`);
      } else {
        const msg = htmlATexto(r.html).split("\n").slice(0, 12).join(" | ").slice(0, 300);
        pasos.push(`${etapa}. Pantalla que no reconozco (campos: ${nombres.join(", ") || "ninguno"}). Dice: ${msg}`);
        return { ok: false, pasos };
      }
      if (r.code) break;
      if (!/<form/i.test(r.html)) { pasos.push("   La respuesta no trae formulario ni permiso de entrada."); return { ok: false, pasos }; }
      const error = htmlATexto(r.html).split("\n").filter((l) => /incorrect|inv[aá]lid|wrong|error|bloquead|blocked|no coincide|wrong/i.test(l)).slice(0, 2).join(" | ");
      if (error) pasos.push(`   Empretienda dice: ${error}`);
      campo = campos(r.html);
      pasos.push(`   Siguiente pantalla con campos: ${Object.keys(campo).join(", ") || "(ninguno)"}`);
    }
    if (!r.code) { pasos.push("   No llegué a recibir el permiso de entrada (code)."); return { ok: false, pasos }; }
    const tk = await fetch(`${AUTH}/oauth/token`, { method: "POST", signal: AbortSignal.timeout(10_000), headers: { "content-type": "application/json", "user-agent": UA }, body: JSON.stringify({ grant_type: "authorization_code", client_id: CLIENT_ID, code: r.code, code_verifier: verifier, redirect_uri: REDIRECT }) });
    const j = (await tk.json().catch(() => ({}))) as { access_token?: string; error_description?: string };
    if (!j.access_token) { pasos.push(`4. No se pudo obtener el token (${tk.status}${j.error_description ? ": " + j.error_description : ""}).`); return { ok: false, pasos }; }
    pasos.push("4. Entré al panel: token obtenido.");
    return { ok: true, token: j.access_token, pasos };
  } catch (e) {
    const m = (e as Error).name === "TimeoutError" ? "un paso tardó más de 15 segundos sin responder (puede que Empretienda bloquee el acceso desde el servidor)" : (e as Error).message;
    pasos.push(`Error: ${m}`);
    return { ok: false, pasos };
  }
}

/** Primera prueba: entra y pide el listado de ventas. Cuenta qué estructura devuelve (nombres de campos, nunca los datos). */
export async function probarConexion(): Promise<{ ok: boolean; texto: string }> {
  const avance: string[] = [];
  let fin = false;
  const c = await Promise.race([
    entrarAlPanel(avance).then((x) => { fin = true; return x; }),
    new Promise<Conexion>((ok) => setTimeout(() => ok({ ok: false, pasos: [...avance, `La prueba tardó más de 90 segundos y se cortó${fin ? "" : avance.length ? " (después del último paso de arriba)" : " (ni siquiera cargó la pantalla de ingreso)"}.`] }), 90_000)),
  ]);
  const lineas = [...c.pasos];
  if (!c.ok || !c.token) return { ok: false, texto: lineas.join("\n") };
  for (const ruta of ["/sales?page=0&limit=3&sort=1&archived=0", "/ventas?page=0&limit=3&sort=1&archived=0", "/orders?page=0&limit=3"]) {
    try {
      const res = await fetch(`${API}${ruta}`, { signal: AbortSignal.timeout(10_000), headers: { authorization: `Bearer ${c.token}`, "user-agent": UA, accept: "application/json" } });
      const txt = await res.text();
      let forma = "";
      try {
        const j = JSON.parse(txt) as unknown;
        const primero = (Array.isArray(j) ? j[0] : (j as Record<string, unknown>)?.data ?? (j as Record<string, unknown>)?.sales ?? j) as unknown;
        const muestra = Array.isArray(primero) ? primero[0] : primero;
        forma = `campos: ${muestra && typeof muestra === "object" ? Object.keys(muestra as object).slice(0, 40).join(", ") : typeof muestra}`;
      } catch { forma = `respuesta no JSON (${txt.slice(0, 80).replace(/\s+/g, " ")})`; }
      lineas.push(`5. GET ${ruta} → ${res.status} · ${forma}`);
      if (res.ok) break;
    } catch (e) { lineas.push(`5. GET ${ruta} → error ${(e as Error).message}`); }
  }
  return { ok: true, texto: lineas.join("\n") };
}
