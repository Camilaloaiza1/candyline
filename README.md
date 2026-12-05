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
| Excepción (d): datos maestros con `INSERT`/`UPDATE` directos desde Node ([src/maestros.js](src/maestros.js)), columnas fijas, siempre tras `sp_verificar_permiso`; "quitar" = `ACTIVO = 0` | La base no tiene procedimientos para esas tablas y Camila Loaiza decidió no modificarla (2026-12-04). Auditoría, FECHA_ACT y TRG_PRODUCTOS_BIU siguen actuando porque son triggers. |
| Usuarios por paquete propio `PKG_USUARIOS` (sql/03); el hash bcrypt `$2y$` lo calcula Node | Camila Loaiza prefirió que los usuarios se escriban desde la base. Oracle no tiene bcrypt, así que el paquete recibe el hash y rechaza cualquier cosa que no lo sea (-20102). |
| Errores ORA-2xxxx se muestran con su código en pantalla | Pedido explícito: el código ayuda a soporte y a la socialización. |
| Pruebas contra un esquema temporal vía proxy (`NO AUTHENTICATION` + `CONNECT THROUGH`) | Nunca se prueba contra la base real; no hay contraseña nueva que guardar. |

## Iteraciones planificadas

| # | Objetivo | Estado |
|---|---|---|
| 1.1 | App web completa de operación + trazabilidad (auditoría, excepciones, capa de objetos) | 🔨 Lista: código probado (71 tests) y scripts aplicados en `C##CANDYLINE` (2026-12-04). Falta recorrido visual de Camila Loaiza |
| 1.2 | Datos maestros: categorías, unidades, métodos de pago, zonas, proveedores, clientes y productos (crear, editar, desactivar, reactivar) | 🔨 Lista (92 tests) |
| 1.3 | Seguridad: usuarios (clave bcrypt), roles, perfiles y permisos, menú | 🔨 Lista (106 tests); `sql/03` aplicado en `C##CANDYLINE` (2026-12-04) |
| 1.4 | Repaso de usabilidad: bandeja del día, siguiente paso del pedido, cliente nuevo en el pedido, sin jerga | 🔨 Lista (114 tests), solo frontend |
| 1.5 | Cierre de interfaz: filtro de fase desde la bandeja y último precio por proveedor | 🔨 Lista (116 tests), solo frontend y lecturas |
| 1.6 | Scripts maestros de la base versionados en `bd/` + generador del instalador | 🔨 Lista (118 tests) |
| 1.7 | Reglas de protección en la base: EFECTIVO y acceso a Administración (`sql/04`) | 🔨 Lista (124 tests); `sql/04` aplicado en `C##CANDYLINE` (2026-12-05) |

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

### Iteración 1.2 — Datos maestros editables sin tocar la base

| | |
|---|---|
| **Fecha** | 2026-12-04 |
| **Estado** | 🔨 Lista: 92 tests en verde contra `C##CANDYLINE_PRUEBA_WEB`. Sin cambios en la base de datos. |
| **Objetivo** | Terminar la interfaz: las opciones del menú de maestros mostraban "Pendiente (diferido)" (⏳ *CRUD de datos maestros* de la 1.1) y Productos era de solo lectura, así que no había cómo dar de alta productos, clientes o zonas desde la app. |

