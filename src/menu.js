/**
 * menu.js — Arma el árbol del menú lateral a partir del cursor de
 * pkg_seguridad.sp_menu_usuario (filas NIVEL, ID, MENU_PADRE_ID, NOMBRE, RUTA, ICONO, ORDEN).
 *
 * Uso: const arbol = construirArbol(filas);  // [{id, nombre, ruta, icono, hijos: [...]}]
 *
 * Notas: el cursor ya viene en orden de árbol (CONNECT BY + ORDER SIBLINGS BY) y ya
 * filtrado por permisos; aquí solo se anidan las filas. Una fila cuyo padre no llegó
 * se descarta (la base no debería mandarla). Acepta columnas en minúsculas o MAYÚSCULAS.
 */
export function construirArbol(filas) {
  const porId = new Map();
  const raiz = [];
  for (const f of filas) {
    const v = k => f[k] ?? f[k.toUpperCase()] ?? null;
    const nodo = { id: v('id'), nombre: v('nombre'), ruta: v('ruta'), icono: v('icono'), hijos: [] };
    const padre = v('menu_padre_id');
    if (padre == null) raiz.push(nodo);
    else if (porId.has(padre)) porId.get(padre).hijos.push(nodo);
    else continue;
    porId.set(nodo.id, nodo);
  }
  return raiz;
}
