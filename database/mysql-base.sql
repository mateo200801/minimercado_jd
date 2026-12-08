-- Esquema base MySQL 8.0, sin datos de negocios.

SET NAMES utf8mb4;

CREATE TABLE `negocios` (
  `id_negocio` int NOT NULL AUTO_INCREMENT,
  `nombre` varchar(150) NOT NULL,
  `slug` varchar(100) NOT NULL,
  `slug_anterior` varchar(100) DEFAULT NULL,
  `sede` varchar(100) NOT NULL DEFAULT 'Principal',
  `estado` enum('Pendiente','Activo','Suspendido') NOT NULL DEFAULT 'Pendiente',
  `fecha_registro` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_negocio`),
  UNIQUE KEY `unico_slug` (`slug`),
  UNIQUE KEY `unico_slug_anterior` (`slug_anterior`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `roles` (
  `id_rol` int NOT NULL AUTO_INCREMENT,
  `nombre` varchar(50) NOT NULL,
  PRIMARY KEY (`id_rol`),
  UNIQUE KEY `nombre` (`nombre`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `usuarios` (
  `id_usuario` int NOT NULL AUTO_INCREMENT,
  `nombre` varchar(100) NOT NULL,
  `usuario` varchar(50) NOT NULL,
  `contrasena` varchar(255) NOT NULL,
  `id_rol` int NOT NULL,
  `id_negocio` int NOT NULL,
  `activo` tinyint(1) NOT NULL DEFAULT '1',
  PRIMARY KEY (`id_usuario`),
  UNIQUE KEY `unico_usuario_negocio` (`id_negocio`,`usuario`),
  UNIQUE KEY `unico_negocio_usuario_id` (`id_negocio`,`id_usuario`),
  KEY `id_rol` (`id_rol`),
  CONSTRAINT `fk_usuarios_negocios` FOREIGN KEY (`id_negocio`) REFERENCES `negocios` (`id_negocio`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `usuarios_ibfk_1` FOREIGN KEY (`id_rol`) REFERENCES `roles` (`id_rol`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `categorias` (
  `id_categoria` int NOT NULL AUTO_INCREMENT,
  `nombre` varchar(100) NOT NULL,
  `id_negocio` int NOT NULL,
  PRIMARY KEY (`id_categoria`),
  UNIQUE KEY `unico_categoria_negocio` (`id_negocio`,`nombre`),
  UNIQUE KEY `unico_negocio_categoria` (`id_negocio`,`id_categoria`),
  CONSTRAINT `fk_categorias_negocios` FOREIGN KEY (`id_negocio`) REFERENCES `negocios` (`id_negocio`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `productos` (
  `id_producto` int NOT NULL AUTO_INCREMENT,
  `codigo_barras` varchar(100) DEFAULT NULL,
  `descripcion` varchar(150) NOT NULL,
  `id_categoria` int NOT NULL,
  `costo_unitario` decimal(10,2) NOT NULL,
  `precio_venta` decimal(10,2) NOT NULL,
  `stock_actual` int NOT NULL DEFAULT '0',
  `stock_minimo` int NOT NULL DEFAULT '5',
  `es_perecedero` tinyint(1) NOT NULL DEFAULT '0',
  `activo` tinyint(1) NOT NULL DEFAULT '1',
  `id_negocio` int NOT NULL,
  PRIMARY KEY (`id_producto`),
  UNIQUE KEY `unico_negocio_producto` (`id_negocio`,`id_producto`),
  UNIQUE KEY `unico_codigo_negocio` (`id_negocio`,`codigo_barras`),
  KEY `id_categoria` (`id_categoria`),
  KEY `idx_productos_negocio_categoria` (`id_negocio`,`id_categoria`),
  CONSTRAINT `fk_productos_categoria_negocio` FOREIGN KEY (`id_negocio`, `id_categoria`) REFERENCES `categorias` (`id_negocio`, `id_categoria`),
  CONSTRAINT `fk_productos_negocios` FOREIGN KEY (`id_negocio`) REFERENCES `negocios` (`id_negocio`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `productos_chk_1` CHECK ((`costo_unitario` >= 0)),
  CONSTRAINT `productos_chk_2` CHECK ((`precio_venta` >= 0)),
  CONSTRAINT `productos_chk_3` CHECK ((`stock_actual` >= 0)),
  CONSTRAINT `productos_chk_4` CHECK ((`stock_minimo` >= 0))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `permisos_usuario` (
  `id_permiso` int NOT NULL AUTO_INCREMENT,
  `id_usuario` int NOT NULL,
  `modulo` varchar(30) NOT NULL,
  `habilitado` tinyint(1) NOT NULL DEFAULT '0',
  PRIMARY KEY (`id_permiso`),
  UNIQUE KEY `unico_usuario_modulo` (`id_usuario`,`modulo`),
  CONSTRAINT `fk_permisos_usuario` FOREIGN KEY (`id_usuario`) REFERENCES `usuarios` (`id_usuario`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `proveedores` (
  `id_proveedor` int NOT NULL AUTO_INCREMENT,
  `nombre` varchar(150) NOT NULL,
  `contacto` varchar(100) DEFAULT NULL,
  `id_negocio` int NOT NULL,
  PRIMARY KEY (`id_proveedor`),
  UNIQUE KEY `unico_negocio_proveedor` (`id_negocio`,`id_proveedor`),
  CONSTRAINT `fk_proveedores_negocios` FOREIGN KEY (`id_negocio`) REFERENCES `negocios` (`id_negocio`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `compras` (
  `id_compra` int NOT NULL AUTO_INCREMENT,
  `numero_factura_proveedor` varchar(100) NOT NULL,
  `id_proveedor` int NOT NULL,
  `id_administrador` int NOT NULL,
  `fecha_compra` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `total_compra` decimal(10,2) NOT NULL,
  `id_negocio` int NOT NULL,
  PRIMARY KEY (`id_compra`),
  UNIQUE KEY `unico_negocio_compra` (`id_negocio`,`id_compra`),
  KEY `id_proveedor` (`id_proveedor`),
  KEY `id_administrador` (`id_administrador`),
  KEY `fk_compras_proveedor_negocio` (`id_negocio`,`id_proveedor`),
  KEY `fk_compras_administrador_negocio` (`id_negocio`,`id_administrador`),
  CONSTRAINT `fk_compras_administrador_negocio` FOREIGN KEY (`id_negocio`, `id_administrador`) REFERENCES `usuarios` (`id_negocio`, `id_usuario`),
  CONSTRAINT `fk_compras_negocios` FOREIGN KEY (`id_negocio`) REFERENCES `negocios` (`id_negocio`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_compras_proveedor_negocio` FOREIGN KEY (`id_negocio`, `id_proveedor`) REFERENCES `proveedores` (`id_negocio`, `id_proveedor`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `detalle_compras` (
  `id_detalle_compra` int NOT NULL AUTO_INCREMENT,
  `id_negocio` int NOT NULL,
  `id_compra` int NOT NULL,
  `id_producto` int NOT NULL,
  `cantidad` int NOT NULL,
  `costo_unitario` decimal(10,2) NOT NULL,
  PRIMARY KEY (`id_detalle_compra`),
  KEY `id_compra` (`id_compra`),
  KEY `id_producto` (`id_producto`),
  KEY `idx_detalle_compra_negocio` (`id_negocio`,`id_compra`),
  KEY `idx_detalle_producto_negocio` (`id_negocio`,`id_producto`),
  CONSTRAINT `fk_detalle_compra_negocio` FOREIGN KEY (`id_negocio`, `id_compra`) REFERENCES `compras` (`id_negocio`, `id_compra`),
  CONSTRAINT `fk_detalle_compra_producto_negocio` FOREIGN KEY (`id_negocio`, `id_producto`) REFERENCES `productos` (`id_negocio`, `id_producto`),
  CONSTRAINT `detalle_compras_chk_1` CHECK ((`cantidad` > 0))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `ventas` (
  `id_venta` int NOT NULL AUTO_INCREMENT,
  `numero_factura` varchar(50) NOT NULL,
  `fecha_hora` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `id_cajero` int NOT NULL,
  `metodo_pago` enum('Efectivo','Transferencia','Mixto') NOT NULL,
  `monto_efectivo` decimal(10,2) NOT NULL DEFAULT '0.00',
  `monto_transferencia` decimal(10,2) NOT NULL DEFAULT '0.00',
  `subtotal` decimal(10,2) NOT NULL,
  `total` decimal(10,2) NOT NULL,
  `monto_recibido` decimal(10,2) DEFAULT NULL,
  `devuelta` decimal(10,2) DEFAULT NULL,
  `estado` enum('Completada','Anulada') DEFAULT 'Completada',
  `id_negocio` int NOT NULL,
  PRIMARY KEY (`id_venta`),
  UNIQUE KEY `unico_factura_negocio` (`id_negocio`,`numero_factura`),
  UNIQUE KEY `unico_negocio_venta` (`id_negocio`,`id_venta`),
  KEY `id_cajero` (`id_cajero`),
  CONSTRAINT `fk_ventas_negocios` FOREIGN KEY (`id_negocio`) REFERENCES `negocios` (`id_negocio`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `detalle_ventas` (
  `id_detalle_venta` int NOT NULL AUTO_INCREMENT,
  `id_negocio` int NOT NULL,
  `id_venta` int NOT NULL,
  `id_producto` int NOT NULL,
  `cantidad` int NOT NULL,
  `precio_unitario` decimal(10,2) NOT NULL,
  `subtotal` decimal(10,2) NOT NULL,
  PRIMARY KEY (`id_detalle_venta`),
  KEY `id_venta` (`id_venta`),
  KEY `id_producto` (`id_producto`),
  KEY `idx_detalle_negocio_venta` (`id_negocio`,`id_venta`),
  KEY `idx_detalle_negocio_producto` (`id_negocio`,`id_producto`),
  CONSTRAINT `fk_detalle_producto_negocio` FOREIGN KEY (`id_negocio`, `id_producto`) REFERENCES `productos` (`id_negocio`, `id_producto`),
  CONSTRAINT `fk_detalle_venta_negocio` FOREIGN KEY (`id_negocio`, `id_venta`) REFERENCES `ventas` (`id_negocio`, `id_venta`),
  CONSTRAINT `detalle_ventas_chk_1` CHECK ((`cantidad` > 0))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `anulaciones_devoluciones` (
  `id_anulacion` int NOT NULL AUTO_INCREMENT,
  `id_venta` int NOT NULL,
  `id_administrador` int NOT NULL,
  `motivo` text NOT NULL,
  `fecha_anulacion` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `id_negocio` int NOT NULL,
  PRIMARY KEY (`id_anulacion`),
  KEY `id_venta` (`id_venta`),
  KEY `id_administrador` (`id_administrador`),
  KEY `idx_anulaciones_negocio_venta` (`id_negocio`,`id_venta`),
  KEY `idx_anulaciones_negocio_admin` (`id_negocio`,`id_administrador`),
  CONSTRAINT `fk_anulaciones_admin_negocio` FOREIGN KEY (`id_negocio`, `id_administrador`) REFERENCES `usuarios` (`id_negocio`, `id_usuario`),
  CONSTRAINT `fk_anulaciones_negocios` FOREIGN KEY (`id_negocio`) REFERENCES `negocios` (`id_negocio`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_anulaciones_venta_negocio` FOREIGN KEY (`id_negocio`, `id_venta`) REFERENCES `ventas` (`id_negocio`, `id_venta`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `cierres_caja` (
  `id_cierre` int NOT NULL AUTO_INCREMENT,
  `id_cajero` int NOT NULL,
  `fecha_cierre` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `total_efectivo_sistema` decimal(10,2) NOT NULL,
  `total_transferencia_sistema` decimal(10,2) NOT NULL,
  `dinero_fisico_reportado` decimal(10,2) NOT NULL,
  `diferencia` decimal(10,2) NOT NULL,
  `id_negocio` int NOT NULL,
  PRIMARY KEY (`id_cierre`),
  KEY `id_cajero` (`id_cajero`),
  KEY `idx_cierres_negocio_cajero` (`id_negocio`,`id_cajero`),
  CONSTRAINT `fk_cierres_cajero_negocio` FOREIGN KEY (`id_negocio`, `id_cajero`) REFERENCES `usuarios` (`id_negocio`, `id_usuario`),
  CONSTRAINT `fk_cierres_negocios` FOREIGN KEY (`id_negocio`) REFERENCES `negocios` (`id_negocio`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `lotes_perecederos` (
  `id_lote` int NOT NULL AUTO_INCREMENT,
  `id_producto` int NOT NULL,
  `fecha_vencimiento` date NOT NULL,
  `cantidad` int NOT NULL,
  `id_negocio` int NOT NULL,
  PRIMARY KEY (`id_lote`),
  KEY `id_producto` (`id_producto`),
  KEY `idx_lotes_negocio_producto` (`id_negocio`,`id_producto`),
  CONSTRAINT `fk_lotes_negocios` FOREIGN KEY (`id_negocio`) REFERENCES `negocios` (`id_negocio`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_lotes_producto_negocio` FOREIGN KEY (`id_negocio`, `id_producto`) REFERENCES `productos` (`id_negocio`, `id_producto`),
  CONSTRAINT `lotes_perecederos_chk_1` CHECK ((`cantidad` >= 0))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

INSERT INTO roles (id_rol,nombre) VALUES (1,'ADMIN'),(2,'CAJERO');
