/**
 * autenticacion.js — Verificación de contraseñas guardadas por PHP (bcrypt $2y$).
 *
 * Uso: if (await verificarClave(clave, hashDeLaBase)) { ...login correcto... }
 *      const hash = await hashClave(validarClaveNueva(req.body.clave));  // usuarios (1.3)
 *
 * Notas:
 *  - La base guarda hashes de password_hash() de PHP, con prefijo $2y$. bcryptjs no
 *    acepta ese prefijo, pero el algoritmo es el mismo que $2b$: se cambia el prefijo
 *    antes de comparar. El hash de la base nunca se modifica.
 *  - Ante cualquier fallo (usuario inexistente, hash dañado) el login responde siempre
 *    MENSAJE_LOGIN_FALLIDO, para no revelar qué correos existen.
 */
import bcrypt from 'bcryptjs';
import { errorApp } from './errores.js';

export const MENSAJE_LOGIN_FALLIDO = 'Correo o contraseña incorrectos';

export function normalizarHashPhp(hash) {
  return String(hash).replace(/^\$2y\$/, '$2b$');
}

export async function verificarClave(clave, hash) {
  if (!hash) return false;
  try {
    return await bcrypt.compare(String(clave ?? ''), normalizarHashPhp(hash));
  } catch {
    return false;
  }
}

/** Hash bcrypt con prefijo $2y$ (igual que password_hash de PHP) para guardar en la base. */
export async function hashClave(clave) {
  return (await bcrypt.hash(String(clave), 10)).replace(/^\$2b\$/, '$2y$');
}

/** Reglas de forma de una clave nueva: 8 caracteres mínimo, 72 bytes máximo (bcrypt ignora el resto). */
export function validarClaveNueva(clave) {
  const c = String(clave ?? '');
  if (c.length < 8) throw errorApp('La clave debe tener al menos 8 caracteres');
  if (Buffer.byteLength(c, 'utf8') > 72) throw errorApp('La clave es demasiado larga (máximo 72 bytes)');
  return c;
}
