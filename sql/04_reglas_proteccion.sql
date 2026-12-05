-- =====================================================================
-- 04_reglas_proteccion.sql — Reglas que protegen el funcionamiento del sistema (iteración 1.7)
-- Fecha: 2026-12-05 · Autora: Camila Loaiza (Aux. Infraestructura TI)
--
-- Qué hace:
--   Desde la 1.2 los maestros (métodos de pago, perfiles, roles, menú) se editan desde la app con
--   UPDATE directos. Nada impedía dejar el sistema roto:
--     a) desactivar o renombrar el método de pago EFECTIVO, que PKG_PEDIDOS busca por nombre
--        al registrar una entrega a domicilio;
--     b) dejar a nadie con acceso a Administración: quitarle USUARIOS_GESTIONAR al perfil,
--        desactivar ese perfil, su rol o al último administrador, u ocultar Usuarios/Perfiles
--        del menú. Ya no habría pantalla para deshacerlo.
--   Este script agrega:
--   1. Mensajes -20107 (SIN_ACCESO_ADMINISTRACION) y -20108 (EFECTIVO_REQUERIDO) en ERRORES.
--   2. Paquete PKG_REGLAS con las comprobaciones (sp_verificar_administracion,
--      sp_verificar_menu_administracion, sp_verificar_efectivo).
--   3. Triggers de SENTENCIA (AFTER ... sin FOR EACH ROW) que las llaman cuando cambia algo
--      que las afecta. Al ser de sentencia pueden leer su propia tabla (sin ORA-04091) y
--      miran el estado FINAL: si la regla no se cumple, se lanza el error y Oracle deshace
--      la sentencia (la app además hace ROLLBACK de todo el request).
--   Solo se vigilan UPDATE y DELETE: los INSERT nunca rompen estas reglas, y así la carga
--   inicial (CANDYLINE_datos_iniciales.sql) no se ve afectada. Tampoco se vigila
--   USUARIOS.ULTIMO_ACCESO (lo actualiza cada login).
--
-- Cómo se usa: F5 en SQL Developer o SQL*Plus conectado al dueño del esquema
--   (C##CANDYLINE o el esquema de prueba), o npm run bd:aplicar -- --confirmo 04_reglas_proteccion.sql.
--   Se puede ejecutar varias veces. Requiere que el estado ACTUAL ya cumpla las reglas
--   (lo verifica el paso 4 antes de terminar).
-- =====================================================================
SET DEFINE OFF

-- 1. Mensajes de error -------------------------------------------------
MERGE INTO errores e USING (SELECT -20107 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20107, 'SIN_ACCESO_ADMINISTRACION', 'NEGOCIO', 'Seguridad',
          'No se puede: {1}. Siempre debe quedar alguien que pueda entrar a Administración');
MERGE INTO errores e USING (SELECT -20108 codigo FROM dual) x ON (e.codigo = x.codigo)
  WHEN NOT MATCHED THEN INSERT (codigo, nombre, tipo, modulo, descripcion)
  VALUES (-20108, 'EFECTIVO_REQUERIDO', 'NEGOCIO', 'Pedidos',
          'El método de pago EFECTIVO no se puede desactivar, renombrar ni borrar: lo usan las entregas a domicilio');
COMMIT;

-- 2. Paquete PKG_REGLAS -------------------------------------------------
CREATE OR REPLACE PACKAGE pkg_reglas IS
  /*
  PKG_REGLAS: invariantes que mantienen usable el sistema. Las llaman los triggers de
  sentencia TRG_REGLA_* después de cada UPDATE/DELETE en las tablas que las afectan.
  */
  -- Al menos un usuario activo, con perfil activo que tenga USUARIOS_GESTIONAR (activo).
  PROCEDURE sp_verificar_administracion;
  -- Las opciones /usuarios y /perfiles del menú existen, están activas y su grupo también.
  PROCEDURE sp_verificar_menu_administracion;
  -- Existe el método de pago EFECTIVO y está activo.
  PROCEDURE sp_verificar_efectivo;
END pkg_reglas;
/

CREATE OR REPLACE PACKAGE BODY pkg_reglas IS

  PROCEDURE sp_verificar_administracion IS
    v_n NUMBER;
  BEGIN
    SELECT COUNT(*) INTO v_n
      FROM usuarios u
      JOIN roles r            ON r.id = u.rol_id
      JOIN perfiles p         ON p.id = r.perfil_id AND p.activo = 1
      JOIN perfil_permisos pp ON pp.perfil_id = p.id
      JOIN permisos pe        ON pe.id = pp.permiso_id AND pe.codigo = 'USUARIOS_GESTIONAR' AND pe.activo = 1
     WHERE u.activo = 1;
    IF v_n = 0 THEN
      pkg_errores.sp_lanzar(-20107, 'ningún usuario activo quedaría con permiso para administrar usuarios');
    END IF;
  END sp_verificar_administracion;

  PROCEDURE sp_verificar_menu_administracion IS
    v_n NUMBER;
  BEGIN
    FOR x IN (SELECT '/usuarios' ruta, 'Usuarios' nombre FROM dual
              UNION ALL SELECT '/perfiles', 'Perfiles y permisos' FROM dual) LOOP
      SELECT COUNT(*) INTO v_n
        FROM menus m
        LEFT JOIN menus pa ON pa.id = m.menu_padre_id
       WHERE m.ruta = x.ruta AND m.activo = 1 AND (pa.id IS NULL OR pa.activo = 1);
      IF v_n = 0 THEN
        pkg_errores.sp_lanzar(-20107, 'la opción "' || x.nombre || '" del menú (o su grupo) quedaría oculta');
      END IF;
    END LOOP;
  END sp_verificar_menu_administracion;

  PROCEDURE sp_verificar_efectivo IS
    v_n NUMBER;
  BEGIN
    SELECT COUNT(*) INTO v_n FROM metodos_pago WHERE nombre = 'EFECTIVO' AND activo = 1;
    IF v_n = 0 THEN
      pkg_errores.sp_lanzar(-20108);
    END IF;
  END sp_verificar_efectivo;

END pkg_reglas;
/

-- 3. Triggers de sentencia ---------------------------------------------
CREATE OR REPLACE TRIGGER trg_regla_usuarios
AFTER UPDATE OF activo, rol_id OR DELETE ON usuarios
BEGIN
  pkg_reglas.sp_verificar_administracion;
END;
/
CREATE OR REPLACE TRIGGER trg_regla_roles
AFTER UPDATE OF perfil_id OR DELETE ON roles
BEGIN
  pkg_reglas.sp_verificar_administracion;
END;
/
CREATE OR REPLACE TRIGGER trg_regla_perfiles
AFTER UPDATE OF activo OR DELETE ON perfiles
BEGIN
  pkg_reglas.sp_verificar_administracion;
END;
/
CREATE OR REPLACE TRIGGER trg_regla_perfil_permisos
AFTER UPDATE OR DELETE ON perfil_permisos
BEGIN
  pkg_reglas.sp_verificar_administracion;
END;
/
CREATE OR REPLACE TRIGGER trg_regla_permisos
AFTER UPDATE OF codigo, activo OR DELETE ON permisos
BEGIN
  pkg_reglas.sp_verificar_administracion;
END;
/
CREATE OR REPLACE TRIGGER trg_regla_menus
AFTER UPDATE OF activo, ruta, menu_padre_id OR DELETE ON menus
BEGIN
  pkg_reglas.sp_verificar_menu_administracion;
END;
/
CREATE OR REPLACE TRIGGER trg_regla_metodos_pago
AFTER UPDATE OF nombre, activo OR DELETE ON metodos_pago
BEGIN
  pkg_reglas.sp_verificar_efectivo;
END;
/

-- 4. Verificar ----------------------------------------------------------
EXEC DBMS_UTILITY.COMPILE_SCHEMA(USER, FALSE);
SELECT object_type, object_name FROM user_objects WHERE status = 'INVALID';
-- El estado actual debe cumplir las reglas (si no, aquí sale -20107/-20108 y hay que corregirlo).
BEGIN
  pkg_reglas.sp_verificar_administracion;
  pkg_reglas.sp_verificar_menu_administracion;
  pkg_reglas.sp_verificar_efectivo;
  DBMS_OUTPUT.PUT_LINE('Reglas de protección: el estado actual las cumple.');
END;
/
