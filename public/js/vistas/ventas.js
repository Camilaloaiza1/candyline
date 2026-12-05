/*
 * vistas/ventas.js — Pantallas: Nuevo pedido, Pedidos (lista + detalle), Pagos, Entregas y Recibos.
 *
 * Uso: app.js llama vX(main, ctx). El detalle de un pedido vive en #/pedidos/<id>.
 * Notas:
 *  - Los totales que se ven al armar el pedido son un ESTIMADO para el vendedor; el total
 *    real lo calcula la base (triggers de PEDIDOS) y es el que se muestra al guardar.
 *  - Detalle del pedido (1.4): barra de fases + "Siguiente paso" (flujo.js) como botón principal;
 *    las demás transiciones que la base permite (fn_transicion_valida) quedan como secundarias.
 *    ENTREGADO no es un botón de fase: se llega registrando la entrega. "Marcar pagado" solo
 *    se ofrece con saldo 0.
 *  - Recibos: misma presentación del prototipo (tiquete + copiar para WhatsApp + imprimir),
 *    con los datos de VW_RECIBO_CLIENTE / VW_RECIBO_DOMICILIARIO.
 */
import { esc, m, fFecha, cab, vacio, tabla, faseBadge, toast, modal, cerrarModal, confirmar, imprimir, copiar, cargando, opciones, datosForm, tabs, cap, salida } from '../util.js';
import { api, mostrarError, htmlError } from '../api.js';
import { pasosPedido, siguientePaso, faseDeEnlace } from '../flujo.js';
import { nuevoRegistro } from './maestros.js';

const NEGOCIO = { nombre: 'Candy Line', direccion: 'Barrio Aranjuez, Medellín' };
const VERBO = { EMPACADO: 'Marcar empacado', PAGADO: 'Marcar pagado', CANCELADO: 'Cancelar pedido' };

