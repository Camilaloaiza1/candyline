-- =====================================================================
-- 03_pkg_usuarios.sql — Gestión de usuarios desde la base (iteración 1.3 de la app web)
-- Fecha: 2026-12-04 · Autora: Camila Loaiza (Aux. Infraestructura TI)
--
-- Qué hace:
--   Hasta hoy no había rutinas para crear o editar usuarios: se hacía con INSERT a mano.
--   Este script agrega:
--   1. Mensajes -20101..-20106 en ERRORES (módulo Seguridad).
--   2. Paquete PKG_USUARIOS (nuevo; PKG_SEGURIDAD no cambia, así no se invalida nada):
--        sp_crear_usuario      (USUARIOS_GESTIONAR)  crea y devuelve el id
--        sp_actualizar_usuario (USUARIOS_GESTIONAR)  rol, nombre, apellido, teléfono, correo
--        sp_cambiar_clave      (USUARIOS_GESTIONAR)  el administrador restablece una clave
--        sp_cambiar_mi_clave   (solo sesión)         el usuario en sesión cambia la suya
--        sp_cambiar_estado     (USUARIOS_GESTIONAR)  activar / desactivar (no a sí mismo)
--
-- La clave: Oracle no tiene bcrypt (DBMS_CRYPTO no lo trae) y el login compara hashes
--   bcrypt '$2y$' (los mismos de la aplicación PHP). Por eso la aplicación calcula el hash y
--   el paquete SOLO acepta un hash bcrypt válido: si llega una clave en texto plano, la rechaza
--   (-20102). La clave plana nunca se guarda ni viaja a la base. La auditoría genérica ya
--   excluye la columna CONTRASENA (PKG_MANTENIMIENTO).
--
-- Cómo se usa: F5 en SQL Developer o SQL*Plus conectado al dueño del esquema
--   (C##CANDYLINE o el esquema de prueba). Se puede ejecutar varias veces.
-- =====================================================================
SET DEFINE OFF

-- 1. Mensajes de error -------------------------------------------------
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
COMMIT;

-- 2. Paquete PKG_USUARIOS ---------------------------------------------
CREATE OR REPLACE PACKAGE pkg_usuarios IS
  /*
  PKG_USUARIOS: alta y mantenimiento de usuarios de la aplicación.
  Las claves llegan YA convertidas en hash bcrypt (lo calcula la aplicación).
  Todas piden USUARIOS_GESTIONAR, salvo sp_cambiar_mi_clave (solo sesión activa).
  */
  PROCEDURE sp_crear_usuario (
    p_rol_id     IN  NUMBER,
    p_nombre     IN  VARCHAR2,
    p_apellido   IN  VARCHAR2,
    p_telefono   IN  VARCHAR2,
    p_correo     IN  VARCHAR2,
    p_hash_clave IN  VARCHAR2,
    p_usuario_id OUT NUMBER
  );

  PROCEDURE sp_actualizar_usuario (
    p_usuario_id IN NUMBER,
    p_rol_id     IN NUMBER,
    p_nombre     IN VARCHAR2,
    p_apellido   IN VARCHAR2,
    p_telefono   IN VARCHAR2,
    p_correo     IN VARCHAR2
  );

  PROCEDURE sp_cambiar_clave (p_usuario_id IN NUMBER, p_hash_clave IN VARCHAR2);

  PROCEDURE sp_cambiar_mi_clave (p_hash_clave IN VARCHAR2);

  PROCEDURE sp_cambiar_estado (p_usuario_id IN NUMBER, p_activo IN NUMBER);
END pkg_usuarios;
/

CREATE OR REPLACE PACKAGE BODY pkg_usuarios IS

  -- Hash bcrypt: $2a$/$2b$/$2y$ + costo de 2 dígitos + 53 caracteres = 60 en total.
  PROCEDURE sp_validar_hash (p_hash_clave IN VARCHAR2) IS
  BEGIN
    IF p_hash_clave IS NULL
       OR NOT REGEXP_LIKE(p_hash_clave, '^\$2[aby]\$[0-9]{2}\$[./A-Za-z0-9]{53}$') THEN
      pkg_errores.sp_lanzar(-20102);
    END IF;
  END sp_validar_hash;

  PROCEDURE sp_validar_datos (
    p_rol_id IN NUMBER, p_nombre IN VARCHAR2, p_apellido IN VARCHAR2, p_correo IN VARCHAR2
  ) IS
    v_existe NUMBER;
  BEGIN
    IF TRIM(p_nombre) IS NULL THEN
      pkg_errores.sp_lanzar(-20106, 'falta el nombre');
    END IF;
    IF TRIM(p_apellido) IS NULL THEN
      pkg_errores.sp_lanzar(-20106, 'falta el apellido');
    END IF;
    IF p_correo IS NULL OR NOT REGEXP_LIKE(TRIM(p_correo), '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$') THEN
      pkg_errores.sp_lanzar(-20106, 'el correo "' || p_correo || '" no es válido');
    END IF;
    SELECT COUNT(*) INTO v_existe FROM roles WHERE id = p_rol_id;
    IF v_existe = 0 THEN
      pkg_errores.sp_lanzar(-20105, p_rol_id);
    END IF;
  END sp_validar_datos;

  PROCEDURE sp_crear_usuario (
    p_rol_id     IN  NUMBER,
    p_nombre     IN  VARCHAR2,
    p_apellido   IN  VARCHAR2,
    p_telefono   IN  VARCHAR2,
    p_correo     IN  VARCHAR2,
    p_hash_clave IN  VARCHAR2,
    p_usuario_id OUT NUMBER
  ) IS
  BEGIN
    pkg_seguridad.sp_verificar_permiso('USUARIOS_GESTIONAR');
    sp_validar_datos(p_rol_id, p_nombre, p_apellido, p_correo);
    sp_validar_hash(p_hash_clave);

    INSERT INTO usuarios (rol_id, nombre, apellido, telefono, correo, contrasena)
    VALUES (p_rol_id, TRIM(p_nombre), TRIM(p_apellido), TRIM(p_telefono), p_correo, p_hash_clave)
    RETURNING id INTO p_usuario_id;
  EXCEPTION
    WHEN DUP_VAL_ON_INDEX THEN                 -- predefinida (USUARIOS_UK1)
      pkg_errores.sp_lanzar(-20101, LOWER(TRIM(p_correo)));
  END sp_crear_usuario;

  PROCEDURE sp_actualizar_usuario (
    p_usuario_id IN NUMBER,
    p_rol_id     IN NUMBER,
    p_nombre     IN VARCHAR2,
    p_apellido   IN VARCHAR2,
    p_telefono   IN VARCHAR2,
    p_correo     IN VARCHAR2
  ) IS
  BEGIN
    pkg_seguridad.sp_verificar_permiso('USUARIOS_GESTIONAR');
    sp_validar_datos(p_rol_id, p_nombre, p_apellido, p_correo);

    UPDATE usuarios
       SET rol_id = p_rol_id, nombre = TRIM(p_nombre), apellido = TRIM(p_apellido),
           telefono = TRIM(p_telefono), correo = p_correo
     WHERE id = p_usuario_id;
    IF SQL%ROWCOUNT = 0 THEN
      pkg_errores.sp_lanzar(-20103, p_usuario_id);
    END IF;
  EXCEPTION
    WHEN DUP_VAL_ON_INDEX THEN
      pkg_errores.sp_lanzar(-20101, LOWER(TRIM(p_correo)));
  END sp_actualizar_usuario;

  PROCEDURE sp_cambiar_clave (p_usuario_id IN NUMBER, p_hash_clave IN VARCHAR2) IS
  BEGIN
    pkg_seguridad.sp_verificar_permiso('USUARIOS_GESTIONAR');
    sp_validar_hash(p_hash_clave);
    UPDATE usuarios SET contrasena = p_hash_clave WHERE id = p_usuario_id;
    IF SQL%ROWCOUNT = 0 THEN
      pkg_errores.sp_lanzar(-20103, p_usuario_id);
    END IF;
  END sp_cambiar_clave;

  PROCEDURE sp_cambiar_mi_clave (p_hash_clave IN VARCHAR2) IS
  BEGIN
    pkg_seguridad.sp_verificar_sesion;
    sp_validar_hash(p_hash_clave);
    UPDATE usuarios SET contrasena = p_hash_clave WHERE id = pkg_seguridad.fn_usuario_actual;
  END sp_cambiar_mi_clave;

  PROCEDURE sp_cambiar_estado (p_usuario_id IN NUMBER, p_activo IN NUMBER) IS
  BEGIN
    pkg_seguridad.sp_verificar_permiso('USUARIOS_GESTIONAR');
    IF p_activo = 0 AND p_usuario_id = pkg_seguridad.fn_usuario_actual THEN
      pkg_errores.sp_lanzar(-20104);
    END IF;
    UPDATE usuarios SET activo = p_activo WHERE id = p_usuario_id;   -- CHECK activo IN (0,1)
    IF SQL%ROWCOUNT = 0 THEN
      pkg_errores.sp_lanzar(-20103, p_usuario_id);
    END IF;
  END sp_cambiar_estado;

END pkg_usuarios;
/

-- 3. Verificar -----------------------------------------------------------
EXEC DBMS_UTILITY.COMPILE_SCHEMA(USER, FALSE);
SELECT object_type, object_name FROM user_objects WHERE status = 'INVALID';
