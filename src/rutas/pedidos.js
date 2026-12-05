/**
 * rutas/pedidos.js — Ventas: pedidos, cargos, domicilio, fases, pagos, entregas y recibos.
 *
 * Escritura (solo procedimientos de pkg_pedidos; la base valida fases, existencias,
 * saldos y permisos):
 *   POST /api/pedidos  {cliente_id, es_domicilio, descuento, precio_extra?, concepto_extra?,
 *                       productos:[{producto_id, cantidad}], domicilio?:{domiciliario_id, zona_id, direccion?, ciudad?}}
 *        → sp_crear_pedido + sp_agregar_producto_pedido + sp_actualizar_cargos_pedido + sp_asignar_domicilio
 *          en una sola transacción (todo o nada).
 *   POST   /api/pedidos/:id/productos            {producto_id, cantidad} → sp_agregar_producto_pedido
 *   PUT    /api/pedidos/:id/productos/:producto  {cantidad}              → sp_actualizar_cantidad_pedido
 *   DELETE /api/pedidos/:id/productos/:producto                          → sp_quitar_producto_pedido
 *   PUT    /api/pedidos/:id/cargos    {descuento, precio_extra, concepto_extra} → sp_actualizar_cargos_pedido
 *   PUT    /api/pedidos/:id/domicilio {domiciliario_id, zona_id, direccion, ciudad} → sp_asignar_domicilio
 *   POST   /api/pedidos/:id/fase      {fase}                             → sp_cambiar_fase
 *   POST   /api/pedidos/:id/pagos     {metodo_pago_id, valor, referencia?} → sp_registrar_pago
 *   POST   /api/entregas/:id          {efectivo_recaudado, observaciones?} → sp_registrar_entrega
 * Lectura (vistas; cada una verifica antes el permiso):
 *   GET /api/pedidos?fase=&q=  VW_PEDIDOS · GET /api/pedidos/:id detalle + transiciones válidas
 *   GET /api/pagos  VW_PEDIDOS con saldo · GET /api/entregas  VW_RECIBO_DOMICILIARIO
 *   GET /api/recibos · GET /api/recibos/:id?tipo=cliente|domiciliario  VW_RECIBO_*
 * Notas: las transiciones que se ofrecen en pantalla salen de pkg_pedidos.fn_transicion_valida;
 *   que el cambio proceda (saldo 0, productos, domicilio completo…) lo decide la base.
 */
import { enSesion } from './comun.js';
import { fila, filas, llamar, salidaNumero, verificarPermiso, verificarAlguno } from '../bd/consultas.js';
import { entero, numero, texto, opcional } from '../validacion.js';
import { errorApp } from '../errores.js';

const id = (v, campo = 'pedido') => entero(v, campo, { min: 1 });
const FASES = ['PEDIDO', 'EMPACADO', 'ENTREGADO', 'PAGADO', 'CANCELADO'];

async function asignarDomicilio(con, pedido, d) {
  await con.execute(`BEGIN pkg_pedidos.sp_asignar_domicilio(p_pedido_id => :p, p_usuario_domiciliario_id => :u,
      p_zona_domicilio_id => :z, p_direccion_entrega => :dir, p_ciudad_entrega => NVL(:ciu, 'Medellín')); END;`, {
    p: pedido,
    u: id(d.domiciliario_id, 'domiciliario'),
    z: id(d.zona_id, 'zona'),
    dir: opcional(d.direccion, v => texto(v, 'dirección', { max: 250 })),
    ciu: opcional(d.ciudad, v => texto(v, 'ciudad', { max: 100 })),
  });
}

async function cambiarCargos(con, pedido, b) {
  await con.execute(`BEGIN pkg_pedidos.sp_actualizar_cargos_pedido(p_pedido_id => :p, p_descuento => :d,
      p_precio_extra => :x, p_concepto_extra => :c); END;`, {
    p: pedido,
    d: opcional(b.descuento, v => numero(v, 'descuento')) ?? 0,
    x: opcional(b.precio_extra, v => numero(v, 'precio extra')) ?? 0,
    c: opcional(b.concepto_extra, v => texto(v, 'concepto extra', { max: 150 })),
  });
}