#### Qué se hizo
- [src/maestros.js](src/maestros.js): definición declarativa de 7 maestros (tabla, vista OV_* de lectura, permiso, campos con etiqueta/tipo/máximo/obligatorio, UNIQUE → campo). De ahí salen la validación, el SQL con columnas fijas (`INSERT … RETURNING id`, `UPDATE … WHERE id`) y la definición pública que usa el frontend para armar el formulario.
- [src/rutas/maestros.js](src/rutas/maestros.js): `GET /api/maestros/:nombre[/definicion]`, `POST`, `PUT /:id`, `PUT /:id/activo`. Los ORA-00001/01400/02290/02291/02292 se responden 422 con el mensaje de la tabla ERRORES (`pkg_errores.fn_mensaje`) y el campo afectado (p. ej. "Ya existe un registro con ese valor (Nombre)"). Productos sincroniza `PRODUCTOS_PROVEEDORES`.
- [src/errores.js](src/errores.js): un error de la app puede llevar `codigo` (se muestra el ORA en pantalla).
- [src/rutas/catalogos.js](src/rutas/catalogos.js): zonas también con CLIENTES_GESTIONAR y proveedores también con PRODUCTOS_GESTIONAR (los usan los formularios nuevos).
- Frontend: [public/js/vistas/maestros.js](public/js/vistas/maestros.js) (pantalla genérica: búsqueda, "Ver inactivos", crear/editar en modal, desactivar con confirmación, reactivar). Rutas nuevas en [app.js](public/js/app.js): `/categorias`, `/unidades`, `/proveedores`, `/clientes`, `/metodos-pago`, `/zonas`; `/productos` ahora es editable con sus columnas de ganancia y estado de stock. Estilos en [extra.css](public/css/extra.css).

#### Decisiones tomadas (con el usuario)
- **No tocar la base** (Camila Loaiza): sin paquete nuevo; escritura directa como excepción (d) documentada. Se descartó crear `PKG_MAESTROS`.
- **Quitar = desactivar** (`ACTIVO = 0`), nunca borrar; se puede reactivar (Camila Loaiza).
- **Productos editable** en esta iteración (Camila Loaiza); la existencia no se edita (la base la pone en 0 al crear y la cambian compras/ajustes).
- Orden de trabajo: maestros (1.2) → seguridad (1.3) → usabilidad (1.4) (Camila Loaiza).
- `PRODUCTOS_PROVEEDORES` sí se borra al quitar un proveedor del producto: es una relación, no un maestro.

#### ⏳ Diferido — NO perder
- ⏳ **Usuarios, roles, perfiles/permisos y menú** — quedan para la 1.3 (siguen mostrando "Pendiente (diferido)").
- ⏳ **Precio de referencia por proveedor** (`PRODUCTOS_PROVEEDORES.PRECIO_REFERENCIA`) — el formulario solo marca qué proveedores venden el producto; el precio no se edita. Retomar si se necesita para compras.
- ⏳ **Desactivar EFECTIVO** — la base busca el método 'EFECTIVO' por nombre; la pantalla lo advierte pero no lo impide (impedirlo sería lógica de negocio en Node). Si se vuelve un problema, la regla debería ir en la base.

#### Verificación end-to-end
- Recorrido HTTP en modo prueba: admin accede a los 7 maestros; vendedor solo a clientes (resto 403 `-20003`).
- La auditoría de la base registra los INSERT/UPDATE de los maestros (probado en integración).
- Pendiente: recorrido visual de Camila Loaiza en el navegador.

#### Tests
Suite final: **92 tests** = 61 unitarios (48 + 13: definición de maestros y código en errores) + 31 de integración (23 + 8 de maestros).

---

### Iteración 1.3 — Seguridad: usuarios, perfiles, roles y menú

| | |
|---|---|
| **Fecha** | 2026-12-04 |
| **Estado** | 🔨 Lista: 106 tests en verde; `sql/03` aplicado en `C##CANDYLINE` el 2026-12-04 con OK de Camila Loaiza; scripts maestros y LEEME (sección 16) actualizados. Pendiente: recorrido visual. |
| **Objetivo** | Terminar las pantallas de Administración que quedaban en "Pendiente": usuarios, perfiles y permisos, roles y menú. Con esto todas las opciones del menú tienen pantalla. |