/* ================= Nuevo pedido ================= */
export async function vNuevoPedido(main, { ir, tiene }) {
  main.innerHTML = cargando();
  const [prods, clientesIni, zonas, domis] = await Promise.all(['productos', 'clientes', 'zonas', 'domiciliarios'].map(c => api.get('/catalogos/' + c)));
  let clientes = clientesIni;
  const v = { cliente_id: '', items: [], descuento: 0, precio_extra: 0, concepto_extra: '', es_domicilio: false, domiciliario_id: domis.length === 1 ? domis[0].id : '', zona_id: '', direccion: '' };
  let q = '';
  let qCli = '';
  const creaClientes = tiene('CLIENTES_GESTIONAR');
  // Avisar antes de salir si hay productos cargados sin registrar (guardia del router).
  salida.guardia = () => (v.items.length ? 'El pedido tiene productos sin registrar. ¿Salir y descartarlo?' : null);
  /** Opciones del cliente filtradas por la búsqueda; el elegido siempre queda en la lista. */
  const opcionesCliente = () => {
    const vis = clientes.filter(c => String(c.id) === String(v.cliente_id)
      || !qCli || `${c.nombre} ${c.documento} ${c.telefono ?? ''}`.toLowerCase().includes(qCli));
    return opciones(vis, v.cliente_id, c => `${c.nombre} · ${c.documento}`, vis.length ? 'Elige…' : 'Ningún cliente coincide');
  };
  const prod = id => prods.find(p => p.id === id);
  const estimado = () => {
    const sub = v.items.reduce((s, i) => s + prod(i.producto_id).precio_venta * i.cantidad, 0);
    const dom = v.es_domicilio ? (zonas.find(z => String(z.id) === String(v.zona_id))?.valor_domicilio || 0) : 0;
    return { sub, dom, total: Math.max(0, sub - v.descuento) + v.precio_extra + dom };
  };

  const grid = () => {
    const ps = prods.filter(p => !q || `${p.nombre} ${p.categoria} ${p.codigo}`.toLowerCase().includes(q));
    if (!prods.length) return vacio('No hay productos para vender.', 'Créalos en Productos y cárgales existencia con una compra.');
    if (!ps.length) return vacio('Ningún producto coincide.', 'Prueba con otra palabra.');
    return `<div class="prod-grid">${ps.map(p => {
      const en = v.items.find(i => i.producto_id === p.id)?.cantidad || 0, disp = p.existencia_actual - en;
      return `<button class="prod${en ? ' en' : ''}" data-a="add" data-id="${p.id}"${disp <= 0 ? ' disabled' : ''}>
        <span class="prod-cat">${esc(p.categoria)}</span><b>${esc(p.nombre)}</b>
        <span class="prod-pie"><span>${m(p.precio_venta)}</span><small>${disp <= 0 ? 'Sin existencia' : `Quedan ${disp}`}</small></span>
        ${en ? `<span class="prod-n" aria-label="${en} en el pedido">${en}</span>` : ''}</button>`;
    }).join('')}</div>`;
  };
  const resumen = () => {
    const t = estimado(), cli = clientes.find(c => String(c.id) === String(v.cliente_id));
    return `<h2 class="res-t">Pedido nuevo</h2>
    <div class="field"><label for="v-cli">Cliente <i>*</i></label>
      ${clientes.length ? `<input type="search" id="v-cli-q" value="${esc(qCli)}" placeholder="Buscar por nombre, documento o teléfono…" aria-label="Buscar cliente">` : ''}
      <select id="v-cli" data-v="cliente_id">${opcionesCliente()}</select>
      ${cli ? `<small>${esc(cli.direccion || 'Sin dirección registrada')}</small>`
        : clientes.length ? '' : `<small>Todavía no hay clientes. ${creaClientes ? 'Crea el primero con “＋ Cliente nuevo”.' : 'Pide al administrador que los registre.'}</small>`}
      ${creaClientes ? '<button type="button" class="btn sm ghost" data-a="cliente-nuevo">＋ Cliente nuevo</button>' : ''}</div>
    <div class="items">${v.items.length ? v.items.map((it, i) => {
      const p = prod(it.producto_id);
      return `<div class="item"><div><b>${esc(p.nombre)}</b><small>${m(p.precio_venta)} c/u</small></div>
        <div class="qty"><button data-a="qty" data-i="${i}" data-d="-1" aria-label="Quitar uno de ${esc(p.nombre)}">−</button><span>${it.cantidad}</span><button data-a="qty" data-i="${i}" data-d="1" aria-label="Agregar uno de ${esc(p.nombre)}">+</button></div>
        <span class="item-t">${m(p.precio_venta * it.cantidad)}</span></div>`;
    }).join('') : '<p class="items-vacio">Toca un producto para agregarlo.</p>'}</div>
    <div class="dom-box" style="background:#fff;border-color:var(--linea)">
      <div class="field"><label for="v-desc">Descuento</label><input id="v-desc" type="number" min="0" step="50" data-v="descuento" value="${v.descuento || ''}" placeholder="0"></div>
      <div class="field"><label for="v-extra">Cargo extra</label><input id="v-extra" type="number" min="0" step="50" data-v="precio_extra" value="${v.precio_extra || ''}" placeholder="0"></div>
      <div class="field full"><label for="v-conc">Concepto del cargo extra</label><input id="v-conc" data-v="concepto_extra" value="${esc(v.concepto_extra)}" placeholder="Ej.: empaque de regalo"></div>
    </div>
    <label class="check"><input type="checkbox" data-v="es_domicilio"${v.es_domicilio ? ' checked' : ''}> Lleva domicilio</label>
    ${v.es_domicilio ? `<div class="dom-box">
      <div class="field"><label for="v-domi">Domiciliario</label><select id="v-domi" data-v="domiciliario_id">${opciones(domis, v.domiciliario_id)}</select></div>
      <div class="field"><label for="v-zona">Zona</label><select id="v-zona" data-v="zona_id">${opciones(zonas, v.zona_id, z => `${z.nombre} · ${m(z.valor_domicilio)}`)}</select></div>
      <div class="field full"><label for="v-dir">Dirección de entrega</label><input id="v-dir" data-v="direccion" value="${esc(v.direccion)}" placeholder="Vacía = la del cliente"></div>
    </div>` : ''}
    <div class="tot"><div><span>Subtotal</span><span>${m(t.sub)}</span></div>
      ${v.descuento ? `<div><span>Descuento</span><span>−${m(v.descuento)}</span></div>` : ''}
      ${v.precio_extra ? `<div><span>Cargo extra</span><span>${m(v.precio_extra)}</span></div>` : ''}
      ${t.dom ? `<div><span>Domicilio</span><span>${m(t.dom)}</span></div>` : ''}
      <div class="tot-g"><span>Total estimado</span><span>${m(t.total)}</span></div></div>
    <p class="error" id="v-err" role="alert"></p>
    <button class="btn grande" data-a="registrar">Registrar pedido</button>
    <p class="ayuda">El total final y la existencia los calcula la base al registrar. Los pagos se registran después, en Pagos o en el detalle del pedido.</p>`;
  };
  const pintar = () => { main.querySelector('#lista-venta').innerHTML = grid(); main.querySelector('#venta-res').innerHTML = resumen(); };

  main.innerHTML = `${cab('Nuevo pedido', 'Toca los productos, elige el cliente y, si aplica, el domicilio.')}
  <div class="venta"><div><div class="toolbar"><input type="search" class="search" placeholder="Buscar producto o categoría…" aria-label="Buscar producto" id="q-venta"></div>
    <div id="lista-venta"></div></div>
    <div class="venta-res"><div class="ticket-card zigzag" id="venta-res"></div></div></div>`;
  pintar();

  main.oninput = e => {
    if (e.target.id === 'q-venta') { q = e.target.value.toLowerCase().trim(); main.querySelector('#lista-venta').innerHTML = grid(); return; }
    if (e.target.id === 'v-cli-q') { qCli = e.target.value.toLowerCase().trim(); main.querySelector('#v-cli').innerHTML = opcionesCliente(); return; }
    const k = e.target.dataset.v;
    if (k === 'descuento' || k === 'precio_extra') { v[k] = Math.max(0, Number(e.target.value) || 0); }
    else if (k === 'concepto_extra' || k === 'direccion') v[k] = e.target.value;
  };
  main.onchange = e => {
    const k = e.target.dataset.v; if (!k) return;
    if (k === 'es_domicilio') v.es_domicilio = e.target.checked;
    else if (['cliente_id', 'domiciliario_id', 'zona_id'].includes(k)) {
      v[k] = e.target.value;
      if (k === 'cliente_id') v.zona_id = clientes.find(c => String(c.id) === v.cliente_id)?.zona_id ?? v.zona_id;
    }
    else if (k === 'descuento' || k === 'precio_extra') v[k] = Math.max(0, Number(e.target.value) || 0);
    else return;
    main.querySelector('#venta-res').innerHTML = resumen();
  };
  main.onclick = async e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    if (b.dataset.a === 'cliente-nuevo') {
      // Alta con el mismo formulario de la pantalla Clientes; al crear queda elegido aquí.
      nuevoRegistro('clientes', async r => {
        try { clientes = await api.get('/catalogos/clientes'); } catch (err) { return mostrarError(err); }
        v.cliente_id = String(r.id); qCli = '';
        v.zona_id = clientes.find(c => String(c.id) === v.cliente_id)?.zona_id ?? v.zona_id;
        main.querySelector('#venta-res').innerHTML = resumen();
      });
    }
    if (b.dataset.a === 'add') {
      const id = +b.dataset.id, it = v.items.find(i => i.producto_id === id);
      if (it) it.cantidad++; else v.items.push({ producto_id: id, cantidad: 1 });
      pintar();
    }
    if (b.dataset.a === 'qty') {
      const it = v.items[+b.dataset.i]; it.cantidad += +b.dataset.d;
      if (it.cantidad <= 0) v.items.splice(+b.dataset.i, 1);
      pintar();
    }
    if (b.dataset.a === 'registrar') {
      b.disabled = true;
      try {
        const r = await api.post('/pedidos', {
          cliente_id: v.cliente_id, es_domicilio: v.es_domicilio ? 1 : 0, descuento: v.descuento,
          precio_extra: v.precio_extra, concepto_extra: v.concepto_extra,
          productos: v.items,
          domicilio: v.es_domicilio ? { domiciliario_id: v.domiciliario_id, zona_id: v.zona_id, direccion: v.direccion } : undefined,
        });
        salida.guardia = null;
        toast('Pedido registrado. El inventario ya se descontó.');
        ir(`/pedidos/${r.pedido_id}`);
      } catch (err) { main.querySelector('#v-err').innerHTML = htmlError(err); b.disabled = false; }
    }
  };
}

