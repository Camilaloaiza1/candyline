/*
 * vistas/seguridad.js — Pantallas de seguridad (iteración 1.3): Usuarios, Perfiles y permisos
 * (con la pestaña Roles), Menú, y el diálogo "Cambiar mi clave".
 *
 * Uso (app.js):  '/usuarios': vUsuarios, '/perfiles': vPerfiles, '/menus': vMenus;
 *                cambiarMiClave() desde el botón del pie del menú lateral.
 * Notas:
 *  - Usuarios se escriben por PKG_USUARIOS (la base valida correo único, rol, autodesactivación…).
 *    La clave se teclea aquí y viaja al servidor, que la convierte en hash bcrypt.
 *  - Perfiles, roles y menú usan la pantalla genérica de maestros.js.
 */
import { esc, fFecha, cab, tabla, tabs, toast, modal, cerrarModal, confirmar, cargando, ico } from '../util.js';
import { api, mostrarError, htmlError } from '../api.js';
import { vista } from './maestros.js';

/* ================= Usuarios ================= */
const campoClave = (id, etiqueta, ayuda) => `<div class="field"><label for="${id}">${etiqueta} <i>*</i></label>
  <input id="${id}" name="${id}" type="password" minlength="8" maxlength="72" autocomplete="new-password" required>
  <small>${ayuda}</small></div>`;

function formUsuario(roles, u, despues) {
  const body = modal(u ? 'Editar usuario' : 'Nuevo usuario', `<form class="form" id="f-usu">
    <div class="field"><label for="u-nombre">Nombre <i>*</i></label><input id="u-nombre" name="nombre" maxlength="100" required value="${esc(u?.nombre ?? '')}"></div>
    <div class="field"><label for="u-apellido">Apellido <i>*</i></label><input id="u-apellido" name="apellido" maxlength="100" required value="${esc(u?.apellido ?? '')}"></div>
    <div class="field"><label for="u-correo">Correo (para entrar) <i>*</i></label><input id="u-correo" name="correo" type="email" maxlength="150" required value="${esc(u?.correo ?? '')}"></div>
    <div class="field"><label for="u-tel">Teléfono</label><input id="u-tel" name="telefono" maxlength="50" value="${esc(u?.telefono ?? '')}"></div>
    <div class="field full"><label for="u-rol">Rol <i>*</i></label><select id="u-rol" name="rol_id" required>
      <option value="">Elige…</option>${roles.map(r => `<option value="${r.id}"${r.id === u?.rol_id ? ' selected' : ''}>${esc(r.nombre)} — perfil ${esc(r.perfil)}</option>`).join('')}</select>
      <small>El rol define el perfil y con él los permisos y el menú que verá.</small></div>
    ${u ? '' : campoClave('clave', 'Clave inicial', 'Mínimo 8 caracteres. Entréguela a la persona; podrá cambiarla con “Cambiar mi clave”.')}
    <p class="error full" id="u-err" role="alert"></p>
    <div class="modal-actions"><button type="button" class="btn ghost" data-a="cerrar">Cancelar</button><button class="btn">${u ? 'Guardar cambios' : 'Crear usuario'}</button></div></form>`, 'sm');
  const form = body.querySelector('#f-usu');
  form.onsubmit = async ev => {
    ev.preventDefault();
    if (!form.checkValidity()) return form.reportValidity();
    const d = Object.fromEntries(new FormData(form));
    try {
      if (u) await api.put(`/usuarios/${u.id}`, d); else await api.post('/usuarios', d);
      cerrarModal(); toast(u ? 'Usuario actualizado.' : 'Usuario creado.'); despues();
    } catch (e) { body.querySelector('#u-err').innerHTML = htmlError(e); }
  };
}

function formRestablecer(u) {
  const body = modal(`Restablecer clave de ${esc(u.nombre_completo)}`, `<form class="form-col" id="f-cla">
    ${campoClave('clave', 'Clave nueva', 'Mínimo 8 caracteres. La clave anterior deja de servir de inmediato.')}
    <p class="error" id="c-err" role="alert"></p>
    <div class="modal-actions"><button type="button" class="btn ghost" data-a="cerrar">Cancelar</button><button class="btn">Restablecer</button></div></form>`, 'sm');
  body.querySelector('#f-cla').onsubmit = async ev => {
    ev.preventDefault();
    if (!ev.target.checkValidity()) return ev.target.reportValidity();
    try { await api.put(`/usuarios/${u.id}/clave`, { clave: ev.target.clave.value }); cerrarModal(); toast('Clave restablecida.'); }
    catch (e) { body.querySelector('#c-err').innerHTML = htmlError(e); }
  };
}

