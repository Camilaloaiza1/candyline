/**
 * credenciales-prueba.js — Usuarios y clave del esquema temporal C##CANDYLINE_PRUEBA.
 *
 * Uso: import { CLAVE_PRUEBA, USUARIOS_PRUEBA } from '../bd/credenciales-prueba.js';
 * Notas: scripts/bd-prueba.js pone esta clave (hash bcrypt con prefijo $2y$, como PHP)
 *   a todos los usuarios del esquema de prueba. Es una clave de PRUEBA: el esquema se
 *   borra con `npm run bd:prueba:borrar` y nunca existe en la base real.
 */
export const CLAVE_PRUEBA = 'Prueba.Candy.2026';

export const USUARIOS_PRUEBA = {
  admin: 'admin@candyline.com',
  vendedor: 'vendedor.prueba@candyline.com',
  domiciliario: 'domiciliario.prueba@candyline.com',
};
