-- =====================================================================
-- 01_menu_trazabilidad_objetos.sql — Opciones nuevas del menú (iteración 1.1)
-- Fecha: 2026-12-04 · Autora: Camila Loaiza (Aux. Infraestructura TI)
--
-- Qué hace: agrega bajo "Administración" (permiso USUARIOS_GESTIONAR):
--   4 Auditoría         /auditoria    trazabilidad de cambios (AUDITORIAS + log plano)
--   5 Excepciones       /excepciones  trazabilidad de errores (BITACORA_EXCEPCIONES + catálogo ERRORES)
--   6 Capa de objetos   /objetos      consultas de la capa objeto-relacional (OV_*)
-- Cómo se usa: ejecutar con F5 (SQL Developer) o SQL*Plus conectado al dueño del esquema.
-- Notas: idempotente — si la opción ya existe bajo el mismo padre no se duplica (mismo
--   patrón que el bloque de menú de CANDYLINE_datos_iniciales.sql). La ruta /errores
--   (Configuración → Mensajes de error) se conserva: la aplicación la abre en la misma
--   pantalla de Excepciones, pestaña Catálogo.
-- =====================================================================
SET DEFINE OFF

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
  opc('Administración', 'Auditoría',        '/auditoria',   NULL, 'USUARIOS_GESTIONAR', 4);
  opc('Administración', 'Excepciones',      '/excepciones', NULL, 'USUARIOS_GESTIONAR', 5);
  opc('Administración', 'Capa de objetos',  '/objetos',     NULL, 'USUARIOS_GESTIONAR', 6);
  COMMIT;
END;
/
