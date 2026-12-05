/**
 * consultas.js — Ayudas para leer de vistas y llamar procedimientos con node-oracledb.
 *
 * Uso (siempre dentro de gestor.ejecutar, con la conexión de la sesión):
 *   await verificarPermiso(con, 'INVENTARIO_GESTIONAR');
 *   const lista = await filas(con, 'SELECT ... FROM vw_kardex WHERE ...', { x: 1 });
 *   const { p_id } = await llamar(con, 'BEGIN pkg_x.sp_y(:a, :p_id); END;', { a: 1, p_id: salidaNumero() });
 *   const reporte = await cursor(con, 'BEGIN pkg_reportes.sp_reporte_ventas(:d, :h, :cur); END;', { d, h });
 *
 * Reglas (del diseño): el servidor escribe solo con procedimientos de los paquetes y lee
 * de vistas VW_* / OV_*. Las vistas no validan permisos, por eso cada lectura llama antes
 * a verificarPermiso (o verificarAlguno cuando la pantalla acepta varios permisos). El
 * mensaje de error de permiso lo arma siempre la base (ORA-20003).
 */
import oracledb from 'oracledb';

const minusculas = fila => Object.fromEntries(Object.entries(fila).map(([k, v]) => [k.toLowerCase(), v]));

export async function filas(con, sql, binds = {}) {
  const r = await con.execute(sql, binds, { outFormat: oracledb.OUT_FORMAT_OBJECT });
  return r.rows.map(minusculas);
}

export async function fila(con, sql, binds = {}) {
  return (await filas(con, sql, binds))[0] ?? null;
}

export async function llamar(con, plsql, binds = {}) {
  return (await con.execute(plsql, binds)).outBinds ?? {};
}

export const salidaNumero = () => ({ dir: oracledb.BIND_OUT, type: oracledb.NUMBER });

/** Ejecuta un bloque con un bind :cur de salida SYS_REFCURSOR y devuelve sus filas. */
export async function cursor(con, plsql, binds = {}) {
  const r = await con.execute(plsql, { ...binds, cur: { dir: oracledb.BIND_OUT, type: oracledb.CURSOR } },
    { outFormat: oracledb.OUT_FORMAT_OBJECT });
  const rs = r.outBinds.cur;
  try {
    return (await rs.getRows()).map(minusculas);
  } finally {
    await rs.close();
  }
}

export async function verificarSesion(con) {
  await con.execute('BEGIN pkg_seguridad.sp_verificar_sesion; END;');
}

export async function verificarPermiso(con, codigo) {
  await con.execute('BEGIN pkg_seguridad.sp_verificar_permiso(:c); END;', { c: codigo });
}

/** Pasa si el usuario tiene al menos uno de los permisos; si no, la base lanza -20003 con el primero. */
export async function verificarAlguno(con, codigos) {
  for (const c of codigos) {
    const r = await fila(con, 'SELECT pkg_seguridad.fn_tiene_permiso(:c) AS tiene FROM dual', { c });
    if (r.tiene === 1) return;
  }
  await verificarPermiso(con, codigos[0]);
}