export async function vUsuarios(main) {
  main.innerHTML = cargando();
  let lista = [];
  let roles = [];
  let verInactivos = false;
  main.innerHTML = `${cab('Usuarios', 'Quién entra a la aplicación y con qué rol. Las claves se guardan cifradas: nadie puede verlas, solo restablecerlas.', '<button class="btn" data-a="nuevo">+ Nuevo usuario</button>')}
    <div class="toolbar"><input type="search" class="search" id="u-q" placeholder="Buscar por nombre, correo o rol…" aria-label="Buscar usuario">
      <label class="check" style="margin:0"><input type="checkbox" id="u-inac"> Ver inactivos</label></div>
    <div id="u-lista">${cargando()}</div>`;
  let q = '';
  const pintar = () => {
    const vis = lista.filter(u => (verInactivos || u.activo !== 0)
      && (!q || `${u.nombre_completo} ${u.correo} ${u.rol} ${u.perfil}`.toLowerCase().includes(q)));
    main.querySelector('#u-lista').innerHTML = tabla([
      { l: 'Usuario', v: u => `<b>${esc(u.nombre_completo)}</b>${u.soy_yo ? ' <span class="chip">tú</span>' : ''}${u.activo === 0 ? ' <span class="chip inactivo">Inactivo</span>' : ''}<br><span class="muted">${esc(u.correo)}</span>` },
      { l: 'Rol / perfil', v: u => `${esc(u.rol)}<br><span class="muted">${esc(u.perfil)}</span>` },
      { l: 'Teléfono', v: u => esc(u.telefono || '—') },
      { l: 'Último acceso', v: u => (u.ultimo_acceso ? fFecha(u.ultimo_acceso) : '<span class="muted">nunca</span>') },
      { l: '', n: 1, v: u => `<span class="acciones-fila">
        <button class="btn sm ghost" data-a="editar" data-id="${u.id}">Editar</button>
        <button class="btn sm ghost" data-a="clave" data-id="${u.id}">Restablecer clave</button>
        ${u.soy_yo ? '' : u.activo === 0 ? `<button class="btn sm ghost" data-a="activar" data-id="${u.id}">Reactivar</button>`
          : `<button class="btn sm ghost danger" data-a="desactivar" data-id="${u.id}">Desactivar</button>`}</span>` },
    ], vis, { fila: u => (u.activo === 0 ? 'class="fila-inactiva"' : ''), vacioT: 'No hay usuarios con ese filtro.', vacioS: 'Borra la búsqueda o marca “Ver inactivos”.' });
  };
  const recargar = async () => {
    try { [lista, roles] = await Promise.all([api.get('/usuarios'), api.get('/maestros/roles')]); pintar(); } catch (e) { mostrarError(e); }
  };
  main.querySelector('#u-q').oninput = e => { q = e.target.value.toLowerCase().trim(); pintar(); };
  main.querySelector('#u-inac').onchange = e => { verInactivos = e.target.checked; pintar(); };
  main.onclick = async e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const u = lista.find(x => String(x.id) === b.dataset.id);
    if (b.dataset.a === 'nuevo') formUsuario(roles, null, recargar);
    if (b.dataset.a === 'editar') formUsuario(roles, u, recargar);
    if (b.dataset.a === 'clave') formRestablecer(u);
    if (b.dataset.a === 'desactivar') {
      confirmar(`¿Desactivar a <b>${esc(u.nombre_completo)}</b>? No podrá entrar a la aplicación; su historial se conserva y se puede reactivar.`, async () => {
        try { await api.put(`/usuarios/${u.id}/activo`, { activo: 0 }); toast('Usuario desactivado.'); recargar(); } catch (err) { mostrarError(err); }
      }, 'Sí, desactivar');
    }
    if (b.dataset.a === 'activar') {
      try { await api.put(`/usuarios/${u.id}/activo`, { activo: 1 }); toast('Usuario reactivado.'); recargar(); } catch (err) { mostrarError(err); }
    }
  };
  recargar();
}

