CREATE TABLE IF NOT EXISTS codigos_recuperacion (
    id_negocio INT NOT NULL,
    id_usuario INT NOT NULL,
    codigo_hash BINARY(32) NOT NULL,
    version_usuario INT UNSIGNED NOT NULL,
    version_negocio INT UNSIGNED NOT NULL,
    vence DATETIME(3) NOT NULL,
    PRIMARY KEY (id_negocio, id_usuario),
    CONSTRAINT fk_recuperacion_vendedor
        FOREIGN KEY (id_negocio, id_usuario) REFERENCES usuarios (id_negocio, id_usuario)
        ON DELETE CASCADE
) ENGINE=InnoDB;
