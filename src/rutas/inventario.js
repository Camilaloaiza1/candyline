/**
 * rutas/inventario.js — Inicio, productos (solo lectura), compras, ajustes y kardex.
 *
 * Rutas:
 *   GET  /api/inicio                       VW_PRODUCTOS_POR_AGOTAR (cualquier sesión)
 *   GET  /api/productos                    OV_PRODUCTOS + métodos fn_ganancia/fn_estado_stock (PRODUCTOS_GESTIONAR)
 *   GET  /api/compras                      OV_COMPRAS (INVENTARIO_GESTIONAR)
 *   POST /api/compras {proveedor_id, codigo?, lineas:[{producto_id, cantidad, precio_unitario}]}
 *        → pkg_inventario.sp_registrar_compra + sp_agregar_producto_compra (todo o nada)
 *   POST /api/inventario/ajustes {producto_id, existencia_real, observaciones}
 *        → pkg_inventario.sp_ajustar_inventario
 *   GET  /api/inventario/kardex?producto=&desde=&hasta=   VW_KARDEX (INVENTARIO_GESTIONAR)
 * Notas: las validaciones de negocio (existencia >= 0, proveedor activo…) son de la base.
 */
import { enSesion, sqlRango } from './comun.js';
import { filas, llamar, salidaNumero, verificarPermiso, verificarSesion } from '../bd/consultas.js';
import { entero, numero, texto, fecha, opcional } from '../validacion.js';
import { errorApp } from '../errores.js';

export function rutasInventario(api, { gestor }) {
  api.get('/inicio', enSesion(gestor, async con => {
    await verificarSesion(con);
    return filas(con, `SELECT producto_id, codigo, producto, categoria, existencia_actual, existencia_minima,
                              estado_stock, proveedores
                         FROM vw_productos_por_agotar ORDER BY existencia_actual, producto`);
  }));

  api.get('/productos', enSesion(gestor, async con => {
    await verificarPermiso(con, 'PRODUCTOS_GESTIONAR');
    return filas(con, `
      SELECT p.id, p.codigo, p.nombre, p.categoria.nombre AS categoria, p.unidad.nombre AS unidad,
             p.unidad.abreviatura AS abreviatura, p.precio_compra, p.precio_venta,
             p.fn_ganancia() AS ganancia, p.existencia_actual, p.existencia_minima,
             p.fn_estado_stock() AS estado, p.activo,
             (SELECT LISTAGG(pp.proveedor.nombre, ', ') WITHIN GROUP (ORDER BY pp.proveedor.nombre)
                FROM TABLE(p.proveedores) pp) AS proveedores
        FROM ov_productos p ORDER BY p.activo DESC, p.nombre`);
  }));

  api.get('/compras', enSesion(gestor, async con => {
    await verificarPermiso(con, 'INVENTARIO_GESTIONAR');
    return filas(con, `
      SELECT c.id, c.codigo, c.proveedor.nombre AS proveedor, c.usuario.fn_nombre_completo() AS usuario,
             c.fn_total() AS total, c.fecha_cre,
             (SELECT COUNT(*) FROM TABLE(c.detalles)) AS lineas
        FROM ov_compras c ORDER BY c.id DESC FETCH FIRST 100 ROWS ONLY`);
  }));

  api.post('/compras', enSesion(gestor, async (con, req) => {
    const b = req.body ?? {};
    const proveedor = entero(b.proveedor_id, 'proveedor', { min: 1 });
    const codigo = opcional(b.codigo, v => texto(v, 'código', { max: 20 }));
    if (!Array.isArray(b.lineas) || !b.lineas.length) throw errorApp('La compra debe tener al menos un producto');
    const lineas = b.lineas.map((l, i) => ({
      producto: entero(l.producto_id, `producto (línea ${i + 1})`, { min: 1 }),
      cantidad: numero(l.cantidad, `cantidad (línea ${i + 1})`),
      precio: numero(l.precio_unitario, `precio (línea ${i + 1})`),
    }));
    const { id } = await llamar(con,
      'BEGIN pkg_inventario.sp_registrar_compra(p_proveedor_id => :prov, p_codigo => :cod, p_compra_id => :id); END;',
      { prov: proveedor, cod: codigo, id: salidaNumero() });
    for (const l of lineas) {
      await con.execute('BEGIN pkg_inventario.sp_agregar_producto_compra(:c, :p, :n, :v); END;',
        { c: id, p: l.producto, n: l.cantidad, v: l.precio });
    }
    return { compra_id: id };
  }, 201));

  api.post('/inventario/ajustes', enSesion(gestor, async (con, req) => {
    const b = req.body ?? {};
    await con.execute('BEGIN pkg_inventario.sp_ajustar_inventario(:p, :e, :o); END;', {
      p: entero(b.producto_id, 'producto', { min: 1 }),
      e: numero(b.existencia_real, 'existencia real'),
      o: opcional(b.observaciones, v => texto(v, 'observaciones', { max: 500 })),
    });
    return { ok: true };
  }));

  api.get('/inventario/kardex', enSesion(gestor, async (con, req) => {
    await verificarPermiso(con, 'INVENTARIO_GESTIONAR');
    const q = req.query;
    const binds = {};
    const donde = [];
    if (q.producto) { donde.push('codigo_producto = :producto'); binds.producto = texto(q.producto, 'producto', { max: 30 }); }
    if (q.desde || q.hasta) {
      donde.push(sqlRango('fecha'));
      binds.desde = fecha(q.desde, 'desde');
      binds.hasta = fecha(q.hasta, 'hasta');
    }
    return filas(con, `SELECT * FROM vw_kardex ${donde.length ? 'WHERE ' + donde.join(' AND ') : ''}
                        ORDER BY movimiento_id DESC FETCH FIRST 500 ROWS ONLY`, binds);
  }));
}
