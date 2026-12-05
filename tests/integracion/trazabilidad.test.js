/**
 * Integración: trazabilidad y capa de objetos.
 *  - auditoría con filas y log plano
 *  - excepción registrada en BITACORA_EXCEPCIONES pese al ROLLBACK
 *  - prueba de punta a punta: editar el mensaje de -20014 y verlo en pantalla y en "Ocurridas"
 *  - /objetos con 5.6 = 0 diferencias
 * Uso: npm run test:integracion (requiere npm run bd:prueba:crear)
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { iniciarApp, cliente } from './ayuda.js';
import { leerConfig } from '../../src/config.js';

const USUARIO_PRUEBA_BD = leerConfig().bd.usuarioPrueba;

let app, admin;
before(async () => {
  app = await iniciarApp();
  admin = cliente(app.base);
  assert.equal((await admin.login('admin')).estado, 200);
});
after(async () => { await app.cerrar(); });

const unProducto = async () => (await admin.get('/api/catalogos/productos')).datos[0];

test('la auditoría devuelve filas paginadas con nombre de usuario y su detalle', async () => {
  const r = await admin.get('/api/auditoria?pagina=1');
  assert.equal(r.estado, 200);
  assert.ok(r.datos.total > 0);
  assert.ok(r.datos.filas.length > 0 && r.datos.filas.length <= 50);
  assert.equal(r.datos.por_pagina, 50);
  const conUsuario = r.datos.filas.find(f => f.usuario_id);
  assert.ok(conUsuario.usuario, 'trae el nombre desde ov_usuarios');
  const det = await admin.get(`/api/auditoria/${r.datos.filas[0].id}`);
  assert.equal(det.estado, 200);
  assert.ok('datos_anteriores' in det.datos && 'datos_nuevos' in det.datos);
});

test('la auditoría filtra por tabla y acción', async () => {
  const r = await admin.get('/api/auditoria?tabla=USUARIOS&accion=UPDATE');
  assert.ok(r.datos.filas.every(f => f.tabla_afectada === 'USUARIOS' && f.accion === 'UPDATE'));
});

test('el log plano del día tiene líneas del esquema de prueba', async () => {
  const r = await admin.get('/api/auditoria/log');
  assert.equal(r.estado, 200);
  assert.ok(r.datos.archivo);
  assert.ok(r.datos.lineas.some(l => l.usuario_bd === USUARIO_PRUEBA_BD));
});

test('una excepción queda en BITACORA_EXCEPCIONES aunque la operación hizo ROLLBACK', async () => {
  const antes = (await admin.get('/api/excepciones?codigo=-20014')).datos.total;
  const p = await unProducto();
  const r = await admin.post('/api/inventario/ajustes', { producto_id: p.id, existencia_real: -1, observaciones: 'x' });
  assert.equal(r.datos.codigo, -20014);
  const despues = await admin.get('/api/excepciones?codigo=-20014');
  assert.equal(despues.datos.total, antes + 1);
  const ultima = despues.datos.filas[0];
  assert.equal(ultima.correo, 'admin@candyline.com');
  assert.equal(ultima.modulo, 'Inventario');
  assert.ok(despues.datos.por_codigo.some(c => c.codigo === -20014));
  const det = await admin.get(`/api/excepciones/${ultima.id}`);
  assert.match(det.datos.pila, /PKG_ERRORES/i);
});

test('punta a punta: el mensaje editado de -20014 sale en pantalla y en "Ocurridas"', async () => {
  const catalogo = (await admin.get('/api/errores')).datos;
  const original = catalogo.find(e => e.codigo === -20014).descripcion;
  const nuevo = 'Conteo inválido: la existencia real no puede ser negativa (mensaje editado)';
  try {
    assert.equal((await admin.put('/api/errores/-20014', { descripcion: nuevo })).estado, 200);
    const p = await unProducto();
    const r = await admin.post('/api/inventario/ajustes', { producto_id: p.id, existencia_real: -7, observaciones: 'x' });
    assert.equal(r.estado, 422);
    assert.equal(r.datos.mensaje, nuevo);
    const ocurridas = (await admin.get('/api/excepciones?codigo=-20014')).datos.filas;
    assert.equal(ocurridas[0].mensaje, nuevo);
  } finally {
    await admin.put('/api/errores/-20014', { descripcion: original });
  }
});

test('el vendedor no puede editar mensajes de error (403 -20003)', async () => {
  const v = cliente(app.base);
  await v.login('vendedor');
  const r = await v.put('/api/errores/-20014', { descripcion: 'x' });
  assert.equal(r.estado, 403);
  assert.equal(r.datos.codigo, -20003);
  await v.logout();
});

test('/objetos ejecuta las consultas 5.1–5.6 y la 5.6 da 0 diferencias', async () => {
  const r = await admin.get('/api/objetos');
  assert.equal(r.estado, 200);
  assert.deepEqual(r.datos.map(c => c.id), ['5.1', '5.2', '5.3', '5.4', '5.5', '5.6']);
  for (const c of r.datos) assert.ok(c.sql && Array.isArray(c.filas), c.id);
  assert.equal(r.datos.find(c => c.id === '5.6').filas[0].diferencias, 0);
  assert.ok(r.datos.find(c => c.id === '5.5').filas[0].ref_cliente);
});