/* ================= Pedidos ================= */
export async function vPedidos(main, ctx) {
  const id = ctx.ruta.match(/^\/pedidos\/(\d+)$/)?.[1];
  if (id) return vDetallePedido(main, ctx, +id);
  const f = { fase: faseDeEnlace(ctx.query ?? ''), q: '' };
  main.innerHTML = `${cab('Pedidos', 'Sigue cada pedido por sus fases. Toca uno para ver el detalle.', '<a class="btn" href="#/pedidos/nuevo">＋ Nuevo pedido</a>')}
  <form class="toolbar" id="f-ped">
    <input type="search" name="q" class="search" placeholder="Buscar por código, cliente o domiciliario…" aria-label="Buscar pedidos">
    <select name="fase" aria-label="Filtrar por fase">${[['CURSO', 'En curso'], ['', 'Todas las fases'], ...['PEDIDO', 'EMPACADO', 'ENTREGADO', 'PAGADO', 'CANCELADO'].map(x => [x, cap(x)])].map(([v, l]) => `<option value="${v}"${v === f.fase ? ' selected' : ''}>${l}</option>`).join('')}</select>
    <button class="btn sm">Filtrar</button></form>
  <div id="lista">${cargando()}</div>`;
  const cargar = async () => {
    try {
      const ps = await api.get('/pedidos?' + new URLSearchParams(f));
      main.querySelector('#lista').innerHTML = tabla([
        { l: 'Código', v: p => `<b>${esc(p.codigo)}</b>` },
        { l: 'Fecha', v: p => fFecha(p.fecha_pedido) },
        { l: 'Cliente', v: p => esc(p.cliente) },
        { l: 'Total', n: 1, v: p => m(p.total) },
        { l: 'Saldo', n: 1, v: p => (p.saldo > 0 && p.fase !== 'CANCELADO' ? `<span class="stock bajo">${m(p.saldo)}</span>` : '—') },
        { l: 'Entrega', v: p => (p.tipo_entrega === 'DOMICILIO' ? esc(p.domiciliario || 'Domicilio sin asignar') : 'En tienda') },
        { l: 'Fase', v: p => faseBadge(p.fase) },
      ], ps, { fila: p => `class="fila-click" data-a="ver" data-id="${p.pedido_id}" tabindex="0"`, vacioT: 'Ningún pedido coincide.', vacioS: 'Cambia la fase o la búsqueda.' });
    } catch (e) { mostrarError(e); }
  };
  main.querySelector('#f-ped').onsubmit = ev => { ev.preventDefault(); Object.assign(f, datosForm(ev.target)); cargar(); };
  main.onclick = e => { const b = e.target.closest('[data-a="ver"]'); if (b) ctx.ir(`/pedidos/${b.dataset.id}`); };
  cargar();
}

