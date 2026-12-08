ALTER TABLE negocios
    ADD COLUMN sede VARCHAR(100) NOT NULL DEFAULT 'Principal',
    ADD COLUMN slug_anterior VARCHAR(100) NULL,
    ADD UNIQUE KEY unico_slug_anterior (slug_anterior);
