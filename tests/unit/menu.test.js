/**
 * Pruebas de src/menu.js: armado del árbol a partir de las filas de
 * pkg_seguridad.sp_menu_usuario (nivel, id, menu_padre_id, nombre, ruta, icono, orden).
 * Uso: npm test
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { construirArbol } from '../../src/menu.js';

const fila = (nivel, id, menu_padre_id, nombre, ruta, icono, orden) =>
  ({ nivel, id, menu_padre_id, nombre, ruta, icono, orden });

test('las opciones sin padre quedan en la raíz, en el orden recibido', () => {
  const arbol = construirArbol([fila(1, 1, null, 'Inicio', '/inicio', 'home', 1), fila(1, 16, null, 'Entregas', '/entregas', 'bike', 7)]);
  assert.deepEqual(arbol.map(o => o.nombre), ['Inicio', 'Entregas']);
  assert.deepEqual(arbol[0], { id: 1, nombre: 'Inicio', ruta: '/inicio', icono: 'home', hijos: [] });
});

test('las hijas cuelgan de su padre conservando el orden del cursor', () => {
  const arbol = construirArbol([
    fila(1, 12, null, 'Ventas', null, 'cart', 6),
    fila(2, 13, 12, 'Nuevo pedido', '/pedidos/nuevo', null, 1),
    fila(2, 14, 12, 'Pedidos', '/pedidos', null, 2),
    fila(1, 16, null, 'Entregas', '/entregas', 'bike', 7),
  ]);
  assert.equal(arbol.length, 2);
  assert.deepEqual(arbol[0].hijos.map(h => h.ruta), ['/pedidos/nuevo', '/pedidos']);
  assert.deepEqual(arbol[1].hijos, []);
});

test('una opción cuyo padre no vino en el cursor se descarta', () => {
  const arbol = construirArbol([fila(2, 99, 50, 'Huérfana', '/x', null, 1)]);
  assert.deepEqual(arbol, []);
});

test('acepta columnas en MAYÚSCULAS como las entrega Oracle', () => {
  const arbol = construirArbol([{ NIVEL: 1, ID: 1, MENU_PADRE_ID: null, NOMBRE: 'Inicio', RUTA: '/inicio', ICONO: 'home', ORDEN: 1 }]);
  assert.equal(arbol[0].nombre, 'Inicio');
});

test('sin filas devuelve un árbol vacío', () => {
  assert.deepEqual(construirArbol([]), []);
});
