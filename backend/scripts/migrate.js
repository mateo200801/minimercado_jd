const { readdir, readFile } = require('node:fs/promises');
const { basename, join } = require('node:path');
const { createHash } = require('node:crypto');
const db = require('../src/config/db');

const migrations = join(__dirname, '../../database/migrations');
const legacyFile = '000_un_negocio.sql';

async function legacyPlan(connection) {
    const supplied = process.argv.indexOf('--legado');
    const [[{ total }]] = await connection.query(`
        SELECT COUNT(*) AS total FROM information_schema.TABLES
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'negocios'
    `);
    if (supplied < 0) {
        if (!total) throw new Error('La base tiene el esquema histórico. Confirma el negocio y usa --legado.');
        const [[{ incomplete }]] = await connection.execute(
            'SELECT COUNT(*) AS incomplete FROM schema_migrations WHERE nombre = ?', [legacyFile]);
        if (incomplete > 0) {
            const path = join(__dirname, '../../database/migrations-legado', legacyFile);
            const expected = (await readFile(path, 'utf8')).split(/^-- @siguiente\s*$/m).length;
            if (incomplete !== expected) throw new Error('Completa la migración histórica con --legado.');
        }
        return [];
    }

    const [name, slug] = process.argv.slice(supplied + 1);
    if (!name || name.trim().length < 2 || name.trim().length > 150 ||
        !slug || !/^[a-z0-9][a-z0-9-]{2,99}$/.test(slug)) {
        throw new Error('Indica --legado, el nombre del negocio confirmado y su identificador.');
    }

    if (total) {
        const [[{ tracked }]] = await connection.execute(
            'SELECT COUNT(*) AS tracked FROM schema_migrations WHERE nombre = ?', [legacyFile]);
        if (!tracked) throw new Error('La base ya tiene un esquema multiempresa independiente.');
        const [matches] = await connection.execute('SELECT nombre FROM negocios WHERE slug = ?', [slug]);
        const [[{ businesses }]] = await connection.query('SELECT COUNT(*) AS businesses FROM negocios');
        if (businesses && matches[0]?.nombre !== name.trim()) {
            throw new Error('El nombre o identificador difiere del negocio de la migración anterior.');
        }
    } else {
        const [[{ owners }]] = await connection.query('SELECT COUNT(*) AS owners FROM usuarios WHERE id_rol = 1');
        const [[{ roles }]] = await connection.query('SELECT COUNT(*) AS roles FROM roles WHERE id_rol IN (1,2)');
        const [[{ tenantColumns }]] = await connection.query(`
            SELECT COUNT(*) AS tenantColumns FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('ventas','usuarios','productos') AND COLUMN_NAME = 'id_negocio'
        `);
        if (owners !== 1 || roles !== 2 || tenantColumns !== 0) {
            throw new Error('El esquema histórico requiere exactamente un propietario y tablas sin aislamiento previo.');
        }
    }
    await connection.execute('SET @jd_legacy_name = ?, @jd_legacy_slug = ?', [name.trim(), slug]);
    return [join(__dirname, '../../database/migrations-legado', legacyFile)];
}

async function migrate() {
    if (!process.argv.includes('--apply')) throw new Error('Indica --apply para aplicar las migraciones a DB_NAME.');
    const c = await db.getConnection();
    try {
        const [[{ database }]] = await c.query('SELECT DATABASE() AS `database`');
        if (!database) throw new Error('DB_NAME es obligatorio.');
        const lock = 'minimercado-migrate:' + createHash('sha256').update(database).digest('hex').slice(0, 32);
        const [[{ acquired }]] = await c.execute('SELECT GET_LOCK(?, 10) AS acquired', [lock]);
        if (acquired !== 1) throw new Error('Hay otra migración en ejecución.');
        try {
            await c.query(`
                CREATE TABLE IF NOT EXISTS schema_migrations (
                    nombre VARCHAR(150) NOT NULL,
                    paso SMALLINT UNSIGNED NOT NULL,
                    huella CHAR(64) NOT NULL,
                    aplicada TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (nombre, paso)
                ) ENGINE=InnoDB
            `);
            const legacy = await legacyPlan(c);
            const files = (await readdir(migrations)).filter(name => /^\d{3}_.+\.sql$/.test(name)).sort();
            for (const path of [...legacy, ...files.map(file => join(migrations, file))]) {
                const file = basename(path);
                const sections = (await readFile(path, 'utf8')).split(/^-- @siguiente\s*$/m);
                for (const [index, section] of sections.entries()) {
                    const sql = section.trim().replace(/\r\n/g, '\n');
                    const fingerprint = createHash('sha256').update(sql).digest('hex');
                    const [[previous]] = await c.execute(
                        'SELECT huella FROM schema_migrations WHERE nombre = ? AND paso = ?', [file, index + 1]);
                    if (previous) {
                        if (previous.huella !== fingerprint) throw new Error('Cambió una migración ya aplicada: ' + file);
                        continue;
                    }
                    try {
                        await c.query(sql);
                        await c.execute('INSERT INTO schema_migrations (nombre,paso,huella) VALUES (?,?,?)',
                            [file, index + 1, fingerprint]);
                        console.log('Aplicada', file, index + 1);
                    } catch (error) {
                        throw new Error(file + ' paso ' + (index + 1) + ': ' + (error.code || error.name));
                    }
                }
            }
        } finally {
            await c.execute('SELECT RELEASE_LOCK(?)', [lock]);
        }
    } finally {
        c.release();
    }
}

migrate().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
}).finally(() => db.end());
