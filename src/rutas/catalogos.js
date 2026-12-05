/**
 * rutas/catalogos.js — Listas de solo lectura para los selects de las pantallas.
 *
 * Rutas: GET /api/catalogos/:nombre  con nombre en
 *   proveedores | clientes | productos | zonas | domiciliarios | metodos-pago | permisos
 * Notas: lee de las vistas de objetos OV_*. Cada lista pide alguno de los permisos de las
 *   pantallas que la usan (las vistas no validan permisos).
 */
import { enSesion } from './comun.js';
import { filas, verificarAlguno } from '../bd/consultas.js';
import { errorApp } from '../errores.js';

const CATALOGOS = {
  proveedores: {
    permisos: ['INVENTARIO_GESTIONAR', 'PROVEEDORES_GESTIONAR', 'PRODUCTOS_GESTIONAR'],
    sql: `SELECT p.id, p.nombre, p.nit, p.telefono FROM ov_proveedores p WHERE p.activo = 1 ORDER BY p.nombre`,
  },
  clientes: {
    permisos: ['VENTAS_REGISTRAR', 'CLIENTES_GESTIONAR'],
    sql: `SELECT c.id, c.documento, c.fn_nombre_completo() AS nombre, c.telefono,
                 c.direccion.fn_texto() AS direccion, c.zona.id AS zona_id
            FROM ov_clientes c WHERE c.activo = 1 ORDER BY c.nombre`,
  },
  productos: {
    permisos: ['VENTAS_REGISTRAR', 'INVENTARIO_GESTIONAR', 'PRODUCTOS_GESTIONAR'],
    sql: `SELECT p.id, p.codigo, p.nombre, p.categoria.nombre AS categoria, p.unidad.abreviatura AS unidad,
                 p.precio_compra, p.precio_venta, p.existencia_actual, p.existencia_minima,
                 p.fn_estado_stock() AS estado
            FROM ov_productos p WHERE p.activo = 1 ORDER BY p.nombre`,
  },
  zonas: {
    permisos: ['VENTAS_REGISTRAR', 'CLIENTES_GESTIONAR'],
    sql: `SELECT z.id, z.nombre, z.valor_domicilio FROM ov_zonas_domicilio z WHERE z.activo = 1 ORDER BY z.nombre`,
  },
  domiciliarios: {
    permisos: ['VENTAS_REGISTRAR'],
    sql: `SELECT u.id, u.fn_nombre_completo() AS nombre, u.telefono
            FROM ov_usuarios u WHERE u.activo = 1 AND u.fn_perfil() = 'DOMICILIARIO' ORDER BY u.nombre`,
  },
  permisos: {
    permisos: ['USUARIOS_GESTIONAR'],
    sql: `SELECT p.id, p.codigo, p.nombre, p.modulo, p.descripcion FROM ov_permisos p WHERE p.activo = 1 ORDER BY p.modulo, p.nombre`,
  },
  'metodos-pago': {
    permisos: ['VENTAS_REGISTRAR', 'ENTREGAS_REGISTRAR'],
    sql: `SELECT m.id, m.nombre FROM ov_metodos_pago m WHERE m.activo = 1 ORDER BY m.nombre`,
  },
};

export function rutasCatalogos(api, { gestor }) {
  api.get('/catalogos/:nombre', enSesion(gestor, async (con, req) => {
    const c = CATALOGOS[req.params.nombre];
    if (!c) throw errorApp('Catálogo no encontrado', 404);
    await verificarAlguno(con, c.permisos);
    return filas(con, c.sql);
  }));
}