/* ================= Perfiles y roles ================= */
const vistaPerfiles = vista('perfiles', {
  columnas: [
    { l: 'Perfil', v: p => `<b>${esc(p.nombre)}</b>${p.activo === 0 ? ' <span class="chip inactivo">Inactivo</span>' : ''}<br><span class="muted">${esc(p.descripcion || '')}</span>` },
    { l: 'Permisos', n: 1, v: p => `${p.cantidad_permisos}` },
  ],
});
const vistaRoles = vista('roles', {
  columnas: [
    { l: 'Rol', v: r => `<b>${esc(r.nombre)}</b><br><span class="muted">${esc(r.descripcion || '')}</span>` },
    { l: 'Perfil', v: r => esc(r.perfil) },
    { l: 'Usuarios', n: 1, v: r => `${r.usuarios}` },
  ],
});

export async function vPerfiles(main, ctx, pestana = 'perfiles') {
  main.innerHTML = `${tabs('seg', [['perfiles', 'Perfiles y permisos'], ['roles', 'Roles']], pestana)}<div id="seg"></div>`;
  main.querySelector('.tabs').onclick = e => {
    const b = e.target.closest('[data-a="tab"]');
    if (b) vPerfiles(main, ctx, b.dataset.v);
  };
  const cont = main.querySelector('#seg');
  return pestana === 'roles' ? vistaRoles(cont) : vistaPerfiles(cont);
}

/* ================= Menú ================= */
/** Padres por orden y, debajo de cada uno, sus hijas por orden. */
function enArbol(lista) {
  const hijas = id => lista.filter(m => m.padre_id === id).sort((a, b) => a.orden - b.orden);
  return hijas(null).flatMap(p => [p, ...hijas(p.id).map(h => ({ ...h, nivel: 1 }))]);
}
export const vMenus = vista('menus', {
  preparar: enArbol,
  columnas: [
    { l: 'Opción', v: m => `<span class="${m.nivel ? 'menu-hija' : 'menu-padre'}">${m.icono ? ico(m.icono) : ''}<b>${esc(m.nombre)}</b></span>${m.activo === 0 ? ' <span class="chip inactivo">Inactiva</span>' : ''}` },
    { l: 'Ruta', v: m => (m.ruta ? `<span class="mono">${esc(m.ruta)}</span>` : '<span class="muted">grupo</span>') },
    { l: 'Permiso', v: m => (m.permiso ? `<span class="mono">${esc(m.permiso)}</span>` : '<span class="muted">todos</span>') },
    { l: 'Orden', n: 1, v: m => `${m.orden}` },
  ],
});

/* ================= Cambiar mi clave ================= */
export function cambiarMiClave() {
  const body = modal('Cambiar mi clave', `<form class="form-col" id="f-mia">
    <div class="field"><label for="actual">Clave actual <i>*</i></label><input id="actual" name="actual" type="password" autocomplete="current-password" required></div>
    ${campoClave('nueva', 'Clave nueva', 'Mínimo 8 caracteres.')}
    <div class="field"><label for="repite">Repita la clave nueva <i>*</i></label><input id="repite" type="password" autocomplete="new-password" required></div>
    <p class="error" id="m-err" role="alert"></p>
    <div class="modal-actions"><button type="button" class="btn ghost" data-a="cerrar">Cancelar</button><button class="btn">Cambiar clave</button></div></form>`, 'sm');
  body.querySelector('#f-mia').onsubmit = async ev => {
    ev.preventDefault();
    const f = ev.target;
    if (!f.checkValidity()) return f.reportValidity();
    if (f.nueva.value !== f.repite.value) { body.querySelector('#m-err').textContent = 'Las dos claves nuevas no coinciden.'; return; }
    try { await api.put('/sesion/clave', { actual: f.actual.value, nueva: f.nueva.value }); cerrarModal(); toast('Tu clave quedó cambiada.'); }
    catch (e) { body.querySelector('#m-err').innerHTML = htmlError(e); }
  };
}
