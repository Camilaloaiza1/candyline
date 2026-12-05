/**
 * errores.js — Traduce errores de Oracle / node-oracledb a respuestas HTTP.
 *
 * Uso: const { estado, cuerpo } = traducirError(err); res.status(estado).json(cuerpo);
 *   Lo usa el manejador de errores de Express (src/app.js) y nada más.
 *
 * Reglas (del diseño de la iteración 1.1):
 *  - ORA-20001 → 401 · ORA-20003 → 403 · otro ORA-20000..20999 → 422.
 *    Cuerpo {codigo: -200xx, mensaje}: el mensaje es la primera línea del texto de
 *    Oracle sin el prefijo "ORA-200xx: ", que viene de la tabla ERRORES.
 *  - Sin conexión (ORA-12541/12514, NJS-5xx del modo thin) → 503.
 *  - NJS-040 / NJS-076 (pool lleno o cola llena) → 503 "No hay conexiones libres".
 *  - Otros ORA → 500 "Error interno" con el código (se muestra en pantalla a propósito).
 *  - Errores de validación de la aplicación traen `estado` (400…) y se respetan; si traen
 *    `codigo` (p. ej. -1 al traducir ORA-00001 con el mensaje de ERRORES) va en el cuerpo.
 */

const ORA_SIN_CONEXION = new Set([12541, 12514, 12170, 12537, 12547, 3113, 3114, 3135]);

/** Primera línea del mensaje de Oracle sin el prefijo "ORA-NNNNN: ". */
function primeraLinea(mensaje) {
  return String(mensaje || '').split('\n')[0].replace(/^ORA-\d+:\s*/, '').trim();
}

export function traducirError(err) {
  const code = err?.code || '';
  const num = err?.errorNum;

  if (code === 'NJS-040' || code === 'NJS-076') {
    return { estado: 503, cuerpo: { mensaje: 'No hay conexiones libres' } };
  }
  if (/^NJS-5\d\d$/.test(code) || ORA_SIN_CONEXION.has(num)) {
    return { estado: 503, cuerpo: { mensaje: 'No hay conexión con la base de datos', ...(num ? { codigo: -num } : {}) } };
  }
  if (typeof num === 'number' && num > 0) {
    const codigo = -num;
    if (num >= 20000 && num <= 20999) {
      const estado = num === 20001 ? 401 : num === 20003 ? 403 : 422;
      return { estado, cuerpo: { codigo, mensaje: primeraLinea(err.message) } };
    }
    return { estado: 500, cuerpo: { codigo, mensaje: 'Error interno' } };
  }
  if (Number.isInteger(err?.estado) && err.estado >= 400 && err.estado < 500) {
    return { estado: err.estado, cuerpo: { ...(Number.isInteger(err.codigo) ? { codigo: err.codigo } : {}), mensaje: err.message } };
  }
  return { estado: 500, cuerpo: { mensaje: 'Error interno' } };
}

/** Crea un error de validación de la aplicación (400 por defecto). */
export function errorApp(mensaje, estado = 400) {
  return Object.assign(new Error(mensaje), { estado });
}
