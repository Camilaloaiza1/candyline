/**
 * pool.js — Pool de conexiones node-oracledb (modo thin, sin Instant Client).
 *
 * Uso: const pool = await crearPool(cfg);   // cfg de src/config.js
 *
 * Notas:
 *  - poolMax = 5: cada sesión web reserva una conexión mientras dura (ver sesiones.js),
 *    así que caben 5 usuarios a la vez. La sexta petición espera `queueTimeout` ms y
 *    recibe NJS-040 → 503 "No hay conexiones libres".
 *  - En modo prueba el usuario es "C##CANDYLINE[C##CANDYLINE_PRUEBA]" (proxy).
 *  - Las filas llegan como objetos con columnas en MAYÚSCULAS; consultas.js las pasa
 *    a minúsculas.
 */
import oracledb from 'oracledb';

oracledb.outFormat = oracledb.OUT_FORMAT_OBJECT;
oracledb.fetchAsString = [oracledb.CLOB];

export function crearPool(cfg, { queueTimeout = 5000 } = {}) {
  return oracledb.createPool({
    user: cfg.bd.usuarioConexion,
    password: cfg.bd.clave,
    connectString: cfg.bd.conexion,
    poolMin: 0,
    poolMax: 5,
    poolIncrement: 1,
    queueTimeout,
  });
}
