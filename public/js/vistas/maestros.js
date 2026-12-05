/*
 * vistas/maestros.js — Pantalla genérica de datos maestros: lista con búsqueda, crear, editar,
 * desactivar y reactivar (iteración 1.2).
 *
 * Uso (app.js):  '/categorias': maestros.vista('categorias'),
 *                '/productos':  maestros.vista('productos', { columnas: [...] })
 *   El formulario se arma con GET /api/maestros/:nombre/definicion (etiquetas, tipos, máximos y
 *   obligatorios vienen del servidor: una sola fuente). `columnas` permite una tabla a medida.
 * Notas: "quitar" = desactivar (ACTIVO = 0), nunca se borra. Los inactivos se ocultan salvo que
 *   se marque "Ver inactivos". En los select solo se ofrecen opciones activas (más la actual).
 *   La definición manda: soloEditar (sin "Nuevo": menú), sinActivo (sin desactivar: roles),
 *   soloAlCrear (campo bloqueado al editar: nombre del perfil), agrupar (permisos por módulo),
 *   precios (1.5: último precio pagado a cada proveedor junto a su casilla, solo lectura).
 *   `preparar(lista)` reordena antes de pintar (árbol del menú).
 *   nuevoRegistro(nombre, despues) abre el alta desde otra pantalla (1.4: cliente nuevo
 *   sin salir de Nuevo pedido).
 */
import { esc, m, cab, tabla, toast, modal, cerrarModal, confirmar, cargando } from '../util.js';
import { api, mostrarError, htmlError } from '../api.js';

const estadoChip = r => (r.activo === 0 ? '<span class="chip inactivo">Inactivo</span>' : '');

/** Columnas por defecto: los campos simples de la definición (los ref muestran su texto). */
function columnasPorDefecto(def) {
  return def.campos.filter(c => c.tipo !== 'refs').slice(0, 5).map((c, i) => ({
    l: c.etiqueta,
    n: c.dinero || c.tipo === 'entero' ? 1 : 0,
    v: r => {
      const val = c.tipo === 'ref' ? r[c.texto] : r[c.nombre];
      const txt = val === null || val === undefined || val === '' ? '<span class="muted">—</span>' : c.dinero ? m(val) : esc(val);
      return i === 0 ? `<b>${txt}</b> ${estadoChip(r)}` : txt;
    },
  }));
}

async function cargarOpciones(def) {
  const fuentes = [...new Set(def.campos.filter(c => c.fuente).map(c => c.fuente))];
  const listas = await Promise.all(fuentes.map(f => api.get(f)));
  return Object.fromEntries(fuentes.map((f, i) => [f, listas[i]]));
}

