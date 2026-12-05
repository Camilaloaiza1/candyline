/**
 * maestros.js — Definición declarativa de los datos maestros que se editan desde la app
 * (categorías, unidades, métodos de pago, zonas, proveedores, clientes, productos).
 *
 * Uso (desde src/rutas/maestros.js):
 *   const def = MAESTROS[nombre];
 *   const datos = validarDatos(def, req.body);        // 400 con la etiqueta del campo
 *   await con.execute(sqlInsertar(def), { ...datos, id: salidaNumero() });
 *   res.json(definicionPublica(def));                 // el frontend arma el formulario con esto
 *
 * Notas:
 *  - EXCEPCIÓN (d) a la regla "el servidor escribe solo por procedimientos": la base no tiene
 *    procedimientos para estas tablas y se decidió no tocarla (Camila Loaiza, 2026-12-04).
 *    Por eso aquí las columnas son FIJAS (el SQL nunca se arma con nombres que mande el
 *    navegador), cada escritura va precedida de sp_verificar_permiso y los triggers de la base
 *    (auditoría TRG_AUD_*, FECHA_ACT, TRG_PRODUCTOS_BIU) siguen actuando igual.
 *  - Nunca se borra: "quitar" es ACTIVO = 0 (decisión de Camila Loaiza). La existencia de un
 *    producto no se edita (la pone en 0 el trigger y la cambian compras/ajustes).
 *  - `restricciones` traduce el nombre de la UNIQUE violada (ORA-00001) a la etiqueta del campo.
 *  - Tipos de campo: texto | correo | numero | entero | opcion (lista cerrada) | ref (id de otra
 *    tabla) | refs (lista de ids que se guarda en su tabla de `relacion`: productos→proveedores,
 *    perfiles→permisos).
 *  - Banderas: `soloAlCrear` (campo que no se edita después, p. ej. el nombre del perfil, que la
 *    base busca por nombre), `sinActivo` (la tabla no tiene ACTIVO: roles), `soloEditar` (no se
 *    crean registros: menú). Los USUARIOS no van aquí: se escriben con PKG_USUARIOS (sql/03).
 */
import { errorApp } from './errores.js';
import { numero, entero, texto } from './validacion.js';

const t = (nombre, etiqueta, max, requerido = false) => ({ nombre, etiqueta, tipo: 'texto', max, requerido });