async function vDetallePedido(main, ctx, id) {
  main.innerHTML = cargando();
  const [d, metodos] = await Promise.all([api.get(`/pedidos/${id}`), api.get('/catalogos/metodos-pago')]);
  const p = d.pedido, enPedido = p.fase === 'PEDIDO', abierto = !['PAGADO', 'CANCELADO'].includes(p.fase);
  const recargar = () => vDetallePedido(main, ctx, id);
  const accion = async (fn, ok) => { try { await fn(); if (ok) toast(ok); cerrarModal(); recargar(); } catch (e) { mostrarError(e); } };

  // Paso sugerido (flujo.js) como botón principal; el resto de cambios posibles, como secundarios.
  // "Marcar pagado" nunca se ofrece con saldo: la base lo rechazaría (ORA-20019).
  const sig = abierto ? siguientePaso(p, d.transiciones, ctx.tiene) : null;
  const botonDe = (s, clase = 'btn') => (s.accion === 'fase' ? `<button class="${clase}" data-a="fase" data-f="${s.fase}">${s.etiqueta}</button>`
    : `<button class="${clase}" data-a="${s.accion}">${s.etiqueta}</button>`);
  const otros = d.transiciones
    .filter(t => t !== 'ENTREGADO' && !(t === 'PAGADO' && p.saldo > 0) && !(sig?.accion === 'fase' && sig.fase === t))
    .map(t => `<button class="btn ghost${t === 'CANCELADO' ? ' danger' : ''}" data-a="fase" data-f="${t}">${VERBO[t] || 'Pasar a ' + cap(t)}</button>`).join('');
  const ayudaSig = { EMPACADO: 'cuando el pedido esté alistado.', entrega: 'cuando el domiciliario lo haya llevado.',
    pago: `falta cobrar ${m(p.saldo)}.`, PAGADO: 'ya no debe nada; ciérralo como pagado.' };
  const barra = `<ol class="fases-barra${p.fase === 'CANCELADO' ? ' cancelado' : ''}" aria-label="Fases del pedido">${pasosPedido(p).map(x =>
    `<li class="${x.estado}"${x.estado === 'actual' ? ' aria-current="step"' : ''}>${x.etiqueta}</li>`).join('')}</ol>`;

  main.innerHTML = `${cab(`Pedido ${esc(p.codigo)}`, `${esc(p.cliente)} · ${fFecha(p.fecha_pedido)} · vendió ${esc(p.vendedor)} · ${p.tipo_entrega === 'DOMICILIO' ? 'a domicilio' : 'recoge en tienda'}`,
    `<a class="btn ghost" href="#/pedidos">← Pedidos</a>${ctx.tiene('RECIBOS_GENERAR') ? `<button class="btn ghost" data-a="recibo">Recibo</button>` : ''}`)}
  ${p.fase === 'CANCELADO' ? `<p class="aviso">Este pedido fue cancelado; sus productos volvieron al inventario.</p>` : barra}
  ${sig ? `<div class="siguiente"><b>Siguiente paso:</b>${botonDe(sig)}<span>${ayudaSig[sig.fase ?? sig.accion] || ''}</span></div>` : ''}
  <div class="kpis">
    <div class="kpi k-limon"><span>Total</span><b>${m(p.total)}</b><small>subtotal ${m(p.subtotal)}</small></div>
    <div class="kpi k-menta"><span>Pagado</span><b>${m(p.total_pagado)}</b></div>
    <div class="kpi k-chicle"><span>Saldo</span><b>${m(p.saldo)}</b></div>
  </div>
  ${abierto && otros ? `<div class="acciones-fase"><span class="muted">Otras acciones:</span>${otros}</div>` : ''}
  <div class="dos">
    <section class="card"><h2>Productos</h2>
      ${tabla([
        { l: 'Producto', v: x => `<b>${esc(x.producto)}</b> <span class="muted mono">${esc(x.codigo)}</span>` },
        { l: 'Cantidad', n: 1, v: x => (enPedido ? `<div class="qty" style="display:inline-flex"><button data-a="cant" data-p="${x.producto_id}" data-n="${x.cantidad - 1}" aria-label="Quitar uno">−</button><span>${x.cantidad}</span><button data-a="cant" data-p="${x.producto_id}" data-n="${x.cantidad + 1}" aria-label="Agregar uno">+</button></div>` : x.cantidad) },
        { l: 'Precio', n: 1, v: x => m(x.precio_unitario) },
        { l: 'Subtotal', n: 1, v: x => m(x.subtotal) },
        ...(enPedido ? [{ l: '', n: 1, v: x => `<button class="btn sm ghost danger" data-a="quitar" data-p="${x.producto_id}">Quitar</button>` }] : []),
      ], d.productos, { vacioT: 'El pedido no tiene productos.', vacioS: 'Agrégalos con “＋ Agregar producto”.' })}
      ${enPedido ? '<div class="botones"><button class="btn sm ghost" data-a="agregar">＋ Agregar producto</button></div>' : ''}
    </section>
    <section class="card"><h2>Cargos y domicilio</h2>
      <div class="tot"><div><span>Descuento</span><span>−${m(p.descuento)}</span></div>
        <div><span>Cargo extra${p.concepto_extra ? ` (${esc(p.concepto_extra)})` : ''}</span><span>${m(p.precio_extra)}</span></div>
        <div><span>Domicilio${p.zona ? ` · ${esc(p.zona)}` : ''}</span><span>${m(p.valor_domicilio)}</span></div></div>
      ${p.tipo_entrega === 'DOMICILIO' ? `<p class="ayuda">Domiciliario: <b>${esc(p.domiciliario || 'sin asignar')}</b><br>Entrega en: ${esc([p.direccion_entrega, p.ciudad_entrega].filter(Boolean).join(', ') || '—')}${p.fecha_entrega ? `<br>Entregado: ${fFecha(p.fecha_entrega)} · efectivo ${m(p.efectivo_recaudado)}` : ''}</p>` : ''}
      <div class="botones">${enPedido ? '<button class="btn sm ghost" data-a="cargos">Cambiar cargos</button>' : ''}
        ${p.tipo_entrega === 'DOMICILIO' && abierto && p.fase !== 'ENTREGADO' ? '<button class="btn sm ghost" data-a="domicilio">Asignar domicilio</button>' : ''}</div>
    </section>
  </div>
  <div class="dos">
    <section class="card"><h2>Pagos</h2>
      ${tabla([
        { l: 'Fecha', v: x => fFecha(x.fecha_cre) }, { l: 'Método', v: x => esc(x.metodo) },
        { l: 'Referencia', v: x => esc(x.referencia || '—') }, { l: 'Valor', n: 1, v: x => m(x.valor) },
      ], d.pagos, { vacioT: 'Todavía no tiene pagos.', vacioS: 'Cuando el cliente pague, usa “Registrar pago”.' })}
      ${abierto && p.saldo > 0 ? '<div class="botones"><button class="btn sm" data-a="pago">Registrar pago</button></div>' : ''}
    </section>
    <section class="card"><h2>Historial de fases</h2>
      <ol class="hist" style="margin-top:0">${d.historial.map(h => `<li>${faseBadge(h.fase)} · ${fFecha(h.fecha_cambio)} · ${esc(h.usuario || '')}</li>`).join('')}</ol>
    </section>
  </div>`;

  main.onclick = async e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const a = b.dataset.a;
    if (a === 'fase') {
      const f = b.dataset.f;
      const hacer = () => accion(() => api.post(`/pedidos/${id}/fase`, { fase: f }), `Pedido ${p.codigo}: ${cap(f)}.`);
      return f === 'CANCELADO' ? confirmar(`¿Cancelar el pedido ${esc(p.codigo)}? Los productos vuelven al inventario.`, hacer, 'Sí, cancelar pedido') : hacer();
    }
    if (a === 'cant') return accion(() => (+b.dataset.n <= 0 ? api.del(`/pedidos/${id}/productos/${b.dataset.p}`) : api.put(`/pedidos/${id}/productos/${b.dataset.p}`, { cantidad: +b.dataset.n })));
    if (a === 'quitar') return accion(() => api.del(`/pedidos/${id}/productos/${b.dataset.p}`), 'Producto quitado. Volvió al inventario.');
    if (a === 'recibo') return verRecibo(id, 'cliente', p.tipo_entrega === 'DOMICILIO');
    if (a === 'agregar') {
      const prods = await api.get('/catalogos/productos');
      formModal('Agregar producto', `<div class="field full"><label for="ap-p">Producto</label><select id="ap-p" name="producto_id" required>${opciones(prods, '', x => `${x.nombre} · ${m(x.precio_venta)} · quedan ${x.existencia_actual}`)}</select></div>
        <div class="field"><label for="ap-n">Cantidad</label><input id="ap-n" name="cantidad" type="number" min="1" value="1" required></div>`,
      datos => api.post(`/pedidos/${id}/productos`, datos), recargar);
    }
    if (a === 'cargos') {
      formModal('Cargos del pedido', `<div class="field"><label for="cg-d">Descuento</label><input id="cg-d" name="descuento" type="number" min="0" value="${p.descuento}"></div>
        <div class="field"><label for="cg-x">Cargo extra</label><input id="cg-x" name="precio_extra" type="number" min="0" value="${p.precio_extra}"></div>
        <div class="field full"><label for="cg-c">Concepto</label><input id="cg-c" name="concepto_extra" value="${esc(p.concepto_extra || '')}"></div>`,
      datos => api.put(`/pedidos/${id}/cargos`, datos), recargar);
    }
    if (a === 'domicilio') {
      const [zonas, domis] = await Promise.all([api.get('/catalogos/zonas'), api.get('/catalogos/domiciliarios')]);
      formModal('Asignar domicilio', `<div class="field"><label for="dm-u">Domiciliario</label><select id="dm-u" name="domiciliario_id" required>${opciones(domis, p.usuario_domiciliario_id)}</select></div>
        <div class="field"><label for="dm-z">Zona</label><select id="dm-z" name="zona_id" required>${opciones(zonas, p.zona_id, z => `${z.nombre} · ${m(z.valor_domicilio)}`)}</select></div>
        <div class="field full"><label for="dm-d">Dirección</label><input id="dm-d" name="direccion" value="${esc(p.direccion_entrega || '')}" placeholder="Vacía = la del cliente"></div>
        <div class="field"><label for="dm-c">Ciudad</label><input id="dm-c" name="ciudad" value="${esc(p.ciudad_entrega || 'Medellín')}"></div>`,
      datos => api.put(`/pedidos/${id}/domicilio`, datos), recargar);
    }
    if (a === 'pago') modalPago(p, metodos, recargar);
    if (a === 'entrega') modalEntrega(p, recargar);
  };
}

