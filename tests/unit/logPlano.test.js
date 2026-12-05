/**
 * Pruebas de src/logPlano.js: lectura del log plano de auditoría
 * (C:\CandyLine\logs\auditoria_AAAAMMDD.log, campos separados por |, UTF-8).
 * Usa una carpeta temporal del sistema que se borra al final.
 * Uso: npm test
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nombreArchivo, parsearLinea, leerUltimas } from '../../src/logPlano.js';

const LINEA = '2026-12-03 21:30:59|UPDATE|USUARIOS|1|1|admin@candyline.com|C##CANDYLINE|WORKGROUP\\TI|127.0.0.1|'
  + '{"id":1,"nombre":"Admin|Candy"}|{"id":1,"nombre":"Administrador"}';
let dir;

before(async () => { dir = await mkdtemp(join(tmpdir(), 'candyline-log-')); });
after(async () => { await rm(dir, { recursive: true, force: true }); });

test('nombreArchivo arma auditoria_AAAAMMDD.log con la fecha local', () => {
  assert.equal(nombreArchivo(new Date(2026, 11, 4, 23, 50)), 'auditoria_20261204.log');
});

test('parsearLinea separa los 11 campos aunque el JSON contenga |', () => {
  const r = parsearLinea(LINEA);
  assert.equal(r.fecha, '2026-12-03 21:30:59');
  assert.equal(r.accion, 'UPDATE');
  assert.equal(r.tabla, 'USUARIOS');
  assert.equal(r.registro_id, '1');
  assert.equal(r.correo, 'admin@candyline.com');
  assert.equal(r.usuario_bd, 'C##CANDYLINE');
  assert.equal(r.ip, '127.0.0.1');
  assert.equal(r.antes, '{"id":1,"nombre":"Admin|Candy"}');
  assert.equal(r.despues, '{"id":1,"nombre":"Administrador"}');
});

test('parsearLinea tolera un INSERT (sin datos anteriores)', () => {
  const r = parsearLinea('2026-12-03 10:00:00|INSERT|CLIENTES|5|1|a@b.co|C##CANDYLINE|EQ|::1||{"id":5}');
  assert.equal(r.antes, '');
  assert.equal(r.despues, '{"id":5}');
});

test('leerUltimas lee el archivo del día pedido y devuelve las últimas N líneas', async () => {
  const lineas = Array.from({ length: 5 }, (_, i) => LINEA.replace('|1|1|', `|${i + 1}|1|`));
  await writeFile(join(dir, 'auditoria_20261203.log'), lineas.join('\n') + '\n', 'utf8');
  const r = await leerUltimas(dir, 2, new Date(2026, 11, 3));
  assert.equal(r.archivo, 'auditoria_20261203.log');
  assert.equal(r.esDelDia, true);
  assert.equal(r.total, 5);
  assert.deepEqual(r.lineas.map(l => l.registro_id), ['4', '5']);
});

test('si no hay archivo del día, lee el más reciente y lo indica', async () => {
  await writeFile(join(dir, 'auditoria_20261201.log'), LINEA + '\n', 'utf8');
  const r = await leerUltimas(dir, 10, new Date(2026, 11, 10));
  assert.equal(r.archivo, 'auditoria_20261203.log');
  assert.equal(r.esDelDia, false);
});

test('si la carpeta no existe devuelve archivo null y sin líneas', async () => {
  const r = await leerUltimas(join(dir, 'no-existe'), 10, new Date());
  assert.deepEqual(r, { archivo: null, esDelDia: false, total: 0, lineas: [] });
});