export const MAESTROS = {
  categorias: {
    titulo: 'Categorías', singular: 'categoría', permiso: 'PRODUCTOS_GESTIONAR', tabla: 'categorias',
    descripcion: 'Agrupan los productos (chocolates, gomitas…).',
    campos: [t('nombre', 'Nombre', 50, true), t('descripcion', 'Descripción', 250)],
    restricciones: { CATEGORIAS_UK1: 'nombre' },
    sqlLista: `SELECT c.id, c.nombre, c.descripcion, c.activo FROM ov_categorias c ORDER BY c.activo DESC, c.nombre`,
  },
  unidades: {
    titulo: 'Unidades de medida', singular: 'unidad', permiso: 'PRODUCTOS_GESTIONAR', tabla: 'unidades_medida',
    descripcion: 'Cómo se cuenta cada producto (unidad, bolsa, caja…).',
    campos: [t('nombre', 'Nombre', 50, true), t('abreviatura', 'Abreviatura', 10, true)],
    restricciones: { UNIDADES_MEDIDA_UK1: 'nombre', UNIDADES_MEDIDA_UK2: 'abreviatura' },
    sqlLista: `SELECT u.id, u.nombre, u.abreviatura, u.activo FROM ov_unidades_medida u ORDER BY u.activo DESC, u.nombre`,
  },
  'metodos-pago': {
    titulo: 'Métodos de pago', singular: 'método de pago', permiso: 'CONFIG_GESTIONAR', tabla: 'metodos_pago',
    descripcion: 'Formas en que el cliente puede pagar. EFECTIVO lo usa la base para las entregas: no lo desactive.',
    campos: [t('nombre', 'Nombre', 50, true)],
    restricciones: { METODOS_PAGO_UK1: 'nombre' },
    sqlLista: `SELECT m.id, m.nombre, m.activo FROM ov_metodos_pago m ORDER BY m.activo DESC, m.nombre`,
  },
  zonas: {
    titulo: 'Zonas de domicilio', singular: 'zona', permiso: 'CONFIG_GESTIONAR', tabla: 'zonas_domicilio',
    descripcion: 'Barrios o sectores con el valor que se cobra por llevar el pedido.',
    campos: [t('nombre', 'Nombre', 100, true),
      { nombre: 'valor_domicilio', etiqueta: 'Valor del domicilio', tipo: 'numero', min: 0, requerido: true, dinero: true }],
    restricciones: { ZONAS_DOMICILIO_UK1: 'nombre' },
    sqlLista: `SELECT z.id, z.nombre, z.valor_domicilio, z.activo FROM ov_zonas_domicilio z ORDER BY z.activo DESC, z.nombre`,
  },
  proveedores: {
    titulo: 'Proveedores', singular: 'proveedor', permiso: 'PROVEEDORES_GESTIONAR', tabla: 'proveedores',
    descripcion: 'A quién se le compra la mercancía.',
    campos: [t('nombre', 'Nombre o razón social', 250, true), t('nit', 'NIT', 50), t('telefono', 'Teléfono', 30),
      { ...t('correo', 'Correo', 150), tipo: 'correo' }, t('direccion', 'Dirección', 150)],
    restricciones: { PROVEEDORES_UK1: 'nit' },
    sqlLista: `SELECT p.id, p.nombre, p.nit, p.telefono, p.correo, p.direccion, p.activo
                 FROM ov_proveedores p ORDER BY p.activo DESC, p.nombre`,
  },
  clientes: {
    titulo: 'Clientes', singular: 'cliente', permiso: 'CLIENTES_GESTIONAR', tabla: 'clientes',
    descripcion: 'Personas a las que se les vende. La dirección y la zona se usan para los domicilios.',
    campos: [t('documento', 'Documento', 20, true), t('nombre', 'Nombre', 250, true), t('telefono', 'Teléfono', 30),
      { ...t('correo', 'Correo', 150), tipo: 'correo' }, t('direccion', 'Dirección', 250),
      { nombre: 'zona_domicilio_id', etiqueta: 'Zona', tipo: 'ref', fuente: '/catalogos/zonas', texto: 'zona' }],
    restricciones: { CLIENTES_UK1: 'documento' },
    sqlLista: `SELECT c.id, c.documento, c.nombre, c.telefono, c.correo, c.direccion.direccion AS direccion,
                      c.zona.id AS zona_domicilio_id, c.zona.nombre AS zona, c.activo
                 FROM ov_clientes c ORDER BY c.activo DESC, c.nombre`,
  },
  productos: {
    titulo: 'Productos', singular: 'producto', permiso: 'PRODUCTOS_GESTIONAR', tabla: 'productos',
    descripcion: 'La existencia no se edita aquí: la cambian las compras y los ajustes de inventario.',
    campos: [t('codigo', 'Código', 20, true), t('nombre', 'Nombre', 150, true), t('descripcion', 'Descripción', 250),
      { nombre: 'categoria_id', etiqueta: 'Categoría', tipo: 'ref', requerido: true, fuente: '/maestros/categorias', texto: 'categoria' },
      { nombre: 'unidad_medida_id', etiqueta: 'Unidad', tipo: 'ref', requerido: true, fuente: '/maestros/unidades', texto: 'unidad' },
      { nombre: 'precio_compra', etiqueta: 'Precio de compra', tipo: 'numero', min: 0, requerido: true, dinero: true },
      { nombre: 'precio_venta', etiqueta: 'Precio de venta', tipo: 'numero', min: 0, requerido: true, dinero: true },
      { nombre: 'existencia_minima', etiqueta: 'Existencia mínima', tipo: 'entero', min: 0, requerido: true },
      { nombre: 'proveedores', etiqueta: 'Proveedores', tipo: 'refs', fuente: '/catalogos/proveedores', precios: 'precios_proveedor',
        relacion: { tabla: 'productos_proveedores', fk: 'producto_id', ref: 'proveedor_id' } }],
    restricciones: { PRODUCTOS_UK1: 'codigo' },
    sqlLista: `SELECT p.id, p.codigo, p.nombre, p.descripcion,
                      p.categoria.id AS categoria_id, p.categoria.nombre AS categoria,
                      p.unidad.id AS unidad_medida_id, p.unidad.nombre AS unidad, p.unidad.abreviatura AS abreviatura,
                      p.precio_compra, p.precio_venta, p.fn_ganancia() AS ganancia,
                      p.existencia_actual, p.existencia_minima, p.fn_estado_stock() AS estado, p.activo,
                      (SELECT LISTAGG(pp.proveedor.nombre, ', ') WITHIN GROUP (ORDER BY pp.proveedor.nombre)
                         FROM TABLE(p.proveedores) pp) AS proveedores_texto,
                      (SELECT LISTAGG(pp.proveedor.id, ',') WITHIN GROUP (ORDER BY pp.proveedor.id)
                         FROM TABLE(p.proveedores) pp) AS proveedores,
                      (SELECT JSON_ARRAYAGG(JSON_OBJECT('id' VALUE pp.proveedor.id, 'nombre' VALUE pp.proveedor.nombre,
                                                        'precio' VALUE pp.precio_referencia NULL ON NULL)
                                            ORDER BY pp.proveedor.nombre RETURNING VARCHAR2(4000))
                         FROM TABLE(p.proveedores) pp) AS precios_proveedor
                 FROM ov_productos p ORDER BY p.activo DESC, p.nombre`,
    // Último precio pagado a cada proveedor: lo escribe la compra (TRG_DETALLES_COMPRA_AI), aquí solo se lee.
    json: ['precios_proveedor'],
  },

  /* ---- Seguridad (iteración 1.3). Los usuarios NO están aquí: van por PKG_USUARIOS. ---- */
  perfiles: {
    titulo: 'Perfiles y permisos', singular: 'perfil', permiso: 'USUARIOS_GESTIONAR', tabla: 'perfiles',
    descripcion: 'Qué puede hacer cada tipo de usuario. El nombre no se cambia después de crear el perfil: la aplicación reconoce al perfil DOMICILIARIO por su nombre.',
    campos: [{ ...t('nombre', 'Nombre', 50, true), soloAlCrear: true, mayusculas: true }, t('descripcion', 'Descripción', 250),
      { nombre: 'permisos', etiqueta: 'Permisos', tipo: 'refs', fuente: '/catalogos/permisos', agrupar: 'modulo',
        relacion: { tabla: 'perfil_permisos', fk: 'perfil_id', ref: 'permiso_id' } }],
    restricciones: { PERFILES_UK1: 'nombre' },
    sqlLista: `SELECT p.id, p.nombre, p.descripcion, p.activo,
                      (SELECT COUNT(*) FROM TABLE(p.permisos) x) AS cantidad_permisos,
                      (SELECT LISTAGG(x.COLUMN_VALUE.id, ',') WITHIN GROUP (ORDER BY x.COLUMN_VALUE.id)
                         FROM TABLE(p.permisos) x) AS permisos
                 FROM ov_perfiles p ORDER BY p.activo DESC, p.nombre`,
  },
  roles: {
    titulo: 'Roles', singular: 'rol', permiso: 'USUARIOS_GESTIONAR', tabla: 'roles', sinActivo: true,
    descripcion: 'Cada usuario tiene un rol, y cada rol pertenece a un perfil (que define sus permisos).',
    campos: [{ ...t('nombre', 'Nombre', 50, true), mayusculas: true }, t('descripcion', 'Descripción', 250),
      { nombre: 'perfil_id', etiqueta: 'Perfil', tipo: 'ref', requerido: true, fuente: '/maestros/perfiles', texto: 'perfil' }],
    restricciones: { ROLES_UK1: 'nombre' },
    sqlLista: `SELECT r.id, r.nombre, r.descripcion, r.perfil.id AS perfil_id, r.perfil.nombre AS perfil,
                      (SELECT COUNT(*) FROM ov_usuarios u WHERE u.rol.id = r.id) AS usuarios
                 FROM ov_roles r ORDER BY r.nombre`,
  },
  menus: {
    titulo: 'Menú', singular: 'opción del menú', permiso: 'USUARIOS_GESTIONAR', tabla: 'menus', soloEditar: true,
    descripcion: 'Nombre visible, orden e ícono de cada opción. La ruta y el permiso no se cambian: de ellos depende qué pantalla abre y quién la ve.',
    campos: [t('nombre', 'Nombre visible', 80, true),
      { nombre: 'icono', etiqueta: 'Ícono', tipo: 'opcion',
        opciones: ['home', 'box', 'truck', 'users', 'warehouse', 'cart', 'bike', 'receipt', 'chart', 'shield', 'settings'] },
      { nombre: 'orden', etiqueta: 'Orden', tipo: 'entero', min: 1, requerido: true }],
    restricciones: { MENUS_UK1: 'nombre' },
    sqlLista: `SELECT m.id, m.padre.id AS padre_id, m.nombre, m.ruta, m.icono, m.orden,
                      m.permiso.codigo AS permiso, m.activo
                 FROM ov_menus m ORDER BY m.orden, m.id`,
  },
};

