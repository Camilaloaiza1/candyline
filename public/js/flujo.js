/*
 * flujo.js — Lógica pura del flujo de pedidos para la interfaz (iteración 1.4, usabilidad).
 *
 * Uso: lo importan las vistas (Inicio, detalle del pedido, reportes); no toca el DOM, por eso
 *   se prueba con node:test (tests/unit/flujo.test.js).
 *   - clasificarBandeja(pedidosEnCurso) → { porEmpacar, porEntregar, porCobrar }
 *   - pasosPedido(pedido)               → barra de fases [{ fase, etiqueta, estado }]
 *   - siguientePaso(pedido, transiciones, tiene) → el botón principal sugerido (o null)
 *   - etiquetaColumna(clave)            → encabezado legible de una columna de reporte
 *   - faseDeEnlace('?fase=PEDIDO')      → fase inicial de la lista de pedidos (enlaces de la bandeja)
 * Notas: la base sigue siendo quien decide (fn_transicion_valida, -20019 si se marca pagado con
 *   saldo). Esto solo SUGIERE el paso natural para que nadie tenga que adivinar qué sigue.
 */

const FASES_DOMICILIO = ['PEDIDO', 'EMPACADO', 'ENTREGADO', 'PAGADO'];
const FASES_TIENDA = ['PEDIDO', 'EMPACADO', 'PAGADO'];
const ETIQUETA_FASE = { PEDIDO: 'Pedido', EMPACADO: 'Empacado', ENTREGADO: 'Entregado', PAGADO: 'Pagado' };
const porFecha = (a, b) => String(a.fecha_pedido).localeCompare(String(b.fecha_pedido));

/** Reparte los pedidos en curso en las tres bandejas del día (más antiguos primero). */
export function clasificarBandeja(pedidos) {
  const abiertos = pedidos.filter(p => !['PAGADO', 'CANCELADO'].includes(p.fase)).sort(porFecha);
  return {
    porEmpacar: abiertos.filter(p => p.fase === 'PEDIDO'),
    porEntregar: abiertos.filter(p => p.fase === 'EMPACADO' && p.tipo_entrega === 'DOMICILIO'),
    // Esperan plata o, si ya no deben nada, que alguien los cierre como pagados.
    porCobrar: abiertos.filter(p => (p.fase === 'EMPACADO' && p.tipo_entrega !== 'DOMICILIO') || p.fase === 'ENTREGADO'),
  };
}

/** Pasos de la barra de fases según el tipo de entrega. */
export function pasosPedido(p) {
  const fases = p.tipo_entrega === 'DOMICILIO' ? FASES_DOMICILIO : FASES_TIENDA;
  const i = fases.indexOf(p.fase); // -1 si está cancelado
  return fases.map((fase, k) => ({
    fase, etiqueta: ETIQUETA_FASE[fase],
    estado: i < 0 ? 'pendiente' : k < i || (k === i && fase === 'PAGADO') ? 'hecho' : k === i ? 'actual' : 'pendiente',
  }));
}

/**
 * El paso natural siguiente. `transiciones` = fases permitidas por la base desde la actual;
 * `tiene(codigoPermiso)` = permisos del usuario. Devuelve null si no hay nada que sugerir.
 */
export function siguientePaso(p, transiciones, tiene) {
  if (p.fase === 'PEDIDO' && transiciones.includes('EMPACADO')) return { accion: 'fase', fase: 'EMPACADO', etiqueta: 'Marcar empacado' };
  if (p.fase === 'EMPACADO' && p.tipo_entrega === 'DOMICILIO') {
    return transiciones.includes('ENTREGADO') && tiene('ENTREGAS_REGISTRAR') ? { accion: 'entrega', etiqueta: 'Registrar entrega' } : null;
  }
  if (!transiciones.includes('PAGADO')) return null;
  if (Number(p.saldo) > 0) return { accion: 'pago', etiqueta: 'Registrar pago' };
  return { accion: 'fase', fase: 'PAGADO', etiqueta: 'Marcar pagado' };
}

/**
 * Fase con que abre la lista de pedidos desde un enlace (#/pedidos?fase=PEDIDO, 1.5).
 * '' = todas; un valor desconocido o ausente vuelve a 'CURSO' (lo de siempre).
 */
export function faseDeEnlace(query) {
  const f = new URLSearchParams(query).get('fase');
  if (f === null) return 'CURSO';
  const F = f.toUpperCase();
  return F === '' || F === 'CURSO' || [...FASES_DOMICILIO, 'CANCELADO'].includes(F) ? F : 'CURSO';
}

/* Encabezados de los reportes (las claves vienen de los cursores de pkg_reportes). */
const COLUMNAS = {
  codigo: 'Pedido', fecha_pedido: 'Fecha', cliente: 'Cliente', tipo_entrega: 'Entrega', fase: 'Fase',
  subtotal: 'Subtotal', descuento: 'Descuento', precio_extra: 'Cargo extra', valor_domicilio: 'Domicilio',
  total: 'Total', total_pagado: 'Pagado', saldo: 'Saldo', vendedor: 'Vendedor', domiciliario: 'Domiciliario',
  telefono: 'Teléfono', entregas_realizadas: 'Entregas', valor_a_pagar: 'A pagar al domiciliario',
  efectivo_recaudado: 'Efectivo recibido', zona: 'Zona', valor_domicilios: 'Valor domicilios',
};
/** Encabezado legible; para columnas nuevas, la clave con espacios y mayúscula inicial. */
export function etiquetaColumna(clave) {
  if (COLUMNAS[clave]) return COLUMNAS[clave];
  const t = clave.replace(/_/g, ' ');
  return t.charAt(0).toUpperCase() + t.slice(1);
}
