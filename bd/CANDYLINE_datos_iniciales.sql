-- =====================================================================
-- CANDYLINE - Datos iniciales (obligatorios)
-- Fecha: 2026-12-03 · Autora: Camila Loaiza (Aux. Infraestructura TI)
-- Ejecutar con F5 después de CANDYLINE_script_completo.sql, conectado al mismo usuario.
-- El sistema no funciona sin estos catálogos: los triggers y paquetes los buscan por nombre
-- (fase 'PEDIDO', método 'EFECTIVO', códigos de permiso y de error).
-- Antes de ejecutar: reemplace <HASH_BCRYPT> por el hash de la clave del administrador.
-- =====================================================================
SET DEFINE OFF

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

-- ===================== DATOS: CATÁLOGO DE ERRORES =====================
MERGE INTO errores e USING (SELECT -20001 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20001, 'SIN_SESION', 'NEGOCIO', 'Seguridad', 'No hay un usuario en sesión. Ejecute primero: EXEC pkg_seguridad.sp_establecer_usuario(''correo@candyline.com'');');
MERGE INTO errores e USING (SELECT -20002 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20002, 'FASE_NO_EXISTE', 'NEGOCIO', 'Pedidos', 'La fase {1} no existe en FASES_PEDIDO');
MERGE INTO errores e USING (SELECT -20003 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20003, 'SIN_PERMISO', 'NEGOCIO', 'Seguridad', 'El usuario {1} no tiene el permiso {2}');
MERGE INTO errores e USING (SELECT -20010 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20010, 'CANTIDAD_MOVIMIENTO_INVALIDA', 'NEGOCIO', 'Inventario', 'La cantidad del movimiento debe ser mayor que cero');
MERGE INTO errores e USING (SELECT -20011 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20011, 'TIPO_MOVIMIENTO_INVALIDO', 'NEGOCIO', 'Inventario', 'Tipo de movimiento no válido: {1}');
MERGE INTO errores e USING (SELECT -20012 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20012, 'EXISTENCIA_INSUFICIENTE', 'NEGOCIO', 'Inventario', 'Existencia insuficiente de "{1}". Disponible: {2}, solicitado: {3}');
MERGE INTO errores e USING (SELECT -20013 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20013, 'PRODUCTO_NO_EXISTE', 'NEGOCIO', 'Inventario', 'El producto {1} no existe');
MERGE INTO errores e USING (SELECT -20014 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20014, 'EXISTENCIA_REAL_INVALIDA', 'NEGOCIO', 'Inventario', 'La existencia real debe ser un número entero mayor o igual a cero');
MERGE INTO errores e USING (SELECT -20016 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20016, 'COMPRA_DUPLICADA', 'NEGOCIO', 'Inventario', 'Ya existe una compra con el código {1}');
MERGE INTO errores e USING (SELECT -20017 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20017, 'PEDIDO_CERRADO', 'NEGOCIO', 'Pedidos', 'El pedido {1} está {2} y ya no se puede modificar');
MERGE INTO errores e USING (SELECT -20019 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20019, 'PEDIDO_CON_SALDO', 'NEGOCIO', 'Pedidos', 'El pedido {1} tiene saldo pendiente de {2}');
MERGE INTO errores e USING (SELECT -20020 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20020, 'PEDIDO_NO_SE_BORRA', 'NEGOCIO', 'Pedidos', 'Los pedidos no se eliminan. Cancele el pedido {1} con pkg_pedidos.sp_cambiar_fase');
MERGE INTO errores e USING (SELECT -20021 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20021, 'PEDIDO_NO_EXISTE', 'NEGOCIO', 'Pedidos', 'El pedido {1} no existe');
MERGE INTO errores e USING (SELECT -20022 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20022, 'CLIENTE_INACTIVO', 'NEGOCIO', 'Pedidos', 'El cliente está inactivo');
MERGE INTO errores e USING (SELECT -20023 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20023, 'REFERENCIA_PEDIDO_NO_EXISTE', 'NEGOCIO', 'Pedidos', 'El cliente, la zona o la fase indicada no existe');
MERGE INTO errores e USING (SELECT -20024 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20024, 'ENTREGA_FASE_INVALIDA', 'NEGOCIO', 'Pedidos', 'Solo se registra la entrega de un pedido EMPACADO (fase actual: {1})');
MERGE INTO errores e USING (SELECT -20025 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20025, 'FALTA_METODO_EFECTIVO', 'NEGOCIO', 'Pedidos', 'Falta el método de pago EFECTIVO en METODOS_PAGO');
MERGE INTO errores e USING (SELECT -20026 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20026, 'PEDIDO_DATOS_BLOQUEADOS', 'NEGOCIO', 'Pedidos', 'Cliente, tipo de entrega, descuento y cargo extra solo se pueden cambiar en fase PEDIDO');
MERGE INTO errores e USING (SELECT -20027 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20027, 'TOTAL_MENOR_QUE_PAGADO', 'NEGOCIO', 'Pedidos', 'El total del pedido ({1}) quedaría por debajo de lo ya pagado ({2})');
MERGE INTO errores e USING (SELECT -20028 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20028, 'TRANSICION_INVALIDA', 'NEGOCIO', 'Pedidos', 'El pedido {1} ({2}) no puede pasar de {3} a {4}');
MERGE INTO errores e USING (SELECT -20029 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20029, 'PEDIDO_SIN_PRODUCTOS', 'NEGOCIO', 'Pedidos', 'No se puede empacar un pedido sin productos');
MERGE INTO errores e USING (SELECT -20030 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20030, 'DETALLE_FUERA_DE_FASE', 'NEGOCIO', 'Pedidos', 'Los productos del pedido {1} solo se pueden modificar en fase PEDIDO (fase actual: {2})');
MERGE INTO errores e USING (SELECT -20031 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20031, 'CANTIDAD_INVALIDA', 'NEGOCIO', 'Pedidos', 'La cantidad debe ser un número entero mayor que cero');
MERGE INTO errores e USING (SELECT -20032 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20032, 'PRODUCTO_NO_ESTA_EN_PEDIDO', 'NEGOCIO', 'Pedidos', 'El producto no hace parte del pedido');
MERGE INTO errores e USING (SELECT -20033 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20033, 'DETALLE_NO_SE_MUEVE', 'NEGOCIO', 'Pedidos', 'No se puede cambiar el pedido ni el producto de una línea. Quite la línea y agregue otra');
MERGE INTO errores e USING (SELECT -20034 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20034, 'PRODUCTO_INACTIVO', 'NEGOCIO', 'Pedidos', 'El producto "{1}" está inactivo');
MERGE INTO errores e USING (SELECT -20035 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20035, 'CANTIDAD_INVALIDA_ACTUALIZAR', 'NEGOCIO', 'Pedidos', 'La cantidad debe ser un número entero mayor que cero. Para quitar el producto use pkg_pedidos.sp_quitar_producto_pedido');
MERGE INTO errores e USING (SELECT -20036 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20036, 'DETALLE_REFERENCIA_NO_EXISTE', 'NEGOCIO', 'Pedidos', 'El pedido o el producto no existe');
MERGE INTO errores e USING (SELECT -20037 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20037, 'DESCUENTO_MAYOR_SUBTOTAL', 'NEGOCIO', 'Pedidos', 'El descuento no puede ser mayor que el subtotal');
MERGE INTO errores e USING (SELECT -20038 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20038, 'FALTA_DATOS_DOMICILIO', 'NEGOCIO', 'Pedidos', 'Asigne domiciliario, zona y dirección (pkg_pedidos.sp_asignar_domicilio) antes de empacar');
MERGE INTO errores e USING (SELECT -20039 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20039, 'ENTREGADO_SOLO_CON_ENTREGA', 'NEGOCIO', 'Pedidos', 'Registre la entrega con pkg_pedidos.sp_registrar_entrega para pasar el pedido a ENTREGADO');
MERGE INTO errores e USING (SELECT -20040 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20040, 'PAGO_FASE_INVALIDA', 'NEGOCIO', 'Pagos', 'No se pueden registrar ni modificar pagos de un pedido {1}');
MERGE INTO errores e USING (SELECT -20041 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20041, 'METODO_PAGO_INACTIVO', 'NEGOCIO', 'Pagos', 'El método de pago está inactivo');
MERGE INTO errores e USING (SELECT -20042 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20042, 'METODO_PAGO_NO_EXISTE', 'NEGOCIO', 'Pagos', 'El método de pago {1} no existe');
MERGE INTO errores e USING (SELECT -20043 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20043, 'PAGO_NO_SE_MUEVE', 'NEGOCIO', 'Pagos', 'No se puede mover un pago a otro pedido');
MERGE INTO errores e USING (SELECT -20044 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20044, 'PAGOS_SUPERAN_TOTAL', 'NEGOCIO', 'Pagos', 'Los pagos del pedido {1} ({2}) superarían el total ({3})');
MERGE INTO errores e USING (SELECT -20045 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20045, 'ENTREGA_CERRADA', 'NEGOCIO', 'Entregas', 'El pedido está {1} y su entrega ya no se modifica');
MERGE INTO errores e USING (SELECT -20046 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20046, 'ENTREGA_NO_SE_BORRA', 'NEGOCIO', 'Entregas', 'Las entregas registradas no se eliminan');
MERGE INTO errores e USING (SELECT -20047 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20047, 'PEDIDO_NO_ES_DOMICILIO', 'NEGOCIO', 'Entregas', 'El pedido {1} es para recoger en tienda');
MERGE INTO errores e USING (SELECT -20048 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20048, 'ENTREGA_NO_SE_MUEVE', 'NEGOCIO', 'Entregas', 'No se puede mover la entrega a otro pedido');
MERGE INTO errores e USING (SELECT -20049 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20049, 'SIN_DOMICILIARIO', 'NEGOCIO', 'Entregas', 'El pedido no tiene domiciliario asignado');
MERGE INTO errores e USING (SELECT -20050 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20050, 'PROVEEDOR_INACTIVO', 'NEGOCIO', 'Inventario', 'El proveedor está inactivo');
MERGE INTO errores e USING (SELECT -20051 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20051, 'PROVEEDOR_NO_EXISTE', 'NEGOCIO', 'Inventario', 'El proveedor {1} no existe');
MERGE INTO errores e USING (SELECT -20052 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20052, 'CANTIDAD_COMPRA_INVALIDA', 'NEGOCIO', 'Inventario', 'La cantidad debe ser un número entero mayor que cero');
MERGE INTO errores e USING (SELECT -20053 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20053, 'EFECTIVO_SUPERA_TOTAL', 'NEGOCIO', 'Entregas', 'El efectivo recaudado ({1}) supera el total del pedido ({2})');
MERGE INTO errores e USING (SELECT -20054 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20054, 'ZONA_INACTIVA', 'NEGOCIO', 'Entregas', 'La zona de domicilio está inactiva');
MERGE INTO errores e USING (SELECT -20055 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20055, 'USUARIO_NO_DOMICILIARIO', 'NEGOCIO', 'Entregas', 'El usuario asignado debe tener perfil DOMICILIARIO y estar activo');
MERGE INTO errores e USING (SELECT -20060 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20060, 'DETALLE_COMPRA_INMUTABLE', 'NEGOCIO', 'Inventario', 'Los productos de una compra no se modifican porque ya afectaron el inventario. Use pkg_inventario.sp_ajustar_inventario para corregir');
MERGE INTO errores e USING (SELECT -20070 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20070, 'AGRUPACION_VENTAS_INVALIDA', 'NEGOCIO', 'Reportes', 'Agrupación no válida. Use PRODUCTO, CATEGORIA o METODO_PAGO');
MERGE INTO errores e USING (SELECT -20071 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20071, 'AGRUPACION_DOMICILIOS_INVALIDA', 'NEGOCIO', 'Reportes', 'Agrupación no válida. Use DOMICILIARIO o ZONA');
MERGE INTO errores e USING (SELECT -20090 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20090, 'AUDITORIA_INMUTABLE', 'NEGOCIO', 'Auditoría', 'AUDITORIAS es de solo inserción: sus registros no se pueden modificar ni eliminar');
MERGE INTO errores e USING (SELECT -20091 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20091, 'KARDEX_INMUTABLE', 'NEGOCIO', 'Inventario', 'El kardex (MOVIMIENTOS_INVENTARIO) no se modifica. Use pkg_inventario.sp_ajustar_inventario para corregir');
MERGE INTO errores e USING (SELECT -20092 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20092, 'HISTORIAL_INMUTABLE', 'NEGOCIO', 'Pedidos', 'El historial de fases no se puede modificar ni eliminar');
MERGE INTO errores e USING (SELECT -20093 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20093, 'BITACORA_EXC_INMUTABLE', 'NEGOCIO', 'Errores', 'BITACORA_EXCEPCIONES es de solo inserción: sus registros no se pueden modificar ni eliminar');
MERGE INTO errores e USING (SELECT -20100 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20100, 'USUARIO_NO_EXISTE', 'NEGOCIO', 'Seguridad', 'El usuario {1} no existe o está inactivo');
MERGE INTO errores e USING (SELECT -20101 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20101, 'USUARIO_CORREO_DUPLICADO', 'NEGOCIO', 'Seguridad', 'Ya existe un usuario con el correo {1}');
MERGE INTO errores e USING (SELECT -20102 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20102, 'CLAVE_NO_ES_HASH', 'NEGOCIO', 'Seguridad', 'La clave debe llegar como hash bcrypt; nunca se guarda una clave en texto plano');
MERGE INTO errores e USING (SELECT -20103 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20103, 'USUARIO_ID_NO_EXISTE', 'NEGOCIO', 'Seguridad', 'El usuario con id {1} no existe');
MERGE INTO errores e USING (SELECT -20104 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20104, 'AUTODESACTIVACION', 'NEGOCIO', 'Seguridad', 'No puede desactivar su propio usuario');
MERGE INTO errores e USING (SELECT -20105 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20105, 'ROL_NO_EXISTE', 'NEGOCIO', 'Seguridad', 'El rol {1} no existe');
MERGE INTO errores e USING (SELECT -20106 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20106, 'DATO_USUARIO_INVALIDO', 'NEGOCIO', 'Seguridad', 'Dato de usuario no válido: {1}');
MERGE INTO errores e USING (SELECT -20107 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20107, 'SIN_ACCESO_ADMINISTRACION', 'NEGOCIO', 'Seguridad', 'No se puede: {1}. Siempre debe quedar alguien que pueda entrar a Administración');
MERGE INTO errores e USING (SELECT -20108 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20108, 'EFECTIVO_REQUERIDO', 'NEGOCIO', 'Pedidos', 'El método de pago EFECTIVO no se puede desactivar, renombrar ni borrar: lo usan las entregas a domicilio');
MERGE INTO errores e USING (SELECT -1 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-1, 'DUP_VAL_ON_INDEX', 'PREDEFINIDA', 'General', 'Ya existe un registro con ese valor (dato repetido en un campo único)');
MERGE INTO errores e USING (SELECT -1403 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-1403, 'NO_DATA_FOUND', 'PREDEFINIDA', 'General', 'No se encontró el registro buscado');
MERGE INTO errores e USING (SELECT -1422 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-1422, 'TOO_MANY_ROWS', 'PREDEFINIDA', 'General', 'La consulta devolvió más de un registro cuando se esperaba uno');
MERGE INTO errores e USING (SELECT -1476 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-1476, 'ZERO_DIVIDE', 'PREDEFINIDA', 'General', 'División por cero');
MERGE INTO errores e USING (SELECT -6502 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-6502, 'VALUE_ERROR', 'PREDEFINIDA', 'General', 'Valor no válido: texto muy largo o número mal escrito');
MERGE INTO errores e USING (SELECT -1722 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-1722, 'INVALID_NUMBER', 'PREDEFINIDA', 'General', 'El valor no es un número válido');
MERGE INTO errores e USING (SELECT -1400 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-1400, 'CAMPO_OBLIGATORIO', 'NO_PREDEFINIDA', 'General', 'Falta un dato obligatorio');
MERGE INTO errores e USING (SELECT -2290 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-2290, 'CHECK_VIOLADO', 'NO_PREDEFINIDA', 'General', 'El valor no cumple una regla de la tabla (CHECK)');
MERGE INTO errores e USING (SELECT -2291 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-2291, 'PADRE_NO_EXISTE', 'NO_PREDEFINIDA', 'General', 'El registro relacionado no existe (llave foránea)');
MERGE INTO errores e USING (SELECT -2292 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-2292, 'TIENE_HIJOS', 'NO_PREDEFINIDA', 'General', 'No se puede borrar: hay otros registros que dependen de este');
COMMIT;


