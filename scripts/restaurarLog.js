/**
 * restaurarLog.js — Deja el log plano de auditoría como estaba antes de crear el
 * esquema de prueba (lo usa scripts/bd-prueba.js al borrar).
 *
 * Uso: const nuevo = restaurarContenido(contenidoActual, bytesAlCrear, 'C##CANDYLINE_PRUEBA');
 *
 * Notas: lo anterior a `bytesAlCrear` no se toca. De lo agregado después se quitan solo
 *   las líneas cuyo campo usuario_bd (7.º campo) es el usuario de prueba; las del
 *   esquema real escritas en el mismo tiempo se conservan. Cuenta bytes (UTF-8).
 */
export function restaurarContenido(contenido, bytesAlCrear, usuarioPrueba) {
  const buf = Buffer.from(contenido, 'utf8');
  const previo = buf.subarray(0, bytesAlCrear).toString('utf8');
  const agregado = buf.subarray(bytesAlCrear).toString('utf8');
  const conservadas = agregado.split(/(?<=\n)/)
    .filter(l => l.split('|')[6]?.toUpperCase() !== usuarioPrueba.toUpperCase());
  return previo + conservadas.join('');
}
