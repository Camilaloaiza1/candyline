/**
 * Pruebas de src/errores.js: traducción de errores de Oracle / node-oracledb a
 * respuestas HTTP según las reglas del diseño (401, 403, 422, 500, 503).
 * Uso: npm test
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { traducirError } from '../../src/errores.js';

// Arma un error con la forma que entrega node-oracledb
const errOra = (num, texto) => Object.assign(
  new Error(`ORA-${num}: ${texto}\nORA-06512: en "C##CANDYLINE.PKG_ERRORES", línea 28`),
  { errorNum: num, code: `ORA-${num}` });
const errNjs = (code) => Object.assign(new Error(`${code}: algo`), { code });

test('ORA-20001 (sin sesión) responde 401', () => {
  const r = traducirError(errOra(20001, 'No hay un usuario en sesión'));
  assert.equal(r.estado, 401);
  assert.deepEqual(r.cuerpo, { codigo: -20001, mensaje: 'No hay un usuario en sesión' });
});

test('ORA-20003 (sin permiso) responde 403 con el código -20003', () => {
  const r = traducirError(errOra(20003, 'El usuario v@x.com no tiene el permiso REPORTES_VER'));
  assert.equal(r.estado, 403);
  assert.equal(r.cuerpo.codigo, -20003);
  assert.equal(r.cuerpo.mensaje, 'El usuario v@x.com no tiene el permiso REPORTES_VER');
});

test('otro error propio (-20000..-20999) responde 422 solo con la primera línea del mensaje', () => {
  const r = traducirError(errOra(20014, 'La existencia real debe ser un número entero mayor o igual a cero'));
  assert.equal(r.estado, 422);
  assert.deepEqual(r.cuerpo, { codigo: -20014, mensaje: 'La existencia real debe ser un número entero mayor o igual a cero' });
});

test('los límites -20000 y -20999 también son errores de negocio', () => {
  assert.equal(traducirError(errOra(20000, 'a')).estado, 422);
  assert.equal(traducirError(errOra(20999, 'b')).estado, 422);
});

test('un ORA fuera del rango propio responde 500 "Error interno" con su código', () => {
  const r = traducirError(errOra(942, 'la tabla o vista no existe'));
  assert.equal(r.estado, 500);
  assert.deepEqual(r.cuerpo, { codigo: -942, mensaje: 'Error interno' });
});

test('sin conexión con la base (ORA-12541 / ORA-12514) responde 503', () => {
  assert.equal(traducirError(errOra(12541, 'no hay listener')).estado, 503);
  assert.equal(traducirError(errOra(12514, 'servicio desconocido')).estado, 503);
});

test('errores NJS-5xx de red del modo thin responden 503', () => {
  const r = traducirError(errNjs('NJS-503'));
  assert.equal(r.estado, 503);
  assert.match(r.cuerpo.mensaje, /base de datos/i);
});

test('NJS-040 (pool lleno) responde 503 "No hay conexiones libres"', () => {
  const r = traducirError(errNjs('NJS-040'));
  assert.equal(r.estado, 503);
  assert.equal(r.cuerpo.mensaje, 'No hay conexiones libres');
});

test('un error de validación propio de la aplicación conserva su estado', () => {
  const e = Object.assign(new Error('El campo cantidad es obligatorio'), { estado: 400 });
  assert.deepEqual(traducirError(e), { estado: 400, cuerpo: { mensaje: 'El campo cantidad es obligatorio' } });
});

test('cualquier otro error desconocido responde 500 "Error interno"', () => {
  const r = traducirError(new TypeError('x is undefined'));
  assert.equal(r.estado, 500);
  assert.deepEqual(r.cuerpo, { mensaje: 'Error interno' });
});

test('un error de la aplicación con código ORA lo conserva en el cuerpo', () => {
  const e = Object.assign(new Error('Ya existe un registro con ese valor (Nombre)'), { estado: 422, codigo: -1 });
  assert.deepEqual(traducirError(e), { estado: 422, cuerpo: { codigo: -1, mensaje: 'Ya existe un registro con ese valor (Nombre)' } });
});
