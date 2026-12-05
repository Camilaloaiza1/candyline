/*
 * vistas/trazabilidad.js — Pantallas de trazabilidad: Auditoría (cambios) y Excepciones (errores).
 *
 * Uso: app.js llama vAuditoria(main) y vExcepciones(main, ctx, pestaña). '/errores' abre
 *   Excepciones en la pestaña 'catalogo'.
 * Notas:
 *  - Auditoría: AUDITORIAS paginada (50), filtros, detalle con datos_anteriores vs datos_nuevos
 *    resaltando los campos que cambiaron, y panel con el log plano del día.
 *  - Excepciones / Ocurridas: BITACORA_EXCEPCIONES (se escribe con transacción autónoma, por eso
 *    queda aunque la operación haga ROLLBACK). Catálogo: tabla ERRORES; editar la descripción
 *    requiere CONFIG_GESTIONAR (si no, el catálogo es de solo lectura).
 */
import { esc, fFecha, cab, tabla, tabs, toast, modal, cerrarModal, cargando, opciones, datosForm, vacio, cap } from '../util.js';
import { api, mostrarError, htmlError, codigoOra } from '../api.js';

// Nombres legibles (1.4): la tabla y la acción se muestran en palabras; el filtro usa el valor real.
const TABLAS = { CATEGORIAS: 'Categorías', ENTREGAS_DOMICILIO: 'Entregas a domicilio', ERRORES: 'Mensajes de error', MENUS: 'Menú',
  METODOS_PAGO: 'Métodos de pago', PERFIL_PERMISOS: 'Permisos de los perfiles', PRODUCTOS_PROVEEDORES: 'Proveedores de productos',
  PEDIDOS_PRODUCTOS: 'Productos de pedidos', UNIDADES_MEDIDA: 'Unidades de medida', ZONAS_DOMICILIO: 'Zonas de domicilio' };
const tablaLegible = t => TABLAS[t] || cap(String(t ?? '').replace(/_/g, ' '));
const ACCIONES = { INSERT: 'Creó', UPDATE: 'Modificó', DELETE: 'Eliminó' };
const accionLegible = a => ACCIONES[a] || a;

const qs = f => new URLSearchParams(Object.entries(f).filter(([, v]) => v !== '' && v != null)).toString();

function paginacion(r) {
  const paginas = Math.max(1, Math.ceil(r.total / r.por_pagina));
  return `<div class="paginacion"><span>${r.total} registro${r.total === 1 ? '' : 's'} · página ${r.pagina} de ${paginas}</span>
    <button class="btn sm ghost" data-a="pag" data-p="${r.pagina - 1}"${r.pagina <= 1 ? ' disabled' : ''}>← Anterior</button>
    <button class="btn sm ghost" data-a="pag" data-p="${r.pagina + 1}"${r.pagina >= paginas ? ' disabled' : ''}>Siguiente →</button></div>`;
}

