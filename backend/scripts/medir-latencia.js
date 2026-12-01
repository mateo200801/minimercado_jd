const assert = require('node:assert/strict');
const { performance } = require('node:perf_hooks');
const db = require('../src/config/db');

const totalEsperado = 10_000;
const porNegocio = totalEsperado / 2;
const tamanoLote = 500;
const negocioA = 900001;
const negocioB = 900002;
const tabla = 'jd_latencia_productos';
const codigo = numero => 'LAT-' + String(numero).padStart(6, '0');
const buscar = `SELECT * FROM ${tabla} WHERE id_negocio = ? AND codigo_barras = ? AND activo = 1`;
const listar = `SELECT * FROM ${tabla} WHERE id_negocio = ? AND activo = 1 ORDER BY descripcion ASC`;
const bajoStock = `SELECT COUNT(*) AS total FROM ${tabla} WHERE id_negocio = ? AND activo = 1 AND stock_actual <= stock_minimo`;

const ms = valor => Math.round(valor * 100) / 100;

function resumen(tiempos) {
    const ordenados = [...tiempos].sort((a, b) => a - b);
    const percentil = porcentaje => ordenados[Math.ceil(ordenados.length * porcentaje) - 1];
    return { muestras: ordenados.length, min: ms(ordenados[0]), p50: ms(percentil(.5)),
        p95: ms(percentil(.95)), max: ms(ordenados.at(-1)) };
}

async function medir(repeticiones, operacion) {
    const tiempos = [];
    for (let i = 0; i < repeticiones; i++) {
        const inicio = performance.now();
        await operacion(i);
        tiempos.push(performance.now() - inicio);
    }
    return resumen(tiempos);
}

async function ejecutar() {
    const inicioConexion = performance.now();
    const conexion = await db.getConnection();
    const conexionMs = ms(performance.now() - inicioConexion);
    let creada = false;
    try {
        const [[{ version }]] = await conexion.query('SELECT VERSION() AS version');
        await conexion.query(`CREATE TEMPORARY TABLE ${tabla} LIKE productos`);
        creada = true;

        const inicioCarga = performance.now();
        const lotes = await medir(totalEsperado / tamanoLote, async lote => {
            const registros = Array.from({ length: tamanoLote }, (_, offset) => {
                const numero = lote * tamanoLote + offset + 1;
                return [codigo(numero), 'Producto de latencia ' + codigo(numero), 1 + numero % 12, 1000,
                    1500, numero % 30, 4, 0, 1, numero <= porNegocio ? negocioA : negocioB];
            });
            const [resultado] = await conexion.query(`INSERT INTO ${tabla} (
                codigo_barras, descripcion, id_categoria, costo_unitario, precio_venta, stock_actual,
                stock_minimo, es_perecedero, activo, id_negocio
            ) VALUES ?`, [registros]);
            assert.equal(resultado.affectedRows, tamanoLote);
        });
        const cargaTotalMs = ms(performance.now() - inicioCarga);

        const [totales] = await conexion.query(`SELECT id_negocio, COUNT(*) AS total FROM ${tabla} GROUP BY id_negocio ORDER BY id_negocio`);
        assert.deepEqual(totales.map(fila => [fila.id_negocio, Number(fila.total)]), [[negocioA, porNegocio], [negocioB, porNegocio]]);
        const [cruce] = await conexion.execute(buscar, [negocioB, codigo(1)]);
        assert.equal(cruce.length, 0);

        await conexion.query('SELECT 1');
        await conexion.execute(buscar, [negocioA, codigo(1)]);
        await conexion.execute(listar, [negocioA]);
        await conexion.execute(bajoStock, [negocioA]);
        const red = await medir(20, () => conexion.query('SELECT 1'));
        const busqueda = await medir(60, async i => {
            const tenant = i % 2 ? negocioA : negocioB;
            const numero = (i * 389) % porNegocio + 1 + (tenant === negocioA ? 0 : porNegocio);
            const [filas] = await conexion.execute(buscar, [tenant, codigo(numero)]);
            assert.equal(filas.length, 1);
            assert.equal(filas[0].codigo_barras, codigo(numero));
        });
        const inventario = await medir(12, async i => {
            const [filas] = await conexion.execute(listar, [i % 2 ? negocioA : negocioB]);
            assert.equal(filas.length, porNegocio);
        });
        const esperadas = new Map([negocioA, negocioB].map((tenant, indice) => [tenant,
            Array.from({ length: porNegocio }, (_, offset) => indice * porNegocio + offset + 1)
                .filter(numero => numero % 30 <= 4).length]));
        const alertas = await medir(25, async i => {
            const tenant = i % 2 ? negocioA : negocioB;
            const [filas] = await conexion.execute(bajoStock, [tenant]);
            assert.equal(Number(filas[0].total), esperadas.get(tenant));
        });
        const [[plan]] = await conexion.query('EXPLAIN ' + buscar, [negocioA, codigo(1)]);
        assert.equal(plan.key, 'unico_codigo_negocio');

        await conexion.query(`DROP TEMPORARY TABLE ${tabla}`);
        creada = false;
        await assert.rejects(conexion.query(`SELECT 1 FROM ${tabla} LIMIT 1`), { code: 'ER_NO_SUCH_TABLE' });

        console.log(JSON.stringify({
            version, registros: totalEsperado, registrosPorNegocio: porNegocio, conexionMs,
            cargaTotalMs, filasPorSegundo: Math.round(totalEsperado / (cargaTotalMs / 1000)), lotes,
            red, busqueda, inventario, alertas, indiceBusqueda: plan.key, temporalEliminada: true
        }, null, 2));
    } finally {
        try {
            if (creada) await conexion.query(`DROP TEMPORARY TABLE IF EXISTS ${tabla}`);
        } finally {
            conexion.destroy();
        }
    }
}

ejecutar().catch(error => {
    console.error('Prueba de latencia fallida:', error.code || error.name);
    process.exitCode = 1;
}).finally(() => db.end());
