-- =====================================================================
-- 02_bitacora_excepciones.sql — Trazabilidad de excepciones en la base
-- Fecha: 2026-12-04 · Autora: Camila Loaiza (Aux. Infraestructura TI)
--
-- Qué hace:
--   Hasta hoy pkg_errores.sp_lanzar solo hacía RAISE_APPLICATION_ERROR: no quedaba
--   registro de qué excepciones ocurrieron. Este script agrega:
--   1. Tabla BITACORA_EXCEPCIONES (+ índices por fecha_cre y por codigo).
--   2. Mensaje -20093 BITACORA_EXC_INMUTABLE en ERRORES.
--   3. Cuerpo de PKG_ERRORES con el procedimiento PRIVADO sp_registrar_excepcion
--      (PRAGMA AUTONOMOUS_TRANSACTION: el registro sobrevive al ROLLBACK de la
--      operación que falló), llamado desde sp_lanzar justo antes del
--      RAISE_APPLICATION_ERROR. Si registrar falla, la excepción original igual se lanza.
--   4. Trigger TRG_BITACORA_EXC_INMUTABLE (no UPDATE/DELETE), como TRG_AUDITORIAS_INMUTABLE.
--   5. PKG_MANTENIMIENTO: BITACORA_EXCEPCIONES en la lista de tablas sin auditoría,
--      para que sp_generar_triggers_genericos no le cree un TRG_AUD_ (sería una
--      auditoría por cada excepción).
--
-- Cómo se usa: ejecutar con F5 (SQL Developer) o SQL*Plus conectado al dueño del esquema
--   (C##CANDYLINE, o el esquema de prueba). Se puede ejecutar varias veces.
-- Notas:
--   - Solo cambia CUERPOS de paquete (la especificación de PKG_ERRORES no cambia):
--     así no se invalidan los triggers y paquetes que dependen de ella.
--   - Solo se registran las excepciones que pasan por sp_lanzar (las de negocio,
--     -20000..-20999). Los ORA de Oracle sin capturar (ORA-00001…) no pasan por ahí.
-- =====================================================================
SET DEFINE OFF

-- 1. Tabla e índices (idempotente) ------------------------------------
DECLARE
  v_n NUMBER;
BEGIN
  SELECT COUNT(*) INTO v_n FROM user_tables WHERE table_name = 'BITACORA_EXCEPCIONES';
  IF v_n = 0 THEN
    EXECUTE IMMEDIATE q'[
      CREATE TABLE bitacora_excepciones (
        id         NUMBER GENERATED ALWAYS AS IDENTITY,
        codigo     NUMBER NOT NULL,
        nombre     VARCHAR2(60),
        mensaje    VARCHAR2(4000),
        usuario_id NUMBER,
        correo     VARCHAR2(150),
        modulo     VARCHAR2(50),
        pila       VARCHAR2(4000),
        fecha_cre  TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
        CONSTRAINT bitacora_excepciones_pk PRIMARY KEY (id)
      )]';
    EXECUTE IMMEDIATE 'CREATE INDEX bitacora_exc_fecha_idx ON bitacora_excepciones (fecha_cre)';
    EXECUTE IMMEDIATE 'CREATE INDEX bitacora_exc_codigo_idx ON bitacora_excepciones (codigo)';
  END IF;
END;
/

COMMENT ON TABLE bitacora_excepciones IS 'Excepciones lanzadas por pkg_errores.sp_lanzar. Se escribe con transacción autónoma: sobrevive al ROLLBACK. Solo inserción.';
COMMENT ON COLUMN bitacora_excepciones.codigo IS 'Código del error (-20000..-20999)';
COMMENT ON COLUMN bitacora_excepciones.nombre IS 'Nombre del error en ERRORES al momento de lanzarse';
COMMENT ON COLUMN bitacora_excepciones.mensaje IS 'Mensaje ya armado (con {1}..{4} reemplazados), tal como lo vio el usuario';
COMMENT ON COLUMN bitacora_excepciones.usuario_id IS 'Usuario en sesión (pkg_seguridad.fn_usuario_actual); vacío si no había sesión';
COMMENT ON COLUMN bitacora_excepciones.modulo IS 'Módulo del error según ERRORES';
COMMENT ON COLUMN bitacora_excepciones.pila IS 'DBMS_UTILITY.FORMAT_CALL_STACK: quién llamó a sp_lanzar';