/* ================= Auditoría ================= */
export async function vAuditoria(main) {
  main.innerHTML = cargando();
  const fil = await api.get('/auditoria/filtros');
  const f = { desde: '', hasta: '', tabla: '', accion: '', usuario: '', pagina: 1 };
  main.innerHTML = `${cab('Auditoría', 'Quién creó, modificó o eliminó qué, y cuándo. Toca una fila para ver los datos de antes y de después.')}
  <form class="toolbar" id="f-aud">
    <label class="rango">Desde <input type="date" name="desde"></label>
    <label class="rango">Hasta <input type="date" name="hasta"></label>
    <select name="tabla" aria-label="Tabla"><option value="">Todas las tablas</option>${fil.tablas.map(t => `<option value="${esc(t)}">${esc(tablaLegible(t))}</option>`).join('')}</select>
    <select name="accion" aria-label="Acción"><option value="">Todas las acciones</option><option value="INSERT">Creó</option><option value="UPDATE">Modificó</option><option value="DELETE">Eliminó</option></select>
    <select name="usuario" aria-label="Usuario">${opciones(fil.usuarios, '', u => u.nombre, 'Todos los usuarios')}</select>
    <button class="btn sm">Filtrar</button></form>
  <div id="aud">${cargando()}</div>
  <section class="card" style="margin-top:18px"><h2>Archivo de registro del servidor</h2><div id="log">${cargando()}</div></section>`;

  const cargar = async () => {
    try {
      const r = await api.get('/auditoria?' + qs(f));
      main.querySelector('#aud').innerHTML = tabla([
        { l: 'Fecha', v: a => fFecha(a.fecha_cre) },
        { l: 'Acción', v: a => `<span class="chip">${esc(accionLegible(a.accion))}</span>` },
        { l: 'Qué', v: a => `<b>${esc(tablaLegible(a.tabla_afectada))}</b>` },
        { l: 'Registro', n: 1, v: a => esc(a.registro_id ?? '—') },
        { l: 'Usuario', v: a => esc(a.usuario || (a.usuario_id ? `#${a.usuario_id}` : 'sin sesión')) },
        { l: 'IP', v: a => `<span class="mono">${esc(a.direccion_ip || '—')}</span>` },
      ], r.filas, { fila: a => `class="fila-click" data-a="ver" data-id="${a.id}" tabindex="0"`, vacioT: 'Ningún cambio coincide con esos filtros.', vacioS: 'Amplía las fechas o quita algún filtro.' }) + paginacion(r);
    } catch (e) { mostrarError(e); }
  };
  const cargarLog = async () => {
    try {
      const l = await api.get('/auditoria/log');
      main.querySelector('#log').innerHTML = `<div class="aviso info">Copia de cada cambio en un archivo del servidor. Si una operación se deshace, el cambio desaparece de la tabla de arriba
        pero su línea se queda aquí: por eso el archivo puede mostrar cambios que la tabla ya no tiene.</div>
        ${l.archivo ? `<p class="rango-t">${esc(l.archivo)}${l.esDelDia ? ' (hoy)' : ' (no hay archivo de hoy: es el más reciente)'} · ${l.total} líneas · se muestran las últimas ${l.lineas.length}</p>
        <div class="log-plano">${l.lineas.map(x => esc([x.fecha, x.accion, x.tabla, x.registro_id, x.correo || '—', x.usuario_bd].join(' | '))).join('\n')}</div>`
        : vacio('No hay archivo de registro.', 'El administrador del servidor debe revisar la carpeta de registros (RUTA_LOG).')}`;
    } catch (e) { mostrarError(e); }
  };

  main.querySelector('#f-aud').onsubmit = ev => { ev.preventDefault(); Object.assign(f, datosForm(ev.target), { pagina: 1 }); cargar(); };
  main.onclick = async e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    if (b.dataset.a === 'pag') { f.pagina = +b.dataset.p; cargar(); }
    if (b.dataset.a === 'ver') {
      try { verAuditoria(await api.get(`/auditoria/${b.dataset.id}`)); } catch (err) { mostrarError(err); }
    }
  };
  cargar();
  cargarLog();
}

const parse = s => { if (!s) return null; try { return JSON.parse(s); } catch { return { texto: s }; } };
const valor = v => (v === null || v === undefined ? '<span class="muted">null</span>' : esc(typeof v === 'object' ? JSON.stringify(v) : v));

function verAuditoria(a) {
  const antes = parse(a.datos_anteriores), despues = parse(a.datos_nuevos);
  const claves = [...new Set([...Object.keys(antes || {}), ...Object.keys(despues || {})])];
  const cambio = k => antes && despues && JSON.stringify(antes[k]) !== JSON.stringify(despues[k]);
  const lado = (obj, titulo) => `<div><h3>${titulo}</h3>${obj ? `<dl>${claves.map(k =>
    `<div class="${cambio(k) ? 'cambio' : ''}"><dt>${esc(k)}</dt><dd>${valor(obj[k])}</dd></div>`).join('')}</dl>` : vacio('—', a.accion === 'INSERT' ? 'No existía antes.' : 'Se eliminó.')}</div>`;
  const n = claves.filter(cambio).length;
  modal(`${esc(accionLegible(a.accion))} en ${esc(tablaLegible(a.tabla_afectada))} · registro ${esc(a.registro_id ?? '—')}`, `
    <p class="ayuda" style="margin-top:0">${fFecha(a.fecha_cre)} · ${esc(a.usuario || 'sin sesión')} · IP ${esc(a.direccion_ip || '—')}${a.descripcion ? ` · ${esc(a.descripcion)}` : ''}</p>
    ${a.accion === 'UPDATE' ? `<p class="aviso info">${n} campo${n === 1 ? '' : 's'} cambiaron (resaltados).</p>` : ''}
    <div class="diff">${lado(antes, 'Datos anteriores')}${lado(despues, 'Datos nuevos')}</div>`, 'lg');
}