#### Qué se hizo
- [sql/03_pkg_usuarios.sql](sql/03_pkg_usuarios.sql) (idempotente): paquete nuevo `PKG_USUARIOS` (`sp_crear_usuario`, `sp_actualizar_usuario`, `sp_cambiar_clave`, `sp_cambiar_mi_clave`, `sp_cambiar_estado`) y mensajes -20101..-20106 (correo repetido, clave que no es hash, id inexistente, autodesactivación, rol inexistente, dato inválido). `PKG_SEGURIDAD` no cambia.
- [src/autenticacion.js](src/autenticacion.js): `hashClave` (bcrypt con prefijo `$2y$`, como PHP) y `validarClaveNueva` (8 caracteres mínimo, 72 bytes máximo).
- [src/rutas/usuarios.js](src/rutas/usuarios.js): `/api/usuarios` (lista sin el hash, crear, editar, restablecer clave, activar/desactivar) y `PUT /api/sesion/clave` (cambiar la propia, verificando la actual).
- [src/maestros.js](src/maestros.js) + [src/rutas/maestros.js](src/rutas/maestros.js): perfiles (permisos en `PERFIL_PERMISOS`), roles y menú. Nuevas opciones de la definición: `soloAlCrear`, `sinActivo`, `soloEditar`, campo `opcion` y relaciones `refs` genéricas. Catálogo nuevo `/api/catalogos/permisos`.
- Frontend: [public/js/vistas/seguridad.js](public/js/vistas/seguridad.js) (Usuarios, Perfiles y permisos + pestaña Roles, Menú en árbol, "Cambiar mi clave" en el pie del menú lateral). La pantalla genérica de maestros soporta las nuevas opciones (permisos agrupados por módulo con casillas).

#### Decisiones tomadas (con el usuario)
- **Usuarios por la base** con `PKG_USUARIOS` (Camila Loaiza: "la idea es que se guarde en la base"). Se le explicó que la clave queda en `USUARIOS.CONTRASENA` en cualquier caso; la diferencia es quién escribe la tabla. El hash lo calcula Node porque Oracle no tiene bcrypt.
- **Cambia la clave el administrador (restablecer) y el propio usuario** (con su clave actual) (Camila Loaiza).
- **Perfiles editables con sus permisos; roles editables; catálogo de permisos solo lectura** (Camila Loaiza): los códigos de permiso los usa el código de la base.
- **Menú: solo nombre, orden, ícono y activar/desactivar** (Camila Loaiza); no se crean opciones ni se cambia ruta o permiso.
- El **nombre de un perfil no se cambia después de crearlo**: `PKG_SEGURIDAD` y `PKG_REPORTES` buscan el perfil `'DOMICILIARIO'` por nombre.
- Perfiles, roles y menú siguen la excepción (d) (DML directo, sin tocar la base), igual que la 1.2.
- "Cambiar mi clave" lee el hash del usuario en sesión para verificar la clave actual: misma lectura que la excepción (a) del login.

#### ⏳ Diferido — NO perder
- ~~⏳ **Aplicar `sql/03` en C##CANDYLINE**~~ → ejecutado 2026-12-04 con OK de Camila Loaiza (ver Verificación). Maestros actualizados (`CANDYLINE_script_completo.sql` con el script al final, `CANDYLINE_datos_iniciales.sql` con -20101..-20106, `CANDYLINE_LEEME.md` paquetes 8, errores 71 y sección 16); respaldos `CANDYLINE_*_ANTES_pkg_usuarios.*`.
- ⏳ **Protección contra quedarse sin acceso** — nada impide quitarle USUARIOS_GESTIONAR al perfil ADMINISTRADOR o desactivar el menú Administración, y el administrador perdería esas pantallas. Solo la base podría impedirlo de forma confiable (regla de negocio). Retomar si pasa o antes de producción.
- ⏳ **Políticas de clave** (complejidad, vencimiento, bloqueo por intentos fallidos) — fuera de alcance; hoy solo largo mínimo 8.

#### Verificación end-to-end
- Recorrido HTTP en modo prueba: admin accede a usuarios, perfiles, roles, menú y catálogo de permisos; domiciliario recibe 403 `-20003` en todo eso y puede usar "Cambiar mi clave".
- Todas las rutas del menú del administrador (25) tienen pantalla: ya no queda ninguna "Pendiente".
- **Base real** (`npm run bd:aplicar -- --confirmo 03_pkg_usuarios.sql`): inválidos 0 → 0; `PKG_USUARIOS` válido; 71 mensajes de error.
- **Maestros actualizados**: esquema de prueba recreado desde ellos → 0 errores, 0 inválidos, 106/106.
- Pendiente: recorrido visual de Camila Loaiza.