-- ===================== DATOS: MENÚ DE LA APLICACIÓN =====================
-- Menú inicial de Candy Line (opción padre -> hijas). permiso NULL = visible para cualquier usuario con sesión.
-- Se puede reejecutar: solo inserta lo que falta.
DECLARE
  PROCEDURE opc (p_padre VARCHAR2, p_nombre VARCHAR2, p_ruta VARCHAR2, p_icono VARCHAR2,
                 p_permiso VARCHAR2, p_orden NUMBER) IS
    v_padre NUMBER;
    v_perm  NUMBER;
    v_n     NUMBER;
  BEGIN
    IF p_padre IS NOT NULL THEN
      SELECT id INTO v_padre FROM menus WHERE nombre = p_padre AND menu_padre_id IS NULL;
    END IF;
    IF p_permiso IS NOT NULL THEN
      SELECT id INTO v_perm FROM permisos WHERE codigo = p_permiso;
    END IF;
    SELECT COUNT(*) INTO v_n FROM menus
     WHERE nombre = p_nombre AND DECODE(menu_padre_id, v_padre, 1, 0) = 1;
    IF v_n = 0 THEN
      INSERT INTO menus (menu_padre_id, permiso_id, nombre, ruta, icono, orden)
      VALUES (v_padre, v_perm, p_nombre, p_ruta, p_icono, p_orden);
    END IF;
  END;
