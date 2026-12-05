/*
 * servidor.js — Punto de entrada: arma pool + gestor de sesiones + app Express y escucha.
 *
 * Uso:  npm start              → contra C##CANDYLINE (base real, credenciales de .env)
 *       npm run start:prueba   → contra el esquema de prueba vía proxy (--prueba)
 * Notas:
 *  - Cada minuto se barren las sesiones inactivas (30 min): sp_cerrar_sesion + liberar conexión.
 *  - Al apagar (Ctrl+C / SIGTERM) se cierran todas las sesiones Oracle y el pool, en ese orden.
 */
import { leerConfig } from './config.js';
import { crearPool } from './bd/pool.js';
import { crearGestorSesiones } from './bd/sesiones.js';
import { crearApp, MINUTOS_SESION } from './app.js';

const cfg = leerConfig({ prueba: process.argv.includes('--prueba') });
const pool = await crearPool(cfg);
const gestor = crearGestorSesiones({ minutosInactividad: MINUTOS_SESION });
const app = crearApp({ pool, gestor, cfg });

const barrido = setInterval(() => gestor.barrer().catch(e => console.error('Error barriendo sesiones:', e.message)), 60_000);

const http = app.listen(cfg.puerto, () => {
  console.log(`Candy Line en http://localhost:${cfg.puerto} — base ${cfg.bd.usuarioConexion}@${cfg.bd.conexion}${cfg.prueba ? ' (MODO PRUEBA)' : ''}`);
});

let apagando = false;
async function apagar(senal) {
  if (apagando) return;
  apagando = true;
  console.log(`\n${senal}: cerrando sesiones y pool…`);
  clearInterval(barrido);
  http.close();
  try { await gestor.cerrarTodas(); } catch (e) { console.error('Error cerrando sesiones:', e.message); }
  try { await pool.close(10); } catch (e) { console.error('Error cerrando pool:', e.message); }
  process.exit(0);
}
process.on('SIGINT', () => apagar('SIGINT'));
process.on('SIGTERM', () => apagar('SIGTERM'));