#### Tests
Suite final: **106 tests** = 69 unitarios (61 + 8: claves y definiciones de seguridad) + 37 de integración (31 + 6: usuarios por PKG_USUARIOS, -20101, -20104, -20102 directo en la base, perfiles/roles/menú, permisos del vendedor).

---

### Iteración 1.4 — Repaso de usabilidad: la app dice qué sigue

| | |
|---|---|
| **Fecha** | 2026-12-04 |
| **Estado** | 🔨 Lista: 114 tests en verde. Solo frontend, **sin cambios en la base**. Pendiente: recorrido visual de Camila Loaiza. |
| **Objetivo** | Responder a "no es tan intuitiva" (Camila Loaiza, iteración 1.1): que cada perfil vea al entrar qué tiene pendiente, que el pedido diga cuál es el siguiente paso, y quitar el lenguaje técnico de las pantallas de uso diario. |

#### Qué se hizo
- [public/js/flujo.js](public/js/flujo.js) (nuevo, lógica pura y probada): `clasificarBandeja`, `pasosPedido`, `siguientePaso`, `etiquetaColumna`.
- **Inicio como bandeja del día** ([inventario.js](public/js/vistas/inventario.js)):
  - Quien vende ve tres columnas con los pedidos más antiguos primero y enlace a cada uno: por empacar, por entregar (dice si falta domiciliario) y por cobrar o cerrar.
  - El domiciliario ve sus entregas pendientes.
  - Los productos por agotar solo se muestran a quien vende o maneja inventario o productos.
  - Usa `/api/pedidos?fase=CURSO` y `/api/entregas`, que ya existían.
- **Detalle del pedido** ([ventas.js](public/js/vistas/ventas.js)):
  - Barra de fases: 4 pasos a domicilio, 3 en tienda.
  - Recuadro "Siguiente paso" con un solo botón principal y una frase de ayuda. Los demás cambios (p. ej. cancelar) quedan como "Otras acciones".
  - "Marcar pagado" ya no se ofrece con saldo. Cuando un pago cubre el saldo, el aviso dice "márcalo como pagado".
- **Nuevo pedido**:
  - Búsqueda de cliente por nombre, documento o teléfono.
  - "＋ Cliente nuevo" abre el mismo formulario de Clientes (`nuevoRegistro` exportado de [maestros.js](public/js/vistas/maestros.js)) y deja elegido al cliente creado.
  - Se quitó el texto viejo "gestión de clientes diferida".
- **Aviso al salir con un pedido a medio armar**: guardia de salida (`salida` en [util.js](public/js/util.js), consultada por [app.js](public/js/app.js)). Pregunta antes de cambiar de pantalla, antes de "Salir" y al cerrar la pestaña.
- **Sin jerga en las pantallas**:
  - Se quitaron los nombres de paquetes (`pkg_*`), "bcrypt", UTL_FILE, DBMS_UTILITY, "transacción autónoma" y "log plano".
  - Auditoría muestra Creó/Modificó/Eliminó y nombres de tabla legibles. Los filtros siguen enviando el valor real.
  - Los códigos ORA se conservan. La pantalla "Capa de objetos" sigue siendo técnica a propósito.
- **Reportes legibles** ([reportes.js](public/js/vistas/reportes.js)):
  - Encabezados en español y las columnas útiles primero.
  - Fase y tipo de entrega en palabras.
  - KPIs de entregas y efectivo en el reporte de domiciliarios.
  - `tablaDinamica` acepta `orden`, `etiqueta`, `formato` y `vacioT/vacioS`. Una columna nueva del cursor aparece al final, no se pierde.
- **Mensajes vacíos que dicen qué hacer** en pedidos, pagos, compras, kardex, usuarios, catálogo de errores, recibos y Nuevo pedido sin productos.

#### Decisiones tomadas (con el usuario)
- **Los 7 puntos, en ese orden** (Camila Loaiza).
- **Sin tocar la base**: todo sale de endpoints existentes. La base sigue validando las transiciones; `siguientePaso` solo sugiere.
- El aviso de salida usa el diálogo nativo del navegador (`confirm`), porque el router por hash necesita una respuesta inmediata.

