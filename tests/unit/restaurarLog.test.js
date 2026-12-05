/**
 * Pruebas de scripts/restaurarLog.js: al borrar el esquema de prueba, el log plano
 * vuelve al tamaño que tenía al crearlo, sin perder líneas que haya escrito el
 * esquema real mientras tanto.
 * Uso: npm test
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { restaurarContenido } from '../../scripts/restaurarLog.js';

const linea = (bd, id) => `2026-12-04 10:00:0${id}|INSERT|CLIENTES|${id}|1|a@b.co|${bd}|EQ|::1||{"id":${id}}\n`;
const PREVIO = linea('C##CANDYLINE', 1) + linea('SYS', 2);

test('quita todo lo que escribió el esquema de prueba después del tamaño guardado', () => {
  const actual = PREVIO + linea('C##CANDYLINE_PRUEBA', 3) + linea('C##CANDYLINE_PRUEBA', 4);
  assert.equal(restaurarContenido(actual, Buffer.byteLength(PREVIO), 'C##CANDYLINE_PRUEBA'), PREVIO);
});

test('conserva las líneas del esquema real escritas mientras existía el de prueba', () => {
  const real = linea('C##CANDYLINE', 5);
  const actual = PREVIO + linea('C##CANDYLINE_PRUEBA', 3) + real;
  assert.equal(restaurarContenido(actual, Buffer.byteLength(PREVIO), 'C##CANDYLINE_PRUEBA'), PREVIO + real);
});

test('nunca toca lo que ya estaba antes del tamaño guardado (aunque sea del usuario de prueba)', () => {
  const previo = linea('C##CANDYLINE_PRUEBA', 9);
  assert.equal(restaurarContenido(previo, Buffer.byteLength(previo), 'C##CANDYLINE_PRUEBA'), previo);
});

test('cuenta bytes, no caracteres (tildes en UTF-8)', () => {
  const previo = '2026-12-04|UPDATE|ERRORES|1|1|a@b.co|C##CANDYLINE|EQ|::1|{"d":"número"}|{"d":"más"}\n';
  const actual = previo + linea('C##CANDYLINE_PRUEBA', 3);
  assert.equal(restaurarContenido(actual, Buffer.byteLength(previo), 'C##CANDYLINE_PRUEBA'), previo);
});
