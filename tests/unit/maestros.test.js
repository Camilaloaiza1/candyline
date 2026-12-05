/*
 * Pruebas unitarias de src/maestros.js: validación de campos, SQL con columnas fijas,
 * campo de la restricción violada y definición pública (sin SQL) para el frontend.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAESTROS, validarDatos, sqlInsertar, sqlActualizar, campoDeRestriccion, definicionPublica } from '../../src/maestros.js';

const cat = MAESTROS.categorias;

test('validarDatos recorta textos y deja null los opcionales vacíos', () => {
  assert.deepEqual(validarDatos(cat, { nombre: '  Chocolates ', descripcion: '  ' }), { nombre: 'Chocolates', descripcion: null });
});

test('validarDatos exige los obligatorios con la etiqueta del campo', () => {
  assert.throws(() => validarDatos(cat, { descripcion: 'x' }), { estado: 400, message: 'Falta el campo Nombre' });
});

test('validarDatos respeta el máximo de caracteres de la columna', () => {
  assert.throws(() => validarDatos(cat, { nombre: 'x'.repeat(51) }), { message: 'El campo Nombre admite máximo 50 caracteres' });
});

test('validarDatos ignora campos que no están en la definición', () => {
  const d = validarDatos(cat, { nombre: 'A', activo: 0, id: 9, 'nombre) --': 'x' });
  assert.deepEqual(Object.keys(d), ['nombre', 'descripcion']);
});

test('validarDatos valida números con mínimo', () => {
  assert.throws(() => validarDatos(MAESTROS.zonas, { nombre: 'Z', valor_domicilio: -1 }), { message: /Valor del domicilio.*mayor o igual a 0/ });
  assert.deepEqual(validarDatos(MAESTROS.zonas, { nombre: 'Z', valor_domicilio: '3500' }), { nombre: 'Z', valor_domicilio: 3500 });
});

test('validarDatos valida correos y referencias', () => {
  const base = { documento: '1', nombre: 'Ana' };
  assert.throws(() => validarDatos(MAESTROS.clientes, { ...base, correo: 'no-es-correo' }), { message: 'El campo Correo no es un correo válido' });
  assert.throws(() => validarDatos(MAESTROS.clientes, { ...base, zona_domicilio_id: 'x' }), { message: /Zona/ });
  assert.equal(validarDatos(MAESTROS.clientes, { ...base, zona_domicilio_id: '2' }).zona_domicilio_id, 2);
});

test('validarDatos de productos trae la lista de proveedores como enteros sin repetir', () => {
  const d = validarDatos(MAESTROS.productos, {
    codigo: 'p-1', nombre: 'Gomita', categoria_id: 1, unidad_medida_id: 1,
    precio_compra: 100, precio_venta: 200, existencia_minima: 5, proveedores: ['3', 3, '4'],
  });
  assert.deepEqual(d.proveedores, [3, 4]);
  assert.equal(d.existencia_minima, 5);
});

test('sqlInsertar usa solo las columnas de la definición y devuelve el id', () => {
  assert.equal(sqlInsertar(cat), 'INSERT INTO categorias (nombre, descripcion) VALUES (:nombre, :descripcion) RETURNING id INTO :id');
});

test('sqlActualizar actualiza por id sin tocar columnas fuera de la definición', () => {
  assert.equal(sqlActualizar(cat), 'UPDATE categorias SET nombre = :nombre, descripcion = :descripcion WHERE id = :id');
  assert.ok(!sqlActualizar(MAESTROS.productos).includes('existencia_actual'));
  assert.ok(!sqlActualizar(MAESTROS.productos).includes('proveedores'));
});

test('campoDeRestriccion encuentra la etiqueta del campo en el mensaje de Oracle', () => {
  assert.equal(campoDeRestriccion(cat, 'ORA-00001: restricción única (C##CANDYLINE.CATEGORIAS_UK1) violada'), 'Nombre');
  assert.equal(campoDeRestriccion(MAESTROS.unidades, 'ORA-00001: unique constraint (C##CANDYLINE.UNIDADES_MEDIDA_UK2) violated'), 'Abreviatura');
  assert.equal(campoDeRestriccion(cat, 'ORA-00001: algo sin restricción'), null);
});

test('definicionPublica no expone SQL ni nombres de tabla', () => {
  const p = definicionPublica(cat);
  assert.equal(p.titulo, 'Categorías');
  assert.ok(Array.isArray(p.campos) && p.campos[0].nombre === 'nombre');
  assert.equal(JSON.stringify(p).includes('SELECT'), false);
  assert.equal('tabla' in p, false);
});

test('todos los maestros tienen permiso, tabla, lista y al menos un campo obligatorio', () => {
  for (const [k, d] of Object.entries(MAESTROS)) {
    assert.ok(d.permiso && d.tabla && d.sqlLista, k);
    assert.ok(d.campos.some(c => c.requerido), k);
  }
});

/* ---------- Seguridad (iteración 1.3): perfiles, roles y menú ---------- */
test('perfiles: el nombre solo se fija al crear (la base busca DOMICILIARIO por nombre)', () => {
  const p = MAESTROS.perfiles;
  assert.ok(sqlInsertar(p).includes('nombre'));
  assert.equal(sqlActualizar(p), 'UPDATE perfiles SET descripcion = :descripcion WHERE id = :id');
  assert.deepEqual(Object.keys(validarDatos(p, { nombre: 'X', descripcion: 'd', permisos: [1] }, { edicion: true })), ['descripcion', 'permisos']);
});

test('perfiles: los permisos se guardan en la relación PERFIL_PERMISOS', () => {
  const c = MAESTROS.perfiles.campos.find(x => x.nombre === 'permisos');
  assert.deepEqual(c.relacion, { tabla: 'perfil_permisos', fk: 'perfil_id', ref: 'permiso_id' });
});

test('roles no tienen columna ACTIVO; menús solo se editan (sin crear) en nombre, ícono y orden', () => {
  assert.equal(MAESTROS.roles.sinActivo, true);
  assert.equal(MAESTROS.menus.soloEditar, true);
  assert.equal(sqlActualizar(MAESTROS.menus), 'UPDATE menus SET nombre = :nombre, icono = :icono, orden = :orden WHERE id = :id');
});

test('un campo de opciones solo acepta valores de su lista', () => {
  const base = { nombre: 'Inicio', orden: 1 };
  assert.throws(() => validarDatos(MAESTROS.menus, { ...base, icono: 'calavera' }), { message: 'El campo Ícono no es una opción válida' });
  assert.equal(validarDatos(MAESTROS.menus, { ...base, icono: 'home' }).icono, 'home');
  assert.equal(validarDatos(MAESTROS.menus, { ...base, icono: '' }).icono, null);
});

test('toda lista de ids (refs) declara su tabla de relación', () => {
  for (const [k, d] of Object.entries(MAESTROS)) {
    for (const c of d.campos.filter(x => x.tipo === 'refs')) assert.ok(c.relacion?.tabla && c.relacion.fk && c.relacion.ref, `${k}.${c.nombre}`);
  }
});

test('la definición pública dice si se puede crear y desactivar', () => {
  assert.equal(definicionPublica(MAESTROS.menus).soloEditar, true);
  assert.equal(definicionPublica(MAESTROS.roles).sinActivo, true);
  assert.equal(definicionPublica(MAESTROS.categorias).soloEditar, false);
});
