/**
 * rutas/maestros.js — Crear, editar, desactivar y reactivar datos maestros (iteración 1.2).
 *
 * Rutas (nombre ∈ categorias | unidades | metodos-pago | zonas | proveedores | clientes | productos):
 *   GET /api/maestros/:nombre/definicion   campos y etiquetas para armar el formulario
 *   GET /api/maestros/:nombre              lista completa (activos e inactivos) desde la vista OV_*
 *   POST /api/maestros/:nombre             crea → 201 {id}
 *   PUT /api/maestros/:nombre/:id          edita → 200 / 404
 *   PUT /api/maestros/:nombre/:id/activo   {activo: 0|1} → 200 / 404
 *
 * Notas:
 *  - EXCEPCIÓN (d) documentada en src/maestros.js: DML directo con columnas fijas porque la base
 *    no tiene procedimientos para estas tablas y se decidió no modificarla. Siempre se llama
 *    antes a pkg_seguridad.sp_verificar_permiso (la base arma el -20003).
 *  - Los errores de Oracle de integridad (ORA-00001/01400/02290/02291/02292) se responden 422 con
 *    el texto de la tabla ERRORES (pkg_errores.fn_mensaje) y, si se sabe, el campo afectado.
 *  - Todo campo `refs` se sincroniza en su tabla de `relacion` (productos→PRODUCTOS_PROVEEDORES,
 *    perfiles→PERFIL_PERMISOS): se agregan los nuevos y se quitan los que ya no están; son
 *    relaciones, no maestros, por eso ahí sí se borra.
 *  - Menú (soloEditar) no acepta POST (405); roles (sinActivo) no aceptan /activo (400).
 */
import { enSesion } from './comun.js';
import { filas, fila, salidaNumero, verificarPermiso } from '../bd/consultas.js';
import { MAESTROS, validarDatos, sqlInsertar, sqlActualizar, campoDeRestriccion, definicionPublica } from '../maestros.js';
import { errorApp } from '../errores.js';
import { entero } from '../validacion.js';

const ORA_CON_MENSAJE = new Set([1, 1400, 2290, 2291, 2292]);

function definicion(req) {
  const def = Object.hasOwn(MAESTROS, req.params.nombre) ? MAESTROS[req.params.nombre] : null;
  if (!def) throw errorApp('Maestro no encontrado', 404);
  return def;
}

/** Corre fn y, si Oracle rechaza por integridad, responde con el mensaje de la tabla ERRORES. */
async function conMensajeErrores(con, def, fn) {
  try {
    return await fn();
  } catch (e) {
    if (!ORA_CON_MENSAJE.has(e?.errorNum)) throw e;
    const codigo = -e.errorNum;
    const { mensaje } = await fila(con, 'SELECT pkg_errores.fn_mensaje(:c) AS mensaje FROM dual', { c: codigo });
    const campo = campoDeRestriccion(def, e.message);
    throw Object.assign(errorApp(`${mensaje}${campo ? ` (${campo})` : ''}`, 422), { codigo });
  }
}

const sinListas = datos => Object.fromEntries(Object.entries(datos).filter(([, v]) => !Array.isArray(v)));

/** Deja en la tabla de relación exactamente los ids indicados (agrega los nuevos, quita los que sobran). */
async function sincronizarRelacion(con, { tabla, fk, ref }, id, ids) {
  const actuales = (await filas(con, `SELECT ${ref} AS ref FROM ${tabla} WHERE ${fk} = :id`, { id })).map(r => r.ref);
  for (const v of actuales.filter(x => !ids.includes(x))) {
    await con.execute(`DELETE FROM ${tabla} WHERE ${fk} = :id AND ${ref} = :v`, { id, v });
  }
  for (const v of ids.filter(x => !actuales.includes(x))) {
    await con.execute(`INSERT INTO ${tabla} (${fk}, ${ref}) VALUES (:id, :v)`, { id, v });
  }
}

async function sincronizarRelaciones(con, def, id, datos) {
  for (const c of def.campos.filter(x => x.relacion && Array.isArray(datos[x.nombre]))) {
    await sincronizarRelacion(con, c.relacion, id, datos[c.nombre]);
  }
}

export function rutasMaestros(api, { gestor }) {
  api.get('/maestros/:nombre/definicion', enSesion(gestor, async (con, req) => {
    const def = definicion(req);
    await verificarPermiso(con, def.permiso);
    return definicionPublica(def);
  }));

  api.get('/maestros/:nombre', enSesion(gestor, async (con, req) => {
    const def = definicion(req);
    await verificarPermiso(con, def.permiso);
    const lista = await filas(con, def.sqlLista);
    // Columnas que la vista arma como JSON (def.json) se entregan ya como arreglo ([] si no hay).
    for (const k of def.json ?? []) for (const r of lista) r[k] = r[k] ? JSON.parse(r[k]) : [];
    return lista;
  }));

  api.post('/maestros/:nombre', enSesion(gestor, async (con, req) => {
    const def = definicion(req);
    await verificarPermiso(con, def.permiso);
    if (def.soloEditar) throw errorApp(`No se pueden crear registros de ${def.singular}`, 405);
    const datos = validarDatos(def, req.body);
    return conMensajeErrores(con, def, async () => {
      const r = await con.execute(sqlInsertar(def), { ...sinListas(datos), id: salidaNumero() });
      const id = r.outBinds.id[0];
      await sincronizarRelaciones(con, def, id, datos);
      return { id };
    });
  }, 201));

  api.put('/maestros/:nombre/:id', enSesion(gestor, async (con, req) => {
    const def = definicion(req);
    await verificarPermiso(con, def.permiso);
    const id = entero(req.params.id, 'id', { min: 1 });
    const datos = validarDatos(def, req.body, { edicion: true });
    return conMensajeErrores(con, def, async () => {
      const r = await con.execute(sqlActualizar(def), { ...sinListas(datos), id });
      if (r.rowsAffected === 0) throw errorApp(`No existe ese registro de ${def.singular}`, 404);
      await sincronizarRelaciones(con, def, id, datos);
      return { id };
    });
  }));

  api.put('/maestros/:nombre/:id/activo', enSesion(gestor, async (con, req) => {
    const def = definicion(req);
    await verificarPermiso(con, def.permiso);
    if (def.sinActivo) throw errorApp(`Los registros de ${def.singular} no se activan ni desactivan`);
    const id = entero(req.params.id, 'id', { min: 1 });
    const activo = entero(req.body?.activo, 'activo', { min: 0 });
    if (activo > 1) throw errorApp('El campo activo debe ser 0 o 1');
    const r = await con.execute(`UPDATE ${def.tabla} SET activo = :activo WHERE id = :id`, { activo, id });
    if (r.rowsAffected === 0) throw errorApp(`No existe ese registro de ${def.singular}`, 404);
    return { id, activo };
  }));
}