#### ⏳ Diferido — NO perder
- ⏳ **Recorrido visual de la 1.4 en el navegador** — la revisión se hizo leyendo el código y con pruebas. Camila Loaiza debe recorrer Inicio con los tres perfiles, el detalle de un pedido en cada fase y Nuevo pedido con "＋ Cliente nuevo". Retomar antes de dar por cerradas 1.1–1.4.
- ⏳ **Filtro de fase al entrar desde la bandeja** — "Ver los N" lleva a la lista general de Pedidos sin pre-filtrar por fase, porque el router no pasa parámetros. Retomar si la bandeja suele pasar de 5 pedidos por columna.
- ~~⏳ Usabilidad: la interfaz "no es tan intuitiva" (1.1)~~ → atendido en esta iteración, salvo el recorrido visual.

#### Verificación end-to-end
- Los 7 módulos del frontend cargan sin errores de importación y `/js/flujo.js` se sirve bien.
- En el esquema de prueba no hay pedidos en curso: la bandeja vacía queda pendiente de verla en el recorrido visual.

#### Tests
Suite final: **114 tests** = 77 unitarios (69 + 8 de [tests/unit/flujo.test.js](tests/unit/flujo.test.js): bandeja, pasos, siguiente paso incluido el caso -20019, encabezados) + 37 de integración (sin cambios).

---

### Iteración 1.5 — Cierre de interfaz: filtro desde la bandeja y precio por proveedor

| | |
|---|---|
| **Fecha** | 2026-12-04 |
| **Estado** | 🔨 Lista: 116 tests en verde. Sin cambios en la base (solo lecturas nuevas de `OV_PRODUCTOS`). Pendiente: recorrido visual. |
| **Objetivo** | Cerrar los ⏳ de interfaz que quedaban: *Filtro de fase al entrar desde la bandeja* (1.4) y *Precio de referencia por proveedor* (1.2). |

#### Qué se hizo
- **Filtro de fase por enlace**:
  - [app.js](public/js/app.js) entrega a la vista lo que va después de `?` en el hash (`ctx.query`).
  - `faseDeEnlace` en [flujo.js](public/js/flujo.js) valida la fase: un valor desconocido vuelve a "en curso".
  - La bandeja de Inicio enlaza a `#/pedidos?fase=PEDIDO` y `#/pedidos?fase=EMPACADO`, y la lista de Pedidos abre con ese filtro.
- **Último precio pagado a cada proveedor**:
  - `OV_PRODUCTOS` arma `precios_proveedor` con `JSON_ARRAYAGG` sobre la colección `t_proveedor_producto` ([src/maestros.js](src/maestros.js)).
  - La ruta genérica entrega como arreglo las columnas declaradas en `def.json` ([src/rutas/maestros.js](src/rutas/maestros.js)).
  - La lista de Productos lo muestra por proveedor, y el formulario lo muestra junto a cada casilla ("último $X" / "sin compras aún"), solo lectura.

#### Decisiones tomadas (con el usuario)
- **Alcance: solo interfaz** (Camila Loaiza). Reglas en la base, despliegue y limpieza siguen diferidos.
- **El precio de referencia solo se muestra** (Camila Loaiza). `TRG_DETALLES_COMPRA_AI` ya lo actualiza en cada compra con el precio pagado, así que editarlo a mano duraría hasta la siguiente compra.

#### ⏳ Diferido — NO perder
- ~~⏳ Filtro de fase al entrar desde la bandeja (1.4)~~ → hecho en esta iteración.
- ~~⏳ Precio de referencia por proveedor (1.2)~~ → resuelto como **solo lectura**: no se edita porque lo escribe la compra.
- Siguen abiertos (ver 1.1–1.4):
  - recorrido visual
  - reglas en la base: EFECTIVO, no quedarse sin acceso, políticas de clave
  - despliegue y sesiones persistentes
  - esquema viejo `C##CANDYLINE_PRUEBA` y líneas residuales del log
  - escrituras por INSTEAD OF

#### Verificación end-to-end
- App de prueba reiniciada:
  - `GET /api/maestros/productos` trae `precios_proveedor`: con precio donde hubo compras y `null` donde no.
  - La definición de productos expone `precios`.

