const { readdir, readFile } = require('node:fs/promises');
const { join } = require('node:path');
const { createHash } = require('node:crypto');
const db = require('../src/config/db');

const directory = join(__dirname, '../../database/migrations');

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
            const files = (await readdir(directory)).filter(name => /^\d{3}_.+\.sql$/.test(name)).sort();
            for (const file of files) {
                const sections = (await readFile(join(directory, file), 'utf8')).split(/^-- @siguiente\s*$/m);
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
