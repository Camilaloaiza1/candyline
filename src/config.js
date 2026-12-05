/**
 * config.js — Lee la configuración del archivo .env (fuera de git) y del entorno.
 *
 * Uso: import { leerConfig } from './config.js';
 *      const cfg = leerConfig({ prueba: true });   // modo esquema de prueba
 *
 * Notas:
 *  - Usa process.loadEnvFile de Node 22 (sin dotenv). Si no hay .env se usa solo el
 *    entorno del proceso.
 *  - En modo prueba el usuario de conexión es "BD_USUARIO[BD_USUARIO_PRUEBA]": autenticación
 *    proxy. C##CANDYLINE_PRUEBA es NO AUTHENTICATION y solo se entra a través de
 *    C##CANDYLINE con su clave (ver scripts/bd-prueba.js).
 *  - SECRETO_SESION es opcional: si falta se genera uno aleatorio al arrancar.
 */
import { existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

export const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');

export function leerConfig({ prueba = false } = {}) {
  const archivo = join(RAIZ, '.env');
  if (existsSync(archivo)) process.loadEnvFile(archivo);
  const e = process.env;
  const usuario = (e.BD_USUARIO || 'C##CANDYLINE').toUpperCase();
  const usuarioPrueba = (e.BD_USUARIO_PRUEBA || 'C##CANDYLINE_PRUEBA_WEB').toUpperCase();
  return {
    prueba,
    bd: {
      usuario,
      usuarioPrueba,
      usuarioConexion: prueba ? `${usuario}[${usuarioPrueba}]` : usuario,
      clave: e.BD_CLAVE || '',
      conexion: e.BD_CONEXION || 'localhost:1521/FREE',
    },
    // Maestros versionados en bd/ (2026-12-05); RUTA_SCRIPTS_BD solo para apuntar a otra copia.
    rutaScriptsBd: e.RUTA_SCRIPTS_BD || join(RAIZ, 'bd'),
    rutaLog: e.RUTA_LOG || 'C:/CandyLine/logs',
    puerto: Number(e.PUERTO) || 3000,
    secretoSesion: e.SECRETO_SESION || randomBytes(32).toString('hex'),
  };
}
