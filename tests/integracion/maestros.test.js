/**
 * Integración: datos maestros (iteración 1.2) contra el esquema de prueba.
 *  - crear / editar / desactivar / reactivar con auditoría de la base
 *  - ORA-00001 y ORA-02291 → 422 con el mensaje de la tabla ERRORES y el campo
 *  - permisos: el vendedor gestiona clientes pero no categorías (-20003)
 *  - productos: existencia la pone la base en 0 y no se edita; proveedores se sincronizan
 * Uso: npm run test:integracion (requiere npm run bd:prueba:crear). Los nombres llevan un
 *   sufijo único porque el esquema conserva los datos entre corridas.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { iniciarApp, cliente } from './ayuda.js';

let app, admin, vendedor;
const sufijo = Date.now().toString(36).toUpperCase();

before(async () => {
  app = await iniciarApp();
  admin = cliente(app.base);
  vendedor = cliente(app.base);
  assert.equal((await admin.login('admin')).estado, 200);
  assert.equal((await vendedor.login('vendedor')).estado, 200);
});
after(async () => { await app.cerrar(); });

test('la definición pública de un maestro trae los campos para el formulario', async () => {
  const r = await admin.get('/api/maestros/categorias/definicion');
  assert.equal(r.estado, 200);
  assert.equal(r.datos.titulo, 'Categorías');
  assert.ok(r.datos.campos.some(c => c.nombre === 'nombre' && c.requerido));
});

test('un maestro que no existe responde 404', async () => {
  assert.equal((await admin.get('/api/maestros/tablas-secretas')).estado, 404);
});

test('categoría: crear, editar, duplicado con mensaje de ERRORES, desactivar y reactivar', async () => {
  const nombre = `CAT ${sufijo}`;
  const creada = await admin.post('/api/maestros/categorias', { nombre, descripcion: 'de prueba' });
  assert.equal(creada.estado, 201, JSON.stringify(creada.datos));
  const id = creada.datos.id;
  assert.ok(id > 0);

  const editada = await admin.put(`/api/maestros/categorias/${id}`, { nombre: `${nombre} B`, descripcion: '' });
  assert.equal(editada.estado, 200, JSON.stringify(editada.datos));
  let fila = (await admin.get('/api/maestros/categorias')).datos.find(c => c.id === id);
  assert.equal(fila.nombre, `${nombre} B`);
  assert.equal(fila.descripcion, null);

  const dup = await admin.post('/api/maestros/categorias', { nombre: `${nombre} B` });
  assert.equal(dup.estado, 422);
  assert.equal(dup.datos.codigo, -1);
  assert.match(dup.datos.mensaje, /Ya existe.*\(Nombre\)/);

  assert.equal((await admin.put(`/api/maestros/categorias/${id}/activo`, { activo: 0 })).estado, 200);
  fila = (await admin.get('/api/maestros/categorias')).datos.find(c => c.id === id);
  assert.equal(fila.activo, 0);
  assert.equal((await admin.put(`/api/maestros/categorias/${id}/activo`, { activo: 1 })).estado, 200);

  const aud = await admin.get('/api/auditoria?tabla=CATEGORIAS');
  const mias = aud.datos.filas.filter(a => String(a.registro_id) === String(id));
  assert.ok(mias.some(a => a.accion === 'INSERT'), 'la base auditó la creación');
  assert.ok(mias.some(a => a.accion === 'UPDATE'), 'la base auditó la edición');
});

test('editar o desactivar un id que no existe responde 404', async () => {
  assert.equal((await admin.put('/api/maestros/categorias/999999', { nombre: 'X' })).estado, 404);
  assert.equal((await admin.put('/api/maestros/categorias/999999/activo', { activo: 0 })).estado, 404);
});

test('falta un campo obligatorio → 400 con la etiqueta', async () => {
  const r = await admin.post('/api/maestros/zonas', { valor_domicilio: 1000 });
  assert.equal(r.estado, 400);
  assert.equal(r.datos.mensaje, 'Falta el campo Nombre');
});

test('vendedor: gestiona clientes pero no categorías', async () => {
  const no = await vendedor.post('/api/maestros/categorias', { nombre: `NO ${sufijo}` });
  assert.equal(no.estado, 403);
  assert.equal(no.datos.codigo, -20003);

  const [zona] = (await vendedor.get('/api/catalogos/zonas')).datos;
  const si = await vendedor.post('/api/maestros/clientes', {
    documento: `D${sufijo}`, nombre: 'Cliente Maestro', correo: 'CLIENTE@Prueba.com', direccion: 'Cra 1 # 2-3', zona_domicilio_id: zona.id,
  });
  assert.equal(si.estado, 201, JSON.stringify(si.datos));
  const c = (await vendedor.get('/api/maestros/clientes')).datos.find(x => x.id === si.datos.id);
  assert.equal(c.correo, 'cliente@prueba.com');
  assert.equal(c.direccion, 'Cra 1 # 2-3');
  assert.equal(c.zona_domicilio_id, zona.id);
});

test('producto: nace con existencia 0, sincroniza proveedores y no deja editar la existencia', async () => {
  const cat = (await admin.get('/api/maestros/categorias')).datos.find(c => c.activo === 1);
  const uni = (await admin.get('/api/maestros/unidades')).datos.find(u => u.activo === 1);
  const [prov] = (await admin.get('/api/catalogos/proveedores')).datos;
  const base = { nombre: 'Producto maestro', categoria_id: cat.id, unidad_medida_id: uni.id, precio_compra: 1000, precio_venta: 1500, existencia_minima: 4 };

  const r = await admin.post('/api/maestros/productos', { ...base, codigo: `pm-${sufijo}`, existencia_actual: 99, proveedores: [prov.id] });
  assert.equal(r.estado, 201, JSON.stringify(r.datos));
  const buscar = async () => (await admin.get('/api/maestros/productos')).datos.find(p => p.id === r.datos.id);
  let p = await buscar();
  assert.equal(p.codigo, `PM-${sufijo}`, 'el trigger lo pasa a mayúsculas');
  assert.equal(p.existencia_actual, 0);
  assert.equal(p.proveedores, String(prov.id));

  const e = await admin.put(`/api/maestros/productos/${r.datos.id}`, { ...base, codigo: `PM-${sufijo}`, precio_venta: 1800, existencia_actual: 50, proveedores: [] });
  assert.equal(e.estado, 200, JSON.stringify(e.datos));
  p = await buscar();
  assert.equal(p.precio_venta, 1800);
  assert.equal(p.existencia_actual, 0);
  assert.equal(p.proveedores, null);
});

test('producto: muestra el último precio pagado a cada proveedor (lo pone la compra, no se edita)', async () => {
  const cat = (await admin.get('/api/maestros/categorias')).datos.find(c => c.activo === 1);
  const uni = (await admin.get('/api/maestros/unidades')).datos.find(u => u.activo === 1);
  const [prov] = (await admin.get('/api/catalogos/proveedores')).datos;
  const r = await admin.post('/api/maestros/productos', {
    codigo: `PR-${sufijo}`, nombre: 'Producto con precio', categoria_id: cat.id, unidad_medida_id: uni.id,
    precio_compra: 1000, precio_venta: 1500, existencia_minima: 0, proveedores: [prov.id],
  });
  assert.equal(r.estado, 201, JSON.stringify(r.datos));
  const buscar = async () => (await admin.get('/api/maestros/productos')).datos.find(p => p.id === r.datos.id);

  assert.deepEqual((await buscar()).precios_proveedor, [{ id: prov.id, nombre: prov.nombre, precio: null }], 'sin compras aún no hay precio');
  const c = await admin.post('/api/compras', { proveedor_id: prov.id, lineas: [{ producto_id: r.datos.id, cantidad: 3, precio_unitario: 1234 }] });
  assert.equal(c.estado, 201, JSON.stringify(c.datos));
  assert.deepEqual((await buscar()).precios_proveedor, [{ id: prov.id, nombre: prov.nombre, precio: 1234 }]);
});

test('una referencia que no existe → 422 con el mensaje de llave foránea de ERRORES', async () => {
  const uni = (await admin.get('/api/maestros/unidades')).datos[0];
  const r = await admin.post('/api/maestros/productos', {
    codigo: `FK-${sufijo}`, nombre: 'Sin categoría', categoria_id: 999999, unidad_medida_id: uni.id,
    precio_compra: 1, precio_venta: 1, existencia_minima: 0,
  });
  assert.equal(r.estado, 422);
  assert.equal(r.datos.codigo, -2291);
  assert.match(r.datos.mensaje, /relacionado no existe/);
});