async function detallePedido(con, pedido) {
  const p = await fila(con, 'SELECT * FROM vw_pedidos WHERE pedido_id = :id', { id: pedido });
  if (!p) throw errorApp('Pedido no encontrado', 404);
  const o = await fila(con, 'SELECT p.es_domicilio, p.zona.id AS zona_id FROM ov_pedidos p WHERE p.id = :id', { id: pedido });
  return {
    pedido: { ...p, es_domicilio: o.es_domicilio, zona_id: o.zona_id },
    productos: await filas(con, `
      SELECT d.producto.id AS producto_id, d.producto.codigo AS codigo, d.producto.nombre AS producto,
             d.cantidad, d.precio_unitario, d.subtotal
        FROM ov_pedidos p, TABLE(p.detalles) d WHERE p.id = :id ORDER BY d.fecha_cre`, { id: pedido }),
    pagos: await filas(con, `
      SELECT g.metodo.nombre AS metodo, g.valor, g.pagado, g.referencia, g.fecha_cre
        FROM ov_pedidos p, TABLE(p.pagos) g WHERE p.id = :id ORDER BY g.fecha_cre`, { id: pedido }),
    historial: await filas(con, `SELECT fase, fecha_cambio, usuario FROM vw_historial_pedidos
                                  WHERE pedido = :c ORDER BY historial_id`, { c: p.codigo }),
    transiciones: (await filas(con, `
      SELECT f.nombre FROM ov_fases_pedido f, ov_pedidos p
       WHERE p.id = :id AND pkg_pedidos.fn_transicion_valida(p.fn_fase(), f.nombre, p.es_domicilio) = 1
       ORDER BY f.id`, { id: pedido })).map(f => f.nombre),
  };
}