BEGIN
  opc(NULL, 'Inicio',          '/inicio',      'home',      NULL,                    1);
  opc(NULL, 'Productos',       NULL,           'box',       'PRODUCTOS_GESTIONAR',   2);
  opc('Productos', 'Productos',          '/productos',   NULL, 'PRODUCTOS_GESTIONAR', 1);
  opc('Productos', 'Categorías',         '/categorias',  NULL, 'PRODUCTOS_GESTIONAR', 2);
  opc('Productos', 'Unidades de medida', '/unidades',    NULL, 'PRODUCTOS_GESTIONAR', 3);
  opc(NULL, 'Proveedores',     '/proveedores', 'truck',     'PROVEEDORES_GESTIONAR', 3);
  opc(NULL, 'Clientes',        '/clientes',    'users',     'CLIENTES_GESTIONAR',    4);
  opc(NULL, 'Inventario',      NULL,           'warehouse', 'INVENTARIO_GESTIONAR',  5);
  opc('Inventario', 'Compras',            '/compras',             NULL, 'INVENTARIO_GESTIONAR', 1);
  opc('Inventario', 'Ajustes',            '/inventario/ajustes',  NULL, 'INVENTARIO_GESTIONAR', 2);
  opc('Inventario', 'Kardex',             '/inventario/kardex',   NULL, 'INVENTARIO_GESTIONAR', 3);
  opc(NULL, 'Ventas',          NULL,           'cart',      'VENTAS_REGISTRAR',      6);
  opc('Ventas', 'Nuevo pedido',           '/pedidos/nuevo',       NULL, 'VENTAS_REGISTRAR', 1);
  opc('Ventas', 'Pedidos',                '/pedidos',             NULL, 'VENTAS_REGISTRAR', 2);
  opc('Ventas', 'Pagos',                  '/pagos',               NULL, 'VENTAS_REGISTRAR', 3);
  opc(NULL, 'Entregas',        '/entregas',    'bike',      'ENTREGAS_REGISTRAR',    7);
  opc(NULL, 'Recibos',         '/recibos',     'receipt',   'RECIBOS_GENERAR',       8);
  opc(NULL, 'Reportes',        NULL,           'chart',     'REPORTES_VER',          9);
  opc('Reportes', 'Ventas',               '/reportes/ventas',        NULL, 'REPORTES_VER', 1);
  opc('Reportes', 'Domiciliarios',        '/reportes/domiciliarios', NULL, 'REPORTES_VER', 2);
  opc(NULL, 'Administración',  NULL,           'shield',    'USUARIOS_GESTIONAR',    10);
  opc('Administración', 'Usuarios',             '/usuarios',  NULL, 'USUARIOS_GESTIONAR', 1);
  opc('Administración', 'Perfiles y permisos',  '/perfiles',  NULL, 'USUARIOS_GESTIONAR', 2);
  opc('Administración', 'Menú',                 '/menus',     NULL, 'USUARIOS_GESTIONAR', 3);
  opc('Administración', 'Auditoría',            '/auditoria',   NULL, 'USUARIOS_GESTIONAR', 4);
  opc('Administración', 'Excepciones',          '/excepciones', NULL, 'USUARIOS_GESTIONAR', 5);
  opc('Administración', 'Capa de objetos',      '/objetos',     NULL, 'USUARIOS_GESTIONAR', 6);
  opc(NULL, 'Configuración',   NULL,           'settings',  'CONFIG_GESTIONAR',      11);
  opc('Configuración', 'Métodos de pago',       '/metodos-pago', NULL, 'CONFIG_GESTIONAR', 1);
  opc('Configuración', 'Zonas de domicilio',    '/zonas',        NULL, 'CONFIG_GESTIONAR', 2);
  opc('Configuración', 'Mensajes de error',     '/errores',      NULL, 'CONFIG_GESTIONAR', 3);
  COMMIT;
END;
/
