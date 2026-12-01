-- Conversión exclusiva de la instalación histórica de un único negocio.
-- El ejecutor recibe el nombre y el slug confirmados y completa únicamente la pertenencia.
CREATE TABLE negocios (
    id_negocio INT NOT NULL AUTO_INCREMENT,
    nombre VARCHAR(150) NOT NULL,
    slug VARCHAR(100) NOT NULL,
    estado ENUM('Pendiente','Activo','Suspendido') NOT NULL DEFAULT 'Pendiente',
    fecha_registro TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id_negocio),
    UNIQUE KEY unico_slug (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- @siguiente
INSERT INTO negocios (nombre,slug,estado) VALUES (@jd_legacy_name,@jd_legacy_slug,'Activo');

-- @siguiente
ALTER TABLE usuarios ADD COLUMN id_negocio INT NULL, ADD COLUMN activo TINYINT(1) NOT NULL DEFAULT 1;

-- @siguiente
ALTER TABLE categorias ADD COLUMN id_negocio INT NULL;

-- @siguiente
ALTER TABLE productos ADD COLUMN id_negocio INT NULL, ADD COLUMN activo TINYINT(1) NOT NULL DEFAULT 1;

-- @siguiente
ALTER TABLE proveedores ADD COLUMN id_negocio INT NULL;

-- @siguiente
ALTER TABLE compras ADD COLUMN id_negocio INT NULL;

-- @siguiente
ALTER TABLE detalle_compras ADD COLUMN id_negocio INT NULL;

-- @siguiente
ALTER TABLE ventas ADD COLUMN id_negocio INT NULL;

-- @siguiente
ALTER TABLE detalle_ventas ADD COLUMN id_negocio INT NULL;

-- @siguiente
ALTER TABLE anulaciones_devoluciones ADD COLUMN id_negocio INT NULL;

-- @siguiente
ALTER TABLE cierres_caja ADD COLUMN id_negocio INT NULL;

-- @siguiente
ALTER TABLE lotes_perecederos ADD COLUMN id_negocio INT NULL;

-- @siguiente
UPDATE usuarios
SET id_negocio = (SELECT id_negocio FROM negocios WHERE CAST(slug AS BINARY) = CAST(@jd_legacy_slug AS BINARY))
WHERE id_negocio IS NULL;

-- @siguiente
UPDATE categorias
SET id_negocio = (SELECT id_negocio FROM negocios WHERE CAST(slug AS BINARY) = CAST(@jd_legacy_slug AS BINARY))
WHERE id_negocio IS NULL;

-- @siguiente
UPDATE productos
SET id_negocio = (SELECT id_negocio FROM negocios WHERE CAST(slug AS BINARY) = CAST(@jd_legacy_slug AS BINARY))
WHERE id_negocio IS NULL;

-- @siguiente
UPDATE proveedores
SET id_negocio = (SELECT id_negocio FROM negocios WHERE CAST(slug AS BINARY) = CAST(@jd_legacy_slug AS BINARY))
WHERE id_negocio IS NULL;

-- @siguiente
UPDATE compras
SET id_negocio = (SELECT id_negocio FROM negocios WHERE CAST(slug AS BINARY) = CAST(@jd_legacy_slug AS BINARY))
WHERE id_negocio IS NULL;

-- @siguiente
UPDATE detalle_compras
SET id_negocio = (SELECT id_negocio FROM negocios WHERE CAST(slug AS BINARY) = CAST(@jd_legacy_slug AS BINARY))
WHERE id_negocio IS NULL;

-- @siguiente
UPDATE ventas
SET id_negocio = (SELECT id_negocio FROM negocios WHERE CAST(slug AS BINARY) = CAST(@jd_legacy_slug AS BINARY))
WHERE id_negocio IS NULL;

-- @siguiente
UPDATE detalle_ventas
SET id_negocio = (SELECT id_negocio FROM negocios WHERE CAST(slug AS BINARY) = CAST(@jd_legacy_slug AS BINARY))
WHERE id_negocio IS NULL;

-- @siguiente
UPDATE anulaciones_devoluciones
SET id_negocio = (SELECT id_negocio FROM negocios WHERE CAST(slug AS BINARY) = CAST(@jd_legacy_slug AS BINARY))
WHERE id_negocio IS NULL;

-- @siguiente
UPDATE cierres_caja
SET id_negocio = (SELECT id_negocio FROM negocios WHERE CAST(slug AS BINARY) = CAST(@jd_legacy_slug AS BINARY))
WHERE id_negocio IS NULL;

-- @siguiente
UPDATE lotes_perecederos
SET id_negocio = (SELECT id_negocio FROM negocios WHERE CAST(slug AS BINARY) = CAST(@jd_legacy_slug AS BINARY))
WHERE id_negocio IS NULL;

-- @siguiente
ALTER TABLE usuarios
    MODIFY id_negocio INT NOT NULL,
    ADD CONSTRAINT fk_usuarios_negocios FOREIGN KEY (id_negocio) REFERENCES negocios (id_negocio),
    ADD UNIQUE KEY unico_negocio_usuario_id (id_negocio,id_usuario),
    ADD UNIQUE KEY unico_usuario_negocio (id_negocio,usuario),
    DROP INDEX usuario;

-- @siguiente
ALTER TABLE categorias
    MODIFY id_negocio INT NOT NULL,
    ADD CONSTRAINT fk_categorias_negocios FOREIGN KEY (id_negocio) REFERENCES negocios (id_negocio),
    ADD UNIQUE KEY unico_negocio_categoria (id_negocio,id_categoria),
    ADD UNIQUE KEY unico_categoria_negocio (id_negocio,nombre),
    DROP INDEX nombre;

-- @siguiente
ALTER TABLE productos
    MODIFY id_negocio INT NOT NULL,
    ADD CONSTRAINT fk_productos_negocios FOREIGN KEY (id_negocio) REFERENCES negocios (id_negocio),
    ADD UNIQUE KEY unico_negocio_producto (id_negocio,id_producto),
    ADD UNIQUE KEY unico_codigo_negocio (id_negocio,codigo_barras),
    ADD CONSTRAINT fk_productos_categoria_negocio FOREIGN KEY (id_negocio,id_categoria) REFERENCES categorias (id_negocio,id_categoria),
    DROP INDEX codigo_barras;

-- @siguiente
ALTER TABLE proveedores
    MODIFY id_negocio INT NOT NULL,
    ADD CONSTRAINT fk_proveedores_negocios FOREIGN KEY (id_negocio) REFERENCES negocios (id_negocio),
    ADD UNIQUE KEY unico_negocio_proveedor (id_negocio,id_proveedor);

-- @siguiente
ALTER TABLE compras
    MODIFY id_negocio INT NOT NULL,
    ADD CONSTRAINT fk_compras_negocios FOREIGN KEY (id_negocio) REFERENCES negocios (id_negocio),
    ADD UNIQUE KEY unico_negocio_compra (id_negocio,id_compra),
    ADD CONSTRAINT fk_compras_admin_negocio FOREIGN KEY (id_negocio,id_administrador) REFERENCES usuarios (id_negocio,id_usuario),
    ADD CONSTRAINT fk_compras_proveedor_negocio FOREIGN KEY (id_negocio,id_proveedor) REFERENCES proveedores (id_negocio,id_proveedor);

-- @siguiente
ALTER TABLE detalle_compras
    MODIFY id_negocio INT NOT NULL,
    ADD CONSTRAINT fk_detalle_compras_negocios FOREIGN KEY (id_negocio) REFERENCES negocios (id_negocio),
    ADD CONSTRAINT fk_detalle_compras_compra_negocio FOREIGN KEY (id_negocio,id_compra) REFERENCES compras (id_negocio,id_compra),
    ADD CONSTRAINT fk_detalle_compras_producto_negocio FOREIGN KEY (id_negocio,id_producto) REFERENCES productos (id_negocio,id_producto);

-- @siguiente
ALTER TABLE ventas
    MODIFY id_negocio INT NOT NULL,
    ADD CONSTRAINT fk_ventas_negocios FOREIGN KEY (id_negocio) REFERENCES negocios (id_negocio),
    ADD UNIQUE KEY unico_negocio_venta (id_negocio,id_venta),
    ADD UNIQUE KEY unico_factura_negocio (id_negocio,numero_factura);

-- @siguiente
ALTER TABLE detalle_ventas
    MODIFY id_negocio INT NOT NULL,
    ADD CONSTRAINT fk_detalle_ventas_negocios FOREIGN KEY (id_negocio) REFERENCES negocios (id_negocio),
    ADD CONSTRAINT fk_detalle_ventas_venta_negocio FOREIGN KEY (id_negocio,id_venta) REFERENCES ventas (id_negocio,id_venta),
    ADD CONSTRAINT fk_detalle_ventas_producto_negocio FOREIGN KEY (id_negocio,id_producto) REFERENCES productos (id_negocio,id_producto);

-- @siguiente
ALTER TABLE anulaciones_devoluciones
    MODIFY id_negocio INT NOT NULL,
    ADD CONSTRAINT fk_anulaciones_devoluciones_negocios FOREIGN KEY (id_negocio) REFERENCES negocios (id_negocio),
    ADD CONSTRAINT fk_anulaciones_admin_negocio FOREIGN KEY (id_negocio,id_administrador) REFERENCES usuarios (id_negocio,id_usuario),
    ADD CONSTRAINT fk_anulaciones_venta_negocio FOREIGN KEY (id_negocio,id_venta) REFERENCES ventas (id_negocio,id_venta);

-- @siguiente
ALTER TABLE cierres_caja
    MODIFY id_negocio INT NOT NULL,
    ADD CONSTRAINT fk_cierres_caja_negocios FOREIGN KEY (id_negocio) REFERENCES negocios (id_negocio),
    ADD CONSTRAINT fk_cierres_cajero_negocio FOREIGN KEY (id_negocio,id_cajero) REFERENCES usuarios (id_negocio,id_usuario);

-- @siguiente
ALTER TABLE lotes_perecederos
    MODIFY id_negocio INT NOT NULL,
    ADD CONSTRAINT fk_lotes_perecederos_negocios FOREIGN KEY (id_negocio) REFERENCES negocios (id_negocio),
    ADD CONSTRAINT fk_lotes_producto_negocio FOREIGN KEY (id_negocio,id_producto) REFERENCES productos (id_negocio,id_producto);

-- @siguiente
CREATE TABLE permisos_usuario (
    id_permiso INT NOT NULL AUTO_INCREMENT,
    id_usuario INT NOT NULL,
    modulo VARCHAR(30) NOT NULL,
    habilitado TINYINT(1) NOT NULL DEFAULT 1,
    PRIMARY KEY (id_permiso),
    UNIQUE KEY unico_usuario_modulo (id_usuario,modulo),
    CONSTRAINT fk_permisos_usuario FOREIGN KEY (id_usuario) REFERENCES usuarios (id_usuario) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- @siguiente
INSERT INTO permisos_usuario (id_usuario,modulo)
SELECT u.id_usuario,m.modulo FROM usuarios u
JOIN negocios n ON n.id_negocio = u.id_negocio
CROSS JOIN (SELECT 'pos' AS modulo UNION ALL SELECT 'inventario' UNION ALL SELECT 'historial') m
WHERE CAST(n.slug AS BINARY) = CAST(@jd_legacy_slug AS BINARY) AND u.id_rol = 2;

-- @siguiente
-- Retira la unicidad global después de asegurar la unicidad por negocio.
-- En MySQL 8.4 conserva primero una clave alternativa para los accesos históricos.
ALTER TABLE ventas DROP INDEX numero_factura;
