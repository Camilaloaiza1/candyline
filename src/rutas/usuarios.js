/**
 * rutas/usuarios.js — Usuarios de la aplicación (iteración 1.3), escritos SOLO por PKG_USUARIOS.
 *
 * Rutas:
 *   GET /api/usuarios                lista (OV_USUARIOS + rol y perfil), sin el hash     USUARIOS_GESTIONAR
 *   POST /api/usuarios               pkg_usuarios.sp_crear_usuario → 201 {id}             (lo verifica la base)
 *   PUT /api/usuarios/:id            pkg_usuarios.sp_actualizar_usuario
 *   PUT /api/usuarios/:id/clave      pkg_usuarios.sp_cambiar_clave      (el admin restablece)
 *   PUT /api/usuarios/:id/activo     pkg_usuarios.sp_cambiar_estado     (no a sí mismo: -20104)
 *   PUT /api/sesion/clave            {actual, nueva} pkg_usuarios.sp_cambiar_mi_clave (cualquier usuario)
 *
 * Notas:
 *  - Oracle no tiene bcrypt: la clave se convierte aquí en hash $2y$ (autenticacion.hashClave) y la
 *    base solo acepta hashes válidos (-20102). La clave plana nunca llega a la base ni se registra.
 *  - "Cambiar mi clave" verifica la clave ACTUAL leyendo el hash del usuario en sesión: es la misma
 *    lectura de la excepción (a) del login, restringida a fn_usuario_actual.
 *  - Las reglas (correo único, rol existente, datos obligatorios, autodesactivación) las valida
 *    PKG_USUARIOS; aquí solo se revisa la forma (tipos y largos) para no mandar basura.
 */
import { enSesion } from './comun.js';
import { filas, fila, llamar, salidaNumero, verificarPermiso } from '../bd/consultas.js';
import { entero, texto, opcional } from '../validacion.js';
import { hashClave, validarClaveNueva, verificarClave } from '../autenticacion.js';
import { errorApp } from '../errores.js';

const datosUsuario = b => ({
  rol: entero(b?.rol_id, 'Rol', { min: 1 }),
  nombre: texto(b?.nombre, 'Nombre', { max: 100 }),
  apellido: texto(b?.apellido, 'Apellido', { max: 100 }),
  telefono: opcional(b?.telefono, v => texto(v, 'Teléfono', { max: 50 })),
  correo: texto(b?.correo, 'Correo', { max: 150 }),
});

export function rutasUsuarios(api, { gestor }) {
  api.get('/usuarios', enSesion(gestor, async con => {
    await verificarPermiso(con, 'USUARIOS_GESTIONAR');
    return filas(con, `
      SELECT u.id, u.nombre, u.apellido, u.fn_nombre_completo() AS nombre_completo, u.telefono, u.correo,
             u.rol.id AS rol_id, u.rol.nombre AS rol, u.fn_perfil() AS perfil, u.activo, u.ultimo_acceso,
             CASE WHEN u.id = pkg_seguridad.fn_usuario_actual THEN 1 ELSE 0 END AS soy_yo
        FROM ov_usuarios u ORDER BY u.activo DESC, u.nombre, u.apellido`);
  }));

  api.post('/usuarios', enSesion(gestor, async (con, req) => {
    const d = datosUsuario(req.body);
    const hash = await hashClave(validarClaveNueva(req.body?.clave));
    const { id } = await llamar(con,
      'BEGIN pkg_usuarios.sp_crear_usuario(:rol, :nombre, :apellido, :telefono, :correo, :hash, :id); END;',
      { ...d, hash, id: salidaNumero() });
    return { id };
  }, 201));

  api.put('/usuarios/:id', enSesion(gestor, async (con, req) => {
    const id = entero(req.params.id, 'id', { min: 1 });
    await llamar(con, 'BEGIN pkg_usuarios.sp_actualizar_usuario(:id, :rol, :nombre, :apellido, :telefono, :correo); END;',
      { id, ...datosUsuario(req.body) });
    return { id };
  }));

  api.put('/usuarios/:id/clave', enSesion(gestor, async (con, req) => {
    const id = entero(req.params.id, 'id', { min: 1 });
    const hash = await hashClave(validarClaveNueva(req.body?.clave));
    await llamar(con, 'BEGIN pkg_usuarios.sp_cambiar_clave(:id, :hash); END;', { id, hash });
    return { id };
  }));

  api.put('/usuarios/:id/activo', enSesion(gestor, async (con, req) => {
    const id = entero(req.params.id, 'id', { min: 1 });
    const activo = entero(req.body?.activo, 'activo', { min: 0 });
    if (activo > 1) throw errorApp('El campo activo debe ser 0 o 1');
    await llamar(con, 'BEGIN pkg_usuarios.sp_cambiar_estado(:id, :activo); END;', { id, activo });
    return { id, activo };
  }));

  api.put('/sesion/clave', enSesion(gestor, async (con, req) => {
    const actual = String(req.body?.actual ?? '');
    const nueva = validarClaveNueva(req.body?.nueva);
    const yo = await fila(con, 'SELECT contrasena FROM usuarios WHERE id = pkg_seguridad.fn_usuario_actual');
    if (!yo) throw errorApp('Sesión vencida. Ingrese de nuevo.', 401);
    if (!(await verificarClave(actual, yo.contrasena))) throw errorApp('La clave actual no es correcta', 422);
    await llamar(con, 'BEGIN pkg_usuarios.sp_cambiar_mi_clave(:hash); END;', { hash: await hashClave(nueva) });
    return { ok: true };
  }));
}
