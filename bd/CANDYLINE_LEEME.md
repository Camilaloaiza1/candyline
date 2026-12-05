# Base de datos Candy Line — Guía de instalación y referencia

Base de datos Oracle del **Software para la gestión de ventas e inventario de Candy Line** (PPI 2026).
Candy Line es un emprendimiento de Aranjuez (Medellín) que vende golosinas, galletas, mermeladas y
otros dulces, con entrega a domicilio o recogida en tienda. Esta base de datos reemplaza el cuaderno
donde hoy se anotan pedidos, clientes, pagos y domicilios.

Este documento acompaña a los archivos **`CANDYLINE_script_completo.sql`** (estructura) y
**`CANDYLINE_datos_iniciales.sql`** (catálogos obligatorios, mensajes de error y menú) y explica:

1. [Cómo instalar la base de datos en otro equipo](#1-instalación-en-otro-equipo)
2. [Cómo se usa (flujo de trabajo con ejemplos)](#2-cómo-se-usa)
3. [Qué es cada tabla y para qué sirve](#3-tablas)
4. [Vistas, paquetes (funciones y procedimientos) y triggers](#4-vistas)
5. [Reglas de negocio y errores](#8-reglas-de-negocio-que-garantiza-la-base-de-datos)
6. [Tabla de errores, excepciones, log plano y menú](#10-tabla-de-errores-y-excepciones-2026-12-03)
7. [Capa objeto-relacional: tipos, herencia, REF y colecciones](#13-capa-objeto-relacional-2026-12-03)
8. [Normalización: tablas y columnas sin redundancia](#14-normalización-2026-12-04)

> Autores del proyecto: Camila Loaiza, Ximena Barrera Mejía y Jonathan Pino.
> Script extraído el 2026-11-24 de Oracle 26ai Free (esquema `C##CANDYLINE`) y regenerado el
> 2026-12-02 tras la reducción de triggers (55 → 41) y el empaquetado de las 34 funciones y
> procedimientos en 5 paquetes. Regenerado de nuevo el 2026-12-03 al agregar la tabla de errores,
> el log plano de auditoría y el menú en la base de datos (secciones 10 a 12).
> El 2026-12-04 se normalizó: se quitaron columnas redundantes y el `SUBTOTAL` de los detalles
> pasó a columna virtual; la tabla `ROLES` se conservó (sección 14).

---

## Contenido del script

| Objeto | Cantidad | Para qué |
|---|---|---|
| Secuencias | 2 | Consecutivos de pedidos (`CL-000001`) y compras (`CO-000001`) |
| Tablas | 26 | Los datos del negocio + `ERRORES` (mensajes), `MENUS` (menú de la aplicación) y `BITACORA_EXCEPCIONES` (sección 15) |
| Índices adicionales | 37 | Acelerar búsquedas y llaves foráneas (los de PK/UNIQUE se crean con la tabla) |
| Llaves foráneas | 35 | Integridad referencial entre tablas |
| Vistas | 7 + 16 | 7 consultas listas (inventario, kardex, pedidos, recibos) + 16 vistas de objetos `OV_*` (sección 13) |
| Paquetes | 9 | `PKG_SEGURIDAD`, `PKG_INVENTARIO`, `PKG_PEDIDOS`, `PKG_REPORTES`, `PKG_MANTENIMIENTO`, `PKG_ERRORES`, `PKG_AUDITORIA`, `PKG_USUARIOS` (sección 16), `PKG_REGLAS` (sección 17) |
| Triggers | 52 | Reglas automáticas: inventario, totales, fases, auditoría, inmutabilidad + 7 de protección `TRG_REGLA_*` (sección 17) |
| Tipos de objeto | 30 + 7 cuerpos | Capa objeto-relacional: herencia, REF, colecciones y métodos (sección 13) |

---

## 1. Instalación en otro equipo

> **Forma rápida (desde 2026-12-04): un solo script.** Conectado como `SYS` (AS SYSDBA) o `SYSTEM`,
> abra **`CANDYLINE_instalacion_completa.sql`** y ejecútelo con **F5**. Pide usuario dueño
> (por defecto `C##CANDYLINE`), contraseña, cadena de conexión (`localhost:1521/FREE`), carpeta del
> log y hash bcrypt del admin; luego hace solo los pasos 1.2 a 1.5. Si el usuario ya existe, se
> detiene sin tocar nada. Ese archivo **se genera** con `npm run bd:instalador` (repo Candyline1,
> `bd/generar-instalacion.sh`; queda en `~/recursos_temporales/`) a partir de
> `CANDYLINE_script_completo.sql` y `CANDYLINE_datos_iniciales.sql`: regenérelo cada
> vez que esos dos cambien. Probado 2026-12-04 en un esquema temporal: 0 errores, 0 inválidos,
> mismos objetos que `C##CANDYLINE`. Los pasos manuales de abajo siguen sirviendo como referencia.
>
> **Desde 2026-12-05 la copia buena de este LEEME, del script completo, de los datos iniciales y
> del generador está versionada en `bd/` del repo Candyline1.** Un instalador generado el
> 2026-12-04 a las 20:45 quedó sin `PKG_USUARIOS`: descártelo y use uno regenerado.

### 1.1 Requisitos

- **Oracle 19c o superior** (Oracle 21c XE, 23ai Free o 26ai Free sirven). El script usa columnas
  `IDENTITY` y `JSON_OBJECT`, que no existen en versiones viejas.
- **SQL Developer** (o SQLcl / SQL*Plus).

### 1.2 Crear el usuario dueño del esquema

Conectado como `SYSTEM` o `SYS`, crear el usuario donde quedarán las tablas.

**Opción recomendada — en la base "pluggable" (PDB):** permite un nombre normal, sin `C##`.
Conéctese al servicio `FREEPDB1` (Oracle Free) o `XEPDB1` (Oracle XE) y ejecute:

```sql
CREATE USER candyline IDENTIFIED BY "UnaClaveSegura123";
GRANT CREATE SESSION, CREATE TABLE, CREATE SEQUENCE, CREATE VIEW,
      CREATE PROCEDURE, CREATE TRIGGER TO candyline;
ALTER USER candyline QUOTA UNLIMITED ON USERS;
```

**Opción alterna — igual que el equipo original (contenedor raíz `FREE`/`XE`):** ahí Oracle obliga a
que el nombre empiece por `C##`:

```sql
CREATE USER c##candyline IDENTIFIED BY "UnaClaveSegura123";
GRANT CREATE SESSION, CREATE TABLE, CREATE SEQUENCE, CREATE VIEW,
      CREATE PROCEDURE, CREATE TRIGGER TO c##candyline;
ALTER USER c##candyline QUOTA UNLIMITED ON USERS;
```

> El script **no** trae el nombre del esquema en los objetos, así que funciona igual con cualquiera
> de los dos usuarios.

**Directorio del log plano de auditoría (desde 2026-12-03).** La auditoría también se escribe en un
archivo de texto en el servidor (sección 11). Como DBA:

1. Cree la carpeta en el equipo donde corre Oracle, por ejemplo `C:\CandyLine\logs`, y dele permiso
   de **Modificar** a la cuenta del servicio de Oracle (en Oracle Free: `NT SERVICE\OracleServiceFREE`):

```powershell
New-Item -ItemType Directory -Force C:\CandyLine\logs
icacls C:\CandyLine\logs /grant "NT SERVICE\OracleServiceFREE:(OI)(CI)M"
```

2. Registre la carpeta en Oracle y désele permiso al usuario dueño:

```sql
CREATE OR REPLACE DIRECTORY candyline_log_dir AS 'C:\CandyLine\logs';
GRANT READ, WRITE ON DIRECTORY candyline_log_dir TO candyline;   -- o c##candyline
```

> Si se omite este paso el sistema sigue funcionando (la auditoría queda en la tabla), pero no se
> escribe el archivo. `EXEC pkg_auditoria.sp_probar_log;` muestra el error si algo falta.

### 1.3 Ejecutar el script de estructura

1. En SQL Developer cree una conexión con el usuario del paso anterior.
2. Abra `CANDYLINE_script_completo.sql` (**Archivo → Abrir**).
3. Ejecútelo con **F5 — "Ejecutar script"**. **No** use Ctrl+Enter: ese botón ejecuta solo una sentencia.
4. Al terminar, revise que no haya objetos inválidos:

```sql
SELECT object_type, object_name FROM user_objects WHERE status = 'INVALID';
```

Si aparece alguno, recompile todo y vuelva a consultar:

```sql
EXEC DBMS_UTILITY.COMPILE_SCHEMA(USER, FALSE);
```

> Es normal que durante la ejecución salgan avisos de compilación en algunas vistas o
> procedimientos, porque se crean antes que otros objetos de los que dependen. La recompilación
> de arriba los deja válidos.

### 1.4 Cargar los datos iniciales (obligatorio)

El script crea **solo la estructura, sin datos**. El sistema **no funciona** sin estos catálogos,
porque los triggers y procedimientos los buscan por nombre (por ejemplo, la fase `'PEDIDO'` o el
método de pago `'EFECTIVO'`). Abra **`CANDYLINE_datos_iniciales.sql`**, reemplace `<HASH_BCRYPT>` y
ejecútelo con F5. Además de lo que se muestra abajo, ese archivo carga el **catálogo de mensajes de
error** (71 filas, sección 10) y el **menú** (31 opciones, sección 12).

> **Si usa SQL\*Plus o SQLcl** en lugar de SQL Developer, configure antes `NLS_LANG` con `AL32UTF8`
> (en Windows: `set NLS_LANG=SPANISH_SPAIN.AL32UTF8`); si no, las tildes de los mensajes quedan
> dañadas (`nÃºmero` en vez de `número`).

Contenido de la primera parte del archivo:

```sql
-- Fases del pedido (los nombres son fijos: los valida un CHECK y la lógica de los triggers)
INSERT INTO fases_pedido (nombre, descripcion) VALUES ('PEDIDO',    'Pedido recibido, se pueden agregar o quitar productos');
INSERT INTO fases_pedido (nombre, descripcion) VALUES ('EMPACADO',  'Pedido empacado y listo para entregar');
INSERT INTO fases_pedido (nombre, descripcion) VALUES ('ENTREGADO', 'Pedido entregado al cliente');
INSERT INTO fases_pedido (nombre, descripcion) VALUES ('PAGADO',    'Pedido pagado en su totalidad (fase final)');
INSERT INTO fases_pedido (nombre, descripcion) VALUES ('CANCELADO', 'Pedido cancelado; los productos vuelven al inventario (fase final)');

-- Métodos de pago (EFECTIVO es obligatorio: lo usa pkg_pedidos.sp_registrar_entrega)
INSERT INTO metodos_pago (nombre) VALUES ('EFECTIVO');
INSERT INTO metodos_pago (nombre) VALUES ('TRANSFERENCIA');

-- Perfiles del sistema
INSERT INTO perfiles (nombre, descripcion) VALUES ('ADMINISTRADOR', 'Acceso total: productos, compras, usuarios y reportes');
INSERT INTO perfiles (nombre, descripcion) VALUES ('VENDEDOR',      'Registra ventas, empaca pedidos y genera recibos');
INSERT INTO perfiles (nombre, descripcion) VALUES ('DOMICILIARIO',  'Lleva pedidos a domicilio y registra la entrega');

-- Permisos (los códigos son fijos: los usan los procedimientos)
INSERT INTO permisos (codigo, nombre, modulo) VALUES ('PRODUCTOS_GESTIONAR',   'Administrar productos, categorías y unidades', 'Módulo 1 - Productos');
INSERT INTO permisos (codigo, nombre, modulo) VALUES ('PROVEEDORES_GESTIONAR', 'Administrar proveedores',                     'Módulo 2 - Proveedores, clientes y usuarios');
INSERT INTO permisos (codigo, nombre, modulo) VALUES ('CLIENTES_GESTIONAR',    'Administrar clientes',                        'Módulo 2 - Proveedores, clientes y usuarios');
INSERT INTO permisos (codigo, nombre, modulo) VALUES ('USUARIOS_GESTIONAR',    'Administrar usuarios, perfiles y permisos',   'Módulo 2 - Proveedores, clientes y usuarios');
INSERT INTO permisos (codigo, nombre, modulo) VALUES ('CONFIG_GESTIONAR',      'Administrar métodos de pago y zonas',         'Módulo 2 - Proveedores, clientes y usuarios');
INSERT INTO permisos (codigo, nombre, modulo) VALUES ('INVENTARIO_GESTIONAR',  'Registrar compras y ajustes de inventario',   'Módulo 3 - Inventario');
INSERT INTO permisos (codigo, nombre, modulo) VALUES ('VENTAS_REGISTRAR',      'Registrar ventas, pagos y cambiar fases',     'Módulo 4 - Ventas');
INSERT INTO permisos (codigo, nombre, modulo) VALUES ('ENTREGAS_REGISTRAR',    'Registrar entregas a domicilio',              'Módulo 4 - Ventas');
INSERT INTO permisos (codigo, nombre, modulo) VALUES ('RECIBOS_GENERAR',       'Generar e imprimir recibos',                  'Módulo 5 - Recibos');
INSERT INTO permisos (codigo, nombre, modulo) VALUES ('REPORTES_VER',          'Generar y exportar reportes',                 'Módulo 6 - Reportes');

-- Qué permisos tiene cada perfil
INSERT INTO perfil_permisos (perfil_id, permiso_id)            -- ADMINISTRADOR: todos
  SELECT pf.id, p.id FROM perfiles pf CROSS JOIN permisos p WHERE pf.nombre = 'ADMINISTRADOR';
INSERT INTO perfil_permisos (perfil_id, permiso_id)            -- VENDEDOR
  SELECT pf.id, p.id FROM perfiles pf CROSS JOIN permisos p
   WHERE pf.nombre = 'VENDEDOR'
     AND p.codigo IN ('CLIENTES_GESTIONAR','VENTAS_REGISTRAR','ENTREGAS_REGISTRAR','RECIBOS_GENERAR');
INSERT INTO perfil_permisos (perfil_id, permiso_id)            -- DOMICILIARIO
  SELECT pf.id, p.id FROM perfiles pf CROSS JOIN permisos p
   WHERE pf.nombre = 'DOMICILIARIO' AND p.codigo = 'ENTREGAS_REGISTRAR';

-- Roles (cada rol apunta a un perfil)
INSERT INTO roles (perfil_id, nombre, descripcion)
  SELECT id, nombre, descripcion FROM perfiles;

-- Unidades de medida
INSERT INTO unidades_medida (nombre, abreviatura) VALUES ('UNIDAD',  'und');
INSERT INTO unidades_medida (nombre, abreviatura) VALUES ('PAQUETE', 'paq');
INSERT INTO unidades_medida (nombre, abreviatura) VALUES ('FRASCO',  'fco');
INSERT INTO unidades_medida (nombre, abreviatura) VALUES ('BOLSA',   'bol');

-- Primer usuario administrador.
-- La contraseña se guarda como hash bcrypt de PHP (empieza por $2y$). Genérelo con:
--   php -r "echo password_hash('ClaveDelAdmin', PASSWORD_DEFAULT);"
-- y pegue el resultado en lugar de <HASH_BCRYPT>.
INSERT INTO usuarios (rol_id, nombre, apellido, correo, contrasena)
  SELECT id, 'Admin', 'Candy Line', 'admin@candyline.com', '<HASH_BCRYPT>'
    FROM roles WHERE nombre = 'ADMINISTRADOR';

COMMIT;
```

### 1.5 Verificación rápida

```sql
EXEC pkg_seguridad.sp_establecer_usuario('admin@candyline.com');
SELECT pkg_seguridad.fn_perfil_usuario(pkg_seguridad.fn_usuario_actual) AS perfil FROM dual;   -- debe decir ADMINISTRADOR
SELECT COUNT(*) AS fases FROM fases_pedido;                         -- debe dar 5
SELECT COUNT(*) AS errores FROM errores;                            -- debe dar 64
SELECT COUNT(*) AS menu FROM menus;                                 -- debe dar 28
EXEC pkg_auditoria.sp_probar_log;                                   -- no debe dar error
```

---

## 2. Cómo se usa

### 2.1 La "sesión" — paso obligatorio

Casi todas las operaciones necesitan saber **quién** las hace: para la auditoría, para el historial
de fases y para validar permisos. Por eso, al conectarse, la aplicación (o usted en SQL Developer)
debe ejecutar primero:

```sql
EXEC pkg_seguridad.sp_establecer_usuario('admin@candyline.com');
```

Si no se hace, aparece el error **ORA-20001 "No hay un usuario en sesión"**. Para salir:
`EXEC pkg_seguridad.sp_cerrar_sesion;`

> **Desde el 2026-12-02 todas las rutinas están en paquetes:** se llaman `paquete.rutina`
> (ej. `pkg_pedidos.sp_crear_pedido`). Los nombres sueltos (`sp_crear_pedido`) ya no existen;
> la aplicación debe usar los nombres calificados. Ver [sección 5](#5-paquetes-funciones-y-procedimientos).

### 2.2 Ejemplo completo: de la compra al proveedor hasta el pedido pagado

```sql
EXEC pkg_seguridad.sp_establecer_usuario('admin@candyline.com');

-- Catálogos del negocio (INSERT directo)
INSERT INTO categorias (nombre) VALUES ('GOLOSINAS');
INSERT INTO zonas_domicilio (nombre, valor_domicilio) VALUES ('ARANJUEZ', 3000);
INSERT INTO proveedores (nombre, nit, telefono) VALUES ('Dulces SAS', '900123456', '3000000000');
INSERT INTO clientes (documento, nombre, telefono, direccion, zona_domicilio_id)
  VALUES ('1000000001', 'Cliente de prueba', '3110000000', 'Calle 94 # 46-28',
          (SELECT id FROM zonas_domicilio WHERE nombre = 'ARANJUEZ'));
-- El producto nace con existencia 0: el inventario solo entra por compras o ajustes
INSERT INTO productos (categoria_id, unidad_medida_id, codigo, nombre, precio_compra, precio_venta, existencia_minima)
  VALUES ((SELECT id FROM categorias WHERE nombre = 'GOLOSINAS'),
          (SELECT id FROM unidades_medida WHERE nombre = 'UNIDAD'),
          'GOL-001', 'Chocolatina', 1200, 2000, 10);
COMMIT;

DECLARE
  v_compra NUMBER;
  v_pedido NUMBER;
  v_prod   NUMBER;
  v_dom    NUMBER;
BEGIN
  SELECT id INTO v_prod FROM productos WHERE codigo = 'GOL-001';

  -- 1) Compra al proveedor: suma 50 unidades al inventario
  pkg_inventario.sp_registrar_compra(p_proveedor_id => 1, p_compra_id => v_compra);
  pkg_inventario.sp_agregar_producto_compra(v_compra, v_prod, 50, 1200);

  -- 2) Venta a domicilio: crea el pedido (fase PEDIDO) y descuenta 3 unidades
  pkg_pedidos.sp_crear_pedido(p_cliente_id => 1, p_es_domicilio => 1, p_pedido_id => v_pedido);
  pkg_pedidos.sp_agregar_producto_pedido(v_pedido, v_prod, 3);

  -- 3) Asignar domiciliario y zona (el valor del domicilio sale de la zona)
  SELECT u.id INTO v_dom FROM usuarios u JOIN roles r ON r.id = u.rol_id
   WHERE r.nombre = 'DOMICILIARIO' AND ROWNUM = 1;         -- requiere un usuario domiciliario creado
  pkg_pedidos.sp_asignar_domicilio(v_pedido, v_dom, p_zona_domicilio_id => 1);

  -- 4) Avanzar fases
  pkg_pedidos.sp_cambiar_fase(v_pedido, 'EMPACADO');
  pkg_pedidos.sp_registrar_entrega(v_pedido, p_efectivo_recaudado => pkg_pedidos.fn_saldo_pedido(v_pedido)); -- pasa a ENTREGADO y registra el pago en efectivo
  pkg_pedidos.sp_cambiar_fase(v_pedido, 'PAGADO');
  COMMIT;
END;
/

SELECT * FROM vw_pedidos;
SELECT * FROM vw_kardex;
```

### 2.3 Reportes

Los reportes devuelven un cursor. En SQL Developer se ven así (F5):

```sql
VARIABLE rc REFCURSOR
EXEC pkg_reportes.sp_reporte_ventas(DATE '2026-11-01', DATE '2026-11-30', :rc);
PRINT rc

EXEC pkg_reportes.sp_reporte_ventas_agrupado(DATE '2026-11-01', DATE '2026-11-30', 'PRODUCTO', :rc);   -- o CATEGORIA / METODO_PAGO
PRINT rc

EXEC pkg_reportes.sp_reporte_domiciliarios(DATE '2026-11-01', DATE '2026-11-30', :rc);                -- nómina de domiciliarios
PRINT rc
```

---

## 3. Tablas

Las columnas comunes se repiten en casi todas las tablas:

- `ID`: llave primaria autonumérica (`IDENTITY`). **No se envía en los INSERT**.
- `ACTIVO`: 1 = activo, 0 = inactivo. Los registros se **inactivan**, no se borran.
- `FECHA_CRE` / `FECHA_ACT`: fecha de creación y de última modificación; las llenan los triggers.
  Las tablas que nunca se modifican (`HISTORIAL_FASES`, `MOVIMIENTOS_INVENTARIO`, `AUDITORIAS`) y
  `PERFIL_PERMISOS` (solo se inserta o se borra) no tienen `FECHA_ACT`.

### Módulo 1 — Productos

| Tabla | Qué guarda |
|---|---|
| `CATEGORIAS` | Clasificación de los productos: golosinas, galletas, mermeladas… Nombre único. |
| `UNIDADES_MEDIDA` | Cómo se vende y descuenta cada producto: unidad, paquete, frasco, bolsa. Nombre y abreviatura únicos. |
| `PRODUCTOS` | Cada producto: código único, nombre, categoría, unidad, `PRECIO_COMPRA`, `PRECIO_VENTA`, `EXISTENCIA_ACTUAL` (lo que hay en bodega) y `EXISTENCIA_MINIMA` (umbral para avisar que se está agotando). |

### Módulo 2 — Proveedores, clientes y usuarios

| Tabla | Qué guarda |
|---|---|
| `PROVEEDORES` | A quién se le compra: nombre, NIT (único), teléfono, dirección, correo. |
| `PRODUCTOS_PROVEEDORES` | Qué proveedor surte qué producto (relación N:M) y su `PRECIO_REFERENCIA` (último precio de compra). Se llena sola al registrar compras. |
| `CLIENTES` | Datos del cliente para no reescribirlos en cada pedido: documento (único), nombre, teléfono, correo, dirección y zona de domicilio habitual. |
| `ZONAS_DOMICILIO` | Barrios o zonas a los que se envía, con el `VALOR_DOMICILIO` de cada una. Es lo que se le paga al domiciliario. |
| `METODOS_PAGO` | Formas de pago aceptadas: efectivo, transferencia… |
| `PERFILES` | Tipos de usuario: ADMINISTRADOR, VENDEDOR, DOMICILIARIO. |
| `PERMISOS` | Acciones que se pueden autorizar (código + módulo), por ejemplo `VENTAS_REGISTRAR`. |
| `PERFIL_PERMISOS` | Qué permisos tiene cada perfil (relación N:M). |
| `ROLES` | Rol asignable a un usuario; cada rol pertenece a un perfil. |
| `USUARIOS` | Cuentas de acceso: rol, nombre, correo (único, se guarda en minúsculas), contraseña (hash bcrypt) y último acceso. Los **domiciliarios son usuarios con perfil DOMICILIARIO**. |

### Módulo 3 — Inventario

| Tabla | Qué guarda |
|---|---|
| `COMPRAS` | Cabecera de cada compra a un proveedor: código (`CO-000001`), proveedor, usuario que la registró y total. |
| `DETALLES_COMPRA` | Productos de cada compra: cantidad, precio unitario y subtotal (columna virtual: cantidad × precio, no se guarda). Al insertar una línea **sube la existencia**. |
| `MOVIMIENTOS_INVENTARIO` | El **kardex**: cada entrada o salida de producto con tipo (`ENTRADA`/`SALIDA`), motivo (`COMPRA`, `VENTA`, `CANCELACION`, `AJUSTE`), cantidad, existencia antes y después, y el pedido o compra que lo originó. **No se puede modificar ni borrar.** |

### Módulo 4 — Ventas

| Tabla | Qué guarda |
|---|---|
| `PEDIDOS` | Cabecera de la venta: código (`CL-000001`), cliente, vendedor, fase actual, si es domicilio, domiciliario, zona, dirección y ciudad de entrega, `SUBTOTAL`, `DESCUENTO`, `PRECIO_EXTRA` + `CONCEPTO_EXTRA` (cargo adicional), `VALOR_DOMICILIO`, `TOTAL` y `VALOR_RECAUDAR` (saldo pendiente). Los pedidos **no se borran**: se cancelan. |
| `DETALLES_PEDIDO` | Productos del pedido: cantidad, precio unitario **congelado al momento de la venta** y subtotal (columna virtual). Al insertar una línea **baja la existencia**. |
| `FASES_PEDIDO` | Catálogo de fases: PEDIDO, EMPACADO, ENTREGADO, PAGADO, CANCELADO. |
| `HISTORIAL_FASES` | Cada cambio de fase de un pedido, con fecha y usuario. **No se puede modificar ni borrar.** |
| `PAGOS` | Pagos de cada pedido (pueden ser varios o parciales): método, valor, si ya está pagado y referencia. |
| `ENTREGAS_DOMICILIO` | Registro de la entrega (1 por pedido): quién la registró, fecha de entrega y `EFECTIVO_RECAUDADO`. Las entregas no se borran. |

### Transversal

| Tabla | Qué guarda |
|---|---|
| `AUDITORIAS` | Bitácora automática de **todo** INSERT, UPDATE o DELETE en las demás tablas: quién, cuándo, desde qué equipo e IP, y los datos antes y después en formato JSON. **No se puede modificar ni borrar.** |
| `ERRORES` | Catálogo de mensajes de error: código, nombre, tipo, módulo y descripción editable (sección 10). |
| `MENUS` | Opciones del menú de la aplicación, en árbol, cada una con el permiso que la habilita (sección 12). |

### Relaciones principales

```
CATEGORIAS ─┐                 PROVEEDORES ──< COMPRAS ──< DETALLES_COMPRA >── PRODUCTOS
UNIDADES ───┴──< PRODUCTOS >──< PRODUCTOS_PROVEEDORES >── PROVEEDORES
                    │
                    ├──< MOVIMIENTOS_INVENTARIO
                    └──< DETALLES_PEDIDO >── PEDIDOS ──< PAGOS >── METODOS_PAGO
                                              │  │  └──< HISTORIAL_FASES >── FASES_PEDIDO
CLIENTES ──< PEDIDOS                          │  └──── ENTREGAS_DOMICILIO (0..1)
ZONAS_DOMICILIO ──< PEDIDOS / CLIENTES        └── USUARIOS (vendedor y domiciliario)
PERFILES ──< ROLES ──< USUARIOS        PERFILES >──< PERFIL_PERMISOS >──< PERMISOS
```

---

## 4. Vistas

Consultas ya armadas para pantallas y recibos. Se usan como una tabla: `SELECT * FROM vw_...`.

| Vista | Qué muestra |
|---|---|
| `VW_INVENTARIO` | Cada producto con categoría, unidad, precios, **ganancia unitaria**, existencia y estado: `DISPONIBLE`, `POR AGOTAR` o `AGOTADO`. |
| `VW_PRODUCTOS_POR_AGOTAR` | Solo los productos agotados o por agotar, con sus proveedores, para saber a quién comprarle. |
| `VW_KARDEX` | Movimientos de inventario legibles: producto, tipo, motivo, existencias, pedido/compra y usuario. |
| `VW_PEDIDOS` | Pedido completo en una fila: cliente, fase, vendedor, valores, total pagado, saldo, domiciliario, zona y entrega. |
| `VW_HISTORIAL_PEDIDOS` | Línea de tiempo de fases de cada pedido. |
| `VW_RECIBO_CLIENTE` | Datos del **recibo para el cliente**: detalle de productos, cantidades, precios, descuento, domicilio, total y pagos. |
| `VW_RECIBO_DOMICILIARIO` | Datos del **recibo para el domiciliario**: dirección, productos, forma de pago, **valor a recaudar** y valor extra que gana por la entrega. |

---

## 5. Paquetes, funciones y procedimientos

Desde el 2026-12-02 las 34 rutinas (13 funciones + 21 procedimientos) viven en **5 paquetes**, con
los mismos nombres `sp_`/`fn_` de antes. Se llaman siempre `paquete.rutina`:

| Paquete | Contenido |
|---|---|
| `PKG_SEGURIDAD` | Sesión del usuario y permisos. Guarda el usuario en sesión en variables **privadas** (reemplaza al antiguo `PKG_SESION`). |
| `PKG_INVENTARIO` | Compras, ajustes y el motor del kardex (`sp_mover_inventario`). |
| `PKG_PEDIDOS` | Todo el ciclo del pedido: crear, productos, cargos, domicilio, fases, pagos, entrega. |
| `PKG_REPORTES` | Reportes de ventas y de domiciliarios (solo lectura). |
| `PKG_MANTENIMIENTO` | `sp_generar_triggers_genericos`. |
| `PKG_ERRORES` | Mensajes de error desde la tabla `ERRORES` y excepciones con nombre (sección 10). |
| `PKG_AUDITORIA` | Auditoría en tabla y en archivo plano (sección 11). |

### 5.1 Funciones

| Función | Devuelve |
|---|---|
| `PKG_PEDIDOS.FN_CALCULAR_TOTAL(subtotal, descuento, extra, domicilio)` | Total del pedido = (subtotal − descuento, mínimo 0) + cargo extra + domicilio. |
| `PKG_PEDIDOS.FN_TOTAL_PAGADO(pedido)` | Suma de pagos registrados de un pedido. |
| `PKG_PEDIDOS.FN_SALDO_PEDIDO(pedido)` | Lo que falta por pagar (`VALOR_RECAUDAR`). |
| `PKG_INVENTARIO.FN_EXISTENCIA(producto)` | Existencia actual en bodega. |
| `PKG_INVENTARIO.FN_GANANCIA_PRODUCTO(producto)` | Precio de venta − precio de compra. |
| `PKG_PEDIDOS.FN_ID_FASE(nombre)` | ID de una fase a partir de su nombre. |
| `PKG_PEDIDOS.FN_TRANSICION_VALIDA(actual, nueva, es_domicilio)` | 1 si el cambio de fase está permitido, 0 si no (ver [sección 8](#8-reglas-de-negocio-que-garantiza-la-base-de-datos)). |
| `PKG_SEGURIDAD.FN_USUARIO_ACTUAL` | ID del usuario en sesión (variable privada del paquete). |
| `PKG_SEGURIDAD.FN_PERFIL_USUARIO(usuario)` | Nombre del perfil del usuario. |
| `PKG_SEGURIDAD.FN_TIENE_PERMISO(codigo)` | 1 si el usuario en sesión tiene ese permiso. |
| `PKG_SEGURIDAD.FN_ES_DOMICILIARIO(usuario)` | 1 si el usuario está activo y tiene perfil DOMICILIARIO. |
| `PKG_REPORTES.FN_PAGO_DOMICILIARIO(usuario, desde, hasta)` | Lo que se le debe pagar a un domiciliario por sus entregas en el periodo. |
| `PKG_REPORTES.FN_EFECTIVO_RECAUDADO(usuario, desde, hasta)` | Efectivo que recogió un domiciliario en el periodo y debe entregar al negocio. |

| `PKG_SEGURIDAD.FN_CORREO_ACTUAL` | Correo del usuario en sesión (nueva; la usan los triggers de auditoría). |

El usuario en sesión se guarda en dos variables privadas de `PKG_SEGURIDAD` (`g_usuario_id`,
`g_correo`): las llena `sp_establecer_usuario`, duran mientras dure la conexión y solo se leen con
`fn_usuario_actual` / `fn_correo_actual` (nadie puede modificarlas desde fuera).

---

### 5.2 Procedimientos

Entre paréntesis, el permiso que exige cada uno.

**Sesión y seguridad**

| Procedimiento | Qué hace |
|---|---|
| `PKG_SEGURIDAD.SP_ESTABLECER_USUARIO(correo)` | Inicia la sesión del usuario (debe existir y estar activo) y actualiza su último acceso. |
| `PKG_SEGURIDAD.SP_CERRAR_SESION` | Limpia la sesión. |
| `PKG_SEGURIDAD.SP_VERIFICAR_SESION` | Falla con ORA-20001 si no hay sesión. |
| `PKG_SEGURIDAD.SP_VERIFICAR_PERMISO(codigo)` | Falla con ORA-20003 si el usuario no tiene el permiso. |

**Inventario** (`INVENTARIO_GESTIONAR`)

| Procedimiento | Qué hace |
|---|---|
| `PKG_INVENTARIO.SP_REGISTRAR_COMPRA(proveedor, codigo, OUT compra_id)` | Crea la cabecera de una compra (el proveedor debe estar activo). El código es opcional; si no se envía se genera `CO-000001`. |
| `PKG_INVENTARIO.SP_AGREGAR_PRODUCTO_COMPRA(compra, producto, cantidad, precio)` | Agrega un producto a la compra: sube la existencia, actualiza el precio de compra del producto y el total de la compra, y relaciona producto con proveedor. |
| `PKG_INVENTARIO.SP_AJUSTAR_INVENTARIO(producto, existencia_real, observaciones)` | Corrige la existencia según el conteo físico; registra la diferencia como movimiento `AJUSTE`. |
| `PKG_INVENTARIO.SP_MOVER_INVENTARIO(...)` | Motor interno de todo movimiento: valida que no quede existencia negativa, actualiza el producto y escribe el kardex. Lo llaman los triggers; normalmente no se usa directo. |

**Ventas** (`VENTAS_REGISTRAR`, salvo la entrega)

| Procedimiento | Qué hace |
|---|---|
| `PKG_PEDIDOS.SP_CREAR_PEDIDO(cliente, es_domicilio, descuento, OUT pedido_id)` | Crea el pedido en fase PEDIDO con código `CL-000001`. |
| `PKG_PEDIDOS.SP_AGREGAR_PRODUCTO_PEDIDO(pedido, producto, cantidad)` | Agrega el producto (o suma cantidad si ya estaba). Toma el precio de venta y descuenta inventario. |
| `PKG_PEDIDOS.SP_ACTUALIZAR_CANTIDAD_PEDIDO(pedido, producto, cantidad)` | Cambia la cantidad; ajusta el inventario por la diferencia. |
| `PKG_PEDIDOS.SP_QUITAR_PRODUCTO_PEDIDO(pedido, producto)` | Quita la línea y devuelve las unidades al inventario. |
| `PKG_PEDIDOS.SP_ACTUALIZAR_CARGOS_PEDIDO(pedido, descuento, extra, concepto)` | Cambia descuento y cargo extra (solo en fase PEDIDO). |
| `PKG_PEDIDOS.SP_ASIGNAR_DOMICILIO(pedido, domiciliario, zona, direccion, ciudad)` | Asigna domiciliario y zona; el valor del domicilio se toma de la zona. Dirección por defecto: la del cliente; ciudad por defecto: Medellín. |
| `PKG_PEDIDOS.SP_CAMBIAR_FASE(pedido, fase)` | Mueve el pedido de fase (EMPACADO, PAGADO, CANCELADO…), validando las reglas. |
| `PKG_PEDIDOS.SP_REGISTRAR_PAGO(pedido, metodo, valor, pagado, referencia)` | Registra un pago (total o parcial) y recalcula el saldo. |
| `PKG_PEDIDOS.SP_REGISTRAR_ENTREGA(pedido, efectivo, observaciones)` (`ENTREGAS_REGISTRAR`) | Registra la entrega a domicilio, crea el pago en EFECTIVO si hubo recaudo y pasa el pedido a ENTREGADO. Todo o nada. |

**Reportes**

| Procedimiento | Qué devuelve |
|---|---|
| `PKG_REPORTES.SP_REPORTE_VENTAS(desde, hasta, OUT cursor)` | Ventas del periodo (sin cancelados) con totales, saldo, vendedor y domiciliario. |
| `PKG_REPORTES.SP_REPORTE_VENTAS_AGRUPADO(desde, hasta, agrupar, OUT cursor)` | Ventas agrupadas por `PRODUCTO` (con ganancia aproximada), `CATEGORIA` o `METODO_PAGO`. |
| `PKG_REPORTES.SP_REPORTE_DOMICILIARIOS(desde, hasta, OUT cursor, agrupar)` | **Nómina de domiciliarios**: entregas realizadas, valor a pagar y efectivo recaudado por domiciliario (o por `ZONA`). |

**Mantenimiento**

| Procedimiento | Qué hace |
|---|---|
| `PKG_MANTENIMIENTO.SP_GENERAR_TRIGGERS_GENERICOS` | Regenera los triggers de auditoría (`TRG_AUD_*`) y de fecha (`*_FECHA_ACT`) de las tablas que los usan (las listas de exclusión están al inicio del procedimiento). Ejecútelo si agrega columnas o tablas nuevas, para que la auditoría las incluya. |

---

## 6. Empaquetado de rutinas (2026-12-02)

Antes había 13 funciones y 21 procedimientos sueltos más el paquete `PKG_SESION`. Se agruparon en
los 5 paquetes de la sección 5. **No cambió ninguna regla de negocio**: el código de cada rutina es
el mismo; solo cambian los nombres con que se llaman.

| Antes | Ahora |
|---|---|
| `EXEC sp_establecer_usuario('x@candyline.com');` | `EXEC pkg_seguridad.sp_establecer_usuario('x@candyline.com');` |
| `sp_crear_pedido(...)`, `sp_cambiar_fase(...)`… | `pkg_pedidos.sp_crear_pedido(...)`, `pkg_pedidos.sp_cambiar_fase(...)`… |
| `pkg_sesion.g_usuario_id` / `g_correo` (variables públicas) | `pkg_seguridad.fn_usuario_actual` / `fn_correo_actual` (las variables quedaron privadas) |

Por qué: el código queda ordenado por módulo, el estado de sesión ya no se puede modificar desde
fuera, y cambiar el cuerpo de un paquete no invalida los triggers que lo usan (solo dependen de la
especificación).

Qué se tocó además: los 9 triggers que llamaban rutinas (o las mencionaban en sus mensajes de error)
y los 15 `TRG_AUD_*`, regenerados por `pkg_mantenimiento.sp_generar_triggers_genericos`.

> **Aplicación (PHP):** toda llamada a `sp_…`/`fn_…` debe pasar a `paquete.rutina`, o fallará con
> ORA-06550 / PLS-00201 (identificador no declarado).

Verificado en un esquema de prueba: flujo de 32 chequeos OK antes y después de migrar, y OK al
recrear desde cero con el script nuevo; 0 objetos inválidos; 41 triggers.

---

## 7. Triggers

Los 45 triggers se dividen en cuatro grupos. Hasta el 2026-12-02 eran 55: se quitaron los
redundantes sin cambiar ninguna regla (ver [7.5](#75-reducción-de-triggers-2026-12-02)), quedaron 41,
y el 2026-12-03 se sumaron 4 por las tablas nuevas `ERRORES` y `MENUS` (auditoría y `FECHA_ACT`). El
2026-12-04 la normalización quitó `TRG_PERFIL_PERMISOS_FECHA_ACT`: 45 → 44 (sección 14).

### 7.1 Auditoría — `TRG_AUD_<TABLA>` (17)

Después de cada INSERT, UPDATE o DELETE llaman a `pkg_auditoria.sp_registrar`, que escribe en
`AUDITORIAS` **y en el log plano** (sección 11) quién hizo el cambio, desde qué equipo e IP, y los
datos anteriores y nuevos en JSON. La contraseña de `USUARIOS` **no** se guarda. Desde el
2026-12-03 también se auditan `ERRORES` y `MENUS`.

Se auditan las tablas donde importa saber quién cambió qué: `PEDIDOS`, `PAGOS`,
`ENTREGAS_DOMICILIO`, `PRODUCTOS`, `CLIENTES`, `PROVEEDORES`, `ZONAS_DOMICILIO`, `METODOS_PAGO`,
`CATEGORIAS`, `UNIDADES_MEDIDA`, `USUARIOS`, `ROLES`, `PERFILES`, `PERMISOS` y `PERFIL_PERMISOS`.

**No** se auditan las que ya tienen su propia historia o que nadie edita a mano:
`AUDITORIAS`, `HISTORIAL_FASES` y `MOVIMIENTOS_INVENTARIO` (ya son registros históricos),
`DETALLES_PEDIDO` y `DETALLES_COMPRA` (sus cambios quedan en el kardex), `PRODUCTOS_PROVEEDORES`
(la llena un trigger), `COMPRAS` (solo se inserta; el total lo pone un trigger) y `FASES_PEDIDO`
(catálogo fijo).

### 7.2 Fecha de actualización — `TRG_<TABLA>_FECHA_ACT` (13, con ERRORES y MENUS)

Antes de cada UPDATE ponen `FECHA_ACT` en la fecha y hora actual y evitan que se altere `FECHA_CRE`.
Solo existen en las tablas que **no** tienen otro trigger BEFORE: `CATEGORIAS`, `CLIENTES`,
`FASES_PEDIDO`, `METODOS_PAGO`, `PERFILES`, `PERMISOS`, `PRODUCTOS_PROVEEDORES`,
`PROVEEDORES`, `ROLES`, `UNIDADES_MEDIDA`, `ZONAS_DOMICILIO`, `ERRORES` y `MENUS`. En `PRODUCTOS`, `USUARIOS`, `COMPRAS`,
`PEDIDOS`, `DETALLES_PEDIDO`, `ENTREGAS_DOMICILIO` y `PAGOS` esa lógica va dentro de su trigger de
negocio (7.4).

### 7.3 Inmutabilidad (4)

| Trigger | Qué impide |
|---|---|
| `TRG_AUDITORIAS_INMUTABLE` | Modificar o borrar la auditoría. |
| `TRG_HISTORIAL_INMUTABLE` | Modificar o borrar el historial de fases. |
| `TRG_MOVIMIENTOS_INMUTABLE` | Modificar o borrar el kardex. Para corregir se usa `pkg_inventario.sp_ajustar_inventario`. |
| `TRG_BITACORA_EXC_INMUTABLE` | Modificar o borrar la bitácora de excepciones (ORA-20093). Agregado 2026-12-04, sección 15. |

### 7.4 Reglas de negocio (11)

Cada tabla tiene **como máximo un trigger BEFORE** (valida y completa datos, incluida `FECHA_ACT`) y
un trigger AFTER (efectos en otras tablas: inventario, historial).

| Trigger | Tabla | Qué hace |
|---|---|---|
| `TRG_PRODUCTOS_BIU` | PRODUCTOS | Al insertar: pone el código en mayúsculas y fuerza la existencia inicial en 0. Al actualizar: maneja `FECHA_ACT`. |
| `TRG_USUARIOS_BIU` | USUARIOS | Guarda el correo en minúsculas y sin espacios. Al actualizar: maneja `FECHA_ACT`. |
| `TRG_COMPRAS_BIU` | COMPRAS | Al insertar: genera el código `CO-000001`, asigna el usuario en sesión y arranca el total en 0. Al actualizar: maneja `FECHA_ACT`. |
| `TRG_DETALLES_COMPRA_BIUD` | DETALLES_COMPRA | Impide modificar o borrar líneas de compra, porque ya movieron el inventario. |
| `TRG_DETALLES_COMPRA_AI` | DETALLES_COMPRA | Sube la existencia (movimiento COMPRA), actualiza el precio de compra del producto y el total de la compra, y registra o actualiza la relación producto-proveedor. |
| `TRG_PEDIDOS_BIUD` | PEDIDOS | El "cerebro" del pedido: genera el código `CL-000001`, arranca en fase PEDIDO, valida cliente y zona activos y que el domiciliario tenga ese perfil, toma el valor del domicilio de la zona y la dirección del cliente, **recalcula total y saldo**, valida las transiciones de fase, bloquea cambios en pedidos PAGADOS o CANCELADOS, **impide borrar pedidos** (hay que cancelarlos) y maneja `FECHA_ACT`. |
| `TRG_PEDIDOS_FASE_AIU` | PEDIDOS | Escribe cada cambio de fase en `HISTORIAL_FASES`. Si el pedido pasa a **CANCELADO, devuelve todos sus productos al inventario**. |
| `TRG_DETALLES_PEDIDO_BIUD` | DETALLES_PEDIDO | Solo permite tocar productos en fase PEDIDO, valida que el producto esté activo, **congela el precio de venta** del momento y maneja `FECHA_ACT`. |
| `TRG_DETALLES_PEDIDO_AIUD` | DETALLES_PEDIDO | Descuenta del inventario al agregar, ajusta al cambiar cantidad, devuelve al quitar, y actualiza el subtotal del pedido. |
| `TRG_PAGOS_CONTROL` | PAGOS | (Compuesto.) No deja pagar pedidos PAGADOS o CANCELADOS ni que los pagos superen el total; maneja `FECHA_ACT`; al final recalcula el saldo (`VALOR_RECAUDAR`). |
| `TRG_ENTREGAS_BIUD` | ENTREGAS_DOMICILIO | Solo permite registrar la entrega de pedidos a domicilio en fase EMPACADO y con domiciliario asignado (el domiciliario es el del pedido); el efectivo recaudado no puede superar el total; las entregas no se borran; maneja `FECHA_ACT`. |

### 7.5 Reducción de triggers (2026-12-02)

Se aplicó con `CANDYLINE_migracion_reduccion_triggers.sql` y quedó incluida en
`CANDYLINE_script_completo.sql`. **No cambió ninguna regla de negocio**: se probó el flujo completo
(compra, venta a domicilio, entrega, pago, cancelación, pagos pendientes y 13 casos de error) antes y
después, con el mismo resultado: 32 de 32 verificaciones correctas.

| Cambio | Triggers |
|---|---|
| `TRG_DETALLES_COMPRA_FECHA_ACT` eliminado: nunca se ejecutaba, porque `TRG_DETALLES_COMPRA_BIUD` prohíbe todo UPDATE. | −1 |
| `FECHA_ACT` fusionado en el trigger BEFORE de PRODUCTOS, USUARIOS, COMPRAS, PEDIDOS, DETALLES_PEDIDO, ENTREGAS_DOMICILIO y PAGOS. | −7 |
| `TRG_PEDIDOS_BD` fusionado en `TRG_PEDIDOS_BIUD`. | −1 |
| Sin auditoría: DETALLES_PEDIDO, DETALLES_COMPRA, PRODUCTOS_PROVEEDORES, COMPRAS, FASES_PEDIDO. | −5 |
| **Total** | **55 → 41** |

`SP_GENERAR_TRIGGERS_GENERICOS` se actualizó para no recrear los triggers eliminados.

Nombres que cambiaron: `TRG_PRODUCTOS_BI` → `TRG_PRODUCTOS_BIU`, `TRG_COMPRAS_BI` → `TRG_COMPRAS_BIU`
y `TRG_PEDIDOS_BIU` → `TRG_PEDIDOS_BIUD`.

---

## 8. Reglas de negocio que garantiza la base de datos

### 8.1 Fases del pedido

```
                 ┌──────────► CANCELADO ◄──────────┐
                 │                                 │
   PEDIDO ──► EMPACADO ──► ENTREGADO ──► PAGADO    │
     │           │  (solo domicilio)               │
     │           └──────────────► PAGADO           │
     │              (solo recoger en tienda)       │
     └─────────────────────────────────────────────┘
```

- **PEDIDO → EMPACADO:** el pedido debe tener productos; el descuento no puede superar el subtotal;
  si es a domicilio debe tener domiciliario, zona y dirección.
- **EMPACADO → ENTREGADO:** solo pedidos a domicilio, y solo con la entrega registrada
  (`pkg_pedidos.sp_registrar_entrega` hace ambas cosas).
- **→ PAGADO:** solo si el saldo es 0.
- **→ CANCELADO:** desde PEDIDO o EMPACADO; los productos vuelven al inventario.
- PAGADO y CANCELADO son **finales**: ese pedido ya no se modifica.
- Productos, cliente, descuento y cargo extra solo se cambian en fase **PEDIDO**.

### 8.2 Inventario

- La existencia **nunca** queda negativa: si no hay suficiente, la venta falla (ORA-20012).
- Compra → suma. Venta → resta. Cancelación o producto quitado → devuelve. Conteo físico → ajuste.
- Todo movimiento queda en el kardex (`MOVIMIENTOS_INVENTARIO`) con la existencia antes y después.

### 8.3 Errores propios más comunes

| Código | Significado |
|---|---|
| ORA-20001 | No hay usuario en sesión: ejecute `pkg_seguridad.sp_establecer_usuario`. |
| ORA-20002 | Falta una fase en `FASES_PEDIDO` (no se cargaron los datos iniciales). |
| ORA-20003 | El usuario no tiene el permiso requerido. |
| ORA-20012 | Existencia insuficiente del producto. |
| ORA-20017 | El pedido está PAGADO o CANCELADO y ya no se modifica. |
| ORA-20019 | El pedido tiene saldo pendiente (no puede pasar a PAGADO). |
| ORA-20020 | Se intentó borrar un pedido (se cancelan, no se borran). |
| ORA-20025 | Falta el método de pago `EFECTIVO`. |
| ORA-20028 | Cambio de fase no permitido. |
| ORA-20029 | No se puede empacar un pedido sin productos. |
| ORA-20037 | El descuento supera el subtotal. |
| ORA-20038 | Falta domiciliario, zona o dirección para empacar un domicilio. |
| ORA-20039 | ENTREGADO solo se alcanza registrando la entrega. |
| ORA-20030 | Se intentaron cambiar productos fuera de la fase PEDIDO. |
| ORA-20044 | Los pagos superarían el total del pedido. |
| ORA-20060 | Las líneas de compra no se modifican (use `pkg_inventario.sp_ajustar_inventario`). |
| ORA-20090 | La auditoría es de solo inserción. |
| ORA-20100 | El usuario no existe o está inactivo. |

La lista completa, con el texto de cada mensaje, está en la tabla `ERRORES`
(`SELECT codigo, nombre, descripcion FROM errores ORDER BY codigo;`).

---

## 9. Qué NO hace la base de datos

Igual que en el alcance del proyecto:

- No genera factura electrónica ni calcula IVA.
- No envía el recibo al cliente ni al domiciliario. Las vistas `VW_RECIBO_*` entregan los datos y la
  aplicación arma el documento para que el vendedor lo envíe por su propio medio.
- No valida contraseñas: el hash bcrypt lo genera y verifica la aplicación PHP.

---

## 10. Tabla de errores y excepciones (2026-12-03)

### 10.1 Qué cambió

Antes cada mensaje de error estaba escrito dentro del código (`RAISE_APPLICATION_ERROR(-20012,
'Existencia insuficiente…')`). Ahora **todos los mensajes viven en la tabla `ERRORES`** y el código
solo dice el número:

```sql
pkg_errores.sp_lanzar(-20012, v_nombre, v_existencia, p_cantidad);
```

`sp_lanzar` busca la descripción en `ERRORES`, reemplaza `{1}`, `{2}`, `{3}`, `{4}` por los valores
y lanza el error. **Para cambiar un mensaje basta con un UPDATE**, sin tocar ni recompilar código:

```sql
UPDATE errores SET descripcion = 'No hay suficiente "{1}": quedan {2} y pidió {3}' WHERE codigo = -20012;
COMMIT;
```

| Columna | Qué guarda |
|---|---|
| `CODIGO` | Número del error (único). Los propios van de -20000 a -20999 (lo exige un CHECK). |
| `NOMBRE` | Nombre corto (único), el mismo de la excepción: `EXISTENCIA_INSUFICIENTE` → `e_existencia_insuficiente`. |
| `TIPO` | `NEGOCIO` (propio), `PREDEFINIDA` (de Oracle con nombre: `NO_DATA_FOUND`…) o `NO_PREDEFINIDA` (de Oracle sin nombre: ORA-02292…). |
| `MODULO` | Módulo al que pertenece (Seguridad, Inventario, Pedidos…). |
| `DESCRIPCION` | El mensaje, con `{1}`..`{4}` donde van los datos. **Es lo que el usuario edita.** |
| `ACTIVO` | Si está en 0 se usa un mensaje genérico. |

En la aplicación, la opción de menú **Configuración → Mensajes de error** (`/errores`) es la
pantalla prevista para editar esta tabla.

### 10.2 Los tres tipos de excepción PL/SQL que usa el sistema

| Tipo | Ejemplo en el código |
|---|---|
| **Predefinida de Oracle** | `WHEN NO_DATA_FOUND` en casi todos los procedimientos; `WHEN DUP_VAL_ON_INDEX` en `pkg_inventario.sp_registrar_compra` (código de compra repetido → ORA-20016). |
| **No predefinida de Oracle** (con `PRAGMA EXCEPTION_INIT`) | En `PKG_ERRORES`: `e_tiene_hijos` (ORA-02292), `e_padre_no_existe` (ORA-02291), `e_check_violado` (ORA-02290), `e_campo_obligatorio` (ORA-01400). Se capturan con `WHEN pkg_errores.e_tiene_hijos THEN`. |
| **Definida por el usuario** | `e_existencia_invalida EXCEPTION;` + `RAISE e_existencia_invalida;` en `pkg_inventario.sp_ajustar_inventario` (→ ORA-20014). Además cada código propio tiene su excepción con nombre en `PKG_ERRORES` (`e_sin_permiso`, `e_pedido_cerrado`…). |

Para mostrar en la aplicación un error de Oracle con texto amigable:
`pkg_errores.fn_mensaje(SQLCODE)`; por ejemplo ORA-02292 → "No se puede borrar: hay otros
registros que dependen de este".

### 10.3 Códigos que cambiaron

Al pasar a la tabla se separaron códigos que se usaban para varias situaciones distintas. **La
aplicación PHP debe revisar si compara alguno de estos números:**

| Antes | Ahora | Situación |
|---|---|---|
| -20029 | **-20037** | Descuento mayor que el subtotal |
| -20029 | **-20038** | Falta domiciliario/zona/dirección para empacar |
| -20029 | **-20039** | ENTREGADO solo con `sp_registrar_entrega` |
| -20029 | **-20019** | Saldo pendiente al pasar a PAGADO |
| -20049 | **-20053** | Efectivo recaudado mayor que el total |
| -20049 | **-20054** | Zona de domicilio inactiva |
| -20049 | **-20055** | El usuario asignado no es domiciliario |
| -20020 | **-20017** | Pedido PAGADO/CANCELADO que ya no se modifica |
| -20031 | **-20035** | Cantidad inválida al actualizar (sugiere quitar el producto) |
| — | **-20016** | Código de compra repetido (nuevo) |

---

## 11. Auditoría por tabla y en log plano

Los triggers `TRG_AUD_<TABLA>` ya no insertan directamente en `AUDITORIAS`: llaman a
`pkg_auditoria.sp_registrar`, que guarda cada cambio en **dos lugares**:

1. **Tabla `AUDITORIAS`** (igual que antes): se consulta con SQL.
2. **Archivo plano** `auditoria_AAAAMMDD.log` (uno por día) en la carpeta del directorio Oracle
   `CANDYLINE_LOG_DIR`, una línea por cambio con los campos separados por `|`:

```
fecha|acción|tabla|id|usuario_id|correo|usuario_bd|equipo|ip|datos_antes(JSON)|datos_después(JSON)
```

- Si el archivo no se puede escribir (carpeta borrada, sin permiso), **la operación no se bloquea**:
  queda la fila en la tabla. `EXEC pkg_auditoria.sp_probar_log;` comprueba la configuración y sí
  muestra el error.
- El archivo se escribe con `UTL_FILE`, que corre dentro del servidor de Oracle: la carpeta está en
  el equipo donde está instalada la base, no en el del usuario.
- La contraseña y el token de las cuentas nunca se escriben en la auditoría.

---

## 12. Menú de la aplicación en la base de datos

El menú que ve cada usuario se configura en la tabla **`MENUS`** (un árbol: cada opción puede
tener una opción padre) y depende de los **permisos** de su perfil:

| Columna | Qué guarda |
|---|---|
| `MENU_PADRE_ID` | Opción padre (vacío = opción principal). |
| `PERMISO_ID` | Permiso necesario para verla (vacío = la ve cualquiera con sesión). |
| `NOMBRE`, `DESCRIPCION`, `RUTA`, `ICONO`, `ORDEN`, `ACTIVO` | Lo que la aplicación muestra. |

La aplicación pide el menú del usuario en sesión con:

```sql
VARIABLE c REFCURSOR
EXEC pkg_seguridad.sp_establecer_usuario('admin@candyline.com');
EXEC pkg_seguridad.sp_menu_usuario(:c);
PRINT c
```

Devuelve `NIVEL, ID, MENU_PADRE_ID, NOMBRE, RUTA, ICONO, ORDEN` en orden de árbol. Si el usuario no
tiene permiso para una opción padre, tampoco ve sus hijas. Con los datos iniciales el
administrador ve las 31 opciones y un vendedor 8.

Así el módulo de autenticación queda completo en la base: **usuarios → roles → perfiles →
permisos → menú**. Cambiar qué ve un perfil es cambiar `PERFIL_PERMISOS`; agregar una pantalla es
un INSERT en `MENUS`.

> **Pendiente en la aplicación PHP:** leer el menú con `sp_menu_usuario` en lugar de tenerlo fijo
> en el código, y ajustar los códigos de error de la sección 10.3.

---

## 13. Capa objeto-relacional (2026-12-03)

### 13.1 Qué es y por qué así

La base es **relacional con objetos en el mismo esquema**: sobre las tablas se agregó una capa
de **tipos de objeto** (con métodos y herencia) y **vistas de objetos** `OV_*`. Cada fila de una
tabla se ve como un objeto con identidad propia; las llaves foráneas se ven como referencias
(`REF`) y las tablas hijas como colecciones dentro del objeto padre.

**Decisión (Camila Loaiza, 2026-12-03):** hacerlo en la misma base de datos, sobre las tablas
existentes, en lugar de un segundo esquema con tablas de objetos. Razones:

- **Una sola copia de los datos:** las vistas leen las tablas; no hay que sincronizar nada.
- **La aplicación PHP y los paquetes no cambian:** las vistas son de **solo lectura**
  (`WITH READ ONLY`); todo se sigue escribiendo con `pkg_pedidos`, `pkg_inventario`… que tienen
  las reglas de negocio.
- **Se descartó** un esquema aparte con `CREATE TABLE ... OF tipo`: duplicaba los datos y los
  nombres (`PEDIDOS`, `PKG_PEDIDOS`) y obligaba a cambiar la aplicación.

**Límite conocido:** los datos se **guardan** en tablas relacionales; los objetos existen en la capa
de vistas. No hay tablas creadas con `CREATE TABLE ... OF tipo` ni almacenamiento `NESTED TABLE`.

### 13.2 Equivalencias relacional → objetos

| En las tablas | En la capa de objetos |
|---|---|
| Fila de `PEDIDOS` | Objeto `t_pedido` en la vista `OV_PEDIDOS` (identidad = `ID`). |
| Llave foránea `CLIENTE_ID` | `cliente REF t_cliente` armada con `MAKE_REF(ov_clientes, cliente_id)`. Se navega con punto: `p.cliente.nombre`. |
| Tablas hijas `DETALLES_PEDIDO`, `PAGOS`, `HISTORIAL_FASES` | Colecciones (`NESTED TABLE` como tipo) **dentro** del pedido: `p.detalles`, `p.pagos`, `p.historial`. Se arman con `CAST(MULTISET(...))`. |
| `ENTREGAS_DOMICILIO` (1 a 1) | Objeto embebido `t_entrega` en `p.entrega`. |
| `DIRECCION_ENTREGA` + `CIUDAD_ENTREGA` | Objeto embebido `t_direccion` con su método `fn_texto()`. |
| `PERFIL_PERMISOS` (N:M) | Colección de REF a permisos dentro del perfil: `pf.permisos`. |
| `PRODUCTOS_PROVEEDORES` (N:M) | Colección `t_proveedor_producto` dentro del producto. |
| `MENU_PADRE_ID` (la tabla se apunta a sí misma) | `padre REF t_menu`. |
| `CLIENTES`, `PROVEEDORES`, `USUARIOS` | Subtipos de `t_persona` (**herencia**). |
| Columnas `SUBTOTAL`, `TOTAL`, `VALOR_RECAUDAR` que llenan triggers | Métodos `fn_subtotal()`, `fn_total()`, `fn_saldo()` que **calculan** desde la colección (se verificó que dan lo mismo). |

### 13.3 Diagrama de clases

```mermaid
classDiagram
    direction LR

    class t_persona {
        <<NOT INSTANTIABLE · NOT FINAL>>
        id
        nombre
        telefono
        correo
        activo
        fecha_cre
        fecha_act
        fn_nombre_completo() VARCHAR2
    }
    class t_cliente {
        documento
        direccion : t_direccion
        zona : REF t_zona_domicilio
    }
    class t_proveedor {
        nit
        direccion
    }
    class t_usuario {
        apellido
        rol : REF t_rol
        ultimo_acceso
        fn_nombre_completo() VARCHAR2 «OVERRIDING»
        fn_perfil() VARCHAR2
        fn_tiene_permiso(codigo) NUMBER
    }
    t_persona <|-- t_cliente
    t_persona <|-- t_proveedor
    t_persona <|-- t_usuario

    class t_direccion {
        <<embebido>>
        direccion
        ciudad
        fn_texto() VARCHAR2
    }
    t_cliente *-- t_direccion

    class t_permiso {
        id
        codigo
        nombre
        modulo
        activo
    }
    class t_perfil {
        id
        nombre
        activo
        permisos : tt_ref_permisos
        fn_tiene_permiso(codigo) NUMBER
    }
    class t_rol {
        id
        nombre
        perfil : REF t_perfil
    }
    class t_menu {
        id
        nombre
        ruta
        icono
        orden
        padre : REF t_menu
        permiso : REF t_permiso
    }
    t_perfil o-- "*" t_permiso : colección de REF
    t_rol --> t_perfil : REF
    t_usuario --> t_rol : REF
    t_menu --> t_menu : padre
    t_menu --> t_permiso : REF

    class t_categoria {
        id
        nombre
    }
    class t_unidad_medida {
        id
        nombre
        abreviatura
    }
    class t_zona_domicilio {
        id
        nombre
        valor_domicilio
    }
    class t_metodo_pago {
        id
        nombre
    }
    class t_fase_pedido {
        id
        nombre
    }
    t_cliente --> t_zona_domicilio : REF

    class t_producto {
        id
        codigo
        nombre
        categoria : REF t_categoria
        unidad : REF t_unidad_medida
        precio_compra
        precio_venta
        existencia_actual
        existencia_minima
        proveedores : tt_proveedores_producto
        fn_ganancia() NUMBER
        fn_estado_stock() VARCHAR2
    }
    class t_proveedor_producto {
        proveedor : REF t_proveedor
        precio_referencia
    }
    t_producto --> t_categoria : REF
    t_producto --> t_unidad_medida : REF
    t_producto *-- "*" t_proveedor_producto
    t_proveedor_producto --> t_proveedor : REF

    class t_compra {
        id
        codigo
        proveedor : REF t_proveedor
        usuario : REF t_usuario
        detalles : tt_detalles_compra
        fn_total() NUMBER
    }
    class t_detalle_compra {
        producto : REF t_producto
        cantidad
        precio_unitario
        subtotal
    }
    t_compra *-- "*" t_detalle_compra
    t_compra --> t_proveedor : REF
    t_detalle_compra --> t_producto : REF

    class t_pedido {
        id
        codigo
        cliente : REF t_cliente
        vendedor : REF t_usuario
        domiciliario : REF t_usuario
        fase : REF t_fase_pedido
        zona : REF t_zona_domicilio
        es_domicilio
        entrega_en : t_direccion
        valor_domicilio
        descuento
        precio_extra
        detalles : tt_detalles_pedido
        pagos : tt_pagos
        historial : tt_historial_fases
        entrega : t_entrega
        fn_subtotal() NUMBER
        fn_total() NUMBER
        fn_total_pagado() NUMBER
        fn_saldo() NUMBER
        fn_fase() VARCHAR2
        fn_cantidad_productos() NUMBER
    }
    class t_detalle_pedido {
        producto : REF t_producto
        cantidad
        precio_unitario
        subtotal
    }
    class t_pago {
        metodo : REF t_metodo_pago
        usuario : REF t_usuario
        valor
        pagado
        referencia
    }
    class t_historial_fase {
        fase : REF t_fase_pedido
        usuario : REF t_usuario
        fecha_cre
    }
    class t_entrega {
        <<embebido>>
        domiciliario : REF t_usuario
        fecha_entrega
        efectivo_recaudado
    }
    t_pedido --> t_cliente : REF
    t_pedido --> t_usuario : vendedor / domiciliario
    t_pedido --> t_fase_pedido : REF
    t_pedido *-- "*" t_detalle_pedido
    t_pedido *-- "*" t_pago
    t_pedido *-- "*" t_historial_fase
    t_pedido *-- t_entrega
    t_pedido *-- t_direccion
    t_pago --> t_metodo_pago : REF
    t_detalle_pedido --> t_producto : REF

    class t_movimiento {
        id
        tipo
        motivo
        cantidad
        existencia_anterior
        existencia_nueva
        producto : REF t_producto
        usuario : REF t_usuario
        pedido : REF t_pedido
        compra : REF t_compra
    }
    t_movimiento --> t_producto : REF
    t_movimiento --> t_pedido : REF
    t_movimiento --> t_compra : REF
```

**Cómo leerlo:** `<|--` herencia · `*--` composición (la parte vive dentro del todo: colección u
objeto embebido) · `-->` referencia `REF` a otro objeto · `o--` colección de referencias.

### 13.4 Objetos que se crearon

| Objeto | Cantidad | Detalle |
|---|---|---|
| Tipos de objeto | 24 | `t_persona` (+3 subtipos), `t_direccion`, 5 catálogos, permiso, perfil, rol, menú, producto (+ proveedor del producto), compra (+ detalle), pedido (+ detalle, pago, historial, entrega) y movimiento. |
| Tipos colección (`TT_*`) | 6 | `tt_ref_permisos` (REF a permisos, dentro del perfil), `tt_proveedores_producto`, `tt_detalles_compra`, `tt_detalles_pedido`, `tt_pagos`, `tt_historial_fases`. |
| Cuerpos de tipo | 7 | Los métodos de `t_direccion`, `t_persona`, `t_usuario`, `t_perfil`, `t_producto`, `t_compra`, `t_pedido`. |
| Vistas de objetos | 16 | `OV_CATEGORIAS`, `OV_UNIDADES_MEDIDA`, `OV_ZONAS_DOMICILIO`, `OV_METODOS_PAGO`, `OV_FASES_PEDIDO`, `OV_PERMISOS`, `OV_PERFILES`, `OV_ROLES`, `OV_CLIENTES`, `OV_PROVEEDORES`, `OV_USUARIOS`, `OV_MENUS`, `OV_PRODUCTOS`, `OV_COMPRAS`, `OV_PEDIDOS`, `OV_MOVIMIENTOS_INVENTARIO`. |
| Tipos `SYS_YOID…$` | 16 | Los crea Oracle solo, uno por vista de objetos, para guardar el identificador del objeto basado en la llave primaria. No se tocan. |

Por eso `SELECT object_type, COUNT(*) FROM user_objects GROUP BY object_type` muestra 46 tipos y
23 vistas (7 relacionales + 16 de objetos).

### 13.5 Cómo se consulta

```sql
-- REF con punto: sin JOIN
SELECT p.codigo, p.cliente.nombre, p.fase.nombre, p.vendedor.fn_nombre_completo(), p.fn_total(), p.fn_saldo()
  FROM ov_pedidos p;

-- Colección anidada: TABLE() la "despliega" en filas
SELECT p.codigo, d.producto.nombre, d.producto.categoria.nombre, d.cantidad, d.subtotal
  FROM ov_pedidos p, TABLE(p.detalles) d;

-- Métodos y herencia
SELECT u.fn_nombre_completo(), u.fn_perfil(), u.fn_tiene_permiso('REPORTES_VER') FROM ov_usuarios u;
SELECT c.fn_nombre_completo(), c.direccion.fn_texto() FROM ov_clientes c;

-- El objeto completo (VALUE) y seguir una REF a mano (DEREF)
SELECT VALUE(p) FROM ov_pedidos p WHERE p.codigo = 'CL-000001';
SELECT DEREF(p.cliente) FROM ov_pedidos p WHERE p.codigo = 'CL-000001';
```

### 13.6 Instalación y reinstalación

La capa va al final de `CANDYLINE_script_completo.sql`; también está sola en
`CANDYLINE_capa_objetos.sql`. Requiere el privilegio **`CREATE TYPE`**:

```sql
GRANT CREATE TYPE TO candyline;   -- o c##candyline
```

El archivo se puede volver a ejecutar: primero borra **solo** la capa (vistas `OV_*` y tipos, que
no guardan datos) y la vuelve a crear. Oracle no deja reemplazar un tipo del que dependen otros
(ORA-02303); por eso se borra antes de recrear.

### 13.7 Pruebas (2026-12-03)

- **En la base real `C##CANDYLINE`:** 0 objetos inválidos; cada vista `OV_*` tiene las mismas filas
  que su tabla; para los 4 pedidos los métodos `fn_subtotal`, `fn_total` y `fn_saldo` dan lo mismo
  que las columnas que llenan los triggers; las colecciones tienen las mismas filas que las tablas
  hijas; los permisos calculados con métodos coinciden con `PERFIL_PERMISOS` para todos los usuarios;
  las vistas rechazan cambios (ORA-42399) y `t_usuario` no expone la contraseña.
- **Instalación desde cero** del script completo en un esquema temporal (borrado al terminar): mismos
  conteos que la base real; flujo de negocio 32/32 y verificación de la capa 36/36; la capa se
  aplicó tres veces seguidas sin errores.

#### ⏳ Diferido — NO perder
- ⏳ **Escritura a través de los objetos** — las vistas `OV_*` son de solo lectura. Se podría escribir
  por ellas con triggers `INSTEAD OF`, pero duplicaría las reglas que ya tienen los paquetes. Se
  difirió porque la aplicación escribe con los paquetes; retomar solo si el curso exige DML sobre
  objetos.
- ~~Segundo esquema `C##CANDYLINE_OBJ` con tablas de objetos~~ — **descartado** por Camila Loaiza
  (2026-12-03): debía quedar en la misma base. Los archivos de esa prueba quedaron con el prefijo
  `DESCARTADO_` en `recursos_temporales`.

---

## 14. Normalización (2026-12-04)

### 14.1 Qué se hizo

Se revisó todo el esquema buscando tablas y columnas que repetían información. Antes se eliminó del
esquema el repositorio de migración de SQL Developer (134 tablas `STAGE_*`, `MD_*`, `MIGR*`… y 497
objetos) que se había creado por error dentro de `C##CANDYLINE` ese mismo día
(`CANDYLINE_limpieza_repositorio_migracion.sql`).

Cambios aplicados con **`CANDYLINE_migracion_normalizacion.sql`** (conserva los datos) e incluidos
en `CANDYLINE_script_completo.sql`, `CANDYLINE_datos_iniciales.sql` y `CANDYLINE_capa_objetos.sql`:

| # | Cambio | Por qué era redundante |
|---|---|---|
| ~~1~~ | ~~Se eliminó la tabla `ROLES`; `USUARIOS.ROL_ID` pasó a `USUARIOS.PERFIL_ID`.~~ **Revertido el mismo día** (ver 14.4): `ROLES` se conserva. | Se veía como copia 1:1 de `PERFILES`, pero Camila Loaiza decidió que roles y perfiles son relevantes en el proyecto. |
| 2 | Se quitó `ENTREGAS_DOMICILIO.USUARIO_DOMICILIARIO_ID`. | Era una copia de `PEDIDOS.USUARIO_DOMICILIARIO_ID` (la entrega es 1 a 1 con el pedido). Los reportes de domiciliarios lo toman del pedido. |
| 3 | Se quitó `USUARIOS.TOKEN_RECORDAR`. | Resto del login de Laravel; nunca se usó (0 filas con valor). |
| 4 | Se quitó `FECHA_ACT` de `HISTORIAL_FASES`, `MOVIMIENTOS_INVENTARIO` y `PERFIL_PERMISOS`, y el trigger `TRG_PERFIL_PERMISOS_FECHA_ACT`. | Las dos primeras no se pueden modificar (triggers de inmutabilidad) y `PERFIL_PERMISOS` solo se inserta o borra: `FECHA_ACT` siempre era igual a `FECHA_CRE`. |
| 5 | `SUBTOTAL` de `DETALLES_PEDIDO` y `DETALLES_COMPRA` es ahora **columna virtual**: `GENERATED ALWAYS AS (ROUND(CANTIDAD * PRECIO_UNITARIO, 2)) VIRTUAL`. | Se deriva de dos columnas de la misma fila. Ahora no ocupa espacio y no puede quedar desactualizado; se consulta igual (`SELECT subtotal ...`), pero **no se puede enviar en un INSERT/UPDATE**. |

Resultado final (con `ROLES` restaurada): **25 tablas, 35 índices adicionales, 35 llaves foráneas,
44 triggers, 30 tipos y 16 vistas de objetos**.

### 14.2 Decisiones (Camila Loaiza, 2026-12-04)

- Aplicar los 5 cambios ("Las 5"). Después, ese mismo día, **revertir el cambio 1**: `ROLES` se
  conserva (ver 14.4).
- **Se conservan a propósito** (desnormalización controlada, no se tocan): `PEDIDOS.SUBTOTAL`,
  `TOTAL` y `VALOR_RECAUDAR`, `COMPRAS.TOTAL`, `PEDIDOS.FASE_PEDIDO_ID` (fase actual; el historial
  está en `HISTORIAL_FASES`) y `PRODUCTOS.EXISTENCIA_ACTUAL` (saldo del kardex). Son agregados de
  otras filas que se consultan todo el tiempo; los mantienen los triggers.
- **No son redundancia** (fotos históricas, se conservan): `DETALLES_PEDIDO.PRECIO_UNITARIO`
  (precio congelado al vender), `PEDIDOS.VALOR_DOMICILIO`, `DIRECCION_ENTREGA` y `CIUDAD_ENTREGA`
  (pueden diferir de lo que hoy tienen la zona o el cliente), existencias antes/después del kardex.

### 14.3 Cómo se aplicó en la base real

1. Respaldo con Data Pump: `CANDYLINE_ANTES_NORMALIZACION_20261204.DMP` en `DATA_PUMP_DIR`.
2. Prueba desde cero en un esquema temporal (`C##CANDYLINE_PRUEBA`, borrado al terminar): flujo de
   negocio 32/32, normalización 15/15, capa de objetos 35/35.
3. Migración en `C##CANDYLINE`. Antes de quitar nada verifica que no se pierdan datos (entregas con
   domiciliario distinto al del pedido, tokens, subtotales que no cuadren, usuarios sin rol): todo
   dio 0. El perfil de cada usuario se copió desde su rol con los triggers de `USUARIOS`
   desactivados, para no dejar una auditoría falsa. Las columnas quedaron en el mismo orden que en
   una instalación nueva (truco `INVISIBLE` → `VISIBLE`).
4. Verificación: comparación del diccionario de datos contra la instalación nueva (columnas y su
   orden, restricciones, índices, triggers y objetos): **sin diferencias**; 0 objetos inválidos;
   normalización 15/15 y capa de objetos 34/35 (la única diferencia es el nombre del administrador:
   en la base real es "Administrador", no "Admin"; el método funciona).


### 14.4 Restauración de `ROLES` (2026-12-04)

**Decisión (Camila Loaiza, 2026-12-04):** la tabla `ROLES` no se elimina; `ROLES` y `PERFILES` son
relevantes en el proyecto. Se revirtió solo el cambio 1; los cambios 2 a 5 se conservan. El modelo
vuelve a ser `USUARIOS.ROL_ID → ROLES.PERFIL_ID → PERFILES`, con `t_rol`, `OV_ROLES`,
`TRG_AUD_ROLES` y `TRG_ROLES_FECHA_ACT`.

Cómo se aplicó, con **`CANDYLINE_migracion_restaurar_roles.sql`** (conserva los datos):

1. Respaldo: `CANDYLINE_ANTES_RESTAURAR_ROLES_20261204.DMP` en `DATA_PUMP_DIR`.
2. Prueba desde cero del script completo en un esquema temporal (`C##CANDYLINE_PRROL`, borrado al
   terminar): flujo 32/32, normalización 15/15, capa de objetos 35/35.
3. Del respaldo previo a la normalización se importaron `ROLES` y `USUARIOS` como tablas temporales,
   para recuperar los **3 roles originales con sus ID y fechas** y el rol de cada usuario (los 4
   coincidían con su perfil actual). El script crea `ROLES` con esos datos antes de crear sus
   triggers y copia el rol a `USUARIOS` con sus triggers desactivados, así que no hay auditoría
   falsa. Después borra las tablas temporales.
4. Verificación contra la instalación nueva (columnas y orden, restricciones, índices, triggers,
   objetos): **sin diferencias**; 0 objetos inválidos; normalización 15/15; capa de objetos 34/35
   (solo difiere el nombre del administrador de la base real, "Administrador").

### 14.5 Qué cambia para quien use la base

- Usuarios: igual que antes de la normalización (`ROL_ID`).
- No enviar `SUBTOTAL` en `INSERT`/`UPDATE` de los detalles (da ORA-54013). Los paquetes ya no lo
  envían.
- No existen `USUARIOS.TOKEN_RECORDAR` ni `ENTREGAS_DOMICILIO.USUARIO_DOMICILIARIO_ID` (el
  domiciliario se lee del pedido).

#### ⏳ Diferido — NO perder
- ⏳ **Aplicación PHP** — si usa `TOKEN_RECORDAR` o `ENTREGAS_DOMICILIO.USUARIO_DOMICILIARIO_ID`, o
  envía `SUBTOTAL` de los detalles, hay que ajustarla. No se revisó porque el código PHP no está en
  este equipo; retomar al conectar la aplicación a esta versión de la base.
- ⏳ **Respaldos de Data Pump** — `CANDYLINE_ANTES_NORMALIZACION_20261204.DMP` y
  `CANDYLINE_ANTES_RESTAURAR_ROLES_20261204.DMP` se pueden borrar cuando la aplicación quede probada
  con esta versión de la base.

---

## 15. Bitácora de excepciones y menús de trazabilidad (2026-12-04)

### 15.1 Qué se hizo
Para la app web (proyecto `Desktop\Candyline1`, iteración 1.1) se agregaron a la base:

| # | Cambio | Para qué |
|---|---|---|
| 1 | Tabla **`BITACORA_EXCEPCIONES`** (`id, fecha_cre, codigo, nombre, mensaje, usuario_id, correo, modulo, pila`) + índices `BITACORA_EXC_FECHA_IDX` y `BITACORA_EXC_CODIGO_IDX`. | Saber qué errores de negocio ocurrieron, a quién y desde dónde (pila de llamadas). |
| 2 | Procedimiento **privado** `sp_registrar_excepcion` en el cuerpo de `PKG_ERRORES`, con `PRAGMA AUTONOMOUS_TRANSACTION`. `sp_lanzar` lo llama justo antes del `RAISE_APPLICATION_ERROR`. | El registro queda aunque la operación que falló haga ROLLBACK. Si registrar falla, la excepción original igual se lanza. La especificación del paquete no cambió (nada se invalida). |
| 3 | Trigger `TRG_BITACORA_EXC_INMUTABLE` + error **-20093** `BITACORA_EXC_INMUTABLE`. | La bitácora es de solo inserción, como `AUDITORIAS`. |
| 4 | `PKG_MANTENIMIENTO`: `BITACORA_EXCEPCIONES` en la lista de tablas sin auditoría. | Que `sp_generar_triggers_genericos` no le cree un `TRG_AUD_` (sería una auditoría por cada excepción). |
| 5 | Menús **Auditoría** (`/auditoria`), **Excepciones** (`/excepciones`) y **Capa de objetos** (`/objetos`) bajo Administración, con `USUARIOS_GESTIONAR`. | Pantallas de trazabilidad de la app web. |

Solo se registran las excepciones que pasan por `pkg_errores.sp_lanzar` (las propias, -20000..-20999);
un ORA de Oracle sin capturar no pasa por ahí.

### 15.2 Archivos
- Scripts fuente (idempotentes) en el repo de la app: `sql/01_menu_trazabilidad_objetos.sql` y
  `sql/02_bitacora_excepciones.sql`. Se aplican con `npm run bd:aplicar -- --confirmo`.
- `CANDYLINE_script_completo.sql`: el script 02 se agregó **al final** como sección propia; reemplaza
  los cuerpos de `PKG_ERRORES` y `PKG_MANTENIMIENTO` definidos más arriba (la última definición queda).
- `CANDYLINE_datos_iniciales.sql`: error -20093 y las 3 opciones de menú.
- Respaldos de antes del cambio: `CANDYLINE_*_ANTES_trazabilidad_web.*`.

### 15.3 Cómo se aplicó en la base real
2026-12-04, con OK de Camila Loaiza, sobre `C##CANDYLINE`: objetos inválidos antes 0, después 0;
quedaron 26 tablas, 37 índices adicionales, 45 triggers, 65 mensajes de error y 31 opciones de menú.
Antes se probó completo en un esquema temporal (`C##CANDYLINE_PRUEBA_WEB`) con 71 pruebas automáticas.

### 15.4 Consultas útiles
```sql
-- Últimas excepciones
SELECT fecha_cre, codigo, mensaje, correo, modulo FROM bitacora_excepciones ORDER BY id DESC FETCH FIRST 20 ROWS ONLY;
-- Las más frecuentes
SELECT codigo, nombre, COUNT(*) veces FROM bitacora_excepciones GROUP BY codigo, nombre ORDER BY veces DESC;
```

#### ⏳ Diferido — NO perder
- ⏳ **Depuración de la bitácora** — crece con cada error de negocio y no se puede borrar (trigger).
  Si llega a pesar, definir una política de archivo (p. ej. deshabilitar el trigger en una tarea de
  mantenimiento controlada). No urgente con el volumen actual.

---

## 16. Paquete de usuarios `PKG_USUARIOS` (2026-12-04)

### 16.1 Qué se hizo
Para la pantalla Usuarios de la app web (iteración 1.3) se agregó un paquete nuevo; `PKG_SEGURIDAD`
y las tablas no cambiaron.

| Procedimiento | Permiso | Qué hace |
|---|---|---|
| `sp_crear_usuario(rol_id, nombre, apellido, telefono, correo, hash_clave, OUT usuario_id)` | USUARIOS_GESTIONAR | Crea el usuario. Correo repetido → -20101; rol inexistente → -20105. |
| `sp_actualizar_usuario(usuario_id, rol_id, nombre, apellido, telefono, correo)` | USUARIOS_GESTIONAR | Edita datos y rol (no la clave). |
| `sp_cambiar_clave(usuario_id, hash_clave)` | USUARIOS_GESTIONAR | El administrador restablece una clave. |
| `sp_cambiar_mi_clave(hash_clave)` | solo sesión | El usuario en sesión cambia la suya (la app verifica antes la clave actual). |
| `sp_cambiar_estado(usuario_id, activo)` | USUARIOS_GESTIONAR | Activa o desactiva; nadie puede desactivarse a sí mismo (-20104). |

Mensajes nuevos en `ERRORES` (módulo Seguridad): -20101 correo repetido, -20102 la clave no es hash
bcrypt, -20103 id inexistente, -20104 autodesactivación, -20105 rol inexistente, -20106 dato inválido.

### 16.2 Por qué la clave llega como hash
Oracle no tiene bcrypt (DBMS_CRYPTO no lo trae) y el login compara hashes bcrypt `$2y$`, los mismos
de la aplicación PHP. La aplicación calcula el hash y el paquete **solo acepta un hash bcrypt válido**:
una clave en texto plano se rechaza con -20102. La clave plana nunca llega a la base. La auditoría
genérica ya excluía la columna `CONTRASENA`.

Desde SQL Developer (sin la app) hay que pasar un hash ya generado, por ejemplo:
```sql
EXEC pkg_seguridad.sp_establecer_usuario('admin@candyline.com');
VARIABLE id NUMBER
EXEC pkg_usuarios.sp_crear_usuario(2, 'Ana', 'Pérez', NULL, 'ana@candyline.com', '<HASH_BCRYPT>', :id);
COMMIT;
```

### 16.3 Archivos y aplicación
- Fuente en el repo de la app: `sql/03_pkg_usuarios.sql` (idempotente; `npm run bd:aplicar -- --confirmo 03_pkg_usuarios.sql`).
- `CANDYLINE_script_completo.sql`: agregado al final; `CANDYLINE_datos_iniciales.sql`: mensajes -20101..-20106.
- Respaldos de antes del cambio: `CANDYLINE_*_ANTES_pkg_usuarios.*`.
- Aplicado en `C##CANDYLINE` el 2026-12-04 con OK de Camila Loaiza: 0 inválidos antes y después;
  71 mensajes de error, 8 paquetes.

#### ⏳ Diferido — NO perder
- ⏳ **Protección contra quedarse sin acceso** — nada impide quitar USUARIOS_GESTIONAR al perfil
  ADMINISTRADOR o desactivar el menú Administración. Si se necesita, la regla debe ir en la base.


## 17. Reglas de protección `PKG_REGLAS` (2026-12-05)

### 17.1 Qué protegen
Desde la app web los maestros se editan directo (métodos de pago, perfiles, roles, menú). Sin estas
reglas se podía dejar el sistema roto sin pantalla para arreglarlo:

| Regla | Si se rompe | Vigila |
|---|---|---|
| Al menos un usuario **activo**, con perfil **activo** que tenga el permiso **activo** `USUARIOS_GESTIONAR` | -20107 | `TRG_REGLA_USUARIOS` (activo, rol), `TRG_REGLA_ROLES` (perfil), `TRG_REGLA_PERFILES` (activo), `TRG_REGLA_PERFIL_PERMISOS`, `TRG_REGLA_PERMISOS` (código, activo) |
| Las opciones **Usuarios** (`/usuarios`) y **Perfiles y permisos** (`/perfiles`) del menú, y su grupo, siguen activas | -20107 | `TRG_REGLA_MENUS` (activo, ruta, padre) |
| El método de pago **EFECTIVO** existe y está activo (`PKG_PEDIDOS` lo busca por nombre en las entregas) | -20108 | `TRG_REGLA_METODOS_PAGO` (nombre, activo) |

### 17.2 Cómo funcionan
Son triggers **de sentencia** (`AFTER UPDATE/DELETE`, sin `FOR EACH ROW`): pueden leer su propia
tabla sin ORA-04091 y revisan el estado **final**. Si la regla no se cumple lanzan el error con
`pkg_errores.sp_lanzar` (queda en `BITACORA_EXCEPCIONES`) y Oracle deshace la sentencia. Solo vigilan
UPDATE y DELETE: los INSERT no rompen estas reglas y la carga inicial no se afecta. Un login (que
actualiza `ULTIMO_ACCESO`) no las dispara. Valen igual desde la app que desde SQL Developer.

Consecuencia práctica: con **un solo administrador** activo, ese usuario no se puede desactivar ni
cambiar de rol hasta que exista otro.

### 17.3 Archivos y aplicación
- Fuente en el repo de la app: `sql/04_reglas_proteccion.sql` (idempotente; `npm run bd:aplicar -- --confirmo 04_reglas_proteccion.sql`).
- `CANDYLINE_script_completo.sql`: agregado al final; `CANDYLINE_datos_iniciales.sql`: mensajes -20107 y -20108.
- Aplicado en `C##CANDYLINE` el 2026-12-05 con OK de Camila Loaiza: 0 inválidos antes y después;
  9 paquetes, 52 triggers, 73 mensajes de error.
- Cierra el ⏳ *Protección contra quedarse sin acceso* de la sección 16.

#### ⏳ Diferido — NO perder
- ⏳ **Bloqueo por intentos fallidos / vencimiento de clave** — requiere columnas nuevas en `USUARIOS` y
  cambiar el login de la app; queda como decisión aparte.