/* ================= Excepciones ================= */
export async function vExcepciones(main, ctx, pestana = 'ocurridas') {
  const puedeEditar = ctx.tiene('CONFIG_GESTIONAR');
  const puedeOcurridas = ctx.tiene('USUARIOS_GESTIONAR');
  if (!puedeOcurridas) pestana = 'catalogo';
  main.innerHTML = `${cab('Excepciones', 'Operaciones que la base rechazó, y el mensaje que ve el usuario en cada caso.')}
    ${puedeOcurridas ? tabs('exc', [['ocurridas', 'Ocurridas'], ['catalogo', 'Catálogo de mensajes']], pestana) : ''}
    <div id="exc">${cargando()}</div>`;
  main.onclick = e => {
    const b = e.target.closest('[data-a="tab"]');
    if (b) vExcepciones(main, ctx, b.dataset.v);
  };
  const cont = main.querySelector('#exc');
  if (pestana === 'catalogo') return catalogo(cont, puedeEditar);
  return ocurridas(cont);
}

async function ocurridas(cont) {
  const fil = await api.get('/excepciones/filtros');
  const f = { desde: '', hasta: '', codigo: '', modulo: '', usuario: '', pagina: 1 };
  cont.innerHTML = `<div class="aviso info">Cada vez que la base rechaza una operación (por ejemplo, vender sin existencia) queda anotado aquí,
    aunque la operación no se haya guardado. Sirve para ver qué errores se repiten y a quién le pasan.</div>
  <form class="toolbar" id="f-exc">
    <label class="rango">Desde <input type="date" name="desde"></label>
    <label class="rango">Hasta <input type="date" name="hasta"></label>
    <input name="codigo" type="number" placeholder="Código (-20014)" aria-label="Código" style="width:150px">
    <select name="modulo" aria-label="Módulo"><option value="">Todos los módulos</option>${fil.modulos.map(x => `<option>${esc(x)}</option>`).join('')}</select>
    <select name="usuario" aria-label="Usuario">${opciones(fil.usuarios, '', u => u.nombre, 'Todos los usuarios')}</select>
    <button class="btn sm">Filtrar</button></form>
  <div id="frecuentes"></div><div id="lista">${cargando()}</div>`;
  const cargar = async () => {
    try {
      const r = await api.get('/excepciones?' + qs(f));
      cont.querySelector('#frecuentes').innerHTML = r.por_codigo.length ? `<p class="rango-t">Las más frecuentes (toca una para filtrar)</p><div class="chips">${r.por_codigo.map(c =>
        `<button class="chip btn-chip${String(f.codigo) === String(c.codigo) ? ' on' : ''}" data-a="cod" data-c="${c.codigo}">${codigoOra(c.codigo)} ${esc(c.nombre || '')}<b>×${c.veces}</b></button>`).join('')}</div>` : '';
      cont.querySelector('#lista').innerHTML = tabla([
        { l: 'Fecha', v: x => fFecha(x.fecha_cre) },
        { l: 'Código', v: x => `<span class="ora">${codigoOra(x.codigo)}</span>` },
        { l: 'Mensaje', v: x => esc(x.mensaje) },
        { l: 'Módulo', v: x => esc(x.modulo || '—') },
        { l: 'Usuario', v: x => esc(x.usuario || x.correo || 'sin sesión') },
      ], r.filas, { fila: x => `class="fila-click" data-a="ver" data-id="${x.id}" tabindex="0"`, vacioT: 'No hay errores con esos filtros.', vacioS: 'Amplía las fechas o quita algún filtro.' }) + paginacion(r);
    } catch (e) { mostrarError(e); }
  };
  cont.querySelector('#f-exc').onsubmit = ev => { ev.preventDefault(); Object.assign(f, datosForm(ev.target), { pagina: 1 }); cargar(); };
  cont.onclick = async e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    if (b.dataset.a === 'pag') { f.pagina = +b.dataset.p; cargar(); }
    if (b.dataset.a === 'cod') {
      f.codigo = String(f.codigo) === b.dataset.c ? '' : b.dataset.c; f.pagina = 1;
      cont.querySelector('[name=codigo]').value = f.codigo; cargar();
    }
    if (b.dataset.a === 'ver') {
      try {
        const x = await api.get(`/excepciones/${b.dataset.id}`);
        modal(`<span class="ora">${codigoOra(x.codigo)}</span> ${esc(x.nombre || '')}`, `
          <p><b>${esc(x.mensaje)}</b></p>
          <p class="ayuda">${fFecha(x.fecha_cre)} · ${esc(x.usuario || x.correo || 'sin sesión')} · módulo ${esc(x.modulo || '—')}</p>
          <h3 style="margin:14px 0 6px;font-size:14px">Detalle técnico (para soporte)</h3>
          <div class="pila">${esc(x.pila || '—')}</div>`, 'lg');
      } catch (err) { mostrarError(err); }
    }
  };
  cargar();
}