-- 2. Mensaje del trigger de inmutabilidad -----------------------------
MERGE INTO errores e
USING (SELECT -20093 AS codigo, 'BITACORA_EXC_INMUTABLE' AS nombre, 'NEGOCIO' AS tipo,
              'Errores' AS modulo,
              'BITACORA_EXCEPCIONES es de solo inserción: sus registros no se pueden modificar ni eliminar' AS descripcion
         FROM dual) n
   ON (e.codigo = n.codigo)
 WHEN NOT MATCHED THEN
   INSERT (codigo, nombre, tipo, modulo, descripcion) VALUES (n.codigo, n.nombre, n.tipo, n.modulo, n.descripcion);
COMMIT;

-- 3. Cuerpo de PKG_ERRORES --------------------------------------------
CREATE OR REPLACE PACKAGE BODY pkg_errores IS

  FUNCTION fn_mensaje (p_codigo IN NUMBER,
                       p1 IN VARCHAR2 DEFAULT NULL, p2 IN VARCHAR2 DEFAULT NULL,
                       p3 IN VARCHAR2 DEFAULT NULL, p4 IN VARCHAR2 DEFAULT NULL) RETURN VARCHAR2
  IS
    v_texto errores.descripcion%TYPE;
  BEGIN
    BEGIN
      SELECT descripcion INTO v_texto FROM errores WHERE codigo = p_codigo AND activo = 1;
    EXCEPTION
      WHEN NO_DATA_FOUND THEN
        v_texto := 'Error ' || p_codigo || ' (sin descripción en la tabla ERRORES) {1} {2} {3} {4}';
    END;
    RETURN RTRIM(REPLACE(REPLACE(REPLACE(REPLACE(v_texto,
             '{1}', p1), '{2}', p2), '{3}', p3), '{4}', p4));
  END fn_mensaje;

  -- Privado: guarda la excepción en BITACORA_EXCEPCIONES en su propia transacción
  -- (autónoma), para que quede aunque la operación que falló haga ROLLBACK.
  -- Nunca lanza: si algo falla aquí, sp_lanzar sigue y lanza el error original.
  PROCEDURE sp_registrar_excepcion (p_codigo IN NUMBER, p_mensaje IN VARCHAR2)
  IS
    PRAGMA AUTONOMOUS_TRANSACTION;
    v_nombre errores.nombre%TYPE;
    v_modulo errores.modulo%TYPE;
  BEGIN
    BEGIN
      SELECT nombre, modulo INTO v_nombre, v_modulo FROM errores WHERE codigo = p_codigo;
    EXCEPTION
      WHEN NO_DATA_FOUND THEN NULL;
    END;
    INSERT INTO bitacora_excepciones (codigo, nombre, mensaje, usuario_id, correo, modulo, pila)
    VALUES (p_codigo, v_nombre, SUBSTR(p_mensaje, 1, 4000),
            pkg_seguridad.fn_usuario_actual, pkg_seguridad.fn_correo_actual, v_modulo,
            SUBSTR(DBMS_UTILITY.FORMAT_CALL_STACK, 1, 4000));
    COMMIT;
  EXCEPTION
    WHEN OTHERS THEN
      ROLLBACK;
  END sp_registrar_excepcion;

  PROCEDURE sp_lanzar (p_codigo IN NUMBER,
                       p1 IN VARCHAR2 DEFAULT NULL, p2 IN VARCHAR2 DEFAULT NULL,
                       p3 IN VARCHAR2 DEFAULT NULL, p4 IN VARCHAR2 DEFAULT NULL)
  IS
    v_mensaje VARCHAR2(4000);
  BEGIN
    IF p_codigo NOT BETWEEN -20999 AND -20000 THEN
      v_mensaje := 'sp_lanzar solo acepta códigos entre -20000 y -20999: ' || p_codigo;
      sp_registrar_excepcion(-20999, v_mensaje);
      RAISE_APPLICATION_ERROR(-20999, v_mensaje);
    END IF;
    v_mensaje := fn_mensaje(p_codigo, p1, p2, p3, p4);
    sp_registrar_excepcion(p_codigo, v_mensaje);
    RAISE_APPLICATION_ERROR(p_codigo, v_mensaje);
  END sp_lanzar;
