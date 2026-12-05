/*
 * util.js — Helpers de interfaz tomados del prototipo (Desktop/Candyline/js/app.js) y
 * adaptados a módulos ES: esc, formato COP, fechas, cab, vacio, kpi, tablas, fases,
 * toast, modal, confirmar, imprimir y copiar (WhatsApp), e íconos del menú; y la guardia
 * de salida (`salida`) para pantallas con trabajo sin guardar.
 *
 * Uso: import { esc, m, cab, tabla, toast, modal } from './util.js';
 * Notas: todo texto que venga de la base pasa por esc() antes de ir al HTML.
 *   Los íconos del menú son los nombres que guarda MENUS.ICONO: home, box, truck, users,
 *   warehouse, cart, bike, receipt, chart, shield, settings.
 */
export const $ = (s, r = document) => r.querySelector(s);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const COP = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });
export const m = n => COP.format(Math.round(Number(n) || 0));
const p2 = n => String(n).padStart(2, '0');
export const fISO = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const hoy = () => fISO(new Date());
export const primeroDeMes = () => { const d = new Date(); return fISO(new Date(d.getFullYear(), d.getMonth(), 1)); };
/** Fecha y hora local legible a partir del ISO que devuelve la API. */
export const fFecha = s => {
  if (!s) return '';
  const d = new Date(s);
  return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()} · ${p2(d.getHours())}:${p2(d.getMinutes())}`;
};
export const cap = s => String(s ?? '').charAt(0).toUpperCase() + String(s ?? '').slice(1).toLowerCase();

export const cab = (t, d, acc = '') => `<header class="cab"><div><h1>${t}</h1>${d ? `<p>${d}</p>` : ''}</div>${acc ? `<div class="cab-acc">${acc}</div>` : ''}</header>`;
export const vacio = (t, s) => `<div class="vacio"><b>${t}</b>${s ? `<span>${s}</span>` : ''}</div>`;
export const cargando = () => '<p class="cargando">Cargando…</p>';
export const kpi = (l, v, s, c) => `<div class="kpi k-${c}"><span>${l}</span><b>${v}</b>${s ? `<small>${s}</small>` : ''}</div>`;
export const faseBadge = f => `<span class="fase f-${esc(String(f).toLowerCase())}">${esc(cap(f))}</span>`;
export const stockBadge = (estado, texto) => {
  const cls = { DISPONIBLE: 'ok', 'POR AGOTAR': 'bajo', AGOTADO: 'agotado' }[estado] || 'ok';
  return `<span class="stock ${cls}">${esc(texto)}</span>`;
};
export const tabs = (grupo, ops, actual) => `<div class="tabs" role="tablist">${ops.map(([v, l]) =>
  `<button class="tab${v === actual ? ' on' : ''}" role="tab" aria-selected="${v === actual}" data-a="tab" data-grupo="${grupo}" data-v="${v}">${l}</button>`).join('')}</div>`;

/**
 * Tabla genérica. cols: [{l: 'Título', v: fila => html, n: 1 (numérica)}].
 * opciones.fila(f) devuelve atributos extra para el <tr> (p. ej. data-a/data-id para abrir un detalle).
 */
export function tabla(cols, filas, { fila = () => '', vacioT = 'Sin datos.', vacioS = '' } = {}) {
  if (!filas.length) return vacio(vacioT, vacioS);
  return `<div class="tabla-wrap"><table class="tabla"><thead><tr>${cols.map(c => `<th${c.n ? ' class="n"' : ''}>${c.l}</th>`).join('')}</tr></thead>
  <tbody>${filas.map(f => `<tr ${fila(f)}>${cols.map(c => `<td${c.n ? ' class="n"' : ''} data-l="${esc(c.l)}">${c.v(f)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

/**
 * Tabla con las columnas que traiga el resultado (reportes, capa de objetos).
 * `orden`: claves que van primero (el resto sigue detrás, así una columna nueva no se pierde);
 * `etiqueta(k)`: encabezado; `formato[k](valor)`: html a medida; `vacioT/vacioS`: estado vacío.
 */
export function tablaDinamica(filas, { dinero = [], orden = [], etiqueta = k => k.replace(/_/g, ' '), formato = {}, vacioT = 'Sin filas.', vacioS = '' } = {}) {
  if (!filas.length) return vacio(vacioT, vacioS);
  const todas = Object.keys(filas[0]);
  const claves = [...orden.filter(k => todas.includes(k)), ...todas.filter(k => !orden.includes(k))];
  return tabla(claves.map(k => ({
    l: esc(etiqueta(k)),
    n: typeof filas[0][k] === 'number' ? 1 : 0,
    v: f => {
      const x = f[k];
      if (x === null || x === undefined) return '<span class="muted">—</span>';
      if (formato[k]) return formato[k](x);
      if (dinero.includes(k)) return m(x);
      if (typeof x === 'string' && /^\d{4}-\d\d-\d\dT/.test(x)) return fFecha(x);
      return esc(x);
    },
  })), filas);
}

/**
 * Guardia de salida (1.4): una vista con trabajo sin guardar asigna salida.guardia = () => texto
 * (o null si ya no hay nada que perder); app.js la consulta antes de cambiar de pantalla.
 */
export const salida = { guardia: null };

let tToast;
export function toast(msg, error = false) {
  const t = $('#toast');
  t.innerHTML = msg;
  t.classList.toggle('err', error);
  t.classList.add('show');
  clearTimeout(tToast);
  tToast = setTimeout(() => t.classList.remove('show'), error ? 6500 : 3400);
}

export function modal(titulo, cuerpo, ancho = '') {
  $('#modal-root').innerHTML = `<div class="overlay"><div class="modal ${ancho}" role="dialog" aria-modal="true" aria-labelledby="m-t"><header><h2 id="m-t">${titulo}</h2><button class="x" data-a="cerrar" aria-label="Cerrar">×</button></header><div class="m-body">${cuerpo}</div></div></div>`;
  setTimeout(() => $('.m-body input:not([type=hidden]), .m-body select, .m-body textarea, .m-body button')?.focus(), 30);
  return $('#modal-root .m-body');
}
export function cerrarModal() { $('#modal-root').innerHTML = ''; }
export function confirmar(texto, accion, boton = 'Sí, continuar') {
  modal('Confirma la acción', `<p>${texto}</p><div class="modal-actions"><button class="btn ghost" data-a="cerrar">No, volver</button><button class="btn danger-s" id="btn-ok">${boton}</button></div>`, 'sm');
  $('#btn-ok').onclick = () => { cerrarModal(); accion(); };
}
export function imprimir(zona) {
  const z = $('#' + zona); if (!z) return;
  $('#print').innerHTML = z.innerHTML;
  document.body.classList.add('printing'); window.print(); document.body.classList.remove('printing');
}
export async function copiar(t) {
  const ok = 'Recibo copiado. Pégalo en el chat para enviarlo.';
  try { await navigator.clipboard.writeText(t); toast(ok); }
  catch {
    const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select();
    let bien = false; try { bien = document.execCommand('copy'); } catch { /* sin portapapeles */ }
    ta.remove(); toast(bien ? ok : 'No se pudo copiar. Selecciona el texto del recibo y cópialo a mano.');
  }
}

/** Opciones de un <select> a partir de una lista [{id, nombre}]. */
export const opciones = (lista, sel, etiqueta = x => x.nombre, vacioTxt = 'Elige…') =>
  `<option value="">${vacioTxt}</option>${lista.map(x => `<option value="${x.id}"${String(x.id) === String(sel) ? ' selected' : ''}>${esc(etiqueta(x))}</option>`).join('')}`;

/** Lee un formulario como objeto plano. */
export const datosForm = f => Object.fromEntries(new FormData(f));

const ICO = {
  home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>',
  box: '<path d="M3 7l9-4 9 4-9 4-9-4z"/><path d="M3 7v10l9 4 9-4V7M12 11v10"/>',
  truck: '<path d="M3 6h11v10H3zM14 9h4l3 3v4h-7"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.3-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5c2 .6 3.2 2.4 3.5 5.5"/>',
  warehouse: '<path d="M3 9l9-5 9 5v11H3z"/><path d="M7 20v-7h10v7M7 16h10"/>',
  cart: '<circle cx="9" cy="20" r="1.5"/><circle cx="17" cy="20" r="1.5"/><path d="M3 4h2.5l2.2 11h10.6L21 8H6.3"/>',
  bike: '<circle cx="5.5" cy="17" r="3.5"/><circle cx="18.5" cy="17" r="3.5"/><path d="M5.5 17l4-8h6l3 8M9 9l3.5 8h6M14 5h3"/>',
  receipt: '<path d="M6 2h12v20l-3-2-3 2-3-2-3 2z"/><path d="M9 7h6M9 11h6M9 15h3"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  shield: '<path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
  punto: '<circle cx="12" cy="12" r="2.5"/>',
};
export const ico = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICO[k] || ICO.punto}</svg>`;