const vacio = v => v === undefined || v === null || String(v).trim() === '';
const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validarCampo(c, v) {
  if (c.tipo === 'refs') {
    const lista = Array.isArray(v) ? v : vacio(v) ? [] : String(v).split(',');
    return [...new Set(lista.filter(x => !vacio(x)).map(x => entero(x, c.etiqueta, { min: 1 })))];
  }
  if (vacio(v)) {
    if (c.requerido) throw errorApp(`Falta el campo ${c.etiqueta}`);
    return null;
  }
  switch (c.tipo) {
    case 'numero': {
      const n = numero(v, c.etiqueta);
      if (c.min !== undefined && n < c.min) throw errorApp(`El campo ${c.etiqueta} debe ser mayor o igual a ${c.min}`);
      return n;
    }
    case 'entero': return entero(v, c.etiqueta, { min: c.min });
    case 'opcion': {
      const s = String(v).trim();
      if (!c.opciones.includes(s)) throw errorApp(`El campo ${c.etiqueta} no es una opción válida`);
      return s;
    }
    case 'ref': return entero(v, c.etiqueta, { min: 1 });
    case 'correo': {
      const s = texto(v, c.etiqueta, { max: c.max });
      if (!CORREO.test(s)) throw errorApp(`El campo ${c.etiqueta} no es un correo válido`);
      return s.toLowerCase();
    }
    default: {
      const s = texto(v, c.etiqueta, { max: c.max });
      return c.mayusculas ? s.toUpperCase() : s;
    }
  }
}