/** Modal con formulario: envía con `enviar(datos)`; si falla muestra el error ORA en el formulario. */
function formModal(titulo, campos, enviar, despues, boton = 'Guardar') {
  const body = modal(titulo, `<form class="form" id="f-modal">${campos}<p class="error full" id="fm-err" role="alert"></p>
    <div class="modal-actions"><button type="button" class="btn ghost" data-a="cerrar">Cancelar</button><button class="btn">${boton}</button></div></form>`, 'sm');
  body.querySelector('#f-modal').onsubmit = async ev => {
    ev.preventDefault();
    try { await enviar(datosForm(ev.target)); cerrarModal(); despues?.(); }
    catch (e) { body.querySelector('#fm-err').innerHTML = htmlError(e); }
  };
}

function modalPago(p, metodos, despues) {
  let cubrioSaldo = false;
  formModal(`Registrar pago · ${esc(p.codigo)}`, `<p class="full">Saldo pendiente: <b>${m(p.saldo)}</b></p>
    <div class="field"><label for="pg-m">Método</label><select id="pg-m" name="metodo_pago_id" required>${opciones(metodos, metodos[0]?.id)}</select></div>
    <div class="field"><label for="pg-v">Valor</label><input id="pg-v" name="valor" type="number" min="1" value="${p.saldo}" required></div>
    <div class="field full"><label for="pg-r">Referencia (opcional)</label><input id="pg-r" name="referencia" placeholder="N.º de transferencia"></div>`,
  datos => api.post(`/pedidos/${p.pedido_id}/pagos`, datos).then(() => { cubrioSaldo = Number(datos.valor) >= Number(p.saldo); }),
  () => { toast(cubrioSaldo ? 'Pago registrado. Ya no debe nada: márcalo como pagado.' : 'Pago registrado.'); despues(); }, 'Registrar pago');
}

