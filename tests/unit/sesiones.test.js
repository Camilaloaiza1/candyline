/**
 * Pruebas de src/bd/sesiones.js: una sesión web = una conexión Oracle reservada.
 * Usa una conexión falsa que registra las llamadas (execute/commit/rollback/close);
 * el comportamiento real contra Oracle se cubre en tests/integracion.
 * Uso: npm test
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crearGestorSesiones } from '../../src/bd/sesiones.js';

function conexionFalsa() {
  const log = [];
  return {
    log,
    execute: async sql => { log.push(sql.includes('sp_cerrar_sesion') ? 'cerrar_sesion' : 'execute'); return {}; },
    commit: async () => { log.push('commit'); },
    rollback: async () => { log.push('rollback'); },
    close: async () => { log.push('close'); },
  };
}
const espera = ms => new Promise(r => setTimeout(r, ms));

test('ejecutar corre la función con la conexión de la sesión y hace COMMIT', async () => {
  const g = crearGestorSesiones();
  const c = conexionFalsa();
  g.abrir('s1', c, { correo: 'a@b.co' });
  const r = await g.ejecutar('s1', async con => { await con.execute('select 1'); return 42; });
  assert.equal(r, 42);
  assert.deepEqual(c.log, ['execute', 'commit']);
});

test('si la función falla hace ROLLBACK y propaga el error', async () => {
  const g = crearGestorSesiones();
  const c = conexionFalsa();
  g.abrir('s1', c, {});
  await assert.rejects(g.ejecutar('s1', async () => { throw new Error('ORA-20014'); }), /ORA-20014/);
  assert.deepEqual(c.log, ['rollback']);
});

test('los requests de una misma sesión corren en fila, nunca a la vez', async () => {
  const g = crearGestorSesiones();
  g.abrir('s1', conexionFalsa(), {});
  const orden = [];
  const lento = g.ejecutar('s1', async () => { orden.push('a-ini'); await espera(30); orden.push('a-fin'); });
  const rapido = g.ejecutar('s1', async () => { orden.push('b'); });
  await Promise.all([lento, rapido]);
  assert.deepEqual(orden, ['a-ini', 'a-fin', 'b']);
});

test('un request fallido no bloquea la cola de la sesión', async () => {
  const g = crearGestorSesiones();
  g.abrir('s1', conexionFalsa(), {});
  const fallo = g.ejecutar('s1', async () => { throw new Error('x'); });
  const ok = g.ejecutar('s1', async () => 'sigue');
  await assert.rejects(fallo);
  assert.equal(await ok, 'sigue');
});

test('ejecutar en una sesión inexistente da 401 "Sesión vencida"', async () => {
  const g = crearGestorSesiones();
  await assert.rejects(g.ejecutar('nadie', async () => 1), e => e.estado === 401 && /vencida/.test(e.message));
});

test('cerrar llama sp_cerrar_sesion, libera la conexión y olvida la sesión', async () => {
  const g = crearGestorSesiones();
  const c = conexionFalsa();
  g.abrir('s1', c, {});
  await g.cerrar('s1');
  assert.deepEqual(c.log, ['cerrar_sesion', 'commit', 'close']);
  assert.equal(g.cantidad(), 0);
  await g.cerrar('s1'); // cerrar dos veces no falla
});

test('barrer cierra solo las sesiones sin uso por más de los minutos configurados', async () => {
  let ahora = 0;
  const g = crearGestorSesiones({ minutosInactividad: 30, reloj: () => ahora });
  const vieja = conexionFalsa(), nueva = conexionFalsa();
  g.abrir('vieja', vieja, {});
  ahora = 20 * 60_000;
  g.abrir('nueva', nueva, {});
  ahora = 31 * 60_000;
  const cerradas = await g.barrer();
  assert.deepEqual(cerradas, ['vieja']);
  assert.ok(vieja.log.includes('close'));
  assert.equal(nueva.log.length, 0);
  assert.equal(g.cantidad(), 1);
});

test('usar la sesión renueva su tiempo de inactividad', async () => {
  let ahora = 0;
  const g = crearGestorSesiones({ minutosInactividad: 30, reloj: () => ahora });
  g.abrir('s1', conexionFalsa(), {});
  ahora = 25 * 60_000;
  await g.ejecutar('s1', async () => {});
  ahora = 50 * 60_000;
  assert.deepEqual(await g.barrer(), []);
});

test('datos devuelve lo guardado al abrir (correo, id)', () => {
  const g = crearGestorSesiones();
  g.abrir('s1', conexionFalsa(), { correo: 'a@b.co', usuarioId: 3 });
  assert.deepEqual(g.datos('s1'), { correo: 'a@b.co', usuarioId: 3 });
  assert.equal(g.datos('otra'), null);
});
