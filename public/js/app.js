/*
 * app.js — Arranque del frontend: login, armazón (menú lateral + contenido) y router por hash.
 *
 * Uso: index.html lo carga como módulo. Las pantallas están en js/vistas/*.js y se registran
 *   en VISTAS por la ruta que guarda la tabla MENUS (p. ej. '/pedidos' → #/pedidos).
 * Notas:
 *  - El menú se dibuja SOLO con lo que devuelve pkg_seguridad.sp_menu_usuario (GET /api/sesion):
 *    lo que el usuario no tiene permitido no aparece. Una ruta del menú sin pantalla muestra
 *    "Pendiente (diferido)".
 *  - '/errores' (Configuración → Mensajes de error) abre la pantalla Excepciones en la
 *    pestaña Catálogo.
 *  - Las rutas internas que no son del menú (p. ej. '/pedidos/5') se resuelven por prefijo.
 *    Lo que va después de '?' en el hash llega a la vista como ctx.query (p. ej. ?fase=PEDIDO).
 *  - Una vista con trabajo sin guardar pone salida.guardia (util.js); el router pregunta antes
 *    de salir (cambio de pantalla, Salir o cerrar la pestaña).
 */
import { $, esc, ico, cab, vacio, cerrarModal, toast, salida } from './util.js';
import { api, siPierdeSesion, htmlError } from './api.js';
import * as inventario from './vistas/inventario.js';
import * as ventas from './vistas/ventas.js';
import * as reportes from './vistas/reportes.js';
import * as trazabilidad from './vistas/trazabilidad.js';
import * as objetos from './vistas/objetos.js';
import * as maestros from './vistas/maestros.js';
import * as seguridad from './vistas/seguridad.js';

const VISTAS = {
  '/inicio': inventario.vInicio,
  '/productos': inventario.vProductos,
  '/compras': inventario.vCompras,
  '/inventario/ajustes': inventario.vAjustes,
  '/inventario/kardex': inventario.vKardex,
  '/pedidos/nuevo': ventas.vNuevoPedido,
  '/pedidos': ventas.vPedidos,
  '/pagos': ventas.vPagos,
  '/entregas': ventas.vEntregas,
  '/recibos': ventas.vRecibos,
  '/reportes/ventas': reportes.vVentas,
  '/reportes/domiciliarios': reportes.vDomiciliarios,
  '/auditoria': trazabilidad.vAuditoria,
  '/excepciones': trazabilidad.vExcepciones,
  '/errores': (main, ctx) => trazabilidad.vExcepciones(main, ctx, 'catalogo'),
  '/objetos': objetos.vObjetos,
  '/categorias': maestros.vista('categorias'),
  '/unidades': maestros.vista('unidades'),
  '/proveedores': maestros.vista('proveedores'),
  '/clientes': maestros.vista('clientes'),
  '/metodos-pago': maestros.vista('metodos-pago'),
  '/zonas': maestros.vista('zonas'),
  '/usuarios': seguridad.vUsuarios,
  '/perfiles': seguridad.vPerfiles,
  '/menus': seguridad.vMenus,
};

