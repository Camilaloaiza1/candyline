/*
 * vistas/reportes.js — Reportes de ventas y de domiciliarios (cursores de pkg_reportes).
 *
 * Uso: app.js llama vVentas / vDomiciliarios. Las columnas se pintan tal como las devuelve
 *   el cursor (tablaDinamica), así un cambio en el reporte de la base no rompe la pantalla.
 *   Desde 1.4: encabezados legibles (etiquetaColumna de flujo.js), las columnas útiles primero
 *   (ORDEN) y la fase/entrega en palabras; una columna nueva del cursor aparece al final.
 */
import { cab, kpi, m, tablaDinamica, cargando, datosForm, hoy, primeroDeMes, faseBadge } from '../util.js';
import { api, mostrarError } from '../api.js';
import { etiquetaColumna } from '../flujo.js';

const DINERO = ['subtotal', 'descuento', 'precio_extra', 'valor_domicilio', 'total', 'total_pagado', 'saldo',
  'valor_recaudar', 'valor_a_pagar', 'pago_domiciliario', 'efectivo_recaudado', 'valor_domicilios', 'total_ventas'];
const ORDEN = {
  '/reportes/ventas': ['codigo', 'fecha_pedido', 'cliente', 'total', 'saldo', 'fase', 'tipo_entrega', 'vendedor', 'domiciliario'],
  '/reportes/domiciliarios': ['domiciliario', 'zona', 'entregas_realizadas', 'valor_a_pagar', 'valor_domicilios', 'efectivo_recaudado'],
};
const FORMATO = { fase: faseBadge, tipo_entrega: x => (x === 'DOMICILIO' ? 'Domicilio' : 'En tienda') };
const suma = (filas, k) => filas.reduce((s, f) => s + (Number(f[k]) || 0), 0);

function pantalla(main, { titulo, desc, ruta, extra = '', resumen }) {
  main.innerHTML = `${cab(titulo, desc)}
  <form class="toolbar" id="f-rep">
    <label class="rango">Desde <input type="date" name="desde" value="${primeroDeMes()}" required></label>
    <label class="rango">Hasta <input type="date" name="hasta" value="${hoy()}" required></label>
    ${extra}<button class="btn sm">Generar</button></form>
  <div id="rep">${cargando()}</div>`;
  const cargar = async f => {
    try {
      const filas = await api.get(`${ruta}?${new URLSearchParams(f)}`);
      main.querySelector('#rep').innerHTML = `<p class="rango-t">${f.desde} a ${f.hasta} · ${filas.length} fila${filas.length === 1 ? '' : 's'}</p>
        ${resumen(filas)}${tablaDinamica(filas, { dinero: DINERO, orden: ORDEN[ruta], etiqueta: etiquetaColumna, formato: FORMATO,
          vacioT: 'No hay movimientos entre esas fechas.', vacioS: 'Prueba con un rango más amplio.' })}`;
    } catch (e) { main.querySelector('#rep').innerHTML = ''; mostrarError(e); }
  };
  const form = main.querySelector('#f-rep');
  form.onsubmit = ev => { ev.preventDefault(); cargar(datosForm(ev.target)); };
  cargar(datosForm(form));
}

export function vVentas(main) {
  pantalla(main, {
    titulo: 'Reporte de ventas', desc: 'Pedidos del periodo (sin los cancelados), con lo vendido y lo que falta por cobrar.',
    ruta: '/reportes/ventas',
    resumen: f => `<div class="kpis">${kpi('Pedidos', f.length, '', 'limon')}${kpi('Vendido', m(suma(f, 'total')), '', 'chicle')}${kpi('Por cobrar', m(suma(f, 'saldo')), '', 'lila')}</div>`,
  });
}

export function vDomiciliarios(main) {
  pantalla(main, {
    titulo: 'Reporte de domiciliarios', desc: 'Entregas de cada domiciliario (o zona), lo que se le debe pagar y el efectivo que recibió.',
    ruta: '/reportes/domiciliarios',
    extra: '<select name="agrupar" aria-label="Agrupar por"><option value="DOMICILIARIO">Por domiciliario</option><option value="ZONA">Por zona</option></select>',
    resumen: f => (f.length ? `<div class="kpis">${kpi('Entregas', suma(f, 'entregas_realizadas'), '', 'limon')}${kpi('Efectivo recibido', m(suma(f, 'efectivo_recaudado')), '', 'menta')}</div>` : ''),
  });
}
