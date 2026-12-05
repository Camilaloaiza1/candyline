# Candy Line Web

Aplicación web interna de Candy Line (dulcería): pedidos, entregas a domicilio, pagos, recibos, inventario, reportes y trazabilidad, sobre la base Oracle `C##CANDYLINE`. Se usa desde el navegador en `http://localhost:3000`.

> Este README es **bitácora viva del proyecto**. Cada iteración suma una sección al final con lo que se hizo, las decisiones tomadas, problemas encontrados y pendientes. Está pensado para que cualquiera (incluyendo Claude en sesiones futuras) pueda recuperar contexto rápido.

## Arquitectura general

```
Navegador (HTML/CSS/JS módulos, sin framework)
   │  fetch /api/...  (cookie candyline.sid, 30 min)
   ▼
Express 5 (src/app.js) ── sin lógica de negocio
   │  1 sesión web = 1 conexión Oracle reservada (cola de promesas, COMMIT/ROLLBACK por petición)
   ▼
Oracle FREE  C##CANDYLINE
   ├─ escribe:  solo procedimientos de paquetes (pkg_pedidos, pkg_inventario, pkg_seguridad…)
   ├─ lee:      solo vistas VW_* / OV_* (capa de objetos)
   └─ trazas:   AUDITORIAS + log plano UTL_FILE (C:\CandyLine\logs) + BITACORA_EXCEPCIONES
```

## Stack técnico

- **Node 22** (ES modules, `process.loadEnvFile`, `node:test`)
- **Express 5** + **express-session** (MemoryStore)
- **node-oracledb (modo thin)**: pool de 5 conexiones, proxy de usuario en modo prueba
- **bcryptjs**: las contraseñas de la base son hashes `$2y$` (PHP); se comparan como `$2b$`
- **Frontend**: HTML/CSS/JS sin framework; `public/css/styles.css` es copia sin cambios del prototipo `Desktop\Candyline`

## URLs y endpoints

| Servicio | URL |
|---|---|
| App (base real) | `npm start` → http://localhost:3000 |
| App (esquema de prueba) | `npm run start:prueba` → http://localhost:3000 |
| API | `/api/...` (ver `src/rutas/*.js`; cada archivo documenta sus rutas) |
| Base | `localhost:1521/FREE`, esquema `C##CANDYLINE` |

## Componentes desplegados

| Componente | Cómo se despliega |
|---|---|
| App Node | Manual en el equipo local (`npm start`). Sin despliegue en servidor (ver ⏳ Diferido). |
| Scripts de base `sql/*.sql` | `npm run bd:aplicar -- --confirmo` ([scripts/aplicar-sql.js](scripts/aplicar-sql.js)), **solo con OK explícito** de Camila Loaiza. Además se copian a los maestros `CANDYLINE_script_completo.sql` / `CANDYLINE_datos_iniciales.sql`. |
| Esquema de prueba `C##CANDYLINE_PRUEBA_WEB` | `npm run bd:prueba:crear` / `npm run bd:prueba:borrar` (requiere sqlplus con `/ as sysdba`). |

## Decisiones de arquitectura clave

| Decisión | Razón |
|---|---|
| El servidor no tiene lógica de negocio: escribe con procedimientos y lee de VW_*/OV_* | La base ya concentra reglas, auditoría y errores; la web no debe duplicarlas ni saltárselas. |
| Excepciones documentadas: (a) login lee `usuarios`; (b) `UPDATE errores` tras `sp_verificar_permiso('CONFIG_GESTIONAR')`; (c) lectura de AUDITORIAS y BITACORA_EXCEPCIONES | No existen procedimientos/vistas para esas operaciones; cada excepción está comentada en su archivo. |
| 1 sesión web = 1 sesión Oracle (`sp_establecer_usuario` una sola vez) | La auditoría y `fn_usuario_actual` dependen del contexto de sesión Oracle. |
| Errores ORA-2xxxx se muestran con su código en pantalla | Pedido explícito: el código ayuda a soporte y a la socialización. |
| Pruebas contra un esquema temporal vía proxy (`NO AUTHENTICATION` + `CONNECT THROUGH`) | Nunca se prueba contra la base real; no hay contraseña nueva que guardar. |

## Iteraciones planificadas

| # | Objetivo | Estado |
|---|---|---|
| 1.1 | App web completa de operación + trazabilidad (auditoría, excepciones, capa de objetos) | 🔨 Lista: código probado (71 tests) y scripts aplicados en `C##CANDYLINE` (2026-12-04). Falta recorrido visual de Camila Loaiza |

## Bitácora de iteraciones

### Iteración 1.1 — App web sobre C##CANDYLINE con trazabilidad

| | |
|---|---|
| **Fecha** | 2026-12-04 |
| **Estado** | 🔨 Lista: 71 tests en verde; `sql/01` y `sql/02` aplicados en `C##CANDYLINE` el 2026-12-04 con OK de Camila Loaiza; scripts maestros y LEEME actualizados. Pendiente: recorrido visual en navegador. |
| **Objetivo** | Pasar del prototipo estático (`Desktop\Candyline`) a una app conectada a la base real, sin lógica en el servidor, y sumar pantallas de trazabilidad (auditoría, excepciones ocurridas, catálogo de mensajes) y una demo de la capa de objetos. |

