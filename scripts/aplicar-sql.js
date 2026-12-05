/*
 * aplicar-sql.js — Aplica los scripts versionados sql/*.sql sobre la base REAL (BD_USUARIO, C##CANDYLINE).
 *
 * Uso:  node scripts/aplicar-sql.js --confirmo            (todos los sql/*.sql en orden)
 *       node scripts/aplicar-sql.js --confirmo 02_...sql  (solo los indicados)
 *       npm run bd:aplicar -- --confirmo
 * Notas:
 *  - Regla del proyecto: la base real solo se modifica con OK explícito de Camila Loaiza tras ver
 *    el script. --confirmo es esa constancia; sin él el script solo lista lo que aplicaría.
 *  - Los sql/*.sql son idempotentes (CREATE OR REPLACE, MERGE, creación condicional): reaplicar no duplica.
 *  - La clave sale del .env y va por stdin a sqlplus (no queda en la línea de comandos).
 *    Salida completa en ~/recursos_temporales/aplicar-sql.log.
 *  - Antes y después cuenta objetos inválidos; falla si hay errores ORA/PLS/SP2 o inválidos > 0.
 */
import { spawn } from 'node:child_process';
import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { leerConfig, RAIZ } from '../src/config.js';

const TEMP = join(homedir(), 'recursos_temporales');
const cfg = leerConfig();

function sqlplus(script) {
  return new Promise((resolve, reject) => {
    const hijo = spawn('sqlplus', ['-S', '-L', '/nolog'], { env: { ...process.env, NLS_LANG: 'MEXICAN SPANISH_MEXICO.AL32UTF8' } });
    let salida = '';
    hijo.stdout.on('data', d => { salida += d; });
    hijo.stderr.on('data', d => { salida += d; });
    hijo.on('error', reject);
    hijo.on('close', () => resolve(salida));
    hijo.stdin.end(`SET DEFINE OFF\nSET SQLBLANKLINES ON\nSET PAGESIZE 0 FEEDBACK OFF\n${script}\nEXIT\n`);
  });
}

const args = process.argv.slice(2);
const confirmo = args.includes('--confirmo');
const pedidos = args.filter(a => a.endsWith('.sql'));
const todos = (await readdir(join(RAIZ, 'sql'))).filter(f => f.endsWith('.sql')).sort();
const archivos = pedidos.length ? todos.filter(f => pedidos.includes(f)) : todos;

console.log(`Destino: ${cfg.bd.usuario}@${cfg.bd.conexion}\nScripts: ${archivos.join(', ')}`);
if (!confirmo) { console.log('Sin --confirmo: no se aplica nada.'); process.exit(0); }
if (!cfg.bd.clave) throw new Error('Falta BD_CLAVE en .env.');

const contar = etiqueta => `SELECT '${etiqueta}=' || COUNT(*) FROM user_objects WHERE status = 'INVALID';`;
const cuerpo = [
  `CONNECT ${cfg.bd.usuario}/"${cfg.bd.clave}"@//${cfg.bd.conexion}`,
  contar('INVALIDOS_ANTES'),
  ...await Promise.all(archivos.map(async f => `PROMPT ===== ${f}\n${await readFile(join(RAIZ, 'sql', f), 'utf8')}`)),
  'EXEC DBMS_UTILITY.COMPILE_SCHEMA(USER, FALSE);',
  contar('INVALIDOS_DESPUES'),
].join('\n');

const salida = await sqlplus(cuerpo);
await mkdir(TEMP, { recursive: true });
await writeFile(join(TEMP, 'aplicar-sql.log'), salida, 'utf8');

const errs = salida.split(/\r?\n/).filter(l => /^(ORA|SP2|PLS)-\d+/.test(l.trim()));
const antes = /INVALIDOS_ANTES=(\d+)/.exec(salida)?.[1];
const despues = /INVALIDOS_DESPUES=(\d+)/.exec(salida)?.[1];
console.log(`Objetos inválidos: antes ${antes ?? '?'}, después ${despues ?? '?'}`);
if (errs.length) console.log(`Errores (${errs.length}), ver ~/recursos_temporales/aplicar-sql.log:\n  ${errs.slice(0, 15).join('\n  ')}`);
if (errs.length || despues !== '0') process.exit(1);
console.log('Listo: scripts aplicados sin errores.');
