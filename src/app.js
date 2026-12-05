/**
 * app.js — Arma la aplicación Express (API + archivos estáticos del frontend).
 *
 * Uso: const app = crearApp({ pool, gestor, cfg }); app.listen(cfg.puerto);
 *   (lo hacen src/servidor.js y tests/integracion/ayuda.js)
 *
 * Notas:
 *  - Sesión web con express-session (cookie httpOnly, 30 min, se renueva con el uso).
 *    La sesión Oracle de cada usuario la lleva el gestor (src/bd/sesiones.js).
 *  - Todas las rutas de /api, salvo el login, corren con enSesion(): en fila sobre la
 *    conexión del usuario, COMMIT si salen bien y ROLLBACK si fallan.
 *  - Los errores se traducen en un solo lugar (src/errores.js). Los 500 se registran en
 *    consola con su detalle; al navegador solo va "Error interno" + código ORA.
 */
import express from 'express';
import session from 'express-session';
import { join } from 'node:path';
import { RAIZ } from './config.js';
import { traducirError } from './errores.js';
import { rutasSesion } from './rutas/sesion.js';
import { rutasCatalogos } from './rutas/catalogos.js';
import { rutasInventario } from './rutas/inventario.js';
import { rutasPedidos } from './rutas/pedidos.js';
import { rutasReportes } from './rutas/reportes.js';
import { rutasTrazabilidad } from './rutas/trazabilidad.js';
import { rutasObjetos } from './rutas/objetos.js';
import { rutasMaestros } from './rutas/maestros.js';
import { rutasUsuarios } from './rutas/usuarios.js';

export const MINUTOS_SESION = 30;

export function crearApp({ pool, gestor, cfg }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));
  app.use(session({
    name: 'candyline.sid',
    secret: cfg.secretoSesion,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: { httpOnly: true, sameSite: 'lax', maxAge: MINUTOS_SESION * 60_000 },
  }));

  const api = express.Router();
  const ctx = { pool, gestor, cfg };
  rutasSesion(api, ctx);
  rutasCatalogos(api, ctx);
  rutasInventario(api, ctx);
  rutasPedidos(api, ctx);
  rutasReportes(api, ctx);
  rutasTrazabilidad(api, ctx);
  rutasObjetos(api, ctx);
  rutasMaestros(api, ctx);
  rutasUsuarios(api, ctx);
  api.use((req, res) => res.status(404).json({ mensaje: 'Ruta no encontrada' }));
  app.use('/api', api);

  app.use(express.static(join(RAIZ, 'public')));

  // Manejador de errores: siempre el último
  app.use((err, req, res, _next) => {
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ mensaje: 'JSON mal formado' });
    const { estado, cuerpo } = traducirError(err);
    if (estado >= 500) console.error(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`, err);
    res.status(estado).json(cuerpo);
  });
  return app;
}
