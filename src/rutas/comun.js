/**
 * rutas/comun.js — Envoltorio común de las rutas de la API.
 *
 * Uso: api.get('/x', enSesion(gestor, async (con, req) => { ... return datos; }));
 *      api.post('/x', enSesion(gestor, fn, 201));
 * Notas: corre fn(con, req) en la sesión Oracle del usuario (en fila, COMMIT al terminar,
 *   ROLLBACK si falla; ver src/bd/sesiones.js) y responde JSON. Los errores siguen al
 *   manejador de src/app.js.
 */
export const enSesion = (gestor, fn, estado = 200) => (req, res, next) =>
  gestor.ejecutar(req.sessionID, con => fn(con, req))
    .then(r => res.status(estado).json(r ?? { ok: true }))
    .catch(next);

/** Rango de fechas inclusivo para filtrar columnas TIMESTAMP: col >= desde AND col < hasta + 1. */
export const sqlRango = col => `${col} >= :desde AND ${col} < :hasta + 1`;
