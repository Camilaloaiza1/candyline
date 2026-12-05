/**
 * sesiones.js — Gestor "una sesión web = una sesión Oracle".
 *
 * Uso:
 *   const g = crearGestorSesiones({ minutosInactividad: 30 });
 *   g.abrir(req.sessionID, conexion, { correo, usuarioId });   // tras el login
 *   const filas = await g.ejecutar(req.sessionID, con => con.execute(...));
 *   await g.cerrar(req.sessionID);                               // logout
 *   setInterval(() => g.barrer(), 60_000);                       // vencimiento
 *
 * Por qué: pkg_seguridad guarda el usuario en variables de paquete, que viven en la
 * sesión Oracle. sp_establecer_usuario se llama UNA vez al hacer login (llamarlo por
 * request llenaría AUDITORIAS: actualiza usuarios.ultimo_acceso). Por eso cada sesión
 * web reserva una conexión del pool mientras dure.
 * Notas:
 *  - Los requests de una sesión corren en fila (cola de promesas) sobre su conexión:
 *    COMMIT al terminar bien, ROLLBACK si falla (todo o nada por request).
 *  - cerrar() y barrer() llaman pkg_seguridad.sp_cerrar_sesion antes de devolver la
 *    conexión al pool, para que el siguiente usuario no herede la sesión.
 *  - Con poolMax = 5 caben 5 sesiones a la vez; la sexta recibe NJS-040 (503).
 */
import { errorApp } from '../errores.js';

export function crearGestorSesiones({ minutosInactividad = 30, reloj = Date.now } = {}) {
  const sesiones = new Map(); // sid → { conexion, datos, cola, ultimoUso }

  function encolar(s, trabajo) {
    const resultado = s.cola.then(trabajo, trabajo);
    s.cola = resultado.catch(() => {});
    return resultado;
  }

  async function liberar(s) {
    try {
      await s.conexion.execute('BEGIN pkg_seguridad.sp_cerrar_sesion; END;');
      await s.conexion.commit();
    } catch { /* la conexión pudo morir: igual se intenta devolver */ }
    try { await s.conexion.close(); } catch { /* ya cerrada */ }
  }

  return {
    abrir(sid, conexion, datos = {}) {
      sesiones.set(sid, { conexion, datos, cola: Promise.resolve(), ultimoUso: reloj() });
    },

    datos(sid) {
      return sesiones.get(sid)?.datos ?? null;
    },

    cantidad() {
      return sesiones.size;
    },

    ejecutar(sid, fn) {
      const s = sesiones.get(sid);
      if (!s) return Promise.reject(errorApp('Sesión vencida. Ingrese de nuevo.', 401));
      s.ultimoUso = reloj();
      return encolar(s, async () => {
        try {
          const r = await fn(s.conexion);
          await s.conexion.commit();
          return r;
        } catch (e) {
          try { await s.conexion.rollback(); } catch { /* conexión caída */ }
          throw e;
        } finally {
          s.ultimoUso = reloj();
        }
      });
    },

    async cerrar(sid) {
      const s = sesiones.get(sid);
      if (!s) return;
      sesiones.delete(sid);
      await encolar(s, () => liberar(s));
    },

    async barrer() {
      const limite = reloj() - minutosInactividad * 60_000;
      const vencidas = [...sesiones].filter(([, s]) => s.ultimoUso < limite).map(([sid]) => sid);
      for (const sid of vencidas) await this.cerrar(sid);
      return vencidas;
    },

    async cerrarTodas() {
      for (const sid of [...sesiones.keys()]) await this.cerrar(sid);
    },
  };
}
