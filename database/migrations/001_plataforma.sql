-- Compatible con MySQL 8. Añade identidad global y versiones de sesión.
CREATE TABLE IF NOT EXISTS administradores_plataforma (
    id_administrador INT NOT NULL AUTO_INCREMENT,
    usuario VARCHAR(50) NOT NULL,
    contrasena VARCHAR(255) NOT NULL,
    activo TINYINT(1) NOT NULL DEFAULT 1,
    fecha_creacion TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id_administrador),
    UNIQUE KEY unico_admin_plataforma_usuario (usuario)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- @siguiente
ALTER TABLE negocios ADD COLUMN version_sesion INT UNSIGNED NOT NULL DEFAULT 0;
-- @siguiente
ALTER TABLE usuarios ADD COLUMN version_sesion INT UNSIGNED NOT NULL DEFAULT 0;

-- @siguiente
CREATE TABLE IF NOT EXISTS ventas_solicitudes (
    id_negocio INT NOT NULL,
    clave VARCHAR(50) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    id_cajero INT NOT NULL,
    huella BINARY(32) NOT NULL,
    id_venta INT NULL,
    PRIMARY KEY (id_negocio, clave),
    CONSTRAINT fk_solicitudes_negocio FOREIGN KEY (id_negocio) REFERENCES negocios (id_negocio),
    CONSTRAINT fk_solicitudes_venta FOREIGN KEY (id_negocio,id_venta) REFERENCES ventas (id_negocio,id_venta)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
