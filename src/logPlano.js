/**
 * logPlano.js — Lectura del log plano de auditoría que escribe la base con UTL_FILE
 * (pkg_auditoria.sp_registrar) en el directorio Oracle CANDYLINE_LOG_DIR.
 *
 * Uso: const r = await leerUltimas(process.env.RUTA_LOG, 50);
 *        // {archivo, esDelDia, total, lineas: [{fecha, accion, tabla, ...}]}
 *
 * Formato de cada línea (UTF-8, un archivo por día auditoria_AAAAMMDD.log):
 *   fecha|acción|tabla|id|usuario_id|correo|usuario_bd|equipo|ip|datos_antes|datos_después
 * Notas:
 *  - Los JSON pueden contener "|" dentro de textos: se separan los 9 primeros campos y
 *    el resto se parte en el primer "|" que deja dos JSON válidos (o vacíos).
 *  - Si no existe el archivo del día se lee el más reciente (esDelDia = false).
 *  - Solo lectura: Node nunca escribe este archivo (salvo scripts/bd-prueba.js, que
 *    deja el log como estaba al borrar el esquema de prueba).
 */
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';

const CAMPOS = ['fecha', 'accion', 'tabla', 'registro_id', 'usuario_id', 'correo', 'usuario_bd', 'equipo', 'ip'];
const p2 = n => String(n).padStart(2, '0');

export function nombreArchivo(d = new Date()) {
  return `auditoria_${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}.log`;
}

const esJsonOVacio = s => {
  if (s === '') return true;
  try { JSON.parse(s); return true; } catch { return false; }
};

export function parsearLinea(linea) {
  const partes = linea.split('|');
  const r = {};
  CAMPOS.forEach((c, i) => { r[c] = partes[i] ?? ''; });
  const resto = partes.slice(CAMPOS.length);
  let corte = 1;
  for (let i = 1; i <= resto.length - 1; i++) {
    if (esJsonOVacio(resto.slice(0, i).join('|')) && esJsonOVacio(resto.slice(i).join('|'))) { corte = i; break; }
  }
  r.antes = resto.slice(0, corte).join('|');
  r.despues = resto.slice(corte).join('|');
  return r;
}

export async function leerUltimas(dir, n = 50, dia = new Date()) {
  let archivos;
  try {
    archivos = (await readdir(dir)).filter(f => /^auditoria_\d{8}\.log$/.test(f)).sort();
  } catch {
    return { archivo: null, esDelDia: false, total: 0, lineas: [] };
  }
  const delDia = nombreArchivo(dia);
  const archivo = archivos.includes(delDia) ? delDia : archivos.at(-1) ?? null;
  if (!archivo) return { archivo: null, esDelDia: false, total: 0, lineas: [] };
  const todas = (await readFile(join(dir, archivo), 'utf8')).split(/\r?\n/).filter(l => l.trim());
  return { archivo, esDelDia: archivo === delDia, total: todas.length, lineas: todas.slice(-n).map(parsearLinea) };
}