function modalEntrega(p, despues) {
  const efectivo = p.valor_a_recaudar ?? p.saldo ?? 0;
  formModal(`Registrar entrega · ${esc(p.codigo)}`, `<p class="full">El pedido pasa a <b>Entregado</b>. Si el domiciliario recogió efectivo se registra como pago en EFECTIVO.</p>
    <div class="field"><label for="en-e">Efectivo recaudado</label><input id="en-e" name="efectivo_recaudado" type="number" min="0" value="${efectivo}"></div>
    <div class="field full"><label for="en-o">Observaciones</label><input id="en-o" name="observaciones" placeholder="Ej.: recibió la portera"></div>`,
  datos => api.post(`/entregas/${p.pedido_id}`, datos), () => { toast('Entrega registrada.'); despues(); }, 'Registrar entrega');
}

/* ================= Pagos ================= */
export async function vPagos(main) {
  main.innerHTML = cargando();
  const [ps, metodos] = await Promise.all([api.get('/pagos'), api.get('/catalogos/metodos-pago')]);
  const recargar = () => vPagos(main);
  main.innerHTML = `${cab('Pagos', 'Pedidos abiertos con su saldo. Registra pagos parciales o totales; con saldo 0 se puede marcar como pagado.')}
  ${tabla([
    { l: 'Código', v: p => `<a href="#/pedidos/${p.pedido_id}"><b>${esc(p.codigo)}</b></a>` },
    { l: 'Cliente', v: p => esc(p.cliente) },
    { l: 'Fase', v: p => faseBadge(p.fase) },
    { l: 'Total', n: 1, v: p => m(p.total) },
    { l: 'Pagado', n: 1, v: p => m(p.total_pagado) },
    { l: 'Saldo', n: 1, v: p => (p.saldo > 0 ? `<span class="stock bajo">${m(p.saldo)}</span>` : m(0)) },
    { l: '', n: 1, v: p => (p.saldo > 0 ? `<button class="btn sm" data-a="pago" data-id="${p.pedido_id}">Registrar pago</button>`
      : `<button class="btn sm ghost" data-a="pagado" data-id="${p.pedido_id}">Marcar pagado</button>`) },
  ], ps, { vacioT: 'No hay nada por cobrar.', vacioS: 'Aquí aparecen los pedidos abiertos con saldo, y los que ya pagaron pero falta cerrar.' })}`;
  main.onclick = async e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const p = ps.find(x => String(x.pedido_id) === b.dataset.id);
    if (b.dataset.a === 'pago') modalPago(p, metodos, recargar);
    if (b.dataset.a === 'pagado') {
      try { await api.post(`/pedidos/${p.pedido_id}/fase`, { fase: 'PAGADO' }); toast(`Pedido ${p.codigo} pagado.`); recargar(); }
      catch (err) { mostrarError(err); }
    }
  };
}

