/**
 * Pruebas de src/autenticacion.js: hashes bcrypt de PHP ($2y$) verificados con bcryptjs.
 * Uso: npm test
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { normalizarHashPhp, verificarClave, MENSAJE_LOGIN_FALLIDO, hashClave, validarClaveNueva } from '../../src/autenticacion.js';

// Un hash "de PHP": el mismo algoritmo, solo cambia el prefijo
const hashPhp = clave => bcrypt.hashSync(clave, 4).replace(/^\$2b\$/, '$2y$');

test('normalizarHashPhp cambia el prefijo $2y$ por $2b$', () => {
  assert.equal(normalizarHashPhp('$2y$10$abcdefghijklmnopqrstuu'), '$2b$10$abcdefghijklmnopqrstuu');
});

test('normalizarHashPhp deja igual un hash que ya es $2b$ o $2a$', () => {
  assert.equal(normalizarHashPhp('$2b$10$xyz'), '$2b$10$xyz');
  assert.equal(normalizarHashPhp('$2a$10$xyz'), '$2a$10$xyz');
});

test('verificarClave acepta la clave correcta contra un hash $2y$', async () => {
  assert.equal(await verificarClave('Dulce123', hashPhp('Dulce123')), true);
});

test('verificarClave rechaza una clave incorrecta', async () => {
  assert.equal(await verificarClave('otra', hashPhp('Dulce123')), false);
});

test('verificarClave devuelve false (sin lanzar) con hash vacío o dañado', async () => {
  assert.equal(await verificarClave('x', null), false);
  assert.equal(await verificarClave('x', 'no-es-un-hash'), false);
});

test('el mensaje de login fallido es siempre el mismo', () => {
  assert.equal(MENSAJE_LOGIN_FALLIDO, 'Correo o contraseña incorrectos');
});

test('hashClave produce un hash $2y$ (como PHP) que verificarClave acepta', async () => {
  const h = await hashClave('Clave.Segura1');
  assert.match(h, /^\$2y\$10\$[./A-Za-z0-9]{53}$/);
  assert.equal(await verificarClave('Clave.Segura1', h), true);
  assert.equal(await verificarClave('otra', h), false);
});

test('validarClaveNueva exige mínimo 8 caracteres y máximo 72 bytes (límite de bcrypt)', () => {
  assert.throws(() => validarClaveNueva('corta'), { estado: 400, message: 'La clave debe tener al menos 8 caracteres' });
  assert.throws(() => validarClaveNueva(''), { estado: 400 });
  assert.throws(() => validarClaveNueva('ñ'.repeat(40)), { message: /demasiado larga/ });
  assert.equal(validarClaveNueva('  Clave.Segura1  '), '  Clave.Segura1  ', 'no recorta: los espacios son parte de la clave');
});
