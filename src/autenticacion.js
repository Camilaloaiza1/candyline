/**
 * autenticacion.js — Verificación de contraseñas guardadas por PHP (bcrypt $2y$).
 *
 * Uso: if (await verificarClave(clave, hashDeLaBase)) { ...login correcto... }
 *
 * Notas:
 *  - La base guarda hashes de password_hash() de PHP, con prefijo $2y$. bcryptjs no
 *    acepta ese prefijo, pero el algoritmo es el mismo que $2b$: se cambia el prefijo
 *    antes de comparar. El hash de la base nunca se modifica.
 *  - Ante cualquier fallo (usuario inexistente, hash dañado) el login responde siempre
 *    MENSAJE_LOGIN_FALLIDO, para no revelar qué correos existen.
 */
import bcrypt from 'bcryptjs';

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
