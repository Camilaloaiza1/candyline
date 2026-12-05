/**
 * rutas/sesion.js — Login, datos de la sesión (usuario + menú) y logout.
 *
 * Rutas:
 *   POST   /api/sesion  {correo, clave}  → reserva una conexión, llama
 *          pkg_seguridad.sp_establecer_usuario UNA vez y la deja ligada a la sesión web.
 *   GET    /api/sesion                   → {usuario, menu (árbol), permisos}
 *   DELETE /api/sesion                   → sp_cerrar_sesion y libera la conexión.
 *
 * Excepción documentada (a) a "solo vistas y paquetes": el login lee
 *   SELECT id, contrasena FROM usuarios WHERE correo = LOWER(TRIM(:correo)) AND activo = 1
 * porque la contraseña no está (ni debe estar) en ninguna vista. Cualquier fallo responde
 * siempre "Correo o contraseña incorrectos".
 */
import { promisify } from 'node:util';
import { verificarClave, MENSAJE_LOGIN_FALLIDO } from '../autenticacion.js';
import { construirArbol } from '../menu.js';
import { texto } from '../validacion.js';
import { cursor, fila, filas } from '../bd/consultas.js';
import { enSesion } from './comun.js';

export function rutasSesion(api, { pool, gestor }) {
  api.post('/sesion', async (req, res, next) => {
    let con;
    try {
      const correo = texto(req.body?.correo, 'correo', { max: 150 });
      const clave = String(req.body?.clave ?? '');
      await gestor.cerrar(req.sessionID); // si ya tenía sesión, se libera antes
      con = await pool.getConnection();
      const u = await fila(con,
        'SELECT id, contrasena FROM usuarios WHERE correo = LOWER(TRIM(:correo)) AND activo = 1', { correo });
      if (!u || !(await verificarClave(clave, u.contrasena))) {
        await con.close();
        con = null;
        return res.status(401).json({ mensaje: MENSAJE_LOGIN_FALLIDO });
      }
      await con.execute('BEGIN pkg_seguridad.sp_establecer_usuario(:correo); END;', { correo });
      await con.commit();
      await promisify(req.session.regenerate.bind(req.session))();
      req.session.correo = correo.toLowerCase();
      gestor.abrir(req.sessionID, con, { correo: correo.toLowerCase(), usuarioId: u.id });
      con = null;
      res.json(await gestor.ejecutar(req.sessionID, datosSesion));
    } catch (e) {
      if (con) await con.close().catch(() => {});
      next(e);
    }
  });

  api.get('/sesion', enSesion(gestor, datosSesion));

  api.delete('/sesion', async (req, res, next) => {
    try {
      await gestor.cerrar(req.sessionID);
      req.session.destroy(() => res.json({ ok: true }));
    } catch (e) { next(e); }
  });
}

async function datosSesion(con) {
  const menu = construirArbol(await cursor(con, 'BEGIN pkg_seguridad.sp_menu_usuario(:cur); END;'));
  const usuario = await fila(con, `
    SELECT u.id, u.correo, u.fn_nombre_completo() AS nombre, u.fn_perfil() AS perfil
      FROM ov_usuarios u WHERE u.id = pkg_seguridad.fn_usuario_actual`);
  const permisos = (await filas(con, `
    SELECT p.codigo FROM ov_permisos p WHERE p.activo = 1 AND pkg_seguridad.fn_tiene_permiso(p.codigo) = 1`))
    .map(p => p.codigo);
  return { usuario, menu, permisos };
}
