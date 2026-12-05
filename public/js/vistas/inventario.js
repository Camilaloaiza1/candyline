/*
 * vistas/inventario.js — Pantallas: Inicio, Productos (solo lectura), Compras, Ajustes y Kardex.
 *
 * Uso: app.js llama vX(main, ctx) según la ruta del menú.
 * Notas: no hay validaciones de negocio aquí; la base responde con ORA-200xx y se muestra
 *   el código en pantalla (p. ej. un ajuste negativo → ORA-20014).
 */
import { esc, m, fFecha, cab, kpi, tabla, stockBadge, toast, cargando, opciones, datosForm, hoy, primeroDeMes } from '../util.js';
import { api, mostrarError, htmlError } from '../api.js';

/* ---------- Inicio ---------- */
export async function vInicio(main, { sesion, tiene }) {
  main.innerHTML = cargando();
  const bajos = await api.get('/inicio');
  const agotados = bajos.filter(p => p.estado_stock === 'AGOTADO').length;
  const fl = new Date().toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' });
  main.innerHTML = `${cab(`Hola, ${esc(sesion.usuario?.nombre)}`, esc(fl.charAt(0).toUpperCase() + fl.slice(1)),
    tiene('VENTAS_REGISTRAR') ? '<a class="btn" href="#/pedidos/nuevo">＋ Nuevo pedido</a>' : '')}
  <div class="kpis">
    ${kpi('Por agotarse', bajos.length - agotados, 'en el mínimo o debajo', 'limon')}
    ${kpi('Agotados', agotados, 'sin existencia', 'chicle')}
    ${kpi('Perfil', esc(sesion.usuario?.perfil), esc(sesion.usuario?.correo), 'lila')}
  </div>
  <section class="card"><h2>Productos por agotar</h2>
    ${tabla([
      { l: 'Producto', v: p => `<b>${esc(p.producto)}</b> <span class="muted mono">${esc(p.codigo)}</span>` },
      { l: 'Categoría', v: p => esc(p.categoria) },
      { l: 'Existencia', n: 1, v: p => stockBadge(p.estado_stock, `${p.existencia_actual} / mín. ${p.existencia_minima}`) },
      { l: 'Comprar a', v: p => esc(p.proveedores || '—') },
    ], bajos, { vacioT: 'Todo tiene existencia suficiente.' })}
    ${tiene('INVENTARIO_GESTIONAR') && bajos.length ? '<div class="botones"><a class="btn sm" href="#/compras">Registrar compra</a></div>' : ''}
  </section>`;
}

/* ---------- Productos (solo lectura) ---------- */
export async function vProductos(main) {
  main.innerHTML = cargando();
  const ps = await api.get('/productos');
  main.innerHTML = `${cab('Productos', 'Catálogo con ganancia y estado calculados por los métodos de la capa de objetos (fn_ganancia, fn_estado_stock). Solo lectura en esta iteración.')}
  ${tabla([
    { l: 'Producto', v: p => `<b>${esc(p.nombre)}</b><br><span class="muted mono">${esc(p.codigo)}</span>${p.activo ? '' : ' <span class="chip">inactivo</span>'}` },
    { l: 'Categoría', v: p => esc(p.categoria) },
    { l: 'Unidad', v: p => esc(p.unidad) },
    { l: 'Compra', n: 1, v: p => m(p.precio_compra) },
    { l: 'Venta', n: 1, v: p => m(p.precio_venta) },
    { l: 'Ganancia', n: 1, v: p => m(p.ganancia) },
    { l: 'Existencia', n: 1, v: p => stockBadge(p.estado, `${p.existencia_actual} ${p.abreviatura || ''}`) },
    { l: 'Proveedores', v: p => esc(p.proveedores || '—') },
  ], ps, { vacioT: 'No hay productos registrados.' })}`;
}

