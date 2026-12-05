/**
 * validacion.js — Validación de FORMA de las entradas HTTP (tipos y formatos).
 *
 * Uso: const cantidad = entero(req.body.cantidad, 'cantidad');
 *      const desde = fecha(req.query.desde, 'desde');
 *      const ref = opcional(req.body.referencia, v => texto(v, 'referencia', { max: 100 }));
 *
 * Notas: las reglas de NEGOCIO (existencia no negativa, fases, permisos, saldos) las
 * valida la base de datos y llegan como ORA-200xx. Aquí solo se evita mandarle basura:
 * por eso entero() acepta negativos salvo que se pida un mínimo (ids). Los errores son
 * 400 con el nombre del campo.
 */
import { errorApp } from './errores.js';

const vacio = v => v === undefined || v === null || String(v).trim() === '';

export function numero(valor, campo) {
  if (vacio(valor)) throw errorApp(`Falta el campo ${campo}`);
  const n = Number(valor);
  if (!Number.isFinite(n)) throw errorApp(`El campo ${campo} debe ser un número`);
  return n;
}

export function entero(valor, campo, { min } = {}) {
  const n = numero(valor, campo);
  if (!Number.isInteger(n)) throw errorApp(`El campo ${campo} debe ser un número entero`);
  if (min !== undefined && n < min) throw errorApp(`El campo ${campo} debe ser mayor o igual a ${min}`);
  return n;
}

export function fecha(valor, campo) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(valor ?? ''));
  const d = m && new Date(+m[1], +m[2] - 1, +m[3]);
  if (!m || d.getMonth() !== +m[2] - 1 || d.getDate() !== +m[3]) {
    throw errorApp(`El campo ${campo} debe ser una fecha AAAA-MM-DD`);
  }
  return d;
}

export function texto(valor, campo, { max } = {}) {
  if (vacio(valor)) throw errorApp(`Falta el campo ${campo}`);
  const t = String(valor).trim();
  if (max !== undefined && t.length > max) throw errorApp(`El campo ${campo} admite máximo ${max} caracteres`);
  return t;
}

export function opcional(valor, validador) {
  return vacio(valor) ? null : validador(valor);
}
