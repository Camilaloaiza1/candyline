/**
 * rutas/reportes.js — Reportes de ventas y de domiciliarios (pkg_reportes, cursores).
 *
 * Rutas:
 *   GET /api/reportes/ventas?desde=AAAA-MM-DD&hasta=AAAA-MM-DD
 *        → pkg_reportes.sp_reporte_ventas
 *   GET /api/reportes/domiciliarios?desde=&hasta=&agrupar=DOMICILIARIO|ZONA
 *        → pkg_reportes.sp_reporte_domiciliarios
 * Notas: permiso REPORTES_VER (se verifica antes de abrir el cursor).
 */
import { enSesion } from './comun.js';
import { cursor, verificarPermiso } from '../bd/consultas.js';
import { fecha } from '../validacion.js';

const rango = q => ({ d: fecha(q.desde, 'desde'), h: fecha(q.hasta, 'hasta') });

export function rutasReportes(api, { gestor }) {
  api.get('/reportes/ventas', enSesion(gestor, async (con, req) => {
    await verificarPermiso(con, 'REPORTES_VER');
    return cursor(con, 'BEGIN pkg_reportes.sp_reporte_ventas(:d, :h, :cur); END;', rango(req.query));
  }));

  api.get('/reportes/domiciliarios', enSesion(gestor, async (con, req) => {
    await verificarPermiso(con, 'REPORTES_VER');
    const agrupar = req.query.agrupar === 'ZONA' ? 'ZONA' : 'DOMICILIARIO';
    return cursor(con, `BEGIN pkg_reportes.sp_reporte_domiciliarios(p_desde => :d, p_hasta => :h,
        p_resultado => :cur, p_agrupar => :a); END;`, { ...rango(req.query), a: agrupar });
  }));
}