const S = { sesion: null };
const rutaActual = () => (location.hash.replace(/^#/, '') || '/inicio').split('?')[0];
const rutasMenu = arbol => arbol.flatMap(o => [o, ...rutasMenu(o.hijos)]).filter(o => o.ruta);

/* ---------- Login ---------- */
function vLogin(error = '') {
  $('#app').innerHTML = `<div class="login">
    <div class="login-deco" aria-hidden="true"><h1>Del cuaderno <em>al recibo.</em></h1><p>Productos, inventario, pedidos, recibos e informes de Candy Line en un solo lugar.</p>
      <div class="deco-nota">Sra. Luz · 3 gomitas ✓<br><s>Don Jairo · 2 chupetas</s><br>¿quedan chupetas?</div></div>
    <div class="login-card"><div class="logo grande">Candy<span>Line</span></div><p class="login-sub">Ventas e inventario · Aranjuez, Medellín</p>
      <form id="f-login" class="form-col">
        <div class="field"><label for="l-correo">Correo</label><input id="l-correo" name="correo" type="email" autocomplete="username" required></div>
        <div class="field"><label for="l-clave">Contraseña</label><input id="l-clave" name="clave" type="password" autocomplete="current-password" required></div>
        <p id="l-error" class="error" role="alert">${error}</p>
        <button class="btn grande">Entrar</button>
      </form></div></div>`;
  $('#l-correo').focus();
  $('#f-login').onsubmit = async ev => {
    ev.preventDefault();
    const fd = new FormData(ev.target);
    const btn = ev.target.querySelector('button');
    btn.disabled = true;
    try {
      S.sesion = await api.post('/sesion', { correo: fd.get('correo'), clave: fd.get('clave') });
      if (!location.hash) location.hash = '#/inicio';
      pintarShell();
    } catch (e) {
      $('#l-error').innerHTML = htmlError(e);
      btn.disabled = false;
    }
  };
}

/* ---------- Armazón ---------- */
function botonMenu(o, actual) {
  const on = o.ruta === actual;
  return `<a class="menu-btn${on ? ' on' : ''}" href="#${esc(o.ruta)}"${on ? ' aria-current="page"' : ''} title="${esc(o.nombre)}">${ico(o.icono)}<span>${esc(o.nombre)}</span></a>`;
}

function menuHTML(arbol, actual) {
  return arbol.map(o => o.hijos.length
    ? `<div class="menu-grupo"><div class="menu-btn">${ico(o.icono)}<span>${esc(o.nombre)}</span></div>
        <div class="menu-hijos">${o.hijos.map(h => botonMenu(h, actual)).join('')}</div></div>`
    : botonMenu(o, actual)).join('');
}

function pintarShell() {
  const { usuario, menu } = S.sesion;
  const actual = rutaActual();
  $('#app').innerHTML = `<div class="shell"><aside class="side">
    <div class="side-top"><div class="logo">Candy<span>Line</span></div>
      <nav class="menu" aria-label="Módulos">${menuHTML(menu, actual)}</nav></div>
    <div class="side-user"><div><b>${esc(usuario?.nombre)}</b><small>${esc(usuario?.perfil)}</small></div><div class="side-acc"><button class="btn sm ghost-l" data-a="mi-clave">Cambiar mi clave</button><button class="btn sm ghost-l" data-a="salir">Salir</button></div></div>
  </aside><main class="main" id="main"></main></div>`;
  pintarVista();
}

async function pintarVista() {
  const main = $('#main');
  if (!main) return;
  cerrarModal();
  const ruta = rutaActual();
  document.querySelectorAll('.menu-btn[href]').forEach(a => {
    const on = a.getAttribute('href') === '#' + ruta;
    a.classList.toggle('on', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  const delMenu = rutasMenu(S.sesion.menu).find(o => o.ruta === ruta);
  // Rutas internas con parámetro (/pedidos/5): se busca la vista por prefijo.
  const base = Object.keys(VISTAS).filter(r => ruta === r || ruta.startsWith(r + '/')).sort((a, b) => b.length - a.length)[0];
  const permitida = delMenu || rutasMenu(S.sesion.menu).some(o => o.ruta === base);
  main.onclick = main.oninput = main.onchange = main.onsubmit = null;
  if (!permitida) {
    main.innerHTML = cab('Sin acceso', 'Esta opción no está en tu menú.') + vacio('No tienes permiso para esta pantalla.', 'Si la necesitas, pide al administrador que revise tu perfil.');
    return;
  }
  if (!base) {
    main.innerHTML = `<div class="diferido">${cab(esc(delMenu.nombre), '')}${vacio('Pendiente (diferido)', 'Esta pantalla todavía no está construida. Está registrada en la bitácora del proyecto.')}</div>`;
    return;
  }
  try {
    const query = location.hash.includes('?') ? location.hash.slice(location.hash.indexOf('?')) : '';
    await VISTAS[base](main, { ruta, query, sesion: S.sesion, tiene: p => S.sesion.permisos.includes(p), ir: r => { location.hash = '#' + r; } });
  } catch (e) {
    if (e?.estado === 401) return;
    main.innerHTML = cab('No se pudo cargar', '') + `<div class="aviso">${htmlError(e)}</div>`;
  }
}

/* ---------- Eventos globales ---------- */
document.addEventListener('click', async e => {
  if (e.target.classList.contains('overlay')) return cerrarModal();
  const b = e.target.closest('[data-a]');
  if (!b) return;
  if (b.dataset.a === 'cerrar') cerrarModal();
  if (b.dataset.a === 'mi-clave') seguridad.cambiarMiClave();
  if (b.dataset.a === 'salir') {
    const aviso = salida.guardia?.();
    if (aviso && !window.confirm(aviso)) return;
    salida.guardia = null;
    try { await api.del('/sesion'); } catch { /* igual se sale */ }
    S.sesion = null; location.hash = ''; vLogin();
  }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#modal-root').innerHTML) cerrarModal(); });
// Guardia de salida (1.4): si la vista tiene trabajo sin guardar (salida.guardia() devuelve un
// texto), se pregunta antes de cambiar de pantalla; si la persona se queda, se restaura el hash.
let hashPrevio = location.hash;
let ignorarHash = false;
window.addEventListener('hashchange', () => {
  if (ignorarHash) { ignorarHash = false; return; }
  const aviso = salida.guardia?.();
  if (aviso && !window.confirm(aviso)) { ignorarHash = true; location.hash = hashPrevio; return; }
  salida.guardia = null;
  hashPrevio = location.hash;
  if (S.sesion) pintarVista();
});
window.addEventListener('beforeunload', e => { if (salida.guardia?.()) e.preventDefault(); });
siPierdeSesion(e => {
  if (!S.sesion) return;
  S.sesion = null;
  cerrarModal();
  vLogin(htmlError(e));
  toast('Tu sesión terminó. Ingresa de nuevo.', true);
});

/* ---------- Arranque ---------- */
(async () => {
  try {
    S.sesion = await api.get('/sesion');
    pintarShell();
  } catch {
    vLogin();
  }
})();