/* ---------- Compras ---------- */
export async function vCompras(main) {
  main.innerHTML = cargando();
  const [provs, prods, compras] = await Promise.all([api.get('/catalogos/proveedores'), api.get('/catalogos/productos'), api.get('/compras')]);
  const lineas = [{ producto_id: '', cantidad: 1, precio_unitario: 0 }];

  const lineaHTML = (l, i) => `<div class="linea">
    <select data-ci="${i}" data-ck="producto_id" aria-label="Producto">${opciones(prods, l.producto_id, p => `${p.nombre} (${p.codigo})`)}</select>
    <input type="number" min="0" step="1" data-ci="${i}" data-ck="cantidad" value="${l.cantidad}" aria-label="Cantidad">
    <input type="number" min="0" step="50" data-ci="${i}" data-ck="precio_unitario" value="${l.precio_unitario}" aria-label="Precio unitario">
    <span class="n">${m(l.cantidad * l.precio_unitario)}</span>
    <button type="button" class="x" data-a="quitar-linea" data-i="${i}" aria-label="Quitar línea">×</button></div>`;
  const total = () => lineas.reduce((s, l) => s + l.cantidad * l.precio_unitario, 0);
  const pintarLineas = () => {
    main.querySelector('#lineas').innerHTML = `<div class="linea linea-h"><span>Producto</span><span>Cantidad</span><span>Precio unit.</span><span class="n">Subtotal</span><span></span></div>${lineas.map(lineaHTML).join('')}`;
    main.querySelector('#c-total').textContent = m(total());
  };

  main.innerHTML = `${cab('Compras', 'Cada compra suma existencia (pkg_inventario.sp_agregar_producto_compra) y actualiza el precio de compra.')}
  <section class="card"><h2>Nueva compra</h2>
    <form id="f-compra" class="form">
      <div class="field"><label for="c-prov">Proveedor <i>*</i></label><select id="c-prov" name="proveedor_id" required>${opciones(provs, '')}</select></div>
      <div class="field"><label for="c-cod">Código (opcional)</label><input id="c-cod" name="codigo" placeholder="Se genera CO-000001 si se deja vacío"></div>
      <div class="full lineas" id="lineas"></div>
      <div class="full"><button type="button" class="link" data-a="agregar-linea">＋ Agregar producto</button></div>
      <p class="error full" id="c-err" role="alert"></p>
      <div class="compra-pie full"><div class="tot-g"><span>Total</span><span id="c-total">${m(0)}</span></div><button class="btn grande">Registrar compra</button></div>
    </form></section>
  <section class="card"><h2>Últimas compras</h2>${tabla([
    { l: 'Código', v: c => `<b>${esc(c.codigo)}</b>` },
    { l: 'Fecha', v: c => fFecha(c.fecha_cre) },
    { l: 'Proveedor', v: c => esc(c.proveedor) },
    { l: 'Registró', v: c => esc(c.usuario) },
    { l: 'Líneas', n: 1, v: c => c.lineas },
    { l: 'Total', n: 1, v: c => m(c.total) },
  ], compras, { vacioT: 'Aún no hay compras.' })}</section>`;
  pintarLineas();

  main.oninput = e => {
    const d = e.target.dataset;
    if (d.ci !== undefined && d.ck !== 'producto_id') {
      lineas[+d.ci][d.ck] = Math.max(0, Number(e.target.value) || 0);
      e.target.closest('.linea').querySelector('.n').textContent = m(lineas[+d.ci].cantidad * lineas[+d.ci].precio_unitario);
      main.querySelector('#c-total').textContent = m(total());
    }
  };
  main.onchange = e => {
    const d = e.target.dataset;
    if (d.ck === 'producto_id') {
      const l = lineas[+d.ci];
      l.producto_id = e.target.value;
      l.precio_unitario = prods.find(p => String(p.id) === e.target.value)?.precio_compra || 0;
      pintarLineas();
    }
  };
  main.onclick = e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    if (b.dataset.a === 'agregar-linea') { lineas.push({ producto_id: '', cantidad: 1, precio_unitario: 0 }); pintarLineas(); }
    if (b.dataset.a === 'quitar-linea') { lineas.splice(+b.dataset.i, 1); if (!lineas.length) lineas.push({ producto_id: '', cantidad: 1, precio_unitario: 0 }); pintarLineas(); }
  };
  main.querySelector('#f-compra').onsubmit = async ev => {
    ev.preventDefault();
    const f = datosForm(ev.target);
    try {
      const r = await api.post('/compras', { ...f, lineas: lineas.filter(l => l.producto_id) });
      toast(`Compra registrada (id ${r.compra_id}). La existencia ya subió.`);
      vCompras(main);
    } catch (e) { main.querySelector('#c-err').innerHTML = htmlError(e); }
  };
}

