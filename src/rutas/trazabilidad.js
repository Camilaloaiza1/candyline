/**
 * rutas/trazabilidad.js — Auditoría (cambios), excepciones (errores) y catálogo ERRORES.
 *
 * Rutas (permiso USUARIOS_GESTIONAR salvo el catálogo):
 *   GET /api/auditoria?desde=&hasta=&tabla=&accion=&usuario=&pagina=  50 por página
 *   GET /api/auditoria/filtros   tablas y usuarios para los selects
 *   GET /api/auditoria/log       últimas líneas del log plano del día (o el más reciente)
 *   GET /api/auditoria/:id       una fila con datos_anteriores / datos_nuevos (JSON)
 *   GET /api/excepciones?desde=&hasta=&codigo=&modulo=&usuario=&pagina=  + conteo por código
 *   GET /api/excepciones/filtros
 *   GET /api/excepciones/:id     con la pila de llamadas
 *   GET /api/errores             catálogo (CONFIG_GESTIONAR o USUARIOS_GESTIONAR)
 *   PUT /api/errores/:codigo {descripcion}  (CONFIG_GESTIONAR)
 *
 * Excepciones documentadas a "solo vistas y paquetes":
 *  (b) lectura de ERRORES y UPDATE errores SET descripcion, precedido SIEMPRE de
 *      pkg_seguridad.sp_verificar_permiso('CONFIG_GESTIONAR'). El UPDATE lo audita
 *      TRG_AUD_ERRORES como cualquier otro cambio.
 *  (c) lectura de las tablas de trazabilidad AUDITORIAS y BITACORA_EXCEPCIONES, que no
 *      tienen vista: son registros de solo inserción, sin reglas de negocio que saltarse.
 *      El nombre del usuario se toma de ov_usuarios.
 */
import { enSesion, sqlRango } from './comun.js';
import { fila, filas, verificarPermiso, verificarAlguno } from '../bd/consultas.js';
import { entero, fecha, texto } from '../validacion.js';
import { errorApp } from '../errores.js';
import { leerUltimas } from '../logPlano.js';

export const POR_PAGINA = 50;
const ACCIONES = ['INSERT', 'UPDATE', 'DELETE'];
const nombreUsuario = col => `(SELECT u.fn_nombre_completo() FROM ov_usuarios u WHERE u.id = ${col})`;

/** Arma WHERE y binds a partir de los filtros presentes en la consulta. */
function filtros(q, { fechaCol, extra }) {
  const donde = [];
  const binds = {};
  if (q.desde || q.hasta) {
    donde.push(sqlRango(fechaCol));
    binds.desde = fecha(q.desde, 'desde');
    binds.hasta = fecha(q.hasta, 'hasta');
  }
  extra(donde, binds);
  return { where: donde.length ? `WHERE ${donde.join(' AND ')}` : '', binds };
}

const pagina = q => (q.pagina ? entero(q.pagina, 'página', { min: 1 }) : 1);