END pkg_errores;
/

-- 4. Inmutabilidad ----------------------------------------------------
CREATE OR REPLACE TRIGGER trg_bitacora_exc_inmutable
BEFORE UPDATE OR DELETE ON bitacora_excepciones
BEGIN
  pkg_errores.sp_lanzar(-20093);
END;
/

-- 5. PKG_MANTENIMIENTO: excluir la bitácora de la auditoría genérica ---
CREATE OR REPLACE PACKAGE BODY pkg_mantenimiento IS

  PROCEDURE sp_generar_triggers_genericos
  IS
    -- Tablas SIN trigger *_FECHA_ACT propio:
    --   HISTORIAL_FASES, MOVIMIENTOS_INVENTARIO: son inmutables (no se actualizan).
    --   DETALLES_COMPRA: su trigger BIUD prohíbe todo UPDATE.
    --   El resto: FECHA_ACT ya está dentro de su trigger BEFORE de negocio.
    c_sin_fecha_act CONSTANT VARCHAR2(4000) :=
      ',HISTORIAL_FASES,MOVIMIENTOS_INVENTARIO,DETALLES_COMPRA,PRODUCTOS,USUARIOS,COMPRAS,'
      || 'PEDIDOS,DETALLES_PEDIDO,ENTREGAS_DOMICILIO,PAGOS,';
    -- Tablas SIN trigger de auditoría:
    --   AUDITORIAS, HISTORIAL_FASES, MOVIMIENTOS_INVENTARIO: ya son registros históricos.
    --   DETALLES_PEDIDO, DETALLES_COMPRA: sus cambios quedan en el kardex.
    --   PRODUCTOS_PROVEEDORES: la llena un trigger. COMPRAS: solo se inserta.
    --   FASES_PEDIDO: catálogo fijo restringido por CHECK.
    --   BITACORA_EXCEPCIONES: ya es un registro histórico (solo inserción).
    c_sin_auditoria CONSTANT VARCHAR2(4000) :=
      ',AUDITORIAS,HISTORIAL_FASES,MOVIMIENTOS_INVENTARIO,DETALLES_PEDIDO,DETALLES_COMPRA,'
      || 'PRODUCTOS_PROVEEDORES,COMPRAS,FASES_PEDIDO,BITACORA_EXCEPCIONES,';
    v_old VARCHAR2(32767);
    v_new VARCHAR2(32767);
    v_sep VARCHAR2(5);
    v_sql VARCHAR2(32767);
    v_tiene_cre NUMBER;
    v_tiene_act NUMBER;
  BEGIN
    FOR t IN (SELECT table_name FROM user_tables ORDER BY table_name) LOOP

      SELECT COUNT(CASE WHEN column_name = 'FECHA_CRE' THEN 1 END),
             COUNT(CASE WHEN column_name = 'FECHA_ACT' THEN 1 END)
        INTO v_tiene_cre, v_tiene_act
        FROM user_tab_columns
       WHERE table_name = t.table_name;

      IF v_tiene_act = 1 AND INSTR(c_sin_fecha_act, ',' || t.table_name || ',') = 0 THEN
        v_sql := 'CREATE OR REPLACE TRIGGER trg_' || LOWER(t.table_name) || '_fecha_act' || CHR(10)
              || 'BEFORE UPDATE ON ' || LOWER(t.table_name) || CHR(10)
              || 'FOR EACH ROW' || CHR(10)
              || 'BEGIN' || CHR(10)
              || CASE WHEN v_tiene_cre = 1 THEN '  :NEW.fecha_cre := :OLD.fecha_cre;' || CHR(10) END
              || '  :NEW.fecha_act := CURRENT_TIMESTAMP;' || CHR(10)
              || 'END;';
        EXECUTE IMMEDIATE v_sql;
      END IF;

      IF INSTR(c_sin_auditoria, ',' || t.table_name || ',') = 0 THEN
        v_old := NULL;
        v_new := NULL;
        v_sep := NULL;
        FOR c IN (SELECT column_name
                    FROM user_tab_cols
                   WHERE table_name = t.table_name
                     AND column_name <> 'CONTRASENA'
                     AND hidden_column  = 'NO'
                     AND virtual_column = 'NO'
                   ORDER BY column_id) LOOP
          v_old := v_old || v_sep || '''' || LOWER(c.column_name) || ''' VALUE :OLD.' || c.column_name;
          v_new := v_new || v_sep || '''' || LOWER(c.column_name) || ''' VALUE :NEW.' || c.column_name;
          v_sep := ', ';
        END LOOP;

        v_sql := 'CREATE OR REPLACE TRIGGER trg_aud_' || LOWER(t.table_name) || CHR(10)
              || 'AFTER INSERT OR UPDATE OR DELETE ON ' || LOWER(t.table_name) || CHR(10)
              || 'FOR EACH ROW' || CHR(10)
              || 'DECLARE' || CHR(10)
              || '  v_accion  VARCHAR2(10);' || CHR(10)
              || '  v_ant     CLOB;' || CHR(10)
              || '  v_nue     CLOB;' || CHR(10)
              || '  v_ant_txt VARCHAR2(4000);' || CHR(10)
              || '  v_nue_txt VARCHAR2(4000);' || CHR(10)
              || 'BEGIN' || CHR(10)
              || '  IF INSERTING THEN' || CHR(10)
              || '    v_accion := ''INSERT'';' || CHR(10)
              || '  ELSIF UPDATING THEN' || CHR(10)
              || '    v_accion := ''UPDATE'';' || CHR(10)
              || '  ELSE' || CHR(10)
              || '    v_accion := ''DELETE'';' || CHR(10)
              || '  END IF;' || CHR(10)
              || '  IF NOT INSERTING THEN' || CHR(10)
              || '    SELECT JSON_OBJECT(' || v_old || ' RETURNING CLOB) INTO v_ant FROM dual;' || CHR(10)
              || '    v_ant_txt := DBMS_LOB.SUBSTR(v_ant, 3900, 1);' || CHR(10)
              || '  END IF;' || CHR(10)
              || '  IF NOT DELETING THEN' || CHR(10)
              || '    SELECT JSON_OBJECT(' || v_new || ' RETURNING CLOB) INTO v_nue FROM dual;' || CHR(10)
              || '    v_nue_txt := DBMS_LOB.SUBSTR(v_nue, 3900, 1);' || CHR(10)
              || '  END IF;' || CHR(10)
              || '  pkg_auditoria.sp_registrar(''' || t.table_name || ''', v_accion, NVL(:NEW.id, :OLD.id),'
              || ' v_ant_txt, v_nue_txt);' || CHR(10)
              || 'END;';
        EXECUTE IMMEDIATE v_sql;
      END IF;
    END LOOP;
  END sp_generar_triggers_genericos;
END pkg_mantenimiento;
/

-- 6. Recompilar lo que haya quedado inválido y verificar ---------------
EXEC DBMS_UTILITY.COMPILE_SCHEMA(USER, FALSE);
SELECT object_type, object_name FROM user_objects WHERE status = 'INVALID';