const camposDe = (def, edicion) => def.campos.filter(c => !(edicion && c.soloAlCrear));

/** Devuelve solo los campos de la definición, validados y normalizados.
 *  Con { edicion: true } omite los campos que solo se fijan al crear. */
export function validarDatos(def, cuerpo = {}, { edicion = false } = {}) {
  return Object.fromEntries(camposDe(def, edicion).map(c => [c.nombre, validarCampo(c, cuerpo[c.nombre])]));
}

const columnas = (def, edicion = false) => camposDe(def, edicion).filter(c => c.tipo !== 'refs').map(c => c.nombre);

export const sqlInsertar = def =>
  `INSERT INTO ${def.tabla} (${columnas(def).join(', ')}) VALUES (${columnas(def).map(c => `:${c}`).join(', ')}) RETURNING id INTO :id`;

export const sqlActualizar = def =>
  `UPDATE ${def.tabla} SET ${columnas(def, true).map(c => `${c} = :${c}`).join(', ')} WHERE id = :id`;

/** Etiqueta del campo cuya UNIQUE aparece en el mensaje de Oracle, o null. */
export function campoDeRestriccion(def, mensaje) {
  const m = /\([^().]+\.([A-Z0-9_$#]+)\)/.exec(String(mensaje || ''));
  const campo = m && def.restricciones?.[m[1]];
  return campo ? def.campos.find(c => c.nombre === campo)?.etiqueta ?? null : null;
}

/** Lo que necesita el frontend para pintar la lista y el formulario (sin SQL ni tablas). */
export function definicionPublica(def) {
  const { titulo, singular, descripcion, permiso, campos } = def;
  return {
    titulo, singular, descripcion, permiso, soloEditar: !!def.soloEditar, sinActivo: !!def.sinActivo,
    campos: campos.map(({ relacion, ...c }) => c),
  };
}
