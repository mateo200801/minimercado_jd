const db = require('./config/db');
const app = require('./app');
const { validateSecrets } = require('./config/security');

async function start() {
    validateSecrets();
    if (process.env.NODE_ENV === 'production' && !process.env.CORS_ORIGINS?.trim()) {
        throw new Error('CORS_ORIGINS es obligatorio en producción.');
    }
    await db.query({ sql: 'SELECT 1', timeout: 5000 });
    await db.query('SELECT version_sesion FROM usuarios LIMIT 0');
    await db.query('SELECT version_sesion, eliminado_en FROM negocios LIMIT 0');
    await db.query('SELECT id_administrador FROM administradores_plataforma LIMIT 0');
    await db.query('SELECT id_venta FROM ventas_solicitudes LIMIT 0');
    await db.query('SELECT id_cajero_verificado FROM ventas LIMIT 0');
    await db.query('SELECT costo_historico FROM detalle_ventas LIMIT 0');
    await db.query('SELECT codigo_hash FROM codigos_recuperacion LIMIT 0');
    const port = Number(process.env.PORT || 4000);
    const server = app.listen(port, '0.0.0.0', () => console.log('Servidor en puerto', port));
    server.on('error', error => {
        console.error('Error de escucha:', error.code || error.name);
        process.exit(1);
    });

    const shutdown = () => {
        const deadline = setTimeout(() => process.exit(1), 10000);
        deadline.unref();
        server.close(async () => {
            try {
                await db.end();
            } finally {
                clearTimeout(deadline);
            }
        });
    };
    process.once('SIGTERM', shutdown);
    process.once('SIGINT', shutdown);
}

start().catch(async error => {
    console.error('No se pudo iniciar la API:', error.code || error.name);
    await db.end();
    process.exitCode = 1;
});