/* ================= Entregas ================= */
export async function vEntregas(main) {
  main.innerHTML = cargando();
  const { pendientes, entregadas } = await api.get('/entregas');
  main.innerHTML = `${cab('Entregas', 'Pedidos empacados listos para llevar. Al entregar, registra el efectivo que recibiste.')}
  ${pendientes.length ? `<div class="dos">${pendientes.map(r => `<section class="card">
      <h2>${esc(r.codigo)} · ${esc(r.cliente)}</h2>
      <p>${esc([r.direccion_entrega, r.ciudad_entrega].filter(Boolean).join(', '))}${r.zona ? ` · <span class="chip">${esc(r.zona)}</span>` : ''}</p>
      <p class="ayuda">Tel. ${esc(r.telefono_cliente || '—')} · Lleva: ${esc(r.domiciliario || '—')}</p>
      <p class="mono" style="margin:10px 0">${esc(r.productos)}</p>
      <div class="tot"><div><span>Forma de pago</span><span>${esc(r.forma_pago || '—')}</span></div>
        <div class="tot-g"><span>Recibir</span><span>${m(r.valor_a_recaudar)}</span></div>
        <div><span>Ganas por la entrega</span><span>${m(r.valor_extra_domiciliario)}</span></div></div>
      <div class="botones"><button class="btn" data-a="entregar" data-id="${r.pedido_id}">Registrar entrega</button></div>
    </section>`).join('')}</div>` : vacio('No hay entregas pendientes.', 'Los pedidos a domicilio aparecen aquí cuando están empacados.')}
  <section class="card" style="margin-top:18px"><h2>Últimas entregas</h2>${tabla([
    { l: 'Código', v: x => `<b>${esc(x.codigo)}</b>` }, { l: 'Cliente', v: x => esc(x.cliente) },
    { l: 'Domiciliario', v: x => esc(x.domiciliario) }, { l: 'Entregado', v: x => fFecha(x.fecha_entrega) },
    { l: 'Efectivo', n: 1, v: x => m(x.efectivo_recaudado) }, { l: 'Fase', v: x => faseBadge(x.fase) },
  ], entregadas, { vacioT: 'Aún no hay entregas registradas.' })}</section>`;
  main.onclick = e => {
    const b = e.target.closest('[data-a="entregar"]'); if (!b) return;
    const r = pendientes.find(x => String(x.pedido_id) === b.dataset.id);
    modalEntrega(r, () => vEntregas(main));
  };
}

/* ================= Recibos ================= */
export async function vRecibos(main) {
  main.innerHTML = cargando();
  const ps = await api.get('/recibos');
  main.innerHTML = `${cab('Recibos', 'Recibo para el cliente y orden de entrega para el domiciliario. Imprímelos o cópialos para WhatsApp.')}
  ${tabla([
    { l: 'Código', v: p => `<b>${esc(p.codigo)}</b>` }, { l: 'Fecha', v: p => fFecha(p.fecha_pedido) },
    { l: 'Cliente', v: p => esc(p.cliente) }, { l: 'Total', n: 1, v: p => m(p.total) },
    { l: 'Fase', v: p => faseBadge(p.fase) },
    { l: '', n: 1, v: p => `<button class="btn sm ghost" data-a="recibo" data-id="${p.pedido_id}" data-dom="${p.tipo_entrega === 'DOMICILIO' ? 1 : 0}">Ver recibo</button>` },
  ], ps, { vacioT: 'Aún no hay pedidos.', vacioS: 'El recibo de cada pedido aparece aquí cuando se registra.' })}`;
  main.onclick = e => { const b = e.target.closest('[data-a="recibo"]'); if (b) verRecibo(+b.dataset.id, 'cliente', b.dataset.dom === '1'); };
}

async function verRecibo(id, tipo, esDomicilio) {
  let r;
  try { r = await api.get(`/recibos/${id}?tipo=${tipo}`); } catch (e) { return mostrarError(e); }
  const body = modal(`Pedido ${esc(r.pedido.codigo)}`, `
    ${esDomicilio ? tabs('recibo', [['cliente', 'Para el cliente'], ['domiciliario', 'Para el domiciliario']], tipo) : ''}
    <div class="zona-print" id="zona-recibo">${ticketHTML(r)}</div>
    <div class="modal-actions"><button class="btn ghost" data-a="imprimir">Imprimir</button><button class="btn" data-a="copiar">Copiar para enviar</button></div>
    <p class="ayuda">Copia el recibo y pégalo en WhatsApp o en el medio que uses con ${tipo === 'cliente' ? 'el cliente' : 'el domiciliario'}.</p>`, 'sm');
  body.onclick = e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    if (b.dataset.a === 'tab') verRecibo(id, b.dataset.v, esDomicilio);
    if (b.dataset.a === 'imprimir') imprimir('zona-recibo');
    if (b.dataset.a === 'copiar') copiar(textoRecibo(r));
  };
}

