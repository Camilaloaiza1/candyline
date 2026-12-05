-- =====================================================================
-- semilla-prueba.sql — Datos mínimos del esquema temporal C##CANDYLINE_PRUEBA
-- Lo ejecuta scripts/bd-prueba.js después del script completo, los datos iniciales
-- y sql/*.sql. <HASH_BCRYPT> lo reemplaza el script por el hash de la clave de
-- tests/bd/credenciales-prueba.js.
-- Contenido: 1 categoría, 2 productos, 1 proveedor, 1 zona, 1 cliente, 1 vendedor,
-- 1 domiciliario y 1 compra (50 + 20 unidades) para tener existencia.
-- =====================================================================
SET DEFINE OFF
EXEC pkg_seguridad.sp_establecer_usuario('admin@candyline.com');

INSERT INTO categorias (nombre) VALUES ('GOLOSINAS PRUEBA');
INSERT INTO zonas_domicilio (nombre, valor_domicilio) VALUES ('ARANJUEZ PRUEBA', 3000);
INSERT INTO proveedores (nombre, nit, telefono) VALUES ('Dulces Prueba SAS', '900000001', '3000000000');
INSERT INTO clientes (documento, nombre, telefono, direccion, zona_domicilio_id)
  SELECT '1000000001', 'Cliente Prueba', '3110000000', 'Calle 94 # 46-28', id
    FROM zonas_domicilio WHERE nombre = 'ARANJUEZ PRUEBA';
INSERT INTO productos (categoria_id, unidad_medida_id, codigo, nombre, precio_compra, precio_venta, existencia_minima)
  SELECT c.id, u.id, 'PRB-001', 'Chocolatina prueba', 1200, 2000, 10
    FROM categorias c, unidades_medida u WHERE c.nombre = 'GOLOSINAS PRUEBA' AND u.nombre = 'UNIDAD';
INSERT INTO productos (categoria_id, unidad_medida_id, codigo, nombre, precio_compra, precio_venta, existencia_minima)
  SELECT c.id, u.id, 'PRB-002', 'Gomitas prueba', 1800, 3000, 25
    FROM categorias c, unidades_medida u WHERE c.nombre = 'GOLOSINAS PRUEBA' AND u.nombre = 'BOLSA';
INSERT INTO usuarios (rol_id, nombre, apellido, correo, contrasena)
  SELECT id, 'Vera', 'Vendedora', 'vendedor.prueba@candyline.com', '<HASH_BCRYPT>' FROM roles WHERE nombre = 'VENDEDOR';
INSERT INTO usuarios (rol_id, nombre, apellido, correo, contrasena)
  SELECT id, 'Darío', 'Domiciliario', 'domiciliario.prueba@candyline.com', '<HASH_BCRYPT>' FROM roles WHERE nombre = 'DOMICILIARIO';
COMMIT;

DECLARE
  v_prov   NUMBER;
  v_compra NUMBER;
  v_p1     NUMBER;
  v_p2     NUMBER;
BEGIN
  SELECT id INTO v_prov FROM proveedores WHERE nit = '900000001';
  SELECT id INTO v_p1 FROM productos WHERE codigo = 'PRB-001';
  SELECT id INTO v_p2 FROM productos WHERE codigo = 'PRB-002';
  pkg_inventario.sp_registrar_compra(p_proveedor_id => v_prov, p_compra_id => v_compra);
  pkg_inventario.sp_agregar_producto_compra(v_compra, v_p1, 50, 1200);
  pkg_inventario.sp_agregar_producto_compra(v_compra, v_p2, 20, 1800);
  COMMIT;
END;
/

EXEC pkg_seguridad.sp_cerrar_sesion;
