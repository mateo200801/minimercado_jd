
const db = require('../config/db');

// Detectar las columnas disponibles en ventas.
const obtenerColumnasVentas = async () => {
    const [columnas] = await db.query('SHOW COLUMNS FROM ventas');

    const nombres = new Set(
        columnas.map((columna) => columna.Field)
    );

    return {
        tieneMontoEfectivo: nombres.has('monto_efectivo'),
        tieneMontoTransferencia: nombres.has('monto_transferencia')
    };
};

// Validar que una fecha tenga el formato YYYY-MM-DD
// y que exista realmente en el calendario.
const esFechaValida = (fecha) => {
    if (
        typeof fecha !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(fecha)
    ) {
        return false;
    }

    const [anio, mes, dia] = fecha.split('-').map(Number);

    const fechaComprobada = new Date(
        Date.UTC(anio, mes - 1, dia)
    );

    return (
        fechaComprobada.getUTCFullYear() === anio &&
        fechaComprobada.getUTCMonth() === mes - 1 &&
        fechaComprobada.getUTCDate() === dia
    );
};

const obtenerCorteDetallado = async (req, res, next) => {
    try {
        // Obtener el negocio desde la sesión autenticada.
        const idNegocio = Number(req.usuario?.id_negocio);

        if (
            !Number.isSafeInteger(idNegocio) ||
            idNegocio <= 0
        ) {
            return res.status(401).json({
                success: false,
                message: 'La sesión no tiene un negocio válido.'
            });
        }

        const {
            fechaInicio,
            fechaFin,
            id_cajero
        } = req.query;

        // Obtener la fecha local de Colombia.
        const hoy = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'America/Bogota'
        }).format(new Date());

        const inicio = fechaInicio || hoy;
        const fin = fechaFin || hoy;

        // Validar el rango de fechas.
        if (
            !esFechaValida(inicio) ||
            !esFechaValida(fin) ||
            inicio > fin
        ) {
            return res.status(400).json({
                success: false,
                message: 'El rango de fechas no es válido.'
            });
        }

        // Validar el filtro opcional de cajero.
        const filtrarCajero =
            id_cajero !== undefined &&
            id_cajero !== null &&
            id_cajero !== '' &&
            id_cajero !== 'undefined' &&
            id_cajero !== 'null';

        let idCajeroValidado = null;

        if (filtrarCajero) {
            if (
                typeof id_cajero !== 'string' ||
                !/^[1-9]\d*$/.test(id_cajero)
            ) {
                return res.status(400).json({
                    success: false,
                    message: 'El identificador del cajero no es válido.'
                });
            }

            idCajeroValidado = Number(id_cajero);

            if (!Number.isSafeInteger(idCajeroValidado)) {
                return res.status(400).json({
                    success: false,
                    message: 'El identificador del cajero no es válido.'
                });
            }
        }

        // Detectar las columnas disponibles en la tabla ventas.
        const esquemaVentas = await obtenerColumnasVentas();

        const campoEfectivo = esquemaVentas.tieneMontoEfectivo
            ? 'COALESCE(SUM(monto_efectivo), 0) AS efectivo'
            : `COALESCE(SUM(
                CASE
                    WHEN metodo_pago = 'Efectivo' THEN total
                    ELSE 0
                END
            ), 0) AS efectivo`;

        const campoTransferencia = esquemaVentas.tieneMontoTransferencia
            ? 'COALESCE(SUM(monto_transferencia), 0) AS transferencia'
            : `COALESCE(SUM(
                CASE
                    WHEN metodo_pago = 'Transferencia' THEN total
                    ELSE 0
                END
            ), 0) AS transferencia`;

        // Rango de fechas:
        // incluye todo el día inicial y excluye la medianoche
        // del día siguiente al día final.
        const condicionFechas = `
            fecha_hora >= ?
            AND fecha_hora < DATE_ADD(?, INTERVAL 1 DAY)
        `;

        // 1. Totales de ventas y pagos del negocio.
        let queryVentas = `
            SELECT
                COUNT(*) AS cantidadVentas,
                COALESCE(SUM(total), 0) AS ventasTotales,
                ${campoEfectivo},
                ${campoTransferencia}
            FROM ventas
            WHERE id_negocio = ?
              AND ${condicionFechas}
              AND estado = 'Completada'
        `;

        const paramsVentas = [
            idNegocio,
            inicio,
            fin
        ];

        if (filtrarCajero) {
            queryVentas += ' AND id_cajero = ?';
            paramsVentas.push(idCajeroValidado);
        }

        const [rowsVentas] = await db.query(
            queryVentas,
            paramsVentas
        );

        // 2. Ganancias de las ventas completadas del negocio.
        let queryGanancia = `
            SELECT
                COALESCE(
                    SUM(
                        (dv.precio_unitario - p.costo_unitario)
                        * dv.cantidad
                    ),
                    0
                ) AS gananciaTotal
            FROM detalle_ventas dv
            INNER JOIN ventas v
                ON dv.id_venta = v.id_venta
               AND dv.id_negocio = v.id_negocio
            INNER JOIN productos p
                ON dv.id_producto = p.id_producto
               AND dv.id_negocio = p.id_negocio
            WHERE v.id_negocio = ?
              AND dv.id_negocio = ?
              AND v.fecha_hora >= ?
              AND v.fecha_hora < DATE_ADD(?, INTERVAL 1 DAY)
              AND v.estado = 'Completada'
        `;

        const paramsGanancia = [
            idNegocio,
            idNegocio,
            inicio,
            fin
        ];

        if (filtrarCajero) {
            queryGanancia += ' AND v.id_cajero = ?';
            paramsGanancia.push(idCajeroValidado);
        }

        const [rowsGanancia] = await db.query(
            queryGanancia,
            paramsGanancia
        );

        // 3. Productos vendidos por cajero dentro del negocio.
        let queryProductosVendidos = `
            SELECT
                p.descripcion AS producto,
                SUM(dv.cantidad) AS cantidad_total,
                SUM(dv.subtotal) AS importe_total,
                COALESCE(
                    u.nombre,
                    'Ex-empleado (Despedido)'
                ) AS cajero
            FROM detalle_ventas dv
            INNER JOIN ventas v
                ON dv.id_venta = v.id_venta
               AND dv.id_negocio = v.id_negocio
            INNER JOIN productos p
                ON dv.id_producto = p.id_producto
               AND dv.id_negocio = p.id_negocio
            LEFT JOIN usuarios u
                ON v.id_cajero = u.id_usuario
               AND v.id_negocio = u.id_negocio
            WHERE v.id_negocio = ?
              AND dv.id_negocio = ?
              AND v.fecha_hora >= ?
              AND v.fecha_hora < DATE_ADD(?, INTERVAL 1 DAY)
              AND v.estado = 'Completada'
        `;

        const paramsProductos = [
            idNegocio,
            idNegocio,
            inicio,
            fin
        ];

        if (filtrarCajero) {
            queryProductosVendidos += ' AND v.id_cajero = ?';
            paramsProductos.push(idCajeroValidado);
        }

        queryProductosVendidos += `
            GROUP BY
                p.id_producto,
                p.descripcion,
                cajero
            ORDER BY cantidad_total DESC
        `;

        const [rowsProductos] = await db.query(
            queryProductosVendidos,
            paramsProductos
        );

        // Respuesta compatible con el frontend.
        return res.json({
            success: true,
            corte: {
                ventasTotales: rowsVentas[0]?.ventasTotales || 0,
                efectivo: rowsVentas[0]?.efectivo || 0,
                transferencia: rowsVentas[0]?.transferencia || 0,
                cantidadVentas: rowsVentas[0]?.cantidadVentas || 0,
                gananciaTotal: rowsGanancia[0]?.gananciaTotal || 0,
                productosVendidos: rowsProductos || []
            }
        });

    } catch (error) {
        console.error('Error en corte detallado MySQL:', error);
        return next(error);
    }
};

module.exports = {
    obtenerCorteDetallado
};
