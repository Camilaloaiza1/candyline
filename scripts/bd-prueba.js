/**
 * bd-prueba.js — Crea y borra el esquema temporal de pruebas C##CANDYLINE_PRUEBA.
 *
 * Uso:
 *   npm run bd:prueba:crear    (node scripts/bd-prueba.js crear)
 *   npm run bd:prueba:borrar   (node scripts/bd-prueba.js borrar)
 *
 * Qué hace "crear":
 *   1. Como SYSDBA (autenticación del sistema operativo, sqlplus "/ as sysdba"):
 *      CREATE USER ... NO AUTHENTICATION, los mismos privilegios que C##CANDYLINE,
 *      READ/WRITE sobre CANDYLINE_LOG_DIR y GRANT CONNECT THROUGH c##candyline.
 *   2. Guarda el tamaño de los auditoria_*.log en .bd-prueba-estado.json.
 *   3. Entrando por proxy C##CANDYLINE[C##CANDYLINE_PRUEBA] (clave del .env) instala:
 *      CANDYLINE_script_completo.sql + CANDYLINE_datos_iniciales.sql + sql/*.sql +
 *      tests/bd/semilla-prueba.sql. <HASH_BCRYPT> se reemplaza por el hash ($2y$, como
 *      PHP) de la clave de tests/bd/credenciales-prueba.js.
 *   4. Verifica que no queden objetos inválidos.
 * Qué hace "borrar": mata las sesiones del usuario de prueba, DROP USER ... CASCADE,
 *   restaura el log plano (scripts/restaurarLog.js) y borra .bd-prueba-estado.json.
 * Notas:
 *  - Nunca toca C##CANDYLINE: se niega a seguir si el usuario de prueba no contiene
 *    "PRUEBA" o es igual a BD_USUARIO.
 *  - La salida completa de sqlplus queda en ~/recursos_temporales/bd-prueba-*.log.
 *  - El SQL se manda por stdin a sqlplus: la clave no aparece en la línea de comandos.
 */
