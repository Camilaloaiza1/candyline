/*
 * Pruebas de public/js/flujo.js (iteración 1.4, usabilidad): lógica pura del frontend.
 *  - bandeja del día (qué pedidos esperan empaque, entrega o cobro)
 *  - pasos del pedido para la barra de fases y su siguiente paso
 *  - encabezados legibles de los reportes
 * Uso: npm test (no necesita navegador: el módulo no toca el DOM).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clasificarBandeja, pasosPedido, siguientePaso, etiquetaColumna, faseDeEnlace } from '../../public/js/flujo.js';

const p = (id, fase, tipo_entrega = 'DOMICILIO', saldo = 0, fecha = `2026-12-0${id}T10:00:00Z`) =>
  ({ pedido_id: id, codigo: `CL-${id}`, fase, tipo_entrega, saldo, fecha_pedido: fecha });

test('bandeja: por empacar (PEDIDO), por entregar (EMPACADO a domicilio) y por cobrar', () => {
  const b = clasificarBandeja([
    p(1, 'PEDIDO'), p(2, 'EMPACADO', 'DOMICILIO'), p(3, 'EMPACADO', 'TIENDA', 5000),
    p(4, 'ENTREGADO', 'DOMICILIO', 2000), p(5, 'ENTREGADO', 'DOMICILIO', 0), p(6, 'PAGADO'), p(7, 'CANCELADO'),
  ]);
  assert.deepEqual(b.porEmpacar.map(x => x.pedido_id), [1]);
  assert.deepEqual(b.porEntregar.map(x => x.pedido_id), [2]);
  assert.deepEqual(b.porCobrar.map(x => x.pedido_id), [3, 4, 5], 'entregados (aunque no deban) esperan cerrarse como pagados');
});

test('bandeja: los más antiguos primero', () => {
  const b = clasificarBandeja([p(2, 'PEDIDO', 'TIENDA', 0, '2026-12-04T10:00:00Z'), p(1, 'PEDIDO', 'TIENDA', 0, '2026-12-01T10:00:00Z')]);
  assert.deepEqual(b.porEmpacar.map(x => x.pedido_id), [1, 2]);
});

test('pasos: a domicilio son 4 y en tienda 3, marcando hechos, actual y pendientes', () => {
  assert.deepEqual(pasosPedido(p(1, 'EMPACADO', 'DOMICILIO')).map(x => `${x.fase}:${x.estado}`),
    ['PEDIDO:hecho', 'EMPACADO:actual', 'ENTREGADO:pendiente', 'PAGADO:pendiente']);
  assert.deepEqual(pasosPedido(p(1, 'PEDIDO', 'TIENDA')).map(x => `${x.fase}:${x.estado}`),
    ['PEDIDO:actual', 'EMPACADO:pendiente', 'PAGADO:pendiente']);
  assert.ok(pasosPedido(p(1, 'PAGADO', 'TIENDA')).every(x => x.estado !== 'pendiente'));
});

test('pasos: un pedido cancelado no tiene paso actual', () => {
  assert.ok(pasosPedido(p(1, 'CANCELADO')).every(x => x.estado === 'pendiente'));
});

test('siguiente paso: empacar, entregar o cobrar según fase, tipo y saldo', () => {
  const todos = () => true;
  assert.deepEqual(siguientePaso(p(1, 'PEDIDO'), ['EMPACADO', 'CANCELADO'], todos), { accion: 'fase', fase: 'EMPACADO', etiqueta: 'Marcar empacado' });
  assert.deepEqual(siguientePaso(p(1, 'EMPACADO', 'DOMICILIO'), ['ENTREGADO', 'CANCELADO'], todos), { accion: 'entrega', etiqueta: 'Registrar entrega' });
  assert.deepEqual(siguientePaso(p(1, 'EMPACADO', 'TIENDA', 3000), ['PAGADO', 'CANCELADO'], todos), { accion: 'pago', etiqueta: 'Registrar pago' });
  assert.deepEqual(siguientePaso(p(1, 'ENTREGADO', 'DOMICILIO', 0), ['PAGADO'], todos), { accion: 'fase', fase: 'PAGADO', etiqueta: 'Marcar pagado' });
});

test('siguiente paso: con saldo nunca ofrece "Marcar pagado" (la base lo rechazaría con -20019)', () => {
  const s = siguientePaso(p(1, 'ENTREGADO', 'DOMICILIO', 1), ['PAGADO'], () => true);
  assert.equal(s.accion, 'pago');
});

test('siguiente paso: sin permiso de entregas no ofrece registrar la entrega; cerrado no ofrece nada', () => {
  assert.equal(siguientePaso(p(1, 'EMPACADO', 'DOMICILIO'), ['ENTREGADO'], c => c !== 'ENTREGAS_REGISTRAR'), null);
  assert.equal(siguientePaso(p(1, 'PAGADO'), [], () => true), null);
});

test('encabezados de reporte legibles, con respaldo para columnas nuevas', () => {
  assert.equal(etiquetaColumna('tipo_entrega'), 'Entrega');
  assert.equal(etiquetaColumna('valor_a_pagar'), 'A pagar al domiciliario');
  assert.equal(etiquetaColumna('columna_que_no_existe'), 'Columna que no existe');
});

test('fase inicial de la lista de pedidos: la del enlace si es válida; si no, "en curso"', () => {
  assert.equal(faseDeEnlace('?fase=PEDIDO'), 'PEDIDO');
  assert.equal(faseDeEnlace('?fase=pedido'), 'PEDIDO');
  assert.equal(faseDeEnlace('?fase='), '');
  assert.equal(faseDeEnlace(''), 'CURSO');
  assert.equal(faseDeEnlace('?fase=CUALQUIERA'), 'CURSO');
});
