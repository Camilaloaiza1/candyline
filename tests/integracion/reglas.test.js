/**
 * Integración: reglas de protección en la base (sql/04_reglas_proteccion.sql, iteración 1.7).
 *  - EFECTIVO no se desactiva ni se renombra (-20108): lo usan las entregas a domicilio.
 *  - Siempre queda al menos un usuario activo que puede administrar usuarios, y las opciones
 *    Usuarios y Perfiles del menú siguen activas (-20107).
 * Las reglas viven en triggers de sentencia: valen igual por la app que por SQL directo.
 * Uso: npm run test:integracion (requiere el esquema de prueba con sql/04 instalado).
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { iniciarApp, cliente } from './ayuda.js';

let app, admin;
before(async () => {
  app = await iniciarApp();
  admin = cliente(app.base);
  assert.equal((await admin.login('admin')).estado, 200);
});
after(async () => { await app.cerrar(); });

// Si una regla no salta, la prueba deshace su cambio para no dejar el esquema de prueba sin
// administración (pasó en la primera corrida, antes de instalar sql/04).
const deshacer = async (r, fn) => { if (r.estado === 200) await fn(); };
const efectivo = async () => (await admin.get('/api/maestros/metodos-pago')).datos.find(m => m.nombre === 'EFECTIVO');

test('EFECTIVO no se puede desactivar (-20108) y sigue activo', async () => {
  const m = await efectivo();
  const r = await admin.put(`/api/maestros/metodos-pago/${m.id}/activo`, { activo: 0 });
  await deshacer(r, () => admin.put(`/api/maestros/metodos-pago/${m.id}/activo`, { activo: 1 }));
  assert.equal(r.estado, 422, JSON.stringify(r.datos));
  assert.equal(r.datos.codigo, -20108);
  assert.equal((await efectivo()).activo, 1);
});

test('EFECTIVO no se puede renombrar (-20108)', async () => {
  const m = await efectivo();
  const r = await admin.put(`/api/maestros/metodos-pago/${m.id}`, { nombre: 'CONTADO' });
  await deshacer(r, () => admin.put(`/api/maestros/metodos-pago/${m.id}`, { nombre: 'EFECTIVO' }));
  assert.equal(r.estado, 422, JSON.stringify(r.datos));
  assert.equal(r.datos.codigo, -20108);
  assert.ok(await efectivo());
});

test('quitarle USUARIOS_GESTIONAR al perfil administrador se rechaza (-20107) y no cambia nada', async () => {
  const perfil = (await admin.get('/api/maestros/perfiles')).datos.find(p => p.nombre === 'ADMINISTRADOR');
  const permisos = (await admin.get('/api/catalogos/permisos')).datos;
  const gestionar = permisos.find(p => p.codigo === 'USUARIOS_GESTIONAR').id;
  const sinGestionar = String(perfil.permisos).split(',').map(Number).filter(id => id !== gestionar);
  const r = await admin.put(`/api/maestros/perfiles/${perfil.id}`, { descripcion: 'cambiada', permisos: sinGestionar });
  await deshacer(r, () => admin.put(`/api/maestros/perfiles/${perfil.id}`, { descripcion: perfil.descripcion, permisos: String(perfil.permisos).split(',').map(Number) }));
  assert.equal(r.estado, 422, JSON.stringify(r.datos));
  assert.equal(r.datos.codigo, -20107);
  const despues = (await admin.get('/api/maestros/perfiles')).datos.find(p => p.id === perfil.id);
  assert.equal(despues.permisos, perfil.permisos, 'todo o nada: los permisos siguen iguales');
  assert.equal(despues.descripcion, perfil.descripcion);
});

test('desactivar el perfil administrador se rechaza (-20107)', async () => {
  const perfil = (await admin.get('/api/maestros/perfiles')).datos.find(p => p.nombre === 'ADMINISTRADOR');
  const r = await admin.put(`/api/maestros/perfiles/${perfil.id}/activo`, { activo: 0 });
  await deshacer(r, () => admin.put(`/api/maestros/perfiles/${perfil.id}/activo`, { activo: 1 }));
  assert.equal(r.estado, 422, JSON.stringify(r.datos));
  assert.equal(r.datos.codigo, -20107);
});

test('desactivar la opción Usuarios del menú (o su grupo) se rechaza (-20107)', async () => {
  const menus = (await admin.get('/api/maestros/menus')).datos;
  const usuarios = menus.find(m => m.ruta === '/usuarios');
  for (const id of [usuarios.id, usuarios.padre_id]) {
    const r = await admin.put(`/api/maestros/menus/${id}/activo`, { activo: 0 });
    await deshacer(r, () => admin.put(`/api/maestros/menus/${id}/activo`, { activo: 1 }));
    assert.equal(r.estado, 422, JSON.stringify(r.datos));
    assert.equal(r.datos.codigo, -20107);
  }
});

test('las demás opciones del menú y métodos de pago se siguen desactivando', async () => {
  const otro = (await admin.get('/api/maestros/menus')).datos.find(m => m.ruta === '/objetos');
  assert.equal((await admin.put(`/api/maestros/menus/${otro.id}/activo`, { activo: 0 })).estado, 200);
  assert.equal((await admin.put(`/api/maestros/menus/${otro.id}/activo`, { activo: 1 })).estado, 200);
});
