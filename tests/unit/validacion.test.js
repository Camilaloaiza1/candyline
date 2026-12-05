/**
 * Pruebas de src/validacion.js: validación de FORMA de las entradas (tipos y
 * formatos). Las reglas de negocio (existencia >= 0, fases…) las valida la base:
 * por eso un entero negativo pasa si no se pide mínimo.
 * Uso: npm test
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { entero, numero, fecha, texto, opcional } from '../../src/validacion.js';

const falla400 = (fn, patron) => assert.throws(fn, e => e.estado === 400 && patron.test(e.message));

test('entero convierte texto numérico y acepta negativos si no hay mínimo', () => {
  assert.equal(entero('12', 'cantidad'), 12);
  assert.equal(entero(-5, 'existencia real'), -5);
});

test('entero rechaza vacío, decimales y texto con 400 nombrando el campo', () => {
  falla400(() => entero('', 'cantidad'), /cantidad/);
  falla400(() => entero(undefined, 'cantidad'), /cantidad/);
  falla400(() => entero('1.5', 'cantidad'), /entero/);
  falla400(() => entero('abc', 'cantidad'), /cantidad/);
});

test('entero con mínimo rechaza valores menores (ids)', () => {
  falla400(() => entero(0, 'pedido', { min: 1 }), /pedido/);
  assert.equal(entero('7', 'pedido', { min: 1 }), 7);
});

test('numero acepta decimales y rechaza texto', () => {
  assert.equal(numero('1500.5', 'precio'), 1500.5);
  falla400(() => numero('x', 'precio'), /precio/);
});

test('fecha acepta AAAA-MM-DD y devuelve un Date local a medianoche', () => {
  const d = fecha('2026-12-04', 'desde');
  assert.equal(d.getFullYear(), 2026);
  assert.equal(d.getMonth(), 11);
  assert.equal(d.getDate(), 4);
  assert.equal(d.getHours(), 0);
});

test('fecha rechaza formatos y fechas imposibles', () => {
  falla400(() => fecha('04/12/2026', 'desde'), /desde/);
  falla400(() => fecha('2026-02-30', 'desde'), /desde/);
});

test('texto recorta espacios, exige valor y respeta el máximo', () => {
  assert.equal(texto('  hola ', 'nota'), 'hola');
  falla400(() => texto('   ', 'nota'), /nota/);
  falla400(() => texto('abcdef', 'nota', { max: 3 }), /3/);
});

test('opcional devuelve null si el valor viene vacío y si no aplica el validador', () => {
  assert.equal(opcional('', v => entero(v, 'x')), null);
  assert.equal(opcional(undefined, v => entero(v, 'x')), null);
  assert.equal(opcional('3', v => entero(v, 'x')), 3);
});