#### Tests
Suite final: **116 tests** = 78 unitarios (77 + 1: `faseDeEnlace`) + 38 de integración (37 + 1: el precio aparece tras una compra y es `null` antes).

---

### Iteración 1.6 — Scripts maestros de la base versionados en el repo

| | |
|---|---|
| **Fecha** | 2026-12-05 |
| **Estado** | 🔨 Lista: 118 tests en verde. Sin cambios en la base. |
| **Objetivo** | El instalador `CANDYLINE_instalacion_completa.sql` que Camila Loaiza tenía en Descargas estaba **viejo**: se generó el 2026-12-04 a las 20:45, antes de agregar `PKG_USUARIOS`, y en una máquina nueva las pantallas de usuarios fallarían. La causa de fondo es que los maestros vivían solo en `~/recursos_temporales`, sin versión. |

#### Qué se hizo
- Carpeta nueva [bd/](bd/) con los maestros:
  - [CANDYLINE_script_completo.sql](bd/CANDYLINE_script_completo.sql)
  - [CANDYLINE_datos_iniciales.sql](bd/CANDYLINE_datos_iniciales.sql)
  - [CANDYLINE_LEEME.md](bd/CANDYLINE_LEEME.md)
  - el generador [generar-instalacion.sh](bd/generar-instalacion.sh)
- `npm run bd:instalador` genera el instalador único en `~/recursos_temporales/` (es un archivo generado, no va al repo). Sale idéntico al anterior salvo la línea de cabecera, y ahora sí trae `PKG_USUARIOS` y espera 8 paquetes.
- [src/config.js](src/config.js): sin `RUTA_SCRIPTS_BD`, `npm run bd:prueba:crear` lee los maestros de `bd/`. En [.env.example](.env.example) la variable quedó como opcional.
- El LEEME explica el comando nuevo y advierte del instalador viejo.

#### Decisiones tomadas (con el usuario)
- **Versionar los scripts** (Camila Loaiza, opción recomendada).
- **La copia buena es `bd/`**. Las de `~/recursos_temporales` (incluidos los respaldos `*_ANTES_*`) quedan como historial y no se vuelven a editar.

#### Problemas encontrados y solución
- **"No veo en la base los cambios de la interfaz"** (Camila Loaiza):
  - Causa: la app que estaba abierta en `localhost:3000` era la que Claude dejó en **modo prueba** (`--prueba`), que escribe en `C##CANDYLINE_PRUEBA_WEB` y no en `C##CANDYLINE`. Además, 1.4 y 1.5 solo cambiaron pantallas: no crean nada en la base hasta que se usan.
  - Solución: se reinició la app contra la base real (`npm start`, sin "MODO PRUEBA").
  - Regla desde ahora: tras verificar en modo prueba, dejar la app en modo real o apagada, y decir siempre en cuál quedó.
- **Instalador viejo en Descargas** → resuelto con esta iteración (ver Objetivo).

#### ⏳ Diferido — NO perder
- ⏳ **Quitar `RUTA_SCRIPTS_BD` del `.env` de Camila Loaiza** — hoy apunta a `~/recursos_temporales` y tiene prioridad sobre `bd/`. Lo edita ella, porque el `.env` tiene su clave. Mientras no se quite, `bd:prueba:crear` usa las copias viejas.
- ⏳ **Reemplazar o borrar el instalador viejo de Descargas** — lo decide Camila Loaiza. El bueno está en `~/recursos_temporales/CANDYLINE_instalacion_completa.sql`.

#### Tests
Suite final: **118 tests** = 80 unitarios (78 + 2 de [tests/unit/config.test.js](tests/unit/config.test.js): ruta por defecto `bd/` y presencia de los maestros) + 38 de integración (sin cambios).

---

### Iteración 1.7 — Reglas de protección en la base (EFECTIVO y acceso a Administración)

