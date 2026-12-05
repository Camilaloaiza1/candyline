/*
 * vistas/objetos.js — Pantalla "Capa de objetos": las consultas 5.1–5.6 de la demo de
 * socialización, cada una con su SQL (el mismo que ejecuta el servidor) y su resultado.
 *
 * Uso: app.js llama vObjetos(main). Datos: GET /api/objetos.
 * Notas: la 5.6 se destaca porque es una verificación: debe dar 0 diferencias.
 */
import { esc, cab, tablaDinamica, cargando } from '../util.js';
import { api } from '../api.js';

const PALABRAS = /\b(SELECT|FROM|WHERE|JOIN|ON|ORDER BY|UNION ALL|AS|AND|OR|TABLE|COUNT|REFTOHEX|ROWNUM)\b/g;
const resaltar = sql => esc(sql).replace(PALABRAS, '<span class="kw">$1</span>');

export async function vObjetos(main) {
  main.innerHTML = cargando();
  const consultas = await api.get('/objetos');
  main.innerHTML = `${cab('Capa de objetos', 'La base es relacional con una capa de tipos de objeto encima (vistas OV_*): REF que se navegan con punto, colecciones anidadas, herencia y métodos. Cada consulta se ejecuta en vivo.')}
  ${consultas.map(c => `<section class="card consulta">
    <h2><span class="num">${esc(c.id)}</span>${esc(c.titulo)}</h2>
    <p>${esc(c.explicacion)}</p>
    <div class="sql">${resaltar(c.sql)}</div>
    ${c.id === '5.6'
      ? `<p class="resultado-ok">${esc(c.filas[0]?.diferencias)} diferencias</p>`
      : tablaDinamica(c.filas, { dinero: ['subtotal', 'total', 'saldo', 'precio_unitario'] })}
  </section>`).join('')}`;
}