function campoHTML(c, valor, opciones, edicion, registro) {
  const req = c.requerido ? ' required' : '';
  const lab = `<label for="mf-${c.nombre}">${esc(c.etiqueta)}${c.requerido ? ' <i>*</i>' : ''}</label>`;
  const v = valor ?? '';
  if (edicion && c.soloAlCrear) {
    return `<div class="field">${lab}<input id="mf-${c.nombre}" value="${esc(v)}" disabled><small>No se cambia después de crear.</small></div>`;
  }
  if (c.tipo === 'opcion') {
    return `<div class="field">${lab}<select id="mf-${c.nombre}" name="${c.nombre}"${req}>
      <option value="">(ninguno)</option>${c.opciones.map(o => `<option${o === v ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select></div>`;
  }
  if (c.tipo === 'refs' && c.agrupar) {
    const marcados = new Set(String(v).split(',').filter(Boolean));
    const grupos = new Map();
    for (const o of opciones[c.fuente] || []) {
      const g = o[c.agrupar] || 'Otros';
      grupos.set(g, [...(grupos.get(g) || []), o]);
    }
    return `<fieldset class="field full refs agrupado"><legend>${esc(c.etiqueta)}</legend>
      ${[...grupos].map(([g, lista]) => `<div class="grupo-refs"><h4>${esc(g)}</h4>${lista.map(o =>
        `<label class="check" title="${esc(o.descripcion || '')}"><input type="checkbox" name="${c.nombre}" value="${o.id}"${marcados.has(String(o.id)) ? ' checked' : ''}>
          <span>${esc(o.nombre)}${o.codigo ? `<small class="mono">${esc(o.codigo)}</small>` : ''}</span></label>`).join('')}</div>`).join('')}</fieldset>`;
  }
  if (c.tipo === 'ref') {
    const lista = (opciones[c.fuente] || []).filter(o => o.activo !== 0 || String(o.id) === String(v));
    return `<div class="field">${lab}<select id="mf-${c.nombre}" name="${c.nombre}"${req}>
      <option value="">${c.requerido ? 'Elige…' : '(ninguna)'}</option>
      ${lista.map(o => `<option value="${o.id}"${String(o.id) === String(v) ? ' selected' : ''}>${esc(o.nombre)}</option>`).join('')}</select></div>`;
  }
  if (c.tipo === 'refs') {
    const marcados = new Set(String(v).split(',').filter(Boolean));
    const lista = opciones[c.fuente] || [];
    // c.precios (1.5): último precio pagado por relación, solo lectura (lo actualiza cada compra).
    const precios = new Map((c.precios ? registro?.[c.precios] || [] : []).map(x => [String(x.id), x.precio]));
    const precio = o => (!c.precios || !precios.has(String(o.id)) ? ''
      : ` <small class="muted">${precios.get(String(o.id)) === null ? 'sin compras aún' : `último ${m(precios.get(String(o.id)))}`}</small>`);
    return `<fieldset class="field full refs"><legend>${esc(c.etiqueta)}</legend>
      ${lista.length ? lista.map(o => `<label class="check"><input type="checkbox" name="${c.nombre}" value="${o.id}"${marcados.has(String(o.id)) ? ' checked' : ''}> ${esc(o.nombre)}${precio(o)}</label>`).join('')
        : '<small>No hay registros activos para elegir.</small>'}
      ${c.precios ? '<small>El precio de cada proveedor es el de la última compra; se actualiza solo al registrar compras.</small>' : ''}</fieldset>`;
  }
  const tipo = c.tipo === 'correo' ? 'email' : c.tipo === 'numero' || c.tipo === 'entero' ? 'number' : 'text';
  const extra = tipo === 'number' ? ` min="${c.min ?? ''}" step="${c.tipo === 'entero' ? 1 : 'any'}" inputmode="${c.tipo === 'entero' ? 'numeric' : 'decimal'}"`
    : c.max ? ` maxlength="${c.max}"` : '';
  const ancho = c.max > 100 ? ' full' : '';
  return `<div class="field${ancho}">${lab}<input id="mf-${c.nombre}" name="${c.nombre}" type="${tipo}" value="${esc(v)}"${extra}${req}></div>`;
}

function leerFormulario(form, def) {
  const fd = new FormData(form);
  return Object.fromEntries(def.campos.map(c => [c.nombre, c.tipo === 'refs' ? fd.getAll(c.nombre) : fd.get(c.nombre)]));
}
const conPermisos = def => def.campos.some(c => c.agrupar);

function abrirFormulario(nombre, def, opciones, registro, despues) {
  const titulo = registro ? `Editar ${def.singular}` : `Nuevo ${def.singular}`;
  const body = modal(titulo, `<form class="form" id="f-maestro" novalidate>
    ${def.campos.map(c => campoHTML(c, registro?.[c.nombre], opciones, !!registro, registro)).join('')}
    ${nombre === 'productos' && !registro ? '<p class="ayuda full">El producto nace con existencia 0. Para cargar unidades registre una compra o un ajuste.</p>' : ''}
    <p class="error full" id="mf-err" role="alert"></p>
    <div class="modal-actions"><button type="button" class="btn ghost" data-a="cerrar">Cancelar</button>
      <button class="btn">${registro ? 'Guardar cambios' : `Crear ${def.singular}`}</button></div></form>`, nombre === 'productos' || conPermisos(def) ? 'lg' : 'sm');
  const form = body.querySelector('#f-maestro');
  form.onsubmit = async ev => {
    ev.preventDefault();
    if (!form.checkValidity()) { form.reportValidity(); return; }
    const boton = form.querySelector('.modal-actions .btn:not(.ghost)');
    boton.disabled = true;
    try {
      const datos = leerFormulario(form, def);
      const r = registro ? await api.put(`/maestros/${nombre}/${registro.id}`, datos)
        : await api.post(`/maestros/${nombre}`, datos);
      cerrarModal();
      toast(registro ? `${cap1(def.singular)} actualizado.` : `${cap1(def.singular)} creado.`);
      despues(r);
    } catch (e) {
      body.querySelector('#mf-err').innerHTML = htmlError(e);
      boton.disabled = false;
    }
  };
}

const cap1 = s => s.charAt(0).toUpperCase() + s.slice(1);

/** Abre el formulario de alta de un maestro desde otra pantalla; despues({ id }) al crear. */
export async function nuevoRegistro(nombre, despues) {
  try {
    const def = await api.get(`/maestros/${nombre}/definicion`);
    abrirFormulario(nombre, def, await cargarOpciones(def), null, despues);
  } catch (e) { mostrarError(e); }
}

/** Devuelve la función de vista para el router: (main, ctx) => … */
export const vista = (nombre, { columnas, preparar = l => l } = {}) => async main => {
  main.innerHTML = cargando();
  const def = await api.get(`/maestros/${nombre}/definicion`);
  let lista = [];
  let verInactivos = false;
  let q = '';
  let opcionesCache = null;

  main.innerHTML = `${cab(def.titulo, def.descripcion, def.soloEditar ? '' : `<button class="btn" data-a="nuevo">+ Nuevo ${esc(def.singular)}</button>`)}
    <div class="toolbar">
      <input type="search" class="search" id="m-q" placeholder="Buscar ${esc(def.titulo.toLowerCase())}…" aria-label="Buscar">
      <label class="check" style="margin:0"><input type="checkbox" id="m-inac"> Ver inactivos</label>
      <span class="muted" id="m-cuenta"></span>
    </div>
    <div id="m-lista">${cargando()}</div>`;

  const cols = [...(columnas || columnasPorDefecto(def)), {
    l: '', n: 1, v: r => `<span class="acciones-fila">
      <button class="btn sm ghost" data-a="editar" data-id="${r.id}">Editar</button>
      ${def.sinActivo ? '' : r.activo === 0 ? `<button class="btn sm ghost" data-a="activar" data-id="${r.id}">Reactivar</button>`
        : `<button class="btn sm ghost danger" data-a="desactivar" data-id="${r.id}">Desactivar</button>`}</span>`,
  }];

  const pintar = () => {
    const visibles = lista.filter(r => (verInactivos || r.activo !== 0)
      && (!q || Object.values(r).some(v => String(v ?? '').toLowerCase().includes(q))));
    const inactivos = lista.filter(r => r.activo === 0).length;
    main.querySelector('#m-cuenta').textContent = `${visibles.length} de ${lista.length}${inactivos ? ` · ${inactivos} inactivo${inactivos === 1 ? '' : 's'}` : ''}`;
    main.querySelector('#m-lista').innerHTML = tabla(cols, visibles, {
      fila: r => (r.activo === 0 ? 'class="fila-inactiva"' : ''),
      vacioT: q ? 'Nada coincide con la búsqueda.' : `Todavía no hay ${def.titulo.toLowerCase()}.`,
      vacioS: q ? '' : `Use “+ Nuevo ${def.singular}” para crear el primero.`,
    });
  };
  const recargar = async () => {
    try { lista = preparar(await api.get(`/maestros/${nombre}`)); pintar(); } catch (e) { mostrarError(e); }
  };
  const conOpciones = async () => (opcionesCache ??= await cargarOpciones(def));

  main.querySelector('#m-q').oninput = e => { q = e.target.value.toLowerCase().trim(); pintar(); };
  main.querySelector('#m-inac').onchange = e => { verInactivos = e.target.checked; pintar(); };
  main.onclick = async e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const reg = lista.find(r => String(r.id) === b.dataset.id);
    try {
      if (b.dataset.a === 'nuevo') abrirFormulario(nombre, def, await conOpciones(), null, recargar);
      if (b.dataset.a === 'editar') { opcionesCache = null; abrirFormulario(nombre, def, await conOpciones(), reg, recargar); }
      if (b.dataset.a === 'desactivar') {
        confirmar(`¿Desactivar <b>${esc(reg.nombre ?? reg.codigo)}</b>? Dejará de aparecer en las listas, pero se conserva en el historial y se puede reactivar.`,
          async () => { try { await api.put(`/maestros/${nombre}/${reg.id}/activo`, { activo: 0 }); toast('Desactivado.'); recargar(); } catch (err) { mostrarError(err); } },
          'Sí, desactivar');
      }
      if (b.dataset.a === 'activar') {
        await api.put(`/maestros/${nombre}/${reg.id}/activo`, { activo: 1 }); toast('Reactivado.'); recargar();
      }
    } catch (err) { mostrarError(err); }
  };
  recargar();
};