function ticketHTML(r) {
  const p = r.pedido;
  const head = `<div class="tk-head"><div class="tk-logo">${NEGOCIO.nombre}</div><small>${NEGOCIO.direccion}</small></div>
    <div class="tk-row"><span>${r.tipo === 'cliente' ? 'Recibo' : 'Orden de entrega'}</span><span>${esc(p.codigo)}</span></div>
    <div class="tk-row"><span>Fecha</span><span>${fFecha(p.fecha_pedido)}</span></div>`;
  if (r.tipo === 'cliente') {
    const l0 = r.lineas[0] || {};
    return `<div class="ticket zigzag">${head}<div class="tk-row"><span>Cliente</span><span>${esc(l0.cliente || p.cliente)}</span></div><hr>
      ${r.lineas.map(l => `<div class="tk-row"><span>${l.cantidad} ${esc(l.producto)}</span><span>${m(l.valor_linea)}</span></div>`).join('')}<hr>
      <div class="tk-row"><span>Subtotal</span><span>${m(p.subtotal)}</span></div>
      ${p.descuento ? `<div class="tk-row"><span>Descuento</span><span>−${m(p.descuento)}</span></div>` : ''}
      ${p.precio_extra ? `<div class="tk-row"><span>${esc(p.concepto_extra || 'Cargo extra')}</span><span>${m(p.precio_extra)}</span></div>` : ''}
      ${p.valor_domicilio ? `<div class="tk-row"><span>Domicilio</span><span>${m(p.valor_domicilio)}</span></div>` : ''}
      <div class="tk-row tk-total"><span>TOTAL</span><span>${m(p.total)}</span></div><hr>
      ${l0.pagos_registrados ? `<div class="tk-row"><span>Pagos</span><span>${esc(l0.pagos_registrados)}</span></div>` : ''}
      ${p.saldo > 0 ? `<div class="tk-row"><b>Saldo pendiente</b><b>${m(p.saldo)}</b></div>` : ''}
      ${p.tipo_entrega === 'DOMICILIO' ? `<hr><div class="tk-row"><span>Entrega</span><span>${esc(p.direccion_entrega || '')}</span></div><div class="tk-row"><span>Domiciliario</span><span>${esc(p.domiciliario || '')}</span></div>` : ''}
      <div class="tk-row"><span>Fase</span><span>${esc(cap(p.fase))}</span></div><p class="tk-pie">¡Gracias por tu compra!</p></div>`;
  }
  const d = r.recibo;
  return `<div class="ticket zigzag">${head}<hr>
    <div class="tk-bloque"><small>Entregar a</small><b>${esc(d.cliente)}</b>${d.telefono_cliente ? `<span>Tel. ${esc(d.telefono_cliente)}</span>` : ''}<span>${esc([d.direccion_entrega, d.ciudad_entrega].filter(Boolean).join(', '))}</span></div><hr>
    <p>${esc(d.productos)}</p><hr>
    <div class="tk-row"><span>Forma de pago</span><span>${esc(d.forma_pago || '—')}</span></div>
    <div class="tk-row tk-total"><span>Recibir</span><span>${m(d.valor_a_recaudar)}</span></div>
    <div class="tk-row"><span>Domiciliario</span><span>${esc(d.domiciliario || '')}</span></div>
    <div class="tk-row"><span>Ganas por la entrega</span><span>${m(d.valor_extra_domiciliario)}</span></div></div>`;
}

function textoRecibo(r) {
  const p = r.pedido, L = [];
  if (r.tipo === 'cliente') {
    L.push(`*${NEGOCIO.nombre}* — Recibo ${p.codigo}`, fFecha(p.fecha_pedido), `Cliente: ${p.cliente}`, '');
    r.lineas.forEach(l => L.push(`${l.cantidad} × ${l.producto} — ${m(l.valor_linea)}`));
    L.push('', `Subtotal: ${m(p.subtotal)}`);
    if (p.descuento) L.push(`Descuento: −${m(p.descuento)}`);
    if (p.precio_extra) L.push(`${p.concepto_extra || 'Cargo extra'}: ${m(p.precio_extra)}`);
    if (p.valor_domicilio) L.push(`Domicilio: ${m(p.valor_domicilio)}`);
    L.push(`*Total: ${m(p.total)}*`);
    if (r.lineas[0]?.pagos_registrados) L.push(`Pagos: ${r.lineas[0].pagos_registrados}`);
    if (p.saldo > 0) L.push(`Saldo pendiente: ${m(p.saldo)}`);
    if (p.tipo_entrega === 'DOMICILIO') L.push('', `Entrega en: ${p.direccion_entrega || ''}`, `Lo lleva: ${p.domiciliario || ''}`);
    L.push('', '¡Gracias por tu compra!');
  } else {
    const d = r.recibo;
    L.push(`*${NEGOCIO.nombre}* — Entrega del pedido ${p.codigo}`, `Cliente: ${d.cliente}`);
    if (d.telefono_cliente) L.push(`Tel: ${d.telefono_cliente}`);
    L.push(`Dirección: ${[d.direccion_entrega, d.ciudad_entrega].filter(Boolean).join(', ')}`, '', d.productos || '', '',
      `*Recibir: ${m(d.valor_a_recaudar)}*`, `Forma de pago: ${d.forma_pago || '—'}`);
  }
  return L.join('\n');
}