/* ---------- Ajustes ---------- */
export async function vAjustes(main) {
  main.innerHTML = cargando();
  const prods = await api.get('/catalogos/productos');
  main.innerHTML = `${cab('Ajustes de inventario', 'Corrige la existencia según el conteo físico. La diferencia queda en el kardex como AJUSTE.')}
  <section class="card"><form id="f-ajuste" class="form">
    <div class="field full"><label for="a-prod">Producto <i>*</i></label><select id="a-prod" name="producto_id" required>${opciones(prods, '', p => `${p.nombre} (${p.codigo}) · hay ${p.existencia_actual}`)}</select></div>
    <div class="field"><label for="a-real">Existencia real (conteo) <i>*</i></label><input id="a-real" name="existencia_real" type="number" step="1" required></div>
    <div class="field"><label for="a-obs">Observaciones</label><input id="a-obs" name="observaciones" placeholder="Ej.: conteo del viernes"></div>
    <p class="error full" id="a-err" role="alert"></p>
    <div class="modal-actions"><button class="btn">Registrar ajuste</button></div>
  </form></section>
  <p class="ayuda">La base valida el valor: un número negativo responde con su código de error (ORA-20014) y queda registrado en Administración → Excepciones aunque la operación se deshaga.</p>`;
  main.querySelector('#f-ajuste').onsubmit = async ev => {
    ev.preventDefault();
    try {
      await api.post('/inventario/ajustes', datosForm(ev.target));
      toast('Ajuste registrado.');
      vAjustes(main);
    } catch (e) { main.querySelector('#a-err').innerHTML = htmlError(e); }
  };
}

/* ---------- Kardex ---------- */
export async function vKardex(main) {
  const filtro = { producto: '', desde: primeroDeMes(), hasta: hoy() };
  main.innerHTML = `${cab('Kardex', 'Cada entrada y salida de inventario, con la existencia antes y después. No se puede modificar.')}
  <form class="toolbar" id="f-kardex">
    <input name="producto" class="search" placeholder="Código de producto (opcional)" aria-label="Código de producto">
    <label class="rango">Desde <input type="date" name="desde" value="${filtro.desde}"></label>
    <label class="rango">Hasta <input type="date" name="hasta" value="${filtro.hasta}"></label>
    <button class="btn sm">Filtrar</button></form>
  <div id="kardex">${cargando()}</div>`;
  const cargar = async f => {
    const q = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
    try {
      const movs = await api.get('/inventario/kardex?' + q);
      main.querySelector('#kardex').innerHTML = tabla([
        { l: 'Fecha', v: x => fFecha(x.fecha) },
        { l: 'Producto', v: x => `<b>${esc(x.producto)}</b> <span class="muted mono">${esc(x.codigo_producto)}</span>` },
        { l: 'Tipo', v: x => `<span class="chip">${esc(x.tipo)}</span>` },
        { l: 'Motivo', v: x => esc(x.motivo) },
        { l: 'Cantidad', n: 1, v: x => x.cantidad },
        { l: 'Antes', n: 1, v: x => x.existencia_anterior },
        { l: 'Después', n: 1, v: x => x.existencia_nueva },
        { l: 'Documento', v: x => esc(x.pedido || x.compra || '—') },
        { l: 'Usuario', v: x => esc(x.usuario) },
      ], movs, { vacioT: 'Sin movimientos en ese rango.' });
    } catch (e) { mostrarError(e); }
  };
  main.querySelector('#f-kardex').onsubmit = ev => { ev.preventDefault(); cargar(datosForm(ev.target)); };
  cargar(filtro);
}
