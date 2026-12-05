/*
 * api.js — Cliente de la API del servidor (fetch con la cookie de sesión).
 *
 * Uso: const pedidos = await api.get('/pedidos?fase=CURSO');
 *      await api.post('/pedidos/5/fase', { fase: 'EMPACADO' });
 *      try { ... } catch (e) { mostrarError(e); }
 * Notas:
 *  - Un error de la API llega como ErrorApi {estado, codigo, mensaje}. mostrarError lo pinta
 *    con el código ORA visible a propósito (p. ej. "ORA-20014  La existencia real…"): así el
 *    usuario puede reportarlo y se cruza con la pantalla Excepciones.
 *  - 401 (sesión vencida o sin sesión) avisa a app.js para volver al login.
 */
import { toast, esc } from './util.js';

export class ErrorApi extends Error {
  constructor(estado, cuerpo) {
    super(cuerpo?.mensaje || `Error ${estado}`);
    this.estado = estado;
    this.codigo = cuerpo?.codigo ?? null;
  }
}

let alPerderSesion = () => {};
export const siPierdeSesion = fn => { alPerderSesion = fn; };

async function pedir(metodo, ruta, cuerpo) {
  let r;
  try {
    r = await fetch('/api' + ruta, {
      method: metodo,
      headers: cuerpo === undefined ? {} : { 'content-type': 'application/json' },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
      credentials: 'same-origin',
    });
  } catch {
    throw new ErrorApi(0, { mensaje: 'No hay conexión con el servidor' });
  }
  let datos = null;
  try { datos = await r.json(); } catch { /* sin cuerpo */ }
  if (!r.ok) {
    const e = new ErrorApi(r.status, datos);
    if (r.status === 401 && ruta !== '/sesion') alPerderSesion(e);
    throw e;
  }
  return datos;
}

export const api = {
  get: ruta => pedir('GET', ruta),
  post: (ruta, cuerpo = {}) => pedir('POST', ruta, cuerpo),
  put: (ruta, cuerpo = {}) => pedir('PUT', ruta, cuerpo),
  del: ruta => pedir('DELETE', ruta),
};

/** "ORA-20014" a partir de -20014. */
export const codigoOra = c => (c ? `ORA-${String(Math.abs(c)).padStart(5, '0')}` : '');

/** HTML del error con su código ORA (para toasts y avisos en formularios). */
export const htmlError = e => `${e.codigo ? `<span class="ora">${codigoOra(e.codigo)}</span>` : ''}${esc(e.message)}`;

export function mostrarError(e) {
  if (e?.estado === 401) return; // app.js ya llevó al login
  toast(htmlError(e), true);
}
