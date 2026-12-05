/**
 * rutas/objetos.js — Pantalla "Capa de objetos": consultas 5.1–5.6 de
 * recursos_temporales/CANDYLINE_demo_socializacion.sql, con el SQL junto al resultado.
 *
 * Ruta: GET /api/objetos  (USUARIOS_GESTIONAR) → [{id, titulo, explicacion, sql, filas}]
 * Notas:
 *  - El SQL que se ejecuta es exactamente el que se muestra (una sola fuente: CONSULTAS).
 *  - 5.5 usa REFTOHEX(p.cliente) + p.cliente.nombre en vez de VALUE/DEREF: un objeto
 *    completo no se puede mostrar como texto plano en una tabla HTML.
 *  - 5.6 lee la tabla PEDIDOS a propósito: compara los métodos de la capa de objetos con las
 *    columnas que mantienen los triggers (debe dar 0 diferencias).
 */
import { enSesion } from './comun.js';
import { filas, verificarPermiso } from '../bd/consultas.js';

export const CONSULTAS = [
  {
    id: '5.1', titulo: 'REF con punto (sin JOIN) y métodos del objeto',
    explicacion: 'p.cliente y p.vendedor son referencias (REF): se navegan con punto. fn_total() y fn_saldo() calculan desde la colección de detalles y pagos.',
    sql: `SELECT p.codigo, p.cliente.nombre AS cliente, p.fase.nombre AS fase,
       p.vendedor.fn_nombre_completo() AS vendedor,
       p.fn_subtotal() AS subtotal, p.fn_total() AS total, p.fn_saldo() AS saldo
  FROM ov_pedidos p ORDER BY p.id`,
  },
  {
    id: '5.2', titulo: 'Colección anidada desplegada con TABLE(); REF en dos saltos',
    explicacion: 'p.detalles es una colección dentro del pedido; TABLE() la despliega en filas. d.producto.categoria.nombre sigue dos REF seguidas.',
    sql: `SELECT p.codigo, d.producto.nombre AS producto, d.producto.categoria.nombre AS categoria,
       d.cantidad, d.precio_unitario, d.subtotal
  FROM ov_pedidos p, TABLE(p.detalles) d ORDER BY p.codigo`,
  },
  {
    id: '5.3', titulo: 'Herencia y polimorfismo',
    explicacion: 'Clientes y usuarios heredan de t_persona. fn_nombre_completo() es el mismo método; t_usuario lo sobrescribe (OVERRIDING) para sumar el apellido.',
    sql: `SELECT 'CLIENTE' AS tipo, c.fn_nombre_completo() AS nombre FROM ov_clientes c
UNION ALL
SELECT 'USUARIO', u.fn_nombre_completo() FROM ov_usuarios u`,
  },
  {
    id: '5.4', titulo: 'Permisos resueltos con métodos (usuario → rol → perfil → permisos)',
    explicacion: 'fn_tiene_permiso() sigue la REF al rol, de ahí la REF al perfil y su colección de REF a permisos.',
    sql: `SELECT u.fn_nombre_completo() AS usuario, u.fn_perfil() AS perfil,
       u.fn_tiene_permiso('VENTAS_REGISTRAR') AS puede_vender,
       u.fn_tiene_permiso('USUARIOS_GESTIONAR') AS administra_usuarios
  FROM ov_usuarios u`,
  },
  {
    id: '5.5', titulo: 'La REF por dentro y seguida a mano',
    explicacion: 'REFTOHEX muestra el identificador de objeto que guarda la REF; p.cliente.nombre la sigue. (En SQL Developer: VALUE(p) y DEREF(p.cliente) muestran el objeto completo.)',
    sql: `SELECT p.codigo, REFTOHEX(p.cliente) AS ref_cliente, p.cliente.nombre AS cliente
  FROM ov_pedidos p WHERE ROWNUM = 1`,
  },
  {
    id: '5.6', titulo: 'Los métodos dan lo mismo que las columnas de los triggers',
    explicacion: 'Compara fn_total() y fn_saldo() con PEDIDOS.TOTAL y VALOR_RECAUDAR. Debe dar 0.',
    sql: `SELECT COUNT(*) AS diferencias
  FROM ov_pedidos o JOIN pedidos p ON p.id = o.id
 WHERE o.fn_total() <> p.total OR o.fn_saldo() <> p.valor_recaudar`,
  },
];

export function rutasObjetos(api, { gestor }) {
  api.get('/objetos', enSesion(gestor, async con => {
    await verificarPermiso(con, 'USUARIOS_GESTIONAR');
    const r = [];
    for (const c of CONSULTAS) r.push({ ...c, filas: await filas(con, c.sql) });
    return r;
  }));
}
