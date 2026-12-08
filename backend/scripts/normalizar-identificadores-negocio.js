require('dotenv').config({ quiet: true });
const { createHash } = require('node:crypto');
const { parseArgs } = require('node:util');
const db = require('../src/config/db');

function crearBase(nombre, sede) {
    const ubicacion = sede.toLowerCase() === 'principal' ? '' : ' ' + sede;
    return (nombre + ubicacion)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 90)
        .replace(/-+$/g, '') || 'negocio';
}

async function ejecutar() {
    const { values } = parseArgs({
        options: {
            aplicar: { type: 'boolean' },
            servidor: { type: 'string' }
        }
    });
    const conexion = await db.getConnection();
    let transaccion = false;
    let llave;
    try {
        const [[identidad]] = await conexion.query(
            'SELECT @@server_uuid AS uuid, DATABASE() AS esquema'
        );
        if (!identidad.esquema) throw new Error('DB_NAME es obligatorio.');
        const huella = createHash('sha256')
            .update(identidad.uuid + '/' + identidad.esquema)
            .digest('hex')
            .slice(0, 20);
        if (values.aplicar && values.servidor !== huella) {
            throw new Error('La huella de la base no coincide con el plan de solo lectura.');
        }

        const [negocios] = await conexion.query(
            'SELECT id_negocio, nombre, sede, slug, slug_anterior FROM negocios ORDER BY id_negocio'
        );
        const reservados = new Set();
        for (const negocio of negocios) {
            reservados.add(negocio.slug);
            if (negocio.slug_anterior) reservados.add(negocio.slug_anterior);
        }

        const cambios = [];
        for (const negocio of negocios) {
            const sede = negocio.sede || 'Principal';
            const base = crearBase(negocio.nombre, sede);
            const sufijo = negocio.slug.startsWith(base + '-')
                ? negocio.slug.slice(base.length + 1)
                : '';
            const yaLegible = negocio.slug === base ||
                (/^\d+$/.test(sufijo) && Number(sufijo) >= 2);
            if (yaLegible) continue;

            let candidato = base;
            for (let numero = 2; reservados.has(candidato); numero += 1) {
                const final = '-' + numero;
                candidato = base.slice(0, 95 - final.length) + final;
            }
            cambios.push({
                id: negocio.id_negocio,
                actual: negocio.slug,
                siguiente: candidato,
                sede
            });
            reservados.add(candidato);
        }

        console.log(JSON.stringify({
            base: identidad.esquema,
            huella,
            negocios: negocios.length,
            identificadoresPorActualizar: cambios.length,
            muestra: cambios.slice(0, 8).map(({ siguiente, sede, id }) => ({ id, siguiente, sede }))
        }));
        if (!values.aplicar || cambios.length === 0) return;

        llave = 'slug-cleanup:' + createHash('sha256').update(identidad.esquema).digest('hex').slice(0, 40);
        const [[{ adquirido }]] = await conexion.execute('SELECT GET_LOCK(?, 10) AS adquirido', [llave]);
        if (adquirido !== 1) throw new Error('Hay otra actualización de identificadores en curso.');
        await conexion.beginTransaction();
        transaccion = true;

        for (const cambio of cambios) {
            await conexion.execute(
                'UPDATE negocios SET slug = ?, slug_anterior = COALESCE(slug_anterior, ?) WHERE id_negocio = ?',
                [cambio.siguiente, cambio.actual, cambio.id]
            );
        }
        await conexion.commit();
        transaccion = false;
        console.log('Identificadores legibles aplicados:', cambios.length);
    } catch (error) {
        if (transaccion) await conexion.rollback();
        throw error;
    } finally {
        if (llave) await conexion.execute('SELECT RELEASE_LOCK(?)', [llave]).catch(() => {});
        conexion.release();
    }
}

ejecutar().catch(error => {
    console.error(error.sqlMessage ? 'MySQL: ' + error.code : error.message);
    process.exitCode = 1;
}).finally(() => db.end());
