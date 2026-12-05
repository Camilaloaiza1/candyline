/**
 * Integración: login, menú por perfil, logout y pool lleno.
 * Requiere el esquema de prueba (npm run bd:prueba:crear). Uso: npm run test:integracion
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { iniciarApp, cliente, rutasDelMenu } from './ayuda.js';

let app;
before(async () => { app = await iniciarApp({ queueTimeout: 1500 }); });
after(async () => { await app.cerrar(); });

test('login correcto devuelve el usuario con su perfil', async () => {
  const c = cliente(app.base);
  const r = await c.login('admin');
  assert.equal(r.estado, 200);
  assert.equal(r.datos.usuario.correo, 'admin@candyline.com');
  assert.equal(r.datos.usuario.perfil, 'ADMINISTRADOR');
  await c.logout();
});

test('login con clave mala responde 401 "Correo o contraseña incorrectos"', async () => {
  const r = await cliente(app.base).login('admin', 'clave-mala');
  assert.equal(r.estado, 401);
  assert.equal(r.datos.mensaje, 'Correo o contraseña incorrectos');
});

test('login con correo inexistente responde exactamente lo mismo', async () => {
  const r = await cliente(app.base).login('nadie@candyline.com');
  assert.equal(r.estado, 401);
  assert.equal(r.datos.mensaje, 'Correo o contraseña incorrectos');
});

test('el menú del administrador incluye las opciones nuevas de trazabilidad', async () => {
  const c = cliente(app.base);
  await c.login('admin');
  const r = await c.get('/api/sesion');
  const rutas = rutasDelMenu(r.datos.menu);
  for (const ruta of ['/inicio', '/auditoria', '/excepciones', '/objetos', '/errores', '/reportes/ventas']) {
    assert.ok(rutas.includes(ruta), `falta ${ruta}`);
  }
  await c.logout();
});

test('el menú del vendedor tiene solo lo de sus permisos', async () => {
  const c = cliente(app.base);
  await c.login('vendedor');
  const { datos } = await c.get('/api/sesion');
  assert.deepEqual(rutasDelMenu(datos.menu).sort(),
    ['/clientes', '/entregas', '/inicio', '/pagos', '/pedidos', '/pedidos/nuevo', '/recibos'].sort());
  await c.logout();
});

test('el menú del domiciliario es Inicio y Entregas', async () => {
  const c = cliente(app.base);
  await c.login('domiciliario');
  const { datos } = await c.get('/api/sesion');
  assert.deepEqual(rutasDelMenu(datos.menu), ['/inicio', '/entregas']);
  await c.logout();
});

test('sin sesión las rutas responden 401 y tras logout también', async () => {
  const c = cliente(app.base);
  assert.equal((await c.get('/api/sesion')).estado, 401);
  await c.login('admin');
  assert.equal((await c.get('/api/sesion')).estado, 200);
  await c.logout();
  assert.equal((await c.get('/api/inicio')).estado, 401);
});

test('con el pool lleno (5 sesiones) el sexto login responde 503 "No hay conexiones libres"', async () => {
  const clientes = Array.from({ length: 5 }, () => cliente(app.base));
  for (const c of clientes) assert.equal((await c.login('vendedor')).estado, 200);
  const sexto = await cliente(app.base).login('vendedor');
  assert.equal(sexto.estado, 503);
  assert.equal(sexto.datos.mensaje, 'No hay conexiones libres');
  for (const c of clientes) await c.logout();
  assert.equal((await cliente(app.base).login('vendedor')).estado, 200, 'al liberar se puede volver a entrar');
});
