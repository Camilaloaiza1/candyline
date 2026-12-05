/**
 * ayuda.js — Utilidades de las pruebas de integración (no es un archivo de pruebas).
 *
 * Uso:
 *   const app = await iniciarApp();            // servidor real en un puerto libre, esquema de prueba
 *   const admin = cliente(app.base);
 *   await admin.login('admin');                // usuarios de tests/bd/credenciales-prueba.js
 *   const { estado, datos } = await admin.get('/api/pedidos');
 *   await app.cerrar();
 * Notas: requiere el esquema C##CANDYLINE_PRUEBA (npm run bd:prueba:crear). Cada cliente
 *   guarda su propia cookie de sesión, así que cada uno es una sesión Oracle distinta.
 */
import { once } from 'node:events';
import { leerConfig } from '../../src/config.js';
import { crearPool } from '../../src/bd/pool.js';
import { crearGestorSesiones } from '../../src/bd/sesiones.js';
import { crearApp } from '../../src/app.js';
import { CLAVE_PRUEBA, USUARIOS_PRUEBA } from '../bd/credenciales-prueba.js';

export async function iniciarApp({ queueTimeout } = {}) {
  const cfg = leerConfig({ prueba: true });
  const pool = await crearPool(cfg, { queueTimeout });
  const gestor = crearGestorSesiones();
  const servidor = crearApp({ pool, gestor, cfg }).listen(0, '127.0.0.1');
  await once(servidor, 'listening');
  return {
    base: `http://127.0.0.1:${servidor.address().port}`,
    pool, // para pruebas que llaman a la base directamente (p. ej. reglas de PKG_USUARIOS)
    async cerrar() {
      await gestor.cerrarTodas();
      servidor.closeAllConnections();
      servidor.close();
      await pool.close(0);
    },
  };
}

export function cliente(base) {
  let cookie = '';
  async function pedir(metodo, ruta, cuerpo) {
    const r = await fetch(base + ruta, {
      method: metodo,
      headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
    const sc = r.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    let datos = null;
    try { datos = await r.json(); } catch { /* sin cuerpo */ }
    return { estado: r.status, datos };
  }
  return {
    get: ruta => pedir('GET', ruta),
    post: (ruta, cuerpo = {}) => pedir('POST', ruta, cuerpo),
    put: (ruta, cuerpo = {}) => pedir('PUT', ruta, cuerpo),
    del: ruta => pedir('DELETE', ruta),
    login: (quien, clave = CLAVE_PRUEBA) => pedir('POST', '/api/sesion', { correo: USUARIOS_PRUEBA[quien] ?? quien, clave }),
    logout: () => pedir('DELETE', '/api/sesion'),
  };
}

/** Recorre el árbol del menú y devuelve sus rutas (solo las hojas con ruta). */
export const rutasDelMenu = arbol => arbol.flatMap(o => [o.ruta, ...rutasDelMenu(o.hijos)]).filter(Boolean);