| | |
|---|---|
| **Fecha** | 2026-12-05 |
| **Estado** | 🔨 Lista: 124 tests en verde. `sql/04` aplicado en `C##CANDYLINE` el 2026-12-05 con OK de Camila Loaiza; maestros de `bd/` e instalador actualizados. |
| **Objetivo** | Cerrar los ⏳ *Desactivar EFECTIVO* (1.2) y *Protección contra quedarse sin acceso* (1.3). Ahora que la app se usa contra la base real, una edición desde los maestros podía dejar el sistema sin pantalla para arreglarse. |

#### Qué se hizo
- [sql/04_reglas_proteccion.sql](sql/04_reglas_proteccion.sql) (idempotente):
  - Mensajes **-20107** `SIN_ACCESO_ADMINISTRACION` y **-20108** `EFECTIVO_REQUERIDO`.
  - Paquete `PKG_REGLAS` con 3 comprobaciones.
  - 7 triggers **de sentencia** `TRG_REGLA_*` sobre usuarios, roles, perfiles, perfil_permisos, permisos, menus y metodos_pago.
- Qué protegen las reglas:
  - Siempre queda al menos un usuario activo con un perfil activo que tenga `USUARIOS_GESTIONAR`.
  - Usuarios y Perfiles del menú (y su grupo) siguen visibles.
  - EFECTIVO existe y está activo.
- La app no cambió: muestra el error con su código, como cualquier -20xxx.
- [tests/integracion/reglas.test.js](tests/integracion/reglas.test.js): 6 pruebas.
  - Comprueban que cada regla salta y que el request se deshace completo.
  - Comprueban que las demás opciones se siguen editando.
- Maestros en `bd/`:
  - Script completo con la sección agregada.
  - Datos iniciales con -20107/-20108.
  - LEEME: sección 17, 9 paquetes y 52 triggers.
  - El generador espera PACKAGE 9 y TRIGGER 52.

#### Decisiones tomadas (con el usuario)
- **Las reglas van en la base, no en Node** (criterio del proyecto: sin lógica de negocio en el servidor). Así valen también desde SQL Developer.
- **Triggers de sentencia que revisan el estado final**, en vez de triggers por fila, porque:
  - evitan ORA-04091 (tabla mutante);
  - cubren cualquier camino que lleve a la falla: quitar el permiso, desactivar perfil, rol o usuario, u ocultar el menú.
- Solo UPDATE y DELETE: los INSERT no rompen las reglas y la carga inicial sigue igual.
- **Aplicar en la base real**: OK de Camila Loaiza tras ver el script. Antes se verificó, solo leyendo, que la base ya cumplía las reglas.

#### Problemas encontrados y solución
- **La primera corrida de las pruebas (sin `sql/04` instalado) dejó el esquema de prueba sin administración.**
  - Síntoma: desactivó EFECTIVO, el perfil ADMINISTRADOR y el menú Administración, y 18 pruebas fallaron en cascada.
  - Es justo el daño que la regla previene.
  - Solución: se recreó el esquema de prueba y las pruebas ahora deshacen su cambio si una regla no salta.
  - `C##CANDYLINE` no se tocó.

#### Verificación end-to-end
- `npm run bd:aplicar -- --confirmo 04_reglas_proteccion.sql`:
  - inválidos 0 → 0;
  - `PKG_REGLAS` y los 7 `TRG_REGLA_*` VALID;
  - 9 paquetes, 52 triggers, 73 mensajes de error.
- Esquema de prueba recreado **desde los maestros de `bd/`**: 0 inválidos, 124/124.
- Nota operativa: hoy hay **un solo administrador** activo (`admin@candyline.com`), que no se puede desactivar ni cambiar de rol hasta que exista otro.

#### ⏳ Diferido — NO perder
- ~~⏳ Desactivar EFECTIVO (1.2)~~ → resuelto con -20108.
- ~~⏳ Protección contra quedarse sin acceso (1.3)~~ → resuelto con -20107.
- ⏳ **Bloqueo por intentos fallidos / vencimiento de clave** (parte de *Políticas de clave*, 1.3).
  - Requiere columnas nuevas en `USUARIOS` y cambiar el login.
  - Queda como decisión aparte de Camila Loaiza.

#### Tests
Suite final: **124 tests** = 80 unitarios (sin cambios) + 44 de integración (38 + 6 de reglas).

---
