-- Conserva ventas históricas, incluso si desapareció el cajero.
-- La API registra la relación verificada para todas las ventas nuevas.
ALTER TABLE ventas
    ADD COLUMN id_cajero_verificado INT NULL,
    ADD CONSTRAINT chk_ventas_cajero_verificado
        CHECK (id_cajero_verificado IS NULL OR id_cajero_verificado = id_cajero),
    ADD CONSTRAINT fk_ventas_cajero_verificado
        FOREIGN KEY (id_negocio,id_cajero_verificado) REFERENCES usuarios (id_negocio,id_usuario);

-- @siguiente
ALTER TABLE ventas ADD INDEX idx_ventas_negocio_cajero_fecha (id_negocio, id_cajero, fecha_hora);

-- @siguiente
ALTER TABLE detalle_ventas ADD COLUMN costo_historico DECIMAL(10,2) NULL;