import { spawn } from 'node:child_process';
import { readFile, writeFile, readdir, stat, rm, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import bcrypt from 'bcryptjs';
import { leerConfig, RAIZ } from '../src/config.js';
import { restaurarContenido } from './restaurarLog.js';
import { CLAVE_PRUEBA } from '../tests/bd/credenciales-prueba.js';

const ESTADO = join(RAIZ, '.bd-prueba-estado.json');
const TEMP = join(homedir(), 'recursos_temporales');
const cfg = leerConfig();
const P = cfg.bd.usuarioPrueba;
const DUENO = cfg.bd.usuario;

function sqlplus(script, nombreLog) {
  return new Promise((resolve, reject) => {
    const hijo = spawn('sqlplus', ['-S', '-L', '/nolog'], {
      env: { ...process.env, NLS_LANG: 'MEXICAN SPANISH_MEXICO.AL32UTF8' },
    });
    let salida = '';
    hijo.stdout.on('data', d => { salida += d; });
    hijo.stderr.on('data', d => { salida += d; });
    hijo.on('error', reject);
    hijo.on('close', async () => {
      await mkdir(TEMP, { recursive: true });
      await writeFile(join(TEMP, nombreLog), salida, 'utf8');
      resolve(salida);
    });
    hijo.stdin.end(`SET DEFINE OFF\nSET SQLBLANKLINES ON\nSET PAGESIZE 0 FEEDBACK OFF\n${script}\nEXIT\n`);
  });
}

const errores = salida => salida.split(/\r?\n/).filter(l => /^(ORA|SP2|PLS)-\d+/.test(l.trim()));

function verificarNombres() {
  if (!/PRUEBA/.test(P) || P === DUENO) {
    throw new Error(`Por seguridad el usuario de prueba debe contener "PRUEBA" y ser distinto de ${DUENO} (es ${P}).`);
  }
}

async function tamanosLog() {
  const r = {};
  try {
    for (const f of await readdir(cfg.rutaLog)) {
      if (/^auditoria_\d{8}\.log$/.test(f)) r[f] = (await stat(join(cfg.rutaLog, f))).size;
    }
  } catch { /* sin carpeta de log: nada que restaurar */ }
  return r;
}

async function crear() {
  verificarNombres();
  if (existsSync(ESTADO)) throw new Error('El esquema de prueba ya existe (.bd-prueba-estado.json). Bórrelo antes con npm run bd:prueba:borrar.');
  if (!cfg.bd.clave) throw new Error('Falta BD_CLAVE en .env (la clave de C##CANDYLINE, para entrar por proxy).');
  const scripts = cfg.rutaScriptsBd;
  for (const f of ['CANDYLINE_script_completo.sql', 'CANDYLINE_datos_iniciales.sql']) {
    if (!existsSync(join(scripts, f))) throw new Error(`No se encuentra ${f} en RUTA_SCRIPTS_BD (${scripts}).`);
  }

  console.log(`1/4 Creando ${P} (NO AUTHENTICATION, proxy a través de ${DUENO})…`);
  const dba = await sqlplus(`CONNECT / AS SYSDBA
CREATE USER ${P} NO AUTHENTICATION;
GRANT CREATE SESSION, CREATE TABLE, CREATE SEQUENCE, CREATE VIEW, CREATE PROCEDURE,
      CREATE TRIGGER, CREATE TYPE, CREATE SYNONYM, CREATE MATERIALIZED VIEW TO ${P};
ALTER USER ${P} QUOTA UNLIMITED ON USERS;
GRANT READ, WRITE ON DIRECTORY candyline_log_dir TO ${P};
ALTER USER ${P} GRANT CONNECT THROUGH ${DUENO};`, 'bd-prueba-crear-usuario.log');
  if (errores(dba).length) throw new Error(`Falló la creación del usuario:\n${errores(dba).join('\n')}`);

  console.log('2/4 Guardando el tamaño del log plano…');
  await writeFile(ESTADO, JSON.stringify({ usuario: P, creado: new Date().toISOString(), log: await tamanosLog() }, null, 2));

  console.log('3/4 Instalando script completo, datos iniciales, sql/*.sql y semilla…');
  const hash = bcrypt.hashSync(CLAVE_PRUEBA, 10).replace(/^\$2b\$/, '$2y$');
  const conHash = t => t.split('<HASH_BCRYPT>').join(hash);
  const propios = (await readdir(join(RAIZ, 'sql'))).filter(f => f.endsWith('.sql')).sort();
  const partes = [
    await readFile(join(scripts, 'CANDYLINE_script_completo.sql'), 'utf8'),
    'EXEC DBMS_UTILITY.COMPILE_SCHEMA(USER, FALSE);',
    conHash(await readFile(join(scripts, 'CANDYLINE_datos_iniciales.sql'), 'utf8')),
    ...await Promise.all(propios.map(f => readFile(join(RAIZ, 'sql', f), 'utf8'))),
    conHash(await readFile(join(RAIZ, 'tests', 'bd', 'semilla-prueba.sql'), 'utf8')),
    'EXEC DBMS_UTILITY.COMPILE_SCHEMA(USER, FALSE);',
    "SELECT 'INVALIDOS=' || COUNT(*) FROM user_objects WHERE status = 'INVALID';",
  ];
  const conexion = `CONNECT ${DUENO}[${P}]/"${cfg.bd.clave}"@//${cfg.bd.conexion}`;
  const salida = await sqlplus(`${conexion}\n${partes.join('\n')}`, 'bd-prueba-instalacion.log');

  console.log('4/4 Verificando…');
  const invalidos = /INVALIDOS=(\d+)/.exec(salida)?.[1];
  const errs = errores(salida);
  if (errs.length) console.log(`Avisos de sqlplus (${errs.length}), ver ~/recursos_temporales/bd-prueba-instalacion.log:\n  ${errs.slice(0, 15).join('\n  ')}`);
  if (invalidos !== '0') throw new Error(`La instalación dejó ${invalidos ?? '?'} objetos inválidos. Ver ~/recursos_temporales/bd-prueba-instalacion.log`);
  console.log(`Listo: ${P} instalado, 0 objetos inválidos.`);
}

async function borrar() {
  verificarNombres();
  console.log(`Borrando ${P}…`);
  const salida = await sqlplus(`CONNECT / AS SYSDBA
BEGIN
  FOR s IN (SELECT sid, serial# AS serie FROM v$session WHERE username = '${P}') LOOP
    EXECUTE IMMEDIATE 'ALTER SYSTEM KILL SESSION ''' || s.sid || ',' || s.serie || ''' IMMEDIATE';
  END LOOP;
END;
/
DROP USER ${P} CASCADE;`, 'bd-prueba-borrar.log');
  const errs = errores(salida).filter(l => !l.startsWith('ORA-01918')); // ORA-01918: el usuario no existe
  if (errs.length) throw new Error(`Falló el borrado:\n${errs.join('\n')}`);

  if (existsSync(ESTADO)) {
    const estado = JSON.parse(await readFile(ESTADO, 'utf8'));
    for (const [archivo] of Object.entries(await tamanosLog())) {
      const ruta = join(cfg.rutaLog, archivo);
      const antes = estado.log?.[archivo] ?? 0;
      const nuevo = restaurarContenido(await readFile(ruta, 'utf8'), antes, P);
      if (!nuevo && !(archivo in (estado.log ?? {}))) await rm(ruta);
      else await writeFile(ruta, nuevo, 'utf8');
    }
    await rm(ESTADO);
    console.log('Log plano restaurado.');
  }
  console.log(`Listo: ${P} borrado.`);
}

const accion = process.argv[2];
const acciones = { crear, borrar };
if (!acciones[accion]) {
  console.error('Uso: node scripts/bd-prueba.js crear|borrar');
  process.exit(2);
}
acciones[accion]().catch(e => { console.error(`Error: ${e.message}`); process.exit(1); });