export function rutasPedidos(api, { gestor }) {
  api.post('/pedidos', enSesion(gestor, async (con, req) => {
    const b = req.body ?? {};
    const productos = Array.isArray(b.productos) ? b.productos : [];
    if (!productos.length) throw errorApp('El pedido debe tener al menos un producto');
    const esDomicilio = b.es_domicilio ? 1 : 0;
    const { pid } = await llamar(con, `BEGIN pkg_pedidos.sp_crear_pedido(p_cliente_id => :c, p_es_domicilio => :d,
        p_descuento => 0, p_pedido_id => :pid); END;`,
      { c: id(b.cliente_id, 'cliente'), d: esDomicilio, pid: salidaNumero() });
    for (const [i, l] of productos.entries()) {
      await con.execute('BEGIN pkg_pedidos.sp_agregar_producto_pedido(:p, :prod, :n); END;', {
        p: pid, prod: id(l.producto_id, `producto (línea ${i + 1})`), n: numero(l.cantidad, `cantidad (línea ${i + 1})`),
      });
    }
    // El descuento va después de los productos: la base no deja que supere el subtotal.
    if (Number(b.descuento) || Number(b.precio_extra)) await cambiarCargos(con, pid, b);
    if (esDomicilio && b.domicilio) await asignarDomicilio(con, pid, b.domicilio);
    return { pedido_id: pid };
  }, 201));

  api.get('/pedidos', enSesion(gestor, async (con, req) => {
    await verificarPermiso(con, 'VENTAS_REGISTRAR');
    const binds = {};
    const donde = [];
    const fase = String(req.query.fase ?? '');
    if (fase === 'CURSO') donde.push("fase NOT IN ('PAGADO','CANCELADO')");
    else if (FASES.includes(fase)) { donde.push('fase = :fase'); binds.fase = fase; }
    if (req.query.q) {
      donde.push("(UPPER(codigo) LIKE :q OR UPPER(cliente) LIKE :q OR UPPER(NVL(domiciliario,' ')) LIKE :q)");
      binds.q = `%${texto(req.query.q, 'búsqueda', { max: 60 }).toUpperCase()}%`;
    }
    return filas(con, `SELECT pedido_id, codigo, fecha_pedido, cliente, tipo_entrega, fase, vendedor, total,
                              total_pagado, saldo, domiciliario, zona
                         FROM vw_pedidos ${donde.length ? 'WHERE ' + donde.join(' AND ') : ''}
                        ORDER BY pedido_id DESC FETCH FIRST 200 ROWS ONLY`, binds);
  }));

  api.get('/pedidos/:id', enSesion(gestor, async (con, req) => {
    await verificarPermiso(con, 'VENTAS_REGISTRAR');
    return detallePedido(con, id(req.params.id));
  }));

  api.post('/pedidos/:id/productos', enSesion(gestor, async (con, req) => {
    await con.execute('BEGIN pkg_pedidos.sp_agregar_producto_pedido(:p, :prod, :n); END;', {
      p: id(req.params.id), prod: id(req.body?.producto_id, 'producto'), n: numero(req.body?.cantidad, 'cantidad'),
    });
  }));

  api.put('/pedidos/:id/productos/:producto', enSesion(gestor, async (con, req) => {
    await con.execute('BEGIN pkg_pedidos.sp_actualizar_cantidad_pedido(:p, :prod, :n); END;', {
      p: id(req.params.id), prod: id(req.params.producto, 'producto'), n: numero(req.body?.cantidad, 'cantidad'),
    });
  }));

  api.delete('/pedidos/:id/productos/:producto', enSesion(gestor, async (con, req) => {
    await con.execute('BEGIN pkg_pedidos.sp_quitar_producto_pedido(:p, :prod); END;', {
      p: id(req.params.id), prod: id(req.params.producto, 'producto'),
    });
  }));

  api.put('/pedidos/:id/cargos', enSesion(gestor, (con, req) => cambiarCargos(con, id(req.params.id), req.body ?? {})));

  api.put('/pedidos/:id/domicilio', enSesion(gestor, (con, req) => asignarDomicilio(con, id(req.params.id), req.body ?? {})));

  api.post('/pedidos/:id/fase', enSesion(gestor, async (con, req) => {
    await con.execute('BEGIN pkg_pedidos.sp_cambiar_fase(:p, :f); END;', {
      p: id(req.params.id), f: texto(req.body?.fase, 'fase', { max: 20 }).toUpperCase(),
    });
  }));

  api.post('/pedidos/:id/pagos', enSesion(gestor, async (con, req) => {
    const b = req.body ?? {};
    await con.execute(`BEGIN pkg_pedidos.sp_registrar_pago(p_pedido_id => :p, p_metodo_pago_id => :m,
        p_valor => :v, p_pagado => 1, p_referencia => :r); END;`, {
      p: id(req.params.id), m: id(b.metodo_pago_id, 'método de pago'), v: numero(b.valor, 'valor'),
      r: opcional(b.referencia, v => texto(v, 'referencia', { max: 100 })),
    });
  }));

  api.get('/pagos', enSesion(gestor, async con => {
    await verificarPermiso(con, 'VENTAS_REGISTRAR');
    return filas(con, `SELECT pedido_id, codigo, fecha_pedido, cliente, tipo_entrega, fase, total, total_pagado, saldo
                         FROM vw_pedidos WHERE fase NOT IN ('PAGADO','CANCELADO')
                        ORDER BY saldo DESC, pedido_id DESC FETCH FIRST 200 ROWS ONLY`);
  }));

  api.get('/entregas', enSesion(gestor, async con => {
    await verificarPermiso(con, 'ENTREGAS_REGISTRAR');
    // Quien registra ventas ve todas; el domiciliario solo las suyas.
    const filtro = `(pkg_seguridad.fn_tiene_permiso('VENTAS_REGISTRAR') = 1
                     OR p.usuario_domiciliario_id = pkg_seguridad.fn_usuario_actual)`;
    return {
      pendientes: await filas(con, `
        SELECT r.*, p.saldo FROM vw_recibo_domiciliario r JOIN vw_pedidos p ON p.pedido_id = r.pedido_id
         WHERE r.fase = 'EMPACADO' AND ${filtro} ORDER BY r.pedido_id`),
      entregadas: await filas(con, `
        SELECT p.pedido_id, p.codigo, p.cliente, p.domiciliario, p.fecha_entrega, p.efectivo_recaudado, p.fase
          FROM vw_pedidos p WHERE p.fecha_entrega IS NOT NULL AND ${filtro}
         ORDER BY p.fecha_entrega DESC FETCH FIRST 20 ROWS ONLY`),
    };
  }));

  api.post('/entregas/:id', enSesion(gestor, async (con, req) => {
    const b = req.body ?? {};
    await con.execute(`BEGIN pkg_pedidos.sp_registrar_entrega(p_pedido_id => :p, p_efectivo_recaudado => :e,
        p_observaciones => :o); END;`, {
      p: id(req.params.id),
      e: opcional(b.efectivo_recaudado, v => numero(v, 'efectivo recaudado')) ?? 0,
      o: opcional(b.observaciones, v => texto(v, 'observaciones', { max: 500 })),
    });
  }));

  api.get('/recibos', enSesion(gestor, async con => {
    await verificarPermiso(con, 'RECIBOS_GENERAR');
    return filas(con, `SELECT pedido_id, codigo, fecha_pedido, cliente, tipo_entrega, fase, total, saldo
                         FROM vw_pedidos ORDER BY pedido_id DESC FETCH FIRST 100 ROWS ONLY`);
  }));

  api.get('/recibos/:id', enSesion(gestor, async (con, req) => {
    await verificarAlguno(con, ['RECIBOS_GENERAR']);
    const pedido = id(req.params.id);
    const cab = await fila(con, 'SELECT * FROM vw_pedidos WHERE pedido_id = :id', { id: pedido });
    if (!cab) throw errorApp('Pedido no encontrado', 404);
    if (req.query.tipo === 'domiciliario') {
      const r = await fila(con, 'SELECT * FROM vw_recibo_domiciliario WHERE pedido_id = :id', { id: pedido });
      if (!r) throw errorApp('El pedido no es a domicilio', 404);
      return { tipo: 'domiciliario', pedido: cab, recibo: r };
    }
    const lineas = await filas(con, 'SELECT * FROM vw_recibo_cliente WHERE pedido_id = :id', { id: pedido });
    return { tipo: 'cliente', pedido: cab, lineas };
  }));
}
