#!/usr/bin/env bash
# =====================================================================
# CANDYLINE - Generador del script único de instalación
# Autora: Camila Loaiza (Aux. Infraestructura TI) · 2026-12-04
#
# Qué hace: une en UN solo archivo (CANDYLINE_instalacion_completa.sql)
#   1. la creación del usuario dueño, privilegios y directorio del log (parte DBA),
#   2. CANDYLINE_script_completo.sql (estructura) y
#   3. CANDYLINE_datos_iniciales.sql (catálogos + admin, con el hash pedido al ejecutar).
# Uso (desde la raíz del repo):   npm run bd:instalador   (= bash bd/generar-instalacion.sh)
#   Deja el archivo en ~/recursos_temporales/CANDYLINE_instalacion_completa.sql (política TI:
#   los generados no van al repo). Se entrega ese archivo a quien vaya a instalar.
# Notas: los maestros (bd/CANDYLINE_script_completo.sql y bd/CANDYLINE_datos_iniciales.sql)
#   son la fuente de verdad y están versionados en el repo desde 2026-12-05; regenerar el
#   instalador después de cada cambio en ellos. Ninguna clave queda escrita: el script pide
#   usuario, contraseña, conexión, ruta del log y hash al ejecutarse.
# =====================================================================
set -euo pipefail
cd "$(dirname "$0")"
EST=CANDYLINE_script_completo.sql
DAT=CANDYLINE_datos_iniciales.sql
mkdir -p "$HOME/recursos_temporales"
OUT="$HOME/recursos_temporales/CANDYLINE_instalacion_completa.sql"

cat > "$OUT" <<'EOF'
-- =====================================================================
-- CANDYLINE - INSTALACIÓN COMPLETA EN UN SOLO SCRIPT
-- Autora: Camila Loaiza (Aux. Infraestructura TI)
-- ARCHIVO GENERADO por bd/generar-instalacion.sh (repo Candyline1): no editar a mano.
--
-- Cómo usarlo (equipo nuevo con Oracle Free/XE instalado):
--   1. Conéctese como SYS (AS SYSDBA) o SYSTEM en SQL Developer, abra este archivo y
--      ejecútelo con F5 (o en SQL*Plus: @CANDYLINE_instalacion_completa.sql, con
--      NLS_LANG=...AL32UTF8 para que las tildes queden bien).
--   2. Responda lo que pide: usuario dueño, contraseña, cadena de conexión, carpeta del
--      log y hash bcrypt del administrador (php -r "echo password_hash('Clave', PASSWORD_DEFAULT);").
--   3. El script crea el usuario, le da permisos, registra el directorio del log, se
--      conecta como ese usuario, crea toda la estructura, carga los datos iniciales y
--      al final muestra los objetos inválidos (debe salir vacío) y los conteos.
-- Si el usuario ya existe el script se detiene sin tocar nada.
-- =====================================================================
SET DEFINE ON
SET VERIFY OFF
SET SERVEROUTPUT ON

ACCEPT usuario   CHAR DEFAULT 'C##CANDYLINE'       PROMPT 'Usuario dueño del esquema [C##CANDYLINE]: '
ACCEPT clave     CHAR                               PROMPT 'Contraseña para ese usuario: ' HIDE
ACCEPT conexion  CHAR DEFAULT 'localhost:1521/FREE' PROMPT 'Cadena de conexión [localhost:1521/FREE]: '
ACCEPT ruta_log  CHAR DEFAULT 'C:\CandyLine\logs'   PROMPT 'Carpeta del log de auditoría [C:\CandyLine\logs]: '
ACCEPT hash_admin CHAR                              PROMPT 'Hash bcrypt de la clave del admin: '

-- ===================== PARTE 1 (DBA): USUARIO, PERMISOS Y DIRECTORIO =====================
WHENEVER SQLERROR EXIT FAILURE ROLLBACK

CREATE USER &usuario IDENTIFIED BY "&clave" DEFAULT TABLESPACE users QUOTA UNLIMITED ON users;
GRANT CREATE SESSION, CREATE TABLE, CREATE SEQUENCE, CREATE VIEW, CREATE PROCEDURE,
      CREATE TRIGGER, CREATE TYPE, CREATE SYNONYM, CREATE MATERIALIZED VIEW TO &usuario;

-- Carpeta del log plano (sección 11 del LEEME). Si la carpeta ya existe o no hay permisos de
-- administrador en Windows, estos dos comandos avisan pero la instalación sigue.
HOST mkdir "&ruta_log"
HOST icacls "&ruta_log" /grant "NT SERVICE\OracleServiceFREE:(OI)(CI)M"
CREATE OR REPLACE DIRECTORY candyline_log_dir AS '&ruta_log';
GRANT READ, WRITE ON DIRECTORY candyline_log_dir TO &usuario;

-- ===================== PARTE 2: CONECTARSE COMO EL DUEÑO =====================
CONNECT &usuario/"&clave"@//&conexion
WHENEVER SQLERROR CONTINUE
SET DEFINE OFF

-- ===================== PARTE 3: ESTRUCTURA (CANDYLINE_script_completo.sql) =====================
EOF

cat "$EST" >> "$OUT"
printf '\n\n-- ===================== PARTE 4: DATOS INICIALES (CANDYLINE_datos_iniciales.sql) =====================\n' >> "$OUT"

# El INSERT del admin toma el hash pedido al inicio: se activa DEFINE solo en esas líneas.
perl -0777 -pe '
  s/(INSERT INTO usuarios \(rol_id[^;]*?)\x27<HASH_BCRYPT>\x27([^;]*;)/SET DEFINE ON\n$1\x27&hash_admin\x27$2\nSET DEFINE OFF/ or die "No se encontró el INSERT del admin con <HASH_BCRYPT>\n";
' "$DAT" >> "$OUT"

cat >> "$OUT" <<'EOF'

-- ===================== PARTE 5: VERIFICACIÓN FINAL =====================
EXEC DBMS_UTILITY.COMPILE_SCHEMA(USER, FALSE);
PROMPT Objetos inválidos (debe salir vacío):
SELECT object_type, object_name FROM user_objects WHERE status = 'INVALID';
PROMPT Conteos esperados (2026-12-05): PACKAGE 9, SEQUENCE 28, TABLE 26, TRIGGER 52, TYPE 46, VIEW 23
SELECT object_type, COUNT(*) AS cantidad FROM user_objects
 WHERE object_type IN ('TABLE','VIEW','TRIGGER','TYPE','PACKAGE','SEQUENCE')
 GROUP BY object_type ORDER BY object_type;
SELECT COUNT(*) AS usuarios_admin FROM usuarios;
UNDEFINE clave
UNDEFINE hash_admin
PROMPT Instalación terminada.
EOF

echo "Generado: $OUT ($(wc -l < "$OUT") líneas)"