#### Qué se hizo
- **Backend** ([src/](src/)):
  - [config.js](src/config.js) (lee `.env`; en `--prueba` conecta como `C##CANDYLINE[C##CANDYLINE_PRUEBA_WEB]`).
  - [bd/pool.js](src/bd/pool.js) (poolMax 5; si no hay conexión libre → NJS-040 → 503).
  - [bd/sesiones.js](src/bd/sesiones.js) (gestor 1 sesión web = 1 conexión, cola de promesas, COMMIT/ROLLBACK, vencimiento a 30 min con `sp_cerrar_sesion`).
  - [errores.js](src/errores.js) (traducción ORA → HTTP: -20001→401, -20003→403, otros -20xxx→422 `{codigo,mensaje}`, caída de base→503, resto→500 "Error interno").
  - [autenticacion.js](src/autenticacion.js), [menu.js](src/menu.js) (árbol desde `sp_menu_usuario`), [logPlano.js](src/logPlano.js), [validacion.js](src/validacion.js).
  - Rutas en [src/rutas/](src/rutas/): sesión, catálogos, inventario, pedidos/pagos/entregas/recibos, reportes, trazabilidad, objetos. Toda ruta de lectura verifica permiso en la base antes de consultar.
  - [servidor.js](src/servidor.js): barrido de sesiones cada minuto; al apagar cierra sesiones Oracle y pool.
- **Frontend** ([public/](public/)): login, shell con menú en árbol desde la base, router por hash. Rutas del menú sin pantalla muestran "Pendiente (diferido)".
  - Pantallas: inicio, productos (solo lectura con métodos de OV_PRODUCTOS), compras, ajustes, kardex, nuevo pedido, pedidos (detalle con solo las transiciones válidas según `fn_transicion_valida`, historial), pagos, entregas, recibos (cliente/domiciliario, imprimir y copiar para WhatsApp), reportes de ventas y domiciliarios.
  - Trazabilidad: auditoría (paginada a 50, filtros, antes/después resaltando cambios, panel del log plano con nota de UTL_FILE no transaccional), excepciones (Ocurridas con filtros, más frecuentes y pila de llamadas; Catálogo editable con CONFIG_GESTIONAR; `/errores` abre esta pantalla), capa de objetos (consultas 5.1–5.6 con su SQL).
  - Estilos nuevos en [extra.css](public/css/extra.css); `styles.css` del prototipo sin cambios.
