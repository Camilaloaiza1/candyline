/**
 * Integración: seguridad (iteración 1.3) contra el esquema de prueba.
 *  - usuarios por PKG_USUARIOS: crear (clave bcrypt), entrar, editar, restablecer clave,
 *    cambiar la propia, desactivar (no a sí mismo, -20104), correo repetido (-20101)
 *  - la base rechaza una clave que no sea hash bcrypt (-20102), llamando directo al paquete
 *  - perfiles con permisos (PERFIL_PERMISOS), roles sin ACTIVO, menú solo editable
 * Uso: npm run test:integracion (requiere npm run bd:prueba:crear con sql/03 instalado).
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { iniciarApp, cliente } from './ayuda.js';
import { USUARIOS_PRUEBA } from '../bd/credenciales-prueba.js';

let app, admin;
const sufijo = Date.now().toString(36).toLowerCase();
const CLAVE_NUEVA = 'Nueva.Clave.2026';

before(async () => {
  app = await iniciarApp();
  admin = cliente(app.base);
  assert.equal((await admin.login('admin')).estado, 200);
});
after(async () => { await app.cerrar(); });

const permisoId = async codigo => (await admin.get('/api/catalogos/permisos')).datos.find(p => p.codigo === codigo).id;

test('perfil nuevo con permisos y rol que lo usa', async () => {
  const p = await admin.post('/api/maestros/perfiles', { nombre: `prueba_${sufijo}`, descripcion: 'perfil de prueba', permisos: [await permisoId('RECIBOS_GENERAR')] });
  assert.equal(p.estado, 201, JSON.stringify(p.datos));
  let fila = (await admin.get('/api/maestros/perfiles')).datos.find(x => x.id === p.datos.id);
  assert.equal(fila.nombre, `PRUEBA_${sufijo.toUpperCase()}`, 'el nombre se guarda en mayúsculas');
  assert.equal(fila.cantidad_permisos, 1);

  // Editar: el nombre se ignora (solo al crear) y los permisos se sincronizan
  const e = await admin.put(`/api/maestros/perfiles/${p.datos.id}`, { nombre: 'OTRO', descripcion: 'x', permisos: [await permisoId('REPORTES_VER'), await permisoId('RECIBOS_GENERAR')] });
  assert.equal(e.estado, 200, JSON.stringify(e.datos));
  fila = (await admin.get('/api/maestros/perfiles')).datos.find(x => x.id === p.datos.id);
  assert.equal(fila.nombre, `PRUEBA_${sufijo.toUpperCase()}`);
  assert.equal(fila.cantidad_permisos, 2);

  const r = await admin.post('/api/maestros/roles', { nombre: `rol_${sufijo}`, perfil_id: p.datos.id });
  assert.equal(r.estado, 201, JSON.stringify(r.datos));
  assert.equal((await admin.put(`/api/maestros/roles/${r.datos.id}/activo`, { activo: 0 })).estado, 400, 'roles no tienen ACTIVO');
});

test('el menú se edita pero no se crea', async () => {
  assert.equal((await admin.post('/api/maestros/menus', { nombre: 'Nuevo', orden: 1 })).estado, 405);
  const menus = (await admin.get('/api/maestros/menus')).datos;
  const inicio = menus.find(m => m.ruta === '/inicio');
  const e = await admin.put(`/api/maestros/menus/${inicio.id}`, { nombre: 'Inicio editado', icono: 'home', orden: inicio.orden, ruta: '/hackeada' });
  assert.equal(e.estado, 200, JSON.stringify(e.datos));
  let m = (await admin.get('/api/maestros/menus')).datos.find(x => x.id === inicio.id);
  assert.equal(m.nombre, 'Inicio editado');
  assert.equal(m.ruta, '/inicio', 'la ruta no se puede cambiar');
  await admin.put(`/api/maestros/menus/${inicio.id}`, { nombre: inicio.nombre, icono: inicio.icono, orden: inicio.orden });
  m = (await admin.get('/api/maestros/menus')).datos.find(x => x.id === inicio.id);
  assert.equal(m.nombre, inicio.nombre);
});

test('usuario: crear con clave, entrar, editar, restablecer, cambiar la propia y desactivar', async () => {
  const rol = (await admin.get('/api/maestros/roles')).datos.find(r => r.nombre === 'VENDEDOR');
  const correo = `Nuevo.${sufijo}@Candyline.com`;
  const c = await admin.post('/api/usuarios', { rol_id: rol.id, nombre: 'Nuevo', apellido: 'Usuario', telefono: '300', correo, clave: 'Inicial.2026' });
  assert.equal(c.estado, 201, JSON.stringify(c.datos));
  const id = c.datos.id;
  let u = (await admin.get('/api/usuarios')).datos.find(x => x.id === id);
  assert.equal(u.correo, correo.toLowerCase(), 'la base guarda el correo en minúsculas');
  assert.equal(u.perfil, 'VENDEDOR');
  assert.equal('contrasena' in u, false, 'la lista nunca trae el hash');

  const nuevo = cliente(app.base);
  assert.equal((await nuevo.login(correo, 'Inicial.2026')).estado, 200);

  // cambiar su propia clave: exige la actual
  assert.equal((await nuevo.put('/api/sesion/clave', { actual: 'equivocada', nueva: CLAVE_NUEVA })).estado, 422);
  assert.equal((await nuevo.put('/api/sesion/clave', { actual: 'Inicial.2026', nueva: 'corta' })).estado, 400);
  assert.equal((await nuevo.put('/api/sesion/clave', { actual: 'Inicial.2026', nueva: CLAVE_NUEVA })).estado, 200);
  await nuevo.logout();
  assert.equal((await nuevo.login(correo, 'Inicial.2026')).estado, 401);
  assert.equal((await nuevo.login(correo, CLAVE_NUEVA)).estado, 200);
  await nuevo.logout();

  // el administrador edita y restablece
  const e = await admin.put(`/api/usuarios/${id}`, { rol_id: rol.id, nombre: 'Nuevo', apellido: 'Editado', telefono: '', correo });
  assert.equal(e.estado, 200, JSON.stringify(e.datos));
  assert.equal((await admin.put(`/api/usuarios/${id}/clave`, { clave: 'Restablecida.1' })).estado, 200);
  assert.equal((await nuevo.login(correo, 'Restablecida.1')).estado, 200);
  await nuevo.logout();

  // desactivar → ya no entra
  assert.equal((await admin.put(`/api/usuarios/${id}/activo`, { activo: 0 })).estado, 200);
  assert.equal((await nuevo.login(correo, 'Restablecida.1')).estado, 401);
  u = (await admin.get('/api/usuarios')).datos.find(x => x.id === id);
  assert.equal(u.activo, 0);
});

test('correo repetido → 422 -20101; desactivarse a sí mismo → 422 -20104', async () => {
  const rol = (await admin.get('/api/maestros/roles')).datos[0];
  const dup = await admin.post('/api/usuarios', { rol_id: rol.id, nombre: 'A', apellido: 'B', correo: USUARIOS_PRUEBA.vendedor, clave: 'Inicial.2026' });
  assert.equal(dup.estado, 422);
  assert.equal(dup.datos.codigo, -20101);

  const yo = (await admin.get('/api/sesion')).datos.usuario;
  const r = await admin.put(`/api/usuarios/${yo.id}/activo`, { activo: 0 });
  assert.equal(r.estado, 422);
  assert.equal(r.datos.codigo, -20104);
});

test('la base rechaza guardar una clave que no sea hash bcrypt (-20102)', async () => {
  const con = await app.pool.getConnection();
  try {
    await con.execute("BEGIN pkg_seguridad.sp_establecer_usuario(:c); END;", { c: USUARIOS_PRUEBA.admin });
    await assert.rejects(con.execute("BEGIN pkg_usuarios.sp_cambiar_mi_clave('texto-plano'); END;"), { errorNum: 20102 });
  } finally {
    await con.rollback();
    await con.execute('BEGIN pkg_seguridad.sp_cerrar_sesion; END;');
    await con.close();
  }
});

test('un vendedor no gestiona usuarios ni perfiles', async () => {
  const v = cliente(app.base);
  await v.login('vendedor');
  for (const ruta of ['/api/usuarios', '/api/maestros/perfiles', '/api/maestros/menus']) {
    const r = await v.get(ruta);
    assert.equal(r.estado, 403, ruta);
    assert.equal(r.datos.codigo, -20003);
  }
  await v.logout();
});