async function catalogo(cont, puedeEditar) {
  const errores = await api.get('/errores');
  cont.innerHTML = `<div class="aviso info">Los mensajes viven en la tabla ERRORES: cambiar la descripción cambia lo que ve el usuario
    sin recompilar nada. <b>{1}</b>…<b>{4}</b> son los datos que completa la base.${puedeEditar ? '' : ' Para editar se necesita el permiso CONFIG_GESTIONAR.'}</div>
  <div class="toolbar"><input type="search" class="search" id="q-err" placeholder="Buscar por código, nombre o texto…" aria-label="Buscar mensaje"></div>
  <div id="cat"></div>`;
  const pintar = q => {
    const lista = errores.filter(x => !q || `${x.codigo} ${x.nombre} ${x.descripcion} ${x.modulo}`.toLowerCase().includes(q));
    cont.querySelector('#cat').innerHTML = tabla([
      { l: 'Código', v: x => `<span class="ora">${codigoOra(x.codigo)}</span>` },
      { l: 'Nombre', v: x => `<b class="mono">${esc(x.nombre)}</b>` },
      { l: 'Tipo', v: x => `<span class="chip">${esc(x.tipo)}</span>` },
      { l: 'Módulo', v: x => esc(x.modulo || '—') },
      { l: 'Descripción', v: x => esc(x.descripcion) },
      ...(puedeEditar ? [{ l: '', n: 1, v: x => `<button class="btn sm ghost" data-a="editar" data-c="${x.codigo}">Editar</button>` }] : []),
    ], lista, { vacioT: 'Ningún mensaje coincide.', vacioS: 'Prueba con otra palabra o código.' });
  };
  pintar('');
  cont.querySelector('#q-err').oninput = e => pintar(e.target.value.toLowerCase().trim());
  cont.onclick = e => {
    const b = e.target.closest('[data-a="editar"]'); if (!b) return;
    const x = errores.find(y => String(y.codigo) === b.dataset.c);
    const body = modal(`Editar mensaje ${codigoOra(x.codigo)}`, `<form class="form-col" id="f-err">
      <p class="ayuda" style="margin:0"><b class="mono">${esc(x.nombre)}</b> · ${esc(x.tipo)} · ${esc(x.modulo || '')}</p>
      <div class="field"><label for="e-d">Descripción</label><textarea id="e-d" name="descripcion" rows="4" maxlength="500" required>${esc(x.descripcion)}</textarea>
        <small>Use {1}, {2}, {3}, {4} donde la base pone los datos. El cambio queda en Auditoría.</small></div>
      <p class="error" id="e-err" role="alert"></p>
      <div class="modal-actions"><button type="button" class="btn ghost" data-a="cerrar">Cancelar</button><button class="btn">Guardar mensaje</button></div></form>`, 'sm');
    body.querySelector('#f-err').onsubmit = async ev => {
      ev.preventDefault();
      const { descripcion } = datosForm(ev.target);
      try {
        await api.put(`/errores/${x.codigo}`, { descripcion });
        x.descripcion = descripcion.trim();
        cerrarModal(); pintar(cont.querySelector('#q-err').value.toLowerCase().trim());
        toast(`Mensaje ${codigoOra(x.codigo)} actualizado.`);
      } catch (err) { body.querySelector('#e-err').innerHTML = htmlError(err); }
    };
  };
}
