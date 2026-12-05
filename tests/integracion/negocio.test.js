/**
 * Integración: flujo de negocio contra el esquema de prueba.
 *  - pedido a domicilio completo hasta PAGADO
 *  - transición inválida → 422 con -20028
 *  - ajuste de inventario negativo → 422 con -20014
 *  - vendedor sin permiso → 403 con -20003
 * Uso: npm run test:integracion (requiere npm run bd:prueba:crear)
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { iniciarApp, cliente } from './ayuda.js';

let app, admin;
const porCodigo = async (c, codigo) => (await c.get('/api/catalogos/productos')).datos.find(p => p.codigo === codigo);

before(async () => {
  app = await iniciarApp();
  admin = cliente(app.base);
  assert.equal((await admin.login('admin')).estado, 200);
});
after(async () => { await app.cerrar(); });

test('pedido a domicilio completo: PEDIDO → EMPACADO → ENTREGADO → PAGADO', async () => {
  const cat = async n => (await admin.get(`/api/catalogos/${n}`)).datos;
  const [cli] = await cat('clientes');
  const [zona] = await cat('zonas');
  const [domi] = await cat('domiciliarios');
  const prod = await porCodigo(admin, 'PRB-001');
  const existenciaAntes = prod.existencia_actual;

  const creado = await admin.post('/api/pedidos', {
    cliente_id: cli.id, es_domicilio: 1, descuento: 500,
    productos: [{ producto_id: prod.id, cantidad: 3 }],
    domicilio: { domiciliario_id: domi.id, zona_id: zona.id },
  });
  assert.equal(creado.estado, 201, JSON.stringify(creado.datos));
  const id = creado.datos.pedido_id;

  let det = (await admin.get(`/api/pedidos/${id}`)).datos;
  assert.equal(det.pedido.fase, 'PEDIDO');
  assert.equal(det.pedido.total, 3 * 2000 - 500 + zona.valor_domicilio);
  assert.ok(det.transiciones.includes('EMPACADO'));
  assert.ok(!det.transiciones.includes('PAGADO'));
  assert.equal((await porCodigo(admin, 'PRB-001')).existencia_actual, existenciaAntes - 3);

  assert.equal((await admin.post(`/api/pedidos/${id}/fase`, { fase: 'EMPACADO' })).estado, 200);
  const entrega = await admin.post(`/api/entregas/${id}`, { efectivo_recaudado: det.pedido.saldo });
  assert.equal(entrega.estado, 200, JSON.stringify(entrega.datos));
  det = (await admin.get(`/api/pedidos/${id}`)).datos;
  assert.equal(det.pedido.fase, 'ENTREGADO');
  assert.equal(det.pedido.saldo, 0);

  assert.equal((await admin.post(`/api/pedidos/${id}/fase`, { fase: 'PAGADO' })).estado, 200);
  det = (await admin.get(`/api/pedidos/${id}`)).datos;
  assert.equal(det.pedido.fase, 'PAGADO');
  assert.deepEqual(det.historial.map(h => h.fase), ['PEDIDO', 'EMPACADO', 'ENTREGADO', 'PAGADO']);
  assert.deepEqual(det.transiciones, []);

  const recibo = await admin.get(`/api/recibos/${id}?tipo=cliente`);
  assert.equal(recibo.estado, 200);
  assert.equal(recibo.datos.lineas[0].cantidad, 3);
});

test('una transición inválida responde 422 con el código -20028', async () => {
  const [cli] = (await admin.get('/api/catalogos/clientes')).datos;
  const prod = await porCodigo(admin, 'PRB-001');
  const { datos } = await admin.post('/api/pedidos', { cliente_id: cli.id, es_domicilio: 0, productos: [{ producto_id: prod.id, cantidad: 1 }] });
  const r = await admin.post(`/api/pedidos/${datos.pedido_id}/fase`, { fase: 'PAGADO' });
  assert.equal(r.estado, 422);
  assert.equal(r.datos.codigo, -20028);
  assert.match(r.datos.mensaje, /no puede pasar de PEDIDO a PAGADO/);
  assert.equal((await admin.post(`/api/pedidos/${datos.pedido_id}/fase`, { fase: 'CANCELADO' })).estado, 200);
});

test('un ajuste de inventario negativo responde 422 con -20014 y no cambia la existencia', async () => {
  const prod = await porCodigo(admin, 'PRB-002');
  const r = await admin.post('/api/inventario/ajustes', { producto_id: prod.id, existencia_real: -4, observaciones: 'prueba' });
  assert.equal(r.estado, 422);
  assert.equal(r.datos.codigo, -20014);
  assert.equal((await porCodigo(admin, 'PRB-002')).existencia_actual, prod.existencia_actual);
});

test('un ajuste válido cambia la existencia y queda en el kardex', async () => {
  const prod = await porCodigo(admin, 'PRB-002');
  const r = await admin.post('/api/inventario/ajustes', { producto_id: prod.id, existencia_real: prod.existencia_actual + 2, observaciones: 'conteo' });
  assert.equal(r.estado, 200, JSON.stringify(r.datos));
  const kardex = (await admin.get('/api/inventario/kardex')).datos;
  assert.ok(kardex.some(m => m.codigo_producto === 'PRB-002' && m.motivo === 'AJUSTE'));
});

test('una compra suma existencia', async () => {
  const [prov] = (await admin.get('/api/catalogos/proveedores')).datos;
  const prod = await porCodigo(admin, 'PRB-001');
  const r = await admin.post('/api/compras', { proveedor_id: prov.id, lineas: [{ producto_id: prod.id, cantidad: 10, precio_unitario: 1300 }] });
  assert.equal(r.estado, 201, JSON.stringify(r.datos));
  assert.equal((await porCodigo(admin, 'PRB-001')).existencia_actual, prod.existencia_actual + 10);
});

test('el vendedor sin permiso de reportes recibe 403 con -20003', async () => {
  const v = cliente(app.base);
  await v.login('vendedor');
  const r = await v.get('/api/reportes/ventas?desde=2026-01-01&hasta=2026-12-31');
  assert.equal(r.estado, 403);
  assert.equal(r.datos.codigo, -20003);
  assert.match(r.datos.mensaje, /REPORTES_VER/);
  await v.logout();
});

test('el reporte de ventas del administrador trae el pedido pagado', async () => {
  // Fecha LOCAL (no toISOString, que es UTC: en Colombia después de las 19:00 ya sería mañana).
  const d = new Date();
  const hoy = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const r = await admin.get(`/api/reportes/ventas?desde=${hoy}&hasta=${hoy}`);
  assert.equal(r.estado, 200);
  assert.ok(r.datos.length >= 1);
});

test('una entrada mal formada responde 400 sin llegar a la base', async () => {
  const r = await admin.post('/api/inventario/ajustes', { producto_id: 'x', existencia_real: 1 });
  assert.equal(r.estado, 400);
});