- **Base de datos (scripts versionados, aplicados en C##CANDYLINE el 2026-12-04 con [scripts/aplicar-sql.js](scripts/aplicar-sql.js))**:
  - [sql/01_menu_trazabilidad_objetos.sql](sql/01_menu_trazabilidad_objetos.sql) (idempotente): menús Auditoría, Excepciones y Capa de objetos bajo Administración con USUARIOS_GESTIONAR.
  - [sql/02_bitacora_excepciones.sql](sql/02_bitacora_excepciones.sql): tabla BITACORA_EXCEPCIONES (índices por fecha y código), `sp_registrar_excepcion` privado con `PRAGMA AUTONOMOUS_TRANSACTION` llamado desde `pkg_errores.sp_lanzar` antes del RAISE (si registrar falla, no bloquea la excepción original), trigger de inmutabilidad + error -20093, y BITACORA_EXCEPCIONES excluida de los triggers genéricos de auditoría en `pkg_mantenimiento`.
- **Pruebas**: [scripts/bd-prueba.js](scripts/bd-prueba.js) crea/borra `C##CANDYLINE_PRUEBA_WEB` (instala script completo, datos iniciales, `sql/*.sql` y [semilla](tests/bd/semilla-prueba.sql); guarda el tamaño del log del día y al borrar quita las líneas que escribió el usuario de prueba). Credenciales de prueba en [tests/bd/credenciales-prueba.js](tests/bd/credenciales-prueba.js).

#### Decisiones tomadas (con el usuario)
- Carpeta del proyecto `Desktop\Candyline1`, separada del prototipo, que no se modifica (Camila Loaiza).
- Esquema de prueba renombrado a `C##CANDYLINE_PRUEBA_WEB` porque otra sesión de trabajo usó/modificó `C##CANDYLINE_PRUEBA` mientras corrían las pruebas (Camila Loaiza eligió esperar y renombrar).
- `sp_registrar_excepcion` es **privado** del body de `pkg_errores`: la especificación del paquete no cambia, así nada que dependa de ella se invalida.
- Excepción (c) de lectura directa sobre AUDITORIAS y BITACORA_EXCEPCIONES: no hay vistas para ellas; son solo lectura y protegidas por USUARIOS_GESTIONAR.
- La consulta 5.5 usa `REFTOHEX(p.cliente)` + `p.cliente.nombre` en lugar de VALUE/DEREF (el driver no serializa objetos); la 5.6 cruza con la tabla PEDIDOS a propósito porque compara contra ella.
- `ERRORES.TIPO` se muestra con los valores reales de la base (NEGOCIO / PREDEFINIDA / NO_PREDEFINIDA).
- Tras la migración `restaurar_roles` (otra sesión, 2026-12-04 ~19:43) la semilla inserta usuarios con `rol_id` desde ROLES; la consulta 5.4 explica la cadena usuario → rol → perfil → permisos.

#### ⏳ Diferido — NO perder
- ~~⏳ **Aplicar `sql/01` y `sql/02` en C##CANDYLINE**~~ → ejecutado 2026-12-04 con OK de Camila Loaiza (ver Verificación). Maestros actualizados (`CANDYLINE_script_completo.sql` con el script 02 al final, `CANDYLINE_datos_iniciales.sql` con -20093 y los 3 menús, `CANDYLINE_LEEME.md` conteos + sección 15); respaldos `CANDYLINE_*_ANTES_trazabilidad_web.*`.
- ⏳ **CRUD de datos maestros** (categorías, unidades, proveedores, clientes, usuarios, perfiles, menús, métodos de pago, zonas) — aparecen en el menú como "Pendiente (diferido)". Fuera de alcance de 1.1; retomar en 1.2.
- ⏳ **Escrituras vía OV_* con triggers INSTEAD OF** — hoy las vistas de objetos son solo lectura (ORA-42399) y se escribe por procedimientos. Analizar si vale la pena.
- ⏳ **Sesiones persistentes** — MemoryStore: reiniciar el servidor cierra todas las sesiones. Aceptable en uso local; revisar si se despliega.
- ⏳ **Despliegue** — hoy corre solo local. Si se despliega: Dockerfile + stack en Portainer + CI (política TI), y ojo que server4 es ARM.
- ⏳ **Esquema `C##CANDYLINE_PRUEBA` antiguo** — no se borró porque lo usó otra sesión. Decidir si se elimina (`DROP USER ... CASCADE`).
- ⏳ **Líneas residuales en el log plano** — en `C:\CandyLine\logs\auditoria_20261204.log` quedaron líneas de las primeras corridas con usuario `C##CANDYLINE_PRUEBA` (el estado de ese esquema se abandonó, así que el borrado no las limpia). Son inofensivas; limpiar a mano solo si molestan en la demo.
- ⏳ **Recorrido visual en navegador** — se verificó por HTTP (estáticos, cada endpoint por perfil, permisos); falta que Camila Loaiza recorra las pantallas en el navegador con `npm run start:prueba`.
- ⏳ **Usabilidad: la interfaz "no es tan intuitiva"** — observación de Camila Loaiza al abrir la app (2026-12-04). Falta precisar qué pantallas o flujos confunden (navegación del menú, flujo de fases del pedido, lenguaje técnico como códigos ORA o nombres de tablas en trazabilidad). Se difirió para no mezclarlo con el cierre de la iteración 1.1; retomar como iteración propia (1.2 o antes del CRUD de maestros) con un recorrido guiado por perfil.

#### Problemas encontrados y solución
- `process.loadEnvFile` trata `#` como comentario: `C##CANDYLINE` llegaba como `C` → los valores con `#` van entre comillas en `.env` / `.env.example`.
- Git Bash altera `"/ as sysdba"` → `MSYS_NO_PATHCONV=1` en las llamadas a sqlplus.
- Otra sesión cambió el modelo dos veces mientras se trabajaba (normalización 19:15 y restauración de roles ~19:43): la semilla y el cuerpo de `pkg_mantenimiento` en `sql/02` se regeneraron desde el código vigente y se verificó por diff que el único cambio es la exclusión de BITACORA_EXCEPCIONES.
- Test del reporte de ventas fallaba después de las 19:00: usaba `toISOString()` (UTC, ya era el día siguiente) → fecha local.

#### Verificación end-to-end
- **Base real `C##CANDYLINE`** (2026-12-04, `npm run bd:aplicar -- --confirmo`): objetos inválidos antes 0 / después 0, sin errores ORA/PLS/SP2. Quedaron: 3 menús nuevos (31 en total), `BITACORA_EXCEPCIONES` + 2 índices, `PKG_ERRORES`/`PKG_MANTENIMIENTO` válidos, `TRG_BITACORA_EXC_INMUTABLE` (único trigger de la tabla: sin `TRG_AUD_`), error -20093. Totales: 26 tablas, 37 índices adicionales, 45 triggers, 65 errores.
- **Scripts maestros actualizados**: se borró y recreó `C##CANDYLINE_PRUEBA_WEB` desde ellos → 0 errores, 0 inválidos, 23/23 de integración.
- **App en modo prueba** (`npm run start:prueba`): recorrido HTTP por los tres perfiles (estáticos, cada endpoint, permisos -20003). Pendiente el recorrido visual de Camila Loaiza.
- **App sobre la base real** (`npm start`): no probada aún; se puede usar con `admin@candyline.com` y su clave real.

#### Tests
Suite final: **71 tests** — 48 unitarios (`npm test`) + 23 de integración contra `C##CANDYLINE_PRUEBA_WEB` (`npm run bd:prueba:crear && npm run test:integracion`). Baseline anterior: 0 (proyecto nuevo).

---