export function rutasTrazabilidad(api, { gestor, cfg }) {
  // ---------- Auditoría ----------
  api.get('/auditoria/filtros', enSesion(gestor, async con => {
    await verificarPermiso(con, 'USUARIOS_GESTIONAR');
    return {
      tablas: (await filas(con, 'SELECT DISTINCT tabla_afectada FROM auditorias ORDER BY 1')).map(f => f.tabla_afectada),
      usuarios: await filas(con, 'SELECT u.id, u.fn_nombre_completo() AS nombre FROM ov_usuarios u ORDER BY u.nombre'),
    };
  }));

  api.get('/auditoria/log', enSesion(gestor, async con => {
    await verificarPermiso(con, 'USUARIOS_GESTIONAR');
    return leerUltimas(cfg.rutaLog, 30);
  }));

  api.get('/auditoria', enSesion(gestor, async (con, req) => {
    await verificarPermiso(con, 'USUARIOS_GESTIONAR');
    const q = req.query;
    const { where, binds } = filtros(q, {
      fechaCol: 'a.fecha_cre',
      extra(donde, b) {
        if (q.tabla) { donde.push('a.tabla_afectada = :tabla'); b.tabla = texto(q.tabla, 'tabla', { max: 50 }).toUpperCase(); }
        if (q.accion) {
          if (!ACCIONES.includes(q.accion)) throw errorApp('Acción no válida');
          donde.push('a.accion = :accion'); b.accion = q.accion;
        }
        if (q.usuario) { donde.push('a.usuario_id = :usuario'); b.usuario = entero(q.usuario, 'usuario', { min: 1 }); }
      },
    });
    const pag = pagina(q);
    const { total } = await fila(con, `SELECT COUNT(*) AS total FROM auditorias a ${where}`, binds);
    const lista = await filas(con, `
      SELECT a.id, a.fecha_cre, a.accion, a.tabla_afectada, a.registro_id, a.usuario_id,
             ${nombreUsuario('a.usuario_id')} AS usuario, a.descripcion, a.direccion_ip
        FROM auditorias a ${where}
       ORDER BY a.id DESC OFFSET :off ROWS FETCH NEXT ${POR_PAGINA} ROWS ONLY`, { ...binds, off: (pag - 1) * POR_PAGINA });
    return { total, pagina: pag, por_pagina: POR_PAGINA, filas: lista };
  }));

  api.get('/auditoria/:id', enSesion(gestor, async (con, req) => {
    await verificarPermiso(con, 'USUARIOS_GESTIONAR');
    const r = await fila(con, `SELECT a.*, ${nombreUsuario('a.usuario_id')} AS usuario FROM auditorias a WHERE a.id = :id`,
      { id: entero(req.params.id, 'id', { min: 1 }) });
    if (!r) throw errorApp('Registro de auditoría no encontrado', 404);
    return r;
  }));

  // ---------- Excepciones ----------
  api.get('/excepciones/filtros', enSesion(gestor, async con => {
    await verificarPermiso(con, 'USUARIOS_GESTIONAR');
    return {
      modulos: (await filas(con, 'SELECT DISTINCT modulo FROM errores WHERE modulo IS NOT NULL ORDER BY 1')).map(f => f.modulo),
      usuarios: await filas(con, 'SELECT u.id, u.fn_nombre_completo() AS nombre FROM ov_usuarios u ORDER BY u.nombre'),
    };
  }));

  api.get('/excepciones', enSesion(gestor, async (con, req) => {
    await verificarPermiso(con, 'USUARIOS_GESTIONAR');
    const q = req.query;
    const { where, binds } = filtros(q, {
      fechaCol: 'b.fecha_cre',
      extra(donde, b) {
        if (q.codigo) { donde.push('b.codigo = :codigo'); b.codigo = entero(q.codigo, 'código'); }
        if (q.modulo) { donde.push('b.modulo = :modulo'); b.modulo = texto(q.modulo, 'módulo', { max: 50 }); }
        if (q.usuario) { donde.push('b.usuario_id = :usuario'); b.usuario = entero(q.usuario, 'usuario', { min: 1 }); }
      },
    });
    const pag = pagina(q);
    const { total } = await fila(con, `SELECT COUNT(*) AS total FROM bitacora_excepciones b ${where}`, binds);
    const lista = await filas(con, `
      SELECT b.id, b.fecha_cre, b.codigo, b.nombre, b.mensaje, b.usuario_id, b.correo,
             ${nombreUsuario('b.usuario_id')} AS usuario, b.modulo
        FROM bitacora_excepciones b ${where}
       ORDER BY b.id DESC OFFSET :off ROWS FETCH NEXT ${POR_PAGINA} ROWS ONLY`, { ...binds, off: (pag - 1) * POR_PAGINA });
    const porCodigo = await filas(con, `
      SELECT b.codigo, MAX(b.nombre) AS nombre, COUNT(*) AS veces, MAX(b.fecha_cre) AS ultima
        FROM bitacora_excepciones b ${where}
       GROUP BY b.codigo ORDER BY veces DESC, b.codigo DESC FETCH FIRST 10 ROWS ONLY`, binds);
    return { total, pagina: pag, por_pagina: POR_PAGINA, filas: lista, por_codigo: porCodigo };
  }));

  api.get('/excepciones/:id', enSesion(gestor, async (con, req) => {
    await verificarPermiso(con, 'USUARIOS_GESTIONAR');
    const r = await fila(con, `SELECT b.*, ${nombreUsuario('b.usuario_id')} AS usuario FROM bitacora_excepciones b WHERE b.id = :id`,
      { id: entero(req.params.id, 'id', { min: 1 }) });
    if (!r) throw errorApp('Excepción no encontrada', 404);
    return r;
  }));

  // ---------- Catálogo ERRORES (excepción documentada b) ----------
  api.get('/errores', enSesion(gestor, async con => {
    await verificarAlguno(con, ['CONFIG_GESTIONAR', 'USUARIOS_GESTIONAR']);
    return filas(con, `SELECT codigo, nombre, tipo, modulo, descripcion, activo, fecha_act FROM errores
                        ORDER BY CASE tipo WHEN 'NEGOCIO' THEN 0 ELSE 1 END, codigo DESC`);
  }));

  api.put('/errores/:codigo', enSesion(gestor, async (con, req) => {
    await verificarPermiso(con, 'CONFIG_GESTIONAR');
    const r = await con.execute('UPDATE errores SET descripcion = :d WHERE codigo = :c', {
      d: texto(req.body?.descripcion, 'descripción', { max: 500 }),
      c: entero(req.params.codigo, 'código'),
    });
    if (r.rowsAffected !== 1) throw errorApp('Código de error no encontrado', 404);
  }));
}
